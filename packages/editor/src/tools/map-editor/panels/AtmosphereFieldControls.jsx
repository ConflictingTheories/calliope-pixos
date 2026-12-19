/*
 * ---------------------------------------------------------------
 *   PixoSpritz – Editor – Atmosphere Slider & Color Swatch Fields
 * ---------------------------------------------------------------
 */

import { memo } from 'react';
import PropTypes from 'prop-types';
import { normRgbToHex, hexToNormRgb } from './atmospherePresets.js';

/**
 * @param {{ label: string, value: number, min: number, max: number, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
function SliderFieldImpl({ label, value, min, max, step = 0.05, suffix = '', onChange }) {
  const num = Number.isFinite(Number(value)) ? Number(value) : min;
  const formatted = step < 0.01 ? num.toFixed(3) : step < 0.1 ? num.toFixed(2) : num.toFixed(1);
  return (
    <label className="map-slider-field">
      <div className="map-slider-field__head">
        <span className="map-slider-field__label">{label}</span>
        <span className="map-slider-field__value">
          {formatted}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        className="map-slider-field__range"
        min={min}
        max={max}
        step={step}
        value={num}
        onChange={e => onChange(Number(e.target.value))}
      />
    </label>
  );
}

SliderFieldImpl.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.number,
  min: PropTypes.number.isRequired,
  max: PropTypes.number.isRequired,
  step: PropTypes.number,
  suffix: PropTypes.string,
  onChange: PropTypes.func.isRequired,
};

/**
 * @param {{ label: string, value: Array<any>, fallback: string, onChange: Function }} props - Component props.
 * @returns {JSX.Element}
 */
function ColorSwatchFieldImpl({ label, value, fallback, onChange }) {
  return (
    <label className="map-color-field">
      <input
        type="color"
        className="map-color-field__input"
        aria-label={label}
        value={normRgbToHex(value, fallback)}
        onChange={e => onChange(hexToNormRgb(e.target.value))}
      />
      <span className="map-color-field__label">{label}</span>
    </label>
  );
}

ColorSwatchFieldImpl.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.array,
  fallback: PropTypes.string,
  onChange: PropTypes.func.isRequired,
};

export const SliderField = memo(SliderFieldImpl);
SliderField.displayName = 'SliderField';

export const ColorSwatchField = memo(ColorSwatchFieldImpl);
ColorSwatchField.displayName = 'ColorSwatchField';
