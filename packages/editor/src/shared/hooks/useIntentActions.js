import { useCallback, useEffect, useMemo, useRef } from 'react';
import { appendPlacedSpriteToMap, applyManifestPatch } from '../../intents/newNpcIntent.js';
import { applyRoomManifestPatch, mergeQuestIntoDatabase } from '../../intents/worldIntents.js';
import { createIntentTransactionManager } from '../../intents/intentTransaction.js';

/**
 * Coordinates cross-asset creator intent transactions (New NPC, New Room,
 * New Portal, New Quest) and their undo/redo stack.
 * @param {{ zip: JSZip, manifestData: any, manifestDataRef: any, setManifestData: any, [key: string]: any }} [options] - Options object.
 * @returns {Record<string, any>}
 */
export function useIntentActions({
  zip,
  manifestData,
  manifestDataRef,
  setManifestData,
  assetCatalog,
  activeMapPathRef,
  setActiveMapData,
  pendingMapModeRef,
  findEntryByPath,
  getData,
  writeFile,
  refreshPackageView,
  openFileRef,
  bumpQuest,
  modals,
  toast,
} = {}) {
  const intentTxRef = useRef(null);
  if (!intentTxRef.current) {
    intentTxRef.current = createIntentTransactionManager();
  }

  const zipRoot = zip?.root || null;
  useEffect(() => {
    intentTxRef.current?.clear();
  }, [zipRoot]);

  const availableNpcSprites = useMemo(() => {
    const set = new Set();
    if (Array.isArray(manifestData?.sprites)) {
      manifestData.sprites.forEach(id => {
        if (id && !String(id).startsWith('objects/') && !String(id).startsWith('furniture/')) {
          set.add(String(id));
        }
      });
    }
    for (const filePath of assetCatalog.byPath.keys()) {
      const match = filePath.match(/^sprites\/(.+)\.json$/);
      if (match && !match[1].startsWith('objects/') && !match[1].startsWith('furniture/')) {
        set.add(match[1]);
      }
    }
    return Array.from(set).sort();
  }, [manifestData, assetCatalog]);

  const availableNpcMaps = useMemo(() => {
    const set = new Set();
    if (Array.isArray(manifestData?.maps)) {
      manifestData.maps.forEach(id => {
        if (id) set.add(String(id));
      });
    }
    for (const filePath of assetCatalog.byPath.keys()) {
      const match = filePath.match(/^maps\/([^/]+)\/map\.json$/);
      if (match) set.add(match[1]);
    }
    return Array.from(set).sort();
  }, [manifestData, assetCatalog]);

  const availableNpcImageAssets = useMemo(() => {
    return Array.from(assetCatalog.byPath.keys())
      .filter(filePath => /\.(png|jpe?g|webp|gif)$/i.test(filePath))
      .sort()
      .map(path => ({ path }));
  }, [assetCatalog]);

  const availableRoomTilesets = useMemo(() => {
    const set = new Set();
    if (Array.isArray(manifestData?.tilesets)) {
      manifestData.tilesets.forEach(id => {
        if (id) set.add(String(id));
      });
    }
    for (const filePath of assetCatalog.byPath.keys()) {
      const match = filePath.match(/^tilesets\/([^/]+)\//);
      if (match) set.add(match[1]);
    }
    return Array.from(set).sort();
  }, [manifestData, assetCatalog]);

  const readIntentFile = useCallback(
    async path => {
      const entry = findEntryByPath(path);
      if (!entry) return null;
      const data = await getData(entry, true);
      return typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    },
    [findEntryByPath, getData]
  );

  const removeIntentFile = useCallback(
    async path => {
      if (!zip) return;
      const entry = findEntryByPath(path);
      if (entry) {
        await zip.remove(entry);
      }
    },
    [findEntryByPath, zip]
  );

  const syncAfterIntentReplay = useCallback(
    async touchedPaths => {
      const paths = new Set(touchedPaths || []);
      if (paths.has('manifest.json')) {
        const rawManifest = await readIntentFile('manifest.json');
        if (rawManifest) {
          try {
            setManifestData(JSON.parse(rawManifest));
          } catch {
            /* ignore malformed manifest */
          }
        }
      }
      if (activeMapPathRef.current && paths.has(activeMapPathRef.current)) {
        const rawMap = await readIntentFile(activeMapPathRef.current);
        if (rawMap) {
          try {
            const parsedMap = JSON.parse(rawMap);
            setActiveMapData(parsedMap);
            document.dispatchEvent(
              new CustomEvent('px:map-mode', {
                detail: {
                  replaceSprites: Array.isArray(parsedMap.sprites) ? parsedMap.sprites : [],
                },
              })
            );
          } catch {
            /* ignore malformed map */
          }
        }
      }
      refreshPackageView();
    },
    [activeMapPathRef, readIntentFile, refreshPackageView, setActiveMapData, setManifestData]
  );

  const handleUndoLastIntent = useCallback(async () => {
    if (!zip || !intentTxRef.current?.canUndo()) {
      toast?.('Nothing to undo from recent intent actions.');
      return;
    }
    const undone = await intentTxRef.current.undo({
      writeFile,
      removeFile: removeIntentFile,
    });
    if (undone) {
      await syncAfterIntentReplay(undone.changes.map(c => c.path));
      toast?.(`Undid: ${undone.label}`);
    }
  }, [removeIntentFile, syncAfterIntentReplay, toast, writeFile, zip]);

  const handleRedoLastIntent = useCallback(async () => {
    if (!zip || !intentTxRef.current?.canRedo()) {
      toast?.('Nothing to redo from recent intent actions.');
      return;
    }
    const redone = await intentTxRef.current.redo({
      writeFile,
      removeFile: removeIntentFile,
    });
    if (redone) {
      await syncAfterIntentReplay(redone.changes.map(c => c.path));
      toast?.(`Redid: ${redone.label}`);
    }
  }, [removeIntentFile, syncAfterIntentReplay, toast, writeFile, zip]);

  const handleUndoLastIntentRef = useRef(handleUndoLastIntent);
  handleUndoLastIntentRef.current = handleUndoLastIntent;
  const handleRedoLastIntentRef = useRef(handleRedoLastIntent);
  handleRedoLastIntentRef.current = handleRedoLastIntent;

  const handleExecuteNewNpc = useCallback(
    async plan => {
      if (!zip || !plan?.valid) return;
      const mapPath =
        plan.placeOnMap && plan.targetMapId ? `maps/${plan.targetMapId}/map.json` : null;
      const touchedPaths = [
        plan.spriteFile?.path,
        plan.scriptFile.path,
        'manifest.json',
        mapPath,
      ].filter(Boolean);

      let placedId = plan.slug;
      let nextManifest = null;
      let mapUpdateInfo = null;

      await intentTxRef.current.execute({
        label: `New NPC "${plan.displayName}"`,
        touchedPaths,
        readFile: readIntentFile,
        writeFile,
        removeFile: removeIntentFile,
        apply: async () => {
          if (plan.spriteFile) {
            await writeFile(plan.spriteFile.path, plan.spriteFile.content);
          }
          await writeFile(plan.scriptFile.path, plan.scriptFile.content);
          nextManifest = applyManifestPatch(manifestDataRef.current || {}, plan.manifestPatch);
          await writeFile('manifest.json', JSON.stringify(nextManifest, null, 2));

          if (mapPath) {
            const mapEntry = findEntryByPath(mapPath);
            if (mapEntry) {
              const rawMapText = await getData(mapEntry);
              const parsedMap =
                typeof rawMapText === 'string' ? JSON.parse(rawMapText) : rawMapText || {};
              const { mapData: nextMapData, placedSprite } = appendPlacedSpriteToMap(
                parsedMap,
                plan.placedSprite
              );
              placedId = placedSprite.id;
              await writeFile(mapPath, JSON.stringify(nextMapData, null, 2));
              mapUpdateInfo = { mapEntry, nextMapData, placedSprite };
            }
          }
        },
      });

      if (nextManifest) setManifestData(nextManifest);
      if (mapUpdateInfo) {
        const { mapEntry, nextMapData, placedSprite } = mapUpdateInfo;
        if (activeMapPathRef.current === mapPath) {
          setActiveMapData(nextMapData);
          document.dispatchEvent(
            new CustomEvent('px:map-mode', {
              detail: {
                mode: 'sprites',
                addSprite: placedSprite,
                selectSpriteId: placedSprite.id,
              },
            })
          );
        } else {
          pendingMapModeRef.current = {
            mode: 'sprites',
            selectSpriteId: placedSprite.id,
          };
          openFileRef.current?.(mapEntry);
        }
      }

      refreshPackageView();
      bumpQuest('changed');
      bumpQuest('addedNpc');
      modals.setNewNpcDialogOpen(false);
      modals.setNewNpcContext(null);
      toast?.(
        plan.placeOnMap && plan.targetMapId
          ? `Created NPC "${placedId}" and placed on ${plan.targetMapId}`
          : `Created NPC "${placedId}" (${plan.scriptFile.path})`
      );
    },
    [
      activeMapPathRef,
      bumpQuest,
      findEntryByPath,
      getData,
      manifestDataRef,
      modals,
      openFileRef,
      pendingMapModeRef,
      readIntentFile,
      refreshPackageView,
      removeIntentFile,
      setActiveMapData,
      setManifestData,
      toast,
      writeFile,
      zip,
    ]
  );

  const handleExecuteNewRoom = useCallback(
    async plan => {
      if (!zip || !plan?.valid) return;
      const sourceMapPath =
        plan.connectFromMap && plan.sourceMapId && plan.sourcePortalSprite
          ? `maps/${plan.sourceMapId}/map.json`
          : null;
      const touchedPaths = [
        plan.mapFile.path,
        plan.cellsFile.path,
        'manifest.json',
        sourceMapPath,
      ].filter(Boolean);

      let nextManifest = null;
      let sourceUpdate = null;

      await intentTxRef.current.execute({
        label: `New Room "${plan.displayName}"`,
        touchedPaths,
        readFile: readIntentFile,
        writeFile,
        removeFile: removeIntentFile,
        apply: async () => {
          await writeFile(plan.mapFile.path, plan.mapFile.content);
          await writeFile(plan.cellsFile.path, plan.cellsFile.content);
          nextManifest = applyRoomManifestPatch(manifestDataRef.current || {}, plan.manifestPatch);
          await writeFile('manifest.json', JSON.stringify(nextManifest, null, 2));

          if (sourceMapPath) {
            const sourceEntry = findEntryByPath(sourceMapPath);
            if (sourceEntry) {
              const rawText = await getData(sourceEntry);
              const parsed = typeof rawText === 'string' ? JSON.parse(rawText) : rawText || {};
              const { mapData: nextSourceMap, placedSprite } = appendPlacedSpriteToMap(
                parsed,
                plan.sourcePortalSprite
              );
              await writeFile(sourceMapPath, JSON.stringify(nextSourceMap, null, 2));
              sourceUpdate = { nextSourceMap, placedSprite };
            }
          }
        },
      });

      if (nextManifest) setManifestData(nextManifest);
      if (sourceUpdate && activeMapPathRef.current === sourceMapPath) {
        setActiveMapData(sourceUpdate.nextSourceMap);
        document.dispatchEvent(
          new CustomEvent('px:map-mode', {
            detail: {
              mode: 'portals',
              addSprite: sourceUpdate.placedSprite,
              portalId: sourceUpdate.placedSprite.id,
            },
          })
        );
      }

      refreshPackageView();
      bumpQuest('changed');
      if (plan.connectFromMap && plan.sourceMapId) {
        bumpQuest('linkedPortal');
      }
      const createdMapEntry = findEntryByPath(plan.mapFile.path);
      if (createdMapEntry) {
        openFileRef.current?.(createdMapEntry);
      }
      modals.setNewRoomDialogOpen(false);
      modals.setNewRoomContext(null);
      toast?.(
        plan.connectFromMap && plan.sourceMapId
          ? `Created room "${plan.slug}" linked from ${plan.sourceMapId}`
          : `Created room "${plan.slug}"`
      );
    },
    [
      activeMapPathRef,
      bumpQuest,
      findEntryByPath,
      getData,
      manifestDataRef,
      modals,
      openFileRef,
      readIntentFile,
      refreshPackageView,
      removeIntentFile,
      setActiveMapData,
      setManifestData,
      toast,
      writeFile,
      zip,
    ]
  );

  const handleExecuteNewPortal = useCallback(
    async plan => {
      if (!zip || !plan?.valid) return;
      const sourceMapPath = `maps/${plan.sourceMapId}/map.json`;
      const targetMapPath =
        plan.twoWay && plan.targetMapId && plan.returnPortalSprite
          ? `maps/${plan.targetMapId}/map.json`
          : null;
      const sourceEntry = findEntryByPath(sourceMapPath);
      if (!sourceEntry) {
        throw new Error(`Source map "${plan.sourceMapId}" was not found in package.`);
      }

      let nextSourceMap = null;
      let placedSource = null;
      let nextTargetMap = null;

      await intentTxRef.current.execute({
        label: `New Portal "${plan.portalId}"`,
        touchedPaths: [sourceMapPath, targetMapPath].filter(Boolean),
        readFile: readIntentFile,
        writeFile,
        removeFile: removeIntentFile,
        apply: async () => {
          const rawSource = await getData(sourceEntry);
          const parsedSource =
            typeof rawSource === 'string' ? JSON.parse(rawSource) : rawSource || {};
          const sourceRes = appendPlacedSpriteToMap(parsedSource, plan.sourcePortalSprite);
          nextSourceMap = sourceRes.mapData;
          placedSource = sourceRes.placedSprite;
          await writeFile(sourceMapPath, JSON.stringify(nextSourceMap, null, 2));

          if (targetMapPath) {
            const targetEntry = findEntryByPath(targetMapPath);
            if (targetEntry) {
              const rawTarget = await getData(targetEntry);
              const parsedTarget =
                typeof rawTarget === 'string' ? JSON.parse(rawTarget) : rawTarget || {};
              const targetRes = appendPlacedSpriteToMap(parsedTarget, {
                ...plan.returnPortalSprite,
                targetPortal: placedSource.id,
              });
              nextTargetMap = targetRes.mapData;
              await writeFile(targetMapPath, JSON.stringify(nextTargetMap, null, 2));
            }
          }
        },
      });

      if (nextTargetMap && targetMapPath && activeMapPathRef.current === targetMapPath) {
        setActiveMapData(nextTargetMap);
      }

      if (activeMapPathRef.current === sourceMapPath) {
        setActiveMapData(nextSourceMap);
        document.dispatchEvent(
          new CustomEvent('px:map-mode', {
            detail: {
              mode: 'portals',
              addSprite: placedSource,
              portalId: placedSource.id,
            },
          })
        );
      } else {
        pendingMapModeRef.current = {
          mode: 'portals',
          portalId: placedSource.id,
        };
        openFileRef.current?.(sourceEntry);
      }

      refreshPackageView();
      bumpQuest('changed');
      bumpQuest('linkedPortal');
      modals.setNewPortalDialogOpen(false);
      modals.setNewPortalContext(null);
      toast?.(
        plan.twoWay && plan.targetMapId
          ? `Linked two-way portal "${placedSource.id}" (${plan.sourceMapId} ⇄ ${plan.targetMapId})`
          : `Created portal "${placedSource.id}" on ${plan.sourceMapId}`
      );
    },
    [
      activeMapPathRef,
      bumpQuest,
      findEntryByPath,
      getData,
      modals,
      openFileRef,
      pendingMapModeRef,
      readIntentFile,
      refreshPackageView,
      removeIntentFile,
      setActiveMapData,
      toast,
      writeFile,
      zip,
    ]
  );

  const handleExecuteNewQuest = useCallback(
    async plan => {
      if (!zip || !plan?.valid) return;
      let nextManifest = null;
      await intentTxRef.current.execute({
        label: `New Quest "${plan.title}"`,
        touchedPaths: [plan.scriptFile.path, plan.databasePath, 'manifest.json'],
        readFile: readIntentFile,
        writeFile,
        removeFile: removeIntentFile,
        apply: async () => {
          await writeFile(plan.scriptFile.path, plan.scriptFile.content);
          let existingDb = null;
          const dbEntry = findEntryByPath(plan.databasePath);
          if (dbEntry) {
            try {
              const rawDb = await getData(dbEntry);
              existingDb = typeof rawDb === 'string' ? JSON.parse(rawDb) : rawDb;
            } catch (parseErr) {
              throw new Error(
                `Cannot add quest: ${plan.databasePath} contains invalid JSON (${parseErr?.message || 'parse error'}). Fix it before creating a quest.`
              );
            }
          }
          const nextDb = mergeQuestIntoDatabase(existingDb, plan.questRecord);
          await writeFile(plan.databasePath, JSON.stringify(nextDb, null, 2));
          nextManifest = applyManifestPatch(manifestDataRef.current || {}, plan.manifestPatch);
          await writeFile('manifest.json', JSON.stringify(nextManifest, null, 2));
        },
      });
      if (nextManifest) setManifestData(nextManifest);
      refreshPackageView();
      bumpQuest('changed');
      const scriptEntry = findEntryByPath(plan.scriptFile.path);
      if (scriptEntry) {
        openFileRef.current?.(scriptEntry);
      }
      modals.setNewQuestDialogOpen(false);
      toast?.(`Created quest "${plan.title}" (${plan.scriptFile.path})`);
    },
    [
      bumpQuest,
      findEntryByPath,
      getData,
      manifestDataRef,
      modals,
      openFileRef,
      readIntentFile,
      refreshPackageView,
      removeIntentFile,
      setManifestData,
      toast,
      writeFile,
      zip,
    ]
  );

  return {
    intentTxRef,
    availableNpcSprites,
    availableNpcMaps,
    availableNpcImageAssets,
    availableRoomTilesets,
    handleUndoLastIntent,
    handleRedoLastIntent,
    handleUndoLastIntentRef,
    handleRedoLastIntentRef,
    handleExecuteNewNpc,
    handleExecuteNewRoom,
    handleExecuteNewPortal,
    handleExecuteNewQuest,
  };
}

export default useIntentActions;
