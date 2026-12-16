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
 * Lossless LDtk (.ldtk JSON) project importer for PixoSpritz.
 * Converts every LDtk level into PixoSpritz maps/<levelId>/map.json, cells.json,
 * heights.json (from IntGrid values), and tilesets/<id>/tileset.json + tiles.json + geometry.json.
 * @param {string} name - Name.
 * @param {string} [fallback] - Fallback.
 * @returns {string}
 */

function slugify(name, fallback = 'ldtk_map') {
  const s = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return s || fallback;
}

/**
 * Extracts fields.
 * @param {*} fieldInstances - Field instances.
 * @returns {Record<string, any>}
 */
function extractFields(fieldInstances) {
  const out = {};
  for (const f of fieldInstances || []) {
    if (f && f.__identifier) out[f.__identifier] = f.__value;
  }
  return out;
}

/**
 * Imports an LDtk JSON project into PixoSpritz package files.
 * @param {object|string} ldtkInput
 * @returns {{ mapIds: string[], tilesetIds: string[], files: Record<string, string>, summary: object }}
 */
export function importLdtkProject(ldtkInput) {
  const doc = typeof ldtkInput === 'string' ? JSON.parse(ldtkInput) : ldtkInput;
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.levels)) {
    throw new Error('Invalid LDtk project: expected JSON object with a "levels" array.');
  }

  const files = {};
  const mapIds = [];
  const tilesetByUid = new Map();
  const usedTilesBySet = new Map();

  for (const ts of doc.defs?.tilesets || []) {
    const id = slugify(ts.identifier || `tileset_${ts.uid}`);
    tilesetByUid.set(ts.uid, {
      id,
      tileSize: Number(ts.tileGridSize) || 16,
      pxWid: Number(ts.pxWid) || 128,
      pxHei: Number(ts.pxHei) || 128,
      relPath: ts.relPath || `${id}.png`,
    });
    usedTilesBySet.set(id, new Map());
  }

  let totalSprites = 0;
  let totalPortals = 0;

  for (const level of doc.levels) {
    const mapId = slugify(level.identifier || `level_${mapIds.length + 1}`);
    mapIds.push(mapId);

    const layers = Array.isArray(level.layerInstances) ? [...level.layerInstances].reverse() : [];
    const primaryGrid = layers.find(l => l.__cWid > 0 && l.__cHei > 0) || {
      __cWid: 10,
      __cHei: 10,
      __gridSize: 16,
    };
    const width = primaryGrid.__cWid || 10;
    const height = primaryGrid.__cHei || 10;
    const gridSize = primaryGrid.__gridSize || 16;

    const cells = Array.from({ length: height }, () => Array(width).fill('EMPTY'));
    const heights = Array.from({ length: height }, () => Array(width).fill(0));
    let hasHeights = false;
    let levelTilesetId = 'default';
    const sprites = [];
    const portals = [];

    for (const layer of layers) {
      if (layer.__tilesetDefUid && tilesetByUid.has(layer.__tilesetDefUid)) {
        levelTilesetId = tilesetByUid.get(layer.__tilesetDefUid).id;
      }
      const tileMap = usedTilesBySet.get(levelTilesetId) || new Map();
      usedTilesBySet.set(levelTilesetId, tileMap);

      // Tile / AutoLayer tiles
      const tileList = [...(layer.gridTiles || []), ...(layer.autoLayerTiles || [])];
      const tsMeta = layer.__tilesetDefUid ? tilesetByUid.get(layer.__tilesetDefUid) : null;
      const tsSize = tsMeta?.tileSize || gridSize;

      for (const tile of tileList) {
        const gx = Math.floor((tile.px?.[0] ?? 0) / gridSize);
        const gy = Math.floor((tile.px?.[1] ?? 0) / gridSize);
        if (gx < 0 || gx >= width || gy < 0 || gy >= height) continue;
        const col = Math.floor((tile.src?.[0] ?? 0) / tsSize);
        const row = Math.floor((tile.src?.[1] ?? 0) / tsSize);
        const key = `T_${col}_${row}`;
        tileMap.set(key, [col, row]);
        cells[gy][gx] = key;
      }

      // IntGrid -> elevation/heights
      if (Array.isArray(layer.intGridCsv) && layer.intGridCsv.length > 0) {
        const isElevation = /height|elev|wall|cliff/i.test(layer.__identifier || '');
        for (let i = 0; i < layer.intGridCsv.length; i++) {
          const v = layer.intGridCsv[i];
          if (v > 0 && isElevation) {
            const gx = i % width;
            const gy = Math.floor(i / width);
            if (gy < height) {
              heights[gy][gx] = v;
              hasHeights = true;
            }
          }
        }
      }

      // Entity instances -> sprites & portals
      for (const ent of layer.entityInstances || []) {
        const fields = extractFields(ent.fieldInstances);
        const gx = ent.__grid?.[0] ?? Math.floor((ent.px?.[0] ?? 0) / gridSize);
        const gy = ent.__grid?.[1] ?? Math.floor((ent.px?.[1] ?? 0) / gridSize);
        const gz = Number(fields.z ?? heights[gy]?.[gx] ?? 0) || 0;
        const iden = String(ent.__identifier || '').toLowerCase();

        if (iden === 'portal' || fields.targetMap) {
          portals.push({
            id: fields.id || `${iden}_${portals.length + 1}`,
            x: gx,
            y: gy,
            z: gz,
            targetMap: slugify(fields.targetMap || ''),
            ...(fields.targetPortal ? { targetPortal: fields.targetPortal } : {}),
          });
          totalPortals += 1;
        } else {
          sprites.push({
            id: fields.id || `${iden}_${sprites.length + 1}`,
            type: fields.sprite || `characters/${iden || 'npc'}`,
            pos: [gx, gy, gz],
            facing: fields.facing || 'Down',
            ...(fields.onInteract ? { scripts: { onInteract: fields.onInteract } } : {}),
          });
          totalSprites += 1;
        }
      }
    }

    const mapJson = {
      id: mapId,
      name: level.identifier || mapId,
      bounds: [0, 0, width, height],
      tileset: levelTilesetId,
      mode: 'explore',
      sprites,
      portals,
      lights: [],
      objects: [],
    };

    files[`maps/${mapId}/map.json`] = JSON.stringify(mapJson, null, 2);
    files[`maps/${mapId}/cells.json`] = JSON.stringify(cells);
    if (hasHeights) {
      files[`maps/${mapId}/heights.json`] = JSON.stringify(heights);
    }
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

  const tilesetIds = [];
  for (const ts of tilesetByUid.values()) {
    tilesetIds.push(ts.id);
    const used = usedTilesBySet.get(ts.id) || new Map();
    const textures = {};
    const tiles = {};
    for (const [key, coords] of used.entries()) {
      textures[key] = coords;
      tiles[key] = ['FLAT', key, 0];
    }
    const imgName = String(ts.relPath || `${ts.id}.png`)
      .split('/')
      .pop();
    files[`tilesets/${ts.id}/tileset.json`] = JSON.stringify(
      {
        name: ts.id,
        src: `textures/${imgName}`,
        tileSize: ts.tileSize,
        sheetSize: [ts.pxWid, ts.pxHei],
        textures,
      },
      null,
      2
    );
    files[`tilesets/${ts.id}/tiles.json`] = JSON.stringify(tiles, null, 2);
    files[`tilesets/${ts.id}/geometry.json`] = JSON.stringify(geometry, null, 2);
  }

  return {
    mapIds,
    tilesetIds,
    files,
    summary: {
      levels: mapIds.length,
      tilesets: tilesetIds.length,
      sprites: totalSprites,
      portals: totalPortals,
    },
  };
}

export default { importLdtkProject };
