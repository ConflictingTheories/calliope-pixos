import { reportSaveOk } from '../saveStatus.js';

/**
 * Opens a system/configuration workspace tool tab (HUD, Mode, Skybox, Shader,
 * Network, or Update Tracker). Returns true if handled.
 * @param {string} toolId
 * @param {Record<string, any>} ctx
 * @returns {boolean}
 */
export function openSystemWorkspaceTab(toolId, ctx) {
  const {
    opts = {},
    zip,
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
  } = ctx;

  if (toolId === 'hud-editor') {
    openTab(
      'hud-editor',
      'UI & HUD Studio',
      <HudEditorTool
        key="hud-editor"
        tabId="hud-editor"
        initialSection={opts?.section || 'hud'}
        manifest={manifestDataRef.current}
        readPackageText={readPackageText}
        onRegisterUndoHandler={handler => ctx.bus?.registerUndoHandler?.('hud-editor', handler)}
        onSaveManifest={nextManifest => handleSaveManifestRef.current?.(nextManifest)}
        onSaveMenus={async serialized => {
          if (!zip) return;
          await writeFileRef.current?.('menus.json', serialized);
          refreshPackageViewRef.current?.();
          reportSaveOk('hud-editor', 'Saved menus.json');
        }}
        onSaveUiTheme={async uiTheme => {
          if (!zip) return;
          await writeFileRef.current?.('ui/theme.json', JSON.stringify(uiTheme, null, 2));
          refreshPackageViewRef.current?.();
        }}
      />,
      'tool'
    );
    return true;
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
        onRegisterUndoHandler={handler => ctx.bus?.registerUndoHandler?.('mode-editor', handler)}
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
    return true;
  }

  if (toolId === 'pack-plugins') {
    const PackPluginsTool = ctx.PackPluginsTool;
    if (!PackPluginsTool) return false;
    openTab(
      'pack-plugins',
      'Packs & Libraries',
      <PackPluginsTool
        key="pack-plugins"
        manifest={manifestDataRef.current}
        packageFiles={Array.from(assetCatalog.byPath.keys())}
        readPackageText={readPackageText}
        onSaveManifest={nextManifest => handleSaveManifestRef.current?.(nextManifest)}
        onWriteFile={async (filePath, content) => {
          await writeFileRef.current?.(filePath, content);
          refreshPackageViewRef.current?.();
        }}
        onOpenAsset={(targetPath, openOpts) => handleAssetSelectRef.current?.(targetPath, openOpts)}
        onClose={() => doCloseTab('pack-plugins')}
      />,
      'tool'
    );
    return true;
  }

  if (toolId === 'skybox-editor') {
    openTab(
      'skybox-editor',
      'Skybox & Sky Shaders',
      <SkyboxEditor
        key="skybox-editor"
        embedded
        maps={manifestData?.maps || []}
        shaders={manifestData?.shaders || []}
        textures={assets}
        readShader={readPackageText}
        onRegisterUndoHandler={handler => ctx.bus?.registerUndoHandler?.('skybox-editor', handler)}
        onSaveShader={handleSaveShader}
        onOpenShaderEditor={shaderPath => {
          modals.setSelectedShader?.(shaderPath);
          handleRailToolSelectRef.current?.('shader-editor', { shader: shaderPath });
        }}
        readMapSkybox={readMapSkybox}
        onApply={handleApplySkybox}
        onClose={() => doCloseTab('skybox-editor')}
      />,
      'tool'
    );
    return true;
  }

  if (toolId === 'shader-editor') {
    const targetShader = opts?.shader !== undefined ? opts.shader : modals.selectedShader || null;
    openTab(
      'shader-editor',
      'Shader Editor',
      <ShaderEditor
        key={`shader-editor-${targetShader || 'default'}`}
        embedded
        shader={targetShader}
        shaders={manifestData?.shaders || []}
        maps={manifestData?.maps || []}
        readShader={readPackageText}
        onRegisterUndoHandler={handler => ctx.bus?.registerUndoHandler?.('shader-editor', handler)}
        onSave={handleSaveShader}
        onApplyToMap={handleApplyShaderToMap}
        onDelete={handleDeleteShader}
        onClose={() => {
          modals.setSelectedShader(null);
          doCloseTab('shader-editor');
        }}
      />,
      'tool'
    );
    return true;
  }

  if (toolId === 'network-editor') {
    openTab(
      'network-editor',
      'Network & Multiplayer',
      <NetworkEditor
        key="network-editor"
        embedded
        network={manifestData?.network}
        onRegisterUndoHandler={handler => ctx.bus?.registerUndoHandler?.('network-editor', handler)}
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
    return true;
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
    return true;
  }

  return false;
}

/**
 * Opens a Game Database table tab for an existing package file.
 * @param {Record<string, any>} ctx
 */
export function openGameDatabaseTab({
  fullPath,
  entryName,
  text,
  zip,
  assets,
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
}) {
  const packageFilePaths = Array.from(assetCatalog.byPath.keys());
  openTab(
    fullPath,
    entryName,
    <GameDatabaseEditor
      key={fullPath}
      documentPath={fullPath}
      filePath={fullPath}
      content={text}
      packageFiles={packageFilePaths}
      assets={assets}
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
      onSave={async (serialized, tableKey) => {
        await writeFile(fullPath, serialized);
        if (tableKey === 'localization' || /(^|\/)localization\.json$/i.test(fullPath)) {
          const { extractLocaleTablesFromRows } =
            await import('../../tools/game-database/gameDatabaseSchemas.js');
          const localeTables = extractLocaleTablesFromRows(serialized);
          for (const [lang, entries] of Object.entries(localeTables)) {
            await writeFile(`locales/${lang}.json`, `${JSON.stringify(entries, null, 2)}\n`);
          }
        }
        refreshPackageView();
        reportSaveOk(fullPath, `Saved ${entryName}`);
      }}
    />
  );
}
