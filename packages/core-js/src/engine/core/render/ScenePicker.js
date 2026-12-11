/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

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
   * Reads the 1x1 picker framebuffer and dispatches selection to sprites, objects, or tiles.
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

    const gl = engine.gl;
    const data = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, data);

    const id = data[0] + (data[1] << 8) + (data[2] << 16);

    if (!engine.inputManager.isActionPressed('select')) {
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
