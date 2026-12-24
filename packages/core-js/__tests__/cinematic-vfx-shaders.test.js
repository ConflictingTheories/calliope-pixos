// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import effects from '../src/engine/shaders/effects/index.js';
import EffectManager from '../src/engine/core/render/effects/EffectManager.js';
import {
  createPixelVfx,
  createTransition,
  hasPixelVfx,
  hasTransition,
  listPixelVfx,
  listTransitions,
} from '../src/engine/core/vfx/PixelVfxLibrary.js';
import { createPixelFrame } from '../src/engine/core/vfx/PixelVfxBuffer.js';
import PxcPlayer from '../src/engine/core/cutscene/PxcPlayer.js';
import { parsePxcCommand } from '../src/engine/core/cutscene/PxcParser.js';
import { createRenderBindings } from '../src/engine/scripting/bindings/cameraVfxBindings.js';

describe('Cinematic Shaders, EffectManager, Pixel VFX, and SpritzCut Integration', () => {
  it('registers focalShift, radialBlur, and colorGrade post-processing shaders', () => {
    expect(effects.focalShift?.fs).toContain('uFocusY');
    expect(effects.focalShift?.fs).toContain('uBokehBoost');
    expect(effects.radialBlur?.fs).toContain('uStrength');
    expect(effects.colorGrade?.fs).toContain('uFlash');
  });

  it('supports applyEffect, tweenEffectParams, snapshot, and restore in EffectManager', () => {
    const em = new EffectManager({ engine: { gl: null } });
    expect(em.applyEffect('focalShift', { uFocusY: 0.45, uBlurAmount: 2.0 })).toBe(true);
    expect(em.activeEffects).toContain('focalShift');
    expect(em.effectParams.focalShift.uFocusY).toBe(0.45);

    const snap = em.snapshot();
    em.tweenEffectParams('radialBlur', { uStrength: 0.1 }, 100, true);
    expect(em.activeEffects).toContain('radialBlur');
    em.updateTweens(Date.now() + 2000);
    expect(em.activeEffects).not.toContain('radialBlur');

    em.clearEffects();
    expect(em.activeEffects).toEqual([]);
    em.restore(snap);
    expect(em.activeEffects).toEqual(['focalShift']);
    expect(em.effectParams.focalShift.uBlurAmount).toBe(2.0);
  });

  it('renders all new FFIV/V/VI & Disgaea 2 pixel VFX and transitions cleanly', () => {
    const expectedVfx = [
      'sparkle',
      'summon_circle',
      'holy_beam',
      'dimension_slash',
      'meteor_rain',
      'supernova',
      'spirit_storm',
    ];
    for (const id of expectedVfx) {
      expect(hasPixelVfx(id)).toBe(true);
      const frame = createPixelFrame(160, 90);
      const fx = createPixelVfx(id, { x: 80, y: 45 });
      fx.seek(fx.duration * 0.45);
      fx.draw(frame, 'back');
      fx.draw(frame, 'front');
      const nonZero = frame.color.some(v => v !== 0);
      expect(nonZero).toBe(true);
    }
    expect(listPixelVfx().length).toBeGreaterThanOrEqual(16);

    for (const trId of ['dimension_crack', 'white_out']) {
      expect(hasTransition(trId)).toBe(true);
      const frame = createPixelFrame(80, 45);
      const tr = createTransition(trId, { duration: 0.6, direction: 'out' });
      tr.seek(0.35);
      tr.draw(frame, 'front');
      expect(frame.color.some(v => v !== 0)).toBe(true);
    }
    expect(listTransitions().length).toBeGreaterThanOrEqual(8);
  });

  it('parses and executes @atmosphere, @fog, @bloom, @focal, @skybox, @light, and @shader in PxcPlayer', async () => {
    expect(parsePxcCommand('@focal y=0.42 range=0.18 blur=2.2 duration=300')).toMatchObject({
      type: 'focal',
      enabled: true,
      args: { y: 0.42, range: 0.18, blur: 2.2, duration: 300 },
    });
    expect(parsePxcCommand('@skybox neon')).toMatchObject({ type: 'skybox', shader: 'neon' });
    expect(
      parsePxcCommand('@light add boss_aura pos=8,8,2 color=0.9,0.2,1.0 intensity=1.8')
    ).toMatchObject({
      type: 'light',
      subcmd: 'add',
      id: 'boss_aura',
    });

    const em = new EffectManager({ engine: { gl: null } });
    const setSkyboxShader = vi.fn().mockResolvedValue(undefined);
    const addLight = vi.fn();
    const removeLight = vi.fn();
    const renderManager = {
      effectManager: em,
      skyboxManager: { setSkyboxShader },
      lightManager: { addLight, removeLight },
    };
    const player = new PxcPlayer({ renderManager });
    await player.playCutscene(`@skybox cosmic
@fog color=0.06,0.05,0.16 near=6 far=24
@bloom threshold=0.65 intensity=0.55 radius=2.2
@focal y=0.45 range=0.2 blur=1.9
@light add altar pos=8,8,2 color=0.4,0.8,1.0 intensity=1.5
@shader radialBlur uStrength=0.07
@light remove altar`);

    expect(setSkyboxShader).toHaveBeenCalledWith('cosmic');
    expect(renderManager.fogEnabled).toBe(true);
    expect(renderManager.fogNear).toBe(6);
    expect(renderManager.fogFar).toBe(24);
    expect(em.activeEffects).toContain('bloom');
    expect(em.activeEffects).toContain('focalShift');
    expect(em.activeEffects).toContain('radialBlur');
    expect(addLight).toHaveBeenCalledWith(
      'altar',
      [8, 8, 2],
      [0.4, 0.8, 1.0],
      expect.any(Array),
      expect.any(Array),
      1.5,
      expect.any(Array),
      true,
      null
    );
    expect(removeLight).toHaveBeenCalledWith('altar');
  });

  it('wires new cinematic PixoScript bindings to EffectManager and SkyboxManager', async () => {
    const em = new EffectManager({ engine: { gl: null } });
    const setSkyboxShader = vi.fn().mockResolvedValue(undefined);
    const bindings = createRenderBindings({
      engine: {
        renderManager: {
          effectManager: em,
          skyboxManager: { setSkyboxShader },
        },
      },
      toPlainVal: v => v,
      toLuaVal: v => v,
    });

    expect(bindings.set_bloom({ intensity: 0.6, threshold: 0.65 })).toBe(true);
    expect(bindings.set_focal_shift({ y: 0.48, blur: 2.1 })).toBe(true);
    expect(bindings.pulse_radial_blur(0.09, 250)).toBe(true);
    expect(bindings.pulse_chromatic(0.02, 200)).toBe(true);
    expect(bindings.flash_screen([1, 0.9, 0.7], 180, 0.9)).toBe(true);
    expect(await bindings.set_skybox('sunset')).toBe(true);

    expect(em.activeEffects).toEqual(
      expect.arrayContaining([
        'bloom',
        'focalShift',
        'radialBlur',
        'chromaticAberration',
        'colorGrade',
      ])
    );
    expect(setSkyboxShader).toHaveBeenCalledWith('sunset');
    expect(bindings.disable_post_effect('radialBlur')).toBe(true);
    expect(em.activeEffects).not.toContain('radialBlur');
  });
});
