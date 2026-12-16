import { describe, it, expect, vi } from 'vitest';
import Zone from '../src/engine/core/scene/Zone.js';

function createMockZone(heights, attributes, renderManager = null) {
  const mockWorld = {
    id: 'test-world',
    engine: {
      nextObjectId: () => 1,
      renderManager: renderManager || {},
    },
  };
  const zone = new Zone('test_zone', mockWorld);
  const rows = heights.length;
  const cols = heights[0]?.length || 0;
  zone.bounds = [0, 0, cols, rows];
  zone.size = [cols, rows];
  zone.heights = heights;
  zone.attributes = attributes;
  // Stub getHeight to return the cell height directly for unit testing elevation traversal
  zone.getHeight = (x, y) => {
    const gx = Math.floor(x);
    const gy = Math.floor(y);
    return heights?.[gy]?.[gx] ?? 0;
  };
  return zone;
}

describe('Zone multi-level height traversal', () => {
  it('returns both ground and elevated layers for overpass/bridge cells', () => {
    const zone = createMockZone(
      [[0, 0]],
      [
        [
          { elevationType: 'ground' },
          { elevationType: 'overpass', upperZ: 2.0, underpassWalkable: true },
        ],
      ]
    );
    const layers = zone.getElevationLayers(1, 0);
    expect(layers).toHaveLength(2);
    expect(layers[0]).toMatchObject({ z: 0, type: 'ground', walkable: true });
    expect(layers[1]).toMatchObject({ z: 2.0, type: 'overpass', walkable: true });
  });

  it('allows climbing tall elevation gaps on stairs and ladders, while blocking sheer cliffs', () => {
    const zone = createMockZone(
      [[0, 2, 1.5, 3]],
      [
        [
          { elevationType: 'ground' },
          { elevationType: 'ground' },
          { elevationType: 'stairs' },
          { elevationType: 'ladder' },
        ],
      ]
    );
    expect(zone.canTraverseElevation(0, 0, 0, 1, 0)).toMatchObject({ allowed: false });
    expect(zone.canTraverseElevation(0, 0, 0, 2, 0)).toMatchObject({
      allowed: true,
      targetZ: 1.5,
      layerType: 'stairs',
    });
    expect(zone.canTraverseElevation(0, 0, 0, 3, 0)).toMatchObject({
      allowed: true,
      targetZ: 3,
      layerType: 'ladder',
    });
  });

  it('keeps an actor on the appropriate layer when crossing under vs over an overpass', () => {
    const zone = createMockZone(
      [[0, 0, 2]],
      [
        [
          { elevationType: 'ground' },
          { elevationType: 'overpass', upperZ: 2.0, underpassWalkable: true },
          { elevationType: 'ground' },
        ],
      ]
    );
    expect(zone.canTraverseElevation(0, 0, 0, 1, 0)).toMatchObject({
      allowed: true,
      targetZ: 0,
      layerType: 'ground',
    });
    expect(zone.canTraverseElevation(2, 0, 2, 1, 0)).toMatchObject({
      allowed: true,
      targetZ: 2,
      layerType: 'overpass',
    });
  });
});

describe('Zone applyAtmosphere post-processing uniform wiring', () => {
  it('wires focalShift, bloom, colorGrade, vignette, chromaticAberration, filmGrain, and crt uniforms', () => {
    const applied = {};
    const clearEffects = vi.fn();
    const applyEffect = vi.fn((name, uniforms) => {
      applied[name] = uniforms;
    });
    const renderManager = {
      effectManager: { clearEffects, applyEffect },
    };
    const zone = createMockZone([[0]], [[{}]], renderManager);
    zone.atmosphere = {
      sunIntensity: 1.3,
      skyAmbient: [0.7, 0.8, 0.9],
      groundAmbient: [0.3, 0.3, 0.4],
      rimLightStrength: 0.4,
    };
    zone.postProcessing = {
      bloom: { enabled: true, threshold: 0.72, intensity: 0.5, radius: 2.1 },
      focalShift: {
        enabled: true,
        focusY: 0.48,
        focusRange: 0.2,
        blurAmount: 1.8,
        bokehBoost: 0.6,
        tiltAngle: 0.1,
      },
      colorGrade: {
        enabled: true,
        exposure: 1.1,
        contrast: 1.08,
        saturation: 1.15,
        tint: [1, 0.95, 0.9],
      },
      vignette: { enabled: true, intensity: 0.3, softness: 0.62 },
      chromaticAberration: { enabled: true, amount: 0.006 },
      filmGrain: { enabled: true, intensity: 0.25 },
      crt: { enabled: true, curvature: 0.15, scanlines: 0.4, vignette: 0.25 },
    };

    zone.applyAtmosphere();

    expect(clearEffects).toHaveBeenCalledTimes(1);
    expect(renderManager.atmosphere.sunIntensity).toBe(1.3);
    expect(renderManager.atmosphere.rimLightStrength).toBe(0.4);
    expect(applied.bloom).toEqual({ uThreshold: 0.72, uIntensity: 0.5, uRadius: 2.1 });
    expect(applied.focalShift).toEqual({
      uFocusY: 0.48,
      uFocusRange: 0.2,
      uBlurAmount: 1.8,
      uBokehBoost: 0.6,
      uTiltAngle: 0.1,
    });
    expect(applied.colorGrade).toEqual({
      uTint: [1, 0.95, 0.9],
      uExposure: 1.1,
      uContrast: 1.08,
      uSaturation: 1.15,
      uFlash: 0,
    });
    expect(applied.vignette).toEqual({ uIntensity: 0.3, uSoftness: 0.62 });
    expect(applied.chromaticAberration).toEqual({ uAmount: 0.006 });
    expect(applied.filmGrain).toEqual({ uIntensity: 0.25 });
    expect(applied.crt).toEqual({ uCurvature: 0.15, uScanlines: 0.4, uVignette: 0.25 });
  });
});
