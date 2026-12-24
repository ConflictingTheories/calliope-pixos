/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Reactive Studio playtest active-state coordinator.
 * Replaces implicit `window.__PIXOS_PLAYTEST_ACTIVE__` globals so background
 * WebGL preview canvases and the Playtest HMR bridge subscribe cleanly without
 * polluting the global window object.
 */

let playtestActive = false;
const listeners = new Set();

/**
 * Returns whether a Studio playtest session is currently active.
 * @returns {boolean}
 */
export function isPlaytestActive() {
  return playtestActive;
}

/**
 * Updates the active playtest state and notifies all subscribers when it changes.
 * @param {boolean} active - Whether playtest is active.
 */
export function setPlaytestActive(active) {
  const next = Boolean(active);
  if (next === playtestActive) return;
  playtestActive = next;
  for (const listener of listeners) {
    try {
      listener(next);
    } catch {
      // Isolate subscriber errors so one preview cannot block others.
    }
  }
}

/**
 * Subscribes to playtest active-state transitions.
 * @param {(active: boolean) => void} listener - Callback invoked on state change.
 * @returns {() => void} Unsubscribe function.
 */
export function subscribePlaytestActive(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export default { isPlaytestActive, setPlaytestActive, subscribePlaytestActive };
