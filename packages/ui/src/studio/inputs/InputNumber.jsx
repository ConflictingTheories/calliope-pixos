/**
 * InputNumber Component
 */
import { useState } from 'react';
import PropTypes from 'prop-types';
import './InputNumber.css';

/**
 * Renders the InputNumber component.
 * @param {{ value: any, defaultValue?: any, min: number, max: number, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function InputNumber({
  value: controlledValue,
  defaultValue = 0,
  min,
  max,
  step = 1,
  size = 'md',
  disabled = false,
  scrollable = true,
  className = '',
  onChange,
  style,
  ...props
}) {
  const [internalValue, setInternalValue] = useState(defaultValue);
  const value = controlledValue !== undefined ? controlledValue : internalValue;

  const clamp = val => {
    let clamped = val;
    if (min !== undefined) clamped = Math.max(min, clamped);
    if (max !== undefined) clamped = Math.min(max, clamped);
    return clamped;
  };

  const handleChange = e => {
    const raw = e.target.value;
    const parsed = parseFloat(raw);
    const newValue = Number.isFinite(parsed) ? parsed : 0;
    const clamped = clamp(newValue);
    setInternalValue(clamped);
    onChange?.(clamped, e);
  };

  const handleStep = direction => {
    const base = Number(value === '' || value === null || value === undefined ? 0 : value);
    const safeBase = Number.isFinite(base) ? base : 0;
    const safeStep = Number(step) || 1;
    const newValue = clamp(safeBase + safeStep * direction);
    setInternalValue(newValue);
    onChange?.(newValue);
  };

  const handleWheel = e => {
    if (!scrollable || disabled) return;
    e.preventDefault();
    const direction = e.deltaY < 0 ? 1 : -1;
    handleStep(direction);
  };

  const classes = [
    'px-input-number',
    `px-input-number-${size}`,
    disabled && 'px-input-number-disabled',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} style={style}>
      <button
        type="button"
        className="px-input-number-btn px-input-number-minus"
        onClick={() => handleStep(-1)}
        disabled={disabled || (min !== undefined && value <= min)}
      >
        −
      </button>
      <input
        type="number"
        className="px-input-number-input"
        value={value}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={handleChange}
        onWheel={handleWheel}
        {...props}
      />
      <button
        type="button"
        className="px-input-number-btn px-input-number-plus"
        onClick={() => handleStep(1)}
        disabled={disabled || (max !== undefined && value >= max)}
      >
        +
      </button>
    </div>
  );
}

InputNumber.propTypes = {
  value: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  defaultValue: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  min: PropTypes.number,
  max: PropTypes.number,
  step: PropTypes.number,
  size: PropTypes.string,
  disabled: PropTypes.bool,
  scrollable: PropTypes.bool,
  className: PropTypes.string,
  onChange: PropTypes.func,
  style: PropTypes.object,
};
