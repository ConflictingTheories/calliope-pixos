import { describe, it, expect, vi } from 'vitest';
import { normalizeAttenuation, normalizeZoneLight } from '../lighting/LightManager.js';
import { activateZone } from '../../scene/zone/ZoneLifecycle.js';
import { spawnZoneEmitters } from '../../scene/zone/ZoneRenderer.js';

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
    const { default: LightManager, lightTypeToCode } = await import('../lighting/LightManager.js');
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

  it('normalizes tileLights via normalizeZoneLight in spawnZoneEmitters using range and intensity', () => {
    const addLight = vi.fn();
    const removeByPrefix = vi.fn();
    const zone = {
      id: 'ember_square',
      size: [2, 1],
      bounds: [0, 0, 2, 1],
      cells: [
        ['CUBE', 'LANTERN_1', 0],
        ['CUBE', 'OLD_RADIUS', 0],
      ],
      tileset: {
        getTileHeight: () => 0,
        tileLights: {
          LANTERN_1: {
            color: [1.0, 0.72, 0.3],
            range: 5,
            intensity: 0.9,
          },
          OLD_RADIUS: {
            color: [0.5, 0.8, 1.0],
            radius: 7,
          },
        },
      },
      engine: {
        renderManager: {
          lightManager: { addLight, removeByPrefix },
        },
      },
    };

    spawnZoneEmitters(zone);

    expect(removeByPrefix).toHaveBeenCalledWith('tile:ember_square:');
    expect(addLight).toHaveBeenCalledTimes(2);

    const [id0, , col0, atten0, , dens0, , , , type0, angle0] = addLight.mock.calls[0];
    expect(id0).toBe('tile:ember_square:0_0_0');
    expect(col0).toEqual([1.0, 0.72, 0.3]);
    expect(atten0).toEqual([1.0, 0.4, 0.04]);
    expect(dens0).toBe(0.9);
    expect(type0).toBe('point');
    expect(angle0).toBe(45);

    const [id1, , col1, atten1, , dens1] = addLight.mock.calls[1];
    expect(id1).toBe('tile:ember_square:1_0_0');
    expect(col1).toEqual([0.5, 0.8, 1.0]);
    expect(atten1).toEqual([0.15, 0.28, 0.16]);
    expect(dens1).toBe(0.35);
  });

  it('exposes pixos.get_current_zone_id and pixos.set_post_processing bindings', async () => {
    const { createZoneBindings } = await import('../../../scripting/bindings/zoneBindings.js');
    const { createRenderBindings } =
      await import('../../../scripting/bindings/cameraVfxBindings.js');

    const applyEffect = vi.fn(() => true);
    const clearEffects = vi.fn();
    const zone = { id: 'clockwork_bridge', atmosphere: {}, postProcessing: null };
    const engine = {
      world: { currentZoneId: 'clockwork_bridge', currentZone: zone },
      spritz: { world: { currentZoneId: 'clockwork_bridge', currentZone: zone } },
      renderManager: { effectManager: { applyEffect, clearEffects } },
    };

    const zBindings = createZoneBindings({
      engine,
      envScope: { zone },
      pixoscript: {},
      toPlainVal: v => v,
      toLuaVal: v => v,
      lib: {},
    });
    expect(zBindings.get_current_zone_id()).toBe('clockwork_bridge');

    const rBindings = createRenderBindings({
      engine,
      toPlainVal: v => v,
      toLuaVal: v => v,
    });
    const cfg = {
      bloom: { intensity: 0.4, threshold: 0.85, radius: 1.8 },
      vignette: { intensity: 0.5 },
      colorGrade: { saturation: 0.35 },
    };
    expect(rBindings.set_post_processing(cfg)).toBe(true);
    expect(zone.postProcessing).toMatchObject({
      bloom: { enabled: true, intensity: 0.4, threshold: 0.85, radius: 1.8 },
      vignette: { enabled: true, intensity: 0.5 },
      colorGrade: { enabled: true, saturation: 0.35 },
    });
    expect(clearEffects).toHaveBeenCalledTimes(1);
    expect(applyEffect).toHaveBeenCalledWith('bloom', expect.objectContaining({ uIntensity: 0.4 }));
    expect(applyEffect).toHaveBeenCalledWith(
      'vignette',
      expect.objectContaining({ uIntensity: 0.5 })
    );
    expect(applyEffect).toHaveBeenCalledWith(
      'colorGrade',
      expect.objectContaining({ uSaturation: 0.35 })
    );
  });
});
