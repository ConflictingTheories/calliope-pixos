import { describe, it, expect, vi } from 'vitest';
import {
  UnifiedWebGLRenderer,
  buildInstancedSpriteBuffer,
  createInstancedVAO,
  drawInstancedSprites,
} from '../src/engine/core/render/UnifiedWebGLRenderer.js';

function createMockGl() {
  const calls = [];
  let nextId = 1;
  return {
    calls,
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88e4,
    DYNAMIC_DRAW: 0x88e8,
    FLOAT: 0x1406,
    TRIANGLES: 0x0004,
    createVertexArray: vi.fn(() => ({ id: `vao-${nextId++}` })),
    bindVertexArray: vi.fn(v => calls.push(['bindVertexArray', v])),
    createBuffer: vi.fn(() => ({ id: `buf-${nextId++}` })),
    bindBuffer: vi.fn(),
    bufferData: vi.fn((_target, data) => calls.push(['bufferData', data.length])),
    getAttribLocation: vi.fn((_prog, name) => {
      if (name === 'aVertexPosition') return 0;
      if (name === 'aInstanceMatrix') return 4;
      return -1;
    }),
    enableVertexAttribArray: vi.fn(loc => calls.push(['enableAttrib', loc])),
    vertexAttribPointer: vi.fn((loc, size, _type, _norm, stride, offset) =>
      calls.push(['attribPtr', loc, size, stride, offset])
    ),
    vertexAttribDivisor: vi.fn((loc, div) => calls.push(['divisor', loc, div])),
    useProgram: vi.fn(),
    getUniformLocation: vi.fn((_prog, name) => ({ name })),
    uniformMatrix4fv: vi.fn(),
    uniform3f: vi.fn(),
    drawArraysInstanced: vi.fn((mode, first, count, instances) =>
      calls.push(['drawArraysInstanced', mode, first, count, instances])
    ),
    deleteProgram: vi.fn(),
  };
}

describe('UnifiedWebGLRenderer VAO & Instanced Sprite Batching', () => {
  it('creates a VAO with buffer, vertexCount, and attribute locations', () => {
    const gl = createMockGl();
    const prog = { id: 'prog-1' };
    const verts = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0]);
    const res = createInstancedVAO(gl, prog, verts, 3);
    expect(res.vao).toBeTruthy();
    expect(res.buffer).toBeTruthy();
    expect(res.vertexCount).toBe(3);
    expect(res.attrLocations.aVertexPosition).toBe(0);
    expect(gl.bindVertexArray).toHaveBeenCalledWith(null);
  });

  it('builds column-major 64-byte-strided instanced sprite buffers with divisor=1', () => {
    const gl = createMockGl();
    const prog = { id: 'prog-1' };
    const batch = buildInstancedSpriteBuffer(gl, prog, [
      { x: 10, y: 20, z: 3, scale: 2, rotate: 0 },
      { x: -5, y: 4, z: 1, scale: 1, rotate: Math.PI / 2 },
    ]);

    expect(batch.vertexCount).toBe(6);
    expect(batch.instanceCount).toBe(2);
    // Column-major translation lives at indices 12, 13, 14
    expect(batch.transformData[12]).toBe(10);
    expect(batch.transformData[13]).toBe(20);
    expect(batch.transformData[14]).toBe(3);
    expect(batch.transformData[0]).toBeCloseTo(2, 5);
    expect(batch.transformData[5]).toBeCloseTo(2, 5);
    // 4 vec4 columns with 64-byte stride and divisor=1
    expect(gl.vertexAttribDivisor).toHaveBeenCalledTimes(4);
    expect(gl.vertexAttribPointer).toHaveBeenCalledWith(4, 4, gl.FLOAT, false, 64, 0);
    expect(gl.vertexAttribPointer).toHaveBeenCalledWith(7, 4, gl.FLOAT, false, 64, 48);

    drawInstancedSprites(gl, prog, batch.vao, batch.vertexCount, batch.instanceCount, {
      uProjectionMatrix: new Float32Array(16),
    });
    expect(gl.drawArraysInstanced).toHaveBeenCalledWith(gl.TRIANGLES, 0, 6, 2);
  });

  it('exposes UnifiedWebGLRenderer class with scoped events and safe dispose', () => {
    const renderer = new UnifiedWebGLRenderer();
    expect(renderer.events).toBeTruthy();
    expect(renderer.init(null)).toBe(false);
    expect(() => renderer.dispose()).not.toThrow();
  });
});
