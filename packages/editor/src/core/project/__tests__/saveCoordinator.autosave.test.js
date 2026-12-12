import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SaveCoordinator } from '../saveCoordinator.js';
import { ProjectStore } from '../projectStore.js';
import { InMemoryProjectRepository } from '../repository.js';

describe('SaveCoordinator external autosave coordination (ED-04)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('triggers external autosave callback when direct tabs are dirty', async () => {
    const repo = new InMemoryProjectRepository();
    const store = new ProjectStore(repo);
    const coordinator = new SaveCoordinator({ store, repository: repo });

    let externalDirty = true;
    const onAutosaveExternal = vi.fn(() => {
      externalDirty = false;
    });
    const autosaveEvents = [];
    coordinator.on('autosave', e => autosaveEvents.push(e));

    const stop = coordinator.enableAutosave({
      intervalMs: 1000,
      hasExternalDirty: () => externalDirty,
      onAutosaveExternal,
    });

    vi.advanceTimersByTime(1000);
    expect(onAutosaveExternal).toHaveBeenCalledTimes(1);
    expect(autosaveEvents).toEqual([{ dirty: [], hasExternalDirty: true }]);

    // Next tick should be a no-op since externalDirty is now false
    vi.advanceTimersByTime(1000);
    expect(onAutosaveExternal).toHaveBeenCalledTimes(1);

    stop();
  });

  it('defaults external dirty detection to ProjectStore.externalDirtyDocuments()', () => {
    const repo = new InMemoryProjectRepository();
    const store = new ProjectStore(repo);
    const coordinator = new SaveCoordinator({ store, repository: repo });

    const onAutosaveExternal = vi.fn(() => {
      store.clearExternalDirty();
    });
    store.setExternalDirty('maps/main/map.json', true);

    const stop = coordinator.enableAutosave({
      intervalMs: 1000,
      onAutosaveExternal,
    });

    vi.advanceTimersByTime(1000);
    expect(onAutosaveExternal).toHaveBeenCalledTimes(1);
    expect(store.allDirtyPaths()).toEqual([]);

    vi.advanceTimersByTime(1000);
    expect(onAutosaveExternal).toHaveBeenCalledTimes(1);

    stop();
  });
});
