/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import { useState } from 'react';
import PropTypes from 'prop-types';
import { Button, EmptyState, Field, Modal } from '@pixospritz/ui';
import { useConfirm } from '../../shared/hooks/useConfirm.jsx';

/**
 * LightEditor: place and configure point lights in the scene.
 *
 * Each light has:
 * - id: unique identifier
 * - position: [x, y, z]
 * - color: [r, g, b] 0-1
 * - intensity: 0-2 (maps to density)
 * - radius: falloff distance (maps to attenuation)
 * - enabled: on/off
 * @param {{ lights?: Array<any>, onAdd: Function, onUpdate: Function, onDelete: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */

export default function LightEditor({
  lights = [],
  onAdd,
  onUpdate,
  onDelete,
  onClose,
  embedded = false,
}) {
  const { confirm, ConfirmDialog } = useConfirm();
  const [selectedId, setSelectedId] = useState(null);
  const selected = lights.find(l => l.id === selectedId);

  const handleAdd = () => {
    const id = `light_${Date.now()}`;
    onAdd({
      id,
      type: 'point',
      pos: [0, 0, 2],
      color: [1, 1, 1],
      intensity: 1.0,
      radius: 10,
      range: 10,
      direction: [0, 0, -1],
      angle: 45,
      castShadow: false,
      flicker: null,
      scatteringCoefficients: [0.06, 0.05, 0.04],
      enabled: true,
    });
    setSelectedId(id);
  };

  const normalizeColor = c => {
    const arr = Array.isArray(c) ? c : [1, 1, 1];
    const isByte = arr.some(v => typeof v === 'number' && v > 1);
    const scale = isByte ? 1 / 255 : 1;
    return [Number(arr[0] ?? 1) * scale, Number(arr[1] ?? 1) * scale, Number(arr[2] ?? 1) * scale];
  };

  const getIntensity = l =>
    typeof l?.intensity === 'number' ? l.intensity : typeof l?.density === 'number' ? l.density : 1;

  const getRadius = l =>
    typeof l?.radius === 'number' ? l.radius : typeof l?.range === 'number' ? l.range : 10;

  const getPos = l =>
    Array.isArray(l?.pos) ? l.pos : Array.isArray(l?.position) ? l.position : [0, 0, 0];

  const getDir = l => (Array.isArray(l?.direction) ? l.direction : [0, 0, -1]);

  const getScattering = l =>
    Array.isArray(l?.scatteringCoefficients) ? l.scatteringCoefficients : [0.06, 0.05, 0.04];

  const getFlicker = l =>
    l?.flicker === true
      ? { speed: 0.14, amount: 0.12 }
      : l?.flicker && typeof l.flicker === 'object'
        ? {
            speed: Number(l.flicker.speed) || 0.14,
            amount: Number(l.flicker.amount) || 0.12,
          }
        : null;

  const handleChange = (field, value) => {
    if (!selected) return;
    const patch = { [field]: value };
    if (field === 'intensity') patch.density = value;
    if (field === 'radius') patch.range = value;
    onUpdate(selected.id, patch);
  };

  const handlePosChange = (axis, value) => {
    if (!selected) return;
    const pos = [...getPos(selected)];
    pos[axis] = parseFloat(value) || 0;
    onUpdate(selected.id, { pos });
  };

  const handleDirChange = (axis, value) => {
    if (!selected) return;
    const direction = [...getDir(selected)];
    direction[axis] = parseFloat(value) || 0;
    onUpdate(selected.id, { direction });
  };

  const handleScatteringChange = (axis, value) => {
    if (!selected) return;
    const scatteringCoefficients = [...getScattering(selected)];
    scatteringCoefficients[axis] = Math.max(0, parseFloat(value) || 0);
    onUpdate(selected.id, { scatteringCoefficients });
  };

  const rgbToHex = rgb => {
    const [r, g, b] = normalizeColor(rgb);
    const toHex = v =>
      Math.round(Math.max(0, Math.min(1, v)) * 255)
        .toString(16)
        .padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  };

  const hexToRgb = hex => {
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    return [r, g, b];
  };

  const selectedFlicker = selected ? getFlicker(selected) : null;
  const selectedType = selected?.type || 'point';

  return (
    <>
      <ConfirmDialog />
      <Modal
        title="Lights"
        onClose={onClose}
        embedded={embedded}
        footer={
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        }
      >
        <div className="ps-light-list">
          {lights.length === 0 && (
            <EmptyState message="No lights. Add one to illuminate the scene." />
          )}
          {lights.map(light => (
            <div
              role="button"
              tabIndex={0}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.currentTarget.click();
                }
              }}
              key={light.id}
              className={`ps-light-item ${selectedId === light.id ? 'selected' : ''} ${light.enabled === false ? 'disabled' : ''}`}
              onClick={() => setSelectedId(light.id)}
            >
              <span
                className="ps-light-swatch"
                style={{ backgroundColor: rgbToHex(light.color) }}
              />
              <span className="ps-light-name">{light.id}</span>
              <span className="ps-light-pos">
                (
                {getPos(light)
                  .map(v => (Number(v) || 0).toFixed(1))
                  .join(', ')}
                )
              </span>
            </div>
          ))}
        </div>

        <Button variant="secondary" onClick={handleAdd}>
          + Add Light
        </Button>

        {selected && (
          <div className="ps-light-editor">
            <h3>Edit Light</h3>

            <Field label="Enabled">
              <input
                type="checkbox"
                checked={selected.enabled !== false}
                onChange={e => handleChange('enabled', e.target.checked)}
              />
            </Field>

            <Field label="Type">
              <select
                className="ps-input"
                aria-label="Light Type"
                value={selectedType}
                onChange={e => handleChange('type', e.target.value)}
              >
                <option value="point">Point</option>
                <option value="directional">Directional</option>
                <option value="spot">Spot</option>
                <option value="ambient">Ambient</option>
              </select>
            </Field>

            <Field label="Color">
              <input
                type="color"
                value={rgbToHex(selected.color)}
                onChange={e => onUpdate(selected.id, { color: hexToRgb(e.target.value) })}
              />
            </Field>

            <Field label={`Intensity: ${getIntensity(selected).toFixed(2)}`}>
              <input
                type="range"
                min="0"
                max="2"
                step="0.1"
                value={getIntensity(selected)}
                onChange={e => handleChange('intensity', parseFloat(e.target.value))}
              />
            </Field>

            <Field label={`Radius / Range: ${getRadius(selected).toFixed(1)}`}>
              <input
                type="range"
                min="1"
                max="30"
                step="0.5"
                value={getRadius(selected)}
                onChange={e => handleChange('radius', parseFloat(e.target.value))}
              />
            </Field>

            <Field label="Position">
              <div className="ps-pos-inputs">
                {['X', 'Y', 'Z'].map((label, i) => (
                  <label key={label}>
                    {label}
                    <input
                      type="number"
                      step="0.5"
                      value={getPos(selected)[i] ?? 0}
                      onChange={e => handlePosChange(i, e.target.value)}
                    />
                  </label>
                ))}
              </div>
            </Field>

            {(selectedType === 'directional' || selectedType === 'spot') && (
              <Field label="Direction">
                <div className="ps-pos-inputs">
                  {['X', 'Y', 'Z'].map((label, i) => (
                    <label key={label}>
                      {label}
                      <input
                        type="number"
                        step="0.1"
                        value={getDir(selected)[i] ?? 0}
                        onChange={e => handleDirChange(i, e.target.value)}
                      />
                    </label>
                  ))}
                </div>
              </Field>
            )}

            {selectedType === 'spot' && (
              <Field label={`Cone Angle: ${Math.round(Number(selected.angle ?? 45))}°`}>
                <input
                  type="range"
                  min="5"
                  max="120"
                  step="1"
                  value={Number(selected.angle ?? 45)}
                  onChange={e => handleChange('angle', parseFloat(e.target.value))}
                />
              </Field>
            )}

            <Field label="Cast Shadow">
              <input
                type="checkbox"
                checked={Boolean(selected.castShadow)}
                onChange={e => handleChange('castShadow', e.target.checked)}
              />
            </Field>

            <Field label="Flicker">
              <input
                type="checkbox"
                checked={Boolean(selectedFlicker)}
                onChange={e =>
                  handleChange('flicker', e.target.checked ? { speed: 0.14, amount: 0.12 } : null)
                }
              />
            </Field>

            {selectedFlicker && (
              <>
                <Field label={`Flicker Speed: ${selectedFlicker.speed.toFixed(2)}`}>
                  <input
                    type="range"
                    min="0.02"
                    max="0.6"
                    step="0.02"
                    value={selectedFlicker.speed}
                    onChange={e =>
                      handleChange('flicker', {
                        ...selectedFlicker,
                        speed: parseFloat(e.target.value),
                      })
                    }
                  />
                </Field>
                <Field label={`Flicker Amount: ${selectedFlicker.amount.toFixed(2)}`}>
                  <input
                    type="range"
                    min="0.02"
                    max="0.6"
                    step="0.02"
                    value={selectedFlicker.amount}
                    onChange={e =>
                      handleChange('flicker', {
                        ...selectedFlicker,
                        amount: parseFloat(e.target.value),
                      })
                    }
                  />
                </Field>
              </>
            )}

            <Field label="Volumetric Scattering (R / G / B)">
              <div className="ps-pos-inputs">
                {['R', 'G', 'B'].map((label, i) => (
                  <label key={label}>
                    {label}
                    <input
                      type="number"
                      min="0"
                      max="1"
                      step="0.01"
                      value={getScattering(selected)[i] ?? 0.05}
                      onChange={e => handleScatteringChange(i, e.target.value)}
                    />
                  </label>
                ))}
              </div>
            </Field>

            <Button
              variant="danger"
              onClick={async () => {
                if (await confirm(`Delete light "${selected.id}"? This cannot be undone.`)) {
                  onDelete(selected.id);
                  setSelectedId(null);
                }
              }}
            >
              Delete Light
            </Button>
          </div>
        )}
      </Modal>
    </>
  );
}

LightEditor.propTypes = {
  lights: PropTypes.array,
  onAdd: PropTypes.func,
  onUpdate: PropTypes.func,
  onDelete: PropTypes.func,
  onClose: PropTypes.func,
  embedded: PropTypes.bool,
};
