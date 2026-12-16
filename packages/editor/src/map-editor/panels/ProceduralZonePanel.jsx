/*
 * ---------------------------------------------------------------
 *       PixoSpritz – Editor – Procedural Zone Generator Panel
 * ---------------------------------------------------------------
 * Extracted panel for seeded procedural zone generation with
 * archetype presets, elevation range, and lights/stairs options.
 */

import { useState } from 'react';
import PropTypes from 'prop-types';
import { Button, Input } from '@pixospritz/ui/studio';
import { PROCEDURAL_PRESETS } from '../model/proceduralZone.js';

/**
 * Renders the ProceduralZonePanel component.
 * @param {{ width: number, height: number, onGenerate: Function, confirm: Function }} props - Component props.
 * @returns {JSX.Element}
 */
export function ProceduralZonePanel({ width, height, onGenerate, confirm }) {
  const [preset, setPreset] = useState(PROCEDURAL_PRESETS[0].id);
  const [seed, setSeed] = useState(() => String(Math.floor(Math.random() * 9000 + 1000)));
  const [elevationVariance, setElevationVariance] = useState(2);
  const [includeProps, setIncludeProps] = useState(true);

  const activePreset = PROCEDURAL_PRESETS.find(p => p.id === preset) || PROCEDURAL_PRESETS[0];

  return (
    <details className="map-atmo-card">
      <summary className="map-atmo-card__head">
        <span>Procedural Zone Generator</span>
      </summary>
      <div className="map-atmo-card__body">
        <div className="map-editor__field">
          <label className="map-editor__label" htmlFor="proc-preset">
            Archetype
          </label>
          <select
            id="proc-preset"
            className="ps-input"
            value={preset}
            onChange={e => setPreset(e.target.value)}
          >
            {PROCEDURAL_PRESETS.map(p => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <span className="map-editor__hint">{activePreset.description}</span>
        </div>

        <div className="map-editor__field">
          <label className="map-editor__label" htmlFor="proc-seed">
            Seed
          </label>
          <div className="map-editor__row">
            <Input
              id="proc-seed"
              value={seed}
              onChange={v => setSeed(typeof v === 'string' ? v : (v?.target?.value ?? ''))}
              placeholder="Seed"
            />
            <Button
              size="xs"
              appearance="ghost"
              onClick={() => setSeed(String(Math.floor(Math.random() * 90000 + 1000)))}
            >
              Roll
            </Button>
          </div>
        </div>

        <label className="map-slider-field">
          <div className="map-slider-field__head">
            <span className="map-slider-field__label">Max Elevation</span>
            <span className="map-slider-field__value">{elevationVariance}</span>
          </div>
          <input
            type="range"
            className="map-slider-field__range"
            min={0}
            max={6}
            step={1}
            value={elevationVariance}
            onChange={e => setElevationVariance(Number(e.target.value))}
          />
        </label>

        <label className="map-editor__toggle">
          <input
            type="checkbox"
            checked={includeProps}
            onChange={e => setIncludeProps(e.target.checked)}
          />
          Auto-place lights &amp; stairs
        </label>

        <Button
          size="sm"
          appearance="primary"
          onClick={async () => {
            if (
              await confirm(
                'Replace current terrain with a procedurally generated zone? (Undoable with Ctrl/Cmd+Z)'
              )
            ) {
              onGenerate({
                preset,
                width,
                height,
                seed,
                elevationVariance,
                includeProps,
              });
            }
          }}
        >
          Generate Zone ({width}×{height})
        </Button>
      </div>
    </details>
  );
}

ProceduralZonePanel.propTypes = {
  width: PropTypes.number.isRequired,
  height: PropTypes.number.isRequired,
  onGenerate: PropTypes.func.isRequired,
  confirm: PropTypes.func.isRequired,
};

export default ProceduralZonePanel;
