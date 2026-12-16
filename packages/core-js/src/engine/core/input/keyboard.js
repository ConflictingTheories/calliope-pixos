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
 * @callback KeyboardHookCallback
 * @param {KeyboardEvent} event - The raw keyboard event.
 * @param {'down'|'up'} type - The type of event ('down' for keydown, 'up' for keyup).
 */

/**
 * Keyboard - Manages keyboard input for the game engine.
 * This class tracks active keys, provides methods to check key states,
 * and allows for custom hooks to be registered for raw keyboard events.
 */
export default class Keyboard {
  /**
   * Creates an instance of Keyboard.
   * @param {GLEngine} engine - The main game engine instance.
   * @returns {Keyboard} The singleton instance of the Keyboard manager.
   */
  constructor(engine) {
    // Ensure singleton instance
    if (!Keyboard._instance) {
      /** @type {string[]} */
      this.activeKeys = []; // Stores lowercase character codes of currently pressed keys
      /** @type {string[]} */
      this.activeCodes = []; // Stores `event.key` values of currently pressed keys
      /** @type {string[]} */
      this.justPressedKeys = []; // Keys that went down since the last per-frame snapshot
      /** @type {string[]} */
      this.justPressedCodes = []; // `event.key` values that went down since the last snapshot
      /** @type {KeyboardHookCallback[]} */
      this.hooks = []; // Registered callbacks for raw key events
      /** @type {boolean} */
      this.shift = false; // True if Shift key is currently pressed
      /** @type {GLEngine} */
      this.engine = engine;
      this._active = false;
      this._bound = false;
      this._handleKeyDown = this.onKeyDown.bind(this);
      this._handleKeyUp = this.onKeyUp.bind(this);
      this._handleBlur = this.resetKeys.bind(this);
      Keyboard._instance = this;
    } else if (engine) {
      // Singleton reuse: track the live engine (StrictMode remounts, players).
      Keyboard._instance.engine = engine;
    }
    return Keyboard._instance;
  }

  /**
   * Resets all currently held key states cleanly (e.g. on window blur or dispose).
   */
  resetKeys() {
    this.activeKeys = [];
    this.activeCodes = [];
    this.justPressedKeys = [];
    this.justPressedCodes = [];
    this.shift = false;
  }

  /**
   * Initializes keyboard event listeners on the window (idempotent).
   * This should be called once during engine setup.
   */
  init() {
    this._active = true;
    if (this._bound) return;
    window.addEventListener('keydown', this._handleKeyDown);
    window.addEventListener('keyup', this._handleKeyUp);
    window.addEventListener('blur', this._handleBlur);
    this._bound = true;
  }

  /**
   * Unregisters window keyboard listeners and clears key buffers (e.g. when closing SceneTest).
   */
  dispose() {
    if (this._bound) {
      window.removeEventListener('keydown', this._handleKeyDown);
      window.removeEventListener('keyup', this._handleKeyUp);
      window.removeEventListener('blur', this._handleBlur);
      this._bound = false;
    }
    this._active = false;
    this.hooks = [];
    this.resetKeys();
  }

  /**
   * Checks whether an event target belongs to a UI text input or code editor.
   * @param {*} target - Target.
   * @returns {boolean}
   */
  _isEditableTarget(target) {
    if (!target || typeof target !== 'object') return false;
    const tag = (target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
    if (target.isContentEditable) return true;
    if (
      typeof target.closest === 'function' &&
      target.closest('.monaco-editor, [contenteditable]')
    ) {
      return true;
    }
    return false;
  }

  /**
   * Handles the `keydown` event. Adds the pressed key to active lists and notifies hooks.
   * @param {KeyboardEvent} e - The keyboard event.
   */
  onKeyDown(e) {
    const inst = Keyboard._instance;
    if (!inst || !inst._active || inst._isEditableTarget(e.target)) return;

    // Prevent browser scrolling only for gameplay navigation keys while game session is active
    if (
      e.key === 'ArrowUp' ||
      e.key === 'ArrowDown' ||
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight' ||
      e.key === ' ' ||
      e.key === 'Tab'
    ) {
      e.preventDefault();
    }

    inst.shift = e.shiftKey;
    if (inst.engine?.isGameplayLocked?.()) return;

    const c = String.fromCharCode(e.keyCode).toLowerCase();
    if (inst.activeKeys.indexOf(c) < 0) {
      inst.activeKeys.push(c);
    }
    if (inst.activeCodes.indexOf(e.key) < 0) {
      inst.activeCodes.push(e.key);
    }
    if (!inst.justPressedKeys) inst.justPressedKeys = [];
    if (!inst.justPressedCodes) inst.justPressedCodes = [];
    if (!e.repeat) {
      if (inst.justPressedKeys.indexOf(c) < 0) {
        inst.justPressedKeys.push(c);
      }
      if (inst.justPressedCodes.indexOf(e.key) < 0) {
        inst.justPressedCodes.push(e.key);
      }
    }
    try {
      (inst.hooks || []).forEach(h => h(e, 'down'));
    } catch (err) {
      if (process.env.NODE_ENV === 'development') {
        console.warn('Error in keyboard hook (keydown):', err);
      }
    }
  }

  /**
   * Handles the `keyup` event. Removes the released key from active lists and notifies hooks.
   * @param {KeyboardEvent} e - The keyboard event.
   */
  onKeyUp(e) {
    const inst = Keyboard._instance;
    if (!inst) return;
    const c = String.fromCharCode(e.keyCode).toLowerCase();
    let index = inst.activeKeys.indexOf(c);
    if (index > -1) {
      inst.activeKeys.splice(index, 1);
    }
    // Remove from activeCodes (also clear opposite case so Shift+release never leaves a stuck key)
    const codesToClear =
      typeof e.key === 'string' && e.key.length === 1
        ? [e.key, e.key.toLowerCase(), e.key.toUpperCase()]
        : [e.key];
    for (const code of codesToClear) {
      index = inst.activeCodes.indexOf(code);
      if (index > -1) {
        inst.activeCodes.splice(index, 1);
      }
    }
    inst.shift = e.shiftKey;
    try {
      (inst.hooks || []).forEach(h => h(e, 'up'));
    } catch (err) {
      if (process.env.NODE_ENV === 'development') {
        console.warn('Error in keyboard hook (keyup):', err);
      }
    }
  }

  /**
   * Registers a raw key event hook.
   * @param {KeyboardHookCallback} cb - The callback function to register.
   */
  addHook(cb) {
    if (!cb) return;
    this.hooks = this.hooks || []; // Ensure hooks is initialized
    this.hooks.push(cb);
  }

  /**
   * Removes a previously registered raw key event hook.
   * @param {KeyboardHookCallback} cb - The callback function to remove.
   */
  removeHook(cb) {
    if (!cb || !this.hooks) return;
    const i = this.hooks.indexOf(cb);
    if (i >= 0) {
      this.hooks.splice(i, 1);
    }
  }

  /**
   * Checks if a specific key (by character) is currently pressed.
   * @param {string} key - The character of the key to check (e.g., 'w').
   * @returns {boolean} True if the key is currently pressed.
   */
  wasKeyPressed(key) {
    return !!this.justPressedKeys && this.justPressedKeys.includes(String(key).toLowerCase());
  }

  /**
   * Checks if a key (by `event.key` value) was pressed during this frame.
   * @param {string} code - The `event.key` value (e.g. 'ArrowUp').
   * @returns {boolean} True if the key went down this frame.
   */
  wasCodePressed(code) {
    return !!this.justPressedCodes && this.justPressedCodes.includes(code);
  }

  /**
   * Checks whether key pressed.
   * @param {string} key - Key.
   * @returns {boolean}
   */
  isKeyPressed(key) {
    return this.activeKeys.includes(key.toLowerCase());
  }

  /**
   * Checks if a specific key (by code, e.g., 'ArrowLeft') is currently pressed.
   * @param {string} code - The `key` property from a KeyboardEvent.
   * @returns {boolean} True if the key is currently pressed.
   */
  isCodePressed(code) {
    return this.activeCodes.includes(code);
  }

  /**
   * Returns the last pressed key from a provided list of keys.
   * @param {string} keys - A string of keys to check (e.g., 'wasd').
   * @returns {string|null} The last pressed key from the list, or null if none are pressed.
   */
  lastPressed(keys) {
    const lower = keys.toLowerCase();
    let max = null;
    let maxI = -1;
    for (let i = 0; i < lower.length; i++) {
      const k = lower[i];
      const index = Keyboard._instance.activeKeys.indexOf(k);
      if (index > maxI) {
        max = k;
        maxI = index;
      }
    }
    return max;
  }

  /**
   * Returns the last pressed key code (from `event.key`) that is not in the ignore list.
   * Note: This method modifies `activeCodes` by popping elements. Consider `peekLastPressedCode` for non-destructive check.
   * @param {string} [ignore=''] - A string of key codes to ignore.
   * @returns {string|null} The last pressed key code, or null if none are found or all are ignored.
   */
  lastPressedCode(ignore = '') {
    const lowerIgnore = ignore.toLowerCase();
    // Prefer single-press queue so held keys are not corrupted and taps are never dropped
    while (Keyboard._instance.justPressedCodes?.length > 0) {
      const next = Keyboard._instance.justPressedCodes.pop();
      if (lowerIgnore.indexOf(next.toLowerCase()) === -1) {
        return next;
      }
    }
    let last = null;
    while (Keyboard._instance.activeCodes.length > 0) {
      last = Keyboard._instance.activeCodes.pop();
      if (lowerIgnore.indexOf(last.toLowerCase()) === -1) {
        return last;
      }
    }
    return null;
  }

  /**
   * Returns the last pressed key (from `String.fromCharCode(e.keyCode)`) from the active keys list.
   * @returns {string|null} The last pressed key, or null if no keys are active.
   */
  lastPressedKey() {
    return Keyboard._instance.activeKeys[Keyboard._instance.activeKeys.length - 1] || null;
  }
}
