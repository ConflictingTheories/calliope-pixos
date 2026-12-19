/**
 * Shared effect lifecycle and palette helpers for PixelVfxLibrary modules.
 */
import { parseHexColor } from './PixelVfxBuffer.js';

/** Helper to create a seekable/updatable pixel effect from a pure draw(frame, layer, progress, state) fn. @param {{ duration?: number, loop?: boolean, origin?: any, initState?: Function, render: any }} options - Options object. @returns {{ duration: any, origin: any }} */
export function makeEffect({
  duration = 0.65,
  loop = false,
  origin = null,
  initState = () => ({}),
  render,
}) {
  let elapsed = 0;
  const state = initState();
  return {
    duration,
    origin,
    setPosition(nx, ny) {
      if (!origin) return;
      if (Number.isFinite(nx)) origin.x = nx;
      if (Number.isFinite(ny)) origin.y = ny;
    },
    update(dt = 1 / 60) {
      elapsed += Math.max(0, dt);
      if (loop && duration > 0) elapsed = elapsed % duration;
    },
    seek(timeSec) {
      elapsed = Math.max(0, Number(timeSec) || 0);
      if (loop && duration > 0) elapsed = elapsed % duration;
    },
    draw(frame, layer = 'front') {
      if (!loop && elapsed > duration) return;
      const t = duration > 0 ? Math.min(1, Math.max(0, elapsed / duration)) : 1;
      render(frame, layer, t, state, elapsed);
    },
    done() {
      return !loop && elapsed >= duration;
    },
  };
}

/** Creates palette. @param {*} colors - Colors. @param {number} [alpha] - Alpha. @returns {Array} */
export function makePalette(colors, alpha = 255) {
  return colors.map(c => parseHexColor(c, alpha));
}

/** Resolves a user palette override merged over an effect's default palette. `opts.palette` may be a full replacement array or an object of `{ primary, secondary, accent, dark, light }` role hints. Either form lets authors re-skin a built-in effect without rewriting it. @param {string[]} defaults @param {string[]|Record<string,string>|null|undefined} override @returns {string[]} */
export function resolvePalette(defaults, override) {
  if (!override) return defaults;
  if (Array.isArray(override) && override.length > 0) return override;
  if (typeof override === 'object') {
    const roles = ['light', 'primary', 'secondary', 'accent', 'dark'];
    const mapped = defaults.map(
      (fallback, idx) => override[roles[idx]] || override[idx] || fallback
    );
    for (const role of roles) {
      if (override[role] && !mapped.includes(override[role])) mapped.push(override[role]);
    }
    return mapped;
  }
  return defaults;
}

/** Applies an alpha multiplier (0-1) to a packed ABGR color, returning 0 when fully transparent so it can be used as an optional `lightAbgr` argument. @param {number} colorAbgr - Color abgr. @param {*} multiplier - Multiplier. @returns {number} */
export function scaleAlpha(colorAbgr, multiplier) {
  if (!colorAbgr) return 0;
  const a = Math.round(((colorAbgr >>> 24) & 0xff) * Math.max(0, Math.min(1, multiplier)));
  if (a <= 0) return 0;
  return ((colorAbgr & 0x00ffffff) | (a << 24)) >>> 0;
}
