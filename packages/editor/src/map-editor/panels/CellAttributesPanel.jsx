/*
 * ---------------------------------------------------------------
 *       PixoSpritz – Editor – Cell Attributes Directory Panel
 * ---------------------------------------------------------------
 * Replaces the empty left-dock stub for the Cells (attributes)
 * mode with:
 *  - Selected cell quick summary & 1-click toggles
 *  - Filterable directory of all special cells (events, spawns,
 *    multi-level structures, geo panels, blocked tiles)
 *  - Safe map-wide batch utilities
 */

import { useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { Button } from '@pixospritz/ui/studio';
import { inBounds } from '../model/mapDocument.js';

const CELL_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'event', label: 'Events' },
  { id: 'spawn', label: 'Spawns' },
  { id: 'structure', label: 'Multi-Level' },
  { id: 'geo', label: 'Geo' },
  { id: 'blocked', label: 'Blocked' },
];

/**
 * Handles classify cell.
 * @param {*} attr - Attr.
 * @returns {Array<any>}
 */
function classifyCell(attr) {
  if (!attr || typeof attr !== 'object') return [];
  const tags = [];
  if (attr.event) tags.push({ kind: 'event', label: `evt:${attr.event}` });
  if (attr.basePanel) tags.push({ kind: 'spawn', label: 'Spawn' });
  if (attr.elevationType && attr.elevationType !== 'ground') {
    const label = attr.invisible
      ? `Invis. ${attr.elevationType} Z${attr.upperZ ?? ''}`
      : `${attr.elevationType}${attr.upperZ != null ? ` Z${attr.upperZ}` : ''}`;
    tags.push({ kind: 'structure', label });
  }
  if (attr.geoColor || attr.geoSymbol) {
    tags.push({
      kind: 'geo',
      label: [attr.geoColor, attr.geoSymbol].filter(Boolean).join(' · '),
    });
  }
  if (attr.walkable === false) {
    tags.push({ kind: 'blocked', label: 'Blocked' });
  }
  return tags;
}

/**
 * Renders the CellAttributesPanel component.
 * @param {{ cells: Array<any>, heights: Array<any>, attributes: Array<any>, setAttributes: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function CellAttributesPanel({
  cells,
  heights,
  attributes,
  setAttributes,
  selectedCell,
  setSelectedCell,
  pushHistory,
  toast,
}) {
  const [filter, setFilter] = useState('all');

  const specialCells = useMemo(() => {
    const list = [];
    if (!Array.isArray(attributes)) return list;
    for (let y = 0; y < attributes.length; y++) {
      const row = attributes[y];
      if (!Array.isArray(row)) continue;
      for (let x = 0; x < row.length; x++) {
        const attr = row[x];
        const tags = classifyCell(attr);
        if (tags.length > 0) {
          list.push({
            x,
            y,
            tile: cells[y]?.[x] || 'EMPTY',
            z: heights[y]?.[x] ?? 0,
            attr,
            tags,
          });
        }
      }
    }
    return list;
  }, [attributes, cells, heights]);

  const counts = useMemo(() => {
    const c = { all: specialCells.length, event: 0, spawn: 0, structure: 0, geo: 0, blocked: 0 };
    for (const item of specialCells) {
      for (const t of item.tags) {
        if (c[t.kind] !== undefined) c[t.kind] += 1;
      }
    }
    return c;
  }, [specialCells]);

  const filteredCells = useMemo(() => {
    if (filter === 'all') return specialCells;
    return specialCells.filter(item => item.tags.some(t => t.kind === filter));
  }, [specialCells, filter]);

  const hasSelected = selectedCell && inBounds(cells, selectedCell.x, selectedCell.y);
  const selectedAttr = hasSelected ? attributes[selectedCell.y]?.[selectedCell.x] || {} : null;

  const patchSelectedCell = patch => {
    if (!hasSelected || !setAttributes) return;
    const next = attributes.map((row, j) =>
      row.map((attr, i) =>
        j === selectedCell.y && i === selectedCell.x ? { ...(attr || {}), ...patch } : attr
      )
    );
    setAttributes(next);
    pushHistory(cells, heights, next);
  };

  const clearSelectedCell = () => {
    if (!hasSelected || !setAttributes) return;
    const next = attributes.map((row, j) =>
      row.map((attr, i) => (j === selectedCell.y && i === selectedCell.x ? {} : attr))
    );
    setAttributes(next);
    pushHistory(cells, heights, next);
    toast?.info?.(`Cleared attributes on (${selectedCell.x}, ${selectedCell.y})`);
  };

  const clearAttributeKeys = (keys, label) => {
    if (!setAttributes) return;
    let changed = 0;
    const next = attributes.map(row =>
      row.map(attr => {
        if (!attr) return attr;
        const copy = { ...attr };
        let touched = false;
        for (const k of keys) {
          if (copy[k] !== undefined && copy[k] !== null) {
            delete copy[k];
            touched = true;
          }
        }
        if (touched) changed += 1;
        return copy;
      })
    );
    if (changed === 0) {
      toast?.info?.(`No ${label} attributes to clear.`);
      return;
    }
    setAttributes(next);
    pushHistory(cells, heights, next);
    toast?.success?.(`Cleared ${label} on ${changed} cell${changed === 1 ? '' : 's'}`);
  };

  return (
    <div className="map-editor__panel">
      <div className="map-editor__panel-header">
        <span>Cell Attributes</span>
        <span className="map-editor__count-badge">{specialCells.length}</span>
      </div>
      <div className="map-editor__panel-body">
        {hasSelected ? (
          <div className="map-cell-quick">
            <div className="map-cell-quick__head">
              <strong>
                Cell ({selectedCell.x}, {selectedCell.y})
              </strong>
              <span className="map-cell-quick__meta">
                {cells[selectedCell.y]?.[selectedCell.x] || 'EMPTY'} · Z{' '}
                {heights[selectedCell.y]?.[selectedCell.x] ?? 0}
              </span>
            </div>
            <div className="map-cell-quick__toggles">
              <button
                type="button"
                className={`map-chip${selectedAttr?.walkable !== false ? ' is-active' : ''}`}
                onClick={() => patchSelectedCell({ walkable: selectedAttr?.walkable === false })}
              >
                {selectedAttr?.walkable === false ? 'Blocked' : 'Walkable'}
              </button>
              <button
                type="button"
                className={`map-chip${selectedAttr?.basePanel ? ' is-active' : ''}`}
                onClick={() => patchSelectedCell({ basePanel: !selectedAttr?.basePanel })}
              >
                Spawn Point
              </button>
              <button
                type="button"
                className={`map-chip${selectedAttr?.invisible && selectedAttr?.elevationType === 'overpass' ? ' is-active' : ''}`}
                onClick={() => {
                  const isInvis =
                    selectedAttr?.invisible && selectedAttr?.elevationType === 'overpass';
                  const baseZ = heights[selectedCell.y]?.[selectedCell.x] ?? 0;
                  patchSelectedCell(
                    isInvis
                      ? {
                          elevationType: undefined,
                          invisible: undefined,
                          upperZ: undefined,
                          underpassWalkable: undefined,
                        }
                      : {
                          elevationType: 'overpass',
                          invisible: true,
                          upperZ: selectedAttr?.upperZ ?? baseZ + 1.5,
                          underpassWalkable: true,
                        }
                  );
                }}
                title="Toggle an invisible elevated walkway over this tile without altering the tile below"
              >
                Invis. Walkway
              </button>
              <button
                type="button"
                className="map-chip"
                onClick={clearSelectedCell}
                title="Reset all attributes on this cell"
              >
                Reset
              </button>
            </div>
            <p className="map-editor__hint">
              Edit scripts, geo zones, and deck Z in the right inspector.
            </p>
          </div>
        ) : (
          <div className="map-cell-quick map-cell-quick--empty">
            Click any cell in the viewport or pick a special cell below to inspect and edit its
            walkability, events, spawns, or elevated walkways.
          </div>
        )}

        <div className="map-editor__divider">
          <div className="map-editor__section-title">
            <span>Special Cells ({filteredCells.length})</span>
          </div>
          <div className="map-cell-filters" role="group" aria-label="Filter special cells">
            {CELL_FILTERS.map(f => (
              <button
                key={f.id}
                type="button"
                className={`map-chip${filter === f.id ? ' is-active' : ''}`}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
                {counts[f.id] > 0 ? ` (${counts[f.id]})` : ''}
              </button>
            ))}
          </div>

          <div className="map-cell-list">
            {filteredCells.map(item => {
              const isSelected =
                hasSelected && selectedCell.x === item.x && selectedCell.y === item.y;
              return (
                <button
                  key={`${item.x},${item.y}`}
                  type="button"
                  className={`map-cell-list__item${isSelected ? ' is-selected' : ''}`}
                  onClick={() => setSelectedCell({ x: item.x, y: item.y })}
                >
                  <div className="map-cell-list__row">
                    <strong>
                      ({item.x}, {item.y})
                    </strong>
                    <span className="map-cell-list__tile">
                      {item.tile} · Z{item.z}
                    </span>
                  </div>
                  <div className="map-cell-list__tags">
                    {item.tags.map((t, idx) => (
                      <span
                        key={`${t.kind}-${idx}`}
                        className={`map-cell-tag map-cell-tag--${t.kind}`}
                      >
                        {t.label}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
            {filteredCells.length === 0 && (
              <div className="map-editor__hint" style={{ padding: '6px 0' }}>
                {specialCells.length === 0
                  ? 'No cells have custom attributes yet. Click a tile on the map to configure one.'
                  : `No cells match the "${filter}" filter.`}
              </div>
            )}
          </div>
        </div>

        {specialCells.length > 0 && (
          <div className="map-editor__divider">
            <div className="map-editor__section-title">
              <span>Batch Cleanup</span>
            </div>
            <div className="map-editor__row" style={{ marginTop: 6, flexWrap: 'wrap', gap: 6 }}>
              {counts.geo > 0 && (
                <Button
                  size="xs"
                  appearance="ghost"
                  onClick={() => clearAttributeKeys(['geoColor', 'geoSymbol'], 'geo panel')}
                >
                  Clear Geo ({counts.geo})
                </Button>
              )}
              {counts.structure > 0 && (
                <Button
                  size="xs"
                  appearance="ghost"
                  onClick={() =>
                    clearAttributeKeys(
                      [
                        'elevationType',
                        'upperZ',
                        'upperTile',
                        'stairsDir',
                        'underpassWalkable',
                        'invisible',
                      ],
                      'multi-level structure'
                    )
                  }
                >
                  Clear Structures ({counts.structure})
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

CellAttributesPanel.propTypes = {
  cells: PropTypes.array.isRequired,
  heights: PropTypes.array.isRequired,
  attributes: PropTypes.array.isRequired,
  setAttributes: PropTypes.func,
  selectedCell: PropTypes.object,
  setSelectedCell: PropTypes.func.isRequired,
  pushHistory: PropTypes.func.isRequired,
  toast: PropTypes.oneOfType([PropTypes.func, PropTypes.object]),
};

export default CellAttributesPanel;
