/**
 * Render resource instrumentation tests — P4-05.
 * RenderStats is standalone (no GL needed); RenderManager owns an instance.
 */
import { describe, it, expect } from 'vitest';
import { RenderStats } from '../src/engine/core/render/RenderStats.js';

describe('RenderStats', () => {
  it('starts at zero and snapshots cleanly', () => {
    const s = new RenderStats();
    expect(s.snapshot()).toEqual({
      programs: 0,
      buffers: 0,
      textures: 0,
      clears: 0,
      drawCalls: 0,
      chunksRendered: 0,
      chunksCulled: 0,
      cacheHits: 0,
      cacheMisses: 0,
      contextLosses: 0,
      contextRecoveries: 0,
      frameBudget: {
        budgetMs: 16.67,
        avgFrameMs: 0,
        p95FrameMs: 0,
        lastFrameMs: 0,
        fps: 0,
        withinBudget: true,
        overBudgetFrames: 0,
        totalFrames: 0,
      },
    });
  });

  it('tracks draw calls, chunk culling, and rolling frame budget', () => {
    const s = new RenderStats({ budgetMs: 16.67, historySize: 16 });
    s.trackDrawCall(4);
    s.trackChunk(false);
    s.trackChunk(false);
    s.trackChunk(true);
    s.recordFrame(10);
    s.recordFrame(20);
    let snap = s.snapshot();
    expect(snap.drawCalls).toBe(4);
    expect(snap.chunksRendered).toBe(2);
    expect(snap.chunksCulled).toBe(1);
    expect(snap.frameBudget.totalFrames).toBe(2);
    expect(snap.frameBudget.overBudgetFrames).toBe(1);
    expect(snap.frameBudget.avgFrameMs).toBe(15);
    expect(snap.frameBudget.withinBudget).toBe(false);

    s.resetFrame();
    snap = s.snapshot();
    expect(snap.drawCalls).toBe(0);
    expect(snap.chunksRendered).toBe(0);
    expect(snap.chunksCulled).toBe(0);
    expect(snap.frameBudget.totalFrames).toBe(2);
  });

  it('tracks cumulative counters and resets only per-frame ones', () => {
    const s = new RenderStats();
    s.trackProgram();
    s.trackProgram();
    s.trackBuffer();
    s.trackTexture();
    s.trackClear();
    s.trackClear();
    s.trackCacheHit();
    s.trackCacheMiss();
    s.trackContextLost();
    s.trackContextRestored();
    let snap = s.snapshot();
    expect(snap.programs).toBe(2);
    expect(snap.buffers).toBe(1);
    expect(snap.textures).toBe(1);
    expect(snap.clears).toBe(2);
    expect(snap.cacheHits).toBe(1);
    expect(snap.cacheMisses).toBe(1);
    expect(snap.contextLosses).toBe(1);
    expect(snap.contextRecoveries).toBe(1);

    s.resetFrame();
    snap = s.snapshot();
    expect(snap.clears).toBe(0);
    // cumulative counters survive the frame reset
    expect(snap.programs).toBe(2);
    expect(snap.buffers).toBe(1);
  });

  it('snapshot returns a copy', () => {
    const s = new RenderStats();
    s.trackProgram();
    const snap = s.snapshot();
    snap.programs = 999;
    expect(s.snapshot().programs).toBe(1);
  });
});
