import { debugWarn } from '../../utils/debugLogger.js';
/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * @typedef {object} MousePosition
 * @property {number} x - X coordinate.
 * @property {number} y - Y coordinate.
 */

/**
 * @typedef {object} MouseMovement
 * @property {number} x - X movement delta.
 * @property {number} y - Y movement delta.
 */

/**
 * @callback MouseHookCallback
 * @param {MouseEvent} event - The raw mouse event.
 * @param {'down'|'up'|'move'} type - The type of event.
 * @returns {void}
 */

/**
 * Mouse - Manages mouse input for the Pixos game engine.
 * Tracks button states, position, and movement, and allows custom hooks for raw events.
 */
export default class Mouse {
  /**
   * Creates an instance of Mouse bound to a specific engine.
   * @param {import('../index.js').default} engine - The main game engine instance.
   */
  constructor(engine) {
    /** @type {import('../index.js').default} */
    this.engine = engine;
    /** @type {boolean[]} */
    this.buttons = [false, false, false]; // Left, Middle, Right
    /** @type {boolean[]} */
    this.justClicked = [false, false, false]; // Latched clicks so fast taps aren't lost before update()
    /** @type {MousePosition} */
    this.position = { x: 0, y: 0 };
    /** @type {{ x: number, y: number }|null} Last DOM viewport client coordinates */
    this.clientPosition = null;
    /** @type {MouseMovement} */
    this.movement = { x: 0, y: 0 };
    /** @type {MouseHookCallback[]} */
    this._hooks = []; // raw mouse event hooks
    /** @type {{x:number,y:number,z:number}|null} */
    this.hoveredTile = null;
    /** @type {{x:number,y:number,z:number}|null} */
    this.clickedTile = null;
    /** @type {{kind:string,id:string|null,objId:number,x:number,y:number,z:number,worldX:number,worldY:number,worldZ:number}|null} */
    this.hoveredTarget = null;
    /** @type {{kind:string,id:string|null,objId:number,x:number,y:number,z:number,worldX:number,worldY:number,worldZ:number}|null} */
    this.clickedTarget = null;
    this._listenersBound = null;
    this._windowBound = false;
    this._resizeObserver = null;
    this._onDown = this.onMouseDown.bind(this);
    this._onUp = this.onMouseUp.bind(this);
    this._onMove = this.onMouseMove.bind(this);
    this._onWheel = this.onWheel.bind(this);
    this._onBlur = this._resetButtons.bind(this);
    this._onResize = () => {
      this._cachedRect = null;
    };
    this._cachedRect = null;
    this._pendingPickEvent = null;
    this._pickRafId = null;
    this._onContext = e => e.preventDefault();
  }

  _getCanvasRect(canvas) {
    if (!canvas || typeof canvas.getBoundingClientRect !== 'function') return null;
    if (!this._cachedRect) {
      this._cachedRect = canvas.getBoundingClientRect();
    }
    return this._cachedRect;
  }

  /**
   * Resets buttons.
   */
  _resetButtons() {
    this.buttons = [false, false, false];
    this.justClicked = [false, false, false];
  }

  /**
   * Initializes mouse event listeners on the canvas.
   * @returns {void}
   */
  init() {
    this.dispose();
    const canvas = this.engine?.hudCanvas || this.engine?.canvas;
    if (!canvas || typeof canvas.addEventListener !== 'function') return;
    canvas.addEventListener('mousedown', this._onDown);
    canvas.addEventListener('mousemove', this._onMove);
    canvas.addEventListener('wheel', this._onWheel, { passive: false });
    canvas.addEventListener('contextmenu', this._onContext);
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('mouseup', this._onUp);
      window.addEventListener('blur', this._onBlur);
      window.addEventListener('resize', this._onResize, { passive: true });
      window.addEventListener('scroll', this._onResize, { passive: true, capture: true });
      document?.addEventListener?.('fullscreenchange', this._onResize);
      this._windowBound = true;
    } else {
      canvas.addEventListener('mouseup', this._onUp);
    }
    if (typeof ResizeObserver === 'function') {
      try {
        this._resizeObserver = new ResizeObserver(this._onResize);
        this._resizeObserver.observe(canvas);
      } catch {
        this._resizeObserver = null;
      }
    }
    this._cachedRect = null;
    this._listenersBound = canvas;
  }

  /**
   * Removes mouse listeners and resets button/picking state.
   */
  dispose() {
    if (this._listenersBound) {
      this._listenersBound.removeEventListener('mousedown', this._onDown);
      this._listenersBound.removeEventListener('mouseup', this._onUp);
      this._listenersBound.removeEventListener('mousemove', this._onMove);
      this._listenersBound.removeEventListener('wheel', this._onWheel);
      this._listenersBound.removeEventListener('contextmenu', this._onContext);
      this._listenersBound = null;
    }
    if (this._windowBound && typeof window !== 'undefined') {
      window.removeEventListener('mouseup', this._onUp);
      window.removeEventListener('blur', this._onBlur);
      window.removeEventListener('resize', this._onResize);
      window.removeEventListener('scroll', this._onResize, { capture: true });
      document?.removeEventListener?.('fullscreenchange', this._onResize);
      this._windowBound = false;
    }
    if (this._resizeObserver) {
      try {
        this._resizeObserver.disconnect();
      } catch {
        // ignore
      }
      this._resizeObserver = null;
    }
    if (this._pickRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._pickRafId);
      this._pickRafId = null;
    }
    this._pendingPickEvent = null;
    this._cachedRect = null;
    this._resetButtons();
    this.hoveredTile = null;
    this.clickedTile = null;
    this.hoveredTarget = null;
    this.clickedTarget = null;
  }

  /**
   * Checks whether UI locked.
   * @returns {boolean}
   */
  _isUiLocked() {
    return Boolean(
      this.engine?.isGameplayLocked?.() ||
      this.engine?.isPickerLocked?.() ||
      this.engine?.uiFocus?.isPickerLocked?.()
    );
  }

  /**
   * Updates picked target (sprite, 3D object, or elevated tile) using the canonical
   * `ScenePicker` raycast so tiles, objects, and sprites always share identical ray math.
   * @param {Event} e - Pointer/mouse event.
   */
  _updatePickedTile(e) {
    const picker = this.engine?.scenePicker;
    const cam = this.engine?.renderManager?.camera;
    const zone = this.engine?.spritz?.world?.currentZone;
    const canvas = this.engine?.gl?.canvas || this.engine?.canvas || e.target;

    if (picker?.pickByClientPoint && zone && canvas) {
      const hit = picker.pickByClientPoint(e.clientX, e.clientY);
      if (hit && hit.cell) {
        const wx = hit.worldPos?.[0] ?? hit.cell.x + 0.5;
        const wy = hit.worldPos?.[1] ?? hit.cell.y + 0.5;
        const wz = hit.worldPos?.[2] ?? hit.cell.z ?? 0;
        this.hoveredTarget = {
          kind: hit.kind,
          id: hit.entityId || null,
          objId: hit.id || 0,
          x: hit.cell.x,
          y: hit.cell.y,
          z: hit.cell.z ?? 0,
          worldX: wx,
          worldY: wy,
          worldZ: wz,
        };
        this.hoveredTile = {
          x: hit.cell.x,
          y: hit.cell.y,
          z: hit.cell.z ?? 0,
          worldX: wx,
          worldY: wy,
          targetKind: hit.kind,
          targetId: hit.entityId || null,
        };
        return;
      }
      this.hoveredTarget = null;
      this.hoveredTile = null;
      return;
    }

    if (cam?.screenToTile && zone && canvas) {
      const tile = cam.screenToTile(e.clientX, e.clientY, canvas, zone);
      this.hoveredTile = tile;
      this.hoveredTarget = tile
        ? {
            kind: 'tile',
            id: null,
            objId: 0,
            x: tile.x,
            y: tile.y,
            z: tile.z ?? 0,
            worldX: tile.worldX ?? tile.x + 0.5,
            worldY: tile.worldY ?? tile.y + 0.5,
            worldZ: tile.z ?? 0,
          }
        : null;
    }
  }

  /**
   * Handles the `wheel` event for smooth camera zoom.
   * @param {WheelEvent} e
   */
  onWheel(e) {
    if (this._isUiLocked()) return;
    e.preventDefault();
    const cam = this.engine?.renderManager?.camera;
    if (cam?.zoom) {
      const step = Math.sign(e.deltaY) * 1.1;
      cam.zoom(step);
    }
  }

  /**
   * Handles the `mousedown` event.
   * @param {MouseEvent} e - The mouse event.
   * @returns {void}
   */
  onMouseDown(e) {
    if (this._isUiLocked()) return;
    e.preventDefault();
    const canvas = this.engine?.gl?.canvas || this.engine?.canvas || e.target;
    this._cachedRect =
      typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : null;
    const rect = this._cachedRect || {
      left: 0,
      top: 0,
      width: canvas.width || 1,
      height: canvas.height || 1,
    };
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    this.position.x = (e.clientX - rect.left) * scaleX;
    this.position.y = (e.clientY - rect.top) * scaleY;
    this.clientPosition = { x: e.clientX, y: e.clientY };
    if (e.button >= 0 && e.button < 3) {
      this.buttons[e.button] = true;
      this.justClicked[e.button] = true;
    }
    this._updatePickedTile(e);
    if (e.button === 0) {
      if (this.hoveredTile) this.clickedTile = { ...this.hoveredTile };
      if (this.hoveredTarget) this.clickedTarget = { ...this.hoveredTarget };
    }
    this._notifyHooks(e, 'down');
  }

  /**
   * Handles the `mouseup` event.
   * @param {MouseEvent} e - The mouse event.
   * @returns {void}
   */
  onMouseUp(e) {
    const canvas = this.engine?.gl?.canvas || this.engine?.canvas || e.target;
    if (canvas && typeof canvas.getBoundingClientRect === 'function') {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / Math.max(1, rect.width);
      const scaleY = canvas.height / Math.max(1, rect.height);
      this.position.x = (e.clientX - rect.left) * scaleX;
      this.position.y = (e.clientY - rect.top) * scaleY;
    }
    this.clientPosition = { x: e.clientX, y: e.clientY };
    if (e.button >= 0 && e.button < 3) {
      this.buttons[e.button] = false;
    }
    this._notifyHooks(e, 'up');
  }

  /**
   * Handles the `mousemove` event.
   * @param {MouseEvent} e - The mouse event.
   * @returns {void}
   */
  onMouseMove(e) {
    const canvas = this.engine?.gl?.canvas || this.engine?.canvas || e.target;
    const rect = this._getCanvasRect(canvas) || {
      left: 0,
      top: 0,
      width: canvas.width || 1,
      height: canvas.height || 1,
    };
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    const newX = (e.clientX - rect.left) * scaleX;
    const newY = (e.clientY - rect.top) * scaleY;
    this.movement.x = newX - this.position.x;
    this.movement.y = newY - this.position.y;
    this.position.x = newX;
    this.position.y = newY;
    this.clientPosition = { x: e.clientX, y: e.clientY };
    if (this._isUiLocked()) {
      this._notifyHooks(e, 'move');
      return;
    }
    // Right/middle mouse drag orbits camera yaw/pitch
    if (this.buttons[2] || this.buttons[1]) {
      const cam = this.engine?.renderManager?.camera;
      if (cam?.orbitBy) {
        cam.orbitBy(-this.movement.x * 0.35, this.movement.y * 0.25);
      }
    } else {
      this._pendingPickEvent = e;
      if (this._pickRafId === null && typeof requestAnimationFrame === 'function') {
        this._pickRafId = requestAnimationFrame(() => {
          this._pickRafId = null;
          const ev = this._pendingPickEvent;
          this._pendingPickEvent = null;
          if (ev && !this._isUiLocked()) {
            this._updatePickedTile(ev);
          }
        });
      } else if (typeof requestAnimationFrame !== 'function') {
        this._updatePickedTile(e);
      }
    }
    this._notifyHooks(e, 'move');
  }

  /**
   * Notifies registered hooks about a mouse event.
   * @param {MouseEvent} event - The event object.
   * @param {'down'|'up'|'move'} type - The event type.
   * @private
   * @returns {void}
   */
  _notifyHooks(event, type) {
    try {
      this._hooks.forEach(h => {
        try {
          h(event, type);
        } catch (errInner) {
          if (process.env.NODE_ENV === 'development')
            debugWarn('Mouse', 'Error in mouse hook callback:', errInner);
        }
      });
    } catch (err) {
      if (process.env.NODE_ENV === 'development') {
        debugWarn('Mouse', `Error while notifying mouse hooks (${type}):`, err);
      }
    }
  }

  /**
   * Checks if a specific mouse button is currently pressed.
   * @param {number|string} button - The button to check (0 for left, 1 for middle, 2 for right, or 'left', 'middle', 'right').
   * @returns {boolean} True if the button is pressed.
   */
  isButtonPressed(button) {
    const buttonMap = { left: 0, middle: 1, right: 2 };
    if (typeof button === 'string') {
      button = buttonMap[button];
    }
    return this.buttons[button] || false;
  }

  /**
   * Consumes a latched click event for a button so fast clicks between frames are never missed.
   * @param {number|string} button
   * @returns {boolean}
   */
  consumeClick(button) {
    const buttonMap = { left: 0, middle: 1, right: 2 };
    const idx = typeof button === 'string' ? buttonMap[button] : button;
    if (idx === undefined || !this.justClicked[idx]) return false;
    this.justClicked[idx] = false;
    return true;
  }

  /**
   * Gets the current mouse position.
   * @returns {MousePosition} The current position.
   */
  getPosition() {
    return this.position;
  }

  /**
   * Gets the latest mouse movement delta.
   * @returns {MouseMovement} The movement delta.
   */
  getMovement() {
    return this.movement;
  }

  /**
   * Registers a raw mouse event hook.
   * @param {MouseHookCallback} cb - The callback function.
   * @returns {void}
   */
  addHook(cb) {
    if (typeof cb === 'function') this._hooks.push(cb);
  }

  /**
   * Removes a raw mouse event hook.
   * @param {MouseHookCallback} cb - The callback function.
   * @returns {void}
   */
  removeHook(cb) {
    const i = this._hooks.indexOf(cb);
    if (i >= 0) this._hooks.splice(i, 1);
  }
}
