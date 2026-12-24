/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { Loader2, Maximize2, Minimize2, Video } from 'lucide-react';

export default function CutsceneStageHeader({
  mapIds,
  onSelectLiveMap,
  resolvedLiveMap,
  resolvedLiveMapName,
  setResolvedLiveMap,
  setResolvedLiveMapName,
  speed,
  setSpeed,
  autoAdvance,
  setAutoAdvance,
  exportAspect,
  setExportAspect,
  exportFormat,
  setExportFormat,
  isExporting,
  exportProgress,
  showSafeZones,
  setShowSafeZones,
  handleExportSubtitles,
  handleExportVideo,
  stageMaximized,
  setStageMaximized,
}) {
  return (
    <div className="cutscene-tool__pane-header cutscene-tool__pane-header--compact">
      <h4 className="cutscene-tool__pane-title">Preview Stage</h4>
      <div className="cutscene-tool__stage-controls">
        {mapIds.length > 0 && typeof onSelectLiveMap === 'function' && (
          <select
            aria-label="Live stage map"
            value={
              resolvedLiveMap?.id ||
              (mapIds.includes(resolvedLiveMapName) ? resolvedLiveMapName : '')
            }
            onChange={async e => {
              const id = e.target.value;
              if (!id) return;
              const bundle = await onSelectLiveMap(id);
              if (bundle) {
                setResolvedLiveMap(bundle);
                setResolvedLiveMapName(bundle.name || bundle.id || id);
              }
            }}
            className="ps-input"
            title="Select 2.5HD map for live cutscene preview"
          >
            {mapIds.map(id => (
              <option key={id} value={id}>
                Map: {id}
              </option>
            ))}
          </select>
        )}
        <div className="cutscene-tool__speed-group">
          <label className="cutscene-tool__control-label">Speed</label>
          <input
            type="range"
            min="8"
            max="200"
            value={speed}
            onChange={e => setSpeed(Number(e.target.value))}
            className="cutscene-tool__speed-slider"
          />
          <span className="cutscene-tool__speed-val">{speed}</span>
        </div>
        <label className="cutscene-tool__auto-label">
          <input
            type="checkbox"
            checked={autoAdvance}
            onChange={e => setAutoAdvance(e.target.checked)}
            className="cutscene-tool__auto-checkbox"
          />
          Auto
        </label>

        <select
          aria-label="Export aspect ratio"
          value={exportAspect}
          onChange={e => setExportAspect(e.target.value)}
          disabled={isExporting}
          className="ps-input"
          title="Output aspect ratio (16:9 landscape, 9:16 vertical short, 1:1 square, 4:5 portrait)"
        >
          <option value="16:9">16:9</option>
          <option value="9:16">9:16</option>
          <option value="1:1">1:1</option>
          <option value="4:5">4:5</option>
        </select>
        <select
          aria-label="Export video format"
          value={exportFormat}
          onChange={e => setExportFormat(e.target.value)}
          disabled={isExporting}
          className="ps-input"
          title="Output container format (auto falls back cleanly if codec unsupported)"
        >
          <option value="auto">Auto</option>
          <option value="webm">WebM</option>
          <option value="mp4">MP4</option>
        </select>
        <button
          type="button"
          aria-pressed={showSafeZones}
          onClick={() => setShowSafeZones(v => !v)}
          className={`cutscene-tool__quick-btn${showSafeZones ? ' is-active' : ''}`}
          title="Toggle broadcast safe-zone guides (action 90%, title 80%)"
        >
          Safe Zones
        </button>
        <button
          type="button"
          onClick={() => handleExportSubtitles('srt')}
          className="cutscene-tool__quick-btn"
          title="Export captions as .srt"
        >
          .SRT
        </button>
        <button
          type="button"
          onClick={() => handleExportSubtitles('vtt')}
          className="cutscene-tool__quick-btn"
          title="Export captions as WebVTT (.vtt)"
        >
          .VTT
        </button>
        <button
          onClick={handleExportVideo}
          disabled={isExporting}
          className={`cutscene-tool__export-btn ${isExporting ? 'cutscene-tool__export-btn--busy' : ''}`}
          title="Export cutscene video"
        >
          {isExporting ? (
            <>
              <Loader2 size={12} className="cutscene-tool__spinner" aria-hidden="true" />
              {exportProgress?.progress || 0}%
            </>
          ) : (
            <>
              <Video size={12} aria-hidden="true" /> Export
            </>
          )}
        </button>
        <button
          type="button"
          aria-pressed={stageMaximized}
          aria-label={stageMaximized ? 'Restore split editor' : 'Maximize preview stage'}
          onClick={() => setStageMaximized(v => !v)}
          className={`cutscene-tool__quick-btn cutscene-tool__maximize-btn${stageMaximized ? ' is-active' : ''}`}
          title={
            stageMaximized ? 'Show script editor pane' : 'Maximize preview stage (Theater Mode)'
          }
        >
          {stageMaximized ? (
            <Minimize2 size={12} aria-hidden="true" />
          ) : (
            <Maximize2 size={12} aria-hidden="true" />
          )}
          <span>{stageMaximized ? 'Split' : 'Expand'}</span>
        </button>
      </div>
    </div>
  );
}
