import { describe, it, expect } from 'vitest';
import { TilesetLoader } from '../src/engine/utils/loaders/TilesetLoader.js';
import Tileset from '../src/engine/core/resource/Tileset.js';
import { buildZoneChunks } from '../src/engine/core/scene/ZoneMeshBuilder.js';

describe('Tile surface acoustics & 2.5D HD material runtime wiring', () => {
  it('merges tiles.json tileProperties into tileMetadata in TilesetLoader', async () => {
    const mockZip = {
      file: path => {
        if (path === 'tilesets/dungeon/tiles.json') {
          return {
            async: async () =>
              JSON.stringify({
                FLOOR: ['FLAT_ALL', 'FLOOR', 0],
                LAVA: ['FLAT_ALL', 'LAVA', 0],
                tileProperties: {
                  FLOOR: { footstepSurface: 'stone', normalMapSrc: 'tilesets/stone_n.png' },
                  LAVA: { footstepSurface: 'water', emissiveMapSrc: 'tilesets/lava_e.png' },
                },
              }),
          };
        }
        if (path === 'tilesets/dungeon/geometry.json') {
          return { async: async () => JSON.stringify({ FLAT_ALL: { type: 15, vertices: [] } }) };
        }
        return null;
      },
    };

    const loader = new TilesetLoader({});
    const data = await loader.loadTilesetData(
      {
        name: 'dungeon',
        src: 'tilesets/dungeon/atlas.png',
        tileSize: 16,
        sheetSize: [64, 64],
        textures: { FLOOR: [0, 0], LAVA: [1, 0] },
      },
      mockZip
    );

    expect(data.tileMetadata.FLOOR).toEqual({
      footstepSurface: 'stone',
      normalMapSrc: 'tilesets/stone_n.png',
    });
    expect(data.tileMetadata.LAVA).toEqual({
      footstepSurface: 'water',
      emissiveMapSrc: 'tilesets/lava_e.png',
    });
  });

  it('resolves footstepSurface and 2.5D material slots on Tileset instances', () => {
    const tileset = new Tileset({});
    tileset.tileMetadata = {
      GRASS: {
        footstepSurface: 'grass',
        normalMapSrc: 'tilesets/grass_n.png',
        emissiveMapSrc: 'tilesets/grass_e.png',
      },
    };

    expect(tileset.getFootstepSurface('GRASS')).toBe('grass');
    expect(tileset.getFootstepSurface('UNKNOWN')).toBe('default');
    expect(tileset.getTileMaterial('GRASS')).toEqual({
      footstepSurface: 'grass',
      normalMapSrc: 'tilesets/grass_n.png',
      emissiveMapSrc: 'tilesets/grass_e.png',
    });
  });

  it('activates emissive vertex channel in ZoneMeshBuilder when emissiveMapSrc is configured', () => {
    const createdBuffers = [];
    const mockZone = {
      size: [1, 1],
      bounds: [0, 0, 1, 1],
      cells: [['LAVA', 'LAVA', 0]],
      heights: [[0]],
      attributes: [[{}]],
      tileset: {
        sheetSize: [64, 64],
        tileSize: 16,
        textures: { LAVA: [0, 0] },
        tileMetadata: { LAVA: { emissiveMapSrc: 'tilesets/lava_e.png' } },
        getTileVertices: () => [0, 0, 0, 1, 0, 0, 1, 1, 0],
        getTileTexCoords: () => [0, 0, 1, 0, 1, 1],
      },
      engine: {
        gl: { STATIC_DRAW: 1, DYNAMIC_DRAW: 2 },
        renderManager: {
          createBuffer: (data, _usage, itemSize) => {
            const buf = { data, itemSize, numItems: data.length / itemSize };
            createdBuffers.push(buf);
            return buf;
          },
        },
      },
    };

    const chunks = buildZoneChunks(mockZone);
    expect(chunks).toHaveLength(1);
    const emissiveBuf = chunks[0].vEmissive;
    expect(emissiveBuf.data[0]).toBe(1.0);
  });
});
