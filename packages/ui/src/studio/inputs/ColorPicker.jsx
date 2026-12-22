import { useEffect, useState } from 'react';
import './ColorPicker.css';

function normalizeHex(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(trimmed)) {
    return `#${trimmed[0]}${trimmed[0]}${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}`.toLowerCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
    return `#${trimmed.toLowerCase()}`;
  }
  return null;
}

/**
 * Compact color picker combining a live swatch, native color input, editable hex field,
 * and optional preset swatches.
 */
export function ColorPicker({
  value = '#5cc4ff',
  onChange,
  presets,
  label,
  disabled = false,
  size = 'sm',
  className = '',
  id,
  ariaLabel,
  style,
}) {
  const normalized = normalizeHex(value) || '#000000';
  const [hexDraft, setHexDraft] = useState(normalized);

  useEffect(() => {
    setHexDraft(normalized);
  }, [normalized]);

  const handleHexChange = e => {
    const raw = e.target.value;
    setHexDraft(raw);
    const parsed = normalizeHex(raw);
    if (parsed) {
      onChange?.(parsed);
    }
  };

  const handleHexBlur = () => {
    const parsed = normalizeHex(hexDraft);
    if (parsed) {
      setHexDraft(parsed);
      onChange?.(parsed);
    } else {
      setHexDraft(normalized);
    }
  };

  const handleHexKeyDown = e => {
    if (e.key === 'Enter') {
      handleHexBlur();
      e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      setHexDraft(normalized);
      e.currentTarget.blur();
    }
  };

  const classes = [
    'ps-color-picker',
    `ps-color-picker--${size}`,
    disabled && 'is-disabled',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} style={style}>
      {label && (
        <label htmlFor={id} className="ps-color-picker__label">
          {label}
        </label>
      )}
      <div className="ps-color-picker__row">
        <span className="ps-color-picker__swatch" style={{ backgroundColor: normalized }}>
          <input
            type="color"
            className="ps-color-picker__native"
            aria-label={ariaLabel || (label ? `${label} swatch` : 'Pick color')}
            value={normalized}
            disabled={disabled}
            onChange={e => onChange?.(e.target.value.toLowerCase())}
          />
        </span>
        <input
          id={id}
          type="text"
          className="ps-color-picker__hex"
          aria-label={ariaLabel || (label ? `${label} hex` : 'Hex color')}
          value={hexDraft}
          disabled={disabled}
          spellCheck={false}
          maxLength={7}
          onChange={handleHexChange}
          onBlur={handleHexBlur}
          onKeyDown={handleHexKeyDown}
        />
      </div>
      {Array.isArray(presets) && presets.length > 0 && (
        <div className="ps-color-picker__presets" role="group" aria-label="Color presets">
          {presets.map(preset => {
            const pHex = normalizeHex(preset) || preset;
            const isActive = pHex.toLowerCase() === normalized.toLowerCase();
            return (
              <button
                key={pHex}
                type="button"
                className={`ps-color-picker__preset${isActive ? ' is-active' : ''}`}
                style={{ backgroundColor: pHex }}
                aria-label={`Select color ${pHex}`}
                title={pHex}
                disabled={disabled}
                onClick={() => onChange?.(pHex)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
