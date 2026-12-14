import { describe, expect, it } from 'vitest';
import { resolveActiveTilesetDir } from '../openers/workspaceOpeners.jsx';

describe('workspaceOpeners context resolution', () => {
  const fakeZip = {
    root: {
      children: [
        {
          name: 'tilesets',
          directory: true,
          children: [
            {
              name: 'dungeon',
              directory: true,
              children: [
                {
                  name: 'tileset.json',
                  fullName: 'tilesets/dungeon/tileset.json',
                  directory: false,
                },
                { name: 'tiles.json', fullName: 'tilesets/dungeon/tiles.json', directory: false },
              ],
            },
            {
              name: 'overworld',
              directory: true,
              children: [
                {
                  name: 'tileset.json',
                  fullName: 'tilesets/overworld/tileset.json',
                  directory: false,
                },
              ],
            },
          ],
        },
      ],
    },
  };
  const getEntryFullPath = e => e.fullName || e.name;

  it('keeps Atlas, Tile Composer, and 3D Blocks locked to the currently open tileset folder', () => {
    expect(
      resolveActiveTilesetDir({
        activeTabId: 'tilesets/overworld/tiles.json',
        activeMapData: null,
        zip: fakeZip,
        getEntryFullPath,
      })
    ).toBe('tilesets/overworld/');
  });

  it('resolves tileset folder from the active map tileset reference', () => {
    expect(
      resolveActiveTilesetDir({
        activeTabId: 'maps/crypt/map.json',
        activeMapData: { tileset: 'overworld' },
        zip: fakeZip,
        getEntryFullPath,
      })
    ).toBe('tilesets/overworld/');
  });

  it('falls back to the first discovered tileset directory or tilesets/default/', () => {
    expect(
      resolveActiveTilesetDir({
        activeTabId: null,
        activeMapData: null,
        zip: fakeZip,
        getEntryFullPath,
      })
    ).toBe('tilesets/dungeon/');

    expect(
      resolveActiveTilesetDir({
        activeTabId: null,
        activeMapData: null,
        zip: null,
        getEntryFullPath,
      })
    ).toBe('tilesets/default/');
  });
});
