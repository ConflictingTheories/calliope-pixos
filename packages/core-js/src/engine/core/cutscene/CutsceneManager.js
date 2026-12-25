/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import PxcPlayer from './PxcPlayer.js';
import { dispatchEngineEvent } from '@Engine/core/utils/eventTarget.js';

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
    this._sessionGen = 0;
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
   * Canonical unified entry point for playing a `.pxc` script string,
   * `.pxc`/`.vfx.json` file path, or inline `.vfx.json` timeline object.
   * @param {string|object} target
   * @param {object} [callbacks={}]
   * @returns {Promise<void>}
   */
  play = async (target, callbacks = {}) => {
    if (target && typeof target === 'object') {
      return this.playVfxTimeline(target);
    }
    if (typeof target !== 'string') return;
    const trimmed = target.trim();
    if (!trimmed) return;
    const looksLikePath =
      !trimmed.startsWith('@') &&
      (/\.(pxc|vfx\.json|json)$/i.test(trimmed) || trimmed.includes('/') || trimmed.includes('\\'));
    if (looksLikePath) {
      return this.playPxcFile(trimmed, callbacks);
    }
    return this.playPxc(trimmed, callbacks);
  };

  _clearInteractionPrompt = () => {
    const world =
      this.engine?.getContext?.()?.world || this.engine?.world || this.engine?.spritz?.world;
    if (world?._tacticalHudState) {
      world._tacticalHudState.interactionPrompt = null;
    }
    if (this.engine) {
      dispatchEngineEvent(this.engine, 'pixos:tactical-hud', {
        type: 'interactionPrompt',
        payload: { visible: false },
      });
    }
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
    const gen = ++this._sessionGen;
    this.active = true;
    this._clearInteractionPrompt();
    const prevCallbacks = { ...this.player.callbacks };
    const wrapped = {
      ...prevCallbacks,
      ...callbacks,
      onCutsceneEnd: () => {
        if (gen !== this._sessionGen) return;
        this._flushCompletion();
        if (typeof callbacks.onCutsceneEnd === 'function') callbacks.onCutsceneEnd();
        if (typeof callbacks.onEnd === 'function') callbacks.onEnd();
      },
    };
    this.player.callbacks = wrapped;
    try {
      await this.player.playCutscene(scriptText);
    } finally {
      if (gen === this._sessionGen) {
        this.player.callbacks = prevCallbacks;
        this.active = false;
      }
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
    const gen = ++this._sessionGen;
    this.active = true;
    this._clearInteractionPrompt();
    const prevCallbacks = { ...this.player.callbacks };
    this.player.callbacks = {
      ...prevCallbacks,
      ...callbacks,
      onCutsceneEnd: () => {
        if (gen !== this._sessionGen) return;
        this._flushCompletion();
        if (typeof callbacks.onCutsceneEnd === 'function') callbacks.onCutsceneEnd();
        if (typeof callbacks.onEnd === 'function') callbacks.onEnd();
      },
    };
    try {
      await this.player.playCutsceneFile(filePath);
    } finally {
      if (gen === this._sessionGen) {
        this.player.callbacks = prevCallbacks;
        this.active = false;
      }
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

  setAutoAdvance = (enabled, delayMs = 1400) => {
    this.player.setAutoAdvance?.(enabled, delayMs);
  };

  setSpeed = msPerChar => {
    this.player.setSpeed?.(msPerChar);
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
    this._sessionGen += 1;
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
    const gen = ++this._sessionGen;
    this.active = true;
    try {
      await this.player.playVfxTimeline(vfxDef);
    } finally {
      if (gen === this._sessionGen) {
        this.active = false;
        this._flushCompletion();
      }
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
