import { describe, it, expect } from 'vitest';
import {
  CANONICAL_LAYER_SLOTS,
  CHARACTER_SCHEMA_PRESETS,
  RIG_PROFILES,
  checkOverlayCompatibility,
  resolveLayerZOrder,
  validateCharacter,
  validateCharacterSchema,
  validateSprite,
} from '../index.js';

describe('Overlay Rig & Character Schemas', () => {
  it('validates sprite definitions with rigProfile and overlay layers', () => {
    const sprite = {
      type: 'npc',
      src: 'sprites/hero.png',
      sheetSize: [768, 1024],
      tileSize: [96, 128],
      rigProfile: {
        id: 'rig_96x128_8dir',
        cellSize: [96, 128],
        directions: 8,
        actions: ['idle', 'walk'],
        framesPerClip: 4,
      },
      layerSlot: 'body',
      layers: [
        { slot: 'hair', src: 'sprites/overlays/hair/bob.png', tint: '#3b82f6', visible: true },
        { slot: 'back', src: 'sprites/overlays/back/cape.png', tint: '#991b1b', visible: true },
      ],
    };
    const res = validateSprite(sprite, { compatPolicy: null });
    expect(res.valid).toBe(true);
  });

  it('validates character definitions and project character schemas', () => {
    const charRes = validateCharacter(
      {
        id: 'aurelia',
        name: 'Aurelia',
        level: 5,
        sprite: 'sprites/aurelia.json',
        appearance: {
          skinTint: '#f6d2b8',
          hairTint: '#3b82f6',
          layers: [{ slot: 'hair', src: 'sprites/overlays/hair/long.png', tint: '#3b82f6' }],
        },
        stats: { hp: 120, atk: 24 },
        equipment: { weapon: 'iron_sword' },
        statuses: ['haste'],
      },
      { compatPolicy: null }
    );
    expect(charRes.valid).toBe(true);

    for (const preset of Object.values(CHARACTER_SCHEMA_PRESETS)) {
      const schemaRes = validateCharacterSchema(preset, { compatPolicy: null });
      expect(schemaRes.valid).toBe(true);
    }
  });

  it('checks overlay compatibility against base rig and dimensions', () => {
    const base = {
      tileSize: [96, 128],
      sheetSize: [768, 1024],
      rigProfile: { id: 'rig_96x128_8dir' },
      frames: { S: [[0, 0]], N: [[0, 128]] },
      animations: { idle: { frames: [0, 1, 2, 3] } },
    };
    const matching = {
      tileSize: [96, 128],
      sheetSize: [768, 1024],
      rigProfile: { id: 'rig_96x128_8dir' },
      frames: { S: [[0, 0]], N: [[0, 128]] },
      animations: { idle: { frames: [0, 1, 2, 3] } },
    };
    const mismatched = {
      tileSize: [32, 32],
      sheetSize: [128, 128],
      rigProfile: { id: 'rig_32x32_4dir' },
      frames: { S: [[0, 0]] },
      animations: { idle: { frames: [0, 1] } },
    };

    expect(checkOverlayCompatibility(base, matching).compatible).toBe(true);
    const bad = checkOverlayCompatibility(base, mismatched);
    expect(bad.compatible).toBe(false);
    expect(bad.errors.length).toBeGreaterThan(0);
    expect(bad.warnings.length).toBeGreaterThan(0);
  });

  it('resolves direction-aware z-order (cape behind in South, in front in North)', () => {
    expect(CANONICAL_LAYER_SLOTS.some(s => s.id === 'back')).toBe(true);
    expect(RIG_PROFILES.hd2d_96x128_8dir.cellSize).toEqual([96, 128]);
    expect(resolveLayerZOrder('back', 'S')).toBeLessThan(resolveLayerZOrder('body', 'S'));
    expect(resolveLayerZOrder('back', 'N')).toBeGreaterThan(resolveLayerZOrder('body', 'N'));
    expect(resolveLayerZOrder('weapon', 'S')).toBeGreaterThan(resolveLayerZOrder('body', 'S'));
    expect(resolveLayerZOrder('weapon', 'N')).toBeLessThan(resolveLayerZOrder('body', 'N'));
  });
});
