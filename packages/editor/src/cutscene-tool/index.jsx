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
import { Button, Message, Nav } from '../ui';
import Editor, { loader } from '@monaco-editor/react';

// Import Monaco with pre-configured web workers
import { monaco } from '../monaco-setup.js';
import { registerSpritzCutLanguage } from '../shared/spritzcut-language.js';
import CutscenePlayer from './CutscenePlayer';
import FlowView from './FlowView.jsx';
import { keymap } from '../shell/commands/keymap.js';

// Configure Monaco to use local bundle
loader.config({ monaco });

// Register SpritzCut language
registerSpritzCutLanguage(monaco);

// Parse DSL script to events for editing
function parseDSLToEvents(text) {
  const events = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let i = 0;

  while (i < lines.length) {
    let raw = lines[i].trim();
    if (!raw) {
      i++;
      continue;
    }

    // Comment line: keep as a comment event so it survives a
    // parse -> serialize round-trip instead of being discarded.
    if (raw.startsWith('#')) {
      events.push({ type: 'comment', content: raw });
      i++;
      continue;
    }

    // Dialogue line: NAME: content or *NAME: content
    const dlg = raw.match(/^(\*?)([A-Za-z0-9_]+)\s*:\s*(.*)$/);
    if (dlg) {
      const isCutin = !!dlg[1];
      const speaker = dlg[2];
      let tail = dlg[3].trim();
      let meta = {};

      // Extract bracket metadata
      if (tail.startsWith('[')) {
        const ci = tail.indexOf(']');
        if (ci !== -1) {
          const bracketStr = tail.slice(0, ci + 1);
          // Simple bracket parser
          const inner = bracketStr.slice(1, -1);
          inner.split(',').forEach(p => {
            const [k, v] = p.trim().split('=');
            if (k && v) meta[k.trim()] = v.trim().replace(/^"|"$/g, '');
          });
          tail = tail.slice(ci + 1).trim();
        }
      }

      // Check for multiline content: a """ delimiter OPENS a multiline
      // dialogue block, and only a LATER """ line closes it. The opening
      // line itself must never be mistaken for the terminator.
      let content = tail;
      let consumedMultiline = false;
      const opensHere = tail.startsWith('"""');
      const opensNext = !opensHere && lines[i + 1] != null && lines[i + 1].trim().startsWith('"""');
      if (opensHere || opensNext) {
        // Move i onto the opening delimiter line, then step past it so the
        // opening line is never evaluated as a potential closing line.
        if (opensNext) i++;
        const opener = (opensHere ? tail : lines[i].trim()).slice(3);
        const chunks = [];
        let closed = false;
        // Inline single-line form: """content""" closes on the opening line.
        const inlineClose = opener.indexOf('"""');
        if (inlineClose !== -1) {
          chunks.push(opener.slice(0, inlineClose));
          closed = true;
        } else if (opener) {
          // Text after the opening delimiter on the same line is content.
          chunks.push(opener);
        }
        i++; // advance past the opening delimiter line
        while (!closed && i < lines.length) {
          const line = lines[i];
          const closeIdx = line.indexOf('"""');
          if (closeIdx !== -1) {
            // Closing delimiter: keep any text before it, then stop.
            const before = line.slice(0, closeIdx);
            if (before.trim()) chunks.push(before);
            closed = true;
            i++;
            break;
          }
          chunks.push(line);
          i++;
        }
        // Unclosed block at end of input: the rest is dialogue (no crash).
        content = chunks.join('\n').trim();
        consumedMultiline = true;
      }

      events.push({
        type: isCutin ? 'cutin' : 'dialogue',
        speaker,
        content,
        portrait: meta.sprite || '',
        meta,
      });
      // The multiline branch already left i on the next unprocessed line.
      if (!consumedMultiline) i++;
      continue;
    }

    // Wait command
    if (raw.startsWith('wait ')) {
      const match = raw.match(/^wait\s+(\d+)/);
      if (match) {
        events.push({
          type: 'wait',
          duration: parseInt(match[1], 10) / 1000, // Convert ms to seconds
          command: raw,
        });
      }
      i++;
      continue;
    }

    // waitInput command
    if (raw.startsWith('waitInput')) {
      events.push({
        type: 'wait',
        duration: 0,
        command: raw,
      });
      i++;
      continue;
    }

    // @ commands (actions, backdrop, transitions, etc)
    if (raw.startsWith('@')) {
      events.push({
        type: 'action',
        command: raw,
        speaker: '',
        content: '',
      });
      i++;
      continue;
    }

    // Unknown/raw command
    events.push({
      type: 'action',
      command: raw,
      speaker: '',
      content: '',
    });
    i++;
  }

  return events.length > 0
    ? events
    : [{ type: 'dialogue', speaker: '', content: '', portrait: '', meta: {} }];
}

// Serialize events to SpritzCut DSL script string
function serializeEvents(events) {
  function serializeBracket(meta) {
    const parts = [];
    for (const key in meta) {
      const val = meta[key];
      if (val === true) parts.push(key);
      else if (val !== '' && val !== null && val !== undefined) parts.push(`${key}=${val}`);
    }
    return parts.length ? `[${parts.join(',')}]` : '';
  }

  let script = '';
  events.forEach(ev => {
    if (ev.type === 'dialogue' || ev.type === 'cutin') {
      const bracket = serializeBracket(ev.meta || {});
      const prefix = ev.type === 'cutin' ? '*' : '';
      const speaker = ev.speaker || ev.actor || 'UNKNOWN';

      if (ev.content && ev.content.includes('\n')) {
        // Multiline content
        script += `${prefix}${speaker}: ${bracket}\n"""\n${ev.content}\n"""\n\n`;
      } else {
        // Single line content
        const content = ev.content || '';
        script += `${prefix}${speaker}: ${bracket}${bracket && content ? ' ' : ''}${content}\n`;
      }
    } else if (ev.type === 'wait') {
      if (ev.command && ev.command.includes('waitInput')) {
        script += 'waitInput\n';
      } else {
        const dur = ev.duration || 1;
        script += `wait ${Math.round(dur * 1000)}\n`;
      }
    } else if (ev.type === 'comment') {
      // Comments are written back verbatim so they survive round-trips.
      script += `${ev.content || ''}\n`;
    } else if (ev.type === 'action') {
      const cmd = ev.command || '';
      if (cmd) {
        // Preserve the command verbatim. Rewriting non-@ lines as
        // "@action <line>" corrupts their meaning on round-trip, and the
        // player already handles raw lines on its own.
        script += `${cmd}\n`;
      }
    } else {
      // Fallback raw or unknown events
      if (ev.raw) script += ev.raw + '\n';
      else if (ev.command) script += ev.command + '\n';
    }
  });
  return script;
}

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

  // Update event and sync without calling parent state setters inside a state updater.
  const updateEvent = useCallback(
    (index, field, value) => {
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
      pushHistorySnapshot(next);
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
          background: isSelected ? 'var(--color-accent-primary-quiet)' : 'var(--color-bg-surface)',
          border: `1px solid ${isSelected ? 'var(--color-accent-primary)' : isDropTarget ? 'var(--color-warning)' : 'var(--color-border-subtle)'}`,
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
                    ? 'var(--color-accent-primary-quiet)'
                    : 'var(--color-bg-surface)',
                border: `1px solid ${ev.type === type ? 'var(--color-accent-primary)' : 'var(--color-border-subtle)'}`,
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
                          ? 'var(--color-accent-primary-quiet)'
                          : 'var(--color-bg-surface)',
                      border:
                        ev.meta?.expression === expr
                          ? '1px solid var(--color-accent-primary)'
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
            {/* Quick action buttons */}
            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
              {[
                { label: '🖼️', cmd: '@backdrop ', title: 'Set backdrop' },
                { label: '👤', cmd: '@char ', title: 'Add character' },
                { label: '🎵', cmd: '@do playBgm [name=]', title: 'Play music' },
                { label: '🔊', cmd: '@do playSfx [name=]', title: 'Play sound' },
                { label: '🌀', cmd: '@transition ', title: 'Transition' },
                { label: '🔇', cmd: '@do stopBgm', title: 'Stop music' },
                {
                  label: '✨',
                  cmd: '@vfx fire [x=5] [y=5] [z=1] [count=48]',
                  title: 'Spawn VFX particles',
                },
                {
                  label: '🎥',
                  cmd: '@camera zoom [distance=10] [duration=350]',
                  title: 'Camera zoom',
                },
                { label: '💥', cmd: '@hitstop 140', title: 'Impact hitstop' },
                {
                  label: '🚩',
                  cmd: '@do setFlag [name=quest_started,value=true]',
                  title: 'Set state flag',
                },
                {
                  label: '🔀',
                  cmd: '@choice "Yes" -> yes_branch | "No" -> no_branch',
                  title: 'Dialogue choice',
                },
                { label: '🏷️', cmd: '@label yes_branch', title: 'Branch label' },
              ].map(({ label, cmd, title }) => (
                <button
                  key={cmd}
                  onClick={() => updateEvent(selectedIndex, 'command', cmd)}
                  style={{
                    padding: '6px 10px',
                    background: 'var(--color-bg-surface)',
                    border: '1px solid var(--color-border-default)',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    fontSize: '14px',
                    transition: 'all 0.15s',
                  }}
                  title={title}
                >
                  {label}
                </button>
              ))}
            </div>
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
          onChange={e => setSelectedIndex(Number(e.target.value))}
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
              color: 'var(--color-accent-primary)',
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

function CutsceneTool({
  content,
  documentPath = null,
  onSave,
  assets = [],
  fileExtension = '.pxc',
  assetLoader,
  liveMapData = null,
  liveMapName = null,
}) {
  // Maintain events state; parse input content in an effect
  const [events, setEvents] = useState([
    { type: 'dialogue', speaker: '', content: '', portrait: '', meta: {} },
  ]);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState(null);

  // History for undo/redo
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const historyIndexRef = useRef(-1);

  // Speed state for player
  const [speed, setSpeed] = useState(60);
  // Auto advance state for player
  const [autoAdvance, setAutoAdvance] = useState(false);
  // Editor mode: 'text' or 'visual'
  const [editorMode, setEditorMode] = useState('text');
  // Sync Monaco theme with Forge Dark / Studio Light
  const [editorThemeMode, setEditorThemeMode] = useState(() =>
    typeof document !== 'undefined' &&
    document.documentElement.getAttribute('data-theme') === 'light'
      ? 'vs'
      : 'spritzcut-dark'
  );
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined')
      return undefined;
    const syncTheme = () => {
      setEditorThemeMode(
        document.documentElement.getAttribute('data-theme') === 'light' ? 'vs' : 'spritzcut-dark'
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

  // Push snapshot into history; ensures future redo states are discarded
  const pushHistorySnapshot = useCallback(nextEvents => {
    const snapshot = JSON.parse(JSON.stringify(nextEvents));
    setHistory(prev => {
      const idx = historyIndexRef.current;
      const trimmed = prev.slice(0, idx + 1);
      const updated = [...trimmed, snapshot];
      historyIndexRef.current = updated.length - 1;
      setHistoryIndex(updated.length - 1);
      return updated;
    });
    setDirty(true);
  }, []);

  // Undo last action
  function undo() {
    if (historyIndex > 0) {
      const nextIdx = historyIndex - 1;
      const prevState = history[nextIdx];
      historyIndexRef.current = nextIdx;
      setEvents(prevState);
      setTextContent(serializeEvents(prevState));
      setHistoryIndex(nextIdx);
      setDirty(true);
    }
  }

  // Redo next action
  function redo() {
    if (historyIndex < history.length - 1) {
      const nextIdx = historyIndex + 1;
      const nextState = history[nextIdx];
      historyIndexRef.current = nextIdx;
      setEvents(nextState);
      setTextContent(serializeEvents(nextState));
      setHistoryIndex(nextIdx);
      setDirty(true);
    }
  }

  // Undo/redo/save refs for global keymap
  const undoRef = useRef(null);
  const redoRef = useRef(null);
  const saveRef = useRef(null);
  undoRef.current = undo;
  redoRef.current = redo;

  useEffect(() => {
    const isActive = () => Boolean(containerRef.current?.offsetParent);
    const offs = [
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
      }),
      keymap.register('cutscene.save', 'ctrl+s', () => saveRef.current?.(), {
        when: isActive,
        priority: 10,
      }),
    ];
    return () => offs.forEach(off => off());
  }, []);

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
      historyIndexRef.current = 0;
      setHistory([JSON.parse(JSON.stringify(parsed))]);
      setHistoryIndex(0);
      setDirty(false);
      setError(null);
      initialLoadDone.current = true;
    } catch (err) {
      console.warn('Failed to parse cutscene content', err);
      setError('Failed to parse cutscene: ' + err.message);
      const defaultEvents = [
        { type: 'dialogue', speaker: '', content: '', portrait: '', meta: {} },
      ];
      setEvents(defaultEvents);
      historyIndexRef.current = 0;
      setHistory([JSON.parse(JSON.stringify(defaultEvents))]);
      setHistoryIndex(0);
      setDirty(false);
      setError(null);
      initialLoadDone.current = true;
    }
  }, [documentPath, content]);

  // Build portrait options from available assets
  const portraitOptions = assets.map(a => ({ label: a.name, value: a.name }));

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
      // Save as DSL script for .pxc files, JSON for others
      if (fileExtension === '.pxc') {
        const dslScript = editorMode === 'text' ? textContent : serializeEvents(events);
        await onSave(dslScript);
      } else {
        await onSave(events);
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
                      color: 'var(--color-warning)',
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
                  <span
                    style={{ color: 'var(--color-warning)', fontSize: '12px', fontWeight: 700 }}
                  >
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
                          ? 'var(--color-success)'
                          : exportProgress.status === 'error'
                            ? 'var(--color-error)'
                            : 'var(--color-warning)',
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
                      color: 'rgba(255,255,255,0.6)',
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
                'rgba(255,255,255,0.15)';
            }
          }}
        >
          <div
            className="split-handle"
            style={{
              width: '3px',
              height: '50px',
              background: isDraggingSplit ? 'rgba(125, 211, 252, 0.8)' : 'rgba(255,255,255,0.15)',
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
              }}
            >
              {[
                { label: '🎬 Live Scene', template: '@mode live\n@backdrop none' },
                {
                  label: '🖼️ Backdrop',
                  template: '@mode backdrop\n@backdrop textures/room.png [fadeIn=500]',
                },
                { label: '🚶 Walk Sprite', template: '@sprite npc walk 10 13 [duration=550]' },
                { label: '🧭 Face Sprite', template: '@sprite hero face N' },
                { label: '👤 Character', template: '@char HERO sprite=characters/hero' },
                {
                  label: '💬 Speaker',
                  template: '@speaker Guide [portrait=textures/portraits/guide.png]\nHello!',
                },
                {
                  label: '🔀 Branch Choice',
                  template:
                    '? Ready to go -> ready_branch\n? Tell me more -> info_branch\n@label ready_branch\nHERO: Let us move.\n@goto end_scene\n@label info_branch\nHERO: Explain the plan first.\n@label end_scene',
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
                { label: '🚩 Set Flag', template: '@do setFlag [name=briefing_done,value=true]' },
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
                    setTextContent(value || '');
                    setDirty(true);
                    try {
                      const parsed = parseDSLToEvents(value || '');
                      setEvents(parsed);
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
              <Button appearance="default" size="sm" onClick={undo} disabled={historyIndex <= 0}>
                Undo
              </Button>
              <Button
                appearance="default"
                size="sm"
                onClick={redo}
                disabled={historyIndex >= history.length - 1}
              >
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
  fileExtension: PropTypes.string,
  assetLoader: PropTypes.func,
  liveMapData: PropTypes.object,
  liveMapName: PropTypes.string,
};

export default CutsceneTool;
