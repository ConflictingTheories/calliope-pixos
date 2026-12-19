/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Structured, non-noisy engine telemetry.
 *
 * Emits a `pixos:engine-telemetry` CustomEvent (browser) so Studio and Console
 * can surface degradations (missing assets, WebGL fallbacks, failed decodes)
 * without spamming the console. Safe to call in Node/worker contexts.
 *
 * @param {string} scope - Subsystem, e.g. `'AudioSystem'`.
 * @param {string} event - Stable machine-readable event name, e.g. `'audio-load-failed'`.
 * @param {Record<string, any>} [detail] - Extra non-sensitive context.
 * @returns {Record<string, any>} The emitted payload (useful for tests).
 */
export function emitEngineTelemetry(scope, event, detail = {}) {
  const payload = { scope, event, ...detail, timestamp: Date.now() };
  if (
    typeof window !== 'undefined' &&
    typeof window.dispatchEvent === 'function' &&
    typeof CustomEvent === 'function'
  ) {
    try {
      window.dispatchEvent(new CustomEvent('pixos:engine-telemetry', { detail: payload }));
    } catch {
      // Telemetry must never break rendering or playback.
    }
  }
  return payload;
}

export default emitEngineTelemetry;
