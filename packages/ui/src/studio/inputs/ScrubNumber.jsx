import { useEffect, useRef, useState } from 'react';
import './ScrubNumber.css';

function inferPrecision(step) {
  const s = String(step ?? 1);
  const dot = s.indexOf('.');
  return dot === -1 ? 0 : s.length - dot - 1;
}

function clampAndRound(val, min, max, precision) {
  let next = Number.isFinite(val) ? val : 0;
  if (min !== undefined) next = Math.max(min, next);
  if (max !== undefined) next = Math.min(max, next);
  if (precision >= 0) {
    const factor = 10 ** precision;
    next = Math.round(next * factor) / factor;
  }
  return Object.is(next, -0) ? 0 : next;
}

/**
 * Compact numeric input with drag-to-scrub label (`Shift` = 0.1x, `Alt` = 10x)
 * and double-click label reset.
 */
export function ScrubNumber({
  value: controlledValue,
  defaultValue,
  onChange,
  min,
  max,
  step = 1,
  precision,
  label,
  labelClassName = '',
  unit,
  disabled = false,
  size = 'sm',
  className = '',
  id,
  ariaLabel,
  style,
}) {
  const resolvedPrecision = precision ?? inferPrecision(step);
  const [internalValue, setInternalValue] = useState(() =>
    clampAndRound(defaultValue ?? 0, min, max, resolvedPrecision)
  );
  const isControlled = controlledValue !== undefined;
  const value = isControlled ? Number(controlledValue) : internalValue;
  const safeValue = Number.isFinite(value) ? value : 0;

  const [draft, setDraft] = useState(null);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const commit = raw => {
    const next = clampAndRound(raw, min, max, resolvedPrecision);
    if (!isControlled) setInternalValue(next);
    onChangeRef.current?.(next);
    return next;
  };

  useEffect(() => {
    if (!dragging) return undefined;
    const handleMove = e => {
      const state = dragRef.current;
      if (!state) return;
      const dx = e.clientX - state.startX;
      const modifier = e.shiftKey ? 0.1 : e.altKey ? 10 : 1;
      const rawNext = state.startValue + (dx / 4) * state.step * modifier;
      const next = clampAndRound(rawNext, state.min, state.max, state.precision);
      if (next !== state.lastValue) {
        state.lastValue = next;
        if (!state.isControlled) setInternalValue(next);
        onChangeRef.current?.(next);
      }
    };
    const handleUp = () => {
      dragRef.current = null;
      setDragging(false);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [dragging]);

  const handleLabelPointerDown = e => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    dragRef.current = {
      startX: e.clientX,
      startValue: safeValue,
      lastValue: safeValue,
      step: Number(step) || 1,
      min,
      max,
      precision: resolvedPrecision,
      isControlled,
    };
    setDragging(true);
  };

  const handleLabelDoubleClick = () => {
    if (disabled || defaultValue === undefined) return;
    setDraft(null);
    commit(defaultValue);
  };

  const handleInputChange = e => {
    const raw = e.target.value;
    setDraft(raw);
    const parsed = parseFloat(raw);
    if (Number.isFinite(parsed)) {
      const next = clampAndRound(parsed, min, max, resolvedPrecision);
      if (!isControlled) setInternalValue(next);
      onChangeRef.current?.(next);
    }
  };

  const handleInputBlur = () => {
    if (draft !== null) {
      const parsed = parseFloat(draft);
      if (Number.isFinite(parsed)) commit(parsed);
      setDraft(null);
    }
  };

  const handleInputKeyDown = e => {
    if (e.key === 'Enter') {
      handleInputBlur();
      e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      setDraft(null);
      e.currentTarget.blur();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const dir = e.key === 'ArrowUp' ? 1 : -1;
      const modifier = e.shiftKey ? 0.1 : e.altKey ? 10 : 1;
      setDraft(null);
      commit(safeValue + (Number(step) || 1) * modifier * dir);
    }
  };

  const displayValue =
    draft !== null
      ? draft
      : resolvedPrecision > 0
        ? String(Number(safeValue.toFixed(resolvedPrecision)))
        : String(Math.round(safeValue));

  const classes = [
    'ps-scrub',
    `ps-scrub--${size}`,
    dragging && 'is-dragging',
    disabled && 'is-disabled',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} style={style}>
      {label !== undefined && label !== null && (
        <span
          className={`ps-scrub__label${labelClassName ? ` ${labelClassName}` : ''}`}
          title={
            defaultValue !== undefined
              ? 'Drag to scrub (Shift: 0.1x, Alt: 10x). Double-click to reset.'
              : 'Drag to scrub (Shift: 0.1x, Alt: 10x)'
          }
          onPointerDown={handleLabelPointerDown}
          onDoubleClick={handleLabelDoubleClick}
        >
          {label}
        </span>
      )}
      <input
        id={id}
        type="number"
        className="ps-scrub__input"
        aria-label={ariaLabel || (typeof label === 'string' ? label : undefined)}
        value={displayValue}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={handleInputChange}
        onBlur={handleInputBlur}
        onKeyDown={handleInputKeyDown}
      />
      {unit && <span className="ps-scrub__unit">{unit}</span>}
    </div>
  );
}
