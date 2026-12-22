import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';

const DEFAULT_MAX_HISTORY = 100;

/**
 * Clones value safely, falling back to JSON round-trip (or original reference)
 * if `structuredClone` encounters non-cloneable values like functions or DOM nodes.
 * @param {*} value - Value.
 * @returns {*}
 */
function cloneValue(value) {
  if (value === undefined || value === null || typeof value !== 'object') return value;
  if (typeof globalThis.structuredClone === 'function') {
    try {
      return globalThis.structuredClone(value);
    } catch {
      // Fall through to JSON fallback for non-cloneable properties
    }
  }
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return value;
  }
}

/**
 * Pushes trimmed.
 * @param {Array} entries - Entries.
 * @param {number} index - Index.
 * @param {*} snapshot - Snapshot.
 * @param {*} maxHistory - Max history.
 * @returns {string}
 */
function pushTrimmed(entries, index, snapshot, maxHistory) {
  const base = entries.slice(0, index + 1);
  base.push(snapshot);
  const maxEntries = maxHistory || DEFAULT_MAX_HISTORY;
  const trimmed = base.length > maxEntries ? base.slice(base.length - maxEntries) : base;
  return trimmed;
}

/**
 * @param {{ hasDraft?: boolean, draft?: any, entries?: any, index?: number }} state - State.
 * @param {string} action - Action.
 * @returns {{ entries: Array<any>, index: number, draft: undefined, hasDraft: boolean }|{ draft: any, hasDraft: boolean }|{ entries: any, index: number, draft: undefined, hasDraft: boolean }}
 */
function historyReducer(state, action) {
  switch (action.type) {
    case 'RESET': {
      const snapshot = cloneValue(action.value);
      return {
        entries: [snapshot],
        index: 0,
        draft: undefined,
        hasDraft: false,
      };
    }
    case 'DRAFT': {
      return {
        ...state,
        draft: cloneValue(action.value),
        hasDraft: true,
      };
    }
    case 'PUSH': {
      const hasExplicit = 'value' in action && action.value !== undefined;
      if (!hasExplicit && !state.hasDraft) return state;
      const snapshot = hasExplicit ? cloneValue(action.value) : cloneValue(state.draft);
      const trimmed = pushTrimmed(state.entries, state.index, snapshot, action.maxHistory);
      return {
        entries: trimmed,
        index: trimmed.length - 1,
        draft: undefined,
        hasDraft: false,
      };
    }
    case 'FLUSH_AND_UNDO': {
      if (state.hasDraft) {
        const trimmed = pushTrimmed(
          state.entries,
          state.index,
          cloneValue(state.draft),
          action.maxHistory
        );
        return {
          entries: trimmed,
          index: Math.max(0, trimmed.length - 2),
          draft: undefined,
          hasDraft: false,
        };
      }
      if (state.index <= 0) return state;
      return {
        ...state,
        index: state.index - 1,
        draft: undefined,
        hasDraft: false,
      };
    }
    case 'REDO': {
      if (state.hasDraft || state.index >= state.entries.length - 1) return state;
      return {
        ...state,
        index: state.index + 1,
        draft: undefined,
        hasDraft: false,
      };
    }
    default:
      return state;
  }
}

/**
 * React StrictMode-safe undo/redo history hook with debounced draft commits.
 * Keeps `entries`, `index`, and uncommitted `draft` in a single pure reducer so
 * debounced typing never overwrites pre-edit history snapshots and immediate
 * undo/redo resolves synchronously.
 *
 * @template T
 * @param {T} initialValue
 * @param {{ maxHistory?: number, debounceMs?: number }} [options]
 * @returns {Record<string, any>}
 */
export function useUndoHistory(initialValue, options = {}) {
  const { maxHistory = DEFAULT_MAX_HISTORY, debounceMs = 0 } = options;

  const [state, dispatch] = useReducer(historyReducer, initialValue, init => ({
    entries: [cloneValue(init)],
    index: 0,
    draft: undefined,
    hasDraft: false,
  }));

  const stateRef = useRef(state);
  const debounceTimerRef = useRef(null);

  const applyAction = useCallback(action => {
    const nextState = historyReducer(stateRef.current, action);
    stateRef.current = nextState;
    dispatch(action);
    return nextState;
  }, []);

  const clearDebounce = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  const flushPending = useCallback(() => {
    clearDebounce();
    if (stateRef.current.hasDraft) {
      applyAction({ type: 'PUSH', maxHistory });
    }
  }, [applyAction, clearDebounce, maxHistory]);

  useEffect(() => {
    return () => {
      clearDebounce();
    };
  }, [clearDebounce]);

  const current = state.hasDraft ? state.draft : state.entries[state.index];

  const commit = useCallback(
    (nextValueOrUpdater, { debounced = false } = {}) => {
      const s = stateRef.current;
      const prev = s.hasDraft ? s.draft : s.entries[s.index];
      const nextValue =
        typeof nextValueOrUpdater === 'function'
          ? nextValueOrUpdater(cloneValue(prev))
          : nextValueOrUpdater;

      clearDebounce();
      if (debounced && debounceMs > 0) {
        applyAction({ type: 'DRAFT', value: nextValue });
        debounceTimerRef.current = setTimeout(() => {
          debounceTimerRef.current = null;
          if (stateRef.current.hasDraft) {
            applyAction({ type: 'PUSH', maxHistory });
          }
        }, debounceMs);
      } else {
        applyAction({ type: 'PUSH', value: nextValue, maxHistory });
      }
      return nextValue;
    },
    [applyAction, clearDebounce, debounceMs, maxHistory]
  );

  const reset = useCallback(
    nextValue => {
      clearDebounce();
      applyAction({ type: 'RESET', value: nextValue });
    },
    [applyAction, clearDebounce]
  );

  const undo = useCallback(() => {
    clearDebounce();
    const s = stateRef.current;
    if (!s.hasDraft && s.index <= 0) return null;
    const nextState = applyAction({ type: 'FLUSH_AND_UNDO', maxHistory });
    return cloneValue(nextState.entries[nextState.index]);
  }, [applyAction, clearDebounce, maxHistory]);

  const redo = useCallback(() => {
    clearDebounce();
    const s = stateRef.current;
    if (s.hasDraft || s.index >= s.entries.length - 1) return null;
    const nextState = applyAction({ type: 'REDO' });
    return cloneValue(nextState.entries[nextState.index]);
  }, [applyAction, clearDebounce]);

  const canUndo = state.hasDraft || state.index > 0;
  const canRedo = !state.hasDraft && state.index < state.entries.length - 1;

  return useMemo(
    () => ({
      current,
      entries: state.entries,
      index: state.index,
      canUndo,
      canRedo,
      commit,
      reset,
      undo,
      redo,
      flushPending,
    }),
    [current, state.entries, state.index, canUndo, canRedo, commit, reset, undo, redo, flushPending]
  );
}

export default useUndoHistory;
