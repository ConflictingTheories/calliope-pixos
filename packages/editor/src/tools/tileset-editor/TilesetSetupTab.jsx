import PropTypes from 'prop-types';
import { Button, Input } from '@pixospritz/ui';
import { TilesetImportSection } from './TilesetImportSection.jsx';

export function TilesetSetupTab({
  data,
  images,
  patch,
  commitData,
  setTab,
  tileSize,
  naturalSize,
  sheetW,
  sheetH,
  imageAsset,
  cols,
  rows,
  textures,
}) {
  return (
    <section className="ps-tileset-editor__setup" aria-label="Tileset setup">
      <div className="ps-tileset-editor__setup-group">
        <h3>Identity &amp; Inheritance</h3>
        <div className="ps-tileset-editor__setup-grid">
          <label>
            <span>Name</span>
            <Input
              value={data.name || ''}
              onChange={e => patch({ name: e.target.value })}
              placeholder="tileset"
            />
          </label>
          <label>
            <span>Extends (parent tileset)</span>
            <Input
              value={data.extends || ''}
              onChange={e => {
                const val = e.target.value.trim();
                commitData(cur => {
                  const next = { ...cur };
                  if (val) next.extends = val;
                  else delete next.extends;
                  return next;
                });
              }}
              placeholder="e.g. common"
              aria-label="Parent tileset to extend"
            />
          </label>
          <label>
            <span>Sheet Background Color (bgColor)</span>
            <div className="ps-row-sm">
              <input
                type="color"
                aria-label="Tileset background color"
                value={(() => {
                  const c = Array.isArray(data.bgColor) ? data.bgColor : [0, 0, 0];
                  const norm = c.map(v => (v <= 1 ? Math.round(v * 255) : Math.round(v)));
                  return `#${norm.map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')}`;
                })()}
                onChange={e => {
                  const hex = e.target.value.replace('#', '');
                  patch({
                    bgColor: [
                      parseInt(hex.slice(0, 2), 16),
                      parseInt(hex.slice(2, 4), 16),
                      parseInt(hex.slice(4, 6), 16),
                    ],
                  });
                }}
              />
              {Array.isArray(data.bgColor) && (
                <Button
                  size="small"
                  variant="ghost"
                  onClick={() =>
                    commitData(cur => {
                      const next = { ...cur };
                      delete next.bgColor;
                      return next;
                    })
                  }
                >
                  Clear
                </Button>
              )}
            </div>
          </label>
        </div>
      </div>

      <div className="ps-tileset-editor__setup-group">
        <h3>Atlas source</h3>
        <label>
          <span>Atlas image path</span>
          <Input
            value={data.src || ''}
            onChange={e => patch({ src: e.target.value })}
            placeholder="tilesets/x.png"
          />
        </label>
        {images.length > 0 && (
          <label>
            <span>Pick image from package</span>
            <select
              className="ps-tileset-editor__select"
              value={imageAsset?.path || ''}
              onChange={event => {
                const asset = images.find(a => a.path === event.target.value);
                if (asset) patch({ src: asset.path });
              }}
            >
              <option value="">— choose an image —</option>
              {images.map(asset => (
                <option key={asset.path} value={asset.path}>
                  {asset.path}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className={`ps-tileset-editor__notice${imageAsset ? ' is-ok' : ''}`} role="status">
          {imageAsset ? (
            <>
              ✓ Loaded <code>{imageAsset.path || data.src}</code>
              {naturalSize ? ` — ${naturalSize[0]}×${naturalSize[1]}px` : ''}
            </>
          ) : (
            <>
              Atlas not found. The grid works without it, but swatches and the sheet preview need a
              valid image.
            </>
          )}
        </div>
      </div>

      <div className="ps-tileset-editor__setup-group">
        <h3>Cell metrics</h3>
        <div className="ps-tileset-editor__setup-grid">
          <label>
            <span>Tile size (px)</span>
            <input
              type="number"
              className="ps-input"
              min={1}
              value={tileSize}
              onChange={e =>
                patch({ tileSize: Math.max(1, Math.trunc(Number(e.target.value) || 1)) })
              }
              aria-label="Tile size in pixels"
            />
          </label>
          <label>
            <span>Sheet width (px)</span>
            <input
              type="number"
              className="ps-input"
              min={1}
              value={sheetW}
              onChange={e =>
                patch({ sheetSize: [Math.max(1, Number(e.target.value) || 1), sheetH] })
              }
              aria-label="Sheet width in pixels"
            />
          </label>
          <label>
            <span>Sheet height (px)</span>
            <input
              type="number"
              className="ps-input"
              min={1}
              value={sheetH}
              onChange={e =>
                patch({ sheetSize: [sheetW, Math.max(1, Number(e.target.value) || 1)] })
              }
              aria-label="Sheet height in pixels"
            />
          </label>
          <label>
            <span>Sheet Offset X (px)</span>
            <input
              type="number"
              className="ps-input"
              min={0}
              value={data.sheetOffsetX ?? 0}
              onChange={e => {
                const val = Math.max(0, Math.trunc(Number(e.target.value) || 0));
                commitData(cur => {
                  const next = { ...cur };
                  if (val > 0) next.sheetOffsetX = val;
                  else delete next.sheetOffsetX;
                  return next;
                });
              }}
              aria-label="Sheet offset X in pixels"
            />
          </label>
          <label>
            <span>Sheet Offset Y (px)</span>
            <input
              type="number"
              className="ps-input"
              min={0}
              value={data.sheetOffsetY ?? 0}
              onChange={e => {
                const val = Math.max(0, Math.trunc(Number(e.target.value) || 0));
                commitData(cur => {
                  const next = { ...cur };
                  if (val > 0) next.sheetOffsetY = val;
                  else delete next.sheetOffsetY;
                  return next;
                });
              }}
              aria-label="Sheet offset Y in pixels"
            />
          </label>
        </div>
        <p className="ps-tileset-editor__hint">
          {cols} columns × {rows} rows. Sheet size defaults to the image&apos;s natural pixels —
          override only when the atlas is padded.
        </p>
        {naturalSize && (naturalSize[0] !== sheetW || naturalSize[1] !== sheetH) && (
          <Button
            size="small"
            variant="ghost"
            onClick={() => patch({ sheetSize: [naturalSize[0], naturalSize[1]] })}
          >
            Match image ({naturalSize[0]}×{naturalSize[1]})
          </Button>
        )}
      </div>

      <TilesetImportSection
        sheetW={sheetW}
        sheetH={sheetH}
        tileSize={tileSize}
        cols={cols}
        rows={rows}
        textures={textures}
        onApplyAutoSlice={nextTextures => patch({ textures: nextTextures })}
        onApplyImport={imported => {
          commitData(cur => ({
            ...cur,
            ...(imported.name ? { name: imported.name } : {}),
            ...(imported.tileSize ? { tileSize: imported.tileSize } : {}),
            ...(imported.sheetSize ? { sheetSize: imported.sheetSize } : {}),
            textures: { ...(cur.textures || {}), ...imported.textures },
            ...(imported.tileMetadata
              ? {
                  tileMetadata: { ...(cur.tileMetadata || {}), ...imported.tileMetadata },
                }
              : {}),
            ...(imported.animations
              ? { animations: { ...(cur.animations || {}), ...imported.animations } }
              : {}),
          }));
          setTab('atlas');
        }}
      />
    </section>
  );
}

TilesetSetupTab.propTypes = {
  data: PropTypes.object.isRequired,
  images: PropTypes.array.isRequired,
  patch: PropTypes.func.isRequired,
  commitData: PropTypes.func.isRequired,
  setTab: PropTypes.func.isRequired,
  tileSize: PropTypes.number.isRequired,
  naturalSize: PropTypes.arrayOf(PropTypes.number),
  sheetW: PropTypes.number.isRequired,
  sheetH: PropTypes.number.isRequired,
  imageAsset: PropTypes.object,
  cols: PropTypes.number.isRequired,
  rows: PropTypes.number.isRequired,
  textures: PropTypes.object.isRequired,
};
