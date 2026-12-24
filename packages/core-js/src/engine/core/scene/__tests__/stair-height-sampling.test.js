/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { describe, it, expect } from 'vitest';
import Tileset from '../../resource/Tileset.js';
import {
  getGroundHeight,
  getHeight,
  isInZone,
  getCellAttribute,
  getElevationLayers,
} from '../zone/ZoneData.js';
import {
  advanceSpriteTileStep,
  getSpriteFootSampleCoords,
  moveSpriteTo,
} from '../sprite/SpriteMotion.js';

function createStairZone() {
  const tileset = new Tileset({});
  tileset.geometry = {
    FLAT: {
      type: 15,
      vertices: [
        [
          [0, 1, 0],
          [1, 1, 0],
          [1, 0, 0],
        ],
        [
          [0, 1, 0],
          [1, 0, 0],
          [0, 0, 0],
        ],
      ],
    },
    ASTRAL_STAIR_N: {
      type: 15,
      heightProfile: { mode: 'linear', minZ: 0, maxZ: 1, dir: 'N' },
      vertices: [],
    },
  };

  // 3x3 strip: row 0 = upper landing (z=1), row 1 = stair N (z=0->1), row 2 = lower floor (z=0)
  const cells = [
    ['FLAT', 'T', 0],
    ['FLAT', 'T', 0],
    ['FLAT', 'T', 0],
    ['ASTRAL_STAIR_N', 'T', 0],
    ['ASTRAL_STAIR_N', 'T', 0],
    ['ASTRAL_STAIR_N', 'T', 0],
    ['FLAT', 'T', 0],
    ['FLAT', 'T', 0],
    ['FLAT', 'T', 0],
  ];
  const heights = [
    [1, 1, 1],
    [0, 0, 0],
    [0, 0, 0],
  ];

  const zone = {
    bounds: [0, 0, 3, 3],
    size: [3, 3],
    cells,
    heights,
    walkability: new Array(9).fill(15),
    tileset,
    objectList: [],
    objectDict: {},
    isInZone: (x, y) => isInZone(zone, x, y),
    getCellAttribute: (lx, ly) => getCellAttribute(zone, lx, ly),
    _getGroundHeight: (x, y) => getGroundHeight(zone, x, y),
    getElevationLayers: (x, y) => getElevationLayers(zone, x, y),
    getHeight: (x, y, curZ) => getHeight(zone, x, y, curZ),
  };
  return zone;
}

describe('Sprite foot-anchor stair height sampling', () => {
  it('samples ground height at the rendered foot anchor (pos + 0.5 + drawOffset)', () => {
    const sprite = {
      pos: { x: 1, y: 1, z: 0 },
      getDrawOffsetArray: () => [0, 0, 0],
    };
    expect(getSpriteFootSampleCoords(sprite, 1, 1, { bounds: [0, 0, 3, 3] })).toEqual([1.5, 1.5]);
  });

  it('clamps edge drawOffset foot samples inside zone bounds', () => {
    const sprite = {
      pos: { x: 2, y: 2, z: 0 },
      getDrawOffsetArray: () => [0.6, 0.6, 0],
    };
    const [hx, hy] = getSpriteFootSampleCoords(sprite, 2, 2, { bounds: [0, 0, 3, 3] });
    expect(hx).toBeLessThan(3);
    expect(hy).toBeLessThan(3);
  });

  it('climbs STAIR_N_3D smoothly at foot center instead of floating at the north edge', () => {
    const zone = createStairZone();
    const sprite = {
      pos: { x: 1, y: 2, z: 0 },
      zone,
      getDrawOffsetArray: () => [0, 0, 0],
      _tileStep: {
        fromX: 1,
        fromY: 2,
        toX: 1,
        toY: 1,
        elapsed: 0,
        durationMs: 200,
        zone,
      },
    };

    // Halfway through step (pos.y = 1.5 -> feet at y = 2.0, bottom edge of stair): z must still be 0
    advanceSpriteTileStep(sprite, 100, 100);
    expect(sprite.pos.y).toBeCloseTo(1.5, 5);
    expect(sprite.pos.z).toBeCloseTo(0.0, 4);

    // 75% through step (pos.y = 1.25 -> feet at y = 1.75, lower quarter of stair): z = 0.25
    advanceSpriteTileStep(sprite, 50, 150);
    expect(sprite.pos.y).toBeCloseTo(1.25, 5);
    expect(sprite.pos.z).toBeCloseTo(0.25, 4);

    // Arrival on stair tile (pos.y = 1.0 -> feet at y = 1.5, middle of stair): z = 0.50 (NOT 1.0!)
    advanceSpriteTileStep(sprite, 50, 200);
    expect(sprite.pos.y).toBeCloseTo(1.0, 5);
    expect(sprite.pos.z).toBeCloseTo(0.5, 4);
    expect(sprite._tileStep).toBeNull();

    // Next step onto upper landing (1,1) -> (1,0)
    sprite._tileStep = {
      fromX: 1,
      fromY: 1,
      toX: 1,
      toY: 0,
      elapsed: 0,
      durationMs: 200,
      zone,
    };

    // 25% through step (pos.y = 0.75 -> feet at y = 1.25, upper quarter of stair): z = 0.75
    advanceSpriteTileStep(sprite, 50, 250);
    expect(sprite.pos.z).toBeCloseTo(0.75, 4);

    // 50% through step (pos.y = 0.5 -> feet at y = 1.0, top of stair): z = 1.0
    advanceSpriteTileStep(sprite, 50, 300);
    expect(sprite.pos.z).toBeCloseTo(1.0, 4);

    // Arrival on upper landing (pos.y = 0.0 -> feet at y = 0.5): z = 1.0
    advanceSpriteTileStep(sprite, 100, 400);
    expect(sprite.pos.z).toBeCloseTo(1.0, 4);
  });

  it('places moveSpriteTo on the middle stair elevation at tile center', () => {
    const zone = createStairZone();
    const sprite = {
      pos: { x: 1, y: 2, z: 0 },
      zone,
      currentAnimation: 'idle',
      setAnimation: () => {},
      getDrawOffsetArray: () => [0, 0, 0],
    };
    moveSpriteTo(sprite, 1, 1);
    expect(sprite.pos.z).toBeCloseTo(0.5, 4);
  });
});
