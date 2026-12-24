// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import SkyboxManager, {
  SKYBOX_PRESETS,
  applyZoneSkybox,
} from '@Engine/core/render/lighting/SkyboxManager.js';
import { applyAtmosphere } from '@Engine/core/scene/zone/ZoneRenderer.js';
import PatrolAction from '@Engine/actions/patrol.js';
import { PXSLTranspiler } from '@Engine/shaders/pxsl/index.js';

describe('Ecosystem parity audit regressions (core-js)', () => {
  it('exposes canonical SKYBOX_PRESETS and guards timeScale in setSkyboxParams', () => {
    const listed = SkyboxManager.listSkyboxPresets();
    expect(listed.length).toBe(SKYBOX_PRESETS.length);
    expect(listed.map(p => p.id)).toEqual(['cosmic', 'morning', 'sky', 'sunset', 'matrix', 'neon']);
    for (const preset of listed) {
      expect(preset.value).toBe(preset.id);
      expect(typeof preset.label).toBe('string');
      expect(typeof preset.bg).toBe('string');
    }

    const mgr = Object.create(SkyboxManager.prototype);
    mgr.setSkyboxParams({ timeScale: 0 });
    expect(mgr.timeScale).toBe(0);
    mgr.setSkyboxParams({ timeScale: 2.5 });
    expect(mgr.timeScale).toBe(2.5);
    mgr.setSkyboxParams({ timeScale: -1 });
    expect(mgr.timeScale).toBe(0);
    mgr.setSkyboxParams({ timeScale: 'not-a-number' });
    expect(mgr.timeScale).toBe(0);
  });

  it('applyZoneSkybox supports string skybox, object skybox, skyboxShader, and skyboxParams', async () => {
    const setSkyboxShader = vi.fn().mockResolvedValue(undefined);
    const setSkyboxParams = vi.fn();
    const sm = { setSkyboxShader, setSkyboxParams };

    await applyZoneSkybox(sm, {
      skybox: { preset: 'sunset', timeScale: 0.4, tint: [1, 0.8, 0.6] },
      skyboxParams: { timeScale: 1.5 },
    });

    expect(setSkyboxShader).toHaveBeenCalledWith('sunset');
    expect(setSkyboxParams).toHaveBeenCalledWith({
      timeScale: 1.5,
      tint: [1, 0.8, 0.6],
    });
  });

  it('applyAtmosphere wires all 14 built-in postProcessing effects into EffectManager', () => {
    const applied = [];
    const clearEffects = vi.fn();
    const applyEffect = vi.fn((name, uniforms) => applied.push({ name, uniforms }));
    const zone = {
      atmosphere: 'dusk',
      postProcessing: {
        bloom: { enabled: true, intensity: 0.6 },
        focalShift: { enabled: true, focusY: 0.45 },
        colorGrade: { enabled: true, exposure: 1.1 },
        vignette: { enabled: true, intensity: 0.3 },
        chromaticAberration: { enabled: true, amount: 0.005 },
        filmGrain: { enabled: true, intensity: 0.2 },
        crt: { enabled: true, curvature: 0.1 },
        scanlines: { enabled: true, intensity: 0.35, count: 240 },
        pixelate: { enabled: true, pixelSize: 4 },
        posterize: { enabled: true, levels: 8 },
        grayscale: { enabled: true, amount: 0.9 },
        sepia: { enabled: true, amount: 0.7 },
        thermal: { enabled: true, intensity: 1.0 },
        radialBlur: { enabled: true, strength: 0.12 },
      },
      engine: {
        renderManager: {
          effectManager: { clearEffects, applyEffect },
        },
      },
    };

    applyAtmosphere(zone);

    expect(clearEffects).toHaveBeenCalledTimes(1);
    expect(applied.map(e => e.name).sort()).toEqual(
      [
        'bloom',
        'chromaticAberration',
        'colorGrade',
        'crt',
        'filmGrain',
        'focalShift',
        'grayscale',
        'pixelate',
        'posterize',
        'radialBlur',
        'scanlines',
        'sepia',
        'thermal',
        'vignette',
      ].sort()
    );
  });

  it('PatrolAction stops its AudioSystem track without leaking audio', () => {
    const stop = vi.fn();
    const pauseAudio = vi.fn();
    const playAudio = vi.fn();
    const ctx = {
      _audioTrackId: 'track-42',
      audio: { pauseAudio },
      zone: { audio: { playAudio }, engine: { audioSystem: { stop } } },
    };
    PatrolAction._stopPatrolAudio.call(ctx);
    expect(stop).toHaveBeenCalledWith('track-42');
    expect(ctx._audioTrackId).toBeNull();
    expect(pauseAudio).toHaveBeenCalledTimes(1);
    expect(playAudio).toHaveBeenCalledTimes(1);
  });

  it('PXSLTranspiler natively handles let declarations in main and normal/color/texture identifiers', () => {
    const src = `
@shader "DemoWater"

@vertex
  input position: vec3
  input uv: vec2
  input normal: vec3
  output vUv: vec2
  output vNormal: vec3
  main {
    vUv = uv
    vNormal = normal
    gl_Position = vec4(position, 1.0)
  }

@fragment
  input vUv: vec2
  input vNormal: vec3
  uniform texture: sampler2D
  uniform color: vec3
  main {
    let base = sample(texture, vUv)
    let tint = mix(base.rgb, color, 0.5)
    gl_FragColor = vec4(tint, base.a)
  }
`;
    const result = PXSLTranspiler.transpile(src);
    expect(result.name).toBe('DemoWater');
    expect(result.vs).toContain('vNormal = aVertexNormal;');
    expect(result.fs).toMatch(/vec4 base = pxsl_sample\(\s*uTexture\s*,\s*vUv\s*\);/);
    expect(result.fs).toMatch(/vec3 tint = mix\s*\(\s*base\.rgb\s*,\s*uColor\s*,\s*0\.5\s*\);/);
  });
});
