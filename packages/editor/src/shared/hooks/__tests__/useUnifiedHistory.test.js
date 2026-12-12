import { describe, it, expect, vi } from 'vitest';
import { CommandBus } from '../../../core/commands/commandBus.js';
import { ProjectStore } from '../../../core/project/projectStore.js';
import { InMemoryProjectRepository } from '../../../core/project/repository.js';
import { createIntentTransactionManager } from '../../../intents/intentTransaction.js';
import { resolveUnifiedHistoryState } from '../useUnifiedHistory.js';

function makeEnv() {
  const repo = new InMemoryProjectRepository();
  const store = new ProjectStore(repo);
  const bus = new CommandBus(store);
  const intentTx = createIntentTransactionManager();
  return { repo, store, bus, intentTx };
}

describe('resolveUnifiedHistoryState (ED-03)', () => {
  it('returns empty state when all three stacks are empty', () => {
    const { bus, intentTx } = makeEnv();
    const state = resolveUnifiedHistoryState({ bus, intentTx });
    expect(state).toEqual({
      canUndo: false,
      canRedo: false,
      undoLabel: null,
      redoLabel: null,
      undoSource: null,
      redoSource: null,
    });
  });

  it('gives focused tool undo handler highest precedence when it can undo', () => {
    const { bus, intentTx } = makeEnv();
    bus.execute({
      name: 'doc.edit',
      documents: [],
      label: 'Global edit',
      do: () => {},
      undo: () => {},
    });
    bus.setUndoHandler({
      canUndo: () => true,
      canRedo: () => false,
      getUndoLabel: () => 'Paint tiles',
      getRedoLabel: () => null,
      undo: () => true,
      redo: () => false,
    });

    const state = resolveUnifiedHistoryState({ bus, intentTx });
    expect(state.canUndo).toBe(true);
    expect(state.undoSource).toBe('tool');
    expect(state.undoLabel).toBe('Paint tiles');
  });

  it('falls through to intentTransaction when focused tool cannot undo', async () => {
    const { bus, intentTx } = makeEnv();
    const files = new Map();
    await intentTx.execute({
      label: 'New NPC: Elder',
      touchedPaths: ['scripts/elder.pxc'],
      readFile: async p => files.get(p) ?? null,
      writeFile: async (p, c) => files.set(p, c),
      removeFile: async p => files.delete(p),
      apply: async () => {
        files.set('scripts/elder.pxc', 'say "hi"');
      },
    });

    bus.setUndoHandler({
      canUndo: () => false,
      canRedo: () => false,
      undo: () => false,
      redo: () => false,
    });

    const state = resolveUnifiedHistoryState({ bus, intentTx });
    expect(state.canUndo).toBe(true);
    expect(state.undoSource).toBe('intent');
    expect(state.undoLabel).toBe('New NPC: Elder');
  });

  it('notifies intentTransaction subscribers on execute, undo, redo, and clear', async () => {
    const intentTx = createIntentTransactionManager();
    const listener = vi.fn();
    const unsub = intentTx.subscribe(listener);

    const files = new Map();
    await intentTx.execute({
      label: 'New Room: Tavern',
      touchedPaths: ['maps/tavern.json'],
      readFile: async p => files.get(p) ?? null,
      writeFile: async (p, c) => files.set(p, c),
      removeFile: async p => files.delete(p),
      apply: async () => files.set('maps/tavern.json', '{}'),
    });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0][0]).toMatchObject({
      canUndo: true,
      canRedo: false,
      undoLabel: 'New Room: Tavern',
    });

    await intentTx.undo({
      writeFile: async (p, c) => files.set(p, c),
      removeFile: async p => files.delete(p),
    });
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener.mock.calls[1][0]).toMatchObject({
      canUndo: false,
      canRedo: true,
      redoLabel: 'New Room: Tavern',
    });

    await intentTx.redo({
      writeFile: async (p, c) => files.set(p, c),
      removeFile: async p => files.delete(p),
    });
    expect(listener).toHaveBeenCalledTimes(3);

    intentTx.clear();
    expect(listener).toHaveBeenCalledTimes(4);
    expect(listener.mock.calls[3][0]).toMatchObject({ canUndo: false, canRedo: false });

    unsub();
  });
});
