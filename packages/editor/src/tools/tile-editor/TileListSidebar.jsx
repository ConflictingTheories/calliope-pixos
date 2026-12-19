import PropTypes from 'prop-types';
import { Copy, Puzzle, Redo2, Save, Sparkles, Undo2, X } from 'lucide-react';
import { Button, Input } from '@pixospritz/ui';
import { TileRowThumb, parseTileComponents } from './TileEditorPreviews.jsx';

/**
 * Left sidebar for browsing, searching, creating, renaming, duplicating,
 * deleting, and saving tiles in `TileEditor`.
 * @param {Record<string, any>} props
 * @returns {JSX.Element}
 */
export default function TileListSidebar({
  tiles,
  tileNames,
  selectedTileNames,
  searchFilter,
  onSearchFilterChange,
  newTileName,
  onNewTileNameChange,
  onAddTile,
  missingAtlasCount,
  onGenerateFromAtlas,
  renamingTile,
  renameValue,
  onStartRename,
  onRenameValueChange,
  onCommitRename,
  onCancelRename,
  onTileClick,
  onDuplicateTile,
  onDeleteTile,
  atlasImage,
  tilesetData,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSave,
}) {
  const filteredNames = tileNames.filter(
    n => !searchFilter || n.toLowerCase().includes(searchFilter.toLowerCase())
  );

  return (
    <div className="tile-editor__sidebar">
      <div className="tile-editor__sidebar-header">
        <h4 className="tile-editor__sidebar-title">
          <Puzzle size={14} aria-hidden="true" /> Tiles ({Object.keys(tiles).length})
        </h4>
        <Input
          size="xs"
          placeholder="Search tiles..."
          value={searchFilter}
          onChange={e => onSearchFilterChange(e.target.value)}
          className="tile-editor__search"
        />
        <div className="tile-editor__add-row">
          <Input
            value={newTileName}
            onChange={e => onNewTileNameChange(e.target.value)}
            placeholder="NEW_TILE"
            size="xs"
            className="ps-flex-1"
            onKeyDown={e => e.key === 'Enter' && onAddTile()}
          />
          <Button appearance="primary" size="xs" onClick={onAddTile}>
            +
          </Button>
        </div>
        {missingAtlasCount > 0 && (
          <Button
            size="xs"
            appearance="subtle"
            block
            onClick={onGenerateFromAtlas}
            className="tile-editor__gen-btn"
            title="Create default tiles for every atlas texture not yet in tiles.json"
          >
            <Sparkles size={12} aria-hidden="true" /> Generate {missingAtlasCount} from Atlas
          </Button>
        )}
      </div>

      <div className="tile-editor__list">
        {filteredNames.map(name => {
          const tileArr = tiles[name];
          const compCount = parseTileComponents(tileArr || []).length;
          const fullIndex = tileNames.indexOf(name);
          const isSelected = selectedTileNames.includes(name);

          return (
            <div
              role="button"
              tabIndex={0}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.currentTarget.click();
                }
              }}
              key={name}
              onClick={e => onTileClick(name, fullIndex, e)}
              className={`tile-editor__row${isSelected ? ' tile-editor__row--selected' : ''}`}
            >
              <div className="tile-editor__row-inner">
                {renamingTile === name ? (
                  <Input
                    value={renameValue}
                    onChange={e => onRenameValueChange(e.target.value)}
                    size="xs"
                    autoFocus
                    onBlur={() => onCommitRename(name)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') onCommitRename(name);
                      if (e.key === 'Escape') onCancelRename();
                    }}
                    onClick={e => e.stopPropagation()}
                    style={{ width: '120px' }}
                  />
                ) : (
                  <div
                    onDoubleClick={e => {
                      e.stopPropagation();
                      onStartRename(name);
                    }}
                    className="tile-editor__row-main"
                  >
                    <TileRowThumb
                      atlasImage={atlasImage}
                      tilesetData={tilesetData}
                      textureName={parseTileComponents(tileArr || [])[0]?.texture}
                    />
                    <div className="tile-editor__row-text">
                      <div className="tile-editor__row-name">{name}</div>
                      <div className="tile-editor__row-meta">
                        {compCount} layer{compCount !== 1 ? 's' : ''}
                      </div>
                    </div>
                  </div>
                )}
                <div className="tile-editor__row-actions">
                  <Button
                    size="xs"
                    onClick={e => {
                      e.stopPropagation();
                      onDuplicateTile(name);
                    }}
                    title="Duplicate"
                    aria-label={`Duplicate ${name}`}
                  >
                    <Copy size={12} aria-hidden="true" />
                  </Button>
                  <Button
                    size="xs"
                    appearance="primary"
                    color="red"
                    onClick={e => {
                      e.stopPropagation();
                      onDeleteTile(name);
                    }}
                    title="Delete"
                    aria-label={`Delete ${name}`}
                  >
                    <X size={12} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
          );
        })}

        {tileNames.length === 0 && <div className="tile-editor__list-empty">No tiles defined.</div>}
      </div>

      <div className="tile-editor__sidebar-footer">
        <div className="tile-editor__footer-undo">
          <Button
            size="xs"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="ps-flex-1"
          >
            <Undo2 size={12} aria-hidden="true" /> Undo
          </Button>
          <Button
            size="xs"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Shift+Z)"
            className="ps-flex-1"
          >
            <Redo2 size={12} aria-hidden="true" /> Redo
          </Button>
        </div>
        <Button appearance="primary" block onClick={onSave}>
          <Save size={13} aria-hidden="true" /> Save Tiles
        </Button>
      </div>
    </div>
  );
}

TileListSidebar.propTypes = {
  tiles: PropTypes.object.isRequired,
  tileNames: PropTypes.arrayOf(PropTypes.string).isRequired,
  selectedTileNames: PropTypes.arrayOf(PropTypes.string).isRequired,
  searchFilter: PropTypes.string.isRequired,
  onSearchFilterChange: PropTypes.func.isRequired,
  newTileName: PropTypes.string.isRequired,
  onNewTileNameChange: PropTypes.func.isRequired,
  onAddTile: PropTypes.func.isRequired,
  missingAtlasCount: PropTypes.number.isRequired,
  onGenerateFromAtlas: PropTypes.func.isRequired,
  renamingTile: PropTypes.string,
  renameValue: PropTypes.string.isRequired,
  onStartRename: PropTypes.func.isRequired,
  onRenameValueChange: PropTypes.func.isRequired,
  onCommitRename: PropTypes.func.isRequired,
  onCancelRename: PropTypes.func.isRequired,
  onTileClick: PropTypes.func.isRequired,
  onDuplicateTile: PropTypes.func.isRequired,
  onDeleteTile: PropTypes.func.isRequired,
  atlasImage: PropTypes.any,
  tilesetData: PropTypes.object,
  canUndo: PropTypes.bool.isRequired,
  canRedo: PropTypes.bool.isRequired,
  onUndo: PropTypes.func.isRequired,
  onRedo: PropTypes.func.isRequired,
  onSave: PropTypes.func.isRequired,
};
