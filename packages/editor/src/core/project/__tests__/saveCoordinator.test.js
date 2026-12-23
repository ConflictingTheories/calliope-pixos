/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – SaveCoordinator tests
 */

import { describe, it, expect, vi } from 'vitest';
import { SaveCoordinator, SaveStatus } from '../saveCoordinator.js';
import { ProjectStore } from '../projectStore.js';
import { InMemoryProjectRepository } from '../repository.js';
import { createDefaultRegistry } from '../../documents/registry.js';
import { createWriteDocumentCommand } from '../../commands/projectCommands.js';

function makeCoordinator({ repository, registry } = {}) {
  const repo = repository || new InMemoryProjectRepository();
  const store = new ProjectStore(repo);
  const coord = new SaveCoordinator({
    store,
    repository: repo,
    registry: registry === undefined ? createDefaultRegistry() : registry,
    maxRetries: 1,
    retryDelayMs: 1,
  });
  return { coord, store, repo };
}

describe('SaveCoordinator', () => {
  it('saves valid documents and advances the revision', async () => {
    const { coord, store } = makeCoordinator();
    store.openDocument('a.json', 'json', { x: 1 });
    store.touchDocument('a.json', { x: 2 });
    const statuses = [];
    coord.on('status', e => statuses.push(e.status));
    const r = await coord.save('a.json');
    expect(r.ok).toBe(true);
    expect(r.revision).toBeGreaterThan(0);
    expect(store.getDocument('a.json').dirty).toBe(false);
    expect(statuses).toContain(SaveStatus.SAVED);
    expect(coord.statusOf('a.json')).toBe(SaveStatus.SAVED);
  });

  it('refuses to save invalid documents and keeps them dirty', async () => {
    const { coord, store } = makeCoordinator();
    store.openDocument('m.pixomap.json', 'map', { layers: [{}] }); // malformed cells
    store.touchDocument('m.pixomap.json', { layers: [{}] });
    const r = await coord.save('m.pixomap.json');
    expect(r.ok).toBe(false);
    expect(r.error.message).toMatch(/validation failed/);
    expect(store.getDocument('m.pixomap.json').dirty).toBe(true);
  });

  it('keeps documents dirty when the write fails, after retry', async () => {
    const repo = new InMemoryProjectRepository();
    const fail = vi.spyOn(repo, 'write').mockRejectedValue(new Error('disk full'));
    const { coord, store } = makeCoordinator({ repository: repo, registry: null });
    const retries = [];
    coord.on('retry', e => retries.push(e));
    store.openDocument('a.json', 'json', {});
    store.touchDocument('a.json', { x: 1 });
    const r = await coord.save('a.json');
    expect(r.ok).toBe(false);
    expect(fail).toHaveBeenCalledTimes(2); // initial + 1 retry
    expect(retries).toHaveLength(1);
    expect(store.getDocument('a.json').dirty).toBe(true);
    expect(coord.statusOf('a.json')).toBe(SaveStatus.ERROR);
  });

  it('surfaces conflicts without writing', async () => {
    const { coord, store, repo } = makeCoordinator({ registry: null });
    const write = vi.spyOn(repo, 'write');
    coord.detectConflict = async () => ({ conflict: true, detail: 'external edit' });
    const conflicts = [];
    store.on('conflict', e => conflicts.push(e));
    store.openDocument('a.json', 'json', {});
    store.touchDocument('a.json', { x: 1 });
    const r = await coord.save('a.json');
    expect(r.ok).toBe(false);
    expect(write).not.toHaveBeenCalled();
    expect(conflicts).toHaveLength(1);
    expect(store.getDocument('a.json').dirty).toBe(true);
  });

  it('saveAll persists every dirty document', async () => {
    const { coord, store, repo } = makeCoordinator({ registry: null });
    store.openDocument('a.json', 'json', {});
    store.openDocument('b.json', 'json', {});
    store.touchDocument('a.json', { a: 1 });
    store.touchDocument('b.json', { b: 2 });
    const results = await coord.saveAll();
    expect(results.every(([, r]) => r.ok)).toBe(true);
    expect(await repo.read('b.json')).toContain('"b"');
    expect(store.isDirty).toBe(false);
  });

  it('writeDirect routes direct tool writes through status, repository, and clears external dirty (ED-04)', async () => {
    const { coord, store, repo } = makeCoordinator({ registry: null });
    const statuses = [];
    const savedEvents = [];
    coord.on('status', e => statuses.push(e.status));
    coord.on('saved', e => savedEvents.push(e));

    store.setExternalDirty('scripts/intro.pxs', true);
    expect(store.allDirtyPaths()).toEqual(['scripts/intro.pxs']);
    expect(store.hasAnyDirty).toBe(true);

    const res = await coord.writeDirect('scripts/intro.pxs', 'print("hello")');
    expect(res.ok).toBe(true);
    expect(res.revision).toBeGreaterThan(0);
    expect(await repo.read('scripts/intro.pxs')).toBe('print("hello")');
    expect(statuses).toEqual([SaveStatus.WRITING, SaveStatus.SAVED]);
    expect(savedEvents).toHaveLength(1);
    expect(savedEvents[0]).toMatchObject({ path: 'scripts/intro.pxs', direct: true });
    expect(store.allDirtyPaths()).toEqual([]);
    expect(store.hasAnyDirty).toBe(false);
  });

  it('writeDirect retries failed writes and keeps external dirty state on failure (ED-04)', async () => {
    const repo = new InMemoryProjectRepository();
    const fail = vi.spyOn(repo, 'write').mockRejectedValue(new Error('quota exceeded'));
    const { coord, store } = makeCoordinator({ repository: repo, registry: null });
    const retries = [];
    coord.on('retry', e => retries.push(e));

    store.setExternalDirty('maps/town/map.json', true);
    const res = await coord.writeDirect('maps/town/map.json', '{}');

    expect(res.ok).toBe(false);
    expect(fail).toHaveBeenCalledTimes(2);
    expect(retries).toHaveLength(1);
    expect(coord.statusOf('maps/town/map.json')).toBe(SaveStatus.ERROR);
    expect(store.externalDirtyDocuments()).toEqual(['maps/town/map.json']);
  });

  it('writeDirect aborts on conflict without writing to repository (ED-04)', async () => {
    const { coord, store, repo } = makeCoordinator({ registry: null });
    const writeSpy = vi.spyOn(repo, 'write');
    coord.detectConflict = async () => ({ conflict: true, detail: 'remote change' });
    const conflicts = [];
    store.on('conflict', e => conflicts.push(e));

    store.setExternalDirty('manifest.json', true);
    const res = await coord.writeDirect('manifest.json', '{}');

    expect(res.ok).toBe(false);
    expect(writeSpy).not.toHaveBeenCalled();
    expect(conflicts).toHaveLength(1);
    expect(store.externalDirtyDocuments()).toEqual(['manifest.json']);
  });

  it('writeDirect validates .pxs, .pxsl, SpritzCut .pxc, and JSON via default DocumentRegistry', async () => {
    const { coord, repo } = makeCoordinator({ registry: createDefaultRegistry() });

    const pxsRes = await coord.writeDirect('scripts/intro.pxs', 'pixos.say("hi")');
    expect(pxsRes.ok).toBe(true);
    expect(await repo.read('scripts/intro.pxs')).toBe('pixos.say("hi")');

    const pxslRes = await coord.writeDirect('shaders/glow.pxsl', 'shader glow {}');
    expect(pxslRes.ok).toBe(true);

    const pxcRes = await coord.writeDirect(
      'cutscenes/opening.pxc',
      '@mode live\nHero: Hello world\n@end\n'
    );
    expect(pxcRes.ok).toBe(true);
    expect(await repo.read('cutscenes/opening.pxc')).toContain('@mode live');

    const badJsonRes = await coord.writeDirect('data/broken.json', '{bad json');
    expect(badJsonRes.ok).toBe(false);
    expect(badJsonRes.error.message).toContain('invalid JSON');

    const goodJsonRes = await coord.writeDirect('data/items.json', '[]');
    expect(goodJsonRes.ok).toBe(true);
  });

  it('createWriteDocumentCommand undo restores unwrapped data and writes back to repository', async () => {
    const repo = new InMemoryProjectRepository();
    const store = new ProjectStore(repo, { registry: createDefaultRegistry() });
    store.openDocument('scripts/hero.pxs', 'script', {
      source: 'local x = 1',
      language: 'pixoscript',
    });

    const cmd = createWriteDocumentCommand({
      path: 'scripts/hero.pxs',
      content: { source: 'local x = 2', language: 'pixoscript' },
    });
    const ctx = { store, repository: repo };
    const doResult = cmd.do(ctx);
    expect(store.getDocument('scripts/hero.pxs').data).toEqual({
      source: 'local x = 2',
      language: 'pixoscript',
    });

    await cmd.undo(ctx, doResult);
    expect(store.getDocument('scripts/hero.pxs').data).toEqual({
      source: 'local x = 1',
      language: 'pixoscript',
    });
    expect(await repo.read('scripts/hero.pxs')).toContain('local x = 1');
  });
});
