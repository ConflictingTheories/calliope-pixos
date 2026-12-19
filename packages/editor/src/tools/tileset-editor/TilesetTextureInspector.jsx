import PropTypes from 'prop-types';
import { Button, Input, ShellInspectorPortal, Tabs } from '@pixospritz/ui';
import { TileUvMaterialPanel } from './TileUvMaterialPanel.jsx';
import { TilesetAnimationPanel } from './TilesetAnimationPanel.jsx';
import { TilesetLightingVfxPanel } from './TilesetLightingVfxPanel.jsx';
import { Tile3DPreview } from './TilesetPreviews.jsx';
import { EMITTER_PRESETS, TERRAIN_FLAGS, tileLayersLabel } from './tilesetModel.js';

export function TilesetTextureInspector({
  data,
  isMultiSelect,
  selectedTexture,
  selectedTextures,
  setSelectedTextures,
  textureNames,
  inspectorTab,
  setInspectorTab,
  inspectorTabItems,
  renameDraft,
  setRenameDraft,
  commitRename,
  duplicateTexture,
  removeTexture,
  setTextureCoordinate,
  setAtlasMode,
  bulkSetFlag,
  bulkSetEmissive,
  bulkSetEmitter,
  tilesUsingTexture,
  activeTileName,
  activeTileDef,
  tileLayerNames,
  activeLayer,
  layerSelection,
  setLayerSelection,
  matchingLayerIndex,
  previewTileName,
  localTiles,
  setLocalTiles,
  setTileSelection,
  onCreateTileForTexture,
  commitData,
  imageRef,
  tileSize,
  geometry,
  onOpenSibling,
  siblingLinks,
  cols,
  rows,
  coordinate,
  textures,
}) {
  return (
    <ShellInspectorPortal title="Tile Inspector">
      {isMultiSelect ? (
        <aside className="ps-tileset-editor__sheet-inspector" aria-label="Bulk tile inspector">
          <div className="ps-row-between">
            <strong>{selectedTextures.length} textures selected</strong>
            <Button
              size="small"
              variant="ghost"
              onClick={() => setSelectedTextures(selectedTexture ? [selectedTexture] : [])}
            >
              Clear multi
            </Button>
          </div>
          <p className="ps-tileset-editor__hint ps-tileset-editor__multi-summary">
            {selectedTextures.slice(0, 8).join(', ')}
            {selectedTextures.length > 8 ? ` +${selectedTextures.length - 8} more` : ''}
          </p>

          <div className="ps-tileset-editor__inspector-stack">
            <div>
              <div className="ps-tileset-editor__subheading">Bulk Terrain Flags</div>
              <div className="ps-row-wrap-sm">
                {TERRAIN_FLAGS.map(flag => {
                  const allOn = selectedTextures.every(n => data.tileMetadata?.[n]?.flags?.[flag]);
                  return (
                    <label key={flag} className="ps-tileset-editor__flag-label">
                      <input
                        type="checkbox"
                        checked={allOn}
                        onChange={e => bulkSetFlag(flag, e.target.checked)}
                      />
                      {flag}
                    </label>
                  );
                })}
              </div>
            </div>

            <label className="ps-row-sm">
              <input
                type="checkbox"
                checked={selectedTextures.every(n => Boolean(data.emissive?.[n]))}
                onChange={e => bulkSetEmissive(e.target.checked)}
              />
              <span>Bulk Self-Illuminated (Emissive)</span>
            </label>

            <label className="ps-flex-col-xs">
              <span>Bulk Particle Emitter</span>
              <select
                className="ps-input"
                defaultValue=""
                onChange={e => bulkSetEmitter(e.target.value)}
              >
                <option value="">(None / Clear emitter)</option>
                {EMITTER_PRESETS.map(p => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </aside>
      ) : selectedTexture ? (
        <aside
          className="ps-tileset-editor__sheet-inspector"
          aria-label="Selected texture inspector"
        >
          <Tile3DPreview
            image={imageRef.current}
            tileset={data}
            geometry={geometry}
            tileDef={activeTileDef}
            layer={activeLayer}
            size={156}
          />
          <div className="ps-tileset-editor__3d-meta">
            {activeTileDef ? (
              <>
                <div className="ps-tileset-editor__tile-row">
                  {tilesUsingTexture.length > 1 ? (
                    <select
                      className="ps-tileset-editor__select ps-flex-1"
                      value={previewTileName || ''}
                      aria-label="Tile to preview"
                      onChange={event => setTileSelection(event.target.value)}
                    >
                      {tilesUsingTexture.map(name => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <strong className="ps-flex-1">{activeTileName}</strong>
                  )}
                  {onOpenSibling && siblingLinks?.find(l => l.id === 'tiles')?.path && (
                    <Button
                      size="small"
                      variant="ghost"
                      onClick={() => onOpenSibling(siblingLinks.find(l => l.id === 'tiles').path)}
                      title={`Edit ${activeTileName} in Tiles editor`}
                    >
                      ↗ Tile
                    </Button>
                  )}
                </div>
                <span className="ps-tileset-editor__hint">{tileLayersLabel(activeTileDef)}</span>
              </>
            ) : (
              <div className="ps-tileset-editor__tile-empty">
                <span className="ps-tileset-editor__hint">
                  {localTiles
                    ? 'No tile uses this texture yet.'
                    : 'Load tiles.json for 3D preview.'}
                </span>
                {localTiles && onCreateTileForTexture && selectedTexture && (
                  <Button
                    size="small"
                    variant="primary"
                    onClick={async () => {
                      const defaultGeom =
                        Object.keys(geometry || {}).find(g => /flat/i.test(g)) ||
                        Object.keys(geometry || {})[0] ||
                        'FLAT_ALL';
                      const updated = await onCreateTileForTexture(selectedTexture, defaultGeom);
                      if (updated) setLocalTiles(updated);
                    }}
                  >
                    + Create Tile in tiles.json
                  </Button>
                )}
              </div>
            )}
          </div>

          <Tabs
            items={inspectorTabItems}
            activeKey={inspectorTab}
            onChange={setInspectorTab}
            ariaLabel="Inspector sections"
          />

          {inspectorTab === 'mapping' && (
            <div className="ps-tileset-editor__inspector-stack--compact">
              <div className="ps-tileset-editor__coordinate-fields">
                <label className="ps-tileset-editor__field-full">
                  <span>Name</span>
                  <div className="ps-row-tight">
                    <Input
                      value={renameDraft}
                      onChange={e => setRenameDraft(e.target.value)}
                      onBlur={() => commitRename(selectedTexture, renameDraft)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitRename(selectedTexture, renameDraft);
                        } else if (e.key === 'Escape') {
                          setRenameDraft(selectedTexture);
                        }
                      }}
                      aria-label="Texture name"
                    />
                    <Button
                      size="small"
                      variant="secondary"
                      disabled={!renameDraft.trim() || renameDraft.trim() === selectedTexture}
                      onClick={() => commitRename(selectedTexture, renameDraft)}
                    >
                      Rename
                    </Button>
                  </div>
                </label>
                <label>
                  <span>Col</span>
                  <input
                    type="number"
                    className="ps-input"
                    min={0}
                    max={cols - 1}
                    value={coordinate[0]}
                    onChange={e => setTextureCoordinate(selectedTexture, 0, e.target.value)}
                  />
                </label>
                <label>
                  <span>Row</span>
                  <input
                    type="number"
                    className="ps-input"
                    min={0}
                    max={rows - 1}
                    value={coordinate[1]}
                    onChange={e => setTextureCoordinate(selectedTexture, 1, e.target.value)}
                  />
                </label>
              </div>

              {activeTileDef && tileLayerNames.length > 1 && (
                <label className="ps-tileset-editor__field-col">
                  <span>3D Preview Layer</span>
                  <select
                    className="ps-tileset-editor__select"
                    value={layerSelection}
                    aria-label="Geometry layer to preview"
                    onChange={event => setLayerSelection(event.target.value)}
                  >
                    <option value="">Whole tile (all layers)</option>
                    {tileLayerNames.map((name, index) => (
                      <option key={`${name}-${index}`} value={index}>
                        {index + 1}. {name}
                        {index === matchingLayerIndex ? ' — this texture' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="ps-row-gap-sm">
                <Button
                  size="small"
                  variant="secondary"
                  className="ps-flex-1"
                  onClick={() => setAtlasMode('assign')}
                >
                  Pick Cell
                </Button>
                <Button
                  size="small"
                  variant="secondary"
                  className="ps-flex-1"
                  onClick={() => duplicateTexture(selectedTexture)}
                >
                  Duplicate
                </Button>
              </div>
              <Button size="small" variant="danger" onClick={() => removeTexture(selectedTexture)}>
                Remove mapping
              </Button>
            </div>
          )}

          {inspectorTab === 'faces' && (
            <div className="ps-tileset-editor__inspector-stack ps-tileset-editor__inspector-stack--mt">
              <label className="ps-tileset-editor__field-col">
                <span>Cliff / Side Texture</span>
                <select
                  className="ps-input"
                  value={data.sideTextures?.[selectedTexture] || ''}
                  onChange={e => {
                    const val = e.target.value;
                    commitData(cur => {
                      const sideTextures = { ...(cur.sideTextures || {}) };
                      if (val) sideTextures[selectedTexture] = val;
                      else delete sideTextures[selectedTexture];
                      return { ...cur, sideTextures };
                    });
                  }}
                >
                  <option value="">Same as top texture</option>
                  {textureNames.map(t => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>

              <div className="ps-flex-col-xs">
                <span>Collision &amp; Terrain Flags</span>
                <div className="ps-tileset-editor__flag-grid">
                  {TERRAIN_FLAGS.map(flag => {
                    const flags = data.tileMetadata?.[selectedTexture]?.flags || {};
                    return (
                      <label key={flag} className="ps-tileset-editor__flag-label">
                        <input
                          type="checkbox"
                          checked={Boolean(flags[flag])}
                          onChange={e => {
                            const checked = e.target.checked;
                            commitData(cur => {
                              const tileMetadata = { ...(cur.tileMetadata || {}) };
                              const entry = { ...(tileMetadata[selectedTexture] || {}) };
                              entry.flags = { ...(entry.flags || {}), [flag]: checked };
                              tileMetadata[selectedTexture] = entry;
                              return { ...cur, tileMetadata };
                            });
                          }}
                        />
                        {flag}
                      </label>
                    );
                  })}
                </div>
              </div>

              <TileUvMaterialPanel
                image={imageRef.current}
                tileSize={tileSize}
                cellPos={textures[selectedTexture]}
                cols={cols}
                rows={rows}
                metadata={data.tileMetadata?.[selectedTexture]}
                onChangeMetadata={nextMeta =>
                  commitData(cur => ({
                    ...cur,
                    tileMetadata: {
                      ...(cur.tileMetadata || {}),
                      [selectedTexture]: nextMeta,
                    },
                  }))
                }
              />
            </div>
          )}

          {inspectorTab === 'lighting' && (
            <TilesetLightingVfxPanel
              selectedTexture={selectedTexture}
              data={data}
              emitterPresets={EMITTER_PRESETS}
              commitData={commitData}
            />
          )}

          {inspectorTab === 'animation' && (
            <TilesetAnimationPanel
              selectedTexture={selectedTexture}
              animation={data.animations?.[selectedTexture] || null}
              textures={textures}
              textureNames={textureNames}
              image={imageRef.current}
              tileSize={tileSize}
              cols={cols}
              rows={rows}
              onToggleAnimation={(checked, texName) =>
                commitData(cur => {
                  const animations = { ...(cur.animations || {}) };
                  if (checked) {
                    animations[texName] = { frames: [texName], fps: 4, scroll: [0, 0] };
                  } else {
                    delete animations[texName];
                  }
                  return { ...cur, animations };
                })
              }
              onChangeAnimation={nextAnim =>
                commitData(cur => ({
                  ...cur,
                  animations: {
                    ...(cur.animations || {}),
                    [selectedTexture]: nextAnim,
                  },
                }))
              }
            />
          )}
        </aside>
      ) : (
        <aside className="ps-tileset-editor__sheet-inspector">
          <p className="ps-tileset-editor__empty">
            Select a cell on the atlas or pick a texture from the list to inspect it.
          </p>
        </aside>
      )}
    </ShellInspectorPortal>
  );
}

TilesetTextureInspector.propTypes = {
  data: PropTypes.object.isRequired,
  isMultiSelect: PropTypes.bool.isRequired,
  selectedTexture: PropTypes.string,
  selectedTextures: PropTypes.array.isRequired,
  setSelectedTextures: PropTypes.func.isRequired,
  textureNames: PropTypes.array.isRequired,
  inspectorTab: PropTypes.string.isRequired,
  setInspectorTab: PropTypes.func.isRequired,
  inspectorTabItems: PropTypes.array.isRequired,
  renameDraft: PropTypes.string.isRequired,
  setRenameDraft: PropTypes.func.isRequired,
  commitRename: PropTypes.func.isRequired,
  duplicateTexture: PropTypes.func.isRequired,
  removeTexture: PropTypes.func.isRequired,
  setTextureCoordinate: PropTypes.func.isRequired,
  setAtlasMode: PropTypes.func.isRequired,
  bulkSetFlag: PropTypes.func.isRequired,
  bulkSetEmissive: PropTypes.func.isRequired,
  bulkSetEmitter: PropTypes.func.isRequired,
  tilesUsingTexture: PropTypes.array.isRequired,
  activeTileName: PropTypes.string,
  activeTileDef: PropTypes.object,
  tileLayerNames: PropTypes.array.isRequired,
  activeLayer: PropTypes.object,
  layerSelection: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  setLayerSelection: PropTypes.func.isRequired,
  matchingLayerIndex: PropTypes.number.isRequired,
  previewTileName: PropTypes.string,
  localTiles: PropTypes.object,
  setLocalTiles: PropTypes.func.isRequired,
  setTileSelection: PropTypes.func.isRequired,
  onCreateTileForTexture: PropTypes.func,
  commitData: PropTypes.func.isRequired,
  imageRef: PropTypes.object.isRequired,
  tileSize: PropTypes.oneOfType([PropTypes.number, PropTypes.arrayOf(PropTypes.number)]).isRequired,
  geometry: PropTypes.object,
  onOpenSibling: PropTypes.func,
  siblingLinks: PropTypes.array,
  cols: PropTypes.number.isRequired,
  rows: PropTypes.number.isRequired,
  coordinate: PropTypes.array,
  textures: PropTypes.object.isRequired,
};
