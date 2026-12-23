/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { InputNumber } from '@pixospritz/ui';
import { rgbToHex, hexToRgb } from '../model/mapDocument.js';

/**
 * Light-specific inspector fields for MapEntityInspector.
 */
export function MapEntityLightFields({ item, idx, updateFn }) {
  return (
    <>
      <label className="map-editor__toggle">
        <input
          type="checkbox"
          checked={item.enabled !== false}
          onChange={e => updateFn(idx, { enabled: e.target.checked })}
        />
        Enabled in preview
      </label>
      <div className="map-editor__field">
        <label className="map-editor__label" htmlFor="inspector-light-type">
          Light Type
        </label>
        <select
          id="inspector-light-type"
          className="ps-input"
          value={item.type || 'point'}
          onChange={e => updateFn(idx, { type: e.target.value })}
        >
          <option value="point">Point (Local Omni)</option>
          <option value="directional">Directional (Sun / Moon)</option>
          <option value="spot">Spot (Focused Cone)</option>
          <option value="ambient">Ambient (Global Fill)</option>
        </select>
      </div>
      <div className="map-editor__field">
        <label className="map-editor__label">Color</label>
        <input
          type="color"
          value={rgbToHex(item.color)}
          onChange={e => updateFn(idx, { color: hexToRgb(e.target.value) })}
          aria-label="Light color"
        />
      </div>
      <div className="map-editor__field">
        <label className="map-editor__label">Intensity</label>
        <InputNumber
          min={0}
          step={0.1}
          value={item.density ?? item.intensity ?? 1}
          onChange={v => updateFn(idx, { density: v, intensity: v })}
        />
      </div>
      {(item.type || 'point') !== 'directional' && (item.type || 'point') !== 'ambient' && (
        <div className="map-editor__field">
          <label className="map-editor__label">Range / Radius</label>
          <InputNumber
            min={0.5}
            step={0.5}
            value={item.range ?? item.radius ?? 8}
            onChange={v => updateFn(idx, { range: v, radius: v })}
            aria-label="Light range"
          />
        </div>
      )}
      {(item.type === 'directional' || item.type === 'spot') && (
        <div className="map-editor__field">
          <label className="map-editor__label">Direction X / Y / Z</label>
          <div className="map-editor__row">
            {['X', 'Y', 'Z'].map((axis, i) => {
              const dir = Array.isArray(item.direction) ? item.direction : [0, 0, -1];
              return (
                <InputNumber
                  key={axis}
                  step={0.1}
                  value={dir[i] ?? (i === 2 ? -1 : 0)}
                  onChange={v => {
                    const nextDir = [...dir];
                    nextDir[i] = v;
                    updateFn(idx, { direction: nextDir });
                  }}
                  aria-label={`Direction ${axis}`}
                />
              );
            })}
          </div>
        </div>
      )}
      {item.type === 'spot' && (
        <div className="map-editor__field">
          <label className="map-editor__label">Spot Cone Angle (°)</label>
          <InputNumber
            min={5}
            max={85}
            step={5}
            value={item.angle ?? 45}
            onChange={v => updateFn(idx, { angle: v })}
            aria-label="Spot cone angle"
          />
        </div>
      )}
      <label className="map-editor__toggle">
        <input
          type="checkbox"
          checked={Boolean(item.flicker)}
          onChange={e =>
            updateFn(idx, {
              flicker: e.target.checked ? { speed: 0.14, amount: 0.12 } : null,
            })
          }
        />
        Torch / Candle Flicker
      </label>
    </>
  );
}
