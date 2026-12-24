/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useEffect, useRef, useState } from 'react';
import { Loader2, Maximize2, Minimize2, SlidersHorizontal, Video } from 'lucide-react';
import { ViewportFrameSwitcher } from '../../shared/components/ViewportFrameSwitcher.jsx';

/**
 * MapViewportBar-consistent single-row top toolbar for the Cutscene Editor Preview Stage.
 * Keeps primary framing controls (Map, Aspect Frame, Safe Zones, Export, Expand/Split)
 * immediately reachable while tucking secondary playback/caption options into a clean popover.
 */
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
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsRef = useRef(null);

  useEffect(() => {
    if (!optionsOpen) return undefined;
    const onDocDown = e => {
      if (optionsRef.current && !optionsRef.current.contains(e.target)) {
        setOptionsOpen(false);
      }
    };
    const onKey = e => {
      if (e.key === 'Escape') setOptionsOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [optionsOpen]);

  return (
    <div className="cutscene-tool__pane-header cutscene-tool__pane-header--compact">
      <div className="cutscene-tool__header-left">
        <span className="cutscene-tool__mode-badge">2.5HD Stage</span>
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
            className="ps-input cutscene-tool__map-select"
            title="Select 2.5HD map for live cutscene preview"
          >
            {mapIds.map(id => (
              <option key={id} value={id}>
                Map: {id}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="cutscene-tool__stage-controls">
        <ViewportFrameSwitcher
          value={exportAspect}
          onChange={setExportAspect}
          showSafeGuides={showSafeZones}
          onToggleSafeGuides={() => setShowSafeZones(v => !v)}
          includeFree
          compact
        />

        <div className="cutscene-tool__options-menu" ref={optionsRef}>
          <button
            type="button"
            className={`cutscene-tool__quick-btn${optionsOpen ? ' is-active' : ''}`}
            aria-haspopup="menu"
            aria-expanded={optionsOpen}
            onClick={() => setOptionsOpen(v => !v)}
            title="Playback speed, auto-advance, video format, and subtitle exports"
          >
            <SlidersHorizontal size={11} aria-hidden="true" /> Output ▾
          </button>
          {optionsOpen && (
            <div
              className="cutscene-tool__options-popover"
              role="menu"
              aria-label="Playback and export options"
            >
              <div className="cutscene-tool__popover-row">
                <label className="cutscene-tool__control-label">Text Speed</label>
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
                Auto-advance dialogue lines
              </label>
              <div className="cutscene-tool__popover-row">
                <label className="cutscene-tool__control-label" htmlFor="cutscene-export-format">
                  Video Format
                </label>
                <select
                  id="cutscene-export-format"
                  aria-label="Export video format"
                  value={exportFormat}
                  onChange={e => setExportFormat(e.target.value)}
                  disabled={isExporting}
                  className="ps-input"
                >
                  <option value="auto">Auto</option>
                  <option value="webm">WebM</option>
                  <option value="mp4">MP4</option>
                </select>
              </div>
              <div className="cutscene-tool__popover-row">
                <span className="cutscene-tool__control-label">Captions</span>
                <div className="ps-row-xs">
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
                </div>
              </div>
            </div>
          )}
        </div>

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
