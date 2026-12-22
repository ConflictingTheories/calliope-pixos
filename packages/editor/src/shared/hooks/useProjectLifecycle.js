import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { debug } from '../debugLogger.js';
import { readZipEntryData } from '../../shell/zipEntryData.js';
import { buildAssetCatalog } from '../../shell/useAssetCatalog.js';
import { useProjectArchitecture } from '../../shell/useProjectArchitecture.js';
import { useZipLoader } from '../../shell/useZipLoader.js';
import { loadPack } from '../../core/packs/packLoader.js';
import { zipService } from '../../core/project/zipFsAdapter.js';
import { loadTemplateById, loadTemplatesIndex } from '../../data/loadTemplates.js';
import { getZipEntries } from '../../shell/zipHelpers.js';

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

  const toDataUri = useCallback((binaryString, mimeType) => {
    if (!binaryString) return '';
    let bytes;
    if (binaryString instanceof Uint8Array) {
      bytes = binaryString;
    } else if (binaryString instanceof ArrayBuffer) {
      bytes = new Uint8Array(binaryString);
    } else if (typeof binaryString === 'string') {
      bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) bytes[i] = binaryString.charCodeAt(i);
    } else {
      bytes = new Uint8Array(binaryString);
    }
    const CHUNK_SIZE = 0x8000;
    const chunks = [];
    for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
      chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK_SIZE)));
    }
    return `data:${mimeType};base64,${btoa(chunks.join(''))}`;
  }, []);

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
        if (content instanceof Uint8Array && typeof parentFolder.addUint8Array === 'function') {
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
    async zipFs => {
      const runId = ++buildAssetRunRef.current;
      const allEntries = getZipEntries(zipFs);
      if (!zipFs || allEntries.length === 0) {
        revokeAssetBlobUrls();
        setAssets([]);
        return;
      }
      const pathOf = entry => {
        if (entry.fullName) return entry.fullName;
        const parts = [];
        let current = entry;
        while (current && current.name) {
          parts.unshift(current.name);
          current = current.parent;
        }
        return parts.join('/');
      };
      const imageExts = new Set(['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp']);
      const imageEntries = allEntries.filter(
        entry => !entry.directory && imageExts.has(entry.name.split('.').pop().toLowerCase())
      );
      const canUseBlobUrl =
        typeof URL !== 'undefined' &&
        typeof URL.createObjectURL === 'function' &&
        typeof Blob !== 'undefined';

      const prevCache = assetThumbCacheRef.current;
      const nextCache = new Map();
      const pendingDecode = [];
      const list = [];

      for (const entry of imageEntries) {
        const path = pathOf(entry);
        const cached = prevCache.get(path);
        if (cached && cached.entry === entry && cached.uri) {
          nextCache.set(path, cached);
          list.push({ name: entry.name, path, uri: cached.uri });
        } else {
          pendingDecode.push({ entry, path });
        }
      }

      if (pendingDecode.length === 0 && nextCache.size === prevCache.size) {
        return;
      }

      // Immediately emit already-cached entries so the catalog never sits blank during decodes
      if (list.length > 0 && pendingDecode.length > 0) {
        setAssets([...list]);
      }

      const newlyCreatedBlobs = [];
      const CHUNK_SIZE = 8;

      for (let i = 0; i < pendingDecode.length; i += CHUNK_SIZE) {
        if (runId !== buildAssetRunRef.current) {
          if (canUseBlobUrl) {
            for (const u of newlyCreatedBlobs) {
              try {
                URL.revokeObjectURL(u);
              } catch {
                /* ignore */
              }
            }
          }
          return;
        }
        const chunk = pendingDecode.slice(i, i + CHUNK_SIZE);
        const chunkItems = await Promise.all(
          chunk.map(async ({ entry, path }) => {
            try {
              const bin = await getData(entry, false);
              if (!bin) return null;
              const ext = entry.name.split('.').pop().toLowerCase();
              const mime = `image/${ext === 'jpg' ? 'jpeg' : ext}`;
              let uri;
              let isBlob = false;
              if (canUseBlobUrl) {
                const blob = bin instanceof Blob ? bin : new Blob([bin], { type: mime });
                uri = URL.createObjectURL(blob);
                isBlob = true;
                newlyCreatedBlobs.push(uri);
              } else {
                uri = toDataUri(bin, mime);
              }
              return { entry, name: entry.name, path, uri, isBlob };
            } catch {
              return null;
            }
          })
        );
        let added = 0;
        for (const item of chunkItems) {
          if (item) {
            nextCache.set(item.path, item);
            list.push({ name: item.name, path: item.path, uri: item.uri });
            added += 1;
          }
        }
        if (
          runId === buildAssetRunRef.current &&
          added > 0 &&
          i + CHUNK_SIZE < pendingDecode.length
        ) {
          setAssets([...list]);
        }
        if (i + CHUNK_SIZE < pendingDecode.length) {
          await new Promise(resolve => setTimeout(resolve, 0));
        }
      }

      if (runId !== buildAssetRunRef.current) {
        if (canUseBlobUrl) {
          for (const u of newlyCreatedBlobs) {
            try {
              URL.revokeObjectURL(u);
            } catch {
              /* ignore */
            }
          }
        }
        return;
      }

      if (canUseBlobUrl) {
        for (const [path, rec] of prevCache.entries()) {
          const kept = nextCache.get(path);
          if (rec?.isBlob && rec.uri && (!kept || kept.uri !== rec.uri)) {
            try {
              URL.revokeObjectURL(rec.uri);
            } catch {
              /* ignore */
            }
          }
        }
      }
      assetThumbCacheRef.current = nextCache;
      setAssets(list);
    },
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
          if (!cancelled) setManifestData(JSON.parse(txt));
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

  const handleSaveManifest = useCallback(
    async newManifest => {
      if (!zip) {
        toast?.('Open or create a project before saving manifest.json');
        return;
      }
      try {
        const jsonStr = JSON.stringify(newManifest, null, 2);
        await writeFile('manifest.json', jsonStr);
        setManifestData(newManifest);
        toast?.('Project settings saved');
        modals?.setProjectSettingsOpen?.(false);
      } catch (err) {
        toast?.(`Failed to save settings: ${err.message}`);
      }
    },
    [zip, writeFile, toast, modals]
  );

  const handleSaveManifestRef = useRef(handleSaveManifest);
  handleSaveManifestRef.current = handleSaveManifest;
  const writeFileRef = useRef(writeFile);
  writeFileRef.current = writeFile;
  const buildAssetListRef = useRef(buildAssetList);
  buildAssetListRef.current = buildAssetList;

  const handleSaveMode = useCallback(
    async (mode, originalMode) => {
      if (!zip || !manifestData) throw new Error('Open a package before editing modes.');
      const oldName = originalMode?.name || null;
      const setupPath = `modes/${mode.name}/setup.pxs`;
      const updatePath = `modes/${mode.name}/update.pxs`;
      const teardownPath = `modes/${mode.name}/teardown.pxs`;
      const hasTeardown = Boolean(mode.teardown && mode.teardown.trim());

      await writeFile(setupPath, mode.setup);
      await writeFile(updatePath, mode.update);
      if (hasTeardown) {
        await writeFile(teardownPath, mode.teardown);
      } else {
        const existingTeardown = findEntryByPath(teardownPath);
        if (existingTeardown) await zip.remove(existingTeardown);
      }
      await writeFile(
        `modes/${mode.name}/mode.json`,
        JSON.stringify(
          {
            name: mode.name,
            setup: 'setup.pxs',
            update: 'update.pxs',
            ...(hasTeardown ? { teardown: 'teardown.pxs' } : {}),
          },
          null,
          2
        )
      );

      if (oldName && oldName !== mode.name) {
        for (const file of ['setup.pxs', 'update.pxs', 'teardown.pxs', 'mode.json']) {
          const oldPath = `modes/${oldName}/${file}`;
          const entry = findEntryByPath(oldPath);
          if (entry) await zip.remove(entry);
        }
      }

      const currentModes = (manifestData.modes || []).map(item =>
        typeof item === 'string' ? item : item.name
      );
      const nextModes = currentModes.filter(item => item && item !== oldName && item !== mode.name);
      nextModes.push(mode.name);
      const nextManifest = { ...manifestData, modes: nextModes };
      await writeFile('manifest.json', JSON.stringify(nextManifest, null, 2));
      setManifestData(nextManifest);
      refreshPackageView();
      modals?.setSelectedMode?.(null);
      toast?.(`Saved ${mode.name} mode and scripts`);
    },
    [findEntryByPath, manifestData, modals, refreshPackageView, toast, writeFile, zip]
  );

  const handleDeleteMode = useCallback(
    async mode => {
      if (!zip || !manifestData) return;
      for (const file of ['setup.pxs', 'update.pxs', 'teardown.pxs', 'mode.json']) {
        const path = `modes/${mode.name}/${file}`;
        const entry = findEntryByPath(path);
        if (entry) {
          await zip.remove(entry);
          deleteDocumentViaBus(path, `Delete ${path}`);
        }
      }
      const nextManifest = {
        ...manifestData,
        modes: (manifestData.modes || []).filter(
          item => (typeof item === 'string' ? item : item.name) !== mode.name
        ),
      };
      await writeFile('manifest.json', JSON.stringify(nextManifest, null, 2));
      setManifestData(nextManifest);
      refreshPackageView();
      modals?.setSelectedMode?.(null);
      toast?.(`Deleted ${mode.name} mode`);
    },
    [
      deleteDocumentViaBus,
      findEntryByPath,
      manifestData,
      modals,
      refreshPackageView,
      toast,
      writeFile,
      zip,
    ]
  );

  const handleSaveShader = useCallback(
    async shaderData => {
      if (!zip || !manifestData) throw new Error('Open a package before editing shaders.');
      const path = shaderData.path || `shaders/${shaderData.name}.pxsl`;
      if (shaderData.previousPath && shaderData.previousPath !== path) {
        const previous = findEntryByPath(shaderData.previousPath);
        if (previous) await zip.remove(previous);
      }
      await writeFile(path, shaderData.source);

      const shaderPaths = (manifestData.shaders || []).map(item =>
        typeof item === 'string' ? item : item.path || item.name
      );
      const nextShaders = shaderPaths.filter(
        item => item && item !== shaderData.previousPath && item !== path
      );
      nextShaders.push(path);
      const nextManifest = { ...manifestData, shaders: nextShaders };
      await writeFile('manifest.json', JSON.stringify(nextManifest, null, 2));
      setManifestData(nextManifest);
      refreshPackageView();
      modals?.setSelectedShader?.(null);
      toast?.(`Saved ${path}`);
    },
    [findEntryByPath, manifestData, modals, refreshPackageView, toast, writeFile, zip]
  );

  const handleDeleteShader = useCallback(
    async shaderItem => {
      if (!zip || !manifestData) return;
      const path = shaderItem.path;
      if (path) {
        const entry = findEntryByPath(path);
        if (entry) {
          await zip.remove(entry);
          deleteDocumentViaBus(path, `Delete ${path}`);
        }
      }
      const nextManifest = {
        ...manifestData,
        shaders: (manifestData.shaders || []).filter(
          item => (typeof item === 'string' ? item : item.path || item.name) !== path
        ),
      };
      await writeFile('manifest.json', JSON.stringify(nextManifest, null, 2));
      setManifestData(nextManifest);
      refreshPackageView();
      modals?.setSelectedShader?.(null);
      toast?.(path ? `Deleted ${path}` : 'Deleted shader');
    },
    [
      deleteDocumentViaBus,
      findEntryByPath,
      manifestData,
      modals,
      refreshPackageView,
      toast,
      writeFile,
      zip,
    ]
  );

  const readMapSkybox = useCallback(
    async mapId => {
      const entry = findEntryByPath(`maps/${mapId}/map.json`);
      if (!entry) return { shader: '', texture: '', timeScale: 1, tint: null };
      const map = JSON.parse(await getData(entry, true));
      const rawSkybox = map.skybox;
      const skyboxObj =
        rawSkybox && typeof rawSkybox === 'object' && !Array.isArray(rawSkybox) ? rawSkybox : null;
      const texture = map.skyboxTexture || skyboxObj?.texture || '';
      const shader =
        map.skyboxShader ||
        (typeof rawSkybox === 'string' ? rawSkybox : '') ||
        skyboxObj?.shader ||
        skyboxObj?.preset ||
        skyboxObj?.id ||
        '';
      const rawScale = map.skyboxParams?.timeScale ?? skyboxObj?.timeScale;
      const parsedScale = Number(rawScale);
      const timeScale = Number.isFinite(parsedScale) ? parsedScale : 1;
      const tint = Array.isArray(map.skyboxParams?.tint)
        ? map.skyboxParams.tint
        : Array.isArray(skyboxObj?.tint)
          ? skyboxObj.tint
          : null;
      return { shader, texture, timeScale, tint };
    },
    [findEntryByPath, getData]
  );

  const handleApplySkybox = useCallback(
    async ({ mapId, shader, texture = null, timeScale, tint = null }) => {
      const path = `maps/${mapId}/map.json`;
      const entry = findEntryByPath(path);
      if (!entry) throw new Error(`Map not found in package: ${mapId}`);
      const current = JSON.parse(await getData(entry, true));
      const updated = { ...current };
      delete updated.skybox;
      if (texture) {
        updated.skyboxTexture = texture;
        updated.skyboxShader = 'texture';
      } else {
        delete updated.skyboxTexture;
        updated.skyboxShader = shader;
      }
      const nextParams = { ...(current.skyboxParams || {}) };
      if (timeScale !== undefined && Number(timeScale) !== 1) {
        nextParams.timeScale = Number(timeScale);
      } else {
        delete nextParams.timeScale;
      }
      if (Array.isArray(tint) && tint.length === 3) {
        nextParams.tint = tint;
      } else {
        delete nextParams.tint;
      }
      if (Object.keys(nextParams).length > 0) updated.skyboxParams = nextParams;
      else delete updated.skyboxParams;
      await writeFile(path, JSON.stringify(updated, null, 2));
      if (activeMapPath === path) setActiveMapData(updated);
      refreshPackageView();
      toast?.(`Applied ${texture || shader} skybox to ${mapId}`);
    },
    [activeMapPath, findEntryByPath, getData, refreshPackageView, toast, writeFile]
  );

  const handleApplyShaderToMap = useCallback(
    async ({ mapId, shaderPath, role = 'skybox' }) => {
      const path = `maps/${mapId}/map.json`;
      const entry = findEntryByPath(path);
      if (!entry) throw new Error(`Map not found in package: ${mapId}`);
      const current = JSON.parse(await getData(entry, true));
      const updated = { ...current };
      if (role === 'skybox') {
        delete updated.skybox;
        delete updated.skyboxTexture;
        updated.skyboxShader = shaderPath;
      } else {
        updated.postProcessing = {
          ...(current.postProcessing || {}),
          customShader: shaderPath,
        };
      }
      await writeFile(path, JSON.stringify(updated, null, 2));
      if (activeMapPath === path) setActiveMapData(updated);
      refreshPackageView();
      toast?.(
        role === 'skybox'
          ? `Applied ${shaderPath} as skybox on ${mapId}`
          : `Applied ${shaderPath} as custom post-FX on ${mapId}`
      );
    },
    [activeMapPath, findEntryByPath, getData, refreshPackageView, toast, writeFile]
  );

  const handleLoadPackageFile = useCallback(
    async file => {
      if (!file) return;
      if (/\.pxpack$/i.test(file.name)) {
        try {
          const loaded = await loadPack([file]);
          modals?.openPackImport?.(loaded);
          toast?.(`Loaded PixoPack: ${loaded.manifest?.name || file.name}`);
        } catch (err) {
          toast?.error?.(`Failed to open PixoPack: ${err.message || err}`);
        }
        return;
      }
      if (/\.pxa$/i.test(file.name)) {
        try {
          const buf = await file.arrayBuffer();
          modals?.setAvatarViewerData?.({ bytes: new Uint8Array(buf), fileName: file.name });
          modals?.setAvatarViewerOpen?.(true);
          toast?.(`Opened avatar: ${file.name}`);
        } catch (err) {
          toast?.(`Failed to open avatar: ${err.message}`);
        }
        return;
      }
      if (dirtyPathsRef.current.length > 0 && confirm) {
        const ok = await confirm(
          `You have ${dirtyPathsRef.current.length} unsaved file(s). Load "${file.name}" and discard unsaved changes?`
        );
        if (!ok) return;
      }
      try {
        const fs = await loadZipFile(file);
        resetTabsRef?.current?.();
        toolCore.store?.reset?.();
        setDirtyPaths([]);
        setZip(fs);
        setPendingPackageOverview(true);
        toast?.(`Loaded package: ${file.name}`);
      } catch (err) {
        toast?.(`Failed to load package: ${err.message}`);
      }
    },
    [confirm, loadZipFile, modals, resetTabsRef, toast, toolCore]
  );

  const handleAssetsDropFiles = useCallback(
    async files => {
      const fileList = Array.from(files);
      if (fileList.length === 0) return;
      const [first] = fileList;
      const isPackage = /\.(zip|pxz|pxa|pxpack)$/i.test(first.name);
      if (isPackage && fileList.length === 1) {
        await handleLoadPackageFile(first);
        return;
      }
      if (!zip) {
        toast?.('Load a package first, then drop files to add them.');
        return;
      }
      try {
        for (const f of fileList) {
          await zip.root.addFile(f);
        }
        setZip(Object.assign(Object.create(Object.getPrototypeOf(zip)), zip));
        toast?.(`Added ${fileList.length} file(s)`);
      } catch (err) {
        toast?.(`Failed to add files: ${err.message}`);
      }
    },
    [zip, handleLoadPackageFile, toast]
  );

  const handleCreateFileFromDialog = useCallback(
    async (name, content, extraFiles = [], manifestPatch = null) => {
      if (!zip) return;
      const clean = name.trim().replace(/^\/+/, '');
      try {
        if (findEntryByPath(clean)) {
          toast?.(`A file named "${clean}" already exists.`);
          return;
        }
        let finalContent = content || '';
        let finalExtras = Array.isArray(extraFiles) ? extraFiles : [];

        // Auto-detect actual project tileset, floor tile key, and mode when creating a new zone
        if (/^maps\/[^/]+\/map\.json$/i.test(clean) && typeof finalContent === 'string') {
          try {
            const mapObj = JSON.parse(finalContent);
            const currManifest = manifestDataRef.current || manifestData || {};
            const tilesetEntries = getZipEntries(zip).filter(e => !e.directory);
            const discoveredTilesets = tilesetEntries
              .map(e => (e.fullName || e.name || '').match(/^tilesets\/([^/]+)\/tileset\.json$/))
              .filter(Boolean)
              .map(m => m[1]);
            const availableTs = [
              ...(Array.isArray(currManifest.tilesets) ? currManifest.tilesets : []),
              ...discoveredTilesets,
            ].filter(Boolean);
            const existingMapEntry = tilesetEntries.find(e =>
              /^maps\/[^/]+\/map\.json$/i.test(e.fullName || e.name || '')
            );
            let existingMapObj = null;
            if (existingMapEntry) {
              try {
                const rawExisting = await getData(existingMapEntry, true);
                existingMapObj = JSON.parse(rawExisting || '{}');
              } catch {
                existingMapObj = null;
              }
            }
            if (
              (!mapObj.tileset || mapObj.tileset === 'default') &&
              !availableTs.includes('default')
            ) {
              mapObj.tileset =
                existingMapObj?.tileset || availableTs[0] || mapObj.tileset || 'default';
            }
            if (
              existingMapObj?.mode &&
              (!mapObj.mode ||
                (mapObj.mode === 'explore' &&
                  Array.isArray(currManifest.modes) &&
                  currManifest.modes.length > 0 &&
                  !currManifest.modes.includes('explore')))
            ) {
              mapObj.mode = existingMapObj.mode;
            }
            finalContent = JSON.stringify(mapObj, null, 2);

            // Pick actual floor tile key from the resolved tileset (case-preserving)
            let floorKey = null;
            if (mapObj.tileset) {
              const tsEntry =
                findEntryByPath(`tilesets/${mapObj.tileset}/tiles.json`) ||
                findEntryByPath(`tilesets/${mapObj.tileset}/tileset.json`);
              if (tsEntry) {
                try {
                  const tsRaw = await getData(tsEntry, true);
                  const tsJson = JSON.parse(tsRaw || '{}');
                  const keys = Object.keys(tsJson.tiles || tsJson || {});
                  floorKey =
                    keys.find(k => k.toLowerCase() === 'floor') ||
                    keys.find(k => /floor|grass|ground|stone|tile/i.test(k)) ||
                    keys[0] ||
                    null;
                } catch {
                  floorKey = null;
                }
              }
            }
            if (floorKey && floorKey !== 'floor') {
              finalExtras = finalExtras.map(extra => {
                if (extra?.path?.endsWith('/cells.json') && typeof extra.content === 'string') {
                  try {
                    const grid = JSON.parse(extra.content);
                    if (Array.isArray(grid)) {
                      const mapped = grid.map(row =>
                        Array.isArray(row) ? row.map(c => (c === 'floor' ? floorKey : c)) : row
                      );
                      return { ...extra, content: JSON.stringify(mapped) };
                    }
                  } catch {
                    return extra;
                  }
                }
                return extra;
              });
            }
          } catch {
            // Keep original dialog content if not parseable JSON
          }
        }

        await writeFile(clean, finalContent);
        for (const extra of finalExtras) {
          if (extra?.path) {
            await writeFile(extra.path, extra.content ?? '');
          }
        }
        const currManifestForPatch = manifestDataRef.current || manifestData;
        if (typeof manifestPatch === 'function' && currManifestForPatch) {
          const patch = manifestPatch(currManifestForPatch);
          if (patch && typeof patch === 'object') {
            const nextManifest = { ...currManifestForPatch, ...patch };
            await writeFile('manifest.json', JSON.stringify(nextManifest, null, 2));
            manifestDataRef.current = nextManifest;
            setManifestData(nextManifest);
          }
        }
        refreshPackageView();
        toast?.(`Created ${clean}`);
        const entry = findEntryByPath(clean);
        if (entry) openFileRef?.current?.(entry);
      } catch (err) {
        toast?.(`Failed to create file: ${err.message}`);
      }
    },
    [
      zip,
      findEntryByPath,
      writeFile,
      getData,
      manifestData,
      manifestDataRef,
      refreshPackageView,
      openFileRef,
      toast,
    ]
  );

  const handleImportFilesToFolder = useCallback(
    async (files, folder = '') => {
      if (!zip || !files?.length) return;
      const prefix = folder ? `${folder.replace(/\/+$/, '')}/` : '';
      const list = Array.from(files);
      const has3DModel = list.some(f => /\.(glb|gltf|obj|mtl)$/i.test(f.name));
      try {
        for (const f of list) {
          const isModelTex =
            prefix === 'models/' && has3DModel && /\.(png|jpe?g|webp)$/i.test(f.name);
          const targetPath = isModelTex ? `models/Textures/${f.name}` : `${prefix}${f.name}`;
          await writeFile(targetPath, f);
        }
        refreshPackageView();
        toast?.(`Imported ${list.length} asset(s) into ${prefix || 'package root'}`);
      } catch (err) {
        toast?.(`Failed to import assets: ${err.message}`);
      }
    },
    [zip, writeFile, refreshPackageView, toast]
  );

  const handleLoadTemplate = useCallback(
    async template => {
      if (!template) return;
      if (dirtyPathsRef.current.length > 0 && confirm) {
        const ok = await confirm(
          `You have ${dirtyPathsRef.current.length} unsaved file(s). Load "${template.name}" and discard unsaved changes?`
        );
        if (!ok) return;
      }
      try {
        const resolvedTemplate =
          template?.files || !template?.id ? template : await loadTemplateById(template.id);
        const files = resolvedTemplate?.files || null;
        if (!files || Object.keys(files).length === 0) {
          throw new Error(`Template "${template.name || template.id}" has no project files.`);
        }
        const fs = zipService.createZipFileSystem();
        const ensureDir = (root, segments) => {
          let node = root;
          for (const seg of segments) {
            if (!seg) continue;
            let child = node.children?.find(c => c.directory && c.name === seg);
            if (!child) child = node.addDirectory(seg);
            node = child;
          }
          return node;
        };
        for (const [rawPath, content] of Object.entries(files)) {
          const parts = rawPath.split('/').filter(Boolean);
          const fileName = parts.pop();
          if (!fileName) continue;
          const parent = ensureDir(fs.root, parts);
          if (
            typeof content === 'string' &&
            content.startsWith('data:') &&
            content.includes(';base64,')
          ) {
            parent.addData64URI(fileName, content);
          } else {
            const text = typeof content === 'string' ? content : JSON.stringify(content, null, 2);
            parent.addText(fileName, text);
          }
        }
        resetTabsRef?.current?.();
        toolCore.store?.reset?.();
        setDirtyPaths([]);
        sessionRef.current.zip = fs;
        let nextManifest = null;
        if (files['manifest.json'] && typeof files['manifest.json'] === 'object') {
          nextManifest = files['manifest.json'];
        } else if (typeof files['manifest.json'] === 'string') {
          try {
            nextManifest = JSON.parse(files['manifest.json']);
          } catch {
            nextManifest = null;
          }
        }
        if (nextManifest) {
          manifestDataRef.current = nextManifest;
          setManifestData(nextManifest);
        }
        const firstMap =
          Object.keys(files).find(p => p.startsWith('maps/') && p.endsWith('/map.json')) ||
          Object.keys(files).find(p => p.includes('map') && p.endsWith('.json')) ||
          null;
        setZip(fs);
        setPendingTemplateOpen({ fs, mapPath: firstMap });
        toast?.(`Loaded template: ${template.name || resolvedTemplate.name || template.id}`);
      } catch (err) {
        const msg = `Failed to load template: ${err?.message || err}`;
        if (typeof toast?.error === 'function') toast.error(msg);
        else toast?.(msg);
      }
    },
    [confirm, resetTabsRef, toast, toolCore]
  );

  const [templates, setTemplates] = useState([]);
  useEffect(() => {
    let alive = true;
    loadTemplatesIndex()
      .then(data => {
        if (alive && Array.isArray(data?.templates)) setTemplates(data.templates);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const handleCreateBlankProject = useCallback(async () => {
    let starter = null;
    try {
      starter = await loadTemplateById('blank');
    } catch {
      starter = null;
    }
    const starterMapPath = starter
      ? Object.keys(starter.files || {}).find(p => p.startsWith('maps/') && p.endsWith('/map.json'))
      : null;
    if (starter && starterMapPath) {
      const files = { ...starter.files };
      const starterZoneMatch = starterMapPath.match(/^maps\/([^/]+)\/map\.json$/);
      const starterZoneId = starterZoneMatch?.[1] || 'main';
      for (const p of Object.keys(files)) {
        if (p.startsWith('maps/') && !p.startsWith(`maps/${starterZoneId}/`)) {
          delete files[p];
        }
      }
      if (files['manifest.json'] && typeof files['manifest.json'] === 'object') {
        const mf = structuredClone(files['manifest.json']);
        mf.title = 'Empty Zone';
        mf.formatVersion = mf.formatVersion || '1.2.0';
        mf.initialZones = [starterZoneId];
        mf.maps = [starterZoneId];
        files['manifest.json'] = mf;
      }
      const map = structuredClone(files[starterMapPath]);
      map.sprites = (map.sprites || []).filter(s => s.bindCamera);
      map.portals = [];
      map.lights = [];
      map.objects = [];
      files[starterMapPath] = map;
      const cellsPath = starterMapPath.replace(/map\.json$/, 'cells.json');
      const prevCells = files[cellsPath];
      const h = Array.isArray(prevCells) ? prevCells.length : map.bounds?.[3] || 10;
      const w = Array.isArray(prevCells?.[0]) ? prevCells[0].length : map.bounds?.[2] || 10;
      files[cellsPath] = Array.from({ length: h }, () => Array(w).fill('FLOOR'));
      return await handleLoadTemplate({
        ...starter,
        id: 'blank-workspace',
        name: 'Empty Zone',
        files,
      });
    }
    const floorRow = Array(10).fill('FLOOR');
    const blank = {
      name: 'Blank Project',
      files: {
        'manifest.json': {
          title: 'My First World',
          version: '1.0.0',
          description: 'A new PixoSpritz game',
          author: '',
          format: 'spritz',
          formatVersion: '1.2.0',
          initialZones: ['main'],
          maps: ['main'],
          modes: ['explore'],
          tilesets: ['default'],
          scripts: ['scripts/main.pxs'],
          cutscenes: ['cutscenes/intro.pxc'],
        },
        'tilesets/default/tileset.json': {
          name: 'default',
          tileSize: 16,
          sheetSize: [64, 64],
          textures: { FLOOR: [0, 0], WALL: [1, 0] },
        },
        'tilesets/default/geometry.json': {
          FLAT: {
            vertices: [
              [
                [0, 0, 0],
                [1, 0, 0],
                [1, 1, 0],
              ],
              [
                [0, 0, 0],
                [1, 1, 0],
                [0, 1, 0],
              ],
            ],
            surfaces: [
              [
                [0, 0],
                [1, 0],
                [1, 1],
              ],
              [
                [0, 0],
                [1, 1],
                [0, 1],
              ],
            ],
          },
          BLOCK: {
            vertices: [
              [
                [0, 0, 1],
                [1, 0, 1],
                [1, 1, 1],
              ],
              [
                [0, 0, 1],
                [1, 1, 1],
                [0, 1, 1],
              ],
            ],
            surfaces: [
              [
                [0, 0],
                [1, 0],
                [1, 1],
              ],
              [
                [0, 0],
                [1, 1],
                [0, 1],
              ],
            ],
          },
        },
        'tilesets/default/tiles.json': {
          FLOOR: ['FLAT', 'FLOOR', 0],
          WALL: ['BLOCK', 'WALL', 0],
        },
        'maps/main/map.json': {
          id: 'main',
          name: 'Main Map',
          bounds: [0, 0, 10, 10],
          mode: 'explore',
          tileset: 'default',
          sprites: [],
          portals: [],
          lights: [],
          objects: [],
        },
        'maps/main/cells.json': Array.from({ length: 10 }, () => [...floorRow]),
        'modes/explore/mode.json': {
          name: 'explore',
          setup: 'setup.pxs',
          update: 'update.pxs',
        },
        'modes/explore/setup.pxs':
          '-- ============================================================================\n' +
          '-- Mode: Explore — Setup\n' +
          '-- Configures the 2.5HD camera, initializes starter flags, and opens the zone.\n' +
          '-- ============================================================================\n' +
          "pixos.register_mode('explore', {\n" +
          '  picker = false,\n' +
          '  setup = function()\n' +
          '    pixos.set_flag("world_started", true)\n' +
          '    pixos.camera_hd2d_preset()\n' +
          '    pixos.show_banner("EMPTY ZONE — READY TO BUILD", "#36cef0", 1400)\n' +
          '    return {}\n' +
          '  end,\n' +
          '  teardown = function() end,\n' +
          '})\n',
        'modes/explore/update.pxs':
          '-- ============================================================================\n' +
          '-- Mode: Explore — Per-Frame Update\n' +
          '-- Handles 8-directional movement when a player sprite exists in the zone.\n' +
          '-- ============================================================================\n' +
          'local MOVE_SPEED = 0.08\n' +
          'local DIAGONAL_NORM = 0.7071\n\n' +
          'return function(time, params)\n' +
          '  local heroPos = pixos.get_sprite_pos("avatar") or pixos.get_sprite_pos("player")\n' +
          '  if not heroPos then return end\n' +
          '  local heroId = pixos.get_sprite_pos("avatar") and "avatar" or "player"\n\n' +
          '  local moveX, moveY = 0, 0\n' +
          '  if pixos.input_down("right") or pixos.input_down("d") then moveX = moveX + 1 end\n' +
          '  if pixos.input_down("left") or pixos.input_down("a") then moveX = moveX - 1 end\n' +
          '  if pixos.input_down("down") or pixos.input_down("s") then moveY = moveY + 1 end\n' +
          '  if pixos.input_down("up") or pixos.input_down("w") then moveY = moveY - 1 end\n\n' +
          '  if moveX ~= 0 or moveY ~= 0 then\n' +
          '    local scale = (moveX ~= 0 and moveY ~= 0) and (MOVE_SPEED * DIAGONAL_NORM) or MOVE_SPEED\n' +
          '    pixos.move_sprite(heroId, moveX * scale, moveY * scale)\n' +
          '  end\n' +
          'end\n',
        'menus.json': {
          menus: {
            pause: {
              title: 'PAUSE MENU',
              items: [
                { id: 'resume', label: 'Resume', action: 'resume' },
                { id: 'save', label: 'Save / Load', action: 'open_saves' },
                { id: 'controls', label: 'Controls', action: 'open_controls' },
              ],
            },
          },
        },
        'cutscenes/intro.pxc':
          '# Opening Scene\n@transition fade_in [duration=400]\nHERO: "Ready to shape a brand-new PixoSpritz world!"\n@end\n',
        'scripts/main.pxs':
          '-- ============================================================================\n' +
          '-- Main Entry Script\n' +
          '-- Initializes world flags when the cartridge boots.\n' +
          '-- ============================================================================\n' +
          'pixos.set_flag("world_started", true)\n',
      },
    };
    return await handleLoadTemplate(blank);
  }, [handleLoadTemplate, templates]);

  const handleImportBakedSprite = useCallback(
    async ({ spriteId, pngBlob, spriteJson, pixoscriptDecl = null }) => {
      if (!zip) {
        toast?.warning?.('Open or create a package first to import baked sprites.');
        return;
      }
      const texPath = `textures/sprites/${spriteId}.png`;
      const jsonPath = `sprites/${spriteId}.json`;
      const pxsPath = `scripts/sprites/${spriteId}.pxs`;
      await writeFile(texPath, pngBlob);
      await writeFile(jsonPath, `${JSON.stringify(spriteJson, null, 2)}\n`);
      if (pixoscriptDecl) {
        await writeFile(pxsPath, pixoscriptDecl);
      }
      if (manifestData) {
        const nextSprites = Array.from(new Set([...(manifestData.sprites || []), spriteId]));
        const nextTextures = Array.from(new Set([...(manifestData.textures || []), texPath]));
        const nextScripts = pixoscriptDecl
          ? Array.from(new Set([...(manifestData.scripts || []), pxsPath]))
          : manifestData.scripts;
        const nextSpriteAnimations = {
          ...(manifestData.spriteAnimations || {}),
          [spriteId]: {
            config: jsonPath,
            texture: texPath,
            defaultAnimation: spriteJson?.defaultAnimation || 'idle',
            actions: spriteJson?.actions || {},
            animations: Object.keys(spriteJson?.animations || {}),
            ...(pixoscriptDecl ? { declaration: pxsPath } : {}),
          },
        };
        const nextManifest = {
          ...manifestData,
          sprites: nextSprites,
          textures: nextTextures,
          ...(nextScripts ? { scripts: nextScripts } : {}),
          spriteAnimations: nextSpriteAnimations,
        };
        await writeFile('manifest.json', `${JSON.stringify(nextManifest, null, 2)}\n`);
        setManifestData(nextManifest);
      }
      refreshPackageView();
      await buildAssetList(zip);
      const linkedCount = Object.keys(spriteJson?.actions || spriteJson?.animations || {}).length;
      toast?.success?.(
        `Imported baked sprite '${spriteId}' (${linkedCount} linked animations · ${jsonPath}${pixoscriptDecl ? ` + ${pxsPath}` : ''})`
      );
      const createdEntry = findEntryByPath(jsonPath);
      if (createdEntry && openFileRef?.current) {
        openFileRef.current(createdEntry);
      }
    },
    [
      zip,
      writeFile,
      manifestData,
      refreshPackageView,
      buildAssetList,
      toast,
      findEntryByPath,
      openFileRef,
    ]
  );

  const handleImportBakedLayerSet = useCallback(
    async ({ baseId, layers = [] }) => {
      if (!zip) {
        toast?.warning?.('Open or create a package first to import baked layers.');
        return;
      }
      const addedSprites = [];
      const addedTextures = [];
      const baseLayerRefs = [];

      for (const layer of layers) {
        const texPath = layer.isBody
          ? `textures/sprites/${layer.id}.png`
          : `textures/sprites/overlays/${layer.slot}/${layer.id}.png`;
        const jsonPath = layer.isBody
          ? `sprites/${layer.id}.json`
          : `sprites/overlays/${layer.slot}/${layer.id}.json`;

        await writeFile(texPath, layer.pngBlob);
        await writeFile(jsonPath, `${JSON.stringify(layer.spriteJson, null, 2)}\n`);
        addedTextures.push(texPath);
        if (layer.isBody) {
          addedSprites.push(layer.id);
        } else {
          baseLayerRefs.push({
            slot: layer.slot,
            src: layer.spriteJson?.src || `sprites/overlays/${layer.slot}/${layer.id}.png`,
            visible: true,
          });
        }
      }

      const bodyLayer = layers.find(l => l.isBody);
      if (bodyLayer && baseLayerRefs.length > 0) {
        const mergedJson = { ...bodyLayer.spriteJson, layers: baseLayerRefs };
        await writeFile(`sprites/${bodyLayer.id}.json`, `${JSON.stringify(mergedJson, null, 2)}\n`);
      }

      if (manifestData) {
        const nextManifest = {
          ...manifestData,
          sprites: Array.from(new Set([...(manifestData.sprites || []), ...addedSprites])),
          textures: Array.from(new Set([...(manifestData.textures || []), ...addedTextures])),
        };
        await writeFile('manifest.json', `${JSON.stringify(nextManifest, null, 2)}\n`);
        setManifestData(nextManifest);
      }

      refreshPackageView();
      await buildAssetList(zip);
      toast?.success?.(
        `Imported ${layers.length} modular sprite layer(s) for '${baseId}' into package.`
      );
    },
    [zip, writeFile, manifestData, refreshPackageView, buildAssetList, toast]
  );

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
    handleLoadPackageFile,
    handleAssetsDropFiles,
    handleSaveManifest,
    handleSaveManifestRef,
    handleSaveMode,
    handleDeleteMode,
    handleSaveShader,
    handleDeleteShader,
    readMapSkybox,
    handleApplySkybox,
    handleApplyShaderToMap,
    handleCreateFileFromDialog,
    handleImportFilesToFolder,
    handleLoadTemplate,
    handleCreateBlankProject,
    templates,
    handleImportBakedSprite,
    handleImportBakedLayerSet,
  };
}

export default useProjectLifecycle;
