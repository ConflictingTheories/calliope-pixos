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
