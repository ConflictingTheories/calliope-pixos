/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Canonical normalized RGB (`[r, g, b]` in `0..1`) <-> `#rrggbb` hex
 * conversion utilities shared across Studio editors (Map, Atmosphere,
 * Skybox, Light, Cutscene, and Procedural Generators).
 */

/**
 * Clamps a numeric color channel into `[0, 1]`, falling back to `fallback` if non-finite.
 * @param {*} value
 * @param {number} [fallback=1]
 * @returns {number}
 */
function clamp01(value, fallback = 1) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
}

/**
 * Converts a normalized `[r, g, b]` (`0..1`) array into a `#rrggbb` hex string.
 * @param {number[]|null|undefined} rgb
 * @param {string} [fallback='#ffffff']
 * @returns {string}
 */
export function normRgbToHex(rgb, fallback = '#ffffff') {
  if (!Array.isArray(rgb) || rgb.length < 3) return fallback;
  return `#${rgb
    .slice(0, 3)
    .map(c =>
      Math.round(clamp01(c, 0) * 255)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;
}

/**
 * Converts a `#rrggbb` (or `rrggbb`) hex string into normalized `[r, g, b]` floats in `[0, 1]`.
 * @param {string|null|undefined} hex
 * @param {{ fallback?: [number, number, number], precision?: number|null }} [options]
 * @returns {[number, number, number]}
 */
export function hexToNormRgb(hex, { fallback = [1, 1, 1], precision = null } = {}) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!match) return [...fallback];
  const n = parseInt(match[1], 16);
  const raw = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  if (typeof precision === 'number') {
    return [
      Number(raw[0].toFixed(precision)),
      Number(raw[1].toFixed(precision)),
      Number(raw[2].toFixed(precision)),
    ];
  }
  return raw;
}

/**
 * Converts a `#rrggbb` or `#rrggbbaa` hex string into normalized `[r, g, b, 1]` floats.
 * @param {string|null|undefined} hex
 * @param {[number, number, number, number]} [fallback=[0.65, 0.72, 0.85, 1]]
 * @returns {[number, number, number, number]}
 */
export function hexToRgba01(hex = '#94a3b8', fallback = [0.65, 0.72, 0.85, 1]) {
  const clean = String(hex || '#94a3b8')
    .trim()
    .replace(/^#/, '');
  if (/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(clean)) {
    const [r, g, b] = hexToNormRgb(clean.slice(0, 6));
    return [r, g, b, 1];
  }
  return [...fallback];
}
