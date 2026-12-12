import { describe, it, expect, vi } from 'vitest';
import { MapHistoryStore } from '../useMapHistory.js';

describe('MapHistoryStore (ED-02)', () => {
  it('maintains a single synchronized history source for push, undo, redo, and replaceTop', () => {
    const store = new MapHistoryStore({ maxDepth: 10 });
    const listener = vi.fn();
    const unsub = store.subscribe(listener);

    expect(store.canUndo()).toBe(false);
    expect(store.canRedo()).toBe(false);

    store.reset({ cells: [['A']] }, 'Initial');
    expect(store.getSnapshot()).toMatchObject({
      index: 0,
      length: 1,
      canUndo: false,
      canRedo: false,
    });

    store.push({ cells: [['B']] }, { label: 'Paint grass' });
    expect(store.canUndo()).toBe(true);
    expect(store.getUndoLabel()).toBe('Paint grass');

    // Coalesce drag stroke with replaceTop
    store.push({ cells: [['B2']] }, { label: 'Paint grass', replaceTop: true });
    expect(store.getSnapshot().length).toBe(2);
    expect(store.getSnapshot().index).toBe(1);

    // Undo restores initial snapshot and exposes redo label
    const prev = store.undo();
    expect(prev).toEqual({ cells: [['A']] });
    expect(store.canUndo()).toBe(false);
    expect(store.canRedo()).toBe(true);
    expect(store.getRedoLabel()).toBe('Paint grass');

    // Redo restores coalesced stroke
    const next = store.redo();
    expect(next).toEqual({ cells: [['B2']] });
    expect(store.canUndo()).toBe(true);
    expect(store.canRedo()).toBe(false);

    // Pushing after undo truncates redo branch
    store.undo();
    store.push({ cells: [['C']] }, { label: 'Fill water' });
    expect(store.canRedo()).toBe(false);
    expect(store.getUndoLabel()).toBe('Fill water');
    expect(listener.mock.calls.length).toBeGreaterThanOrEqual(6);

    unsub();
  });

  it('enforces maxDepth cap without losing consistency', () => {
    const store = new MapHistoryStore({ maxDepth: 3 });
    store.push({ step: 1 }, { label: 'Step 1' });
    store.push({ step: 2 }, { label: 'Step 2' });
    store.push({ step: 3 }, { label: 'Step 3' });
    store.push({ step: 4 }, { label: 'Step 4' });

    expect(store.getSnapshot().length).toBe(3);
    expect(store.getSnapshot().index).toBe(2);
    expect(store.undo()).toEqual({ step: 3 });
    expect(store.undo()).toEqual({ step: 2 });
    expect(store.undo()).toBeNull();
  });
});
