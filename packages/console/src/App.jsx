import './App.css';
import { useState, useEffect, useRef, useCallback } from 'react';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import LauncherView from './components/LauncherView.jsx';
import PlayingView from './components/PlayingView.jsx';
import { ConsoleLoadingScreen, ConsoleErrorScreen } from './components/ConsoleStatusScreen.jsx';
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
import { useConsoleSettings } from './hooks/useConsoleSettings.js';
import { useConsoleBoot } from './hooks/useConsoleBoot.js';
import { resolveEmbedMode, resolveStandaloneMode } from './manifestUrl.js';
import pkg from '../package.json';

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
    return '../editor/index.html';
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
  const engineRef = useRef(null);
  const frameRef = useRef(null);
  const {
    theme,
    handleToggleTheme,
    recentCartridges,
    recordRecentCartridge,
    muted,
    mutedRef,
    toggleMute,
    touchPadMode,
    cycleTouchPadMode,
    isFullscreen,
    toggleFullscreen,
  } = useConsoleSettings({ engineRef, frameRef });

  const [manifestInput, setManifestInput] = useState('');
  const [standaloneMode, setStandaloneMode] = useState(() =>
    typeof window !== 'undefined' ? resolveStandaloneMode(window.location.search) : false
  );
  const [embedMode] = useState(() =>
    typeof window !== 'undefined' ? resolveEmbedMode(window.location.search) : false
  );
  const [showControls, setShowControls] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [localOnlyMode, setLocalOnlyMode] = useState(() => {
    try {
      return (
        typeof localStorage !== 'undefined' &&
        localStorage.getItem('pixos:console-local-mode') === '1'
      );
    } catch {
      return false;
    }
  });
  const [lanServerInfo] = useState(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const server = params.get('server');
    const room = params.get('room');
    return server ? { server, room: room || 'default' } : null;
  });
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
    flagshipDemos,
    prototypeDemos,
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

  const handleToggleLocalOnlyMode = useCallback(() => {
    setLocalOnlyMode(prev => {
      const next = !prev;
      try {
        localStorage.setItem('pixos:console-local-mode', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      if (next) {
        setCatalogTab('official');
        setSelectedGenre('All');
      }
      return next;
    });
  }, [setCatalogTab, setSelectedGenre]);

  const [embedModalItem, setEmbedModalItem] = useState(null);
  const [copiedEmbed, setCopiedEmbed] = useState(null);
  const [showSaveDrawer, setShowSaveDrawer] = useState(false);
  const [launcherNotice, setLauncherNotice] = useState(null);
  const [hubAvailable, setHubAvailable] = useState(false);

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
  const dragDepthRef = useRef(0);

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
    [
      applyAvatarToEngine,
      mutedRef,
      persistentAvatarBytesRef,
      persistentAvatarNameRef,
      refreshSaveSlots,
    ]
  );

  const handlePixoPackDetected = useCallback(fileName => {
    setLauncherNotice({
      kind: 'warning',
      message: `"${fileName}" is a PixoPack (.pxpack) for game designers in PixoSpritz Studio. Drop a .pxz Spritz cartridge to play or a .pxa Avatar memory card to load your character.`,
      studioUrl: getStudioUrl(),
    });
  }, []);

  useConsoleBoot({
    apiBase,
    localOnlyMode,
    hubAvailable,
    setHubAvailable,
    setStandaloneMode,
    setPhase,
    requestId,
    loadLocalPath,
    loadLocalAvatarPath,
    loadRemotePackage,
    loadManifest,
    loadDemoCatalog,
    fetchCommunityPage,
    demoCatalog,
    catalogTab,
    setCatalogTab,
    searchQuery,
    selectedMedium,
    selectedSort,
    pocketOnly,
    setAccountSession,
    persistentAvatarBytesRef,
    persistentAvatarNameRef,
    setActiveAvatarName,
    inspectCardBytes,
    setSaveNotice,
  });

  useEffect(() => {
    if (!showControls) return undefined;
    const onKeyDown = e => {
      if (e.key === 'Escape') setShowControls(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showControls]);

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

      {loading && <ConsoleLoadingScreen phase={phase} progress={progress} />}

      {phase === PHASE.ERROR && problem && (
        <ConsoleErrorScreen
          problem={problem}
          isChromeless={isChromeless}
          onRetry={() => {
            if (activePxzUrl) void loadRemotePackage(activePxzUrl);
            else if (manifestUrl) void loadManifest(manifestUrl);
            else window.location.reload();
          }}
          onReturnToLauncher={returnToLauncher}
        />
      )}

      {phase === PHASE.READY && !manifestOk && (
        <LauncherView
          theme={theme}
          onToggleTheme={handleToggleTheme}
          cardName={cardName}
          cardAvatars={cardAvatars}
          cardSaves={cardSaves}
          recentCartridges={recentCartridges}
          hubAvailable={localOnlyMode ? false : hubAvailable}
          localOnlyMode={localOnlyMode}
          onToggleLocalOnlyMode={handleToggleLocalOnlyMode}
          lanServerInfo={lanServerInfo}
          accountSession={accountSession}
          activeAvatarName={activeAvatarName}
          launcherNotice={launcherNotice}
          onDismissNotice={() => setLauncherNotice(null)}
          onTriggerAvatarPicker={() => avatarInputRef.current?.click()}
          onEjectAvatar={ejectAvatar}
          onOpenAccount={() => setShowAccountModal(true)}
          demoCatalog={demoCatalog}
          officialDemos={officialDemos}
          flagshipDemos={flagshipDemos}
          prototypeDemos={prototypeDemos}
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
            onToggleTouchPad={cycleTouchPadMode}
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
