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

export default {
  /**
   * Initialize Dialogue Object.
   * @param {Object} menu - Menu.
   * @param {*} activeMenus - Active menus.
   * @param {boolean} [scrolling] - Scrolling.
   * @param {Object} [options] - Options.
   */
  init: function (menu, activeMenus, scrolling = true, options = {}) {
    this.engine = this.sprite.engine;
    this.text = '';
    this.scrolling = scrolling;
    this.line = 0;
    this.options = options;
    this.completed = false;
    this.lastKey = 0;
    this.listenerId = this.engine.inputManager.gamepad.attachListener(this.hookListener());
    this.touches = [];
    this.menuDict = menu ?? {};
    this.activeMenus = activeMenus ?? [];
    this.selectedMenu = {};
    this.selectedMenuId = null;
    this.isTouched = false;
  },
  /**
   * Update & Scroll.
   * @param {number} time - Time.
   * @returns {*}
   */
  tick: function (time) {
    if (!this.loaded) return;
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
    // Draw Active Menus to Screen
    Object.keys(this.menuDict)
      .filter(key => this.activeMenus.includes(key))
      .map(id => {
        let section = this.menuDict[id];
        let colors = section.colours;
        if (section.active) {
          colors['background'] = '#555';
        }
        this.engine.hud.drawButton(
          section.text,
          section.x,
          section.y,
          section.w,
          section.h,
          section.colours
        );
      });

    this.textbox = this.engine.hud.scrollText(
      this.prompt + this.text,
      this.scrolling,
      this.options
    );

    if (this.completed) {
      this.unhookListener();
      // this.engine.hud.clearHud();
    }
    return this.completed;
  },

  /**
   * Handles unhook listener.
   */
  unhookListener: function () {
    // remove listener
    this.engine.inputManager.gamepad.removeListener(this.listenerId);
    this.listenerId = null;
  },

  /**
   * Handles hook listener.
   * @returns {Record<string, any>}
   */
  hookListener: function () {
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
   * Handle Keyboard & Mouse & Touch.
   * @param {number} time - Time.
   */
  checkInput: function (time) {
    // Mouse / touch: tap to submit the prompt (virtual keyboard handled by OS)
    // Touch state is tracked via hookListener() touchstart/touchend handlers.
    if (this.isTouched) {
      // Single tap submits current text (mobile equivalent of Enter)
      if (this.text.length > 0) {
        this.sprite.setGreeting(this.text);
        if (this.sprite.speech.clearHud) this.sprite.speech.clearHud();
        this.speechbox = this.sprite.speech.scrollText(this.text);
        this.sprite.speech.loadImage();
        this.completed = true;
      }
      this.isTouched = false; // consume the touch
      return;
    }

    // TOOD -- Is there a cleaner way to do this? I feel like this should be less hacky
    // Keyboard
    if (time > this.lastKey + 200) {
      let skipChar = false;
      switch (this.engine.inputManager.keyboard.lastPressedCode()) {
        case 'Escape':
          this.completed = true;
          skipChar = true;
          break;
        case 'Backspace': {
          let arr = this.text.split('');
          arr.pop();
          this.text = arr.join('');
          this.lastKey = time;
          skipChar = true;
          break;
        }
        case 'Enter':
          this.sprite.setGreeting(this.text);
          if (this.sprite.speech.clearHud) this.sprite.speech.clearHud();
          this.speechbox = this.sprite.speech.scrollText(this.text);
          this.sprite.speech.loadImage();
          this.completed = true;
          skipChar = true;
          break;
      }
      // debounce keypresses
      // write to chat box
      if (!skipChar) {
        let char = this.engine.inputManager.keyboard.lastPressedKey();
        if (char) {
          this.lastKey = time;
          this.text += '' + char;
        }
      }
    }
  },
};
