import { reportSaveOk, reportSaveError } from '../saveStatus.js';
import { loadLiveSceneBundle } from '../../tools/cutscene-tool/liveSceneLoader.js';

/**
 * Creates cutscene asset loader.
 * @param {{ zip: JSZip, getData: any, toDataUri: any }} options - Options object.
 * @returns {Function}
 */
export function createCutsceneAssetLoader({ zip, getData, toDataUri }) {
  return async path => {
    try {
      const cleanPath = path.replace(/^data:/, '').replace(/^assets\//, '');
      const findAsset = (node, targetName, allowBasename = true) => {
        const normTarget = String(targetName || '').replace(/^\/+/, '');
        const matches = [];
        const walk = (cur, curPath = '') => {
          if (!cur?.children) return;
          for (const child of cur.children) {
            const fullPath = curPath ? `${curPath}/${child.name}` : child.name;
            if (!child.directory) {
              if (fullPath === normTarget) {
                matches.unshift(child);
              } else if (
                allowBasename &&
                (child.name === normTarget || fullPath.endsWith(`/${normTarget}`))
              ) {
                matches.push(child);
              }
            } else {
              walk(child, fullPath);
            }
          }
        };
        walk(node);
        return matches[0] || null;
      };

      let assetEntry = findAsset(zip, cleanPath);
      if (!assetEntry) {
        if (
          cleanPath.startsWith('characters/') ||
          cleanPath.startsWith('npc/') ||
          cleanPath.startsWith('sprites/')
        ) {
          const trialPaths = [
            cleanPath.startsWith('sprites/') ? `${cleanPath}.png` : `sprites/${cleanPath}.png`,
            cleanPath.startsWith('sprites/') ? `${cleanPath}.gif` : `sprites/${cleanPath}.gif`,
            cleanPath.startsWith('sprites/') ? cleanPath : `sprites/${cleanPath}`,
            `${cleanPath}.png`,
            `${cleanPath}.gif`,
            cleanPath.startsWith('sprites/') ? `${cleanPath}.json` : `sprites/${cleanPath}.json`,
            `${cleanPath}.json`,
          ];
          for (const trial of trialPaths) {
            assetEntry = findAsset(zip, trial);
            if (assetEntry) break;
          }
        }
        if (!assetEntry && cleanPath.startsWith('textures/')) {
          for (const trial of [
            cleanPath,
            `${cleanPath}.png`,
            `${cleanPath}.gif`,
            `${cleanPath}.jpg`,
            `${cleanPath}.jpeg`,
          ]) {
            assetEntry = findAsset(zip, trial);
            if (assetEntry) break;
          }
        }
        if (!assetEntry && cleanPath.match(/\.mp3$|\.wav$|\.ogg$/)) {
          assetEntry = findAsset(zip, `audio/${cleanPath.replace(/^audio\//, '')}`);
        }
        if (!assetEntry && cleanPath.match(/_portrait$/)) {
          for (const trial of [
            `textures/${cleanPath}.gif`,
            `textures/${cleanPath}.png`,
            `${cleanPath}.gif`,
            `${cleanPath}.png`,
          ]) {
            assetEntry = findAsset(zip, trial);
            if (assetEntry) break;
          }
        }
        if (!assetEntry && cleanPath.match(/\.\w+$/)) {
          assetEntry = findAsset(zip, cleanPath.split('/').pop());
        }
      }

      if (!assetEntry) return null;
      const data = await getData(assetEntry, false);
      const ext = assetEntry.name.split('.').pop().toLowerCase();
      const mimeMap = {
        png: 'image/png',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        gif: 'image/gif',
        webp: 'image/webp',
        svg: 'image/svg+xml',
        mp3: 'audio/mpeg',
        wav: 'audio/wav',
        ogg: 'audio/ogg',
        json: 'application/json',
        pxfx: 'text/plain',
      };
      return toDataUri(data, mimeMap[ext] || 'application/octet-stream');
    } catch (err) {
      console.error(`Failed to load asset ${path}:`, err);
      return null;
    }
  };
}

/**
 * Opens cutscene tool entry.
 * @param {{ entry: any, zip: JSZip, assets: any, packageFiles?: Array, [key: string]: any }} options - Options object.
 * @returns {Promise<void>}
 */
export async function openCutsceneToolEntry({
  entry,
  zip,
  assets,
  packageFiles = [],
  activeMapData,
  activeMapPath,
  getData,
  getEntryFullPath,
  toDataUri,
  openTab,
  writeFile,
  onOpenAsset,
  bus,
  CutsceneTool,
}) {
  const cutsceneContent = await getData(entry, true);
  const fileExtension = entry.name.match(/\.\w+$/)?.[0] || '.pxc';
  const assetLoader = createCutsceneAssetLoader({ zip, getData, toDataUri });
  const liveScene =
    (await loadLiveSceneBundle(zip, activeMapPath, getData, toDataUri)) || activeMapData || null;
  const loadMapById = mapId => loadLiveSceneBundle(zip, mapId, getData, toDataUri);

  const cutsceneTabId = getEntryFullPath(entry);
  openTab(
    cutsceneTabId,
    entry.name,
    <CutsceneTool
      key={cutsceneTabId}
      documentPath={cutsceneTabId}
      content={cutsceneContent}
      fileExtension={fileExtension}
      assetLoader={assetLoader}
      liveMapData={liveScene}
      liveMapName={liveScene?.name || liveScene?.id || activeMapPath}
      onSelectLiveMap={loadMapById}
      packageFiles={packageFiles}
      onOpenAsset={onOpenAsset}
      onRegisterUndoHandler={handler => bus?.registerUndoHandler?.(cutsceneTabId, handler)}
      onSave={async data => {
        try {
          const fullPath = getEntryFullPath(entry);
          const saveData =
            typeof data === 'string' ? data : JSON.stringify({ events: data }, null, 2);
          await writeFile(fullPath, saveData);
          reportSaveOk(fullPath, 'Cutscene saved successfully!');
        } catch (err) {
          reportSaveError(cutsceneTabId, err);
        }
      }}
      assets={assets}
    />
  );
}

/**
 * Saves VFX payload.
 * @param {{ vfxData: any, currentPath?: string, findEntryByPath: string, writeFile: any, [key: string]: any }} options - Options object.
 * @returns {Promise<string>}
 */
export async function saveVfxPayload({
  vfxData,
  currentPath = null,
  findEntryByPath,
  writeFile,
  refreshPackageView,
  openFile,
}) {
  const { newPath, ...cleanVfx } = vfxData || {};
  const slug =
    String(cleanVfx?.id || cleanVfx?.name || 'skill')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'skill';
  let targetPath =
    typeof newPath === 'string' && newPath.trim()
      ? newPath.trim()
      : currentPath || `vfx/${slug}.vfx.json`;
  const isNewTarget = !currentPath || targetPath !== currentPath;
  if (isNewTarget && findEntryByPath?.(targetPath)) {
    const base = targetPath.replace(/\.vfx\.json$/i, '');
    let n = 2;
    while (findEntryByPath(`${base}_${n}.vfx.json`)) n += 1;
    targetPath = `${base}_${n}.vfx.json`;
  }
  await writeFile?.(targetPath, JSON.stringify(cleanVfx, null, 2));
  refreshPackageView?.();
  reportSaveOk(targetPath, `Saved ${targetPath}`);
  if (targetPath !== currentPath && openFile) {
    const createdEntry = findEntryByPath?.(targetPath);
    if (createdEntry) openFile(createdEntry);
  }
  return targetPath;
}

/**
 * Saves new cutscene.
 * @param {{ data: any, findEntryByPath: string, writeFile: any, refreshPackageView: any, openFile: any }} options - Options object.
 * @returns {Promise<string>}
 */
export async function saveNewCutscene({
  data,
  findEntryByPath,
  writeFile,
  refreshPackageView,
  openFile,
}) {
  let targetPath = 'cutscenes/new_scene.pxc';
  if (findEntryByPath?.(targetPath)) {
    let n = 2;
    while (findEntryByPath(`cutscenes/new_scene_${n}.pxc`)) n += 1;
    targetPath = `cutscenes/new_scene_${n}.pxc`;
  }
  const saveData = typeof data === 'string' ? data : JSON.stringify({ events: data }, null, 2);
  await writeFile?.(targetPath, saveData);
  refreshPackageView?.();
  reportSaveOk(targetPath, `Saved ${targetPath}`);
  const createdEntry = findEntryByPath?.(targetPath);
  if (createdEntry && openFile) openFile(createdEntry);
  return targetPath;
}
