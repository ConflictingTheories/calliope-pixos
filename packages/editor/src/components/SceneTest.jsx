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
import { addLogListener, removeLogListener } from 'pixospritz-core/engine/utils/debug-logger.js';
import TacticalHudOverlay from 'pixospritz-core/components/TacticalHudOverlay.jsx';
import { normalizePointerEvent } from 'pixospritz-core/engine/core/input/normalizePointerEvent.js';
import PlaytestDevTools from './PlaytestDevTools.jsx';
import PlaytestSaveInspector from './PlaytestSaveInspector.jsx';
import { pickInspectTarget } from './sceneTestInspect.js';

/**
 * Reads package text.
 * @param {JSZip} zip - ZIP.
 * @param {string} path - Path.
 * @returns {Promise<null>}
 */
async function readPackageText(zip, path) {
  const entry = typeof zip?.file === 'function' ? zip.file(path) : null;
  if (entry?.async) return entry.async('string');

  const findEntry = (node, target, prefix = '') => {
    for (const child of node?.children || []) {
      const parentPath = prefix ? `${prefix}/${child.name}` : child.name;
      const fullPath = child.fullName?.includes('/') ? child.fullName : parentPath;
      if (fullPath === target || fullPath.endsWith(target)) return child;
      if (child.directory) {
        const found = findEntry(child, target, parentPath);
        if (found) return found;
      }
    }
    return null;
  };
  const fsEntry = findEntry(zip?.root || zip, path);
  if (!fsEntry) return null;
  if (typeof fsEntry.getText === 'function') return fsEntry.getText();
  if (fsEntry.data?.getData) {
    const stream = new TransformStream();
    const text = new Response(stream.readable).text();
    await fsEntry.data.getData(stream.writable);
    return text;
  }
  return null;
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
  const gamepadRef = useRef(null);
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
  const runtimeZipRef = useRef(null);
  const disposeRef = useRef(null);

  const effectiveModeFromState = activeMode === '__map_default__' ? '' : activeMode || mode || '';
  const stageCanvasKey = `${runKey}:${scope}:${activeMapId || mapId || ''}:${activeMode}`;

  useEffect(() => {
    setActiveMapId(mapId || '');
  }, [mapId]);

  useEffect(() => {
    setActiveMode(mode || '__map_default__');
  }, [mode]);

  // Live FPS telemetry while playtesting
  useEffect(() => {
    if (status !== 'running' || paused) {
      setFps(null);
      return undefined;
    }
    let rafId = null;
    let frames = 0;
    let last = performance.now();
    const tick = now => {
      frames += 1;
      if (now - last >= 500) {
        setFps(Math.round((frames * 1000) / (now - last)));
        frames = 0;
        last = now;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId != null) cancelAnimationFrame(rafId);
    };
  }, [status, paused]);

  // Escape key closes Play mode (unless dialogue/menu/cutscene/results is open; Shift+Escape always exits)
  useEffect(() => {
    const onKey = e => {
      if (e.key === 'Escape') {
        if (e.repeat) return;
        if (!e.shiftKey) {
          if (e.defaultPrevented) return;
          const w =
            engineRef.current?.getContext?.()?.world ||
            engineRef.current?.spritz?.world ||
            (typeof window !== 'undefined' ? window.__pixosWorld : null);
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

  // Capture live engine logs during playtest
  useEffect(() => {
    const onLog = msg => {
      setLogs(prev => [...prev.slice(-199), msg]);
    };
    addLogListener(onLog);
    return () => removeLogListener(onLog);
  }, []);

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

  useEffect(() => {
    let cancelled = false;
    let errored = false;
    let resizeObserver = null;
    let localEngine = null;
    let disposed = false;

    const teardownLocalEngine = () => {
      if (disposed) return;
      disposed = true;
      resizeObserver?.disconnect();
      resizeObserver = null;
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
     * Initializes the instance.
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
        ]);

        if (cancelled) return;

        const width = canvas.clientWidth || canvas.width || 960;
        const height = canvas.clientHeight || canvas.height || 600;
        canvas.width = width;
        canvas.height = height;
        const hudCanvas = hudRef.current;
        if (hudCanvas) {
          hudCanvas.width = width;
          hudCanvas.height = height;
        }
        const gamepadCanvas = gamepadRef.current;
        const fileInput = fileRef.current;

        const engine = new GLEngine(
          canvas,
          hudCanvas,
          mipmapRef.current,
          gamepadCanvas,
          fileInput,
          width,
          height
        );
        localEngine = engine;
        engineRef.current = engine;
        engine.triggerError = err => {
          console.error('SceneTest engine error:', err);
          errored = true;
          if (!cancelled) {
            setError(err?.message || String(err));
            setStatus('error');
            onError?.(err);
          }
        };

        const player = new SpritzPlayer();

        let runtimeZip = zip;
        if (zip && typeof zip.file !== 'function') {
          if (typeof zip.exportUint8Array === 'function') {
            const bytes = await zip.exportUint8Array();
            runtimeZip = await JSZip.loadAsync(bytes);
          } else if (typeof zip.exportBlob === 'function') {
            const blob = await zip.exportBlob();
            runtimeZip = await JSZip.loadAsync(await blob.arrayBuffer());
          }
        }
        if (cancelled) {
          teardownLocalEngine();
          return;
        }
        runtimeZipRef.current = runtimeZip;

        let manifestTheme = null;
        let manifestHud = null;
        try {
          const manifestText = await readPackageText(runtimeZip, 'manifest.json');
          if (manifestText) {
            const parsedManifest = JSON.parse(manifestText);
            manifestTheme = parsedManifest.theme || null;
            manifestHud = parsedManifest.hud || null;
            const mapList = (parsedManifest.maps || [])
              .map(m => (typeof m === 'string' ? m : m?.id || m?.name))
              .filter(Boolean);
            const modeList = (parsedManifest.modes || [])
              .map(m => (typeof m === 'string' ? m : m?.id || m?.name))
              .filter(Boolean);
            if (!cancelled) {
              const res = parsedManifest.settings?.resolution;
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
          const manifestText = await readPackageText(runtimeZip, 'manifest.json');
          if (!manifestText) throw new Error('Package has no root manifest.json');
          const manifest = SpritzPlayer.prepareManifest(JSON.parse(manifestText)).manifest;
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
        if (
          spawnOverride &&
          typeof spawnOverride.x === 'number' &&
          typeof spawnOverride.y === 'number'
        ) {
          const world = engine.spritz?.world;
          const zone = world?.currentZone;
          const avatar =
            zone?.avatar ||
            world?.spriteDict?.['avatar'] ||
            zone?.getSpriteById?.('avatar') ||
            zone?.spriteList?.find(s => s?.bindCamera) ||
            zone?.spriteList?.[0];
          if (avatar?.pos) {
            avatar.pos.x = spawnOverride.x;
            avatar.pos.y = spawnOverride.y;
            const hz = spawnOverride.z ?? zone?.getHeight?.(spawnOverride.x, spawnOverride.y);
            if (typeof hz === 'number' && !Number.isNaN(hz)) avatar.pos.z = hz;
            engine.renderManager?.camera?.setTarget?.({
              x: avatar.pos.x,
              y: avatar.pos.y,
              z: avatar.pos.z,
            });
          }
        }

        // Sync WebGL + HUD canvas dimensions and start the main game loop.
        engine.handleResize?.();
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => engine.handleResize?.());
          resizeObserver.observe(canvas);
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
          onError?.(e);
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
  }, [activeMapId, activeMode, mapId, mode, scope, spawnOverride, zip, runKey]);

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
      if (
        filePath?.startsWith('data/') &&
        filePath.endsWith('.json') &&
        world?.characters?.loadFromZip
      ) {
        await world.characters.loadFromZip(rtZip);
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
            {status === 'running' && !paused && fps != null && (
              <span
                className="ps-badge"
                title="Playtest frame rate"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {fps} FPS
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
              Logs ({logs.length})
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
              width={960}
              height={600}
            />
            <canvas
              key={`hud:${stageCanvasKey}`}
              ref={hudRef}
              tabIndex={0}
              className="ps-scene-test-canvas ps-scene-test-hud"
              width={960}
              height={600}
              onClick={handleHudAltClick}
              onTouchStart={e => {
                const eng = engineRef.current;
                if (!eng?.inputManager?.mouse) return;
                eng.inputManager.mouse.mouseEvent(
                  normalizePointerEvent(e, hudRef.current, 'mousedown')
                );
              }}
              onTouchMove={e => {
                const eng = engineRef.current;
                if (!eng?.inputManager?.mouse) return;
                eng.inputManager.mouse.mouseEvent(
                  normalizePointerEvent(e, hudRef.current, 'mousemove')
                );
              }}
              onTouchEnd={e => {
                const eng = engineRef.current;
                if (!eng?.inputManager?.mouse) return;
                eng.inputManager.mouse.mouseEvent(
                  normalizePointerEvent(e, hudRef.current, 'mouseup')
                );
              }}
              style={{
                touchAction: 'none',
                cursor: 'pointer',
                pointerEvents: 'auto',
                outline: 'none',
              }}
            />
            <canvas ref={mipmapRef} width={256} height={256} style={{ display: 'none' }} />
            <canvas ref={gamepadRef} width={960} height={200} style={{ display: 'none' }} />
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
              engineRef={engineRef}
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
                  onClick={() => setLogs([])}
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
