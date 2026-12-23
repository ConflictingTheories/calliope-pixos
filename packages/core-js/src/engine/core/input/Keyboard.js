import { debugWarn } from '../../utils/debugLogger.js';
/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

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
   * Creates an instance of Keyboard bound to a specific engine.
   * @param {GLEngine} engine - The main game engine instance.
   */
  constructor(engine) {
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
    /** @type {Set<string>} Currently held virtual keys injected by mobile HUD / touch controls */
    this._virtualKeys = new Set();
    this._active = false;
    this._bound = false;
    this._handleKeyDown = this.onKeyDown.bind(this);
    this._handleKeyUp = this.onKeyUp.bind(this);
    this._handleBlur = this.resetKeys.bind(this);
  }

  clearVirtualKeys() {
    if (!this._virtualKeys || this._virtualKeys.size === 0) return;
    const held = Array.from(this._virtualKeys);
    this._virtualKeys.clear();
    for (const rawKey of held) {
      this._applyVirtualKeyRelease(rawKey);
    }
  }

  _normalizeVirtualKey(rawKey) {
    if (!rawKey || typeof rawKey !== 'string') return null;
    const trimmed = rawKey.trim();
    if (!trimmed) return null;
    const lower = trimmed.toLowerCase();
    const map = {
      space: { charKey: ' ', codeKey: ' ', keyCode: 32 },
      ' ': { charKey: ' ', codeKey: ' ', keyCode: 32 },
      enter: { charKey: '\r', codeKey: 'Enter', keyCode: 13 },
      return: { charKey: '\r', codeKey: 'Enter', keyCode: 13 },
      esc: { charKey: '\u001b', codeKey: 'Escape', keyCode: 27 },
      escape: { charKey: '\u001b', codeKey: 'Escape', keyCode: 27 },
      tab: { charKey: '\t', codeKey: 'Tab', keyCode: 9 },
      shift: { charKey: 'shift', codeKey: 'Shift', keyCode: 16 },
      ctrl: { charKey: 'ctrl', codeKey: 'Control', keyCode: 17 },
      control: { charKey: 'ctrl', codeKey: 'Control', keyCode: 17 },
      alt: { charKey: 'alt', codeKey: 'Alt', keyCode: 18 },
      up: { charKey: 'arrowup', codeKey: 'ArrowUp', keyCode: 38 },
      arrowup: { charKey: 'arrowup', codeKey: 'ArrowUp', keyCode: 38 },
      down: { charKey: 'arrowdown', codeKey: 'ArrowDown', keyCode: 40 },
      arrowdown: { charKey: 'arrowdown', codeKey: 'ArrowDown', keyCode: 40 },
      left: { charKey: 'arrowleft', codeKey: 'ArrowLeft', keyCode: 37 },
      arrowleft: { charKey: 'arrowleft', codeKey: 'ArrowLeft', keyCode: 37 },
      right: { charKey: 'arrowright', codeKey: 'ArrowRight', keyCode: 39 },
      arrowright: { charKey: 'arrowright', codeKey: 'ArrowRight', keyCode: 39 },
      backspace: { charKey: 'backspace', codeKey: 'Backspace', keyCode: 8 },
      delete: { charKey: 'delete', codeKey: 'Delete', keyCode: 46 },
    };
    if (map[lower]) return map[lower];
    const ch = lower.length === 1 ? lower : lower[0];
    return {
      charKey: ch,
      codeKey: lower.length === 1 ? lower : trimmed,
      keyCode: ch.toUpperCase().charCodeAt(0),
    };
  }

  _applyVirtualKeyRelease(rawKey) {
    const norm = this._normalizeVirtualKey(rawKey);
    if (!norm) return;
    const { charKey, codeKey, keyCode } = norm;
    const idx = this.activeKeys.indexOf(charKey);
    if (idx > -1) this.activeKeys.splice(idx, 1);
    for (const c of [codeKey, codeKey.toLowerCase(), codeKey.toUpperCase()]) {
      const ci = this.activeCodes.indexOf(c);
      if (ci > -1) this.activeCodes.splice(ci, 1);
    }
    if (codeKey === 'Shift') this.shift = false;
    try {
      const evt = {
        key: codeKey,
        keyCode,
        shiftKey: this.shift,
        repeat: false,
        preventDefault() {},
      };
      (this.hooks || []).forEach(h => h(evt, 'up'));
    } catch {
      // ignore hook errors
    }
  }

  /**
   * Injects a virtual keyboard key press or release (for mobile hotkeys & overloaded keymaps).
   * @param {string} rawKey - Friendly key name ('h', '1', 'shift', 'space', etc.).
   * @param {boolean} active - True for keydown/held, false for keyup.
   */
  setVirtualKey(rawKey, active) {
    const norm = this._normalizeVirtualKey(rawKey);
    if (!norm) return;
    const token = norm.codeKey.toLowerCase();
    const isPressed = Boolean(active);

    if (!isPressed) {
      if (!this._virtualKeys?.has(token)) return;
      this._virtualKeys.delete(token);
      this._applyVirtualKeyRelease(rawKey);
      return;
    }

    const activeMenu = this.engine?.menuManager?.getActive?.();
    if (activeMenu && this.engine.menuManager.handleKeyDown?.(norm.codeKey)) {
      return;
    }
    if (this.engine?.isGameplayLocked?.()) {
      return;
    }

    const alreadyHeld = this._virtualKeys?.has(token);
    if (!this._virtualKeys) this._virtualKeys = new Set();
    this._virtualKeys.add(token);

    if (norm.codeKey === 'Shift') this.shift = true;
    if (this.activeKeys.indexOf(norm.charKey) < 0) {
      this.activeKeys.push(norm.charKey);
    }
    if (this.activeCodes.indexOf(norm.codeKey) < 0) {
      this.activeCodes.push(norm.codeKey);
    }
    if (!alreadyHeld) {
      if (!this.justPressedKeys) this.justPressedKeys = [];
      if (!this.justPressedCodes) this.justPressedCodes = [];
      if (this.justPressedKeys.indexOf(norm.charKey) < 0) {
        this.justPressedKeys.push(norm.charKey);
      }
      if (this.justPressedCodes.indexOf(norm.codeKey) < 0) {
        this.justPressedCodes.push(norm.codeKey);
      }
      try {
        const evt = {
          key: norm.codeKey,
          keyCode: norm.keyCode,
          shiftKey: this.shift,
          repeat: false,
          preventDefault() {},
        };
        (this.hooks || []).forEach(h => h(evt, 'down'));
      } catch {
        // ignore hook errors
      }
    }
  }

  /**
   * Resets all currently held key states (e.g. on window blur or dispose).
   */
  resetKeys() {
    this._virtualKeys?.clear?.();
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
    if (this._bound || typeof window === 'undefined') return;
    window.addEventListener('keydown', this._handleKeyDown);
    window.addEventListener('keyup', this._handleKeyUp);
    window.addEventListener('blur', this._handleBlur);
    this._bound = true;
  }

  /**
   * Unregisters window keyboard listeners and clears key buffers (e.g. when closing SceneTest).
   */
  dispose() {
    if (this._bound && typeof window !== 'undefined') {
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
    if (!this._active || this._isEditableTarget(e.target)) return;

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

    this.shift = e.shiftKey;

    // Route keyboard navigation directly to an active MenuManager overlay before
    // the gameplay lock guard drops the keystroke.
    const activeMenu = this.engine?.menuManager?.getActive?.();
    if (activeMenu && !e.repeat && this.engine.menuManager.handleKeyDown?.(e.key)) {
      e.preventDefault();
      this.justPressedKeys.length = 0;
      this.justPressedCodes.length = 0;
      return;
    }

    if (this.engine?.isGameplayLocked?.()) {
      this.justPressedKeys.length = 0;
      this.justPressedCodes.length = 0;
      return;
    }

    const c = String.fromCharCode(e.keyCode).toLowerCase();
    if (this.activeKeys.indexOf(c) < 0) {
      this.activeKeys.push(c);
    }
    if (this.activeCodes.indexOf(e.key) < 0) {
      this.activeCodes.push(e.key);
    }
    if (!this.justPressedKeys) this.justPressedKeys = [];
    if (!this.justPressedCodes) this.justPressedCodes = [];
    if (!e.repeat) {
      if (this.justPressedKeys.indexOf(c) < 0) {
        this.justPressedKeys.push(c);
      }
      if (this.justPressedCodes.indexOf(e.key) < 0) {
        this.justPressedCodes.push(e.key);
      }
    }
    try {
      (this.hooks || []).forEach(h => h(e, 'down'));
    } catch (err) {
      if (process.env.NODE_ENV === 'development') {
        debugWarn('Keyboard', 'Error in keyboard hook (keydown):', err);
      }
    }
  }

  /**
   * Handles the `keyup` event. Removes the released key from active lists and notifies hooks.
   * @param {KeyboardEvent} e - The keyboard event.
   */
  onKeyUp(e) {
    const c = String.fromCharCode(e.keyCode).toLowerCase();
    let index = this.activeKeys.indexOf(c);
    if (index > -1) {
      this.activeKeys.splice(index, 1);
    }
    // Remove from activeCodes (also clear opposite case so Shift+release never leaves a stuck key)
    const codesToClear =
      typeof e.key === 'string' && e.key.length === 1
        ? [e.key, e.key.toLowerCase(), e.key.toUpperCase()]
        : [e.key];
    for (const code of codesToClear) {
      index = this.activeCodes.indexOf(code);
      if (index > -1) {
        this.activeCodes.splice(index, 1);
      }
    }
    this.shift = e.shiftKey;
    try {
      (this.hooks || []).forEach(h => h(e, 'up'));
    } catch (err) {
      if (process.env.NODE_ENV === 'development') {
        debugWarn('Keyboard', 'Error in keyboard hook (keyup):', err);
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
      const index = this.activeKeys.indexOf(k);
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
    while (this.justPressedCodes?.length > 0) {
      const next = this.justPressedCodes.pop();
      if (lowerIgnore.indexOf(next.toLowerCase()) === -1) {
        return next;
      }
    }
    let last = null;
    while (this.activeCodes.length > 0) {
      last = this.activeCodes.pop();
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
    return this.activeKeys[this.activeKeys.length - 1] || null;
  }
}
