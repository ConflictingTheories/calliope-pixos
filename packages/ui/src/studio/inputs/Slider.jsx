import { useState } from 'react';
import './Slider.css';

/**
 * Tokenized range slider with filled active track (`--ps-slider-pct`),
 * value readout pill, and double-click reset.
 */
export function Slider({
  value: controlledValue,
  defaultValue,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  label,
  unit = '',
  showValue = true,
  formatValue,
  disabled = false,
  size = 'sm',
  className = '',
  id,
  ariaLabel,
  style,
}) {
  const [internalValue, setInternalValue] = useState(defaultValue ?? min);
  const isControlled = controlledValue !== undefined;
  const raw = isControlled ? Number(controlledValue) : Number(internalValue);
  const value = Number.isFinite(raw) ? raw : min;
  const clamped = Math.max(min, Math.min(max, value));
  const span = max - min;
  const pct = span > 0 ? ((clamped - min) / span) * 100 : 0;

  const commit = nextRaw => {
    const next = Math.max(min, Math.min(max, Number(nextRaw)));
    if (!Number.isFinite(next)) return;
    if (!isControlled) setInternalValue(next);
    onChange?.(next);
  };

  const handleReset = () => {
    if (disabled || defaultValue === undefined) return;
    commit(defaultValue);
  };

  const readout = formatValue ? formatValue(clamped) : `${clamped}${unit}`;
  const inlineHeader = label && showValue;

  const classes = ['ps-slider', `ps-slider--${size}`, disabled && 'is-disabled', className]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} style={{ '--ps-slider-pct': `${pct}%`, ...style }}>
      {inlineHeader && (
        <div className="ps-slider__header">
          {label && (
            <label htmlFor={id} className="ps-slider__label">
              {label}
            </label>
          )}
          {showValue && (
            <span
              className="ps-slider__value"
              title={defaultValue !== undefined ? 'Double-click to reset' : undefined}
              onDoubleClick={handleReset}
            >
              {readout}
            </span>
          )}
        </div>
      )}
      {label && !showValue && (
        <label htmlFor={id} className="ps-slider__label">
          {label}
        </label>
      )}
      <div className="ps-slider__row">
        <input
          id={id}
          type="range"
          className="ps-slider__input"
          aria-label={ariaLabel || (typeof label === 'string' ? label : undefined)}
          min={min}
          max={max}
          step={step}
          value={clamped}
          disabled={disabled}
          onChange={e => commit(parseFloat(e.target.value))}
          onDoubleClick={handleReset}
        />
        {!label && showValue && (
          <span
            className="ps-slider__value"
            title={defaultValue !== undefined ? 'Double-click to reset' : undefined}
            onDoubleClick={handleReset}
          >
            {readout}
          </span>
        )}
      </div>
    </div>
  );
}
