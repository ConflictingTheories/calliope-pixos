/**
 * Render resource & frame-budget instrumentation — P4-05 + Phase 5 Profiler.
 *
 * Standalone counter and frame-budget profiler owned by RenderManager.
 * programs/buffers/textures and cache/context counters are cumulative for the session;
 * clears/drawCalls/chunksRendered/chunksCulled are per-frame (reset via resetFrame()).
 * Rolling 60-frame timing ring buffer reports avg/p95 frame time, FPS, and budget compliance.
 */
export class RenderStats {
  /**
   * Creates a new RenderStats instance.
   * @param {{ budgetMs?: number, historySize?: number }} [opts={}]
   */
  constructor(opts = {}) {
    this.programs = 0;
    this.buffers = 0;
    this.textures = 0;
    this.clears = 0;
    this.drawCalls = 0;
    this.chunksRendered = 0;
    this.chunksCulled = 0;
    this.cacheHits = 0;
    this.cacheMisses = 0;
    this.contextLosses = 0;
    this.contextRecoveries = 0;

    // Rolling frame-budget profiler
    this.budgetMs = Math.max(1, Number(opts.budgetMs) || 16.67);
    this._historySize = Math.max(8, Number(opts.historySize) || 60);
    this._frameTimes = [];
    this.lastFrameMs = 0;
    this.overBudgetFrames = 0;
    this.totalFrames = 0;
  }

  /**
   * Executes track program.
   */
  trackProgram() {
    this.programs++;
  }
  /**
   * Executes track buffer.
   */
  trackBuffer() {
    this.buffers++;
  }
  /**
   * Executes track texture.
   */
  trackTexture() {
    this.textures++;
  }
  /**
   * Executes track clear.
   */
  trackClear() {
    this.clears++;
  }
  /**
   * Tracks draw calls issued during the current frame.
   * @param {number} [count=1]
   */
  trackDrawCall(count = 1) {
    this.drawCalls += Math.max(0, Number(count) || 0);
  }
  /**
   * Tracks whether a terrain chunk was rendered or distance-culled this frame.
   * @param {boolean} [culled=false]
   */
  trackChunk(culled = false) {
    if (culled) this.chunksCulled++;
    else this.chunksRendered++;
  }
  /**
   * Executes track cache hit.
   */
  trackCacheHit() {
    this.cacheHits++;
  }
  /**
   * Executes track cache miss.
   */
  trackCacheMiss() {
    this.cacheMisses++;
  }
  /**
   * Executes track context lost.
   */
  trackContextLost() {
    this.contextLosses++;
  }
  /**
   * Executes track context restored.
   */
  trackContextRestored() {
    this.contextRecoveries++;
  }

  /**
   * Records a completed frame duration (ms) into the rolling frame-budget profiler.
   * @param {number} frameTimeMs
   */
  recordFrame(frameTimeMs) {
    const ms = Math.max(0, Number(frameTimeMs) || 0);
    this.lastFrameMs = ms;
    this.totalFrames++;
    if (ms > this.budgetMs) this.overBudgetFrames++;
    this._frameTimes.push(ms);
    if (this._frameTimes.length > this._historySize) {
      this._frameTimes.shift();
    }
  }

  /** Per-frame reset (call once per frame). */
  resetFrame() {
    this.clears = 0;
    this.drawCalls = 0;
    this.chunksRendered = 0;
    this.chunksCulled = 0;
  }

  /**
   * Computes rolling frame-budget metrics (avg/p95 frame time, FPS, budget compliance).
   * @returns {Record<string, any>}
   */
  getFrameBudgetReport() {
    const n = this._frameTimes.length;
    if (n === 0) {
      return {
        budgetMs: this.budgetMs,
        avgFrameMs: 0,
        p95FrameMs: 0,
        lastFrameMs: this.lastFrameMs,
        fps: 0,
        withinBudget: true,
        overBudgetFrames: this.overBudgetFrames,
        totalFrames: this.totalFrames,
      };
    }
    let sum = 0;
    for (let i = 0; i < n; i++) sum += this._frameTimes[i];
    const avgFrameMs = sum / n;
    const sorted = [...this._frameTimes].sort((a, b) => a - b);
    const p95Idx = Math.min(n - 1, Math.floor(n * 0.95));
    const p95FrameMs = sorted[p95Idx];
    const fps = avgFrameMs > 0.01 ? Math.round(1000 / avgFrameMs) : 0;
    return {
      budgetMs: this.budgetMs,
      avgFrameMs: Number(avgFrameMs.toFixed(2)),
      p95FrameMs: Number(p95FrameMs.toFixed(2)),
      lastFrameMs: Number(this.lastFrameMs.toFixed(2)),
      fps,
      withinBudget: p95FrameMs <= this.budgetMs,
      overBudgetFrames: this.overBudgetFrames,
      totalFrames: this.totalFrames,
    };
  }

  /**
   * Copy suitable for HUD display / tests.
   * @returns {Record<string, any>}
   */
  snapshot() {
    return {
      programs: this.programs,
      buffers: this.buffers,
      textures: this.textures,
      clears: this.clears,
      drawCalls: this.drawCalls,
      chunksRendered: this.chunksRendered,
      chunksCulled: this.chunksCulled,
      cacheHits: this.cacheHits,
      cacheMisses: this.cacheMisses,
      contextLosses: this.contextLosses,
      contextRecoveries: this.contextRecoveries,
      frameBudget: this.getFrameBudgetReport(),
    };
  }
}

export default RenderStats;
