/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Map Editor – Single History Store (ED-02)
 * ---------------------------------------------------------------
 * Eliminates the duplicated React state (`history`, `historyIndex`)
 * and mirrored refs (`historyRef`, `historyIndexRef`) previously kept
 * in `UnifiedMapEditor.jsx`.
 *
 * One immutable snapshot store drives both synchronous CommandBus /
 * keymap queries (`canUndo`, `canRedo`, `getUndoLabel`, `getRedoLabel`)
 * and React rendering via `useSyncExternalStore`, so the UI and stack
 * can never drift out of sync.
 */

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';

const DEFAULT_MAX_DEPTH = 100;

/**
 * Self-contained single-source history store (also usable in unit tests
 * outside React).
 */
export class MapHistoryStore {
  /**
   * Creates a new MapHistoryStore instance.
   * @param {{ maxDepth?: any }} [options] - Options object.
   */
  constructor({ maxDepth = DEFAULT_MAX_DEPTH } = {}) {
    this.maxDepth = maxDepth;
    this.entries = [];
    this.index = -1;
    this.listeners = new Set();
    this._snapshot = this._buildSnapshot();
  }

  /**
   * Builds snapshot.
   * @returns {*}
   */
  _buildSnapshot() {
    const canUndo = this.index > 0;
    const canRedo = this.index >= 0 && this.index < this.entries.length - 1;
    const undoLabel = canUndo ? this.entries[this.index]?.label || 'Map edit' : null;
    const redoLabel = canRedo ? this.entries[this.index + 1]?.label || 'Map edit' : null;
    return Object.freeze({
      index: this.index,
      length: this.entries.length,
      canUndo,
      canRedo,
      undoLabel,
      redoLabel,
    });
  }

  /**
   * Executes notify.
   */
  _notify() {
    this._snapshot = this._buildSnapshot();
    for (const fn of [...this.listeners]) {
      fn();
    }
  }

  subscribe = listener => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this._snapshot;

  /**
   * Push a new map snapshot (or replace top when coalescing drag strokes).
   * @param {object} snapshot
   * @param {{ label?: string, replaceTop?: boolean }} [options]
   * @returns {*}
   */
  push(snapshot, options = {}) {
    const label = options.label || 'Map edit';
    const entry = { snapshot, label };
    let nextEntries;
    if (options.replaceTop && this.index > 0) {
      nextEntries = [...this.entries.slice(0, this.index), entry];
    } else {
      nextEntries = this.entries.slice(0, this.index + 1);
      nextEntries.push(entry);
    }
    if (nextEntries.length > this.maxDepth) {
      nextEntries = nextEntries.slice(nextEntries.length - this.maxDepth);
    }
    this.entries = nextEntries;
    this.index = nextEntries.length - 1;
    this._notify();
    return this._snapshot;
  }

  /**
   * Reset history to a single initial snapshot (e.g. when loading a new map).
   * @param {*} [initialSnapshot] - Initial snapshot.
   * @param {string} [label] - Label.
   * @returns {*}
   */
  reset(initialSnapshot = null, label = 'Load map') {
    if (initialSnapshot) {
      this.entries = [{ snapshot: initialSnapshot, label }];
      this.index = 0;
    } else {
      this.entries = [];
      this.index = -1;
    }
    this._notify();
    return this._snapshot;
  }

  /**
   * Step backward one entry; returns the restored snapshot or null.
   * @returns {*|null}
   */
  undo() {
    if (this.index <= 0) return null;
    this.index -= 1;
    const restored = this.entries[this.index]?.snapshot ?? null;
    this._notify();
    return restored;
  }

  /**
   * Step forward one entry; returns the restored snapshot or null.
   * @returns {*|null}
   */
  redo() {
    if (this.index < 0 || this.index >= this.entries.length - 1) return null;
    this.index += 1;
    const restored = this.entries[this.index]?.snapshot ?? null;
    this._notify();
    return restored;
  }

  /**
   * Checks whether undo.
   * @returns {boolean}
   */
  canUndo() {
    return this.index > 0;
  }

  /**
   * Checks whether redo.
   * @returns {boolean}
   */
  canRedo() {
    return this.index >= 0 && this.index < this.entries.length - 1;
  }

  /**
   * Gets undo label.
   * @returns {*}
   */
  getUndoLabel() {
    return this._snapshot.undoLabel;
  }

  /**
   * Gets redo label.
   * @returns {*}
   */
  getRedoLabel() {
    return this._snapshot.redoLabel;
  }

  /**
   * Gets undo entries.
   * @returns {Array<any>}
   */
  getUndoEntries() {
    if (this.index <= 0) return [];
    const out = [];
    for (let i = this.index; i >= 1; i -= 1) {
      out.push({ id: `map_u_${i}`, label: this.entries[i]?.label || 'Map edit' });
    }
    return out;
  }

  /**
   * Gets redo entries.
   * @returns {Array<any>}
   */
  getRedoEntries() {
    if (this.index < 0 || this.index >= this.entries.length - 1) return [];
    const out = [];
    for (let i = this.index + 1; i < this.entries.length; i += 1) {
      out.push({ id: `map_r_${i}`, label: this.entries[i]?.label || 'Map edit' });
    }
    return out;
  }
}

/**
 * React hook wrapping `MapHistoryStore` and registering the map editor's
 * undo/redo handler with the shell CommandBus.
 *
 * @param {object} params
 * @param {(snapshot: object) => void} params.onRestore
 * @param {(handler: object|null) => void} [params.onRegisterUndoHandler]
 * @param {number} [params.maxDepth]
 * @returns {Record<string, any>}
 */
export function useMapHistory({ onRestore, onRegisterUndoHandler, maxDepth = DEFAULT_MAX_DEPTH }) {
  const store = useMemo(() => new MapHistoryStore({ maxDepth }), [maxDepth]);
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  const onRestoreRef = useRef(onRestore);
  onRestoreRef.current = onRestore;
  const onRegisterRef = useRef(onRegisterUndoHandler);
  onRegisterRef.current = onRegisterUndoHandler;

  const undo = useCallback(() => {
    const restored = store.undo();
    if (!restored) return false;
    onRestoreRef.current?.(restored);
    return true;
  }, [store]);

  const redo = useCallback(() => {
    const restored = store.redo();
    if (!restored) return false;
    onRestoreRef.current?.(restored);
    return true;
  }, [store]);

  const push = useCallback(
    (entrySnapshot, options) => {
      store.push(entrySnapshot, options);
    },
    [store]
  );

  const reset = useCallback(
    (initialSnapshot, label) => {
      store.reset(initialSnapshot, label);
    },
    [store]
  );

  // Register this editor's undo/redo as the active shell handler while mounted.
  useEffect(() => {
    const handler = {
      scopeLabel: 'Map Editor',
      undo: () => undo(),
      redo: () => redo(),
      getUndoLabel: () => store.getUndoLabel() || 'Map edit',
      getRedoLabel: () => store.getRedoLabel() || 'Map edit',
      canUndo: () => store.canUndo(),
      canRedo: () => store.canRedo(),
      getUndoEntries: () => store.getUndoEntries(),
      getRedoEntries: () => store.getRedoEntries(),
      subscribe: store.subscribe,
    };
    onRegisterRef.current?.(handler);
    return () => onRegisterRef.current?.(null);
  }, [store, undo, redo]);

  return {
    store,
    index: snapshot.index,
    length: snapshot.length,
    canUndo: snapshot.canUndo,
    canRedo: snapshot.canRedo,
    undoLabel: snapshot.undoLabel,
    redoLabel: snapshot.redoLabel,
    push,
    reset,
    undo,
    redo,
  };
}
