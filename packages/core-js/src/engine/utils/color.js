/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Parses a hex color (`#rgb`, `#rrggbb`, or `#rrggbbaa`) into normalized `[r, g, b, a]` (0..255).
 * @param {string} hex
 * @param {[number, number, number, number]} [fallback=[255, 255, 255, 255]]
 * @returns {[number, number, number, number]}
 */
export function parseHexColor(hex, fallback = [255, 255, 255, 255]) {
  if (typeof hex !== 'string') return fallback;
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return fallback;
    return [r, g, b, 255];
  }
  if (clean.length === 6 || clean.length === 8) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    const a = clean.length === 8 ? parseInt(clean.slice(6, 8), 16) : 255;
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) || Number.isNaN(a)) return fallback;
    return [r, g, b, a];
  }
  return fallback;
}

/**
 * Parses a CSS hex or `rgb()` / `rgba()` color string into `[r, g, b, a]` (r/g/b in 0..255, a in 0..1).
 * @param {string} color
 * @param {[number, number, number, number]|null} [fallback=null]
 * @returns {[number, number, number, number]|null}
 */
export function parseCssColor(color, fallback = null) {
  if (typeof color !== 'string') return fallback;
  const s = color.trim();
  if (!s) return fallback;
  if (s.startsWith('#')) {
    const [r, g, b, a] = parseHexColor(s, [NaN, NaN, NaN, 255]);
    if (Number.isNaN(r)) return fallback;
    return [r, g, b, a / 255];
  }
  const match = s.match(
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i
  );
  if (match) {
    return [
      Math.max(0, Math.min(255, Number(match[1]) || 0)),
      Math.max(0, Math.min(255, Number(match[2]) || 0)),
      Math.max(0, Math.min(255, Number(match[3]) || 0)),
      match[4] === undefined ? 1 : Math.max(0, Math.min(1, Number(match[4]))),
    ];
  }
  const named = {
    black: [0, 0, 0, 1],
    white: [255, 255, 255, 1],
    transparent: [0, 0, 0, 0],
  };
  return named[s.toLowerCase()] || fallback;
}

/**
 * WCAG 2.1 relative luminance for an sRGB `[r, g, b]` color (0..255).
 * @param {[number, number, number]} rgb
 * @returns {number}
 */
export function relativeLuminance([r, g, b]) {
  const toLinear = c => {
    const v = Math.max(0, Math.min(1, c / 255));
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * Computes WCAG contrast ratio between two CSS colors (1..21).
 * @param {string} fg
 * @param {string} bg
 * @returns {number}
 */
export function contrastRatio(fg, bg) {
  const c1 = parseCssColor(fg);
  const c2 = parseCssColor(bg);
  if (!c1 || !c2) return 21;
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Ensures foreground text has at least `minRatio` contrast against `bg`.
 * Prevents unreadable dark-on-dark or light-on-light canvas menus when themes
 * supply partial overrides.
 * @param {string} fg
 * @param {string} bg
 * @param {number} [minRatio=4.5]
 * @returns {string}
 */
export function ensureContrastColor(fg, bg, minRatio = 4.5) {
  const bgRgba = parseCssColor(bg);
  if (!bgRgba) return fg;
  const fgRgba = parseCssColor(fg);
  if (fgRgba && contrastRatio(fg, bg) >= minRatio) {
    return fg;
  }
  const bgLum = relativeLuminance(bgRgba);
  return bgLum > 0.42 ? '#0f172a' : '#f8fafc';
}
