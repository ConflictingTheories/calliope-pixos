import { describe, it, expect } from 'vitest';
import { CommandBus } from '../commandBus.js';
import {
  createDeleteDocumentCommand,
  createRenameDocumentCommand,
  createWriteDocumentCommand,
  executeAtomicRenameWithReferences,
} from '../projectCommands.js';

function createMockProjectStore(initial = {}) {
  const docs = new Map(Object.entries(initial));
  return {
    getDocument: path => (docs.has(path) ? docs.get(path) : null),
    setDocument: (path, content) => docs.set(path, content),
    deleteDocument: path => docs.delete(path),
    snapshot: () => Object.fromEntries(docs.entries()),
  };
}

describe('Project-level CommandBus mutations', () => {
  it('executes, undoes, and redoes write and delete document commands atomically', () => {
    const store = createMockProjectStore({ 'maps/town.json': '{"v":1}' });
    const bus = new CommandBus(store);

    bus.execute(createWriteDocumentCommand({ path: 'maps/town.json', content: '{"v":2}' }));
    expect(store.getDocument('maps/town.json')).toBe('{"v":2}');

    bus.undo();
    expect(store.getDocument('maps/town.json')).toBe('{"v":1}');

    bus.redo();
    expect(store.getDocument('maps/town.json')).toBe('{"v":2}');

    bus.execute(createDeleteDocumentCommand({ path: 'maps/town.json' }));
    expect(store.getDocument('maps/town.json')).toBeNull();

    bus.undo();
    expect(store.getDocument('maps/town.json')).toBe('{"v":2}');
  });

  it('atomically renames a sprite and rewrites referencing maps in one undoable transaction', () => {
    const store = createMockProjectStore({
      'sprites/hero.json': '{"id":"hero"}',
      'maps/plaza.json': '{"entities":[{"sprite":"sprites/hero.json"}]}',
    });
    const bus = new CommandBus(store);

    executeAtomicRenameWithReferences(bus, {
      fromPath: 'sprites/hero.json',
      toPath: 'sprites/knight.json',
      referenceUpdates: [
        {
          path: 'maps/plaza.json',
          content: '{"entities":[{"sprite":"sprites/knight.json"}]}',
        },
      ],
    });

    expect(store.getDocument('sprites/hero.json')).toBeNull();
    expect(store.getDocument('sprites/knight.json')).toBe('{"id":"hero"}');
    expect(store.getDocument('maps/plaza.json')).toContain('sprites/knight.json');

    // Single undo reverts BOTH the sprite rename AND the map reference update
    bus.undo();
    expect(store.getDocument('sprites/hero.json')).toBe('{"id":"hero"}');
    expect(store.getDocument('sprites/knight.json')).toBeNull();
    expect(store.getDocument('maps/plaza.json')).toContain('sprites/hero.json');
  });

  it('supports standalone rename command undo/redo', () => {
    const store = createMockProjectStore({ 'cutscenes/a.pxc': '@end' });
    const bus = new CommandBus(store);
    bus.execute(
      createRenameDocumentCommand({ fromPath: 'cutscenes/a.pxc', toPath: 'cutscenes/b.pxc' })
    );
    expect(store.getDocument('cutscenes/b.pxc')).toBe('@end');
    bus.undo();
    expect(store.getDocument('cutscenes/a.pxc')).toBe('@end');
    expect(store.getDocument('cutscenes/b.pxc')).toBeNull();
  });
});
