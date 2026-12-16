/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – CommandPalette
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * (P2-09) Filterable command palette (Ctrl/Cmd+K). Renders
 * commands from the CommandRegistry with category badges and
 * keyboard hints; execution goes through the registry so
 * shortcuts and palette stay in sync.
 */

import { useState, useEffect, useMemo, useRef } from 'react';
import PropTypes from 'prop-types';
import { commands } from './commands.js';
import { Input } from '@pixospritz/ui/studio';
import './command-palette.css';

const GROUP_DISPLAY = {
  shell: 'Workspace',
  project: 'Project',
  tools: 'Tools',
  map: 'Map',
  publish: 'Publish',
  general: 'General',
};

/**
 * Renders the CommandPalette component.
 * @param {{ open: boolean, onClose: Function, registry?: Record<string, any> }} props - Component props.
 * @returns {JSX.Element|null}
 */
export function CommandPalette({ open, onClose, registry = commands }) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);

  const items = useMemo(() => registry.list(query), [query, registry, open]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      const t = setTimeout(() => inputRef.current && inputRef.current.focus(), 30);
      return () => clearTimeout(t);
    }
  }, [open]);

  if (!open) return null;

  const runAt = index => {
    const item = items[index];
    if (!item || item.enabled === false) return;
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
      aria-label="Command palette"
    >
      <div className="px-command-palette" onMouseDown={e => e.stopPropagation()}>
        <Input
          ref={inputRef}
          className="px-command-palette-input"
          placeholder="Type a command or tool…"
          value={query}
          onChange={e => {
            setQuery(typeof e === 'string' ? e : e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={onKeyDown}
          aria-label="Filter commands"
        />
        <ul className="px-command-palette-list" role="listbox" aria-label="Commands">
          {items.map((item, i) => (
            <li
              key={item.id}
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
              {item.shortcut && <kbd className="px-command-palette-shortcut">{item.shortcut}</kbd>}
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
