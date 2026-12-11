import './App.css';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import PixosClient from 'pixospritz-core';
import SpritzPlayer from '@Spritz/player.js';
import ErrorBoundary from './components/ErrorBoundary';
import SaveAvatarDrawer from './components/SaveAvatarDrawer.jsx';
import EmbedModal from './components/EmbedModal.jsx';
import AccountModal from './components/AccountModal.jsx';
import {
  resolveManifestUrl,
  resolvePxzUrl,
  resolveEmbedMode,
  resolvePackageAssetUrl,
  buildStudioRemixUrl,
} from './manifest-url.js';
import pkg from '../package.json';

const PHASE = {
  IDLE: 'idle',
  FETCHING: 'fetching',
  VALIDATING: 'validating',
  READY: 'ready',
  ERROR: 'error',
};

const DEMO_CATALOG_URL = '../demos/catalog.json';
const DEMO_CATALOG_URLS = [DEMO_CATALOG_URL, './demos/catalog.json'];
const PIXOZINE_MIME = 'application/x-pixozine+zip';

async function fetchWithProgress(url, onProgress, asBinary = false) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Fetch failed: ${res.status} ${res.statusText}`);
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) {
    throw new Error(
      `Expected ${asBinary ? 'a .pxz archive' : 'JSON manifest'} at "${url}", but received HTML (404/fallback).`
    );
  }
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || typeof res.body.getReader !== 'function') {
    return asBinary ? res.arrayBuffer() : res.text();
  }
  const reader = res.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress(total > 0 ? Math.min(99, Math.round((received / total) * 100)) : null);
  }
  const blob = new Blob(chunks);
  return asBinary ? blob.arrayBuffer() : blob.text();
}

export function resolveViewportDimensions(manifest) {
  const res = manifest?.settings?.resolution;
  if (Array.isArray(res) && Number(res[0]) > 0 && Number(res[1]) > 0) {
    return { width: Number(res[0]), height: Number(res[1]) };
  }
  const display = manifest?.display || {};
  if (Number(display.width) > 0 && Number(display.height) > 0) {
    return { width: Number(display.width), height: Number(display.height) };
  }
  const ratio = String(
    manifest?.settings?.aspectRatio || display.aspectRatio || manifest?.aspectRatio || '16:9'
  ).trim();
  const match = ratio.match(/^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/);
  if (match) {
    const rw = parseFloat(match[1]);
    const rh = parseFloat(match[2]);
    if (rw > 0 && rh > 0) {
      const height = 720;
      const width = Math.round((height * rw) / rh);
      return { width, height };
    }
  }
  return { width: 1280, height: 720 };
}

function basenameOf(filePath) {
  return (
    String(filePath || 'game.pxz')
      .split(/[\\/]/)
      .pop() || 'game.pxz'
  );
}

function App() {
  const [phase, setPhase] = useState(PHASE.IDLE);
  const [progress, setProgress] = useState(null);
  const [problem, setProblem] = useState(null);
  const [manifestUrl, setManifestUrl] = useState(null);
  const [activePxzUrl, setActivePxzUrl] = useState(null);
  const [activeManifest, setActiveManifest] = useState(null);
  const [manifestOk, setManifestOk] = useState(false);
  const [gameFile, setGameFile] = useState(null);
  const [gameTitle, setGameTitle] = useState('');
  const [viewport, setViewport] = useState({ width: 1280, height: 720 });
  const [manifestInput, setManifestInput] = useState('');
  const [standaloneMode, setStandaloneMode] = useState(false);
  const [embedMode] = useState(() =>
    typeof window !== 'undefined' ? resolveEmbedMode(window.location.search) : false
  );
  const [muted, setMuted] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [touchPadMode, setTouchPadMode] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth <= 900 ? true : 'auto'
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [demoCatalog, setDemoCatalog] = useState([]);
  const [selectedGenre, setSelectedGenre] = useState('All');
  const [embedModalItem, setEmbedModalItem] = useState(null);
  const [copiedEmbed, setCopiedEmbed] = useState(false);
  const [activeAvatarName, setActiveAvatarName] = useState(null);
  const [showSaveDrawer, setShowSaveDrawer] = useState(false);
  const [saveSlots, setSaveSlots] = useState([]);
  const [saveNotice, setSaveNotice] = useState('');
  const [accountSession, setAccountSession] = useState(() => {
    try {
      const raw = localStorage.getItem('pixospritz_account_session');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [showAccountModal, setShowAccountModal] = useState(false);
  const avatarInputRef = useRef(null);
  const pendingAvatarBytesRef = useRef(null);
  const engineRef = useRef(null);
  const mutedRef = useRef(muted);
  const dragDepthRef = useRef(0);
  const requestId = useRef(0);
  const frameRef = useRef(null);

  mutedRef.current = muted;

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

  const showError = useCallback((error, code = 'LOAD_FAILED') => {
    setProblem({
      code: error.code || code,
      message: error.message || String(error),
      issues: error.issues,
    });
    setPhase(PHASE.ERROR);
  }, []);

  const loadManifest = useCallback(
    async rawUrl => {
      const url = rawUrl.trim();
      if (!url) return;
      const currentRequest = ++requestId.current;
      engineRef.current = null;
      setProblem(null);
      setGameFile(null);
      setActivePxzUrl(null);
      setPhase(PHASE.FETCHING);
      setProgress(null);
      try {
        const text = await fetchWithProgress(resolvePackageAssetUrl(url), value => {
          if (requestId.current === currentRequest) setProgress(value);
        });
        if (requestId.current !== currentRequest) return;
        let manifest;
        try {
          manifest = JSON.parse(text);
        } catch (error) {
          error.code = 'BAD_JSON';
          error.message = `Manifest is not valid JSON: ${error.message}`;
          throw error;
        }
        setPhase(PHASE.VALIDATING);
        const prepared = SpritzPlayer.prepareManifest(manifest);
        if (requestId.current !== currentRequest) return;
        setManifestUrl(url);
        setActiveManifest(prepared.manifest);
        setGameTitle(prepared.manifest.title || url);
        setViewport(resolveViewportDimensions(prepared.manifest));
        setManifestOk(true);
        setProgress(100);
        setPhase(PHASE.READY);
      } catch (error) {
        if (requestId.current === currentRequest) showError(error);
      }
    },
    [showError]
  );

  const loadPackage = useCallback(
    async (file, sourceUrl = null) => {
      if (!file) return;
      const currentRequest = ++requestId.current;
      engineRef.current = null;
      setProblem(null);
      setActivePxzUrl(sourceUrl || null);
      setPhase(PHASE.VALIDATING);
      setProgress(null);
      try {
        const report = await SpritzPlayer.inspectArchive(await file.arrayBuffer());
        if (requestId.current !== currentRequest) return;
        if (!report.valid) {
          const errors = (report.issues || []).filter(issue => issue.severity === 'error');
          const error = new Error(
            errors[0]?.message || 'This archive is not a valid PixoSpritz game package.'
          );
          error.code = 'INVALID_PACKAGE';
          error.issues = report.issues;
          throw error;
        }
        setManifestUrl(null);
        setGameFile(file);
        setActiveManifest(report.manifest || null);
        setGameTitle(report.title || file.name);
        if (report.manifest) {
          setViewport(resolveViewportDimensions(report.manifest));
        }
        setManifestOk(true);
        setPhase(PHASE.READY);
      } catch (error) {
        if (requestId.current === currentRequest) showError(error, 'INVALID_PACKAGE');
      }
    },
    [showError]
  );

  const loadRemotePackage = useCallback(
    async rawUrl => {
      const url = rawUrl.trim();
      if (!url) return;
      const currentRequest = ++requestId.current;
      setProblem(null);
      setPhase(PHASE.FETCHING);
      setProgress(null);
      try {
        const buffer = await fetchWithProgress(
          resolvePackageAssetUrl(url),
          value => {
            if (requestId.current === currentRequest) setProgress(value);
          },
          true
        );
        if (requestId.current !== currentRequest) return;
        const file = new File([buffer], basenameOf(url), {
          type: PIXOZINE_MIME,
          lastModified: Date.now(),
        });
        await loadPackage(file, url);
      } catch (error) {
        if (requestId.current === currentRequest) showError(error, 'PACKAGE_FETCH_FAILED');
      }
    },
    [loadPackage, showError]
  );

  const loadLocalPath = useCallback(
    async filePath => {
      const desktop = typeof window !== 'undefined' ? window.pixosDesktop : null;
      if (!desktop?.readLocalFile || !filePath) return;
      try {
        const bytes = await desktop.readLocalFile(filePath);
        const file = new File([bytes], basenameOf(filePath), {
          type: PIXOZINE_MIME,
          lastModified: Date.now(),
        });
        await loadPackage(file);
      } catch (error) {
        showError(error, 'DESKTOP_READ_FAILED');
      }
    },
    [loadPackage, showError]
  );

  const applyAvatarToEngine = useCallback(async (engine, bytes, fallbackName = 'Portable Avatar') => {
    if (!engine?.loadByocAvatar || !(bytes instanceof Uint8Array) || bytes.length === 0) return;
    try {
      const res = await engine.loadByocAvatar(bytes);
      if (res?.projection?.compatible) {
        const name = res.loaded?.avatarDoc?.name || fallbackName;
        setActiveAvatarName(name);
        setSaveNotice(`Loaded BYOC avatar: ${name}`);
      } else {
        setSaveNotice(res?.projection?.reasons?.[0] || 'Avatar incompatible with this spritz.');
      }
    } catch (err) {
      setSaveNotice(`Avatar load failed: ${err?.message || err}`);
    }
  }, []);

  const loadAvatarBytes = useCallback(
    async (bytes, fallbackName = 'Portable Avatar') => {
      if (!(bytes instanceof Uint8Array) || bytes.length === 0) return;
      const engine = engineRef.current;
      if (!engine?.loadByocAvatar) {
        pendingAvatarBytesRef.current = bytes;
        setSaveNotice(`Queued ${fallbackName} (.pxa) — launch a spritz to apply.`);
        return;
      }
      await applyAvatarToEngine(engine, bytes, fallbackName);
    },
    [applyAvatarToEngine]
  );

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
      if (pendingAvatarBytesRef.current) {
        const bytes = pendingAvatarBytesRef.current;
        pendingAvatarBytesRef.current = null;
        applyAvatarToEngine(engine, bytes, 'Portable Avatar');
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

  useEffect(() => {
    let active = true;
    const desktop = typeof window !== 'undefined' ? window.pixosDesktop : null;
    const unsub = desktop?.onLoadGame ? desktop.onLoadGame(p => loadLocalPath(p)) : null;
    const unsubAvatar = desktop?.onLoadAvatar
      ? desktop.onLoadAvatar(p => loadLocalAvatarPath(p))
      : null;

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
        if (/\.(pxz|zip|svrn)(\?.*)?$/i.test(url)) {
          await loadRemotePackage(url);
        } else {
          await loadManifest(url);
        }
      } else {
        setPhase(PHASE.READY);
      }
    }

    (async () => {
      for (const candidate of DEMO_CATALOG_URLS) {
        try {
          const res = await fetch(resolvePackageAssetUrl(candidate));
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          if (!res.ok || ct.includes('text/html')) continue;
          const list = await res.json();
          if (active && Array.isArray(list) && list.length > 0) {
            setDemoCatalog(list);
            return;
          }
        } catch {
          // try next catalog path
        }
      }
    })();

    boot();
    return () => {
      active = false;
      requestId.current += 1;
      if (typeof unsub === 'function') unsub();
      if (typeof unsubAvatar === 'function') unsubAvatar();
    };
  }, [loadLocalAvatarPath, loadLocalPath, loadManifest, loadRemotePackage]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Dismiss controls popover on Escape
  useEffect(() => {
    if (!showControls) return undefined;
    const onKeyDown = e => {
      if (e.key === 'Escape') setShowControls(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showControls]);

  // Honor manifest.saveConfig.autosave when configured
  useEffect(() => {
    const saveCfg = activeManifest?.saveConfig;
    if (!manifestOk || !saveCfg?.autosave) return undefined;
    const intervalSec = Math.max(15, Number(saveCfg.autosaveInterval) || 300);
    const timer = setInterval(() => {
      const engine = engineRef.current;
      if (engine?.saveManager?.saveGame) {
        engine.saveManager
          .saveGame(0, 'Autosave')
          .then(() => refreshSaveSlots(engine))
          .catch(() => {});
      }
    }, intervalSec * 1000);
    return () => clearInterval(timer);
  }, [manifestOk, activeManifest, refreshSaveSlots]);

  // Federated pxz:// portal handoff: resolve target cartridge & carry over active .pxa avatar
  useEffect(() => {
    const onFederatedPortal = event => {
      const detail = event?.detail;
      if (!detail || !detail.worldId) return;
      if (detail.avatarBytes instanceof Uint8Array && detail.avatarBytes.length > 0) {
        pendingAvatarBytesRef.current = detail.avatarBytes;
      }
      const catalogMatch = demoCatalog.find(
        d => d.id === detail.worldId || d.slug === detail.worldId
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
    const set = new Set(['emberfall-haven', 'game-emberfall-haven']);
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

  const signInAccount = useCallback((user, token = 'local-console-token') => {
    const next = user ? { user, token } : null;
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
      await desktop.toggleFullscreen();
      return;
    }
    const target = frameRef.current || document.documentElement;
    if (!document.fullscreenElement && target?.requestFullscreen) {
      await target.requestFullscreen().catch(() => {});
    } else if (document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen().catch(() => {});
    }
  };

  const handleCopyEmbed = async snippet => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedEmbed(true);
      setTimeout(() => setCopiedEmbed(false), 1800);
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

  const handleQuickSaveSlot = async slotId => {
    const engine = engineRef.current;
    if (!engine?.saveManager) return;
    const ok = await engine.saveManager.saveGame(slotId, `Slot ${slotId}`);
    refreshSaveSlots(engine);
    setSaveNotice(
      ok ? `Saved to Slot ${slotId}${activeAvatarName ? ' + synced .pxa' : ''}` : 'Save failed'
    );
  };

  const handleLoadSaveSlot = async slotId => {
    const engine = engineRef.current;
    if (!engine?.saveManager) return;
    const ok = await engine.saveManager.loadGame(slotId);
    setSaveNotice(ok ? `Loaded Slot ${slotId}` : `No valid save in Slot ${slotId}`);
  };

  const handleDeleteSaveSlot = async slotId => {
    const engine = engineRef.current;
    if (!engine?.saveManager) return;
    const ok = await engine.saveManager.deleteSave(slotId);
    refreshSaveSlots(engine);
    setSaveNotice(ok ? `Deleted Slot ${slotId}` : `Failed to delete Slot ${slotId}`);
  };

  const handleExportUpdatedPxa = async () => {
    const mgr = engineRef.current?.avatarBundleManager;
    if (!mgr?.avatarDoc) return;
    const bytes = await mgr.exportToBytes();
    const avatarId = mgr.avatarDoc.id || 'avatar';
    const desktop = typeof window !== 'undefined' ? window.pixosDesktop : null;
    if (desktop?.writeAvatar) {
      try {
        await desktop.writeAvatar(avatarId, bytes, 'pxa');
        setSaveNotice(`Saved updated ${avatarId}.pxa to Desktop Avatar Library`);
        return;
      } catch {
        // Fall back to browser download
      }
    }
    const blob = new Blob([bytes], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${avatarId}.pxa`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setSaveNotice(`Exported updated ${avatarId}.pxa`);
  };

  const returnToLauncher = useCallback(() => {
    requestId.current += 1;
    engineRef.current = null;
    setProblem(null);
    setManifestUrl(null);
    setActivePxzUrl(null);
    setActiveManifest(null);
    setManifestOk(false);
    setGameFile(null);
    setGameTitle('');
    setProgress(null);
    setShowControls(false);
    setShowSaveDrawer(false);
    setSaveSlots([]);
    setActiveAvatarName(null);
    setSaveNotice('');
    setPhase(PHASE.READY);
  }, []);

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
    if (/\.pxa$/i.test(file.name)) {
      handleLoadAvatarFile(file);
    } else if (/\.(pxz|zip|svrn)$/i.test(file.name)) {
      loadPackage(file);
    }
  };

  const loading = phase === PHASE.FETCHING || phase === PHASE.VALIDATING || phase === PHASE.IDLE;
  const isIndeterminate = progress === null;
  const maxSaveSlots = Number(activeManifest?.saveConfig?.slots) || 3;
  const isChromeless = standaloneMode || embedMode;

  return (
    <div
      className={`App${isChromeless ? ' is-standalone' : ''}${embedMode ? ' is-embed' : ''}${dragActive ? ' is-drag-active' : ''}`}
      onDragEnter={handleDragEnter}
      onDragOver={e => e.preventDefault()}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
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
          <Brand />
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
            {!isChromeless && (
              <button className="launcher-button secondary" onClick={returnToLauncher}>
                Back to game library
              </button>
            )}
          </div>
        </main>
      )}

      {phase === PHASE.READY && !manifestOk && (
        <main className="launcher-shell launcher-shell--hub">
          <Brand />
          <section className="launcher-card" aria-labelledby="launcher-heading">
            <div className="hub-header">
              <div>
                <p className="launcher-kicker">PIXOSPRITZ CONSOLE · WEB CARTRIDGE PLAYER</p>
                <h1 id="launcher-heading">One spritz, every screen</h1>
                <p className="launcher-copy">
                  Play public <code>.pxz</code> spritzes and featured promotions right in your
                  browser, or sign in with your <strong>PixoSpritz Account</strong> to access your
                  purchased library &amp; portable <code>.pxa</code> avatars.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="launcher-button compact"
                  onClick={() => setShowAccountModal(true)}
                >
                  {accountSession?.user
                    ? `@${accountSession.user.username || accountSession.user.displayName} · Library`
                    : 'PixoSpritz Account'}
                </button>
                <a
                  className="launcher-button secondary compact hub-feed-link"
                  href={resolvePackageAssetUrl(DEMO_CATALOG_URL)}
                  target="_blank"
                  rel="noreferrer"
                  title="JSON Cartridge Catalog Feed for Desktop & Handheld browsers"
                >
                  catalog.json
                </a>
              </div>
            </div>

            {demoCatalog.length > 0 && (
              <div className="hub-arcade">
                <div className="hub-genre-pills" role="tablist" aria-label="Filter by genre">
                  {genres.map(genre => (
                    <button
                      key={genre}
                      type="button"
                      role="tab"
                      aria-selected={selectedGenre === genre}
                      className={`hub-pill${selectedGenre === genre ? ' is-active' : ''}`}
                      onClick={() => setSelectedGenre(genre)}
                    >
                      {genre}
                    </button>
                  ))}
                </div>

                <div className="hub-grid">
                  {filteredCatalog.map(demo => (
                    <article
                      key={demo.id}
                      className={`hub-cartridge${demo.featured ? ' is-featured' : ''}`}
                    >
                      <div className="hub-cartridge-top">
                        <span className="hub-genre-tag">{demo.genre || 'Game'}</span>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          {accountSession?.user && ownedSpritzIds.has(demo.id) && (
                            <span
                              className="hub-arm-badge"
                              title="Linked to your PixoSpritz Account"
                            >
                              Owned
                            </span>
                          )}
                          {demo.armReady && (
                            <span className="hub-arm-badge" title="Verified under 64MB ARM budget">
                              ARM
                              {demo.uncompressedMB ? ` · ${demo.uncompressedMB.toFixed(1)}MB` : ''}
                            </span>
                          )}
                        </div>
                      </div>
                      <h2 className="hub-cartridge-title">{demo.title || demo.label}</h2>
                      {demo.description && <p className="hub-cartridge-desc">{demo.description}</p>}
                      {Array.isArray(demo.tags) && demo.tags.length > 0 && (
                        <div className="hub-tags">
                          {demo.tags.slice(0, 4).map(tag => (
                            <span key={tag} className="hub-tag">
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="hub-cartridge-actions">
                        <button
                          type="button"
                          className="launcher-button compact"
                          onClick={() =>
                            demo.pxzUrl
                              ? loadRemotePackage(demo.pxzUrl)
                              : loadManifest(demo.manifest)
                          }
                        >
                          Play
                        </button>
                        {demo.pxzUrl && (
                          <a
                            className="launcher-button secondary compact"
                            href={resolvePackageAssetUrl(demo.pxzUrl)}
                            download={`${demo.id}.pxz`}
                          >
                            .pxz
                          </a>
                        )}
                        <button
                          type="button"
                          className="launcher-button secondary compact"
                          onClick={() => {
                            setCopiedEmbed(false);
                            setEmbedModalItem(demo);
                          }}
                        >
                          Embed
                        </button>
                        {buildStudioRemixUrl({ pxz: demo.pxzUrl, demo: demo.id }) && (
                          <a
                            className="launcher-button secondary compact"
                            href={buildStudioRemixUrl({ pxz: demo.pxzUrl, demo: demo.id })}
                            target="_blank"
                            rel="noreferrer"
                            title="Open this cartridge in PixoSpritz Studio to inspect or remix"
                          >
                            Remix in Studio
                          </a>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            )}

            <div className="launcher-divider">
              <span>OR OPEN LOCAL CARTRIDGE / URL</span>
            </div>

            <div className="hub-custom-loaders">
              <label className="package-picker">
                <span className="package-icon" aria-hidden="true">
                  ＋
                </span>
                <span>
                  <strong>Open a local .pxz cartridge</strong>
                  <small>Select or drag-and-drop any .pxz, .svrn, or .zip file</small>
                </span>
                <input
                  type="file"
                  accept=".pxz,.zip,.svrn,application/x-pixozine+zip,application/zip"
                  onChange={event => loadPackage(event.target.files?.[0])}
                />
              </label>

              <form
                className="manifest-form"
                onSubmit={event => {
                  event.preventDefault();
                  const val = manifestInput.trim();
                  if (/\.pxz(\?.*)?$/i.test(val)) {
                    loadRemotePackage(val);
                  } else {
                    loadManifest(val);
                  }
                }}
              >
                <label htmlFor="manifest-url">Hosted manifest or .pxz URL</label>
                <div className="manifest-input-row">
                  <input
                    id="manifest-url"
                    type="text"
                    inputMode="url"
                    placeholder="https://example.com/game/manifest.json or game.pxz"
                    value={manifestInput}
                    onChange={event => setManifestInput(event.target.value)}
                    required
                  />
                  <button className="launcher-button" type="submit">
                    Load
                  </button>
                </div>
              </form>
            </div>
          </section>

          <EmbedModal
            item={embedModalItem}
            copied={copiedEmbed}
            onCopy={handleCopyEmbed}
            onClose={() => setEmbedModalItem(null)}
          />

          <AccountModal
            open={showAccountModal}
            accountSession={accountSession}
            onSignIn={signInAccount}
            onViewLibrary={() => {
              setSelectedGenre('My Library');
              setShowAccountModal(false);
            }}
            onSignOut={() => {
              signInAccount(null);
              setSelectedGenre('All');
              setShowAccountModal(false);
            }}
            onClose={() => setShowAccountModal(false)}
          />

          <p className="launcher-footnote">
            Packages are validated before opening. Scripts run only after the game starts.
          </p>
        </main>
      )}

      {phase === PHASE.READY && manifestOk && (
        <div
          ref={frameRef}
          className={`console-frame${isChromeless ? ' is-standalone' : ''}${embedMode ? ' is-embed' : ''}`}
        >
          {!embedMode && (
            <div className="console-header">
              <div className="console-title">
                <span className="title-pixos">Pixo</span>
                <span className="title-spritz">Spritz</span>
                <span className="title-version">
                  {' '}
                  Console v{pkg.version}
                  {gameTitle ? ` · ${gameTitle}` : ''}
                </span>
              </div>
              <div className="console-status">
                <div className="status-indicator active" />
                <span className="status-text">PLAYING</span>
                <button
                  type="button"
                  className="launcher-button secondary compact"
                  onClick={toggleMute}
                  aria-pressed={muted}
                  title={muted ? 'Unmute audio' : 'Mute audio'}
                >
                  {muted ? 'Unmute' : 'Mute'}
                </button>
                <button
                  type="button"
                  className="launcher-button secondary compact"
                  onClick={() => setTouchPadMode(v => (v === true ? false : true))}
                  aria-pressed={touchPadMode === true}
                  title="Toggle on-screen touch keypad & buttons"
                >
                  {touchPadMode === true ? 'Hide Pad' : 'Touch Pad'}
                </button>
                <button
                  type="button"
                  className="launcher-button secondary compact"
                  onClick={() => {
                    setShowControls(false);
                    setShowSaveDrawer(v => {
                      const next = !v;
                      if (next) refreshSaveSlots();
                      return next;
                    });
                  }}
                  aria-expanded={showSaveDrawer}
                  title="Save Slots & BYOC .pxa Universal Avatar"
                >
                  {activeAvatarName ? `Avatar: ${activeAvatarName}` : 'Saves & Avatar'}
                </button>
                <button
                  type="button"
                  className="launcher-button secondary compact"
                  onClick={() => {
                    setShowSaveDrawer(false);
                    setShowControls(v => !v);
                  }}
                  aria-expanded={showControls}
                >
                  Controls
                </button>
                <button
                  type="button"
                  className="launcher-button secondary compact"
                  onClick={toggleFullscreen}
                >
                  {isFullscreen ? 'Exit Full' : 'Fullscreen'}
                </button>
                {!standaloneMode && activePxzUrl && buildStudioRemixUrl({ pxz: activePxzUrl }) && (
                  <a
                    className="launcher-button secondary compact"
                    href={buildStudioRemixUrl({ pxz: activePxzUrl })}
                    target="_blank"
                    rel="noreferrer"
                    title="Open this cartridge in PixoSpritz Studio"
                  >
                    Remix in Studio
                  </a>
                )}
                {!standaloneMode && (
                  <button
                    type="button"
                    className="launcher-button compact"
                    onClick={returnToLauncher}
                  >
                    Library
                  </button>
                )}
              </div>
            </div>
          )}

          {embedMode && (
            <div className="embed-floating-controls" aria-label="Player controls">
              <button
                type="button"
                className="launcher-button secondary compact"
                onClick={() => setTouchPadMode(v => (v === true ? false : true))}
                aria-pressed={touchPadMode === true}
              >
                Pad
              </button>
              <button
                type="button"
                className="launcher-button secondary compact"
                onClick={toggleMute}
                aria-pressed={muted}
              >
                {muted ? 'Unmute' : 'Mute'}
              </button>
              <button
                type="button"
                className="launcher-button secondary compact"
                onClick={toggleFullscreen}
              >
                {isFullscreen ? 'Exit' : 'Full'}
              </button>
            </div>
          )}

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
          {!embedMode && showSaveDrawer && (
            <SaveAvatarDrawer
              slots={saveSlots}
              maxSlots={maxSaveSlots}
              activeAvatarName={activeAvatarName}
              saveNotice={saveNotice}
              onSaveSlot={handleQuickSaveSlot}
              onLoadSlot={handleLoadSaveSlot}
              onDeleteSlot={handleDeleteSaveSlot}
              onTriggerAvatarPicker={() => avatarInputRef.current?.click()}
              onExportPxa={handleExportUpdatedPxa}
              onClose={() => setShowSaveDrawer(false)}
            />
          )}
          {!embedMode && showControls && (
            <div className="console-controls-popover" role="dialog" aria-label="Game controls">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>Controls</strong>
                <button
                  type="button"
                  className="launcher-button secondary compact"
                  onClick={() => setShowControls(false)}
                >
                  Close
                </button>
              </div>
              <ul>
                <li>
                  <span>Move</span>
                  <span>WASD / Arrow Keys / Gamepad D-Pad</span>
                </li>
                <li>
                  <span>Interact / Confirm</span>
                  <span>E / Enter / Space</span>
                </li>
                <li>
                  <span>Camera Rotate / Pitch</span>
                  <span>Q / R · C</span>
                </li>
                <li>
                  <span>Menu / Back</span>
                  <span>Escape</span>
                </li>
              </ul>
            </div>
          )}

          <div
            className="screen-container"
            style={{ aspectRatio: `${viewport.width} / ${viewport.height}` }}
          >
            <ErrorBoundary onReset={returnToLauncher}>
              <PixosClient
                key={gameFile ? `${gameFile.name}-${gameFile.lastModified}` : manifestUrl}
                width={viewport.width}
                height={viewport.height}
                manifest={manifestUrl ? resolvePackageAssetUrl(manifestUrl) : null}
                zipData={gameFile}
                showTouchControls={touchPadMode}
                onEngineReady={handleEngineReady}
              />
            </ErrorBoundary>
          </div>
        </div>
      )}
    </div>
  );
}

function Brand() {
  return (
    <div className="loading-logo">
      <span className="logo-pixos">Pixo</span>
      <span className="logo-spritz">Spritz</span>
    </div>
  );
}

export default App;
