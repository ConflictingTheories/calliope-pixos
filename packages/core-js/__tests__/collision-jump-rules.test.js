import { describe, expect, it } from 'vitest';
import { Direction } from '../src/engine/utils/enums.js';
import {
  getElevationLayers,
  getHeight,
  getObjectContactBounds,
  isWalkable,
} from '../src/engine/core/scene/zone/ZoneData.js';

function makeMockZone({
  width = 10,
  height = 10,
  walkability,
  attributes = [],
  objects = {},
  heights,
} = {}) {
  const wArr = new Uint16Array(width * height);
  wArr.fill(Direction.All);
  if (Array.isArray(walkability)) {
    for (let i = 0; i < walkability.length; i++) wArr[i] = walkability[i];
  }
  const zone = {
    bounds: [0, 0, width, height],
    size: [width, height],
    walkability: wArr,
    attributes,
    heights: heights || Array.from({ length: height }, () => Array(width).fill(1)),
    cells: [],
    spriteDict: {},
    objectDict: objects,
    objectList: Object.values(objects),
    isInZone: (x, y) => x >= 0 && y >= 0 && x < width && y < height,
    getCellAttribute: (lx, ly) => attributes[ly]?.[lx] || null,
    _getObjectContactBounds: o => getObjectContactBounds(o),
    _getGroundHeight: (x, y) => {
      const gx = Math.floor(x);
      const gy = Math.floor(y);
      return zone.heights[gy]?.[gx] ?? 1;
    },
    getElevationLayers: (x, y) => getElevationLayers(zone, x, y),
  };
  return zone;
}

describe('3D object collision, step-over, jump clearance, and allowJump rules', () => {
  it('allows stepping onto/over low solid 3D props (<= 0.45 high) and lifts getHeight onto top', () => {
    const lowStep = {
      id: 'low_curb',
      pos: { x: 3, y: 3, z: 1 },
      scale: { x: 1, y: 1, z: 0.35 },
      size: { x: 1, y: 1, z: 1 },
      blocking: true,
    };
    const zone = makeMockZone({ objects: { low_curb: lowStep } });

    expect(isWalkable(zone, 3.5, 3.5, Direction.All, 'avatar', { z: 1 })).toBe(true);
    expect(getHeight(zone, 3.5, 3.5, 1)).toBeCloseTo(1.35, 3);
  });

  it('blocks walking through medium props (0.75 high) but allows jumping over / landing on top when jump clears height', () => {
    const crate = {
      id: 'crate_1',
      pos: { x: 4, y: 4, z: 1 },
      scale: { x: 1, y: 1, z: 0.75 },
      size: { x: 1, y: 1, z: 1 },
      blocking: true,
    };
    const zone = makeMockZone({ objects: { crate_1: crate } });

    // Grounded walking into crate is blocked
    expect(isWalkable(zone, 4.5, 4.5, Direction.All, 'avatar', { z: 1, airborne: false })).toBe(
      false
    );
    // Low jump (z=1.3 < topZ 1.75 - 0.12) is still blocked
    expect(isWalkable(zone, 4.5, 4.5, Direction.All, 'avatar', { z: 1.3, airborne: true })).toBe(
      false
    );
    // High jump (z=1.7 >= topZ 1.75 - 0.12) clears crate and lands on top (1.75)
    expect(isWalkable(zone, 4.5, 4.5, Direction.All, 'avatar', { z: 1.7, airborne: true })).toBe(
      true
    );
    expect(getHeight(zone, 4.5, 4.5, 1.7)).toBeCloseTo(1.75, 3);
  });

  it('blocks both walking and normal jumping through tall buildings', () => {
    const cottage = {
      id: 'cottage',
      pos: { x: 5, y: 2, z: 1 },
      scale: { x: 1, y: 1, z: 3.6 },
      userScale: [3.6, 3.6, 3.6],
      contactFootprint: [0.68, 0.48, 0.85],
      size: { x: 1, y: 1, z: 1 },
      blocking: true,
    };
    const zone = makeMockZone({ objects: { cottage } });

    expect(isWalkable(zone, 5.5, 2.5, Direction.All, 'avatar', { z: 1, airborne: false })).toBe(
      false
    );
    // Typical jump peak (~2.2) cannot pass through a tall cottage (topZ ~4.06)
    expect(isWalkable(zone, 5.5, 2.5, Direction.All, 'avatar', { z: 2.2, airborne: true })).toBe(
      false
    );
  });

  it('blocks jumping into non-walkable tiles (e.g. water) unless allowJump is explicitly true', () => {
    const walkability = Array(100).fill(Direction.All);
    // Tile (2, 2): water (non-walkable, no allowJump)
    walkability[2 * 10 + 2] = 0;
    // Tile (3, 2): secret gap (non-walkable, allowJump: true)
    walkability[2 * 10 + 3] = 0;

    const attributes = Array.from({ length: 10 }, () => Array(10).fill(null));
    attributes[2][3] = { walkable: false, allowJump: true };

    const zone = makeMockZone({ walkability, attributes });

    // Water tile blocks walking AND jumping
    expect(isWalkable(zone, 2.5, 2.5, Direction.All, 'avatar', { z: 1, airborne: false })).toBe(
      false
    );
    expect(isWalkable(zone, 2.5, 2.5, Direction.All, 'avatar', { z: 1.8, airborne: true })).toBe(
      false
    );

    // Secret allowJump tile blocks walking, but ALLOWS jumping
    expect(isWalkable(zone, 3.5, 2.5, Direction.All, 'avatar', { z: 1, airborne: false })).toBe(
      false
    );
    expect(isWalkable(zone, 3.5, 2.5, Direction.All, 'avatar', { z: 1.8, airborne: true })).toBe(
      true
    );
  });
});
