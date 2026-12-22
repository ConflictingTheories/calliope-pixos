import { useCallback, useEffect, useRef } from 'react';

/**
 * Uniform Global Undo/Redo (`Cmd+Z` / `Cmd+Shift+Z`) Command-Stack Contract.
 *
 * Any Studio tool (Game Database, Menu Editor, HUD Editor, VFX Skill Editor,
 * Tileset Studio, Cutscene Director, etc.) can call `useToolUndoScope` to
 * bind its local snapshot stack directly into the Shell's unified `CommandBus`.
 *
 * @param {object} params
 * @param {object|null} params.bus - Studio CommandBus instance
 * @param {string} params.scopeId - Stable tab/tool scope identifier
 * @param {string} params.scopeLabel - Human-readable scope name shown in History popover
 * @param {any} params.state - Current tool document state
 * @param {(nextState: any) => void} params.setState - State setter invoked on undo/redo
 * @param {number} [params.maxDepth=100] - Maximum history entries retained
 * @returns {{ pushSnapshot: (prevState: any, label?: string) => void, clearHistory: () => void }}
 */
export function useToolUndoScope({ bus, scopeId, scopeLabel, state, setState, maxDepth = 100 }) {
  const undoStackRef = useRef([]);
  const redoStackRef = useRef([]);
  const stateRef = useRef(state);
  stateRef.current = state;
  const setStateRef = useRef(setState);
  setStateRef.current = setState;

  const notifyBus = useCallback(() => {
    if (bus && typeof bus.emit === 'function') {
      bus.emit('changed', { scopeId });
    }
  }, [bus, scopeId]);

  const pushSnapshot = useCallback(
    (prevState, label = `${scopeLabel} edit`) => {
      undoStackRef.current.push({
        id: `${scopeId}_u_${Date.now()}_${undoStackRef.current.length}`,
        snapshot: prevState,
        label,
        timestamp: Date.now(),
      });
      if (undoStackRef.current.length > maxDepth) {
        undoStackRef.current.shift();
      }
      redoStackRef.current = [];
      notifyBus();
    },
    [scopeId, scopeLabel, maxDepth, notifyBus]
  );

  const clearHistory = useCallback(() => {
    undoStackRef.current = [];
    redoStackRef.current = [];
    notifyBus();
  }, [notifyBus]);

  useEffect(() => {
    if (!bus || !scopeId) return undefined;
    const handler = {
      scopeLabel,
      canUndo: () => undoStackRef.current.length > 0,
      canRedo: () => redoStackRef.current.length > 0,
      getUndoLabel: () => undoStackRef.current[undoStackRef.current.length - 1]?.label || null,
      getRedoLabel: () => redoStackRef.current[redoStackRef.current.length - 1]?.label || null,
      getUndoEntries: () => [...undoStackRef.current].reverse(),
      getRedoEntries: () => [...redoStackRef.current].reverse(),
      undo: () => {
        const entry = undoStackRef.current.pop();
        if (!entry) return false;
        redoStackRef.current.push({
          ...entry,
          snapshot: stateRef.current,
        });
        setStateRef.current?.(entry.snapshot);
        notifyBus();
        return true;
      },
      redo: () => {
        const entry = redoStackRef.current.pop();
        if (!entry) return false;
        undoStackRef.current.push({
          ...entry,
          snapshot: stateRef.current,
        });
        setStateRef.current?.(entry.snapshot);
        notifyBus();
        return true;
      },
    };

    if (typeof bus.registerUndoHandler === 'function') {
      return bus.registerUndoHandler(scopeId, handler);
    }
    return undefined;
  }, [bus, scopeId, scopeLabel, notifyBus]);

  return { pushSnapshot, clearHistory };
}

export default useToolUndoScope;
