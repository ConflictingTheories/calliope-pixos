/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { describe, it, expect, vi } from 'vitest';
import { SPRITZCUT_DIRECTIVES, SPRITZCUT_DIRECTIVE_NAMES } from 'pixospritz-specs';
import { parsePxcCommand, parsePxcScript } from '../src/engine/core/cutscene/PxcParser.js';
import { dispatchPxcEvent } from '../src/engine/core/cutscene/pxcEventDispatcher.js';
import {
  ATMOSPHERE_PRESETS,
  resolveAtmosphereConfig,
} from '../src/engine/core/scene/atmospherePresets.js';
import { handleAtmosphereCommand } from '../src/engine/core/cutscene/handlers/cameraAtmosphereHandlers.js';
import ModelObject from '../src/engine/core/resource/ModelObject.js';
import Sprite from '../src/engine/core/scene/Sprite.js';
import { AABB } from '../src/engine/utils/math/collision.js';
import { Vector } from '../src/engine/utils/math/vector.js';

describe('Ring 1: SpritzCut 2.0 Spec-Engine Parity & Atmosphere Presets', () => {
  it('parses every canonical directive registered in packages/specs', () => {
    for (const name of SPRITZCUT_DIRECTIVE_NAMES) {
      const sample =
        name === 'choice'
          ? '@choice Yes -> yes_lbl | No -> no_lbl'
          : name === 'bubble'
            ? '@bubble hero "Hello!"'
            : name === 'cutin'
              ? '@cutin Hero "Hold it!" [position=left]'
              : `@${name} arg1`;
      const evt = parsePxcCommand(sample);
      expect(evt, `directive @${name} should parse to a non-null event`).not.toBeNull();
      expect(evt.type).toBe(SPRITZCUT_DIRECTIVES[name].eventType);
    }
  });

  it('supports @bgm, @flash, @portrait, and @cutin parity directives', async () => {
    const bgmEvt = parsePxcCommand('@bgm audio/theme.ogg [loop=true]');
    expect(bgmEvt).toMatchObject({ type: 'audio', subcmd: 'play', target: 'audio/theme.ogg' });

    const flashEvt = parsePxcCommand('@flash [color=#ffffff,duration=250,intensity=0.9]');
    expect(flashEvt).toMatchObject({
      type: 'effect',
      subcmd: 'flash',
      args: { color: '#ffffff', duration: 250, intensity: 0.9 },
    });

    const cutinEvt = parsePxcCommand('@cutin Celeste "Enough!" [position=right,expression=sharp]');
    expect(cutinEvt).toMatchObject({
      type: 'dialogue',
      actor: 'Celeste',
      text: 'Enough!',
      isCutin: true,
      meta: { position: 'right', expression: 'sharp' },
    });

    const portraitEvt = parsePxcCommand(
      '@portrait Celeste textures/portraits/celeste.png [position=left,expression=determined]'
    );
    expect(portraitEvt).toMatchObject({
      type: 'portrait',
      actor: 'Celeste',
      portrait: 'textures/portraits/celeste.png',
      expression: 'determined',
      position: 'left',
      clear: false,
    });

    const mockPlayer = {
      callbacks: { skipImagePreload: true },
      characters: {},
      engine: { hud: { setCutouts: vi.fn() } },
      loadAsset: vi.fn(async p => `blob:${p}`),
      loadImage: vi.fn(),
    };
    await dispatchPxcEvent(mockPlayer, portraitEvt);
    expect(mockPlayer.currentSpeaker).toBe('Celeste');
    expect(mockPlayer.currentExpression).toBe('determined');
    expect(mockPlayer.characters.Celeste.portraitUrl).toBe('blob:textures/portraits/celeste.png');

    await dispatchPxcEvent(mockPlayer, parsePxcCommand('@portrait clear'));
    expect(mockPlayer.portraitImage).toBeNull();
    expect(mockPlayer.engine.hud.setCutouts).toHaveBeenCalledWith([]);
  });

  it('resolves noir atmosphere preset and applies colorGrade saturation/contrast', () => {
    expect(ATMOSPHERE_PRESETS.noir).toBeDefined();
    expect(resolveAtmosphereConfig('detective')).toEqual(ATMOSPHERE_PRESETS.noir);
    expect(resolveAtmosphereConfig('monochrome')).toEqual(ATMOSPHERE_PRESETS.noir);

    const applyEffect = vi.fn();
    const mockPlayer = {
      engine: {
        spritz: { world: { currentZone: { applyAtmosphere: vi.fn() } } },
        renderManager: { effectManager: { applyEffect } },
      },
      handleFogCommand: vi.fn(),
      handleBloomCommand: vi.fn(),
      handleFocalCommand: vi.fn(),
    };

    handleAtmosphereCommand(mockPlayer, 'noir');
    expect(applyEffect).toHaveBeenCalledWith(
      'colorGrade',
      expect.objectContaining({
        uSaturation: ATMOSPHERE_PRESETS.noir.saturation,
        uContrast: ATMOSPHERE_PRESETS.noir.contrast,
      })
    );
  });

  it('parses @choice prompt blocks with indented dash options into canonical choice events', () => {
    const script = [
      '@choice "Name the culprit:"',
      '  - "Accuse Professor Hale" -> accuse_hale',
      '  - "Accuse Lady Evelyn" -> accuse_evelyn',
      '@label accuse_hale',
      '@end',
    ].join('\n');
    const events = parsePxcScript(script);
    const choiceEvt = events.find(e => e.type === 'choice');
    expect(choiceEvt).toEqual({
      type: 'choice',
      prompt: 'Name the culprit:',
      options: [
        { text: 'Accuse Professor Hale', label: 'accuse_hale' },
        { text: 'Accuse Lady Evelyn', label: 'accuse_evelyn' },
      ],
    });
  });
});

describe('Ring 1: Hot-Path Zero-Allocation Helpers (ModelObject & Sprite)', () => {
  it('caches ModelObject.getPickingId and reuses out AABB without allocating', () => {
    const obj = new ModelObject({ allocateObjId: () => 42 });
    obj.pos = new Vector(3, 4, 1);
    obj.size = new Vector(2, 2, 3);
    obj.scale = new Vector(0.5, 0.5, 0.5);

    const pick1 = obj.getPickingId();
    const pick2 = obj.getPickingId();
    expect(pick1).toBe(pick2);

    const scratch = new AABB(new Vector(0, 0, 0), new Vector(0, 0, 0));
    const res = obj.getAABB(scratch);
    expect(res).toBe(scratch);
    expect(res.min.z).toBe(1);
    expect(res.max.z).toBeCloseTo(2.5);
  });

  it('reuses Sprite._UNIT_SQUASH when idle and supports out AABB', () => {
    const spr = new Sprite({ allocateObjId: () => 7 });
    spr.pos = new Vector(5, 6, 0);

    const sq1 = spr.getSquashScale(100);
    const sq2 = spr.getSquashScale(200);
    expect(sq1).toBe(sq2);
    expect(sq1).toEqual([1, 1]);

    const scratch = new AABB(new Vector(0, 0, 0), new Vector(0, 0, 0));
    const res = spr.getAABB(scratch);
    expect(res).toBe(scratch);
    expect(res.min.x).toBeCloseTo(5.24);
    expect(res.max.x).toBeCloseTo(5.76);
  });
});
