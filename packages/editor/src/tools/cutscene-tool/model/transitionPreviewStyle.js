/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Compute deterministic CSS style properties for a live preview transition overlay
 * at normalized `progress` in `[0..1]`.
 *
 * `direction === 'in'` clears from covered (1 -> 0);
 * `direction === 'out'` covers the scene (0 -> 1).
 *
 * @param {string} effect
 * @param {'in'|'out'|string} [direction='out']
 * @param {number} [progress=0.5]
 * @returns {Record<string, any>}
 */
export function buildTransitionOverlayStyle(effect = 'fade', direction = 'out', progress = 0.5) {
  const name = String(effect || 'fade').toLowerCase();
  const t = Math.max(0, Math.min(1, Number(progress) || 0));
  const isIn =
    direction === 'in' || name.endsWith('_in') || name.endsWith('-in') || name === 'fadein';
  // cover = 0 means fully visible scene, cover = 1 means fully covered by transition
  const cover = isIn ? 1 - t : t;

  if (name === 'white_out' || name === 'white' || name === 'radial_flash' || name === 'flash') {
    return {
      background: '#ffffff',
      opacity: cover,
    };
  }

  if (name === 'iris_wipe' || name === 'iris' || name === 'circle') {
    // Open circle shrinks to 0% as cover -> 1; mask out center using radial-gradient
    const radiusPct = Math.max(0, (1 - cover) * 78);
    return {
      background: `radial-gradient(circle at 50% 50%, transparent ${radiusPct.toFixed(1)}%, #05070d ${(radiusPct + 1.5).toFixed(1)}%)`,
      opacity: 1,
    };
  }

  if (name === 'diamond_wipe') {
    const size = Math.max(0, (1 - cover) * 100);
    const half = size / 2;
    // Use an inverted polygon via conic/linear fallback: clip-path covers outside as cover grows
    return {
      background: '#05070d',
      opacity: 0.96,
      clipPath:
        cover >= 0.99
          ? 'none'
          : `polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%, 50% ${50 - half}%, ${50 - half}% 50%, 50% ${50 + half}%, ${50 + half}% 50%, 50% ${50 - half}%)`,
    };
  }

  if (name === 'wipe' || name === 'scanline_wipe' || name === 'curtain' || name === 'shutter') {
    const pct = Math.round(cover * 100);
    return {
      background:
        name === 'scanline_wipe' || name === 'shutter'
          ? `repeating-linear-gradient(180deg, #05070d 0px, #05070d ${Math.max(1, Math.round(cover * 12))}px, transparent ${Math.max(1, Math.round(cover * 12))}px, transparent 12px)`
          : '#05070d',
      opacity: name === 'scanline_wipe' || name === 'shutter' ? 1 : 0.96,
      clipPath:
        name === 'scanline_wipe' || name === 'shutter' ? undefined : `inset(0 ${100 - pct}% 0 0)`,
    };
  }

  if (name === 'bayer_fade' || name === 'pixelate_dissolve' || name === 'dissolve') {
    const dotSize = Math.max(2, Math.round(cover * 8));
    return {
      background: `radial-gradient(circle, #05070d ${dotSize}px, transparent ${dotSize}px)`,
      backgroundSize: '8px 8px',
      opacity: Math.min(1, cover * 1.15),
    };
  }

  if (
    name === 'battle_shatter' ||
    name === 'vortex_swirl' ||
    name === 'swirl' ||
    name === 'glitch_tear'
  ) {
    return {
      background:
        'conic-gradient(from 0deg at 50% 50%, rgba(5,7,13,0.95) 0deg, rgba(15,23,42,0.85) 90deg, rgba(5,7,13,0.95) 180deg, rgba(30,41,59,0.9) 270deg, rgba(5,7,13,0.95) 360deg)',
      opacity: cover,
      transform: `scale(${(1 + cover * 0.14).toFixed(3)}) rotate(${Math.round(cover * 22)}deg)`,
    };
  }

  // Default fade / fade_in / fade_out
  return {
    background: '#05070d',
    opacity: cover,
  };
}
