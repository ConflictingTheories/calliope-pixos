/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – ResizablePanel
 * Generic resizable panel wrapper. Renders children in a fixed-width
 * flex child with a drag handle on one edge. Width persists to
 * localStorage so the layout survives reloads.
 */

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import { createBooleanMachine } from '../shared/stateMachine.js';
import { useMachine } from '../shared/hooks/useMachine.js';
import './ResizablePanel.css';

/**
 * Resizable panel with drag handle.
 * @param {{ id: string, initialWidth?: number, minWidth?: number, maxWidth?: number, [key: string]: any }} props
 * @param {string} props.id - Unique panel ID (localStorage key: `px-panel-width:<id>`)
 * @param {number} props.initialWidth - Default width in px
 * @param {number} props.minWidth - Minimum width in px
 * @param {number} props.maxWidth - Maximum width in px
 * @param {React.ReactNode} props.children - Panel content
 * @param {Function} [props.onResize] - Called with new width after drag ends
 * @param {'right'|'left'} [props.handleSide] - Which edge the handle sits on (default 'right')
 * @param {string} [props.className] - Extra class names
 * @returns {JSX.Element}
 */
export function ResizablePanel({
  id,
  initialWidth = 220,
  minWidth = 160,
  maxWidth = 400,
  children,
  onResize,
  handleSide = 'right',
  className = '',
}) {
  const storageKey = `px-panel-width:${id}`;

  const [width, setWidth] = useState(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      const parsed = saved ? parseInt(saved, 10) : NaN;
      if (!Number.isNaN(parsed)) {
        return Math.min(Math.max(parsed, minWidth), maxWidth);
      }
    } catch {
      // localStorage unavailable — fall through to initialWidth
    }
    return initialWidth;
  });

  const dragMachine = useMemo(
    () => createBooleanMachine({ idleState: 'idle', activeState: 'dragging' }),
    []
  );
  const { state: dragStatus, send: sendDrag } = useMachine(dragMachine);
  const isDragging = dragStatus === 'dragging';
  const dragState = useRef({ startX: 0, startWidth: 0 });

  const handleMouseDown = useCallback(
    e => {
      e.preventDefault();
      dragState.current = { startX: e.clientX, startWidth: width };
      sendDrag('ACTIVATE');
    },
    [width, sendDrag]
  );

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseUp = () => {
      sendDrag('DEACTIVATE');
      const finalWidth = dragState.currentWidth ?? width;
      try {
        window.localStorage.setItem(storageKey, String(finalWidth));
      } catch {
        // ignore storage failures
      }
      if (onResize) onResize(finalWidth);
    };

    // Track latest width for persistence without stale closure
    const syncWidth = e => {
      const dx = e.clientX - dragState.current.startX;
      const delta = handleSide === 'right' ? dx : -dx;
      const next = Math.min(Math.max(dragState.current.startWidth + delta, minWidth), maxWidth);
      dragState.currentWidth = next;
      setWidth(next);
    };

    document.addEventListener('mousemove', syncWidth);
    document.addEventListener('mouseup', handleMouseUp);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'ew-resize';

    return () => {
      document.removeEventListener('mousemove', syncWidth);
      document.removeEventListener('mouseup', handleMouseUp);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
  }, [isDragging]);

  // Persist on unmount as a safety net
  useEffect(() => {
    return () => {
      try {
        window.localStorage.setItem(storageKey, String(width));
      } catch {
        // ignore
      }
    };
  }, []);

  const persistWidth = useCallback(
    nextWidth => {
      try {
        window.localStorage.setItem(storageKey, String(nextWidth));
      } catch {
        // ignore storage failures
      }
      if (onResize) onResize(nextWidth);
    },
    [storageKey, onResize]
  );

  const handleKeyDown = useCallback(
    e => {
      const step = e.shiftKey ? 4 : 16;
      const sign = handleSide === 'right' ? 1 : -1;
      let next = null;
      if (e.key === 'ArrowRight') next = width + step * sign;
      else if (e.key === 'ArrowLeft') next = width - step * sign;
      else if (e.key === 'Home') next = minWidth;
      else if (e.key === 'End') next = maxWidth;
      else if (e.key === 'Enter' || e.key === ' ') next = initialWidth;
      if (next === null) return;
      e.preventDefault();
      const clamped = Math.min(Math.max(next, minWidth), maxWidth);
      setWidth(clamped);
      persistWidth(clamped);
    },
    [handleSide, width, minWidth, maxWidth, initialWidth, persistWidth]
  );

  const handleResetWidth = useCallback(() => {
    const clamped = Math.min(Math.max(initialWidth, minWidth), maxWidth);
    setWidth(clamped);
    persistWidth(clamped);
  }, [initialWidth, minWidth, maxWidth, persistWidth]);

  return (
    <div
      className={`resizable-panel ${className}`.trim()}
      style={{ width, minWidth, maxWidth, flexShrink: 0 }}
      data-panel-id={id}
    >
      <div className="resizable-panel__content">{children}</div>
      <div
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label={`Resize ${id || 'panel'} panel`}
        aria-valuenow={Math.round(width)}
        aria-valuemin={minWidth}
        aria-valuemax={maxWidth}
        className={`resizable-panel__handle resizable-panel__handle--${handleSide}${isDragging ? ' is-dragging' : ''}`}
        onMouseDown={handleMouseDown}
        onDoubleClick={handleResetWidth}
        onKeyDown={handleKeyDown}
        title="Drag to resize · Double-click to reset · Arrow keys when focused"
      />
    </div>
  );
}

ResizablePanel.propTypes = {
  id: PropTypes.string,
  initialWidth: PropTypes.number,
  minWidth: PropTypes.number,
  maxWidth: PropTypes.number,
  children: PropTypes.node,
  onResize: PropTypes.func,
  handleSide: PropTypes.string,
  className: PropTypes.string,
};

export default ResizablePanel;
