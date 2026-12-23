import { describe, it, expect, vi } from 'vitest';
import { normalizeAttenuation, normalizeZoneLight } from '../LightManager.js';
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

  it('uses canonical 0-1 RGB colors and range without legacy 0-255 or radius conversion', () => {
    const out = normalizeZoneLight({
      id: 'lamp',
      pos: [1, 2, 3],
      color: [1.0, 0.5, 0.0],
      range: 4,
    });

    expect(out.color[0]).toBeCloseTo(1.0);
    expect(out.color[1]).toBeCloseTo(0.5);
    expect(out.color[2]).toBeCloseTo(0.0);
    expect(out.attenuation).toEqual([1.0, 0.5, 0.0625]);

    const radiusIgnored = normalizeZoneLight({ id: 'old_radius', radius: 4 });
    expect(radiusIgnored.attenuation).toBeUndefined();
  });

  it('preserves explicit attenuation vectors and normalizes scalar attenuation', () => {
    expect(normalizeAttenuation(0.2)).toEqual([0.5, 0.2, 0.1]);
    expect(normalizeAttenuation([1, 0.3, 0.05])).toEqual([1, 0.3, 0.05]);
    const out = normalizeZoneLight({
      id: 'custom',
      attenuation: [1, 0.1, 0.02],
      range: 8,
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
          color: [1.0, 0.8, 0.4],
          range: 5,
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
    const [id, pos, color, attenuation, , density, , , flicker, type, angle] =
      addLight.mock.calls[0];
    expect(id).toBe('hearth');
    expect(pos).toEqual([2, 3, 1]);
    expect(color[0]).toBeCloseTo(1.0);
    expect(color[1]).toBeCloseTo(0.8);
    expect(color[2]).toBeCloseTo(0.4);
    expect(attenuation).toEqual([1.0, 0.4, 0.04]);
    expect(density).toBe(1.2);
    expect(flicker).toBe(true);
    expect(type).toBe('point');
    expect(angle).toBe(45);
  });

  it('preserves pure white [1, 1, 1] and primary [1, 0, 0] normalized colors without dividing by 255', () => {
    const white = normalizeZoneLight({ id: 'sun_white', color: [1, 1, 1] });
    expect(white.color).toEqual([1, 1, 1]);

    const red = normalizeZoneLight({ id: 'alert_red', color: [1, 0, 0] });
    expect(red.color).toEqual([1, 0, 0]);
  });

  it('supports all four schema light types (point, directional, spot, ambient) and spot cone angle', async () => {
    const { default: LightManager, lightTypeToCode } = await import('../LightManager.js');
    expect(lightTypeToCode('point')).toBe(0);
    expect(lightTypeToCode('directional')).toBe(1);
    expect(lightTypeToCode('spot')).toBe(2);
    expect(lightTypeToCode('ambient')).toBe(3);
    expect(lightTypeToCode('unknown')).toBe(0);

    const uniforms = {};
    const gl = {
      uniform1f: vi.fn((loc, val) => {
        uniforms[loc] = val;
      }),
      uniform3fv: vi.fn((loc, val) => {
        uniforms[loc] = val;
      }),
      uniform1i: vi.fn(),
    };
    const rm = {
      engine: { gl },
      shaderProgram: {
        maxLights: 8,
        uLightCount: 'uLightCount',
        uLights: Array.from({ length: 8 }, (_, i) => ({
          enabled: `enabled_${i}`,
          position: `position_${i}`,
          color: `color_${i}`,
          attenuation: `attenuation_${i}`,
          direction: `direction_${i}`,
          scatteringCoefficients: `scattering_${i}`,
          density: `density_${i}`,
          lightType: `lightType_${i}`,
          coneCos: `coneCos_${i}`,
        })),
      },
    };
    const lm = new LightManager(rm);
    lm.addLight(
      'spot_1',
      [2, 3, 5],
      [1, 0.9, 0.7],
      [1, 0.1, 0.02],
      [0, 0, -1],
      1.5,
      [0.1, 0.1, 0.1],
      true,
      null,
      'spot',
      30
    );
    lm.render();

    expect(uniforms.lightType_0).toBe(2);
    expect(uniforms.coneCos_0).toBeCloseTo(Math.cos((30 * Math.PI) / 180));

    // Patch-object updateLight (used by PixoScript update_light)
    const updated = lm.updateLight('spot_1', {
      type: 'ambient',
      color: [1.0, 0.5, 0.0],
      intensity: 0.6,
      angle: 60,
    });
    expect(updated).toBe(true);
    lm.render();
    expect(uniforms.lightType_0).toBe(3);
    expect(uniforms.density_0).toBeCloseTo(0.6);
    expect(uniforms.color_0[0]).toBeCloseTo(1.0);
    expect(uniforms.color_0[1]).toBeCloseTo(0.5);
  });
});
