/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Cell Inspector
 * ---------------------------------------------------------------
 * Contextual right-hand inspector for a selected map grid cell
 * (walkability, script event, tile zone color/effect, deploy point,
 * and multi-level structure elevation attributes).
 */

import { memo } from 'react';
import PropTypes from 'prop-types';
import { Button, InputNumber } from '@pixospritz/ui';

/**
 * Inspector panel for a single selected map cell's attributes and elevation.
 * @param {object} props
 */
function MapCellInspector({
  cells,
  heights,
  attributes,
  setAttributes,
  selectedCell,
  setSelectedCell,
  pushHistory,
  renderScriptConnector,
}) {
  const cellAttr = attributes[selectedCell.y]?.[selectedCell.x] || {};
  const updateCell = updater => {
    const next = attributes.map((row, j) =>
      row.map((attr, i) => (j === selectedCell.y && i === selectedCell.x ? updater(attr) : attr))
    );
    setAttributes(next);
    pushHistory(cells, heights, next);
  };

  return (
    <div className="map-editor__panel">
      <div className="map-editor__panel-header">
        <span>
          Cell ({selectedCell.x}, {selectedCell.y})
        </span>
        <div className="ps-row-tight">
          <Button
            size="sm"
            appearance="ghost"
            onClick={() => updateCell(() => ({}))}
            title="Reset all attributes on this cell"
          >
            Clear attributes
          </Button>
          <Button size="sm" appearance="ghost" onClick={() => setSelectedCell(null)}>
            Close
          </Button>
        </div>
      </div>
      <div className="map-editor__panel-body">
        <div className="map-editor__hint">
          Tile: <strong>{cells[selectedCell.y]?.[selectedCell.x] || 'EMPTY'}</strong> · Z:{' '}
          <strong>{heights[selectedCell.y]?.[selectedCell.x] || 0}</strong>
        </div>
        <label className="map-editor__toggle">
          <input
            type="checkbox"
            checked={!!cellAttr.walkable}
            onChange={e => updateCell(attr => ({ ...attr, walkable: e.target.checked }))}
          />
          Walkable
        </label>
        {renderScriptConnector(
          'Event / Script',
          cellAttr.event || '',
          val => updateCell(attr => ({ ...attr, event: val })),
          'e.g. door_open'
        )}
        <div className="map-editor__field">
          <label className="map-editor__label" htmlFor="cell-geo-color">
            Tile Zone Color
          </label>
          <select
            id="cell-geo-color"
            className="ps-input"
            value={cellAttr.geoColor || 'none'}
            onChange={e => {
              const val = e.target.value;
              updateCell(attr => ({ ...attr, geoColor: val === 'none' ? null : val }));
            }}
          >
            <option value="none">None</option>
            <option value="red">Red</option>
            <option value="blue">Blue</option>
            <option value="green">Green</option>
            <option value="yellow">Yellow</option>
            <option value="purple">Purple</option>
            <option value="aqua">Aqua</option>
            <option value="null">Clear</option>
          </select>
        </div>
        <div className="map-editor__field">
          <label className="map-editor__label" htmlFor="cell-geo-symbol">
            Tile Effect Tag
          </label>
          <input
            id="cell-geo-symbol"
            type="text"
            list="cell-tile-effect-presets"
            className="ps-input"
            placeholder="e.g. atk_up_50, regen, hazard, no_entry, null"
            value={cellAttr.geoSymbol || ''}
            onChange={e => {
              const val = e.target.value.trim();
              updateCell(attr => ({ ...attr, geoSymbol: val && val !== 'none' ? val : null }));
            }}
          />
          <datalist id="cell-tile-effect-presets">
            <option value="atk_up_50" />
            <option value="def_up_50" />
            <option value="regen" />
            <option value="hazard" />
            <option value="no_entry" />
            <option value="null" />
          </datalist>
        </div>
        <label className="map-editor__toggle">
          <input
            type="checkbox"
            checked={!!cellAttr.basePanel}
            onChange={e => updateCell(attr => ({ ...attr, basePanel: e.target.checked }))}
          />
          Spawn / Deploy Point
        </label>

        <div className="map-editor__divider">
          <div className="map-editor__section-title">
            <span>Multi-Level Structure</span>
          </div>
          <div className="map-editor__field ps-mt-sm">
            <label className="map-editor__label" htmlFor="cell-elevation-type">
              Surface / Elevation Type
            </label>
            <select
              id="cell-elevation-type"
              className="ps-input"
              value={cellAttr.elevationType || 'ground'}
              onChange={e => {
                const elevationType = e.target.value;
                const baseZ = heights[selectedCell.y]?.[selectedCell.x] ?? 0;
                const patchAttr =
                  elevationType === 'ground'
                    ? {
                        elevationType: undefined,
                        upperZ: undefined,
                        upperTile: undefined,
                        stairsDir: undefined,
                        underpassWalkable: undefined,
                      }
                    : elevationType === 'overpass' || elevationType === 'bridge'
                      ? {
                          elevationType,
                          upperZ: cellAttr.upperZ ?? baseZ + 1.5,
                          underpassWalkable: cellAttr.underpassWalkable !== false,
                        }
                      : elevationType === 'stairs'
                        ? { elevationType, stairsDir: cellAttr.stairsDir || 'N' }
                        : { elevationType, upperZ: cellAttr.upperZ ?? baseZ + 2 };
                updateCell(attr => ({ ...attr, ...patchAttr }));
              }}
            >
              <option value="ground">Ground (Single Level)</option>
              <option value="stairs">Stairs (Smooth Ascent)</option>
              <option value="ladder">Ladder (Vertical Climb)</option>
              <option value="overpass">Overpass / Elevated Walkway</option>
              <option value="bridge">Bridge (Walk Over &amp; Under)</option>
            </select>
          </div>

          {cellAttr.elevationType === 'stairs' && (
            <div className="map-editor__field ps-mt-sm">
              <label className="map-editor__label" htmlFor="cell-stairs-dir">
                Stairs Ascent Direction
              </label>
              <select
                id="cell-stairs-dir"
                className="ps-input"
                value={cellAttr.stairsDir || 'N'}
                onChange={e => updateCell(attr => ({ ...attr, stairsDir: e.target.value }))}
              >
                <option value="N">North (Up)</option>
                <option value="S">South (Down)</option>
                <option value="E">East (Right)</option>
                <option value="W">West (Left)</option>
              </select>
            </div>
          )}

          {(cellAttr.elevationType === 'overpass' ||
            cellAttr.elevationType === 'bridge' ||
            cellAttr.elevationType === 'ladder') && (
            <div className="map-editor__field ps-mt-sm">
              <label className="map-editor__label">Upper Deck / Top Z</label>
              <InputNumber
                step={0.5}
                value={cellAttr.upperZ ?? (heights[selectedCell.y]?.[selectedCell.x] ?? 0) + 1.5}
                onChange={v => updateCell(attr => ({ ...attr, upperZ: Number(v) || 0 }))}
                aria-label="Upper deck elevation Z"
              />
            </div>
          )}

          {(cellAttr.elevationType === 'overpass' || cellAttr.elevationType === 'bridge') && (
            <>
              <label className="map-editor__toggle ps-mt-sm">
                <input
                  type="checkbox"
                  checked={Boolean(cellAttr.invisible)}
                  onChange={e => updateCell(attr => ({ ...attr, invisible: e.target.checked }))}
                />
                Invisible Walkway (No Deck Mesh — for 3D Bridges)
              </label>
              <label className="map-editor__toggle ps-mt-sm">
                <input
                  type="checkbox"
                  checked={cellAttr.underpassWalkable !== false}
                  onChange={e =>
                    updateCell(attr => ({ ...attr, underpassWalkable: e.target.checked }))
                  }
                />
                Underpass Walkable (Pass Underneath)
              </label>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

MapCellInspector.propTypes = {
  cells: PropTypes.array.isRequired,
  heights: PropTypes.array.isRequired,
  attributes: PropTypes.array.isRequired,
  setAttributes: PropTypes.func.isRequired,
  selectedCell: PropTypes.shape({
    x: PropTypes.number.isRequired,
    y: PropTypes.number.isRequired,
  }).isRequired,
  setSelectedCell: PropTypes.func.isRequired,
  pushHistory: PropTypes.func.isRequired,
  renderScriptConnector: PropTypes.func.isRequired,
};

export const MemoMapCellInspector = memo(MapCellInspector);
MemoMapCellInspector.displayName = 'MapCellInspector';

export default MemoMapCellInspector;
