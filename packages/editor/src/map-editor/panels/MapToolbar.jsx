/*
 * ---------------------------------------------------------------
 *            PixoSpritz – Editor – MapToolbar
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * (P3-07) Map tool panel extracted from UnifiedMapEditor.jsx.
 * Connected via explicit props (selectors) so panel interaction
 * does not rerender the canvas: the canvas lives in the memoized
 * MapCanvas component.
 *
 * UX overhaul:
 *  - tools render as a compact segmented control with keyboard hints
 *  - the tile picker is a real palette with atlas thumbnails (search +
 *    filter), not a dropdown of bare strings
 *  - Save / Undo / Redo live in one row; history depth is visible
 *  - 2D / 3D lives in the segmented control next to the tools
 */

import React, { useMemo, useRef, useEffect, useState } from 'react';
import { Button, InputNumber } from '../../ui';
import { tileLayers } from '../model/mapDocument.js';
import { drawTileThumbnail, primaryTextureForTile } from '../model/mapUi.js';
import './MapToolbar.css';

const TOOLS = [
  { id: 'paint', label: 'Paint', glyph: '✎', key: 'P' },
  { id: 'erase', label: 'Erase', glyph: '⌫', key: 'E' },
  { id: 'pick', label: 'Pick', glyph: '◎', key: 'I' },
];

/** One palette swatch — renders its atlas thumbnail onto a small canvas. */
function TileSwatch({ tileName, layers, tileset, atlas, selected, onSelect, onInspect }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    drawTileThumbnail(canvasRef.current, { layers, tileset, atlas });
  }, [layers, tileset, atlas]);

  const primary = primaryTextureForTile(layers, tileset, null);

  return (
    <button
      type="button"
      className={`map-palette__swatch${selected ? ' is-selected' : ''}`}
      onClick={onSelect}
      onDoubleClick={onInspect}
      title={`${tileName}\n${primary?.texture ?? 'no texture'}${layers ? ` · ${layers.length} layer${layers.length > 1 ? 's' : ''}` : ''}`}
      aria-pressed={selected}
    >
      <canvas
        ref={canvasRef}
        width={40}
        height={40}
        className="map-palette__thumb"
        aria-hidden="true"
      />
      <span className="map-palette__name">{tileName}</span>
    </button>
  );
}

/**
 * @param {Object} props
 * @param {string} props.editorMode
 * @param {string} props.currentTool
 * @param {Function} props.onSelectTool
 * @param {string} props.selectedTile
 * @param {Function} props.onSelectTile
 * @param {Array<{value:string,label:string}>} props.tileOptions
 * @param {Object} props.tiles  Raw tileset `tiles` map (name -> [geom,tex,z,...])
 * @param {Object} props.tileset
 * @param {HTMLImageElement|null} props.atlasImage
 * @param {number} props.currentHeight
 * @param {Function} props.onHeightChange
 * @param {Function} props.onUndo
 * @param {Function} props.onRedo
 * @param {boolean} props.canUndo
 * @param {boolean} props.canRedo
 * @param {number} props.historyIndex
 * @param {number} props.historyLength
 * @param {string} props.viewMode
 * @param {Function} props.onViewModeChange
 * @param {Function} props.onSave
 * @param {Function} [props.onInspectTile]
 */
export function MapToolbar({
  editorMode,
  currentTool,
  onSelectTool,
  selectedTile,
  onSelectTile,
  tileOptions = [],
  tiles = {},
  tileset,
  atlasImage = null,
  currentHeight,
  onHeightChange,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  historyIndex,
  historyLength,
  viewMode,
  onViewModeChange,
  onSave,
  onInspectTile,
  dirty = false,
}) {
  const [filter, setFilter] = useState('');
  const disabled = editorMode !== 'tiles';

  const visibleTiles = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    return tileOptions.filter(opt => !needle || opt.value.toLowerCase().includes(needle));
  }, [tileOptions, filter]);

  const layerCache = useMemo(() => {
    const cache = {};
    for (const name of Object.keys(tiles || {})) cache[name] = tileLayers(tiles[name]);
    return cache;
  }, [tiles]);

  return (
    <div className="map-toolbar">
      <div className="map-toolbar__row map-toolbar__row--tools">
        <div className="map-segmented" role="group" aria-label="Tile tools">
          {TOOLS.map(tool => (
            <button
              key={tool.id}
              type="button"
              className={`map-segmented__btn${currentTool === tool.id && !disabled ? ' is-active' : ''}`}
              disabled={disabled}
              onClick={() => onSelectTool(tool.id)}
              title={`${tool.label} tool (${tool.key})`}
              aria-pressed={currentTool === tool.id}
            >
              <span className="map-segmented__glyph" aria-hidden="true">
                {tool.glyph}
              </span>
              <span>{tool.label}</span>
              <kbd>{tool.key}</kbd>
            </button>
          ))}
        </div>
        <div className="map-segmented" role="group" aria-label="Projection">
          {['2D', '3D'].map(mode => (
            <button
              key={mode}
              type="button"
              className={`map-segmented__btn map-segmented__btn--compact${viewMode === mode ? ' is-active' : ''}`}
              onClick={() => onViewModeChange(mode)}
              aria-pressed={viewMode === mode}
              title={`${mode} projection`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      <div className="map-toolbar__row map-toolbar__row--actions">
        <Button size="sm" appearance="primary" onClick={onSave} className="map-toolbar__save">
          {dirty ? 'Save map •' : 'Save map'}
        </Button>
        <Button
          size="sm"
          appearance="ghost"
          onClick={onUndo}
          disabled={historyIndex <= 0}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          ↶
        </Button>
        <Button
          size="sm"
          appearance="ghost"
          onClick={onRedo}
          disabled={historyIndex >= historyLength - 1}
          title="Redo (Ctrl+Shift+Z)"
          aria-label="Redo"
        >
          ↷
        </Button>
        <span className="map-toolbar__history" aria-label="History depth">
          {Math.max(0, historyIndex)}/{Math.max(0, historyLength - 1)}
        </span>
      </div>

      <div className="map-toolbar__field">
        <label className="map-toolbar__label" htmlFor="map-height-input">
          Brush height (Z)
        </label>
        <div className="map-toolbar__row">
          <InputNumber
            id="map-height-input"
            value={currentHeight}
            step={0.5}
            onChange={v => onHeightChange(Math.round(v * 2) / 2)}
            aria-label="Brush height"
          />
          <div className="map-toolbar__steppers">
            {[-1, -0.5, 0.5, 1].map(delta => (
              <button
                key={delta}
                type="button"
                className="map-chip"
                onClick={() => onHeightChange(Math.round((currentHeight + delta) * 2) / 2)}
                title={`${delta > 0 ? '+' : ''}${delta}`}
              >
                {delta > 0 ? `+${delta}` : delta}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="map-toolbar__palette">
        <div className="map-toolbar__palette-head">
          <label className="map-toolbar__label" htmlFor="map-palette-filter">
            Tile palette
          </label>
          <span className="map-toolbar__count">{Object.keys(tiles || {}).length}</span>
        </div>
        <input
          id="map-palette-filter"
          className="map-toolbar__filter"
          type="search"
          value={filter}
          onChange={e => setFilter(e.target.value)}
          placeholder="Filter tiles…"
          disabled={disabled}
        />
        <div className="map-palette" role="listbox" aria-label="Tiles" aria-disabled={disabled}>
          {visibleTiles.map(({ value }) => (
            <TileSwatch
              key={value}
              tileName={value}
              layers={layerCache[value]}
              tileset={tileset}
              atlas={atlasImage}
              selected={selectedTile === value}
              onSelect={() => onSelectTile(value)}
              onInspect={() => onInspectTile?.(value)}
            />
          ))}
          {visibleTiles.length === 0 && (
            <div className="map-palette__empty">No tiles match “{filter}”.</div>
          )}
        </div>
        <p className="map-toolbar__hint">
          {disabled
            ? 'Switch to Tile mode to paint.'
            : 'Click to pick a tile · double-click a swatch to inspect its layers.'}
        </p>
      </div>
    </div>
  );
}

export default MapToolbar;
