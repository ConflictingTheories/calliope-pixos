/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Computes tactical Area-of-Effect (AoE) tiles within a zone for skills & spells.
 * @param {object} zone
 * @param {number} originX
 * @param {number} originY
 * @param {number} targetX
 * @param {number} targetY
 * @param {string|{ shape?: string, radius?: number, length?: number, mask?: Array<[number, number]> }} [patternDef='single']
 * @param {number} [maxHeightDiff=Infinity]
 * @returns {Array<{ x: number, y: number, z: number }>}
 */
export function getAoETiles(
  zone,
  originX,
  originY,
  targetX,
  targetY,
  patternDef = 'single',
  maxHeightDiff = Infinity
) {
  const def = typeof patternDef === 'string' ? { shape: patternDef } : patternDef || {};
  const shape = def.shape || 'single';
  const radius = def.radius ?? 1;
  const length = def.length ?? 3;
  const [tx, ty, ox, oy] = [targetX, targetY, originX, originY].map(Math.floor);
  const baseZ = zone.isInZone(tx + 0.5, ty + 0.5) ? zone.getHeight(tx + 0.5, ty + 0.5) : 0;

  const candidates = [];
  if (shape === 'single') candidates.push([tx, ty]);
  else if (shape === 'cross') {
    candidates.push([tx, ty]);
    for (let r = 1; r <= radius; r++) {
      candidates.push([tx + r, ty], [tx - r, ty], [tx, ty + r], [tx, ty - r]);
    }
  } else if (shape === '3x3') {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) candidates.push([tx + dx, ty + dy]);
  } else if (shape === 'diamond') {
    for (let dy = -radius; dy <= radius; dy++)
      for (let dx = -radius; dx <= radius; dx++)
        if (Math.abs(dx) + Math.abs(dy) <= radius) candidates.push([tx + dx, ty + dy]);
  } else if (shape === 'line' || shape === 'cone') {
    const dx = Math.sign(tx - ox);
    const dy = Math.sign(ty - oy);
    const stepX = Math.abs(tx - ox) >= Math.abs(ty - oy) ? dx || 1 : 0;
    const stepY = stepX === 0 ? dy || 1 : 0;
    for (let d = 0; d < length; d++) {
      if (shape === 'line') candidates.push([tx + stepX * d, ty + stepY * d]);
      else {
        for (let w = -d; w <= d; w++) {
          candidates.push([
            tx + stepX * d + (stepX === 0 ? w : 0),
            ty + stepY * d + (stepY === 0 ? w : 0),
          ]);
        }
      }
    }
  } else if (shape === 'custom_mask' && Array.isArray(def.mask)) {
    for (const [dx, dy] of def.mask) candidates.push([tx + dx, ty + dy]);
  } else candidates.push([tx, ty]);

  const result = [];
  const seen = new Set();
  for (const [cx, cy] of candidates) {
    const key = `${cx},${cy}`;
    if (seen.has(key) || !zone.isInZone(cx + 0.5, cy + 0.5)) continue;
    seen.add(key);
    const z = zone.getHeight(cx + 0.5, cy + 0.5);
    if (Math.abs(z - baseZ) <= maxHeightDiff + 0.001) result.push({ x: cx, y: cy, z });
  }
  return result;
}
