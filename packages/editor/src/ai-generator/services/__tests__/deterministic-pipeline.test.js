import { describe, it, expect } from 'vitest';
import { ASSET_LAYOUTS, getAssetLayout, CHROMA_KEYS } from 'pixospritz-specs/asset-layouts';
import {
  removeChromaKey,
  normalizeAndPinFrames,
  quantizePalette,
  postProcessSpritesheetBuffer,
} from '../image-postprocessor.js';
import {
  makeSeamlessTile,
  synthesizeLiquidFrames,
  packSemanticTilesetAtlas,
} from '../tileset-pipeline.js';
import { synthesizeScoreToWav, synthesizeSfxToWav } from '../audio-generator.js';
import {
  validateSpritesheetPixels,
  validateCutscene,
  validateScript,
} from '../asset-validation.js';
import { compileTracksToPxc } from '../../../vfx-skill-editor/VFXSkillEditor.jsx';

function createSyntheticSpritesheet(cols, rows, fw, fh, bgRgb = [255, 0, 255]) {
  const w = cols * fw;
  const h = rows * fh;
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    buf[i * 4] = bgRgb[0];
    buf[i * 4 + 1] = bgRgb[1];
    buf[i * 4 + 2] = bgRgb[2];
    buf[i * 4 + 3] = 255;
  }
  // Draw a character silhouette in each cell with intentional vertical drift
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const driftY = (c % 2) * 5; // 5px drift before foot-pinning
      const x0 = c * fw + Math.floor(fw * 0.3);
      const x1 = c * fw + Math.floor(fw * 0.7);
      const y0 = r * fh + Math.floor(fh * 0.2) + driftY;
      const y1 = r * fh + Math.floor(fh * 0.8) + driftY;
      for (let y = y0; y < Math.min((r + 1) * fh - 1, y1); y++) {
        for (let x = x0; x < x1; x++) {
          const idx = (y * w + x) * 4;
          buf[idx] = 180;
          buf[idx + 1] = 40 + c * 15;
          buf[idx + 2] = 60 + r * 30;
          buf[idx + 3] = 255;
        }
      }
    }
  }
  return { rgba: buf, width: w, height: h };
}

describe('Canonical Asset Layouts (pixospritz-specs/asset-layouts)', () => {
  it('exposes canonical HD-2D contracts and resolves aliases', () => {
    expect(ASSET_LAYOUTS.tacticalUnitSprite.frameWidth).toBe(64);
    expect(ASSET_LAYOUTS.tacticalUnitSprite.frameHeight).toBe(96);
    expect(ASSET_LAYOUTS.tacticalUnitSprite.footBaselineY).toBe(88);
    expect(ASSET_LAYOUTS.tilesetAtlas.sheetWidth).toBe(512);
    expect(getAssetLayout('character')).toBe(ASSET_LAYOUTS.tacticalUnitSprite);
    expect(getAssetLayout('tileset')).toBe(ASSET_LAYOUTS.tilesetAtlas);
    expect(CHROMA_KEYS.DEFAULT).toBe('#FF00FF');
  });
});

describe('Deterministic Image Post-Processor & Validation Gate', () => {
  it('removes magenta chroma key, pins feet with <=2px variance, and passes pixel validation', () => {
    const { rgba, width, height } = createSyntheticSpritesheet(4, 2, 64, 96);
    const result = postProcessSpritesheetBuffer(rgba, width, height, {
      layout: ASSET_LAYOUTS.tacticalUnitSprite,
    });

    expect(result.width).toBe(256);
    expect(result.height).toBe(192);
    expect(result.palette.length).toBeGreaterThan(0);
    expect(result.palette.length).toBeLessThanOrEqual(32);
    expect(result.metrics.cornersTransparent).toBe(true);
    expect(result.metrics.footYVariance).toBeLessThanOrEqual(2);

    const gate = validateSpritesheetPixels(
      result.rgba,
      result.width,
      result.height,
      { layout: ASSET_LAYOUTS.tacticalUnitSprite }
    );
    expect(gate.valid).toBe(true);
    expect(gate.errors).toEqual([]);
  });

  it('rejects opaque corners in pixel validation gate', () => {
    const { rgba, width, height } = createSyntheticSpritesheet(4, 2, 64, 96);
    const gate = validateSpritesheetPixels(rgba, width, height, {
      layout: ASSET_LAYOUTS.tacticalUnitSprite,
    });
    expect(gate.valid).toBe(false);
    expect(gate.errors.some(e => e.includes('corners'))).toBe(true);
  });

  it('chroma-key removal preserves interior non-key pixels', () => {
    const { rgba, width, height } = createSyntheticSpritesheet(2, 1, 32, 48);
    const keyed = removeChromaKey(rgba, width, height);
    expect(keyed[3]).toBe(0); // top-left corner cleared
    const midIdx = (24 * width + 16) * 4;
    expect(keyed[midIdx + 3]).toBe(255); // character interior preserved
  });

  it('quantizePalette caps unique opaque colors to maxColors', () => {
    const { rgba, width, height } = createSyntheticSpritesheet(2, 1, 32, 48);
    const keyed = removeChromaKey(rgba, width, height);
    const pinned = normalizeAndPinFrames(keyed, width, height, {
      cols: 2,
      rows: 1,
      frameWidth: 32,
      frameHeight: 48,
      footBaselineY: 44,
    });
    const q = quantizePalette(pinned.rgba, pinned.width, pinned.height, 8);
    expect(q.palette.length).toBeLessThanOrEqual(8);
  });
});

describe('Semantic Tileset Pipeline', () => {
  it('blends seamless tiles, synthesizes 4 liquid frames, and packs 512x512 atlas', () => {
    const tile = new Uint8ClampedArray(64 * 64 * 4);
    for (let i = 0; i < 64 * 64; i++) {
      tile[i * 4] = 50 + (i % 64);
      tile[i * 4 + 1] = 100;
      tile[i * 4 + 2] = 180;
      tile[i * 4 + 3] = 255;
    }
    const seamless = makeSeamlessTile(tile, 64, 64, 6);
    expect(seamless.length).toBe(tile.length);

    const liquidFrames = synthesizeLiquidFrames(seamless, 64, 64, 4);
    expect(liquidFrames).toHaveLength(4);

    const packed = packSemanticTilesetAtlas({ floor: seamless, liquid: seamless });
    expect(packed.width).toBe(512);
    expect(packed.height).toBe(512);
    expect(packed.tilesetJson.sheetSize).toEqual([512, 512]);
    expect(packed.tilesetJson.semanticSlots.LIQUID_FRAME_3).toEqual({
      col: 3,
      row: 3,
      role: 'liquid',
    });
  });
});

describe('Offline Tier 2 Audio Synthesis', () => {
  it('synthesizes valid RIFF WAVE BGM with loop metadata', () => {
    const bgm = synthesizeScoreToWav({ bpm: 132, bars: 2, mood: 'battle' });
    expect(bgm.tier).toBe(2);
    expect(bgm.loopStart).toBe(0);
    expect(bgm.loopEnd).toBeGreaterThan(0);
    expect(String.fromCharCode(...bgm.wav.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...bgm.wav.slice(8, 12))).toBe('WAVE');
  });

  it('synthesizes crisp SFX WAV with zero leading silence', () => {
    const sfx = synthesizeSfxToWav('hit');
    expect(sfx.tier).toBe(2);
    expect(sfx.leadingSilenceMs).toBe(0);
    expect(String.fromCharCode(...sfx.wav.slice(0, 4))).toBe('RIFF');
  });
});

describe('SpritzCut 2.0, PixoScript Validation & VFX Compiler', () => {
  it('validates Live 3D Stage Mode .pxc cutscenes and detects unclosed blocks', () => {
    const pxc = compileTracksToPxc('Crimson Flame', [
      { timeMs: 0, command: '@camera', args: 'zoom [distance=10]' },
      { timeMs: 200, command: '@hitstop', args: '120' },
    ]);
    const ok = validateCutscene(pxc);
    expect(ok.valid).toBe(true);

    const bad = validateCutscene('@parallel\n@vfx fire\n@end');
    expect(bad.valid).toBe(false);
    expect(bad.errors.some(e => e.includes('@parallel'))).toBe(true);
  });

  it('detects unbalanced Lua blocks in validateScript', () => {
    const ok = validateScript('local x = 1\nif x == 1 then\n  pixos.hit_stop(100)\nend');
    expect(ok.valid).toBe(true);

    const bad = validateScript('local x = 1\nif x == 1 then\n  pixos.hit_stop(100)');
    expect(bad.valid).toBe(false);
    expect(bad.errors.some(e => e.includes('unclosed block'))).toBe(true);
  });
});
