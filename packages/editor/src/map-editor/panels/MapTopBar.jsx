/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Top Action & Mode Bar
 * ---------------------------------------------------------------
 * Renders map metadata pills, missing-tile warnings, mode tabs,
 * 2D/3D projection toggle, undo/redo controls, Test Scene, and Save.
 */

import PropTypes from 'prop-types';
import { Play } from 'lucide-react';
import { Button } from '@pixospritz/ui/studio';
import { MapModeTabs } from './MapModeTabs.jsx';
import { inBounds, extractCellTile } from '../model/mapDocument.js';

/**
 * Handles history length label.
 * @param {number} len - Len.
 * @returns {number}
 */
function historyLengthLabel(len) {
  return Math.max(0, len - 1);
}

/**
 * Renders the MapTopBar component.
 * @param {{ map: Record<string, any>, entryName: string, cells: Array<any>, heights: Array<any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function MapTopBar({
  map,
  entryName,
  cells,
  heights,
  attributes,
  tileset,
  tiles,
  editorMode,
  onSelectMode,
  sprites,
  objects,
  animatedTiles,
  lights,
  portalEntries,
  scriptCount,
  viewMode,
  setViewMode,
  mapHistory,
  selectedCell,
  onTestScene,
  onSave,
  dirty,
}) {
  return (
    <div className="map-editor__topbar">
      <div className="map-editor__topbar-left">
        <span className="map-editor__title">{map?.name || entryName || 'Map'}</span>
        <span className="map-editor__meta-pill">
          {cells[0]?.length || 0}×{cells.length}
        </span>
        <span className="map-editor__meta-pill">{tileset?.name || map?.tileset || 'tileset'}</span>
        {(() => {
          if (!tiles || !Object.keys(tiles).length || !cells.length) return null;
          const unknown = new Set();
          for (const row of cells) {
            for (const cell of row || []) {
              const { tileType } = extractCellTile(cell);
              if (
                tileType &&
                tileType !== 'EMPTY' &&
                !Object.prototype.hasOwnProperty.call(tiles, tileType)
              ) {
                unknown.add(tileType);
              }
            }
          }
          if (unknown.size === 0) return null;
          const list = Array.from(unknown).slice(0, 6).join(', ');
          return (
            <span
              className="map-editor__meta-pill"
              style={{ color: 'var(--color-warning)', borderColor: 'var(--color-warning)' }}
              title={`Undefined tile key(s) in tiles.json: ${list}`}
            >
              ⚠ {unknown.size} missing tile{unknown.size > 1 ? 's' : ''}
            </span>
          );
        })()}
      </div>

      <div className="map-editor__topbar-center">
        <MapModeTabs
          editorMode={editorMode}
          onSelectMode={onSelectMode}
          cells={cells}
          sprites={sprites}
          objects={objects}
          animatedTiles={animatedTiles}
          lights={lights}
          portals={portalEntries}
          scriptCount={scriptCount}
        />
      </div>

      <div className="map-editor__topbar-right">
        <div className="map-segmented" role="group" aria-label="Projection">
          {['2D', '3D'].map(mode => (
            <button
              key={mode}
              type="button"
              className={`map-segmented__btn map-segmented__btn--compact${viewMode === mode ? ' is-active' : ''}`}
              onClick={() => setViewMode(mode)}
              aria-pressed={viewMode === mode}
              title={`${mode} projection`}
            >
              {mode}
            </button>
          ))}
        </div>
        <Button
          size="sm"
          appearance="ghost"
          onClick={mapHistory.undo}
          disabled={!mapHistory.canUndo}
          title={mapHistory.undoLabel ? `Undo: ${mapHistory.undoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)'}
          aria-label="Undo"
        >
          ↶
        </Button>
        <Button
          size="sm"
          appearance="ghost"
          onClick={mapHistory.redo}
          disabled={!mapHistory.canRedo}
          title={
            mapHistory.redoLabel
              ? `Redo: ${mapHistory.redoLabel} (Ctrl+Shift+Z)`
              : 'Redo (Ctrl+Shift+Z)'
          }
          aria-label="Redo"
        >
          ↷
        </Button>
        <span className="map-editor__history-depth">
          {Math.max(0, mapHistory.index)}/{Math.max(0, historyLengthLabel(mapHistory.length))}
        </span>
        {onTestScene && (
          <>
            {selectedCell && inBounds(cells, selectedCell.x, selectedCell.y) && (
              <Button
                size="sm"
                appearance="subtle"
                onClick={() => {
                  const cellAttr = attributes?.[selectedCell.y]?.[selectedCell.x];
                  const isElevated =
                    (cellAttr?.elevationType === 'overpass' ||
                      cellAttr?.elevationType === 'bridge') &&
                    typeof cellAttr?.upperZ === 'number';
                  onTestScene({
                    x: selectedCell.x,
                    y: selectedCell.y,
                    z: isElevated
                      ? cellAttr.upperZ
                      : (heights[selectedCell.y]?.[selectedCell.x] ?? 0),
                  });
                }}
                title={`Play from selected cell (${selectedCell.x}, ${selectedCell.y})`}
              >
                <Play size={12} />
                Play ({selectedCell.x},{selectedCell.y})
              </Button>
            )}
            <Button
              size="sm"
              appearance="default"
              onClick={() => onTestScene(null)}
              title="Test this map live"
            >
              <Play size={12} />
              Test
            </Button>
          </>
        )}
        <Button size="sm" appearance="primary" onClick={onSave}>
          {dirty ? 'Save map •' : 'Save map'}
        </Button>
      </div>
    </div>
  );
}

MapTopBar.propTypes = {
  map: PropTypes.object,
  entryName: PropTypes.string,
  cells: PropTypes.array.isRequired,
  heights: PropTypes.array.isRequired,
  attributes: PropTypes.array,
  tileset: PropTypes.object,
  tiles: PropTypes.object,
  editorMode: PropTypes.string.isRequired,
  onSelectMode: PropTypes.func.isRequired,
  sprites: PropTypes.array.isRequired,
  objects: PropTypes.array.isRequired,
  animatedTiles: PropTypes.array.isRequired,
  lights: PropTypes.array.isRequired,
  portalEntries: PropTypes.array.isRequired,
  scriptCount: PropTypes.number.isRequired,
  viewMode: PropTypes.string.isRequired,
  setViewMode: PropTypes.func.isRequired,
  mapHistory: PropTypes.object.isRequired,
  selectedCell: PropTypes.object,
  onTestScene: PropTypes.func,
  onSave: PropTypes.func.isRequired,
  dirty: PropTypes.bool.isRequired,
};
