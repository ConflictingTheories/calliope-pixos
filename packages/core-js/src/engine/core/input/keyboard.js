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
      Keyboard._instance = this;
    } else if (engine) {
      // Singleton reuse: track the live engine (StrictMode remounts, players).
      Keyboard._instance.engine = engine;
    }
    return Keyboard._instance;
  }

  /**
   * Initializes keyboard event listeners on the window.
   * This should be called once during engine setup.
   */
  init() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  /**
   * Handles the `keydown` event. Adds the pressed key to active lists and notifies hooks.
   * @param {KeyboardEvent} e - The keyboard event.
   */
  onKeyDown(e) {
    e.preventDefault();
    const c = String.fromCharCode(e.keyCode).toLowerCase();
    if (Keyboard._instance.activeKeys.indexOf(c) < 0) {
      Keyboard._instance.activeKeys.push(c);
    }
    if (Keyboard._instance.activeCodes.indexOf(e.key) < 0) {
      Keyboard._instance.activeCodes.push(e.key);
    }
    // Record pressed-this-frame keys (consumed by ModeManager once per frame).
    // Only record the initial press, not OS key-repeat while held.
    if (!Keyboard._instance.justPressedKeys) Keyboard._instance.justPressedKeys = [];
    if (!Keyboard._instance.justPressedCodes) Keyboard._instance.justPressedCodes = [];
    if (Keyboard._instance.justPressedKeys.indexOf(c) < 0) {
      Keyboard._instance.justPressedKeys.push(c);
    }
    if (Keyboard._instance.justPressedCodes.indexOf(e.key) < 0) {
      Keyboard._instance.justPressedCodes.push(e.key);
    }
    Keyboard._instance.shift = e.shiftKey;
    // Notify hooks (debug / custom controls) about raw key event
    try {
      (Keyboard._instance.hooks || []).forEach(h => h(e, 'down'));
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
    const c = String.fromCharCode(e.keyCode).toLowerCase();
    let index = Keyboard._instance.activeKeys.indexOf(c);
    if (index > -1) {
      Keyboard._instance.activeKeys.splice(index, 1);
    }
    // Remove from activeCodes as well
    index = Keyboard._instance.activeCodes.indexOf(e.key);
    if (index > -1) {
      Keyboard._instance.activeCodes.splice(index, 1);
    }
    Keyboard._instance.shift = e.shiftKey;
    try {
      (Keyboard._instance.hooks || []).forEach(h => h(e, 'up'));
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
