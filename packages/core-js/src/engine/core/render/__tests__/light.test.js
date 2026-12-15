import { describe, it, expect, vi } from 'vitest';
import { normalizeAttenuation, normalizeZoneLight } from '../light.js';
import { activateZone } from '../../scene/zone/ZoneLifecycle.js';

describe('light normalization & zone reactivation parity', () => {
  it('normalizes canonical 0-1 RGB lights with range and intensity', () => {
    const out = normalizeZoneLight({
      id: 'torch_1',
      pos: [4, 5, 2],
      color: [1.0, 0.75, 0.4],
      range: 10,
      intensity: 1.4,
      flicker: { speed: 0.2, amount: 0.15 },
    });

    expect(out.id).toBe('torch_1');
    expect(out.color).toEqual([1.0, 0.75, 0.4]);
    expect(out.density).toBe(1.4);
    expect(out.attenuation).toEqual([1.0, 0.2, 0.01]);
    expect(out.flicker).toEqual({ speed: 0.2, amount: 0.15 });
  });

  it('normalizes legacy 0-255 RGB colors and radius into engine units', () => {
    const out = normalizeZoneLight({
      id: 'legacy_lamp',
      pos: [1, 2, 3],
      color: [255, 127.5, 0],
      radius: 4,
    });

    expect(out.color[0]).toBeCloseTo(1.0);
    expect(out.color[1]).toBeCloseTo(0.5);
    expect(out.color[2]).toBeCloseTo(0.0);
    expect(out.attenuation).toEqual([1.0, 0.5, 0.0625]);
  });

  it('preserves explicit attenuation vectors and normalizes scalar attenuation', () => {
    expect(normalizeAttenuation(0.2)).toEqual([0.5, 0.2, 0.1]);
    expect(normalizeAttenuation([1, 0.3, 0.05])).toEqual([1, 0.3, 0.05]);
    const out = normalizeZoneLight({
      id: 'custom',
      attenuation: [1, 0.1, 0.02],
      radius: 8,
    });
    expect(out.attenuation).toEqual([1, 0.1, 0.02]);
  });

  it('uses normalizeZoneLight when reactivating a zone via activateZone', () => {
    const addLight = vi.fn();
    const zone = {
      id: 'tavern',
      lights: [
        {
          id: 'hearth',
          pos: [2, 3, 1],
          color: [255, 204, 102],
          radius: 5,
          intensity: 1.2,
          flicker: true,
        },
      ],
      spriteList: [],
      objectList: [],
      engine: {
        renderManager: {
          lightManager: { addLight },
        },
      },
    };

    activateZone(zone);

    expect(addLight).toHaveBeenCalledTimes(1);
    const [id, pos, color, attenuation, , density, , , flicker] = addLight.mock.calls[0];
    expect(id).toBe('hearth');
    expect(pos).toEqual([2, 3, 1]);
    expect(color[0]).toBeCloseTo(1.0);
    expect(color[1]).toBeCloseTo(0.8);
    expect(color[2]).toBeCloseTo(0.4);
    expect(attenuation).toEqual([1.0, 0.4, 0.04]);
    expect(density).toBe(1.2);
    expect(flicker).toBe(true);
  });
});
