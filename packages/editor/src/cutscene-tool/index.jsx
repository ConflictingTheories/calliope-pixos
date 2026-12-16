/*
 * ---------------------------------------------------------------
 *              PixoSpritz – Editor – Cutscene Tool
 * ---------------------------------------------------------------
 * Copyright (c) 2022‑2025  Kyle Derby MacInnis
 *
 * The CutsceneTool allows authors to construct simple scripted
 * sequences for storytelling.  A cutscene consists of an ordered
 * list of events such as dialogue lines, waits, or actions.  Users
 * can add events, reorder them and edit their contents.  The
 * resulting array of events can be exported as JSON for inclusion
 * in a PixoSpritz package.
 */

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import PropTypes from 'prop-types';
import { debug } from '../shared/debug-logger.js';
import { Button, Message, Nav } from '@pixospritz/ui/studio';
import Editor, { loader } from '@monaco-editor/react';

// Import Monaco with pre-configured web workers
import { monaco } from '../monaco-setup.js';
import { getMonacoTheme, registerAllEditorLanguages } from '../shared/monaco-languages.js';
import CutscenePlayer from './CutscenePlayer';
import FlowView from './FlowView.jsx';
import { keymap } from '../shell/commands/keymap.js';
import { useToolUndoRegistration } from '../shared/hooks/useToolUndoRegistration.js';
import { useUndoHistory } from '../shared/hooks/useUndoHistory.js';
import {
  parsePxcToVisualEvents as parseDSLToEvents,
  serializeVisualEventsToPxc as serializeEvents,
} from './model/pxcAdapter.js';

// Configure Monaco to use local bundle
loader.config({ monaco });

// Register all custom languages and unified themes
registerAllEditorLanguages(monaco);

// =============================================================================
// StoryboardEditor - A visual, beginner-friendly cutscene editor
// =============================================================================

// Event type icons and colors for visual distinction
const EVENT_VISUALS = {
  dialogue: { icon: '💬', color: 'var(--color-text-primary)', label: 'Dialogue' },
  cutin: { icon: '🎭', color: 'var(--color-text-secondary)', label: 'Cutin' },
  wait: { icon: '⏱️', color: 'var(--color-warning)', label: 'Wait' },
  action: { icon: '⚡', color: 'var(--color-text-secondary)', label: 'Action' },
  comment: { icon: '📝', color: 'var(--color-text-secondary)', label: 'Comment' },
};

// Expression emoji mapping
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

/**
 * Renders the StoryboardEditor component.
 * @param {{ events: Array<any>, setEvents: Function, setTextContent: Function, serializeEvents: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
function StoryboardEditor({
  events,
  setEvents,
  setTextContent,
  serializeEvents,
  pushHistorySnapshot,
  portraitOptions,
  onSelectEvent,
}) {
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [selectedIndex, setSelectedIndex] = useState(null);
  const [showAddMenu, setShowAddMenu] = useState(false);

  const selectIndex = useCallback(
    idx => {
      setSelectedIndex(idx);
      if (idx !== null && typeof onSelectEvent === 'function') {
        onSelectEvent(idx);
      }
    },
    [onSelectEvent]
  );

  // Track known speakers for autocomplete
  const knownSpeakers = useMemo(() => {
    const speakers = new Set();
    events.forEach(ev => {
      if (ev.speaker) speakers.add(ev.speaker.toUpperCase());
    });
    return Array.from(speakers);
  }, [events]);

  const eventsRef = useRef(events);
  eventsRef.current = events;

  // Update event and sync; debounce history snapshots for free-text typing fields.
  const updateEvent = useCallback(
    (index, field, value, options = {}) => {
      const next = (eventsRef.current || []).map((ev, i) => {
        if (i === index) {
          if (field === 'meta') {
            return { ...ev, meta: { ...ev.meta, ...value } };
          }
          return { ...ev, [field]: value };
        }
        return ev;
      });
      setEvents(next);
      setTextContent(serializeEvents(next));
      const isTextField = field === 'speaker' || field === 'content' || field === 'command';
      pushHistorySnapshot(next, { debounced: options.debounced ?? isTextField });
    },
    [setEvents, setTextContent, serializeEvents, pushHistorySnapshot]
  );

  // Add a new event of a specific type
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

  // Remove an event
  const removeEvent = useCallback(
    index => {
      if (events.length <= 1) return; // Keep at least one event
      const next = events.filter((_, i) => i !== index);
      setEvents(next);
      setTextContent(serializeEvents(next));
      pushHistorySnapshot(next);
      if (selectedIndex === index) setSelectedIndex(null);
      else if (selectedIndex > index) setSelectedIndex(selectedIndex - 1);
    },
    [events, setEvents, setTextContent, serializeEvents, pushHistorySnapshot, selectedIndex]
  );

  // Drag and drop handlers
  const handleDragStart = index => {
    setDraggedIndex(index);
  };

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

  // Render a compact card for each event in the timeline
  const renderEventCard = (ev, idx) => {
    const visual = EVENT_VISUALS[ev.type] || EVENT_VISUALS.action;
    const isSelected = selectedIndex === idx;
    const isDragging = draggedIndex === idx;
    const isDropTarget = dropTarget === idx;

    return (
      <div
        key={idx}
        draggable
        onDragStart={() => handleDragStart(idx)}
        onDragOver={e => handleDragOver(e, idx)}
        onDrop={() => handleDrop(idx)}
        onDragEnd={handleDragEnd}
        onClick={() => selectIndex(isSelected ? null : idx)}
        style={{
          display: 'flex',
          alignItems: 'stretch',
          gap: '8px',
          padding: '6px 8px',
          marginBottom: '4px',
          background: isSelected ? 'var(--color-brand-secondary-muted)' : 'var(--color-bg-surface)',
          border: `1px solid ${isSelected ? 'var(--color-brand-secondary)' : isDropTarget ? 'var(--color-warning)' : 'var(--color-border-subtle)'}`,
          borderRadius: '6px',
          cursor: 'pointer',
          opacity: isDragging ? 0.5 : 1,
          transform: isDropTarget ? 'scale(1.02)' : 'scale(1)',
          transition: 'all 0.15s ease',
        }}
      >
        {/* Drag handle + type icon */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '2px',
            cursor: 'grab',
            padding: '0 2px',
          }}
        >
          <span style={{ fontSize: '14px', filter: 'grayscale(0.2)' }}>{visual.icon}</span>
          <span
            style={{
              fontSize: '8px',
              color: visual.color,
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.3px',
            }}
          >
            {visual.label.slice(0, 3)}
          </span>
        </div>

        {/* Content preview */}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
          }}
        >
          {(ev.type === 'dialogue' || ev.type === 'cutin') && (
            <>
              <div
                style={{
                  fontSize: '11px',
                  fontWeight: 600,
                  color: visual.color,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                {ev.speaker || <span style={{ opacity: 0.5, fontStyle: 'italic' }}>Speaker?</span>}
                {ev.meta?.expression && (
                  <span style={{ fontSize: '12px' }}>
                    {EXPRESSION_EMOJIS[ev.meta.expression] || ''}
                  </span>
                )}
              </div>
              <div
                style={{
                  fontSize: '11px',
                  color: 'var(--color-text-secondary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {ev.content || (
                  <span style={{ opacity: 0.5, fontStyle: 'italic' }}>Enter dialogue...</span>
                )}
              </div>
            </>
          )}
          {ev.type === 'wait' && (
            <div style={{ fontSize: '11px', color: visual.color }}>
              {ev.command?.includes('waitInput') ? '⌨️ Wait for input' : `⏱️ ${ev.duration || 1}s`}
            </div>
          )}
          {ev.type === 'action' && (
            <div
              style={{
                fontSize: '10px',
                color: 'var(--color-text-secondary)',
                fontFamily: 'monospace',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {ev.command || <span style={{ opacity: 0.5 }}>@command...</span>}
            </div>
          )}
          {ev.type === 'comment' && (
            <div
              style={{
                fontSize: '10px',
                color: 'var(--color-text-tertiary)',
                fontStyle: 'italic',
                fontFamily: 'monospace',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {ev.content || <span style={{ opacity: 0.5 }}># comment...</span>}
            </div>
          )}
        </div>

        {/* Quick delete on hover */}
        <button
          onClick={e => {
            e.stopPropagation();
            removeEvent(idx);
          }}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--color-error)',
            cursor: 'pointer',
            padding: '0 4px',
            fontSize: '14px',
            opacity: 0.5,
            transition: 'opacity 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.opacity = 1)}
          onMouseLeave={e => (e.currentTarget.style.opacity = 0.5)}
          title="Delete"
        >
          ×
        </button>
      </div>
    );
  };

  // Render the detail editor for selected event
  const renderDetailEditor = () => {
    if (selectedIndex === null || !events[selectedIndex]) {
      return (
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--color-text-tertiary)',
            fontSize: '12px',
            fontStyle: 'italic',
            textAlign: 'center',
            padding: '20px',
          }}
        >
          Click an event to edit
          <br />
          or drag to reorder
        </div>
      );
    }

    const ev = events[selectedIndex];
    const visual = EVENT_VISUALS[ev.type] || EVENT_VISUALS.action;

    return (
      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflow: 'auto',
          padding: '8px',
          background: 'var(--color-bg-elevated)',
          border: '1px solid var(--color-border-subtle)',
          borderRadius: '6px',
        }}
      >
        {/* Type selector as visual tabs */}
        <div
          style={{
            display: 'flex',
            gap: '4px',
            marginBottom: '10px',
            flexWrap: 'wrap',
          }}
        >
          {Object.entries(EVENT_VISUALS).map(([type, vis]) => (
            <button
              key={type}
              onClick={() => updateEvent(selectedIndex, 'type', type)}
              style={{
                background:
                  ev.type === type
                    ? 'var(--color-brand-secondary-muted)'
                    : 'var(--color-bg-surface)',
                border: `1px solid ${ev.type === type ? 'var(--color-brand-secondary)' : 'var(--color-border-subtle)'}`,
                borderRadius: '4px',
                padding: '4px 8px',
                cursor: 'pointer',
                color: ev.type === type ? vis.color : 'var(--color-text-secondary)',
                fontSize: '11px',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                transition: 'all 0.15s',
              }}
            >
              <span>{vis.icon}</span>
              <span>{vis.label}</span>
            </button>
          ))}
        </div>

        {/* Dialogue/Cutin editor */}
        {(ev.type === 'dialogue' || ev.type === 'cutin') && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {/* Speaker with suggestions */}
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                value={ev.speaker || ''}
                onChange={e => updateEvent(selectedIndex, 'speaker', e.target.value.toUpperCase())}
                placeholder="SPEAKER NAME"
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  background: 'var(--color-bg-base)',
                  border: '1px solid var(--color-border-default)',
                  borderRadius: '4px',
                  color: visual.color,
                  fontSize: '13px',
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: '0.5px',
                  boxSizing: 'border-box',
                }}
                list="speaker-suggestions"
              />
              <datalist id="speaker-suggestions">
                {knownSpeakers.map(s => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            {/* Portrait / Sprite selector */}
            {Array.isArray(portraitOptions) && portraitOptions.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <label
                  style={{
                    fontSize: '11px',
                    color: 'var(--color-text-secondary)',
                    minWidth: '54px',
                  }}
                >
                  Portrait
                </label>
                <select
                  aria-label="Portrait sprite"
                  value={ev.meta?.sprite || ''}
                  onChange={e =>
                    updateEvent(selectedIndex, 'meta', {
                      sprite: e.target.value,
                    })
                  }
                  style={{
                    flex: 1,
                    padding: '5px 8px',
                    background: 'var(--color-bg-base)',
                    border: '1px solid var(--color-border-default)',
                    borderRadius: '4px',
                    color: 'var(--color-text-primary)',
                    fontSize: '11px',
                  }}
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

            {/* Expression quick-select */}
            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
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
                    style={{
                      padding: '4px 6px',
                      background:
                        ev.meta?.expression === expr
                          ? 'var(--color-brand-secondary-muted)'
                          : 'var(--color-bg-surface)',
                      border:
                        ev.meta?.expression === expr
                          ? '1px solid var(--color-brand-secondary)'
                          : '1px solid var(--color-border-subtle)',
                      borderRadius: '4px',
                      cursor: 'pointer',
                      fontSize: '14px',
                      transition: 'all 0.15s',
                    }}
                    title={expr}
                  >
                    {emoji}
                  </button>
                ))}
            </div>

            {/* Dialogue text - big comfortable textarea */}
            <textarea
              value={ev.content || ''}
              onChange={e => updateEvent(selectedIndex, 'content', e.target.value)}
              placeholder="What do they say?"
              style={{
                width: '100%',
                minHeight: '80px',
                padding: '10px',
                background: 'var(--color-bg-base)',
                border: '1px solid var(--color-border-default)',
                borderRadius: '4px',
                color: 'var(--color-text-primary)',
                fontSize: '13px',
                lineHeight: '1.5',
                resize: 'vertical',
                fontFamily: 'inherit',
                boxSizing: 'border-box',
              }}
            />
          </div>
        )}

        {/* Wait editor */}
        {ev.type === 'wait' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                onClick={() => {
                  updateEvent(selectedIndex, 'duration', ev.duration || 1);
                  updateEvent(
                    selectedIndex,
                    'command',
                    `wait ${Math.round((ev.duration || 1) * 1000)}`
                  );
                }}
                style={{
                  flex: 1,
                  padding: '12px',
                  background: !ev.command?.includes('waitInput')
                    ? 'var(--color-warning-quiet)'
                    : 'var(--color-bg-surface)',
                  border: !ev.command?.includes('waitInput')
                    ? '1px solid var(--color-warning)'
                    : '1px solid var(--color-border-subtle)',
                  borderRadius: '6px',
                  color: !ev.command?.includes('waitInput')
                    ? 'var(--color-warning-text)'
                    : 'var(--color-text-secondary)',
                  cursor: 'pointer',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
              >
                ⏱️ Timed Wait
              </button>
              <button
                onClick={() => {
                  updateEvent(selectedIndex, 'command', 'waitInput');
                }}
                style={{
                  flex: 1,
                  padding: '12px',
                  background: ev.command?.includes('waitInput')
                    ? 'var(--color-warning-quiet)'
                    : 'var(--color-bg-surface)',
                  border: ev.command?.includes('waitInput')
                    ? '1px solid var(--color-warning)'
                    : '1px solid var(--color-border-subtle)',
                  borderRadius: '6px',
                  color: ev.command?.includes('waitInput')
                    ? 'var(--color-warning-text)'
                    : 'var(--color-text-secondary)',
                  cursor: 'pointer',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
              >
                ⌨️ Wait for Input
              </button>
            </div>
            {!ev.command?.includes('waitInput') && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <input
                  type="range"
                  min="0.5"
                  max="10"
                  step="0.5"
                  value={ev.duration || 1}
                  onChange={e => {
                    const dur = parseFloat(e.target.value);
                    updateEvent(selectedIndex, 'duration', dur);
                    updateEvent(selectedIndex, 'command', `wait ${Math.round(dur * 1000)}`);
                  }}
                  style={{ flex: 1 }}
                />
                <span
                  style={{
                    color: 'var(--color-warning)',
                    fontWeight: 600,
                    fontSize: '14px',
                    minWidth: '40px',
                    textAlign: 'right',
                  }}
                >
                  {ev.duration || 1}s
                </span>
              </div>
            )}
          </div>
        )}

        {/* Action editor */}
        {ev.type === 'action' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {/* Categorized SpritzCut 2.0 command palette */}
            {[
              {
                group: 'Stage & Camera',
                items: [
                  { label: '🖼️ Backdrop', cmd: '@backdrop textures/room.png [fadeIn=500]' },
                  { label: '🎥 Cam Zoom', cmd: '@camera zoom [distance=10] [duration=350]' },
                  { label: '📷 Cam Focus', cmd: '@camera focus [x=5] [y=5] [duration=400]' },
                  { label: '📳 Shake', cmd: '@camera shake [intensity=6] [duration=300]' },
                  { label: '🌀 Transition', cmd: '@transition fade [direction=out,duration=500]' },
                  { label: '🗺️ Zone', cmd: '@zone next_zone [effect=fade,duration=500]' },
                ],
              },
              {
                group: 'Atmosphere & VFX',
                items: [
                  { label: '🌅 Atmosphere', cmd: '@atmosphere dusk [duration=600]' },
                  { label: '🌫️ Fog', cmd: '@fog [color=#1e293b] [near=8] [far=28]' },
                  { label: '✨ Bloom', cmd: '@bloom [intensity=0.8] [threshold=0.6]' },
                  { label: '💡 Light', cmd: '@light [color=#fbbf24] [intensity=1.2]' },
                  { label: '🔥 VFX', cmd: '@vfx fire [x=5] [y=5] [z=1] [count=48]' },
                  { label: '⚡ Effect', cmd: '@effect flash [duration=180]' },
                  { label: '💥 Hitstop', cmd: '@hitstop 140' },
                  { label: '⏩ Time Scale', cmd: '@timescale 0.35 [duration=400]' },
                ],
              },
              {
                group: 'Characters, Audio & Flow',
                items: [
                  { label: '👤 Char', cmd: '@char HERO sprite=characters/hero' },
                  { label: '🚶 Walk', cmd: '@sprite npc walk 10 13 [duration=550]' },
                  { label: '💭 Bubble', cmd: '@bubble hero "!" [duration=900]' },
                  { label: '🎵 BGM', cmd: '@do playBgm [name=audio/music/bgm_theme.wav]' },
                  { label: '🔊 SFX', cmd: '@do playSfx [name=audio/sfx/impact.wav]' },
                  { label: '🔇 Stop BGM', cmd: '@do stopBgm' },
                  { label: '🚩 Set Flag', cmd: '@do setFlag [name=quest_started,value=true]' },
                  { label: '📜 Script', cmd: '@script scripts/event.pxs' },
                  {
                    label: '🔀 Choice',
                    cmd: '@choice "Yes" -> yes_branch | "No" -> no_branch',
                  },
                  { label: '🏷️ Label', cmd: '@label yes_branch' },
                  { label: '↪️ Goto', cmd: '@goto end_scene' },
                ],
              },
            ].map(({ group, items }) => (
              <div key={group} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span
                  style={{
                    fontSize: '9px',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: 'var(--color-text-tertiary)',
                  }}
                >
                  {group}
                </span>
                <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                  {items.map(({ label, cmd }) => (
                    <button
                      key={cmd}
                      type="button"
                      onClick={() => updateEvent(selectedIndex, 'command', cmd)}
                      style={{
                        padding: '3px 7px',
                        background: 'var(--color-bg-surface)',
                        border: '1px solid var(--color-border-default)',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        color: 'var(--color-text-primary)',
                        fontSize: '10px',
                        fontWeight: 500,
                        transition: 'all 0.15s',
                      }}
                      title={cmd}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {/* Command input */}
            <input
              type="text"
              value={ev.command || ''}
              onChange={e => updateEvent(selectedIndex, 'command', e.target.value)}
              placeholder="@command [param=value]"
              style={{
                width: '100%',
                padding: '10px',
                background: 'var(--color-bg-base)',
                border: '1px solid var(--color-border-default)',
                borderRadius: '4px',
                color: 'var(--color-text-primary)',
                fontSize: '12px',
                fontFamily: 'monospace',
                boxSizing: 'border-box',
              }}
            />
          </div>
        )}

        {/* Comment editor */}
        {ev.type === 'comment' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <input
              type="text"
              value={ev.content || ''}
              onChange={e => {
                const v = e.target.value;
                updateEvent(selectedIndex, 'content', v.startsWith('#') ? v : `# ${v}`);
              }}
              placeholder="# Comment or scene header"
              style={{
                width: '100%',
                padding: '10px',
                background: 'var(--color-bg-base)',
                border: '1px solid var(--color-border-default)',
                borderRadius: '4px',
                color: 'var(--color-text-primary)',
                fontSize: '12px',
                fontFamily: 'monospace',
                fontStyle: 'italic',
                boxSizing: 'border-box',
              }}
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
        height: '100%',
        overflow: 'hidden',
      }}
      onKeyDown={e => e.stopPropagation()}
    >
      {/* Timeline scrubber bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '4px 8px',
          background: 'var(--color-bg-elevated)',
          border: '1px solid var(--color-border-subtle)',
          borderRadius: '6px',
          fontSize: '11px',
          color: 'var(--color-text-secondary)',
        }}
      >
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
          style={{ flex: 1 }}
        />
      </div>

      {/* Timeline - scrollable list of event cards */}
      <div
        style={{
          flex: '1 1 50%',
          minHeight: '120px',
          overflowY: 'auto',
          padding: '4px',
          background: 'var(--color-bg-base)',
          border: '1px solid var(--color-border-subtle)',
          borderRadius: '6px',
        }}
      >
        {events.map((ev, idx) => renderEventCard(ev, idx))}

        {/* Add button */}
        <div style={{ position: 'relative' }}>
          <button
            onClick={() => setShowAddMenu(!showAddMenu)}
            style={{
              width: '100%',
              padding: '6px',
              background: 'transparent',
              border: '1px dashed var(--color-border-strong)',
              borderRadius: '4px',
              color: 'var(--color-brand-secondary)',
              cursor: 'pointer',
              fontSize: '16px',
              transition: 'all 0.15s',
            }}
          >
            +
          </button>
          {showAddMenu && (
            <div
              style={{
                position: 'absolute',
                bottom: '100%',
                left: 0,
                right: 0,
                marginBottom: '4px',
                background: 'var(--color-bg-elevated)',
                border: '1px solid var(--color-border-default)',
                borderRadius: '6px',
                padding: '4px',
                display: 'flex',
                gap: '4px',
                zIndex: 10,
                boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
              }}
            >
              {Object.entries(EVENT_VISUALS).map(([type, vis]) => (
                <button
                  key={type}
                  onClick={() => addEvent(type)}
                  style={{
                    flex: 1,
                    padding: '8px 4px',
                    background: 'var(--color-bg-surface)',
                    border: '1px solid var(--color-border-default)',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    color: vis.color,
                    fontSize: '11px',
                    fontWeight: 600,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '2px',
                  }}
                >
                  <span style={{ fontSize: '16px' }}>{vis.icon}</span>
                  <span>{vis.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Detail editor for selected event */}
      <div
        style={{ flex: '1 1 50%', minHeight: '150px', display: 'flex', flexDirection: 'column' }}
      >
        {renderDetailEditor()}
      </div>
    </div>
  );
}

/**
 * Renders the CutsceneTool component.
 * @param {{ content: string, documentPath?: string, onSave: Function, assets?: Array<any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
function CutsceneTool({
  content,
  documentPath = null,
  onSave,
  assets = [],
  packageFiles = [],
  fileExtension = '.pxc',
  assetLoader,
  liveMapData = null,
  liveMapName = null,
  onOpenAsset = null,
  onRegisterUndoHandler = null,
}) {
  // Maintain events state; parse input content in an effect
  const [events, setEvents] = useState([
    { type: 'dialogue', speaker: '', content: '', portrait: '', meta: {} },
  ]);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState(null);

  // History for undo/redo (StrictMode-safe via useUndoHistory)
  const {
    index: historyIndex,
    entries: history,
    canUndo,
    canRedo,
    commit: commitHistory,
    reset: resetHistory,
    undo: historyUndo,
    redo: historyRedo,
  } = useUndoHistory([{ type: 'dialogue', speaker: '', content: '', portrait: '', meta: {} }], {
    maxHistory: 60,
    debounceMs: 350,
  });

  // Speed state for player
  const [speed, setSpeed] = useState(60);
  // Auto advance state for player
  const [autoAdvance, setAutoAdvance] = useState(false);
  // Editor mode: 'text' or 'visual'
  const [editorMode, setEditorMode] = useState('text');
  // Sync Monaco theme with Forge Dark / Studio Light
  const [editorThemeMode, setEditorThemeMode] = useState(() =>
    getMonacoTheme(
      typeof document !== 'undefined' &&
        document.documentElement.getAttribute('data-theme') === 'light'
        ? 'light'
        : 'dark'
    )
  );
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined')
      return undefined;
    const syncTheme = () => {
      setEditorThemeMode(
        getMonacoTheme(
          document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'
        )
      );
    };
    const obs = new MutationObserver(syncTheme);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);
  // Text content for text editor
  const [textContent, setTextContent] = useState('');

  // Export state
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(null);

  // Panel split ratio (preview panel width as percentage)
  const [splitRatio, setSplitRatio] = useState(60);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const containerRef = useRef(null);

  // Ref to CutscenePlayer for imperative control
  const cutscenePlayerRef = useRef(null);
  // Track if initial content has been loaded
  const initialLoadDone = useRef(false);

  // Handle split resizing
  const handleSplitMouseDown = useCallback(e => {
    e.preventDefault();
    setIsDraggingSplit(true);
  }, []);

  useEffect(() => {
    if (!isDraggingSplit) return;

    const handleMouseMove = e => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const percentage = (x / rect.width) * 100;
      // Clamp between 30% and 80%
      setSplitRatio(Math.max(30, Math.min(80, percentage)));
    };

    const handleMouseUp = () => {
      setIsDraggingSplit(false);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingSplit]);

  // Handle video export
  const handleExportVideo = useCallback(async () => {
    if (!cutscenePlayerRef.current) return;

    setIsExporting(true);
    setExportProgress({ status: 'starting', progress: 0 });

    try {
      const result = await cutscenePlayerRef.current.exportVideo();
      if (result?.success) {
        setExportProgress({ status: 'complete', progress: 100 });
        setTimeout(() => {
          setIsExporting(false);
          setExportProgress(null);
        }, 2000);
      } else {
        setError('Export failed: ' + (result?.error || 'Unknown error'));
        setIsExporting(false);
        setExportProgress(null);
      }
    } catch (err) {
      setError('Export failed: ' + err.message);
      setIsExporting(false);
      setExportProgress(null);
    }
  }, []);

  // Push snapshot into history; supports debounced commits for text fields
  const pushHistorySnapshot = useCallback(
    (nextEvents, { debounced = false } = {}) => {
      commitHistory(nextEvents, { debounced });
      setDirty(true);
    },
    [commitHistory]
  );

  // Undo last action
  const undo = useCallback(() => {
    const prevState = historyUndo();
    if (!prevState) return;
    setEvents(prevState);
    setTextContent(serializeEvents(prevState));
    setDirty(true);
  }, [historyUndo]);

  // Redo next action
  const redo = useCallback(() => {
    const nextState = historyRedo();
    if (!nextState) return;
    setEvents(nextState);
    setTextContent(serializeEvents(nextState));
    setDirty(true);
  }, [historyRedo]);

  // Undo/redo/save refs for global keymap
  const undoRef = useRef(null);
  const redoRef = useRef(null);
  const saveRef = useRef(null);
  undoRef.current = undo;
  redoRef.current = redo;

  const undoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, historyIndex) }, (_, i) => ({
        id: `cut_u_${historyIndex - i}`,
        label: `Cutscene edit #${historyIndex - i}`,
      })),
    [historyIndex]
  );
  const redoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, history.length - 1 - historyIndex) }, (_, i) => ({
        id: `cut_r_${historyIndex + 1 + i}`,
        label: `Cutscene edit #${historyIndex + 1 + i}`,
      })),
    [history.length, historyIndex]
  );

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: 'Cutscene Editor',
    canUndo,
    canRedo,
    undoLabel: canUndo ? 'Cutscene edit' : null,
    redoLabel: canRedo ? 'Cutscene edit' : null,
    undoEntries,
    redoEntries,
    undo,
    redo,
  });

  useEffect(() => {
    const isActive = () => Boolean(containerRef.current?.offsetParent);
    const offs = [
      keymap.register('cutscene.save', 'ctrl+s', () => saveRef.current?.(), {
        when: isActive,
        priority: 10,
      }),
    ];
    if (typeof onRegisterUndoHandler !== 'function') {
      offs.push(
        keymap.register('cutscene.undo', 'ctrl+z', () => undoRef.current?.(), {
          when: isActive,
          priority: 10,
        }),
        keymap.register('cutscene.redo', 'ctrl+shift+z', () => redoRef.current?.(), {
          when: isActive,
          priority: 10,
        }),
        keymap.register('cutscene.redo-alt', 'ctrl+y', () => redoRef.current?.(), {
          when: isActive,
          priority: 10,
        })
      );
    }
    return () => offs.forEach(off => off());
  }, [onRegisterUndoHandler]);

  // Reparse whenever documentPath or content changes so switching files or external updates stay in sync
  useEffect(() => {
    const nextContent = typeof content === 'string' ? content : '';
    try {
      setTextContent(nextContent);
      let parsed;
      try {
        const obj = JSON.parse(nextContent);
        if (Array.isArray(obj)) {
          parsed = obj;
        } else if (obj.events && Array.isArray(obj.events)) {
          parsed = obj.events;
        }
      } catch {
        parsed = parseDSLToEvents(nextContent);
      }

      if (!parsed || parsed.length === 0) {
        parsed = [{ type: 'dialogue', speaker: '', content: '', portrait: '', meta: {} }];
      }

      setEvents(parsed);
      resetHistory(parsed);
      setDirty(false);
      setError(null);
      initialLoadDone.current = true;
    } catch (err) {
      console.warn('Failed to parse cutscene content', err);
      // Keep the message on screen: a malformed `.pxc` must never silently
      // reload as an empty scene (previously it was set and then cleared here).
      setError(`Failed to parse cutscene: ${err.message}`);
      const defaultEvents = [
        { type: 'dialogue', speaker: '', content: '', portrait: '', meta: {} },
      ];
      setEvents(defaultEvents);
      resetHistory(defaultEvents);
      setDirty(false);
      initialLoadDone.current = true;
    }
  }, [documentPath, content, resetHistory]);

  // Build portrait options from portrait/sprite image assets preserving archive paths
  const portraitOptions = useMemo(() => {
    const seen = new Set();
    const opts = [];
    const isPortraitImage = p =>
      /\.(png|gif|jpg|jpeg|webp)$/i.test(p) &&
      (/(portrait|sprite|character|face)/i.test(p) || !/(tileset|atlas|backdrop|bg_|sky)/i.test(p));
    for (const a of assets || []) {
      const val = a?.path || a?.name || '';
      if (!val || !isPortraitImage(val) || seen.has(val)) continue;
      seen.add(val);
      opts.push({ label: a.path ? `${a.name} (${a.path})` : a.name, value: val });
    }
    for (const p of packageFiles || []) {
      if (!p || !isPortraitImage(p) || seen.has(p)) continue;
      seen.add(p);
      opts.push({ label: p, value: p });
    }
    return opts.sort((a, b) => a.label.localeCompare(b.label));
  }, [assets, packageFiles]);

  const vfxFiles = useMemo(
    () => (packageFiles || []).filter(p => /\.vfx\.json$/i.test(p)).sort(),
    [packageFiles]
  );
  const scriptFiles = useMemo(
    () => (packageFiles || []).filter(p => /\.pxs$/i.test(p)).sort(),
    [packageFiles]
  );
  const audioFiles = useMemo(
    () => (packageFiles || []).filter(p => /\.(ogg|wav|mp3)$/i.test(p)).sort(),
    [packageFiles]
  );
  const mapIds = useMemo(
    () =>
      (packageFiles || [])
        .filter(p => /^maps\/[^/]+\/map\.json$/i.test(p))
        .map(p => p.replace(/^maps\//i, '').replace(/\/map\.json$/i, ''))
        .sort(),
    [packageFiles]
  );

  // Quick insert templates for common commands
  const insertTemplate = template => {
    if (editorMode === 'text') {
      const newText = textContent + (textContent.endsWith('\n') ? '' : '\n') + template + '\n';
      setTextContent(newText);
      try {
        const parsed = parseDSLToEvents(newText);
        setEvents(parsed);
        pushHistorySnapshot(parsed);
      } catch (err) {
        console.warn('Parse error:', err);
      }
    } else {
      // In visual mode, add an action event with the template
      const next = [...events, { type: 'action', command: template, speaker: '', content: '' }];
      setEvents(next);
      setTextContent(serializeEvents(next));
      pushHistorySnapshot(next);
    }
  };

  // Serialize events into script text passed to player for playback
  const scriptText = useMemo(() => {
    return editorMode === 'text' ? textContent : serializeEvents(events);
  }, [events, textContent, editorMode]);

  const handleSave = useCallback(async () => {
    if (onSave) {
      // Save as DSL script for .pxc files, JSON for others (re-parse text mode edits too)
      if (fileExtension === '.pxc') {
        const dslScript = editorMode === 'text' ? textContent : serializeEvents(events);
        await onSave(dslScript);
      } else {
        const eventsToSave = editorMode === 'text' ? parseDSLToEvents(textContent) : events;
        await onSave(eventsToSave);
      }
      setDirty(false);
    } else {
      debug('CutsceneTool', 'Cutscene saved:', JSON.stringify(events, null, 2));
    }
  }, [onSave, fileExtension, editorMode, textContent, events]);

  saveRef.current = handleSave;

  useEffect(() => {
    if (!documentPath) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', { detail: { path: documentPath, dirty } })
    );
  }, [documentPath, dirty]);

  useEffect(() => {
    const onShellSave = e => {
      const tabId = e?.detail?.tabId;
      if (tabId && documentPath && tabId !== documentPath) return;
      if (dirty) handleSave();
    };
    document.addEventListener('px:shell-save', onShellSave);
    return () => document.removeEventListener('px:shell-save', onShellSave);
  }, [dirty, documentPath, handleSave]);

  return (
    <div
      className="cutscene-tool"
      style={{
        display: 'flex',
        flexDirection: 'column',
        padding: '0.5rem',
        height: '100%',
        width: '100%',
        boxSizing: 'border-box',
        gap: '0.5rem',
        overflow: 'hidden',
      }}
    >
      {error && (
        <div
          style={{
            position: 'absolute',
            top: 10,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1000,
          }}
        >
          <Message type="error" description={error} closable onClose={() => setError(null)} />
        </div>
      )}

      {/* Main content area - horizontal split */}
      <div
        ref={containerRef}
        style={{
          display: 'flex',
          flex: 1,
          minHeight: 0,
          gap: 0,
        }}
      >
        {/* Left side - Preview player */}
        <div
          style={{
            flex: `0 0 ${splitRatio}%`,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            background: 'var(--color-bg-surface)',
            border: '1px solid var(--color-border-default)',
            borderRadius: '10px',
            overflow: 'hidden',
          }}
        >
          {/* Preview header */}
          <div
            style={{
              padding: '8px 12px',
              borderBottom: '1px solid var(--color-border-subtle)',
              background: 'var(--color-bg-elevated)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexShrink: 0,
            }}
          >
            <h4
              style={{
                margin: 0,
                color: 'var(--color-text-primary)',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              Preview Stage
            </h4>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <label style={{ fontSize: '11px', color: 'var(--color-text-secondary)' }}>
                  Speed
                </label>
                <input
                  type="range"
                  min="8"
                  max="200"
                  value={speed}
                  onChange={e => setSpeed(Number(e.target.value))}
                  style={{ width: '80px' }}
                />
                <span
                  style={{
                    fontSize: '11px',
                    color: 'var(--color-text-secondary)',
                    width: '28px',
                    textAlign: 'right',
                  }}
                >
                  {speed}
                </span>
              </div>
              <label
                style={{
                  fontSize: '11px',
                  color: 'var(--color-text-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={autoAdvance}
                  onChange={e => setAutoAdvance(e.target.checked)}
                  style={{ margin: 0 }}
                />
                Auto
              </label>

              {/* Export Video Button */}
              <button
                onClick={handleExportVideo}
                disabled={isExporting}
                style={{
                  padding: '4px 10px',
                  background: isExporting
                    ? 'var(--color-warning-quiet)'
                    : 'var(--color-success-quiet)',
                  border: `1px solid ${isExporting ? 'var(--color-warning)' : 'var(--color-success)'}`,
                  borderRadius: '4px',
                  color: isExporting ? 'var(--color-warning-text)' : 'var(--color-success-text)',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: isExporting ? 'wait' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  transition: 'all 0.15s',
                }}
                title="Export cutscene as WebM video"
              >
                {isExporting ? (
                  <>
                    <span style={{ animation: 'spin 1s linear infinite' }}>⏳</span>
                    {exportProgress?.progress || 0}%
                  </>
                ) : (
                  <>📹 Export</>
                )}
              </button>
            </div>
          </div>

          {/* Player container - maintains aspect ratio */}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '8px',
              background: 'var(--color-bg-base)',
              position: 'relative',
            }}
          >
            <div
              style={{
                width: '100%',
                maxWidth: '960px',
                aspectRatio: '16/9',
                position: 'relative',
              }}
            >
              <CutscenePlayer
                ref={cutscenePlayerRef}
                documentPath={documentPath}
                scriptText={scriptText}
                speed={speed}
                autoAdvance={autoAdvance}
                assetLoader={assetLoader}
                onExportProgress={setExportProgress}
                liveMapData={liveMapData}
                liveMapName={liveMapName}
              />
            </div>

            {/* Export Progress Overlay */}
            {isExporting && exportProgress && (
              <div
                style={{
                  position: 'absolute',
                  bottom: '16px',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  background: 'rgba(0,0,0,0.85)',
                  border: '1px solid rgba(251,191,36,0.4)',
                  borderRadius: '8px',
                  padding: '12px 20px',
                  minWidth: '280px',
                  zIndex: 100,
                  backdropFilter: 'blur(4px)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '8px',
                  }}
                >
                  <span
                    style={{
                      color: '#fbbf24',
                      fontSize: '12px',
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <span style={{ animation: 'spin 1s linear infinite' }}>📹</span>
                    {exportProgress.status === 'complete'
                      ? 'Export Complete!'
                      : 'Exporting Video...'}
                  </span>
                  <span style={{ color: '#fbbf24', fontSize: '12px', fontWeight: 700 }}>
                    {exportProgress.progress || 0}%
                  </span>
                </div>

                {/* Progress bar */}
                <div
                  style={{
                    width: '100%',
                    height: '6px',
                    background: 'rgba(251,191,36,0.15)',
                    borderRadius: '3px',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${exportProgress.progress || 0}%`,
                      height: '100%',
                      background:
                        exportProgress.status === 'complete'
                          ? '#22c55e'
                          : exportProgress.status === 'error'
                            ? '#ef4444'
                            : '#fbbf24',
                      borderRadius: '3px',
                      transition: 'width 0.2s ease',
                    }}
                  />
                </div>

                {/* Status message */}
                {exportProgress.message && (
                  <div
                    style={{
                      marginTop: '6px',
                      fontSize: '10px',
                      color: '#cbd5e1',
                      textAlign: 'center',
                    }}
                  >
                    {exportProgress.message}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Resizable divider */}
        <div
          className="split-divider"
          onMouseDown={handleSplitMouseDown}
          style={{
            width: '10px',
            cursor: 'col-resize',
            background: isDraggingSplit ? 'rgba(125, 211, 252, 0.2)' : 'transparent',
            transition: 'background 0.15s',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
          onMouseEnter={e => {
            if (!isDraggingSplit) {
              e.currentTarget.style.background = 'rgba(125, 211, 252, 0.1)';
              e.currentTarget.querySelector('.split-handle').style.background =
                'rgba(125, 211, 252, 0.6)';
            }
          }}
          onMouseLeave={e => {
            if (!isDraggingSplit) {
              e.currentTarget.style.background = 'transparent';
              e.currentTarget.querySelector('.split-handle').style.background =
                'var(--color-border-strong)';
            }
          }}
        >
          <div
            className="split-handle"
            style={{
              width: '3px',
              height: '50px',
              background: isDraggingSplit
                ? 'var(--color-brand-secondary)'
                : 'var(--color-border-strong)',
              borderRadius: '2px',
              transition: 'background 0.15s',
            }}
          />
        </div>

        {/* Right side - Editor Panel */}
        <div
          className="editor-panel"
          style={{
            flex: 1,
            minWidth: 0,
            background: 'var(--color-bg-surface)',
            border: '1px solid var(--color-border-default)',
            borderRadius: '10px',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
          onKeyDown={e => {
            if ((e.ctrlKey || e.metaKey) && ['s', 'k', 'p', 't'].includes(e.key.toLowerCase())) {
              return;
            }
            e.stopPropagation();
          }}
          onKeyUp={e => e.stopPropagation()}
          onClick={e => e.stopPropagation()}
          onMouseDown={e => e.stopPropagation()}
        >
          {/* Editor header with tabs */}
          <div
            style={{
              padding: '8px 12px',
              borderBottom: '1px solid var(--color-border-subtle)',
              background: 'var(--color-bg-elevated)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexShrink: 0,
            }}
          >
            <h4
              style={{
                margin: 0,
                color: 'var(--color-text-primary)',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              SpritzCut DSL Editor
            </h4>
            <Nav
              appearance="subtle"
              activeKey={editorMode}
              onSelect={setEditorMode}
              style={{ marginBottom: 0 }}
            >
              <Nav.Item eventKey="text" style={{ fontSize: '11px', padding: '3px 8px' }}>
                Code
              </Nav.Item>
              <Nav.Item eventKey="visual" style={{ fontSize: '11px', padding: '3px 8px' }}>
                Visual
              </Nav.Item>
              <Nav.Item eventKey="flow" style={{ fontSize: '11px', padding: '3px 8px' }}>
                Flow
              </Nav.Item>
            </Nav>
          </div>

          {/* Quick Insert Commands Panel */}
          <details
            style={{
              margin: '8px',
              background: 'var(--color-bg-elevated)',
              border: '1px solid var(--color-border-default)',
              borderRadius: '6px',
              padding: '6px 8px',
              flexShrink: 0,
            }}
          >
            <summary
              style={{
                color: 'var(--color-text-secondary)',
                fontSize: '11px',
                fontWeight: 600,
                cursor: 'pointer',
                userSelect: 'none',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Quick Insert Commands
            </summary>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '4px',
                marginTop: '8px',
                maxHeight: '210px',
                overflowY: 'auto',
              }}
            >
              {[
                { label: '🎬 Live Scene', template: '@mode live\n@backdrop none' },
                {
                  label: '🖼️ Backdrop',
                  template: '@mode backdrop\n@backdrop textures/room.png [fadeIn=500]',
                },
                { label: '🎭 Live 3D', template: '@live3d on' },
                { label: '🎥 Cam Zoom', template: '@camera zoom [distance=10] [duration=350]' },
                {
                  label: '📷 Cam Focus',
                  template: '@camera focus [x=5] [y=5] [duration=400]',
                },
                {
                  label: '📳 Cam Shake',
                  template: '@camera shake [intensity=6] [duration=300]',
                },
                { label: '🌅 Atmosphere', template: '@atmosphere dusk [duration=600]' },
                { label: '🌫️ Fog', template: '@fog [color=#1e293b] [near=8] [far=28]' },
                { label: '✨ Bloom', template: '@bloom [intensity=0.8] [threshold=0.6]' },
                { label: '🎯 Focal Shift', template: '@focal [distance=12] [blur=2.5]' },
                { label: '💡 Light', template: '@light [color=#fbbf24] [intensity=1.2]' },
                { label: '🌌 Skybox', template: '@skybox twilight' },
                { label: '🔥 VFX Burst', template: '@vfx fire [x=5] [y=5] [z=1] [count=48]' },
                { label: '⚡ Screen FX', template: '@effect flash [duration=180]' },
                { label: '💥 Hitstop', template: '@hitstop 140' },
                { label: '⏩ Time Scale', template: '@timescale 0.35 [duration=400]' },
                { label: '🚶 Walk Sprite', template: '@sprite npc walk 10 13 [duration=550]' },
                { label: '🧭 Face Sprite', template: '@sprite hero face N' },
                { label: '👤 Character', template: '@char HERO sprite=characters/hero' },
                {
                  label: '💬 Speaker',
                  template: '@speaker Guide [portrait=textures/portraits/guide.png]\nHello!',
                },
                { label: '💭 Bubble', template: '@bubble hero "!" [duration=900]' },
                {
                  label: '🔀 Branch Choice',
                  // Canonical SpritzCut choice syntax — the parser also accepts the
                  // `? Text -> label` shorthand, but insert templates emit the
                  // `@choice` form so both editors stay consistent.
                  template:
                    '@choice "Ready to go" -> ready_branch | "Tell me more" -> info_branch\n@label ready_branch\nHERO: Let us move.\n@goto end_scene\n@label info_branch\nHERO: Explain the plan first.\n@label end_scene',
                },
                {
                  label: '❓ If Flag',
                  template:
                    '@if quest_started\nHERO: We already began the quest.\n@else\nHERO: Let us get started.\n@endif',
                },
                {
                  label: '🔀 Parallel',
                  template:
                    '@parallel\n@camera zoom [distance=10] [duration=400]\n@vfx fire [x=5] [y=5] [z=1] [count=48]\n@endparallel',
                },
                { label: '🏷️ Label', template: '@label branch_a' },
                { label: '↪️ Goto', template: '@goto end_scene' },
                {
                  label: '🗺️ Zone Transition',
                  template: '@zone next_zone [effect=fade,duration=500]',
                },
                {
                  label: '🎵 BGM',
                  template: '@do playBgm [name=audio/music/bgm_theme.wav]',
                },
                {
                  label: '🔊 SFX',
                  template: '@do playSfx [name=audio/sfx/impact.wav]',
                },
                { label: '🚩 Set Flag', template: '@do setFlag [name=briefing_done,value=true]' },
                { label: '📜 Run Script', template: '@script scripts/event.pxs' },
                { label: '⏱️ Wait', template: 'wait 1000' },
                { label: '⌨️ Wait Input', template: 'waitInput' },
                {
                  label: '🌀 Transition',
                  template: '@transition fade [direction=out,duration=500]',
                },
              ].map(({ label, template }) => (
                <button
                  key={label}
                  onClick={() => insertTemplate(template)}
                  style={{
                    background: 'var(--color-bg-surface)',
                    border: '1px solid var(--color-border-default)',
                    color: 'var(--color-text-primary)',
                    padding: '4px 6px',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    fontSize: '11px',
                    fontWeight: 500,
                    textAlign: 'left',
                  }}
                  title={template}
                >
                  {label}
                </button>
              ))}
            </div>
            {(vfxFiles.length > 0 ||
              scriptFiles.length > 0 ||
              audioFiles.length > 0 ||
              mapIds.length > 0) && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, 1fr)',
                  gap: '6px',
                  marginTop: '8px',
                  paddingTop: '8px',
                  borderTop: '1px solid var(--color-border-subtle)',
                }}
              >
                {vfxFiles.length > 0 && (
                  <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                    <select
                      aria-label="Insert VFX asset"
                      value=""
                      onChange={e => {
                        const p = e.target.value;
                        if (!p) return;
                        const slug = p.replace(/^vfx\//i, '').replace(/\.vfx\.json$/i, '');
                        insertTemplate(`@vfx ${slug} [x=5] [y=5] [z=1] [count=48]`);
                      }}
                      className="ps-input"
                      style={{ flex: 1, fontSize: '11px', padding: '3px 6px' }}
                    >
                      <option value="">✨ Insert VFX ({vfxFiles.length})…</option>
                      {vfxFiles.map(p => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                    {onOpenAsset && (
                      <button
                        type="button"
                        onClick={() => onOpenAsset(vfxFiles[0])}
                        title={`Open ${vfxFiles[0]}`}
                        style={{
                          background: 'var(--color-bg-surface)',
                          border: '1px solid var(--color-border-default)',
                          color: 'var(--color-text-secondary)',
                          borderRadius: '4px',
                          padding: '3px 6px',
                          fontSize: '11px',
                          cursor: 'pointer',
                        }}
                      >
                        ↗
                      </button>
                    )}
                  </div>
                )}
                {scriptFiles.length > 0 && (
                  <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                    <select
                      aria-label="Insert Script asset"
                      value=""
                      onChange={e => {
                        const p = e.target.value;
                        if (!p) return;
                        insertTemplate(`@do runScript [name=${p}]`);
                      }}
                      className="ps-input"
                      style={{ flex: 1, fontSize: '11px', padding: '3px 6px' }}
                    >
                      <option value="">📜 Insert Script ({scriptFiles.length})…</option>
                      {scriptFiles.map(p => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                    {onOpenAsset && (
                      <button
                        type="button"
                        onClick={() => onOpenAsset(scriptFiles[0])}
                        title={`Open ${scriptFiles[0]}`}
                        style={{
                          background: 'var(--color-bg-surface)',
                          border: '1px solid var(--color-border-default)',
                          color: 'var(--color-text-secondary)',
                          borderRadius: '4px',
                          padding: '3px 6px',
                          fontSize: '11px',
                          cursor: 'pointer',
                        }}
                      >
                        ↗
                      </button>
                    )}
                  </div>
                )}
                {audioFiles.length > 0 && (
                  <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                    <select
                      aria-label="Insert Audio asset"
                      value=""
                      onChange={e => {
                        const p = e.target.value;
                        if (!p) return;
                        const fn = /sfx/i.test(p) ? 'playSfx' : 'playBgm';
                        insertTemplate(`@do ${fn} [name=${p}]`);
                      }}
                      className="ps-input"
                      style={{ flex: 1, fontSize: '11px', padding: '3px 6px' }}
                    >
                      <option value="">🎵 Insert Audio ({audioFiles.length})…</option>
                      {audioFiles.map(p => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {mapIds.length > 0 && (
                  <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                    <select
                      aria-label="Insert Map zone transition"
                      value=""
                      onChange={e => {
                        const id = e.target.value;
                        if (!id) return;
                        insertTemplate(`@zone ${id} [effect=fade,duration=500]`);
                      }}
                      className="ps-input"
                      style={{ flex: 1, fontSize: '11px', padding: '3px 6px' }}
                    >
                      <option value="">🗺️ Insert Map Zone ({mapIds.length})…</option>
                      {mapIds.map(id => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                    </select>
                    {onOpenAsset && (
                      <button
                        type="button"
                        onClick={() => onOpenAsset(`maps/${mapIds[0]}/map.json`)}
                        title={`Open maps/${mapIds[0]}/map.json`}
                        style={{
                          background: 'var(--color-bg-surface)',
                          border: '1px solid var(--color-border-default)',
                          color: 'var(--color-text-secondary)',
                          borderRadius: '4px',
                          padding: '3px 6px',
                          fontSize: '11px',
                          cursor: 'pointer',
                        }}
                      >
                        ↗
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </details>

          {/* Editor content area */}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              padding: '0 8px 8px',
            }}
          >
            {/* Text Editor Mode - Monaco */}
            {editorMode === 'text' && (
              <div style={{ flex: 1, minHeight: 0, borderRadius: '6px', overflow: 'hidden' }}>
                <Editor
                  theme={editorThemeMode}
                  height="100%"
                  value={textContent}
                  language="spritzcut"
                  onChange={value => {
                    const nextText = value || '';
                    setTextContent(nextText);
                    setDirty(true);
                    try {
                      const parsed = parseDSLToEvents(nextText);
                      setEvents(parsed);
                      pushHistorySnapshot(parsed, { debounced: true });
                    } catch (err) {
                      console.warn('Parse error:', err);
                    }
                  }}
                  loading={
                    <div style={{ padding: '1rem', color: 'var(--color-text-secondary)' }}>
                      Loading editor...
                    </div>
                  }
                  options={{
                    minimap: { enabled: false },
                    fontSize: 12,
                    lineNumbers: 'on',
                    scrollBeyondLastLine: false,
                    wordWrap: 'on',
                    automaticLayout: true,
                    padding: { top: 8 },
                  }}
                />
              </div>
            )}

            {/* Visual Editor Mode - Storyboard Style */}
            {editorMode === 'visual' && (
              <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                <StoryboardEditor
                  events={events}
                  setEvents={setEvents}
                  setTextContent={setTextContent}
                  serializeEvents={serializeEvents}
                  pushHistorySnapshot={pushHistorySnapshot}
                  portraitOptions={portraitOptions}
                  onSelectEvent={idx => cutscenePlayerRef.current?.scrubToEvent?.(idx)}
                />
              </div>
            )}

            {editorMode === 'flow' && (
              <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                <FlowView events={events} />
              </div>
            )}

            {/* Footer with save/undo/redo */}
            <div
              style={{
                display: 'flex',
                gap: '6px',
                paddingTop: '8px',
                borderTop: '1px solid var(--color-border-subtle)',
                flexShrink: 0,
              }}
            >
              <Button appearance="primary" size="sm" style={{ flex: 1 }} onClick={handleSave}>
                Save
              </Button>
              <Button appearance="default" size="sm" onClick={undo} disabled={!canUndo}>
                Undo
              </Button>
              <Button appearance="default" size="sm" onClick={redo} disabled={!canRedo}>
                Redo
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

StoryboardEditor.propTypes = {
  events: PropTypes.arrayOf(
    PropTypes.shape({
      type: PropTypes.string,
      speaker: PropTypes.string,
      content: PropTypes.string,
      duration: PropTypes.number,
      command: PropTypes.string,
      meta: PropTypes.shape({
        sprite: PropTypes.string,
        expression: PropTypes.string,
      }),
    })
  ).isRequired,
  setEvents: PropTypes.func.isRequired,
  setTextContent: PropTypes.func.isRequired,
  serializeEvents: PropTypes.func.isRequired,
  pushHistorySnapshot: PropTypes.func.isRequired,
  portraitOptions: PropTypes.arrayOf(
    PropTypes.shape({
      label: PropTypes.string,
      value: PropTypes.string,
    })
  ),
  onSelectEvent: PropTypes.func,
};

CutsceneTool.propTypes = {
  content: PropTypes.string,
  documentPath: PropTypes.string,
  onSave: PropTypes.func,
  assets: PropTypes.arrayOf(PropTypes.object),
  packageFiles: PropTypes.arrayOf(PropTypes.string),
  fileExtension: PropTypes.string,
  assetLoader: PropTypes.func,
  liveMapData: PropTypes.object,
  liveMapName: PropTypes.string,
  onOpenAsset: PropTypes.func,
  onRegisterUndoHandler: PropTypes.func,
};

export default CutsceneTool;
