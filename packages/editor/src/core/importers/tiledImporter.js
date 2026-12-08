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
 * Produces package files ready to write into a .pxz project:
 *   - maps/<mapId>/map.json
 *   - maps/<mapId>/cells.json
 *   - maps/<mapId>/heights.json (when elevation/height layer or tile properties exist)
 *   - tilesets/<tilesetId>/tileset.json, tiles.json, geometry.json
 */

const FLIP_MASK = 0x1fffffff; // Strip Tiled flip flags (bits 29-31)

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

function propMap(props) {
  const out = {};
  for (const p of props || []) {
    if (p && p.name) out[p.name] = p.value;
  }
  return out;
}

/**
 * Imports a Tiled JSON map (.tmj/.json) and optional external .tsx XML strings.
 * @param {object|string} tmjInput - Parsed Tiled JSON object or JSON string
 * @param {{ mapId?: string, tsxFiles?: Record<string, string> }} [options]
 * @returns {{ mapId: string, tilesetId: string, files: Record<string, string>, summary: object }}
 */
export function importTiledMap(tmjInput, options = {}) {
  const tmj = typeof tmjInput === 'string' ? JSON.parse(tmjInput) : tmjInput;
  if (!tmj || typeof tmj !== 'object' || !Array.isArray(tmj.layers)) {
    throw new Error('Invalid Tiled map: expected JSON object with a "layers" array.');
  }

  const width = Number(tmj.width) || 10;
  const height = Number(tmj.height) || 10;
  const tileW = Number(tmj.tilewidth) || 16;
  const tileH = Number(tmj.tileheight) || 16;
  const mapProps = propMap(tmj.properties);
  const mapId = slugify(options.mapId || mapProps.id || mapProps.name || 'tiled_map');

  // Resolve primary tileset
  const tsxFiles = options.tsxFiles || {};
  const firstTs = (tmj.tilesets || [])[0] || {};
  let tsMeta = firstTs;
  if (firstTs.source && tsxFiles[firstTs.source]) {
    tsMeta = { ...parseTiledTsx(tsxFiles[firstTs.source]), firstgid: firstTs.firstgid || 1 };
  }
  const firstGid = Number(tsMeta.firstgid) || 1;
  const tilesetId = slugify(tsMeta.name || `${mapId}_tileset`, `${mapId}_tileset`);
  const tsTileSize = Number(tsMeta.tilewidth) || tileW;
  const sheetW = Number(tsMeta.imagewidth) || tsTileSize * (Number(tsMeta.columns) || 8);
  const sheetH = Number(tsMeta.imageheight) || tsTileSize * 8;
  const cols = Math.max(1, Number(tsMeta.columns) || Math.floor(sheetW / tsTileSize));
  const imageName = String(tsMeta.image || `${tilesetId}.png`)
    .split('/')
    .pop();

  // Build cells.json, heights.json, and collect used tile indices
  const cells = Array.from({ length: height }, () => Array(width).fill('EMPTY'));
  const heights = Array.from({ length: height }, () => Array(width).fill(0));
  const usedTileIds = new Set();
  let hasNonZeroHeight = false;

  const tileLayers = tmj.layers.filter(l => l.type === 'tilelayer' && l.visible !== false);
  for (let layerIdx = 0; layerIdx < tileLayers.length; layerIdx++) {
    const layer = tileLayers[layerIdx];
    const data = Array.isArray(layer.data) ? layer.data : [];
    const lProps = propMap(layer.properties);
    const layerElevation =
      typeof lProps.elevation === 'number'
        ? lProps.elevation
        : typeof lProps.height === 'number'
          ? lProps.height
          : layerIdx;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const rawGid = data[y * width + x] || 0;
        const gid = rawGid & FLIP_MASK;
        if (gid >= firstGid) {
          const localId = gid - firstGid;
          const tileKey = `T_${localId}`;
          usedTileIds.add(localId);
          cells[y][x] = tileKey;
          if (layerElevation > 0) {
            heights[y][x] = layerElevation;
            hasNonZeroHeight = true;
          }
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
      const gx = Math.floor((Number(obj.x) || 0) / tileW);
      const gy = Math.floor((Number(obj.y) || 0) / tileH);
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

  // Build tileset textures, tiles, and flat geometry
  const textures = {};
  const tiles = {};
  for (const localId of Array.from(usedTileIds).sort((a, b) => a - b)) {
    const key = `T_${localId}`;
    const col = localId % cols;
    const row = Math.floor(localId / cols);
    textures[key] = [col, row];
    tiles[key] = ['FLAT', key, 0];
  }

  const geometry = {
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

  const mapJson = {
    id: mapId,
    name: mapProps.name || mapId,
    bounds: [0, 0, width, height],
    tileset: tilesetId,
    mode: mapProps.mode || 'explore',
    sprites,
    portals,
    lights: [],
    objects: [],
  };

  const tilesetJson = {
    name: tilesetId,
    src: `textures/${imageName}`,
    tileSize: tsTileSize,
    sheetSize: [sheetW, sheetH],
    textures,
  };

  const files = {
    [`maps/${mapId}/map.json`]: JSON.stringify(mapJson, null, 2),
    [`maps/${mapId}/cells.json`]: JSON.stringify(cells),
    [`tilesets/${tilesetId}/tileset.json`]: JSON.stringify(tilesetJson, null, 2),
    [`tilesets/${tilesetId}/tiles.json`]: JSON.stringify(tiles, null, 2),
    [`tilesets/${tilesetId}/geometry.json`]: JSON.stringify(geometry, null, 2),
  };
  if (hasNonZeroHeight) {
    files[`maps/${mapId}/heights.json`] = JSON.stringify(heights);
  }

  return {
    mapId,
    tilesetId,
    files,
    summary: {
      width,
      height,
      uniqueTiles: usedTileIds.size,
      sprites: sprites.length,
      portals: portals.length,
      hasHeights: hasNonZeroHeight,
    },
  };
}

export default { importTiledMap, parseTiledTsx };
