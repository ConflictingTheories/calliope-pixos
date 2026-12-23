import { describe, expect, it, vi } from 'vitest';
import { CommandBus } from '../../core/commands/commandBus.js';
import { resolveUnifiedHistoryStacks } from '../../shared/hooks/useUnifiedHistory.js';
import { commitMapModalMutation } from '../mapModalHistory.js';

describe('commitMapModalMutation (Portal / Light / Behavior CommandBus undo/redo)', () => {
  it('records modal map mutations on CommandBus and restores previous map on undo/redo', async () => {
    const store = { getDocument: () => null, touchDocument: () => {} };
    const bus = new CommandBus(store);
    const written = [];
    let activeMap = { id: 'main', lights: [] };
    const writeFile = vi.fn(async (path, content) => {
      written.push({ path, content: JSON.parse(content) });
    });
    const setActiveMapData = vi.fn(next => {
      activeMap = next;
    });

    const prevMap = { id: 'main', lights: [] };
    const nextMap = { id: 'main', lights: [{ id: 'lantern_1', pos: [4, 4, 2] }] };

    await commitMapModalMutation({
      bus,
      mapPath: 'maps/main/map.json',
      prevMap,
      nextMap,
      name: 'light.add',
      label: 'Add light lantern_1',
      writeFile,
      setActiveMapData,
    });

    expect(activeMap).toEqual(nextMap);
    expect(bus.canUndo).toBe(true);
    const stacks = resolveUnifiedHistoryStacks({ bus, intentTx: null });
    expect(stacks.bus.undo[0].label).toBe('Add light lantern_1');

    expect(bus.undo()).toBe(true);
    expect(activeMap).toEqual(prevMap);
    expect(written[written.length - 1].content).toEqual(prevMap);

    expect(bus.redo()).toBe(true);
    expect(activeMap).toEqual(nextMap);
    expect(written[written.length - 1].content).toEqual(nextMap);
  });
});
