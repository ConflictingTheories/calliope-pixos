/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2026 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

/**
 * Lossless Tiled (.tmj / JSON map + optional .tsx XML tileset) importer for PixoSpritz.
 * Supports:
 *   - Multi-tileset maps with `firstgid` resolution
 *   - Tile flip & diagonal rotation flags (bits 29–31 preserved in transforms.json)
 *   - CSV arrays, base64 uncompressed uint32 LE layers, and infinite-map `chunks`
 *   - Explicit validation errors for unsupported compressed encodings (zlib/gzip/zstd)
 *
 * Produces package files ready to write into a .pxz project:
 *   - maps/<mapId>/map.json
 *   - maps/<mapId>/cells.json
 *   - maps/<mapId>/heights.json (when elevation/height layer or tile properties exist)
 *   - maps/<mapId>/transforms.json (when any tile has flip/rotation flags)
 *   - tilesets/<tilesetId>/tileset.json, tiles.json, geometry.json (one per referenced tileset)
 */

const FLIPPED_HORIZONTALLY_FLAG = 0x80000000;
const FLIPPED_VERTICALLY_FLAG = 0x40000000;
const FLIPPED_DIAGONALLY_FLAG = 0x20000000;
const FLIP_MASK = 0x1fffffff; // Strip Tiled flip flags (bits 29-31)

/**
 * Converts a string into a URL-friendly slug.
 * @param {string} name - Name.
 * @param {string} [fallback] - Fallback.
 * @returns {string}
 */
function slugify(name, fallback = 'tiled_map') {
  const s = String(name || '')
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return s || fallback;
}

/**
 * Parses a Tiled .tsx XML string into a lightweight tileset descriptor.
 * @param {string} tsxXml
 * @returns {{ name: string, tilewidth: number, tileheight: number, columns: number, image: string, imagewidth: number, imageheight: number }}
 */
export function parseTiledTsx(tsxXml) {
  const attr = (tag, key, fallback = '') => {
    const m = tag.match(new RegExp(`${key}="([^"]+)"`, 'i'));
    return m ? m[1] : fallback;
  };
  const tilesetTag = tsxXml.match(/<tileset[^>]*>/i)?.[0] || '';
  const imageTag = tsxXml.match(/<image[^>]*>/i)?.[0] || '';
  return {
    name: attr(tilesetTag, 'name', 'tiled_set'),
    tilewidth: Number(attr(tilesetTag, 'tilewidth', '16')) || 16,
    tileheight: Number(attr(tilesetTag, 'tileheight', '16')) || 16,
    columns: Number(attr(tilesetTag, 'columns', '8')) || 8,
    image: attr(imageTag, 'source', 'tileset.png'),
    imagewidth: Number(attr(imageTag, 'width', '128')) || 128,
    imageheight: Number(attr(imageTag, 'height', '128')) || 128,
  };
}

/**
 * Executes prop map.
 * @param {Object} props - Props.
 * @returns {Record<string, any>}
 */
function propMap(props) {
  const out = {};
  for (const p of props || []) {
    if (p && p.name) out[p.name] = p.value;
  }
  return out;
}

/**
 * Decodes base64 to bytes.
 * @param {*} b64 - B64.
 * @returns {Uint8Array}
 */
function decodeBase64ToBytes(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
    const buf = Buffer.from(clean, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  if (typeof atob === 'function') {
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  throw new Error('Tiled importer: base64 decoder unavailable in this runtime.');
}

/**
 * Decodes layer data.
 * @param {*} rawData - Raw data.
 * @param {*} encoding - Encoding.
 * @param {*} compression - Compression.
 * @param {string} [layerName] - Layer name.
 * @returns {Array<any>}
 */
function decodeLayerData(rawData, encoding, compression, layerName = 'tilelayer') {
  if (Array.isArray(rawData)) {
    return rawData;
  }
  if (encoding === 'base64' && typeof rawData === 'string') {
    if (compression && compression !== '' && compression !== 'none') {
      throw new Error(
        `Tiled layer "${layerName}" uses base64 with "${compression}" compression. ` +
          'Re-export the map from Tiled with CSV or uncompressed Base64 tile layer format.'
      );
    }
    const bytes = decodeBase64ToBytes(rawData);
    if (bytes.byteLength % 4 !== 0) {
      throw new Error(`Tiled layer "${layerName}" has truncated base64 uint32 data.`);
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = bytes.byteLength / 4;
    const out = new Array(count);
    for (let i = 0; i < count; i++) {
      out[i] = view.getUint32(i * 4, true);
    }
    return out;
  }
  if (encoding && encoding !== 'csv') {
    throw new Error(`Tiled layer "${layerName}" uses unsupported encoding "${encoding}".`);
  }
  return [];
}

/**
 * Decodes flip flags.
 * @param {string} rawGid - Raw gid.
 * @returns {Object|null}
 */
function decodeFlipFlags(rawGid) {
  const unsigned = rawGid >>> 0;
  const flipX = Boolean(unsigned & FLIPPED_HORIZONTALLY_FLAG);
  const flipY = Boolean(unsigned & FLIPPED_VERTICALLY_FLAG);
  const flipD = Boolean(unsigned & FLIPPED_DIAGONALLY_FLAG);
  if (!flipX && !flipY && !flipD) return null;
  return { flipX, flipY, flipD };
}

/**
 * Resolves tilesets.
 * @param {*} tmj - Tmj.
 * @param {string} mapId - Map ID.
 * @param {*} tileW - Tile w.
 * @param {*} tsxFiles - Tsx files.
 * @returns {*}
 */
function resolveTilesets(tmj, mapId, tileW, tsxFiles) {
  const rawList = Array.isArray(tmj.tilesets) && tmj.tilesets.length > 0 ? tmj.tilesets : [{}];
  const usedNames = new Set();

  return rawList
    .map((entry, idx) => {
      let meta = entry || {};
      if (meta.source && tsxFiles[meta.source]) {
        meta = { ...parseTiledTsx(tsxFiles[meta.source]), firstgid: meta.firstgid || 1 };
      }
      const firstgid = Number(meta.firstgid) || 1;
      const baseSlug = slugify(
        meta.name || (idx === 0 ? `${mapId}_tileset` : `${mapId}_tileset_${idx + 1}`),
        `${mapId}_tileset_${idx + 1}`
      );
      let tilesetId = baseSlug;
      let suffix = 2;
      while (usedNames.has(tilesetId)) {
        tilesetId = `${baseSlug}_${suffix++}`;
      }
      usedNames.add(tilesetId);
      const tsTileSize = Number(meta.tilewidth) || tileW;
      const sheetW = Number(meta.imagewidth) || tsTileSize * (Number(meta.columns) || 8);
      const sheetH = Number(meta.imageheight) || tsTileSize * 8;
      const cols = Math.max(1, Number(meta.columns) || Math.floor(sheetW / tsTileSize));
      const imageName = String(meta.image || `${tilesetId}.png`)
        .split('/')
        .pop();
      return {
        index: idx,
        firstgid,
        tilesetId,
        tsTileSize,
        sheetW,
        sheetH,
        cols,
        imageName,
        usedTileIds: new Set(),
      };
    })
    .sort((a, b) => a.firstgid - b.firstgid);
}

/**
 * Finds tileset for gid.
 * @param {*} sortedTilesets - Sorted tilesets.
 * @param {string} gid - Gid.
 * @returns {*|null}
 */
function findTilesetForGid(sortedTilesets, gid) {
  let matched = null;
  for (const ts of sortedTilesets) {
    if (gid >= ts.firstgid) matched = ts;
    else break;
  }
  return matched;
}

const FLAT_GEOMETRY = {
  FLAT: {
    vertices: [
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
    ],
    surfaces: [
      [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
      [
        [0, 0],
        [1, 1],
        [0, 1],
      ],
    ],
  },
};

/**
 * Imports a Tiled JSON map (.tmj/.json) and optional external .tsx XML strings.
 * @param {object|string} tmjInput - Parsed Tiled JSON object or JSON string
 * @param {{ mapId?: string, tsxFiles?: Record<string, string> }} [options]
 * @returns {{ mapId: string, tilesetId: string, tilesetIds: string[], files: Record<string, string>, summary: object }}
 */
export function importTiledMap(tmjInput, options = {}) {
  const tmj = typeof tmjInput === 'string' ? JSON.parse(tmjInput) : tmjInput;
  if (!tmj || typeof tmj !== 'object' || !Array.isArray(tmj.layers)) {
    throw new Error('Invalid Tiled map: expected JSON object with a "layers" array.');
  }

  const tileW = Number(tmj.tilewidth) || 16;
  const tileH = Number(tmj.tileheight) || 16;
  const mapProps = propMap(tmj.properties);
  const mapId = slugify(options.mapId || mapProps.id || mapProps.name || 'tiled_map');

  const tsxFiles = options.tsxFiles || {};
  const tilesets = resolveTilesets(tmj, mapId, tileW, tsxFiles);
  const primaryTileset = tilesets[0];
  const isMultiTileset = tilesets.length > 1;

  const tileLayers = tmj.layers.filter(l => l.type === 'tilelayer' && l.visible !== false);

  // Determine map bounds (supports infinite maps with chunks)
  let minX = 0;
  let minY = 0;
  let width = Number(tmj.width) || 10;
  let height = Number(tmj.height) || 10;
  const hasChunks = tileLayers.some(l => Array.isArray(l.chunks) && l.chunks.length > 0);
  if (hasChunks) {
    let maxX = -Infinity;
    let maxY = -Infinity;
    minX = Infinity;
    minY = Infinity;
    for (const layer of tileLayers) {
      for (const chunk of layer.chunks || []) {
        const cx = Number(chunk.x) || 0;
        const cy = Number(chunk.y) || 0;
        const cw = Number(chunk.width) || 0;
        const ch = Number(chunk.height) || 0;
        if (cx < minX) minX = cx;
        if (cy < minY) minY = cy;
        if (cx + cw > maxX) maxX = cx + cw;
        if (cy + ch > maxY) maxY = cy + ch;
      }
    }
    if (Number.isFinite(minX) && Number.isFinite(maxX) && maxX > minX) {
      width = maxX - minX;
      height = maxY - minY;
    } else {
      minX = 0;
      minY = 0;
    }
  }

  const cells = Array.from({ length: height }, () => Array(width).fill('EMPTY'));
  const heights = Array.from({ length: height }, () => Array(width).fill(0));
  const transforms = {};
  let hasNonZeroHeight = false;
  let flippedTiles = 0;

  const applyGid = (gx, gy, rawGid, layerElevation) => {
    if (gx < 0 || gy < 0 || gx >= width || gy >= height) return;
    const gid = (rawGid >>> 0) & FLIP_MASK;
    if (gid <= 0) return;
    const ts = findTilesetForGid(tilesets, gid);
    if (!ts) return;
    const localId = gid - ts.firstgid;
    ts.usedTileIds.add(localId);
    const tileKey =
      isMultiTileset && ts.index > 0 ? `${ts.tilesetId}:T_${localId}` : `T_${localId}`;
    cells[gy][gx] = tileKey;
    const flags = decodeFlipFlags(rawGid);
    if (flags) {
      transforms[`${gx},${gy}`] = flags;
      flippedTiles += 1;
    }
    if (layerElevation > 0) {
      heights[gy][gx] = layerElevation;
      hasNonZeroHeight = true;
    }
  };

  for (let layerIdx = 0; layerIdx < tileLayers.length; layerIdx++) {
    const layer = tileLayers[layerIdx];
    const lProps = propMap(layer.properties);
    const layerElevation =
      typeof lProps.elevation === 'number'
        ? lProps.elevation
        : typeof lProps.height === 'number'
          ? lProps.height
          : layerIdx;

    if (Array.isArray(layer.chunks) && layer.chunks.length > 0) {
      for (const chunk of layer.chunks) {
        const cData = decodeLayerData(
          chunk.data,
          layer.encoding,
          layer.compression,
          layer.name || `layer_${layerIdx}`
        );
        const cw = Number(chunk.width) || 0;
        const ch = Number(chunk.height) || 0;
        const ox = (Number(chunk.x) || 0) - minX;
        const oy = (Number(chunk.y) || 0) - minY;
        for (let y = 0; y < ch; y++) {
          for (let x = 0; x < cw; x++) {
            const rawGid = cData[y * cw + x] || 0;
            if (rawGid) applyGid(ox + x, oy + y, rawGid, layerElevation);
          }
        }
      }
    } else {
      const data = decodeLayerData(
        layer.data,
        layer.encoding,
        layer.compression,
        layer.name || `layer_${layerIdx}`
      );
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const rawGid = data[y * width + x] || 0;
          if (rawGid) applyGid(x, y, rawGid, layerElevation);
        }
      }
    }
  }

  // Extract object layers into sprites & portals
  const sprites = [];
  const portals = [];
  const objectLayers = tmj.layers.filter(l => l.type === 'objectgroup' && l.visible !== false);
  for (const layer of objectLayers) {
    for (const obj of layer.objects || []) {
      const oProps = propMap(obj.properties);
      const gx = Math.floor((Number(obj.x) || 0) / tileW) - minX;
      const gy = Math.floor((Number(obj.y) || 0) / tileH) - minY;
      const gz = Number(oProps.z ?? heights[gy]?.[gx] ?? 0) || 0;
      const objType = String(obj.type || obj.class || oProps.type || '').toLowerCase();

      if (objType === 'portal' || oProps.targetMap) {
        portals.push({
          id: obj.name || `portal_${portals.length + 1}`,
          x: gx,
          y: gy,
          z: gz,
          targetMap: oProps.targetMap || '',
          ...(oProps.targetPortal ? { targetPortal: oProps.targetPortal } : {}),
        });
      } else {
        sprites.push({
          id: obj.name || `entity_${sprites.length + 1}`,
          type: oProps.sprite || obj.type || obj.class || 'characters/npc',
          pos: [gx, gy, gz],
          facing: oProps.facing || 'Down',
          ...(oProps.onInteract ? { scripts: { onInteract: oProps.onInteract } } : {}),
          ...(oProps.cutscene ? { cutscene: oProps.cutscene } : {}),
        });
      }
    }
  }

  const files = {};
  const activeTilesets = tilesets.filter((ts, idx) => idx === 0 || ts.usedTileIds.size > 0);
  let totalUniqueTiles = 0;

  for (const ts of activeTilesets) {
    const textures = {};
    const tiles = {};
    for (const localId of Array.from(ts.usedTileIds).sort((a, b) => a - b)) {
      const key = `T_${localId}`;
      const col = localId % ts.cols;
      const row = Math.floor(localId / ts.cols);
      textures[key] = [col, row];
      tiles[key] = ['FLAT', key, 0];
      totalUniqueTiles += 1;
    }

    const tilesetJson = {
      name: ts.tilesetId,
      src: `textures/${ts.imageName}`,
      tileSize: ts.tsTileSize,
      sheetSize: [ts.sheetW, ts.sheetH],
      textures,
    };

    files[`tilesets/${ts.tilesetId}/tileset.json`] = JSON.stringify(tilesetJson, null, 2);
    files[`tilesets/${ts.tilesetId}/tiles.json`] = JSON.stringify(tiles, null, 2);
    files[`tilesets/${ts.tilesetId}/geometry.json`] = JSON.stringify(FLAT_GEOMETRY, null, 2);
  }

  const tilesetIds = activeTilesets.map(ts => ts.tilesetId);
  const mapJson = {
    id: mapId,
    name: mapProps.name || mapId,
    bounds: [0, 0, width, height],
    tileset: primaryTileset.tilesetId,
    ...(tilesetIds.length > 1 ? { tilesets: tilesetIds } : {}),
    mode: mapProps.mode || 'explore',
    sprites,
    portals,
    lights: [],
    objects: [],
  };

  files[`maps/${mapId}/map.json`] = JSON.stringify(mapJson, null, 2);
  files[`maps/${mapId}/cells.json`] = JSON.stringify(cells);
  if (hasNonZeroHeight) {
    files[`maps/${mapId}/heights.json`] = JSON.stringify(heights);
  }
  if (flippedTiles > 0) {
    files[`maps/${mapId}/transforms.json`] = JSON.stringify(transforms, null, 2);
  }

  return {
    mapId,
    tilesetId: primaryTileset.tilesetId,
    tilesetIds,
    flippedTiles,
    files,
    summary: {
      width,
      height,
      uniqueTiles: totalUniqueTiles,
      sprites: sprites.length,
      portals: portals.length,
      hasHeights: hasNonZeroHeight,
    },
  };
}

export default { importTiledMap, parseTiledTsx };
