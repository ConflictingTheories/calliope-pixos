/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { X } from 'lucide-react';
import { addLogListener, removeLogListener } from 'pixospritz-core/engine/utils/debugLogger.js';
import TacticalHudOverlay from '@pixospritz/ui/runtime';
import PlaytestDevTools from './PlaytestDevTools.jsx';
import PlaytestSaveInspector from './PlaytestSaveInspector.jsx';
import { PlaytestToolbar } from './PlaytestToolbar.jsx';
import { PlaytestLogsDrawer } from './PlaytestLogsDrawer.jsx';
import { usePlaytestEngine } from './usePlaytestEngine.js';
import { pickInspectTarget } from './sceneTestInspect.js';
import { applyPlaytestHmrPatch } from './playtestHmr.js';
import { setPlaytestActive } from './playtestState.js';
import { downloadBlob } from '../shared/utils/downloadBlob.js';
import './SceneTest.css';

/**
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
  const [aspectPreset, setAspectPreset] = useState('16:9');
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
  const zipRef = useRef(zip);
  zipRef.current = zip;
  const hasZip = Boolean(zip);

  const effectiveModeFromState = activeMode === '__map_default__' ? '' : activeMode || mode || '';
  const stageCanvasKey = `${runKey}:${scope}:${activeMapId || mapId || ''}:${activeMode}`;

  useEffect(() => {
    setActiveMapId(mapId || '');
  }, [mapId]);

  useEffect(() => {
    setActiveMode(mode || '__map_default__');
  }, [mode]);

  useEffect(() => {
    if (!engineInstance?.renderManager?.setPixelArtScaling) return;
    if (aspectPreset === 'pocket') {
      engineInstance.renderManager.setPixelArtScaling({
        integerScale: true,
        crispSampling: true,
        baseWidth: 640,
        baseHeight: 480,
      });
    } else {
      engineInstance.renderManager.setPixelArtScaling({
        integerScale: false,
        crispSampling: true,
      });
    }
  }, [aspectPreset, engineInstance]);

  useEffect(() => {
    setPlaytestActive(true);
    return () => setPlaytestActive(false);
  }, []);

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

  useEffect(() => {
    if (status === 'running') {
      hudRef.current?.focus();
    }
  }, [status]);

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

  usePlaytestEngine({
    canvasRef,
    hudRef,
    mipmapRef,
    fileRef,
    zipRef,
    engineRef,
    playerRef,
    runtimeZipRef,
    disposeRef,
    spawnOverrideRef,
    onErrorRef,
    activeMapId,
    activeMode,
    mapId,
    mode,
    effectiveModeFromState,
    scope,
    hasZip,
    runKey,
    setStatus,
    setError,
    setEngineInstance,
    setAspectPreset,
    setManifestMeta,
  });

  const handleHotReload = useCallback(async (filePath = null, content = null) => {
    const eng = engineRef.current;
    const rtZip = runtimeZipRef.current;
    if (!eng || !rtZip) return;
    try {
      const res = await applyPlaytestHmrPatch(eng, rtZip, filePath, content);
      eng.uiManager?.toast?.(res.detail || 'Hot-reloaded package', {
        kind: res.ok ? 'info' : 'warn',
        durationMs: 1800,
      });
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
        <PlaytestToolbar
          scope={scope}
          activeMapId={activeMapId}
          mapId={mapId}
          activeMode={activeMode}
          setActiveMapId={setActiveMapId}
          setActiveMode={setActiveMode}
          manifestMeta={manifestMeta}
          status={status}
          paused={paused}
          muted={muted}
          isFullscreen={isFullscreen}
          aspectPreset={aspectPreset}
          setAspectPreset={setAspectPreset}
          fpsBadgeRef={fpsBadgeRef}
          fpsValueRef={fpsValueRef}
          logCountRef={logCountRef}
          logCount={logsRef.current.length}
          showSaveInspector={showSaveInspector}
          setShowSaveInspector={setShowSaveInspector}
          showDevTools={showDevTools}
          setShowDevTools={setShowDevTools}
          showLogs={showLogs}
          setShowLogs={setShowLogs}
          togglePause={togglePause}
          toggleMute={toggleMute}
          toggleFullscreen={toggleFullscreen}
          onHotReload={handleHotReload}
          onRestart={handleRestart}
          onClose={onClose}
        />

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
            className={`ps-scene-test-stage ${aspectPreset === 'fit' ? 'is-fit' : 'is-framed'}${status === 'error' ? ' is-hidden' : ''}`}
            style={
              aspectPreset === 'fit'
                ? undefined
                : aspectPreset === 'pocket'
                  ? {
                      aspectRatio: '4 / 3',
                      maxWidth: '640px',
                      maxHeight: '480px',
                      imageRendering: 'pixelated',
                    }
                  : { aspectRatio: aspectPreset.replace(':', ' / ') }
            }
          >
            <canvas
              key={`gl:${stageCanvasKey}`}
              ref={canvasRef}
              className="ps-scene-test-canvas"
              aria-label="Playtest 3D WebGL viewport"
              width={1280}
              height={720}
            />
            <canvas
              key={`hud:${stageCanvasKey}`}
              ref={hudRef}
              tabIndex={0}
              className="ps-scene-test-canvas ps-scene-test-hud ps-scene-test__canvas"
              aria-label="Interactive playtest game surface"
              width={1280}
              height={720}
              onClick={handleHudAltClick}
            />
            <canvas
              ref={mipmapRef}
              width={256}
              height={256}
              aria-hidden="true"
              className="ps-scene-test__hidden-audio"
            />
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
              <div role="status" className="ps-scene-test__status-toast">
                <span>
                  <strong>Federated Portal Fired:</strong> <code>{federatedNotice.uri}</code>
                  {federatedNotice.transferableKeys.length > 0 &&
                    ` (transfers: ${federatedNotice.transferableKeys.join(', ')})`}
                </span>
                <button
                  type="button"
                  className="ps-btn-icon"
                  onClick={() => setFederatedNotice(null)}
                  aria-label="Dismiss federated portal notice"
                  title="Dismiss"
                >
                  <X size={13} aria-hidden="true" />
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
                downloadBlob(blob, `${mgr.cardDoc?.cardId || 'memory-card'}.pxa`);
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
            <PlaytestLogsDrawer
              logs={logs}
              onClear={() => {
                logsRef.current = [];
                if (logCountRef.current) logCountRef.current.textContent = 'Logs (0)';
                setLogs([]);
              }}
            />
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
