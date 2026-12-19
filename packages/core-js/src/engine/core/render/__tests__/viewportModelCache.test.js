import { describe, it, expect, vi } from 'vitest';
import {
  MODEL_BUFFER_CACHE_LIMIT,
  buildModelWorldTransform,
  getModelGlBuffers,
} from '../viewportModels.js';

function makeMesh(seed) {
  return {
    positions: new Float32Array([seed, 0, 0, 1, 0, 0, 0, 1, 0]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    uvs: new Float32Array([0, 0, 1, 0, 0, 1]),
    vertexCount: 3,
  };
}

function makeFakeGl() {
  let id = 0;
  return {
    ARRAY_BUFFER: 1,
    STATIC_DRAW: 2,
    createBuffer: vi.fn(() => ({ id: ++id })),
    deleteBuffer: vi.fn(),
    bindBuffer: vi.fn(),
    bufferData: vi.fn(),
  };
}

describe('viewport model caches and clocks', () => {
  it('samples animations from the supplied deterministic frame clock', () => {
    const mesh = { animations: [{}], nodes: [], normScale: 1 };
    const evaluateAnimation = vi.fn(() => new Map());
    buildModelWorldTransform({ pos: [0, 0, 0], animation: 0 }, mesh, evaluateAnimation, null, 2.5);
    expect(evaluateAnimation).toHaveBeenCalledWith(mesh.animations, mesh.nodes, 0, 2.5, true);
  });

  it('caps model GPU buffers with LRU eviction', () => {
    const gl = makeFakeGl();
    const state = { modelBuffers: new Map() };
    for (let i = 0; i < MODEL_BUFFER_CACHE_LIMIT + 2; i++) {
      getModelGlBuffers(state, gl, makeMesh(i));
    }
    expect(state.modelBuffers.size).toBe(MODEL_BUFFER_CACHE_LIMIT);
    // 2 evicted entries × position/normal/uv buffers each
    expect(gl.deleteBuffer).toHaveBeenCalledTimes(6);
  });

  it('refreshes recency on cache hits so hot meshes survive eviction', () => {
    const gl = makeFakeGl();
    const state = { modelBuffers: new Map() };
    const hot = makeMesh(0);
    getModelGlBuffers(state, gl, hot);
    for (let i = 1; i < MODEL_BUFFER_CACHE_LIMIT; i++) {
      getModelGlBuffers(state, gl, makeMesh(i));
    }
    // Touch the oldest entry, then insert one more to force a single eviction.
    getModelGlBuffers(state, gl, hot);
    getModelGlBuffers(state, gl, makeMesh(MODEL_BUFFER_CACHE_LIMIT));
    expect(state.modelBuffers.has(hot)).toBe(true);
    expect(state.modelBuffers.size).toBe(MODEL_BUFFER_CACHE_LIMIT);
  });
});
