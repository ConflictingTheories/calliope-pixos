import { reportSaveOk } from '../saveStatus.js';
import { saveVfxPayload, saveNewCutscene, createCutsceneAssetLoader } from './cutsceneOpener.jsx';
import { loadLiveSceneBundle } from '../../tools/cutscene-tool/liveSceneLoader.js';

/**
 * Opens a `.vfx.json` file in the VFX & Skill Editor.
 * @param {Record<string, any>} ctx
 */
export async function openVfxFileTab({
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
}) {
  const text = await getData(entry, true);
  const isPxfx = fullPath.toLowerCase().endsWith('.pxfx');
  let parsedVfx = {};
  if (!isPxfx) {
    try {
      parsedVfx = JSON.parse(text || '{}');
    } catch {
      /* ignore */
    }
  }
  let companionPxcText = '';
  if (
    !isPxfx &&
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
        parsedVfx.name || parsedVfx.id || entry.name.replace(/\.(?:vfx\.json|pxfx)$/i, '')
      }
      initialTracks={parsedVfx.tracks || null}
      initialPxcContent={companionPxcText}
      initialMetadata={parsedVfx}
      initialPxfxSource={isPxfx ? text : null}
      initialShowPxfx={isPxfx}
      packageFiles={Array.from(assetCatalog.byPath.keys())}
      usedBy={catalogWithSync?.byPath?.get(fullPath)?.referencedBy || []}
      onOpenAsset={targetPath => handleAssetSelectRef.current?.(targetPath)}
      onSelectVfxFile={targetPath => handleAssetSelectRef.current?.(targetPath)}
      onReadPackageText={async targetPath => {
        const target = findEntryByPath(targetPath);
        return target ? getData(target, true) : '';
      }}
      onSavePxfx={async ({ path: pxfxPath, source }) => {
        await writeFileRef.current?.(pxfxPath, source);
        refreshPackageViewRef.current?.();
        reportSaveOk(pxfxPath, `Saved ${pxfxPath}`);
      }}
      onRegisterUndoHandler={handler => bus.registerUndoHandler(fullPath, handler)}
      onSave={vfxData =>
        saveVfxPayload({
          vfxData,
          currentPath: isPxfx ? null : fullPath,
          findEntryByPath,
          writeFile: writeFileRef.current,
          refreshPackageView: refreshPackageViewRef.current,
          openFile: openFileRef.current,
        })
      }
      onExportPxc={async pxcSource => {
        const pxcPath = fullPath.replace(/\.(?:vfx\.json|pxfx)$/i, '.pxc');
        await writeFileRef.current?.(pxcPath, pxcSource);
        refreshPackageViewRef.current?.();
        reportSaveOk(pxcPath, `Exported ${pxcPath}`);
      }}
    />
  );
}

/**
 * Opens a character or character-schema JSON file in CharacterBuilder.
 * @param {Record<string, any>} ctx
 */
export function openCharacterFileTab({
  fullPath,
  entryName,
  text,
  zip,
  setZip,
  assetCatalog,
  bus,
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
}) {
  const packageFilePaths = Array.from(assetCatalog.byPath.keys());
  openTab(
    fullPath,
    entryName,
    <CharacterBuilder
      key={fullPath}
      documentPath={fullPath}
      filePath={fullPath}
      initialContent={text}
      zip={zip}
      packageFiles={packageFilePaths}
      onRegisterUndoHandler={handler => bus?.registerUndoHandler?.(fullPath, handler)}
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
        reportSaveOk(fullPath, `Saved ${entryName}`);
      }}
    />
  );
}

/**
 * Opens default rail tabs for VFX, Game Database, Character Builder, or Cutscene Tool.
 * Returns true if handled.
 * @param {string} toolId
 * @param {Record<string, any>} ctx
 * @returns {boolean}
 */
export function openContentRailTab(toolId, ctx) {
  const {
    zip,
    setZip,
    assets,
    assetCatalog,
    bus,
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
  } = ctx;

  if (toolId === 'vfx-skill-editor') {
    const firstVfxPath = Array.from(assetCatalog.byPath.keys())
      .filter(p => p.endsWith('.vfx.json'))
      .sort()[0];
    if (firstVfxPath) {
      const entry = findEntryByPath(firstVfxPath);
      if (entry) {
        openFileRef.current?.(entry);
        return true;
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
        onReadPackageText={async targetPath => {
          const target = findEntryByPath(targetPath);
          return target && ctx.getData ? ctx.getData(target, true) : '';
        }}
        onSavePxfx={async ({ path: pxfxPath, source }) => {
          if (!zip) {
            toast.info('Open or create a package to save .pxfx files.');
            return;
          }
          await writeFile(pxfxPath, source);
          refreshPackageView();
          reportSaveOk(pxfxPath, `Saved ${pxfxPath}`);
        }}
        onSave={async vfxData => {
          if (!zip) {
            toast.info('Open or create a package to save VFX files.');
            return;
          }
          const savedPath = await saveVfxPayload({
            vfxData,
            findEntryByPath,
            writeFile,
            refreshPackageView,
          });
          toast(`Saved ${savedPath}`);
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
          let pxcPath = `vfx/${slug}.pxc`;
          if (findEntryByPath(pxcPath)) {
            let n = 2;
            while (findEntryByPath(`vfx/${slug}_${n}.pxc`)) n += 1;
            pxcPath = `vfx/${slug}_${n}.pxc`;
          }
          await writeFile(pxcPath, pxcSource);
          refreshPackageView();
          reportSaveOk(pxcPath, `Exported ${pxcPath}`);
          toast(`Exported ${pxcPath}`);
        }}
      />,
      'tool'
    );
    return true;
  }

  if (toolId === 'game-database-editor') {
    const firstDbPath = Array.from(assetCatalog.byPath.keys())
      .filter(p =>
        /(?:^|\/)data\/(?:flags|objects|state-schema|factions|classes|skills|items|stages|statuses|outfits|localization)\.json$/i.test(
          p
        )
      )
      .sort()[0];
    if (firstDbPath) {
      const entry = findEntryByPath(firstDbPath);
      if (entry) {
        openFileRef.current?.(entry);
        return true;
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
      'game-database-editor',
      'State Database',
      <GameDatabaseEditor
        key="game-database-editor"
        documentPath="game-database-editor"
        filePath="data/flags.json"
        content="[]"
        packageFiles={Array.from(assetCatalog.byPath.keys())}
        assets={assets}
        onRegisterUndoHandler={handler => bus.registerUndoHandler('game-database-editor', handler)}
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
            toast.info('Open or create a package to save Game Database tables.');
            return;
          }
          const targetPath = `data/${tableKey || 'classes'}.json`;
          await writeFile(targetPath, serialized);
          if (tableKey === 'localization') {
            const { extractLocaleTablesFromRows } =
              await import('../../tools/game-database/gameDatabaseSchemas.js');
            const localeTables = extractLocaleTablesFromRows(serialized);
            for (const [lang, entries] of Object.entries(localeTables)) {
              await writeFile(`locales/${lang}.json`, `${JSON.stringify(entries, null, 2)}\n`);
            }
          }
          refreshPackageView();
          reportSaveOk(targetPath, `Saved ${targetPath}`);
          toast(`Saved ${targetPath}`);
        }}
      />,
      'tool'
    );
    return true;
  }

  if (toolId === 'character-builder') {
    const firstCharPath = Array.from(assetCatalog.byPath.keys())
      .filter(p => /^characters\/[^/]+\.json$/i.test(p))
      .sort()[0];
    if (firstCharPath) {
      const entry = findEntryByPath(firstCharPath);
      if (entry) {
        openFileRef.current?.(entry);
        return true;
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
        onRegisterUndoHandler={handler => bus?.registerUndoHandler?.('character-builder', handler)}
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
    return true;
  }

  if (toolId === 'cutscene-tool') {
    const firstPxcPath = Array.from(assetCatalog.byPath.keys())
      .filter(p => p.endsWith('.pxc'))
      .sort()[0];
    if (firstPxcPath) {
      const entry = findEntryByPath(firstPxcPath);
      if (entry) {
        openFileRef.current?.(entry);
        return true;
      }
    }
    const { getData, toDataUri, activeMapPath } = ctx;
    const assetLoader =
      zip && getData && toDataUri ? createCutsceneAssetLoader({ zip, getData, toDataUri }) : null;
    const loadMapById =
      zip && getData && toDataUri
        ? mapId => loadLiveSceneBundle(zip, mapId, getData, toDataUri)
        : null;
    openTab(
      'cutscene-tool',
      'Cutscene Editor',
      <CutsceneTool
        key="cutscene-tool"
        documentPath="cutscene-tool"
        content={'# New SpritzCut Scene\n@mode live\nHERO: Ready for battle!\n'}
        fileExtension=".pxc"
        assets={assets}
        assetLoader={assetLoader}
        liveMapName={activeMapPath || null}
        onSelectLiveMap={loadMapById}
        packageFiles={Array.from(assetCatalog.byPath.keys())}
        onOpenAsset={targetPath => handleAssetSelectRef.current?.(targetPath)}
        onRegisterUndoHandler={handler => bus.registerUndoHandler('cutscene-tool', handler)}
        onSave={async data => {
          if (!zip) {
            toast.info('Open or create a package to save cutscenes.');
            return;
          }
          await saveNewCutscene({
            data,
            findEntryByPath,
            writeFile,
            refreshPackageView,
            openFile: openFileRef.current,
          });
        }}
      />,
      'tool'
    );
    return true;
  }

  return false;
}
