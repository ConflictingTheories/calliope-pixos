import { describe, it, expect } from 'vitest';
import {
  PROCEDURAL_PRESETS,
  generateProceduralZone,
} from '../model/proceduralZone.js';

describe('proceduralZone', () => {
  it('generates deterministic terrain for the same seed and preset', () => {
    const opts = {
      preset: 'dungeon',
      width: 16,
      height: 14,
      seed: 'seed-42',
      elevationVariance: 3,
      includeProps: true,
      availableTiles: ['FLOOR', 'WALL', 'STONE'],
    };
    const a = generateProceduralZone(opts);
    const b = generateProceduralZone(opts);
    expect(a.cells).toEqual(b.cells);
    expect(a.heights).toEqual(b.heights);
    expect(a.attributes).toEqual(b.attributes);
    expect(a.lights).toEqual(b.lights);
  });

  it('produces valid dimensions across all 5 presets', () => {
    expect(PROCEDURAL_PRESETS.length).toBe(5);
    for (const preset of PROCEDURAL_PRESETS) {
      const result = generateProceduralZone({
        preset: preset.id,
        width: 14,
        height: 12,
        seed: 1234,
        elevationVariance: 2,
        includeProps: true,
        availableTiles: ['GRASS', 'STONE', 'WALL', 'WATER'],
      });
      expect(result.cells).toHaveLength(12);
      expect(result.cells[0]).toHaveLength(14);
      expect(result.heights).toHaveLength(12);
      expect(result.attributes).toHaveLength(12);
      expect(Array.isArray(result.lights)).toBe(true);
    }
  });

  it('creates multi-level stairs and overpass structures for courtyard and tactics_arena', () => {
    for (const preset of ['courtyard', 'tactics_arena']) {
      const result = generateProceduralZone({
        preset,
        width: 16,
        height: 14,
        seed: 777,
        elevationVariance: 2,
        includeProps: true,
        availableTiles: ['FLOOR', 'WALL', 'STONE'],
      });
      const flatAttrs = result.attributes.flat();
      const hasMultiLevel = flatAttrs.some(
        a => a?.elevationType === 'overpass' || a?.elevationType === 'stairs'
      );
      expect(hasMultiLevel).toBe(true);
    }
  });
});
