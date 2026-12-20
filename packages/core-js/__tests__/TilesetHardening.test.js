import { describe, it, expect, vi } from 'vitest';
import Tileset from '../src/engine/core/resource/Tileset.js';
import { drawSpriteBatchForRenderManager } from '../src/engine/core/render/RenderSpriteBatcher.js';

describe('Tileset hardening & flat geometry output', () => {
  it('applyTilesetData whitelists schema keys and blocks engine/queue clobbering', () => {
    const fakeEngine = {
      resourceManager: {
        loadTexture: vi.fn(() => ({ runWhenLoaded: vi.fn() })),
      },
      gl: { clearColor: vi.fn() },
    };
    const ts = new Tileset(fakeEngine);
    const originalQueue = ts.onLoadActions;

    ts.onJsonLoaded({
      src: 'atlas.png',
      tileSize: 16,
      sheetSize: [256, 256],
      tiles: { floor: { geometry: 0, texture: 0 } },
      // Malicious / malformed keys that must be ignored:
      engine: null,
      loaded: true,
      onLoadActions: null,
      getTileVertices: 'clobbered',
    });

    expect(ts.src).toBe('atlas.png');
    expect(ts.tileSize).toBe(16);
    expect(ts.engine).toBe(fakeEngine);
    expect(ts.onLoadActions).toBe(originalQueue);
    expect(typeof ts.getTileVertices).toBe('function');
  });

  it('getTileVertices and getTileTexCoords emit exact flat coordinate arrays without intermediate allocations', () => {
    const ts = new Tileset(null);
    ts.applyTilesetData({
      tileSize: 16,
      sheetSize: [64, 64],
      textures: { 0: [1, 2] },
      geometry: {
        0: {
          vertices: [
            [
              [0, 0, 0],
              [1, 0, 0],
              [1, 1, 0.5],
            ],
          ],
          surfaces: [
            [
              [0, 0],
              [1, 0],
              [1, 1],
            ],
          ],
        },
      },
    });

    const verts = ts.getTileVertices(0, [2, 3, 1]);
    expect(verts).toEqual([2, 3, 1, 3, 3, 1, 3, 4, 1.5]);

    const uvs = ts.getTileTexCoords(0, 0);
    expect(uvs.length).toBe(6);
    const inset = 0.25 / 64;
    expect(uvs[0]).toBeCloseTo(1 * 0.25 + inset);
    expect(uvs[1]).toBeCloseTo(2 * 0.25 + inset);
    expect(uvs[2]).toBeCloseTo(2 * 0.25 - inset);
    expect(uvs[3]).toBeCloseTo(2 * 0.25 + inset);
    expect(uvs[4]).toBeCloseTo(2 * 0.25 - inset);
    expect(uvs[5]).toBeCloseTo(3 * 0.25 - inset);
  });
});

describe('RenderSpriteBatcher silhouette pass gating', () => {
  function makeMockRm(enableSpriteSilhouette = true) {
    const drawArraysInstanced = vi.fn();
    const gl = {
      ARRAY_BUFFER: 1,
      STATIC_DRAW: 2,
      DYNAMIC_DRAW: 3,
      FLOAT: 4,
      TRIANGLES: 5,
      LEQUAL: 6,
      GREATER: 7,
      createVertexArray: vi.fn(() => ({})),
      bindVertexArray: vi.fn(),
      deleteVertexArray: vi.fn(),
      createBuffer: vi.fn(() => ({})),
      bindBuffer: vi.fn(),
      bufferData: vi.fn(),
      bufferSubData: vi.fn(),
      deleteBuffer: vi.fn(),
      enableVertexAttribArray: vi.fn(),
      vertexAttribPointer: vi.fn(),
      vertexAttribDivisor: vi.fn(),
      uniform1f: vi.fn(),
      depthFunc: vi.fn(),
      depthMask: vi.fn(),
      drawArraysInstanced,
    };
    return {
      rm: {
        engine: { gl },
        enableSpriteSilhouette,
        shaderProgram: {
          aVertexPosition: 0,
          aInstanceMatrix: 1,
          aInstanceUV: 5,
          uUseInstancing: 10,
          uSilhouettePass: 11,
          setMatrixUniforms: vi.fn(),
        },
      },
      drawArraysInstanced,
    };
  }

  it('draws main + silhouette pass by default and skips silhouette pass when disabled', () => {
    const batch = {
      transformData: new Float32Array(16),
      uvData: new Float32Array(4),
      instanceCount: 1,
      vertexCount: 6,
    };

    const enabled = makeMockRm(true);
    drawSpriteBatchForRenderManager(enabled.rm, batch);
    expect(enabled.drawArraysInstanced).toHaveBeenCalledTimes(2);

    const disabledByRm = makeMockRm(false);
    drawSpriteBatchForRenderManager(disabledByRm.rm, batch);
    expect(disabledByRm.drawArraysInstanced).toHaveBeenCalledTimes(1);

    const disabledByBatch = makeMockRm(true);
    drawSpriteBatchForRenderManager(disabledByBatch.rm, { ...batch, enableSilhouette: false });
    expect(disabledByBatch.drawArraysInstanced).toHaveBeenCalledTimes(1);
  });
});
