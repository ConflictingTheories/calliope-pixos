import React, { useCallback, useEffect, useRef } from 'react';
import { getTool, resolveToolForFile } from './toolRegistry.js';
import { getWorkspaceById, getWorkspaceForTool } from './perspectives.js';
import { SIDECARS } from './useAssetCatalog.js';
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
import { openOverviewTabEntry } from './openers/workspaceOpeners.jsx';
import { deletePackageAsset } from './openers/assetDeleteOpener.js';
import { dispatchOpenFile } from './openers/fileDispatchOpener.jsx';
import { dispatchRailToolSelect } from './openers/railToolRouter.js';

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
const PackPluginsTool = getTool('pack-plugins').component;
const ShaderEditor = getTool('shader-editor').component;
const NetworkEditor = getTool('network-editor').component;
const UpdateTracker = getTool('update-tracker').component;
const ImagePreviewTool = React.lazy(() => import('../previews/image-preview/ImagePreviewTool.jsx'));
const SpriteEditor = React.lazy(() => import('../tools/sprite-editor/index.jsx'));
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
        SpriteEditor,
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
        handleImportBakedSprite,
        handleImportBakedLayerSet,
      }),
    [
      findEntryByPath,
      getData,
      getEntryFullPath,
      handleImportBakedLayerSet,
      handleImportBakedSprite,
      openTab,
      toDataUri,
      toolCore,
      zip,
    ]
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
    (entry, { openRaw = false, lineNumber = null } = {}) =>
      dispatchOpenFile({
        entry,
        openRaw,
        lineNumber,
        resolveSidecarParent,
        recordRecentAsset,
        getEntryFullPath,
        tabsRef,
        setActiveTabId,
        zip,
        toast,
        getData,
        findEntryByPath,
        assetCatalog,
        catalogWithSync,
        bus,
        writeFile,
        writeFileRef,
        refreshPackageView,
        refreshPackageViewRef,
        openFileRef,
        handleAssetSelectRef,
        handleRailToolSelectRef,
        handleSaveManifestRef,
        manifestDataRef,
        buildAssetListRef,
        setZip,
        modals,
        openTab,
        toolCore,
        renderMapEditor,
        renderScriptEditor,
        renderCutsceneTool,
        renderTilesetEditor,
        renderSpriteEditor,
        renderGeometryEditor,
        renderTileEditor,
        renderImagePreview,
        renderAudioPreview,
        renderModelPreview,
        VFXSkillEditor,
        MenuEditorTool,
        GameDatabaseEditor,
        CharacterBuilder,
      }),
    [
      assetCatalog,
      buildAssetListRef,
      bus,
      catalogWithSync,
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
      setZip,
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
    (toolId, opts = {}) =>
      dispatchRailToolSelect(toolId, opts, {
        setActiveTool,
        modals,
        openOverviewTab,
        renderAIGenerator,
        renderSpriteBaker,
        zip,
        setZip,
        getData,
        toDataUri,
        getEntryFullPath,
        manifestData,
        manifestDataRef,
        openTab,
        doCloseTab,
        writeFile,
        writeFileRef,
        refreshPackageView,
        refreshPackageViewRef,
        openFileRef,
        findEntryByPath,
        handleAssetSelectRef,
        handleRailToolSelectRef,
        bus,
        assets,
        assetCatalog,
        updateLog,
        setUpdateLog,
        playtest,
        readPackageText,
        handleSaveManifest,
        handleSaveManifestRef,
        handleSaveMode,
        handleDeleteMode,
        handleSaveShader,
        handleDeleteShader,
        readMapSkybox,
        handleApplySkybox,
        handleApplyShaderToMap,
        tabsRef,
        setActiveTabId,
        pendingMapModeRef,
        activeTabId,
        activeMapPath,
        activeMapData,
        setActiveMapData,
        buildAssetList,
        toolCore,
        toast,
        components: {
          AvatarArchiveViewer,
          HudEditorTool,
          ModeEditor,
          PackPluginsTool,
          SkyboxEditor,
          ShaderEditor,
          NetworkEditor,
          UpdateTracker,
          MenuEditorTool,
          TilesetEditor,
          ModelPreview,
          VFXSkillEditor,
          GameDatabaseEditor,
          CharacterBuilder,
          CutsceneTool,
        },
      }),
    [
      activeMapData,
      activeMapPath,
      activeTabId,
      assetCatalog,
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
      playtest,
      readMapSkybox,
      readPackageText,
      refreshPackageView,
      refreshPackageViewRef,
      renderAIGenerator,
      renderSpriteBaker,
      setActiveMapData,
      setActiveTabId,
      setActiveTool,
      setUpdateLog,
      setZip,
      tabsRef,
      toast,
      toolCore,
      toDataUri,
      updateLog,
      writeFile,
      writeFileRef,
      zip,
    ]
  );

  handleRailToolSelectRef.current = handleRailToolSelect;
  handleAssetSelectRef.current = handleAssetSelect;

  useEffect(() => {
    const onOpenTool = event => {
      const toolId = event?.detail?.toolId;
      if (toolId) handleRailToolSelectRef.current?.(toolId, event.detail.opts || {});
    };
    document.addEventListener('px:open-tool', onOpenTool);
    return () => document.removeEventListener('px:open-tool', onOpenTool);
  }, []);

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
    explicitTargetId =>
      deletePackageAsset({
        explicitTargetId,
        activeTabId,
        activeMapPathRef,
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
      }),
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
