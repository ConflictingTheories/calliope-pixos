import { loadTilesetWithExtends } from '../../shared/extendsUtils.js';
import { resolveAssetPath } from '../map-editor/model/mapDocument.js';
import { getZipEntries } from '../../shell/zipHelpers.js';

/**
 * Loads a complete 2.5HD scene bundle (`map.json` + `cells.json` + `heights.json` +
 * `attributes.json` + resolved `tileset`, `tiles`, `geometry`, and `textureAtlas` data URI)
 * from a project ZIP so `CutscenePlayer` (and other preview stages) render with
 * 100% UnifiedViewportRenderer parity — even if no map tab was opened first.
 *
 * @param {object|null} zip
 * @param {string|null} preferredMapPath - e.g. 'maps/main/map.json' or 'main'
 * @param {Function} getData
 * @param {Function} toDataUri
 * @returns {Promise<Record<string, any>|null>}
 */
export async function loadLiveSceneBundle(zip, preferredMapPath, getData, toDataUri) {
  if (!zip || typeof getData !== 'function') return null;
  const allEntries = getZipEntries(zip).filter(e => !e.directory);
  if (allEntries.length === 0) return null;

  const mapEntries = allEntries
    .filter(e => /^maps\/[^/]+\/map\.json$/i.test(e.fullName || e.name))
    .sort((a, b) => (a.fullName || a.name).localeCompare(b.fullName || b.name));

  if (mapEntries.length === 0) return null;

  let targetEntry = null;
  if (preferredMapPath) {
    const clean = String(preferredMapPath).replace(/^\/+/, '');
    targetEntry =
      mapEntries.find(e => (e.fullName || e.name) === clean) ||
      mapEntries.find(e => (e.fullName || e.name) === `maps/${clean}/map.json`) ||
      null;
  }
  if (!targetEntry) targetEntry = mapEntries[0];

  const entryFullPath = targetEntry.fullName || targetEntry.name;
  const mapDir = entryFullPath.substring(0, entryFullPath.lastIndexOf('/') + 1);
  const mapId = entryFullPath.split('/')[1] || 'main';

  let mapData = null;
  try {
    const raw = await getData(targetEntry, true);
    mapData = raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
  if (!mapData) return null;

  // Load cells.json
  let cells = Array.isArray(mapData.cells) ? mapData.cells : [];
  const cellsFile = allEntries.find(e => (e.fullName || e.name) === `${mapDir}cells.json`);
  if (cellsFile) {
    try {
      const parsed = JSON.parse((await getData(cellsFile, true)) || 'null');
      if (Array.isArray(parsed)) cells = parsed;
      else if (Array.isArray(parsed?.cells)) cells = parsed.cells;
    } catch {
      /* keep mapData.cells */
    }
  }

  // Load heights.json
  let heights = Array.isArray(mapData.heights) ? mapData.heights : [];
  const heightsFile = allEntries.find(e => (e.fullName || e.name) === `${mapDir}heights.json`);
  if (heightsFile) {
    try {
      const parsed = JSON.parse((await getData(heightsFile, true)) || 'null');
      if (Array.isArray(parsed)) heights = parsed;
    } catch {
      /* keep mapData.heights */
    }
  }

  // Load attributes.json
  let attributes = Array.isArray(mapData.attributes) ? mapData.attributes : [];
  const attrFile = allEntries.find(e => (e.fullName || e.name) === `${mapDir}attributes.json`);
  if (attrFile) {
    try {
      const parsed = JSON.parse((await getData(attrFile, true)) || 'null');
      if (Array.isArray(parsed)) attributes = parsed;
      else if (Array.isArray(parsed?.cells)) attributes = parsed.cells;
    } catch {
      /* keep mapData.attributes */
    }
  }

  // Load tileset, tiles, geometry, and textureAtlas
  let tileset = null;
  let tiles = {};
  let geometry = {};
  let textureAtlas = null;
  const tilesetName = typeof mapData.tileset === 'string' ? mapData.tileset : mapData.tileset?.name;

  if (tilesetName) {
    try {
      const resolvedTileset = await loadTilesetWithExtends(zip, tilesetName, getData);
      if (resolvedTileset) {
        tileset = resolvedTileset;
        tiles = resolvedTileset.tiles || {};
        geometry = resolvedTileset.geometry || {};

        if (resolvedTileset.src && typeof toDataUri === 'function') {
          const packagePaths = allEntries.map(e => e.fullName || e.name);
          const resolved = resolveAssetPath(resolvedTileset.src, packagePaths, {
            fromPath: `tilesets/${tilesetName}/tileset.json`,
          });
          const textureFile = resolved
            ? allEntries.find(e => (e.fullName || e.name) === resolved)
            : null;
          if (textureFile) {
            const bytes = await getData(textureFile, false);
            if (bytes) {
              const ext = resolvedTileset.src.split('.').pop().toLowerCase();
              const mime = `image/${ext === 'jpg' ? 'jpeg' : ext}`;
              textureAtlas = toDataUri(bytes, mime);
            }
          }
        }
      }
    } catch (err) {
      console.warn('[LiveSceneLoader] Failed to resolve tileset:', tilesetName, err);
    }
  }

  return {
    ...mapData,
    id: mapData.id || mapId,
    name: mapData.name || mapId,
    mapPath: entryFullPath,
    cells,
    heights,
    attributes,
    tileset,
    tiles,
    geometry,
    textureAtlas,
  };
}

export default loadLiveSceneBundle;
