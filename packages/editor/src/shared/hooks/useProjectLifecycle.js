import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { debug } from '../debugLogger.js';
import { readZipEntryData } from '../../shell/zipEntryData.js';
import { buildAssetCatalog } from '../../shell/useAssetCatalog.js';
import { useProjectArchitecture } from '../../shell/useProjectArchitecture.js';
import { useZipLoader } from '../../shell/useZipLoader.js';
import { buildPackageAssetList } from './packageAssetListBuilder.js';
import { binaryToDataUri } from './projectScaffold.js';
import { useProjectAssetMutations } from './useProjectAssetMutations.js';
import { setDynamicPackApi } from '../pixoscriptLanguage.js';
import { recordRecentProject } from '../utils/recentProjects.js';

/**
 * Coordinates the full package lifecycle for PixoSpritz Studio:
 * ZIP filesystem state, manifest & update-log loading, dirty tracking,
 * SaveCoordinator / RecoveryJournal integration, file/asset/mode/shader/skybox
 * persistence, template loading, and baked sprite imports.
 * @param {{ toast: any, confirm: any, modals: any, sceneTestOpenRef: any, [key: string]: any }} [options] - Options object.
 * @returns {Record<string, any>}
 */
export function useProjectLifecycle({
  toast,
  confirm,
  modals,
  sceneTestOpenRef,
  openFileRef,
  resetTabsRef,
} = {}) {
  const { loadZipFile } = useZipLoader();
  const sessionRef = useRef({});
  const inFlightWritesRef = useRef(new Set());

  // Single dirty-state mirror synced from ProjectStore (store docs + external tools).
  const [dirtyPaths, setDirtyPaths] = useState([]);
  const dirtyPathsRef = useRef([]);
  useEffect(() => {
    dirtyPathsRef.current = dirtyPaths;
  }, [dirtyPaths]);

  // Guard against accidental tab/window close when unsaved changes exist.
  useEffect(() => {
    const handleBeforeUnload = e => {
      if (dirtyPathsRef.current.length > 0) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  const [zip, setZip] = useState(null);
  const zipRef = useRef(zip);
  zipRef.current = zip;
  const refreshTimerRef = useRef(null);
  const refreshPackageView = useCallback((options = {}) => {
    const flush = () => {
      refreshTimerRef.current = null;
      const liveZip = zipRef.current;
      if (liveZip) setZip(Object.assign(Object.create(Object.getPrototypeOf(liveZip)), liveZip));
    };
    if (options?.immediate) {
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
      flush();
      return;
    }
    if (refreshTimerRef.current) return;
    refreshTimerRef.current = setTimeout(flush, 40);
  }, []);
  useEffect(
    () => () => {
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
    },
    []
  );
  const refreshPackageViewRef = useRef(refreshPackageView);
  refreshPackageViewRef.current = refreshPackageView;

  const [manifestData, setManifestData] = useState(null);
  const manifestDataRef = useRef(manifestData);
  manifestDataRef.current = manifestData;
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('px:manifest-updated', { detail: { manifest: manifestData } })
    );
  }, [manifestData]);

  // Keep Monaco `pixos.lib.*` IntelliSense auto-synced whenever a project loads or changes
  useEffect(() => {
    if (!zip || !manifestData) {
      setDynamicPackApi([]);
      return undefined;
    }
    let cancelled = false;
    const toNs = raw =>
      String(raw || '')
        .replace(/^.*\//, '')
        .replace(/\.(pxs|pxpack)$/i, '')
        .replace(/[^a-zA-Z0-9_]+/g, '_')
        .replace(/^_+/, '') || 'lib';
    (async () => {
      const entries = [];
      const packs = Array.isArray(manifestData.packs) ? manifestData.packs : [];
      for (const p of packs) {
        const id = typeof p === 'string' ? p : p?.id;
        if (!id || (typeof p === 'object' && p.enabled === false)) continue;
        let meta = null;
        try {
          const packJsonEntry = sessionRef.current?.findEntryByPath?.(`packs/${id}/pack.json`);
          if (packJsonEntry) {
            const raw = await sessionRef.current.getData(packJsonEntry, true);
            if (raw) meta = JSON.parse(raw);
          }
        } catch {
          /* embedded .pxpack archive or external store pack */
        }
        const plugin = meta?.plugin || {};
        entries.push({
          id,
          name: meta?.name || id,
          namespace: plugin.namespace || toNs(id),
          description: meta?.description || `Mounted .pxpack plugin (${id})`,
          exports: Array.isArray(plugin.exports) ? plugin.exports : [],
        });
      }
      // Also scan project-local `scripts/lib/*.pxs`
      const walkLibs = (node, prefix = '') => {
        for (const child of node?.children || []) {
          const full = prefix ? `${prefix}/${child.name}` : child.name;
          if (child.directory) {
            walkLibs(child, full);
          } else if (/^scripts\/lib\/[^/]+\.pxs$/i.test(full)) {
            entries.push({
              id: full,
              name: full,
              namespace: toNs(full),
              description: `Project library (${full})`,
              exports: [],
            });
          }
        }
      };
      walkLibs(zip.root || zip);
      if (!cancelled) setDynamicPackApi(entries);
    })();
    return () => {
      cancelled = true;
    };
  }, [zip, manifestData]);

  const [pendingPackageOverview, setPendingPackageOverview] = useState(false);
  const [assets, setAssets] = useState([]);
  const [activeMapData, setActiveMapData] = useState(null);
  const [activeMapPath, setActiveMapPath] = useState(null);
  const activeMapPathRef = useRef(activeMapPath);
  activeMapPathRef.current = activeMapPath;
  const [portalsByMap, setPortalsByMap] = useState({});
  const [updateLog, setUpdateLog] = useState([]);

  const [autosaveEnabled, setAutosaveEnabled] = useState(() => {
    try {
      const stored = localStorage.getItem('pixospritz_autosave');
      return stored === null || stored === '1';
    } catch {
      return true;
    }
  });

  const handleToggleAutosave = useCallback(next => {
    const enabled = Boolean(next);
    setAutosaveEnabled(enabled);
    try {
      localStorage.setItem('pixospritz_autosave', enabled ? '1' : '0');
    } catch {
      /* ignore storage error */
    }
  }, []);

  // External (direct-tool) dirty tab coordination refs for SaveCoordinator.
  const hasExternalDirtyRef = useRef(() => false);
  const onAutosaveExternalRef = useRef(() => {});

  const {
    toolCore,
    recoveryInfo,
    dismissRecovery,
    markProjectSaved,
    recordDirectWrite,
    recordBatchWrite,
    writeDocumentViaBus,
    deleteDocumentViaBus,
    renameDocumentViaBus,
  } = useProjectArchitecture({
    sessionRef,
    manifestData,
    hasZip: Boolean(zip),
    autosaveEnabled,
    hasExternalDirtyRef,
    onAutosaveExternalRef,
  });

  hasExternalDirtyRef.current = () => (toolCore.store?.externalDirtyDocuments?.().length || 0) > 0;
  onAutosaveExternalRef.current = () => {
    for (const tabId of toolCore.store?.externalDirtyDocuments?.() || []) {
      document.dispatchEvent(new CustomEvent('px:shell-save', { detail: { tabId } }));
    }
  };

  // Direct (non-ProjectStore) tools report dirty state via 'px:tool-dirty' -> ProjectStore.
  useEffect(() => {
    const store = toolCore.store;
    if (!store) return undefined;
    const onToolDirty = e => {
      const { path, dirty } = e?.detail || {};
      if (!path) return;
      store.setExternalDirty(path, Boolean(dirty));
    };
    document.addEventListener('px:tool-dirty', onToolDirty);
    return () => document.removeEventListener('px:tool-dirty', onToolDirty);
  }, [toolCore]);

  // Unified dirty-dot indicators from ProjectStore (store documents + external tools).
  useEffect(() => {
    const store = toolCore.store;
    if (!store || typeof store.on !== 'function') return undefined;
    const sync = () => {
      try {
        setDirtyPaths(store.allDirtyPaths ? store.allDirtyPaths() : store.dirtyDocuments());
      } catch {
        /* store unavailable */
      }
    };
    sync();
    const off = store.on('dirty-change', sync);
    return () => off();
  }, [toolCore]);

  const clearDirtyPath = useCallback(
    path => {
      toolCore.store?.clearExternalDirty?.(path);
    },
    [toolCore]
  );

  const handleSaveAll = useCallback(async () => {
    const dirty = dirtyPathsRef.current;
    if (!dirty.length) {
      toast?.info?.('No unsaved changes to save');
      return;
    }
    if (toolCore.store?.isDirty) {
      await toolCore.saveCoordinator?.saveAll();
    }
    const pending = [];
    for (const tabId of toolCore.store?.externalDirtyDocuments?.() || []) {
      const detail = { tabId, promises: [] };
      document.dispatchEvent(new CustomEvent('px:shell-save', { detail }));
      if (detail.promises.length > 0) pending.push(...detail.promises);
    }
    if (pending.length > 0) {
      await Promise.allSettled(pending);
    }
    await markProjectSaved();
  }, [markProjectSaved, toast, toolCore]);

  const getData = useCallback(async (entry, asText = false) => {
    if (!entry) return null;
    if (typeof Blob !== 'undefined' && entry.data instanceof Blob) {
      debug('App', '[getData] Entry has Blob data directly, reading...');
    }
    const data = await readZipEntryData(entry, asText);
    if (data === null) {
      console.error('[getData] Entry missing data.getData and is not a Blob:', entry);
    }
    return data;
  }, []);

  const assetCatalog = useMemo(() => {
    if (!zip || !zip.root) return { categories: [], byPath: new Map(), total: 0 };
    return buildAssetCatalog(zip, manifestData || null, getData);
  }, [zip, manifestData, getData]);

  const catalogWithSync = useMemo(() => {
    const byPath = new Map(assetCatalog.byPath);
    for (const path of dirtyPaths) {
      const item = byPath.get(path);
      if (item) byPath.set(path, { ...item, sync: 'warn' });
    }
    const withSync = item => byPath.get(item.path) || item;
    const categories = assetCatalog.categories.map(cat => ({
      ...cat,
      items: cat.items.map(item => {
        const synced = { ...withSync(item) };
        if (item.managedItems) {
          synced.managedItems = item.managedItems.map(withSync);
        }
        return synced;
      }),
    }));
    return { categories, byPath, total: assetCatalog.total };
  }, [assetCatalog, dirtyPaths]);

  const toDataUri = useCallback(binaryToDataUri, []);

  // Low-level ZIP archive persistence invoked by BridgedProjectRepository via SaveCoordinator
  // and batch importers. Uses O(depth) segment lookup instead of full-tree DFS.
  const rawWriteFile = useCallback(
    async (filePath, content, options = {}) => {
      const targetZip = zip || sessionRef.current?.zip;
      if (!targetZip) {
        throw new Error('Package filesystem not available');
      }
      const cleanPath = String(filePath || '').replace(/^\/+/, '');
      const parts = cleanPath.split('/').filter(Boolean);
      const fileName = parts.pop();
      if (!fileName) {
        throw new Error(`Invalid file path: ${filePath}`);
      }

      let parentFolder = targetZip.root;
      for (const seg of parts) {
        const existingDir = parentFolder.children?.find(c => c.directory && c.name === seg) || null;
        parentFolder = existingDir || (await parentFolder.addDirectory(seg));
      }

      const existingFile = parentFolder.getChildByName?.(fileName);
      if (existingFile && !existingFile.directory) {
        await targetZip.remove(existingFile);
      }

      const op = (async () => {
        if (targetZip.isExplodedFolder && typeof targetZip.writeFileToDisk === 'function') {
          await targetZip.writeFileToDisk(cleanPath, content);
        } else if (
          content instanceof Uint8Array &&
          typeof parentFolder.addUint8Array === 'function'
        ) {
          parentFolder.addUint8Array(fileName, content);
        } else if (typeof content === 'string' && typeof parentFolder.addText === 'function') {
          parentFolder.addText(fileName, content);
        } else {
          const blob =
            content instanceof Blob ? content : new Blob([content], { type: 'text/plain' });
          await parentFolder.addBlob(fileName, blob);
        }
        if (!options.batch) {
          recordDirectWrite(cleanPath, content);
          if (typeof document !== 'undefined') {
            document.dispatchEvent(
              new CustomEvent('px:package-file-saved', {
                detail: {
                  path: cleanPath,
                  paths: [cleanPath],
                  content: typeof content === 'string' ? content : undefined,
                  zip: targetZip,
                },
              })
            );
          }
        }
        if (
          options.emitHmr !== false &&
          typeof window !== 'undefined' &&
          sceneTestOpenRef?.current &&
          typeof content === 'string' &&
          (/\.(pxs|pxc|pxfx|vfx\.json)$/i.test(cleanPath) ||
            /^(data|characters|sprites)\/.*\.json$/i.test(cleanPath))
        ) {
          window.dispatchEvent(
            new CustomEvent('pixos:hot-reload-file', { detail: { path: cleanPath, content } })
          );
        }
      })();
      inFlightWritesRef.current.add(op);
      try {
        await op;
      } finally {
        inFlightWritesRef.current.delete(op);
      }
    },
    [zip, recordDirectWrite, sceneTestOpenRef]
  );

  /**
   * Writes a batch of files (e.g. from a `.pxpack` or external asset import) into the open
   * package archive without triggering per-file `setZip` re-renders or full asset-list rebuilds.
   * Yields to the browser event loop every 8 files so large packs never hang the Studio UI.
   * @param {Record<string, Blob|Uint8Array|string>} filesMap - Map of target archive paths to payloads.
   * @returns {Promise<number>} Count of files written.
   */
  const writeFilesBatch = useCallback(
    async filesMap => {
      const targetZip = zip || sessionRef.current?.zip;
      if (!targetZip) {
        throw new Error('Open or create a project before importing assets.');
      }
      const entries = Object.entries(filesMap || {});
      if (!entries.length) return 0;
      for (let i = 0; i < entries.length; i++) {
        const [filePath, content] = entries[i];
        await rawWriteFile(filePath, content, { batch: true });
        if ((i + 1) % 8 === 0) {
          await new Promise(resolve => setTimeout(resolve, 0));
        }
      }
      recordBatchWrite(filesMap);
      if (typeof document !== 'undefined') {
        const savedPaths = entries.map(([p]) => String(p || '').replace(/^\/+/, ''));
        document.dispatchEvent(
          new CustomEvent('px:package-file-saved', {
            detail: {
              path: savedPaths[savedPaths.length - 1],
              paths: savedPaths,
              zip: targetZip,
              batchCount: entries.length,
            },
          })
        );
      }
      refreshPackageView();
      return entries.length;
    },
    [zip, rawWriteFile, recordBatchWrite, refreshPackageView]
  );

  // Public editor writeFile routes every direct write through SaveCoordinator + CommandBus.
  const writeFile = useCallback(
    async (filePath, content) => {
      const targetZip = zip || sessionRef.current?.zip;
      if (!targetZip) {
        throw new Error('Package filesystem not available');
      }
      const coord = toolCore.saveCoordinator;
      if (coord && typeof coord.writeDirect === 'function') {
        const result = await coord.writeDirect(filePath, content);
        if (!result.ok) {
          throw result.error || new Error(`Failed to write ${filePath}`);
        }
      } else {
        await rawWriteFile(filePath, content);
      }
      if (typeof content === 'string' && toolCore.bus) {
        try {
          writeDocumentViaBus(filePath, content, `Write ${filePath}`);
          toolCore.store?.markSaved?.(filePath);
        } catch {
          /* non-fatal: archive write already succeeded */
        }
      }
    },
    [zip, toolCore, rawWriteFile, writeDocumentViaBus]
  );

  const getEntryFullPath = useCallback(entry => {
    if (entry.fullName) {
      debug('App', '[getEntryFullPath] Using entry.fullName:', entry.fullName);
      return entry.fullName;
    }
    const parts = [];
    let current = entry;
    while (current && current.name) {
      parts.unshift(current.name);
      current = current.parent;
      if (parts.length > 20) {
        console.error('[getEntryFullPath] Loop detected, breaking');
        break;
      }
    }
    const fullPath = parts.join('/');
    debug('App', '[getEntryFullPath] Constructed path:', fullPath, 'from parts:', parts);
    return fullPath;
  }, []);

  const findEntryByPath = useCallback(
    target => {
      let found = null;
      const walk = node => {
        for (const child of node?.children || []) {
          if (getEntryFullPath(child) === target) {
            found = child;
            return;
          }
          if (child.directory) walk(child);
          if (found) return;
        }
      };
      walk(zip?.root || zip);
      return found;
    },
    [zip, getEntryFullPath]
  );

  sessionRef.current = {
    zip,
    rawWriteFile,
    writeFile,
    findEntryByPath,
    getData,
    refreshPackageView,
  };

  const flushDirtySaves = useCallback(async () => {
    if (dirtyPathsRef.current.length > 0) {
      if (toolCore.store?.isDirty) {
        await toolCore.saveCoordinator?.saveAll();
      }
      const promises = [];
      for (const tabId of toolCore.store?.externalDirtyDocuments?.() || []) {
        document.dispatchEvent(new CustomEvent('px:shell-save', { detail: { tabId, promises } }));
      }
      if (promises.length > 0) {
        await Promise.allSettled(promises);
      } else {
        await Promise.resolve();
      }
      if (inFlightWritesRef.current.size > 0) {
        await Promise.allSettled([...inFlightWritesRef.current]);
      }
      await markProjectSaved();
      toast?.info?.('Saved pending edits before playtesting');
      return true;
    }
    return false;
  }, [markProjectSaved, toast, toolCore]);

  const flushDirtySavesRef = useRef(flushDirtySaves);
  flushDirtySavesRef.current = flushDirtySaves;

  const readPackageText = useCallback(async path => {
    const entry = sessionRef.current?.findEntryByPath?.(path);
    if (!entry) throw new Error(`File not found in package: ${path}`);
    return sessionRef.current.getData(entry, true);
  }, []);

  // Portal linking needs doorway inventory for every map when Portal Editor opens.
  useEffect(() => {
    if (!modals?.portalEditorOpen || !zip) return undefined;
    let cancelled = false;
    const load = async () => {
      const result = {};
      for (const mapId of manifestData?.maps || []) {
        try {
          const data = JSON.parse(await readPackageText(`maps/${mapId}/map.json`));
          result[mapId] = (data.sprites || [])
            .filter(s => (Array.isArray(s.zones) && s.zones.length > 0) || s.targetUri || s.url)
            .map(s => ({
              id: s.id,
              x: typeof s.pos === 'number' ? s.pos : (s.pos?.[0] ?? 0),
              y: typeof s.pos === 'number' ? 0 : (s.pos?.[1] ?? 0),
              z: typeof s.pos === 'number' ? 0 : (s.pos?.[2] ?? 0),
              targetMap: Array.isArray(s.zones) ? s.zones[0] || null : null,
              targetPortal: s.targetPortal || null,
              targetUri: s.targetUri || s.url || null,
            }));
        } catch {
          // A map with no map.json is simply unavailable as a link target.
        }
      }
      if (!cancelled) setPortalsByMap(result);
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [modals?.portalEditorOpen, zip, manifestData, readPackageText]);

  // Incremental thumbnail cache keyed by path -> { entry, uri, name, isBlob }
  // Prevents re-decoding unchanged ZIP images and eliminates broken-image flicker on save.
  const assetThumbCacheRef = useRef(new Map());
  const buildAssetRunRef = useRef(0);
  const [pendingTemplateOpen, setPendingTemplateOpen] = useState(null);

  const revokeAssetBlobUrls = useCallback(() => {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      for (const rec of assetThumbCacheRef.current.values()) {
        if (rec?.isBlob && rec.uri) {
          try {
            URL.revokeObjectURL(rec.uri);
          } catch {
            /* ignore */
          }
        }
      }
    }
    assetThumbCacheRef.current.clear();
  }, []);

  useEffect(() => () => revokeAssetBlobUrls(), [revokeAssetBlobUrls]);

  const buildAssetList = useCallback(
    zipFs =>
      buildPackageAssetList({
        zipFs,
        assetThumbCacheRef,
        buildAssetRunRef,
        getData,
        toDataUri,
        revokeAssetBlobUrls,
        setAssets,
      }),
    [getData, toDataUri, revokeAssetBlobUrls]
  );

  useEffect(() => {
    if (zip) {
      buildAssetList(zip);
    } else {
      revokeAssetBlobUrls();
      setAssets([]);
    }
  }, [zip, buildAssetList, revokeAssetBlobUrls]);

  // Load manifest.json and project-log.json whenever zip changes (guarded against stale async races).
  useEffect(() => {
    if (!zip) {
      setManifestData(null);
      setUpdateLog([]);
      return undefined;
    }
    let cancelled = false;
    const manifestEntry = findEntryByPath('manifest.json');
    if (manifestEntry) {
      (async () => {
        try {
          const txt = manifestEntry.getText
            ? await manifestEntry.getText()
            : await manifestEntry.async('string');
          const parsed = JSON.parse(txt);
          if (!cancelled) {
            setManifestData(parsed);
            if (parsed?.title) {
              recordRecentProject({
                id: `${zip.isExplodedFolder ? 'folder' : 'file'}:${parsed.title}`,
                title: parsed.title,
                kind: zip.isExplodedFolder ? 'folder' : 'file',
              });
            }
          }
        } catch (e) {
          console.warn('Failed to parse manifest.json:', e);
        }
      })();
    }
    const logEntry = findEntryByPath('project-log.json');
    if (logEntry) {
      (async () => {
        try {
          const txt = await getData(logEntry, true);
          const parsed = JSON.parse(txt || '[]');
          if (!cancelled) setUpdateLog(Array.isArray(parsed) ? parsed : []);
        } catch (e) {
          console.warn('Failed to parse project-log.json:', e);
          if (!cancelled) setUpdateLog([]);
        }
      })();
    } else {
      setUpdateLog([]);
    }
    return () => {
      cancelled = true;
    };
  }, [zip, findEntryByPath, getData]);

  const mutations = useProjectAssetMutations({
    zip,
    setZip,
    sessionRef,
    manifestData,
    setManifestData,
    manifestDataRef,
    activeMapPath,
    setActiveMapData,
    dirtyPathsRef,
    setDirtyPaths,
    setPendingPackageOverview,
    setPendingTemplateOpen,
    loadZipFile,
    toolCore,
    writeFile,
    deleteDocumentViaBus,
    findEntryByPath,
    getData,
    refreshPackageView,
    buildAssetList,
    resetTabsRef,
    openFileRef,
    confirm,
    modals,
    toast,
  });

  const handleSaveManifestRef = useRef(mutations.handleSaveManifest);
  handleSaveManifestRef.current = mutations.handleSaveManifest;
  const writeFileRef = useRef(writeFile);
  writeFileRef.current = writeFile;
  const buildAssetListRef = useRef(buildAssetList);
  buildAssetListRef.current = buildAssetList;

  return {
    sessionRef,
    inFlightWritesRef,
    zip,
    setZip,
    refreshPackageView,
    refreshPackageViewRef,
    manifestData,
    setManifestData,
    manifestDataRef,
    updateLog,
    setUpdateLog,
    assets,
    activeMapData,
    setActiveMapData,
    activeMapPath,
    setActiveMapPath,
    activeMapPathRef,
    portalsByMap,
    pendingPackageOverview,
    setPendingPackageOverview,
    pendingTemplateOpen,
    setPendingTemplateOpen,
    dirtyPaths,
    dirtyPathsRef,
    clearDirtyPath,
    autosaveEnabled,
    handleToggleAutosave,
    toolCore,
    recoveryInfo,
    dismissRecovery,
    markProjectSaved,
    recordDirectWrite,
    getData,
    toDataUri,
    writeFile,
    writeFilesBatch,
    writeFileRef,
    writeDocumentViaBus,
    deleteDocumentViaBus,
    renameDocumentViaBus,
    getEntryFullPath,
    findEntryByPath,
    readPackageText,
    buildAssetList,
    buildAssetListRef,
    assetCatalog,
    catalogWithSync,
    flushDirtySaves,
    flushDirtySavesRef,
    handleSaveAll,
    ...mutations,
    handleSaveManifestRef,
  };
}

export default useProjectLifecycle;
