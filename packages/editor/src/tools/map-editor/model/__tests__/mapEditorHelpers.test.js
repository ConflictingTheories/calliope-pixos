/*
 * ---------------------------------------------------------------
 *   PixoSpritz – Editor – map editor support helpers tests
 * ---------------------------------------------------------------
 * Covers the rules that were inline in the editor and caused real bugs:
 * save-layout sanitation, exact-first asset resolution, atlas UVs.
 */
import { describe, it, expect } from 'vitest';
import {
  buildMapSaveDocument,
  normalizeLight,
  rgbToHex,
  hexToRgb,
  resolveAssetPath,
  normalizePackagePath,
  textureCellUV,
  tileLayers,
  layersToTileArray,
  inBounds,
} from '../mapDocument.js';

describe('buildMapSaveDocument', () => {
  it('keeps cells/heights top-level so the shell can split sidecars', () => {
    const doc = buildMapSaveDocument(
      { tileset: 'dungeon', bounds: [0, 0, 2, 1] },
      { cells: [[1, 2]], heights: [[0, 1]], sprites: [{ id: 'a' }] }
    );
    expect(doc.cells).toEqual([[1, 2]]);
    expect(doc.heights).toEqual([[0, 1]]);
    expect(doc.sprites).toEqual([{ id: 'a' }]);
    expect(doc.tileset).toBe('dungeon');
  });

  it('drops undefined trigger keys and empty sidecar grids', () => {
    const doc = buildMapSaveDocument({ tileset: 'x' }, { cells: [[0]], heights: [], triggers: {} });
    expect('selectTrigger' in doc).toBe(false);
    expect('scripts' in doc).toBe(false);
    expect('heights' in doc).toBe(false);
  });

  it('keeps scripts when provided', () => {
    const doc = buildMapSaveDocument(
      { tileset: 'x' },
      { cells: [[0]], triggers: { scripts: [{ id: 's1', trigger: 't' }] } }
    );
    expect(doc.scripts).toHaveLength(1);
  });
});

describe('normalizeLight', () => {
  it('fills defaults while preserving extras', () => {
    const light = normalizeLight({ color: [0.2, 0.4], extra: 'keep' }, 2);
    expect(light.id).toBe('light-3');
    expect(light.pos).toEqual([0, 0, 0]);
    expect(light.color).toEqual([0.2, 0.4, 1]);
    expect(light.density).toBe(1);
    expect(light.enabled).toBe(true);
    expect(light.extra).toBe('keep');
  });
});

describe('color conversion', () => {
  it('round-trips canonical 0-1 rgb <-> hex', () => {
    expect(rgbToHex([1, 0.502, 0])).toBe('#ff8000');
    const rgb = hexToRgb('#ff8000');
    expect(rgb[0]).toBeCloseTo(1, 3);
    expect(rgb[1]).toBeCloseTo(128 / 255, 3);
    expect(rgb[2]).toBeCloseTo(0, 3);
  });
  it('clamps and tolerates bad input', () => {
    expect(rgbToHex([2, -0.5, 0.05])).toBe('#ff000d');
    expect(hexToRgb('nope')).toEqual([1, 1, 1]);
  });
});

describe('normalizePackagePath', () => {
  it('collapses dot segments and slashes', () => {
    expect(normalizePackagePath('a/./b/../c//d.png')).toBe('a/c/d.png');
    expect(normalizePackagePath('../escape.png')).toBe('escape.png');
  });
});

describe('resolveAssetPath', () => {
  const paths = [
    'tilesets/overworld.png',
    'tiles/floor.png',
    'maps/village/tileset.json',
    'maps/village/local.png',
    'assets/audio/theme.mp3',
    'sfx/boom.wav',
  ];

  it('prefers an exact path over a basename match', () => {
    expect(resolveAssetPath('tiles/floor.png', paths)).toBe('tiles/floor.png');
  });

  it('strips known package prefixes', () => {
    expect(resolveAssetPath('assets/sfx/boom.wav', paths)).toBe('sfx/boom.wav');
  });

  it('resolves a relative reference against the referring document', () => {
    expect(resolveAssetPath('local.png', paths, { fromPath: 'maps/village/map.json' })).toBe(
      'maps/village/local.png'
    );
  });

  it('falls back to a unique basename', () => {
    expect(resolveAssetPath('overworld.png', paths)).toBe('tilesets/overworld.png');
  });

  it('returns null for ambiguous or missing references', () => {
    expect(resolveAssetPath('missing.png', paths)).toBeNull();
    expect(resolveAssetPath('', paths)).toBeNull();
  });
});

describe('textureCellUV', () => {
  const tileset = { tileSize: 16, sheetSize: [64, 32], textures: { GRASS: [2, 1] } };

  it('maps a cell to normalized UVs', () => {
    const uv = textureCellUV(tileset, 'GRASS');
    expect(uv).toEqual({ u0: 32 / 64, v0: 16 / 32, u1: 48 / 64, v1: 32 / 32 });
  });

  it('falls back to the image natural size when sheetSize is missing', () => {
    const uv = textureCellUV({ tileSize: 8, textures: { A: [1, 0] } }, 'A', {
      imageSize: [32, 16],
    });
    expect(uv).toEqual({ u0: 8 / 32, v0: 0, u1: 16 / 32, v1: 8 / 16 });
  });

  it('returns null for unknown texture', () => {
    expect(textureCellUV(tileset, 'NOPE')).toBeNull();
  });
});

describe('tile layer round-trip', () => {
  it('splits and rejoins the flat triplet array', () => {
    const flat = ['FLAT_ALL', 'FLOOR', 0, 'WALL_N', 'BRICK', 1];
    const layers = tileLayers(flat);
    expect(layers).toHaveLength(2);
    expect(layers[1]).toEqual({ geometry: 'WALL_N', texture: 'BRICK', zOffset: 1 });
    expect(layersToTileArray(layers)).toEqual(flat);
  });
});

describe('inBounds', () => {
  const cells = [
    [0, 0],
    [0, 0],
  ];
  it('checks row-major bounds', () => {
    expect(inBounds(cells, 0, 0)).toBe(true);
    expect(inBounds(cells, 1, 1)).toBe(true);
    expect(inBounds(cells, 2, 0)).toBe(false);
    expect(inBounds(cells, 0, 2)).toBe(false);
    expect(inBounds(null, 0, 0)).toBe(false);
  });
});
