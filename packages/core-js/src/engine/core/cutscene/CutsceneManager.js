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
 * @fileoverview Pixos Cutscene Manager
 *
 * Coordinates SpritzCut 2.0 (`.pxc` / `.vfx.json`) playback through a single
 * owned `PxcPlayer` with pause/skip/teardown support.
 */
export default class CutsceneManager {
  /**
   * @param {import('../index.js').default} engine
   */
  constructor(engine) {
    this.engine = engine;
    this.active = false;
    this.paused = false;
    this._onCompleteResolvers = [];
    this.currentBackdrop = null;
    this.currentCutouts = [];

    this.player = new PxcPlayer(engine, {
      onCutsceneStart: () => {},
      onCutsceneEnd: () => {
        this._flushCompletion();
      },
    });
  }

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
    this.active = false;
    this.paused = false;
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
   * Per-frame cutscene tick hook called by the engine render loop.
   * @param {number} [_dtMs=16.67]
   */
  update = (_dtMs = 16.67) => {};

  /**
   * Plays a `.vfx.json` timeline definition through the owned PxcPlayer.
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
