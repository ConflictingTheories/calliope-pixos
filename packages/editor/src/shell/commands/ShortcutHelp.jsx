/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – ShortcutHelp
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * (UX Phase 2 / finding A3.1) Shortcut reference dialog.  The
 * command palette exists but its contents are undiscoverable;
 * this dialog lists every registered command with its shortcut,
 * generated from the same registries so it never goes stale.
 * Opened from the palette ("Keyboard shortcuts") or the ? key.
 */

import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import { Input, Modal } from '@pixospritz/ui';
import { commands } from './commands.js';
import './ShortcutHelp.css';

/**
 * Pretty-print a chord: "ctrl+shift+z" -> "Ctrl + Shift + Z".
 * @param {*} chord - Chord.
 * @returns {string}
 */
export function prettyChord(chord) {
  return chord
    .split('+')
    .map(p =>
      p === 'ctrl'
        ? 'Ctrl'
        : p === 'meta'
          ? '⌘'
          : p === 'alt'
            ? 'Alt'
            : p === 'shift'
              ? 'Shift'
              : p === 'space'
                ? 'Space'
                : p.length === 1
                  ? p.toUpperCase()
                  : p.charAt(0).toUpperCase() + p.slice(1)
    )
    .join(' + ');
}

const STATIC_SHORTCUTS = [
  {
    id: 'map.layers',
    group: 'map layers & history',
    title: 'Switch map layer (Tiles … Skybox)',
    shortcut: '1 – 9',
  },
  { id: 'map.undo.ref', group: 'map layers & history', title: 'Undo map edit', shortcut: 'ctrl+z' },
  {
    id: 'map.redo.ref',
    group: 'map layers & history',
    title: 'Redo map edit',
    shortcut: 'ctrl+shift+z',
  },
  {
    id: 'playtest.move',
    group: 'playtest runner',
    title: 'Move avatar',
    shortcut: 'w / a / s / d',
  },
  {
    id: 'playtest.interact',
    group: 'playtest runner',
    title: 'Interact with NPC / object',
    shortcut: 'e',
  },
  {
    id: 'playtest.inspect',
    group: 'playtest runner',
    title: 'Inspect entity in Studio',
    shortcut: 'alt+click',
  },
  {
    id: 'playtest.exit',
    group: 'playtest runner',
    title: 'Exit Playtest immediately',
    shortcut: 'shift+escape',
  },
  {
    id: 'desktop.console',
    group: 'desktop app',
    title: 'Focus PixoSpritz Console window',
    shortcut: 'ctrl+shift+1',
  },
  {
    id: 'desktop.studio',
    group: 'desktop app',
    title: 'Focus PixoSpritz Studio window',
    shortcut: 'ctrl+shift+2',
  },
];

/**
 * Renders the ShortcutHelp component.
 * @param {{ open: boolean, onClose: Function }} props - Component props.
 * @returns {JSX.Element|null}
 */
export function ShortcutHelp({ open, onClose }) {
  const [query, setQuery] = React.useState('');

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = commands.list(query);
    const byGroup = new Map();
    for (const c of list) {
      if (!byGroup.has(c.group)) byGroup.set(c.group, []);
      byGroup.get(c.group).push(c);
    }
    for (const sc of STATIC_SHORTCUTS) {
      if (
        q &&
        !sc.title.toLowerCase().includes(q) &&
        !sc.group.toLowerCase().includes(q) &&
        !sc.shortcut.toLowerCase().includes(q)
      ) {
        continue;
      }
      if (!byGroup.has(sc.group)) byGroup.set(sc.group, []);
      byGroup.get(sc.group).push(sc);
    }
    return [...byGroup.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [query, open]);

  if (!open) return null;

  return (
    <Modal title="Keyboard shortcuts" onClose={onClose} modalStyle={{ width: 'min(100%, 560px)' }}>
      <div className="shortcut-help">
        <Input
          placeholder="Filter commands…"
          value={query}
          onChange={e => setQuery(e.target.value)}
          aria-label="Filter commands"
        />
        {groups.length === 0 ? (
          <p className="shortcut-help__empty">No commands match “{query}”.</p>
        ) : (
          groups.map(([group, cmds]) => (
            <section key={group} className="shortcut-help__group">
              <h4 className="shortcut-help__group-title">{group}</h4>
              <ul className="shortcut-help__list">
                {cmds.map(c => (
                  <li key={c.id} className="shortcut-help__row">
                    <span className="shortcut-help__name">{c.title}</span>
                    {c.shortcut ? (
                      <kbd className="shortcut-help__keys">
                        {c.shortcut.includes(' ') ? c.shortcut : prettyChord(c.shortcut)}
                      </kbd>
                    ) : (
                      <span className="shortcut-help__no-keys">—</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
        <p className="shortcut-help__hint">
          Tip: press <kbd className="shortcut-help__keys">Ctrl + K</kbd> anywhere to open the
          command palette.
        </p>
      </div>
    </Modal>
  );
}

ShortcutHelp.propTypes = {
  open: PropTypes.bool,
  onClose: PropTypes.func,
};

export default ShortcutHelp;
