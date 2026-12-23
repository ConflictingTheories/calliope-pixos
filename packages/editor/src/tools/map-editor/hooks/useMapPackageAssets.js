/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Package Assets & Hot-Reload Hook
 * ---------------------------------------------------------------
 * Discovers sprites, 3D models (.obj/.gltf/.glb), scripts, tilesets,
 * audio, modes, GLTF animation clips, preview meshes, and cross-map
 * portals from the active ZIP package, and handles live tileset
 * hot-reloading.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { debug } from '../../../shared/debugLogger.js';
import { loadTilesetWithExtends } from '../../../shared/extendsUtils.js';
import { readZipEntryData } from '../../../shell/zipEntryData.js';
import { resolveAssetPath } from '../model/mapDocument.js';
import {
  discoverPackageModels,
  extractGltfAnimations,
  parseObjPreviewMesh,
  parseGltfPreviewMesh,
} from '../model/mapModels.js';
import { isPortalSprite } from '../render/mapWebGLRenderer.js';

/**
 * Creates a zero-copy object URL for binary texture bytes (avoiding main-thread base64
 * encoding on large tileset atlases and sprite sheets), tracking it for revocation.
 * Falls back to chunked base64 data URI when `URL.createObjectURL` is unavailable.
 * @param {Uint8Array|ArrayBuffer} bytes
 * @param {string} mime
 * @param {Set<string>} [trackedUrls]
 * @returns {string}
 */
function bytesToPreviewUrl(bytes, mime, trackedUrls = null) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function' &&
    typeof Blob !== 'undefined'
  ) {
    const url = URL.createObjectURL(new Blob([arr], { type: mime }));
    trackedUrls?.add(url);
    return url;
  }
  const CHUNK = 0x8000;
  const parts = [];
  for (let i = 0; i < arr.length; i += CHUNK) {
    parts.push(String.fromCharCode.apply(null, arr.subarray(i, i + CHUNK)));
  }
  return `data:${mime};base64,${btoa(parts.join(''))}`;
}

/**
 * Reads ZIP text safe.
 * @param {JSZip} zip - ZIP.
 * @param {string} targetPath - Target path.
 * @returns {Promise<null>}
 */
async function readZipTextSafe(zip, targetPath) {
  if (!zip || !targetPath) return null;
  if (typeof zip.file === 'function') {
    const entry = zip.file(targetPath);
    return entry?.async ? entry.async('string') : null;
  }
  const walk = (node, prefix = '') => {
    for (const child of node?.children || []) {
      const parentPath = prefix ? `${prefix}/${child.name}` : child.name;
      const fullPath = child.fullName?.includes('/') ? child.fullName : parentPath;
      if (!child.directory && fullPath === targetPath) return child;
      if (child.directory) {
        const found = walk(child, parentPath);
        if (found) return found;
      }
    }
    return null;
  };
  const entry = walk(zip.root || zip);
  if (!entry) return null;
  if (typeof entry.getText === 'function') return entry.getText();
  if (entry.data?.getData) {
    const stream = new TransformStream();
    const textPromise = new Response(stream.readable).text();
    await entry.data.getData(stream.writable);
    return textPromise;
  }
  return null;
}

/**
 * React hook that manages map package assets.
 * @param {{ zip: JSZip, manifest: Record<string, any>, map: any, objects: any, [key: string]: any }} options - Options object.
 * @returns {Record<string, any>}
 */
export function useMapPackageAssets({
  zip,
  manifest,
  map,
  sprites = [],
  objects,
  propTileset,
  propGeometry,
  propTiles,
  propTextureAtlas,
  onDefaultObjectType,
}) {
  const [tileset, setLiveTileset] = useState(propTileset);
  const [geometry, setLiveGeometry] = useState(propGeometry);
  const [tiles, setLiveTiles] = useState(propTiles);
  const [textureAtlas, setLiveTextureAtlas] = useState(propTextureAtlas);

  useEffect(() => {
    setLiveTileset(propTileset);
  }, [propTileset]);
  useEffect(() => {
    setLiveGeometry(propGeometry);
  }, [propGeometry]);
  useEffect(() => {
    setLiveTiles(propTiles);
  }, [propTiles]);
  useEffect(() => {
    setLiveTextureAtlas(propTextureAtlas);
  }, [propTextureAtlas]);

  const [availableSprites, setAvailableSprites] = useState([]);
  const [availableObjects, setAvailableObjects] = useState([]);
  const [availableModelAssets, setAvailableModelAssets] = useState([]);
  const [gltfAnimationsByType, setGltfAnimationsByType] = useState({});
  const zipEntryMapRef = useRef(new Map());
  const textureUrlCacheRef = useRef(new Map());
  const modelMeshCacheRef = useRef(new Map());
  const [modelMeshVersion, setModelMeshVersion] = useState(0);
  const spritePreviewCacheRef = useRef(new Map());
  const [spritePreviewVersion, setSpritePreviewVersion] = useState(0);
  const [discoveredForZip, setDiscoveredForZip] = useState(null);
  const [availableScripts, setAvailableScripts] = useState([]);
  const [availableTilesets, setAvailableTilesets] = useState([]);
  const [availableAudio, setAvailableAudio] = useState([]);
  const [availableModes, setAvailableModes] = useState([]);
  const [portalsByMap, setPortalsByMap] = useState({});
  const [packageVersion, setPackageVersion] = useState(0);
  const activeZipRef = useRef(zip);
  activeZipRef.current = zip || activeZipRef.current;
  const prevZipRef = useRef(zip);
  const blobUrlsRef = useRef(new Set());
  const reloadSeqRef = useRef(0);

  const resetAssetCaches = useCallback(() => {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      for (const url of blobUrlsRef.current) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          /* ignore */
        }
      }
    }
    blobUrlsRef.current.clear();
    textureUrlCacheRef.current.clear();
    modelMeshCacheRef.current.clear();
    spritePreviewCacheRef.current.clear();
  }, []);

  useEffect(() => {
    if (prevZipRef.current !== zip) {
      prevZipRef.current = zip;
      resetAssetCaches();
    }
  }, [zip, resetAssetCaches]);

  useEffect(() => () => resetAssetCaches(), [resetAssetCaches]);

  const onDefaultObjectTypeRef = useRef(onDefaultObjectType);
  onDefaultObjectTypeRef.current = onDefaultObjectType;

  const reloadActiveTileset = useCallback(
    async (targetTilesetName, zipOverride = null) => {
      const liveZip = zipOverride || activeZipRef.current || zip;
      const tsName = targetTilesetName || map?.tileset || propTileset?.name;
      if (!liveZip || !tsName) return;
      const seq = ++reloadSeqRef.current;
      try {
        const resolved = await loadTilesetWithExtends(liveZip, tsName, readZipEntryData);
        if (!resolved || seq !== reloadSeqRef.current) return;
        // Emit fresh object references so React memos (tileOptions) and WebGL terrain VBO caches invalidate immediately
        setLiveTileset({ ...resolved });
        setLiveGeometry({ ...(resolved.geometry || {}) });
        setLiveTiles({ ...(resolved.tiles || {}) });

        if (resolved.src) {
          const allEntries = [];
          const walk = (node, prefix = '') => {
            for (const child of node?.children || []) {
              const p = prefix ? `${prefix}/${child.name}` : child.name;
              if (p.includes('__MACOSX') || child.name.startsWith('._')) continue;
              if (child.directory) walk(child, p);
              else
                allEntries.push({
                  entry: child,
                  path: child.fullName?.includes('/') ? child.fullName : p,
                });
            }
          };
          walk(liveZip.root || liveZip);
          const resolvedPath = resolveAssetPath(
            resolved.src,
            allEntries.map(e => e.path),
            { fromPath: `tilesets/${tsName}/tileset.json` }
          );
          const texMatch = resolvedPath ? allEntries.find(e => e.path === resolvedPath) : null;
          if (texMatch) {
            const bytes = await readZipEntryData(texMatch.entry, false);
            if (seq !== reloadSeqRef.current) return;
            if (bytes && bytes.length) {
              const ext = resolvedPath.split('.').pop().toLowerCase();
              const mime = `image/${ext === 'jpg' ? 'jpeg' : ext}`;
              setLiveTextureAtlas(bytesToPreviewUrl(bytes, mime, blobUrlsRef.current));
            }
          }
        }
      } catch (err) {
        debug('MapEditor3D', 'Failed to hot-reload tileset:', err);
      }
    },
    [zip, map?.tileset, propTileset?.name]
  );

  // Live cross-tool sync: hot-reload tileset/tiles/geometry AND re-discover package assets whenever any tool saves
  useEffect(() => {
    if (!zip) return undefined;
    const onPackageFileSaved = event => {
      const detail = event?.detail || {};
      if (detail.zip) activeZipRef.current = detail.zip;
      const rawPaths =
        Array.isArray(detail.paths) && detail.paths.length > 0
          ? detail.paths
          : detail.path
            ? [detail.path]
            : [];
      if (rawPaths.length === 0) return;

      const lowerPaths = rawPaths.map(p => String(p || '').toLowerCase());
      const atlasBase = tileset?.src ? String(tileset.src).toLowerCase().split('/').pop() : null;
      const isTilesetAsset = lowerPaths.some(
        savedPath =>
          savedPath.endsWith('/tiles.json') ||
          savedPath === 'tiles.json' ||
          savedPath.endsWith('/geometry.json') ||
          savedPath === 'geometry.json' ||
          savedPath.endsWith('/tileset.json') ||
          savedPath === 'tileset.json' ||
          (atlasBase && savedPath.endsWith(atlasBase))
      );
      if (isTilesetAsset) {
        reloadActiveTileset(null, detail.zip || activeZipRef.current);
      }

      // Selectively invalidate only caches touched by the saved path(s) instead of wiping everything
      const touchesImage = lowerPaths.some(p => /\.(png|jpg|jpeg|webp)$/i.test(p));
      const touchesModel = lowerPaths.some(
        p =>
          /\.(obj|gltf|glb|mtl)$/i.test(p) ||
          (p.includes('models/') && /\.(png|jpg|jpeg|webp)$/i.test(p))
      );
      const touchesSprite = lowerPaths.some(
        p => p.includes('sprites/') || /\.(png|jpg|jpeg|webp)$/i.test(p)
      );
      if (touchesImage) {
        const savedImageSet = new Set(lowerPaths.filter(p => /\.(png|jpg|jpeg|webp)$/i.test(p)));
        let revokedAny = false;
        for (const [texPath, url] of textureUrlCacheRef.current.entries()) {
          if (savedImageSet.has(texPath.toLowerCase())) {
            textureUrlCacheRef.current.delete(texPath);
            if (
              url &&
              typeof url === 'string' &&
              url.startsWith('blob:') &&
              blobUrlsRef.current.has(url)
            ) {
              try {
                URL.revokeObjectURL(url);
              } catch {
                /* ignore */
              }
              blobUrlsRef.current.delete(url);
            }
            revokedAny = true;
          }
        }
        // Clear both caches whenever a tracked texture URL is revoked so no entry keeps a dead shared blob: URL
        if (revokedAny || touchesModel) modelMeshCacheRef.current.clear();
        if (revokedAny || touchesSprite) spritePreviewCacheRef.current.clear();
      } else {
        if (touchesModel) modelMeshCacheRef.current.clear();
        if (touchesSprite) spritePreviewCacheRef.current.clear();
      }

      // Re-run package asset discovery (sprites, models, scripts, tilesets, audio, modes, portals)
      setPackageVersion(v => v + 1);
    };
    document.addEventListener('px:package-file-saved', onPackageFileSaved);
    return () => document.removeEventListener('px:package-file-saved', onPackageFileSaved);
  }, [zip, tileset?.src, reloadActiveTileset]);

  // Reload if the user switches the map's Tileset Reference in Sky & Mode
  const initialTilesetNameRef = useRef(propTileset?.name || null);
  useEffect(() => {
    if (!zip || !map?.tileset) return;
    if (initialTilesetNameRef.current === null) {
      initialTilesetNameRef.current = map.tileset;
      return;
    }
    if (map.tileset !== initialTilesetNameRef.current) {
      initialTilesetNameRef.current = map.tileset;
      reloadActiveTileset(map.tileset);
    }
  }, [zip, map?.tileset, reloadActiveTileset]);

  // Discover available sprite, 3D model (.obj/.gltf/.glb), object, and script files from package
  useEffect(() => {
    const liveZip = activeZipRef.current || zip;
    if (!liveZip) return undefined;
    let cancelled = false;

    const spriteTypes = new Set();
    const scriptPaths = new Set();
    const tilesetNames = new Set();
    const audioPaths = new Set();
    const modeNames = new Set(
      (manifest?.modes || []).map(m => (typeof m === 'string' ? m : m?.name)).filter(Boolean)
    );

    try {
      let entries = [];
      const entryMap = new Map();
      if (typeof liveZip.entries === 'function') {
        entries = Array.from(liveZip.entries());
        for (const e of entries) {
          if (!e.directory) {
            const p = String(e.fullName || e.name || '').replace(/^\/+/, '');
            if (p) entryMap.set(p, e);
          }
        }
      } else if (liveZip.root) {
        const buildList = (node, path = '', list = []) => {
          if (node.children) {
            node.children.forEach(child => {
              const fullPath = path ? `${path}/${child.name}` : child.name;
              if (!child.directory) {
                const item = { name: child.name, fullName: fullPath, entry: child };
                list.push(item);
                entryMap.set(fullPath, child);
              }
              buildList(child, fullPath, list);
            });
          }
          return list;
        };
        entries = buildList(liveZip.root);
      }
      zipEntryMapRef.current = entryMap;
      setDiscoveredForZip(zip);

      entries.forEach(entry => {
        const fullPath = entry.fullName || entry.name;
        if (fullPath.includes('__MACOSX') || fullPath.includes('/.')) return;

        if (fullPath.startsWith('sprites/') && fullPath.endsWith('.json')) {
          const typePath = fullPath.replace('sprites/', '').replace('.json', '');
          if (!typePath.startsWith('objects/') && !typePath.startsWith('furniture/')) {
            spriteTypes.add(typePath);
          }
        }
        if (fullPath.endsWith('.pxs') || fullPath.endsWith('.pxc')) {
          scriptPaths.add(fullPath);
        }
        const tsMatch = fullPath.match(/^tilesets\/([^/]+)\/tileset\.json$/);
        if (tsMatch) tilesetNames.add(tsMatch[1]);
        if (/\.(mp3|wav|ogg)$/i.test(fullPath)) audioPaths.add(fullPath);
        const modeMatch = fullPath.match(/^modes\/([^/]+)\//);
        if (modeMatch) modeNames.add(modeMatch[1]);
      });

      const modelAssets = discoverPackageModels(entries);
      setAvailableModelAssets(modelAssets);
      setAvailableObjects(modelAssets.map(m => m.type));
      onDefaultObjectTypeRef.current?.(modelAssets);
      setAvailableSprites(Array.from(spriteTypes).sort());
      setAvailableScripts(Array.from(scriptPaths).sort());
      setAvailableTilesets(Array.from(tilesetNames).sort());
      setAvailableAudio(Array.from(audioPaths).sort());
      setAvailableModes(Array.from(modeNames).sort());

      const gltfModels = modelAssets.filter(m => m.format === 'gltf' || m.format === 'glb');
      if (gltfModels.length > 0) {
        (async () => {
          const animMap = {};
          for (const m of gltfModels) {
            try {
              const rawEntry = entryMap.get(m.path);
              if (!rawEntry) continue;
              const data = await readZipEntryData(rawEntry, m.format === 'gltf');
              animMap[m.type] = extractGltfAnimations(data, m.format === 'glb');
            } catch {
              animMap[m.type] = [];
            }
          }
          if (!cancelled) setGltfAnimationsByType(animMap);
        })();
      } else {
        setGltfAnimationsByType({});
      }
    } catch (err) {
      console.error('[MapEditor3D] Failed to discover package assets:', err);
    }
    return () => {
      cancelled = true;
    };
  }, [zip, manifest?.modes, packageVersion]);

  // Load lightweight 3D preview meshes for placed .obj/.gltf/.glb objects
  useEffect(() => {
    if (!zip || !objects.length || !availableModelAssets.length || discoveredForZip !== zip) {
      return undefined;
    }
    let cancelled = false;
    const entryMap = zipEntryMapRef.current;
    const cache = modelMeshCacheRef.current;
    const needed = new Set(objects.map(o => o?.type).filter(Boolean));

    (async () => {
      let loadedAny = false;
      for (const type of needed) {
        if (cache.has(type)) continue;
        const asset = availableModelAssets.find(m => m.type === type);
        if (!asset || asset.format === 'sprite') {
          cache.set(type, null);
          continue;
        }
        const rawEntry = entryMap.get(asset.path);
        if (!rawEntry) {
          cache.set(type, null);
          continue;
        }
        const resolveModelTextures = async (parsedMesh, assetPath) => {
          if (!parsedMesh || !Array.isArray(parsedMesh.submeshes)) return parsedMesh;
          const dir = assetPath.includes('/')
            ? assetPath.slice(0, assetPath.lastIndexOf('/') + 1)
            : '';
          const allPaths = Array.from(entryMap.keys());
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
              const cacheKey = matchedPath || cleanUri;
              const existingUrl = textureUrlCacheRef.current.get(cacheKey);
              if (existingUrl) {
                uriCache.set(rawUri, existingUrl);
                sub.textureDataUrl = existingUrl;
                continue;
              }
              try {
                const bytes = await readZipEntryData(texEntry, false);
                if (cancelled) return parsedMesh;
                if (bytes && bytes.length) {
                  const ext = cacheKey.split('.').pop().toLowerCase();
                  const mime =
                    ext === 'jpg' || ext === 'jpeg'
                      ? 'image/jpeg'
                      : ext === 'webp'
                        ? 'image/webp'
                        : 'image/png';
                  const dataUrl = bytesToPreviewUrl(bytes, mime, blobUrlsRef.current);
                  textureUrlCacheRef.current.set(cacheKey, dataUrl);
                  uriCache.set(rawUri, dataUrl);
                  sub.textureDataUrl = dataUrl;
                }
              } catch {
                if (cancelled) return parsedMesh;
                uriCache.set(rawUri, null);
              }
            } else {
              uriCache.set(rawUri, null);
            }
          }
          return parsedMesh;
        };

        try {
          if (asset.format === 'obj') {
            const txt = await readZipEntryData(rawEntry, true);
            if (cancelled) return;
            let mtlTxt = null;
            if (asset.mtl) {
              const mtlEntry =
                entryMap.get(`models/${asset.mtl}`) || entryMap.get(asset.mtl) || null;
              if (mtlEntry) {
                mtlTxt = await readZipEntryData(mtlEntry, true).catch(() => null);
                if (cancelled) return;
              }
            }
            const parsed = await resolveModelTextures(parseObjPreviewMesh(txt, mtlTxt), asset.path);
            if (cancelled) return;
            cache.set(type, parsed);
          } else if (asset.format === 'glb') {
            const bytes = await readZipEntryData(rawEntry, false);
            if (cancelled) return;
            const parsed = await resolveModelTextures(
              parseGltfPreviewMesh(bytes, true),
              asset.path
            );
            if (cancelled) return;
            cache.set(type, parsed);
          } else if (asset.format === 'gltf') {
            const txt = await readZipEntryData(rawEntry, true);
            if (cancelled) return;
            const dir = asset.path.includes('/')
              ? asset.path.slice(0, asset.path.lastIndexOf('/') + 1)
              : '';
            const parsedJson = JSON.parse(txt || '{}');
            const extBufs = [];
            for (const buf of parsedJson.buffers || []) {
              if (buf.uri && !buf.uri.startsWith('data:')) {
                const binEntry =
                  entryMap.get(`${dir}${buf.uri}`) || entryMap.get(`models/${buf.uri}`);
                const binBytes = binEntry ? await readZipEntryData(binEntry, false) : null;
                if (cancelled) return;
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
            if (cancelled) return;
            cache.set(type, parsed);
          }
          loadedAny = true;
        } catch {
          if (cancelled) return;
          cache.set(type, null);
        }
      }
      if (!cancelled && loadedAny) setModelMeshVersion(v => v + 1);
    })();
    return () => {
      cancelled = true;
    };
  }, [zip, objects, availableModelAssets, packageVersion, discoveredForZip]);

  // Load textured billboard previews for placed sprites and sprite-backed objects
  useEffect(() => {
    if (!zip || (!sprites.length && !objects.length) || discoveredForZip !== zip) return undefined;
    let cancelled = false;
    const entryMap = zipEntryMapRef.current;
    const cache = spritePreviewCacheRef.current;
    const needed = new Set([
      ...sprites.map(s => s?.type).filter(Boolean),
      ...objects.map(o => o?.type).filter(Boolean),
    ]);

    (async () => {
      let loadedAny = false;
      const allPaths = Array.from(entryMap.keys());
      for (const type of needed) {
        if (cache.has(type)) continue;
        const cleanType = String(type).replace(/^\/?/, '');
        const jsonCandidates = [`sprites/${cleanType}.json`, `${cleanType}.json`, cleanType];
        let jsonPath = null;
        let jsonEntry = null;
        for (const cand of jsonCandidates) {
          if (entryMap.has(cand)) {
            jsonPath = cand;
            jsonEntry = entryMap.get(cand);
            break;
          }
        }
        if (!jsonEntry) {
          cache.set(type, null);
          continue;
        }
        try {
          const txt = await readZipEntryData(jsonEntry, true);
          if (cancelled) return;
          const def = JSON.parse(txt || '{}');
          const rawSrc = typeof def.src === 'string' ? def.src.trim() : '';
          if (!rawSrc) {
            cache.set(type, null);
            continue;
          }
          let textureDataUrl = null;
          if (rawSrc.startsWith('data:')) {
            textureDataUrl = rawSrc;
          } else {
            const cleanSrc = rawSrc.replace(/^\.?\//, '');
            const baseName = cleanSrc.split('/').pop();
            const texCandidates = [
              cleanSrc,
              `textures/${cleanSrc}`,
              `textures/sprites/${baseName}`,
              `sprites/${baseName}`,
            ];
            let texEntry = null;
            let matchedPath = null;
            for (const cand of texCandidates) {
              if (entryMap.has(cand)) {
                texEntry = entryMap.get(cand);
                matchedPath = cand;
                break;
              }
            }
            if (!texEntry) {
              const resolved = resolveAssetPath(cleanSrc, allPaths, { fromPath: jsonPath });
              if (resolved && entryMap.has(resolved)) {
                texEntry = entryMap.get(resolved);
                matchedPath = resolved;
              }
            }
            if (texEntry) {
              const cacheKey = matchedPath || cleanSrc;
              const existingUrl = textureUrlCacheRef.current.get(cacheKey);
              if (existingUrl) {
                textureDataUrl = existingUrl;
              } else {
                const bytes = await readZipEntryData(texEntry, false);
                if (cancelled) return;
                if (bytes && bytes.length) {
                  const ext = cacheKey.split('.').pop().toLowerCase();
                  const mime =
                    ext === 'jpg' || ext === 'jpeg'
                      ? 'image/jpeg'
                      : ext === 'webp'
                        ? 'image/webp'
                        : 'image/png';
                  textureDataUrl = bytesToPreviewUrl(bytes, mime, blobUrlsRef.current);
                  textureUrlCacheRef.current.set(cacheKey, textureDataUrl);
                }
              }
            }
          }
          if (!textureDataUrl) {
            cache.set(type, null);
            continue;
          }

          const sheetW =
            Number(Array.isArray(def.sheetSize) ? def.sheetSize[0] : def.sheetSize) || 0;
          const sheetH =
            Number(Array.isArray(def.sheetSize) ? def.sheetSize[1] : def.sheetSize) || 0;
          const tileW =
            Number(Array.isArray(def.tileSize) ? def.tileSize[0] : def.tileSize) || sheetW || 32;
          const tileH =
            Number(Array.isArray(def.tileSize) ? def.tileSize[1] : def.tileSize) || sheetH || 32;
          const effSheetW = sheetW > 0 ? sheetW : tileW;
          const effSheetH = sheetH > 0 ? sheetH : tileH;
          const aspectRatio = tileH > 0 ? Math.max(0.35, Math.min(3.0, tileW / tileH)) : 1.0;

          const frameToUv = frame => {
            if (!Array.isArray(frame) || frame.length < 2) return null;
            const fx = Number(frame[0]) || 0;
            const fy = Number(frame[1]) || 0;
            const u0 = fx / effSheetW;
            const v0 = fy / effSheetH;
            const u1 = Math.min(1, (fx + tileW) / effSheetW);
            const v1 = Math.min(1, (fy + tileH) / effSheetH);
            return [u0, v0, u1, v1];
          };

          const uvByDir = {};
          const defaultAnim = def.defaultAnimation || def.state || 'idle';
          const animFrames = def.animations?.[defaultAnim]?.frames;
          const frameSources = [
            def.frames,
            animFrames && !Array.isArray(animFrames) ? animFrames : null,
          ];
          for (const srcObj of frameSources) {
            if (!srcObj || typeof srcObj !== 'object') continue;
            for (const [dir, list] of Object.entries(srcObj)) {
              if (uvByDir[dir]) continue;
              const first = Array.isArray(list) && Array.isArray(list[0]) ? list[0] : null;
              const uv = frameToUv(first);
              if (uv) uvByDir[dir] = uv;
            }
          }
          const defaultUv = uvByDir.S ||
            uvByDir.Down ||
            Object.values(uvByDir)[0] || [
              0,
              0,
              Math.min(1, tileW / effSheetW),
              Math.min(1, tileH / effSheetH),
            ];
          const scale = Array.isArray(def.scale)
            ? def.scale
            : typeof def.scale === 'number'
              ? [def.scale, def.scale, def.scale]
              : [1, 1, 1];

          cache.set(type, { textureDataUrl, uvByDir, defaultUv, aspectRatio, scale });
          loadedAny = true;
        } catch {
          if (cancelled) return;
          cache.set(type, null);
        }
      }
      if (!cancelled && loadedAny) setSpritePreviewVersion(v => v + 1);
    })();
    return () => {
      cancelled = true;
    };
  }, [zip, sprites, objects, packageVersion, discoveredForZip]);

  // Discover portals across all maps in manifest (live-reading manifest.json on packageVersion bumps)
  useEffect(() => {
    const liveZip = activeZipRef.current || zip;
    if (!liveZip) return undefined;
    let cancelled = false;
    (async () => {
      let mapIds = Array.isArray(manifest?.maps) ? manifest.maps : [];
      try {
        const manifestTxt = await readZipTextSafe(liveZip, 'manifest.json');
        if (manifestTxt) {
          const parsedManifest = JSON.parse(manifestTxt);
          if (Array.isArray(parsedManifest?.maps)) {
            mapIds = parsedManifest.maps;
          }
        }
      } catch {
        // fallback to prop manifest.maps
      }
      if (!mapIds.length) {
        if (!cancelled) setPortalsByMap({});
        return;
      }
      const result = {};
      for (const mapId of mapIds) {
        try {
          const txt = await readZipTextSafe(liveZip, `maps/${mapId}/map.json`);
          if (!txt) continue;
          const data = JSON.parse(txt);
          result[mapId] = (data.sprites || []).filter(isPortalSprite).map(s => ({
            id: s.id,
            x: Array.isArray(s.pos) ? (s.pos[0] ?? 0) : 0,
            y: Array.isArray(s.pos) ? (s.pos[1] ?? 0) : 0,
            z: Array.isArray(s.pos) ? (s.pos[2] ?? 0) : 0,
            targetMap: s.zones?.[0] || null,
            targetPortal: s.targetPortal || null,
          }));
        } catch {
          // ignore unreadable map
        }
      }
      if (!cancelled) setPortalsByMap(result);
    })();
    return () => {
      cancelled = true;
    };
  }, [zip, manifest?.maps, packageVersion]);

  return {
    tileset,
    geometry,
    tiles,
    textureAtlas,
    reloadActiveTileset,
    availableSprites,
    availableObjects,
    availableModelAssets,
    gltfAnimationsByType,
    modelMeshCacheRef,
    modelMeshVersion,
    spritePreviewCacheRef,
    spritePreviewVersion,
    availableScripts,
    availableTilesets,
    availableAudio,
    availableModes,
    portalsByMap,
  };
}
