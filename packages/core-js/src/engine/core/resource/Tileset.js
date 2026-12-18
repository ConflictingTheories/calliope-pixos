/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine   	       **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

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
   * get poly for walk
   * @param {*} tileId
   * @returns
   */
  getTileWalkPoly = tileId => {
    return this.geometry?.[tileId]?.walkPoly ?? null;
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
