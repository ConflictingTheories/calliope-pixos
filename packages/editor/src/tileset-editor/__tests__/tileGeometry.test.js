/** @vitest-environment node */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  atlasCellUV,
  buildTileTriangles,
  makeIsoCamera,
  trianglesBounds,
} from '../tileGeometry.js';

const DEMO = resolve(
  process.cwd(),
  'packages/demos/example-spritz/tilesets/common'
);
const read = name => JSON.parse(readFileSync(resolve(DEMO, name), 'utf8'));

const tileset = read('tileset.json');
const geometry = read('geometry.json');
const tiles = read('tiles.json');

describe('tile geometry pipeline (engine parity)', () => {
  it('computes atlas cell UVs in cell units like textureCellUV', () => {
    const cell = atlasCellUV(tileset, 'WALL');
    expect(cell).toBeTruthy();
    const tileSize = tileset.tileSize;
    const [col, row] = tileset.textures.WALL;
    expect(cell.u0).toBeCloseTo((col * tileSize) / tileset.sheetSize[0]);
    expect(cell.v0).toBeCloseTo((row * tileSize) / tileset.sheetSize[1]);
    // One atlas cell spans exactly tileSize/sheet pixels in UV space.
    expect(cell.cellU).toBeCloseTo(tileSize / tileset.sheetSize[0]);
  });

  it('expands a real tile into textured triangles with Z-offset stacking', () => {
    // A multi-geometry, multi-Z tile from the demo: N_STAIR stacks four geoms.
    const name = 'N_STAIR';
    const def = tiles[name];
    expect(Array.isArray(def)).toBe(true);
    expect(def.length).toBeGreaterThan(3);
    const tris = buildTileTriangles(def, geometry, tileset, {
      imageSize: tileset.sheetSize,
    });
    expect(tris.length).toBeGreaterThan(0);
    for (const t of tris) {
      expect(t.tri).toHaveLength(3);
      expect(t.uv).toHaveLength(3);
      for (const p of t.tri) expect(p.every(Number.isFinite)).toBe(true);
      for (const uv of t.uv) expect(uv.every(Number.isFinite)).toBe(true);
    }

    // The stacked tile has real vertical extent (Z-up height).
    const b = trianglesBounds(tris);
    expect(b.maxZ - b.minZ).toBeGreaterThan(0);
    // Payload = every geometry's triangle count, proving all layers are emitted.
    let expected = 0;
    for (let i = 0; i < def.length; i += 3) expected += geometry[def[i]]?.vertices?.length || 0;
    expect(tris.length).toBe(expected);
  });

  it('applies the geometry.surfaces UVs, not a generic unit quad', () => {
    // WALL_T faces are two cells tall: surface v reaches 2.
    const wall = buildTileTriangles(['WALL_T', 'WALL', 0], geometry, tileset, {
      imageSize: tileset.sheetSize,
    });
    expect(wall.length).toBe(geometry.WALL_T.vertices.length);
    const vSpan = wall.flatMap(t => t.uv.map(uv => uv[1]));
    const minV = Math.min(...vSpan);
    const maxV = Math.max(...vSpan);
    const cellV = atlasCellUV(tileset, 'WALL').cellV;
    // The tallest face spans two atlas cells vertically.
    expect(maxV - minV).toBeGreaterThan(cellV * 1.5);
  });

  it('projects with a Z-up camera (vertical world axis maps to screen up)', () => {
    const cam = makeIsoCamera({ angleY: 0.6, angleX: 0.5, distance: 8 });
    const origin = cam.project([0, 0, 0]);
    const up = cam.project([0, 0, 1]);
    // +Z (up) must increase projected Y (which the painter maps to screen up).
    expect(up[1]).toBeGreaterThan(origin[1]);
  });

  it('reports bounds covering the full stacked tile', () => {
    const tris = buildTileTriangles(tiles.N_STAIR, geometry, tileset);
    const b = trianglesBounds(tris);
    expect(b.maxZ).toBeGreaterThan(b.minZ);
  });
});
