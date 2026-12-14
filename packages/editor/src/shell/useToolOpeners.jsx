import React, { useCallback, useEffect, useRef } from 'react';
import { getTool, resolveToolForFile, SCRIPT_EDITOR_EXTENSIONS } from './toolRegistry.js';
import {
  getPerspectiveForTool,
  getDefaultToolForPerspective,
  getWorkspaceById,
  getWorkspaceForTool,
} from './perspectives.js';
import { reportSaveOk } from './saveStatus.js';
import { resolveMonacoLanguage } from '../shared/monaco-languages.js';
import { SIDECARS } from './useAssetCatalog.js';
import { getZipEntries } from './zipHelpers.js';
import { openModelPreviewEntry } from './openers/modelPreviewOpener.jsx';
import {
  openScriptEditorEntry,
  openImagePreviewEntry,
  openAudioPreviewEntry,
  openSpriteBakerEntry,
  openSpriteEditorEntry,
  openAIGeneratorEntry,
} from './openers/mediaOpeners.jsx';
import { openMapEditorEntry } from './openers/mapOpener.jsx';
import {
  buildTilesetSiblingsForPath,
  openTileEditorEntry,
  openGeometryEditorEntry,
  openTilesetEditorEntry,
} from './openers/tilesetOpeners.jsx';
import { openCutsceneToolEntry } from './openers/cutsceneOpener.jsx';
import {
  openTilesetWorkspaceTool,
  openAvatarViewerWorkspaceTab,
  openModelPreviewEmptyTab,
  openOverviewTabEntry,
} from './openers/workspaceOpeners.jsx';
import SkyboxEditor from '../components/SkyboxEditor.jsx';

const AudioPreview = getTool('audio-preview').component;
const AvatarArchiveViewer = getTool('avatar-viewer').component;
const ModelPreview = getTool('model-preview').component;
const SpriteBaker = getTool('sprite-baker').component;
const UnifiedMapEditor = getTool('map-editor').component;
const CutsceneTool = getTool('cutscene-tool').component;
const GeometryEditor3D = getTool('geometry-editor').component;
const AIGenerator = getTool('ai-generator')?.component || null;
const MenuEditorTool = getTool('menu-editor').component;
const HudEditorTool = getTool('hud-editor').component;
const RPGDatabaseEditor = getTool('rpg-database-editor').component;
const CharacterBuilder = getTool('character-builder').component;
const VFXSkillEditor = getTool('vfx-skill-editor').component;
const ProjectOverview = getTool('world-overview').component;
const TilesetEditor = getTool('tileset-editor').component;
const ModeEditor = getTool('mode-editor').component;
const ShaderEditor = getTool('shader-editor').component;
const NetworkEditor = getTool('network-editor').component;
const UpdateTracker = getTool('update-tracker').component;
const ImagePreviewTool = React.lazy(() => import('../image-preview/ImagePreviewTool.jsx'));
const SpriteEditorTool = React.lazy(() => import('../sprite-editor/SpriteEditorTool.jsx'));
const TileEditorTool = React.lazy(() => import('../tile-editor/TileEditorTool.jsx'));
const ScriptEditorTool = React.lazy(() => import('../script-editor/ScriptEditorTool.jsx'));

/**
 * Coordinates opening package files, rendering tool tabs, rail tool selection,
 * cross-asset linking, and asset deletion (ED-01).
 */
export function useToolOpeners({
  lifecycle,
  workspace,
  modals,
  playtest,
  exportPipeline,
  pendingMapModeRef,
  openFileRef,
  toast,
  confirm,
}) {
  const {
    zip,
    setZip,
    refreshPackageView,
    refreshPackageViewRef,
    manifestData,
    manifestDataRef,
    updateLog,
    setUpdateLog,
    assets,
    activeMapData,
    setActiveMapData,
    activeMapPath,
    setActiveMapPath,
    toolCore,
    getData,
    toDataUri,
    writeFile,
    writeFileRef,
    getEntryFullPath,
    findEntryByPath,
    readPackageText,
    buildAssetList,
    buildAssetListRef,
    assetCatalog,
    catalogWithSync,
    flushDirtySavesRef,
    handleSaveManifest,
    handleSaveManifestRef,
    handleSaveMode,
    handleDeleteMode,
    handleSaveShader,
    handleDeleteShader,
    readMapSkybox,
    handleApplySkybox,
    handleImportBakedSprite,
    handleImportBakedLayerSet,
  } = lifecycle;

  const {
    setTabs,
    activeTabId,
    setActiveTabId,
    tabsRef,
    previewUrlsRef,
    activeTool,
    setActiveTool,
    setPerspective,
    recordRecentAsset,
    openTab,
    doCloseTab,
  } = workspace;

  const bus = toolCore.bus;
  const handleAssetSelectRef = useRef(null);
  const handleRailToolSelectRef = useRef(null);
  const lastToolByWorkspaceRef = useRef({});
  useEffect(() => {
    const ws = getWorkspaceForTool(activeTool);
    if (ws) lastToolByWorkspaceRef.current[ws.id] = activeTool;
  }, [activeTool]);

  const renderScriptEditor = useCallback(
    (entry, lang, initialLine = null) =>
      openScriptEditorEntry({
        entry,
        lang,
        initialLine,
        getData,
        getEntryFullPath,
        openTab,
        toolCore,
        ScriptEditorTool,
        handleAssetSelectRef,
        handleRailToolSelectRef,
      }),
    [getData, getEntryFullPath, toolCore, openTab]
  );

  const renderImagePreview = useCallback(
    entry =>
      openImagePreviewEntry({
        entry,
        getData,
        getEntryFullPath,
        openTab,
        toolCore,
        ImagePreviewTool,
      }),
    [getData, getEntryFullPath, openTab, toolCore]
  );

  const renderAudioPreview = useCallback(
    entry =>
      openAudioPreviewEntry({
        entry,
        getData,
        getEntryFullPath,
        openTab,
        previewUrlsRef,
        AudioPreview,
      }),
    [getData, getEntryFullPath, openTab, previewUrlsRef]
  );

  const renderSpriteBaker = useCallback(
    (initialModel = null) =>
      openSpriteBakerEntry({
        initialModel,
        openTab,
        zip,
        SpriteBaker,
        handleImportBakedSprite,
        handleImportBakedLayerSet,
      }),
    [openTab, zip, handleImportBakedSprite, handleImportBakedLayerSet]
  );
  const renderSpriteBakerRef = useRef(renderSpriteBaker);
  renderSpriteBakerRef.current = renderSpriteBaker;

  const renderModelPreview = useCallback(
    entry =>
      openModelPreviewEntry({
        entry,
        zip,
        getData,
        getEntryFullPath,
        toDataUri,
        openTab,
        ModelPreview,
        onBakeToSprite: model => renderSpriteBakerRef.current?.(model),
      }),
    [getData, getEntryFullPath, openTab, toDataUri, zip]
  );

  const renderMapEditor = useCallback(
    entry =>
      openMapEditorEntry({
        entry,
        zip,
        getData,
        getEntryFullPath,
        toDataUri,
        findEntryByPath,
        openFileRef,
        writeFile,
        refreshPackageView,
        manifestData,
        modals,
        playtest,
        flushDirtySavesRef,
        setActiveMapData,
        setActiveMapPath,
        openTab,
        bus,
        toast,
        UnifiedMapEditor,
      }),
    [
      bus,
      findEntryByPath,
      flushDirtySavesRef,
      getData,
      getEntryFullPath,
      manifestData,
      modals,
      openFileRef,
      openTab,
      playtest,
      refreshPackageView,
      setActiveMapData,
      setActiveMapPath,
      toDataUri,
      toast,
      writeFile,
      zip,
    ]
  );

  const buildTilesetSiblings = useCallback(
    filePath => buildTilesetSiblingsForPath(filePath, findEntryByPath),
    [findEntryByPath]
  );

  const handleOpenSiblingPath = useCallback(
    targetPath => {
      const entry = findEntryByPath(targetPath);
      if (entry && openFileRef.current) openFileRef.current(entry);
    },
    [findEntryByPath, openFileRef]
  );

  const renderTileEditor = useCallback(
    entry =>
      openTileEditorEntry({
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
      }),
    [
      buildTilesetSiblings,
      findEntryByPath,
      getData,
      getEntryFullPath,
      handleOpenSiblingPath,
      openTab,
      toDataUri,
      toolCore,
      zip,
    ]
  );

  const renderGeometryEditor = useCallback(
    entry =>
      openGeometryEditorEntry({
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
      }),
    [
      buildTilesetSiblings,
      bus,
      findEntryByPath,
      getData,
      getEntryFullPath,
      handleOpenSiblingPath,
      openTab,
      toDataUri,
      writeFile,
      zip,
    ]
  );

  const renderTilesetEditor = useCallback(
    entry =>
      openTilesetEditorEntry({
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
      }),
    [
      assets,
      buildTilesetSiblings,
      bus,
      findEntryByPath,
      getData,
      getEntryFullPath,
      handleOpenSiblingPath,
      openTab,
      refreshPackageView,
      toDataUri,
      writeFile,
      zip,
    ]
  );

  const renderSpriteEditor = useCallback(
    entry =>
      openSpriteEditorEntry({
        entry,
        zip,
        getData,
        getEntryFullPath,
        findEntryByPath,
        toDataUri,
        openTab,
        toolCore,
        SpriteEditorTool,
      }),
    [findEntryByPath, getData, getEntryFullPath, openTab, toDataUri, toolCore, zip]
  );

  const renderCutsceneTool = useCallback(
    entry =>
      openCutsceneToolEntry({
        entry,
        zip,
        assets,
        packageFiles: Array.from(assetCatalog.byPath.keys()),
        activeMapData,
        activeMapPath,
        getData,
        getEntryFullPath,
        toDataUri,
        openTab,
        writeFile,
        onOpenAsset: targetPath => handleAssetSelectRef.current?.(targetPath),
        bus,
        CutsceneTool,
      }),
    [
      activeMapData,
      activeMapPath,
      assetCatalog.byPath,
      assets,
      bus,
      getData,
      getEntryFullPath,
      openTab,
      toDataUri,
      writeFile,
      zip,
    ]
  );

  const renderAIGenerator = useCallback(
    () =>
      openAIGeneratorEntry({
        AIGenerator,
        toast,
        activeTabId,
        toolCore,
        openTab,
        writeFile,
        refreshPackageView,
        buildAssetList,
        zip,
      }),
    [activeTabId, buildAssetList, openTab, refreshPackageView, toast, toolCore, writeFile, zip]
  );

  const resolveSidecarParent = useCallback(
    entry => {
      if (!entry || entry.directory) return null;
      const path = getEntryFullPath(entry);
      if (!path) return null;
      const base = path.split('/').pop().toLowerCase();
      if (!SIDECARS.has(base)) return null;
      const dir = path.slice(0, path.lastIndexOf('/') + 1);
      for (const parent of ['map.json', 'tileset.json']) {
        const candidate = findEntryByPath(`${dir}${parent}`);
        if (candidate) return candidate;
      }
      return null;
    },
    [findEntryByPath, getEntryFullPath]
  );

  const openFile = useCallback(
    async (entry, { openRaw = false, lineNumber = null } = {}) => {
      if (!entry) return;
      if (!openRaw) {
        const parentEntry = resolveSidecarParent(entry);
        if (parentEntry) entry = parentEntry;
      }
      if (!entry.directory) recordRecentAsset(getEntryFullPath(entry));
      if (!entry.directory) {
        const existingId = getEntryFullPath(entry);
        if (tabsRef.current.some(t => t.id === existingId) && !lineNumber) {
          setActiveTabId(existingId);
          return;
        }
      }

      if (entry.directory) {
        const isMapDir = entry.name.includes('/maps/') || entry.name.endsWith('/maps');
        if (isMapDir && zip) {
          try {
            const allEntries = getZipEntries(zip);
            const mapJsonPath = entry.name.endsWith('/')
              ? `${entry.name}map.json`
              : `${entry.name}/map.json`;
            const mapJsonEntry = allEntries.find(
              e => (getEntryFullPath(e) || e.name) === mapJsonPath
            );
            if (mapJsonEntry) {
              renderMapEditor(mapJsonEntry);
              return;
            }
            toast.warning('No map.json found in this directory', { title: 'Nothing to open' });
            return;
          } catch (err) {
            console.error('[App] Failed to auto-load map from directory:', err);
          }
        }
        toast.info('Directory selected. Choose a file to open it.');
        return;
      }

      const name = entry.name.toLowerCase();
      if (openRaw) {
        renderScriptEditor(entry, resolveMonacoLanguage(name), lineNumber);
        return;
      }
      if (name.endsWith('.pxc')) {
        renderCutsceneTool(entry);
        return;
      }
      if (name.endsWith('.pxa')) {
        const rawBytes = await getData(entry, false);
        if (rawBytes) {
          modals.setAvatarViewerData({
            bytes: rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes),
            fileName: entry.name,
          });
          modals.setAvatarViewerOpen(true);
        }
        return;
      }
      if (['.pxsl', '.glsl', '.vert', '.frag'].some(ext => name.endsWith(ext))) {
        const shaderPath = getEntryFullPath(entry);
        modals.setSelectedShader?.(shaderPath);
        handleRailToolSelectRef.current?.('shader-editor', { shader: shaderPath });
        return;
      }
      if (SCRIPT_EDITOR_EXTENSIONS.some(ext => name.endsWith(ext))) {
        renderScriptEditor(entry, resolveMonacoLanguage(name), lineNumber);
        return;
      }
      if (name.endsWith('.json')) {
        if (name.endsWith('.vfx.json')) {
          const fullPath = getEntryFullPath(entry) || name;
          const text = await getData(entry, true);
          let parsedVfx = {};
          try {
            parsedVfx = JSON.parse(text || '{}');
          } catch {
            /* ignore */
          }
          let companionPxcText = '';
          if (
            (!Array.isArray(parsedVfx.tracks) || parsedVfx.tracks.length === 0) &&
            parsedVfx.cutawayScript
          ) {
            const pxcEntry = findEntryByPath(parsedVfx.cutawayScript);
            if (pxcEntry) companionPxcText = (await getData(pxcEntry, true)) || '';
          }
          openTab(
            fullPath,
            entry.name,
            <VFXSkillEditor
              key={fullPath}
              documentPath={fullPath}
              initialSkillName={
                parsedVfx.name || parsedVfx.id || entry.name.replace(/\.vfx\.json$/i, '')
              }
              initialTracks={parsedVfx.tracks || null}
              initialPxcContent={companionPxcText}
              initialMetadata={parsedVfx}
              packageFiles={Array.from(assetCatalog.byPath.keys())}
              usedBy={catalogWithSync?.byPath?.get(fullPath)?.referencedBy || []}
              onOpenAsset={targetPath => handleAssetSelectRef.current?.(targetPath)}
              onSelectVfxFile={targetPath => handleAssetSelectRef.current?.(targetPath)}
              onRegisterUndoHandler={handler => bus.registerUndoHandler(fullPath, handler)}
              onSave={async vfxData => {
                await writeFileRef.current?.(fullPath, JSON.stringify(vfxData, null, 2));
                refreshPackageViewRef.current?.();
                reportSaveOk(fullPath, `Saved ${entry.name}`);
              }}
              onExportPxc={async pxcSource => {
                const pxcPath = fullPath.replace(/\.vfx\.json$/i, '.pxc');
                await writeFileRef.current?.(pxcPath, pxcSource);
                refreshPackageViewRef.current?.();
                reportSaveOk(pxcPath, `Exported ${pxcPath}`);
              }}
            />
          );
          return;
        }

        const routeByContent = obj => {
          if (!obj || typeof obj !== 'object') return null;
          if (Array.isArray(obj.bounds) && typeof obj.tileset === 'string') return 'map';
          if (typeof obj.tileSize === 'number' && obj.sheetSize && typeof obj.textures === 'object')
            return 'tileset';
          if (obj.frames && typeof obj.frames === 'object') return 'sprite';
          if (obj.nodes || obj.timeline || obj.tracks) return 'cutscene';
          const keys = Object.keys(obj);
          if (
            keys.length > 0 &&
            keys.every(k => {
              const v = obj[k];
              return v && typeof v === 'object' && Array.isArray(v.vertices);
            })
          )
            return 'geometry';
          return null;
        };
        try {
          const text = await getData(entry, true);
          if (text) {
            const obj = JSON.parse(text);
            const kind = routeByContent(obj);
            if (kind === 'map') {
              renderMapEditor(entry);
              return;
            }
            if (kind === 'tileset') {
              renderTilesetEditor(entry);
              return;
            }
            if (kind === 'sprite') {
              renderSpriteEditor(entry);
              return;
            }
            if (kind === 'cutscene') {
              renderCutsceneTool(entry);
              return;
            }
            if (kind === 'geometry') {
              renderGeometryEditor(entry);
              return;
            }
          }
        } catch {
          // Fall through to filename heuristics
        }

        const fullPath = getEntryFullPath(entry) || name;
        const fullLower = fullPath.toLowerCase();
        const base = name.split('/').pop();
        if (base === 'map.json' || fullLower.endsWith('/map.json')) {
          renderMapEditor(entry);
          return;
        }
        if (base === 'geometry.json' || fullLower.includes('geometry')) {
          renderGeometryEditor(entry);
          return;
        }
        if (base === 'tileset.json') {
          renderTilesetEditor(entry);
          return;
        }
        if (base === 'cells.json' || base === 'heights.json') {
          renderScriptEditor(entry, 'json');
          return;
        }
        if (base === 'tiles.json' || base === 'tiles.tile' || fullLower.includes('/tiles')) {
          renderTileEditor(entry);
          return;
        }
        if (base === 'menus.json' || base === 'menu.json') {
          const text = await getData(entry, true);
          openTab(
            fullPath,
            entry.name,
            <MenuEditorTool
              key={fullPath}
              documentPath={fullPath}
              core={toolCore}
              text={text}
              initialProps={{
                theme: manifestDataRef.current?.theme || null,
                onSaveTheme: nextTheme => {
                  const baseManifest = manifestDataRef.current;
                  if (!baseManifest) return;
                  handleSaveManifestRef.current?.({ ...baseManifest, theme: nextTheme });
                },
                onOpenHudStudio: () => handleRailToolSelectRef.current?.('hud-editor'),
              }}
            />
          );
          return;
        }
        if (
          /(?:^|\/)data\/(?:flags|objects|state-schema|factions|classes|skills|items|bills|stages|senators|statuses|outfits)\.json$/i.test(
            fullLower
          )
        ) {
          const text = await getData(entry, true);
          const packageFilePaths = Array.from(assetCatalog.byPath.keys());
          openTab(
            fullPath,
            entry.name,
            <RPGDatabaseEditor
              key={fullPath}
              documentPath={fullPath}
              filePath={fullPath}
              content={text}
              packageFiles={packageFilePaths}
              onRegisterUndoHandler={handler => bus.registerUndoHandler(fullPath, handler)}
              onOpenAsset={targetPath => {
                const targetEntry = findEntryByPath(targetPath);
                if (targetEntry) openFileRef.current?.(targetEntry);
              }}
              onCreateAsset={async (targetPath, rowData) => {
                if (!zip) return;
                let scaffold = '';
                if (targetPath.endsWith('.vfx.json')) {
                  scaffold = JSON.stringify(
                    {
                      id: rowData?.id || 'skill',
                      name: rowData?.name || rowData?.id || 'Skill',
                      tracks: [
                        {
                          id: 't1',
                          timeMs: 0,
                          command: '@camera',
                          args: 'zoom [distance=11] [pitch=24] [duration=300]',
                        },
                        {
                          id: 't2',
                          timeMs: 250,
                          command: '@sprite',
                          args: 'hero anim [name=skill]',
                        },
                        {
                          id: 't3',
                          timeMs: 450,
                          command: '@vfx',
                          args: 'fire [x=5] [y=5] [z=1] [count=48]',
                        },
                      ],
                    },
                    null,
                    2
                  );
                } else if (targetPath.endsWith('.pxc')) {
                  scaffold = `# ${rowData?.name || 'Skill Cutaway'}\n@live3d on\n@end\n`;
                } else {
                  scaffold = `-- ${targetPath}\nreturn nil\n`;
                }
                await writeFileRef.current?.(targetPath, scaffold);
                refreshPackageViewRef.current?.();
                handleAssetSelectRef.current?.(targetPath);
              }}
              onOpenTool={targetToolId => handleRailToolSelectRef.current?.(targetToolId)}
              onOpenSaveSettings={() => {
                modals.setProjectSettingsSection?.('display');
                modals.setProjectSettingsOpen(true);
              }}
              onSelectTable={async tableKey => {
                const tablePath = `data/${tableKey}.json`;
                let targetEntry = findEntryByPath(tablePath);
                if (!targetEntry && zip) {
                  await writeFile(tablePath, '[]');
                  refreshPackageView();
                  targetEntry = findEntryByPath(tablePath);
                }
                if (targetEntry) openFileRef.current?.(targetEntry);
              }}
              onSave={async serialized => {
                await writeFile(fullPath, serialized);
                refreshPackageView();
                reportSaveOk(fullPath, `Saved ${entry.name}`);
              }}
            />
          );
          return;
        }
        if (
          /(?:^|\/)characters\/[^/]+\.json$/i.test(fullLower) ||
          /(?:^|\/)data\/character-schema\.json$/i.test(fullLower)
        ) {
          const text = await getData(entry, true);
          const packageFilePaths = Array.from(assetCatalog.byPath.keys());
          openTab(
            fullPath,
            entry.name,
            <CharacterBuilder
              key={fullPath}
              documentPath={fullPath}
              filePath={fullPath}
              initialContent={text}
              zip={zip}
              packageFiles={packageFilePaths}
              writeFile={writeFile}
              deleteFile={async targetPath => {
                const targetEntry = findEntryByPath(targetPath);
                if (targetEntry) {
                  await zip.remove(targetEntry);
                  setZip(Object.assign(Object.create(Object.getPrototypeOf(zip)), zip));
                }
              }}
              onOpenAsset={targetPath => handleAssetSelectRef.current?.(targetPath)}
              onOpenTool={targetToolId => handleRailToolSelectRef.current?.(targetToolId)}
              onSelectCharacter={targetPath => handleAssetSelectRef.current?.(targetPath)}
              onOpenAvatarHub={(bytes, fileName) => {
                modals.setAvatarViewerData({ bytes, fileName });
                modals.setAvatarViewerOpen(true);
              }}
              onRefresh={() => {
                refreshPackageViewRef.current?.();
                buildAssetListRef.current?.(zip);
              }}
              onSave={async serialized => {
                await writeFileRef.current?.(fullPath, serialized);
                refreshPackageViewRef.current?.();
                reportSaveOk(fullPath, `Saved ${entry.name}`);
              }}
            />
          );
          return;
        }
        if (fullLower.includes('cutscene')) {
          renderCutsceneTool(entry);
          return;
        }
        if (fullLower.includes('sprite')) {
          renderSpriteEditor(entry);
          return;
        }
        renderScriptEditor(entry, 'json');
        return;
      }
      if (['.png', '.gif', '.jpg', '.jpeg', '.bmp'].some(ext => name.endsWith(ext))) {
        renderImagePreview(entry);
        return;
      }
      if (['.mp3', '.wav', '.ogg'].some(ext => name.endsWith(ext))) {
        renderAudioPreview(entry);
        return;
      }
      if (['.obj', '.mtl', '.gltf', '.glb'].some(ext => name.endsWith(ext))) {
        renderModelPreview(entry);
        return;
      }
      toast.warning(`No registered viewer for ${name}`, { title: 'Cannot open' });
    },
    [
      assetCatalog.byPath,
      buildAssetListRef,
      findEntryByPath,
      getData,
      getEntryFullPath,
      handleSaveManifestRef,
      manifestDataRef,
      modals,
      openFileRef,
      openTab,
      recordRecentAsset,
      refreshPackageView,
      refreshPackageViewRef,
      renderAudioPreview,
      renderCutsceneTool,
      renderGeometryEditor,
      renderImagePreview,
      renderMapEditor,
      renderModelPreview,
      renderScriptEditor,
      renderSpriteEditor,
      renderTileEditor,
      renderTilesetEditor,
      resolveSidecarParent,
      setActiveTabId,
      tabsRef,
      toast,
      toolCore,
      writeFile,
      writeFileRef,
      zip,
    ]
  );

  useEffect(() => {
    openFileRef.current = openFile;
  }, [openFile, openFileRef]);

  const openPackageAsset = useCallback(
    (path, entry, opts = {}) => {
      const modeMatch = path.match(
        /^modes\/([^/]+)\/(?:mode\.json|(?:setup|update|teardown)\.pxs)$/i
      );
      if (modeMatch && !opts.openRaw) {
        modals.setSelectedMode(modeMatch[1]);
        handleRailToolSelectRef.current?.('mode-editor', { mode: modeMatch[1] });
        return;
      }
      if (/^shaders\/.*\.pxsl$/i.test(path) && !opts.openRaw) {
        modals.setSelectedShader(path);
        handleRailToolSelectRef.current?.('shader-editor', { shader: path });
        return;
      }
      const target = opts.openRaw ? entry : resolveSidecarParent(entry) || entry;
      const tool = target ? resolveToolForFile(getEntryFullPath(target) || path) : null;
      if (tool) setActiveTool(tool.id);
      openFile(target, opts);
    },
    [getEntryFullPath, modals, openFile, resolveSidecarParent, setActiveTool]
  );

  const handleAssetSelect = useCallback(
    (id, opts = {}) => {
      const entry = findEntryByPath(id);
      if (!entry) return;
      openPackageAsset(id, entry, opts);
    },
    [findEntryByPath, openPackageAsset]
  );

  const handleAssetLink = useCallback(
    (path, label, opts = {}) => {
      const entry = findEntryByPath(path);
      if (entry) {
        openPackageAsset(path, entry, opts);
      } else {
        toast(`Linked asset not found: ${label || path}`);
      }
    },
    [findEntryByPath, openPackageAsset, toast]
  );

  // Register cross-tool asset navigation on the shared CommandBus (ED-07).
  useEffect(() => {
    if (!bus || typeof bus.registerService !== 'function') return undefined;
    bus.registerService('openAssetReference', (assetPath, opts) => {
      handleAssetLink(assetPath, assetPath, opts);
    });
    return () => {
      bus.unregisterService?.('openAssetReference');
    };
  }, [bus, handleAssetLink]);

  const openOverviewTab = useCallback(
    () =>
      openOverviewTabEntry({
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
      }),
    [
      activeMapData,
      activeMapPath,
      exportPipeline,
      findEntryByPath,
      getData,
      modals,
      openFile,
      openTab,
      playtest,
      refreshPackageView,
      setActiveMapData,
      toast,
      writeFile,
      zip,
    ]
  );

  const handleRailToolSelect = useCallback(
    (toolId, opts = {}) => {
      setActiveTool(toolId);
      if (toolId === 'settings') {
        modals.setProjectSettingsOpen(true);
        return;
      }
      if (toolId === 'world-overview' || toolId === 'project-overview') {
        openOverviewTab();
        return;
      }
      if (toolId === 'ai-generator') {
        renderAIGenerator();
        return;
      }
      if (toolId === 'sprite-baker') {
        renderSpriteBaker();
        return;
      }
      if (toolId === 'avatar-viewer') {
        void openAvatarViewerWorkspaceTab({
          zip,
          getData,
          getEntryFullPath,
          manifestData: manifestDataRef.current,
          openTab,
          doCloseTab,
          writeFile,
          refreshPackageView,
          openFileRef,
          findEntryByPath,
          handleRailToolSelectRef,
          modals,
          AvatarArchiveViewer,
        });
        return;
      }
      if (toolId === 'hud-editor') {
        openTab(
          'hud-editor',
          'HUD & UI Studio',
          <HudEditorTool
            key="hud-editor"
            tabId="hud-editor"
            manifest={manifestDataRef.current}
            onSaveManifest={nextManifest => handleSaveManifestRef.current?.(nextManifest)}
            onSaveUiTheme={async uiTheme => {
              if (!zip) return;
              await writeFileRef.current?.('ui/theme.json', JSON.stringify(uiTheme, null, 2));
              refreshPackageViewRef.current?.();
            }}
          />,
          'tool'
        );
        return;
      }
      if (toolId === 'mode-editor') {
        const targetMode = opts?.mode !== undefined ? opts.mode : modals.selectedMode || null;
        openTab(
          'mode-editor',
          'Game Modes',
          <ModeEditor
            key={`mode-editor-${targetMode || 'default'}`}
            embedded
            mode={targetMode}
            modes={manifestData?.modes || []}
            packageFiles={Array.from(assetCatalog.byPath.keys())}
            manifestMaps={manifestData?.maps || []}
            readScript={readPackageText}
            onSave={handleSaveMode}
            onDelete={handleDeleteMode}
            onPreview={playtest.handlePreviewMode}
            onOpenAsset={targetPath => handleAssetSelectRef.current?.(targetPath)}
            onOpenInScriptEditor={scriptPath =>
              handleAssetSelectRef.current?.(scriptPath, { openRaw: true })
            }
            onClose={() => {
              modals.setSelectedMode(null);
              doCloseTab('mode-editor');
            }}
          />,
          'tool'
        );
        return;
      }
      if (toolId === 'skybox-editor') {
        openTab(
          'skybox-editor',
          'Skybox Presets',
          <SkyboxEditor
            key="skybox-editor"
            embedded
            maps={manifestData?.maps || []}
            readMapSkybox={readMapSkybox}
            onApply={handleApplySkybox}
            onClose={() => doCloseTab('skybox-editor')}
          />,
          'tool'
        );
        return;
      }
      if (toolId === 'shader-editor') {
        const targetShader =
          opts?.shader !== undefined ? opts.shader : modals.selectedShader || null;
        openTab(
          'shader-editor',
          'Shader Editor',
          <ShaderEditor
            key={`shader-editor-${targetShader || 'default'}`}
            embedded
            shader={targetShader}
            shaders={manifestData?.shaders || []}
            readShader={readPackageText}
            onSave={handleSaveShader}
            onDelete={handleDeleteShader}
            onClose={() => {
              modals.setSelectedShader(null);
              doCloseTab('shader-editor');
            }}
          />,
          'tool'
        );
        return;
      }
      if (toolId === 'portal-editor' || toolId === 'light-editor' || toolId === 'behavior-editor') {
        const modeMap = {
          'portal-editor': 'portals',
          'light-editor': 'lights',
          'behavior-editor': 'objects',
        };
        const targetMode = modeMap[toolId];
        const mapTab = tabsRef.current.find(tab => {
          try {
            return resolveToolForFile(tab.id)?.id === 'map-editor';
          } catch {
            return false;
          }
        });
        if (mapTab) {
          setActiveTabId(mapTab.id);
          setTimeout(() => {
            document.dispatchEvent(
              new CustomEvent('px:map-mode', { detail: { mode: targetMode } })
            );
          }, 0);
          return;
        }
        if (zip) {
          const mapTool = getTool('map-editor');
          const candidates = getZipEntries(zip)
            .filter(e => !e.directory)
            .map(e => ({
              entry: e,
              path: (e.fullName || getEntryFullPath(e) || e.name).toLowerCase(),
            }))
            .filter(c => mapTool?.matches?.(c.path));
          if (candidates.length > 0 && openFileRef.current) {
            const initialZone = manifestData?.initialZones?.[0]?.toLowerCase();
            const chosen =
              (initialZone && candidates.find(c => c.path === `maps/${initialZone}/map.json`)) ||
              candidates.find(c => c.path.endsWith('/map.json')) ||
              candidates[0];
            pendingMapModeRef.current = targetMode;
            openFileRef.current(chosen.entry);
            return;
          }
        }
        if (toolId === 'portal-editor') modals.setPortalEditorOpen(true);
        else if (toolId === 'light-editor') modals.setLightEditorOpen(true);
        else modals.setBehaviorEditorOpen(true);
        return;
      }
      if (toolId === 'network-editor') {
        openTab(
          'network-editor',
          'Network & Multiplayer',
          <NetworkEditor
            key="network-editor"
            embedded
            network={manifestData?.network}
            onSave={async network => {
              const nextManifest = {
                ...(manifestData || {
                  title: 'Untitled Game',
                  version: '1.0.0',
                  initialZones: ['main'],
                  maps: ['main'],
                  modes: ['explore'],
                }),
                network,
              };
              await handleSaveManifest(nextManifest);
              doCloseTab('network-editor');
            }}
            onClose={() => doCloseTab('network-editor')}
          />,
          'tool'
        );
        return;
      }
      if (toolId === 'update-tracker') {
        openTab(
          'update-tracker',
          'Update History',
          <UpdateTracker
            key="update-tracker"
            embedded
            entries={updateLog}
            onAdd={entry => {
              const next = [...updateLog, entry];
              setUpdateLog(next);
              if (zip) {
                writeFile('project-log.json', JSON.stringify(next, null, 2)).catch(() => {});
              }
            }}
            onClose={() => doCloseTab('update-tracker')}
          />,
          'tool'
        );
        return;
      }
      if (toolId === 'menu-editor') {
        const existingMenuTab = tabsRef.current.find(
          t => t.id === 'menus.json' || t.id === 'menu.json' || t.id.endsWith('/menus.json')
        );
        if (existingMenuTab) {
          setActiveTabId(existingMenuTab.id);
          return;
        }
        const menusEntry = zip
          ? findEntryByPath('menus.json') || findEntryByPath('menu.json')
          : null;
        if (menusEntry && openFileRef.current) {
          openFileRef.current(menusEntry);
          return;
        }
        if (activeMapPath && activeMapData?.menu) {
          const zoneMenuText = JSON.stringify(activeMapData.menu, null, 2);
          openTab(
            `${activeMapPath}#menu`,
            'Zone Menu',
            <MenuEditorTool
              key={`${activeMapPath}#menu`}
              documentPath="menus.json"
              core={toolCore}
              text={zoneMenuText}
              initialProps={{
                theme: manifestData?.theme || null,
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
              onSaveTheme: nextTheme =>
                handleSaveManifest({ ...(manifestData || {}), theme: nextTheme }),
              onOpenHudStudio: () => handleRailToolSelectRef.current?.('hud-editor'),
            }}
          />
        );
        return;
      }

      const resolvedToolId = toolId === 'geometry-editor-3d' ? 'geometry-editor' : toolId;
      if (
        resolvedToolId === 'tileset-editor' ||
        resolvedToolId === 'tile-editor' ||
        resolvedToolId === 'geometry-editor'
      ) {
        void openTilesetWorkspaceTool({
          toolId: resolvedToolId,
          activeTabId,
          activeMapData,
          zip,
          findEntryByPath,
          getEntryFullPath,
          getData,
          openFileRef,
          tabsRef,
          setActiveTabId,
          buildTilesetSiblings,
          handleOpenSiblingPath,
          openTab,
          bus,
          toolCore,
          writeFile,
          refreshPackageView,
          TileEditorTool,
          GeometryEditor3D,
          modals,
          toast,
          skipCreatePrompt: Boolean(opts?.skipCreatePrompt),
        });
        return;
      }
      const matchingTabs = tabsRef.current.filter(tab => {
        if (tab.id === toolId || tab.id === resolvedToolId) return true;
        try {
          const tool = resolveToolForFile(tab.id);
          return tool && (tool.id === toolId || tool.id === resolvedToolId);
        } catch {
          return false;
        }
      });
      if (matchingTabs.length > 0) {
        setActiveTabId(matchingTabs[matchingTabs.length - 1].id);
        return;
      }

      if (zip) {
        const toolDef = getTool(resolvedToolId);
        if (toolDef && toolDef.matches) {
          const candidates = getZipEntries(zip)
            .filter(e => !e.directory)
            .map(e => ({
              entry: e,
              path: (e.fullName || getEntryFullPath(e) || e.name).toLowerCase(),
            }))
            .filter(c => toolDef.matches(c.path));
          if (candidates.length > 0 && openFileRef.current) {
            const initialZone = manifestData?.initialZones?.[0]?.toLowerCase();
            let chosen = candidates[0];
            if (toolId === 'map-editor') {
              chosen =
                (initialZone && candidates.find(c => c.path === `maps/${initialZone}/map.json`)) ||
                candidates.find(c => c.path.endsWith('/map.json')) ||
                candidates[0];
            } else if (toolId === 'tile-editor') {
              chosen =
                candidates.find(c => c.path.endsWith('/tiles.json')) ||
                candidates.find(c => c.path.endsWith('/tileset.json')) ||
                candidates[0];
            } else if (toolId === 'model-preview') {
              chosen = candidates.find(c => /\.(glb|gltf|obj)$/i.test(c.path)) || candidates[0];
            } else if (toolId === 'script-editor') {
              chosen =
                candidates.find(c => c.path.endsWith('.pxs')) ||
                candidates.find(c => /\.(md|markdown)$/i.test(c.path)) ||
                candidates[0];
            }
            openFileRef.current(chosen.entry);
            return;
          }
        }
      }

      if (toolId === 'vfx-skill-editor') {
        const firstVfxPath = Array.from(assetCatalog.byPath.keys())
          .filter(p => p.endsWith('.vfx.json'))
          .sort()[0];
        if (firstVfxPath) {
          const entry = findEntryByPath(firstVfxPath);
          if (entry) {
            openFileRef.current?.(entry);
            return;
          }
        }
        openTab(
          'vfx-skill-editor',
          'VFX & Skill Editor',
          <VFXSkillEditor
            key="vfx-skill-editor"
            documentPath="vfx-skill-editor"
            initialSkillName="Crimson Flame"
            packageFiles={Array.from(assetCatalog.byPath.keys())}
            onRegisterUndoHandler={handler => bus.registerUndoHandler('vfx-skill-editor', handler)}
            onOpenAsset={targetPath => handleAssetSelectRef.current?.(targetPath)}
            onSelectVfxFile={targetPath => handleAssetSelectRef.current?.(targetPath)}
            onSave={async vfxData => {
              if (!zip) {
                toast.info('Open or create a package to save VFX files.');
                return;
              }
              const slug =
                String(vfxData?.id || 'skill')
                  .toLowerCase()
                  .replace(/[^a-z0-9_-]+/g, '_')
                  .replace(/^_+|_+$/g, '') || 'skill';
              const vfxPath = `vfx/${slug}.vfx.json`;
              await writeFile(vfxPath, JSON.stringify(vfxData, null, 2));
              refreshPackageView();
              reportSaveOk(vfxPath, `Saved ${vfxPath}`);
              toast(`Saved ${vfxPath}`);
            }}
            onExportPxc={async (pxcSource, skillLabel) => {
              if (!zip) {
                toast.info('Open or create a package to save exported .pxc files.');
                return;
              }
              const slug =
                String(skillLabel || 'crimson_flame')
                  .toLowerCase()
                  .replace(/[^a-z0-9_-]+/g, '_')
                  .replace(/^_+|_+$/g, '') || 'crimson_flame';
              const pxcPath = `vfx/${slug}.pxc`;
              await writeFile(pxcPath, pxcSource);
              refreshPackageView();
              reportSaveOk(pxcPath, `Exported ${pxcPath}`);
              toast(`Exported ${pxcPath}`);
            }}
          />,
          'tool'
        );
        return;
      }
      if (toolId === 'rpg-database-editor') {
        const firstDbPath = Array.from(assetCatalog.byPath.keys())
          .filter(p =>
            /(?:^|\/)data\/(?:flags|objects|state-schema|factions|classes|skills|items|bills|stages|senators|statuses|outfits)\.json$/i.test(
              p
            )
          )
          .sort()[0];
        if (firstDbPath) {
          const entry = findEntryByPath(firstDbPath);
          if (entry) {
            openFileRef.current?.(entry);
            return;
          }
        }
        const loadTableIntoTab = async tableKey => {
          const tablePath = `data/${tableKey}.json`;
          let targetEntry = findEntryByPath(tablePath);
          if (!targetEntry && zip) {
            await writeFile(tablePath, '[]');
            refreshPackageView();
            targetEntry = findEntryByPath(tablePath);
          }
          if (targetEntry) openFileRef.current?.(targetEntry);
          else toast.info('Open or create a package to edit State Database tables.');
        };
        openTab(
          'rpg-database-editor',
          'State Database',
          <RPGDatabaseEditor
            key="rpg-database-editor"
            documentPath="rpg-database-editor"
            filePath="data/flags.json"
            content="[]"
            packageFiles={Array.from(assetCatalog.byPath.keys())}
            onRegisterUndoHandler={handler =>
              bus.registerUndoHandler('rpg-database-editor', handler)
            }
            onOpenAsset={targetPath => {
              const targetEntry = findEntryByPath(targetPath);
              if (targetEntry) openFileRef.current?.(targetEntry);
            }}
            onOpenTool={targetToolId => handleRailToolSelectRef.current?.(targetToolId)}
            onOpenSaveSettings={() => {
              modals.setProjectSettingsSection?.('display');
              modals.setProjectSettingsOpen(true);
            }}
            onSelectTable={loadTableIntoTab}
            onSave={async (serialized, tableKey) => {
              if (!zip) {
                toast.info('Open or create a package to save RPG database tables.');
                return;
              }
              const targetPath = `data/${tableKey || 'classes'}.json`;
              await writeFile(targetPath, serialized);
              refreshPackageView();
              reportSaveOk(targetPath, `Saved ${targetPath}`);
              toast(`Saved ${targetPath}`);
            }}
          />,
          'tool'
        );
        return;
      }
      if (toolId === 'character-builder') {
        const firstCharPath = Array.from(assetCatalog.byPath.keys())
          .filter(p => /^characters\/[^/]+\.json$/i.test(p))
          .sort()[0];
        if (firstCharPath) {
          const entry = findEntryByPath(firstCharPath);
          if (entry) {
            openFileRef.current?.(entry);
            return;
          }
        }
        openTab(
          'character-builder',
          'Character Builder',
          <CharacterBuilder
            key="character-builder"
            documentPath="character-builder"
            filePath="characters/hero_custom.json"
            zip={zip}
            packageFiles={Array.from(assetCatalog.byPath.keys())}
            writeFile={writeFile}
            deleteFile={async targetPath => {
              const targetEntry = findEntryByPath(targetPath);
              if (targetEntry) {
                await zip.remove(targetEntry);
                setZip(Object.assign(Object.create(Object.getPrototypeOf(zip)), zip));
              }
            }}
            onOpenAsset={targetPath => handleAssetSelectRef.current?.(targetPath)}
            onOpenTool={targetToolId => handleRailToolSelectRef.current?.(targetToolId)}
            onSelectCharacter={targetPath => handleAssetSelectRef.current?.(targetPath)}
            onOpenAvatarHub={(bytes, fileName) => {
              modals.setAvatarViewerData({ bytes, fileName });
              modals.setAvatarViewerOpen(true);
            }}
            onRefresh={() => {
              refreshPackageView();
              buildAssetList(zip);
            }}
          />,
          'tool'
        );
        return;
      }
      if (resolvedToolId === 'model-preview') {
        openModelPreviewEmptyTab({
          openTab,
          modals,
          handleRailToolSelectRef,
          ModelPreview,
        });
        return;
      }
      if (toolId === 'cutscene-tool') {
        openTab(
          'cutscene-tool',
          'Cutscene Editor',
          <CutsceneTool
            key="cutscene-tool"
            documentPath="cutscene-tool"
            content={'# New SpritzCut Scene\nHERO: Ready for battle!\n'}
            fileExtension=".pxc"
            assets={assets}
            packageFiles={Array.from(assetCatalog.byPath.keys())}
            onOpenAsset={targetPath => handleAssetSelectRef.current?.(targetPath)}
            onRegisterUndoHandler={handler => bus.registerUndoHandler('cutscene-tool', handler)}
            onSave={async data => {
              if (!zip) {
                toast.info('Open or create a package to save cutscenes.');
                return;
              }
              const targetPath = 'cutscenes/new_scene.pxc';
              const saveData =
                typeof data === 'string' ? data : JSON.stringify({ events: data }, null, 2);
              await writeFile(targetPath, saveData);
              refreshPackageView();
              reportSaveOk(targetPath, `Saved ${targetPath}`);
            }}
          />,
          'tool'
        );
        return;
      }

      if (zip) {
        const templateByTool = {
          'map-editor': 'map',
          'sprite-editor': 'sprite',
          'tileset-editor': 'tileset',
          'tile-editor': 'tileset',
          'script-editor': 'pxs',
        };
        const templateId = templateByTool[toolId];
        if (!opts?.skipCreatePrompt && templateId) {
          toast.info('No matching asset found in this package — create or import one.');
          modals.setNewFileInitialTemplate?.(templateId);
          modals.setNewFileDialogOpen(true);
        } else {
          toast.info('No matching asset open for this workspace yet.');
        }
      } else {
        toast.info('Open or create a package first to edit project assets.');
      }
    },
    [
      activeMapData,
      activeMapPath,
      activeTabId,
      assetCatalog.byPath,
      assets,
      buildAssetList,
      buildTilesetSiblings,
      bus,
      doCloseTab,
      findEntryByPath,
      getData,
      getEntryFullPath,
      handleApplySkybox,
      handleDeleteMode,
      handleDeleteShader,
      handleOpenSiblingPath,
      handleSaveManifest,
      handleSaveManifestRef,
      handleSaveMode,
      handleSaveShader,
      manifestData,
      manifestDataRef,
      modals,
      openFileRef,
      openOverviewTab,
      openTab,
      pendingMapModeRef,
      playtest.handlePreviewMode,
      readMapSkybox,
      readPackageText,
      refreshPackageView,
      renderAIGenerator,
      renderSpriteBaker,
      setActiveTabId,
      setActiveTool,
      setUpdateLog,
      tabsRef,
      toast,
      toolCore,
      updateLog,
      writeFile,
      zip,
    ]
  );

  handleRailToolSelectRef.current = handleRailToolSelect;
  handleAssetSelectRef.current = handleAssetSelect;

  const handleSelectWorkspace = useCallback(
    workspaceId => {
      const ws = getWorkspaceById(workspaceId);
      if (!ws) return;
      const targetTool = lastToolByWorkspaceRef.current[workspaceId] || ws.defaultTool;
      handleRailToolSelect(targetTool, { skipCreatePrompt: true });
    },
    [handleRailToolSelect]
  );

  const handleSelectPerspective = useCallback(
    nextPerspective => {
      setPerspective(nextPerspective);
      if (getPerspectiveForTool(activeTool) !== nextPerspective) {
        handleRailToolSelect(getDefaultToolForPerspective(nextPerspective), {
          skipCreatePrompt: true,
        });
      }
    },
    [activeTool, handleRailToolSelect, setPerspective]
  );

  const handleAssetDelete = useCallback(async () => {
    const targetId = activeTabId;
    if (!targetId) {
      toast('Select an asset first.');
      return;
    }
    const entry = findEntryByPath(targetId);
    if (!entry) {
      toast('Selected asset not found.');
      return;
    }
    const catalogItem = catalogWithSync.byPath.get(targetId);
    const refs = (catalogItem?.referencedBy || []).map(r => r.label || r.path);
    const refWarning =
      refs.length > 0
        ? ` Warning: Referenced by ${refs.slice(0, 4).join(', ')}${refs.length > 4 ? ` (+${refs.length - 4} more)` : ''}. Deleting this may break those assets.`
        : '';
    const ok = await confirm(`Delete ${entry.name}? This cannot be undone.${refWarning}`);
    if (!ok) return;
    try {
      await zip.remove(entry);
      setZip(Object.assign(Object.create(Object.getPrototypeOf(zip)), zip));
      setTabs(prev => prev.filter(t => t.id !== targetId));
      if (activeTabId === targetId) {
        setActiveTabId(() => {
          const remaining = tabsRef.current.filter(t => t.id !== targetId);
          return remaining.length ? remaining[remaining.length - 1].id : null;
        });
      }
      toast(`Deleted ${entry.name}`);
    } catch (err) {
      toast(`Failed to delete: ${err.message}`);
    }
  }, [
    activeTabId,
    catalogWithSync,
    confirm,
    findEntryByPath,
    setActiveTabId,
    setTabs,
    setZip,
    tabsRef,
    toast,
    zip,
  ]);

  return {
    renderScriptEditor,
    openFile,
    openFileRef,
    openPackageAsset,
    openOverviewTab,
    handleRailToolSelect,
    handleRailToolSelectRef,
    handleSelectWorkspace,
    handleSelectPerspective,
    handleAssetSelect,
    handleAssetLink,
    handleAssetDelete,
  };
}

export default useToolOpeners;
