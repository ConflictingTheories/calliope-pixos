/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { invert, mul } from '../../utils/math/matrix4.js';
import { debugWarn } from '../../utils/debugLogger.js';

/**
 * Deterministic 24-bit color-picking ID allocator, non-stalling CPU ray-AABB/cell picker,
 * and optional WebGL2 async PBO (PIXEL_PACK_BUFFER + fenceSync) scene picker.
 */
export default class ScenePicker {
  /**
   * @param {import('../index.js').default} engine
   */
  constructor(engine) {
    this.engine = engine;
    /** @type {number} Monotonic deterministic picking ID counter */
    this._nextObjId = 1;
    /** @type {number} Zone IDs are packed into the 6-bit blue channel of the tile picker */
    this._nextZoneObjId = 1;
    this._zoneObjIdWrapped = false;
    /** @type {boolean} Prefer CPU ray-casting on hover/click to avoid GPU readPixels stalls */
    this.preferCpuRayPicking = true;
    /** @type {WebGLBuffer|null} */
    this._pbo = null;
    /** @type {WebGLSync|null} */
    this._pboSync = null;
    /** @type {Uint8Array} */
    this._pboReadBuf = new Uint8Array(4);
    /** @type {number} */
    this._lastAsyncPickedId = 0;
  }

  /**
   * Allocates a deterministic monotonic 24-bit picker ID with 2-bit type tagging
   * in bits 22..23 (0=tile, 1=sprite, 2=object, 3=zone) and a 22-bit counter (1..4194303).
   * @param {'tile'|'sprite'|'object'} [kind='sprite']
   * @returns {number}
   */
  allocateObjId(kind = 'sprite') {
    const tags = { tile: 0, sprite: 1, object: 2 };
    const tag = (tags[kind] ?? 1) & 0x3;
    const seq = this._nextObjId & 0x3fffff;
    this._nextObjId = (this._nextObjId % 0x3ffffe) + 1;
    return (tag << 22) | seq;
  }

  /**
   * Allocates a 6-bit zone id (1..63) for the tile-picking pass.
   * @returns {number}
   */
  allocateZoneObjId() {
    const id = this._nextZoneObjId;
    if (id >= 63) {
      this._nextZoneObjId = 1;
      if (!this._zoneObjIdWrapped) {
        this._zoneObjIdWrapped = true;
        debugWarn('ScenePicker', '[Picker] 63 zones reached; tile-picking zone IDs will wrap');
      }
    } else {
      this._nextZoneObjId = id + 1;
    }
    return id;
  }

  /**
   * Decodes the 2-bit type tag embedded by {@link allocateObjId}.
   * @param {number} id
   * @returns {'tile'|'sprite'|'object'|'zone'}
   */
  decodeObjId(id) {
    return ['tile', 'sprite', 'object', 'zone'][(id >>> 22) & 0x3];
  }

  /**
   * Unprojects a screen coordinate `(screenX, screenY)` into a world-space ray
   * `{ origin: [x,y,z], dir: [dx,dy,dz] }` using the inverse View-Projection matrix.
   * Returns null if matrices are unavailable or singular.
   * @param {number} screenX
   * @param {number} screenY
   * @returns {{ origin: number[], dir: number[] }|null}
   */
  screenToWorldRay(screenX, screenY, options = {}) {
    const rm = this.engine?.renderManager;
    const canvas = this.engine?.gl?.canvas || this.engine?.canvas;
    if (!rm?.uProjMat || !rm?.camera?.uViewMat || !canvas) return null;

    let w;
    let h;
    if (options.isBufferPixels) {
      w = Math.max(1, canvas.width || 1);
      h = Math.max(1, canvas.height || 1);
    } else {
      const rect = canvas.getBoundingClientRect
        ? canvas.getBoundingClientRect()
        : { width: canvas.width || 1, height: canvas.height || 1 };
      w = Math.max(1, rect.width || canvas.width || 1);
      h = Math.max(1, rect.height || canvas.height || 1);
    }
    const ndcX = (screenX / w) * 2 - 1;
    const ndcY = 1 - (screenY / h) * 2;

    const invVP = invert(mul(rm.uProjMat, rm.camera.uViewMat));
    if (!invVP) return null;

    const unproject = ndcZ => {
      const x = invVP[0] * ndcX + invVP[4] * ndcY + invVP[8] * ndcZ + invVP[12];
      const y = invVP[1] * ndcX + invVP[5] * ndcY + invVP[9] * ndcZ + invVP[13];
      const z = invVP[2] * ndcX + invVP[6] * ndcY + invVP[10] * ndcZ + invVP[14];
      const ww = invVP[3] * ndcX + invVP[7] * ndcY + invVP[11] * ndcZ + invVP[15];
      if (!Number.isFinite(ww) || Math.abs(ww) < 1e-8) return null;
      return [x / ww, y / ww, z / ww];
    };

    const nearPt = unproject(-1);
    const farPt = unproject(1);
    if (!nearPt || !farPt) return null;

    const dx = farPt[0] - nearPt[0];
    const dy = farPt[1] - nearPt[1];
    const dz = farPt[2] - nearPt[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-8) return null;
    return { origin: nearPt, dir: [dx / len, dy / len, dz / len] };
  }

  /**
   * Unprojects DOM viewport coordinates `(clientX, clientY)` into a world-space ray
   * using a fresh `getBoundingClientRect()` measurement (immune to HiDPI scaling and
   * stale layout caches).
   * @param {number} clientX
   * @param {number} clientY
   * @returns {{ origin: number[], dir: number[] }|null}
   */
  clientToWorldRay(clientX, clientY) {
    const canvas = this.engine?.gl?.canvas || this.engine?.canvas;
    if (!canvas) return null;
    const rect =
      typeof canvas.getBoundingClientRect === 'function'
        ? canvas.getBoundingClientRect()
        : { left: 0, top: 0, width: canvas.width || 1, height: canvas.height || 1 };
    if (!rect.width || !rect.height) return null;
    return this.screenToWorldRay(clientX - rect.left, clientY - rect.top, {
      isBufferPixels: false,
    });
  }

  /**
   * Slab ray-AABB intersection test returning hit distance `t >= 0` or `null`.
   * @private
   */
  _rayAABB(origin, dir, minX, minY, minZ, maxX, maxY, maxZ) {
    let tMin = -Infinity;
    let tMax = Infinity;
    const ox = origin[0];
    const oy = origin[1];
    const oz = origin[2];
    const dx = dir[0];
    const dy = dir[1];
    const dz = dir[2];

    if (Math.abs(dx) < 1e-9) {
      if (ox < minX || ox > maxX) return null;
    } else {
      let t1 = (minX - ox) / dx;
      let t2 = (maxX - ox) / dx;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tMin) tMin = t1;
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return null;
    }

    if (Math.abs(dy) < 1e-9) {
      if (oy < minY || oy > maxY) return null;
    } else {
      let t1 = (minY - oy) / dy;
      let t2 = (maxY - oy) / dy;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tMin) tMin = t1;
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return null;
    }

    if (Math.abs(dz) < 1e-9) {
      if (oz < minZ || oz > maxZ) return null;
    } else {
      let t1 = (minZ - oz) / dz;
      let t2 = (maxZ - oz) / dz;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tMin) tMin = t1;
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return null;
    }

    if (tMax < 0) return null;
    return tMin >= 0 ? tMin : 0;
  }

  /**
   * Resolves the canonical world-space ground anchor `[x, y, z]` of a runtime sprite,
   * matching `Sprite.getGroundAnchorWorldPos()` (`pos + [0.5, 0.5, 0] + drawOffset`).
   * @private
   */
  _resolveSpriteAnchor(sp) {
    if (typeof sp?.getGroundAnchorWorldPos === 'function') {
      const anchor = sp.getGroundAnchorWorldPos();
      if (Array.isArray(anchor) && anchor.length >= 3) return anchor;
    }
    const px = Array.isArray(sp?.pos) ? (sp.pos[0] ?? 0) : (sp?.pos?.x ?? 0);
    const py = Array.isArray(sp?.pos) ? (sp.pos[1] ?? 0) : (sp?.pos?.y ?? 0);
    const pz = Array.isArray(sp?.pos) ? (sp.pos[2] ?? 0) : (sp?.pos?.z ?? 0);
    const ox = Array.isArray(sp?.drawOffset)
      ? Number(sp.drawOffset[0]) || 0
      : Number(sp?.drawOffset?.x) || 0;
    const oy = Array.isArray(sp?.drawOffset)
      ? Number(sp.drawOffset[1]) || 0
      : Number(sp?.drawOffset?.y) || 0;
    const oz = Array.isArray(sp?.drawOffset)
      ? Number(sp.drawOffset[2]) || 0
      : Number(sp?.drawOffset?.z) || 0;
    return [px + 0.5 + ox, py + 0.5 + oy, pz + oz];
  }

  /**
   * Resolves the canonical world-space anchor `[x, y, z]` of a 3D ModelObject,
   * matching `ModelObject.draw()` (`pos + drawOffset` where drawOffset defaults to `[0.5, 0.5, 0]`).
   * @private
   */
  _resolveObjectAnchor(obj) {
    const px = Array.isArray(obj?.pos) ? (obj.pos[0] ?? 0) : (obj?.pos?.x ?? 0);
    const py = Array.isArray(obj?.pos) ? (obj.pos[1] ?? 0) : (obj?.pos?.y ?? 0);
    const pz = Array.isArray(obj?.pos) ? (obj.pos[2] ?? 0) : (obj?.pos?.z ?? 0);
    const ox = Array.isArray(obj?.drawOffset)
      ? (obj.drawOffset[0] ?? 0.5)
      : typeof obj?.drawOffset?.x === 'number'
        ? obj.drawOffset.x
        : 0.5;
    const oy = Array.isArray(obj?.drawOffset)
      ? (obj.drawOffset[1] ?? 0.5)
      : typeof obj?.drawOffset?.y === 'number'
        ? obj.drawOffset.y
        : 0.5;
    const oz = Array.isArray(obj?.drawOffset)
      ? (obj.drawOffset[2] ?? 0)
      : typeof obj?.drawOffset?.z === 'number'
        ? obj.drawOffset.z
        : 0;
    return [px + ox, py + oy, pz + oz];
  }

  /**
   * Tests a world ray against a sprite's camera-facing billboard quad matching
   * `Sprite.draw()` / `spriteDraw.js` (`getGroundAnchorWorldPos` + `_quadBounds`
   * rotated to face the active camera). Falls back to AABB if view matrix is absent.
   * @private
   */
  _rayTestSprite(ray, sp, anchor, viewMat) {
    const [ax, ay, az] = anchor;
    const sx =
      typeof sp.scale === 'number'
        ? Math.abs(sp.scale) || 1
        : Array.isArray(sp.scale)
          ? Math.abs(Number(sp.scale[0])) || 1
          : Math.abs(Number(sp.scale?.x)) || 1;
    const sz =
      typeof sp.scale === 'number'
        ? Math.abs(sp.scale) || 1
        : Array.isArray(sp.scale)
          ? Math.abs(Number(sp.scale[2] ?? sp.scale[1] ?? sp.scale[0])) || 1
          : Math.abs(Number(sp.scale?.z ?? sp.scale?.y ?? sp.scale?.x)) || 1;

    const wWorld =
      sp._worldSize?.[0] ?? (Array.isArray(sp.worldSize) ? Number(sp.worldSize[0]) : 0);
    const hWorld =
      sp._worldSize?.[1] ?? (Array.isArray(sp.worldSize) ? Number(sp.worldSize[1]) : 0);
    const left = sp._quadBounds
      ? (sp._quadBounds.left ?? -0.5) * sx
      : -(Number(sp.pickRadius) || (wWorld > 0 ? wWorld * 0.5 : 0.45) * sx);
    const right = sp._quadBounds
      ? (sp._quadBounds.right ?? 0.5) * sx
      : Number(sp.pickRadius) || (wWorld > 0 ? wWorld * 0.5 : 0.45) * sx;
    const bottom = sp._quadBounds ? (sp._quadBounds.bottom ?? 0) * sz : 0;
    const top = sp._quadBounds
      ? (sp._quadBounds.top ?? 1.2) * sz
      : Number(sp.pickHeight) || Math.max(0.8, (hWorld > 0 ? hWorld : 1.2) * sz);

    // Camera horizontal right vector in world XY from viewMatrix row 0: (m[0], m[4], 0)
    if (viewMat && viewMat.length >= 8) {
      let rx = Number(viewMat[0]) || 1;
      let ry = Number(viewMat[4]) || 0;
      const rLen = Math.hypot(rx, ry);
      if (rLen > 1e-4) {
        rx /= rLen;
        ry /= rLen;
        // Billboard plane normal in XY is perpendicular to camera right vector
        const nx = ry;
        const ny = -rx;
        const denom = ray.dir[0] * nx + ray.dir[1] * ny;
        if (Math.abs(denom) > 1e-6) {
          const t = ((ax - ray.origin[0]) * nx + (ay - ray.origin[1]) * ny) / denom;
          if (t >= 0) {
            const hx = ray.origin[0] + ray.dir[0] * t - ax;
            const hy = ray.origin[1] + ray.dir[1] * t - ay;
            const hz = ray.origin[2] + ray.dir[2] * t - az;
            const localX = hx * rx + hy * ry;
            if (localX >= left && localX <= right && hz >= bottom && hz <= top) {
              return t;
            }
          }
        }
        return null;
      }
    }

    const halfW = Math.max(Math.abs(left), Math.abs(right), 0.3);
    return this._rayAABB(
      ray.origin,
      ray.dir,
      ax - halfW,
      ay - halfW,
      az + bottom,
      ax + halfW,
      ay + halfW,
      az + top
    );
  }

  /**
   * Tests a world ray against a 3D ModelObject's oriented bounding box.
   * Uses `obj.getAABB()` directly when available (matching `ModelObject`'s
   * normalized `this.size * this.scale`, `contactFootprint`, and `drawOffset`)
   * and applies Euler degree yaw rotation matching `ModelObject.draw()`.
   * @private
   */
  _rayTestObject(ray, obj, anchor) {
    let cx = anchor[0];
    let cy = anchor[1];
    const az = anchor[2];
    let minX;
    let maxX;
    let minY;
    let maxY;
    let minZ;
    let maxZ;

    const aabb = typeof obj.getAABB === 'function' ? obj.getAABB() : null;
    if (
      aabb?.min &&
      aabb?.max &&
      Number.isFinite(aabb.min.x) &&
      Number.isFinite(aabb.max.x) &&
      Number.isFinite(aabb.min.z) &&
      Number.isFinite(aabb.max.z)
    ) {
      cx = (aabb.min.x + aabb.max.x) * 0.5;
      cy = (aabb.min.y + aabb.max.y) * 0.5;
      const hx = Math.max(0.18, (aabb.max.x - aabb.min.x) * 0.5);
      const hy = Math.max(0.18, (aabb.max.y - aabb.min.y) * 0.5);
      minX = -hx;
      maxX = hx;
      minY = -hy;
      maxY = hy;
      minZ = aabb.min.z - az;
      maxZ = Math.max(minZ + 0.25, aabb.max.z - az);
    } else if (obj.size && obj.scale) {
      const sx = Math.abs(Number(obj.scale?.x ?? obj.scale?.[0] ?? obj.scale ?? 1)) || 1;
      const sy = Math.abs(Number(obj.scale?.y ?? obj.scale?.[1] ?? obj.scale ?? 1)) || 1;
      const sz = Math.abs(Number(obj.scale?.z ?? obj.scale?.[2] ?? obj.scale ?? 1)) || 1;
      const hx = Math.max(0.18, Math.abs(Number(obj.size.x ?? 1)) * sx * 0.5);
      const hy = Math.max(0.18, Math.abs(Number(obj.size.y ?? 1)) * sy * 0.5);
      const h = Math.max(0.25, Math.abs(Number(obj.size.z ?? 1)) * sz);
      minX = -hx;
      maxX = hx;
      minY = -hy;
      maxY = hy;
      minZ = 0;
      maxZ = h;
    } else {
      const uScale = Array.isArray(obj.userScale)
        ? obj.userScale
        : Array.isArray(obj.scale)
          ? obj.scale
          : typeof obj.scale === 'number'
            ? [obj.scale, obj.scale, obj.scale]
            : [obj.scale?.x ?? 1, obj.scale?.y ?? 1, obj.scale?.z ?? 1];
      const sx = Math.max(0.1, Math.abs(Number(uScale[0]) || 1));
      const sy = Math.max(0.1, Math.abs(Number(uScale[1]) || 1));
      const sz = Math.max(0.1, Math.abs(Number(uScale[2]) || 1));
      const halfW = (Number(obj.pickRadius) || 0.5) * Math.max(sx, sy);
      const height = (Number(obj.pickHeight) || 1.2) * sz;
      minX = -halfW;
      maxX = halfW;
      minY = -halfW;
      maxY = halfW;
      minZ = 0;
      maxZ = height;
    }

    // ModelObject.draw() applies rotate(90 deg, X) before Euler degrees (rx, ry, rz),
    // so model Y becomes world Z: ry is world-Z yaw for ModelObject instances,
    // while plain mock/data objects may supply yaw in rotation[2] / rotation.z.
    let yawRad = 0;
    if (typeof obj.rotation === 'number') {
      yawRad = Math.abs(obj.rotation) > Math.PI * 2 ? (obj.rotation * Math.PI) / 180 : obj.rotation;
    } else if (Array.isArray(obj.rotation)) {
      const ry = Number(obj.rotation[1]) || 0;
      const rz = Number(obj.rotation[2]) || 0;
      const deg = Math.abs(ry) > 1e-4 ? ry : rz;
      yawRad = (deg * Math.PI) / 180;
    } else if (obj.rotation && typeof obj.rotation === 'object') {
      const ry = Number(obj.rotation.y) || 0;
      const rz = Number(obj.rotation.z) || 0;
      const deg = Math.abs(ry) > 1e-4 ? ry : rz;
      yawRad = (deg * Math.PI) / 180;
    } else if (typeof obj.rotate === 'number' && Math.abs(obj.rotate) > 1e-5) {
      yawRad = Math.abs(obj.rotate) > Math.PI * 2 ? (obj.rotate * Math.PI) / 180 : obj.rotate;
    }

    const rx0 = ray.origin[0] - cx;
    const ry0 = ray.origin[1] - cy;
    const rz0 = ray.origin[2] - az;
    let loX = rx0;
    let loY = ry0;
    let ldX = ray.dir[0];
    let ldY = ray.dir[1];
    if (Math.abs(yawRad) > 1e-5) {
      const c = Math.cos(-yawRad);
      const s = Math.sin(-yawRad);
      loX = rx0 * c - ry0 * s;
      loY = rx0 * s + ry0 * c;
      ldX = ray.dir[0] * c - ray.dir[1] * s;
      ldY = ray.dir[0] * s + ray.dir[1] * c;
    }
    return this._rayAABB(
      [loX, loY, rz0],
      [ldX, ldY, ray.dir[2]],
      minX,
      minY,
      minZ,
      maxX,
      maxY,
      maxZ
    );
  }

  /**
   * Unified 3D CPU ray-picker across sprites, 3D objects, and elevated terrain tiles
   * from DOM viewport `(clientX, clientY)` coordinates.
   * @param {number} clientX
   * @param {number} clientY
   * @returns {{ kind: 'sprite'|'object'|'tile', id: number, entityId?: string|null, entity?: object|null, cell: { x: number, y: number, z: number }|null, worldPos?: [number, number, number], distance?: number }|null}
   */
  pickByClientPoint(clientX, clientY) {
    const canvas = this.engine?.gl?.canvas || this.engine?.canvas;
    if (!canvas) return null;
    const rect =
      typeof canvas.getBoundingClientRect === 'function'
        ? canvas.getBoundingClientRect()
        : { left: 0, top: 0, width: canvas.width || 1, height: canvas.height || 1 };
    if (!rect.width || !rect.height) return null;
    return this.pickByRay(clientX - rect.left, clientY - rect.top, { isBufferPixels: false });
  }

  /**
   * Non-stalling 3D CPU ray-AABB / elevated-heightfield picker.
   * Tests sprites (using canonical `getGroundAnchorWorldPos` + camera-facing billboard quad),
   * 3D objects (using canonical `getAABB` + Euler yaw OBB), and elevated terrain tile columns
   * in one unified world-space raycast, returning the closest hit by ray distance `t`.
   *
   * @param {number} screenX
   * @param {number} screenY
   * @param {{ isBufferPixels?: boolean }} [options]
   * @returns {{ kind: string, id: number, entityId?: string|null, entity?: object|null, cell: { x: number, y: number, z?: number }|null, worldPos?: [number, number, number], distance?: number }|null}
   */
  pickByRay(screenX, screenY, options = {}) {
    const engine = this.engine;
    const world = engine?.spritz?.world;
    const zone = world?.currentZone || world?.zoneList?.[0];
    const canvas = engine?.gl?.canvas || engine?.canvas;
    const rm = engine?.renderManager;
    if (!zone || !canvas || !rm?.camera) return null;

    const sprites =
      Array.isArray(zone.spriteList) && zone.spriteList.length > 0
        ? zone.spriteList
        : (world.spriteList || []).filter(s => !s?.zone || s.zone === zone);
    const objects =
      Array.isArray(zone.objectList) && zone.objectList.length > 0
        ? zone.objectList
        : (world.objectList || []).filter(o => !o?.zone || o.zone === zone);
    const ray = this.screenToWorldRay(screenX, screenY, options);
    const viewMat = rm.camera.uViewMat;

    if (ray) {
      let bestEntity = null;
      let bestEntityT = Infinity;

      for (const sp of sprites) {
        if (!sp || sp.visible === false || sp.removed) continue;
        if (!sp.objId && !sp.id) continue;
        const anchor = this._resolveSpriteAnchor(sp);
        const [ax, ay, az] = anchor;
        const t = this._rayTestSprite(ray, sp, anchor, viewMat);
        if (t !== null && t < bestEntityT) {
          bestEntityT = t;
          bestEntity = {
            kind: 'sprite',
            id: sp.objId || 0,
            entityId: sp.id || null,
            entity: sp,
            cell: { x: Math.floor(ax), y: Math.floor(ay), z: az },
            worldPos: [
              ray.origin[0] + ray.dir[0] * t,
              ray.origin[1] + ray.dir[1] * t,
              ray.origin[2] + ray.dir[2] * t,
            ],
            distance: t,
          };
        }
      }

      for (const obj of objects) {
        if (!obj || obj.visible === false || obj.removed) continue;
        if (!obj.objId && !obj.id) continue;
        const anchor = this._resolveObjectAnchor(obj);
        const t = this._rayTestObject(ray, obj, anchor);
        if (t !== null && t < bestEntityT) {
          bestEntityT = t;
          bestEntity = {
            kind: 'object',
            id: obj.objId || 0,
            entityId: obj.id || null,
            entity: obj,
            cell: { x: Math.floor(anchor[0]), y: Math.floor(anchor[1]), z: anchor[2] },
            worldPos: [
              ray.origin[0] + ray.dir[0] * t,
              ray.origin[1] + ray.dir[1] * t,
              ray.origin[2] + ray.dir[2] * t,
            ],
            distance: t,
          };
        }
      }

      // Elevated tile column ray-AABB pass (aligned with the exact same ray as sprites & objects)
      let bestTile = null;
      let bestTileT = Infinity;
      const bx = zone.bounds?.[0] ?? 0;
      const by = zone.bounds?.[1] ?? 0;
      const w = zone.size?.[0] ?? 0;
      const h = zone.size?.[1] ?? 0;
      const zoneObjId = (zone.objId ?? 1) & 0x3f;

      if (w > 0 && h > 0) {
        const zoneHit = this._rayAABB(ray.origin, ray.dir, bx, by, -16, bx + w, by + h, 64);
        if (zoneHit !== null) {
          const hasHeightFn = typeof zone.getHeight === 'function';
          for (let j = 0; j < h; j++) {
            for (let i = 0; i < w; i++) {
              const cx = bx + i;
              const cy = by + j;
              const zTop = hasHeightFn ? zone.getHeight(cx + 0.5, cy + 0.5) : 0;
              const zMin = Math.min(-0.05, zTop - 1.5);
              const t = this._rayAABB(ray.origin, ray.dir, cx, cy, zMin, cx + 1, cy + 1, zTop);
              if (t !== null && t < bestTileT) {
                bestTileT = t;
                const tileId = (i & 0xff) | ((j & 0xff) << 8) | (zoneObjId << 16);
                bestTile = {
                  kind: 'tile',
                  id: tileId,
                  entityId: null,
                  entity: null,
                  cell: { x: cx, y: cy, z: zTop },
                  worldPos: [
                    ray.origin[0] + ray.dir[0] * t,
                    ray.origin[1] + ray.dir[1] * t,
                    ray.origin[2] + ray.dir[2] * t,
                  ],
                  distance: t,
                };
              }
            }
          }
        }
      }

      // Ground-plane z = 0 fallback if no elevated column matched
      if (!bestTile && Math.abs(ray.dir[2]) > 1e-6) {
        const tGround = -ray.origin[2] / ray.dir[2];
        if (tGround >= 0) {
          const gx = ray.origin[0] + ray.dir[0] * tGround;
          const gy = ray.origin[1] + ray.dir[1] * tGround;
          const localX = Math.floor(gx - bx);
          const localY = Math.floor(gy - by);
          if (localX >= 0 && localY >= 0 && localX < w && localY < h) {
            const cx = bx + localX;
            const cy = by + localY;
            const zTop =
              typeof zone.getHeight === 'function' ? zone.getHeight(cx + 0.5, cy + 0.5) : 0;
            const tileId = (localX & 0xff) | ((localY & 0xff) << 8) | (zoneObjId << 16);
            bestTile = {
              kind: 'tile',
              id: tileId,
              entityId: null,
              entity: null,
              cell: { x: cx, y: cy, z: zTop },
              worldPos: [gx, gy, zTop],
              distance: tGround,
            };
            bestTileT = tGround;
          }
        }
      }

      // Return nearest hit by ray distance (small 0.08 epsilon lets floor-mounted entities win ties)
      if (bestEntity && (!bestTile || bestEntityT <= bestTileT + 0.08)) {
        return bestEntity;
      }
      return bestTile;
    }

    // Fallback approximation when projection/view matrices are not yet initialized
    const cam = rm.camera;
    const target = cam.target || cam.position || { x: 0, y: 0, z: 0 };
    let w;
    let h;
    if (options.isBufferPixels) {
      w = Math.max(1, canvas.width || 1);
      h = Math.max(1, canvas.height || 1);
    } else {
      const rect = canvas.getBoundingClientRect
        ? canvas.getBoundingClientRect()
        : { width: canvas.width || 1, height: canvas.height || 1 };
      w = Math.max(1, rect.width || canvas.width || 1);
      h = Math.max(1, rect.height || canvas.height || 1);
    }
    const nx = (screenX / w) * 2 - 1;
    const ny = 1 - (screenY / h) * 2;
    const dist = cam.distance ?? 18;
    const worldX = (target.x ?? 0) + nx * (dist * 0.5);
    const worldY = (target.y ?? 0) - ny * (dist * 0.5);

    let best = null;
    let bestDist = 0.85;
    for (const sp of sprites) {
      const [sx, sy, sz] = this._resolveSpriteAnchor(sp);
      const d = Math.hypot(worldX - sx, worldY - sy);
      if (d < bestDist && (sp.objId || sp.id)) {
        bestDist = d;
        best = {
          kind: 'sprite',
          id: sp.objId || 0,
          entityId: sp.id || null,
          entity: sp,
          cell: { x: Math.floor(sx), y: Math.floor(sy), z: sz },
        };
      }
    }
    if (best) return best;

    for (const obj of objects) {
      const [ox, oy, oz] = this._resolveObjectAnchor(obj);
      const d = Math.hypot(worldX - ox, worldY - oy);
      if (d < bestDist && (obj.objId || obj.id)) {
        bestDist = d;
        best = {
          kind: 'object',
          id: obj.objId || 0,
          entityId: obj.id || null,
          entity: obj,
          cell: { x: Math.floor(ox), y: Math.floor(oy), z: oz },
        };
      }
    }
    return best;
  }

  /**
   * Queues a non-blocking WebGL2 PIXEL_PACK_BUFFER readback + fenceSync from the 1x1 picker FBO.
   * Returns true if async PBO readback was scheduled (no GPU stall).
   * @returns {boolean}
   */
  startAsyncPickReadback() {
    const gl = this.engine?.gl;
    if (
      !gl ||
      gl.PIXEL_PACK_BUFFER === undefined ||
      typeof gl.fenceSync !== 'function' ||
      typeof gl.getBufferSubData !== 'function'
    ) {
      return false;
    }
    if (!this._pbo) {
      this._pbo = gl.createBuffer();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this._pbo);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, 4, gl.STREAM_READ);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    }
    if (this._pboSync) {
      gl.deleteSync(this._pboSync);
      this._pboSync = null;
    }
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this._pbo);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this._pboSync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    return Boolean(this._pboSync);
  }

  /**
   * Polls a pending WebGL2 async PBO readback with zero timeout (never stalls).
   * @returns {number|null} Decoded 24-bit ID if ready, or null if still in flight.
   */
  pollAsyncPickReadback() {
    const gl = this.engine?.gl;
    if (!gl || !this._pbo || !this._pboSync || typeof gl.clientWaitSync !== 'function') {
      return null;
    }
    const status = gl.clientWaitSync(this._pboSync, 0, 0);
    if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
      gl.deleteSync(this._pboSync);
      this._pboSync = null;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this._pbo);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this._pboReadBuf);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      this._lastAsyncPickedId =
        this._pboReadBuf[0] + (this._pboReadBuf[1] << 8) + (this._pboReadBuf[2] << 16);
      return this._lastAsyncPickedId;
    }
    return null;
  }

  /**
   * Releases WebGL2 PBO/sync resources owned by ScenePicker.
   */
  dispose() {
    const gl = this.engine?.gl;
    if (gl) {
      if (this._pboSync && typeof gl.deleteSync === 'function') gl.deleteSync(this._pboSync);
      if (this._pbo && typeof gl.deleteBuffer === 'function') gl.deleteBuffer(this._pbo);
    }
    this._pboSync = null;
    this._pbo = null;
  }

  /**
   * Reads the 1x1 picker framebuffer on click (avoiding synchronous GPU readback stalls
   * during hover by using `pickByRay`) and dispatches selection to sprites, objects, or tiles.
   * @param {'sprite'|'object'|'tile'|string} [type='sprite|object|tile']
   * @returns {number|null}
   */
  getSelectedObject(type = 'sprite|object|tile') {
    const engine = this.engine;
    if (engine._freecamActive) return null;
    if (
      engine.spritz?.world?.spriteList?.length <= 0 &&
      engine.spritz?.world?.objectList?.length <= 0 &&
      engine.spritz?.world?.zoneList?.length <= 0
    ) {
      return null;
    }

    const isSelectPressed = Boolean(engine.inputManager?.isActionPressed?.('select'));
    const mouse = engine.inputManager?.mouse;
    const pickFromMouse = () => {
      const clientPos = mouse?.clientPosition;
      if (clientPos && Number.isFinite(clientPos.x) && Number.isFinite(clientPos.y)) {
        return this.pickByClientPoint(clientPos.x, clientPos.y);
      }
      const mousePos = mouse?.position;
      if (mousePos && Number.isFinite(mousePos.x) && Number.isFinite(mousePos.y)) {
        return this.pickByRay(mousePos.x, mousePos.y, { isBufferPixels: true });
      }
      return null;
    };

    if (!isSelectPressed && !this.useGpuReadbackOnHover) {
      return pickFromMouse()?.id ?? 0;
    }

    let id = 0;
    let data = null;
    if (this.preferCpuRayPicking) {
      const hit = pickFromMouse();
      if (hit !== null || mouse?.clientPosition || mouse?.position) {
        id = hit?.id ?? 0;
        data = this._pboReadBuf;
        data[0] = id & 0xff;
        data[1] = (id >> 8) & 0xff;
        data[2] = (id >> 16) & 0xff;
        data[3] = 255;
      }
    }

    if (!data) {
      const gl = engine.gl;
      data = this._pboReadBuf;
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, data);
      id = data[0] + (data[1] << 8) + (data[2] << 16);
    }

    if (!isSelectPressed) {
      return id;
    }

    if (id === 0) {
      for (const s of engine.spritz.world.spriteList || []) s.isSelected = false;
      for (const o of engine.spritz.world.objectList || []) o.isSelected = false;
      return 0;
    }

    const decodedKind = this.decodeObjId(id);

    const parts = type.split('|');
    const world = engine.spritz.world;
    for (let p = 0; p < parts.length; p++) {
      const t = parts[p];
      if (t === 'sprite') {
        const list = world.spriteList;
        for (let i = 0; i < list.length; i++) {
          const sprite = list[i];
          if (decodedKind === 'sprite' && sprite.objId === id) {
            const handled = engine.modeManager.handleSelect(sprite.zone, sprite, null, 'sprite');
            sprite.isSelected = !handled;
            const entry = world.spriteDict[sprite.id];
            if (entry) {
              entry.isSelected = !handled;
              if (!handled && typeof entry.onSelect === 'function') {
                entry.onSelect(sprite.zone, sprite);
              }
            }
          } else {
            sprite.isSelected = false;
          }
        }
      } else if (t === 'object') {
        const list = world.objectList;
        for (let i = 0; i < list.length; i++) {
          const obj = list[i];
          if (decodedKind === 'object' && obj.objId === id) {
            const handled = engine.modeManager.handleSelect(obj.zone, obj, null, 'object');
            obj.isSelected = !handled;
            const entry = world.objectDict[obj.id];
            if (entry) {
              entry.isSelected = !handled;
              if (!handled && typeof entry.onSelect === 'function') {
                entry.onSelect(obj.zone, obj);
              }
            }
          } else {
            obj.isSelected = false;
          }
        }
      } else if (t === 'tile' && decodedKind === 'tile') {
        const sl = world.spriteList || [];
        for (let i = 0; i < sl.length; i++) sl[i].isSelected = false;
        const ol = world.objectList || [];
        for (let i = 0; i < ol.length; i++) ol[i].isSelected = false;
        const cell = data[0];
        const row = data[1];
        const zoneObjId = data[2] & 0x3f;
        const zones = world.zoneList || [];
        for (let i = 0; i < zones.length; i++) {
          const zone = zones[i];
          if (zone.objId === zoneObjId) {
            if (!engine.modeManager.handleSelect(zone, row, cell, 'tile')) {
              if (typeof zone.onSelect === 'function') {
                zone.onSelect(row, cell);
              }
            }
          }
        }
      }
    }

    return id;
  }
}
