/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – ShortcutHelp
 * Shortcut reference dialog. Lists live registered commands from
 * the command registry alongside contextual map, playtest, and
 * desktop shortcuts that are active outside the global command bus.
 * Opened from the palette ("Keyboard shortcuts") or the ? key.
 */

import React, { useMemo } from 'react';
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
    id: 'map.tool.select',
    group: 'map',
    title: 'Map: Select tool (all sub-modes)',
    shortcut: 'v',
  },
  {
    id: 'map.tool.paint',
    group: 'map',
    title: 'Map: Paint / Place tool (all sub-modes)',
    shortcut: 'p',
  },
  {
    id: 'map.tool.pick',
    group: 'map',
    title: 'Map: Pick / Sample tool (all sub-modes)',
    shortcut: 'i',
  },
  {
    id: 'map.tool.erase',
    group: 'map',
    title: 'Map: Erase tool (all sub-modes)',
    shortcut: 'e',
  },
  {
    id: 'map.tool.fill',
    group: 'map',
    title: 'Map: Flood-fill tool',
    shortcut: 'f',
  },
  {
    id: 'map.tool.rect',
    group: 'map',
    title: 'Map: Rectangle tool',
    shortcut: 'r',
  },
  {
    id: 'map.tool.line',
    group: 'map',
    title: 'Map: Line tool',
    shortcut: 'm',
  },
  {
    id: 'map.tool.height',
    group: 'map',
    title: 'Map: Height brush tool',
    shortcut: 'h',
  },
  {
    id: 'map.toggle.grid',
    group: 'map',
    title: 'Map: Toggle grid overlay',
    shortcut: 'g',
  },
  {
    id: 'map.toggle.lights',
    group: 'map',
    title: 'Map: Toggle lights preview',
    shortcut: 'l',
  },
  {
    id: 'map.copy-cell',
    group: 'map',
    title: 'Map: Copy selected cell',
    shortcut: 'ctrl+c',
  },
  {
    id: 'map.paste-cell',
    group: 'map',
    title: 'Map: Paste cell',
    shortcut: 'ctrl+v',
  },
  {
    id: 'map.modes',
    group: 'map modes & history',
    title: 'Switch map mode (Tiles … Skybox)',
    shortcut: '1 – 9',
  },
  {
    id: 'map.redo.alt',
    group: 'map modes & history',
    title: 'Redo edit (alternate)',
    shortcut: 'ctrl+y',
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
    id: 'sprite.play-toggle',
    group: 'sprite & vfx',
    title: 'Sprite / VFX: Play or pause preview',
    shortcut: 'space',
  },
  {
    id: 'sprite.step-frame',
    group: 'sprite & vfx',
    title: 'Sprite: Previous / next frame',
    shortcut: '← / →',
  },
  {
    id: 'vfx.stop',
    group: 'sprite & vfx',
    title: 'VFX: Stop & rewind playhead',
    shortcut: 'escape',
  },
  {
    id: 'tileset.tabs',
    group: 'tileset studio',
    title: 'Tileset Studio: Switch workflow tab (Atlas … Sandbox)',
    shortcut: 'alt+1 – alt+4',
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
 * @param {{ open: boolean, onClose: Function }} props - Component props.
 * @returns {JSX.Element|null}
 */
export function ShortcutHelp({ open, onClose }) {
  const [query, setQuery] = React.useState('');
  const [selectedGroup, setSelectedGroup] = React.useState('all');

  const allGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = commands.list(query);
    const byGroup = new Map();
    const seenIds = new Set();
    for (const c of list) {
      seenIds.add(c.id);
      if (!byGroup.has(c.group)) byGroup.set(c.group, []);
      byGroup.get(c.group).push(c);
    }
    for (const sc of STATIC_SHORTCUTS) {
      if (seenIds.has(sc.id)) continue;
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

  const visibleGroups = useMemo(
    () =>
      selectedGroup === 'all' ? allGroups : allGroups.filter(([group]) => group === selectedGroup),
    [allGroups, selectedGroup]
  );

  if (!open) return null;

  return (
    <Modal title="Keyboard shortcuts" onClose={onClose} modalStyle={{ width: 'min(100%, 580px)' }}>
      <div className="shortcut-help">
        <Input
          placeholder="Filter commands…"
          value={query}
          onChange={e => setQuery(e.target.value)}
          aria-label="Filter commands"
        />
        {allGroups.length > 1 && (
          <div className="shortcut-help__filters" role="group" aria-label="Filter shortcut groups">
            <button
              type="button"
              className={`shortcut-help__chip${selectedGroup === 'all' ? ' is-active' : ''}`}
              onClick={() => setSelectedGroup('all')}
              aria-pressed={selectedGroup === 'all'}
            >
              All
            </button>
            {allGroups.map(([group, cmds]) => (
              <button
                key={group}
                type="button"
                className={`shortcut-help__chip${selectedGroup === group ? ' is-active' : ''}`}
                onClick={() => setSelectedGroup(g => (g === group ? 'all' : group))}
                aria-pressed={selectedGroup === group}
              >
                {group} ({cmds.length})
              </button>
            ))}
          </div>
        )}
        {visibleGroups.length === 0 ? (
          <p className="shortcut-help__empty">No commands match “{query}”.</p>
        ) : (
          visibleGroups.map(([group, cmds]) => (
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

export default ShortcutHelp;
