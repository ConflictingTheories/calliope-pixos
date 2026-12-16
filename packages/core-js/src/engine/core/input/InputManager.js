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

import Keyboard from './Keyboard.js';
import Mouse from './Mouse.js';
import { GamePad } from './gamepad/index.js';
import Touch from './Touch.js';
import { ActionLoader, EventLoader } from '../../utils/loaders/index.js';
import { Vector } from '../../utils/math/vector.js';
import { Direction } from '../../utils/enums.js';

const KNOWN_AVATAR_ACTIONS = new Set([
  'animate',
  'changezone',
  'chat',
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
 * @property {string} [gamepad] - Gamepad button for the action.
 * @property {string} [mouse] - Mouse button for the action.
 * @property {string} [touch] - Touch gesture for the action.
 */

/**
 * @typedef {object} ModeMappings
 * @property {Object.<string, ActionMapping>} actions - Action mappings for the mode.
 */

/**
 * InputManager - Centralized input handling for keyboard, mouse, touch, and gamepad.
 * Supports mode-specific action mappings and hooks for scripting.
 */
export default class InputManager {
  /**
   * Creates an instance of InputManager.
   * @param {import('../index.js').default} engine - The main game engine instance.
   * @returns {InputManager} The singleton instance.
   */
  constructor(engine) {
    if (!InputManager._instance) {
      /** @type {import('../index.js').default} */
      this.engine = engine;
      /** @type {Keyboard} */
      this.keyboard = new Keyboard(engine);
      /** @type {Mouse} */
      this.mouse = new Mouse(engine);
      /** @type {GamePad} */
      this.gamepad = new GamePad(engine);
      this.touch = new Touch(engine);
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
      /** @type {Set<string>} Keys held during flushTransientInput that must be released before re-triggering */
      this._suppressedKeys = new Set();
      /** @type {Set<string>} Codes held during flushTransientInput that must be released before re-triggering */
      this._suppressedCodes = new Set();
      InputManager._instance = this;
    } else if (engine) {
      // Singleton reuse: a new engine (e.g. React StrictMode remount or a
      // fresh isolated player) must not inherit stale canvas/context refs.
      // Re-point this manager and its sub-handlers at the live engine.
      InputManager._instance.engine = engine;
      if (InputManager._instance.keyboard) InputManager._instance.keyboard.engine = engine;
      if (InputManager._instance.mouse) InputManager._instance.mouse.engine = engine;
      if (InputManager._instance.gamepad) InputManager._instance.gamepad.engine = engine;
      if (InputManager._instance.touch) InputManager._instance.touch.engine = engine;
    }
    return InputManager._instance;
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
    this.gamepad.init();
    this.touch.init();
    // Set default mappings
    this.setModeMappings('default', {
      actions: {
        move_up: { keyboard: 'w', gamepad: 'up', touch: 'swipe_up' },
        move_down: { keyboard: 's', gamepad: 'down', touch: 'swipe_down' },
        move_left: { keyboard: 'a', gamepad: 'left', touch: 'swipe_left' },
        move_right: { keyboard: 'd', gamepad: 'right', touch: 'swipe_right' },
        interact: { keyboard: 'k', gamepad: 'a', touch: 'tap' },
        select: { mouse: 'left', touch: 'tap' },
        select_right: { mouse: 'right' },
        camera_pan_left: { keyboard: 'ArrowLeft' },
        camera_pan_right: { keyboard: 'ArrowRight' },
        camera_pan_up: { keyboard: 'ArrowUp' },
        camera_pan_down: { keyboard: 'ArrowDown' },
        camera_zoom_in: { keyboard: 'q' },
        camera_zoom_out: { keyboard: 'e' },
        camera_rotate_left: { keyboard: 'z' },
        camera_rotate_right: { keyboard: 'x' },
        menu: { keyboard: 'm', gamepad: 'start' },
        run: { keyboard: 'r', gamepad: 'y' },
        bind_camera: { keyboard: 'b' },
        fixed_camera: { keyboard: 'c' },
        help: { keyboard: 'h' },
        chat: { keyboard: ' ' },
        clear_speech: { keyboard: 'Escape' },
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
    if (!this.hooks[action]) {
      this.hooks[action] = [];
    }
    this.hooks[action].push(hook);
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
   * Updates the input state and triggers actions.
   * Call this in the game loop.
   */
  /**
   * Sets a virtual HUD keypad or overlay button state (e.g. 'move_up', 'interact', 'menu').
   * @param {string} action
   * @param {boolean} active
   */
  setVirtualAction(action, active) {
    if (!action) return;
    this.virtualActions[action] = Boolean(active);
  }

  /**
   * Clears all held virtual HUD overlay inputs (e.g. on blur or mode transition).
   */
  clearVirtualActions() {
    this.virtualActions = {};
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

  /**
   * Handles prune suppressed keyboard.
   */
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

    const activeMode = this.engine?.modeManager?.getMode?.() || this.currentMode;
    const modeMappings =
      this.mappings[activeMode] || this.mappings[this.currentMode] || this.mappings['default'];
    const actions = { ...this.mappings['default']?.actions, ...modeMappings?.actions };

    // Update action states
    for (const action in actions) {
      const mapping = actions[action];
      if (!mapping) continue;
      let active = false;

      const checkKeyboard = key => {
        if (Array.isArray(key)) return key.some(checkKeyboard);
        if (typeof key !== 'string') return false;
        // Use isCodePressed/wasCodePressed for special keys like 'ArrowLeft', and isKeyPressed/wasKeyPressed for others.
        if (key.length > 1) {
          if (this._suppressedCodes?.has(key)) return false;
          return this.keyboard.isCodePressed(key) || !!this.keyboard.wasCodePressed?.(key);
        }
        if (this._suppressedKeys?.has(key.toLowerCase())) return false;
        return this.keyboard.isKeyPressed(key) || !!this.keyboard.wasKeyPressed?.(key);
      };

      if (mapping.keyboard && checkKeyboard(mapping.keyboard)) {
        active = true;
      }
      if (mapping.gamepad) {
        // Check for button presses
        if (this.gamepad.keyPressed(mapping.gamepad)) {
          active = true;
        }
        // Check for joystick axis with threshold for directions
        else if (mapping.gamepad === 'up' && this.gamepad.map['y-axis'] < -0.5) {
          active = true;
        } else if (mapping.gamepad === 'down' && this.gamepad.map['y-axis'] > 0.5) {
          active = true;
        } else if (mapping.gamepad === 'left' && this.gamepad.map['x-axis'] < -0.5) {
          active = true;
        } else if (mapping.gamepad === 'right' && this.gamepad.map['x-axis'] > 0.5) {
          active = true;
        }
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

      // Trigger hooks for single-press events (rising edge)
      if (active && !wasActive) {
        this.lastActionTime[action] = performance.now();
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
      console.warn(`Input mode "${mode}" not found, staying in "${this.currentMode}"`);
    }
  }

  /**
   * Handles input for the current mode.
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

    if (mapping.keyboard && this.keyboard.isKeyPressed(mapping.keyboard)) {
      return 'keyboard:' + mapping.keyboard;
    }
    if (mapping.gamepad) {
      if (this.gamepad.keyPressed(mapping.gamepad)) {
        return 'gamepad:' + mapping.gamepad;
      }
      // Check for joystick axis with threshold for directions
      if (mapping.gamepad === 'up' && this.gamepad.map['y-axis'] < -0.5) {
        return 'gamepad:up';
      } else if (mapping.gamepad === 'down' && this.gamepad.map['y-axis'] > 0.5) {
        return 'gamepad:down';
      } else if (mapping.gamepad === 'left' && this.gamepad.map['x-axis'] < -0.5) {
        return 'gamepad:left';
      } else if (mapping.gamepad === 'right' && this.gamepad.map['x-axis'] > 0.5) {
        return 'gamepad:right';
      }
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
   * @returns {ActionLoader|null} Action to perform or null.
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
              if (typeof mm.show === 'function') mm.show(menuId);
              else mm.openMenu?.(menuId);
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
          case 'chat':
            return new ActionLoader(
              this.engine,
              'chat',
              ['>:', true, { autoclose: false }],
              avatar
            );
          case 'patrol':
          case 'run':
            return null;
          case 'interact':
            return new ActionLoader(
              this.engine,
              'interact',
              [avatar.pos.toArray(), avatar.facing, avatar.zone.world],
              avatar
            );
          case 'help':
            return new ActionLoader(
              this.engine,
              'dialogue',
              ['Welcome! You pressed help! Press Escape to close', false, { autoclose: true }],
              avatar
            );
          case 'clear_speech':
            return avatar.speech?.clearHud?.() || null;
          case 'move_up': {
            // Get the direction the camera is facing and move forward relative to it
            const upDir = Direction.getCameraRelativeDirection(
              'forward',
              this.engine.renderManager.camera.cameraDir
            );
            return avatar.handleWalk('w', {}, upDir);
          }
          case 'move_down': {
            // Move backward relative to camera
            const downDir = Direction.getCameraRelativeDirection(
              'backward',
              this.engine.renderManager.camera.cameraDir
            );
            return avatar.handleWalk('s', {}, downDir);
          }
          case 'move_left': {
            // Move left relative to camera
            const leftDir = Direction.getCameraRelativeDirection(
              'left',
              this.engine.renderManager.camera.cameraDir
            );
            return avatar.handleWalk('a', {}, leftDir);
          }
          case 'move_right': {
            // Move right relative to camera
            const rightDir = Direction.getCameraRelativeDirection(
              'right',
              this.engine.renderManager.camera.cameraDir
            );
            return avatar.handleWalk('d', {}, rightDir);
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
              // Handle camera actions directly using legacy camera logic
              const from = this.engine.renderManager.camera.cameraVector;
              let to = this.engine.renderManager.camera.cameraVector;
              let facing = Direction.adjustCameraDirection(to);
              switch (action) {
                case 'camera_rotate_left':
                  to = from.sub(new Vector(0, 0, 1));
                  to.z = Math.round(to.z % 9);
                  if (to.z === 0 && from.z === 8) {
                    from.z = 0;
                  }
                  if (to.z === 0 && from.z === 7) {
                    to.z = 8;
                  }
                  avatar.faceDir(Direction.spriteSequence(facing));
                  avatar.zone.world.addEvent(
                    new EventLoader(
                      this.engine,
                      'camera',
                      ['pan', { from, to, duration: 1 }],
                      avatar.zone.world
                    )
                  );
                  break;
                case 'camera_rotate_right':
                  to = from.add(new Vector(0, 0, 1));
                  to.z = Math.round(to.z % 9);
                  if (to.z === 0 && from.z === 8) {
                    from.z = 0;
                  }
                  if (to.z === 0 && from.z === 7) {
                    to.z = 8;
                  }
                  avatar.faceDir(Direction.spriteSequence(facing));
                  avatar.zone.world.addEvent(
                    new EventLoader(
                      this.engine,
                      'camera',
                      ['pan', { from, to, duration: 1 }],
                      avatar.zone.world
                    )
                  );
                  break;
                case 'camera_zoom_in':
                  // Camera zoom in logic
                  break;
                case 'camera_zoom_out':
                  // Camera zoom out logic
                  break;
                case 'camera_pan_left':
                  // Camera pan left logic
                  break;
                case 'camera_pan_right':
                  // Camera pan right logic
                  break;
                case 'camera_pan_up':
                  // Camera pan up logic
                  break;
                case 'camera_pan_down':
                  // Camera pan down logic
                  break;
                case 'camera_bind':
                  // Camera binds to avatar
                  avatar.bindCamera = true;
                  break;
                case 'camera_unbind':
                  // Camera unbinds from avatar
                  avatar.bindCamera = false;
                  break;
              }
              return null; // Don't create action for camera controls
            }
            return KNOWN_AVATAR_ACTIONS.has(action)
              ? new ActionLoader(this.engine, action, [], avatar)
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
  }

  /**
   * Unbinds an action for the current mode.
   * @param {string} action - The action name.
   * @param {string} inputType - The input type to unbind.
   */
  unbindAction(action, inputType) {
    if (this.mappings[this.currentMode] && this.mappings[this.currentMode].actions[action]) {
      delete this.mappings[this.currentMode].actions[action][inputType];
    }
  }

  /**
   * Clears registered script hooks, mode mappings, and transient input state on shutdown.
   */
  clearHooks() {
    this.hooks = {};
    this.mappings = {};
    this.currentMode = 'default';
    this.actionStates = {};
    this.actionPressed = {};
    this.lastActionTime = {};
    this.virtualActions = {};
    this._suppressedKeys?.clear?.();
    this._suppressedCodes?.clear?.();
    if (this.mouse) {
      this.mouse.clickedTile = null;
    }
  }
}
