import { reportSaveOk, reportSaveError } from '../saveStatus.js';
import { resolveAssetPath } from '../../tools/map-editor/model/mapDocument.js';
import { getZipEntries } from '../zipHelpers.js';

/**
 * Builds tileset siblings for path.
 * @param {string} filePath - File path.
 * @param {string} findEntryByPath - Find entry by path.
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
 * Loads tileset atlas for dir.
 * @param {{ parentPath: string, zip: JSZip, getData: any, getEntryFullPath: string, [key: string]: any }} options - Options object.
 * @returns {Promise<{ tilesetData: null, textureList: Array<any>, atlasSrc: null }>}
 */
async function loadTilesetAtlasForDir({
  parentPath,
  zip,
  getData,
  getEntryFullPath,
  findEntryByPath,
  toDataUri,
}) {
  let tilesetData = null;
  let textureList = [];
  let atlasSrc = null;
  const tilesetEntry = findEntryByPath(`${parentPath ? `${parentPath}/` : ''}tileset.json`);
  if (!tilesetEntry) return { tilesetData, textureList, atlasSrc };
  const tileset = JSON.parse(await getData(tilesetEntry, true));
  tilesetData = tileset;
  if (tileset.textures) textureList = Object.keys(tileset.textures);
  if (tileset.src && zip) {
    const packagePaths = getZipEntries(zip)
      .filter(e => !e.directory)
      .map(e => getEntryFullPath(e));
    const resolvedPath = resolveAssetPath(tileset.src, packagePaths, {
      fromPath: `${parentPath ? `${parentPath}/` : ''}tileset.json`,
    });
    const imageEntry = resolvedPath ? findEntryByPath(resolvedPath) : null;
    if (imageEntry) {
      const ext = resolvedPath.split('.').pop().toLowerCase();
      const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
      atlasSrc = toDataUri(await getData(imageEntry, false), mime);
    }
  }
  return { tilesetData, textureList, atlasSrc };
}

/**
 * Opens tile editor entry.
 * @param {{ entry: any, zip: JSZip, getData: any, getEntryFullPath: string, [key: string]: any }} options - Options object.
 * @returns {Promise<void>}
 */
export async function openTileEditorEntry({
  entry,
  zip,
  getData,
  getEntryFullPath,
  findEntryByPath,
  toDataUri,
  openTab,
  toolCore,
  buildTilesetSiblings,
  handleOpenSiblingPath,
  TileEditorTool,
}) {
  const tileContent = await getData(entry, true);
  const entryPath = getEntryFullPath(entry);
  let geometryContent = null;
  let textureList = [];
  let tilesetData = null;
  let atlasSrc = null;
  try {
    const idx = entryPath.lastIndexOf('/');
    const parentPath = idx >= 0 ? entryPath.substring(0, idx) : '';
    const geometryEntry = findEntryByPath(`${parentPath ? `${parentPath}/` : ''}geometry.json`);
    if (geometryEntry) geometryContent = await getData(geometryEntry, true);
    const atlasInfo = await loadTilesetAtlasForDir({
      parentPath,
      zip,
      getData,
      getEntryFullPath,
      findEntryByPath,
      toDataUri,
    });
    tilesetData = atlasInfo.tilesetData;
    textureList = atlasInfo.textureList;
    atlasSrc = atlasInfo.atlasSrc;
  } catch (err) {
    console.warn('[TileEditor] Could not load sibling files:', err);
  }

  const siblingLinks = buildTilesetSiblings(entryPath);
  openTab(
    entryPath,
    entry.name,
    <TileEditorTool
      key={entryPath}
      documentPath={entryPath}
      core={toolCore}
      text={tileContent}
      initialProps={{
        geometryContent,
        textureList,
        tilesetData,
        atlasSrc,
        siblingLinks,
        onOpenSibling: handleOpenSiblingPath,
        onRegisterUndoHandler: handler => toolCore?.bus?.registerUndoHandler?.(entryPath, handler),
      }}
    />
  );
}

/**
 * Opens geometry editor entry.
 * @param {{ entry: any, zip: JSZip, getData: any, getEntryFullPath: string, [key: string]: any }} options - Options object.
 * @returns {Promise<void>}
 */
export async function openGeometryEditorEntry({
  entry,
  zip,
  getData,
  getEntryFullPath,
  findEntryByPath,
  toDataUri,
  buildTilesetSiblings,
  handleOpenSiblingPath,
  openTab,
  bus,
  writeFile,
  GeometryEditor3D,
}) {
  const geoContent = await getData(entry, true);
  const geoTabId = getEntryFullPath(entry);
  let tilesetData = null;
  let atlasSrc = null;
  try {
    const idx = geoTabId.lastIndexOf('/');
    const parentPath = idx >= 0 ? geoTabId.substring(0, idx) : '';
    if (findEntryByPath && toDataUri) {
      const atlasInfo = await loadTilesetAtlasForDir({
        parentPath,
        zip,
        getData,
        getEntryFullPath,
        findEntryByPath,
        toDataUri,
      });
      tilesetData = atlasInfo.tilesetData;
      atlasSrc = atlasInfo.atlasSrc;
    }
  } catch (err) {
    console.warn('[GeometryEditor3D] Could not load tileset atlas:', err);
  }
  const siblingLinks = buildTilesetSiblings(geoTabId);
  openTab(
    geoTabId,
    entry.name,
    <GeometryEditor3D
      key={geoTabId}
      documentPath={geoTabId}
      content={geoContent}
      tilesetData={tilesetData}
      atlasSrc={atlasSrc}
      siblingLinks={siblingLinks}
      onOpenSibling={handleOpenSiblingPath}
      onRegisterUndoHandler={handler => bus.registerUndoHandler(geoTabId, handler)}
      onSave={async obj => {
        try {
          const fullPath = getEntryFullPath(entry);
          await writeFile(fullPath, JSON.stringify(obj, null, 2));
          reportSaveOk(fullPath, 'Geometry saved successfully!');
        } catch (err) {
          reportSaveError(geoTabId, err);
        }
      }}
    />
  );
}

/**
 * Opens tileset editor entry.
 * @param {{ entry: any, zip: JSZip, assets: any, getData: any, [key: string]: any }} options - Options object.
 * @returns {Promise<void>}
 */
export async function openTilesetEditorEntry({
  entry,
  zip,
  assets,
  getData,
  getEntryFullPath,
  findEntryByPath,
  toDataUri,
  buildTilesetSiblings,
  handleOpenSiblingPath,
  openTab,
  bus,
  writeFile,
  refreshPackageView,
  TilesetEditor,
}) {
  const content = await getData(entry, true);
  const path = getEntryFullPath(entry);
  let images = assets;
  let tiles = null;
  let geometry = null;
  const textureUsage = {};
  try {
    const parentPath = path.substring(0, path.lastIndexOf('/'));
    const tilesEntry = findEntryByPath(`${parentPath}/tiles.json`);
    const geometryEntry = findEntryByPath(`${parentPath}/geometry.json`);
    if (tilesEntry) tiles = JSON.parse(await getData(tilesEntry, true));
    if (geometryEntry) geometry = JSON.parse(await getData(geometryEntry, true));
    for (const [tileName, tileDef] of Object.entries(tiles || {})) {
      if (!Array.isArray(tileDef)) continue;
      for (let i = 1; i < tileDef.length; i += 3) {
        const tex = tileDef[i];
        if (tex && !(tex in textureUsage)) textureUsage[tex] = tileName;
      }
    }
  } catch (err) {
    console.warn('[TilesetEditor] Could not load tiles/geometry siblings:', err);
  }

  try {
    const source = JSON.parse(content).src;
    const sourceName = String(source || '')
      .split('/')
      .pop();
    const packagePaths = getZipEntries(zip)
      .filter(e => !e.directory)
      .map(e => getEntryFullPath(e));
    const resolvedPath = resolveAssetPath(source, packagePaths, { fromPath: path });
    const imageEntry = resolvedPath ? findEntryByPath(resolvedPath) : null;
    if (imageEntry) {
      const imagePath = getEntryFullPath(imageEntry);
      const extension = imagePath.split('.').pop().toLowerCase();
      const mime = extension === 'jpg' ? 'image/jpeg' : `image/${extension}`;
      const uri = toDataUri(await getData(imageEntry, false), mime);
      images = [
        ...assets.filter(image => image.name !== sourceName),
        { name: sourceName, path: imagePath, uri },
      ];
    }
  } catch (err) {
    console.warn('[TilesetEditor] Could not load tileset sheet preview:', err);
  }

  const siblingLinks = buildTilesetSiblings(path);
  const idx = path.lastIndexOf('/');
  const parentPrefix = idx >= 0 ? `${path.substring(0, idx)}/` : '';
  const tilesSiblingPath = `${parentPrefix}tiles.json`;
  openTab(
    path,
    entry.name,
    <TilesetEditor
      key={path}
      documentPath={path}
      content={content}
      images={images}
      tiles={tiles}
      geometry={geometry}
      textureUsage={textureUsage}
      siblingLinks={siblingLinks}
      onOpenSibling={handleOpenSiblingPath}
      onRegisterUndoHandler={handler => bus.registerUndoHandler(path, handler)}
      onCreateTileForTexture={async (textureName, geometryName = 'FLAT_ALL') => {
        if (!textureName) return null;
        const base = tiles ? { ...tiles } : {};
        let tileName = textureName;
        let idxSuffix = 2;
        while (tileName in base) tileName = `${textureName}_${idxSuffix++}`;
        const nextTiles = { ...base, [tileName]: [geometryName, textureName, 0] };
        tiles = nextTiles;
        await writeFile(tilesSiblingPath, JSON.stringify(nextTiles, null, 2));
        refreshPackageView();
        reportSaveOk(tilesSiblingPath, `Created tile "${tileName}" in tiles.json.`);
        return nextTiles;
      }}
      onRenameTexture={async (from, clean) => {
        if (!tiles || !from || !clean) return;
        let changed = false;
        const nextTiles = {};
        for (const [tileName, tileDef] of Object.entries(tiles)) {
          if (!Array.isArray(tileDef)) {
            nextTiles[tileName] = tileDef;
            continue;
          }
          const updatedDef = [...tileDef];
          for (let i = 1; i < updatedDef.length; i += 3) {
            if (updatedDef[i] === from) {
              updatedDef[i] = clean;
              changed = true;
            }
          }
          nextTiles[tileName] = updatedDef;
        }
        if (changed && findEntryByPath(tilesSiblingPath)) {
          tiles = nextTiles;
          await writeFile(tilesSiblingPath, JSON.stringify(nextTiles, null, 2));
          refreshPackageView();
        }
      }}
      onSave={async next => {
        try {
          await writeFile(path, JSON.stringify(next, null, 2));
          refreshPackageView();
          reportSaveOk(path, 'Tileset saved successfully.');
        } catch (err) {
          reportSaveError(path, err);
        }
      }}
    />
  );
}
