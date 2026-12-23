import { SCRIPT_EDITOR_EXTENSIONS } from '../toolRegistry.js';
import { resolveMonacoLanguage } from '../../shared/monacoLanguages.js';
import { getZipEntries } from '../zipHelpers.js';
import { openGameDatabaseTab } from './systemOpeners.jsx';
import { openVfxFileTab, openCharacterFileTab } from './contentOpeners.jsx';
import { classifyJsonContent } from './jsonContentRouter.js';

/**
 * Dispatches opening any package file entry into its matching Studio editor or previewer tab.
 * @param {object} ctx - Opener context and callbacks.
 * @returns {Promise<void>}
 */
export async function dispatchOpenFile(ctx) {
  let { entry } = ctx;
  const {
    openRaw = false,
    lineNumber = null,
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
  } = ctx;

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
        const mapJsonEntry = allEntries.find(e => (getEntryFullPath(e) || e.name) === mapJsonPath);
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

    try {
      const text = await getData(entry, true);
      if (text) {
        const obj = JSON.parse(text);
        const kind = classifyJsonContent(obj);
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
}
