/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import { useState, useEffect, useRef, useCallback } from 'react';
import PropTypes from 'prop-types';
import JSZip from 'jszip';
import {
  Bug,
  Database,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Square,
  Terminal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { addLogListener, removeLogListener } from 'pixospritz-core/engine/utils/debugLogger.js';
import { minecraftia } from 'pixospritz-core/engine/core/hud/index.js';
import TacticalHudOverlay from 'pixospritz-core/components/TacticalHudOverlay.jsx';
import { normalizePointerEvent } from 'pixospritz-core/engine/core/input/normalizePointerEvent.js';
import PlaytestDevTools from './PlaytestDevTools.jsx';
import PlaytestSaveInspector from './PlaytestSaveInspector.jsx';
import { pickInspectTarget } from './sceneTestInspect.js';

/**
 * Reads a zip.js FS entry in the requested format without re-archiving the package.
 * @param {Record<string, any>} entry
 * @param {string} [type='string']
 * @returns {Promise<any>}
 */
async function readFsEntry(entry, type = 'string') {
  if (!entry) return null;
  const normType = String(type || 'string').toLowerCase();
  if (normType === 'string' && typeof entry.getText === 'function') {
    return entry.getText();
  }
  if (
    (normType === 'uint8array' || normType === 'arraybuffer' || normType === 'base64') &&
    typeof entry.getUint8Array === 'function'
  ) {
    const bytes = await entry.getUint8Array();
    if (normType === 'uint8array') return bytes;
    if (normType === 'base64') {
      const CHUNK = 0x8000;
      const parts = [];
      for (let i = 0; i < bytes.length; i += CHUNK) {
        parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK)));
      }
      return btoa(parts.join(''));
    }
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  }
  if (normType === 'blob' && typeof entry.getBlob === 'function') {
    return entry.getBlob();
  }
  if (entry?.data?.getData) {
    const stream = new TransformStream();
    const response = new Response(stream.readable);
    let dataPromise;
    switch (type) {
      case 'arraybuffer':
      case 'arrayBuffer':
        dataPromise = response.arrayBuffer();
        break;
      case 'blob':
        dataPromise = response.blob();
        break;
      case 'uint8array':
        dataPromise = response.arrayBuffer().then(buf => new Uint8Array(buf));
        break;
      default:
        dataPromise = response.text();
    }
    await entry.data.getData(stream.writable);
    return dataPromise;
  }
  return null;
}

/**
 * Wraps a zip.js FS tree in a zero-copy JSZip-compatible adapter (supporting
 * string lookup, RegExp queries, and hot-reload text overrides) so Studio
 * Playtest launches immediately without re-compressing and re-unzipping the
 * entire .pxz package on every run.
 * @param {Record<string, any>} zip
 * @returns {Record<string, any>|null}
 */
function createLiveZipAdapter(zip) {
  if (!zip || typeof zip.file === 'function') return zip;
  if (!zip.root) return null;

  const overrides = new Map();
  const entryByPath = new Map();
  const walk = (node, prefix = '') => {
    for (const child of node?.children || []) {
      const parentPath = prefix ? `${prefix}/${child.name}` : child.name;
      const fullPath = (child.fullName?.includes('/') ? child.fullName : parentPath).replace(
        /^\/+/,
        ''
      );
      if (child.directory) {
        walk(child, parentPath);
      } else if (fullPath) {
        entryByPath.set(fullPath, child);
      }
    }
  };
  walk(zip.root);

  const makeStringHandle = (name, text) => ({
    name,
    async: async type => {
      if (type === 'arraybuffer' || type === 'arrayBuffer') {
        return new TextEncoder().encode(text).buffer;
      }
      if (type === 'blob') return new Blob([text]);
      if (type === 'uint8array') return new TextEncoder().encode(text);
      return text;
    },
  });

  const resolvePath = target => {
    const clean = String(target || '').replace(/^\/+/, '');
    if (!clean) return null;
    if (overrides.has(clean)) return { path: clean, override: overrides.get(clean) };
    if (entryByPath.has(clean)) return { path: clean, entry: entryByPath.get(clean) };
    const suffix = `/${clean}`;
    for (const [p, entry] of entryByPath.entries()) {
      if (p.endsWith(suffix)) return { path: p, entry };
    }
    return null;
  };

  return {
    file(pathOrRegex, content) {
      if (typeof pathOrRegex === 'string' && content !== undefined) {
        overrides.set(pathOrRegex.replace(/^\/+/, ''), String(content));
        return this;
      }
      if (pathOrRegex instanceof RegExp) {
        const results = [];
        const seen = new Set();
        for (const [p, text] of overrides.entries()) {
          if (pathOrRegex.test(p)) {
            seen.add(p);
            results.push(makeStringHandle(p, text));
          }
        }
        for (const [p, entry] of entryByPath.entries()) {
          if (!seen.has(p) && pathOrRegex.test(p)) {
            results.push({ name: p, async: type => readFsEntry(entry, type) });
          }
        }
        return results;
      }
      const hit = resolvePath(pathOrRegex);
      if (!hit) return null;
      if (hit.override !== undefined) return makeStringHandle(hit.path, hit.override);
      return { name: hit.path, async: type => readFsEntry(hit.entry, type) };
    },
    async has(path) {
      return Boolean(resolvePath(path));
    },
  };
}

/**
 * Reads package text.
 * @param {JSZip} zip - ZIP.
 * @param {string} path - Path.
 * @returns {Promise<string|null>}
 */
async function readPackageText(zip, path) {
  const entry = typeof zip?.file === 'function' ? zip.file(path) : null;
  if (entry?.async) return entry.async('string');
  const adapter = createLiveZipAdapter(zip);
  const adapted = adapter?.file?.(path);
  return adapted?.async ? adapted.async('string') : null;
}

/**
 * Renders the SceneTest component.
 * @param {{ mapId: string, mode: string, zip: Record<string, any>, scope?: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function SceneTest({
  mapId,
  mode,
  zip,
  scope = 'scene',
  spawnOverride = null,
  onClose,
  onError,
  onInspectTarget,
}) {
  const canvasRef = useRef(null);
  const hudRef = useRef(null);
  const stageRef = useRef(null);
  const mipmapRef = useRef(null);
  const fileRef = useRef(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [showDevTools, setShowDevTools] = useState(false);
  const [showSaveInspector, setShowSaveInspector] = useState(false);
  const [logs, setLogs] = useState([]);
  const [runKey, setRunKey] = useState(0);
  const [aspectPreset, setAspectPreset] = useState('16:9'); // 'fit' | '16:10' | '16:9' | '4:3'
  const [fps, setFps] = useState(null);
  const [activeMapId, setActiveMapId] = useState(mapId || '');
  const [activeMode, setActiveMode] = useState(mode || '__map_default__');
  const [manifestMeta, setManifestMeta] = useState({ maps: [], modes: [], theme: null, hud: null });
  const [federatedNotice, setFederatedNotice] = useState(null);
  const [engineInstance, setEngineInstance] = useState(null);
  const engineRef = useRef(null);
  const playerRef = useRef(null);
  const runtimeZipRef = useRef(null);
  const disposeRef = useRef(null);
  const spawnOverrideRef = useRef(spawnOverride);
  spawnOverrideRef.current = spawnOverride;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const effectiveModeFromState = activeMode === '__map_default__' ? '' : activeMode || mode || '';
  const stageCanvasKey = `${runKey}:${scope}:${activeMapId || mapId || ''}:${activeMode}`;

  useEffect(() => {
    setActiveMapId(mapId || '');
  }, [mapId]);

  useEffect(() => {
    setActiveMode(mode || '__map_default__');
  }, [mode]);

  // Suspend background Studio WebGL viewports while playtest is active so two
  // full WebGL2 pipelines (shadow map + HDR/MSAA/Bloom FBOs) never contend for the GPU.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    window.__PIXOS_PLAYTEST_ACTIVE__ = true;
    window.dispatchEvent(new CustomEvent('pixos:playtest-active', { detail: { active: true } }));
    return () => {
      window.__PIXOS_PLAYTEST_ACTIVE__ = false;
      window.dispatchEvent(new CustomEvent('pixos:playtest-active', { detail: { active: false } }));
    };
  }, []);

  // Live FPS telemetry sampled from engine.frameCount on a 500ms interval (zero
  // duplicate rAF loop and zero React re-renders unless DevTools drawer is open).
  const fpsBadgeRef = useRef(null);
  const fpsValueRef = useRef(null);
  useEffect(() => {
    if (status !== 'running' || paused) {
      fpsValueRef.current = null;
      if (fpsBadgeRef.current) fpsBadgeRef.current.textContent = '';
      if (showDevTools) setFps(null);
      return undefined;
    }
    let lastFrames = engineRef.current?.frameCount || 0;
    let lastTime = performance.now();
    const timer = setInterval(() => {
      const eng = engineRef.current;
      if (!eng) return;
      const now = performance.now();
      const elapsed = now - lastTime;
      if (elapsed <= 0) return;
      const currFrames = eng.frameCount || 0;
      const nextFps = Math.max(0, Math.round(((currFrames - lastFrames) * 1000) / elapsed));
      lastFrames = currFrames;
      lastTime = now;
      fpsValueRef.current = nextFps;
      if (fpsBadgeRef.current) fpsBadgeRef.current.textContent = `${nextFps} FPS`;
      if (showDevTools) setFps(nextFps);
    }, 500);
    return () => clearInterval(timer);
  }, [status, paused, showDevTools]);

  // Escape key closes Play mode (unless dialogue/menu/cutscene/results is open; Shift+Escape always exits)
  useEffect(() => {
    const onKey = e => {
      if (e.key === 'Escape') {
        if (e.repeat) return;
        if (!e.shiftKey) {
          if (e.defaultPrevented) return;
          const w =
            engineRef.current?.getContext?.()?.world || engineRef.current?.spritz?.world || null;
          if (
            engineRef.current?.isGameplayLocked?.() ||
            w?._pendingMessage ||
            w?._pendingChoice ||
            document.querySelector(
              '.pixos-hud-action-menu, .pixos-hud-battle-results, .pixos-ui-menu, .pixos-hud-dialogue'
            )
          ) {
            return;
          }
        }
        e.stopPropagation();
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Auto-focus HUD canvas once running so keyboard controls work immediately
  useEffect(() => {
    if (status === 'running') {
      hudRef.current?.focus();
    }
  }, [status]);

  // Buffer live engine logs in a ref and flush on a throttled cadence so noisy
  // runtime logs never force per-message React re-renders of the playtest stage.
  const logsRef = useRef([]);
  const logCountRef = useRef(null);
  const showLogsRef = useRef(showLogs);
  showLogsRef.current = showLogs;

  useEffect(() => {
    let flushTimer = null;
    const flush = () => {
      flushTimer = null;
      if (logCountRef.current) {
        logCountRef.current.textContent = `Logs (${logsRef.current.length})`;
      }
      if (showLogsRef.current) {
        setLogs(logsRef.current.slice());
      }
    };
    const onLog = msg => {
      const buf = logsRef.current;
      buf.push(msg);
      if (buf.length > 200) buf.splice(0, buf.length - 200);
      if (!flushTimer) {
        flushTimer = setTimeout(flush, 250);
      }
    };
    addLogListener(onLog);
    return () => {
      removeLogListener(onLog);
      if (flushTimer) clearTimeout(flushTimer);
    };
  }, []);

  useEffect(() => {
    if (showLogs) {
      setLogs(logsRef.current.slice());
    }
  }, [showLogs]);

  const togglePause = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    const nextPaused = !paused;
    if (eng.spritz?.world) {
      eng.spritz.world.isPaused = nextPaused;
    }
    eng.timeScale = nextPaused ? 0 : 1;
    setPaused(nextPaused);
  }, [paused]);

  const handleRestart = useCallback(() => {
    setPaused(false);
    setError(null);
    logsRef.current = [];
    if (logCountRef.current) logCountRef.current.textContent = 'Logs (0)';
    setLogs([]);
    setRunKey(k => k + 1);
  }, []);

  const toggleMute = useCallback(() => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    const audio = engineRef.current?.audioSystem;
    if (audio && typeof audio.setChannelMuted === 'function') {
      audio.setChannelMuted('master', nextMuted);
      audio.setChannelMuted('music', nextMuted);
      audio.setChannelMuted('sfx', nextMuted);
    }
  }, [muted]);

  const toggleFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.();
      setIsFullscreen(false);
    } else if (stageRef.current?.requestFullscreen) {
      stageRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleStageKeyEvent = useCallback(e => {
    try {
      playerRef.current?.onKeyEvent?.(e.nativeEvent || e);
    } catch {
      // swallow until engine initialized
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let errored = false;
    let resizeObserver = null;
    let localEngine = null;
    let disposed = false;
    const hudElForCleanup = hudRef.current;

    const onPointerEvent = e => {
      try {
        const hudCanvas = hudRef.current;
        const adjusted = normalizePointerEvent(e, hudCanvas);
        if (adjusted && playerRef.current?.onTouchEvent) {
          playerRef.current.onTouchEvent(adjusted);
        }
      } catch {
        // swallow until engine initialized
      }
    };

    const teardownLocalEngine = () => {
      if (disposed) return;
      disposed = true;
      resizeObserver?.disconnect();
      resizeObserver = null;
      if (hudElForCleanup) {
        hudElForCleanup.removeEventListener('touchstart', onPointerEvent);
        hudElForCleanup.removeEventListener('touchmove', onPointerEvent);
        hudElForCleanup.removeEventListener('touchend', onPointerEvent);
        hudElForCleanup.removeEventListener('touchcancel', onPointerEvent);
        hudElForCleanup.removeEventListener('mousedown', onPointerEvent);
        hudElForCleanup.removeEventListener('mouseup', onPointerEvent);
        hudElForCleanup.removeEventListener('mousemove', onPointerEvent);
      }
      playerRef.current = null;
      if (localEngine) {
        try {
          if (localEngine.requestId) {
            cancelAnimationFrame(localEngine.requestId);
            localEngine.requestId = null;
          }
          if (typeof localEngine.destroy === 'function') {
            localEngine.destroy();
          } else {
            localEngine.close?.();
          }
        } catch (err) {
          console.warn('SceneTest engine teardown failed:', err);
        }
        if (engineRef.current === localEngine) {
          engineRef.current = null;
        }
        localEngine = null;
      }
    };

    /**
     * Best-effort loads the canonical minecraftia HUD font (matching Console WebGLView).
     * @returns {Promise<void>}
     */
    async function loadHudFont() {
      if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) {
        return;
      }
      const candidates = [
        minecraftia,
        new FontFace('minecraftia', 'url(/pixospritz/font/minecraftia.ttf)'),
        new FontFace('minecraftia', 'url(/console/pixospritz/font/minecraftia.ttf)'),
      ].filter(Boolean);
      for (const face of candidates) {
        try {
          await face.load();
          document.fonts.add(face);
          return;
        } catch {
          // try next candidate
        }
      }
    }

    /**
     * Initializes the Studio playtest engine instance with full Console parity.
     * @returns {Promise<void>}
     */
    async function init() {
      try {
        setStatus('loading');
        setEngineInstance(null);
        window.dispatchEvent(new CustomEvent('pixos:hud-reset'));

        if (!zip) {
          throw new Error('Open a package before testing a scene or game.');
        }

        const canvas = canvasRef.current;
        if (!canvas) throw new Error('Canvas not available');

        const [{ default: GLEngine }, { default: SpritzPlayer }] = await Promise.all([
          import('pixospritz-core/engine/core/index.js'),
          import('pixospritz-core/spritz/player.js'),
          loadHudFont(),
        ]);

        if (cancelled) return;

        const width = canvas.clientWidth || canvas.width || 1280;
        const height = canvas.clientHeight || canvas.height || 720;
        canvas.width = width;
        canvas.height = height;
        const hudCanvas = hudRef.current;
        if (hudCanvas) {
          hudCanvas.width = width;
          hudCanvas.height = height;
        }
        const fileInput = fileRef.current;

        const engine = new GLEngine(canvas, hudCanvas, mipmapRef.current, fileInput, width, height);
        localEngine = engine;
        engineRef.current = engine;
        engine.triggerError = err => {
          console.error('SceneTest engine error:', err);
          errored = true;
          if (!cancelled) {
            setError(err?.message || String(err));
            setStatus('error');
            onErrorRef.current?.(err);
          }
        };

        const player = new SpritzPlayer();
        playerRef.current = player;

        let runtimeZip = createLiveZipAdapter(zip);
        if (!runtimeZip && zip && typeof zip.file !== 'function') {
          if (typeof zip.exportUint8Array === 'function') {
            const bytes = await zip.exportUint8Array();
            runtimeZip = await JSZip.loadAsync(bytes);
          } else if (typeof zip.exportBlob === 'function') {
            const blob = await zip.exportBlob();
            runtimeZip = await JSZip.loadAsync(await blob.arrayBuffer());
          }
        }
        if (!runtimeZip) runtimeZip = zip;
        if (cancelled) {
          teardownLocalEngine();
          return;
        }
        runtimeZipRef.current = runtimeZip;

        let parsedManifestDoc = null;
        let manifestTheme = null;
        let manifestHud = null;
        try {
          const manifestText = await readPackageText(runtimeZip, 'manifest.json');
          if (manifestText) {
            parsedManifestDoc = JSON.parse(manifestText);
            manifestTheme = parsedManifestDoc.theme || null;
            manifestHud = parsedManifestDoc.hud || null;
            const mapList = (parsedManifestDoc.maps || [])
              .map(m => (typeof m === 'string' ? m : m?.id || m?.name))
              .filter(Boolean);
            const modeList = (parsedManifestDoc.modes || [])
              .map(m => (typeof m === 'string' ? m : m?.id || m?.name))
              .filter(Boolean);
            if (!cancelled) {
              const res = parsedManifestDoc.settings?.resolution;
              if (Array.isArray(res) && Number(res[0]) > 0 && Number(res[1]) > 0) {
                const ratio = Number(res[0]) / Number(res[1]);
                if (Math.abs(ratio - 16 / 9) < 0.08) setAspectPreset('16:9');
                else if (Math.abs(ratio - 16 / 10) < 0.08) setAspectPreset('16:10');
                else if (Math.abs(ratio - 4 / 3) < 0.08) setAspectPreset('4:3');
              }
              setManifestMeta({
                maps: mapList,
                modes: modeList,
                theme: manifestTheme,
                hud: manifestHud,
              });
            }
          }
        } catch {
          // Optional manifest metadata for switcher / theme
        }

        if (cancelled) {
          teardownLocalEngine();
          return;
        }

        const effectiveMapId = activeMapId || mapId;
        const effectiveMode = effectiveModeFromState;

        if (runtimeZip && scope === 'game') {
          const manifestText = parsedManifestDoc
            ? null
            : await readPackageText(runtimeZip, 'manifest.json');
          const rawManifest = parsedManifestDoc || (manifestText ? JSON.parse(manifestText) : null);
          if (!rawManifest) throw new Error('Package has no root manifest.json');
          const manifest = SpritzPlayer.prepareManifest(rawManifest).manifest;
          player.bundleGame = { zip: runtimeZip, manifest };
        } else if (runtimeZip && effectiveMapId) {
          const mapPath = `maps/${effectiveMapId}/map.json`;
          const cellsPath = `maps/${effectiveMapId}/cells.json`;
          const mapText = await readPackageText(runtimeZip, mapPath);
          if (!mapText) throw new Error(`Map not found: ${mapPath}`);
          const cellsText = await readPackageText(runtimeZip, cellsPath);

          const mapJson = mapText ? JSON.parse(mapText) : null;
          if (mapJson && effectiveMode) mapJson.mode = effectiveMode;
          const cellsJson = cellsText ? JSON.parse(cellsText) : null;
          if (parsedManifestDoc) {
            player.manifest = parsedManifestDoc;
          }
          player.bundleZip = runtimeZip;
          player.bundleMap = { id: effectiveMapId, mapJson, cellsJson };
        }

        if (cancelled) {
          teardownLocalEngine();
          return;
        }

        setStatus('starting');
        await engine.init(player);

        if (cancelled || errored) {
          teardownLocalEngine();
          return;
        }

        // Play-from-Here: spawn avatar at selected cell if spawnOverride was provided
        const activeSpawn = spawnOverrideRef.current;
        if (activeSpawn && typeof activeSpawn.x === 'number' && typeof activeSpawn.y === 'number') {
          const world = engine.spritz?.world;
          const zone = world?.currentZone;
          const avatar =
            zone?.avatar ||
            world?.spriteDict?.['avatar'] ||
            zone?.getSpriteById?.('avatar') ||
            zone?.spriteList?.find(s => s?.bindCamera) ||
            zone?.spriteList?.[0];
          if (avatar?.pos) {
            avatar.pos.x = activeSpawn.x;
            avatar.pos.y = activeSpawn.y;
            const hz = activeSpawn.z ?? zone?.getHeight?.(activeSpawn.x, activeSpawn.y);
            if (typeof hz === 'number' && !Number.isNaN(hz)) avatar.pos.z = hz;
            engine.renderManager?.camera?.setTarget?.({
              x: avatar.pos.x,
              y: avatar.pos.y,
              z: avatar.pos.z,
            });
          }
        }

        // Wire native pointer & touch listeners matching Console WebGLView
        if (hudCanvas) {
          hudCanvas.addEventListener('touchstart', onPointerEvent, { passive: false });
          hudCanvas.addEventListener('touchmove', onPointerEvent, { passive: false });
          hudCanvas.addEventListener('touchend', onPointerEvent, { passive: false });
          hudCanvas.addEventListener('touchcancel', onPointerEvent, { passive: false });
          hudCanvas.addEventListener('mousedown', onPointerEvent, { passive: false });
          hudCanvas.addEventListener('mouseup', onPointerEvent, { passive: false });
          hudCanvas.addEventListener('mousemove', onPointerEvent, { passive: false });
        }

        // Sync WebGL + HUD canvas dimensions and start the main game loop.
        // Coalesce ResizeObserver callbacks via rAF so layout changes never rebuild
        // HDR/MSAA/Bloom FBOs multiple times in one frame.
        engine.handleResize?.();
        requestAnimationFrame(() => {
          if (!cancelled && !disposed) engine.handleResize?.();
        });
        if (typeof ResizeObserver !== 'undefined') {
          let resizeRaf = null;
          resizeObserver = new ResizeObserver(() => {
            if (resizeRaf != null) return;
            resizeRaf = requestAnimationFrame(() => {
              resizeRaf = null;
              if (!cancelled && !disposed) engine.handleResize?.();
            });
          });
          resizeObserver.observe(canvas);
          if (hudCanvas) resizeObserver.observe(hudCanvas);
        }
        setEngineInstance(engine);
        engine.render();
        hudCanvas?.focus?.();
        setStatus('running');
        window.dispatchEvent(new CustomEvent('px:scene-test-rendered'));

        disposeRef.current = teardownLocalEngine;
      } catch (e) {
        console.error('SceneTest failed:', e);
        teardownLocalEngine();
        if (!cancelled) {
          setEngineInstance(null);
          setError(e?.message || String(e));
          setStatus('error');
          onErrorRef.current?.(e);
        }
      }
    }

    init();

    return () => {
      cancelled = true;
      teardownLocalEngine();
      disposeRef.current = null;
      runtimeZipRef.current = null;
      setEngineInstance(null);
      window.dispatchEvent(new CustomEvent('pixos:hud-reset'));
    };
  }, [activeMapId, activeMode, mapId, mode, scope, zip, runKey]);

  // Live hot-reload of .pxs, .pxc, and data/*.json edits without tearing down WebGL
  const handleHotReload = useCallback(async (filePath = null, content = null) => {
    const eng = engineRef.current;
    const rtZip = runtimeZipRef.current;
    if (!eng || !rtZip) return;
    try {
      if (filePath && content !== null && typeof rtZip.file === 'function') {
        rtZip.file(filePath, content);
      }
      const world = eng.spritz?.world;
      if (filePath?.endsWith('.pxs') || !filePath) {
        if (filePath && content !== null) {
          eng.spritz?.interpreter?.registerScript?.(filePath, content);
        } else {
          eng.spritz?.interpreter?.clearModuleCache?.();
        }
        world?.currentZone?.loadScripts?.(true);
      }
      if (filePath?.startsWith('data/') && filePath.endsWith('.json')) {
        if (eng.contentDatabase?.loadFromZip) {
          await eng.contentDatabase.loadFromZip(rtZip);
          eng.contentDatabase.hydrateEngine(eng, world);
        } else if (world?.characters?.loadFromZip) {
          await world.characters.loadFromZip(rtZip);
        }
      }
      eng.uiManager?.toast?.(
        filePath ? `Hot-reloaded ${filePath}` : 'Hot-reloaded scripts & data',
        { kind: 'info', durationMs: 1800 }
      );
    } catch (e) {
      console.warn('Hot-reload failed:', e);
    }
  }, []);

  useEffect(() => {
    const onHotReloadEvent = e => {
      const { path, content } = e.detail || {};
      handleHotReload(path, content);
    };
    const onFederatedPortal = e => {
      const detail = e.detail;
      if (!detail) return;
      setFederatedNotice({
        uri: detail.uri || `pxz://${detail.universeId}/${detail.worldId}`,
        worldId: detail.worldId,
        portalId: detail.portalId,
        transferableKeys: detail.transferRules?.transferableKeys || [],
      });
    };
    window.addEventListener('pixos:hot-reload-file', onHotReloadEvent);
    window.addEventListener('pixos:federated-portal', onFederatedPortal);
    return () => {
      window.removeEventListener('pixos:hot-reload-file', onHotReloadEvent);
      window.removeEventListener('pixos:federated-portal', onFederatedPortal);
    };
  }, [handleHotReload]);

  const handleHudAltClick = useCallback(
    e => {
      if (!e.altKey || !onInspectTarget) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = e.currentTarget.getBoundingClientRect();
      const target = pickInspectTarget(
        engineRef.current,
        e.clientX - rect.left,
        e.clientY - rect.top,
        rect.width,
        rect.height,
        activeMapId || mapId || 'main'
      );
      onInspectTarget(target);
    },
    [activeMapId, mapId, onInspectTarget]
  );

  return (
    <div
      className="ps-modal-overlay ps-scene-test-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Playtest Runner"
    >
      <div className="ps-scene-test">
        <div className="ps-scene-test-header">
          <span className="ps-scene-test-title">
            <span>{scope === 'game' ? 'Full Game' : `Scene: ${activeMapId || mapId}`}</span>
            {status === 'running' && !paused && (
              <span className="ps-badge ps-badge-live">● LIVE</span>
            )}
            {status === 'running' && !paused && (
              <span
                ref={fpsBadgeRef}
                className="ps-badge"
                title="Playtest frame rate"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {fpsValueRef.current != null ? `${fpsValueRef.current} FPS` : ''}
              </span>
            )}
            {status === 'running' && paused && <span className="ps-badge">PAUSED</span>}
            {status === 'loading' && <span className="ps-badge">Loading…</span>}
          </span>
          <div className="ps-scene-test-controls">
            {manifestMeta.maps.length > 0 && scope !== 'game' && (
              <select
                aria-label="Test map"
                className="ps-input"
                value={activeMapId || mapId || ''}
                onChange={e => setActiveMapId(e.target.value)}
                style={{ fontSize: 11, padding: '3px 6px', width: 'auto' }}
                title="Switch tested zone"
              >
                {manifestMeta.maps.map(m => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            )}
            {manifestMeta.modes.length > 0 && scope !== 'game' && (
              <select
                aria-label="Test mode"
                className="ps-input"
                value={activeMode || '__map_default__'}
                onChange={e => setActiveMode(e.target.value)}
                style={{ fontSize: 11, padding: '3px 6px', width: 'auto' }}
                title="Override map script mode"
              >
                <option value="__map_default__">Map Default Mode</option>
                {manifestMeta.modes.map(m => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label="Viewport aspect ratio"
              className="ps-input"
              value={aspectPreset}
              onChange={e => setAspectPreset(e.target.value)}
              style={{ fontSize: 11, padding: '3px 6px', width: 'auto' }}
              title="Preview viewport framing"
            >
              <option value="fit">Fit</option>
              <option value="16:10">16:10</option>
              <option value="16:9">16:9</option>
              <option value="4:3">4:3</option>
            </select>
            {status === 'running' && (
              <button type="button" className="ps-btn" onClick={togglePause} title="Pause / Resume">
                {paused ? <Play size={13} /> : <Pause size={13} />}
                {paused ? 'Resume' : 'Pause'}
              </button>
            )}
            <button
              type="button"
              className="ps-btn"
              onClick={toggleMute}
              title={muted ? 'Unmute audio' : 'Mute audio'}
            >
              {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
            </button>
            <button
              type="button"
              className="ps-btn"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen preview'}
            >
              {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>
            <button
              type="button"
              className="ps-btn"
              onClick={() => handleHotReload()}
              title="Hot-reload scripts & data without resetting WebGL"
            >
              <RefreshCw size={13} />
              Hot-Reload
            </button>
            <button type="button" className="ps-btn" onClick={handleRestart} title="Restart Scene">
              <RotateCcw size={13} />
              Restart
            </button>
            <button
              type="button"
              className={`ps-btn${showSaveInspector ? ' ps-btn-secondary' : ''}`}
              onClick={() => setShowSaveInspector(v => !v)}
              title="Toggle Live Game Saves & Flags Inspector"
            >
              <Database size={13} />
              Saves
            </button>
            <button
              type="button"
              className={`ps-btn${showDevTools ? ' ps-btn-secondary' : ''}`}
              onClick={() => setShowDevTools(v => !v)}
              title="Toggle In-Player DevTools Drawer"
            >
              <Bug size={13} />
              DevTools
            </button>
            <button
              type="button"
              className={`ps-btn${showLogs ? ' ps-btn-secondary' : ''}`}
              onClick={() => setShowLogs(v => !v)}
              title="Toggle Runtime Logs"
            >
              <Terminal size={13} />
              <span ref={logCountRef}>Logs ({logsRef.current.length})</span>
            </button>
            <button type="button" className="ps-btn ps-btn-danger" onClick={onClose}>
              <Square size={12} />
              Stop
            </button>
          </div>
        </div>

        <div className="ps-scene-test-body">
          {status === 'error' && (
            <div className="ps-scene-test-error">
              <h3>Failed to start scene</h3>
              <p>{error}</p>
              <button type="button" className="ps-btn ps-btn-secondary" onClick={onClose}>
                Back to Editor
              </button>
            </div>
          )}
          <div
            ref={stageRef}
            tabIndex={-1}
            onKeyDownCapture={handleStageKeyEvent}
            onKeyUpCapture={handleStageKeyEvent}
            className={`ps-scene-test-stage ${aspectPreset === 'fit' ? 'is-fit' : ''}`}
            style={{
              display: status === 'error' ? 'none' : undefined,
              ...(aspectPreset === 'fit'
                ? { width: '100%', height: '100%', maxWidth: 'none' }
                : {
                    aspectRatio: aspectPreset.replace(':', ' / '),
                    maxHeight: '100%',
                    maxWidth: '100%',
                    margin: 'auto',
                  }),
            }}
          >
            <canvas
              key={`gl:${stageCanvasKey}`}
              ref={canvasRef}
              className="ps-scene-test-canvas"
              width={1280}
              height={720}
            />
            <canvas
              key={`hud:${stageCanvasKey}`}
              ref={hudRef}
              tabIndex={0}
              className="ps-scene-test-canvas ps-scene-test-hud"
              width={1280}
              height={720}
              onClick={handleHudAltClick}
              style={{
                touchAction: 'none',
                cursor: 'pointer',
                pointerEvents: 'auto',
                outline: 'none',
              }}
            />
            <canvas ref={mipmapRef} width={256} height={256} style={{ display: 'none' }} />
            <input ref={fileRef} type="file" hidden />
            <TacticalHudOverlay
              key={`overlay:${stageCanvasKey}`}
              renderDialogue={true}
              theme={manifestMeta.theme}
              hudLayout={manifestMeta.hud}
              engine={engineInstance}
              containerRef={stageRef}
              controlsHint="WASD: Move · E: Interact · Alt+Click: Inspect · Drag/Q/R: Rotate · Scroll: Zoom · Shift+Esc: Exit"
            />
            {federatedNotice && (
              <div
                role="status"
                style={{
                  position: 'absolute',
                  top: 12,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  zIndex: 40,
                  background: 'rgba(15, 23, 42, 0.94)',
                  border: '1px solid #38bdf8',
                  borderRadius: 8,
                  padding: '8px 14px',
                  color: '#f8fafc',
                  fontSize: 12,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
                }}
              >
                <span>
                  <strong>Federated Portal Fired:</strong> <code>{federatedNotice.uri}</code>
                  {federatedNotice.transferableKeys.length > 0 &&
                    ` (transfers: ${federatedNotice.transferableKeys.join(', ')})`}
                </span>
                <button
                  type="button"
                  className="ps-btn-icon"
                  onClick={() => setFederatedNotice(null)}
                  title="Dismiss"
                >
                  <X size={13} />
                </button>
              </div>
            )}
          </div>

          {showSaveInspector && (
            <PlaytestSaveInspector
              gameId={engineRef.current?.spritz?.manifest?.id || activeMapId || 'playtest'}
              getRuntimeState={() => {
                const eng = engineRef.current;
                return {
                  flags: eng?.store?.all ? { ...eng.store.all() } : {},
                  zone: eng?.spritz?.world?.currentZoneId || activeMapId || 'main',
                  avatarName: eng?.avatarBundleManager?.avatarDoc?.name || null,
                };
              }}
              onApplyRuntimeState={snap => {
                const eng = engineRef.current;
                if (!eng?.store?.set || !snap?.flags) return;
                for (const [k, v] of Object.entries(snap.flags)) {
                  eng.store.set(k, v);
                }
              }}
              onLoadPxaCard={async bytes => {
                const eng = engineRef.current;
                if (eng?.loadByocAvatar) await eng.loadByocAvatar(bytes);
              }}
              onExportPxaCard={async () => {
                const eng = engineRef.current;
                const mgr = eng?.avatarBundleManager;
                if (!mgr?.exportToBytes) return;
                const bytes = await mgr.exportToBytes();
                const blob = new Blob([bytes], { type: 'application/zip' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${mgr.cardDoc?.cardId || 'memory-card'}.pxa`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 4000);
              }}
              onMountModOverlay={async (bytes, modId) => {
                const eng = engineRef.current;
                if (!eng?.mountModOverlay) return { ok: false, reason: 'Engine not ready' };
                return eng.mountModOverlay(bytes, modId);
              }}
              onClose={() => setShowSaveInspector(false)}
            />
          )}

          {showDevTools && (
            <PlaytestDevTools
              engineRef={engineRef}
              fps={fps}
              onClose={() => setShowDevTools(false)}
            />
          )}

          {showLogs && (
            <div className="ps-scene-test-logs">
              <div className="ps-scene-test-logs-header">
                <span>Engine Console</span>
                <button
                  type="button"
                  className="ps-btn-icon"
                  onClick={() => {
                    logsRef.current = [];
                    if (logCountRef.current) logCountRef.current.textContent = 'Logs (0)';
                    setLogs([]);
                  }}
                  title="Clear logs"
                >
                  <X size={13} />
                </button>
              </div>
              <div className="ps-scene-test-logs-body">
                {logs.length === 0 ? (
                  <div className="ps-scene-test-logs-empty">No runtime messages yet.</div>
                ) : (
                  logs.map((m, i) => (
                    <div key={i} className={`ps-scene-test-log is-${m.level || 'info'}`}>
                      <span className="ps-scene-test-log-comp">[{m.component}]</span>{' '}
                      <span>{m.text}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div className="ps-scene-test-hint">
          Playing{' '}
          <strong>{scope === 'game' ? 'all initial game zones' : activeMapId || mapId}</strong>
          {scope !== 'game' && (
            <>
              {' '}
              in <strong>{effectiveModeFromState || 'default'}</strong> mode
            </>
          )}
          . <strong>Alt+Click</strong> any NPC or portal to inspect it in Studio, or press{' '}
          <strong>Esc</strong> to return.
        </div>
      </div>
    </div>
  );
}

SceneTest.propTypes = {
  mapId: PropTypes.string,
  mode: PropTypes.string,
  zip: PropTypes.object,
  scope: PropTypes.string,
  spawnOverride: PropTypes.shape({
    x: PropTypes.number,
    y: PropTypes.number,
    z: PropTypes.number,
  }),
  onClose: PropTypes.func,
  onError: PropTypes.func,
  onInspectTarget: PropTypes.func,
};
