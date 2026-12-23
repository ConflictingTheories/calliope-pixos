import { Direction } from '@Engine/utils/enums.js';
import { debug, debugError } from '../../../utils/debugLogger.js';

/** Default vertical height (in world units) a character can automatically step onto or over. */
export const DEFAULT_STEP_HEIGHT = 0.45;

/** Vertical clearance tolerance (in world units) when jumping over a solid object or ledge. */
export const JUMP_CLEARANCE_TOLERANCE = 0.12;

function computeTriangleBarycentricUV(t, dp0, dp1) {
  const ux = t[1][0] - t[0][0];
  const uy = t[1][1] - t[0][1];
  const vx = t[2][0] - t[0][0];
  const vy = t[2][1] - t[0][1];
  const det = ux * vy - uy * vx;
  if (Math.abs(det) < 1e-9) return [0, 0];
  const d = 1 / det;
  const px = dp0 - t[0][0];
  const py = dp1 - t[0][1];
  return [px * d * vy + py * -d * vx, px * -d * uy + py * d * ux];
}

export function isInZone(zone, x, y) {
  return x >= zone.bounds[0] && y >= zone.bounds[1] && x < zone.bounds[2] && y < zone.bounds[3];
}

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
  const rotY = Array.isArray(o?.rotation)
    ? Number(o.rotation[1]) || 0
    : Number(o?.rotation?.y) || 0;
  const contactMode =
    o?.contactMode ||
    (o?.walkableSurface ? 'walkable_top' : o?.blocking === false ? 'none' : 'solid');
  const surfaceOffsetZ = typeof o?.surfaceOffsetZ === 'number' ? o.surfaceOffsetZ : null;
  const cache = o && typeof o === 'object' ? o._contactBoundsCache : null;
  if (
    cache &&
    cache.px === px &&
    cache.py === py &&
    cache.pz === pz &&
    cache.ox === ox &&
    cache.oy === oy &&
    cache.sx === sx &&
    cache.sy === sy &&
    cache.sz === sz &&
    cache.rotY === rotY &&
    cache.contactMode === contactMode &&
    cache.surfaceOffsetZ === surfaceOffsetZ
  ) {
    return cache.bounds;
  }

  const fp = o?.contactFootprint;
  const ux = Array.isArray(o?.userScale) ? (o.userScale[0] ?? 1) : sx;
  const uy = Array.isArray(o?.userScale) ? (o.userScale[1] ?? 1) : sy;
  const uz = Array.isArray(o?.userScale) ? (o.userScale[2] ?? 1) : sz;

  let halfX = Array.isArray(fp)
    ? Math.max(0.15, ((fp[0] ?? 1) * ux) / 2)
    : Math.max(0.25, (sx * (o?.size?.x ?? 1)) / 2);
  let halfY = Array.isArray(fp)
    ? Math.max(0.15, ((fp[1] ?? 1) * uy) / 2)
    : Math.max(0.25, (sy * (o?.size?.y ?? 1)) / 2);

  // Swap horizontal footprint axes when rotated near ±90° around Y (world up)
  const normRot = Math.abs(((rotY % 180) + 180) % 180);
  if (normRot >= 45 && normRot <= 135) {
    const tmp = halfX;
    halfX = halfY;
    halfY = tmp;
  }

  const hasExplicitHeight = Array.isArray(fp) && fp[2] != null;
  const heightZ = hasExplicitHeight
    ? Math.max(0.1, Number(fp[2]) * uz)
    : Math.max(0.1, sz * (o?.size?.z ?? 1));

  const modelTopZ = pz + heightZ;
  const topZ = surfaceOffsetZ !== null ? modelTopZ + surfaceOffsetZ : modelTopZ;
  const bounds = {
    minX: cx - halfX,
    maxX: cx + halfX,
    minY: cy - halfY,
    maxY: cy + halfY,
    baseZ: pz,
    topZ,
    contactMode,
    stepHeight: typeof o?.stepHeight === 'number' ? o.stepHeight : null,
    underpassWalkable: o?.underpassWalkable !== false,
  };
  if (o && typeof o === 'object' && Object.isExtensible(o)) {
    o._contactBoundsCache = {
      px,
      py,
      pz,
      ox,
      oy,
      sx,
      sy,
      sz,
      rotY,
      contactMode,
      surfaceOffsetZ,
      bounds,
    };
  }
  return bounds;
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
    if (zone.engine?.debug) debugError('ZoneData', `Height out of bounds [${x}, ${y}]`);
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
      allowJump: Boolean(attr?.allowJump),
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
    if (bounds.contactMode === 'none') continue;
    if (x >= bounds.minX && x < bounds.maxX && y >= bounds.minY && y < bounds.maxY) {
      if (bounds.contactMode === 'walkable_top') {
        layers.push({
          z: bounds.topZ,
          type: 'object_surface',
          walkable: true,
          objectId: o.id,
        });
        if (!bounds.underpassWalkable && layers[0] && layers[0].z < bounds.topZ - 0.05) {
          layers[0].walkable = false;
        }
      } else if (bounds.contactMode === 'solid') {
        layers.push({
          z: bounds.topZ,
          baseZ: bounds.baseZ,
          type: 'object_top',
          walkable: true,
          stepHeight: bounds.stepHeight ?? DEFAULT_STEP_HEIGHT,
          objectId: o.id,
        });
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
    const limit = isLadder
      ? Infinity
      : isStairs
        ? Math.max(maxStepHeight, 1.55)
        : layer.type === 'object_top'
          ? (layer.stepHeight ?? DEFAULT_STEP_HEIGHT)
          : maxStepHeight;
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
    if (zone.engine?.debug) debugError('ZoneData', `Height out of bounds [${x}, ${y}]`);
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

  // Step-on / jump-land surfaces on solid 3D objects when character is at or within stepHeight of topZ
  const objectTops = layers.filter(l => l.type === 'object_top');
  if (objectTops.length > 0) {
    let bestTop = null;
    for (const top of objectTops) {
      const stepLimit = top.stepHeight ?? DEFAULT_STEP_HEIGHT;
      const canStand =
        typeof currentZ === 'number' ? currentZ >= top.z - stepLimit : top.z - groundZ <= stepLimit;
      if (canStand && (bestTop === null || top.z > bestTop)) {
        bestTop = top.z;
      }
    }
    if (bestTop !== null && bestTop > groundZ) {
      return bestTop;
    }
  }

  return groundZ;
}

/**
 * Checks whether a world position (x, y) is enterable via walking or jumping.
 * - Solid 3D objects shorter than `stepHeight` (default 0.45) allow stepping on/over.
 * - Taller solid 3D objects block walking, and block jumping unless `z` clears `topZ - tolerance`.
 * - Non-walkable tiles (e.g. water, pits) block both walking and jumping unless `cellAttr.allowJump === true`.
 *
 * @param {Zone} zone - Zone.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {*} [direction] - Direction.
 * @param {string} [ignoreSpriteId] - Ignore sprite ID.
 * @param {{ z?: number|null, airborne?: boolean, stepHeight?: number, maxTerrainStep?: number }|null} [opts] - Elevation/jump context.
 * @returns {boolean|null}
 */
export function isWalkable(
  zone,
  x,
  y,
  direction = Direction.All,
  ignoreSpriteId = null,
  opts = null
) {
  if (!zone.isInZone(x, y)) return null;

  const gx = Math.floor(x);
  const gy = Math.floor(y);
  const refZ = typeof opts?.z === 'number' && !Number.isNaN(opts.z) ? opts.z : null;
  const airborne = Boolean(opts?.airborne);
  const defaultStep = typeof opts?.stepHeight === 'number' ? opts.stepHeight : DEFAULT_STEP_HEIGHT;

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
    if (!o.walkable && ((o.pos?.x === x && o.pos?.y === y) || (xHit && yHit)) && o.blocking) {
      const objStep = bounds.stepHeight ?? defaultStep;
      if (refZ !== null) {
        // When grounded: small enough to step onto/over, or already standing on top
        if (!airborne && bounds.topZ <= refZ + objStep) {
          continue;
        }
        // When airborne: jumping high enough to clear the object
        if (airborne && refZ >= bounds.topZ - JUMP_CLEARANCE_TOLERANCE) {
          continue;
        }
        // Underneath a raised object (e.g., arch/overhang) if underpass is allowed
        if (bounds.underpassWalkable && bounds.baseZ >= refZ + 1.2) {
          continue;
        }
        return false;
      }
      // No explicit Z supplied: only allow stepping over genuinely low props
      if (bounds.topZ - bounds.baseZ <= objStep) {
        continue;
      }
      return false;
    }
  }

  const localX = gx - zone.bounds[0];
  const localY = gy - zone.bounds[1];
  const cellAttr = zone.getCellAttribute(localX, localY);
  const isElevatedStructure = Boolean(
    cellAttr &&
    (cellAttr.elevationType === 'overpass' ||
      cellAttr.elevationType === 'bridge' ||
      cellAttr.elevationType === 'stairs' ||
      cellAttr.elevationType === 'ladder') &&
    typeof cellAttr.upperZ === 'number'
  );
  if (isElevatedStructure) {
    return true;
  }

  const baseTileWalkable =
    cellAttr?.walkable !== false &&
    (zone.walkability[localY * zone.size[0] + localX] & direction) !== 0;

  if (!baseTileWalkable) {
    // Non-walkable tiles (water, pits, cliffs) block jumping UNLESS explicitly flagged `allowJump: true`
    if (airborne && cellAttr?.allowJump === true) {
      return true;
    }
    return false;
  }

  // Enforce terrain step-up / jump-clearance when Z is known
  if (refZ !== null && typeof zone._getGroundHeight === 'function') {
    const isClimber = cellAttr?.elevationType === 'stairs' || cellAttr?.elevationType === 'ladder';
    if (!isClimber) {
      const targetGroundZ = zone._getGroundHeight(x, y);
      const maxTerrainStep = typeof opts?.maxTerrainStep === 'number' ? opts.maxTerrainStep : 0.85;
      if (!airborne && targetGroundZ > refZ + maxTerrainStep) {
        return false;
      }
      if (airborne && targetGroundZ > refZ + JUMP_CLEARANCE_TOLERANCE) {
        return false;
      }
    }
  }

  return true;
}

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
