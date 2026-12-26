import { getTool, resolveToolForFile } from '../toolRegistry.js';
import { getZipEntries } from '../zipHelpers.js';
import {
  openTilesetWorkspaceTool,
  openAvatarViewerWorkspaceTab,
  openModelPreviewEmptyTab,
  openMenuWorkspaceTab,
} from './workspaceOpeners.jsx';
import { openSystemWorkspaceTab } from './systemOpeners.jsx';
import { openContentRailTab } from './contentOpeners.jsx';
import { pickCandidateForTool } from './jsonContentRouter.js';
import { openMapModeRailTool, notifyMissingRailToolAsset } from './mapModeRailOpener.js';

/**
 * Dispatches Studio icon-rail tool selection to the appropriate workspace tab or asset opener.
 * @param {string} toolId
 * @param {object} opts
 * @param {object} ctx
 */
export function dispatchRailToolSelect(toolId, opts, ctx) {
  const {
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
    components,
  } = ctx;

  const {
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
  } = components;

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
    const existingCharTab = tabsRef.current.find(t => {
      if (t.id === 'character-builder') return true;
      try {
        return resolveToolForFile(t.id)?.id === 'character-builder';
      } catch {
        return false;
      }
    });
    if (existingCharTab) {
      setActiveTabId(existingCharTab.id);
      setTimeout(() => {
        document.dispatchEvent(
          new CustomEvent('px:character-studio-mode', { detail: { mode: 'avatar' } })
        );
      }, 0);
      return;
    }
    if (
      CharacterBuilder &&
      openContentRailTab('character-builder', {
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
      setTimeout(() => {
        document.dispatchEvent(
          new CustomEvent('px:character-studio-mode', { detail: { mode: 'avatar' } })
        );
      }, 40);
      return;
    }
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
    !opts?.standalone &&
    openMapModeRailTool(toolId, {
      zip,
      manifestData,
      tabsRef,
      setActiveTabId,
      getEntryFullPath,
      openFileRef,
      pendingMapModeRef,
      modals,
    })
  ) {
    return;
  }
  if (toolId === 'menu-editor') {
    const existingHudTab = tabsRef.current.find(t => t.id === 'hud-editor');
    if (existingHudTab) {
      setActiveTabId(existingHudTab.id);
      setTimeout(() => {
        document.dispatchEvent(
          new CustomEvent('px:hud-studio-section', { detail: { section: 'menus' } })
        );
      }, 0);
      return;
    }
    if (
      HudEditorTool &&
      openSystemWorkspaceTab('hud-editor', {
        opts: { ...opts, section: 'menus' },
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
        PackPluginsTool,
        SkyboxEditor,
        ShaderEditor,
        NetworkEditor,
        UpdateTracker,
      })
    ) {
      return;
    }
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
      PackPluginsTool,
      SkyboxEditor,
      ShaderEditor,
      NetworkEditor,
      UpdateTracker,
    })
  ) {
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
        const chosen = pickCandidateForTool(toolId, candidates, manifestData);
        openFileRef.current(chosen.entry);
        return;
      }
    }
  }

  if (resolvedToolId === 'sprite-editor') {
    renderSpriteBaker();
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

  notifyMissingRailToolAsset({
    toolId,
    zip,
    skipCreatePrompt: Boolean(opts?.skipCreatePrompt),
    modals,
    toast,
  });
}
