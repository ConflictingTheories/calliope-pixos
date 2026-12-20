/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import ActionQueue from '@Engine/core/queue/index.js';
import Loadable from '@Engine/core/queue/Loadable.js';
export default class Tileset extends Loadable {
  /**
   * Tileset geometry and tiles
   * @param {GLEngine} engine
   */
  constructor(engine) {
    super();
    this.engine = engine;
    this.src = null;
    this.sheetSize = [0, 0];
    this.tileSize = 0;
    this.tiles = {};
    this.tileMetadata = {}; // Metadata per tile (e.g., preserveHeightOnWalk, sideTexture, emissive)
    this.sideTextures = {};
    this.animations = {};
    this.emissive = {};
    this.tileLights = {};
    this.tileEmitters = {};
    this.loaded = false;
    this.onLoadActions = new ActionQueue();
    this.onDefinitionLoadActions = new ActionQueue();
  }

  /**
   * Received tileset definition JSON
   * @param {*} data
   */
  onJsonLoaded = data => {
    // Merge tileset definition into this object
    Object.keys(data).map(k => {
      this[k] = data[k];
    });
    // Definition actions must always run before loaded actions
    this.definitionLoaded = true;
    this.onDefinitionLoadActions.run();
    // load texture
    this.texture = this.engine.resourceManager.loadTexture(this.src);
    this.texture.runWhenLoaded(this._onTextureLoaded);
    // set background colour
    if (this.bgColor)
      this.engine.gl.clearColor(
        this.bgColor[0] / 255,
        this.bgColor[1] / 255,
        this.bgColor[2] / 255,
        1.0
      );
  };

  /**
   * Received tileset definition JSON
   * @param {*} data
   * @param {*} zip
   */
  onJsonLoadedFromZip = async (data, zip) => {
    // Merge tileset definition into this object
    Object.keys(data).map(k => {
      this[k] = data[k];
    });
    // Definition actions must always run before loaded actions
    this.definitionLoaded = true;
    this.onDefinitionLoadActions.run();
    // load texture
    this.texture = await this.engine.resourceManager.loadTextureFromZip(this.src, zip);
    if (this.texture) {
      this.texture.runWhenLoaded(this._onTextureLoaded);
    } else {
      this._onTextureLoaded();
    }
    // set background colour
    if (this.bgColor)
      this.engine.gl.clearColor(
        this.bgColor[0] / 255,
        this.bgColor[1] / 255,
        this.bgColor[2] / 255,
        1.0
      );
  };

  /**
   * run when loaded
   */
  _onTextureLoaded = () => {
    this.loaded = true;
    this.onLoadActions.run();
  };

  /**
   * Actions to run after the tileset definition has loaded,
   * but before the texture is ready
   * @param {*} action
   */
  runWhenDefinitionLoaded = action => {
    if (this.definitionLoaded) action();
    else this.onDefinitionLoadActions.add(action);
  };

  /**
   * Get vertices for tile
   * @param {*} id - Tile geometry ID
   * @param {*} offset - Position offset [x, y, z]
   * @param {number} heightOverride - Optional height override for the tile
   * @returns {Array} Flattened array of vertices
   */
  getTileVertices = (id, offset, heightOverride = null) => {
    // The tile 'offset' is [x, y, z]. Height override refers to the vertical
    // elevation of the tile (z-offset). We must not override the Y grid offset.
    const xOffset = offset[0];
    const yOffset = offset[1];
    const zOffset = heightOverride !== null ? heightOverride : offset[2];

    if (!this.geometry?.[id] || !this.geometry[id].vertices) {
      // If geometry is missing for a tile, log a warning and fallback to either
      // geometry[0] or a flat XY floor quad to avoid blank spaces in the map.
      console.warn(
        `[Tileset.getTileVertices] Missing geometry for tile id ${id}. Attempting fallback.`
      );
      if (this.geometry?.[0]?.vertices) {
        id = 0; // fallback to first geometry definition
      } else {
        // Flat XY floor quad at z = 0
        const quad = [
          [
            [0, 0, 0],
            [1, 0, 0],
            [1, 1, 0],
          ],
          [
            [0, 0, 0],
            [1, 1, 0],
            [0, 1, 0],
          ],
        ];
        return quad
          .map(poly =>
            poly.map(vertex => [vertex[0] + xOffset, vertex[1] + yOffset, vertex[2] + zOffset])
          )
          .flat(3);
      }
    }

    return this.geometry[id].vertices
      .map(poly =>
        poly.map(vertex => [vertex[0] + xOffset, vertex[1] + yOffset, vertex[2] + zOffset])
      )
      .flat(3);
  };

  /**
   * get texture coordinates
   * @param {*} id
   * @param {*} texId
   * @returns
   */
  getTileTexCoords = (id, texId) => {
    const geom = this.geometry?.[id] || this.geometry?.[0];
    if (!geom?.surfaces) {
      return [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1];
    }
    const tileOffset = this.textures?.[texId] || [0, 0];
    const sw = this.sheetSize?.[0] || 256;
    const sh = this.sheetSize?.[1] || 256;
    const size = [this.tileSize / sw, this.tileSize / sh];
    const insetU = 0.25 / sw;
    const insetV = 0.25 / sh;
    return geom.surfaces
      .map(poly =>
        poly.map(vertex => {
          const u = (vertex[0] + tileOffset[0]) * size[0];
          const v = (vertex[1] + tileOffset[1]) * size[1];
          return [
            vertex[0] <= 0.5 ? u + insetU : u - insetU,
            vertex[1] <= 0.5 ? v + insetV : v - insetV,
          ];
        })
      )
      .flat(3);
  };

  /**
   * determine walkability
   * @param {*} tileId
   * @returns
   */
  getWalkability = tileId => {
    return this.geometry?.[tileId]?.type ?? 0;
  };

  /**
   * get poly for walk — returns explicit `walkPoly`, or synthesizes a smooth
   * walkable height surface from `heightProfile` or upward-facing geometry triangles
   * (so stairs, ramps, and slabs never let sprites clip through the middle).
   * @param {*} tileId
   * @returns {Array<Array<number[]>> | null}
   */
  getTileWalkPoly = tileId => {
    const geom = this.geometry?.[tileId];
    if (!geom) return null;
    if (Array.isArray(geom.walkPoly) && geom.walkPoly.length > 0) {
      return geom.walkPoly;
    }

    // Cache derived walkPoly on the geometry object to avoid per-frame recomputation
    if (geom._derivedWalkPoly !== undefined) {
      return geom._derivedWalkPoly;
    }

    // 1. Explicit heightProfile: { mode: 'constant' | 'linear' | 'ramp', minZ, maxZ, dir }
    const hp = geom.heightProfile;
    if (hp && typeof hp === 'object') {
      const z0 = Number.isFinite(hp.minZ) ? hp.minZ : 0;
      const z1 = Number.isFinite(hp.maxZ) ? hp.maxZ : z0;
      if (hp.mode === 'constant') {
        geom._derivedWalkPoly = [
          [
            [0, 0, z0],
            [1, 0, z0],
            [1, 1, z0],
          ],
          [
            [0, 0, z0],
            [1, 1, z0],
            [0, 1, z0],
          ],
        ];
        return geom._derivedWalkPoly;
      }
      if (hp.mode === 'linear' || hp.mode === 'ramp') {
        const dir = String(hp.dir || 'N').toUpperCase();
        // PixoSpritz grid convention: y=0 is North (j-1), y=1 is South (j+1),
        // x=0 is West (i-1), x=1 is East (i+1).
        const zNW = dir === 'N' || dir === 'W' ? z1 : z0; // (0, 0)
        const zNE = dir === 'N' || dir === 'E' ? z1 : z0; // (1, 0)
        const zSE = dir === 'S' || dir === 'E' ? z1 : z0; // (1, 1)
        const zSW = dir === 'S' || dir === 'W' ? z1 : z0; // (0, 1)
        geom._derivedWalkPoly = [
          [
            [0, 0, zNW],
            [1, 0, zNE],
            [1, 1, zSE],
          ],
          [
            [0, 0, zNW],
            [1, 1, zSE],
            [0, 1, zSW],
          ],
        ];
        return geom._derivedWalkPoly;
      }
    }

    // 2. Auto-derive walkable surface from upward-facing triangles of walkable geometry
    if (Array.isArray(geom.vertices) && geom.vertices.length > 0 && (geom.type ?? 0) !== 0) {
      const upward = [];
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const tri of geom.vertices) {
        if (!Array.isArray(tri) || tri.length < 3) continue;
        const [a, b, c] = tri;
        const ux = b[0] - a[0],
          uy = b[1] - a[1],
          uz = b[2] - a[2];
        const vx = c[0] - a[0],
          vy = c[1] - a[1],
          vz = c[2] - a[2];
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz);
        if (len > 1e-6 && Math.abs(nz) / len >= 0.35) {
          const avgZ = ((Number(a[2]) || 0) + (Number(b[2]) || 0) + (Number(c[2]) || 0)) / 3;
          // Ignore overhead lintels/canopies (e.g. arches at z > 1.05) when auto-deriving walk height
          if (avgZ > 1.05) continue;
          upward.push(tri);
          for (let k = 0; k < 3; k++) {
            const z = Number(tri[k][2]) || 0;
            if (z < minZ) minZ = z;
            if (z > maxZ) maxZ = z;
          }
        }
      }
      // Only cache non-flat or elevated surfaces (flat z=0 needs no walkPoly)
      if (upward.length > 0 && (maxZ > 0.001 || minZ < -0.001)) {
        geom._derivedWalkPoly = upward;
        return geom._derivedWalkPoly;
      }
    }

    geom._derivedWalkPoly = null;
    return null;
  };

  /**
   * Get metadata for a tile (e.g., preserveHeightOnWalk, footstepSurface, normalMapSrc, emissiveMapSrc)
   * @param {string} tileName
   * @returns {object}
   */
  getTileMetadata = tileName => {
    const meta = this.tileMetadata?.[tileName];
    const props = this.tiles?.tileProperties?.[tileName];
    if (!meta && !props) return {};
    return { ...(props || {}), ...(meta || {}) };
  };

  /**
   * Resolve the footstep surface tag for a tile (e.g. 'stone', 'grass', 'wood', 'water').
   * @param {string} tileName - Tile identifier.
   * @returns {string}
   */
  getFootstepSurface = tileName => {
    const meta = this.getTileMetadata(tileName);
    return meta.footstepSurface || 'default';
  };

  /**
   * Resolve per-tile 2.5D HD material and acoustic properties.
   * @param {string} tileName - Tile identifier.
   * @returns {{ footstepSurface: string, normalMapSrc: string|null, emissiveMapSrc: string|null }}
   */
  getTileMaterial = tileName => {
    const meta = this.getTileMetadata(tileName);
    return {
      footstepSurface: meta.footstepSurface || 'default',
      normalMapSrc: meta.normalMapSrc || null,
      emissiveMapSrc: meta.emissiveMapSrc || null,
    };
  };
}
