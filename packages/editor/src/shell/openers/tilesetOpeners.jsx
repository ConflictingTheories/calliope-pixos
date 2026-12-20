/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { reportSaveOk, reportSaveError } from '../saveStatus.js';
import { resolveAssetPath } from '../../tools/map-editor/model/mapDocument.js';
import { getZipEntries } from '../zipHelpers.js';
import { resolveBundleInheritance } from '../../tools/tileset-studio/tilesetBundle.js';

/**
 * Builds tileset siblings for path (preserved for backwards compatibility).
 * @param {string} filePath - File path.
 * @param {Function} findEntryByPath - Find entry by path.
 * @returns {Array<any>}
 */
export function buildTilesetSiblingsForPath(filePath, findEntryByPath) {
  const idx = filePath.lastIndexOf('/');
  const prefix = idx >= 0 ? `${filePath.substring(0, idx)}/` : '';
  const tilesetPath = `${prefix}tileset.json`;
  const tilesPath = `${prefix}tiles.json`;
  const geoPath = `${prefix}geometry.json`;
  return [
    {
      id: 'tileset',
      label: 'Tileset',
      path: findEntryByPath(tilesetPath) ? tilesetPath : null,
    },
    { id: 'tiles', label: 'Tiles', path: findEntryByPath(tilesPath) ? tilesPath : null },
    { id: 'geometry', label: 'Geometry 3D', path: findEntryByPath(geoPath) ? geoPath : null },
  ];
}

/**
 * Loads the atlas data-URI for a tileset directory.
 * @param {object} options
 * @returns {Promise<string | null>}
 */
async function loadAtlasDataUri({
  dirPath,
  tileset,
  zip,
  getData,
  getEntryFullPath,
  findEntryByPath,
  toDataUri,
}) {
  if (!tileset?.src || !zip || !toDataUri) return null;
  try {
    const packagePaths = getZipEntries(zip)
      .filter(e => !e.directory)
      .map(e => getEntryFullPath(e));
    const fromPath = dirPath ? `${dirPath}/tileset.json` : 'tileset.json';
    const resolvedPath = resolveAssetPath(tileset.src, packagePaths, { fromPath });
    const imageEntry = resolvedPath ? findEntryByPath(resolvedPath) : null;
    if (!imageEntry) return null;
    const ext = resolvedPath.split('.').pop().toLowerCase();
    const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
    return toDataUri(await getData(imageEntry, false), mime);
  } catch (err) {
    console.warn('[TilesetStudio] Could not load atlas preview:', err);
    return null;
  }
}

/**
 * Opens the unified, consolidated `TilesetStudio` tab for a tileset folder
 * (`tileset.json` + `tiles.json` + `geometry.json` + resolved `extends` packs).
 * Opening any of the three sibling files focuses the same tab and switches
 * directly to the corresponding workflow tab (`geometry`, `tiles`, or `atlas`).
 * @param {object} options
 * @returns {Promise<void>}
 */
export async function openTilesetStudioEntry({
  entry,
  initialTab = 'atlas',
  zip,
  getData,
  getEntryFullPath,
  findEntryByPath,
  toDataUri,
  openTab,
  bus,
  writeFile,
  refreshPackageView,
  TilesetStudio,
}) {
  const fullPath = getEntryFullPath(entry);
  const idx = fullPath.lastIndexOf('/');
  const dirPath = idx >= 0 ? fullPath.substring(0, idx) : '';
  const prefix = dirPath ? `${dirPath}/` : '';
  const tabId = `tileset-studio::${dirPath}`;

  const readJsonIfPresent = async path => {
    const found = findEntryByPath?.(path);
    if (!found) return {};
    try {
      return JSON.parse(await getData(found, true));
    } catch (err) {
      console.warn(`[TilesetStudio] Failed to parse ${path}:`, err);
      return {};
    }
  };

  const [tileset, tiles, geometry] = await Promise.all([
    readJsonIfPresent(`${prefix}tileset.json`),
    readJsonIfPresent(`${prefix}tiles.json`),
    readJsonIfPresent(`${prefix}geometry.json`),
  ]);

  // Resolve recursive `extends` parent packs from the archive so inherited
  // bricks and tiles are visible (and locally overrideable) inside TilesetStudio.
  const inheritedRes = await resolveBundleInheritance({
    tileset,
    tiles,
    geometry,
    loadParentComponent: async (parentName, fileName) => {
      const candidates = [`tilesets/${parentName}/${fileName}`, `${parentName}/${fileName}`];
      for (const candidate of candidates) {
        const parentEntry = findEntryByPath?.(candidate);
        if (parentEntry) {
          return JSON.parse(await getData(parentEntry, true));
        }
      }
      return null;
    },
  });

  const atlasSrc = await loadAtlasDataUri({
    dirPath,
    tileset: inheritedRes.resolvedTileset || tileset,
    zip,
    getData,
    getEntryFullPath,
    findEntryByPath,
    toDataUri,
  });

  // Extract only truly inherited items (excluding local keys) so origin badges are accurate
  const inheritedGeometry = {};
  for (const [k, v] of Object.entries(inheritedRes.resolvedGeometry || {})) {
    if (inheritedRes.provenance?.geometry?.[k]?.source !== 'local') {
      inheritedGeometry[k] = v;
    }
  }
  const inheritedTiles = {};
  for (const [k, v] of Object.entries(inheritedRes.resolvedTiles || {})) {
    if (inheritedRes.provenance?.tiles?.[k]?.source !== 'local') {
      inheritedTiles[k] = v;
    }
  }

  const label = tileset?.name || dirPath.split('/').pop() || 'Tileset Studio';

  const loadFreshBundle = async () => {
    const [freshTs, freshTiles, freshGeo] = await Promise.all([
      readJsonIfPresent(`${prefix}tileset.json`),
      readJsonIfPresent(`${prefix}tiles.json`),
      readJsonIfPresent(`${prefix}geometry.json`),
    ]);
    const freshInheritedRes = await resolveBundleInheritance({
      tileset: freshTs,
      tiles: freshTiles,
      geometry: freshGeo,
      loadParentComponent: async (parentName, fileName) => {
        const candidates = [`tilesets/${parentName}/${fileName}`, `${parentName}/${fileName}`];
        for (const candidate of candidates) {
          const parentEntry = findEntryByPath?.(candidate);
          if (parentEntry) return JSON.parse(await getData(parentEntry, true));
        }
        return null;
      },
    });
    const freshInheritedGeo = {};
    for (const [k, v] of Object.entries(freshInheritedRes.resolvedGeometry || {})) {
      if (freshInheritedRes.provenance?.geometry?.[k]?.source !== 'local') {
        freshInheritedGeo[k] = v;
      }
    }
    const freshInheritedTiles = {};
    for (const [k, v] of Object.entries(freshInheritedRes.resolvedTiles || {})) {
      if (freshInheritedRes.provenance?.tiles?.[k]?.source !== 'local') {
        freshInheritedTiles[k] = v;
      }
    }
    return {
      tileset: freshTs,
      tiles: freshTiles,
      geometry: freshGeo,
      inherited: {
        tileset: freshInheritedRes.resolvedTileset,
        tiles: freshInheritedTiles,
        geometry: freshInheritedGeo,
        cycles: freshInheritedRes.cycles,
        missing: freshInheritedRes.missing,
      },
    };
  };

  openTab(
    tabId,
    `${label} (Tileset)`,
    <TilesetStudio
      key={tabId}
      dirPath={dirPath}
      documentPath={tabId}
      initialTab={initialTab}
      tileset={tileset}
      tiles={tiles}
      geometry={geometry}
      inherited={{
        tileset: inheritedRes.resolvedTileset,
        tiles: inheritedTiles,
        geometry: inheritedGeometry,
        cycles: inheritedRes.cycles,
        missing: inheritedRes.missing,
      }}
      atlasSrc={atlasSrc}
      onReloadBundle={loadFreshBundle}
      onRegisterUndoHandler={handler => bus?.registerUndoHandler?.(tabId, handler)}
      onSaveFiles={async (targetPath, jsonText) => {
        try {
          await writeFile(targetPath, jsonText);
          refreshPackageView?.();
          reportSaveOk(targetPath, `Saved ${targetPath}`);
        } catch (err) {
          reportSaveError(targetPath, err);
          throw err;
        }
      }}
    />
  );

  // If the tab was already mounted, nudge it to the requested sub-tab
  document.dispatchEvent(
    new CustomEvent('px:tileset-studio-tab', { detail: { dirPath, tab: initialTab } })
  );
}

/** Opens the consolidated TilesetStudio on the Tile Composer tab. */
export async function openTileEditorEntry(opts) {
  return openTilesetStudioEntry({
    ...opts,
    initialTab: 'tiles',
    TilesetStudio: opts.TilesetStudio || opts.TilesetEditor || opts.TileEditorTool,
    bus: opts.bus || opts.toolCore?.bus,
  });
}

/** Opens the consolidated TilesetStudio on the Geometry Bricks tab. */
export async function openGeometryEditorEntry(opts) {
  return openTilesetStudioEntry({
    ...opts,
    initialTab: 'geometry',
    TilesetStudio: opts.TilesetStudio || opts.GeometryEditor3D,
  });
}

/** Opens the consolidated TilesetStudio on the Atlas & Materials tab. */
export async function openTilesetEditorEntry(opts) {
  return openTilesetStudioEntry({
    ...opts,
    initialTab: 'atlas',
    TilesetStudio: opts.TilesetStudio || opts.TilesetEditor,
  });
}
