/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Ground Decals Section
 * ---------------------------------------------------------------
 * Declarative authoring UI for map.decals[] (projected puddles,
 * scorch marks, runes, cracks, rings, and circles).
 */

import PropTypes from 'prop-types';
import { Button, Input, InputNumber } from '@pixospritz/ui';
import { DECAL_SHAPES, hexToRgb, normalizeDecal, rgbToHex } from '../model/mapDocument.js';

/**
 * Renders the declarative ground decals section for a map.
 * @param {Object} props
 * @returns {JSX.Element}
 */
export function MapDecalsSection({ map, setMap, cells, heights, selectedCell, setDirty }) {
  const decals = Array.isArray(map?.decals) ? map.decals : [];

  const updateDecal = (idx, patch) => {
    const next = decals.map((it, i) => (i === idx ? { ...it, ...patch } : it));
    setMap(prev => ({ ...(prev || {}), decals: next }));
    setDirty(true);
  };

  const addDecal = () => {
    const cx = selectedCell?.x ?? Math.floor((cells[0]?.length || 10) / 2);
    const cy = selectedCell?.y ?? Math.floor((cells.length || 10) / 2);
    const cz = heights[cy]?.[cx] ?? 0;
    const nextDecal = normalizeDecal(
      {
        id: `decal_${Date.now().toString(36)}`,
        shape: 'rune',
        pos: [cx, cy, cz],
        size: 1.5,
        rotation: 0,
        color: [0.45, 0.8, 1.0],
        opacity: 0.85,
        wetness: 0,
        unlit: false,
        ttl: 0,
      },
      decals.length
    );
    setMap(prev => ({ ...(prev || {}), decals: [...decals, nextDecal] }));
    setDirty(true);
  };

  const removeDecal = idx => {
    const next = decals.filter((_, i) => i !== idx);
    setMap(prev => ({ ...(prev || {}), decals: next }));
    setDirty(true);
  };

  return (
    <div className="map-editor__divider">
      <div className="map-editor__section-title">
        <span>Ground Decals ({decals.length})</span>
        <Button size="sm" appearance="ghost" onClick={addDecal}>
          + Add
        </Button>
      </div>
      <div className="map-editor__scroll-list map-editor__mt-sm">
        {decals.map((raw, idx) => {
          const decal = normalizeDecal(raw, idx);
          const pos = decal.pos;
          return (
            <div key={decal.id || idx} className="map-editor__item-editor">
              <div className="map-editor__stack-sm">
                <div className="map-editor__row map-editor__row--center">
                  <Input
                    value={decal.id}
                    onChange={v =>
                      updateDecal(idx, {
                        id: typeof v === 'string' ? v : (v?.target?.value ?? ''),
                      })
                    }
                    aria-label="Decal ID"
                  />
                  <select
                    className="ps-input"
                    value={decal.shape}
                    onChange={e => updateDecal(idx, { shape: e.target.value })}
                    aria-label="Decal shape"
                  >
                    {DECAL_SHAPES.map(shape => (
                      <option key={shape} value={shape}>
                        {shape}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="map-editor__row map-editor__row--center">
                  <span className="map-editor__micro-label">XYZ</span>
                  {[0, 1, 2].map(axis => (
                    <InputNumber
                      key={axis}
                      step={0.5}
                      value={pos[axis] ?? 0}
                      onChange={v => {
                        const nextPos = [...pos];
                        nextPos[axis] = Number(v) || 0;
                        updateDecal(idx, { pos: nextPos });
                      }}
                      aria-label={`Decal ${['X', 'Y', 'Z'][axis]}`}
                    />
                  ))}
                  {selectedCell && (
                    <Button
                      size="xs"
                      appearance="ghost"
                      title={`Snap decal to cell (${selectedCell.x}, ${selectedCell.y})`}
                      onClick={() => {
                        const cz = heights[selectedCell.y]?.[selectedCell.x] ?? 0;
                        updateDecal(idx, { pos: [selectedCell.x, selectedCell.y, cz] });
                      }}
                    >
                      Cell
                    </Button>
                  )}
                </div>

                <div className="map-editor__row map-editor__row--center">
                  <span className="map-editor__micro-label">Size</span>
                  <InputNumber
                    min={0.1}
                    max={20}
                    step={0.25}
                    value={decal.size}
                    onChange={v => updateDecal(idx, { size: Math.max(0.1, Number(v) || 1) })}
                    aria-label="Decal size"
                  />
                  <span className="map-editor__micro-label">Rot</span>
                  <InputNumber
                    step={0.1}
                    value={decal.rotation}
                    onChange={v => updateDecal(idx, { rotation: Number(v) || 0 })}
                    aria-label="Decal rotation"
                  />
                  <input
                    type="color"
                    value={rgbToHex(decal.color)}
                    onChange={e => {
                      const [r, g, b] = hexToRgb(e.target.value);
                      updateDecal(idx, {
                        color: [
                          Number((r / 255).toFixed(3)),
                          Number((g / 255).toFixed(3)),
                          Number((b / 255).toFixed(3)),
                        ],
                      });
                    }}
                    aria-label="Decal color"
                  />
                </div>

                <div className="map-editor__row map-editor__row--center">
                  <span className="map-editor__micro-label">Alpha</span>
                  <InputNumber
                    min={0}
                    max={1}
                    step={0.05}
                    value={decal.opacity}
                    onChange={v =>
                      updateDecal(idx, { opacity: Math.max(0, Math.min(1, Number(v) || 0)) })
                    }
                    aria-label="Decal opacity"
                  />
                  <span className="map-editor__micro-label">Wet</span>
                  <InputNumber
                    min={0}
                    max={1}
                    step={0.1}
                    value={decal.wetness}
                    onChange={v =>
                      updateDecal(idx, { wetness: Math.max(0, Math.min(1, Number(v) || 0)) })
                    }
                    aria-label="Decal wetness"
                  />
                  <label className="map-editor__toggle">
                    <input
                      type="checkbox"
                      checked={decal.unlit}
                      onChange={e => updateDecal(idx, { unlit: e.target.checked })}
                    />
                    Unlit
                  </label>
                  <Button
                    size="sm"
                    appearance="primary"
                    color="red"
                    onClick={() => removeDecal(idx)}
                  >
                    ×
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
        {decals.length === 0 && (
          <div className="map-editor__hint">
            No ground decals yet — add puddles, runes, scorch marks, or cracks.
          </div>
        )}
      </div>
    </div>
  );
}

MapDecalsSection.propTypes = {
  map: PropTypes.object,
  setMap: PropTypes.func.isRequired,
  cells: PropTypes.array.isRequired,
  heights: PropTypes.array.isRequired,
  selectedCell: PropTypes.object,
  setDirty: PropTypes.func.isRequired,
};
