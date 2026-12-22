import { ScrubNumber } from './ScrubNumber.jsx';
import './VecInput.css';

const AXES_2 = ['x', 'y'];
const AXES_3 = ['x', 'y', 'z'];

function readAxis(value, axis, index) {
  if (Array.isArray(value)) return Number(value[index] ?? 0);
  if (value && typeof value === 'object') return Number(value[axis] ?? 0);
  return 0;
}

function writeAxis(value, axes, index, nextAxisVal) {
  if (Array.isArray(value)) {
    const next = [...value];
    while (next.length < axes.length) next.push(0);
    next[index] = nextAxisVal;
    return next;
  }
  const base = value && typeof value === 'object' ? { ...value } : {};
  for (let i = 0; i < axes.length; i += 1) {
    const key = axes[i];
    if (base[key] === undefined) base[key] = 0;
  }
  base[axes[index]] = nextAxisVal;
  return base;
}

function VecInputBase({
  axes,
  value,
  defaultValue,
  onChange,
  labels,
  min,
  max,
  step = 1,
  precision,
  unit,
  disabled = false,
  size = 'sm',
  className = '',
  ariaLabel,
}) {
  const defaultLabels = axes.map(a => a.toUpperCase());
  const axisLabels = labels || defaultLabels;

  return (
    <div
      className={`ps-vec ps-vec--${axes.length}${className ? ` ${className}` : ''}`}
      role="group"
      aria-label={ariaLabel}
    >
      {axes.map((axis, idx) => (
        <ScrubNumber
          key={axis}
          className="ps-vec__field"
          label={axisLabels[idx]}
          labelClassName={`ps-vec__axis--${axis}`}
          ariaLabel={ariaLabel ? `${ariaLabel} ${axisLabels[idx]}` : axisLabels[idx]}
          value={readAxis(value, axis, idx)}
          defaultValue={defaultValue !== undefined ? readAxis(defaultValue, axis, idx) : undefined}
          min={min}
          max={max}
          step={step}
          precision={precision}
          unit={unit}
          disabled={disabled}
          size={size}
          onChange={nextVal => onChange?.(writeAxis(value, axes, idx, nextVal))}
        />
      ))}
    </div>
  );
}

/**
 * 2-component vector input (`[x, y]` or `{ x, y }`), preserving input shape on change.
 */
export function Vec2Input(props) {
  return <VecInputBase axes={AXES_2} {...props} />;
}

/**
 * 3-component vector input (`[x, y, z]` or `{ x, y, z }`), preserving input shape on change.
 */
export function Vec3Input(props) {
  return <VecInputBase axes={AXES_3} {...props} />;
}
