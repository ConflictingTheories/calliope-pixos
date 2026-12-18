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

import { debug } from '../debugLogger.js';
import Tileset from '@Engine/core/resource/Tileset.js';
import Resources from '../resources.js';
import RemotePackage from '../RemotePackage.js';

// Helps Loads New Tileset Instance
/**
 * TilesetLoader class.
 */
export class TilesetLoader {
  /**
   * Creates a new TilesetLoader instance.
   * @param {GLEngine} engine - Engine.
   */
  constructor(engine) {
    this.engine = engine;
    this.tilesets = {};
  }

  /**
   * Loads the resource.
   * @param {string} type - Type.
   * @returns {Promise<Tileset>}
   */
  async load(type) {
    const cached = this.tilesets[type];
    if (cached) return cached;

    const response = await fetch(Resources.tilesetRequestUrl(type));
    if (!response.ok) {
      throw new Error(`Failed to load tileset "${type}": ${response.status}`);
    }

    const tilesetJson = await response.json();
    const tilesetData = await this.loadTilesetData(tilesetJson, RemotePackage);
    const instance = new Tileset(this.engine);
    instance.name = type;
    this.tilesets[type] = instance;
    instance.onJsonLoaded(tilesetData);
    return instance;
  }

  /**
   * load from zip.
   * @param {JSZip} zip - ZIP.
   * @param {string} type - Type.
   * @param {string} spritzName - Spritz name.
   * @returns {Promise<Record<string, any>|Tileset>}
   */
  async loadFromZip(zip, type, spritzName) {
    debug('Loader', 'loading tileset from zip: ' + type + ' for ' + spritzName);
    let tileset = this.tilesets[type];
    if (tileset) return tileset;
    let instance = new Tileset(this.engine);
    this.tilesets[type] = instance;
    instance.name = type;

    // extract component json files from zip file and compile into single config
    let tilesetJson = JSON.parse(await zip.file(`tilesets/${type}/tileset.json`).async('string'));
    let tilesetData = await this.loadTilesetData(tilesetJson, zip);

    await instance.onJsonLoadedFromZip(tilesetData, zip);
    return instance;
  }

  /**
   * load tileset data components and merge into config.
   * @param {*} tilesetJson - Tileset JSON.
   * @param {JSZip} zip - ZIP.
   * @returns {Promise<Record<string, any>>}
   */
  async loadTilesetData(tilesetJson, zip) {
    const tilesetName = tilesetJson.name || 'common';

    // extend tileset (child overrides parent)
    if (tilesetJson.extends) {
      const mergeChildOverParent = (target, src) => {
        if (!src || typeof src !== 'object' || Array.isArray(src)) return target;
        const out = { ...target };
        for (const key of Object.keys(src)) {
          const val = src[key];
          if (
            val &&
            typeof val === 'object' &&
            !Array.isArray(val) &&
            out[key] &&
            typeof out[key] === 'object' &&
            !Array.isArray(out[key])
          ) {
            out[key] = mergeChildOverParent(out[key], val);
          } else {
            out[key] = val;
          }
        }
        return out;
      };
      const parents = await Promise.all(
        tilesetJson.extends.map(async file => {
          return JSON.parse(await zip.file('tilesets/' + file + '/tileset.json').async('string'));
        })
      );
      let base = {};
      for (const p of parents) base = mergeChildOverParent(base, p);
      tilesetJson = mergeChildOverParent(base, tilesetJson);
      tilesetJson.extends = null;
    }

    // Try to load separate tiles.json if tiles not in tileset.json
    if (!tilesetJson.tiles) {
      try {
        const tilesFile = zip.file(`tilesets/${tilesetName}/tiles.json`);
        if (tilesFile) {
          tilesetJson.tiles = JSON.parse(await tilesFile.async('string'));
          debug('Loader', `[TilesetLoader] Loaded separate tiles.json for ${tilesetName}`);
        }
      } catch (e) {
        console.warn(`[TilesetLoader] No tiles.json found for ${tilesetName}`);
      }
    }

    // Try to load separate geometry.json if geometry not in tileset.json
    if (!tilesetJson.geometry) {
      try {
        const geometryFile = zip.file(`tilesets/${tilesetName}/geometry.json`);
        if (geometryFile) {
          tilesetJson.geometry = JSON.parse(await geometryFile.async('string'));
          debug('Loader', `[TilesetLoader] Loaded separate geometry.json for ${tilesetName}`);
        }
      } catch (e) {
        console.warn(`[TilesetLoader] No geometry.json found for ${tilesetName}`);
      }
    }

    // Merge per-tile surface acoustics & 2.5D material properties from tiles.json into tileMetadata
    let mergedTileMetadata = tilesetJson.tileMetadata ? { ...tilesetJson.tileMetadata } : null;
    const rawTileProps = tilesetJson.tiles?.tileProperties;
    if (rawTileProps && typeof rawTileProps === 'object' && !Array.isArray(rawTileProps)) {
      mergedTileMetadata = mergedTileMetadata || {};
      for (const [tileName, props] of Object.entries(rawTileProps)) {
        if (!props || typeof props !== 'object') continue;
        mergedTileMetadata[tileName] = {
          ...(mergedTileMetadata[tileName] || {}),
          ...props,
        };
      }
    }

    debug('Loader', { tilesetJson });

    return {
      name: tilesetJson.name,
      src: tilesetJson.src,
      sheetSize: tilesetJson.sheetSize,
      sheetOffsetX: tilesetJson.sheetOffsetX,
      sheetOffsetY: tilesetJson.sheetOffsetY,
      tileSize: tilesetJson.tileSize,
      bgColor: tilesetJson.bgColor,
      textures: tilesetJson.textures,
      sideTextures: tilesetJson.sideTextures || null,
      animations: tilesetJson.animations || null,
      emissive: tilesetJson.emissive || null,
      tileLights: tilesetJson.tileLights || null,
      tileEmitters: tilesetJson.tileEmitters || null,
      tileMetadata: mergedTileMetadata,
      geometry: tilesetJson.geometry,
      tiles: tilesetJson.tiles,
    };
  }
}
