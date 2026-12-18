/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2026 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

export const REPLAY_FORMAT = 'pxa-replay';
export const REPLAY_VERSION = '1.0.0';

/**
 * Deterministic 32-bit FNV-1a string hash for deriving numeric RNG seeds.
 * @param {string} input
 * @returns {number} Unsigned 32-bit integer
 */
export function hashSeed(input) {
  let h = 0x811c9dc5;
  const str = String(input || '');
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Derives the deterministic Daily Challenge seed for a given gameId and UTC date (`YYYY-MM-DD`).
 * Every player receives the exact same dungeon/loot/enemy seed for that day.
 * @param {string} gameId
 * @param {string} [utcDate] - Defaults to today's UTC date (`YYYY-MM-DD`).
 * @returns {{ challengeId: string, date: string, seed: number }}
 */
export function deriveDailySeed(gameId, utcDate = new Date().toISOString().slice(0, 10)) {
  const cleanGame = String(gameId || 'default').trim();
  const cleanDate = String(utcDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const challengeId = `daily:${cleanGame}:${cleanDate}`;
  return {
    challengeId,
    date: cleanDate,
    seed: hashSeed(challengeId),
  };
}

/**
 * Mulberry32 deterministic PRNG — lightweight, fast, and identical across JS & C.
 * @param {number} seed
 * @returns {() => number} Function returning floats in [0, 1)
 */
export function createSeededRng(seed) {
  let state = Number(seed) >>> 0 || 1;
  return function nextFloat() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * ReplayManager — Records and replays sparse deterministic input-action frames
 * tied to `engine.simTick` and a `SeededRNG` seed for VODs, speedruns, and
 * Daily Challenges. Replays store directly on the mounted `.pxa` Memory Card.
 */
export default class ReplayManager {
  /**
   * @param {object|null} [engine]
   */
  constructor(engine = null) {
    this.engine = engine;
    this.mode = 'idle'; // 'idle' | 'recording' | 'playing'
    this.seed = 1;
    this.rng = createSeededRng(1);
    this.activeRecording = null;
    this.playbackReplay = null;
    this._playbackCursor = 0;
    this._playbackCallbacks = new Set();
  }

  /**
   * Initializes the deterministic RNG for a run (e.g., Daily Challenge seed).
   * @param {number|string} seed
   * @returns {() => number}
   */
  setSeed(seed) {
    this.seed = typeof seed === 'number' ? seed >>> 0 : hashSeed(String(seed));
    this.rng = createSeededRng(this.seed);
    return this.rng;
  }

  /**
   * Returns the next deterministic float in [0, 1) from the active seeded RNG.
   * @returns {number}
   */
  random() {
    return this.rng();
  }

  /**
   * Starts recording sparse input actions from the current simulation tick.
   * @param {{ gameId?: string, challengeId?: string|null, seed?: number|string, meta?: object }} [options]
   */
  startRecording(options = {}) {
    const gameId = options.gameId || this.engine?.spritz?.manifest?.id || 'default';
    const seed =
      options.seed !== undefined
        ? typeof options.seed === 'number'
          ? options.seed >>> 0
          : hashSeed(String(options.seed))
        : hashSeed(`${gameId}:${Date.now()}`);
    this.setSeed(seed);
    this.mode = 'recording';
    this.playbackReplay = null;
    this.activeRecording = {
      format: REPLAY_FORMAT,
      version: REPLAY_VERSION,
      id: `rep_${Date.now().toString(36)}_${(seed & 0xffff).toString(16)}`,
      gameId,
      challengeId: options.challengeId || null,
      seed,
      startTick: Number(this.engine?.simTick) || 0,
      startedAt: new Date().toISOString(),
      durationMs: 0,
      score: 0,
      meta: options.meta && typeof options.meta === 'object' ? { ...options.meta } : {},
      events: [],
    };
    return this.activeRecording;
  }

  /**
   * Records a single input action transition at the current (or provided) simulation tick.
   * @param {string} action - Action name (e.g. 'move_up', 'interact', 'attack').
   * @param {boolean} pressed - True on press, false on release.
   * @param {number} [tick] - Optional explicit simTick.
   */
  recordInput(action, pressed = true, tick = null) {
    if (this.mode !== 'recording' || !this.activeRecording) return;
    const currentTick = tick !== null ? Number(tick) : Number(this.engine?.simTick) || 0;
    const relTick = Math.max(0, currentTick - this.activeRecording.startTick);
    this.activeRecording.events.push({
      t: relTick,
      a: String(action),
      p: pressed ? 1 : 0,
    });
  }

  /**
   * Stops recording, finalizes duration/score, optionally saves onto the mounted `.pxa`
   * Memory Card, and returns the completed replay document.
   * @param {{ score?: number, durationMs?: number, saveToCard?: boolean }} [summary]
   * @returns {object|null}
   */
  stopRecording(summary = {}) {
    if (this.mode !== 'recording' || !this.activeRecording) return null;
    const rec = this.activeRecording;
    rec.finishedAt = new Date().toISOString();
    rec.endTick = Number(this.engine?.simTick) || rec.startTick;
    rec.durationMs =
      typeof summary.durationMs === 'number'
        ? Math.max(0, Math.round(summary.durationMs))
        : Math.max(0, Date.parse(rec.finishedAt) - Date.parse(rec.startedAt));
    if (typeof summary.score === 'number') rec.score = summary.score;

    this.mode = 'idle';
    this.activeRecording = null;

    if (
      summary.saveToCard !== false &&
      typeof this.engine?.avatarBundleManager?.putReplay === 'function'
    ) {
      this.engine.avatarBundleManager.putReplay(rec.gameId, rec.id, rec);
    }
    return rec;
  }

  /**
   * Starts deterministic playback of a recorded replay document.
   * @param {object} replayDoc
   * @param {(event: { t: number, a: string, p: number }) => void} [onEvent]
   * @returns {boolean}
   */
  startPlayback(replayDoc, onEvent = null) {
    if (!replayDoc || replayDoc.format !== REPLAY_FORMAT || !Array.isArray(replayDoc.events)) {
      return false;
    }
    this.setSeed(replayDoc.seed);
    this.mode = 'playing';
    this.activeRecording = null;
    this.playbackReplay = replayDoc;
    this._playbackCursor = 0;
    if (typeof onEvent === 'function') {
      this._playbackCallbacks.add(onEvent);
    }
    return true;
  }

  /**
   * Advances replay playback to `relTick`, emitting all recorded input events due at or before `relTick`.
   * @param {number} relTick
   * @returns {Array<{ t: number, a: string, p: number }>} Dispatched events for this tick.
   */
  stepPlayback(relTick) {
    if (this.mode !== 'playing' || !this.playbackReplay) return [];
    const events = this.playbackReplay.events;
    const emitted = [];
    while (this._playbackCursor < events.length && events[this._playbackCursor].t <= relTick) {
      const ev = events[this._playbackCursor++];
      emitted.push(ev);
      for (const cb of this._playbackCallbacks) {
        try {
          cb(ev);
        } catch {
          // Ignore callback errors during playback
        }
      }
    }
    if (this._playbackCursor >= events.length) {
      this.mode = 'idle';
    }
    return emitted;
  }

  /**
   * Stops active recording or playback and clears listeners.
   */
  stop() {
    this.mode = 'idle';
    this.activeRecording = null;
    this.playbackReplay = null;
    this._playbackCursor = 0;
    this._playbackCallbacks.clear();
  }
}
