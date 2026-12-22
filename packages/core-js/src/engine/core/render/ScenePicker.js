/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { invert, mul } from '../../utils/math/matrix4.js';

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
        console.warn('[Picker] 63 zones reached; tile-picking zone IDs will wrap');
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
  screenToWorldRay(screenX, screenY) {
    const rm = this.engine?.renderManager;
    const canvas = this.engine?.gl?.canvas;
    if (!rm?.uProjMat || !rm?.camera?.uViewMat || !canvas) return null;

    const rect = canvas.getBoundingClientRect
      ? canvas.getBoundingClientRect()
      : { width: canvas.width || 1, height: canvas.height || 1 };
    const w = Math.max(1, rect.width || canvas.width || 1);
    const h = Math.max(1, rect.height || canvas.height || 1);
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
   * Non-stalling 3D CPU ray-AABB / heightfield picker.
   * Uses exact inverse View-Projection ray casting when matrices are available,
   * avoiding synchronous `gl.readPixels` GPU pipeline flushes.
   * @param {number} screenX
   * @param {number} screenY
   * @returns {{ kind: string, id: number, cell: { x: number, y: number }|null, distance?: number }|null}
   */
  pickByRay(screenX, screenY) {
    const engine = this.engine;
    const world = engine?.spritz?.world;
    const zone = world?.currentZone || world?.zoneList?.[0];
    const canvas = engine?.gl?.canvas;
    const rm = engine?.renderManager;
    if (!zone || !canvas || !rm?.camera) return null;

    const sprites = world.spriteList || [];
    const objects = world.objectList || [];
    const ray = this.screenToWorldRay(screenX, screenY);

    if (ray) {
      let best = null;
      let bestT = Infinity;

      for (const sp of sprites) {
        if (!sp?.objId || sp.visible === false || sp.removed) continue;
        const sx = sp.pos?.x ?? 0;
        const sy = sp.pos?.y ?? 0;
        const sz = sp.pos?.z ?? 0;
        const halfW = Number(sp.pickRadius) || 0.48;
        const height = Number(sp.pickHeight) || 1.4;
        const t = this._rayAABB(
          ray.origin,
          ray.dir,
          sx - halfW,
          sy - halfW,
          sz,
          sx + halfW,
          sy + halfW,
          sz + height
        );
        if (t !== null && t < bestT) {
          bestT = t;
          best = {
            kind: 'sprite',
            id: sp.objId,
            cell: { x: Math.floor(sx), y: Math.floor(sy) },
            distance: t,
          };
        }
      }

      for (const obj of objects) {
        if (!obj?.objId || obj.visible === false || obj.removed) continue;
        const ox = obj.pos?.x ?? 0;
        const oy = obj.pos?.y ?? 0;
        const oz = obj.pos?.z ?? 0;
        const halfW = Number(obj.pickRadius) || 0.5;
        const height = Number(obj.pickHeight) || 1.2;
        const t = this._rayAABB(
          ray.origin,
          ray.dir,
          ox - halfW,
          oy - halfW,
          oz,
          ox + halfW,
          oy + halfW,
          oz + height
        );
        if (t !== null && t < bestT) {
          bestT = t;
          best = {
            kind: 'object',
            id: obj.objId,
            cell: { x: Math.floor(ox), y: Math.floor(oy) },
            distance: t,
          };
        }
      }

      if (best) return best;

      // Ground-plane cell pick fallback (z = 0)
      if (Math.abs(ray.dir[2]) > 1e-6) {
        const tGround = -ray.origin[2] / ray.dir[2];
        if (tGround >= 0) {
          const gx = ray.origin[0] + ray.dir[0] * tGround;
          const gy = ray.origin[1] + ray.dir[1] * tGround;
          const bx = zone.bounds?.[0] ?? 0;
          const by = zone.bounds?.[1] ?? 0;
          const cellX = Math.floor(gx - bx);
          const cellY = Math.floor(gy - by);
          const w = zone.size?.[0] ?? 0;
          const h = zone.size?.[1] ?? 0;
          if (cellX >= 0 && cellY >= 0 && cellX < w && cellY < h) {
            const zoneObjId = (zone.objId ?? 1) & 0x3f;
            const tileId = (cellX & 0xff) | ((cellY & 0xff) << 8) | (zoneObjId << 16);
            return {
              kind: 'tile',
              id: tileId,
              cell: { x: cellX, y: cellY },
              distance: tGround,
            };
          }
        }
      }
      return null;
    }

    // Fallback approximation when projection/view matrices are not yet initialized
    const cam = rm.camera;
    const target = cam.target || cam.position || { x: 0, y: 0, z: 0 };
    const rect = canvas.getBoundingClientRect
      ? canvas.getBoundingClientRect()
      : { width: canvas.width || 1, height: canvas.height || 1 };
    const w = Math.max(1, rect.width || canvas.width || 1);
    const h = Math.max(1, rect.height || canvas.height || 1);
    const nx = (screenX / w) * 2 - 1;
    const ny = 1 - (screenY / h) * 2;
    const dist = cam.distance ?? 18;
    const worldX = (target.x ?? 0) + nx * (dist * 0.5);
    const worldY = (target.y ?? 0) - ny * (dist * 0.5);

    let best = null;
    let bestDist = 0.85;
    for (const sp of sprites) {
      const sx = (sp?.pos?.x ?? 0) + 0.5;
      const sy = (sp?.pos?.y ?? 0) + 0.5;
      const d = Math.hypot(worldX - sx, worldY - sy);
      if (d < bestDist && sp.objId) {
        bestDist = d;
        best = { kind: 'sprite', id: sp.objId, cell: { x: Math.floor(sx), y: Math.floor(sy) } };
      }
    }
    if (best) return best;

    for (const obj of objects) {
      const ox = (obj?.pos?.x ?? 0) + 0.5;
      const oy = (obj?.pos?.y ?? 0) + 0.5;
      const d = Math.hypot(worldX - ox, worldY - oy);
      if (d < bestDist && obj.objId) {
        bestDist = d;
        best = { kind: 'object', id: obj.objId, cell: { x: Math.floor(ox), y: Math.floor(oy) } };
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
    if (!isSelectPressed && !this.useGpuReadbackOnHover) {
      const mousePos = engine.inputManager?.mouse?.position;
      if (mousePos && Number.isFinite(mousePos.x) && Number.isFinite(mousePos.y)) {
        return this.pickByRay(mousePos.x, mousePos.y)?.id ?? 0;
      }
      return 0;
    }

    let id = 0;
    let data = null;
    if (this.preferCpuRayPicking) {
      const mousePos = engine.inputManager?.mouse?.position;
      if (mousePos && Number.isFinite(mousePos.x) && Number.isFinite(mousePos.y)) {
        const hit = this.pickByRay(mousePos.x, mousePos.y);
        id = hit?.id ?? 0;
        data = new Uint8Array([id & 0xff, (id >> 8) & 0xff, (id >> 16) & 0xff, 255]);
      }
    }

    if (!data) {
      const gl = engine.gl;
      data = new Uint8Array(4);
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
