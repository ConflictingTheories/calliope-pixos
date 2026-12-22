import { describe, expect, it, vi } from 'vitest';
import { buildStagePostFxStyle, drawCompositeExportFrame } from '../cutsceneStageCompositor.js';

describe('cutsceneStageCompositor', () => {
  it('computes CSS post-FX filter string from bloom, effects, and atmosphere presets', () => {
    expect(buildStagePostFxStyle(null, null)).toBeUndefined();
    const styled = buildStagePostFxStyle(
      { preset: 'dusk' },
      { bloom: { enabled: true, intensity: 1.0 }, effects: { blur: { radius: 2 } } }
    );
    expect(styled.filter).toContain('brightness(');
    expect(styled.filter).toContain('blur(2px)');
    expect(styled.filter).toContain('sepia(0.16)');
  });

  it('composites backdrop, live actor fallback, flash, and dialogue HUD without DOM scraping', () => {
    const ctx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      font: '',
      globalAlpha: 1,
      imageSmoothingEnabled: true,
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      drawImage: vi.fn(),
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      fillText: vi.fn(),
    };

    drawCompositeExportFrame({
      outCtx: ctx,
      width: 640,
      height: 360,
      aspect: '16:9',
      fit: 'cover',
      snap: {
        backdropSrc: null,
        sceneMode: 'live',
        liveActors: { hero: { id: 'hero', x: 50, y: 60, visible: true } },
        actorSprites: {},
        screenFlash: { color: '#ffffff', opacity: 0.5 },
        speaker: 'Soraia',
        dialogueText: 'Welcome to the 2.5HD stage!',
      },
      webglCanvas: null,
      vfxCanvas: null,
      getCachedImageElement: () => null,
    });

    expect(ctx.arc).toHaveBeenCalled();
    expect(ctx.fillText).toHaveBeenCalledWith('Soraia', expect.any(Number), expect.any(Number));
    expect(ctx.fillText).toHaveBeenCalledWith(
      'Welcome to the 2.5HD stage!',
      expect.any(Number),
      expect.any(Number)
    );
  });
});
