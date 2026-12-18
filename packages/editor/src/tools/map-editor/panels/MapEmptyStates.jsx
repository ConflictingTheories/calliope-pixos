import PropTypes from 'prop-types';
import { Button } from '@pixospritz/ui';

/**
 * Renders the empty-grid fallback card when a map document has no cells.
 * @param {{ rootRef: Object, newMapWidth: number, newMapHeight: number, onCreateDefaultGrid: Function }} props
 * @returns {JSX.Element}
 */
export function MapNoGridState({ rootRef, newMapWidth, newMapHeight, onCreateDefaultGrid }) {
  return (
    <div className="map-editor__empty" ref={rootRef}>
      <div className="map-editor__empty-card">
        <h3>No map data</h3>
        This document has no tile grid. Open <code>maps/&lt;id&gt;/map.json</code> alongside its{' '}
        <code>cells.json</code> sidecar, or create a blank grid now.
        <div style={{ marginTop: 12 }}>
          <Button size="sm" appearance="primary" onClick={onCreateDefaultGrid}>
            Create {newMapWidth || 10}×{newMapHeight || 10} grid
          </Button>
        </div>
      </div>
    </div>
  );
}

MapNoGridState.propTypes = {
  rootRef: PropTypes.object,
  newMapWidth: PropTypes.number,
  newMapHeight: PropTypes.number,
  onCreateDefaultGrid: PropTypes.func.isRequired,
};

/**
 * Renders the missing-tileset fallback card when tiles cannot be resolved.
 * @param {{ rootRef: Object, map: Record<string, any>, cells: Array<Array<any>>, onOpenAsset: Function }} props
 * @returns {JSX.Element}
 */
export function MapMissingTilesetState({ rootRef, map, cells, onOpenAsset }) {
  const tilesetPath = map?.tileset ? `tilesets/${map.tileset}/tileset.json` : null;
  return (
    <div className="map-editor__empty" ref={rootRef}>
      <div className="map-editor__empty-card">
        <h3>Tileset not loaded</h3>
        The map references tileset <code>{map?.tileset || 'unknown'}</code>, but its tiles or
        geometry could not be found. Check that{' '}
        {<code>tilesets/{map?.tileset || '<name>'}/tileset.json</code>} exists and references a
        valid <code>src</code> atlas.
        <p className="map-editor__hint">
          Grid is {cells[0]?.length || 0}×{cells.length} cells.
        </p>
        {onOpenAsset && tilesetPath && (
          <div style={{ marginTop: 12 }}>
            <Button size="sm" appearance="primary" onClick={() => onOpenAsset(tilesetPath)}>
              Open {tilesetPath}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

MapMissingTilesetState.propTypes = {
  rootRef: PropTypes.object,
  map: PropTypes.object,
  cells: PropTypes.array.isRequired,
  onOpenAsset: PropTypes.func,
};
