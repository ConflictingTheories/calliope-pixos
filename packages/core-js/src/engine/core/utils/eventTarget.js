/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * createScopedEventTarget — Creates a scoped EventTarget attached to a host object,
 * replacing global `window.dispatchEvent` / `window.addEventListener` leakage in core-js.
 * @param {Object} [host] - Optional host object to attach the event target to.
 * @returns {EventTarget}
 */
export function createScopedEventTarget(host = {}) {
  const target = new globalThis.EventTarget();
  // Bind handleEvent to preserve `this` for the host object
  target.handleEvent = event => {
    const handler = host['on' + event.type];
    if (typeof handler === 'function') {
      handler(event);
    }
  };
  return target;
}

/**
 * Dispatches an engine event on the scoped `engine.events` EventTarget (when available)
 * and optionally mirrors it to `window` for single-viewport backward compatibility.
 * Multi-viewport embeds can set `engine.mirrorEventsToWindow = false` to eliminate
 * cross-viewport global event collisions completely.
 *
 * @param {Record<string, any>|null|undefined} engine
 * @param {string} type
 * @param {any} [detail]
 * @param {{ mirrorWindow?: boolean }} [options]
 * @returns {boolean}
 */
export function dispatchEngineEvent(engine, type, detail, options = {}) {
  if (typeof CustomEvent !== 'function') return false;
  let dispatched = false;
  const scopedTarget = engine?.events || engine?.context?.events || null;
  if (scopedTarget && typeof scopedTarget.dispatchEvent === 'function') {
    try {
      scopedTarget.dispatchEvent(new CustomEvent(type, { detail }));
      dispatched = true;
    } catch {
      // Scoped listener errors must never break engine execution
    }
  }
  const shouldMirror =
    options.mirrorWindow !== false &&
    engine?.mirrorEventsToWindow !== false &&
    typeof window !== 'undefined' &&
    typeof window.dispatchEvent === 'function';
  if (shouldMirror) {
    try {
      window.dispatchEvent(new CustomEvent(type, { detail }));
      dispatched = true;
    } catch {
      // Window listener errors must never break engine execution
    }
  }
  return dispatched;
}
