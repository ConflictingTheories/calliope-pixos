import { getZipEntries } from '../zipHelpers.js';
import { reportSaveOk } from '../saveStatus.js';
import { openTilesetStudioEntry } from './tilesetOpeners.jsx';

const TILESET_TOOL_SUBTAB = {
  'tileset-editor': 'atlas',
  'tile-editor': 'tiles',
  'geometry-editor': 'geometry',
  'tileset-studio': 'atlas',
};

/**
 * Resolves the active tileset folder so the unified Tileset Studio
 * always operates on the same coherent tileset context.
 * @param {{ activeTabId: string, activeMapData: any, zip: JSZip, getEntryFullPath: Function }} options - Options object.
 * @returns {string}
 */
export function resolveActiveTilesetDir({ activeTabId, activeMapData, zip, getEntryFullPath }) {
  if (typeof activeTabId === 'string') {
    if (activeTabId.startsWith('tileset-studio::')) {
      const dir = activeTabId.slice('tileset-studio::'.length).replace(/\/+$/, '');
      return dir ? `${dir}/` : '';
    }
    const tabMatch = activeTabId.match(/^(.+\/)?(tileset|tiles|geometry)\.json$/i);
    if (tabMatch) {
      const idx = activeTabId.lastIndexOf('/');
      return idx >= 0 ? `${activeTabId.slice(0, idx + 1)}` : '';
    }
    const dirMatch = activeTabId.match(/^(tilesets\/[^/]+\/)/i);
    if (dirMatch) return dirMatch[1];
  }

  const allPaths = zip
    ? getZipEntries(zip)
        .filter(e => !e.directory)
        .map(e => getEntryFullPath(e) || e.name)
    : [];

  if (activeMapData?.tileset) {
    const raw = String(activeMapData.tileset).replace(/^\/+|\/+$/g, '');
    const candidateDirs = [
      raw.endsWith('.json') ? raw.slice(0, raw.lastIndexOf('/') + 1) : `${raw}/`,
      `tilesets/${raw}/`,
    ];
    for (const dir of candidateDirs) {
      if (
        allPaths.some(
          p => p === `${dir}tileset.json` || p === `${dir}tiles.json` || p === `${dir}geometry.json`
        )
      ) {
        return dir;
      }
    }
  }

  const firstTilesetFile = allPaths
    .filter(p => /(?:^|\/)(?:tileset|tiles|geometry)\.json$/i.test(p))
    .sort()[0];
  if (firstTilesetFile) {
    const idx = firstTilesetFile.lastIndexOf('/');
    return idx >= 0 ? `${firstTilesetFile.slice(0, idx + 1)}` : '';
  }

  return 'tilesets/default/';
}

/**
 * Opens the consolidated Tileset Studio tab for the active tileset folder
 * (never spawning separate Atlas / Tile / Geometry tabs).
 * @param {{ toolId: string, activeTabId: string, activeMapData: any, zip: JSZip, [key: string]: any }} options - Options object.
 * @returns {Promise<void>}
 */
export async function openTilesetWorkspaceTool({
  toolId,
  activeTabId,
  activeMapData,
  zip,
  findEntryByPath,
  getEntryFullPath,
  getData,
  toDataUri,
  openFileRef,
  tabsRef,
  setActiveTabId,
  openTab,
  bus,
  writeFile,
  refreshPackageView,
  TilesetStudio,
  modals,
  toast,
  skipCreatePrompt = false,
}) {
  const dir = resolveActiveTilesetDir({ activeTabId, activeMapData, zip, getEntryFullPath });
  const cleanDir = dir.replace(/\/+$/, '');
  const studioTabId = `tileset-studio::${cleanDir}`;
  const targetSubTab = TILESET_TOOL_SUBTAB[toolId] || 'atlas';

  const existingTab = tabsRef.current.find(
    t => t.id.toLowerCase() === studioTabId.toLowerCase() || t.id === toolId
  );
  if (existingTab) {
    setActiveTabId(existingTab.id);
    document.dispatchEvent(
      new CustomEvent('px:tileset-studio-tab', { detail: { dirPath: cleanDir, tab: targetSubTab } })
    );
    return;
  }

  if (zip) {
    const anchorEntry =
      findEntryByPath(`${dir}tileset.json`) ||
      findEntryByPath(`${dir}tiles.json`) ||
      findEntryByPath(`${dir}geometry.json`) ||
      getZipEntries(zip)
        .filter(e => !e.directory)
        .find(e => /(?:^|\/)tileset\.json$/i.test(getEntryFullPath(e) || e.name));

    if (anchorEntry) {
      if (TilesetStudio && getData) {
        await openTilesetStudioEntry({
          entry: anchorEntry,
          initialTab: targetSubTab,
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
        });
        return;
      }
      if (openFileRef?.current) {
        openFileRef.current(anchorEntry);
        return;
      }
    }

    if (!skipCreatePrompt) {
      modals?.setNewFileInitialTemplate?.('tileset');
      modals?.setNewFileDialogOpen?.(true);
      toast?.info?.('No tileset found yet — create one to edit its Atlas, Tiles & 3D Blocks.');
    }
    return;
  }

  toast?.info?.('Open or create a package first to edit tilesets.');
}

/**
 * Opens avatar viewer workspace tab.
 * @param {{ zip: JSZip, getData: any, getEntryFullPath: string, manifestData: any, [key: string]: any }} options - Options object.
 * @returns {Promise<void>}
 */
export async function openAvatarViewerWorkspaceTab({
  zip,
  getData,
  getEntryFullPath,
  manifestData,
  openTab,
  doCloseTab,
  writeFile,
  refreshPackageView,
  openFileRef,
  findEntryByPath,
  handleRailToolSelectRef,
  modals,
  AvatarArchiveViewer,
}) {
  let initialBytes = null;
  let initialFileName = '';
  if (zip) {
    const pxaEntry = getZipEntries(zip)
      .filter(e => !e.directory)
      .find(e => (e.name || '').toLowerCase().endsWith('.pxa'));
    if (pxaEntry && getData) {
      try {
        const raw = await getData(pxaEntry, false);
        if (raw) {
          initialBytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
          initialFileName = pxaEntry.name || getEntryFullPath(pxaEntry);
        }
      } catch {
        /* viewer will prompt to drop/pick a .pxa file */
      }
    }
  }

  openTab(
    'avatar-viewer',
    '.pxa Avatar Viewer',
    <AvatarArchiveViewer
      key={`avatar-viewer-${initialFileName || 'empty'}`}
      embedded
      projectManifest={manifestData}
      initialBytes={initialBytes}
      initialFileName={initialFileName}
      onOpenSaveBindings={async () => {
        if (zip) {
          let entry = findEntryByPath('data/state-schema.json');
          if (!entry) {
            await writeFile('data/state-schema.json', '[]');
            refreshPackageView();
            entry = findEntryByPath('data/state-schema.json');
          }
          if (entry) openFileRef.current?.(entry);
        } else {
          handleRailToolSelectRef.current?.('game-database-editor');
        }
      }}
      onOpenByocSettings={() => {
        modals?.setProjectSettingsSection?.('byoc');
        modals?.setProjectSettingsOpen?.(true);
      }}
      onClose={() => doCloseTab('avatar-viewer')}
    />,
    'tool'
  );
}

/**
 * Opens model preview empty tab.
 * @param {{ openTab: any, modals: any, handleRailToolSelectRef: any, ModelPreview: any }} options - Options object.
 */
export function openModelPreviewEmptyTab({
  openTab,
  modals,
  handleRailToolSelectRef,
  ModelPreview,
}) {
  openTab(
    'model-preview',
    '3D Models',
    <ModelPreview
      key="model-preview-empty"
      content={null}
      onImportModel={() => {
        modals?.setAssetImportInitialFormat?.('gltf');
        modals?.setAssetImportOpen?.(true);
      }}
      onOpenBaker={() => handleRailToolSelectRef.current?.('sprite-baker')}
    />,
    'tool'
  );
}

/**
 * Opens overview tab entry.
 * @param {{ zip: JSZip, activeMapPath: string, activeMapData: any, findEntryByPath: string, [key: string]: any }} options - Options object.
 */
export function openOverviewTabEntry({
  zip,
  activeMapPath,
  activeMapData,
  findEntryByPath,
  getData,
  writeFile,
  setActiveMapData,
  refreshPackageView,
  openFile,
  openTab,
  modals,
  playtest,
  exportPipeline,
  handleRailToolSelectRef,
  toast,
  ProjectOverview,
}) {
  openTab(
    'world-overview',
    'World Overview',
    <ProjectOverview
      key="world-overview"
      zip={zip}
      onOpenMap={entryOrPath => {
        if (typeof entryOrPath === 'string') {
          const entry = findEntryByPath(entryOrPath);
          if (entry) openFile(entry);
        } else if (entryOrPath) {
          openFile(entryOrPath);
        }
      }}
      onInspectPortal={(mapPath, portalId) => {
        const entry = findEntryByPath(mapPath);
        if (entry) {
          openFile(entry);
          setTimeout(() => {
            document.dispatchEvent(
              new CustomEvent('px:map-mode', { detail: { mode: 'portals', portalId } })
            );
          }, 80);
        }
      }}
      onOpenTriggerDrawer={() => modals.setTriggerDrawerOpen(true)}
      onOpenSettings={() => modals.setProjectSettingsOpen(true)}
      onOpenHudStudio={() => handleRailToolSelectRef.current?.('hud-editor')}
      onTestScene={mapId => {
        playtest.setActiveSceneMapId(mapId);
        playtest.setActiveSceneModeId(null);
        playtest.setSceneTestScope('scene');
        playtest.setSceneTestOpen(true);
      }}
      onExport={() => void exportPipeline.openCartridgeExport()}
      onAddAsset={() => modals.setNewFileDialogOpen(true)}
      onCreatePortalLink={async ({ sourceMapId, targetMapId, portalId }) => {
        const mapPath = `maps/${sourceMapId}/map.json`;
        const entry = findEntryByPath(mapPath);
        if (!entry) {
          toast.error(`Source map not found: ${sourceMapId}`);
          return;
        }
        const raw = await getData(entry, true);
        const mapObj = JSON.parse(raw || '{}');
        const nextSprites = [
          ...(mapObj.sprites || []),
          {
            id: portalId,
            type: 'furniture/portal',
            pos: [1, 1, 0],
            zones: [targetMapId],
            facing: 'Down',
          },
        ];
        const updated = { ...mapObj, sprites: nextSprites };
        await writeFile(mapPath, JSON.stringify(updated, null, 2));
        if (activeMapPath === mapPath) setActiveMapData(updated);
        refreshPackageView();
        toast.success(`Linked ${sourceMapId} -> ${targetMapId} via ${portalId}`);
      }}
    />,
    'tool'
  );
}

/**
 * Opens menu workspace tab.
 * @param {{ tabsRef: any, setActiveTabId: string, zip: JSZip, findEntryByPath: string, [key: string]: any }} options - Options object.
 */
export function openMenuWorkspaceTab({
  tabsRef,
  setActiveTabId,
  zip,
  findEntryByPath,
  openFileRef,
  activeMapPath,
  activeMapData,
  setActiveMapData,
  writeFileRef,
  refreshPackageViewRef,
  manifestData,
  handleSaveManifest,
  handleRailToolSelectRef,
  openTab,
  toolCore,
  MenuEditorTool,
}) {
  const existingMenuTab = tabsRef.current.find(
    t => t.id === 'menus.json' || t.id === 'menu.json' || t.id.endsWith('/menus.json')
  );
  if (existingMenuTab) {
    setActiveTabId(existingMenuTab.id);
    return;
  }
  const menusEntry = zip ? findEntryByPath('menus.json') || findEntryByPath('menu.json') : null;
  if (menusEntry && openFileRef.current) {
    openFileRef.current(menusEntry);
    return;
  }
  if (activeMapPath && activeMapData?.menu) {
    const zoneMenuText = JSON.stringify(activeMapData.menu, null, 2);
    const zoneMenuTabId = `${activeMapPath}#menu`;
    openTab(
      zoneMenuTabId,
      'Zone Menu',
      <MenuEditorTool
        key={zoneMenuTabId}
        documentPath={zoneMenuTabId}
        core={toolCore}
        text={zoneMenuText}
        initialProps={{
          theme: manifestData?.theme || null,
          onSave: async nextMenu => {
            const nextMap = { ...(activeMapData || {}), menu: nextMenu };
            await writeFileRef.current?.(activeMapPath, JSON.stringify(nextMap, null, 2));
            setActiveMapData?.(nextMap);
            refreshPackageViewRef.current?.();
            reportSaveOk(zoneMenuTabId, 'Saved zone menu');
          },
          onSaveTheme: nextTheme =>
            handleSaveManifest({ ...(manifestData || {}), theme: nextTheme }),
          onOpenHudStudio: () => handleRailToolSelectRef.current?.('hud-editor'),
        }}
      />
    );
    return;
  }
  const defaultMenus = JSON.stringify(
    {
      menus: {
        main: {
          title: 'Main Menu',
          items: [{ id: 'start', label: 'Start Game', action: 'close_menu' }],
        },
      },
    },
    null,
    2
  );
  openTab(
    'menus.json',
    'menus.json',
    <MenuEditorTool
      key="menus.json"
      documentPath="menus.json"
      core={toolCore}
      text={defaultMenus}
      initialProps={{
        theme: manifestData?.theme || null,
        onSaveTheme: nextTheme => handleSaveManifest({ ...(manifestData || {}), theme: nextTheme }),
        onOpenHudStudio: () => handleRailToolSelectRef.current?.('hud-editor'),
      }}
    />
  );
}
