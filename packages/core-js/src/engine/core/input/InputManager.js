/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import Keyboard from './Keyboard.js';
import Mouse from './Mouse.js';
import Touch from './Touch.js';
import Gamepad from './Gamepad.js';
import { ActionLoader, EventLoader } from '../../utils/loaders/index.js';
import { Vector } from '../../utils/math/vector.js';
import { Direction } from '../../utils/enums.js';
import { debugWarn } from '../../utils/debugLogger.js';

const KNOWN_AVATAR_ACTIONS = new Set([
  'animate',
  'changezone',
  'dialogue',
  'face',
  'greeting',
  'interact',
  'move',
  'patrol',
  'prompt',
  'script',
]);

/**
 * @typedef {object} ActionMapping
 * @property {string} [keyboard] - Keyboard key for the action.
 * @property {string} [mouse] - Mouse button for the action.
 * @property {string} [touch] - Touch gesture for the action.
 */

/**
 * @typedef {object} ModeMappings
 * @property {Object.<string, ActionMapping>} actions - Action mappings for the mode.
 */

/**
 * InputManager - Centralized input handling for keyboard, mouse, touch, and virtual HUD controls.
 * Supports mode-specific action mappings and hooks for scripting.
 */
export default class InputManager {
  /**
   * Creates an instance of InputManager bound to a specific engine.
   * @param {import('../index.js').default} engine - The main game engine instance.
   */
  constructor(engine) {
    /** @type {import('../index.js').default} */
    this.engine = engine;
    /** @type {Keyboard} */
    this.keyboard = new Keyboard(engine);
    /** @type {Mouse} */
    this.mouse = new Mouse(engine);
    /** @type {Touch} */
    this.touch = new Touch(engine);
    /** @type {Gamepad} */
    this.gamepad = new Gamepad(engine);
    /** @type {object|null} */
    this._manifestControls = null;
    /** @type {Object.<string, ModeMappings>} */
    this.mappings = {}; // Mode-specific mappings
    /** @type {Object.<string, function[]>} */
    this.hooks = {}; // Action hooks for scripting
    /** @type {string} */
    this.currentMode = 'default';
    /** @type {Object.<string, boolean>} */
    this.actionStates = {}; // Current state of actions
    /** @type {Object.<string, number>} */
    this.lastActionTime = {}; // Timestamp of last action trigger
    /** @type {Object.<string, boolean>} */
    this.actionPressed = {}; // True on the frame the action was first pressed
    /** @type {Object.<string, boolean>} Virtual HUD overlay button/keypad states */
    this.virtualActions = {};
    /** @type {Object.<string, {x: number, y: number}>} Virtual HUD analog stick axes */
    this.virtualAxes = {};
    /** @type {Set<string>} Keys held during flushTransientInput that must be released before re-triggering */
    this._suppressedKeys = new Set();
    /** @type {Set<string>} Codes held during flushTransientInput that must be released before re-triggering */
    this._suppressedCodes = new Set();
    /** @type {Map<string, number>} Action -> timestamp (ms) of most recent rising edge for input buffering */
    this._actionBuffers = new Map();
    /** @type {number} Default input buffer window in milliseconds */
    this.defaultBufferMs = 150;
    /** @type {Map<string, Object.<string, ActionMapping>>} Cached merged actions per mode */
    this._mergedActionsCache = new Map();
  }

  /**
   * Initializes the InputManager.
   */
  init() {
    this.currentMode = 'default';
    this.actionStates = {};
    this.actionPressed = {};
    this._suppressedKeys = new Set();
    this._suppressedCodes = new Set();
    this.keyboard.init();
    this.mouse.init();
    this.touch.init();
    this.gamepad.init();
    // Set default mappings (keyboard + gamepad + mouse + touch)
    this.setModeMappings('default', {
      actions: {
        move_up: { keyboard: 'w', gamepad: 'move_up', touch: 'swipe_up' },
        move_down: { keyboard: 's', gamepad: 'move_down', touch: 'swipe_down' },
        move_left: { keyboard: 'a', gamepad: 'move_left', touch: 'swipe_left' },
        move_right: { keyboard: 'd', gamepad: 'move_right', touch: 'swipe_right' },
        up: { keyboard: ['ArrowUp', 'w'], gamepad: 'move_up' },
        down: { keyboard: ['ArrowDown', 's'], gamepad: 'move_down' },
        left: { keyboard: ['ArrowLeft', 'a'], gamepad: 'move_left' },
        right: { keyboard: ['ArrowRight', 'd'], gamepad: 'move_right' },
        interact: { keyboard: 'k', gamepad: 'a', touch: 'tap' },
        confirm: { keyboard: ['Enter', 'e'], gamepad: 'a', touch: 'tap' },
        cancel: { keyboard: 'Escape', gamepad: 'b' },
        attack: { keyboard: 'j', gamepad: 'x' },
        attack_light: { keyboard: ['j', ' '], gamepad: 'x' },
        attack_heavy: { keyboard: 'k', gamepad: 'r1' },
        attack_thrust: { keyboard: 'f', gamepad: 'r2' },
        dodge: { keyboard: 'Shift', gamepad: 'b' },
        dash: { keyboard: 'Shift', gamepad: 'b' },
        parry: { keyboard: ['l', 'q'], gamepad: 'l1' },
        heal: { keyboard: 'h', gamepad: 'y' },
        jump: { keyboard: ' ', gamepad: 'y' },
        start: { keyboard: 'Escape', gamepad: 'start' },
        pause: { keyboard: 'Escape', gamepad: 'start' },
        select_btn: { keyboard: 'Tab', gamepad: 'select' },
        switch_unit: { keyboard: 'Tab', gamepad: 'r1' },
        inventory: { keyboard: 'i', gamepad: 'select' },
        undo: { keyboard: 'z', gamepad: 'b' },
        reset: { keyboard: 'r', gamepad: 'select' },
        noir_vision: { keyboard: 'n', gamepad: 'r1' },
        case_board: { keyboard: 'c', gamepad: 'select' },
        deduce: { keyboard: 'e', gamepad: 'y' },
        codex_menu: { keyboard: 'c', gamepad: 'select' },
        chamber_menu: { keyboard: 'c', gamepad: 'select' },
        oracle_hint: { keyboard: 'h', gamepad: 'y' },
        next_chamber: { keyboard: 'n', gamepad: 'r1' },
        switch_scene: { keyboard: 'Tab', gamepad: 'r1' },
        select: { mouse: 'left', touch: 'tap' },
        select_right: { mouse: 'right' },
        camera_pan_left: { keyboard: 'ArrowLeft' },
        camera_pan_right: { keyboard: 'ArrowRight' },
        camera_pan_up: { keyboard: 'ArrowUp' },
        camera_pan_down: { keyboard: 'ArrowDown' },
        camera_zoom_in: { keyboard: ['[', '='], gamepad: 'rstick_up' },
        camera_zoom_out: { keyboard: [']', '-'], gamepad: 'rstick_down' },
        camera_rotate_left: { keyboard: 'z', gamepad: ['l1', 'rstick_left'] },
        camera_rotate_right: { keyboard: 'x', gamepad: ['r1', 'rstick_right'] },
        cam_left: { keyboard: 'q', gamepad: 'l1' },
        cam_right: { keyboard: 'e', gamepad: 'r1' },
        cam_pitch: { keyboard: 'v', gamepad: 'r3' },
        menu: { keyboard: 'm', gamepad: 'start' },
        run: { keyboard: 'r', gamepad: 'l2' },
        secondary: { keyboard: 'f', gamepad: 'r2' },
        bind_camera: { keyboard: 'b' },
        fixed_camera: { keyboard: 'c' },
        help: { keyboard: 'h', gamepad: 'select' },
        chat: { keyboard: ' ' },
        clear_speech: { keyboard: 'Escape', gamepad: 'b' },
        patrol: { keyboard: 'p' },
        dance: { keyboard: 'u' },
        height_up: { keyboard: 'y' },
        height_down: { keyboard: 'f' },
      },
    });
  }

  /**
   * Sets action mappings for a specific mode.
   * @param {string} mode - The mode name.
   * @param {ModeMappings} mappings - The mappings for the mode.
   */
  setModeMappings(mode, mappings) {
    if (!mappings) return;
    if (mappings.actions) {
      this.mappings[mode] = mappings;
      this._mergedActionsCache.clear();
      return;
    }
    const normalizeKey = k => {
      if (typeof k !== 'string') return k;
      if (/^Key([A-Z])$/.test(k)) return RegExp.$1.toLowerCase();
      if (k === 'Space') return ' ';
      return k;
    };
    const defaultActions = this.mappings['default']?.actions || {};
    const actions = {};
    for (const [action, keys] of Object.entries(mappings)) {
      if (keys === null || keys === false) {
        actions[action] = null;
        continue;
      }
      const base = defaultActions[action] || {};
      if (Array.isArray(keys)) {
        actions[action] = { ...base, keyboard: keys.map(normalizeKey) };
      } else if (typeof keys === 'string') {
        actions[action] = { ...base, keyboard: normalizeKey(keys) };
      } else if (keys && typeof keys === 'object') {
        actions[action] = { ...base, ...keys };
      }
    }
    this.mappings[mode] = { actions };
    this._mergedActionsCache.clear();
  }

  /**
   * Returns cached merged action mappings (`default` + active `mode`).
   * @private
   * @param {string} mode
   * @returns {Object.<string, ActionMapping>}
   */
  _getMergedActions(mode) {
    const key = mode || 'default';
    let cached = this._mergedActionsCache.get(key);
    if (!cached) {
      const modeMappings =
        this.mappings[key] || this.mappings[this.currentMode] || this.mappings['default'];
      cached = { ...this.mappings['default']?.actions, ...modeMappings?.actions };
      this._mergedActionsCache.set(key, cached);
    }
    return cached;
  }

  /**
   * Hoisted keyboard binding evaluator avoiding per-frame closure allocations.
   * @private
   * @param {string|string[]} key
   * @returns {boolean}
   */
  _checkKeyboard(key) {
    if (Array.isArray(key)) {
      for (let i = 0; i < key.length; i++) {
        if (this._checkKeyboard(key[i])) return true;
      }
      return false;
    }
    if (typeof key !== 'string') return false;
    if (key.length > 1) {
      if (this._suppressedCodes?.has(key)) return false;
      return this.keyboard.isCodePressed(key) || !!this.keyboard.wasCodePressed?.(key);
    }
    if (this._suppressedKeys?.has(key.toLowerCase())) return false;
    return this.keyboard.isKeyPressed(key) || !!this.keyboard.wasKeyPressed?.(key);
  }

  /**
   * Registers a hook for an action.
   * @param {string} action - The action name.
   * @param {function} callback - The callback function.
   */
  addActionHook(action, callback) {
    if (!this.hooks[action]) {
      this.hooks[action] = [];
    }
    this.hooks[action].push(callback);
  }

  /**
   * Registers a custom action hook for scripting.
   * @param {string} action - The action name.
   * @param {function} hook - The hook function to call when action is triggered.
   */
  registerActionHook(action, hook) {
    this.addActionHook(action, hook);
  }

  /**
   * Removes a hook for an action.
   * @param {string} action - The action name.
   * @param {function} callback - The callback function to remove.
   */
  removeActionHook(action, callback) {
    if (this.hooks[action]) {
      const index = this.hooks[action].indexOf(callback);
      if (index > -1) {
        this.hooks[action].splice(index, 1);
      }
    }
  }

  /**
   * Sets a virtual HUD keypad or overlay button state (e.g. 'move_up', 'interact', 'menu', or 'key:h').
   * @param {string} action
   * @param {boolean} active
   */
  setVirtualAction(action, active) {
    if (!action) return;
    const pressed = Boolean(active);
    this.virtualActions[action] = pressed;
    if (typeof action === 'string' && action.startsWith('key:')) {
      this.setVirtualKey(action.slice(4), pressed);
    }
  }

  /**
   * Injects a virtual keyboard key state so mobile hotkeys can trigger script keybinds
   * (`pixos.input_pressed` / `pixos.input_down`) directly.
   * @param {string} key
   * @param {boolean} active
   */
  setVirtualKey(key, active) {
    if (!key) return;
    this.keyboard?.setVirtualKey?.(key, Boolean(active));
  }

  /**
   * Sets a virtual HUD analog stick axis vector (e.g. 'move', nx, ny in [-1..1]).
   * @param {string} name
   * @param {number} x
   * @param {number} y
   */
  setVirtualAxis(name, x, y) {
    if (!name) return;
    this.virtualAxes[name] = {
      x: Math.max(-1, Math.min(1, Number(x) || 0)),
      y: Math.max(-1, Math.min(1, Number(y) || 0)),
    };
  }

  /**
   * Returns the current virtual HUD analog stick axis vector for `name`.
   * @param {string} name
   * @returns {{ x: number, y: number }}
   */
  getVirtualAxis(name) {
    return this.virtualAxes[name] || { x: 0, y: 0 };
  }

  /**
   * Clears all held virtual HUD overlay inputs (e.g. on blur or mode transition).
   */
  clearVirtualActions() {
    this.virtualActions = {};
    this.virtualAxes = {};
    this.keyboard?.clearVirtualKeys?.();
  }

  /**
   * Flushes transient edge-triggered inputs (just-pressed keys, action edges,
   * clicked tiles, and virtual actions) so opening or dismissing a modal UI
   * cannot leak its trigger key/click into the next gameplay frame.
   */
  flushTransientInput() {
    this.actionStates = {};
    this.actionPressed = {};
    this.virtualActions = {};
    this.virtualAxes = {};
    this.keyboard?.clearVirtualKeys?.();
    this._actionBuffers?.clear?.();
    if (!this._suppressedKeys) this._suppressedKeys = new Set();
    if (!this._suppressedCodes) this._suppressedCodes = new Set();
    if (this.keyboard) {
      if (Array.isArray(this.keyboard.activeKeys)) {
        for (const k of this.keyboard.activeKeys) {
          if (typeof k === 'string') this._suppressedKeys.add(k.toLowerCase());
        }
      }
      if (Array.isArray(this.keyboard.activeCodes)) {
        for (const c of this.keyboard.activeCodes) {
          if (typeof c === 'string') this._suppressedCodes.add(c);
        }
      }
      if (Array.isArray(this.keyboard.justPressedKeys)) this.keyboard.justPressedKeys.length = 0;
      if (Array.isArray(this.keyboard.justPressedCodes)) this.keyboard.justPressedCodes.length = 0;
    }
    if (this.mouse) {
      this.mouse.clickedTile = null;
      this.mouse.consumeClick?.('left');
      this.mouse.consumeClick?.('right');
    }
  }

  _pruneSuppressedKeyboard() {
    if (this._suppressedKeys?.size && this.keyboard) {
      for (const k of Array.from(this._suppressedKeys)) {
        if (!this.keyboard.isKeyPressed?.(k)) {
          this._suppressedKeys.delete(k);
        }
      }
    }
    if (this._suppressedCodes?.size && this.keyboard) {
      for (const c of Array.from(this._suppressedCodes)) {
        if (!this.keyboard.isCodePressed?.(c)) {
          this._suppressedCodes.delete(c);
        }
      }
    }
  }

  /**
   * Updates the current state.
   */
  update() {
    this._pruneSuppressedKeyboard();
    this.gamepad?.poll?.();
    // Route gamepad navigation directly to MenuManager while a menu is open
    if (this.engine?.menuManager?.getActive?.() && this.gamepad) {
      this.engine.menuManager.handleGamepadInput?.(this.gamepad);
    }
    if (this.engine?.isGameplayLocked?.()) {
      for (const action in this.actionStates) {
        this.actionStates[action] = false;
        this.actionPressed[action] = false;
      }
      if (this.keyboard) {
        if (Array.isArray(this.keyboard.justPressedKeys)) this.keyboard.justPressedKeys.length = 0;
        if (Array.isArray(this.keyboard.justPressedCodes))
          this.keyboard.justPressedCodes.length = 0;
      }
      return;
    }

    const actionMenuOpen = Boolean(this.engine?.uiFocus?.isActionMenuOpen?.());
    const activeMode = this.engine?.modeManager?.getMode?.() || this.currentMode;
    const actions = this._getMergedActions(activeMode);

    // Update action states
    for (const action in actions) {
      const mapping = actions[action];
      if (!mapping) continue;
      // While an action menu is open, suppress movement/attack/interact actions so
      // menu navigation keys never leak into sprite movement or attacks.
      if (
        actionMenuOpen &&
        action !== 'switch_unit' &&
        action !== 'cam_left' &&
        action !== 'cam_right'
      ) {
        this.actionStates[action] = false;
        this.actionPressed[action] = false;
        continue;
      }
      let active = false;

      if (mapping.keyboard && this._checkKeyboard(mapping.keyboard)) {
        active = true;
      }
      if (mapping.gamepad && this.gamepad?.isButtonPressed?.(mapping.gamepad)) {
        active = true;
      }
      if (
        mapping.mouse &&
        (this.mouse.isButtonPressed(mapping.mouse) || this.mouse.consumeClick?.(mapping.mouse))
      ) {
        active = true;
      }
      if (mapping.touch && this.touch.isGestureActive(mapping.touch)) {
        active = true;
      }
      if (this.virtualActions?.[action]) {
        active = true;
      }

      const wasActive = this.actionStates[action];
      this.actionStates[action] = active;
      this.actionPressed[action] = active && !wasActive;

      // Trigger hooks for single-press events (rising edge) & record input buffer timestamp
      if (active && !wasActive) {
        const now = performance.now();
        this.lastActionTime[action] = now;
        this._actionBuffers.set(action, now);
        if (this.hooks[action]) {
          this.hooks[action].forEach(hook => hook(action, this.currentMode));
        }
      }
    }
  }

  /**
   * Checks if an action is currently active.
   * @param {string} action - The action name.
   * @returns {boolean} True if the action is active.
   */
  isActionActive(action) {
    return !!this.actionStates[action];
  }

  /**
   * Checks if an action was pressed this frame.
   * @param {string} action - The action name.
   * @returns {boolean} True if the action was pressed this frame.
   */
  isActionPressed(action) {
    return !!this.actionPressed[action];
  }

  /**
   * Manually records an action press into the input buffer.
   * @param {string} action - Action name.
   * @param {number} [nowMs] - Optional timestamp override (ms).
   */
  bufferAction(action, nowMs = performance.now()) {
    if (!action) return;
    this._actionBuffers.set(action, nowMs);
  }

  /**
   * Checks whether an action was pressed within the given buffer window (without consuming it).
   * @param {string} action - Action name.
   * @param {number} [windowMs] - Buffer window in ms (default: 150).
   * @param {number} [nowMs] - Optional timestamp override (ms).
   * @returns {boolean}
   */
  isActionBuffered(action, windowMs = this.defaultBufferMs, nowMs = performance.now()) {
    if (this.actionPressed[action]) return true;
    const ts = this._actionBuffers.get(action);
    if (ts === undefined) return false;
    if (nowMs - ts <= Math.max(0, Number(windowMs) || 0)) return true;
    this._actionBuffers.delete(action);
    return false;
  }

  /**
   * Consumes a buffered action if pressed within `windowMs`, returning true once.
   * @param {string} action - Action name.
   * @param {number} [windowMs] - Buffer window in ms (default: 150).
   * @param {number} [nowMs] - Optional timestamp override (ms).
   * @returns {boolean}
   */
  consumeBufferedAction(action, windowMs = this.defaultBufferMs, nowMs = performance.now()) {
    if (!this.isActionBuffered(action, windowMs, nowMs)) return false;
    this._actionBuffers.delete(action);
    this.actionPressed[action] = false;
    return true;
  }

  /**
   * Clears all pending buffered actions.
   */
  clearBufferedActions() {
    this._actionBuffers.clear();
  }

  /**
   * Triggers tactile haptic feedback on connected gamepads (dual-rumble) or mobile devices.
   * Safe no-op in headless/unsupported environments.
   * @param {number|object} [intensityOrOpts=0.5] - Intensity (0..1) or options object.
   * @param {number} [durationMs=80] - Duration in milliseconds.
   * @returns {boolean} True if a haptic actuator or vibration API was invoked.
   */
  triggerHaptics(intensityOrOpts = 0.5, durationMs = 80) {
    const opts =
      typeof intensityOrOpts === 'object' && intensityOrOpts !== null
        ? intensityOrOpts
        : { intensity: intensityOrOpts, durationMs };
    const clamp01 = v => Math.max(0, Math.min(1, Number(v)));
    const base = Number.isFinite(Number(opts.intensity)) ? clamp01(opts.intensity) : 0.5;
    const weak = Number.isFinite(Number(opts.weakMagnitude))
      ? clamp01(opts.weakMagnitude)
      : base * 0.65;
    const strong = Number.isFinite(Number(opts.strongMagnitude))
      ? clamp01(opts.strongMagnitude)
      : base;
    const dur = Math.max(
      10,
      Math.min(2000, Math.round(Number(opts.durationMs ?? durationMs) || 80))
    );
    let triggered = false;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
        const pads = navigator.getGamepads() || [];
        for (const pad of pads) {
          const act = pad?.vibrationActuator;
          if (act && typeof act.playEffect === 'function') {
            act.playEffect('dual-rumble', {
              startDelay: 0,
              duration: dur,
              weakMagnitude: weak,
              strongMagnitude: strong,
            });
            triggered = true;
          }
        }
      }
      if (
        !triggered &&
        typeof navigator !== 'undefined' &&
        typeof navigator.vibrate === 'function'
      ) {
        navigator.vibrate(dur);
        triggered = true;
      }
    } catch {
      return false;
    }
    return triggered;
  }

  /**
   * Sets the current input mode and notifies the mode manager.
   * @param {string} mode - The mode to switch to.
   */
  setMode(mode) {
    if (this.mappings[mode] || mode === 'default' || this.engine?.modeManager?.registered?.[mode]) {
      this.currentMode = mode;
      // Notify engine to update mode manager only when it isn't already on this mode
      const currentActiveMode =
        typeof this.engine?.modeManager?.getMode === 'function'
          ? this.engine.modeManager.getMode()
          : this.engine?.modeManager?.currentMode?.name;
      if (
        this.engine &&
        this.engine.modeManager &&
        typeof this.engine.modeManager.set === 'function' &&
        currentActiveMode !== mode
      ) {
        this.engine.modeManager.set(mode);
      }
    } else {
      debugWarn('InputManager', `Input mode "${mode}" not found, staying in "${this.currentMode}"`);
    }
  }

  /**
   * @param {number} time - The current time.
   * @returns {boolean} True if input was handled by the mode, false otherwise.
   */
  handleInput(time) {
    if (!this.engine || !this.engine.modeManager) return false;
    return this.engine.modeManager.handleInput(time);
  }

  /**
   * Gets the last pressed key or button for an action.
   * @param {string} action - The action name.
   * @returns {string|null} The input that triggered the action.
   */
  getActionInput(action) {
    const modeMappings = this.mappings[this.currentMode] || this.mappings['default'];
    const mapping = modeMappings.actions[action];
    if (!mapping) return null;

    if (mapping.keyboard && this._checkKeyboard(mapping.keyboard)) {
      return (
        'keyboard:' + (Array.isArray(mapping.keyboard) ? mapping.keyboard[0] : mapping.keyboard)
      );
    }
    if (mapping.gamepad && this.gamepad?.isButtonPressed?.(mapping.gamepad)) {
      return 'gamepad:' + (Array.isArray(mapping.gamepad) ? mapping.gamepad[0] : mapping.gamepad);
    }
    if (mapping.mouse && this.mouse.isButtonPressed(mapping.mouse)) {
      return 'mouse:' + mapping.mouse;
    }
    if (mapping.touch && this.touch.isGestureActive(mapping.touch)) {
      return 'touch:' + mapping.touch;
    }
    return null;
  }

  /**
   * Gets the current mode.
   * @returns {string} The current mode.
   */
  getMode() {
    return this.currentMode;
  }

  /**
   * Gets the appropriate action for the avatar based on current input and mode mappings.
   * @param {Avatar} avatar - The avatar to get action for.
   * @returns {Promise<Action|null>|null} Action to perform or null.
   */
  getAvatarAction(avatar) {
    if (this.engine?.isGameplayLocked?.()) return null;
    const modeMappings = this.mappings[this.currentMode] || this.mappings['default'];
    const actions = { ...this.mappings['default']?.actions, ...modeMappings?.actions };

    // Check for other actions based on mappings
    for (const action in actions) {
      if (this.isActionActive(action)) {
        // Map action names to avatar methods
        switch (action) {
          case 'menu': {
            const mm = this.engine?.menuManager;
            const defaultMenuId = mm?.menus?.has?.('pause') ? 'pause' : 'main';
            const menuId = actions.menu?.menuId || defaultMenuId;
            const hasMenu =
              mm?.menus instanceof Map ? mm.menus.has(menuId) : Boolean(mm?.menus?.[menuId]);
            if (mm && hasMenu) {
              mm.show(menuId);
              return null;
            }
            if (this.engine?.hud?.inventoryUI?.toggle && actions.menu?.openInventory) {
              this.engine.hud.inventoryUI.toggle();
              return null;
            }
            const customItems = actions.menu?.items;
            if (customItems && typeof customItems === 'object') {
              return avatar.openMenu(customItems, Object.keys(customItems));
            }
            return avatar.openMenu(
              {
                resume: {
                  text: 'Resume',
                  x: 80,
                  y: 80,
                  w: 180,
                  h: 44,
                  colours: { top: '#1e293b', bottom: '#334155', background: '#0f172a' },
                  trigger: menu => {
                    menu.completed = true;
                  },
                },
                inventory: {
                  text: 'Inventory',
                  x: 80,
                  y: 132,
                  w: 180,
                  h: 44,
                  colours: { top: '#1e293b', bottom: '#334155', background: '#0f172a' },
                  trigger: menu => {
                    menu.completed = true;
                    this.engine?.hud?.inventoryUI?.toggle?.();
                  },
                },
              },
              ['resume', 'inventory']
            );
          }
          case 'patrol':
          case 'run':
            return null;
          case 'interact':
            return ActionLoader.load(
              this.engine,
              'interact',
              [avatar.pos.toArray(), avatar.facing, avatar.zone.world],
              avatar
            );
          case 'help':
            return ActionLoader.load(
              this.engine,
              'dialogue',
              ['Welcome! You pressed help! Press Escape to close', false, { autoclose: true }],
              avatar
            );
          case 'clear_speech':
            if (typeof avatar.hideBubble === 'function') {
              avatar.hideBubble();
              return null;
            }
            return avatar.speech?.clearHud?.() || null;
          case 'chat': {
            const world = avatar.zone?.world || this.engine?.spritz?.world || this.engine?.world;
            if (world && typeof world.openChat === 'function') {
              world.openChat();
              return null;
            }
            return ActionLoader.load(
              this.engine,
              'prompt',
              [{}, [], false, { autoclose: false }],
              avatar
            );
          }
          case 'move_up':
          case 'move_down':
          case 'move_left':
          case 'move_right': {
            const rawX =
              (this.isActionActive('move_right') ? 1 : 0) -
              (this.isActionActive('move_left') ? 1 : 0);
            const rawY =
              (this.isActionActive('move_down') ? 1 : 0) - (this.isActionActive('move_up') ? 1 : 0);
            if (!rawX && !rawY) break;
            const cfg = avatar.resolveMovementConfig
              ? avatar.resolveMovementConfig(avatar)
              : { mode: 'snap-to-tile', basis: 'tile', diagonals: true, speed: 3.5 };
            const cam = this.engine?.renderManager?.camera;
            const [wx, wy] = Direction.resolveMovementVector(
              rawX,
              rawY,
              cfg.basis,
              cam?.cameraDir || 'N',
              cam?.getEffectiveYawDeg?.() ?? null,
              cfg.diagonals
            );
            return avatar.handleWalk('', {}, null, { ix: wx, iy: wy, movementConfig: cfg });
          }
          case 'face_up':
            return avatar.faceDir('N'); // Assuming Direction.Up = 0
          case 'face_down':
            return avatar.faceDir('S'); // Assuming Direction.Down = 2
          case 'face_left':
            return avatar.faceDir('W'); // Assuming Direction.Left = 3
          case 'face_right':
            return avatar.faceDir('E'); // Assuming Direction.Right = 1
          default:
            // For custom actions, try to create ActionLoader with action name
            // Skip actions that don't have corresponding action files
            if (action.startsWith('camera_')) {
              const camera = this.engine.renderManager.camera;
              if (action === 'camera_rotate_left' || action === 'camera_rotate_right') {
                const delta = action === 'camera_rotate_left' ? -1 : 1;
                const from = camera.cameraVector;
                const to = from.add(new Vector(0, 0, delta));
                to.z = Math.round(to.z % 9);
                if (to.z === 0 && from.z === 8) from.z = 0;
                if (to.z === 0 && from.z === 7) to.z = 8;
                const facing = Direction.adjustCameraDirection(from);
                avatar.faceDir(Direction.spriteSequence(facing));
                avatar.zone.world.addEvent(
                  EventLoader.load(
                    this.engine,
                    'camera',
                    ['pan', { from, to, duration: 1 }],
                    avatar.zone.world
                  )
                );
              } else if (action === 'camera_bind') {
                avatar.bindCamera = true;
              } else if (action === 'camera_unbind') {
                avatar.bindCamera = false;
              }
              return null; // Don't create action for camera controls
            }
            return KNOWN_AVATAR_ACTIONS.has(action)
              ? ActionLoader.load(this.engine, action, [], avatar)
              : null;
        }
      }
    }

    return null;
  }

  /**
   * Binds a key or input to an action for the current mode.
   * @param {string} action - The action name.
   * @param {string} inputType - The input type ('keyboard', 'mouse', 'gamepad').
   * @param {string} inputValue - The input value (key name, button, etc.).
   */
  bindAction(action, inputType, inputValue) {
    if (!this.mappings[this.currentMode]) {
      this.mappings[this.currentMode] = { actions: {} };
    }
    if (!this.mappings[this.currentMode].actions[action]) {
      this.mappings[this.currentMode].actions[action] = {};
    }
    this.mappings[this.currentMode].actions[action][inputType] = inputValue;
    this._mergedActionsCache.clear();
  }

  /**
   * Unbinds an action for the current mode.
   * @param {string} action - The action name.
   * @param {string} inputType - The input type to unbind.
   */
  unbindAction(action, inputType) {
    if (this.mappings[this.currentMode] && this.mappings[this.currentMode].actions[action]) {
      delete this.mappings[this.currentMode].actions[action][inputType];
      this._mergedActionsCache.clear();
    }
  }

  /**
   * Applies a structured controls configuration (`manifest.controls` or player overrides):
   * `{ keyboard: { action: key }, gamepad: { action: btn }, movementMode, deadzone, rightStickCamera }`.
   * @param {object} config
   * @param {{ asManifestDefaults?: boolean }} [opts]
   */
  loadControlConfig(config, opts = {}) {
    if (!config || typeof config !== 'object') return;
    if (opts.asManifestDefaults) {
      this._manifestControls = config;
    }
    this.gamepad?.configure?.({
      movementMode: config.movementMode ?? config.gamepad?.movementMode,
      deadzone: config.deadzone ?? config.gamepad?.deadzone,
      rightStickCamera: config.rightStickCamera ?? config.gamepad?.rightStickCamera,
    });
    const targetMode = this.mappings['default'] || (this.mappings['default'] = { actions: {} });
    const applyDevice = (device, map) => {
      if (!map || typeof map !== 'object') return;
      for (const [action, val] of Object.entries(map)) {
        if (action === 'movementMode' || action === 'deadzone' || action === 'rightStickCamera')
          continue;
        if (val === undefined || val === null || val === '') continue;
        if (!targetMode.actions[action]) targetMode.actions[action] = {};
        targetMode.actions[action][device] = val;
      }
    };
    applyDevice('keyboard', config.keyboard);
    applyDevice('gamepad', config.gamepad);
    this._mergedActionsCache.clear();
  }

  /**
   * Returns the effective control configuration for Console & Studio UIs.
   */
  getControlConfig() {
    const actions = this._getMergedActions(this.currentMode);
    const keyboard = {};
    const gamepad = {};
    for (const [action, mapping] of Object.entries(actions)) {
      if (!mapping) continue;
      if (mapping.keyboard !== undefined) keyboard[action] = mapping.keyboard;
      if (mapping.gamepad !== undefined) gamepad[action] = mapping.gamepad;
    }
    return {
      keyboard,
      gamepad,
      movementMode: this.gamepad?.movementMode || 'both',
      deadzone: this.gamepad?.deadzone ?? 0.22,
      rightStickCamera: this.gamepad?.rightStickCamera !== false,
      connectedGamepads: this.gamepad?.getConnectedGamepads?.() || [],
    };
  }

  /**
   * Persists player control overrides to localStorage.
   * @param {string} [gameKey='global']
   * @param {object} [overrideConfig]
   */
  savePlayerControlOverrides(gameKey = 'global', overrideConfig = null) {
    const payload = overrideConfig || this.getControlConfig();
    this.loadControlConfig(payload);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(
          `pixospritz_controls:${gameKey}`,
          JSON.stringify({
            keyboard: payload.keyboard || {},
            gamepad: payload.gamepad || {},
            movementMode: payload.movementMode || 'both',
            deadzone: payload.deadzone ?? 0.22,
            rightStickCamera: payload.rightStickCamera !== false,
          })
        );
      }
    } catch {
      // Ignore storage quota errors
    }
  }

  /**
   * Loads persisted player control overrides from localStorage if present.
   * @param {string} [gameKey='global']
   * @returns {object|null}
   */
  loadPlayerControlOverrides(gameKey = 'global') {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(`pixospritz_controls:${gameKey}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        this.loadControlConfig(parsed);
        return parsed;
      }
    } catch {
      // Ignore malformed storage
    }
    return null;
  }

  /**
   * Resets player control overrides back to engine + manifest defaults.
   * @param {string} [gameKey='global']
   */
  resetControlOverrides(gameKey = 'global') {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(`pixospritz_controls:${gameKey}`);
      }
    } catch {
      // Ignore storage errors
    }
    this.gamepad?.configure?.({ movementMode: 'both', deadzone: 0.22, rightStickCamera: true });
    const savedManifest = this._manifestControls;
    const activeMode = this.currentMode;
    this.init();
    if (savedManifest) {
      this.loadControlConfig(savedManifest, { asManifestDefaults: true });
    }
    this.currentMode = activeMode;
    this._mergedActionsCache.clear();
  }

  /**
   * Clears registered script hooks, mode mappings, and transient input state on shutdown.
   */
  clearHooks() {
    this.hooks = {};
    this.mappings = {};
    this._mergedActionsCache.clear();
    this.currentMode = 'default';
    this.actionStates = {};
    this.actionPressed = {};
    this.lastActionTime = {};
    this.virtualActions = {};
    this.virtualAxes = {};
    this._suppressedKeys?.clear?.();
    this._suppressedCodes?.clear?.();
    this._actionBuffers?.clear?.();
    if (this.mouse) {
      this.mouse.clickedTile = null;
    }
  }
}
