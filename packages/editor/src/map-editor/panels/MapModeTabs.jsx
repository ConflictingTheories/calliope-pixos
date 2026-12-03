/*
 * ---------------------------------------------------------------
 *            PixoSpritz – Editor – MapModeTabs
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * (P3-07) Editor-mode tab strip extracted from
 * UnifiedMapEditor.jsx.  Connected via explicit props.
 *
 * UX overhaul: a horizontal, keyboard-navigable tab strip (WAI-ARIA
 * tablist). Each tab shows a live count so users can see what exists in
 * the map before switching. Arrow keys move between modes; 1–7 jump.
 */

import React from 'react';
import './MapModeTabs.css';

const MODES = [
  { id: 'tiles', label: 'Tiles', glyph: '▦', hint: 'Paint / erase the tile grid' },
  { id: 'sprites', label: 'Sprites', glyph: '☃', hint: 'Place actors and avatars' },
  { id: 'objects', label: 'Objects', glyph: '▣', hint: 'Place furniture and props' },
  { id: 'animatedTiles', label: 'Animated', glyph: '✦', hint: 'Place animated tile effects' },
  { id: 'lights', label: 'Lights', glyph: '✸', hint: 'Place and tune lights' },
  { id: 'attributes', label: 'Cells', glyph: '▤', hint: 'Per-cell walkability and events' },
  { id: 'triggers', label: 'Logic', glyph: '⚡', hint: 'Map scripts and triggers' },
];

/**
 * @param {Object} props
 * @param {string} props.editorMode
 * @param {Function} props.onSelectMode
 * @param {Array} [props.cells]
 * @param {Array} [props.sprites]
 * @param {Array} [props.objects]
 * @param {Array} [props.animatedTiles]
 * @param {Array} [props.lights]
 * @param {number} [props.scriptCount]
 */
export function MapModeTabs({
  editorMode,
  onSelectMode,
  cells = [],
  sprites = [],
  objects = [],
  animatedTiles = [],
  lights = [],
  scriptCount = 0,
}) {
  const counts = {
    tiles: cells.length ? `${cells[0]?.length || 0}×${cells.length}` : '0',
    sprites: sprites.length,
    objects: objects.length,
    animatedTiles: animatedTiles.length,
    lights: lights.length,
    attributes: '—',
    triggers: scriptCount,
  };

  const onKeyDown = (event, index) => {
    const count = MODES.length;
    let next = null;
    if (event.key === 'ArrowRight') next = (index + 1) % count;
    else if (event.key === 'ArrowLeft') next = (index - 1 + count) % count;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = count - 1;
    else if (/^[1-7]$/.test(event.key)) next = Number(event.key) - 1;
    if (next != null) {
      event.preventDefault();
      onSelectMode(MODES[next].id);
    }
  };

  return (
    <div className="map-mode-tabs" role="tablist" aria-label="Map editor mode">
      {MODES.map((mode, index) => {
        const active = editorMode === mode.id;
        const count = counts[mode.id];
        return (
          <button
            key={mode.id}
            type="button"
            role="tab"
            id={`map-mode-${mode.id}`}
            aria-selected={active}
            aria-controls="map-mode-panel"
            tabIndex={active ? 0 : -1}
            className={`map-mode-tabs__tab${active ? ' is-active' : ''}`}
            onClick={() => onSelectMode(mode.id)}
            onKeyDown={e => onKeyDown(e, index)}
            title={`${mode.hint} (${index + 1})`}
          >
            <span className="map-mode-tabs__glyph" aria-hidden="true">
              {mode.glyph}
            </span>
            <span className="map-mode-tabs__label">{mode.label}</span>
            {count !== '—' && <span className="map-mode-tabs__count">{count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export default MapModeTabs;
