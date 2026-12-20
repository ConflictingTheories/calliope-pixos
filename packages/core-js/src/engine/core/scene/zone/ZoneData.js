import { Direction } from '@Engine/utils/enums.js';
import { debug } from '@Engine/utils/debugLogger.js';

/**
 * Computes triangle barycentric UV.
 * @param {number} t - T.
 * @param {number} dp0 - Dp0.
 * @param {number} dp1 - Dp1.
 * @returns {number[]}
 */
function computeTriangleBarycentricUV(t, dp0, dp1) {
  const ux = t[1][0] - t[0][0];
  const uy = t[1][1] - t[0][1];
  const vx = t[2][0] - t[0][0];
  const vy = t[2][1] - t[0][1];
  const det = ux * vy - uy * vx;
  if (Math.abs(det) < 1e-9) return [0, 0];
  const d = 1 / det;
  const t0 = d * vy;
  const t1 = -d * vx;
  const t2 = -d * uy;
  const t3 = d * ux;
  const px = dp0 - t[0][0];
  const py = dp1 - t[0][1];
  return [px * t0 + py * t1, px * t2 + py * t3];
}

/**
 * Checks whether in zone.
 * @param {Zone} zone - Zone.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @returns {boolean}
 */
export function isInZone(zone, x, y) {
  return x >= zone.bounds[0] && y >= zone.bounds[1] && x < zone.bounds[2] && y < zone.bounds[3];
}

/**
 * Gets cell attribute.
 * @param {Zone} zone - Zone.
 * @param {*} localX - Local x.
 * @param {*} localY - Local y.
 * @returns {*|null}
 */
export function getCellAttribute(zone, localX, localY) {
  if (!zone.attributes) return null;
  if (Array.isArray(zone.attributes)) {
    return zone.attributes[localY]?.[localX] || null;
  }
  if (Array.isArray(zone.attributes.cells)) {
    return zone.attributes.cells[localY]?.[localX] || null;
  }
  return null;
}

/**
 * Gets object contact bounds.
 * @param {*} o - O.
 * @returns {Record<string, any>}
 */
export function getObjectContactBounds(o) {
  const px = Array.isArray(o?.pos) ? (o.pos[0] ?? 0) : (o?.pos?.x ?? 0);
  const py = Array.isArray(o?.pos) ? (o.pos[1] ?? 0) : (o?.pos?.y ?? 0);
  const pz = Array.isArray(o?.pos) ? (o.pos[2] ?? 0) : (o?.pos?.z ?? 0);
  const ox = Array.isArray(o?.drawOffset)
    ? (o.drawOffset[0] ?? 0.5)
    : typeof o?.drawOffset?.x === 'number'
      ? o.drawOffset.x
      : 0.5;
  const oy = Array.isArray(o?.drawOffset)
    ? (o.drawOffset[1] ?? 0.5)
    : typeof o?.drawOffset?.y === 'number'
      ? o.drawOffset.y
      : 0.5;
  const cx = px + ox;
  const cy = py + oy;
  const sx = Array.isArray(o?.scale)
    ? (o.scale[0] ?? 1)
    : typeof o?.scale === 'number'
      ? o.scale
      : (o?.scale?.x ?? 1);
  const sy = Array.isArray(o?.scale)
    ? (o.scale[1] ?? 1)
    : typeof o?.scale === 'number'
      ? o.scale
      : (o?.scale?.y ?? 1);
  const sz = Array.isArray(o?.scale)
    ? (o.scale[2] ?? 1)
    : typeof o?.scale === 'number'
      ? o.scale
      : (o?.scale?.z ?? 1);
  const fp = o?.contactFootprint;
  const ux = Array.isArray(o?.userScale) ? (o.userScale[0] ?? 1) : sx;
  const uy = Array.isArray(o?.userScale) ? (o.userScale[1] ?? 1) : sy;
  const halfX = Array.isArray(fp)
    ? Math.max(0.25, ((fp[0] ?? 1) * ux) / 2)
    : Math.max(0.25, (sx * (o?.size?.x ?? 1)) / 2);
  const halfY = Array.isArray(fp)
    ? Math.max(0.25, ((fp[1] ?? 1) * uy) / 2)
    : Math.max(0.25, (sy * (o?.size?.y ?? 1)) / 2);
  const bz = Array.isArray(fp) && fp[2] != null ? fp[2] : (o?.size?.z ?? 1);
  const contactMode =
    o?.contactMode ||
    (o?.walkableSurface ? 'walkable_top' : o?.blocking === false ? 'none' : 'solid');
  const modelTopZ = pz + Math.max(0.1, sz * bz);
  const topZ = typeof o?.surfaceOffsetZ === 'number' ? modelTopZ + o.surfaceOffsetZ : modelTopZ;
  return {
    minX: cx - halfX,
    maxX: cx + halfX,
    minY: cy - halfY,
    maxY: cy + halfY,
    baseZ: pz,
    topZ,
    contactMode,
    underpassWalkable: o?.underpassWalkable !== false,
  };
}

/**
 * Gets ground height.
 * @param {Zone} zone - Zone.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @returns {number}
 */
export function getGroundHeight(zone, x, y) {
  if (!zone.isInZone(x, y)) {
    if (zone.engine?.debug) console.error(`Height out of bounds [${x}, ${y}]`);
    return 0;
  }

  const i = Math.floor(x);
  const j = Math.floor(y);
  const dp0 = x - i;
  const dp1 = y - j;

  const heightOverride =
    zone.heights &&
    zone.heights[j - zone.bounds[1]] &&
    typeof zone.heights[j - zone.bounds[1]][i - zone.bounds[0]] === 'number'
      ? zone.heights[j - zone.bounds[1]][i - zone.bounds[0]]
      : null;

  const idx = (j - zone.bounds[1]) * zone.size[0] + (i - zone.bounds[0]);
  const cell = Array.isArray(zone.cells) ? zone.cells[idx] : null;
  if (!Array.isArray(cell)) {
    return heightOverride ?? 0;
  }
  const n = Math.floor(cell.length / 3);

  // Sample all walkable geometry layers and take the highest valid surface at (dp0, dp1)
  // so sprites climbing stairs, ramps, or stacked platforms smoothly follow the top surface.
  let bestWalkZ = null;
  for (let l = 0; l < n; l++) {
    const poly = zone.tileset.getTileWalkPoly(cell[3 * l]);
    if (!poly) continue;
    const baseZ = typeof cell[3 * l + 2] === 'number' ? cell[3 * l + 2] : 0;
    const effectiveBaseZ = heightOverride !== null ? heightOverride : baseZ;

    for (let p = 0; p < poly.length; p++) {
      const uv = computeTriangleBarycentricUV(poly[p], dp0, dp1);
      const w = uv[0] + uv[1];
      const eps = 1e-4;
      if (uv[0] >= -eps && uv[1] >= -eps && w <= 1 + eps) {
        const uClamped = Math.max(0, Math.min(1, uv[0]));
        const vClamped = Math.max(0, Math.min(1, uv[1]));
        const wClamped = Math.min(1, uClamped + vClamped);
        const t = poly[p];
        const computed =
          effectiveBaseZ + (1 - wClamped) * t[0][2] + uClamped * t[1][2] + vClamped * t[2][2];
        if (bestWalkZ === null || computed > bestWalkZ) {
          bestWalkZ = computed;
        }
      }
    }
  }

  if (bestWalkZ !== null) {
    if (zone.engine?.debug) {
      zone.__getHeightLogCount = (zone.__getHeightLogCount || 0) + 1;
      if (zone.__getHeightLogCount < 4)
        debug(
          'Zone.getHeight',
          `sample (x=${x},y=${y}) -> i=${i}, j=${j}, computed=${bestWalkZ.toFixed(2)}`
        );
    }
    return bestWalkZ;
  }

  if (n > 0) {
    const poly = zone.tileset.getTileWalkPoly(cell[0]);
    if (poly && poly.length > 0) {
      const baseZ = typeof cell[2] === 'number' ? cell[2] : 0;
      const effectiveBaseZ = heightOverride !== null ? heightOverride : baseZ;
      const t = poly[0];
      const avgZ = effectiveBaseZ + (t[0][2] + t[1][2] + t[2][2]) / 3;
      if (zone.engine?.debug)
        debug(
          'Zone.getHeight',
          `walkPoly fallback for (${x},${y}), using avg of first tri = ${avgZ.toFixed(2)}`
        );
      return avgZ;
    }
  }

  const baseZ = typeof cell[2] === 'number' ? cell[2] : 0;
  const heightOffset = heightOverride !== null ? heightOverride : 0;
  return baseZ + heightOffset;
}

/**
 * Gets elevation layers.
 * @param {Zone} zone - Zone.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @returns {Array<any>}
 */
export function getElevationLayers(zone, x, y) {
  if (!zone.isInZone(x, y)) return [];
  const gx = Math.floor(x);
  const gy = Math.floor(y);
  const localX = gx - zone.bounds[0];
  const localY = gy - zone.bounds[1];
  const groundZ = zone._getGroundHeight(x, y);
  const attr = zone.getCellAttribute(localX, localY);
  const type = attr?.elevationType || 'ground';
  const tileWalkable =
    zone.walkability && zone.size
      ? (zone.walkability[localY * zone.size[0] + localX] ?? 0) !== 0
      : true;
  const groundWalkable =
    tileWalkable &&
    attr?.walkable !== false &&
    (type === 'overpass' || type === 'bridge' ? attr?.underpassWalkable !== false : true);
  const layers = [
    {
      z: groundZ,
      type: type === 'overpass' || type === 'bridge' ? 'ground' : type,
      walkable: groundWalkable,
      ...(attr?.stairsDir ? { stairsDir: attr.stairsDir } : {}),
    },
  ];
  if ((type === 'overpass' || type === 'bridge') && typeof attr?.upperZ === 'number') {
    layers.push({
      z: attr.upperZ,
      type,
      walkable: true,
      ...(attr.invisible ? { invisible: true } : {}),
    });
  }
  if (type === 'ladder' && typeof attr?.upperZ === 'number' && attr.upperZ > groundZ) {
    layers.push({
      z: attr.upperZ,
      type: 'ladder',
      walkable: true,
    });
  }
  const objs = zone.objectList?.length ? zone.objectList : Object.values(zone.objectDict || {});
  for (const o of objs) {
    if (!o || o.removed || o.visible === false) continue;
    const bounds = zone._getObjectContactBounds(o);
    if (bounds.contactMode !== 'walkable_top') continue;
    if (x >= bounds.minX && x < bounds.maxX && y >= bounds.minY && y < bounds.maxY) {
      layers.push({
        z: bounds.topZ,
        type: 'object_surface',
        walkable: true,
        objectId: o.id,
      });
      if (!bounds.underpassWalkable && layers[0] && layers[0].z < bounds.topZ - 0.05) {
        layers[0].walkable = false;
      }
    }
  }
  return layers;
}

/**
 * Checks whether traverse elevation.
 * @param {Zone} zone - Zone.
 * @param {*} fromX - From x.
 * @param {*} fromY - From y.
 * @param {number} fromZ - From z.
 * @param {*} toX - To x.
 * @param {*} toY - To y.
 * @param {number} [maxStepHeight] - Max step height.
 * @returns {{ allowed: boolean, targetZ: any, layerType: string }|{ allowed: boolean, targetZ: any, layerType: any }}
 */
export function canTraverseElevation(zone, fromX, fromY, fromZ, toX, toY, maxStepHeight = 0.85) {
  const fromLayers = zone.getElevationLayers(fromX, fromY);
  const toLayers = zone.getElevationLayers(toX, toY);
  if (toLayers.length === 0) return { allowed: false, targetZ: fromZ, layerType: 'none' };

  const onClimber = fromLayers.some(l => l.type === 'ladder' || l.type === 'stairs');
  let best = null;
  for (const layer of toLayers) {
    if (!layer.walkable) continue;
    const dz = Math.abs(layer.z - fromZ);
    const isLadder = layer.type === 'ladder' || onClimber;
    const isStairs = layer.type === 'stairs';
    const limit = isLadder ? Infinity : isStairs ? Math.max(maxStepHeight, 1.55) : maxStepHeight;
    if (dz <= limit && (!best || dz < Math.abs(best.z - fromZ))) {
      best = layer;
    }
  }
  if (!best) return { allowed: false, targetZ: fromZ, layerType: 'blocked' };
  return { allowed: true, targetZ: best.z, layerType: best.type };
}

/**
 * Gets height.
 * @param {Zone} zone - Zone.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {number} [currentZ] - Current z.
 * @returns {number}
 */
export function getHeight(zone, x, y, currentZ = null) {
  if (!zone.isInZone(x, y)) {
    if (zone.engine?.debug) console.error(`Height out of bounds [${x}, ${y}]`);
    return 0;
  }
  const groundZ = zone._getGroundHeight(x, y);
  const gx = Math.floor(x);
  const gy = Math.floor(y);
  const localX = gx - zone.bounds[0];
  const localY = gy - zone.bounds[1];
  const attr = zone.getCellAttribute(localX, localY);
  const type = attr?.elevationType || 'ground';

  if ((type === 'stairs' || type === 'ladder') && typeof attr?.upperZ === 'number') {
    const dir = String(attr.stairsDir || 'N').toUpperCase();
    const fx = Math.max(0, Math.min(1, x - gx));
    const fy = Math.max(0, Math.min(1, y - gy));
    let t = 0.5;
    if (dir === 'N') t = fy;
    else if (dir === 'S') t = 1 - fy;
    else if (dir === 'E') t = fx;
    else if (dir === 'W') t = 1 - fx;
    return groundZ + (attr.upperZ - groundZ) * t;
  }

  const layers = zone.getElevationLayers(x, y);
  const elevated = layers.filter(
    l => l.walkable && (l.type === 'overpass' || l.type === 'bridge' || l.type === 'object_surface')
  );
  if (elevated.length > 0) {
    const groundLayer = layers[0];
    if (!groundLayer?.walkable) {
      return elevated[elevated.length - 1].z;
    }
    if (typeof currentZ === 'number') {
      let bestElevated = null;
      let bestElevatedDist = Infinity;
      for (const el of elevated) {
        const span = el.z - groundLayer.z;
        const threshold = span > 0 ? groundLayer.z + Math.min(0.65, span * 0.35) : el.z;
        if (currentZ >= threshold) {
          const d = Math.abs(el.z - currentZ);
          if (d < bestElevatedDist) {
            bestElevatedDist = d;
            bestElevated = el;
          }
        }
      }
      if (bestElevated) return bestElevated.z;
      return groundLayer.z;
    }
  }
  return groundZ;
}

/**
 * Checks whether walkable.
 * @param {Zone} zone - Zone.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {*} [direction] - Direction.
 * @param {string} [ignoreSpriteId] - Ignore sprite ID.
 * @returns {boolean|null}
 */
export function isWalkable(zone, x, y, direction = Direction.All, ignoreSpriteId = null) {
  if (!zone.isInZone(x, y)) return null;

  const gx = Math.floor(x);
  const gy = Math.floor(y);

  for (const sId in zone.spriteDict) {
    const s = zone.spriteDict[sId];
    if (!s || s.removed || s.visible === false) continue;
    if (ignoreSpriteId && (sId === ignoreSpriteId || s.id === ignoreSpriteId)) continue;
    if (Math.floor(s.pos.x) !== gx || Math.floor(s.pos.y) !== gy) continue;
    if (!s.walkable && !s.blocking && s.override) return true;
    if (!s.walkable && s.blocking) return false;
  }

  for (const oId in zone.objectDict) {
    const o = zone.objectDict[oId];
    if (!o || o.removed || o.visible === false) continue;
    const bounds = zone._getObjectContactBounds(o);
    const xHit = x >= bounds.minX && x < bounds.maxX;
    const yHit = y >= bounds.minY && y < bounds.maxY;

    if (bounds.contactMode === 'none') continue;
    if (bounds.contactMode === 'walkable_top' && xHit && yHit) {
      return true;
    }

    if (!o.walkable && xHit && yHit && !o.blocking && o.override) return true;
    if (!o.walkable && ((o.pos?.x === x && o.pos?.y === y) || (xHit && yHit)) && o.blocking)
      return false;
  }

  const localX = gx - zone.bounds[0];
  const localY = gy - zone.bounds[1];
  const cellAttr = zone.getCellAttribute(localX, localY);
  if (
    cellAttr &&
    (cellAttr.elevationType === 'overpass' ||
      cellAttr.elevationType === 'bridge' ||
      cellAttr.elevationType === 'stairs' ||
      cellAttr.elevationType === 'ladder') &&
    typeof cellAttr.upperZ === 'number'
  ) {
    return true;
  }
  if (cellAttr && cellAttr.walkable === false) {
    return false;
  }

  return (zone.walkability[localY * zone.size[0] + localX] & direction) !== 0;
}

/**
 * Gets ao e tiles.
 * @param {Zone} zone - Zone.
 * @param {*} originX - Origin x.
 * @param {*} originY - Origin y.
 * @param {*} targetX - Target x.
 * @param {*} targetY - Target y.
 * @param {string} [patternDef] - Pattern def.
 * @param {*} [maxHeightDiff] - Max height diff.
 * @returns {Array<any>}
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
  const tx = Math.floor(targetX);
  const ty = Math.floor(targetY);
  const ox = Math.floor(originX);
  const oy = Math.floor(originY);
  const baseZ = zone.isInZone(tx + 0.5, ty + 0.5) ? zone.getHeight(tx + 0.5, ty + 0.5) : 0;

  const candidates = [];
  if (shape === 'single') {
    candidates.push([tx, ty]);
  } else if (shape === 'cross') {
    candidates.push([tx, ty]);
    for (let r = 1; r <= radius; r++) {
      candidates.push([tx + r, ty], [tx - r, ty], [tx, ty + r], [tx, ty - r]);
    }
  } else if (shape === '3x3') {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        candidates.push([tx + dx, ty + dy]);
      }
    }
  } else if (shape === 'diamond') {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.abs(dx) + Math.abs(dy) <= radius) {
          candidates.push([tx + dx, ty + dy]);
        }
      }
    }
  } else if (shape === 'line') {
    const dx = Math.sign(tx - ox);
    const dy = Math.sign(ty - oy);
    const stepX = Math.abs(tx - ox) >= Math.abs(ty - oy) ? dx || 1 : 0;
    const stepY = stepX === 0 ? dy || 1 : 0;
    for (let i = 0; i < length; i++) {
      candidates.push([tx + stepX * i, ty + stepY * i]);
    }
  } else if (shape === 'cone') {
    const dx = Math.sign(tx - ox);
    const dy = Math.sign(ty - oy);
    const stepX = Math.abs(tx - ox) >= Math.abs(ty - oy) ? dx || 1 : 0;
    const stepY = stepX === 0 ? dy || 1 : 0;
    for (let d = 0; d < length; d++) {
      for (let w = -d; w <= d; w++) {
        candidates.push([
          tx + stepX * d + (stepX === 0 ? w : 0),
          ty + stepY * d + (stepY === 0 ? w : 0),
        ]);
      }
    }
  } else if (shape === 'custom_mask' && Array.isArray(def.mask)) {
    for (const [dx, dy] of def.mask) {
      candidates.push([tx + dx, ty + dy]);
    }
  } else {
    candidates.push([tx, ty]);
  }

  const result = [];
  const seen = new Set();
  for (const [cx, cy] of candidates) {
    const key = `${cx},${cy}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!zone.isInZone(cx + 0.5, cy + 0.5)) continue;
    const z = zone.getHeight(cx + 0.5, cy + 0.5);
    if (Math.abs(z - baseZ) <= maxHeightDiff + 0.001) {
      result.push({ x: cx, y: cy, z });
    }
  }
  return result;
}
