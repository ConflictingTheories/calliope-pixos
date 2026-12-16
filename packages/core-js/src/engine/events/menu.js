/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine   	       **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

/**
 * Menu event handler for displaying interactive menus with touch and keyboard support.
 * Handles menu rendering, input processing, and navigation through menu sections.
 */
export default {
  /**
   * Initializes the menu event with configuration and input handling.
   * @param {object} menu - Menu configuration object with sections.
   * @param {string[]} activeMenus - Array of active menu IDs to display.
   * @param {boolean} [scrolling=true] - Whether text should scroll.
   * @param {object} [options={}] - Additional options for menu behavior.
   * @param {boolean} [options.autoclose=false] - Auto-close after timeout.
   * @param {boolean} [options.closeOnEnter=false] - Close on Enter key.
   */
  init: function (
    menu,
    activeMenus,
    scrolling = true,
    options = { autoclose: false, closeOnEnter: false }
  ) {
    this.engine = this.world.engine;
    this.text = '';
    this.prompt = '';
    this.scrolling = scrolling;
    this.line = 0;
    this.options = options;
    this.completed = false;
    this.onOpen = menu?.start?.onOpen ?? null;
    this.lastKey = 0;
    this.touches = [];
    this.menuDict = menu ?? {};
    this.activeMenus = activeMenus ?? [];
    this.selectedMenu = {};
    this.selectedMenuId = null;
    this.isTouched = false;
    this.speechOutput = false;
    this.quittable = true;
    this._domListeners = this.hookListener();
    this._listenerTarget = this.engine.hudCanvas || this.engine.canvas || null;
    if (this._listenerTarget && typeof this._listenerTarget.addEventListener === 'function') {
      for (const [evt, handler] of Object.entries(this._domListeners)) {
        this._listenerTarget.addEventListener(evt, handler);
      }
    }
    this.speechOutput = true;
    // load voices and then play
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = () => {};
    }

    // Register this menu as an active HUD element so it gets re-rendered each frame
    this.hudElementId = `menu-${Date.now()}`;
    this.engine.hud.registerElement(this.hudElementId, this);
  },
  /**
   * Updates the menu state and handles input.
   * @param {number} time - Current timestamp for timing operations.
   * @returns {boolean} True if the menu event is completed.
   */
  tick: function (time) {
    if (!this.loaded) return false;
    // Check for autoclose (manual triggers and sections implemented in dialogue.js)
    if (this.options && this.options.autoclose) {
      this.endTime = this.endTime
        ? this.endTime
        : (this.options.endTime ?? performance.now() + 10000); // 10 seconds default if autoclose
      if (time > this.endTime) {
        this.completed = true;
      }
    }

    // Handle Input
    this.checkInput(time);

    if (this.speechOutput) {
      Object.keys(this.menuDict)
        .filter(key => this.activeMenus.includes(key))
        .forEach(id => {
          const section = this.menuDict[id];
          if (section?.prompt && typeof this.engine.speechSynthesis === 'function') {
            this.engine.speechSynthesis(section.prompt);
          }
        });
      this.speechOutput = false;
    }

    if (this.completed) {
      this.unhookListener();
      this.engine.hud?.clearTextboxCache?.();
      if (this.world) this.world.isPaused = false;
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    }
    return this.completed;
  },
  /**
   * Renders the menu UI elements without processing input.
   * This is called by the HUD rendering system each frame to ensure UI stays visible.
   */
  render: function () {
    if (!this.engine || !this.menuDict || this.completed) return;

    // Draw Active Menus to Screen
    Object.keys(this.menuDict)
      .filter(key => this.activeMenus.includes(key))
      .forEach(id => {
        const section = this.menuDict[id];
        if (!section) return;
        const colors = section.active
          ? { ...(section.colours || {}), background: '#555' }
          : section.colours || { background: '#333', text: '#fff' };
        this.engine.hud.drawButton(
          section.text,
          section.x,
          section.y,
          section.w,
          section.h,
          colors
        );
        if (section.prompt) {
          this.textbox = this.engine.hud.scrollText(section.prompt, this.scrolling, this.options);
        }
      });
  },
  /**
   * Unhook from the Touch & mouse handler.
   */
  unhookListener: function () {
    if (
      this._listenerTarget &&
      this._domListeners &&
      typeof this._listenerTarget.removeEventListener === 'function'
    ) {
      for (const [evt, handler] of Object.entries(this._domListeners)) {
        this._listenerTarget.removeEventListener(evt, handler);
      }
    }
    this._domListeners = null;
    this._listenerTarget = null;
    // Unregister from HUD to stop rendering
    if (this.hudElementId) {
      this.engine.hud.unregisterElement(this.hudElementId);
    }
  },
  /**
   * Hook into the Touch & Mouse handler.
   * @returns {Record<string, any>}
   */
  hookListener: function () {
    // open hook
    if (this.onOpen) this.onOpen(this);

    /**
     * Normalize event to extract touches array.
     * Works with mouse events, touch events, and pre-processed events from WebGLView.
     */
    const normalizeTouches = e => {
      // Pre-computed canvas coordinates from WebGLView
      if (e.canvasX !== undefined && e.canvasY !== undefined) {
        return [{ x: e.canvasX, y: e.canvasY, identifier: 'normalized' }];
      }

      // Helper to convert clientX/Y to canvas coordinates
      const convertToCanvasCoordinates = (clientX, clientY) => {
        const canvas = this.engine.canvas;
        if (!canvas) return { x: clientX, y: clientY };

        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;

        return {
          x: (clientX - rect.left) * scaleX,
          y: (clientY - rect.top) * scaleY,
        };
      };

      // Touch events
      if (e.touches && e.touches.length > 0) {
        return Array.from(e.touches).map(t => {
          const coords = convertToCanvasCoordinates(t.clientX, t.clientY);
          return { x: coords.x, y: coords.y, identifier: t.identifier };
        });
      }
      // Touch end uses changedTouches
      if (e.changedTouches && e.changedTouches.length > 0) {
        return Array.from(e.changedTouches).map(t => {
          const coords = convertToCanvasCoordinates(t.clientX, t.clientY);
          return { x: coords.x, y: coords.y, identifier: t.identifier };
        });
      }
      // Mouse events
      if (e.clientX !== undefined && e.clientY !== undefined) {
        const coords = convertToCanvasCoordinates(e.clientX, e.clientY);
        return [{ x: coords.x, y: coords.y, identifier: 'mouse' }];
      }
      // Already normalized (legacy format)
      if (e.touches) {
        return e.touches;
      }
      return [];
    };

    // attach handler
    let touchstart = e => {
      const touches = normalizeTouches(e);
      this.isTouched = true;
      this.touches = touches;
      if (this.isTouched && this.touches.length > 0 && this.lastKey + 100 < performance.now()) {
        let x = this.touches[0].x;
        let y = this.touches[0].y;
        let self = this;
        self.activeMenus
          .filter(key => {
            let w = self.menuDict[key];
            if (x < w.x + w.w && x > w.x && y < w.y + w.h && y > w.y) {
              return true;
            }
            return false;
          })
          .map(key => {
            let w = self.menuDict[key];
            if (w.trigger) w.trigger(this);
            if (w.children) {
              self.activeMenus = w.children;
            }
          });
      }
    };
    let touchmove = e => {
      this.touches = normalizeTouches(e);
    };
    let touchend = e => {
      this.isTouched = false;
      this.touches = normalizeTouches(e);
    };
    let mousemove = touchmove;
    let mousedown = touchstart;
    let mouseup = touchend;
    return {
      touchstart,
      touchmove,
      touchend,
      mousedown,
      mousemove,
      mouseup,
    };
  },
  /**
   * Handle Keyboard & Input States.
   * @param {number} time - Time.
   */
  checkInput: function (time) {
    if (time <= this.lastKey + 80) return;
    const code = this.engine.inputManager.keyboard.lastPressedCode();
    if (!code) return;
    switch (code) {
      case 'Escape':
        this.lastKey = time;
        if (this.quittable) {
          this.completed = true;
        }
        break;
      case 'Enter':
      case ' ': {
        this.lastKey = time;
        let navigated = false;
        Object.keys(this.menuDict)
          .filter(key => this.activeMenus.includes(key))
          .forEach(id => {
            const section = this.menuDict[id];
            if (!section) return;
            if (section.onEnter && typeof section.trigger === 'function') {
              section.trigger(this);
            } else if (
              section.onEnter &&
              Array.isArray(section.children) &&
              section.children.length > 0
            ) {
              this.activeMenus = section.children;
              navigated = true;
            }
          });
        if (!navigated && (this.quittable || this.options.closeOnEnter)) {
          this.completed = true;
        }
        break;
      }
    }
  },
};
