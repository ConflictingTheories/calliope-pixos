/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Deterministic 24-bit color-picking ID allocator and WebGL 1x1 FBO scene picker
 * extracted from GLEngine.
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
   * Non-stalling ray-AABB hover/selection picker backed by `pickViewportTarget`.
   * Returns a decoded `{ kind, id, cell }` hit without invoking `gl.readPixels`.
   * @param {number} screenX
   * @param {number} screenY
   * @returns {{ kind: string, id: number, cell: { x: number, y: number }|null }|null}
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
    const cam = rm.camera;
    const target = cam.target || cam.position || { x: 0, y: 0, z: 0 };
    const camera = {
      centerX: target.x ?? 0,
      centerY: target.y ?? 0,
      centerZ: target.z ?? 0,
      distance: cam.distance ?? 18,
      angleX: cam.pitch ?? 0.72,
      angleY: cam.yaw ?? 0,
      fov: cam.fov ?? 45,
    };

    const rect = canvas.getBoundingClientRect
      ? canvas.getBoundingClientRect()
      : { width: canvas.width || 1, height: canvas.height || 1 };
    const w = Math.max(1, rect.width || canvas.width || 1);
    const h = Math.max(1, rect.height || canvas.height || 1);
    const nx = (screenX / w) * 2 - 1;
    const ny = 1 - (screenY / h) * 2;
    const worldX = camera.centerX + nx * (camera.distance * 0.5);
    const worldY = camera.centerY - ny * (camera.distance * 0.5);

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

    const gl = engine.gl;
    const data = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, data);

    const id = data[0] + (data[1] << 8) + (data[2] << 16);

    if (!isSelectPressed) {
      return id;
    }

    if (id === 0) {
      for (const s of engine.spritz.world.spriteList || []) s.isSelected = false;
      for (const o of engine.spritz.world.objectList || []) o.isSelected = false;
      return 0;
    }

    const decodedKind = this.decodeObjId(id);

    type.split('|').forEach(t => {
      switch (t) {
        case 'sprite':
          engine.spritz.world.spriteList = engine.spritz.world.spriteList.map(sprite => {
            if (decodedKind === 'sprite' && sprite.objId === id) {
              const handled = engine.modeManager.handleSelect(sprite.zone, sprite, null, 'sprite');
              sprite.isSelected = !handled;
              if (engine.spritz.world.spriteDict[sprite.id]) {
                engine.spritz.world.spriteDict[sprite.id].isSelected = !handled;
                if (
                  !handled &&
                  typeof engine.spritz.world.spriteDict[sprite.id].onSelect === 'function'
                ) {
                  engine.spritz.world.spriteDict[sprite.id].onSelect(sprite.zone, sprite);
                }
              }
            } else {
              sprite.isSelected = false;
            }
            return sprite;
          });
          break;
        case 'object':
          engine.spritz.world.objectList = engine.spritz.world.objectList.map(obj => {
            if (decodedKind === 'object' && obj.objId === id) {
              const handled = engine.modeManager.handleSelect(obj.zone, obj, null, 'object');
              obj.isSelected = !handled;
              if (engine.spritz.world.objectDict[obj.id]) {
                engine.spritz.world.objectDict[obj.id].isSelected = !handled;
                if (
                  !handled &&
                  typeof engine.spritz.world.objectDict[obj.id].onSelect === 'function'
                ) {
                  engine.spritz.world.objectDict[obj.id].onSelect(obj.zone, obj);
                }
              }
            } else {
              obj.isSelected = false;
            }
            return obj;
          });
          break;
        case 'tile': {
          if (decodedKind !== 'tile') break;
          for (const s of engine.spritz.world.spriteList || []) s.isSelected = false;
          for (const o of engine.spritz.world.objectList || []) o.isSelected = false;
          const cell = data[0];
          const row = data[1];
          const zoneObjId = data[2] & 0x3f;

          engine.spritz.world.zoneList.forEach(zone => {
            if (zone.objId === zoneObjId) {
              if (!engine.modeManager.handleSelect(zone, row, cell, 'tile')) {
                if (typeof zone.onSelect === 'function') {
                  zone.onSelect(row, cell);
                }
              }
            }
          });
          break;
        }
      }
    });

    return id;
  }
}
