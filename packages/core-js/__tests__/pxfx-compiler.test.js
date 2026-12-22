import { describe, it, expect } from 'vitest';
import {
  BUILTIN_PXFX_TEMPLATES,
  compilePxfx,
  createPixelVfx,
  getPixelVfxSource,
  hasPixelVfx,
  listPixelVfx,
  parsePxfx,
  registerPxfxSource,
} from '../src/engine/core/vfx/PixelVfxLibrary.js';
import { createPixelFrame } from '../src/engine/core/vfx/PixelVfxBuffer.js';

describe('PixoFX (.pxfx) Pixel VFX Assembly Sub-DSL', () => {
  it('defines every built-in pixel VFX effect in editable, valid .pxfx source', () => {
    const all = listPixelVfx();
    expect(all.length).toBeGreaterThanOrEqual(45);
    for (const fx of all) {
      expect(fx.hasPxfxSource, `${fx.id} missing .pxfx source`).toBe(true);
      const src = getPixelVfxSource(fx.id);
      expect(typeof src).toBe('string');
      const { ast, errors } = parsePxfx(src);
      expect(errors, `${fx.id} .pxfx parse errors`).toEqual([]);
      expect(ast.phases.length).toBeGreaterThan(0);
    }
    for (const tpl of BUILTIN_PXFX_TEMPLATES) {
      expect(hasPixelVfx(tpl.id)).toBe(true);
    }
  });

  it('compiles custom .pxfx assembly and draws deterministic non-empty color & light pixels', () => {
    const src = `
; Custom explosion + fractal bolt
FX "unit_test_nova"
CATEGORY magic
DURATION 0.8
SEED 99
PALETTE #ffffff #38bdf8 #a855f7

PHASE 0.00 0.50 back
  RING   x=0 y=0 rx=4..24 ry=2..12 col=1 glow=0 thick=2 ease=out
  FLASH  x=0 y=0 r=8..2 col=0 glow=0

PHASE 0.10 1.00 front
  BURST   n=20 x=0 y=0 speed=12..36 grav=20 col=0..2 glow=1
  FRACTAL kind=branch depth=3 x=0 y=0 len=14 spread=30 col=0 glow=1
  WAVE    amp=3..0 freq=0.4 r=4..22 col=2 glow=1
  SPARK   n=8 x=0 y=0 r=6..20 arm=2 col=0 glow=0
`;
    const id = registerPxfxSource(src);
    expect(id).toBe('unit_test_nova');
    expect(hasPixelVfx('unit_test_nova')).toBe(true);

    const fx = createPixelVfx('unit_test_nova', { x: 80, y: 50, scale: 1 });
    const frame = createPixelFrame(160, 100);
    fx.seek(0.25);
    fx.draw(frame, 'back');
    fx.draw(frame, 'front');

    const nonZeroColor = frame.color.reduce((acc, v) => acc + (v !== 0 ? 1 : 0), 0);
    const nonZeroLight = frame.light.reduce((acc, v) => acc + (v !== 0 ? 1 : 0), 0);
    expect(nonZeroColor).toBeGreaterThan(20);
    expect(nonZeroLight).toBeGreaterThan(20);
    expect(fx.done()).toBe(false);

    fx.seek(0.85);
    expect(fx.done()).toBe(true);
  });

  it('supports CALL composition of existing presets and reports unknown opcodes cleanly', () => {
    const { errors } = parsePxfx('FX "bad"\nPHASE 0 1 front\nUNKNOWN_OP x=1\n');
    expect(errors.length).toBe(1);
    expect(errors[0].line).toBe(3);

    const compiled = compilePxfx('FX "combo"\nPHASE 0 1 front\nCALL sparkle scale=1\n', {
      resolvePreset: (presetId, opts) => createPixelVfx(presetId, opts),
    });
    const fx = compiled.create({ x: 80, y: 50 });
    const frame = createPixelFrame(160, 100);
    fx.seek(0.2);
    fx.draw(frame, 'front');
    expect(frame.color.some(v => v !== 0)).toBe(true);
  });
});
