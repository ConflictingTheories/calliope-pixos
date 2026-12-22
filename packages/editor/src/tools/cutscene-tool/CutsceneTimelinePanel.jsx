import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crosshair,
  Film,
  Maximize2,
  Minimize2,
  Plus,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  TIMELINE_LANES,
  buildCutsceneTimeline,
  findEventIndexAtTime,
} from './model/cutsceneTimelineModel.js';
import {
  ContextMenu,
  copyTextToClipboard,
  useContextMenu,
} from '../../shared/components/ContextMenu.jsx';
import { useToast } from '../../shared/components/Toast.jsx';
import './CutsceneTimelinePanel.css';

const LANE_QUICK_DIRECTIVES = {
  camera: { label: 'Insert Camera Focus', directive: '@camera focus [x=5,y=5,duration=400]' },
  actors: { label: 'Insert Sprite Walk', directive: '@sprite hero walk 8 8 [duration=500]' },
  dialogue: { label: 'Insert Dialogue Line', directive: 'HERO: New dialogue line.' },
  audio: { label: 'Insert Audio SFX', directive: '@do playSfx [name=audio/sfx/impact.wav]' },
  vfx: { label: 'Insert VFX Burst', directive: '@vfx fire [x=5] [y=5] [z=1] [count=48]' },
  flow: { label: 'Insert Wait (500ms)', directive: 'wait 500' },
};

const MIN_TIMELINE_HEIGHT = 110;
const DEFAULT_TIMELINE_HEIGHT = 155;
const EXPANDED_TIMELINE_HEIGHT = 340;
const MAX_TIMELINE_HEIGHT = 540;
const MIN_ZOOM = 1;
const MAX_ZOOM = 16;

function formatClock(ms, { showTenths = false } = {}) {
  const safeMs = Math.max(0, Number(ms) || 0);
  const totalSec = Math.floor(safeMs / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const base = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  if (showTenths) {
    const tenths = Math.floor((safeMs % 1000) / 100);
    return `${base}.${tenths}`;
  }
  return base;
}

/**
 * Picks a readable major tick interval (in ms) for the given total duration and zoom factor.
 * @param {number} totalMs
 * @param {number} zoom
 * @returns {number}
 */
function pickTickStepMs(totalMs, zoom) {
  const visibleMs = totalMs / Math.max(1, zoom);
  if (visibleMs <= 3000) return 250;
  if (visibleMs <= 7000) return 500;
  if (visibleMs <= 16000) return 1000;
  if (visibleMs <= 35000) return 2000;
  if (visibleMs <= 90000) return 5000;
  if (visibleMs <= 180000) return 10000;
  return 30000;
}

/**
 * Collapsible, vertically resizable, horizontally zoomable 6-lane synchronized timeline panel
 * for SpritzCut (`.pxc`) cutscenes.
 * @param {{ events?: Array<object>, charsPerSec?: number, selectedEventIndex?: number|null, onSelectEvent?: (idx: number) => void, defaultOpen?: boolean }} props
 */
export default function CutsceneTimelinePanel({
  events = [],
  charsPerSec = 60,
  selectedEventIndex = null,
  onSelectEvent = null,
  onDuplicateEvent = null,
  onDeleteEvent = null,
  onMoveEvent = null,
  onInsertDirective = null,
  defaultOpen = true,
}) {
  const toast = useToast();
  const { menu: ctxMenu, openContextMenu, closeContextMenu } = useContextMenu();
  const [open, setOpen] = useState(defaultOpen);
  const [panelHeight, setPanelHeight] = useState(DEFAULT_TIMELINE_HEIGHT);
  const [resizing, setResizing] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [scrubbing, setScrubbing] = useState(false);
  const dragStartRef = useRef({ y: 0, height: DEFAULT_TIMELINE_HEIGHT });
  const scrollContainerRef = useRef(null);
  const rulerRef = useRef(null);

  const timeline = useMemo(
    () => buildCutsceneTimeline(events, { charsPerSec }),
    [events, charsPerSec]
  );
  const totalMs = Math.max(1000, timeline.totalMs || 0);
  const isExpanded = panelHeight >= EXPANDED_TIMELINE_HEIGHT - 16;

  const selectedClip = useMemo(() => {
    if (selectedEventIndex === null || selectedEventIndex === undefined || selectedEventIndex < 0) {
      return null;
    }
    return timeline.clips.find(c => c.index === selectedEventIndex) || null;
  }, [timeline.clips, selectedEventIndex]);

  const playheadPct = selectedClip ? Math.min(100, (selectedClip.startMs / totalMs) * 100) : 0;

  const tickStepMs = useMemo(() => pickTickStepMs(totalMs, zoom), [totalMs, zoom]);
  const rulerTicks = useMemo(() => {
    const ticks = [];
    const showTenths = tickStepMs < 1000;
    for (let t = 0; t <= totalMs; t += tickStepMs) {
      ticks.push({
        ms: t,
        pct: (t / totalMs) * 100,
        label: formatClock(t, { showTenths }),
      });
    }
    return ticks;
  }, [totalMs, tickStepMs]);

  const clampZoom = useCallback(
    val => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(val * 100) / 100)),
    []
  );

  const handleZoomIn = useCallback(() => {
    setZoom(z => clampZoom(z * 1.5));
  }, [clampZoom]);

  const handleZoomOut = useCallback(() => {
    setZoom(z => clampZoom(z / 1.5));
  }, [clampZoom]);

  const handleZoomReset = useCallback(() => {
    setZoom(1);
  }, []);

  const handleStep = useCallback(
    delta => {
      if (!onSelectEvent || events.length === 0) return;
      const cur = selectedEventIndex ?? -1;
      const next = Math.max(0, Math.min(events.length - 1, cur + delta));
      onSelectEvent(next);
    },
    [onSelectEvent, events.length, selectedEventIndex]
  );

  // Keep playhead scrolled into view when zoomed in
  useEffect(() => {
    const scroller = scrollContainerRef.current;
    if (!scroller || zoom <= 1 || !selectedClip) return;
    const trackWidth = scroller.scrollWidth - 88;
    if (trackWidth <= 0) return;
    const targetX = (selectedClip.startMs / totalMs) * trackWidth;
    const viewW = Math.max(100, scroller.clientWidth - 88);
    if (targetX < scroller.scrollLeft + 24 || targetX > scroller.scrollLeft + viewW - 48) {
      scroller.scrollLeft = Math.max(0, targetX - viewW * 0.35);
    }
  }, [selectedClip, zoom, totalMs]);

  const handleResizePointerDown = useCallback(
    e => {
      e.preventDefault();
      dragStartRef.current = { y: e.clientY, height: panelHeight };
      setResizing(true);
    },
    [panelHeight]
  );

  useEffect(() => {
    if (!resizing) return undefined;
    const onMove = mv => {
      const deltaY = dragStartRef.current.y - mv.clientY;
      const next = Math.max(
        MIN_TIMELINE_HEIGHT,
        Math.min(MAX_TIMELINE_HEIGHT, Math.round(dragStartRef.current.height + deltaY))
      );
      setPanelHeight(next);
    };
    const onUp = () => setResizing(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [resizing]);

  const selectAtClientX = useCallback(
    (clientX, targetEl) => {
      if (!onSelectEvent || timeline.clips.length === 0 || !targetEl) return;
      const rect = targetEl.getBoundingClientRect();
      const ratio =
        rect.width > 0 ? Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) : 0;
      const targetIdx = findEventIndexAtTime(timeline, ratio * totalMs);
      if (targetIdx >= 0) onSelectEvent(targetIdx);
    },
    [onSelectEvent, timeline, totalMs]
  );

  const handleRulerPointerDown = useCallback(
    e => {
      e.preventDefault();
      setScrubbing(true);
      selectAtClientX(e.clientX, e.currentTarget);
    },
    [selectAtClientX]
  );

  useEffect(() => {
    if (!scrubbing) return undefined;
    const onMove = mv => {
      selectAtClientX(mv.clientX, rulerRef.current);
    };
    const onUp = () => setScrubbing(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [scrubbing, selectAtClientX]);

  const handleWheelZoom = useCallback(
    e => {
      if (!(e.ctrlKey || e.metaKey || e.altKey)) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.25 : 0.8;
      setZoom(z => clampZoom(z * factor));
    },
    [clampZoom]
  );

  const zoomedWidthStyle = { width: `${Math.round(zoom * 100)}%` };

  return (
    <section
      className={`cutscene-timeline${resizing ? ' is-resizing' : ''}${isExpanded ? ' is-expanded' : ''}`}
      aria-label="Cutscene 6-lane timeline"
    >
      {open && (
        <div
          className="cutscene-timeline__resizer"
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize timeline panel"
          aria-valuemin={MIN_TIMELINE_HEIGHT}
          aria-valuemax={MAX_TIMELINE_HEIGHT}
          aria-valuenow={panelHeight}
          tabIndex={0}
          title="Drag to resize timeline height (double-click to reset)"
          onPointerDown={handleResizePointerDown}
          onDoubleClick={() => setPanelHeight(DEFAULT_TIMELINE_HEIGHT)}
          onKeyDown={e => {
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              setPanelHeight(h => Math.min(MAX_TIMELINE_HEIGHT, h + 24));
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              setPanelHeight(h => Math.max(MIN_TIMELINE_HEIGHT, h - 24));
            }
          }}
        >
          <span className="cutscene-timeline__resizer-grip" aria-hidden="true" />
        </div>
      )}
      <header className="cutscene-timeline__header">
        <button
          type="button"
          className="cutscene-timeline__toggle"
          aria-expanded={open}
          onClick={() => setOpen(v => !v)}
        >
          {open ? (
            <ChevronDown size={13} aria-hidden="true" />
          ) : (
            <ChevronRight size={13} aria-hidden="true" />
          )}
          <span>Timeline · {TIMELINE_LANES.length} tracks</span>
        </button>

        {open && (
          <div className="cutscene-timeline__controls">
            {/* Step prev/next cue */}
            <div className="cutscene-timeline__step-group" role="group" aria-label="Step cues">
              <button
                type="button"
                className="cutscene-timeline__icon-btn"
                aria-label="Previous cue"
                title="Step to previous cue"
                disabled={events.length === 0 || (selectedEventIndex ?? 0) <= 0}
                onClick={() => handleStep(-1)}
              >
                <ChevronLeft size={12} aria-hidden="true" />
              </button>
              <span className="cutscene-timeline__playhead-time" aria-label="Playhead time">
                {selectedClip ? formatClock(selectedClip.startMs, { showTenths: true }) : '00:00.0'}
              </span>
              <button
                type="button"
                className="cutscene-timeline__icon-btn"
                aria-label="Next cue"
                title="Step to next cue"
                disabled={events.length === 0 || (selectedEventIndex ?? -1) >= events.length - 1}
                onClick={() => handleStep(1)}
              >
                <ChevronRight size={12} aria-hidden="true" />
              </button>
            </div>

            {/* Horizontal Zoom Controls */}
            <div className="cutscene-timeline__zoom-group" role="group" aria-label="Timeline zoom">
              <button
                type="button"
                className="cutscene-timeline__icon-btn"
                aria-label="Zoom out timeline"
                title="Zoom out timeline (Ctrl/Cmd + Scroll)"
                disabled={zoom <= MIN_ZOOM}
                onClick={handleZoomOut}
              >
                <ZoomOut size={12} aria-hidden="true" />
              </button>
              <input
                type="range"
                aria-label="Timeline zoom level"
                className="cutscene-timeline__zoom-slider"
                min={MIN_ZOOM}
                max={MAX_ZOOM}
                step={0.25}
                value={zoom}
                onChange={e => setZoom(clampZoom(Number(e.target.value)))}
              />
              <button
                type="button"
                className="cutscene-timeline__icon-btn"
                aria-label="Zoom in timeline"
                title="Zoom in timeline for fine cuts (Ctrl/Cmd + Scroll)"
                disabled={zoom >= MAX_ZOOM}
                onClick={handleZoomIn}
              >
                <ZoomIn size={12} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="cutscene-timeline__zoom-badge"
                aria-label="Reset timeline zoom to fit"
                title="Click to fit entire timeline (1x)"
                onClick={handleZoomReset}
              >
                {zoom === 1 ? 'Fit' : `${zoom.toFixed(1)}x`}
              </button>
            </div>
          </div>
        )}

        <div className="cutscene-timeline__header-right">
          <span className="cutscene-timeline__meta">
            {timeline.clips.length} cues · {formatClock(timeline.totalMs)}
          </span>
          {open && (
            <button
              type="button"
              className="cutscene-timeline__size-btn"
              aria-label={isExpanded ? 'Compact timeline' : 'Expand timeline'}
              title={isExpanded ? 'Compact timeline height' : 'Expand timeline height'}
              onClick={() =>
                setPanelHeight(isExpanded ? DEFAULT_TIMELINE_HEIGHT : EXPANDED_TIMELINE_HEIGHT)
              }
            >
              {isExpanded ? (
                <Minimize2 size={12} aria-hidden="true" />
              ) : (
                <Maximize2 size={12} aria-hidden="true" />
              )}
              <span>{isExpanded ? 'Compact' : 'Expand'}</span>
            </button>
          )}
        </div>
      </header>
      {open && (
        <div
          ref={scrollContainerRef}
          className="cutscene-timeline__body"
          style={{ height: `${panelHeight}px` }}
          onWheel={handleWheelZoom}
        >
          <div className="cutscene-timeline__canvas" style={{ minWidth: '100%' }}>
            {/* Graduated Time Ruler Row */}
            <div className="cutscene-timeline__ruler-row">
              <span className="cutscene-timeline__lane-label cutscene-timeline__lane-label--sticky">
                00:00 → {formatClock(totalMs)}
              </span>
              <div className="cutscene-timeline__track-scroll-slot">
                <div
                  ref={rulerRef}
                  className="cutscene-timeline__ruler"
                  style={zoomedWidthStyle}
                  role="slider"
                  aria-label="Timeline playhead ruler"
                  aria-valuemin={0}
                  aria-valuemax={Math.max(0, events.length - 1)}
                  aria-valuenow={Math.max(0, selectedEventIndex ?? 0)}
                  tabIndex={0}
                  onPointerDown={handleRulerPointerDown}
                  onClick={e => selectAtClientX(e.clientX, e.currentTarget)}
                >
                  {rulerTicks.map(tick => (
                    <span
                      key={tick.ms}
                      className="cutscene-timeline__tick"
                      style={{ left: `${tick.pct}%` }}
                    >
                      <span className="cutscene-timeline__tick-label">{tick.label}</span>
                    </span>
                  ))}
                  {selectedClip && (
                    <span
                      className="cutscene-timeline__playhead-head"
                      style={{ left: `${playheadPct}%` }}
                      aria-hidden="true"
                    />
                  )}
                </div>
              </div>
            </div>

            {/* 6 Synchronized Lanes */}
            {TIMELINE_LANES.map(lane => {
              const laneClips = timeline.lanes[lane.id] || [];
              return (
                <div key={lane.id} className="cutscene-timeline__lane" data-lane={lane.id}>
                  <span className="cutscene-timeline__lane-label cutscene-timeline__lane-label--sticky">
                    {lane.label}
                  </span>
                  <div className="cutscene-timeline__track-scroll-slot">
                    <div
                      className="cutscene-timeline__track"
                      style={zoomedWidthStyle}
                      onContextMenu={e =>
                        openContextMenu(e, { kind: 'lane', lane, count: laneClips.length })
                      }
                    >
                      {selectedClip && (
                        <span
                          className="cutscene-timeline__playhead-line"
                          style={{ left: `${playheadPct}%` }}
                          aria-hidden="true"
                        />
                      )}
                      {laneClips.map((clip, clipIdx) => {
                        const leftPct = (clip.startMs / totalMs) * 100;
                        const rawWidthPct = (clip.durationMs / totalMs) * 100;
                        const minPct = Math.max(0.4, 2 / zoom);
                        const widthPct = Math.max(minPct, rawWidthPct);
                        const isSelected = clip.index === selectedEventIndex;
                        const startClock = formatClock(clip.startMs, { showTenths: true });
                        const endClock = formatClock(clip.endMs, { showTenths: true });
                        return (
                          <button
                            key={`${lane.id}-${clip.index}-${clipIdx}`}
                            type="button"
                            title={`${clip.label} · ${startClock} → ${endClock} (${clip.durationMs}ms)`}
                            className={`cutscene-timeline__clip cutscene-timeline__clip--${lane.id}${isSelected ? ' is-selected' : ''}`}
                            style={{
                              left: `${Math.min(99, leftPct)}%`,
                              width: `${Math.min(100 - leftPct, widthPct)}%`,
                            }}
                            onClick={() => onSelectEvent?.(clip.index)}
                            onContextMenu={e =>
                              openContextMenu(e, {
                                kind: 'clip',
                                lane,
                                clip,
                                startClock,
                                endClock,
                              })
                            }
                          >
                            <span className="cutscene-timeline__clip-label">{clip.label}</span>
                            {zoom >= 2 && (
                              <span className="cutscene-timeline__clip-dur">
                                {clip.durationMs}ms
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {ctxMenu?.data &&
        (() => {
          const data = ctxMenu.data;
          if (data.kind === 'clip') {
            const { lane, clip, startClock, endClock } = data;
            return (
              <ContextMenu
                x={ctxMenu.x}
                y={ctxMenu.y}
                ariaLabel={`Cue actions for ${clip.label}`}
                header={{
                  title: clip.label,
                  subtitle: `${startClock} → ${endClock}`,
                  badge: lane.label,
                  icon: <Film size={13} />,
                }}
                info={[
                  { label: 'Cue #', value: `#${clip.index + 1} of ${events.length}` },
                  { label: 'Duration', value: `${clip.durationMs}ms` },
                  { label: 'Track', value: lane.label },
                ]}
                items={[
                  {
                    id: 'select-cue',
                    label: 'Select & Scrub Here',
                    icon: <Crosshair size={13} />,
                    onClick: () => onSelectEvent?.(clip.index),
                  },
                  {
                    id: 'dup-cue',
                    label: 'Duplicate Cue',
                    icon: <Copy size={13} />,
                    hidden: !onDuplicateEvent,
                    onClick: () => onDuplicateEvent?.(clip.index),
                  },
                  {
                    id: 'move-earlier',
                    label: 'Move Cue Earlier',
                    icon: <ArrowLeft size={13} />,
                    hidden: !onMoveEvent,
                    disabled: clip.index <= 0,
                    onClick: () => onMoveEvent?.(clip.index, -1),
                  },
                  {
                    id: 'move-later',
                    label: 'Move Cue Later',
                    icon: <ArrowRight size={13} />,
                    hidden: !onMoveEvent,
                    disabled: clip.index >= events.length - 1,
                    onClick: () => onMoveEvent?.(clip.index, 1),
                  },
                  { type: 'separator' },
                  {
                    id: 'copy-cue',
                    label: 'Copy Cue Label',
                    icon: <Copy size={13} />,
                    onClick: () => copyTextToClipboard(clip.label, toast, 'Copied cue label'),
                  },
                  { type: 'separator' },
                  {
                    id: 'del-cue',
                    label: 'Delete Cue',
                    icon: <Trash2 size={13} />,
                    shortcut: 'Del',
                    danger: true,
                    hidden: !onDeleteEvent,
                    onClick: () => onDeleteEvent?.(clip.index),
                  },
                ]}
                onClose={closeContextMenu}
              />
            );
          }
          if (data.kind === 'lane') {
            const { lane, count } = data;
            const quick = LANE_QUICK_DIRECTIVES[lane.id];
            return (
              <ContextMenu
                x={ctxMenu.x}
                y={ctxMenu.y}
                ariaLabel={`${lane.label} track actions`}
                header={{
                  title: `${lane.label} Track`,
                  badge: `${count} cues`,
                  icon: <Film size={13} />,
                }}
                info={[
                  { label: 'Total Length', value: formatClock(timeline.totalMs) },
                  { label: 'Zoom', value: `${zoom.toFixed(1)}x` },
                ]}
                items={[
                  {
                    id: 'insert-lane-cue',
                    label: quick?.label || `Insert ${lane.label} Cue`,
                    icon: <Plus size={13} />,
                    hidden: !onInsertDirective || !quick,
                    onClick: () => onInsertDirective?.(quick.directive),
                  },
                  { type: 'separator' },
                  {
                    id: 'zoom-in',
                    label: 'Zoom In Timeline',
                    icon: <ZoomIn size={13} />,
                    disabled: zoom >= MAX_ZOOM,
                    onClick: handleZoomIn,
                  },
                  {
                    id: 'zoom-out',
                    label: 'Zoom Out Timeline',
                    icon: <ZoomOut size={13} />,
                    disabled: zoom <= MIN_ZOOM,
                    onClick: handleZoomOut,
                  },
                  {
                    id: 'zoom-fit',
                    label: 'Fit Timeline (1x)',
                    icon: <Maximize2 size={13} />,
                    disabled: zoom === 1,
                    onClick: handleZoomReset,
                  },
                  {
                    id: 'toggle-expand',
                    label: isExpanded ? 'Compact Timeline Height' : 'Expand Timeline Height',
                    icon: isExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />,
                    onClick: () =>
                      setPanelHeight(
                        isExpanded ? DEFAULT_TIMELINE_HEIGHT : EXPANDED_TIMELINE_HEIGHT
                      ),
                  },
                ]}
                onClose={closeContextMenu}
              />
            );
          }
          return null;
        })()}
    </section>
  );
}
