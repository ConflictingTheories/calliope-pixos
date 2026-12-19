/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * createScopedEventTarget — Creates a scoped EventTarget attached to a host object,
 * replacing window.dispatchEvent / window.addEventListener leakage in core-js.
 * @param {Object} [host] - Optional host object to attach the event target to.
 * @returns {EventTarget}
 */
export function createScopedEventTarget(host = {}) {
  const target = new EventTarget();
  // Bind handleEvent to preserve `this` for the host object
  target.handleEvent = event => {
    const handler = host['on' + event.type];
    if (typeof handler === 'function') {
      handler(event);
    }
  };
  return target;
}
