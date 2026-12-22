/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Top Action & Mode Bar
 * ---------------------------------------------------------------
 * Slim contextual bar: map metadata, missing-tile warnings, mode tabs,
 * and contextual Play-from-cell trigger. (Undo/Redo, Save, generic Test,
 * and 2D/3D projection live once in EditorShell and the viewport toolbar.)
 */
import { Play } from 'lucide-react';
import { Button } from '@pixospritz/ui';
import { MapModeTabs } from './MapModeTabs.jsx';
import { inBounds, extractCellTile } from '../model/mapDocument.js';

/**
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
  selectedCell,
  onTestScene,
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
          emitters={Array.isArray(map?.emitters) ? map.emitters : []}
          portals={portalEntries}
          scriptCount={scriptCount}
        />
      </div>

      {onTestScene && selectedCell && inBounds(cells, selectedCell.x, selectedCell.y) && (
        <div className="map-editor__topbar-right">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              const cellAttr = attributes?.[selectedCell.y]?.[selectedCell.x];
              const isElevated =
                (cellAttr?.elevationType === 'overpass' || cellAttr?.elevationType === 'bridge') &&
                typeof cellAttr?.upperZ === 'number';
              onTestScene({
                x: selectedCell.x,
                y: selectedCell.y,
                z: isElevated ? cellAttr.upperZ : (heights[selectedCell.y]?.[selectedCell.x] ?? 0),
              });
            }}
            title={`Play from selected cell (${selectedCell.x}, ${selectedCell.y})`}
          >
            <Play size={12} aria-hidden="true" />
            Play ({selectedCell.x},{selectedCell.y})
          </Button>
        </div>
      )}
    </div>
  );
}
