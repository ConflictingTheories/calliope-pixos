import { useState } from 'react';
import PropTypes from 'prop-types';
import { Button } from '@pixospritz/ui';
import { buildParametricShape } from './geometryPresets.js';

/**
 * @param {{ onApply: Function }} props - Component props.
 * @returns {JSX.Element}
 */
export function ParametricShapeBuilder({ onApply }) {
  const [mode, setMode] = useState('box');
  const [widthX, setWidthX] = useState(1);
  const [depthY, setDepthY] = useState(1);
  const [heightZ, setHeightZ] = useState(1);
  const [baseZ, setBaseZ] = useState(0);
  const [steps, setSteps] = useState(4);

  return (
    <div
      className="geo-editor__meta-card geo-editor__builder"
      aria-label="Parametric shape builder"
    >
      <div className="geo-editor__meta-row">
        <span className="geo-editor__bar-label">Visual Block / Slope Builder</span>
        <Button
          size="xs"
          appearance="primary"
          onClick={() =>
            onApply(buildParametricShape({ mode, widthX, depthY, heightZ, baseZ, steps }))
          }
        >
          Apply to Shape
        </Button>
      </div>
      <div className="geo-editor__builder-grid">
        <label className="geo-editor__builder-field">
          <span>Mode</span>
          <select
            aria-label="Builder shape mode"
            className="ps-input"
            value={mode}
            onChange={e => setMode(e.target.value)}
          >
            <option value="box">Box / Platform</option>
            <option value="ramp_n">Ramp (North)</option>
            <option value="ramp_s">Ramp (South)</option>
            <option value="ramp_e">Ramp (East)</option>
            <option value="ramp_w">Ramp (West)</option>
            <option value="steps">Steps / Stairs</option>
          </select>
        </label>
        <label className="geo-editor__builder-field">
          <span>Width X: {widthX.toFixed(2)}</span>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={widthX}
            onChange={e => setWidthX(Number(e.target.value))}
          />
        </label>
        <label className="geo-editor__builder-field">
          <span>Depth Y: {depthY.toFixed(2)}</span>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={depthY}
            onChange={e => setDepthY(Number(e.target.value))}
          />
        </label>
        <label className="geo-editor__builder-field">
          <span>Height Z: {heightZ.toFixed(2)}</span>
          <input
            type="range"
            min={0}
            max={2}
            step={0.05}
            value={heightZ}
            onChange={e => setHeightZ(Number(e.target.value))}
          />
        </label>
        <label className="geo-editor__builder-field">
          <span>Base Z: {baseZ.toFixed(2)}</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={baseZ}
            onChange={e => setBaseZ(Number(e.target.value))}
          />
        </label>
        {mode === 'steps' && (
          <label className="geo-editor__builder-field">
            <span>Steps: {steps}</span>
            <input
              type="range"
              min={2}
              max={6}
              step={1}
              value={steps}
              onChange={e => setSteps(Number(e.target.value))}
            />
          </label>
        )}
      </div>
    </div>
  );
}

ParametricShapeBuilder.propTypes = {
  onApply: PropTypes.func.isRequired,
};
