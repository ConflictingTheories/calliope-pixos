import React, { useCallback, useEffect, useRef } from 'react';
import { getTool, resolveToolForFile, SCRIPT_EDITOR_EXTENSIONS } from './toolRegistry.js';
import { getWorkspaceById, getWorkspaceForTool } from './perspectives.js';
import { resolveMonacoLanguage } from '../shared/monacoLanguages.js';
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
  openMenuWorkspaceTab,
} from './openers/workspaceOpeners.jsx';
import { openSystemWorkspaceTab, openGameDatabaseTab } from './openers/systemOpeners.jsx';
import {
  openVfxFileTab,
  openCharacterFileTab,
  openContentRailTab,
} from './openers/contentOpeners.jsx';

const AudioPreview = getTool('audio-preview').component;
const SkyboxEditor = getTool('skybox-editor').component;
const AvatarArchiveViewer = getTool('avatar-viewer').component;
const ModelPreview = getTool('model-preview').component;
const SpriteBaker = getTool('sprite-baker').component;
const UnifiedMapEditor = getTool('map-editor').component;
const CutsceneTool = getTool('cutscene-tool').component;
const AIGenerator = getTool('ai-generator')?.component || null;
const MenuEditorTool = getTool('menu-editor').component;
const HudEditorTool = getTool('hud-editor').component;
const GameDatabaseEditor = getTool('game-database-editor').component;
const CharacterBuilder = getTool('character-builder').component;
const VFXSkillEditor = getTool('vfx-skill-editor').component;
const ProjectOverview = getTool('world-overview').component;
const TilesetEditor = getTool('tileset-editor').component;
const ModeEditor = getTool('mode-editor').component;
const ShaderEditor = getTool('shader-editor').component;
const NetworkEditor = getTool('network-editor').component;
const UpdateTracker = getTool('update-tracker').component;
const ImagePreviewTool = React.lazy(() => import('../previews/image-preview/ImagePreviewTool.jsx'));
const SpriteEditorTool = React.lazy(() => import('../tools/sprite-editor/SpriteEditorTool.jsx'));
const ScriptEditorTool = React.lazy(() => import('../tools/script-editor/ScriptEditorTool.jsx'));

/**
 * Coordinates opening package files, rendering tool tabs, rail tool selection,
 * cross-asset linking, and asset deletion.
 * @param {{ lifecycle: Record<string, any>, workspace: any, modals: any, playtest: any, [key: string]: any }} options - Options object.
 * @returns {Record<string, any>}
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
    setManifestData,
    updateLog,
    setUpdateLog,
    assets,
    activeMapData,
    setActiveMapData,
    activeMapPath,
    setActiveMapPath,
    activeMapPathRef,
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
    handleApplyShaderToMap,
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
        manifestDataRef,
        activeMapPathRef,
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
      manifestDataRef,
      activeMapPathRef,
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
        bus,
        toolCore,
        writeFile,
        refreshPackageView,
        TilesetStudio: TilesetEditor,
      }),
    [
      bus,
      findEntryByPath,
      getData,
      getEntryFullPath,
      openTab,
      refreshPackageView,
      toDataUri,
      toolCore,
      writeFile,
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
        openTab,
        bus,
        writeFile,
        refreshPackageView,
        TilesetStudio: TilesetEditor,
      }),
    [
      bus,
      findEntryByPath,
      getData,
      getEntryFullPath,
      openTab,
      refreshPackageView,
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
        openTab,
        bus,
        writeFile,
        refreshPackageView,
        TilesetStudio: TilesetEditor,
      }),
    [
      assets,
      bus,
      findEntryByPath,
      getData,
      getEntryFullPath,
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
      if (name.endsWith('.pxfx')) {
        const fullPath = getEntryFullPath(entry) || name;
        await openVfxFileTab({
          entry,
          fullPath,
          getData,
          findEntryByPath,
          assetCatalog,
          catalogWithSync,
          bus,
          writeFileRef,
          refreshPackageViewRef,
          openFileRef,
          handleAssetSelectRef,
          openTab,
          VFXSkillEditor,
        });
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
          await openVfxFileTab({
            entry,
            fullPath,
            getData,
            findEntryByPath,
            assetCatalog,
            catalogWithSync,
            bus,
            writeFileRef,
            refreshPackageViewRef,
            openFileRef,
            handleAssetSelectRef,
            openTab,
            VFXSkillEditor,
          });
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
          /(?:^|\/)data\/(?:flags|objects|state-schema|factions|classes|skills|items|stages|statuses|outfits)\.json$/i.test(
            fullLower
          )
        ) {
          const text = await getData(entry, true);
          openGameDatabaseTab({
            fullPath,
            entryName: entry.name,
            text,
            zip,
            assetCatalog,
            bus,
            findEntryByPath,
            openFileRef,
            writeFile,
            writeFileRef,
            refreshPackageView,
            refreshPackageViewRef,
            handleAssetSelectRef,
            handleRailToolSelectRef,
            modals,
            openTab,
            GameDatabaseEditor,
          });
          return;
        }
        if (
          /(?:^|\/)characters\/[^/]+\.json$/i.test(fullLower) ||
          /(?:^|\/)data\/character-schema\.json$/i.test(fullLower)
        ) {
          const text = await getData(entry, true);
          openCharacterFileTab({
            fullPath,
            entryName: entry.name,
            text,
            zip,
            setZip,
            assetCatalog,
            findEntryByPath,
            writeFile,
            writeFileRef,
            refreshPackageViewRef,
            buildAssetListRef,
            handleAssetSelectRef,
            handleRailToolSelectRef,
            modals,
            openTab,
            CharacterBuilder,
          });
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

  openFileRef.current = openFile;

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

  // Register cross-tool asset navigation on the shared CommandBus.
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
      if (toolId === 'world-overview') {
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
      if (
        openSystemWorkspaceTab(toolId, {
          opts,
          zip,
          bus,
          assets,
          assetCatalog,
          manifestData,
          manifestDataRef,
          updateLog,
          setUpdateLog,
          modals,
          playtest,
          readPackageText,
          writeFile,
          writeFileRef,
          refreshPackageViewRef,
          handleSaveManifest,
          handleSaveManifestRef,
          handleSaveMode,
          handleDeleteMode,
          handleSaveShader,
          handleDeleteShader,
          readMapSkybox,
          handleApplySkybox,
          handleApplyShaderToMap,
          handleAssetSelectRef,
          handleRailToolSelectRef,
          openTab,
          doCloseTab,
          HudEditorTool,
          ModeEditor,
          SkyboxEditor,
          ShaderEditor,
          NetworkEditor,
          UpdateTracker,
        })
      ) {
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

      if (toolId === 'menu-editor') {
        openMenuWorkspaceTab({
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
        });
        return;
      }

      const resolvedToolId = toolId;
      if (
        resolvedToolId === 'tileset-editor' ||
        resolvedToolId === 'tile-editor' ||
        resolvedToolId === 'geometry-editor' ||
        resolvedToolId === 'tileset-studio'
      ) {
        void openTilesetWorkspaceTool({
          toolId: resolvedToolId,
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
          TilesetStudio: TilesetEditor,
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

      if (resolvedToolId === 'model-preview') {
        openModelPreviewEmptyTab({
          openTab,
          modals,
          handleRailToolSelectRef,
          ModelPreview,
        });
        return;
      }
      if (
        openContentRailTab(toolId, {
          zip,
          setZip,
          assets,
          assetCatalog,
          bus,
          getData,
          toDataUri,
          activeMapPath,
          findEntryByPath,
          openFileRef,
          writeFile,
          refreshPackageView,
          buildAssetList,
          handleAssetSelectRef,
          handleRailToolSelectRef,
          modals,
          openTab,
          toast,
          VFXSkillEditor,
          GameDatabaseEditor,
          CharacterBuilder,
          CutsceneTool,
        })
      ) {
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
      bus,
      doCloseTab,
      findEntryByPath,
      getData,
      getEntryFullPath,
      handleApplySkybox,
      handleApplyShaderToMap,
      handleDeleteMode,
      handleDeleteShader,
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

  // Keep activeMapPath & activeMapData synchronized whenever the user switches to an open map tab
  useEffect(() => {
    if (typeof activeTabId !== 'string') return undefined;
    const match = activeTabId.match(/^maps\/[^/]+\/map\.json$/);
    if (!match) return undefined;
    if (activeMapPathRef?.current === activeTabId) return undefined;
    setActiveMapPath(activeTabId);
    const entry = findEntryByPath(activeTabId);
    if (!entry) return undefined;
    let cancelled = false;
    Promise.resolve(getData(entry, true))
      .then(raw => {
        if (cancelled || !raw) return;
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (parsed && typeof parsed === 'object') setActiveMapData(parsed);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeTabId, activeMapPathRef, findEntryByPath, getData, setActiveMapData, setActiveMapPath]);

  const handleAssetDelete = useCallback(
    async explicitTargetId => {
      const targetId =
        typeof explicitTargetId === 'string' && explicitTargetId ? explicitTargetId : activeTabId;
      if (!targetId) {
        toast('Select an asset first.');
        return;
      }
      const entry = findEntryByPath(targetId);
      if (!entry) {
        toast('Selected asset not found.');
        return;
      }
      const zoneMatch = String(targetId).match(/^maps\/([^/]+)\/map\.json$/);
      const zoneId = zoneMatch ? zoneMatch[1] : null;
      const catalogItem = catalogWithSync.byPath.get(targetId);
      const refs = (catalogItem?.referencedBy || []).map(r => r.label || r.path);
      const refWarning =
        refs.length > 0
          ? ` Warning: Referenced by ${refs.slice(0, 4).join(', ')}${refs.length > 4 ? ` (+${refs.length - 4} more)` : ''}. Deleting this may break those assets.`
          : '';
      const promptLabel = zoneId ? `zone "${zoneId}" and all its files` : entry.name;
      const ok = await confirm(`Delete ${promptLabel}? This cannot be undone.${refWarning}`);
      if (!ok) return;
      try {
        const removedPaths = new Set([targetId]);
        if (zoneId) {
          const zonePrefix = `maps/${zoneId}/`;
          for (const e of getZipEntries(zip)) {
            if (e.directory) continue;
            const p = getEntryFullPath(e) || e.name;
            if (p && p.startsWith(zonePrefix)) {
              await zip.remove(e);
              removedPaths.add(p);
            }
          }
          // Also remove the zone folder itself if present
          const zoneDir = getZipEntries(zip).find(
            e =>
              e.directory &&
              (getEntryFullPath(e) || e.name).replace(/\/+$/, '') === `maps/${zoneId}`
          );
          if (zoneDir) await zip.remove(zoneDir);

          // Prune zone from manifest.maps & manifest.initialZones
          const currManifest = manifestDataRef?.current || manifestData;
          if (currManifest && typeof currManifest === 'object') {
            const nextMaps = Array.isArray(currManifest.maps)
              ? currManifest.maps.filter(id => id !== zoneId)
              : currManifest.maps;
            const nextInitialZones = Array.isArray(currManifest.initialZones)
              ? currManifest.initialZones.filter(id => id !== zoneId)
              : currManifest.initialZones;
            const patchedInitial =
              Array.isArray(nextInitialZones) &&
              nextInitialZones.length === 0 &&
              Array.isArray(nextMaps) &&
              nextMaps.length > 0
                ? [nextMaps[0]]
                : nextInitialZones;
            const nextManifest = {
              ...currManifest,
              ...(nextMaps !== undefined ? { maps: nextMaps } : {}),
              ...(patchedInitial !== undefined ? { initialZones: patchedInitial } : {}),
            };
            if (writeFile) {
              await writeFile('manifest.json', JSON.stringify(nextManifest, null, 2));
            }
            if (manifestDataRef) manifestDataRef.current = nextManifest;
            setManifestData?.(nextManifest);
          }
        } else {
          await zip.remove(entry);
        }

        if (removedPaths.has(activeMapPathRef?.current)) {
          setActiveMapPath(null);
          setActiveMapData(null);
        }
        refreshPackageView?.();
        setTabs(prev => prev.filter(t => !removedPaths.has(t.id)));
        if (removedPaths.has(activeTabId)) {
          setActiveTabId(() => {
            const remaining = tabsRef.current.filter(t => !removedPaths.has(t.id));
            return remaining.length ? remaining[remaining.length - 1].id : null;
          });
        }
        toast(zoneId ? `Deleted zone "${zoneId}"` : `Deleted ${entry.name}`);
      } catch (err) {
        toast(`Failed to delete: ${err.message}`);
      }
    },
    [
      activeMapPathRef,
      activeTabId,
      catalogWithSync,
      confirm,
      findEntryByPath,
      getEntryFullPath,
      manifestData,
      manifestDataRef,
      refreshPackageView,
      setActiveMapData,
      setActiveMapPath,
      setActiveTabId,
      setManifestData,
      setTabs,
      tabsRef,
      toast,
      writeFile,
      zip,
    ]
  );

  return {
    renderScriptEditor,
    openFile,
    openFileRef,
    openPackageAsset,
    openOverviewTab,
    handleRailToolSelect,
    handleRailToolSelectRef,
    handleSelectWorkspace,
    handleAssetSelect,
    handleAssetLink,
    handleAssetDelete,
  };
}

export default useToolOpeners;
