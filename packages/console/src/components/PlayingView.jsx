import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Button } from '@pixospritz/ui';
import PixosClient from 'pixospritz-core';
import ErrorBoundary from './ErrorBoundary.jsx';
import SaveAvatarDrawer from './SaveAvatarDrawer.jsx';
import StartMenuOverlay from './StartMenuOverlay.jsx';
import TrophiesDrawer from './TrophiesDrawer.jsx';
import MediaTransportBar from './MediaTransportBar.jsx';
import ClipShareModal from './ClipShareModal.jsx';
import { resolvePackageAssetUrl, buildStudioRemixUrl } from '../manifestUrl.js';

const DEFAULT_CONTROLS = [
  { action: 'Move', binding: 'WASD / Arrow Keys / Gamepad D-Pad' },
  { action: 'Interact / Confirm', binding: 'E / Enter / Space' },
  { action: 'Camera Rotate / Pitch', binding: 'Q / R · C' },
  { action: 'Menu / Back', binding: 'Escape' },
];

/**
 * Formats binding value.
 * @param {*} value - Value.
 * @returns {string}
 */
function formatBindingValue(value) {
  if (Array.isArray(value)) return value.join(' / ');
  if (value && typeof value === 'object') {
    return Object.entries(value)
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join('/') : String(v)}`)
      .join(' · ');
  }
  return String(value ?? '');
}

/**
 * @param {Record<string, any>} manifest - Manifest.
 * @returns {Array}
 */
export function resolveControlsList(manifest) {
  if (Array.isArray(manifest?.controls) && manifest.controls.length > 0) {
    return manifest.controls.map(item => ({
      action: item.action || item.label || 'Action',
      binding: formatBindingValue(item.binding || item.keys || ''),
    }));
  }
  if (manifest?.controls && typeof manifest.controls === 'object') {
    const entries = Object.entries(manifest.controls);
    if (entries.length > 0) {
      const hasDeviceGroups = entries.some(
        ([k, v]) =>
          ['keyboard', 'gamepad', 'touch', 'mouse'].includes(k.toLowerCase()) &&
          v &&
          typeof v === 'object' &&
          !Array.isArray(v)
      );
      if (hasDeviceGroups) {
        const rows = [];
        for (const [device, map] of entries) {
          if (map && typeof map === 'object' && !Array.isArray(map)) {
            for (const [action, binding] of Object.entries(map)) {
              rows.push({
                action: `${action} (${device})`,
                binding: formatBindingValue(binding),
              });
            }
          } else {
            rows.push({ action: device, binding: formatBindingValue(map) });
          }
        }
        if (rows.length > 0) return rows;
      }
      return entries.map(([action, binding]) => ({
        action,
        binding: formatBindingValue(binding),
      }));
    }
  }
  return DEFAULT_CONTROLS;
}

/**
 * @param {{ frameRef: Record<string, any>, version: string, gameTitle: string, activeManifest: Record<string, any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function PlayingView({
  frameRef,
  version,
  gameTitle,
  activeManifest,
  viewport,
  manifestUrl,
  activePxzUrl,
  gameFile,
  preValidatedArchive,
  isChromeless,
  embedMode,
  standaloneMode,
  muted,
  onToggleMute,
  touchPadMode,
  onToggleTouchPad,
  isFullscreen,
  onToggleFullscreen,
  showSaveDrawer,
  onToggleSaveDrawer,
  showControls,
  onToggleControls,
  saveSlots,
  maxSaveSlots,
  activeAvatarName,
  cardAvatars,
  activeAvatarId,
  accountSignedIn,
  saveNotice,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onSelectAvatar,
  onTriggerAvatarPicker,
  onExportPxa,
  onPushCloudCard,
  onPullCloudCard,
  onCloseSaveDrawer,
  onCloseControls,
  onReturnToLauncher,
  onEngineReady,
}) {
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showTrophies, setShowTrophies] = useState(false);
  const [showMediaBar, setShowMediaBar] = useState(false);
  const [showClipShare, setShowClipShare] = useState(false);
  const [startMenuDismissed, setStartMenuDismissed] = useState(false);
  const [trophyToast, setTrophyToast] = useState(null);
  const moreWrapRef = useRef(null);
  const localEngineRef = useRef(null);

  const refocusGameCanvas = useCallback(() => {
    const active = document.activeElement;
    if (
      active &&
      typeof active.blur === 'function' &&
      active.closest?.('.console-header, .embed-floating-controls')
    ) {
      active.blur();
    }
    const canvas = frameRef?.current?.querySelector?.('.screen-container canvas');
    if (canvas && typeof canvas.focus === 'function') {
      if (!canvas.hasAttribute('tabindex')) canvas.setAttribute('tabindex', '-1');
      canvas.focus({ preventScroll: true });
    }
  }, [frameRef]);

  // Prevent focused chrome buttons from intercepting Space/Enter/Arrow keys during gameplay
  useEffect(() => {
    const onKeyDownCapture = e => {
      if (showMoreMenu || showTrophies || showSaveDrawer || showControls || showClipShare) return;
      const active = document.activeElement;
      if (!active) return;
      const tag = active.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (active.closest?.('.console-header, .embed-floating-controls')) {
        if ([' ', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
          active.blur();
          refocusGameCanvas();
        }
      }
    };
    window.addEventListener('keydown', onKeyDownCapture, true);
    return () => window.removeEventListener('keydown', onKeyDownCapture, true);
  }, [showMoreMenu, showTrophies, showSaveDrawer, showControls, showClipShare, refocusGameCanvas]);

  // Auto-surface MediaTransportBar when a cartridge declares a non-game media format
  const mediaFormat = String(activeManifest?.format || activeManifest?.genre || '').toLowerCase();
  const isMediaCartridge =
    mediaFormat === 'visual-novel' ||
    mediaFormat === 'visual_novel' ||
    mediaFormat === 'movie' ||
    mediaFormat === 'cinema' ||
    mediaFormat === 'film' ||
    mediaFormat === 'podcast';

  const trophies = useMemo(
    () => (Array.isArray(activeManifest?.trophies) ? activeManifest.trophies : []),
    [activeManifest]
  );
  const cartridgeKey = useMemo(
    () =>
      String(activeManifest?.title || gameTitle || manifestUrl || 'cartridge')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-'),
    [activeManifest, gameTitle, manifestUrl]
  );
  const trophyStorageKey = `pixospritz_trophies:${cartridgeKey}`;

  const [unlockedTrophies, setUnlockedTrophies] = useState([]);

  useEffect(() => {
    const autoSkip =
      embedMode &&
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autoplay') === '1';
    setStartMenuDismissed(Boolean(autoSkip));
    setShowTrophies(false);
    setShowMediaBar(isMediaCartridge);
    try {
      const raw = localStorage.getItem(trophyStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      setUnlockedTrophies(Array.isArray(parsed) ? parsed : []);
    } catch {
      setUnlockedTrophies([]);
    }
  }, [cartridgeKey, trophyStorageKey, embedMode, isMediaCartridge]);

  const persistUnlocked = useCallback(
    nextIds => {
      try {
        localStorage.setItem(trophyStorageKey, JSON.stringify(nextIds));
      } catch {
        // Ignore storage quota errors
      }
    },
    [trophyStorageKey]
  );

  const syncTrophiesFromStore = useCallback(
    engine => {
      if (!engine || trophies.length === 0) return;
      const matchedSet = new Set();
      // 1. Canonical TrophyManager unlocks (persisted under pixos_trophies::<gameId>)
      const tm = engine.trophyManager;
      if (tm) {
        const tmIds =
          typeof tm.getUnlockedIds === 'function'
            ? tm.getUnlockedIds()
            : typeof tm.getUnlocked === 'function'
              ? tm.getUnlocked().map(t => (typeof t === 'string' ? t : t?.id))
              : [];
        for (const id of tmIds || []) {
          if (id) matchedSet.add(id);
        }
      }
      // 2. Store flags fallback
      const store = engine.store;
      if (store && typeof store.all === 'function') {
        const flags = store.all() || {};
        for (const t of trophies) {
          if (flags[t.id] || flags[`trophy_${t.id}`]) matchedSet.add(t.id);
        }
      }
      const matched = Array.from(matchedSet);
      if (matched.length === 0) return;
      setUnlockedTrophies(prev => {
        const merged = Array.from(new Set([...prev, ...matched]));
        if (merged.length !== prev.length) persistUnlocked(merged);
        return merged;
      });
    },
    [trophies, persistUnlocked]
  );

  useEffect(() => {
    const onUnlock = event => {
      const id = event?.detail?.id || event?.detail?.trophyId;
      if (!id) return;
      setUnlockedTrophies(prev => {
        if (prev.includes(id)) return prev;
        const next = [...prev, id];
        persistUnlocked(next);
        const meta = trophies.find(t => t.id === id);
        setTrophyToast(meta?.title || event?.detail?.title || id);
        return next;
      });
    };
    window.addEventListener('pixos:trophy-unlocked', onUnlock);
    return () => window.removeEventListener('pixos:trophy-unlocked', onUnlock);
  }, [trophies, persistUnlocked]);

  useEffect(() => {
    if (!trophyToast) return undefined;
    const timer = setTimeout(() => setTrophyToast(null), 3500);
    return () => clearTimeout(timer);
  }, [trophyToast]);

  const handleMenuAction = useCallback(
    item => {
      if (!item) return;
      const action = typeof item === 'string' ? item : item.action || '';
      const label = typeof item === 'string' ? item : item.label || item.title || '';
      const engine = localEngineRef.current;
      const world = engine?.spritz?.world || engine?.world || null;

      if (
        action === 'resume' ||
        action === 'start' ||
        action === 'new_game' ||
        /^resume$/i.test(label)
      ) {
        setStartMenuDismissed(true);
        engine?.menuManager?.hide?.();
        return;
      }
      if (action === 'open_controls' || action === 'controls' || /control/i.test(label)) {
        setShowTrophies(false);
        onCloseSaveDrawer();
        onToggleControls();
        return;
      }
      if (
        action === 'save_game' ||
        action === 'load_game' ||
        action === 'open_saves' ||
        /save|load/i.test(label)
      ) {
        setShowTrophies(false);
        onCloseControls();
        onToggleSaveDrawer();
        return;
      }
      if (action === 'open_trophies' || action === 'trophies' || /troph|achieve/i.test(label)) {
        onCloseSaveDrawer();
        onCloseControls();
        syncTrophiesFromStore(engine);
        setShowTrophies(true);
        return;
      }
      if (action === 'load_map' || action.startsWith('load_map:') || item?.map) {
        const mapId =
          item?.map ||
          (action.startsWith('load_map:') ? action.slice('load_map:'.length) : item?.target);
        if (mapId && world) {
          setStartMenuDismissed(true);
          const loadPromise =
            world.spritz?.zip && typeof world.loadZoneFromZip === 'function'
              ? world.loadZoneFromZip(mapId, world.spritz.zip)
              : world.loadZone?.(mapId, true);
          if (loadPromise) {
            Promise.resolve(loadPromise).catch(() => {});
          }
        }
        return;
      }
      if (action.startsWith('script:') || item?.script) {
        const scriptPath = item?.script || action.slice('script:'.length);
        if (scriptPath) {
          setStartMenuDismissed(true);
          if (typeof world?.runScript === 'function') {
            Promise.resolve(world.runScript(scriptPath)).catch(() => {});
          } else if (typeof engine?.scriptEngine?.runScript === 'function') {
            Promise.resolve(engine.scriptEngine.runScript(scriptPath)).catch(() => {});
          }
        }
        return;
      }
      if (action.startsWith('cutscene:') || item?.cutscene) {
        const cutscenePath = item?.cutscene || action.slice('cutscene:'.length);
        if (cutscenePath) {
          setStartMenuDismissed(true);
          if (typeof engine?.cutsceneManager?.playPxcFile === 'function') {
            Promise.resolve(engine.cutsceneManager.playPxcFile(cutscenePath)).catch(() => {});
          } else if (typeof engine?.playCutscene === 'function') {
            Promise.resolve(engine.playCutscene(cutscenePath)).catch(() => {});
          } else {
            const player = engine?.cutscenePlayer || world?.cutscenePlayer;
            if (typeof player?.play === 'function') {
              Promise.resolve(player.play(cutscenePath)).catch(() => {});
            }
          }
        }
        return;
      }
      if (action === 'open_menu' || action.startsWith('open_menu:')) {
        const target = item?.target || action.slice('open_menu:'.length);
        if (target && engine?.menuManager?.show) {
          engine.menuManager.show(target);
        }
      }
    },
    [
      onCloseControls,
      onCloseSaveDrawer,
      onToggleControls,
      onToggleSaveDrawer,
      syncTrophiesFromStore,
    ]
  );

  useEffect(() => {
    const onMenuAction = event => {
      if (event?.detail) {
        handleMenuAction(event.detail.item || event.detail);
      }
    };
    window.addEventListener('pixos:menu-action', onMenuAction);
    return () => window.removeEventListener('pixos:menu-action', onMenuAction);
  }, [handleMenuAction]);

  const handleEngineReadyWrapped = useCallback(
    engine => {
      localEngineRef.current = engine;
      syncTrophiesFromStore(engine);
      onEngineReady?.(engine);
    },
    [onEngineReady, syncTrophiesFromStore]
  );

  const pauseMenu = activeManifest?.menus?.pause;
  const pauseMenuItems = Array.isArray(pauseMenu?.items) ? pauseMenu.items : [];
  const hasStartMenu = Boolean(activeManifest?.menus?.start);
  const showStartMenu = hasStartMenu && !startMenuDismissed;
  const unlockedCount = trophies.filter(t => unlockedTrophies.includes(t.id)).length;

  useEffect(() => {
    if (!showMoreMenu) return undefined;
    moreWrapRef.current?.querySelector('[role="menuitem"]')?.focus();
    const onKeyDown = e => {
      if (e.key === 'Escape') {
        setShowMoreMenu(false);
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const items = Array.from(moreWrapRef.current?.querySelectorAll('[role="menuitem"]') || []);
        if (items.length === 0) return;
        e.preventDefault();
        const idx = items.indexOf(document.activeElement);
        const next =
          e.key === 'ArrowDown'
            ? (idx + 1) % items.length
            : (idx - 1 + items.length) % items.length;
        items[next]?.focus();
      }
    };
    const onPointerDown = e => {
      if (moreWrapRef.current && !moreWrapRef.current.contains(e.target)) {
        setShowMoreMenu(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [showMoreMenu]);

  const remixUrl =
    !standaloneMode && (activePxzUrl || manifestUrl)
      ? buildStudioRemixUrl({ pxz: activePxzUrl || undefined }) ||
        (manifestUrl ? `../editor/index.html?manifestUrl=${encodeURIComponent(manifestUrl)}` : null)
      : null;

  return (
    <div
      ref={frameRef}
      className={`console-frame${isChromeless ? ' is-standalone' : ''}${embedMode ? ' is-embed' : ''}${isFullscreen ? ' is-fullscreen' : ''}`}
    >
      {!embedMode && (
        <div
          className="console-header"
          onClick={e => {
            const btn = e.target?.closest?.('button');
            if (btn && !btn.getAttribute('aria-haspopup')) {
              requestAnimationFrame(refocusGameCanvas);
            }
          }}
        >
          <div className="console-title">
            <img
              src="./brand-cube.png"
              alt=""
              className="console-title__icon"
              width="20"
              height="20"
              onError={e => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <span className="title-pixos">Pixo</span>
            <span className="title-spritz">Spritz</span>
            <span className="title-version">
              {' '}
              Console v{version}
              {gameTitle ? ` · ${gameTitle}` : ''}
            </span>
          </div>
          <div className="console-status">
            <div className="status-indicator active" />
            <span className="status-text">PLAYING</span>
            <Button
              variant="secondary"
              size="small"
              className="launcher-button secondary compact"
              onClick={onToggleMute}
              aria-pressed={muted}
              title={muted ? 'Unmute audio' : 'Mute audio'}
            >
              {muted ? 'Unmute' : 'Mute'}
            </Button>
            {trophies.length > 0 && (
              <Button
                variant="secondary"
                size="small"
                className="launcher-button secondary compact"
                onClick={() => {
                  setShowMoreMenu(false);
                  onCloseSaveDrawer();
                  onCloseControls();
                  syncTrophiesFromStore(localEngineRef.current);
                  setShowTrophies(v => !v);
                }}
                aria-expanded={showTrophies}
                title="View Cartridge Trophies"
              >
                🏆 {unlockedCount}/{trophies.length}
              </Button>
            )}
            <Button
              variant="secondary"
              size="small"
              className="launcher-button secondary compact"
              onClick={() => {
                setShowMoreMenu(false);
                setShowTrophies(false);
                onToggleSaveDrawer();
              }}
              aria-expanded={showSaveDrawer}
              title="Save Slots & BYOC .pxa Universal Avatar"
            >
              {activeAvatarName ? `Avatar: ${activeAvatarName}` : 'Saves & Avatar'}
            </Button>
            <Button
              variant="secondary"
              size="small"
              className="launcher-button secondary compact console-pad-btn"
              onClick={onToggleTouchPad}
              aria-pressed={touchPadMode === true}
              title="Cycle touch controls (Auto / On / Off)"
            >
              {touchPadMode === 'auto'
                ? 'Pad: Auto'
                : touchPadMode === true
                  ? 'Pad: On'
                  : 'Pad: Off'}
            </Button>
            <Button
              variant="secondary"
              size="small"
              className="launcher-button secondary compact"
              onClick={() => {
                setShowMoreMenu(false);
                setShowClipShare(true);
              }}
              title="Capture 2.5HD Clip, Embed, or Remix in Studio"
            >
              Clip & Share
            </Button>
            <Button
              variant="secondary"
              size="small"
              className="launcher-button secondary compact"
              onClick={onToggleFullscreen}
            >
              {isFullscreen ? 'Exit Full' : 'Fullscreen'}
            </Button>
            <div className="console-more-wrap" ref={moreWrapRef}>
              <Button
                variant="secondary"
                size="small"
                className="launcher-button secondary compact"
                onClick={() => setShowMoreMenu(v => !v)}
                aria-expanded={showMoreMenu}
                aria-haspopup="menu"
              >
                Menu ▾
              </Button>
              {showMoreMenu && (
                <div className="console-more-menu" role="menu">
                  {pauseMenuItems.length > 0 && (
                    <>
                      <div className="console-more-section" role="presentation">
                        {pauseMenu?.title || 'Game Menu'}
                      </div>
                      {pauseMenuItems.map((item, idx) => {
                        const label =
                          typeof item === 'string'
                            ? item
                            : item?.label || item?.title || item?.id || `Option ${idx + 1}`;
                        return (
                          <button
                            key={`pause-${label}-${idx}`}
                            type="button"
                            role="menuitem"
                            className="console-more-item"
                            onClick={() => {
                              setShowMoreMenu(false);
                              handleMenuAction(item);
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className="console-more-item"
                    onClick={() => {
                      onToggleTouchPad();
                      setShowMoreMenu(false);
                    }}
                  >
                    {touchPadMode === 'auto'
                      ? 'Touch Pad: Auto (Switch On)'
                      : touchPadMode === true
                        ? 'Touch Pad: On (Switch Off)'
                        : 'Touch Pad: Off (Switch Auto)'}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="console-more-item"
                    onClick={() => {
                      setShowMoreMenu(false);
                      onToggleControls();
                    }}
                  >
                    Controls Help
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="console-more-item"
                    onClick={() => {
                      setShowMediaBar(v => !v);
                      setShowMoreMenu(false);
                    }}
                  >
                    {showMediaBar ? 'Hide Media Controls' : 'Media Controls (VN / Movie)'}
                  </button>
                  {remixUrl &&
                    (typeof window !== 'undefined' && window.pixosDesktop?.openStudioWindow ? (
                      <button
                        type="button"
                        role="menuitem"
                        className="console-more-item"
                        onClick={() => {
                          setShowMoreMenu(false);
                          window.pixosDesktop.openStudioWindow({
                            pxz: activePxzUrl || undefined,
                            manifestUrl: manifestUrl || undefined,
                          });
                        }}
                      >
                        Remix in Studio ↗
                      </button>
                    ) : (
                      <a
                        role="menuitem"
                        className="console-more-item"
                        href={remixUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => setShowMoreMenu(false)}
                      >
                        Remix in Studio ↗
                      </a>
                    ))}
                </div>
              )}
            </div>
            {!standaloneMode && (
              <Button
                variant="primary"
                size="small"
                className="launcher-button compact"
                onClick={onReturnToLauncher}
              >
                Library
              </Button>
            )}
          </div>
        </div>
      )}

      {embedMode &&
        !(
          typeof window !== 'undefined' &&
          new URLSearchParams(window.location.search).get('controls') === '0'
        ) && (
          <div className="embed-floating-controls" role="toolbar" aria-label="Player controls">
            <Button
              variant="secondary"
              size="small"
              className="launcher-button secondary compact"
              onClick={onToggleControls}
              aria-expanded={showControls}
              title="Controls Help"
            >
              ?
            </Button>
            <Button
              variant="secondary"
              size="small"
              className="launcher-button secondary compact"
              onClick={onToggleSaveDrawer}
              aria-expanded={showSaveDrawer}
              title="Saves & Avatar"
            >
              Saves
            </Button>
            <Button
              variant="secondary"
              size="small"
              className="launcher-button secondary compact"
              onClick={onToggleTouchPad}
              aria-pressed={touchPadMode === true}
              title="Cycle touch controls (Auto / On / Off)"
            >
              {touchPadMode === 'auto'
                ? 'Pad: Auto'
                : touchPadMode === true
                  ? 'Pad: On'
                  : 'Pad: Off'}
            </Button>
            <Button
              variant="secondary"
              size="small"
              className="launcher-button secondary compact"
              onClick={onToggleMute}
              aria-pressed={muted}
            >
              {muted ? 'Unmute' : 'Mute'}
            </Button>
            <Button
              variant="secondary"
              size="small"
              className="launcher-button secondary compact"
              onClick={onToggleFullscreen}
            >
              {isFullscreen ? 'Exit' : 'Full'}
            </Button>
          </div>
        )}

      {showTrophies && (
        <TrophiesDrawer
          trophies={trophies}
          unlockedIds={unlockedTrophies}
          gameTitle={gameTitle || activeManifest?.title}
          onClose={() => setShowTrophies(false)}
        />
      )}

      {showSaveDrawer && (
        <SaveAvatarDrawer
          slots={saveSlots}
          maxSlots={maxSaveSlots}
          activeAvatarName={activeAvatarName}
          cardAvatars={cardAvatars}
          activeAvatarId={activeAvatarId}
          accountSignedIn={accountSignedIn}
          saveNotice={saveNotice}
          onSaveSlot={onSaveSlot}
          onLoadSlot={onLoadSlot}
          onDeleteSlot={onDeleteSlot}
          onSelectAvatar={onSelectAvatar}
          onTriggerAvatarPicker={onTriggerAvatarPicker}
          onExportPxa={onExportPxa}
          onPushCloudCard={onPushCloudCard}
          onPullCloudCard={onPullCloudCard}
          onClose={onCloseSaveDrawer}
        />
      )}

      {showControls && (
        <div className="console-controls-popover" role="dialog" aria-label="Game controls">
          <div className="drawer-header-row">
            <strong>Controls</strong>
            <Button
              variant="secondary"
              size="small"
              className="launcher-button secondary compact"
              onClick={onCloseControls}
            >
              Close
            </Button>
          </div>
          <ul>
            {resolveControlsList(activeManifest).map((row, idx) => (
              <li key={`${row.action}-${idx}`}>
                <span>{row.action}</span>
                <span>{row.binding}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div
        className="screen-container"
        style={
          isFullscreen || isChromeless
            ? undefined
            : { aspectRatio: `${viewport.width} / ${viewport.height}` }
        }
      >
        <ErrorBoundary onReset={onReturnToLauncher} isChromeless={isChromeless}>
          <PixosClient
            key={gameFile ? `${gameFile.name}-${gameFile.lastModified}` : manifestUrl}
            width={viewport.width}
            height={viewport.height}
            manifest={manifestUrl ? resolvePackageAssetUrl(manifestUrl) : null}
            zipData={gameFile}
            preValidatedArchive={preValidatedArchive}
            showTouchControls={touchPadMode}
            onEngineReady={handleEngineReadyWrapped}
            onErrorDismiss={onReturnToLauncher}
          />
        </ErrorBoundary>
        {showStartMenu && (
          <StartMenuOverlay
            manifest={activeManifest}
            unlockedCount={unlockedCount}
            disabled={showTrophies || showControls || showSaveDrawer}
            onStart={() => setStartMenuDismissed(true)}
            onRunAction={handleMenuAction}
            onOpenControls={() => {
              setShowTrophies(false);
              onCloseSaveDrawer();
              onToggleControls();
            }}
            onOpenSaves={() => {
              setShowTrophies(false);
              onCloseControls();
              onToggleSaveDrawer();
            }}
            onOpenTrophies={() => {
              onCloseSaveDrawer();
              onCloseControls();
              syncTrophiesFromStore(localEngineRef.current);
              setShowTrophies(true);
            }}
          />
        )}
        <MediaTransportBar
          engineRef={localEngineRef}
          gameTitle={gameTitle || activeManifest?.title}
          visible={showMediaBar}
          onClose={() => setShowMediaBar(false)}
        />
        {trophyToast && (
          <div className="trophy-toast" role="status" aria-live="polite">
            🏆 Trophy Unlocked: <strong>{trophyToast}</strong>
          </div>
        )}
      </div>
      <ClipShareModal
        open={showClipShare}
        title={gameTitle || activeManifest?.title}
        pxzUrl={activePxzUrl}
        manifestUrl={manifestUrl}
        remixUrl={remixUrl}
        engineRef={localEngineRef}
        onClose={() => setShowClipShare(false)}
      />
    </div>
  );
}
