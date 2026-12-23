import { describe, it, expect } from 'vitest';
import { toLightEditor, toMapLight } from '../zipHelpers.js';

describe('zipHelpers light schema bridge', () => {
  it('reads canonical 0-1 RGB colors and range into normalized editor light state', () => {
    const edited = toLightEditor({
      id: 'lantern',
      color: [1.0, 0.5, 0],
      density: 1.3,
      range: 12,
      flicker: true,
    });

    expect(edited.type).toBe('point');
    expect(edited.color[0]).toBeCloseTo(1);
    expect(edited.color[1]).toBeCloseTo(0.5);
    expect(edited.color[2]).toBeCloseTo(0);
    expect(edited.intensity).toBe(1.3);
    expect(edited.range).toBe(12);
    expect(edited.radius).toBeUndefined();
    expect(edited.flicker).toEqual({ speed: 0.14, amount: 0.12 });
  });

  it('serializes map lights in canonical 0-1 RGB and preserves extended fields', () => {
    const saved = toMapLight({
      id: 'spot_1',
      type: 'spot',
      pos: [3, 4, 5],
      color: [0.9, 0.6, 0.3],
      intensity: 1.5,
      range: 14,
      direction: [0, 0.5, -1],
      angle: 35,
      castShadow: true,
      flicker: { speed: 0.25, amount: 0.18 },
      scatteringCoefficients: [0.1, 0.08, 0.05],
    });

    expect(saved.color).toEqual([0.9, 0.6, 0.3]);
    expect(saved.color.every(v => v >= 0 && v <= 1)).toBe(true);
    expect(saved.type).toBe('spot');
    expect(saved.intensity).toBe(1.5);
    expect(saved.density).toBe(1.5);
    expect(saved.range).toBe(14);
    expect(saved.radius).toBeUndefined();
    expect(saved.direction).toEqual([0, 0.5, -1]);
    expect(saved.angle).toBe(35);
    expect(saved.castShadow).toBe(true);
    expect(saved.flicker).toEqual({ speed: 0.25, amount: 0.18 });
    expect(saved.scatteringCoefficients).toEqual([0.1, 0.08, 0.05]);
  });
});
