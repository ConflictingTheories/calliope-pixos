import { describe, it, expect, vi } from 'vitest';
import { CommandBus } from '../../../core/commands/commandBus.js';
import { ProjectStore } from '../../../core/project/projectStore.js';
import { InMemoryProjectRepository } from '../../../core/project/repository.js';
import { createIntentTransactionManager } from '../../../intents/intentTransaction.js';
import { resolveUnifiedHistoryStacks, resolveUnifiedHistoryState } from '../useUnifiedHistory.js';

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
    bus.registerUndoHandler('tab-map', {
      canUndo: () => true,
      canRedo: () => false,
      getUndoLabel: () => 'Paint tiles',
      getRedoLabel: () => null,
      undo: () => true,
      redo: () => false,
    });
    bus.setActiveUndoScope('tab-map');

    const state = resolveUnifiedHistoryState({ bus, intentTx });
    expect(state.canUndo).toBe(true);
    expect(state.undoSource).toBe('tool');
    expect(state.undoLabel).toBe('Paint tiles');
  });

  it('switches active tool undo handler deterministically when active tab scope changes', () => {
    const { bus, intentTx } = makeEnv();
    const mapUndo = vi.fn(() => true);
    const geomUndo = vi.fn(() => true);

    bus.registerUndoHandler('tab-map', {
      scopeLabel: 'Map Editor',
      canUndo: () => true,
      canRedo: () => false,
      getUndoLabel: () => 'Paint grass',
      getRedoLabel: () => null,
      getUndoEntries: () => [{ id: 'm1', label: 'Paint grass' }],
      getRedoEntries: () => [],
      undo: mapUndo,
      redo: () => false,
    });
    bus.registerUndoHandler('tab-geom', {
      scopeLabel: 'Geometry Editor 3D',
      canUndo: () => true,
      canRedo: () => false,
      getUndoLabel: () => 'Extrude face',
      getRedoLabel: () => null,
      getUndoEntries: () => [{ id: 'g1', label: 'Extrude face' }],
      getRedoEntries: () => [],
      undo: geomUndo,
      redo: () => false,
    });

    bus.setActiveUndoScope('tab-map');
    expect(resolveUnifiedHistoryState({ bus, intentTx }).undoLabel).toBe('Paint grass');
    bus.undo();
    expect(mapUndo).toHaveBeenCalledTimes(1);
    expect(geomUndo).not.toHaveBeenCalled();

    bus.setActiveUndoScope('tab-geom');
    expect(resolveUnifiedHistoryState({ bus, intentTx }).undoLabel).toBe('Extrude face');
    bus.undo();
    expect(geomUndo).toHaveBeenCalledTimes(1);

    // Unregistering active scope falls back cleanly to empty
    bus.registerUndoHandler('tab-geom', null);
    expect(resolveUnifiedHistoryState({ bus, intentTx }).canUndo).toBe(false);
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

    bus.registerUndoHandler('tab-map', {
      canUndo: () => false,
      canRedo: () => false,
      undo: () => false,
      redo: () => false,
    });
    bus.setActiveUndoScope('tab-map');

    const state = resolveUnifiedHistoryState({ bus, intentTx });
    expect(state.canUndo).toBe(true);
    expect(state.undoSource).toBe('intent');
    expect(state.undoLabel).toBe('New NPC: Elder');
  });

  it('exposes all three stacks and next precedence via resolveUnifiedHistoryStacks', async () => {
    const { bus, intentTx } = makeEnv();
    const files = new Map();
    let globalUndone = false;

    bus.execute({
      name: 'doc.edit',
      documents: [],
      label: 'Rename project',
      do: () => {
        globalUndone = false;
      },
      undo: () => {
        globalUndone = true;
      },
    });

    await intentTx.execute({
      label: 'New Portal: Town -> Cave',
      touchedPaths: ['maps/town.json'],
      readFile: async p => files.get(p) ?? null,
      writeFile: async (p, c) => files.set(p, c),
      removeFile: async p => files.delete(p),
      apply: async () => files.set('maps/town.json', '{"portals":[1]}'),
    });

    bus.registerUndoHandler('tab-tileset', {
      scopeLabel: 'Tileset Editor',
      canUndo: () => true,
      canRedo: () => false,
      getUndoLabel: () => 'Toggle solid tile',
      getRedoLabel: () => null,
      getUndoEntries: () => [{ id: 't1', label: 'Toggle solid tile' }],
      getRedoEntries: () => [],
      undo: () => true,
      redo: () => false,
    });
    bus.setActiveUndoScope('tab-tileset');

    const stacks = resolveUnifiedHistoryStacks({ bus, intentTx });
    expect(stacks.nextUndo).toMatchObject({
      source: 'tool',
      label: 'Toggle solid tile',
      scopeLabel: 'Tileset Editor',
    });
    expect(stacks.tool.undo).toHaveLength(1);
    expect(stacks.bus.undo).toHaveLength(1);
    expect(stacks.bus.undo[0].label).toBe('Rename project');
    expect(stacks.intent.undo).toHaveLength(1);
    expect(stacks.intent.undo[0].label).toBe('New Portal: Town -> Cave');

    // Direct bus stack undo bypasses active tool handler
    expect(bus.undoBusStack()).toBe(true);
    expect(globalUndone).toBe(true);
    expect(bus.redoBusStack()).toBe(true);
    expect(globalUndone).toBe(false);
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
