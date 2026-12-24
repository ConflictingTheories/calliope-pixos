import { describe, it, expect } from 'vitest';
import { TilesetLoader } from '../src/engine/utils/loaders/TilesetLoader.js';
import Tileset from '../src/engine/core/resource/Tileset.js';
import { buildZoneChunks } from '../src/engine/core/scene/zone/ZoneMeshBuilder.js';
import vs from '../src/engine/shaders/vs.js';
import fs from '../src/engine/shaders/fs.js';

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
        getTileVertices: (_tileId, [wx, wy, z]) => [wx, wy, z, wx + 1, wy, z, wx + 1, wy + 1, z],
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

  it('populates per-tile vSurface [wetness, reflectiveness] and declares shader attribute/varying', () => {
    expect(vs({ glsl300: false })).toContain('attribute vec2 aVertexSurface;');
    expect(vs({ glsl300: true })).toContain('in vec2 aVertexSurface;');
    expect(vs({ glsl300: false })).toContain('vVertexSurface = aVertexSurface;');
    expect(fs({ glsl300: false })).toContain('varying vec2 vVertexSurface;');
    expect(fs({ glsl300: true })).toContain('in vec2 vVertexSurface;');

    const mockZone = {
      size: [3, 1],
      bounds: [0, 0, 3, 1],
      cells: [
        ['GRASS', 'GRASS', 0],
        ['WATER', 'WATER_1', 0],
        ['MARBLE', 'MARBLE_PLAZA', 0],
      ],
      heights: [[0, 0, 0]],
      attributes: [[{}, {}, {}]],
      tileset: {
        sheetSize: [64, 64],
        tileSize: 16,
        textures: { GRASS: [0, 0], WATER_1: [1, 0], MARBLE_PLAZA: [2, 0] },
        wetness: { WATER_1: 0.9 },
        reflectiveness: { WATER_1: 0.9, MARBLE_PLAZA: 0.55 },
        getTileVertices: (_tileId, [wx, wy, z]) => [wx, wy, z, wx + 1, wy, z, wx + 1, wy + 1, z],
        getTileTexCoords: () => [0, 0, 1, 0, 1, 1],
      },
      engine: {
        gl: { STATIC_DRAW: 1, DYNAMIC_DRAW: 2 },
        renderManager: {
          createBuffer: (data, _usage, itemSize) => ({
            data,
            itemSize,
            numItems: data.length / itemSize,
          }),
        },
      },
    };

    const chunks = buildZoneChunks(mockZone);
    expect(chunks).toHaveLength(1);
    const surf = chunks[0].vSurface.data;
    const pos = chunks[0].vPos.data;
    expect(chunks[0].vSurface.itemSize).toBe(2);
    expect(chunks[0].vSurface.numItems).toBe(chunks[0].vPos.numItems);
    // Find first top-face vertex (z === 0) belonging to each cell (x=0 GRASS, x=1 WATER_1, x=2 MARBLE_PLAZA)
    const sampleCellSurface = cellX => {
      for (let v = 0; v + 2 < chunks[0].vPos.numItems; v += 3) {
        const cx = (pos[v * 3] + pos[(v + 1) * 3] + pos[(v + 2) * 3]) / 3;
        const cz = (pos[v * 3 + 2] + pos[(v + 1) * 3 + 2] + pos[(v + 2) * 3 + 2]) / 3;
        if (cx > cellX && cx < cellX + 1 && Math.abs(cz) < 0.01) {
          return [surf[v * 2], surf[v * 2 + 1]];
        }
      }
      return null;
    };
    expect(sampleCellSurface(0)).toEqual([0.0, 0.0]);
    expect(sampleCellSurface(1)[0]).toBeCloseTo(0.9, 5);
    expect(sampleCellSurface(1)[1]).toBeCloseTo(0.9, 5);
    expect(sampleCellSurface(2)[0]).toBeCloseTo(0.0, 5);
    expect(sampleCellSurface(2)[1]).toBeCloseTo(0.55, 5);
  });
});
