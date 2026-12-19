import PropTypes from 'prop-types';
import { Copy } from 'lucide-react';
import { Button, Input, InputNumber, SelectPicker } from '@pixospritz/ui';
import {
  AtlasTextureThumb,
  GeometryShapeThumb,
  LAYER_FLAG_PRESETS,
} from './TileEditorPreviews.jsx';

/**
 * Editable card for a single geometry/texture/zOffset/flags layer of a tile.
 * @param {Record<string, any>} props
 * @returns {JSX.Element}
 */
export default function TileLayerCard({
  comp,
  compIdx,
  layerCount,
  geometryNames,
  geometryData,
  geometryOptions,
  textureList,
  textureOptions,
  atlasImage,
  tilesetData,
  siblingLinks,
  onOpenSibling,
  onMove,
  onDuplicate,
  onRemove,
  onUpdate,
}) {
  const geometryPath = siblingLinks?.find(l => l.id === 'geometry')?.path;
  const tilesetPath = siblingLinks?.find(l => l.id === 'tileset')?.path;
  const flagSelectValue =
    comp.flags === null || comp.flags === undefined
      ? ''
      : LAYER_FLAG_PRESETS.some(p => p.value === String(comp.flags))
        ? String(comp.flags)
        : 'custom';

  return (
    <div className="tile-editor__layer-card">
      <div className="tile-editor__layer-head">
        <span className="tile-editor__layer-title">Layer {compIdx + 1}</span>
        <div className="tile-editor__row-actions">
          <Button
            size="xs"
            appearance="ghost"
            disabled={compIdx === 0}
            onClick={() => onMove(compIdx, -1)}
            title="Move layer down"
          >
            ↑
          </Button>
          <Button
            size="xs"
            appearance="ghost"
            disabled={compIdx === layerCount - 1}
            onClick={() => onMove(compIdx, 1)}
            title="Move layer up"
          >
            ↓
          </Button>
          <Button
            size="xs"
            appearance="ghost"
            onClick={() => onDuplicate(compIdx)}
            title="Duplicate layer at Z+1"
          >
            <Copy size={12} aria-hidden="true" />
          </Button>
          <Button size="xs" appearance="primary" color="red" onClick={() => onRemove(compIdx)}>
            Remove
          </Button>
        </div>
      </div>

      <div className="tile-editor__layer-grid">
        <div>
          <div className="tile-editor__field-head">
            <label className="tile-editor__field-label">Geometry</label>
            {onOpenSibling && geometryPath && (
              <Button
                size="xs"
                appearance="ghost"
                onClick={() => onOpenSibling(geometryPath)}
                title={`Edit ${comp.geometry || 'geometry'} in Geometry 3D`}
              >
                ↗ Geometry
              </Button>
            )}
          </div>
          <div className="tile-editor__geom-row">
            <GeometryShapeThumb geometryData={geometryData} geometryName={comp.geometry} />
            <div className="ps-flex-1">
              {geometryNames.length > 0 ? (
                <SelectPicker
                  data={geometryOptions}
                  value={comp.geometry}
                  onChange={e => onUpdate(compIdx, 'geometry', e.target.value)}
                  size="sm"
                  block
                  placeholder="Select geometry..."
                  cleanable={false}
                  searchable
                />
              ) : (
                <Input
                  value={comp.geometry || ''}
                  onChange={e => onUpdate(compIdx, 'geometry', e.target.value)}
                  size="sm"
                  placeholder="FLAT_ALL"
                />
              )}
            </div>
          </div>
        </div>

        <div>
          <div className="tile-editor__field-head">
            <label className="tile-editor__field-label">Texture</label>
            {onOpenSibling && tilesetPath && (
              <Button
                size="xs"
                appearance="ghost"
                onClick={() => onOpenSibling(tilesetPath)}
                title={`Edit ${comp.texture || 'texture'} in Tileset Atlas`}
              >
                ↗ Atlas
              </Button>
            )}
          </div>
          {textureList.length > 0 ? (
            <SelectPicker
              data={textureOptions}
              value={comp.texture}
              onChange={e => onUpdate(compIdx, 'texture', e.target.value)}
              size="sm"
              block
              placeholder="Select texture..."
              searchable
            />
          ) : (
            <Input
              value={comp.texture || ''}
              onChange={e => onUpdate(compIdx, 'texture', e.target.value)}
              size="sm"
              placeholder="FLOOR"
            />
          )}
          {atlasImage && tilesetData?.textures && textureList.length > 0 && (
            <div className="tile-editor__swatch-grid">
              {textureList.map(texName => (
                <AtlasTextureThumb
                  key={texName}
                  atlasImage={atlasImage}
                  tilesetData={tilesetData}
                  textureName={texName}
                  selected={comp.texture === texName}
                  onClick={() => onUpdate(compIdx, 'texture', texName)}
                />
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="tile-editor__field-label">Z Offset</label>
          <InputNumber
            value={comp.zOffset ?? 0}
            onChange={val => onUpdate(compIdx, 'zOffset', val)}
            size="sm"
            step={0.5}
            style={{ width: '100%' }}
          />
          <div className="tile-editor__z-row">
            {[-1, -0.5, 0.5, 1].map(delta => (
              <button
                key={delta}
                type="button"
                onClick={() =>
                  onUpdate(compIdx, 'zOffset', Math.round(((comp.zOffset ?? 0) + delta) * 2) / 2)
                }
                className="tile-editor__z-btn"
              >
                {delta > 0 ? `+${delta}` : delta}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="tile-editor__field-label">Collision / Layer Flags</label>
          <div className="tile-editor__flag-row">
            <select
              aria-label="Layer collision flag preset"
              className="ps-input tile-editor__flag-select"
              value={flagSelectValue}
              onChange={e => {
                if (e.target.value === '') {
                  onUpdate(compIdx, 'flags', null);
                } else if (e.target.value !== 'custom') {
                  onUpdate(compIdx, 'flags', Number(e.target.value));
                }
              }}
            >
              {LAYER_FLAG_PRESETS.map(p => (
                <option key={p.value || 'none'} value={p.value}>
                  {p.label}
                </option>
              ))}
              {comp.flags !== null &&
                comp.flags !== undefined &&
                !LAYER_FLAG_PRESETS.some(p => p.value === String(comp.flags)) && (
                  <option value="custom">Custom ({comp.flags})</option>
                )}
            </select>
            <InputNumber
              aria-label="Flags (optional)"
              value={comp.flags ?? ''}
              onChange={val => onUpdate(compIdx, 'flags', val === '' ? null : val)}
              size="sm"
              style={{ width: '64px' }}
              placeholder="—"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

TileLayerCard.propTypes = {
  comp: PropTypes.object.isRequired,
  compIdx: PropTypes.number.isRequired,
  layerCount: PropTypes.number.isRequired,
  geometryNames: PropTypes.arrayOf(PropTypes.string).isRequired,
  geometryData: PropTypes.object,
  geometryOptions: PropTypes.array.isRequired,
  textureList: PropTypes.arrayOf(PropTypes.string).isRequired,
  textureOptions: PropTypes.array.isRequired,
  atlasImage: PropTypes.any,
  tilesetData: PropTypes.object,
  siblingLinks: PropTypes.array,
  onOpenSibling: PropTypes.func,
  onMove: PropTypes.func.isRequired,
  onDuplicate: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
  onUpdate: PropTypes.func.isRequired,
};
