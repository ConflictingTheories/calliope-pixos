import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Maximize2, Minimize2 } from 'lucide-react';
import {
  TIMELINE_LANES,
  buildCutsceneTimeline,
  findEventIndexAtTime,
} from './model/cutsceneTimelineModel.js';
import './CutsceneTimelinePanel.css';

const MIN_TIMELINE_HEIGHT = 120;
const DEFAULT_TIMELINE_HEIGHT = 190;
const EXPANDED_TIMELINE_HEIGHT = 360;
const MAX_TIMELINE_HEIGHT = 540;

function formatClock(ms) {
  const totalSec = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Collapsible, vertically resizable 6-lane synchronized timeline panel for SpritzCut (`.pxc`) cutscenes.
 * @param {{ events?: Array<object>, charsPerSec?: number, selectedEventIndex?: number|null, onSelectEvent?: (idx: number) => void, defaultOpen?: boolean }} props
 */
export default function CutsceneTimelinePanel({
  events = [],
  charsPerSec = 60,
  selectedEventIndex = null,
  onSelectEvent = null,
  defaultOpen = true,
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [panelHeight, setPanelHeight] = useState(DEFAULT_TIMELINE_HEIGHT);
  const [resizing, setResizing] = useState(false);
  const dragStartRef = useRef({ y: 0, height: DEFAULT_TIMELINE_HEIGHT });

  const timeline = useMemo(
    () => buildCutsceneTimeline(events, { charsPerSec }),
    [events, charsPerSec]
  );
  const totalMs = Math.max(1000, timeline.totalMs || 0);
  const isExpanded = panelHeight >= EXPANDED_TIMELINE_HEIGHT - 16;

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

  const handleRulerClick = e => {
    if (!onSelectEvent || timeline.clips.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio =
      rect.width > 0 ? Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) : 0;
    const targetIdx = findEventIndexAtTime(timeline, ratio * totalMs);
    if (targetIdx >= 0) onSelectEvent(targetIdx);
  };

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
        <div className="cutscene-timeline__body" style={{ height: `${panelHeight}px` }}>
          <div className="cutscene-timeline__ruler-row">
            <span className="cutscene-timeline__lane-label">00:00 → {formatClock(totalMs)}</span>
            <div
              className="cutscene-timeline__ruler"
              role="slider"
              aria-label="Timeline playhead ruler"
              aria-valuemin={0}
              aria-valuemax={Math.max(0, events.length - 1)}
              aria-valuenow={Math.max(0, selectedEventIndex ?? 0)}
              tabIndex={0}
              onClick={handleRulerClick}
            />
          </div>
          {TIMELINE_LANES.map(lane => {
            const laneClips = timeline.lanes[lane.id] || [];
            return (
              <div key={lane.id} className="cutscene-timeline__lane" data-lane={lane.id}>
                <span className="cutscene-timeline__lane-label">{lane.label}</span>
                <div className="cutscene-timeline__track">
                  {laneClips.map(clip => {
                    const leftPct = (clip.startMs / totalMs) * 100;
                    const widthPct = Math.max(2, (clip.durationMs / totalMs) * 100);
                    const isSelected = clip.index === selectedEventIndex;
                    return (
                      <button
                        key={`${lane.id}-${clip.index}`}
                        type="button"
                        title={clip.label}
                        className={`cutscene-timeline__clip cutscene-timeline__clip--${lane.id}${isSelected ? ' is-selected' : ''}`}
                        style={{
                          left: `${Math.min(98, leftPct)}%`,
                          width: `${Math.min(100 - leftPct, widthPct)}%`,
                        }}
                        onClick={() => onSelectEvent?.(clip.index)}
                      >
                        {clip.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
