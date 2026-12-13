import React, { useCallback, useEffect, useRef } from 'react';
import { getTool, resolveToolForFile, SCRIPT_EDITOR_EXTENSIONS } from './toolRegistry.js';
import { getPerspectiveForTool, getDefaultToolForPerspective } from './perspectives.js';
import { reportSaveOk, reportSaveError } from './saveStatus.js';
import { createPreviewUrl } from '../shared/blobUrls.js';
import { loadTilesetWithExtends } from '../shared/extends-utils.js';
import { resolveMonacoLanguage } from '../shared/monaco-languages.js';
import { resolveAssetPath } from '../map-editor/model/mapDocument.js';
import { SIDECARS } from './useAssetCatalog.js';
import { debug } from '../shared/debug-logger.js';
import { getZipEntries } from './zipHelpers.js';
import SkyboxEditor from '../components/SkyboxEditor.jsx';

const AudioPreview = getTool('audio-preview').component;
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

  const renderScriptEditor = useCallback(
    async (entry, lang, initialLine = null) => {
      const script = await getData(entry, true);
      const fullPath = getEntryFullPath(entry);
      openTab(
        fullPath,
        entry.name,
        <ScriptEditorTool
          key={fullPath}
          documentPath={fullPath}
          core={toolCore}
          text={script}
          initialProps={{
            lang,
            type: 'script-only',
            initialLine,
            onOpenAsset: (targetPath, opts) => handleAssetSelectRef.current?.(targetPath, opts),
            onOpenMode: modeName =>
              handleRailToolSelectRef.current?.('mode-editor', { mode: modeName }),
          }}
        />
      );
    },
    [getData, getEntryFullPath, toolCore, openTab]
  );

  const renderImagePreview = useCallback(
    async entry => {
      const imageBytes = await getData(entry, false);
      const extension = entry.name.split('.').pop().toLowerCase();
      const mime = `image/${extension === 'jpg' ? 'jpeg' : extension}`;
      const fullPath = getEntryFullPath(entry);
      openTab(
        fullPath,
        entry.name,
        <ImagePreviewTool
          key={fullPath}
          documentPath={fullPath}
          core={toolCore}
          imageBytes={imageBytes}
          mime={mime}
        />,
        'preview'
      );
    },
    [getData, getEntryFullPath, openTab, toolCore]
  );

  const renderAudioPreview = useCallback(
    async entry => {
      const audioBytes = await getData(entry, false);
      const extension = entry.name.split('.').pop().toLowerCase();
      const mime = `audio/${extension}`;
      const tabId = getEntryFullPath(entry);
      const url = createPreviewUrl(audioBytes, mime);
      previewUrlsRef.current.set(tabId, url);
      openTab(tabId, entry.name, <AudioPreview key={tabId} content={url} />, 'preview');
    },
    [getData, getEntryFullPath, openTab, previewUrlsRef]
  );

  const renderSpriteBaker = useCallback(
    (initialModel = null) => {
      openTab(
        'sprite-baker',
        '3D Sprite Baker',
        <SpriteBaker
          key={`sprite-baker-${initialModel?.name || 'default'}`}
          initialModelUrl={initialModel?.url || null}
          initialModelName={initialModel?.name || ''}
          initialMtlContent={initialModel?.mtlContent || ''}
          initialTextures={initialModel?.textures || null}
          hasPackage={Boolean(zip)}
          onImportBakedSprite={handleImportBakedSprite}
          onImportBakedLayerSet={handleImportBakedLayerSet}
        />,
        'tool'
      );
    },
    [openTab, zip, handleImportBakedSprite, handleImportBakedLayerSet]
  );
  const renderSpriteBakerRef = useRef(renderSpriteBaker);
  renderSpriteBakerRef.current = renderSpriteBaker;

  const renderModelPreview = useCallback(
    async entry => {
      const extension = entry.name.split('.').pop().toLowerCase();
      const getEntryPath = ent => {
        if (ent.fullName) return ent.fullName;
        const parts = [];
        let current = ent;
        while (current && current.name) {
          parts.unshift(current.name);
          current = current.parent;
        }
        return parts.join('/');
      };

      const entryPath = getEntryPath(entry);
      const modelDir = entryPath.substring(0, entryPath.lastIndexOf('/') + 1);
      const allEntries = getZipEntries(zip).filter(e => !e.directory);

      if (extension === 'obj') {
        const objBytes = await getData(entry, false);
        const objText = new TextDecoder().decode(objBytes);
        const mtlMatch = objText.match(/mtllib\s+(.+)/i);
        const mtlFileName = mtlMatch ? mtlMatch[1].trim() : null;

        let mtlContent = '';
        const materials = {};
        if (mtlFileName) {
          const mtlPath = modelDir + mtlFileName;
          const mtlEntry = allEntries.find(e => (e.fullName || e.name) === mtlPath);
          if (mtlEntry) {
            const mtlBytes = await getData(mtlEntry, false);
            mtlContent = new TextDecoder().decode(mtlBytes);
            const lines = mtlContent.split(/\r?\n/);
            let currentMaterial = null;
            for (const line of lines) {
              const parts = line.trim().split(/\s+/);
              if (parts[0] === 'newmtl') {
                currentMaterial = parts[1];
                materials[currentMaterial] = {};
              } else if (currentMaterial && parts[0] === 'map_Kd') {
                materials[currentMaterial].map_Kd = parts.slice(1).join(' ');
              }
            }
          }
        }

        const textures = {};
        for (const matName of Object.keys(materials)) {
          const mat = materials[matName];
          if (mat.map_Kd) {
            const texPath = modelDir + mat.map_Kd;
            const texEntry = allEntries.find(e => (e.fullName || e.name) === texPath);
            if (texEntry) {
              const texBytes = await getData(texEntry, false);
              const texExt = mat.map_Kd.split('.').pop().toLowerCase();
              const texMime = `image/${texExt === 'jpg' ? 'jpeg' : texExt}`;
              textures[mat.map_Kd] = toDataUri(texBytes, texMime);
            }
          }
        }

        openTab(
          getEntryFullPath(entry),
          entry.name,
          <ModelPreview
            key={getEntryFullPath(entry)}
            fileName={entry.name}
            content={objText}
            mtlContent={mtlContent}
            textures={textures}
            textureBasePath={modelDir}
            onBakeToSprite={model => renderSpriteBakerRef.current?.(model)}
          />,
          'preview'
        );
      } else if (extension === 'gltf') {
        const modelBytes = await getData(entry, false);
        const modelTabId = getEntryFullPath(entry);
        let gltfJson = null;
        let parseError = null;
        try {
          gltfJson = JSON.parse(new TextDecoder().decode(modelBytes));
        } catch (e) {
          parseError = e && e.message ? e.message : 'unknown parse error';
        }
        if (!gltfJson) {
          openTab(
            modelTabId,
            entry.name,
            <ModelPreview
              key={modelTabId}
              fileName={entry.name}
              error={`Could not preview ${entry.name}: the file is not valid JSON (${parseError}).`}
            />,
            'preview'
          );
          return;
        }

        const isExternalRef = uri =>
          typeof uri === 'string' &&
          uri.length > 0 &&
          !uri.startsWith('data:') &&
          !/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(uri);
        const normalizePath = p => {
          const out = [];
          for (const part of p.split('/')) {
            if (part === '' || part === '.') continue;
            if (part === '..') {
              if (out.length > 0) out.pop();
            } else {
              out.push(part);
            }
          }
          return out.join('/');
        };
        const findEntryForRef = ref => {
          let decoded = ref;
          try {
            decoded = decodeURIComponent(ref);
          } catch {
            // keep raw ref
          }
          const resolved = normalizePath(modelDir + decoded);
          return allEntries.find(e => (e.fullName || e.name) === resolved) || null;
        };
        const guessImageMime = ref => {
          const ext = ref.split('?')[0].split('.').pop().toLowerCase();
          const lookup = {
            png: 'image/png',
            jpg: 'image/jpeg',
            jpeg: 'image/jpeg',
            webp: 'image/webp',
            gif: 'image/gif',
            bmp: 'image/bmp',
          };
          return lookup[ext] || 'image/png';
        };

        const refs = [];
        (gltfJson.buffers || []).forEach(b => {
          if (isExternalRef(b.uri))
            refs.push({ holder: b, uri: b.uri, mime: 'application/octet-stream' });
        });
        (gltfJson.images || []).forEach(img => {
          if (isExternalRef(img.uri))
            refs.push({
              holder: img,
              uri: img.uri,
              mime: img.mimeType || guessImageMime(img.uri),
            });
        });

        const missing = [];
        for (const ref of refs) {
          const refEntry = findEntryForRef(ref.uri);
          const refBytes = refEntry ? await getData(refEntry, false) : null;
          if (!refEntry || !refBytes) {
            missing.push(ref.uri);
            continue;
          }
          ref.holder.uri = toDataUri(refBytes, ref.mime);
        }

        const gltfDataUri = toDataUri(
          new TextEncoder().encode(JSON.stringify(gltfJson)),
          'model/gltf+json'
        );
        openTab(
          modelTabId,
          entry.name,
          <ModelPreview
            key={modelTabId}
            fileName={entry.name}
            content={gltfDataUri}
            missingRefs={missing}
            onBakeToSprite={model => renderSpriteBakerRef.current?.(model)}
          />,
          'preview'
        );
      } else {
        const modelBytes = await getData(entry, false);
        const mimeLookup = {
          mtl: 'text/plain',
          gltf: 'model/gltf+json',
          glb: 'model/gltf-binary',
        };
        const mime = mimeLookup[extension] || 'application/octet-stream';
        const dataUri = toDataUri(modelBytes, mime);
        const companionTextures = {};
        for (const cand of allEntries) {
          const p = cand.fullName || cand.name;
          if (
            (p.startsWith(modelDir) || p.startsWith('models/Textures/')) &&
            /\.(png|jpe?g|webp)$/i.test(p)
          ) {
            const texBytes = await getData(cand, false);
            const ext = p.split('.').pop().toLowerCase();
            const texMime = `image/${ext === 'jpg' ? 'jpeg' : ext}`;
            companionTextures[p.split('/').pop()] = toDataUri(texBytes, texMime);
          }
        }
        const modelTabId = getEntryFullPath(entry);
        openTab(
          modelTabId,
          entry.name,
          <ModelPreview
            key={modelTabId}
            fileName={entry.name}
            content={dataUri}
            textures={companionTextures}
            onBakeToSprite={model => renderSpriteBakerRef.current?.(model)}
          />,
          'preview'
        );
      }
    },
    [getData, getEntryFullPath, openTab, toDataUri, zip]
  );

  const renderMapEditor = useCallback(
    async entry => {
      debug('App', 'Loading map editor for:', entry.name);
      const entryFullPath = getEntryFullPath(entry);
      const allEntries = getZipEntries(zip).filter(e => !e.directory);

      const mapContent = await getData(entry, true);
      let mapData = null;
      let cellsData = null;
      let tilesetName = null;

      try {
        mapData = JSON.parse(mapContent);
        tilesetName = mapData.tileset;
      } catch (err) {
        console.error('Failed to parse map.json:', err);
      }

      let heightsData = null;
      let attributesData = null;
      if (allEntries.length > 0) {
        try {
          const mapDir = entryFullPath.substring(0, entryFullPath.lastIndexOf('/') + 1);
          const cellsFile = allEntries.find(e => (e.fullName || e.name) === `${mapDir}cells.json`);
          if (cellsFile) {
            const cellsContent = await getData(cellsFile, true);
            if (cellsContent) {
              const parsedCells = JSON.parse(cellsContent);
              if (parsedCells.extends && Array.isArray(parsedCells.extends)) {
                let mergedCells = parsedCells.cells || [];
                for (const extendMapName of parsedCells.extends) {
                  try {
                    const extendCellsPath = `maps/${extendMapName}/cells.json`;
                    const extendCellsFile = allEntries.find(
                      e => (e.fullName || e.name) === extendCellsPath
                    );
                    if (extendCellsFile) {
                      const extendCellsContent = await getData(extendCellsFile, true);
                      const extendCellsData = JSON.parse(extendCellsContent);
                      const extendCells = Array.isArray(extendCellsData)
                        ? extendCellsData
                        : extendCellsData.cells;
                      if (Array.isArray(extendCells)) {
                        mergedCells = [...extendCells, ...mergedCells];
                      }
                    }
                  } catch (extErr) {
                    console.error('[Cells] Failed to load extended map:', extendMapName, extErr);
                  }
                }
                cellsData = mergedCells;
              } else if (Array.isArray(parsedCells)) {
                cellsData = parsedCells;
              } else if (Array.isArray(parsedCells.cells)) {
                cellsData = parsedCells.cells;
              }
            }
          }

          const heightsFile = allEntries.find(
            e => (e.fullName || e.name) === `${mapDir}heights.json`
          );
          if (heightsFile) {
            const heightsContent = await getData(heightsFile, true);
            if (heightsContent) heightsData = JSON.parse(heightsContent);
          }

          const attributesFile = allEntries.find(
            e => (e.fullName || e.name) === `${mapDir}attributes.json`
          );
          if (attributesFile) {
            const attrContent = await getData(attributesFile, true);
            if (attrContent) {
              const parsedAttr = JSON.parse(attrContent);
              if (Array.isArray(parsedAttr)) {
                attributesData = parsedAttr;
              } else if (parsedAttr && Array.isArray(parsedAttr.cells)) {
                attributesData = parsedAttr.cells;
              } else if (parsedAttr && Array.isArray(parsedAttr.geoPanels)) {
                const idToColor = ['none', 'red', 'blue', 'green', 'yellow', 'purple', 'aqua'];
                const h = parsedAttr.geoPanels.length;
                const w = parsedAttr.geoPanels[0]?.length || 0;
                const grid = Array.from({ length: h }, (_, y) =>
                  Array.from({ length: w }, (_, x) => ({
                    geoColor: idToColor[parsedAttr.geoPanels[y]?.[x] || 0] || 'none',
                  }))
                );
                for (const sym of parsedAttr.geoSymbols || []) {
                  if (grid[sym.y]?.[sym.x]) {
                    grid[sym.y][sym.x].geoSymbol = sym.isNull ? 'null' : sym.effect || 'none';
                  }
                }
                if (Array.isArray(parsedAttr.basePanel)) {
                  const [bx, by] = parsedAttr.basePanel;
                  if (grid[by]?.[bx]) grid[by][bx].basePanel = true;
                }
                attributesData = grid;
              }
            }
          }
        } catch (err) {
          console.error('Failed to load cells.json/heights.json/attributes.json:', err);
        }
      }

      const combinedContent = {
        ...mapData,
        cells: cellsData || mapData?.cells || [],
        heights: heightsData || mapData?.heights || null,
        attributes: attributesData || mapData?.attributes || null,
      };

      let tileset = null;
      let geometry = null;
      let tiles = null;
      let textureAtlas = null;

      if (tilesetName && allEntries.length > 0) {
        try {
          try {
            const resolvedTileset = await loadTilesetWithExtends(zip, tilesetName, getData);
            tileset = resolvedTileset;
            geometry = resolvedTileset.geometry || {};
            tiles = resolvedTileset.tiles || {};

            if (resolvedTileset.src) {
              const packagePaths = allEntries.map(e => e.fullName || e.name);
              const resolved = resolveAssetPath(resolvedTileset.src, packagePaths, {
                fromPath: `tilesets/${tilesetName}/tileset.json`,
              });
              const textureFile = resolved
                ? allEntries.find(e => (e.fullName || e.name) === resolved)
                : null;
              if (textureFile) {
                const textureBytes = await getData(textureFile, false);
                if (textureBytes) {
                  const ext = resolvedTileset.src.split('.').pop().toLowerCase();
                  const mime = `image/${ext === 'jpg' ? 'jpeg' : ext}`;
                  textureAtlas = toDataUri(textureBytes, mime);
                }
              }
            }
          } catch (extendsErr) {
            console.error('Failed to load tileset with extends:', extendsErr);
            let tilesetFile = allEntries.find(e => {
              const fullPath = e.fullName || e.name;
              return (
                fullPath.includes(`tilesets/${tilesetName}`) && fullPath.endsWith('tileset.json')
              );
            });
            if (!tilesetFile) {
              tilesetFile = allEntries.find(e => {
                const fullPath = e.fullName || e.name;
                return fullPath.includes(tilesetName) && fullPath.endsWith('tileset.json');
              });
            }
            if (tilesetFile) {
              const tilesetContent = await getData(tilesetFile, true);
              if (tilesetContent && typeof tilesetContent === 'string') {
                const tilesetData = JSON.parse(tilesetContent);
                tileset = tilesetData;
                geometry = tilesetData.geometry || {};
                tiles = tilesetData.tiles || {};
              }
            }
          }
        } catch (err) {
          console.error('Failed to load tileset dependencies:', err);
        }
      }

      const mapTabId = entryFullPath;
      setActiveMapData(combinedContent);
      setActiveMapPath(mapTabId);
      openTab(
        mapTabId,
        entry.name,
        <UnifiedMapEditor
          key={mapTabId}
          content={combinedContent}
          documentPath={mapTabId}
          tileset={tileset}
          geometry={geometry}
          tiles={tiles}
          textureAtlas={textureAtlas}
          zip={zip}
          entryName={entry.name}
          manifest={manifestData}
          onOpenAsset={assetPath => {
            const targetEntry = findEntryByPath(assetPath);
            if (targetEntry && openFileRef.current) {
              openFileRef.current(targetEntry);
            } else {
              toast(`Linked asset not found: ${assetPath}`);
            }
          }}
          onCreateAsset={async (assetPath, options = {}) => {
            if (!zip || !assetPath) {
              toast.info('Open or create a package first to create linked assets.');
              return;
            }
            const clean = String(assetPath).trim().replace(/^\/+/, '');
            const existing = findEntryByPath(clean);
            if (existing) {
              if (options.open !== false && openFileRef.current) openFileRef.current(existing);
              return;
            }
            let starter = '';
            if (clean.endsWith('.pxs')) {
              starter = `-- ${clean}\nfunction onInteract(ctx)\n  pixos.sprite_dialogue("npc", "Hello!")\nend\n`;
            } else if (clean.endsWith('.pxc')) {
              starter = `# ${clean}\nHERO: Ready!\n`;
            } else if (clean.startsWith('sprites/') && clean.endsWith('.json')) {
              const spriteName = clean.replace(/^sprites\//, '').replace(/\.json$/i, '');
              starter = JSON.stringify(
                {
                  id: spriteName,
                  src: `textures/sprites/${spriteName}.png`,
                  sheetSize: [128, 128],
                  tileSize: [32, 32],
                  defaultAnimation: 'idle',
                  animations: {
                    idle: {
                      frameTime: 220,
                      loop: true,
                      frames: { S: [[0, 0]], N: [[0, 32]], E: [[0, 64]], W: [[0, 96]] },
                    },
                  },
                  frames: { S: [[0, 0]], N: [[0, 32]], E: [[0, 64]], W: [[0, 96]] },
                },
                null,
                2
              );
            } else if (clean.endsWith('.json')) {
              starter = '{\n}\n';
            }
            await writeFile(clean, starter);
            refreshPackageView();
            toast(`Created ${clean}`);
            const created = findEntryByPath(clean);
            if (options.open !== false && created && openFileRef.current)
              openFileRef.current(created);
          }}
          onNewNpc={ctx => {
            modals.setNewNpcContext(ctx || null);
            modals.setNewNpcDialogOpen(true);
          }}
          onNewPortal={ctx => {
            modals.setNewPortalContext(ctx || null);
            modals.setNewPortalDialogOpen(true);
          }}
          onTestScene={async (spawnOverride = null) => {
            await flushDirtySavesRef.current?.();
            const mapId = mapTabId.includes('maps/') ? mapTabId.split('/')[1] : null;
            playtest.setActiveSceneMapId(mapId || manifestData?.initialZones?.[0] || 'battle');
            playtest.setActiveSceneModeId(null);
            playtest.setSceneTestSpawnOverride(
              spawnOverride &&
                typeof spawnOverride === 'object' &&
                typeof spawnOverride.x === 'number'
                ? spawnOverride
                : null
            );
            playtest.setSceneTestScope('scene');
            playtest.setSceneTestOpen(true);
          }}
          onSave={async obj => {
            const fullPath = mapTabId;
            const siblingPath = suffix => fullPath.replace(/(^|\/)map\.json$/i, `$1${suffix}`);
            try {
              const { cells, heights, attributes, ...mapOnlyData } = obj;
              await writeFile(fullPath, JSON.stringify(mapOnlyData, null, 2));
              if (Array.isArray(cells)) {
                await writeFile(siblingPath('cells.json'), JSON.stringify(cells));
              }
              if (Array.isArray(heights) && heights.length > 0) {
                await writeFile(siblingPath('heights.json'), JSON.stringify(heights));
              }
              if (Array.isArray(attributes) && attributes.length > 0) {
                const colorToId = {
                  none: 0,
                  red: 1,
                  blue: 2,
                  green: 3,
                  yellow: 4,
                  purple: 5,
                  aqua: 6,
                  null: 0,
                };
                const geoPanels = attributes.map(row =>
                  (Array.isArray(row) ? row : []).map(
                    c => colorToId[String(c?.geoColor || 'none').toLowerCase()] ?? 0
                  )
                );
                const geoSymbols = [];
                let basePanel = null;
                attributes.forEach((row, y) => {
                  (Array.isArray(row) ? row : []).forEach((c, x) => {
                    if (c?.geoSymbol && c.geoSymbol !== 'none') {
                      geoSymbols.push({
                        id: `geo_sym_${x}_${y}`,
                        x,
                        y,
                        colorId: geoPanels[y]?.[x] || 0,
                        effect: c.geoSymbol,
                        isNull: c.geoSymbol === 'null',
                      });
                    }
                    if (c?.basePanel) basePanel = [x, y];
                  });
                });
                await writeFile(
                  siblingPath('attributes.json'),
                  JSON.stringify(
                    {
                      geoPanels,
                      geoSymbols,
                      ...(basePanel ? { basePanel } : {}),
                      cells: attributes,
                    },
                    null,
                    2
                  )
                );
              }
              setActiveMapData(obj);
              refreshPackageView();
              reportSaveOk(fullPath, `Saved map: ${entry.name}`);
            } catch (err) {
              console.error('[MapEditor] Save failed:', err);
              reportSaveError(fullPath, err);
              throw err;
            }
          }}
          onRegisterUndoHandler={handler => bus.registerUndoHandler(mapTabId, handler)}
        />
      );
    },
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
    filePath => {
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
    },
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
    async entry => {
      const tileContent = await getData(entry, true);
      const entryPath = getEntryFullPath(entry);
      let geometryContent = null;
      let textureList = [];
      let tilesetData = null;
      let atlasSrc = null;
      try {
        const parentPath = entryPath.substring(0, entryPath.lastIndexOf('/'));
        const geometryEntry = findEntryByPath(`${parentPath}/geometry.json`);
        if (geometryEntry) geometryContent = await getData(geometryEntry, true);
        const tilesetEntry = findEntryByPath(`${parentPath}/tileset.json`);
        if (tilesetEntry) {
          const tileset = JSON.parse(await getData(tilesetEntry, true));
          tilesetData = tileset;
          if (tileset.textures) textureList = Object.keys(tileset.textures);
          if (tileset.src) {
            const packagePaths = getZipEntries(zip)
              .filter(e => !e.directory)
              .map(e => getEntryFullPath(e));
            const resolvedPath = resolveAssetPath(tileset.src, packagePaths, {
              fromPath: `${parentPath}/tileset.json`,
            });
            const imageEntry = resolvedPath ? findEntryByPath(resolvedPath) : null;
            if (imageEntry) {
              const ext = resolvedPath.split('.').pop().toLowerCase();
              const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
              atlasSrc = toDataUri(await getData(imageEntry, false), mime);
            }
          }
        }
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
          }}
        />
      );
    },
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
    async entry => {
      const geoContent = await getData(entry, true);
      const geoTabId = getEntryFullPath(entry);
      const siblingLinks = buildTilesetSiblings(geoTabId);
      openTab(
        geoTabId,
        entry.name,
        <GeometryEditor3D
          key={geoTabId}
          documentPath={geoTabId}
          content={geoContent}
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
    },
    [buildTilesetSiblings, getData, getEntryFullPath, handleOpenSiblingPath, openTab, writeFile]
  );

  const renderTilesetEditor = useCallback(
    async entry => {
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
    },
    [
      assets,
      buildTilesetSiblings,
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
    async entry => {
      const spriteContent = await getData(entry, true);
      const fullPath = getEntryFullPath(entry);
      const resolveSpriteImage = async src => {
        const target = src.replace(/^\/+/, '');
        let imageEntry = findEntryByPath(target);
        if (!imageEntry && zip?.root?.children) {
          const walk = (node, parentPath = '') => {
            for (const child of node?.children || []) {
              const path = parentPath ? `${parentPath}/${child.name}` : child.name;
              if (!child.directory && (path === target || child.name === target.split('/').pop())) {
                return child;
              }
              if (child.directory) {
                const found = walk(child, path);
                if (found) return found;
              }
            }
            return null;
          };
          imageEntry = walk(zip.root);
        }
        if (!imageEntry) throw new Error(`Spritesheet image not found in package: ${src}`);
        const imagePath = getEntryFullPath(imageEntry);
        const extension = imagePath.split('.').pop().toLowerCase();
        const mime = extension === 'jpg' ? 'image/jpeg' : `image/${extension}`;
        return toDataUri(await getData(imageEntry, false), mime);
      };
      openTab(
        fullPath,
        entry.name,
        <SpriteEditorTool
          key={fullPath}
          documentPath={fullPath}
          core={toolCore}
          text={spriteContent}
          initialProps={{ resolveSpriteImage }}
        />
      );
    },
    [findEntryByPath, getData, getEntryFullPath, openTab, toDataUri, toolCore, zip]
  );

  const renderCutsceneTool = useCallback(
    async entry => {
      const cutsceneContent = await getData(entry, true);
      const fileExtension = entry.name.match(/\.\w+$/)?.[0] || '.pxc';

      const assetLoader = async path => {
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
                cleanPath.startsWith('sprites/')
                  ? `${cleanPath}.json`
                  : `sprites/${cleanPath}.json`,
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
          };
          return toDataUri(data, mimeMap[ext] || 'application/octet-stream');
        } catch (err) {
          console.error(`Failed to load asset ${path}:`, err);
          return null;
        }
      };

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
          liveMapData={activeMapData}
          liveMapName={activeMapPath}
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
    },
    [
      activeMapData,
      activeMapPath,
      assets,
      getData,
      getEntryFullPath,
      openTab,
      toDataUri,
      writeFile,
      zip,
    ]
  );

  const renderAIGenerator = useCallback(() => {
    if (!AIGenerator) {
      toast?.info?.('AI Generator is disabled in this build');
      return;
    }
    const activeDoc =
      typeof activeTabId === 'string' && activeTabId.includes('/')
        ? {
            path: activeTabId,
            kind: resolveToolForFile(activeTabId)?.id || 'document',
            content: toolCore?.store?.getDocument?.(activeTabId)?.content ?? '',
          }
        : null;
    openTab(
      'ai-generator',
      'AI Generator',
      <AIGenerator
        key="ai-generator"
        writeFile={writeFile}
        projectRepository={toolCore.repository}
        currentDocument={activeDoc}
        refreshFolder={() => {
          refreshPackageView();
          buildAssetList(zip);
        }}
        onFileGenerated={() => {
          refreshPackageView();
          buildAssetList(zip);
        }}
      />,
      'tool'
    );
  }, [
    activeTabId,
    buildAssetList,
    openTab,
    refreshPackageView,
    toast,
    toolCore.repository,
    toolCore?.store,
    writeFile,
    zip,
  ]);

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
      if (
        SCRIPT_EDITOR_EXTENSIONS.some(ext => name.endsWith(ext)) ||
        ['.glsl', '.vert', '.frag'].some(ext => name.endsWith(ext))
      ) {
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

  const openOverviewTab = useCallback(() => {
    openTab(
      'project-overview',
      'World Overview',
      <ProjectOverview
        key="project-overview"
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
  }, [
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
  ]);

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
      if (toolId === 'hud-editor') {
        openTab(
          'hud-editor',
          'HUD & UI Studio',
          <HudEditorTool
            key="hud-editor"
            tabId="hud-editor"
            manifest={manifestDataRef.current}
            onSaveManifest={nextManifest => handleSaveManifestRef.current?.(nextManifest)}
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
      if (resolvedToolId === 'geometry-editor') {
        const defaultGeo = JSON.stringify(
          {
            block: {
              vertices: [
                [
                  [0, 0, 0],
                  [1, 0, 0],
                  [1, 1, 0],
                ],
              ],
              surfaces: [
                [
                  [0, 0],
                  [1, 0],
                  [1, 1],
                ],
              ],
              type: 0,
            },
          },
          null,
          2
        );
        openTab(
          'geometry-editor',
          '3D Block Geometry',
          <GeometryEditor3D
            key="geometry-editor"
            documentPath="geometry-editor"
            content={defaultGeo}
            onRegisterUndoHandler={handler => bus.registerUndoHandler('geometry-editor', handler)}
            onSave={async obj => {
              if (!zip) {
                toast.info('Open or create a package to save geometry.');
                return;
              }
              const targetPath = 'tilesets/default/geometry.json';
              await writeFile(targetPath, JSON.stringify(obj, null, 2));
              refreshPackageView();
              reportSaveOk(targetPath, `Saved ${targetPath}`);
            }}
          />,
          'tool'
        );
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
        const creatable = [
          'map-editor',
          'sprite-editor',
          'tileset-editor',
          'tile-editor',
          'script-editor',
        ];
        if (!opts?.skipCreatePrompt && creatable.includes(toolId)) {
          toast.info('No matching asset found in this package — create or import one.');
          modals.setNewFileDialogOpen(true);
        } else {
          toast.info('No matching asset open for this perspective yet.');
        }
      } else {
        toast.info('Open or create a package first to edit project assets.');
      }
    },
    [
      activeMapData,
      activeMapPath,
      assetCatalog.byPath,
      assets,
      buildAssetList,
      doCloseTab,
      findEntryByPath,
      getEntryFullPath,
      handleApplySkybox,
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
    handleSelectPerspective,
    handleAssetSelect,
    handleAssetLink,
    handleAssetDelete,
  };
}

export default useToolOpeners;
