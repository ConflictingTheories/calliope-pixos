import { describe, it, expect } from 'vitest';
import {
  getDirectionList,
  sanitizeSpriteId,
  stylizeSpriteFrame,
  buildBakedSpriteDefinition,
  buildBlenderCommand,
} from '../spriteBakerEngine.js';

describe('3D-to-HD-2D Sprite Baker Engine', () => {
  it('maps 4-way and 8-way turntable directions matching the Blender utility convention', () => {
    const d4 = getDirectionList(4);
    expect(d4.map(d => d.id)).toEqual(['S', 'W', 'E', 'N']);
    expect(d4.map(d => d.angleDeg)).toEqual([0, 90, 270, 180]);

    const d8 = getDirectionList(8);
    expect(d8.map(d => d.id)).toEqual(['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE']);
    expect(d8.map(d => d.angleDeg)).toEqual([0, 45, 90, 135, 180, 225, 270, 315]);
  });

  it('stylizeSpriteFrame applies crisp alpha cutout, cel quantization, and 1px dark outline', () => {
    // 5x5 RGBA buffer with a single opaque pixel at center (2,2) and a fuzzy halo at (1,2)
    const buf = new Uint8ClampedArray(5 * 5 * 4);
    const setPx = (x, y, r, g, b, a) => {
      const i = (y * 5 + x) * 4;
      buf[i] = r;
      buf[i + 1] = g;
      buf[i + 2] = b;
      buf[i + 3] = a;
    };
    setPx(2, 2, 130, 200, 60, 240);
    setPx(1, 2, 130, 200, 60, 40); // below alpha threshold -> cleared, then outlined!

    const out = stylizeSpriteFrame(buf, 5, 5, {
      alphaThreshold: 110,
      posterizeLevels: 8,
      outline: true,
      outlineColor: [20, 22, 34, 255],
      groundShadow: false,
    });

    // Center pixel is opaque and quantized
    const cIdx = (2 * 5 + 2) * 4;
    expect(out[cIdx + 3]).toBe(255);
    expect(out[cIdx]).toBe(146); // round(130 / (255/7)) * (255/7) = 4 * 36.43 -> 146

    // 4-connected neighbors receive the 1px dark ink outline
    for (const [nx, ny] of [
      [1, 2],
      [3, 2],
      [2, 1],
      [2, 3],
    ]) {
      const i = (ny * 5 + nx) * 4;
      expect(out[i]).toBe(20);
      expect(out[i + 1]).toBe(22);
      expect(out[i + 2]).toBe(34);
      expect(out[i + 3]).toBe(255);
    }
    // Corner stays transparent
    expect(out[3]).toBe(0);
  });

  it('buildBakedSpriteDefinition emits valid PixoSpritz v2 sprite JSON across multi-clip 8-dir sheets', () => {
    const def = buildBakedSpriteDefinition({
      spriteId: 'Knight Hero.glb',
      cellWidth: 96,
      cellHeight: 128,
      dirCount: 8,
      clips: [
        { name: 'Idle', frameCount: 4, fps: 4 },
        { name: 'Walk', frameCount: 6, fps: 10 },
        { name: 'Attack', frameCount: 4, fps: 12 },
      ],
    });

    expect(def.src).toBe('sprites/knight_hero.png');
    expect(def.tileSize).toEqual([96, 128]);
    expect(def.sheetSize).toEqual([14 * 96, 8 * 128]);
    expect(Object.keys(def.directions)).toEqual(['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE']);
    expect(def.animations.idle).toEqual({ frames: [0, 1, 2, 3], speed: 4, loop: true });
    expect(def.animations.walk).toEqual({ frames: [4, 5, 6, 7, 8, 9], speed: 10, loop: true });
    expect(def.animations.attack).toEqual({
      frames: [10, 11, 12, 13],
      speed: 12,
      loop: false,
    });
  });

  it('buildBlenderCommand generates a valid headless Blender CLI invocation', () => {
    const cmd = buildBlenderCommand({
      blendFile: 'RPG Maker Character-Pixeled.blend',
      spriteId: 'Aurelia 3D',
      cellWidth: 96,
      cellHeight: 128,
      dirCount: 8,
      framesPerClip: 4,
      actions: ['Idle', 'Walk', 'Attack'],
      pixelate: true,
      outline: true,
      posterizeLevels: 12,
    });
    expect(cmd).toContain('blender -b "RPG Maker Character-Pixeled.blend"');
    expect(cmd).toContain('tools/blender/pixospritz_sprite_baker.py');
    expect(cmd).toContain('--name aurelia_3d');
    expect(cmd).toContain('--size 96x128');
    expect(cmd).toContain('--dirs 8');
    expect(cmd).toContain('--frames 4');
    expect(cmd).toContain('--actions Idle,Walk,Attack');
    expect(cmd).toContain('--pixelate');
    expect(cmd).toContain('--outline');
    expect(cmd).toContain('--posterize 12');
    expect(sanitizeSpriteId('Hero (v2).glb')).toBe('hero_v2');
  });
});
