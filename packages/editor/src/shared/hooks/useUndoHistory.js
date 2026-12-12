import { useCallback, useEffect, useReducer, useRef } from 'react';

const DEFAULT_MAX_HISTORY = 100;

function cloneValue(value) {
  if (typeof globalThis.structuredClone === 'function') {
    try {
      return globalThis.structuredClone(value);
    } catch {
      // Fallback for non-cloneable values
    }
  }
  return JSON.parse(JSON.stringify(value));
}

function historyReducer(state, action) {
  switch (action.type) {
    case 'RESET': {
      const snapshot = cloneValue(action.value);
      return {
        entries: [snapshot],
        index: 0,
      };
    }
    case 'PUSH': {
      const snapshot = cloneValue(action.value);
      const base = state.entries.slice(0, state.index + 1);
      base.push(snapshot);
      const maxEntries = action.maxHistory || DEFAULT_MAX_HISTORY;
      const trimmed =
        base.length > maxEntries ? base.slice(base.length - maxEntries) : base;
      return {
        entries: trimmed,
        index: trimmed.length - 1,
      };
    }
    case 'REPLACE_CURRENT': {
      const snapshot = cloneValue(action.value);
      const nextEntries = state.entries.slice();
      nextEntries[state.index] = snapshot;
      return {
        entries: nextEntries,
        index: state.index,
      };
    }
    case 'UNDO': {
      if (state.index <= 0) return state;
      return {
        ...state,
        index: state.index - 1,
      };
    }
    case 'REDO': {
      if (state.index >= state.entries.length - 1) return state;
      return {
        ...state,
        index: state.index + 1,
      };
    }
    default:
      return state;
  }
}

/**
 * React StrictMode-safe undo/redo history hook with optional debounced commits.
 * Keeps `entries` and `index` in a single atomic reducer to avoid double-invocation
 * bugs caused by calling nested state setters inside updater callbacks.
 *
 * @template T
 * @param {T} initialValue
 * @param {{ maxHistory?: number, debounceMs?: number }} [options]
 */
export function useUndoHistory(initialValue, options = {}) {
  const { maxHistory = DEFAULT_MAX_HISTORY, debounceMs = 0 } = options;

  const [state, dispatch] = useReducer(historyReducer, initialValue, (init) => ({
    entries: [cloneValue(init)],
    index: 0,
  }));

  const stateRef = useRef(state);
  stateRef.current = state;

  const debounceTimerRef = useRef(null);
  const pendingValueRef = useRef(null);

  const flushPending = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (pendingValueRef.current !== null) {
      const val = pendingValueRef.current;
      pendingValueRef.current = null;
      dispatch({ type: 'PUSH', value: val, maxHistory });
    }
  }, [maxHistory]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const current = state.entries[state.index];

  const commit = useCallback(
    (nextValueOrUpdater, { debounced = false } = {}) => {
      const prev =
        pendingValueRef.current !== null
          ? pendingValueRef.current
          : stateRef.current.entries[stateRef.current.index];
      const nextValue =
        typeof nextValueOrUpdater === 'function'
          ? nextValueOrUpdater(cloneValue(prev))
          : nextValueOrUpdater;

      if (debounced && debounceMs > 0) {
        pendingValueRef.current = cloneValue(nextValue);
        dispatch({ type: 'REPLACE_CURRENT', value: nextValue });
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
        }
        debounceTimerRef.current = setTimeout(() => {
          debounceTimerRef.current = null;
          if (pendingValueRef.current !== null) {
            const committed = pendingValueRef.current;
            pendingValueRef.current = null;
            dispatch({ type: 'PUSH', value: committed, maxHistory });
          }
        }, debounceMs);
      } else {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        pendingValueRef.current = null;
        dispatch({ type: 'PUSH', value: nextValue, maxHistory });
      }
      return nextValue;
    },
    [debounceMs, maxHistory]
  );

  const reset = useCallback((nextValue) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    pendingValueRef.current = null;
    dispatch({ type: 'RESET', value: nextValue });
  }, []);

  const undo = useCallback(() => {
    flushPending();
    if (stateRef.current.index <= 0) return null;
    const prevValue = cloneValue(
      stateRef.current.entries[stateRef.current.index - 1]
    );
    dispatch({ type: 'UNDO' });
    return prevValue;
  }, [flushPending]);

  const redo = useCallback(() => {
    flushPending();
    if (stateRef.current.index >= stateRef.current.entries.length - 1) {
      return null;
    }
    const nextValue = cloneValue(
      stateRef.current.entries[stateRef.current.index + 1]
    );
    dispatch({ type: 'REDO' });
    return nextValue;
  }, [flushPending]);

  return {
    current,
    entries: state.entries,
    index: state.index,
    canUndo: state.index > 0,
    canRedo: state.index < state.entries.length - 1,
    commit,
    reset,
    undo,
    redo,
    flushPending,
  };
}

export default useUndoHistory;
