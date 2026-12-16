/*
 * ---------------------------------------------------------------
 *   PixoSpritz – Editor – Per-Tool Undo Handler Registration (ED-03)
 * ---------------------------------------------------------------
 * Connects a tool's local undo/redo state to the shell's tab-scoped
 * CommandBus registry so Ctrl+Z / Ctrl+Shift+Z, topbar labels, and
 * the unified History popover stay live and deterministic.
 */

import { useEffect, useRef } from 'react';

/**
 * React hook that manages tool undo registration.
 * @param {((handler: object|null) => void)|null|undefined} onRegisterUndoHandler
 * @param {object} config
 * @param {string} config.scopeLabel
 * @param {boolean} config.canUndo
 * @param {boolean} config.canRedo
 * @param {string|null} [config.undoLabel]
 * @param {string|null} [config.redoLabel]
 * @param {Array<{ id: string, label: string }>} [config.undoEntries]
 * @param {Array<{ id: string, label: string }>} [config.redoEntries]
 * @param {() => void} config.undo
 * @param {() => void} config.redo
 */
export function useToolUndoRegistration(
  onRegisterUndoHandler,
  {
    scopeLabel = 'Active Tool',
    canUndo = false,
    canRedo = false,
    undoLabel = null,
    redoLabel = null,
    undoEntries = [],
    redoEntries = [],
    undo,
    redo,
  }
) {
  const stateRef = useRef({
    scopeLabel,
    canUndo,
    canRedo,
    undoLabel,
    redoLabel,
    undoEntries,
    redoEntries,
    undo,
    redo,
  });
  stateRef.current = {
    scopeLabel,
    canUndo,
    canRedo,
    undoLabel,
    redoLabel,
    undoEntries,
    redoEntries,
    undo,
    redo,
  };

  const listenersRef = useRef(new Set());
  const onRegisterRef = useRef(onRegisterUndoHandler);
  onRegisterRef.current = onRegisterUndoHandler;

  useEffect(() => {
    if (typeof onRegisterRef.current !== 'function') return undefined;
    const handler = {
      get scopeLabel() {
        return stateRef.current.scopeLabel;
      },
      canUndo: () => Boolean(stateRef.current.canUndo),
      canRedo: () => Boolean(stateRef.current.canRedo),
      getUndoLabel: () => (stateRef.current.canUndo ? stateRef.current.undoLabel || null : null),
      getRedoLabel: () => (stateRef.current.canRedo ? stateRef.current.redoLabel || null : null),
      getUndoEntries: () => stateRef.current.undoEntries || [],
      getRedoEntries: () => stateRef.current.redoEntries || [],
      undo: () => {
        if (!stateRef.current.canUndo) return false;
        stateRef.current.undo?.();
        return true;
      },
      redo: () => {
        if (!stateRef.current.canRedo) return false;
        stateRef.current.redo?.();
        return true;
      },
      subscribe: listener => {
        if (typeof listener !== 'function') return () => {};
        listenersRef.current.add(listener);
        return () => listenersRef.current.delete(listener);
      },
    };
    onRegisterRef.current(handler);
    return () => onRegisterRef.current?.(null);
  }, []);

  // Notify subscribed shell listeners whenever stack state changes
  const undoCount = undoEntries.length;
  const redoCount = redoEntries.length;
  useEffect(() => {
    for (const fn of [...listenersRef.current]) {
      try {
        fn();
      } catch {
        /* ignore subscriber errors */
      }
    }
  }, [canUndo, canRedo, undoLabel, redoLabel, undoCount, redoCount, scopeLabel]);
}

export default useToolUndoRegistration;
