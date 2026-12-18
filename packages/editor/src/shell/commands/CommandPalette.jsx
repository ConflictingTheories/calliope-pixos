/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – CommandPalette
 * Filterable command palette (Ctrl/Cmd+K) with MRU recents
 * persistence and fuzzy subsequence ranking.
 */

import { useState, useEffect, useMemo, useRef } from 'react';
import PropTypes from 'prop-types';
import { commands } from './commands.js';
import { prettyChord } from './ShortcutHelp.jsx';
import { Input } from '@pixospritz/ui';
import './command-palette.css';

const MRU_KEY = 'pixospritz_cmd_mru';
const MAX_MRU = 8;

const GROUP_DISPLAY = {
  shell: 'Workspace',
  project: 'Project',
  tools: 'Tools',
  map: 'Map',
  publish: 'Publish',
  general: 'General',
};

/**
 * Reads MRU command IDs from localStorage.
 * @returns {string[]}
 */
function readMru() {
  try {
    const raw = JSON.parse(localStorage.getItem(MRU_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter(x => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Records an executed command ID at the front of the MRU list.
 * @param {string} id - Command ID.
 */
function recordMru(id) {
  if (!id) return;
  try {
    const next = [id, ...readMru().filter(x => x !== id)].slice(0, MAX_MRU);
    localStorage.setItem(MRU_KEY, JSON.stringify(next));
  } catch {
    /* ignore storage errors */
  }
}

/**
 * Computes a simple subsequence fuzzy match score (-1 when no match).
 * @param {string} text - Candidate text.
 * @param {string} query - Search query.
 * @returns {number}
 */
function fuzzyScore(text, query) {
  const hay = String(text || '').toLowerCase();
  const q = String(query || '')
    .trim()
    .toLowerCase();
  if (!q) return 0;
  const idx = hay.indexOf(q);
  if (idx === 0) return 100;
  if (idx > 0) return 75 - Math.min(idx, 30);
  let qi = 0;
  let score = 0;
  for (let i = 0; i < hay.length && qi < q.length; i += 1) {
    if (hay[i] === q[qi]) {
      score += 10;
      qi += 1;
    }
  }
  return qi === q.length ? score : -1;
}

/**
 * @param {{ open: boolean, onClose: Function, registry?: Record<string, any> }} props - Component props.
 * @returns {JSX.Element|null}
 */
export function CommandPalette({ open, onClose, registry = commands }) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const items = useMemo(() => {
    const mru = readMru();
    const mruRank = new Map(mru.map((id, idx) => [id, idx]));
    const trimmed = query.trim();
    if (!trimmed) {
      const all = registry.list('');
      return [...all].sort((a, b) => {
        const ra = mruRank.has(a.id) ? mruRank.get(a.id) : 999;
        const rb = mruRank.has(b.id) ? mruRank.get(b.id) : 999;
        return ra - rb;
      });
    }
    const all = registry.list('');
    return all
      .map(item => ({
        item,
        score: Math.max(
          fuzzyScore(item.title, trimmed),
          fuzzyScore(`${item.group || ''} ${item.title}`, trimmed) - 5
        ),
        mru: mruRank.has(item.id) ? mruRank.get(item.id) : 999,
      }))
      .filter(entry => entry.score >= 0)
      .sort((a, b) => b.score - a.score || a.mru - b.mru)
      .map(entry => entry.item);
  }, [query, registry, open]);

  useEffect(() => {
    if (!open) return undefined;
    const prevFocus = typeof document !== 'undefined' ? document.activeElement : null;
    setQuery('');
    setActiveIndex(0);
    const t = setTimeout(() => inputRef.current && inputRef.current.focus(), 30);
    return () => {
      clearTimeout(t);
      if (prevFocus && typeof prevFocus.focus === 'function') {
        prevFocus.focus();
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.querySelector('[aria-selected="true"]');
    activeEl?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, open, items.length]);

  if (!open) return null;

  const activeOptionId = items[activeIndex] ? `px-cmd-opt-${activeIndex}` : undefined;

  const runAt = index => {
    const item = items[index];
    if (!item || item.enabled === false) return;
    recordMru(item.id);
    registry.execute(item.id);
    onClose();
  };

  const onKeyDown = e => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(i => Math.min(i + 1, Math.max(0, items.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(i => Math.max(i - 1, 0));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIndex(Math.max(0, items.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runAt(activeIndex);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      className="px-command-palette-overlay"
      onMouseDown={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div className="px-command-palette" onMouseDown={e => e.stopPropagation()}>
        <Input
          ref={inputRef}
          className="px-command-palette-input"
          role="combobox"
          aria-expanded="true"
          aria-controls="px-command-palette-listbox"
          aria-autocomplete="list"
          aria-activedescendant={activeOptionId}
          placeholder="Type a command or tool…"
          value={query}
          onChange={e => {
            setQuery(typeof e === 'string' ? e : e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={onKeyDown}
          aria-label="Filter commands"
        />
        <ul
          ref={listRef}
          id="px-command-palette-listbox"
          className="px-command-palette-list"
          role="listbox"
          aria-label="Commands"
        >
          {items.map((item, i) => (
            <li
              key={item.id}
              id={`px-cmd-opt-${i}`}
              role="option"
              aria-selected={i === activeIndex}
              className={`px-command-palette-item${i === activeIndex ? ' active' : ''}${item.enabled === false ? ' disabled' : ''}`}
              onMouseDown={e => {
                e.preventDefault();
                runAt(i);
              }}
              onMouseEnter={() => setActiveIndex(i)}
            >
              <span className="px-command-palette-main">
                {item.group && (
                  <span className="px-command-palette-group">
                    {GROUP_DISPLAY[item.group] || item.group}
                  </span>
                )}
                <span className="px-command-palette-title">{item.title}</span>
              </span>
              {item.shortcut && (
                <kbd className="px-command-palette-shortcut">
                  {item.shortcut.includes(' ') ? item.shortcut : prettyChord(item.shortcut)}
                </kbd>
              )}
            </li>
          ))}
          {items.length === 0 && <li className="px-command-palette-empty">No matching commands</li>}
        </ul>
        <div className="px-command-palette-footer" aria-hidden="true">
          <span>↑↓ Navigate</span>
          <span>↵ Run</span>
          <span>Esc Close</span>
          <span className="px-command-palette-count">{items.length} commands</span>
        </div>
      </div>
    </div>
  );
}

CommandPalette.propTypes = {
  open: PropTypes.bool,
  onClose: PropTypes.func,
  registry: PropTypes.object,
};

export default CommandPalette;
