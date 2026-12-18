import './App.css';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Button } from '@pixospritz/ui';
import LauncherView from './components/LauncherView.jsx';
import PlayingView from './components/PlayingView.jsx';
import {
  useCartridgeLoader,
  PHASE,
  isPlayableCartridgeUrl,
  isPixoPackFile,
  resolveViewportDimensions,
  basenameOf,
} from './hooks/useCartridgeLoader.js';
import {
  resolveManifestUrl,
  resolvePxzUrl,
  resolveEmbedMode,
  resolvePackageAssetUrl,
} from './manifestUrl.js';
import pkg from '../package.json';
import {
  loadMountedCardFromVault,
  saveMountedCardToVault,
  clearMountedCardFromVault,
  pushCardToCloud,
  pullCardFromCloud,
} from './memoryCardVault.js';

export { resolveViewportDimensions, isPlayableCartridgeUrl, isPixoPackFile };

// ECO-03: Prefer the console's own demo catalog (assembled at dist/demos/catalog.json).
// Website catalog URLs (/packages/demos/...) are deliberately excluded as fallback
// candidates so the console never silently loads the wrong catalog.
const DEMO_CATALOG_URLS = [
  '/demos/catalog.json', // Console's own catalog (absolute root path)
  '../demos/catalog.json', // Relative fallback from /console/
  './demos/catalog.json', // Relative fallback from dev server root
];

export { DEMO_CATALOG_URLS };

/**
 * Normalizes a catalog entry URL so `/packages/demos/` paths resolve relative to the console.
 * @param {string} raw - Raw catalog URL string.
 * @returns {string|null}
 */
function normalizeCatalogUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/packages/demos/')) {
    return `../demos/${trimmed.slice('/packages/demos/'.length)}`;
  }
  return trimmed;
}

/**
 * Normalizes catalog entries.
 * @param {Object} payload - Payload.
 * @returns {Array}
 */
function normalizeCatalogEntries(payload) {
  const raw = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.cartridges)
      ? payload.cartridges
      : [];
  return raw.map(entry => ({
    ...entry,
    pxzUrl: normalizeCatalogUrl(entry.pxzUrl || entry.archiveUrl || null),
    manifest: normalizeCatalogUrl(entry.manifest || entry.manifestUrl || null),
    genre: entry.genre || entry.category || 'Game',
  }));
}

/**
 * Gets studio URL.
 * @returns {string}
 */
function getStudioUrl() {
  if (typeof window !== 'undefined' && window.PixoSpritzConfig?.current?.editor) {
    return window.PixoSpritzConfig.current.editor;
  }
  if (typeof window !== 'undefined' && window.pixosDesktop) {
    return '../studio/index.html';
  }
  return '../editor/index.html';
}

/**
 * @returns {JSX.Element}
 */
function App() {
  const [manifestInput, setManifestInput] = useState('');
  const [standaloneMode, setStandaloneMode] = useState(false);
  const [embedMode] = useState(() =>
    typeof window !== 'undefined' ? resolveEmbedMode(window.location.search) : false
  );
  const [muted, setMuted] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [touchPadMode, setTouchPadMode] = useState('auto');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [demoCatalog, setDemoCatalog] = useState([]);
  const [catalogStatus, setCatalogStatus] = useState('loading');
  const [selectedGenre, setSelectedGenre] = useState('All');
  const [embedModalItem, setEmbedModalItem] = useState(null);
  const [copiedEmbed, setCopiedEmbed] = useState(null);
  const [activeAvatarName, setActiveAvatarName] = useState(null);
  const [cardAvatars, setCardAvatars] = useState([]);
  const [activeAvatarId, setActiveAvatarId] = useState(null);
  const [showSaveDrawer, setShowSaveDrawer] = useState(false);
  const [saveSlots, setSaveSlots] = useState([]);
  const [saveNotice, setSaveNotice] = useState('');
  const [launcherNotice, setLauncherNotice] = useState(null);
  const [accountSession, setAccountSession] = useState(() => {
    try {
      const raw = localStorage.getItem('pixospritz_account_session');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [hubAvailable, setHubAvailable] = useState(false);
  const avatarInputRef = useRef(null);
  const persistentAvatarBytesRef = useRef(null);
  const persistentAvatarNameRef = useRef(null);
  const engineRef = useRef(null);
  const mutedRef = useRef(muted);
  const dragDepthRef = useRef(0);
  const frameRef = useRef(null);

  mutedRef.current = muted;

  const {
    phase,
    setPhase,
    progress,
    problem,
    manifestUrl,
    activePxzUrl,
    activeManifest,
    manifestOk,
    gameFile,
    preValidatedArchive,
    gameTitle,
    viewport,
    requestId,
    loadManifest,
    loadPackage,
    loadRemotePackage,
    loadLocalPath,
    resetCartridge,
  } = useCartridgeLoader({ engineRef });

  const refreshSaveSlots = useCallback(engineOverride => {
    const engine = engineOverride || engineRef.current;
    if (!engine?.saveManager) {
      setSaveSlots([]);
      return;
    }
    try {
      engine.saveManager.loadMetadata?.();
      setSaveSlots(engine.saveManager.getSlots?.() || []);
    } catch {
      setSaveSlots([]);
    }
  }, []);

  const syncCardStateFromEngine = useCallback(async engine => {
    const mgr = engine?.avatarBundleManager;
    if (!mgr) return;
    const list = typeof mgr.listAvatars === 'function' ? mgr.listAvatars() : [];
    setCardAvatars(list);
    setActiveAvatarId(mgr.activeAvatarId || mgr.avatarDoc?.id || null);
    const activeName = mgr.avatarDoc?.name || persistentAvatarNameRef.current || null;
    if (activeName) {
      persistentAvatarNameRef.current = activeName;
      setActiveAvatarName(activeName);
    }
    if (typeof mgr.exportToBytes === 'function') {
      try {
        const bytes = await mgr.exportToBytes();
        if (bytes instanceof Uint8Array && bytes.length > 0) {
          persistentAvatarBytesRef.current = bytes;
          await saveMountedCardToVault(bytes, {
            cardId: mgr.cardDoc?.cardId || 'default-card',
            name: mgr.cardDoc?.name || 'PixoSpritz Memory Card',
            activeAvatarName: activeName,
          });
        }
      } catch {
        // Non-blocking vault persistence
      }
    }
  }, []);

  const applyAvatarToEngine = useCallback(
    async (engine, bytes, fallbackName = 'Portable Avatar') => {
      if (!engine?.loadByocAvatar || !(bytes instanceof Uint8Array) || bytes.length === 0) return;
      try {
        const res = await engine.loadByocAvatar(bytes);
        const mgr = engine.avatarBundleManager;
        const list = typeof mgr?.listAvatars === 'function' ? mgr.listAvatars() : [];
        setCardAvatars(list);
        setActiveAvatarId(mgr?.activeAvatarId || res.loaded?.avatarDoc?.id || null);
        if (res?.projection?.compatible) {
          const name = res.loaded?.avatarDoc?.name || fallbackName;
          persistentAvatarNameRef.current = name;
          setActiveAvatarName(name);
          setSaveNotice(`Loaded BYOC avatar: ${name}`);
        } else if (res.loaded?.saveCount > 0 && !res.loaded?.avatarDoc) {
          setSaveNotice(`Loaded Memory Card (${res.loaded.saveCount} save slots)`);
        } else {
          setSaveNotice(res?.projection?.reasons?.[0] || 'Avatar incompatible with this spritz.');
        }
        refreshSaveSlots(engine);
      } catch (err) {
        setSaveNotice(`Avatar load failed: ${err?.message || err}`);
      }
    },
    [refreshSaveSlots]
  );

  const loadAvatarBytes = useCallback(
    async (bytes, fallbackName = 'Portable Avatar') => {
      if (!(bytes instanceof Uint8Array) || bytes.length === 0) return;
      const cleanName = String(fallbackName || 'Portable Avatar').replace(/\.pxa$/i, '');
      persistentAvatarBytesRef.current = bytes;
      persistentAvatarNameRef.current = cleanName;
      setActiveAvatarName(cleanName);
      saveMountedCardToVault(bytes, { activeAvatarName: cleanName }).catch(() => {});

      const engine = engineRef.current;
      if (!engine?.loadByocAvatar) {
        setLauncherNotice({
          kind: 'info',
          message: `Avatar Memory Card "${cleanName}" (.pxa) inserted — it will carry into your next .pxz cartridge.`,
        });
        setSaveNotice(`Queued ${cleanName} (.pxa) — launch a spritz to apply.`);
        return;
      }
      await applyAvatarToEngine(engine, bytes, cleanName);
    },
    [applyAvatarToEngine]
  );

  const ejectAvatar = useCallback(() => {
    persistentAvatarBytesRef.current = null;
    persistentAvatarNameRef.current = null;
    setActiveAvatarName(null);
    setCardAvatars([]);
    setActiveAvatarId(null);
    clearMountedCardFromVault().catch(() => {});
    setLauncherNotice({
      kind: 'info',
      message: 'Ejected .pxa Avatar Memory Card.',
    });
  }, []);

  const handleEngineReady = useCallback(
    engine => {
      engineRef.current = engine;
      if (!engine) return;
      const sys = engine.audioSystem;
      if (sys?.setChannelMuted && mutedRef.current) {
        sys.setChannelMuted('master', true);
        sys.setChannelMuted('music', true);
        sys.setChannelMuted('sfx', true);
      }
      refreshSaveSlots(engine);
      engine.saveManager?.reconcileMetadataFromDb?.().then(() => refreshSaveSlots(engine));
      // Keep the Save Drawer in sync with engine-managed autosaves without a duplicate timer.
      if (typeof engine.on === 'function') {
        engine.on('save:completed', () => refreshSaveSlots(engine));
      } else if (typeof engine._callbackManager?.on === 'function') {
        engine._callbackManager.on('save:completed', () => refreshSaveSlots(engine));
      }
      if (persistentAvatarBytesRef.current) {
        applyAvatarToEngine(
          engine,
          persistentAvatarBytesRef.current,
          persistentAvatarNameRef.current || 'Portable Avatar'
        );
      }
    },
    [applyAvatarToEngine, refreshSaveSlots]
  );

  const loadLocalAvatarPath = useCallback(
    async filePath => {
      const desktop = typeof window !== 'undefined' ? window.pixosDesktop : null;
      if (!desktop?.readLocalFile || !filePath) return;
      try {
        const raw = await desktop.readLocalFile(filePath);
        const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
        await loadAvatarBytes(bytes, basenameOf(filePath));
      } catch (error) {
        setSaveNotice(`Desktop avatar read failed: ${error?.message || error}`);
      }
    },
    [loadAvatarBytes]
  );

  const handlePixoPackDetected = useCallback(fileName => {
    setLauncherNotice({
      kind: 'warning',
      message: `"${fileName}" is a PixoPack (.pxpack) for game designers in PixoSpritz Studio. Drop a .pxz Spritz cartridge to play or a .pxa Avatar memory card to load your character.`,
      studioUrl: getStudioUrl(),
    });
  }, []);

  const loadDemoCatalog = useCallback(async (isActive = () => true) => {
    setCatalogStatus('loading');
    for (const candidate of DEMO_CATALOG_URLS) {
      try {
        const res = await fetch(resolvePackageAssetUrl(candidate));
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || ct.includes('text/html')) continue;
        const payload = await res.json();
        const list = normalizeCatalogEntries(payload);
        if (isActive() && list.length > 0) {
          setDemoCatalog(prev => {
            const seen = new Set(list.map(d => d.id));
            const extras = prev.filter(d => d.id && !seen.has(d.id));
            return [...list, ...extras];
          });
          setCatalogStatus('ready');
          return;
        }
      } catch {
        // try next catalog path
      }
    }
    if (isActive()) {
      setCatalogStatus('error');
    }
  }, []);

  useEffect(() => {
    let active = true;
    const desktop = typeof window !== 'undefined' ? window.pixosDesktop : null;
    const unsub = desktop?.onLoadGame ? desktop.onLoadGame(p => loadLocalPath(p)) : null;
    const unsubAvatar = desktop?.onLoadAvatar
      ? desktop.onLoadAvatar(p => loadLocalAvatarPath(p))
      : null;

    // Restore previously mounted .pxa Memory Card from IndexedDB vault
    loadMountedCardFromVault()
      .then(rec => {
        if (!active || !rec?.bytes || persistentAvatarBytesRef.current) return;
        persistentAvatarBytesRef.current = rec.bytes;
        if (rec.activeAvatarName) {
          persistentAvatarNameRef.current = rec.activeAvatarName;
          setActiveAvatarName(rec.activeAvatarName);
        }
      })
      .catch(() => {});

    /**
     * Initializes and boots the runtime.
     * @returns {Promise<void>}
     */
    async function boot() {
      if (desktop?.getBundledGame) {
        try {
          const bundled = await desktop.getBundledGame();
          if (active && bundled?.path) {
            setStandaloneMode(true);
            await loadLocalPath(bundled.path);
            return;
          }
        } catch {
          // Fall through to normal launcher boot
        }
      }
      const pxzUrl = resolvePxzUrl();
      if (!active) return;
      if (pxzUrl) {
        await loadRemotePackage(pxzUrl);
        return;
      }
      const url = resolveManifestUrl();
      if (!active) return;
      if (url) {
        if (isPlayableCartridgeUrl(url)) {
          await loadRemotePackage(url);
        } else {
          await loadManifest(url);
        }
      } else {
        setPhase(PHASE.READY);
      }
    }

    loadDemoCatalog(() => active);

    (async () => {
      const apiBase = (typeof window !== 'undefined' && window.PIXOS_API_BASE) || '/api';
      try {
        const res = await fetch(`${apiBase}/store/catalog?type=game`);
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (active && res.ok && ct.includes('application/json')) {
          setHubAvailable(true);
          const payload = await res.json().catch(() => null);
          const remoteItems = Array.isArray(payload?.items)
            ? payload.items
            : Array.isArray(payload)
              ? payload
              : [];
          const normalizedRemote = remoteItems
            .filter(
              item =>
                item &&
                (item.pxzUrl ||
                  item.archiveUrl ||
                  item.downloadUrl ||
                  item.downloadPath ||
                  item.manifestUrl)
            )
            .map(item => ({
              id: item.slug || item.id,
              slug: item.slug || item.id,
              title: item.title || item.name || item.slug || item.id,
              description: item.description || item.summary || '',
              genre: item.genre || item.category || 'Community',
              pxzUrl: normalizeCatalogUrl(
                item.pxzUrl || item.archiveUrl || item.downloadUrl || item.downloadPath
              ),
              manifest: normalizeCatalogUrl(item.manifest || item.manifestUrl || null),
              author: item.author || item.creatorName || 'Community',
              community: true,
            }));
          if (normalizedRemote.length > 0) {
            setDemoCatalog(prev => {
              const seen = new Set(prev.map(d => d.id));
              const additions = normalizedRemote.filter(d => d.id && !seen.has(d.id));
              return additions.length > 0 ? [...prev, ...additions] : prev;
            });
            setCatalogStatus('ready');
          }
        }
      } catch {
        // Static/offline mode — Creator Portal account features stay hidden
      }

      // Validate stored account session against /api/auth/me when online
      try {
        const raw = localStorage.getItem('pixospritz_account_session');
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed?.token && parsed.token !== 'local-demo-token') {
          const meRes = await fetch(`${apiBase}/auth/me`, {
            headers: { Authorization: `Bearer ${parsed.token}` },
          });
          if (active && meRes.status === 401) {
            localStorage.removeItem('pixospritz_account_session');
            setAccountSession(null);
          } else if (active && meRes.ok) {
            const meData = await meRes.json().catch(() => null);
            if (meData?.user) {
              const refreshed = { user: meData.user, token: parsed.token };
              localStorage.setItem('pixospritz_account_session', JSON.stringify(refreshed));
              setAccountSession(refreshed);
            }
          }
        }
      } catch {
        // Offline or unreachable — keep cached session until server responds
      }
    })();

    boot();
    return () => {
      active = false;
      requestId.current += 1;
      if (typeof unsub === 'function') unsub();
      if (typeof unsubAvatar === 'function') unsubAvatar();
    };
  }, [
    loadDemoCatalog,
    loadLocalAvatarPath,
    loadLocalPath,
    loadManifest,
    loadRemotePackage,
    requestId,
    setPhase,
  ]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    const desktop = typeof window !== 'undefined' ? window.pixosDesktop : null;
    const unsubDesktopFs = desktop?.onFullscreenChange
      ? desktop.onFullscreenChange(next => setIsFullscreen(Boolean(next)))
      : null;
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      if (typeof unsubDesktopFs === 'function') unsubDesktopFs();
    };
  }, []);

  useEffect(() => {
    if (!showControls) return undefined;
    const onKeyDown = e => {
      if (e.key === 'Escape') setShowControls(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showControls]);

  // Autosave scheduling is owned by core-js SaveManager.configureFromManifest(saveConfig);
  // Console subscribes to 'save:completed' in handleEngineReady to refresh slot metadata.

  useEffect(() => {
    const onFederatedPortal = event => {
      const detail = event?.detail;
      if (!detail || !detail.worldId) return;
      if (detail.avatarBytes instanceof Uint8Array && detail.avatarBytes.length > 0) {
        persistentAvatarBytesRef.current = detail.avatarBytes;
        const avatarLabel =
          detail.avatarName || persistentAvatarNameRef.current || 'Portable Avatar';
        persistentAvatarNameRef.current = avatarLabel;
        setActiveAvatarName(avatarLabel);
      }
      const worldKey = String(detail.worldId).trim().toLowerCase();
      const catalogMatch = demoCatalog.find(
        d =>
          String(d.id || '').toLowerCase() === worldKey ||
          String(d.slug || '').toLowerCase() === worldKey ||
          (Array.isArray(d.aliases) && d.aliases.some(a => String(a).toLowerCase() === worldKey)) ||
          (typeof d.pxzUrl === 'string' && d.pxzUrl.toLowerCase().includes(`/${worldKey}/`))
      );
      const targetUrl =
        detail.packageUrl ||
        catalogMatch?.pxzUrl ||
        `../demos/${encodeURIComponent(detail.worldId)}/${encodeURIComponent(detail.worldId)}.pxz`;
      setSaveNotice(`Traveling through federated portal to ${detail.worldId}…`);
      loadRemotePackage(targetUrl);
    };
    window.addEventListener('pixos:federated-portal', onFederatedPortal);
    return () => window.removeEventListener('pixos:federated-portal', onFederatedPortal);
  }, [demoCatalog, loadRemotePackage]);

  const ownedSpritzIds = useMemo(() => {
    const set = new Set();
    for (const id of accountSession?.user?.purchasedItemIds || []) {
      set.add(id);
      set.add(String(id).replace(/^game-/, ''));
    }
    return set;
  }, [accountSession]);

  const genres = useMemo(() => {
    const set = new Set(demoCatalog.map(d => d.genre).filter(Boolean));
    return accountSession?.user
      ? ['All', 'My Library', ...Array.from(set)]
      : ['All', ...Array.from(set)];
  }, [demoCatalog, accountSession]);

  const filteredCatalog = useMemo(() => {
    if (selectedGenre === 'All') return demoCatalog;
    if (selectedGenre === 'My Library') {
      return demoCatalog.filter(
        d => ownedSpritzIds.has(d.id) || ownedSpritzIds.has(`game-${d.id}`)
      );
    }
    return demoCatalog.filter(d => d.genre === selectedGenre);
  }, [demoCatalog, selectedGenre, ownedSpritzIds]);

  const signInAccount = useCallback((user, token = null) => {
    const next = user && token ? { user, token } : null;
    setAccountSession(next);
    try {
      if (next) localStorage.setItem('pixospritz_account_session', JSON.stringify(next));
      else localStorage.removeItem('pixospritz_account_session');
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    const sys = engineRef.current?.audioSystem;
    if (sys?.setChannelMuted) {
      sys.setChannelMuted('master', next);
      sys.setChannelMuted('music', next);
      sys.setChannelMuted('sfx', next);
    }
  };

  const toggleFullscreen = async () => {
    const desktop = typeof window !== 'undefined' ? window.pixosDesktop : null;
    if (desktop?.toggleFullscreen) {
      const next = await desktop.toggleFullscreen();
      setIsFullscreen(Boolean(next));
      return;
    }
    const target = frameRef.current || document.documentElement;
    if (!document.fullscreenElement && target?.requestFullscreen) {
      await target.requestFullscreen().catch(() => {});
    } else if (document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen().catch(() => {});
    }
  };

  const handleCopyEmbed = async (text, kind = 'iframe') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedEmbed(kind);
      setTimeout(() => setCopiedEmbed(prev => (prev === kind ? null : prev)), 1800);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  };

  const handleLoadAvatarFile = async file => {
    if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await loadAvatarBytes(bytes, file.name);
    } catch (err) {
      setSaveNotice(`Avatar load failed: ${err?.message || err}`);
    }
  };

  const handleSelectAvatarSlot = async avatarId => {
    const engine = engineRef.current;
    const mgr = engine?.avatarBundleManager;
    if (!mgr?.selectAvatar?.(avatarId)) return;
    const projection =
      typeof engine.applyActiveByocToWorld === 'function'
        ? await engine.applyActiveByocToWorld()
        : mgr.projectForGame(
            engine.spritz?.manifest || { byoc: { enabled: true, policy: 'base-only' } }
          );
    if (projection?.compatible && projection.character) {
      setSaveNotice(`Switched active BYOC avatar to ${projection.character.name}`);
    } else {
      setSaveNotice(projection?.reasons?.[0] || `Selected ${avatarId} on Memory Card`);
    }
    await syncCardStateFromEngine(engine);
  };

  const handleQuickSaveSlot = async (slotId, isOverwrite = false, opts = {}) => {
    const engine = engineRef.current;
    if (!engine?.saveManager) return;
    if (isOverwrite && !opts.confirmed) {
      setShowSaveDrawer(true);
      setSaveNotice(`Confirm overwrite in the Saves drawer to replace Slot ${slotId}.`);
      return;
    }
    const ok = await engine.saveManager.saveGame(slotId, `Slot ${slotId}`);
    refreshSaveSlots(engine);
    if (ok) await syncCardStateFromEngine(engine);
    setSaveNotice(ok ? `Saved to Slot ${slotId} (.pxa Memory Card)` : 'Save failed');
  };

  const handleLoadSaveSlot = async slotId => {
    const engine = engineRef.current;
    if (!engine?.saveManager) return;
    const ok = await engine.saveManager.loadGame(slotId);
    const label = slotId === 0 ? 'Autosave (Slot 0)' : `Slot ${slotId}`;
    setSaveNotice(ok ? `Loaded ${label}` : `No valid save in ${label}`);
  };

  const handleDeleteSaveSlot = async slotId => {
    const engine = engineRef.current;
    if (!engine?.saveManager) return;
    const ok = await engine.saveManager.deleteSave(slotId);
    refreshSaveSlots(engine);
    if (ok) await syncCardStateFromEngine(engine);
    const label = slotId === 0 ? 'Autosave (Slot 0)' : `Slot ${slotId}`;
    setSaveNotice(ok ? `Deleted ${label}` : `Failed to delete ${label}`);
  };

  const handleExportUpdatedPxa = async () => {
    const mgr = engineRef.current?.avatarBundleManager;
    if (!mgr?.exportToBytes) return;
    const bytes = await mgr.exportToBytes();
    persistentAvatarBytesRef.current = bytes;
    await saveMountedCardToVault(bytes, {
      cardId: mgr.cardDoc?.cardId || 'default-card',
      name: mgr.cardDoc?.name || 'PixoSpritz Memory Card',
      activeAvatarName: mgr.avatarDoc?.name || activeAvatarName,
    });
    const fileId = mgr.avatarDoc?.id || mgr.cardDoc?.cardId || 'memory-card';
    const desktop = typeof window !== 'undefined' ? window.pixosDesktop : null;
    if (desktop?.writeAvatar) {
      try {
        await desktop.writeAvatar(fileId, bytes, 'pxa');
        setSaveNotice(`Saved updated ${fileId}.pxa to Desktop Library`);
        return;
      } catch {
        // Fall back to browser download
      }
    }
    const blob = new Blob([bytes], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileId}.pxa`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setSaveNotice(`Exported updated ${fileId}.pxa`);
  };

  const handlePushCloudCard = async () => {
    const token = accountSession?.token;
    const mgr = engineRef.current?.avatarBundleManager;
    if (!token || !mgr?.exportToBytes) return;
    const apiBase = (typeof window !== 'undefined' && window.PIXOS_API_BASE) || '/api';
    try {
      const bytes = await mgr.exportToBytes();
      const cardId = mgr.cardDoc?.cardId || 'default-card';
      const res = await pushCardToCloud(apiBase, token, cardId, bytes, {
        name: mgr.cardDoc?.name || 'PixoSpritz Memory Card',
        activeAvatarId: mgr.activeAvatarId,
        avatarCount: mgr.avatars?.size || 0,
        saveCount: mgr.saves?.size || 0,
      });
      setSaveNotice(res.ok ? `Synced ${cardId}.pxa to Cloud` : res.error || 'Cloud sync failed');
    } catch (err) {
      setSaveNotice(err?.message || 'Cloud sync failed');
    }
  };

  const handlePullCloudCard = async () => {
    const token = accountSession?.token;
    if (!token) return;
    const apiBase = (typeof window !== 'undefined' && window.PIXOS_API_BASE) || '/api';
    const cardId = engineRef.current?.avatarBundleManager?.cardDoc?.cardId || 'default-card';
    try {
      const res = await pullCardFromCloud(apiBase, token, cardId);
      if (!res.ok || !res.bytes) {
        setSaveNotice(res.error || 'No cloud Memory Card found');
        return;
      }
      await loadAvatarBytes(res.bytes, `${cardId}.pxa`);
      setSaveNotice(`Pulled ${cardId}.pxa from Cloud`);
    } catch (err) {
      setSaveNotice(err?.message || 'Cloud pull failed');
    }
  };

  const returnToLauncher = useCallback(async () => {
    // Await .pxa export before tearing down the engine so avatar state carries across worlds
    const mgr = engineRef.current?.avatarBundleManager;
    if (mgr?.avatarDoc && typeof mgr.exportToBytes === 'function') {
      try {
        const bytes = await mgr.exportToBytes();
        if (bytes instanceof Uint8Array && bytes.length > 0) {
          persistentAvatarBytesRef.current = bytes;
        }
      } catch {
        // Proceed back to launcher even if avatar export fails
      }
    }
    resetCartridge();
    setShowControls(false);
    setShowSaveDrawer(false);
    setSaveSlots([]);
    setSaveNotice('');
  }, [resetCartridge]);

  const handlePickLocalFile = file => {
    if (!file) return;
    if (isPixoPackFile(file.name)) {
      handlePixoPackDetected(file.name);
    } else if (/\.pxa$/i.test(file.name)) {
      handleLoadAvatarFile(file);
    } else if (/\.(pxz|zip)$/i.test(file.name)) {
      loadPackage(file);
    }
  };

  const handleDragEnter = event => {
    event.preventDefault();
    dragDepthRef.current += 1;
    setDragActive(true);
  };

  const handleDragLeave = event => {
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragActive(false);
  };

  const handleDrop = event => {
    event.preventDefault();
    dragDepthRef.current = 0;
    setDragActive(false);
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    handlePickLocalFile(file);
  };

  const loading = phase === PHASE.FETCHING || phase === PHASE.VALIDATING || phase === PHASE.IDLE;
  const isIndeterminate = progress === null;
  const maxSaveSlots =
    Number(activeManifest?.saveConfig?.slots ?? activeManifest?.saveConfig?.maxSlots) || 3;
  const isChromeless = standaloneMode || embedMode;

  return (
    <div
      className={`App${isChromeless ? ' is-standalone' : ''}${embedMode ? ' is-embed' : ''}${dragActive ? ' is-drag-active' : ''}`}
      onDragEnter={handleDragEnter}
      onDragOver={e => e.preventDefault()}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={avatarInputRef}
        type="file"
        accept=".pxa,.zip"
        hidden
        onChange={e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) handleLoadAvatarFile(f);
        }}
      />

      {loading && (
        <div className="loading-screen">
          <div className="loading-logo">
            <span className="logo-pixos">Pixo</span>
            <span className="logo-spritz">Spritz</span>
          </div>
          <div className="loading-bar">
            <div
              className={`loading-progress${isIndeterminate ? ' is-indeterminate' : ''}`}
              style={isIndeterminate ? undefined : { width: `${progress}%` }}
            />
          </div>
          <div className="loading-text">
            {phase === PHASE.FETCHING &&
              (progress !== null ? `FETCHING CARTRIDGE... ${progress}%` : 'FETCHING CARTRIDGE...')}
            {phase === PHASE.VALIDATING && 'VALIDATING GAME PACKAGE...'}
            {phase === PHASE.IDLE && 'INITIALIZING CONSOLE...'}
          </div>
        </div>
      )}

      {phase === PHASE.ERROR && problem && (
        <main className="launcher-shell">
          <div className="loading-logo">
            <span className="logo-pixos">Pixo</span>
            <span className="logo-spritz">Spritz</span>
          </div>
          <div className="error-panel" role="alert">
            <div className="error-code">{problem.code}</div>
            <div className="error-message">{problem.message}</div>
            {problem.issues && (
              <ul className="error-issues">
                {problem.issues
                  .filter(issue => issue.severity === 'error')
                  .slice(0, 12)
                  .map((issue, index) => (
                    <li key={`${issue.code}-${index}`}>
                      <code>{issue.code}</code> {issue.path}: {issue.message}
                    </li>
                  ))}
              </ul>
            )}
            <div className="error-actions">
              <Button
                variant="primary"
                className="launcher-button"
                onClick={() => {
                  if (activePxzUrl) void loadRemotePackage(activePxzUrl);
                  else if (manifestUrl) void loadManifest(manifestUrl);
                  else window.location.reload();
                }}
              >
                Retry
              </Button>
              {!isChromeless && (
                <Button
                  variant="secondary"
                  className="launcher-button secondary"
                  onClick={returnToLauncher}
                >
                  Back to game library
                </Button>
              )}
            </div>
          </div>
        </main>
      )}

      {phase === PHASE.READY && !manifestOk && (
        <LauncherView
          hubAvailable={hubAvailable}
          accountSession={accountSession}
          activeAvatarName={activeAvatarName}
          launcherNotice={launcherNotice}
          onDismissNotice={() => setLauncherNotice(null)}
          onTriggerAvatarPicker={() => avatarInputRef.current?.click()}
          onEjectAvatar={ejectAvatar}
          onOpenAccount={() => setShowAccountModal(true)}
          demoCatalog={demoCatalog}
          catalogStatus={catalogStatus}
          onRetryCatalog={() => loadDemoCatalog()}
          genres={genres}
          selectedGenre={selectedGenre}
          onSelectGenre={setSelectedGenre}
          filteredCatalog={filteredCatalog}
          ownedSpritzIds={ownedSpritzIds}
          onPlayRemote={loadRemotePackage}
          onPlayManifest={loadManifest}
          onOpenEmbed={demo => {
            setCopiedEmbed(null);
            setEmbedModalItem(demo);
          }}
          onPickLocalFile={handlePickLocalFile}
          onPixoPackDetected={handlePixoPackDetected}
          manifestInput={manifestInput}
          onManifestInputChange={setManifestInput}
          embedModalItem={embedModalItem}
          copiedEmbed={copiedEmbed}
          onCopyEmbed={handleCopyEmbed}
          onCloseEmbed={() => setEmbedModalItem(null)}
          showAccountModal={showAccountModal}
          onSignInAccount={signInAccount}
          onViewLibrary={() => {
            setSelectedGenre('My Library');
            setShowAccountModal(false);
          }}
          onSignOutAccount={() => {
            const token = accountSession?.token;
            if (token && token !== 'local-demo-token') {
              const apiBase = (typeof window !== 'undefined' && window.PIXOS_API_BASE) || '/api';
              fetch(`${apiBase}/auth/logout`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
              }).catch(() => {});
            }
            signInAccount(null);
            setSelectedGenre('All');
            setShowAccountModal(false);
          }}
          onCloseAccount={() => setShowAccountModal(false)}
        />
      )}

      {phase === PHASE.READY && manifestOk && (
        <PlayingView
          frameRef={frameRef}
          version={pkg.version}
          gameTitle={gameTitle}
          activeManifest={activeManifest}
          viewport={viewport}
          manifestUrl={manifestUrl}
          activePxzUrl={activePxzUrl}
          gameFile={gameFile}
          preValidatedArchive={preValidatedArchive}
          isChromeless={isChromeless}
          embedMode={embedMode}
          standaloneMode={standaloneMode}
          muted={muted}
          onToggleMute={toggleMute}
          touchPadMode={touchPadMode}
          onToggleTouchPad={() =>
            setTouchPadMode(v => (v === 'auto' ? true : v === true ? false : 'auto'))
          }
          isFullscreen={isFullscreen}
          onToggleFullscreen={toggleFullscreen}
          showSaveDrawer={showSaveDrawer}
          onToggleSaveDrawer={() => {
            setShowControls(false);
            setShowSaveDrawer(v => {
              const next = !v;
              if (next) refreshSaveSlots();
              return next;
            });
          }}
          showControls={showControls}
          onToggleControls={() => {
            setShowSaveDrawer(false);
            setShowControls(v => !v);
          }}
          saveSlots={saveSlots}
          maxSaveSlots={maxSaveSlots}
          activeAvatarName={activeAvatarName}
          cardAvatars={cardAvatars}
          activeAvatarId={activeAvatarId}
          accountSignedIn={Boolean(
            accountSession?.token && accountSession.token !== 'local-demo-token'
          )}
          saveNotice={saveNotice}
          onSaveSlot={handleQuickSaveSlot}
          onLoadSlot={handleLoadSaveSlot}
          onDeleteSlot={handleDeleteSaveSlot}
          onSelectAvatar={handleSelectAvatarSlot}
          onTriggerAvatarPicker={() => avatarInputRef.current?.click()}
          onExportPxa={handleExportUpdatedPxa}
          onPushCloudCard={handlePushCloudCard}
          onPullCloudCard={handlePullCloudCard}
          onCloseSaveDrawer={() => setShowSaveDrawer(false)}
          onCloseControls={() => setShowControls(false)}
          onReturnToLauncher={returnToLauncher}
          onEngineReady={handleEngineReady}
        />
      )}
    </div>
  );
}

export default App;
