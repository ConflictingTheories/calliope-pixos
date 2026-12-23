/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { describe, expect, it, vi } from 'vitest';
import {
  TilesetBundle,
  computeBundleDiagnostics,
  resolveBundleInheritance,
} from '../tilesetBundle.js';

const FLAT_GEO = {
  type: 15,
  vertices: [
    [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
    ],
  ],
  surfaces: [
    [
      [0, 0],
      [1, 0],
      [1, 1],
    ],
  ],
};

describe('TilesetBundle — atomic cross-file operations & single undo stack', () => {
  it('cascades geometry renames into tiles.json and reverses both files in one undo', () => {
    const bundle = new TilesetBundle({
      dirPath: 'tilesets/village',
      tileset: { name: 'village', tileSize: 16, sheetSize: [64, 64], textures: { GRASS: [0, 0] } },
      tiles: { GRASS_TILE: ['FLAT_ALL', 'GRASS', 0] },
      geometry: { FLAT_ALL: FLAT_GEO },
    });

    const res = bundle.renameGeometry('FLAT_ALL', 'GROUND_QUAD');
    expect(res.ok).toBe(true);
    expect(res.touchedTiles).toEqual(['GRASS_TILE']);
    expect(bundle.geometryShapes.GROUND_QUAD).toBeDefined();
    expect(bundle.geometryShapes.FLAT_ALL).toBeUndefined();
    expect(bundle.tileDefs.GRASS_TILE).toEqual(['GROUND_QUAD', 'GRASS', 0]);
    expect(bundle.dirtyFiles).toEqual({ tileset: false, tiles: true, geometry: true });

    expect(bundle.undo()).toBe(true);
    expect(bundle.geometryShapes.FLAT_ALL).toBeDefined();
    expect(bundle.tileDefs.GRASS_TILE).toEqual(['FLAT_ALL', 'GRASS', 0]);

    expect(bundle.redo()).toBe(true);
    expect(bundle.geometryShapes.GROUND_QUAD).toBeDefined();
    expect(bundle.tileDefs.GRASS_TILE).toEqual(['GROUND_QUAD', 'GRASS', 0]);
  });

  it('cascades texture renames across tileset maps and tiles.json in one undoable step', () => {
    const bundle = new TilesetBundle({
      dirPath: 'tilesets/village',
      tileset: {
        name: 'village',
        tileSize: 16,
        sheetSize: [64, 64],
        textures: { LAVA: [0, 0] },
        emissive: { LAVA: 1.0 },
        wetness: { LAVA: 0.2 },
        reflectiveness: { LAVA: 0.35 },
        tileLights: { LAVA: { color: '#ff6600', intensity: 1.5 } },
      },
      tiles: { LAVA_POOL: ['FLAT_ALL', 'LAVA', 0] },
      geometry: { FLAT_ALL: FLAT_GEO },
    });

    const res = bundle.renameTexture('LAVA', 'MAGMA');
    expect(res.ok).toBe(true);
    expect(res.touchedTiles).toEqual(['LAVA_POOL']);
    expect(bundle.tileset.textures.MAGMA).toEqual([0, 0]);
    expect(bundle.tileset.emissive.MAGMA).toBe(1.0);
    expect(bundle.tileset.wetness.MAGMA).toBe(0.2);
    expect(bundle.tileset.reflectiveness.MAGMA).toBe(0.35);
    expect(bundle.tileset.tileLights.MAGMA).toEqual({ color: '#ff6600', intensity: 1.5 });
    expect(bundle.tileDefs.LAVA_POOL).toEqual(['FLAT_ALL', 'MAGMA', 0]);

    bundle.undo();
    expect(bundle.tileset.textures.LAVA).toEqual([0, 0]);
    expect(bundle.tileset.wetness.LAVA).toBe(0.2);
    expect(bundle.tileset.reflectiveness.LAVA).toBe(0.35);
    expect(bundle.tileDefs.LAVA_POOL).toEqual(['FLAT_ALL', 'LAVA', 0]);
  });

  it('materializes inherited geometry overrides and reverts cleanly back to parent', () => {
    const bundle = new TilesetBundle({
      dirPath: 'tilesets/addon',
      tileset: { name: 'addon', textures: { STONE: [0, 0] } },
      tiles: {},
      geometry: {},
      inherited: {
        geometry: { BASE_STAIRS: { ...FLAT_GEO, type: 15 } },
        tiles: { BASE_FLOOR: ['BASE_STAIRS', 'STONE', 0] },
      },
    });

    expect(bundle.getOrigin('geometry', 'BASE_STAIRS')).toBe('inherited');
    expect(bundle.overrideInherited('geometry', 'BASE_STAIRS').ok).toBe(true);
    expect(bundle.getOrigin('geometry', 'BASE_STAIRS')).toBe('override');

    expect(bundle.revertLocalOverride('geometry', 'BASE_STAIRS').ok).toBe(true);
    expect(bundle.getOrigin('geometry', 'BASE_STAIRS')).toBe('inherited');

    bundle.undo();
    expect(bundle.getOrigin('geometry', 'BASE_STAIRS')).toBe('override');
  });

  it('saves only dirty files in one atomic saveDirtyFiles pass', async () => {
    const bundle = new TilesetBundle({
      dirPath: 'tilesets/castle',
      tileset: { name: 'castle', textures: { BRICK: [0, 0] } },
      tiles: {},
      geometry: { FLAT_ALL: FLAT_GEO },
    });

    const created = bundle.createTileFromSelection({
      name: 'castle_floor',
      geometry: 'FLAT_ALL',
      texture: 'BRICK',
      zOffset: 0,
    });
    expect(created.ok).toBe(true);
    expect(created.tileName).toBe('CASTLE_FLOOR');

    const writeFile = vi.fn().mockResolvedValue(undefined);
    const { savedPaths } = await bundle.saveDirtyFiles(writeFile);
    expect(savedPaths).toEqual(['tilesets/castle/tiles.json']);
    expect(writeFile).toHaveBeenCalledTimes(1);
    expect(bundle.isDirty).toBe(false);
  });
});

describe('TilesetBundle — inheritance resolution & unified diagnostics', () => {
  it('resolves multi-level bundle inheritance with provenance', async () => {
    const packs = {
      base: {
        'tileset.json': { textures: { FLOOR: [0, 0] }, tileSize: 16, sheetSize: [64, 64] },
        'geometry.json': { FLAT_ALL: FLAT_GEO },
        'tiles.json': { FLOOR: ['FLAT_ALL', 'FLOOR', 0] },
      },
    };
    const res = await resolveBundleInheritance({
      tileset: { extends: ['base'], textures: { GOLD: [1, 0] } },
      tiles: { GOLD_FLOOR: ['FLAT_ALL', 'GOLD', 0] },
      geometry: {},
      loadParentComponent: async (parent, file) => packs[parent]?.[file] || null,
    });

    expect(res.resolvedGeometry.FLAT_ALL).toBeDefined();
    expect(res.provenance.geometry.FLAT_ALL).toEqual({ source: 'base', overridden: false });
    expect(res.resolvedTiles.FLOOR).toEqual(['FLAT_ALL', 'FLOOR', 0]);
    expect(res.resolvedTiles.GOLD_FLOOR).toEqual(['FLAT_ALL', 'GOLD', 0]);
  });

  it('reports cross-file missing references, UV mismatches, and atlas issues in one list', () => {
    const issues = computeBundleDiagnostics({
      tileset: {
        tileSize: 16,
        sheetSize: [32, 32],
        textures: { A: [0, 0], B: [0, 0], OOB: [9, 0] },
      },
      geometry: {
        BAD_GEO: { vertices: [[[0, 0, 0]]], surfaces: [] },
      },
      tiles: {
        BROKEN_TILE: ['NO_SUCH_GEO', 'NO_SUCH_TEX', 0],
      },
    });

    const ids = issues.map(i => i.id);
    expect(ids).toContain('atlas-dup:B');
    expect(ids).toContain('atlas-oob:OOB');
    expect(ids).toContain('geo-uv-mismatch:BAD_GEO');
    expect(ids).toContain('tile-missing-geo:BROKEN_TILE:0');
    expect(ids).toContain('tile-missing-tex:BROKEN_TILE:0');
  });
});
