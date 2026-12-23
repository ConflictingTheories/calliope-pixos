import { reportSaveOk, reportSaveError } from '../saveStatus.js';
import { loadTilesetWithExtends } from '../../shared/extendsUtils.js';
import { resolveAssetPath } from '../../tools/map-editor/model/mapDocument.js';
import { debug } from '../../shared/debugLogger.js';
import { getZipEntries } from '../zipHelpers.js';

/**
 * Opens map editor entry.
 * @param {{ entry: any, zip: JSZip, getData: any, getEntryFullPath: string, [key: string]: any }} options - Options object.
 * @returns {Promise<void>}
 */
export async function openMapEditorEntry({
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
}) {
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
  let hadHeightsFile = Array.isArray(mapData?.heights);
  let hadAttributesFile = Array.isArray(mapData?.attributes);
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

      const heightsFile = allEntries.find(e => (e.fullName || e.name) === `${mapDir}heights.json`);
      if (heightsFile) {
        hadHeightsFile = true;
        try {
          const heightsContent = await getData(heightsFile, true);
          if (heightsContent) heightsData = JSON.parse(heightsContent);
        } catch (err) {
          console.warn(
            `[mapOpener] Ignoring malformed ${mapDir}heights.json:`,
            err?.message || err
          );
        }
      }

      const attributesFile = allEntries.find(
        e => (e.fullName || e.name) === `${mapDir}attributes.json`
      );
      if (attributesFile) {
        hadAttributesFile = true;
        let parsedAttr = null;
        try {
          const attrContent = await getData(attributesFile, true);
          if (attrContent) parsedAttr = JSON.parse(attrContent);
        } catch (err) {
          console.warn(
            `[mapOpener] Ignoring malformed ${mapDir}attributes.json:`,
            err?.message || err
          );
        }
        if (parsedAttr) {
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
          return fullPath.includes(`tilesets/${tilesetName}`) && fullPath.endsWith('tileset.json');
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
      manifest={manifestDataRef?.current || manifestData}
      onOpenAsset={assetPath => {
        if (assetPath === 'skybox-editor') {
          document.dispatchEvent(
            new CustomEvent('px:open-tool', { detail: { toolId: 'skybox-editor' } })
          );
          return;
        }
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
        if (options.open !== false && created && openFileRef.current) openFileRef.current(created);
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
          spawnOverride && typeof spawnOverride === 'object' && typeof spawnOverride.x === 'number'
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
          const hasNonZeroHeights =
            Array.isArray(heights) &&
            heights.some(r => Array.isArray(r) && r.some(v => Number(v) !== 0));
          if (
            Array.isArray(heights) &&
            heights.length > 0 &&
            (hadHeightsFile || hasNonZeroHeights)
          ) {
            hadHeightsFile = true;
            await writeFile(siblingPath('heights.json'), JSON.stringify(heights));
          }
          const hasNonEmptyAttributes =
            Array.isArray(attributes) &&
            attributes.some(
              r =>
                Array.isArray(r) &&
                r.some(
                  c =>
                    c &&
                    ((c.geoColor && c.geoColor !== 'none') ||
                      (c.geoSymbol && c.geoSymbol !== 'none') ||
                      c.basePanel)
                )
            );
          if (
            Array.isArray(attributes) &&
            attributes.length > 0 &&
            (hadAttributesFile || hasNonEmptyAttributes)
          ) {
            hadAttributesFile = true;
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
          if (!activeMapPathRef?.current || activeMapPathRef.current === mapTabId) {
            setActiveMapData(obj);
          }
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
}
