import { describe, expect, it } from 'vitest';
import { createIntentTransactionManager } from '../intentTransaction.js';

function createMemoryFs(initial = {}) {
  const files = new Map(Object.entries(initial));
  return {
    files,
    readFile: async path => (files.has(path) ? files.get(path) : null),
    writeFile: async (path, content) => {
      files.set(path, content);
    },
    removeFile: async path => {
      files.delete(path);
    },
  };
}

describe('createIntentTransactionManager', () => {
  it('undoes and redoes multi-file intent transactions atomically', async () => {
    const fs = createMemoryFs({
      'manifest.json': '{"sprites":[],"scripts":[]}',
      'maps/town/map.json': '{"sprites":[]}',
    });
    const txMgr = createIntentTransactionManager();

    await txMgr.execute({
      label: 'New NPC "Elder Rowan"',
      touchedPaths: [
        'sprites/npc/elder_rowan.json',
        'scripts/sprite/elder_rowan_talk.pxs',
        'manifest.json',
        'maps/town/map.json',
      ],
      readFile: fs.readFile,
      writeFile: fs.writeFile,
      removeFile: fs.removeFile,
      apply: async () => {
        await fs.writeFile('sprites/npc/elder_rowan.json', '{"id":"npc/elder_rowan"}');
        await fs.writeFile('scripts/sprite/elder_rowan_talk.pxs', 'function onInteract() end');
        await fs.writeFile(
          'manifest.json',
          '{"sprites":["npc/elder_rowan"],"scripts":["scripts/sprite/elder_rowan_talk.pxs"]}'
        );
        await fs.writeFile('maps/town/map.json', '{"sprites":[{"id":"elder_rowan"}]}');
      },
    });

    expect(txMgr.canUndo()).toBe(true);
    expect(fs.files.has('sprites/npc/elder_rowan.json')).toBe(true);
    expect(fs.files.get('manifest.json')).toContain('elder_rowan');

    // Undo reverts all 4 files cleanly
    const undone = await txMgr.undo({ writeFile: fs.writeFile, removeFile: fs.removeFile });
    expect(undone.label).toBe('New NPC "Elder Rowan"');
    expect(fs.files.has('sprites/npc/elder_rowan.json')).toBe(false);
    expect(fs.files.has('scripts/sprite/elder_rowan_talk.pxs')).toBe(false);
    expect(fs.files.get('manifest.json')).toBe('{"sprites":[],"scripts":[]}');
    expect(fs.files.get('maps/town/map.json')).toBe('{"sprites":[]}');
    expect(txMgr.canUndo()).toBe(false);
    expect(txMgr.canRedo()).toBe(true);

    // Redo restores all 4 files cleanly
    const redone = await txMgr.redo({ writeFile: fs.writeFile, removeFile: fs.removeFile });
    expect(redone.label).toBe('New NPC "Elder Rowan"');
    expect(fs.files.has('sprites/npc/elder_rowan.json')).toBe(true);
    expect(fs.files.get('maps/town/map.json')).toContain('elder_rowan');
  });

  it('automatically rolls back partial writes when apply throws', async () => {
    const fs = createMemoryFs({
      'manifest.json': '{"maps":["town"]}',
    });
    const txMgr = createIntentTransactionManager();

    await expect(
      txMgr.execute({
        label: 'Failing Room',
        touchedPaths: ['maps/cellar/map.json', 'manifest.json'],
        readFile: fs.readFile,
        writeFile: fs.writeFile,
        removeFile: fs.removeFile,
        apply: async () => {
          await fs.writeFile('maps/cellar/map.json', '{"bounds":[0,0,10,10]}');
          await fs.writeFile('manifest.json', '{"maps":["town","cellar"]}');
          throw new Error('Disk write error');
        },
      })
    ).rejects.toThrow('Disk write error');

    expect(fs.files.has('maps/cellar/map.json')).toBe(false);
    expect(fs.files.get('manifest.json')).toBe('{"maps":["town"]}');
    expect(txMgr.canUndo()).toBe(false);
  });
});
