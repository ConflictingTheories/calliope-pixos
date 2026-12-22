/** @vitest-environment jsdom */

import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  buildPreviewDrawList,
  resolveBaseSpriteEntry,
  resolvePreviewSpriteFrame,
} from '../characterPreviewRenderer.js';
import CharacterBuilderTool from '../CharacterBuilderTool.jsx';

describe('characterPreviewRenderer (core-js parity)', () => {
  it('resolves base sprite entries from full path, bare id, or leading slash', () => {
    const defs = {
      'sprites/soraia.json': { src: 'sprites/soraia.png', tileSize: [96, 128] },
      'sprites/hero/champion.json': { src: 'sprites/hero/champion.png', tileSize: [64, 64] },
    };
    expect(resolveBaseSpriteEntry('sprites/soraia.json', defs)?.path).toBe('sprites/soraia.json');
    expect(resolveBaseSpriteEntry('/sprites/soraia.json', defs)?.path).toBe('sprites/soraia.json');
    expect(resolveBaseSpriteEntry('soraia', defs)?.path).toBe('sprites/soraia.json');
    expect(resolveBaseSpriteEntry('hero/champion', defs)?.path).toBe('sprites/hero/champion.json');
    expect(resolveBaseSpriteEntry('missing', defs)).toBeNull();
  });

  it('resolves index-based animations and horizontal mirroring identically to SpriteAnimation.js', () => {
    const spriteDef = {
      sheetSize: [384, 512],
      tileSize: [96, 128],
      mirrorDiagonals: true,
      frames: {
        S: [
          [0, 0],
          [96, 0],
          [192, 0],
          [288, 0],
        ],
        SE: [
          [0, 128],
          [96, 128],
          [192, 128],
          [288, 128],
        ],
        E: [
          [0, 256],
          [96, 256],
          [192, 256],
          [288, 256],
        ],
        N: [
          [0, 384],
          [96, 384],
          [192, 384],
          [288, 384],
        ],
      },
      animations: {
        idle: { frames: [0, 2], speed: 3, loop: true },
        walk: { frames: [0, 1, 2, 3], speed: 8, loop: true },
      },
    };

    // Idle frame 1 -> index 2 -> x = 192
    const idle1 = resolvePreviewSpriteFrame(spriteDef, 'S', 'idle', 1);
    expect(idle1).toMatchObject({ sx: 192, sy: 0, sw: 96, sh: 128, mirrorX: false, frameCount: 2 });

    // SW missing -> mirrors SE with mirrorX = true
    const swWalk = resolvePreviewSpriteFrame(spriteDef, 'SW', 'walk', 1);
    expect(swWalk).toMatchObject({ sx: 96, sy: 128, sw: 96, sh: 128, mirrorX: true });

    // W missing -> mirrors E with mirrorX = true
    const wIdle = resolvePreviewSpriteFrame(spriteDef, 'W', 'idle', 0);
    expect(wIdle).toMatchObject({ sx: 0, sy: 256, sw: 96, sh: 128, mirrorX: true });

    // Scales cleanly when actual PNG is 2x declared sheetSize
    const scaled = resolvePreviewSpriteFrame(spriteDef, 'S', 'idle', 1, {
      width: 768,
      height: 1024,
    });
    expect(scaled).toMatchObject({ sx: 384, sy: 0, sw: 192, sh: 256, mirrorX: false });
  });

  it('ignores stale overlay layers when customizationMode is fixed', () => {
    const baseSpriteDef = { src: 'sprites/soraia.png', tileSize: [96, 128] };
    const resolvedVisual = {
      layers: [
        { slot: 'outfit', src: 'sprites/overlays/outfit/outfit_keeper.png', visible: true },
        { slot: 'hat', src: 'sprites/overlays/hat/hat_circlet.png', visible: true },
      ],
      tint: null,
    };

    const fixedList = buildPreviewDrawList({
      charData: { appearance: { skinTint: '#ffffff' } },
      baseSpriteDef,
      spriteDefs: {},
      resolvedVisual,
      customizationMode: 'fixed',
      dir: 'S',
    });
    expect(fixedList).toHaveLength(1);
    expect(fixedList[0].src).toBe('sprites/soraia.png');

    const modularList = buildPreviewDrawList({
      charData: { appearance: { skinTint: '#ffffff' } },
      baseSpriteDef,
      spriteDefs: {},
      resolvedVisual,
      customizationMode: 'modular',
      dir: 'S',
    });
    expect(modularList.map(l => l.slot)).toContain('outfit');
    expect(modularList.map(l => l.slot)).toContain('hat');
  });

  it('renders always-visible preview stage and detects/syncs map sprite mismatches', async () => {
    const files = {
      'characters/soraia.json': JSON.stringify({
        id: 'soraia',
        name: 'Soraia',
        sprite: 'sprites/hero_base.json',
        level: 3,
      }),
      'sprites/hero_base.json': JSON.stringify({
        src: 'sprites/hero_base.png',
        sheetSize: [384, 1024],
        tileSize: [96, 128],
        frames: { S: [[0, 0]] },
      }),
      'sprites/soraia.json': JSON.stringify({
        src: 'sprites/soraia.png',
        sheetSize: [384, 1024],
        tileSize: [96, 128],
        frames: { S: [[0, 0]] },
      }),
      'maps/lantern_square/map.json': JSON.stringify({
        sprites: [{ id: 'avatar', type: 'soraia', pos: [4, 10, 1] }],
      }),
    };
    const mockZip = {
      files: Object.fromEntries(Object.keys(files).map(k => [k, { dir: false }])),
      file: p => (files[p] ? { async: async () => files[p] } : null),
    };

    render(<CharacterBuilderTool zip={mockZip} filePath="characters/soraia.json" />);

    // Preview canvas is mounted directly without requiring ShellInspectorPortal
    expect(screen.getByLabelText('Layered character preview')).toBeTruthy();

    // Detects mismatch between characters/soraia.json (hero_base.json) and map.json (soraia.json)
    await waitFor(() => {
      expect(screen.getByText('sprites/soraia.json')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Sync' }));

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Sync' })).toBeNull();
    });
  });
});
