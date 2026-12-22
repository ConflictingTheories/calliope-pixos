import { debugWarn } from '../../utils/debugLogger.js';
/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * @callback TouchHookCallback
 * @param {TouchEvent} event - The raw touch event.
 * @param {'start'|'move'|'end'} type - The type of event.
 */

/**
 * Touch - Manages touch input for the game engine.
 * This class tracks touch positions, gestures, and allows for custom hooks.
 */
export default class Touch {
  /**
   * Creates an instance of Touch bound to a specific engine.
   * @param {GLEngine} engine - The main game engine instance.
   */
  constructor(engine) {
    /** @type {GLEngine} */
    this.engine = engine;
    /** @type {Touch[]} */
    this.touches = [];
    /** @type {Object.<string, boolean>} */
    this.gestures = {}; // Active gestures
    /** @type {TouchHookCallback[]} */
    this.hooks = [];
    /** @type {number} */
    this.startTime = 0;
    /** @type {{x: number, y: number}} */
    this.startPos = { x: 0, y: 0 };
  }

  /**
   * Initializes touch event listeners on the canvas.
   */
  init() {
    this.dispose();
    const canvas = this.engine?.hudCanvas || this.engine?.canvas;
    if (!canvas || typeof canvas.addEventListener !== 'function') return;
    this._onStart = this.onTouchStart.bind(this);
    this._onMove = this.onTouchMove.bind(this);
    this._onEnd = this.onTouchEnd.bind(this);
    this._onCancel = this.onTouchCancel.bind(this);
    canvas.addEventListener('touchstart', this._onStart, { passive: false });
    canvas.addEventListener('touchmove', this._onMove, { passive: false });
    canvas.addEventListener('touchend', this._onEnd, { passive: false });
    canvas.addEventListener('touchcancel', this._onCancel, { passive: false });
    this._listenersBound = canvas;
  }

  /**
   * Removes touch event listeners.
   */
  dispose() {
    if (this._listenersBound) {
      this._listenersBound.removeEventListener('touchstart', this._onStart);
      this._listenersBound.removeEventListener('touchmove', this._onMove);
      this._listenersBound.removeEventListener('touchend', this._onEnd);
      this._listenersBound.removeEventListener('touchcancel', this._onCancel);
      this._listenersBound = null;
    }
    this.touches = [];
    this.gestures = {};
    this.startTime = 0;
  }

  /**
   * Handles the `touchstart` event.
   * @param {TouchEvent} e - The touch event.
   */
  onTouchStart(e) {
    e.preventDefault();
    this.touches = Array.from(e.touches);
    if (this.touches.length === 1) {
      const touch = this.touches[0];
      this.startTime = Date.now();
      this.startPos = { x: touch.clientX, y: touch.clientY };
    }
    this._notifyHooks(e, 'start');
  }

  /**
   * Handles the `touchmove` event.
   * @param {TouchEvent} e - The touch event.
   */
  onTouchMove(e) {
    e.preventDefault();
    this.touches = Array.from(e.touches);
    this._notifyHooks(e, 'move');
  }

  onTouchCancel(e) {
    this.touches = [];
    this.startTime = 0;
    this.gestures = {};
    this._notifyHooks(e, 'cancel');
  }

  /**
   * Handles the `touchend` event.
   * @param {TouchEvent} e - The touch event.
   */
  onTouchEnd(e) {
    e.preventDefault();
    this.touches = Array.from(e.touches || []);
    if (this.touches.length === 0 && this.startTime > 0) {
      const duration = Date.now() - this.startTime;
      const touch = e.changedTouches?.[0];
      if (!touch) {
        this.startTime = 0;
        this._notifyHooks(e, 'end');
        return;
      }
      const endPos = { x: touch.clientX, y: touch.clientY };
      const deltaX = endPos.x - this.startPos.x;
      const deltaY = endPos.y - this.startPos.y;
      const distance = Math.hypot(deltaX, deltaY);

      // Detect gestures (18px tap slop tuned for 3x DPR iPhone screens)
      if (duration < 300 && distance < 18) {
        this.gestures['tap'] = true;
        setTimeout(() => delete this.gestures['tap'], 100);
        // Forward quick single-finger tap into Mouse tile/sprite picking on iOS Safari
        const mouse = this.engine?.inputManager?.mouse;
        const canvas = this.engine?.gl?.canvas || this.engine?.canvas || this._listenersBound;
        if (mouse && canvas) {
          const rect =
            typeof mouse._getCanvasRect === 'function'
              ? mouse._getCanvasRect(canvas)
              : canvas.getBoundingClientRect?.();
          if (rect) {
            const scaleX = canvas.width / Math.max(1, rect.width);
            const scaleY = canvas.height / Math.max(1, rect.height);
            mouse.position.x = (touch.clientX - rect.left) * scaleX;
            mouse.position.y = (touch.clientY - rect.top) * scaleY;
          }
          mouse.clientPosition = { x: touch.clientX, y: touch.clientY };
          mouse.justClicked[0] = true;
          mouse._updatePickedTile?.({
            clientX: touch.clientX,
            clientY: touch.clientY,
            target: canvas,
          });
          if (mouse.hoveredTile) {
            mouse.clickedTile = { ...mouse.hoveredTile };
          }
          if (mouse.hoveredTarget) {
            mouse.clickedTarget = { ...mouse.hoveredTarget };
          }
        }
      } else if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 50) {
        if (deltaX > 0) {
          this.gestures['swipe_right'] = true;
          setTimeout(() => delete this.gestures['swipe_right'], 100);
        } else {
          this.gestures['swipe_left'] = true;
          setTimeout(() => delete this.gestures['swipe_left'], 100);
        }
      } else if (Math.abs(deltaY) > Math.abs(deltaX) && Math.abs(deltaY) > 50) {
        if (deltaY > 0) {
          this.gestures['swipe_down'] = true;
          setTimeout(() => delete this.gestures['swipe_down'], 100);
        } else {
          this.gestures['swipe_up'] = true;
          setTimeout(() => delete this.gestures['swipe_up'], 100);
        }
      }
    }
    this._notifyHooks(e, 'end');
  }

  /**
   * Notifies registered hooks about a touch event.
   * @param {TouchEvent} event - The event object.
   * @param {'start'|'move'|'end'} type - The event type.
   * @private
   */
  _notifyHooks(event, type) {
    try {
      this.hooks.forEach(h => h(event, type));
    } catch (err) {
      if (process.env.NODE_ENV === 'development') {
        debugWarn('Touch', `Error in touch hook (${type}):`, err);
      }
    }
  }

  /**
   * Checks if a specific gesture is currently active.
   * @param {string} gesture - The gesture to check (e.g., 'tap', 'swipe_left').
   * @returns {boolean} True if the gesture is active.
   */
  isGestureActive(gesture) {
    return !!this.gestures[gesture];
  }

  /**
   * Gets the current touches.
   * @returns {Touch[]} Array of current touches.
   */
  getTouches() {
    return this.touches;
  }

  /**
   * Registers a raw touch event hook.
   * @param {TouchHookCallback} cb - The callback function.
   */
  addHook(cb) {
    if (cb) this.hooks.push(cb);
  }

  /**
   * Removes a raw touch event hook.
   * @param {TouchHookCallback} cb - The callback function.
   */
  removeHook(cb) {
    const i = this.hooks.indexOf(cb);
    if (i >= 0) this.hooks.splice(i, 1);
  }
}
