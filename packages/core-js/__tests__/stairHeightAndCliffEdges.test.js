/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { describe, expect, it } from 'vitest';
import Tileset from '../src/engine/core/resource/Tileset.js';
import { getGroundHeight } from '../src/engine/core/scene/zone/ZoneData.js';
import { buildZoneChunks } from '../src/engine/core/scene/zone/ZoneMeshBuilder.js';

function makeZone(tileset, cells, heights = null, size = [2, 2]) {
  const glMock = {
    STATIC_DRAW: 1,
    DYNAMIC_DRAW: 2,
  };
  const rmMock = {
    createBuffer(data, _usage, itemSize) {
      return { data, numItems: data.length / itemSize };
    },
  };
  return {
    bounds: [0, 0, size[0], size[1]],
    size,
    cells,
    heights,
    tileset,
    data: { voidZ: 0 },
    engine: { gl: glMock, renderManager: rmMock },
    isInZone(x, y) {
      return x >= 0 && y >= 0 && x < size[0] && y < size[1];
    },
  };
}

describe('Stair & Ramp Sprite Height Interpolation (No Mid-Stair Clipping)', () => {
  it('interpolates sprite Z smoothly across linear heightProfile stairs (N = y=0 high, S = y=1 low)', () => {
    const ts = new Tileset({});
    ts.geometry = {
      STAIRS_N: {
        type: 15,
        heightProfile: { mode: 'linear', dir: 'N', minZ: 0, maxZ: 1 },
      },
    };
    const zone = makeZone(ts, [['STAIRS_N', 'STONE', 0]], null, [1, 1]);

    // North edge (y=0) is top of stairs (z=1), South edge (y=1) is bottom (z=0)
    expect(getGroundHeight(zone, 0.5, 0.0)).toBeCloseTo(1.0, 3);
    expect(getGroundHeight(zone, 0.5, 0.5)).toBeCloseTo(0.5, 3);
    expect(getGroundHeight(zone, 0.5, 0.999)).toBeCloseTo(0.001, 2);
  });

  it('auto-derives walkable height surface from stepped stair geometry and ignores overhead arches', () => {
    const ts = new Tileset({});
    ts.geometry = {
      LEGACY_STAIRS: {
        type: 15,
        vertices: [
          // Lower step tread at y=0.5..1.0, z=0.25
          [
            [0, 0.5, 0.25],
            [1, 0.5, 0.25],
            [1, 1.0, 0.25],
          ],
          [
            [0, 0.5, 0.25],
            [1, 1.0, 0.25],
            [0, 1.0, 0.25],
          ],
          // Upper step tread at y=0..0.5, z=0.75
          [
            [0, 0, 0.75],
            [1, 0, 0.75],
            [1, 0.5, 0.75],
          ],
          [
            [0, 0, 0.75],
            [1, 0.5, 0.75],
            [0, 0.5, 0.75],
          ],
        ],
      },
      ARCH_N_3D: {
        type: 15,
        vertices: [
          // Overhead lintel at z=2.0 — must NOT lift walking sprites to z=2
          [
            [0, 0, 2.0],
            [1, 0, 2.0],
            [1, 1, 2.0],
          ],
        ],
      },
    };
    const stairZone = makeZone(ts, [['LEGACY_STAIRS', 'STONE', 0]], null, [1, 1]);
    expect(getGroundHeight(stairZone, 0.5, 0.75)).toBeCloseTo(0.25, 3);
    expect(getGroundHeight(stairZone, 0.5, 0.25)).toBeCloseTo(0.75, 3);

    const archZone = makeZone(ts, [['ARCH_N_3D', 'STONE', 0]], null, [1, 1]);
    expect(getGroundHeight(archZone, 0.5, 0.5)).toBeCloseTo(0.0, 3);
  });
});

describe('ZoneMeshBuilder — Geometry-Aware Cliff Edges Around Stairs', () => {
  const flatGeo = {
    type: 15,
    vertices: [
      [
        [0, 0, 0],
        [1, 0, 0],
        [1, 1, 0],
      ],
      [
        [0, 0, 0],
        [1, 1, 0],
        [0, 1, 0],
      ],
    ],
    surfaces: [
      [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
      [
        [0, 0],
        [1, 1],
        [0, 1],
      ],
    ],
  };

  it('suppresses cliff skirts when cliffEdges is none', () => {
    const tsAll = new Tileset({});
    tsAll.tileSize = 16;
    tsAll.sheetSize = [64, 64];
    tsAll.textures = { FLOOR: [0, 0] };
    tsAll.geometry = { FLAT: { ...flatGeo, cliffEdges: 'all' } };

    const tsNone = new Tileset({});
    tsNone.tileSize = 16;
    tsNone.sheetSize = [64, 64];
    tsNone.textures = { FLOOR: [0, 0] };
    tsNone.geometry = { FLAT: { ...flatGeo, cliffEdges: 'none' } };

    const zAll = makeZone(tsAll, [['FLAT', 'FLOOR', 1]], [[1]], [1, 1]);
    const zNone = makeZone(tsNone, [['FLAT', 'FLOOR', 1]], [[1]], [1, 1]);

    const chunksAll = buildZoneChunks(zAll);
    const chunksNone = buildZoneChunks(zNone);

    // 2 top tris (6 verts) + 4 cliff sides * 6 verts = 30 verts vs only 6 verts when cliffEdges='none'
    expect(chunksAll[0].numItems).toBe(30);
    expect(chunksNone[0].numItems).toBe(6);
  });

  it('suppresses terrace South cliff wall when a lower STAIR_N climbs into it from y+1', () => {
    const ts = new Tileset({});
    ts.tileSize = 16;
    ts.sheetSize = [64, 64];
    ts.textures = { FLOOR: [0, 0] };
    ts.geometry = {
      FLAT: { ...flatGeo, cliffEdges: 'auto' },
      STAIR_N_3D: {
        ...flatGeo,
        heightProfile: { mode: 'linear', minZ: 0, maxZ: 1, dir: 'N' },
        cliffEdges: 'auto',
      },
    };

    // 1x2 column: (0,0) is terrace at h=1, (0,1) is either FLAT or STAIR_N at h=0
    const zWithoutStair = makeZone(
      ts,
      [
        ['FLAT', 'FLOOR', 1],
        ['FLAT', 'FLOOR', 0],
      ],
      [[1], [0]],
      [1, 2]
    );
    const zWithStair = makeZone(
      ts,
      [
        ['FLAT', 'FLOOR', 1],
        ['STAIR_N_3D', 'FLOOR', 0],
      ],
      [[1], [0]],
      [1, 2]
    );

    const vertsWithout = buildZoneChunks(zWithoutStair)[0].numItems;
    const vertsWith = buildZoneChunks(zWithStair)[0].numItems;

    // Suppressing the South cliff face of (0,0) removes exactly 1 cliff quad (6 vertices)
    expect(vertsWithout - vertsWith).toBe(6);
  });
});
