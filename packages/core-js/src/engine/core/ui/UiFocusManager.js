import { debugWarn } from '../../utils/debugLogger.js';
/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * UiFocusManager — Centralized modal input & gameplay focus stack.
 *
 * Any modal surface (dialogue, choice prompt, cutscene, declarative menu,
 * battle results, or engine menu) pushes a named lock onto this stack and
 * pops it on close. While a gameplay-blocking lock is active:
 *  - World picking, mode updates, avatar movement, and behavior hooks are paused.
 *  - Transient inputs (justPressed keys, clicked tiles) are flushed on both
 *    push and pop so the key/click that opened or dismissed a modal can never
 *    leak into the next gameplay frame.
 */
export default class UiFocusManager {
  /**
   * @param {import('../index.js').default|null} [engine=null]
   */
  constructor(engine = null) {
    this.engine = engine;
    /** @type {Array<{ id: string, blocksGameplay: boolean, blocksPicker: boolean }>} */
    this._stack = [];
    /** @type {Set<Function>} */
    this._listeners = new Set();
  }

  /**
   * Push (or refresh) a modal focus lock.
   * @param {string} id - Unique lock identifier (e.g. 'dialogue', 'cutscene:pxc', 'menu:declarative:wheel')
   * @param {{ blocksGameplay?: boolean, blocksPicker?: boolean }} [options]
   */
  push(id, options = {}) {
    if (!id) return;
    const key = String(id);
    const blocksGameplay = options.blocksGameplay !== false;
    const blocksPicker = options.blocksPicker !== false;
    const wasLocked = this.isGameplayLocked();

    const idx = this._stack.findIndex(entry => entry.id === key);
    const entry = { id: key, blocksGameplay, blocksPicker };
    if (idx >= 0) {
      this._stack.splice(idx, 1);
    }
    this._stack.push(entry);

    if (!wasLocked && blocksGameplay) {
      this.engine?.inputManager?.flushTransientInput?.();
    }
    this._emit();
  }

  /**
   * Remove a modal focus lock by id.
   * @param {string} id
   * @returns {boolean}
   */
  pop(id) {
    if (!id) return false;
    const key = String(id);
    const idx = this._stack.findIndex(entry => entry.id === key);
    if (idx < 0) return false;

    const removed = this._stack[idx];
    this._stack.splice(idx, 1);

    // Flush transient input when releasing a lock so dismiss keys (Enter/Space/Esc/E)
    // cannot leak into the first resumed gameplay frame.
    if (removed.blocksGameplay || removed.blocksPicker) {
      this.engine?.inputManager?.flushTransientInput?.();
    }
    this._emit();
    return true;
  }

  /**
   * @param {string} id
   * @returns {boolean}
   */
  has(id) {
    return this._stack.some(entry => entry.id === String(id));
  }

  /**
   * Returns the topmost lock entry or null.
   * @returns {*|null}
   */
  top() {
    return this._stack.length > 0 ? this._stack[this._stack.length - 1] : null;
  }

  /**
   * True when any active lock (or live legacy modal flag on the engine/world)
   * should pause gameplay input, mode updates, and world interactions.
   * @returns {boolean}
   */
  isGameplayLocked() {
    if (this._stack.some(entry => entry.blocksGameplay)) return true;
    const eng = this.engine;
    if (!eng) return false;
    const world = eng.spritz?.world || eng.world;
    if (world?.isPaused) return true;
    if (
      world?._pendingMessage ||
      world?._pendingChoice ||
      world?._pendingInput ||
      world?._chatOpen
    ) {
      return true;
    }
    if (eng.uiManager?.hasOpenMenu?.()) return true;
    if (eng.menuManager?.getActive?.()) return true;
    if (eng.cutsceneManager?.isRunning?.()) return true;
    if (world?._tacticalHudState?.battleResults?.visible) return true;
    return false;
  }

  /**
   * True when 3D world picking should be suppressed (any gameplay lock or picker-blocking menu).
   * @returns {boolean}
   */
  isPickerLocked() {
    if (this.isGameplayLocked()) return true;
    if (this._stack.some(entry => entry.blocksPicker)) return true;
    const eng = this.engine;
    const world = eng?.spritz?.world || eng?.world;
    if (world?._tacticalHudState?.actionMenu?.visible) return true;
    return false;
  }

  /**
   * True when a non-pausing action menu overlay is open and should capture
   * navigation/confirm keys without bleeding movement or attack inputs into gameplay.
   * @returns {boolean}
   */
  isActionMenuOpen() {
    if (this.has('hud:action-menu')) return true;
    const eng = this.engine;
    const world = eng?.spritz?.world || eng?.world;
    return Boolean(world?._tacticalHudState?.actionMenu?.visible);
  }

  /**
   * Returns a snapshot of active lock IDs.
   * @returns {string[]}
   */
  list() {
    return this._stack.map(entry => entry.id);
  }

  /**
   * Clears all locks (e.g. on engine shutdown or zone hard reset).
   */
  clear() {
    if (this._stack.length === 0) return;
    this._stack = [];
    this.engine?.inputManager?.flushTransientInput?.();
    this._emit();
  }

  /**
   * Subscribe to lock stack changes.
   * @param {(state: { locked: boolean, pickerLocked: boolean, stack: string[] }) => void} fn
   * @returns {() => void}
   */
  subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  /**
   * Emits an event.
   */
  _emit() {
    const state = {
      locked: this.isGameplayLocked(),
      pickerLocked: this.isPickerLocked(),
      stack: this.list(),
    };
    for (const fn of this._listeners) {
      try {
        fn(state);
      } catch (e) {
        debugWarn('UiFocusManager', '[UiFocusManager] subscriber error:', e);
      }
    }
  }
}
