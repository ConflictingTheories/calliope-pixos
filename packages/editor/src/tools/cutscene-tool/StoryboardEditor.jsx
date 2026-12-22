import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Clock, Drama, FileText, Keyboard, MessageSquare, Zap } from 'lucide-react';
import CutsceneCueInspector from './CutsceneCueInspector.jsx';

const EVENT_VISUALS = {
  dialogue: { Icon: MessageSquare, color: 'var(--color-text-primary)', label: 'Dialogue' },
  cutin: { Icon: Drama, color: 'var(--color-text-secondary)', label: 'Cutin' },
  wait: { Icon: Clock, color: 'var(--color-warning)', label: 'Wait' },
  action: { Icon: Zap, color: 'var(--color-text-secondary)', label: 'Action' },
  comment: { Icon: FileText, color: 'var(--color-text-secondary)', label: 'Comment' },
};

const EXPRESSION_EMOJIS = {
  smile: '😊',
  happy: '😊',
  sad: '😢',
  angry: '😠',
  annoyed: '😠',
  shocked: '😨',
  surprised: '😨',
  neutral: '😐',
  smirk: '😏',
  worried: '😰',
  tired: '😴',
};

const ACTION_COMMAND_GROUPS = [
  {
    group: 'Stage & Camera',
    items: [
      { label: 'Backdrop', cmd: '@backdrop textures/room.png [fadeIn=500]' },
      { label: 'Cam Zoom', cmd: '@camera zoom [distance=10] [duration=350]' },
      { label: 'Cam Focus', cmd: '@camera focus [x=5] [y=5] [duration=400]' },
      { label: 'Shake', cmd: '@camera shake [intensity=6] [duration=300]' },
      { label: 'Fade (Shader)', cmd: '@transition fade [direction=out,duration=500]' },
      { label: 'Bayer Fade (Pixel)', cmd: '@transition bayer_fade [direction=out,duration=500]' },
      { label: 'Iris Wipe (Pixel)', cmd: '@transition iris_wipe [direction=out,duration=600]' },
      { label: 'Battle Shatter (Pixel)', cmd: '@transition battle_shatter [duration=700]' },
      {
        label: 'Diamond Wipe (Shader)',
        cmd: '@transition diamond_wipe [direction=out,duration=550]',
      },
      { label: 'Zone', cmd: '@zone next_zone [effect=fade,duration=500]' },
    ],
  },
  {
    group: 'Atmosphere & VFX',
    items: [
      { label: 'Atmosphere', cmd: '@atmosphere dusk [duration=600]' },
      { label: 'Fog', cmd: '@fog [color=#1e293b] [near=8] [far=28]' },
      { label: 'Bloom', cmd: '@bloom [intensity=0.8] [threshold=0.6]' },
      { label: 'Light', cmd: '@light [color=#fbbf24] [intensity=1.2]' },
      { label: 'VFX', cmd: '@vfx fire [x=5] [y=5] [z=1] [count=48]' },
      { label: 'Effect', cmd: '@effect flash [duration=180]' },
      { label: 'Hitstop', cmd: '@hitstop 140' },
      { label: 'Time Scale', cmd: '@timescale 0.35 [duration=400]' },
    ],
  },
  {
    group: 'Characters, Audio & Flow',
    items: [
      { label: 'Char', cmd: '@char HERO sprite=characters/hero' },
      { label: 'Walk', cmd: '@sprite npc walk 10 13 [duration=550]' },
      { label: 'Bubble', cmd: '@bubble hero "!" [duration=900]' },
      { label: 'BGM', cmd: '@do playBgm [name=audio/music/bgm_theme.wav]' },
      { label: 'SFX', cmd: '@do playSfx [name=audio/sfx/impact.wav]' },
      { label: 'Stop BGM', cmd: '@do stopBgm' },
      { label: 'Set Flag', cmd: '@do setFlag [name=quest_started,value=true]' },
      { label: 'Script', cmd: '@script scripts/event.pxs' },
      { label: 'Choice', cmd: '@choice "Yes" -> yes_branch | "No" -> no_branch' },
      { label: 'Label', cmd: '@label yes_branch' },
      { label: 'Goto', cmd: '@goto end_scene' },
    ],
  },
];

/**
 * Visual drag-and-drop storyboard editor for SpritzCut 2.0 cutscene events.
 * @param {{\n *   events: Array<{ type: string, speaker?: string, content?: string, duration?: number, command?: string, meta?: { sprite?: string, expression?: string } }>,
 *   setEvents: (next: Array<Record<string, any>>) => void,
 *   setTextContent: (script: string) => void,
 *   serializeEvents: (events: Array<Record<string, any>>) => string,
 *   pushHistorySnapshot: (next: Array<Record<string, any>>, options?: { debounced?: boolean }) => void,
 *   portraitOptions?: Array<{ label: string, value: string }>,
 *   onSelectEvent?: (index: number) => void
 * }} props - Storyboard editor props.
 * @returns {JSX.Element}
 */
export default function StoryboardEditor({
  events,
  setEvents,
  setTextContent,
  serializeEvents,
  pushHistorySnapshot,
  portraitOptions,
  selectedIndex: controlledSelectedIndex = null,
  onSelectEvent,
  onPreviewTransition = null,
  onCaptureStageCamera = null,
}) {
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [selectedIndex, setSelectedIndex] = useState(controlledSelectedIndex);
  const [showAddMenu, setShowAddMenu] = useState(false);

  useEffect(() => {
    if (controlledSelectedIndex !== null && controlledSelectedIndex !== undefined) {
      setSelectedIndex(controlledSelectedIndex);
    }
  }, [controlledSelectedIndex]);

  const selectIndex = useCallback(
    idx => {
      setSelectedIndex(idx);
      if (idx !== null && typeof onSelectEvent === 'function') {
        onSelectEvent(idx);
      }
    },
    [onSelectEvent]
  );

  const knownSpeakers = useMemo(() => {
    const speakers = new Set();
    events.forEach(ev => {
      if (ev.speaker) speakers.add(ev.speaker.toUpperCase());
    });
    return Array.from(speakers);
  }, [events]);

  const eventsRef = useRef(events);
  eventsRef.current = events;

  const updateEventFields = useCallback(
    (index, patch, options = {}) => {
      const next = (eventsRef.current || []).map((ev, i) => {
        if (i !== index) return ev;
        if (patch.meta) {
          return { ...ev, ...patch, meta: { ...ev.meta, ...patch.meta } };
        }
        return { ...ev, ...patch };
      });
      eventsRef.current = next;
      setEvents(next);
      setTextContent(serializeEvents(next));
      pushHistorySnapshot(next, { debounced: Boolean(options.debounced) });
    },
    [setEvents, setTextContent, serializeEvents, pushHistorySnapshot]
  );

  const updateEvent = useCallback(
    (index, field, value, options = {}) => {
      const isTextField = field === 'speaker' || field === 'content' || field === 'command';
      updateEventFields(index, field === 'meta' ? { meta: value } : { [field]: value }, {
        debounced: options.debounced ?? isTextField,
      });
    },
    [updateEventFields]
  );

  const addEvent = useCallback(
    (type, insertAfter = null) => {
      const newEvent =
        type === 'dialogue' || type === 'cutin'
          ? { type, speaker: '', content: '', portrait: '', meta: {} }
          : type === 'wait'
            ? { type, duration: 1, command: 'wait 1000' }
            : { type, command: '', speaker: '', content: '' };

      let next;
      if (insertAfter !== null && insertAfter >= 0) {
        next = [...events.slice(0, insertAfter + 1), newEvent, ...events.slice(insertAfter + 1)];
        setSelectedIndex(insertAfter + 1);
      } else {
        next = [...events, newEvent];
        setSelectedIndex(events.length);
      }
      setEvents(next);
      setTextContent(serializeEvents(next));
      pushHistorySnapshot(next);
      setShowAddMenu(false);
    },
    [events, setEvents, setTextContent, serializeEvents, pushHistorySnapshot]
  );

  const removeEvent = useCallback(
    index => {
      if (events.length <= 1) return;
      const next = events.filter((_, i) => i !== index);
      setEvents(next);
      setTextContent(serializeEvents(next));
      pushHistorySnapshot(next);
      if (selectedIndex === index) setSelectedIndex(null);
      else if (selectedIndex > index) setSelectedIndex(selectedIndex - 1);
    },
    [events, setEvents, setTextContent, serializeEvents, pushHistorySnapshot, selectedIndex]
  );

  const handleDragStart = index => setDraggedIndex(index);

  const handleDragOver = (e, index) => {
    e.preventDefault();
    if (draggedIndex !== null && draggedIndex !== index) {
      setDropTarget(index);
    }
  };

  const handleDrop = index => {
    if (draggedIndex !== null && draggedIndex !== index) {
      const next = [...events];
      const [dragged] = next.splice(draggedIndex, 1);
      next.splice(index, 0, dragged);
      setEvents(next);
      setTextContent(serializeEvents(next));
      pushHistorySnapshot(next);
    }
    setDraggedIndex(null);
    setDropTarget(null);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
    setDropTarget(null);
  };

  const renderEventCard = (ev, idx) => {
    const visualKey = EVENT_VISUALS[ev.type] ? ev.type : 'action';
    const visual = EVENT_VISUALS[visualKey];
    const accentClass = `storyboard-accent--${visualKey}`;
    const isSelected = selectedIndex === idx;
    const isDragging = draggedIndex === idx;
    const isDropTarget = dropTarget === idx;
    const cardClass = [
      'storyboard-card',
      isSelected && 'storyboard-card--selected',
      isDropTarget && 'storyboard-card--drop',
      isDragging && 'storyboard-card--dragging',
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <div
        key={idx}
        draggable
        onDragStart={() => handleDragStart(idx)}
        onDragOver={e => handleDragOver(e, idx)}
        onDrop={() => handleDrop(idx)}
        onDragEnd={handleDragEnd}
        onClick={() => selectIndex(isSelected ? null : idx)}
        className={cardClass}
      >
        <div className="storyboard-card__handle">
          <span className={`storyboard-card__icon ${accentClass}`} aria-hidden="true">
            <visual.Icon size={14} />
          </span>
          <span className={`storyboard-card__type-badge ${accentClass}`}>
            {visual.label.slice(0, 3)}
          </span>
        </div>

        <div className="storyboard-card__preview">
          {(ev.type === 'dialogue' || ev.type === 'cutin') && (
            <>
              <div className={`storyboard-card__speaker ${accentClass}`}>
                {ev.speaker || <span className="storyboard-card__placeholder">Speaker?</span>}
                {ev.meta?.expression && (
                  <span className="storyboard-card__expr">
                    {EXPRESSION_EMOJIS[ev.meta.expression] || ''}
                  </span>
                )}
              </div>
              <div className="storyboard-card__line">
                {ev.content || (
                  <span className="storyboard-card__placeholder">Enter dialogue...</span>
                )}
              </div>
            </>
          )}
          {ev.type === 'wait' && (
            <div className={`storyboard-card__wait ${accentClass}`}>
              {ev.command?.includes('waitInput') ? (
                <>
                  <Keyboard size={12} aria-hidden="true" /> Wait for input
                </>
              ) : (
                <>
                  <Clock size={12} aria-hidden="true" /> {ev.duration || 1}s
                </>
              )}
            </div>
          )}
          {ev.type === 'action' && (
            <div className="storyboard-card__mono">
              {ev.command || (
                <span className="storyboard-card__placeholder-muted">@command...</span>
              )}
            </div>
          )}
          {ev.type === 'comment' && (
            <div className="storyboard-card__mono storyboard-card__mono--comment">
              {ev.content || (
                <span className="storyboard-card__placeholder-muted"># comment...</span>
              )}
            </div>
          )}
        </div>

        <button
          onClick={e => {
            e.stopPropagation();
            removeEvent(idx);
          }}
          className="storyboard-card__delete"
          title="Delete"
        >
          ×
        </button>
      </div>
    );
  };

  const renderDetailEditor = () => {
    if (selectedIndex === null || !events[selectedIndex]) {
      return (
        <div className="storyboard-detail-empty">
          Click an event to edit
          <br />
          or drag to reorder
        </div>
      );
    }

    const ev = events[selectedIndex];
    const detailVisualKey = EVENT_VISUALS[ev.type] ? ev.type : 'action';

    return (
      <div className="storyboard-detail-panel">
        <div className="storyboard-type-tabs">
          {Object.entries(EVENT_VISUALS).map(([type, vis]) => {
            const TypeIcon = vis.Icon;
            return (
              <button
                key={type}
                onClick={() => updateEvent(selectedIndex, 'type', type)}
                className={`storyboard-type-tab ${ev.type === type ? `storyboard-type-tab--active storyboard-accent--${type}` : ''}`}
              >
                <TypeIcon size={13} aria-hidden="true" />
                <span>{vis.label}</span>
              </button>
            );
          })}
        </div>

        {(ev.type === 'dialogue' || ev.type === 'cutin') && (
          <div className="ps-col-sm">
            <div className="ps-rel">
              <input
                type="text"
                value={ev.speaker || ''}
                onChange={e => updateEvent(selectedIndex, 'speaker', e.target.value.toUpperCase())}
                placeholder="SPEAKER NAME"
                className={`storyboard-field-input storyboard-field-input--speaker storyboard-accent--${detailVisualKey}`}
                list="speaker-suggestions"
              />
              <datalist id="speaker-suggestions">
                {knownSpeakers.map(s => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            {Array.isArray(portraitOptions) && portraitOptions.length > 0 && (
              <div className="ps-row-sm">
                <label className="cutscene-tool__control-label storyboard-portrait-label">
                  Portrait
                </label>
                <select
                  aria-label="Portrait sprite"
                  value={ev.meta?.sprite || ''}
                  onChange={e => updateEvent(selectedIndex, 'meta', { sprite: e.target.value })}
                  className="storyboard-field-input ps-flex-1"
                >
                  <option value="">None</option>
                  {portraitOptions.map(opt => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="ps-row-xs ps-wrap">
              {Object.entries(EXPRESSION_EMOJIS)
                .slice(0, 8)
                .map(([expr, emoji]) => (
                  <button
                    key={expr}
                    onClick={() =>
                      updateEvent(selectedIndex, 'meta', {
                        expression: ev.meta?.expression === expr ? '' : expr,
                      })
                    }
                    className={`storyboard-expr-btn ${ev.meta?.expression === expr ? 'storyboard-expr-btn--active' : ''}`}
                    title={expr}
                  >
                    {emoji}
                  </button>
                ))}
            </div>

            <textarea
              value={ev.content || ''}
              onChange={e => updateEvent(selectedIndex, 'content', e.target.value)}
              placeholder="What do they say?"
              className="storyboard-textarea"
            />
          </div>
        )}

        {ev.type === 'wait' && (
          <div className="ps-col-sm">
            <div className="ps-row-sm">
              <button
                onClick={() => {
                  const dur = ev.duration || 1;
                  updateEventFields(selectedIndex, {
                    duration: dur,
                    command: `wait ${Math.round(dur * 1000)}`,
                  });
                }}
                className={`storyboard-wait-btn ${!ev.command?.includes('waitInput') ? 'storyboard-wait-btn--active' : ''}`}
              >
                <Clock size={12} aria-hidden="true" /> Timed Wait
              </button>
              <button
                onClick={() => updateEventFields(selectedIndex, { command: 'waitInput' })}
                className={`storyboard-wait-btn ${ev.command?.includes('waitInput') ? 'storyboard-wait-btn--active' : ''}`}
              >
                <Keyboard size={12} aria-hidden="true" /> Wait for Input
              </button>
            </div>
            {!ev.command?.includes('waitInput') && (
              <div className="ps-row-sm">
                <input
                  type="range"
                  min="0.5"
                  max="10"
                  step="0.5"
                  value={ev.duration || 1}
                  onChange={e => {
                    const dur = parseFloat(e.target.value);
                    updateEventFields(selectedIndex, {
                      duration: dur,
                      command: `wait ${Math.round(dur * 1000)}`,
                    });
                  }}
                  className="ps-flex-1"
                />
                <span className="storyboard-wait-readout">{ev.duration || 1}s</span>
              </div>
            )}
          </div>
        )}

        {ev.type === 'action' && (
          <div className="ps-col-sm">
            <CutsceneCueInspector
              command={ev.command || ''}
              onChangeCommand={cmd =>
                updateEvent(selectedIndex, 'command', cmd, { debounced: false })
              }
              onPreviewTransition={onPreviewTransition}
              onCaptureStageCamera={onCaptureStageCamera}
            />
            <input
              type="text"
              value={ev.command || ''}
              onChange={e => updateEvent(selectedIndex, 'command', e.target.value)}
              placeholder="@command [param=value]"
              className="storyboard-field-input storyboard-field-input--mono"
            />
            <details className="storyboard-presets-disclosure">
              <summary className="storyboard-cmd-group">Replace With Preset Command</summary>
              <div className="ps-col-xs" style={{ marginTop: 6 }}>
                {ACTION_COMMAND_GROUPS.map(({ group, items }) => (
                  <div key={group} className="ps-col-xs">
                    <span className="storyboard-cmd-group">{group}</span>
                    <div className="ps-row-xs ps-wrap">
                      {items.map(({ label, cmd }) => (
                        <button
                          key={cmd}
                          type="button"
                          onClick={() => updateEvent(selectedIndex, 'command', cmd)}
                          className="storyboard-cmd-btn"
                          title={cmd}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </details>
          </div>
        )}

        {ev.type === 'comment' && (
          <div className="ps-col-sm">
            <input
              type="text"
              value={ev.content || ''}
              onChange={e => {
                const v = e.target.value;
                updateEvent(selectedIndex, 'content', v.startsWith('#') ? v : `# ${v}`);
              }}
              placeholder="# Comment or scene header"
              className="storyboard-field-input storyboard-field-input--mono storyboard-field-input--italic"
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="storyboard-root" onKeyDown={e => e.stopPropagation()}>
      <div className="storyboard-scrubber">
        <span>
          Step {selectedIndex !== null ? selectedIndex + 1 : 1}/{events.length}
        </span>
        <input
          type="range"
          aria-label="Timeline step scrubber"
          min={0}
          max={Math.max(0, events.length - 1)}
          value={selectedIndex !== null ? selectedIndex : 0}
          onChange={e => selectIndex(Number(e.target.value))}
          className="ps-flex-1"
        />
      </div>

      <div className="storyboard-timeline">
        {events.map((ev, idx) => renderEventCard(ev, idx))}

        <div className="ps-rel">
          <button onClick={() => setShowAddMenu(!showAddMenu)} className="storyboard-add-btn">
            +
          </button>
          {showAddMenu && (
            <div className="storyboard-add-menu">
              {Object.entries(EVENT_VISUALS).map(([type, vis]) => {
                const AddIcon = vis.Icon;
                return (
                  <button
                    key={type}
                    onClick={() => addEvent(type)}
                    className={`storyboard-add-item storyboard-accent--${type}`}
                  >
                    <AddIcon size={14} aria-hidden="true" />
                    <span>{vis.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="storyboard-detail-wrap">{renderDetailEditor()}</div>
    </div>
  );
}
