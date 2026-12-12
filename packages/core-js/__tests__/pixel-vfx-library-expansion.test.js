// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  createPixelVfx,
  createTransition,
  getPixelVfxInfo,
  hasPixelVfx,
  hasTransition,
  listPixelVfx,
  listPixelVfxByCategory,
  listPixelVfxCategories,
  registerVfxDefinition,
  registerVfxDefinitions,
  resolvePixelVfxId,
} from '../src/engine/core/vfx/PixelVfxLibrary.js';
import {
  BUILTIN_VFX_DEFINITIONS,
  buildVfxArgs,
  builtinVfxToDocument,
} from '../src/engine/core/vfx/builtinVfxDefinitions.js';
import { createPixelFrame } from '../src/engine/core/vfx/PixelVfxBuffer.js';

describe('Expanded Pixel VFX library & built-in definitions', () => {
  it('registers every effect without throwing and renders visible pixels', () => {
    const all = listPixelVfx();
    expect(all.length).toBeGreaterThanOrEqual(40);
    for (const fx of all) {
      const frame = createPixelFrame(160, 90);
      const instance = createPixelVfx(fx.id, { x: 80, y: 45 });
      instance.seek((instance.duration || 0.6) * 0.45);
      instance.draw(frame, 'back');
      instance.draw(frame, 'front');
      expect(
        frame.color.some(v => v !== 0),
        `effect ${fx.id} rendered nothing`
      ).toBe(true);
    }
  });

  it('exposes new ambient / status / element effects and transitions', () => {
    for (const id of [
      'splash',
      'smoke_plume',
      'snow',
      'firefly',
      'shockwave',
      'ground_crack',
      'wind_gust',
      'earth_spike',
      'laser_sweep',
      'shield_aura',
      'portal_ring',
      'confetti',
      'star_shower',
      'dark_tendrils',
      'charge_orb',
      'energy_arc',
    ]) {
      expect(hasPixelVfx(id), `missing vfx ${id}`).toBe(true);
    }
    for (const id of ['clock_wipe', 'vortex_swirl', 'glitch_tear']) {
      expect(hasTransition(id), `missing transition ${id}`).toBe(true);
      const frame = createPixelFrame(80, 45);
      const tr = createTransition(id, { duration: 0.6, direction: 'out' });
      tr.seek(0.3);
      tr.draw(frame, 'front');
      expect(frame.color.some(v => v !== 0)).toBe(true);
    }
  });

  it('maps friendly aliases to underlying effects', () => {
    expect(resolvePixelVfxId('water')).toBe('splash');
    expect(resolvePixelVfxId('thunder')).toBe('lightning');
    expect(hasPixelVfx('thunder')).toBe(true);
    expect(hasPixelVfx('definitely_not_a_real_effect')).toBe(false);
  });

  it('registers the shipped designed variants and categorises them', () => {
    for (const def of BUILTIN_VFX_DEFINITIONS) {
      expect(hasPixelVfx(def.id), `missing designed variant ${def.id}`).toBe(true);
      const info = getPixelVfxInfo(def.id);
      expect(info.category).toBe(def.category);
      const frame = createPixelFrame(160, 90);
      const fx = createPixelVfx(def.id, { x: 80, y: 45 });
      fx.seek((fx.duration || 0.6) * 0.5);
      fx.draw(frame, 'back');
      fx.draw(frame, 'front');
      expect(frame.color.some(v => v !== 0)).toBe(true);
    }
    const elementIds = listPixelVfxByCategory('elements').map(f => f.id);
    expect(elementIds).toContain('crimson_flame');
    expect(listPixelVfxCategories()).toEqual(
      expect.arrayContaining(['combat', 'elements', 'magic', 'environment', 'feedback'])
    );
  });

  it('registers custom data-driven definitions as cloneable presets', () => {
    const id = registerVfxDefinition({
      id: 'test_royal_flame',
      base: 'fire',
      label: 'Royal Flame',
      overrides: { palette: ['#fff7ed', '#fdba74', '#ea580c', '#7c2d12'], count: 30 },
    });
    expect(id).toBe('test_royal_flame');
    expect(hasPixelVfx('test_royal_flame')).toBe(true);
    const fx = createPixelVfx('test_royal_flame', { x: 40, y: 40 });
    expect(fx.baseKind).toBe('fire');
    expect(fx.definitionId).toBe('test_royal_flame');

    const ids = registerVfxDefinitions([
      { id: 'test_batch_a', base: 'sparkle' },
      { id: 'test_batch_b', base: 'impact', overrides: { scale: 2 } },
    ]);
    expect(ids).toEqual(['test_batch_a', 'test_batch_b']);
    expect(listPixelVfx().some(f => f.id === 'test_batch_a')).toBe(true);
  });

  it('converts built-in definitions to openable .vfx.json documents', () => {
    const doc = builtinVfxToDocument(BUILTIN_VFX_DEFINITIONS[0]);
    expect(doc.kind).toBe('pixel-vfx');
    expect(doc.tracks[0].command).toBe('@vfx');
    expect(doc.tracks[0].args).toContain(BUILTIN_VFX_DEFINITIONS[0].id);
    expect(doc.tracks[0].args).toContain('palette=');
  });

  it('formats @vfx bracket argument strings', () => {
    const args = buildVfxArgs('fire', {
      x: 3,
      y: 4,
      scale: 1.5,
      palette: ['#fff', '#ff0000'],
      seed: 7,
    });
    expect(args).toContain('fire');
    expect(args).toContain('[x=3]');
    expect(args).toContain('[scale=1.5]');
    expect(args).toContain('[palette=#fff,#ff0000]');
    expect(args).toContain('[seed=7]');
  });
});
