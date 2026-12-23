import './App.css';
import { useState, useEffect, useRef, useCallback } from 'react';
import { Button } from '@pixospritz/ui';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import LauncherView from './components/LauncherView.jsx';
import PlayingView from './components/PlayingView.jsx';
import {
  useCartridgeLoader,
  PHASE,
  isPlayableCartridgeUrl,
  isPixoPackFile,
  resolveViewportDimensions,
} from './hooks/useCartridgeLoader.js';
import { useDemoCatalog, DEMO_CATALOG_URLS } from './hooks/useDemoCatalog.js';
import { useAccountSession } from './hooks/useAccountSession.js';
import { useMemoryCardVault } from './hooks/useMemoryCardVault.js';
import { resolveManifestUrl, resolvePxzUrl, resolveEmbedMode } from './manifestUrl.js';
import pkg from '../package.json';
import { loadMountedCardFromVault } from './memoryCardVault.js';

export { resolveViewportDimensions, isPlayableCartridgeUrl, isPixoPackFile };

export { DEMO_CATALOG_URLS };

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
 * Resolves the canonical Ecosystem API base URL across Website and Console.
 * @returns {string}
 */
function getApiBase() {
  if (typeof window === 'undefined') return '/api';
  return window.PixoSpritzConfig?.current?.apiBase || window.PIXOS_API_BASE || '/api';
}

/**
 * @returns {JSX.Element}
 */
function App() {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('pixospritz_theme') || 'light';
    } catch {
      return 'light';
    }
  });
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('pixospritz_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);
  const handleToggleTheme = useCallback(() => {
    setTheme(prev => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const [recentCartridges, setRecentCartridges] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('pixospritz_recent_cartridges') || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const recordRecentCartridge = useCallback(entry => {
    if (!entry || (!entry.pxzUrl && !entry.manifest)) return;
    setRecentCartridges(prev => {
      const key = entry.pxzUrl || entry.manifest;
      const next = [
        {
          id: entry.id || key,
          title: entry.title || entry.label || entry.id || 'Cartridge',
          genre: entry.genre || '2.5HD Cartridge',
          pxzUrl: entry.pxzUrl || null,
          manifest: entry.manifest || null,
          lastPlayedAt: Date.now(),
        },
        ...prev.filter(item => (item.pxzUrl || item.manifest) !== key),
      ].slice(0, 8);
      try {
        localStorage.setItem('pixospritz_recent_cartridges', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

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
  const {
    accountSession,
    setAccountSession,
    showAccountModal,
    setShowAccountModal,
    signInAccount,
  } = useAccountSession();
  const apiBase = getApiBase();
  const {
    officialDemos,
    communityCatalog,
    communityTotal,
    communityHasMore,
    communityLoading,
    demoCatalog,
    catalogStatus,
    catalogTab,
    setCatalogTab,
    selectedGenre,
    setSelectedGenre,
    searchQuery,
    setSearchQuery,
    selectedMedium,
    setSelectedMedium,
    selectedSort,
    setSelectedSort,
    pocketOnly,
    setPocketOnly,
    genres,
    filteredCatalog,
    ownedSpritzIds,
    loadDemoCatalog,
    fetchCommunityPage,
    loadMoreCommunity,
  } = useDemoCatalog({ accountSession, apiBase });
  const [embedModalItem, setEmbedModalItem] = useState(null);
  const [copiedEmbed, setCopiedEmbed] = useState(null);
  const [showSaveDrawer, setShowSaveDrawer] = useState(false);
  const [launcherNotice, setLauncherNotice] = useState(null);
  const [hubAvailable, setHubAvailable] = useState(false);
  const engineRef = useRef(null);
  const {
    activeAvatarName,
    setActiveAvatarName,
    cardName,
    cardAvatars,
    cardSaves,
    inspectCardBytes,
    activeAvatarId,
    saveSlots,
    setSaveSlots,
    saveNotice,
    setSaveNotice,
    avatarInputRef,
    persistentAvatarBytesRef,
    persistentAvatarNameRef,
    refreshSaveSlots,
    applyAvatarToEngine,
    ejectAvatar,
    loadLocalAvatarPath,
    handleLoadAvatarFile,
    handleSelectAvatarSlot,
    handleQuickSaveSlot,
    handleLoadSaveSlot,
    handleDeleteSaveSlot,
    handleExportUpdatedPxa,
    handlePushCloudCard,
    handlePullCloudCard,
  } = useMemoryCardVault({
    engineRef,
    accountSession,
    getApiBase,
    setLauncherNotice,
    setShowSaveDrawer,
  });
  const saveCompletedUnsubRef = useRef(null);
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

  const handleEngineReady = useCallback(
    engine => {
      if (typeof saveCompletedUnsubRef.current === 'function') {
        saveCompletedUnsubRef.current();
        saveCompletedUnsubRef.current = null;
      }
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
      // Keep the Save Drawer in sync with engine-managed autosaves without leaking listeners.
      if (typeof engine.on === 'function') {
        const onSave = () => refreshSaveSlots(engine);
        const unsub = engine.on('save:completed', onSave);
        saveCompletedUnsubRef.current =
          typeof unsub === 'function' ? unsub : () => engine.off?.('save:completed', onSave);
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

  const handlePixoPackDetected = useCallback(fileName => {
    setLauncherNotice({
      kind: 'warning',
      message: `"${fileName}" is a PixoPack (.pxpack) for game designers in PixoSpritz Studio. Drop a .pxz Spritz cartridge to play or a .pxa Avatar memory card to load your character.`,
      studioUrl: getStudioUrl(),
    });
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
        void inspectCardBytes(rec.bytes, rec.name || rec.activeAvatarName || null);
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
          const bundledPath = typeof bundled === 'string' ? bundled : bundled?.path;
          if (active && bundledPath) {
            setStandaloneMode(true);
            await loadLocalPath(bundledPath);
            return;
          }
        } catch {
          // Fall through to normal launcher boot
        }
      }
      if (desktop?.getPendingFiles) {
        try {
          const pending = await desktop.getPendingFiles();
          if (active && pending?.avatar) {
            await loadLocalAvatarPath(pending.avatar);
          }
          if (active && pending?.game) {
            await loadLocalPath(pending.game);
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
      const result = await fetchCommunityPage({ isActive: () => active });
      if (active) {
        if (result.available) {
          setHubAvailable(true);
          if (result.count === 0) {
            setCatalogTab('official');
          }
        } else {
          setCatalogTab('official');
        }
      }

      // Restore session via HttpOnly cookie SSO (Website) or Tauri Bearer token and sync /api/library
      try {
        const raw = localStorage.getItem('pixospritz_account_session');
        const parsed = raw ? JSON.parse(raw) : null;
        const hasBearer = Boolean(parsed?.token && parsed.token !== 'local-demo-token');
        const authHeaders = hasBearer ? { Authorization: `Bearer ${parsed.token}` } : undefined;
        const [meRes, libRes] = await Promise.all([
          fetch(`${apiBase}/auth/me`, { credentials: 'same-origin', headers: authHeaders }),
          fetch(`${apiBase}/library`, { credentials: 'same-origin', headers: authHeaders }).catch(
            () => null
          ),
        ]);
        if (active && meRes.status === 401) {
          if (parsed?.token !== 'local-demo-token') {
            localStorage.removeItem('pixospritz_account_session');
            setAccountSession(null);
          }
        } else if (active && meRes.ok) {
          const meData = await meRes.json().catch(() => null);
          const libData = libRes && libRes.ok ? await libRes.json().catch(() => null) : null;
          if (meData?.user) {
            const entitlementIds = Array.isArray(libData?.entitlements)
              ? libData.entitlements.map(e => e.itemId).filter(Boolean)
              : [];
            const mergedOwned = Array.from(
              new Set([...(meData.user.purchasedItemIds || []), ...entitlementIds])
            );
            const refreshed = {
              user: { ...meData.user, purchasedItemIds: mergedOwned },
              token: hasBearer ? parsed.token : null,
            };
            localStorage.setItem('pixospritz_account_session', JSON.stringify(refreshed));
            setAccountSession(refreshed);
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
    apiBase,
    fetchCommunityPage,
    loadDemoCatalog,
    loadLocalAvatarPath,
    loadLocalPath,
    loadManifest,
    loadRemotePackage,
    requestId,
    setAccountSession,
    setActiveAvatarName,
    setCatalogTab,
    setPhase,
  ]);

  const hasMountedDiscoveryRef = useRef(false);
  useEffect(() => {
    if (!hasMountedDiscoveryRef.current) {
      hasMountedDiscoveryRef.current = true;
      return undefined;
    }
    if (!hubAvailable || catalogTab !== 'community') return undefined;
    let active = true;
    const timer = setTimeout(() => {
      void fetchCommunityPage({
        q: searchQuery,
        medium: selectedMedium,
        sort: selectedSort,
        pocketReady: pocketOnly,
        isActive: () => active,
      });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    catalogTab,
    fetchCommunityPage,
    hubAvailable,
    pocketOnly,
    searchQuery,
    selectedMedium,
    selectedSort,
  ]);

  useEffect(() => {
    let raf1 = null;
    let raf2 = null;
    const cancelPending = () => {
      if (typeof cancelAnimationFrame === 'function') {
        if (raf1 !== null) cancelAnimationFrame(raf1);
        if (raf2 !== null) cancelAnimationFrame(raf2);
      }
      raf1 = null;
      raf2 = null;
    };
    const syncResize = () => {
      const run = () => engineRef.current?.handleResize?.();
      cancelPending();
      if (typeof requestAnimationFrame === 'function') {
        raf1 = requestAnimationFrame(() => {
          raf1 = null;
          run();
          raf2 = requestAnimationFrame(() => {
            raf2 = null;
            run();
          });
        });
      } else {
        run();
      }
    };
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement || document.webkitFullscreenElement));
      syncResize();
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    window.addEventListener('orientationchange', syncResize);
    const desktop = typeof window !== 'undefined' ? window.pixosDesktop : null;
    const unsubDesktopFs = desktop?.onFullscreenChange
      ? desktop.onFullscreenChange(next => {
          setIsFullscreen(Boolean(next));
          syncResize();
        })
      : null;
    return () => {
      cancelPending();
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
      window.removeEventListener('orientationchange', syncResize);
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
  }, [
    demoCatalog,
    loadRemotePackage,
    persistentAvatarBytesRef,
    persistentAvatarNameRef,
    setActiveAvatarName,
    setSaveNotice,
  ]);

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
      engineRef.current?.handleResize?.();
      return;
    }
    const target = frameRef.current || document.documentElement;
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (!fsEl) {
      const requestFs = target?.requestFullscreen || target?.webkitRequestFullscreen;
      if (requestFs) {
        await Promise.resolve(requestFs.call(target)).catch(() => {});
      }
    } else {
      const exitFs = document.exitFullscreen || document.webkitExitFullscreen;
      if (exitFs) {
        await Promise.resolve(exitFs.call(document)).catch(() => {});
      }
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

  const returnToLauncher = useCallback(async () => {
    // Await .pxa export and background cloud sync before tearing down the engine
    const mgr = engineRef.current?.avatarBundleManager;
    if (mgr?.avatarDoc && typeof mgr.exportToBytes === 'function') {
      try {
        const bytes = await mgr.exportToBytes();
        if (bytes instanceof Uint8Array && bytes.length > 0) {
          persistentAvatarBytesRef.current = bytes;
        }
        if (accountSession?.user && accountSession?.token !== 'local-demo-token') {
          await handlePushCloudCard({ silent: true });
        }
      } catch {
        // Proceed back to launcher even if avatar export or cloud sync fails
      }
    }
    resetCartridge();
    setShowControls(false);
    setShowSaveDrawer(false);
    setSaveSlots([]);
    setSaveNotice('');
  }, [
    accountSession?.token,
    accountSession?.user,
    handlePushCloudCard,
    persistentAvatarBytesRef,
    resetCartridge,
    setSaveNotice,
    setSaveSlots,
  ]);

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
          theme={theme}
          onToggleTheme={handleToggleTheme}
          cardName={cardName}
          cardAvatars={cardAvatars}
          cardSaves={cardSaves}
          recentCartridges={recentCartridges}
          hubAvailable={hubAvailable}
          accountSession={accountSession}
          activeAvatarName={activeAvatarName}
          launcherNotice={launcherNotice}
          onDismissNotice={() => setLauncherNotice(null)}
          onTriggerAvatarPicker={() => avatarInputRef.current?.click()}
          onEjectAvatar={ejectAvatar}
          onOpenAccount={() => setShowAccountModal(true)}
          demoCatalog={demoCatalog}
          officialDemos={officialDemos}
          communityCatalog={communityCatalog}
          communityTotal={communityTotal}
          communityHasMore={communityHasMore}
          communityLoading={communityLoading}
          catalogTab={catalogTab}
          onSelectCatalogTab={tab => {
            setCatalogTab(tab);
            setSelectedGenre('All');
          }}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          selectedMedium={selectedMedium}
          onSelectMedium={setSelectedMedium}
          selectedSort={selectedSort}
          onSelectSort={setSelectedSort}
          pocketOnly={pocketOnly}
          onTogglePocketOnly={() => setPocketOnly(v => !v)}
          onLoadMoreCommunity={loadMoreCommunity}
          catalogStatus={catalogStatus}
          onRetryCatalog={() => loadDemoCatalog()}
          genres={genres}
          selectedGenre={selectedGenre}
          onSelectGenre={setSelectedGenre}
          filteredCatalog={filteredCatalog}
          ownedSpritzIds={ownedSpritzIds}
          onPlayRemote={(url, item) => {
            recordRecentCartridge({ ...(item || {}), pxzUrl: url });
            return loadRemotePackage(url);
          }}
          onPlayManifest={(url, item) => {
            recordRecentCartridge({ ...(item || {}), manifest: url });
            return loadManifest(url);
          }}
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
            setCatalogTab('library');
            setSelectedGenre('All');
            setShowAccountModal(false);
          }}
          onSignOutAccount={() => {
            const token = accountSession?.token;
            if (accountSession?.user && token !== 'local-demo-token') {
              fetch(`${apiBase}/auth/logout`, {
                method: 'POST',
                credentials: 'same-origin',
                headers: token ? { Authorization: `Bearer ${token}` } : undefined,
              }).catch(() => {});
            }
            signInAccount(null);
            setCatalogTab(hubAvailable ? 'community' : 'official');
            setSelectedGenre('All');
            setShowAccountModal(false);
          }}
          onCloseAccount={() => setShowAccountModal(false)}
        />
      )}

      {phase === PHASE.READY && manifestOk && (
        <ErrorBoundary onReset={returnToLauncher} isChromeless={isChromeless}>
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
              accountSession?.user && accountSession?.token !== 'local-demo-token'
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
        </ErrorBoundary>
      )}
    </div>
  );
}

export default App;
