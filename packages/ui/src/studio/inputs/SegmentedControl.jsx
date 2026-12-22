import { useRef } from 'react';
import './SegmentedControl.css';

function normalizeOption(opt) {
  if (typeof opt === 'string' || typeof opt === 'number') {
    return { value: opt, label: String(opt) };
  }
  return opt;
}

/**
 * Accessible segmented radio control with `ArrowLeft`/`ArrowRight`/`Home`/`End` navigation.
 */
export function SegmentedControl({
  options = [],
  value,
  onChange,
  ariaLabel = 'Options',
  size = 'sm',
  disabled = false,
  fullWidth = false,
  className = '',
  style,
}) {
  const groupRef = useRef(null);
  const items = options.map(normalizeOption);

  const handleKeyDown = (e, index) => {
    const navKeys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!navKeys.includes(e.key) || items.length === 0) return;
    const enabledIndices = items.map((opt, i) => (opt.disabled ? -1 : i)).filter(i => i >= 0);
    if (enabledIndices.length === 0) return;
    e.preventDefault();
    let nextIndex;
    if (e.key === 'Home') {
      nextIndex = enabledIndices[0];
    } else if (e.key === 'End') {
      nextIndex = enabledIndices[enabledIndices.length - 1];
    } else {
      const pos = enabledIndices.indexOf(index);
      const step = e.key === 'ArrowRight' ? 1 : -1;
      nextIndex = enabledIndices[(pos + step + enabledIndices.length) % enabledIndices.length];
    }
    const target = items[nextIndex];
    if (!target) return;
    onChange?.(target.value);
    const buttons = groupRef.current?.querySelectorAll('[role="radio"]');
    buttons?.[nextIndex]?.focus();
  };

  const classes = [
    'ps-segmented',
    `ps-segmented--${size}`,
    fullWidth && 'is-full',
    disabled && 'is-disabled',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const activeIndex = items.findIndex(opt => opt.value === value);

  return (
    <div ref={groupRef} role="radiogroup" aria-label={ariaLabel} className={classes} style={style}>
      {items.map((opt, index) => {
        const isActive = opt.value === value;
        const tabIndex = isActive || (activeIndex === -1 && index === 0) ? 0 : -1;
        return (
          <button
            key={String(opt.value)}
            type="button"
            role="radio"
            aria-checked={isActive}
            tabIndex={tabIndex}
            disabled={disabled || opt.disabled}
            title={opt.title || (typeof opt.label === 'string' ? opt.label : undefined)}
            className={`ps-segmented__item${isActive ? ' is-active' : ''}`}
            onClick={() => onChange?.(opt.value)}
            onKeyDown={e => handleKeyDown(e, index)}
          >
            {opt.icon && (
              <span className="ps-segmented__icon" aria-hidden="true">
                {opt.icon}
              </span>
            )}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
