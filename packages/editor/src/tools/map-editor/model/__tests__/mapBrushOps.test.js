import { describe, it, expect } from 'vitest';
import {
  lineCells,
  resolveAutotileVariant,
  refreshAutotileNeighbors,
  computeHeightOpAt,
} from '../mapBrushOps.js';

describe('mapBrushOps (ED-02)', () => {
  it('rasterizes Bresenham lines accurately', () => {
    expect(lineCells(0, 0, 3, 0)).toEqual([
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
    ]);
    expect(lineCells(0, 0, 2, 2)).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
    ]);
  });

  it('resolves autotile edge and corner variants and refreshes neighbors', () => {
    const tiles = { GRASS: {}, GRASS_NW: {}, GRASS_N: {}, GRASS_W: {}, GRASS_EDGE: {} };
    const grid = [
      ['EMPTY', 'EMPTY', 'EMPTY'],
      ['EMPTY', 'GRASS', 'GRASS'],
      ['EMPTY', 'GRASS', 'GRASS'],
    ];
    expect(resolveAutotileVariant(1, 1, 'GRASS', grid, tiles, true)).toBe('GRASS_NW');
    expect(resolveAutotileVariant(1, 1, 'GRASS', grid, tiles, false)).toBe('GRASS');

    refreshAutotileNeighbors(grid, 1, 1, 'GRASS', tiles, true);
    expect(grid[1][2]).toBe('GRASS_N');
    expect(grid[2][1]).toBe('GRASS_W');
  });

  it('computes raise, lower, smooth, and set height brush ops', () => {
    const grid = [
      [0, 1, 0],
      [1, 2, 1],
      [0, 1, 0],
    ];
    const inBounds = (x, y) => y >= 0 && y < 3 && x >= 0 && x < 3;
    expect(computeHeightOpAt(grid, 1, 1, { op: 'raise', currentHeight: 5, inBounds })).toBe(2.5);
    expect(computeHeightOpAt(grid, 1, 1, { op: 'lower', currentHeight: 5, inBounds })).toBe(1.5);
    expect(computeHeightOpAt(grid, 1, 1, { op: 'smooth', currentHeight: 5, inBounds })).toBe(1.25);
    expect(computeHeightOpAt(grid, 1, 1, { op: 'set', currentHeight: 3, inBounds })).toBe(3);
  });
});
