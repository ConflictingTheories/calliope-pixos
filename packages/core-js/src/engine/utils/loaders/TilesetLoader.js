/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { debug } from '../debugLogger.js';
import Tileset from '@Engine/core/resource/Tileset.js';
import Resources from '../resources.js';
import RemotePackage from '../RemotePackage.js';
import { resolveExtendsFromZip } from '../extendsMerge.js';

// Helps Loads New Tileset Instance
/**
 * TilesetLoader class.
 */
export class TilesetLoader {
  /**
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
   * Resolves recursive `extends` chains on tileset.json, tiles.json, and geometry.json
   * so modular expansion packs compose cleanly into one final resolved tileset.
   * @param {*} tilesetJson - Tileset JSON.
   * @param {JSZip} zip - ZIP.
   * @returns {Promise<Record<string, any>>}
   */
  async loadTilesetData(tilesetJson, zip) {
    const tilesetName = tilesetJson.name || 'common';
    const rootExtends = Array.isArray(tilesetJson.extends)
      ? tilesetJson.extends
      : typeof tilesetJson.extends === 'string' && tilesetJson.extends.trim()
        ? [tilesetJson.extends.trim()]
        : [];

    // extend tileset (child overrides parent, recursive)
    tilesetJson = await resolveExtendsFromZip(
      tilesetJson,
      zip,
      file => `tilesets/${file}/tileset.json`
    );

    const loadComponentWithExtends = async fileName => {
      let merged = null;
      for (const parentName of rootExtends) {
        try {
          const parentFile = zip.file(`tilesets/${parentName}/${fileName}`);
          if (parentFile) {
            const parentRaw = JSON.parse(await parentFile.async('string'));
            const parentResolved = await resolveExtendsFromZip(
              parentRaw,
              zip,
              file => `tilesets/${file}/${fileName}`
            );
            delete parentResolved.extends;
            merged = merged ? { ...merged, ...parentResolved } : parentResolved;
          }
        } catch {
          // Optional parent sibling component
        }
      }

      try {
        const localFile = zip.file(`tilesets/${tilesetName}/${fileName}`);
        if (localFile) {
          const localRaw = JSON.parse(await localFile.async('string'));
          const localResolved = await resolveExtendsFromZip(
            localRaw,
            zip,
            file => `tilesets/${file}/${fileName}`
          );
          delete localResolved.extends;
          merged = merged ? { ...merged, ...localResolved } : localResolved;
          debug('Loader', `[TilesetLoader] Loaded separate ${fileName} for ${tilesetName}`);
        }
      } catch {
        console.warn(`[TilesetLoader] No ${fileName} found for ${tilesetName}`);
      }
      return merged;
    };

    const separateTiles = await loadComponentWithExtends('tiles.json');
    if (separateTiles) {
      tilesetJson.tiles = tilesetJson.tiles
        ? { ...separateTiles, ...tilesetJson.tiles }
        : separateTiles;
    }

    const separateGeometry = await loadComponentWithExtends('geometry.json');
    if (separateGeometry) {
      tilesetJson.geometry = tilesetJson.geometry
        ? { ...separateGeometry, ...tilesetJson.geometry }
        : separateGeometry;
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
