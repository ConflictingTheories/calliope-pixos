import { describe, expect, it, vi } from 'vitest';
import { render, renderHook, act } from '@testing-library/react';
import { useState } from 'react';
import { ShellInspectorPortal, ShellInspectorProvider, useShellInspector } from '@pixospritz/ui';
import { useRepositoryDocument } from '../hooks/useRepositoryDocument.js';
import { CommandBus } from '../../core/commands/commandBus.js';
import { ProjectStore } from '../../core/project/projectStore.js';
import { DocumentRegistry, registerBuiltins } from '../../core/documents/registry.js';
import { SaveCoordinator } from '../../core/project/saveCoordinator.js';
import { buildNewRoomPlan } from '../../intents/worldIntents.js';

function createMemoryRepo(initial = {}) {
  const files = new Map(Object.entries(initial));
  return {
    files,
    list: async () => Array.from(files.keys()),
    read: async p => (files.has(p) ? files.get(p) : null),
    write: async (p, data) => {
      files.set(p, data);
    },
    exists: async p => files.has(p),
  };
}

describe('Studio stability & correctness regressions', () => {
  it('useRepositoryDocument saves JSON cleanly without double-stringifying or re-dirtying', async () => {
    const registry = new DocumentRegistry();
    registerBuiltins(registry);
    const repo = createMemoryRepo({ 'sprites/hero.json': JSON.stringify({ name: 'Hero' }) });
    const store = new ProjectStore(repo);
    const bus = new CommandBus({ store });
    const coordinator = new SaveCoordinator({ store, registry, repository: repo });

    const { result } = renderHook(() =>
      useRepositoryDocument({
        documentPath: 'sprites/hero.json',
        core: { registry, commands: null, bus, store, repository: repo },
        kind: 'json',
        text: JSON.stringify({ name: 'Hero' }),
      })
    );

    await act(async () => {
      await result.current.handleSave({ name: 'Hero', hp: 100 });
    });

    expect(store.getDocument('sprites/hero.json')?.dirty).toBe(false);
    expect(store.dirtyDocuments()).toEqual([]);
    expect(JSON.parse(repo.files.get('sprites/hero.json'))).toEqual({ name: 'Hero', hp: 100 });

    // Even if forced to re-save via SaveCoordinator, JSON must remain an object (never double-stringified)
    store.touchDocument('sprites/hero.json', store.getDocument('sprites/hero.json').data);
    const saveRes = await coordinator.save('sprites/hero.json');
    expect(saveRes.ok).toBe(true);
    expect(JSON.parse(repo.files.get('sprites/hero.json'))).toEqual({ name: 'Hero', hp: 100 });
  });

  it('useRepositoryDocument stores script documents matching DocumentRegistry validation contract', async () => {
    const registry = new DocumentRegistry();
    registerBuiltins(registry);
    const repo = createMemoryRepo({ 'scripts/intro.pxs': 'say("hi")' });
    const store = new ProjectStore(repo);
    const bus = new CommandBus({ store });
    const coordinator = new SaveCoordinator({ store, registry, repository: repo });

    const { result } = renderHook(() =>
      useRepositoryDocument({
        documentPath: 'scripts/intro.pxs',
        core: { registry, commands: null, bus, store, repository: repo },
        kind: 'script',
        text: 'say("hi")',
      })
    );

    await act(async () => {
      await result.current.handleSave('say("hello")');
    });

    expect(store.getDocument('scripts/intro.pxs')?.dirty).toBe(false);
    store.touchDocument('scripts/intro.pxs', store.getDocument('scripts/intro.pxs').data);
    const saveRes = await coordinator.save('scripts/intro.pxs');
    expect(saveRes.ok).toBe(true);
    expect(repo.files.get('scripts/intro.pxs').trim()).toBe('say("hello")');
  });

  it('SaveCoordinator.writeDirect validates using DocumentRegistry.resolveKind({ path })', async () => {
    const registry = new DocumentRegistry();
    registerBuiltins(registry);
    const repo = createMemoryRepo();
    const store = new ProjectStore(repo);
    const coordinator = new SaveCoordinator({ store, registry, repository: repo });

    const badJson = await coordinator.writeDirect('data/broken.json', '{not json', {
      skipConflictCheck: true,
    });
    expect(badJson.ok).toBe(false);
    expect(badJson.error?.message).toMatch(/invalid JSON/i);
  });

  it('ShellInspectorPortal does not unregister/re-register on unrelated context updates', () => {
    const registerSpy = vi.fn();
    function InspectorTrigger() {
      const ctx = useShellInspector();
      const [tick, setTick] = useState(0);
      return (
        <div>
          <button type="button" onClick={() => ctx.syncInspectorState(tick % 2 === 0, vi.fn())}>
            Toggle
          </button>
          <button type="button" onClick={() => setTick(t => t + 1)}>
            Tick
          </button>
          <span data-testid="title">{ctx.toolInspectorTitle || 'none'}</span>
        </div>
      );
    }

    function Wrapper() {
      const ctx = useShellInspector();
      const prev = ctx?.hasToolInspector;
      if (prev) registerSpy('active');
      return (
        <ShellInspectorPortal title="Map Inspector">
          <div>Controls</div>
        </ShellInspectorPortal>
      );
    }

    const { getByRole, getByTestId } = render(
      <ShellInspectorProvider>
        <InspectorTrigger />
        <Wrapper />
      </ShellInspectorProvider>
    );

    expect(getByTestId('title').textContent).toBe('Map Inspector');
    getByRole('button', { name: 'Tick' }).click();
    getByRole('button', { name: 'Toggle' }).click();
    expect(getByTestId('title').textContent).toBe('Map Inspector');
    expect(registerSpy).toHaveBeenCalled();
  });

  it('buildNewRoomPlan sets id/name and respects custom tileKeys', () => {
    const plan = buildNewRoomPlan({
      name: 'Crystal Hall',
      tileset: 'starter',
      tileKeys: { floor: 'marble_floor', wall: 'marble_wall', nlw: 'marble_nw' },
      width: 6,
      height: 5,
    });
    expect(plan.valid).toBe(true);
    expect(plan.mapFile.data.id).toBe('crystal-hall');
    expect(plan.mapFile.data.name).toBe('Crystal Hall');
    const cells = JSON.parse(plan.cellsFile.content);
    expect(cells[0][0]).toBe('marble_nw');
    expect(cells[0][2]).toBe('marble_wall');
    expect(cells[2][2]).toBe('marble_floor');
  });
});
