/**
 * Unified cross-asset transaction manager for PixoSpritz Studio intent verbs.
 *
 * Captures pre-mutation snapshots of all files touched by an intent
 * (New NPC, New Room, New Portal, New Quest), rolls back automatically if
 * execution fails partway through, and supports atomic single-step Undo / Redo.
 * @param {{ maxEntries?: number }} [options] - Options object.
 * @returns {Record<string, any>}
 */

export function createIntentTransactionManager({ maxEntries = 20 } = {}) {
  const undoStack = [];
  const redoStack = [];
  const listeners = new Set();
  let seq = 0;

  /**
   * Executes notify.
   */
  function notify() {
    const snapshot = {
      canUndo: undoStack.length > 0,
      canRedo: redoStack.length > 0,
      undoLabel: undoStack.length > 0 ? undoStack[undoStack.length - 1].label : null,
      redoLabel: redoStack.length > 0 ? redoStack[redoStack.length - 1].label : null,
    };
    for (const fn of [...listeners]) {
      try {
        fn(snapshot);
      } catch {
        /* listener errors must not break transaction state */
      }
    }
  }

  /**
   * Executes restore changes.
   * @param {*} changes - Changes.
   * @param {{ writeFile: any, removeFile: any }} options - Options object.
   * @returns {Promise<void>}
   */
  async function restoreChanges(changes, { writeFile, removeFile }) {
    for (let i = changes.length - 1; i >= 0; i -= 1) {
      const change = changes[i];
      if (change.existed) {
        await writeFile(change.path, change.previousContent);
      } else {
        await removeFile(change.path);
      }
    }
  }

  /**
   * Executes replay changes.
   * @param {*} changes - Changes.
   * @param {{ writeFile: any, removeFile: any }} options - Options object.
   * @returns {Promise<void>}
   */
  async function replayChanges(changes, { writeFile, removeFile }) {
    for (const change of changes) {
      if (change.nextContent !== null && change.nextContent !== undefined) {
        await writeFile(change.path, change.nextContent);
      } else {
        await removeFile(change.path);
      }
    }
  }

  return {
    subscribe(listener) {
      if (typeof listener !== 'function') return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /**
     * Snapshot `touchedPaths`, run `apply()`, and record an undoable transaction.
     * Automatically rolls back to pre-mutation snapshots if `apply()` throws.
     */
    async execute({ label, touchedPaths = [], readFile, writeFile, removeFile, apply }) {
      const uniquePaths = Array.from(new Set(touchedPaths.filter(Boolean)));
      const snapshots = [];
      for (const path of uniquePaths) {
        const previousContent = await readFile(path);
        snapshots.push({
          path,
          existed: previousContent !== null && previousContent !== undefined,
          previousContent: previousContent ?? null,
          nextContent: null,
        });
      }

      let result;
      try {
        result = await apply();
      } catch (err) {
        try {
          await restoreChanges(snapshots, { writeFile, removeFile });
        } catch {
          /* best-effort rollback */
        }
        throw err;
      }

      for (const snap of snapshots) {
        snap.nextContent = await readFile(snap.path);
      }

      seq += 1;
      const transaction = {
        id: `intent_tx_${seq}`,
        label: String(label || 'Intent action'),
        timestamp: Date.now(),
        changes: snapshots,
      };
      undoStack.push(transaction);
      if (undoStack.length > maxEntries) {
        undoStack.shift();
      }
      redoStack.length = 0;
      notify();
      return { transaction, result };
    },

    async undo({ writeFile, removeFile }) {
      const tx = undoStack.pop();
      if (!tx) return null;
      await restoreChanges(tx.changes, { writeFile, removeFile });
      redoStack.push(tx);
      notify();
      return tx;
    },

    async redo({ writeFile, removeFile }) {
      const tx = redoStack.pop();
      if (!tx) return null;
      await replayChanges(tx.changes, { writeFile, removeFile });
      undoStack.push(tx);
      notify();
      return tx;
    },

    canUndo() {
      return undoStack.length > 0;
    },

    canRedo() {
      return redoStack.length > 0;
    },

    peekUndo() {
      return undoStack.length > 0 ? undoStack[undoStack.length - 1] : null;
    },

    peekRedo() {
      return redoStack.length > 0 ? redoStack[redoStack.length - 1] : null;
    },

    getEntries() {
      return {
        undo: [...undoStack].reverse().map(tx => ({
          id: tx.id,
          label: tx.label,
          timestamp: tx.timestamp,
          fileCount: tx.changes?.length || 0,
        })),
        redo: [...redoStack].reverse().map(tx => ({
          id: tx.id,
          label: tx.label,
          timestamp: tx.timestamp,
          fileCount: tx.changes?.length || 0,
        })),
      };
    },

    clear() {
      undoStack.length = 0;
      redoStack.length = 0;
      notify();
    },
  };
}
