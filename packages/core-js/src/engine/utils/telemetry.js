/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { dispatchEngineEvent } from '../core/utils/eventTarget.js';

/**
 * Structured, non-noisy engine telemetry.
 *
 * Emits a `pixos:engine-telemetry` CustomEvent on the scoped `engine.events` target
 * (when provided) and mirrors to `window` unless disabled, so Studio and Console
 * can surface degradations without spamming the console. Safe in Node/worker contexts.
 *
 * @param {string} scope - Subsystem, e.g. `'AudioSystem'`.
 * @param {string} event - Stable machine-readable event name, e.g. `'audio-load-failed'`.
 * @param {Record<string, any>} [detail] - Extra non-sensitive context.
 * @param {Record<string, any>|null} [engine=null] - Optional engine instance for scoped dispatch.
 * @returns {Record<string, any>} The emitted payload (useful for tests).
 */
export function emitEngineTelemetry(scope, event, detail = {}, engine = null) {
  const payload = { scope, event, ...detail, timestamp: Date.now() };
  dispatchEngineEvent(engine, 'pixos:engine-telemetry', payload);
  return payload;
}

export default emitEngineTelemetry;
