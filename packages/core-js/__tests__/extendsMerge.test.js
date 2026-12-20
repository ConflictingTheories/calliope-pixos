/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { describe, expect, it } from 'vitest';
import {
  normalizeExtendsList,
  resolveExtendsFromZip,
  resolveExtendsWithProvenance,
} from '../src/engine/utils/extendsMerge.js';
import { TilesetLoader } from '../src/engine/utils/loaders/TilesetLoader.js';

function makeMockZip(files) {
  return {
    file(path) {
      if (!(path in files)) return null;
      return {
        async async() {
          return JSON.stringify(files[path]);
        },
      };
    },
  };
}

describe('extendsMerge — recursive DAG & provenance', () => {
  it('normalizes string, array, and empty extends values', () => {
    expect(normalizeExtendsList('base')).toEqual(['base']);
    expect(normalizeExtendsList([' base ', '', 'addon'])).toEqual(['base', 'addon']);
    expect(normalizeExtendsList(null)).toEqual([]);
  });

  it('resolves multi-level recursive extends with provenance and child precedence', async () => {
    const store = {
      grandparent: {
        FLAT: { type: 15, vertices: [[[0, 0, 0]]] },
        WALL: { type: 0, vertices: [[[0, 0, 1]]] },
      },
      parent: {
        extends: ['grandparent'],
        WALL: { type: 0, vertices: [[[0, 0, 2]]] },
        RAMP: { type: 15, vertices: [[[0, 0, 0.5]]] },
      },
    };
    const child = {
      extends: 'parent',
      ARCH: { type: 15, vertices: [[[1, 1, 1]]] },
      RAMP: { type: 7, vertices: [[[0, 0, 0.75]]] },
    };

    const result = await resolveExtendsWithProvenance(child, async name => store[name] || null);

    expect(result.cycles).toEqual([]);
    expect(result.missing).toEqual([]);
    expect(Object.keys(result.resolved).sort()).toEqual(['ARCH', 'FLAT', 'RAMP', 'WALL']);
    expect(result.resolved.WALL.vertices[0][0][2]).toBe(2);
    expect(result.resolved.RAMP.type).toBe(7);

    expect(result.provenance.FLAT).toEqual({ source: 'grandparent', overridden: false });
    expect(result.provenance.WALL).toEqual({ source: 'parent', overridden: true });
    expect(result.provenance.RAMP).toEqual({ source: 'local', overridden: true });
    expect(result.provenance.ARCH).toEqual({ source: 'local', overridden: false });
  });

  it('detects and breaks circular extends references without infinite recursion', async () => {
    const store = {
      a: { extends: ['b'], SHAPE_A: { type: 15 } },
      b: { extends: ['a'], SHAPE_B: { type: 0 } },
    };
    const result = await resolveExtendsWithProvenance(
      { extends: ['a'], LOCAL: { type: 15 } },
      async name => store[name] || null
    );
    expect(result.cycles).toContain('a');
    expect(result.resolved.SHAPE_A).toEqual({ type: 15 });
    expect(result.resolved.SHAPE_B).toEqual({ type: 0 });
    expect(result.resolved.LOCAL).toEqual({ type: 15 });
  });

  it('resolves recursive extends from zip archives including string extends', async () => {
    const zip = makeMockZip({
      'tilesets/base/geometry.json': { FLAT: { type: 15 } },
      'tilesets/mid/geometry.json': { extends: 'base', STAIRS: { type: 15 } },
    });
    const resolved = await resolveExtendsFromZip(
      { extends: ['mid'], BRIDGE: { type: 15 } },
      zip,
      f => `tilesets/${f}/geometry.json`
    );
    expect(resolved.FLAT).toEqual({ type: 15 });
    expect(resolved.STAIRS).toEqual({ type: 15 });
    expect(resolved.BRIDGE).toEqual({ type: 15 });
    expect(resolved.extends).toBeNull();
  });
});

describe('TilesetLoader — recursive extends parity for tiles.json & geometry.json', () => {
  it('merges parent tiles.json and geometry.json across multi-level extends packs', async () => {
    const zip = makeMockZip({
      'tilesets/core/tileset.json': {
        name: 'core',
        tileSize: 16,
        sheetSize: [64, 64],
        textures: { FLOOR: [0, 0] },
      },
      'tilesets/core/geometry.json': {
        FLAT_ALL: { type: 15, vertices: [], surfaces: [] },
      },
      'tilesets/core/tiles.json': {
        FLOOR: ['FLAT_ALL', 'FLOOR', 0],
      },
      'tilesets/dungeon/tileset.json': {
        name: 'dungeon',
        extends: ['core'],
        textures: { MOSS: [1, 0] },
      },
      'tilesets/dungeon/geometry.json': {
        extends: ['core'],
        PILLAR: { type: 0, vertices: [], surfaces: [] },
      },
      'tilesets/dungeon/tiles.json': {
        extends: ['core'],
        MOSS_FLOOR: ['FLAT_ALL', 'MOSS', 0],
      },
    });

    const loader = new TilesetLoader({});
    const data = await loader.loadTilesetData(
      { name: 'dungeon', extends: ['core'], textures: { MOSS: [1, 0] } },
      zip
    );

    expect(data.textures).toEqual({ FLOOR: [0, 0], MOSS: [1, 0] });
    expect(data.geometry.FLAT_ALL).toBeDefined();
    expect(data.geometry.PILLAR).toBeDefined();
    expect(data.tiles.FLOOR).toEqual(['FLAT_ALL', 'FLOOR', 0]);
    expect(data.tiles.MOSS_FLOOR).toEqual(['FLAT_ALL', 'MOSS', 0]);
  });
});
