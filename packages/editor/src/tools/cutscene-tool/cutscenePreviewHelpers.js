/**
 * Pure palette and placeholder image helpers for `CutscenePlayer`.
 */

export const VFX_PRESET_PALETTES = {
  fire: ['#fbbf24', '#f97316', '#ef4444', '#fef08a'],
  ember: ['#fb923c', '#f97316', '#dc2626', '#fde047'],
  embers: ['#fb923c', '#f97316', '#dc2626', '#fde047'],
  ice: ['#e0f2fe', '#7dd3fc', '#38bdf8', '#0284c7'],
  frost: ['#e0f2fe', '#bae6fd', '#38bdf8', '#818cf8'],
  lightning: ['#fef08a', '#facc15', '#38bdf8', '#ffffff'],
  thunder: ['#fef08a', '#facc15', '#60a5fa', '#ffffff'],
  heal: ['#bbf7d0', '#4ade80', '#22c55e', '#fef08a'],
  poison: ['#d8b4fe', '#a855f7', '#4ade80', '#6b21a8'],
  dark: ['#c084fc', '#7e22ce', '#3b0764', '#f472b6'],
  light: ['#fef9c3', '#fde047', '#ffffff', '#7dd3fc'],
  water: ['#bae6fd', '#38bdf8', '#0284c7', '#e0f2fe'],
  slash: ['#ffffff', '#e2e8f0', '#38bdf8', '#facc15'],
  hit: ['#ffffff', '#fbbf24', '#f87171', '#f97316'],
  sparkle: ['#fef08a', '#38bdf8', '#f472b6', '#ffffff'],
  spark: ['#fde047', '#fb923c', '#ffffff', '#38bdf8'],
  petals: ['#fbcfe8', '#f472b6', '#fda4af', '#fff1f2'],
};

/**
 * Resolves a fallback preview color palette for a VFX preset name.
 * @param {string} preset
 * @returns {Array<string>}
 */
export function getVfxPalette(preset) {
  const key = String(preset || 'spark')
    .toLowerCase()
    .replace(/^vfx\/|\.vfx\.json$/g, '');
  for (const [name, colors] of Object.entries(VFX_PRESET_PALETTES)) {
    if (key.includes(name)) return colors;
  }
  return VFX_PRESET_PALETTES.sparkle;
}

/**
 * Converts a `#rrggbb` hex color string into normalized `[r, g, b]` floats in `[0, 1]`.
 * @param {string} hex
 * @returns {[number, number, number]}
 */
export function hexToRgb01(hex) {
  const clean = String(hex || '#ffffff').replace(/^#/, '');
  if (clean.length === 6) {
    const n = parseInt(clean, 16);
    if (Number.isFinite(n)) {
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    }
  }
  return [1, 0.9, 0.4];
}

/**
 * Deterministically samples active cutscene VFX instances into 3D world-space
 * billboard particles for `UnifiedWebGLRenderer` (`scene.particles3D`).
 * @param {Array<Record<string, any>>} activeVfxList
 * @param {number} nowMs
 * @param {(mx: number, my: number) => number} [resolveGroundZ]
 * @returns {Array<{ pos: [number, number, number], size: number, color: [number, number, number], alpha: number, additive: boolean }>}
 */
export function sampleCutsceneParticles3D(activeVfxList, nowMs, resolveGroundZ = null) {
  if (!Array.isArray(activeVfxList) || activeVfxList.length === 0) return [];
  const particles = [];

  for (const fx of activeVfxList) {
    if (!fx || fx.use2dPixelVfx) continue;
    const dur = Math.max(200, Number(fx.duration) || 800);
    const elapsed = Math.max(0, nowMs - (fx.startedAt || 0));
    if (elapsed > dur) continue;
    const progress = Math.min(1, elapsed / dur);
    const palette = getVfxPalette(fx.preset).map(hexToRgb01);
    const key = String(fx.preset || 'spark').toLowerCase();
    const isAdditive = !key.includes('dark') && !key.includes('smoke') && !key.includes('poison');

    const mx = Number.isFinite(fx.mapX) ? fx.mapX : 10;
    const my = Number.isFinite(fx.mapY) ? fx.mapY : 8;
    const groundZ = typeof resolveGroundZ === 'function' ? resolveGroundZ(mx, my) : 0;
    const baseZ = groundZ + (Number.isFinite(fx.z) ? fx.z : 0.6);
    const cx = mx + 0.5;
    const cy = my + 0.5;

    // Expanding ground/mid-air ring particles
    const ringCount = 10;
    const ringRadius = 0.22 + progress * 1.45;
    const ringAlpha = Math.max(0, (1 - progress) * 0.72);
    for (let r = 0; r < ringCount; r++) {
      const ang = (r / ringCount) * Math.PI * 2 + progress * 1.1;
      particles.push({
        pos: [cx + Math.cos(ang) * ringRadius, cy + Math.sin(ang) * ringRadius, baseZ + 0.08],
        size: Math.max(0.08, (1 - progress * 0.55) * 0.24),
        color: palette[r % palette.length],
        alpha: ringAlpha,
        additive: isAdditive,
      });
    }

    // 3D volumetric burst / rising spark particles
    const count = Math.min(48, Math.max(8, Number(fx.count) || 20));
    const seed = Number(fx.seed) || 1;
    for (let p = 0; p < count; p++) {
      const angle = (p / count) * Math.PI * 2 + seed * 0.73;
      const speedFactor = 0.45 + ((p * 37 + seed * 13) % 10) / 10;
      const dist = progress * 1.65 * speedFactor;
      const rise =
        key.includes('fire') || key.includes('ember') || key.includes('heal')
          ? progress * (1.2 + speedFactor * 0.9)
          : progress * (0.95 * speedFactor) - progress * progress * 0.55;
      particles.push({
        pos: [
          cx + Math.cos(angle) * dist,
          cy + Math.sin(angle) * dist,
          Math.max(groundZ + 0.05, baseZ + rise),
        ],
        size: Math.max(0.07, (1 - progress * 0.65) * 0.26),
        color: palette[p % palette.length],
        alpha: Math.max(0, 1 - progress),
        additive: isAdditive,
      });
    }
  }

  return particles;
}

/**
 * Generates an inline SVG placeholder data URI for a missing sprite or portrait.
 * @param {string} name
 * @param {string} [color='#112430']
 * @returns {string}
 */
export function generatePlaceholder(name, color = '#112430') {
  const displayName = String(name || 'SPRITE').toUpperCase();
  const textColor = '#f1f5f9';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="100%" height="100%" fill="${color}"/><text x="50%" y="50%" font-size="72" fill="${textColor}" text-anchor="middle" dominant-baseline="middle" font-family="system-ui, sans-serif" font-weight="bold">${displayName}</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

/**
 * Generates an inline SVG placeholder data URI for a missing backdrop.
 * @param {string} name
 * @returns {string}
 */
export function generateBackdropPlaceholder(name) {
  const displayName = String(name || 'BACKDROP').toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="100%" height="100%" fill="#08202a"/><text x="50%" y="80%" font-size="64" fill="#aee6ff" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="bold">${displayName}</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}
