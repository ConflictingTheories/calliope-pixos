import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  MODEL_BUFFER_CACHE_LIMIT,
  buildModelWorldTransform,
  getModelGlBuffers,
  getOrLoadModelTexture,
  renderModelPreviewMesh,
} from '../viewport/viewportModels.js';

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
    TEXTURE_2D: 0x0de1,
    TEXTURE0: 0x84c0,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    CLAMP_TO_EDGE: 0x812f,
    REPEAT: 0x2901,
    LINEAR: 0x2601,
    NEAREST: 0x2600,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    UNPACK_FLIP_Y_WEBGL: 0x9240,
    FLOAT: 0x1406,
    TRIANGLES: 4,
    createBuffer: vi.fn(() => ({ id: ++id })),
    deleteBuffer: vi.fn(),
    bindBuffer: vi.fn(),
    bufferData: vi.fn(),
    createTexture: vi.fn(() => ({ id: ++id })),
    deleteTexture: vi.fn(),
    activeTexture: vi.fn(),
    bindTexture: vi.fn(),
    pixelStorei: vi.fn(),
    texParameteri: vi.fn(),
    texImage2D: vi.fn(),
    enableVertexAttribArray: vi.fn(),
    disableVertexAttribArray: vi.fn(),
    vertexAttribPointer: vi.fn(),
    uniform1f: vi.fn(),
    uniform1i: vi.fn(),
    uniform3f: vi.fn(),
    uniform4f: vi.fn(),
    uniformMatrix3fv: vi.fn(),
    uniformMatrix4fv: vi.fn(),
    drawArrays: vi.fn(),
  };
}

describe('viewport model caches and clocks', () => {
  const origImage = globalThis.Image;

  afterEach(() => {
    globalThis.Image = origImage;
  });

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

  it('uses neutral placeholder while textured submeshes decode and preserves untextured baseColor', () => {
    const gl = makeFakeGl();
    const state = { gl, modelBuffers: new Map(), modelTextures: new Map() };
    const info = {
      aVertexPosition: 0,
      aVertexNormal: 1,
      aTextureCoord: 2,
      uDiffuse: 'uDiffuse',
      useSampler: 'useSampler',
      useDiffuse: 'useDiffuse',
    };
    const mesh = {
      ...makeMesh(0),
      vertexCount: 6,
      positions: new Float32Array(18),
      normals: new Float32Array(18),
      uvs: new Float32Array(12),
      submeshes: [
        {
          start: 0,
          count: 3,
          baseColor: [1.14, 1.15, 1.18],
          textureUri: 'Textures/diorama_buildings.png',
        },
        {
          start: 3,
          count: 3,
          baseColor: [0.16, 0.17, 0.21],
        },
      ],
    };

    renderModelPreviewMesh(state, gl, info, { pos: [0, 0, 0] }, mesh, false, false, null, {
      texturesEnabled: true,
    });

    const diffuseCalls = gl.uniform3f.mock.calls.filter(([loc]) => loc === 'uDiffuse');
    expect(diffuseCalls[0]).toEqual(['uDiffuse', 0.42, 0.42, 0.46]);
    expect(diffuseCalls[1]).toEqual(['uDiffuse', 0.16, 0.17, 0.21]);
  });

  it('binds TEXTURE0 and disables UNPACK_FLIP_Y_WEBGL on texture upload and evicts entries on error', () => {
    const instances = [];
    globalThis.Image = class FakeImage {
      constructor() {
        this.naturalWidth = 64;
        this.naturalHeight = 64;
        instances.push(this);
      }
      set src(v) {
        this._src = v;
      }
    };
    const gl = makeFakeGl();
    const state = { gl, modelTextures: new Map() };
    const onLoaded = vi.fn();

    getOrLoadModelTexture(state, gl, 'blob:ok', onLoaded);
    expect(instances).toHaveLength(1);
    instances[0].onload();
    expect(gl.activeTexture).toHaveBeenCalledWith(gl.TEXTURE0);
    expect(gl.pixelStorei).toHaveBeenCalledWith(gl.UNPACK_FLIP_Y_WEBGL, false);
    expect(onLoaded).toHaveBeenCalledTimes(1);

    getOrLoadModelTexture(state, gl, 'blob:fail', onLoaded);
    expect(state.modelTextures.has('blob:fail')).toBe(true);
    instances[1].onerror();
    expect(state.modelTextures.has('blob:fail')).toBe(false);
  });
});
