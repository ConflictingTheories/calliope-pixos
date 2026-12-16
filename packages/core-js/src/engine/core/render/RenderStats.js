/**
 * Render resource instrumentation — P4-05.
 *
 * Standalone counter set owned by RenderManager. programs/buffers/textures
 * and cache/context counters are cumulative for the session; clears is
 * per-frame (reset via resetFrame()). Exposed to the dev HUD through
 * RenderManager.getStats().
 */
export class RenderStats {
  /**
   * Creates a new RenderStats instance.
   */
  constructor() {
    this.programs = 0;
    this.buffers = 0;
    this.textures = 0;
    this.clears = 0;
    this.cacheHits = 0;
    this.cacheMisses = 0;
    this.contextLosses = 0;
    this.contextRecoveries = 0;
  }

  /**
   * Handles track program.
   */
  trackProgram() {
    this.programs++;
  }
  /**
   * Handles track buffer.
   */
  trackBuffer() {
    this.buffers++;
  }
  /**
   * Handles track texture.
   */
  trackTexture() {
    this.textures++;
  }
  /**
   * Handles track clear.
   */
  trackClear() {
    this.clears++;
  }
  /**
   * Handles track cache hit.
   */
  trackCacheHit() {
    this.cacheHits++;
  }
  /**
   * Handles track cache miss.
   */
  trackCacheMiss() {
    this.cacheMisses++;
  }
  /**
   * Handles track context lost.
   */
  trackContextLost() {
    this.contextLosses++;
  }
  /**
   * Handles track context restored.
   */
  trackContextRestored() {
    this.contextRecoveries++;
  }

  /** Per-frame reset (call once per frame). */
  resetFrame() {
    this.clears = 0;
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
      cacheHits: this.cacheHits,
      cacheMisses: this.cacheMisses,
      contextLosses: this.contextLosses,
      contextRecoveries: this.contextRecoveries,
    };
  }
}

export default RenderStats;
