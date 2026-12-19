import { describe, it, expect } from 'vitest';
import { createMapGLState, emitMultiLevelStructure } from '../render/mapWebGLRenderer.js';
import {
  ATMOSPHERE_LOOK_PRESETS,
  normRgbToHex,
  hexToNormRgb,
} from '../panels/AtmosphereAndLensPanel.jsx';

describe('mapWebGLRenderer multi-level structure emission', () => {
  const baseScene = {
    tiles: {
      WOOD_DECK: ['FLAT_ALL', 'wood', 0],
      STONE: ['FLAT_ALL', 'stone', 0],
    },
    tileset: {
      tileSize: 16,
      sheetSize: [64, 64],
      textures: {
        wood: [0, 0],
        stone: [1, 0],
      },
    },
  };

  it('emits an elevated deck slab for an overpass with walkable underpass', () => {
    const state = createMapGLState();
    const emitted = emitMultiLevelStructure(
      state,
      baseScene,
      2,
      3,
      0,
      { elevationType: 'overpass', upperZ: 2.5, upperTile: 'WOOD_DECK', underpassWalkable: true },
      'STONE'
    );
    expect(emitted).toBe(36); // 1 deck box (6 faces * 6 verts)
    expect(state.scratch.vertexCount).toBe(36);
    // Verify max Z matches upperZ = 2.5
    let maxZ = -Infinity;
    for (let i = 0; i < emitted; i++) {
      maxZ = Math.max(maxZ, state.scratch.positions[i * 3 + 2]);
    }
    expect(maxZ).toBeCloseTo(2.5, 4);
  });

  it('emits deck + edge curbs + support posts for a non-walkable-underpass bridge', () => {
    const state = createMapGLState();
    const emitted = emitMultiLevelStructure(
      state,
      baseScene,
      1,
      1,
      0,
      { elevationType: 'bridge', upperZ: 2, upperTile: 'WOOD_DECK', underpassWalkable: false },
      'STONE'
    );
    // 1 deck + 2 curbs + 4 support posts = 7 boxes * 36 verts
    expect(emitted).toBe(7 * 36);
  });

  it('emits 4 stepped treads for stairs oriented by stairsDir', () => {
    const state = createMapGLState();
    const emitted = emitMultiLevelStructure(
      state,
      baseScene,
      0,
      0,
      0,
      { elevationType: 'stairs', upperZ: 1, stairsDir: 'E' },
      'STONE'
    );
    expect(emitted).toBe(4 * 36);
  });

  it('emits rails and rungs for a ladder', () => {
    const state = createMapGLState();
    const emitted = emitMultiLevelStructure(
      state,
      baseScene,
      0,
      0,
      0,
      { elevationType: 'ladder', upperZ: 2, stairsDir: 'N' },
      'STONE'
    );
    // 2 rails + 5 rungs = 7 boxes * 36 verts
    expect(emitted).toBe(7 * 36);
  });

  it('emits nothing for ground cells', () => {
    const state = createMapGLState();
    expect(emitMultiLevelStructure(state, baseScene, 0, 0, 0, { elevationType: 'ground' })).toBe(0);
    expect(emitMultiLevelStructure(state, baseScene, 0, 0, 0, {})).toBe(0);
  });
});

describe('AtmosphereAndLensPanel presets & color helpers', () => {
  it('round-trips normalized RGB colors to hex and back', () => {
    const hex = normRgbToHex([1.0, 0.5, 0.0]);
    expect(hex).toBe('#ff8000');
    const rgb = hexToNormRgb(hex);
    expect(rgb[0]).toBeCloseTo(1.0, 2);
    expect(rgb[1]).toBeCloseTo(0.5, 2);
    expect(rgb[2]).toBeCloseTo(0.0, 2);
  });

  it('exposes complete look presets with swatch, atmosphere, and postProcessing', () => {
    expect(ATMOSPHERE_LOOK_PRESETS.length).toBeGreaterThanOrEqual(5);
    const ids = ATMOSPHERE_LOOK_PRESETS.map(p => p.id);
    for (const id of [
      'lantern_dusk',
      'noir_rain',
      'golden_hour',
      'cyber_neon',
      'candlelit_library',
      'alpine_mist',
    ]) {
      expect(ids).toContain(id);
    }
    for (const preset of ATMOSPHERE_LOOK_PRESETS) {
      expect(preset.swatch).toBeTruthy();
      expect(Array.isArray(preset.atmosphere.skyAmbient)).toBe(true);
      expect(Array.isArray(preset.atmosphere.groundAmbient)).toBe(true);
      expect(preset.postProcessing).toBeTruthy();
    }
  });
});
