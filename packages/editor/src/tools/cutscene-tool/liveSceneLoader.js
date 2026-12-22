import { loadTilesetWithExtends } from '../../shared/extendsUtils.js';
import { resolveAssetPath } from '../map-editor/model/mapDocument.js';
import {
  discoverPackageModels,
  parseObjPreviewMesh,
  parseGltfPreviewMesh,
} from '../map-editor/model/mapModels.js';
import { getZipEntries } from '../../shell/zipHelpers.js';

/**
 * Loads lightweight 3D preview meshes + textures (`modelMeshCache` Map) for all
 * `.obj` / `.gltf` / `.glb` objects placed on a map so `UnifiedWebGLRenderer`
 * renders the full 3D scene props (towers, bridges, arches, cottages, trees, etc.)
 * with exact game/map-editor parity.
 */
async function loadMapModelMeshCache(allEntries, objects, getData, toDataUri) {
  const cache = new Map();
  if (!Array.isArray(objects) || objects.length === 0 || typeof getData !== 'function') {
    return cache;
  }

  const entryMap = new Map();
  for (const e of allEntries) {
    const p = String(e.fullName || e.name || '').replace(/^\/+/, '');
    if (p) entryMap.set(p, e);
  }

  const modelAssets = discoverPackageModels(allEntries);
  if (modelAssets.length === 0) return cache;

  const allPaths = Array.from(entryMap.keys());
  const neededTypes = new Set(objects.map(o => o?.type).filter(Boolean));

  const resolveModelTextures = async (parsedMesh, assetPath) => {
    if (!parsedMesh || !Array.isArray(parsedMesh.submeshes) || typeof toDataUri !== 'function') {
      return parsedMesh;
    }
    const dir = assetPath.includes('/') ? assetPath.slice(0, assetPath.lastIndexOf('/') + 1) : '';
    const uriCache = new Map();

    for (const sub of parsedMesh.submeshes) {
      if (sub.textureDataUrl || !sub.textureUri) continue;
      const rawUri = String(sub.textureUri).trim();
      if (!rawUri) continue;
      if (rawUri.startsWith('data:')) {
        sub.textureDataUrl = rawUri;
        continue;
      }
      if (uriCache.has(rawUri)) {
        sub.textureDataUrl = uriCache.get(rawUri);
        continue;
      }
      const cleanUri = rawUri.replace(/^\.?\//, '');
      const baseName = cleanUri.split('/').pop();
      const candidates = [
        `${dir}${cleanUri}`,
        `models/${cleanUri}`,
        `models/Textures/${baseName}`,
        `textures/${cleanUri}`,
        `textures/models/${baseName}`,
        cleanUri,
      ];
      let texEntry = null;
      let matchedPath = null;
      for (const cand of candidates) {
        if (entryMap.has(cand)) {
          texEntry = entryMap.get(cand);
          matchedPath = cand;
          break;
        }
      }
      if (!texEntry) {
        const resolved = resolveAssetPath(cleanUri, allPaths, { fromPath: assetPath });
        if (resolved && entryMap.has(resolved)) {
          texEntry = entryMap.get(resolved);
          matchedPath = resolved;
        }
      }
      if (texEntry) {
        try {
          const bytes = await getData(texEntry, false);
          if (bytes && bytes.length) {
            const ext = (matchedPath || cleanUri).split('.').pop().toLowerCase();
            const mime =
              ext === 'jpg' || ext === 'jpeg'
                ? 'image/jpeg'
                : ext === 'webp'
                  ? 'image/webp'
                  : 'image/png';
            const dataUrl = toDataUri(bytes, mime);
            uriCache.set(rawUri, dataUrl);
            sub.textureDataUrl = dataUrl;
          }
        } catch {
          uriCache.set(rawUri, null);
        }
      } else {
        uriCache.set(rawUri, null);
      }
    }
    return parsedMesh;
  };

  for (const type of neededTypes) {
    const asset = modelAssets.find(m => m.type === type);
    if (!asset || asset.format === 'sprite') {
      cache.set(type, null);
      continue;
    }
    const rawEntry = entryMap.get(asset.path);
    if (!rawEntry) {
      cache.set(type, null);
      continue;
    }
    try {
      if (asset.format === 'obj') {
        const txt = await getData(rawEntry, true);
        let mtlTxt = null;
        if (asset.mtl) {
          const mtlEntry = entryMap.get(`models/${asset.mtl}`) || entryMap.get(asset.mtl) || null;
          if (mtlEntry) {
            mtlTxt = await getData(mtlEntry, true).catch(() => null);
          }
        }
        const parsed = await resolveModelTextures(parseObjPreviewMesh(txt, mtlTxt), asset.path);
        cache.set(type, parsed);
      } else if (asset.format === 'glb') {
        const bytes = await getData(rawEntry, false);
        const parsed = await resolveModelTextures(parseGltfPreviewMesh(bytes, true), asset.path);
        cache.set(type, parsed);
      } else if (asset.format === 'gltf') {
        const txt = await getData(rawEntry, true);
        const dir = asset.path.includes('/')
          ? asset.path.slice(0, asset.path.lastIndexOf('/') + 1)
          : '';
        const parsedJson = JSON.parse(txt || '{}');
        const extBufs = [];
        for (const buf of parsedJson.buffers || []) {
          if (buf.uri && !buf.uri.startsWith('data:')) {
            const binEntry = entryMap.get(`${dir}${buf.uri}`) || entryMap.get(`models/${buf.uri}`);
            const binBytes = binEntry ? await getData(binEntry, false) : null;
            extBufs.push(
              binBytes
                ? binBytes.buffer.slice(
                    binBytes.byteOffset,
                    binBytes.byteOffset + binBytes.byteLength
                  )
                : new ArrayBuffer(0)
            );
          } else {
            extBufs.push(new ArrayBuffer(0));
          }
        }
        const parsed = await resolveModelTextures(
          parseGltfPreviewMesh(txt, false, extBufs),
          asset.path
        );
        cache.set(type, parsed);
      }
    } catch {
      cache.set(type, null);
    }
  }

  return cache;
}

/**
 * Loads a complete 2.5HD scene bundle (`map.json` + `cells.json` + `heights.json` +
 * `attributes.json` + resolved `tileset`, `tiles`, `geometry`, `textureAtlas` data URI,
 * and `modelMeshCache` for 3D scene objects) from a project ZIP so `CutscenePlayer`
 * renders with 100% UnifiedViewportRenderer parity — even if no map tab was opened first.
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

  let initialZoneId = null;
  const manifestFile = allEntries.find(e => (e.fullName || e.name) === 'manifest.json');
  if (manifestFile) {
    try {
      const manifest = JSON.parse((await getData(manifestFile, true)) || 'null');
      if (Array.isArray(manifest?.initialZones) && manifest.initialZones[0]) {
        initialZoneId = String(manifest.initialZones[0]);
      }
    } catch {
      /* ignore */
    }
  }

  let targetEntry = null;
  if (preferredMapPath) {
    const clean = String(preferredMapPath).replace(/^\/+/, '');
    targetEntry =
      mapEntries.find(e => (e.fullName || e.name) === clean) ||
      mapEntries.find(e => (e.fullName || e.name) === `maps/${clean}/map.json`) ||
      null;
  }
  if (!targetEntry && initialZoneId) {
    targetEntry =
      mapEntries.find(e => (e.fullName || e.name) === `maps/${initialZoneId}/map.json`) || null;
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

  // Load skyboxTexture (e.g. textures/skybox.png) so the cutscene stage shows the map's sky
  let skyboxTextureUrl = null;
  if (
    typeof mapData.skyboxTexture === 'string' &&
    mapData.skyboxTexture.trim() &&
    typeof toDataUri === 'function'
  ) {
    try {
      const cleanSky = mapData.skyboxTexture.trim().replace(/^\/+/, '');
      const packagePaths = allEntries.map(e => e.fullName || e.name);
      let resolvedSky = allEntries.find(e => (e.fullName || e.name) === cleanSky) || null;
      if (!resolvedSky) {
        const p = resolveAssetPath(cleanSky, packagePaths, { fromPath: entryFullPath });
        if (p) resolvedSky = allEntries.find(e => (e.fullName || e.name) === p) || null;
      }
      if (resolvedSky) {
        const skyBytes = await getData(resolvedSky, false);
        if (skyBytes && skyBytes.length) {
          const ext = cleanSky.split('.').pop().toLowerCase();
          const mime =
            ext === 'jpg' || ext === 'jpeg'
              ? 'image/jpeg'
              : ext === 'webp'
                ? 'image/webp'
                : 'image/png';
          skyboxTextureUrl = toDataUri(skyBytes, mime);
        }
      }
    } catch {
      /* ignore missing skybox */
    }
  }

  // Load 3D object meshes (.obj / .gltf / .glb + textures) for UnifiedWebGLRenderer parity
  let modelMeshCache = new Map();
  try {
    modelMeshCache = await loadMapModelMeshCache(allEntries, mapData.objects, getData, toDataUri);
  } catch (err) {
    console.warn('[LiveSceneLoader] Failed to load 3D object meshes:', err);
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
    skyboxTextureUrl,
    modelMeshCache,
  };
}

export default loadLiveSceneBundle;
