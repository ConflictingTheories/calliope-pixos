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

import { debug } from '../../utils/debug-logger.js';

/**
 * @typedef {object} ModeHandlers
 * @property {function(object): Promise<object|void>} [setup] - Function called when the mode is activated. Can return an object of additional handlers.
 * @property {function(object): Promise<void>} [teardown] - Function called when the mode is deactivated.
 * @property {function(number, object): Promise<void>} [update] - Function called every frame to update the mode's state.
 * @property {function(number, object): boolean} [checkInput] - Function to handle input events. Returns true if input was consumed.
 * @property {function(object, number, number, string, object): boolean} [onSelect] - Function to handle object selection events. Returns true to consume default selection.
 * @property {boolean} [picker] - Whether the mode should enable object picking.
 */

/**
 * ModeManager - manages game modes (explore, tactics, etc.).
 * Modes are backed by Lua scripts (setup & update) and can be attached
 * globally to the world or to individual zones. This manager allows for
 * dynamic switching between different game states, each with its own logic
 * for updates, input handling, and object selection.
 */
export default class ModeManager {
  /**
   * Creates an instance of ModeManager.
   * @param {import('../index.js').default} engine - The main game engine instance.
   */
  constructor(engine) {
    /** @type {import('../index.js').default} */
    this.engine = engine;
    /** @type {object|null} */
    this.currentMode = null; // { name, handlers: ModeHandlers, params }
    /** @type {Object.<string, ModeHandlers>} */
    this.registered = Object.create(null);
    /** @type {boolean} Guards against re-entrant async update() frames */
    this._isUpdating = false;
    /** @type {Promise<void>} Serializes mode transitions so teardown/setup never interleave */
    this._setQueue = Promise.resolve();
    /** @type {Set<string>} Deduplicates legacy mode-contract deprecation warnings */
    this._warnedLegacyModes = new Set();
  }

  /**
   * Normalizes legacy PixoScript mode shapes (`onStart`/`onUpdate`/`onTeardown` or bare function)
   * to the canonical `{ setup, update, teardown }` Mode Contract and logs a one-time deprecation warning.
   * @private
   * @param {string} name - Name.
   * @param {Function} handlers - Handlers.
   * @returns {{ update: any }|Record<string, any>|{ setup: any, update: any, teardown: any }}
   */
  _normalizeHandlers(name, handlers) {
    if (typeof handlers === 'function') {
      if (!this._warnedLegacyModes.has(name)) {
        this._warnedLegacyModes.add(name);
        console.warn(
          `[ModeManager] Deprecated mode contract for "${name}": returning a bare update function is deprecated. Return { setup, update, teardown } instead.`
        );
      }
      return { update: handlers };
    }
    if (!handlers || typeof handlers !== 'object') return {};
    const usesLegacyHooks =
      (typeof handlers.onStart === 'function' && typeof handlers.setup !== 'function') ||
      (typeof handlers.onUpdate === 'function' && typeof handlers.update !== 'function') ||
      (typeof handlers.onTeardown === 'function' && typeof handlers.teardown !== 'function');
    if (usesLegacyHooks) {
      if (!this._warnedLegacyModes.has(name)) {
        this._warnedLegacyModes.add(name);
        console.warn(
          `[ModeManager] Deprecated mode contract for "${name}": onStart/onUpdate/onTeardown are deprecated; migrate to canonical { setup, update, teardown }.`
        );
      }
      return {
        ...handlers,
        setup: handlers.setup || handlers.onStart,
        update: handlers.update || handlers.onUpdate,
        teardown: handlers.teardown || handlers.onTeardown,
      };
    }
    return handlers;
  }

  /**
   * Registers a new game mode with its associated handlers.
   * If the mode being registered is currently active and its handlers were not
   * present at the time of activation, its setup function will be run immediately.
   * @param {string} name - The unique name of the mode.
   * @param {ModeHandlers} handlers - An object containing setup, teardown, update, and input handlers for the mode.
   */
  register(name, handlers) {
    const normalized = this._normalizeHandlers(name, handlers);
    debug(
      'ModeManager',
      'register ->',
      name,
      'hasSetup?',
      !!(normalized && normalized.setup),
      'currentMode=',
      this.currentMode?.name
    );
    this.registered[name] = normalized;
    // If this mode is currently active but handlers were not present at set-time,
    // run its setup now so late-registered modes still initialize correctly.
    if (this.currentMode && this.currentMode.name === name) {
      const params = this.currentMode.params || {};
      (async () => {
        try {
          const h = this.registered[name];
          this.currentMode.handlers = h;
          if (h && h.setup) {
            const res = await h.setup(params);
            if (res && typeof res === 'object') {
              Object.assign(h, res);
              this.registered[name] = h;
              this.currentMode.handlers = h;
            }
          }
        } catch (e) {
          console.warn(`Mode late-register setup failed for mode "${name}":`, e);
        }
      })();
    }
  }

  /**
   * Sets the active game mode. Transitions are serialized through `_setQueue`
   * so rapid switches never interleave `teardown` and `setup`.
   * @param {string} name - The name of the mode to activate.
   * @param {object} [params={}] - Parameters to pass to the mode's setup and update functions.
   * @returns {Promise<void>} A promise that resolves when the mode has been set up.
   */
  set(name, params = {}) {
    if (!name) return Promise.resolve();
    const next = this._setQueue.then(() => this._applySet(name, params));
    this._setQueue = next.catch(() => {});
    return next;
  }

  /**
   * Applies set.
   * @param {string} name - Name.
   * @param {Object} [params] - Params.
   * @returns {Promise<void>}
   */
  async _applySet(name, params = {}) {
    // Teardown previous mode
    if (this.currentMode && this.currentMode.handlers?.teardown) {
      try {
        await this.currentMode.handlers.teardown(params);
      } catch (e) {
        console.warn(`Mode teardown failed for mode "${this.currentMode.name}":`, e);
      }
    }

    if (!this.registered[name]) {
      console.warn(`Warning: Mode "${name}" has not been registered.`);
    }

    const handlers = this.registered[name] || {};
    this.currentMode = { name, handlers, params };
    // Clear any stale menu selection & transient input from the previous mode so
    // battle clicks or Escape presses cannot leak into the incoming mode.
    const world = this.engine?.spritz?.world || this.engine?.world;
    if (world) world._selectedMenuAction = null;
    if (typeof window !== 'undefined') window.__pixosSelectedMenuAction = null;
    this.engine?.inputManager?.flushTransientInput?.();
    debug('ModeManager', 'set mode ->', name, params, handlers);

    if (handlers.setup) {
      try {
        // Allow setup to optionally return an object of handlers
        const res = await handlers.setup(params);
        if (res && typeof res === 'object') {
          // Merge returned handlers into the active handlers so checkInput/onSelect/etc. are available
          Object.assign(handlers, res);
          // Update registration to reflect merged handlers
          this.registered[name] = handlers;
          this.currentMode.handlers = handlers;
        }
      } catch (e) {
        console.warn(`Mode setup failed for mode "${name}":`, e);
      }
    }
  }

  /**
   * Updates the currently active game mode. This method should be called
   * once per frame by the game engine's main loop.
   * Guarded against re-entrancy (`_isUpdating`) and modal gameplay locks.
   * @param {number} time - The current game time.
   * @returns {Promise<void>} A promise that resolves after the mode's update function has run.
   */
  async update(time) {
    const kb = this.engine?.inputManager?.keyboard;
    if (this._isUpdating || this.engine?.isGameplayLocked?.()) {
      if (kb) {
        kb.justPressedKeys.length = 0;
        kb.justPressedCodes.length = 0;
      }
      return;
    }

    // RACE-SAFE input snapshot: atomically take the just-pressed keys
    // synchronously (before any await), so each update() call sees exactly
    // the keys pressed since the previous update() started.
    let snapKeys = [];
    let snapCodes = [];
    if (kb) {
      snapKeys = kb.justPressedKeys.slice();
      snapCodes = kb.justPressedCodes.slice();
    }
    const clearSnapshot = () => {
      try {
        if (kb) {
          kb.justPressedKeys.splice(0, snapKeys.length);
          kb.justPressedCodes.splice(0, snapCodes.length);
        }
      } catch (e) {
        /* input clear is best-effort */
      }
    };
    if (!this.currentMode) {
      clearSnapshot();
      return;
    }
    const h = this.currentMode.handlers;
    if (h && h.update) {
      this._isUpdating = true;
      try {
        await h.update(time, this.currentMode.params);
      } catch (e) {
        console.warn(`Mode update failed for mode "${this.currentMode.name}":`, e);
      } finally {
        this._isUpdating = false;
      }
    }
    // The mode's update has consumed this frame's input snapshot.
    clearSnapshot();
  }

  /**
   * Allows the active mode to handle input events.
   * @param {number} time - The current game time.
   * @returns {boolean} True if the input was consumed by the mode, false otherwise.
   */
  handleInput(time) {
    if (!this.currentMode || this.engine?.isGameplayLocked?.()) return false;
    const handlers = this.currentMode.handlers;
    debug('ModeManager', 'handleInput: current handlers ->', handlers);
    try {
      if (handlers && handlers.checkInput) {
        const res = handlers.checkInput(time, this.currentMode.params);
        return Array.isArray(res) ? Boolean(res[0]) : Boolean(res);
      }
    } catch (e) {
      console.warn(`Mode input handler failed for mode "${this.currentMode.name}":`, e);
    }
    return false;
  }

  /**
   * Allows the active mode to handle object selection events (tiles, sprites, etc.).
   * @param {object} zone - The zone object where the selection occurred.
   * @param {number} row - The row index of the selected tile/object.
   * @param {number} cell - The cell index of the selected tile/object.
   * @param {string} type - The type of object selected ('tile', 'sprite', 'object').
   * @returns {boolean} True if the selection was consumed by the mode, false otherwise.
   */
  handleSelect(zone, row, cell, type) {
    if (!this.currentMode || this.engine?.isPickerLocked?.()) return false;
    const handlers = this.currentMode.handlers;
    debug('ModeManager', 'handleSelect: current handlers ->', handlers);
    try {
      if (handlers && handlers.onSelect) {
        const res = handlers.onSelect(zone, row, cell, type, this.currentMode.params);
        return Array.isArray(res) ? Boolean(res[0]) : Boolean(res);
      }
    } catch (e) {
      console.warn(`Mode onSelect handler failed for mode "${this.currentMode.name}":`, e);
    }
    return false;
  }

  /**
   * Returns the name of the currently active game mode.
   * @returns {string|null} The name of the current mode, or null if no mode is active.
   */
  getMode() {
    return this.currentMode?.name || null;
  }

  /**
   * Checks if the current mode has picker enabled.
   * @returns {boolean} True if picker is enabled for the current mode.
   */
  hasPicker() {
    return this.currentMode?.handlers?.picker === true;
  }

  /**
   * Disposes all mode registrations and active mode state on engine shutdown.
   */
  dispose() {
    const prev = this.currentMode;
    this.currentMode = null;
    this.registered = Object.create(null);
    this._isUpdating = false;
    this._setQueue = Promise.resolve();
    if (prev?.handlers?.teardown) {
      try {
        Promise.resolve(prev.handlers.teardown({})).catch(() => {});
      } catch {
        // best-effort teardown on shutdown
      }
    }
  }
}
