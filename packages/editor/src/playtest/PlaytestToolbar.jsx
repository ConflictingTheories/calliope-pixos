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
} from 'lucide-react';

/**
 * Top control bar for the Studio Playtest Runner (`SceneTest`).
 * @param {Record<string, any>} props
 * @returns {JSX.Element}
 */
export function PlaytestToolbar({
  scope,
  activeMapId,
  mapId,
  activeMode,
  setActiveMapId,
  setActiveMode,
  manifestMeta,
  status,
  paused,
  muted,
  isFullscreen,
  aspectPreset,
  setAspectPreset,
  fpsBadgeRef,
  fpsValueRef,
  logCountRef,
  logCount,
  showSaveInspector,
  setShowSaveInspector,
  showDevTools,
  setShowDevTools,
  showLogs,
  setShowLogs,
  togglePause,
  toggleMute,
  toggleFullscreen,
  onHotReload,
  onRestart,
  onClose,
}) {
  return (
    <div className="ps-scene-test-header">
      <span className="ps-scene-test-title">
        <span>{scope === 'game' ? 'Full Game' : `Scene: ${activeMapId || mapId}`}</span>
        {status === 'running' && !paused && <span className="ps-badge ps-badge-live">● LIVE</span>}
        {status === 'running' && !paused && (
          <span
            ref={fpsBadgeRef}
            className="ps-badge ps-scene-test__fps"
            title="Playtest frame rate"
          >
            {fpsValueRef.current != null ? `${fpsValueRef.current} FPS` : ''}
          </span>
        )}
        {aspectPreset === 'pocket' && (
          <span
            className="ps-badge"
            title="Anbernic RG353V Pocket Profile (640x480 4:3, 128 MB RAM budget)"
          >
            RG353V · 640×480
          </span>
        )}
        {status === 'running' && paused && <span className="ps-badge">PAUSED</span>}
        {status === 'loading' && <span className="ps-badge">Loading…</span>}
      </span>
      <div className="ps-scene-test-controls">
        {manifestMeta.maps.length > 0 && scope !== 'game' && (
          <select
            aria-label="Test map"
            className="ps-input ps-scene-test__select"
            value={activeMapId || mapId || ''}
            onChange={e => setActiveMapId(e.target.value)}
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
            className="ps-input ps-scene-test__select"
            value={activeMode || '__map_default__'}
            onChange={e => setActiveMode(e.target.value)}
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
          className="ps-input ps-scene-test__select"
          value={aspectPreset}
          onChange={e => setAspectPreset(e.target.value)}
          title="Preview viewport framing"
        >
          <option value="fit">Fit</option>
          <option value="16:10">16:10</option>
          <option value="16:9">16:9</option>
          <option value="4:3">4:3</option>
          <option value="pocket">Pocket (RG353V 4:3)</option>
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
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          aria-pressed={muted}
          title={muted ? 'Unmute audio' : 'Mute audio'}
        >
          {muted ? (
            <VolumeX size={13} aria-hidden="true" />
          ) : (
            <Volume2 size={13} aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          className="ps-btn"
          onClick={toggleFullscreen}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen preview'}
          aria-pressed={isFullscreen}
          title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen preview'}
        >
          {isFullscreen ? (
            <Minimize2 size={13} aria-hidden="true" />
          ) : (
            <Maximize2 size={13} aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          className="ps-btn"
          onClick={() => onHotReload()}
          title="Hot-reload scripts & data without resetting WebGL"
        >
          <RefreshCw size={13} aria-hidden="true" />
          Hot-Reload
        </button>
        <button type="button" className="ps-btn" onClick={onRestart} title="Restart Scene">
          <RotateCcw size={13} aria-hidden="true" />
          Restart
        </button>
        <button
          type="button"
          className={`ps-btn${showSaveInspector ? ' ps-btn-secondary' : ''}`}
          onClick={() => setShowSaveInspector(v => !v)}
          aria-pressed={showSaveInspector}
          title="Toggle Live Game Saves & Flags Inspector"
        >
          <Database size={13} aria-hidden="true" />
          Saves
        </button>
        <button
          type="button"
          className={`ps-btn${showDevTools ? ' ps-btn-secondary' : ''}`}
          onClick={() => setShowDevTools(v => !v)}
          aria-pressed={showDevTools}
          title="Toggle In-Player DevTools Drawer"
        >
          <Bug size={13} aria-hidden="true" />
          DevTools
        </button>
        <button
          type="button"
          className={`ps-btn${showLogs ? ' ps-btn-secondary' : ''}`}
          onClick={() => setShowLogs(v => !v)}
          aria-pressed={showLogs}
          title="Toggle Runtime Logs"
        >
          <Terminal size={13} />
          <span ref={logCountRef}>Logs ({logCount})</span>
        </button>
        <button type="button" className="ps-btn ps-btn-danger" onClick={onClose}>
          <Square size={12} />
          Stop
        </button>
      </div>
    </div>
  );
}
