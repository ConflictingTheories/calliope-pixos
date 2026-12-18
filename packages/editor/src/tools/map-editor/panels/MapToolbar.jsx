/*
 * ---------------------------------------------------------------
 *            PixoSpritz – Editor – MapToolbar
 * ---------------------------------------------------------------
 * Tile brush tools (Select, Paint, Erase, Pick), brush height (Z),
 * and searchable atlas-thumbnail tile palette.
 */

import { useMemo, useRef, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { InputNumber, Tooltip } from '@pixospritz/ui';
import { tileLayers } from '../model/mapDocument.js';
import { drawTileThumbnail, primaryTextureForTile } from '../model/mapUi.js';
import './MapToolbar.css';

const TOOLS = [
  { id: 'select', label: 'Select', glyph: '⌖', key: 'V' },
  { id: 'paint', label: 'Paint', glyph: '✎', key: 'P' },
  { id: 'erase', label: 'Erase', glyph: '⌫', key: 'E' },
  { id: 'pick', label: 'Pick', glyph: '◎', key: 'I' },
  { id: 'fill', label: 'Fill', glyph: '▧', key: 'F' },
  { id: 'rect', label: 'Rect', glyph: '▭', key: 'R' },
  { id: 'line', label: 'Line', glyph: '╱', key: 'M' },
  { id: 'height', label: 'Height', glyph: '▲', key: 'H' },
];

const ENTITY_TOOLS = [
  { id: 'select', label: 'Select', glyph: '⌖', key: 'V' },
  { id: 'paint', label: 'Place', glyph: '✎', key: 'P' },
  { id: 'pick', label: 'Pick', glyph: '◎', key: 'I' },
  { id: 'erase', label: 'Erase', glyph: '⌫', key: 'E' },
];

const INSPECT_ONLY_TOOLS = [
  { id: 'select', label: 'Select', glyph: '⌖', key: 'V' },
  { id: 'pick', label: 'Pick', glyph: '◎', key: 'I' },
];

/**
 * One palette swatch — renders its atlas thumbnail onto a small canvas.
 * @param {{ tileName: string, layers: Array<any>, tileset: Record<string, any>, atlas: Record<string, any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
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
 * Renders the MapToolbar component.
 * @param {{ editorMode: string, currentTool: string, onSelectTool: Function, selectedTile: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element|null}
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
  onInspectTile,
  autotileEnabled = false,
  onToggleAutotile,
  preserveHeight = true,
  onTogglePreserveHeight,
  heightBrushOp = 'set',
  onHeightBrushOpChange,
  structureBrush = { dir: 'N', underpassWalkable: true },
  onStructureBrushChange,
  heightHeatmap = false,
  onToggleHeightHeatmap,
}) {
  const [filter, setFilter] = useState('');
  const isTilesMode = editorMode === 'tiles';
  const isEntityMode =
    editorMode === 'sprites' ||
    editorMode === 'objects' ||
    editorMode === 'animatedTiles' ||
    editorMode === 'lights' ||
    editorMode === 'portals';
  const showHeightControl = isTilesMode || isEntityMode;
  const activeTools = isTilesMode ? TOOLS : isEntityMode ? ENTITY_TOOLS : INSPECT_ONLY_TOOLS;
  const activeToolGroupLabel = isTilesMode ? 'Tile tools' : 'Viewport tools';
  const isStructureOp = ['overpass', 'invisible_overpass', 'bridge', 'stairs', 'ladder'].includes(
    heightBrushOp
  );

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
        <div
          className="map-segmented map-segmented--full"
          role="group"
          aria-label={activeToolGroupLabel}
        >
          {activeTools.map(tool => {
            const isActive =
              currentTool === tool.id ||
              (!isTilesMode &&
                tool.id === 'paint' &&
                !['select', 'pick', 'erase'].includes(currentTool));
            return (
              <Tooltip
                key={tool.id}
                text={`${tool.label} tool`}
                shortcut={tool.key}
                placement="bottom"
              >
                <button
                  type="button"
                  className={`map-segmented__btn${isActive ? ' is-active' : ''}`}
                  onClick={() => onSelectTool(tool.id)}
                  title={`${tool.label} tool (${tool.key})`}
                  aria-pressed={isActive}
                >
                  <span className="map-segmented__glyph" aria-hidden="true">
                    {tool.glyph}
                  </span>
                  <span>{tool.label}</span>
                  <kbd>{tool.key}</kbd>
                </button>
              </Tooltip>
            );
          })}
        </div>
      </div>

      {showHeightControl && (
        <div className="map-toolbar__field">
          <div className="map-toolbar__field-head">
            <label className="map-toolbar__label" htmlFor="map-height-input">
              {isTilesMode
                ? isStructureOp
                  ? 'Deck / Top Z'
                  : 'Brush height (Z)'
                : 'Placement elevation (Z)'}
            </label>
            {isTilesMode && onTogglePreserveHeight && (
              <label
                className="map-toolbar__inline-toggle"
                title="Keep existing cell height when painting tiles instead of overwriting with brush Z"
              >
                <input
                  type="checkbox"
                  checked={preserveHeight}
                  onChange={e => onTogglePreserveHeight(e.target.checked)}
                />
                Keep Z
              </label>
            )}
          </div>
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
          {isTilesMode && currentTool === 'height' && onHeightBrushOpChange && (
            <div className="map-structure-bar">
              <div className="map-structure-bar__group">
                <span className="map-structure-bar__label">Terrain</span>
                <div className="map-structure-bar__chips">
                  {[
                    { id: 'set', label: 'Set Z' },
                    { id: 'raise', label: '+0.5' },
                    { id: 'lower', label: '-0.5' },
                    { id: 'smooth', label: 'Smooth' },
                  ].map(op => (
                    <button
                      key={op.id}
                      type="button"
                      className={`map-chip${heightBrushOp === op.id ? ' is-active' : ''}`}
                      onClick={() => onHeightBrushOpChange(op.id)}
                    >
                      {op.label}
                    </button>
                  ))}
                  {onToggleHeightHeatmap && (
                    <label className="map-toolbar__inline-toggle map-structure-bar__tint">
                      <input
                        type="checkbox"
                        checked={heightHeatmap}
                        onChange={e => onToggleHeightHeatmap(e.target.checked)}
                      />
                      Tint
                    </label>
                  )}
                </div>
              </div>

              <div className="map-structure-bar__group">
                <span className="map-structure-bar__label">Multi-Level</span>
                <div className="map-structure-bar__chips">
                  {[
                    { id: 'overpass', label: 'Overpass' },
                    { id: 'invisible_overpass', label: 'Invis. Walkway' },
                    { id: 'bridge', label: 'Bridge' },
                    { id: 'stairs', label: 'Stairs' },
                    { id: 'ladder', label: 'Ladder' },
                    { id: 'clear_structure', label: 'Clear' },
                  ].map(op => (
                    <button
                      key={op.id}
                      type="button"
                      className={`map-chip${heightBrushOp === op.id ? ' is-active' : ''}`}
                      onClick={() => onHeightBrushOpChange(op.id)}
                      title={
                        op.id === 'invisible_overpass'
                          ? 'Paint an invisible elevated walkway without disturbing underlying water/ground tiles (ideal for 3D bridges)'
                          : undefined
                      }
                    >
                      {op.label}
                    </button>
                  ))}
                </div>
              </div>

              {isStructureOp && onStructureBrushChange && (
                <div className="map-structure-bar__options">
                  {heightBrushOp === 'stairs' || heightBrushOp === 'ladder' ? (
                    <>
                      <span className="map-structure-bar__label">Facing</span>
                      <div className="map-structure-bar__chips">
                        {['N', 'S', 'E', 'W'].map(dir => (
                          <button
                            key={dir}
                            type="button"
                            className={`map-chip${(structureBrush?.dir || 'N') === dir ? ' is-active' : ''}`}
                            onClick={() =>
                              onStructureBrushChange({ ...(structureBrush || {}), dir })
                            }
                          >
                            {dir}
                          </button>
                        ))}
                      </div>
                    </>
                  ) : (
                    <label className="map-toolbar__inline-toggle">
                      <input
                        type="checkbox"
                        checked={structureBrush?.underpassWalkable !== false}
                        onChange={e =>
                          onStructureBrushChange({
                            ...(structureBrush || {}),
                            underpassWalkable: e.target.checked,
                          })
                        }
                      />
                      {heightBrushOp === 'invisible_overpass'
                        ? 'Walkable underpass (preserves water/tiles below)'
                        : 'Walkable underpass (deck uses selected tile)'}
                    </label>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {isTilesMode && (
        <div className="map-toolbar__palette">
          <div className="map-toolbar__palette-head">
            <label className="map-toolbar__label" htmlFor="map-palette-filter">
              Tile palette
            </label>
            {onToggleAutotile && (
              <label
                className="map-toolbar__inline-toggle"
                title="Auto-pick directional edge/corner tile variants when painting"
              >
                <input
                  type="checkbox"
                  checked={autotileEnabled}
                  onChange={e => onToggleAutotile(e.target.checked)}
                />
                Autotile
              </label>
            )}
            <span className="map-toolbar__count">{Object.keys(tiles || {}).length}</span>
          </div>
          <input
            id="map-palette-filter"
            className="map-toolbar__filter"
            type="search"
            value={filter}
            onChange={e => setFilter(e.target.value)}
            placeholder="Filter tiles…"
          />
          <div className="map-palette" role="listbox" aria-label="Tiles">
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
            Click to pick a tile · Alt+Click preview to inspect any entity or cell.
          </p>
        </div>
      )}
    </div>
  );
}

TileSwatch.propTypes = {
  tileName: PropTypes.string.isRequired,
  layers: PropTypes.array,
  tileset: PropTypes.object,
  atlas: PropTypes.object,
  selected: PropTypes.bool,
  onSelect: PropTypes.func,
  onInspect: PropTypes.func,
};

MapToolbar.propTypes = {
  editorMode: PropTypes.string,
  currentTool: PropTypes.string,
  onSelectTool: PropTypes.func,
  selectedTile: PropTypes.string,
  onSelectTile: PropTypes.func,
  tileOptions: PropTypes.array,
  tiles: PropTypes.object,
  tileset: PropTypes.object,
  atlasImage: PropTypes.object,
  currentHeight: PropTypes.number,
  onHeightChange: PropTypes.func,
  onInspectTile: PropTypes.func,
  autotileEnabled: PropTypes.bool,
  onToggleAutotile: PropTypes.func,
  preserveHeight: PropTypes.bool,
  onTogglePreserveHeight: PropTypes.func,
  heightBrushOp: PropTypes.string,
  onHeightBrushOpChange: PropTypes.func,
  structureBrush: PropTypes.shape({
    dir: PropTypes.string,
    underpassWalkable: PropTypes.bool,
  }),
  onStructureBrushChange: PropTypes.func,
  heightHeatmap: PropTypes.bool,
  onToggleHeightHeatmap: PropTypes.func,
};

export default MapToolbar;
