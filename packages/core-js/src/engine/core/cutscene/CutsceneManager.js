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

import PxcPlayer from './PxcPlayer.js';

/**
 * @fileoverview Pixos Cutscene Manager (CJ-01)
 *
 * Unified cutscene coordinator that routes both legacy step-queue cutscenes
 * (`register`/`start`/`runSteps`) and SpritzCut 2.0 (`.pxc` / `.vfx.json`)
 * playback through a single pause-aware clock and deterministic teardown path.
 */

/**
 * @typedef {object} CutsceneStep
 * @property {string} type - Step type ('wait', 'transition', 'load_zone', 'action', 'set_backdrop', 'show_cutout', 'pxc', 'vfx', 'camera', 'audio').
 * @property {number} [ms] - Milliseconds to wait (for 'wait' type).
 * @property {string} [effect] - Transition effect (for 'transition' and 'load_zone' types).
 * @property {string} [direction] - Transition direction ('in' or 'out', for 'transition' type).
 * @property {number} [duration] - Transition duration in ms (for 'transition' and 'load_zone' types).
 * @property {string} [zone] - Zone name to load (for 'load_zone' type).
 * @property {boolean} [remotely] - Whether to load remotely (for 'load_zone' type).
 * @property {string} [zip] - Zip archive for zone loading (for 'load_zone' type).
 * @property {function(): Promise<void>} [action] - Action function to run (for 'action' type).
 * @property {string} [backdrop] - Backdrop label to set (for 'set_backdrop' type).
 * @property {string} [sprite] - Sprite ID for cutout (for 'show_cutout' type).
 * @property {string} [cutout] - Cutout label (for 'show_cutout' type).
 * @property {string} [position] - Position ('left' or 'right') for cutout (for 'show_cutout' type).
 */

export default class CutsceneManager {
  /**
   * @param {import('../index.js').default} engine
   */
  constructor(engine) {
    this.engine = engine;
    /** @type {Object.<string, CutsceneStep[]>} */
    this.scenes = {};
    /** @type {CutsceneStep[]} */
    this.queue = [];
    this.active = false;
    this.paused = false;
    this._currentPromise = null;
    this._runToken = 0;
    this._waitRemainingMs = 0;
    this._waitResolve = null;
    this._onCompleteResolvers = [];
    this.currentBackdrop = null;
    this.currentCutouts = [];

    // Single owned playback engine. All .pxc / .vfx / imperative step playback
    // routes through this one PxcPlayer so pause/skip/teardown are centralized.
    this.player = new PxcPlayer(engine, {
      onCutsceneStart: () => {
        // Notify any completion resolvers that a new cutscene has started
      },
      onCutsceneEnd: () => {
        this._flushCompletion();
      },
    });
  }

  register = (name, steps) => {
    this.scenes[name] = Array.isArray(steps) ? steps.slice() : [];
  };

  unregister = name => {
    delete this.scenes[name];
  };

  isRegistered = name => {
    return name in this.scenes;
  };

  /**
   * Starts playing a registered cutscene by name.
   * @param {string} name
   * @returns {Promise<void>} Resolves when the cutscene finishes or is skipped.
   */
  start = name => {
    const def = this.scenes[name];
    if (!def) {
      console.warn('Cutscene not found:', name);
      return Promise.resolve();
    }
    return this.runSteps(def);
  };

  /**
   * Runs an ad-hoc array of cutscene steps through the unified pause-aware pipeline.
   * @param {CutsceneStep[]} steps
   * @returns {Promise<void>}
   */
  runSteps = steps => {
    if (this.active) {
      this.skip();
    }
    this._runToken += 1;
    this.queue = Array.isArray(steps) ? steps.slice() : [];
    this.active = true;
    this.paused = false;
    this._currentPromise = null;
    this._waitRemainingMs = 0;
    this._waitResolve = null;
    this.currentBackdrop = null;
    this.currentCutouts = [];

    return new Promise(resolve => {
      this._onCompleteResolvers.push(resolve);
      this.update(0);
    });
  };

  /**
   * Plays a SpritzCut 2.0 (.pxc) script string via the owned PxcPlayer.
   * @param {string} scriptText
   * @param {object} [callbacks]
   * @returns {Promise<void>}
   */
  playPxc = async (scriptText, callbacks = {}) => {
    if (this.active) {
      this.skip();
    }
    this.active = true;
    const prevCallbacks = { ...this.player.callbacks };
    // Wrap caller-provided callbacks so the owned player's onCutsceneEnd
    // (which flushes completion) is always preserved.
    const wrapped = {
      ...prevCallbacks,
      ...callbacks,
      onCutsceneEnd: () => {
        this._flushCompletion();
        if (typeof callbacks.onCutsceneEnd === 'function') callbacks.onCutsceneEnd();
        if (typeof callbacks.onEnd === 'function') callbacks.onEnd();
      },
    };
    this.player.callbacks = wrapped;
    try {
      await this.player.playCutscene(scriptText);
    } finally {
      this.player.callbacks = prevCallbacks;
      this.active = false;
    }
  };

  /**
   * Plays a `.pxc` or `.vfx.json` file path via the owned PxcPlayer.
   * @param {string} filePath
   * @param {object} [callbacks]
   * @returns {Promise<void>}
   */
  playPxcFile = async (filePath, callbacks = {}) => {
    if (this.active) {
      this.skip();
    }
    this.active = true;
    const prevCallbacks = { ...this.player.callbacks };
    this.player.callbacks = {
      ...prevCallbacks,
      ...callbacks,
      onCutsceneEnd: () => {
        this._flushCompletion();
        if (typeof callbacks.onCutsceneEnd === 'function') callbacks.onCutsceneEnd();
        if (typeof callbacks.onEnd === 'function') callbacks.onEnd();
      },
    };
    try {
      await this.player.playCutsceneFile(filePath);
    } finally {
      this.player.callbacks = prevCallbacks;
      this.active = false;
    }
  };

  pause = () => {
    this.paused = true;
    this.player.pause?.();
  };

  resume = () => {
    this.paused = false;
    this.player.resume?.();
  };

  _isEnginePaused = () => {
    return Boolean(this.paused || this.engine?.isPaused || this.engine?.spritz?.world?.isPaused);
  };

  _flushCompletion = () => {
    const resolvers = this._onCompleteResolvers.splice(0);
    for (const fn of resolvers) {
      try {
        fn();
      } catch {
        // ignore listener errors
      }
    }
  };

  /**
   * Deterministically skips the active cutscene and tears down all visual/async state.
   */
  skip = () => {
    this._runToken += 1;
    this.queue = [];
    this.active = false;
    this.paused = false;
    this._currentPromise = null;
    this._waitRemainingMs = 0;
    if (this._waitResolve) {
      const res = this._waitResolve;
      this._waitResolve = null;
      res();
    }
    this.player.stop();
    this.currentBackdrop = null;
    this.currentCutouts = [];
    this.engine?.hud?.setBackdrop?.(null);
    this.engine?.hud?.setCutouts?.([]);
    this._flushCompletion();
  };

  isRunning = () => {
    return Boolean(this.active || this.player?.playbackMachine?.matches?.('playing'));
  };

  /**
   * Advances the pause-aware frame clock and executes queued steps.
   * @param {number} [dtMs=16.67] - Elapsed frame time in milliseconds (accepts seconds if <= 1 and > 0).
   */
  update = (dtMs = 16.67) => {
    if (!this.active) return;
    if (this._isEnginePaused()) return;

    // Advance active pause-aware wait timer
    if (this._waitResolve) {
      const deltaMs = dtMs > 0 && dtMs <= 1 ? dtMs * 1000 : Math.max(0, Number(dtMs) || 0);
      this._waitRemainingMs -= deltaMs;
      if (this._waitRemainingMs <= 0) {
        const res = this._waitResolve;
        this._waitResolve = null;
        this._waitRemainingMs = 0;
        res();
      }
      return;
    }

    if (this._currentPromise) return;

    const step = this.queue.shift();
    if (!step) {
      this.active = false;
      this._flushCompletion();
      return;
    }

    const token = this._runToken;
    let promise;
    switch (step.type) {
      case 'action':
        promise = this.runAction(step);
        break;
      case 'wait':
        promise = this.wait(step.ms ?? step.duration ?? 0);
        break;
      case 'transition':
        promise = this.transition(step);
        break;
      case 'load_zone':
        promise = this.loadZone(step);
        break;
      case 'set_backdrop':
        promise = this.setBackdrop(step);
        break;
      case 'show_cutout':
        promise = this.showCutout(step);
        break;
      case 'pxc': {
        promise = step.file
          ? this.player.playCutsceneFile(step.file)
          : this.player.playCutscene(step.script || '');
        break;
      }
      case 'vfx': {
        promise = this.player.playVfxTimeline(step.vfx || step);
        break;
      }
      case 'camera':
      case 'audio':
      case 'bubble':
      case 'hitstop':
      case 'effect': {
        promise = this.player.handleEvent(step);
        break;
      }
      default:
        console.warn('Unknown cutscene step:', step.type);
        promise = Promise.resolve();
    }

    this._currentPromise = promise;
    Promise.resolve(promise)
      .catch(err => {
        console.warn('[CutsceneManager] Step failed:', err);
      })
      .finally(() => {
        if (this._runToken !== token) return;
        this._currentPromise = null;
        if (this.active) {
          this.update(0);
        }
      });
  };

  /**
   * Pause-aware frame-clock wait. Resolves once `ms` of unpaused frame time
   * elapses via `update(dt)`, or immediately on `skip()`.
   * @param {number} ms
   * @returns {Promise<void>}
   */
  wait = ms => {
    const duration = Math.max(0, Number(ms) || 0);
    if (duration <= 0) return Promise.resolve();
    return new Promise(resolve => {
      this._waitRemainingMs = duration;
      this._waitResolve = resolve;
    });
  };

  transition = step => {
    const effect = step.effect || 'fade';
    const direction = step.direction || 'out';
    const duration = step.duration || 500;
    return this.player.doTransition(effect, { ...step, direction, duration });
  };

  runAction = step => {
    const action = step.action;
    if (!action) return Promise.resolve();
    return Promise.resolve(action());
  };

  loadZone = step => {
    const { zone, remotely = false, zip } = step;
    if (!zone || !this.engine?.spritz?.world) {
      return Promise.resolve();
    }
    if (zip) {
      return this.engine.spritz.world.loadZoneFromZip(zone, zip, false, null);
    }
    return this.engine.spritz.world.loadZone(zone, remotely, false, null);
  };

  /**
   * Play a `.vfx.json` timeline definition through the owned PxcPlayer.
   * @param {object} vfxDef
   * @returns {Promise<void>}
   */
  playVfxTimeline = async vfxDef => {
    if (this.active) {
      this.skip();
    }
    this.active = true;
    try {
      await this.player.playVfxTimeline(vfxDef);
    } finally {
      this.active = false;
      this._flushCompletion();
    }
  };

  setBackdrop = step => {
    this.currentBackdrop = step.backdrop || null;
    this.engine?.hud?.setBackdrop?.(this.currentBackdrop);
    return Promise.resolve();
  };

  showCutout = step => {
    const { sprite, cutout, position = 'left' } = step;
    if (sprite && cutout) {
      this.currentCutouts = this.currentCutouts.filter(c => c.sprite !== sprite);
      this.currentCutouts.push({ sprite, cutout, position });
      this.engine?.hud?.setCutouts?.(this.currentCutouts);
    }
    return Promise.resolve();
  };
}
