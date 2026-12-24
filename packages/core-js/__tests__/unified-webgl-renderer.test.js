import { describe, it, expect, vi } from 'vitest';
import {
  UnifiedWebGLRenderer,
  buildInstancedSpriteBuffer,
  buildSpriteInstanceData,
  createInstancedVAO,
  drawInstancedSprites,
} from '../src/engine/core/render/viewport/UnifiedWebGLRenderer.js';
import vs from '../src/engine/shaders/vs.js';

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
    expect(batch.transformData[10]).toBeCloseTo(2, 5);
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

  it('compiles GLSL ES 3.00 shaders with std140 LightsBlock UBO and packs lights in one upload', async () => {
    const { default: vs } = await import('../src/engine/shaders/vs.js');
    const { default: fs } = await import('../src/engine/shaders/fs.js');
    const { createLightUboState, uploadLightsToUbo, LIGHT_UBO_FLOATS } =
      await import('../src/engine/core/render/lighting/lightUbo.js');
    const { normalizeZoneLight, normalizeAttenuation, lightTypeToCode } =
      await import('../src/engine/core/render/lighting/LightManager.js');

    const vs300 = vs({ glsl300: true });
    const fs300 = fs({ glsl300: true });
    expect(vs300.startsWith('#version 300 es')).toBe(true);
    expect(vs300).toContain('in vec3 aVertexPosition;');
    expect(fs300.startsWith('#version 300 es')).toBe(true);
    expect(fs300).toContain('layout(std140) uniform LightsBlock');
    expect(fs300).toContain('out vec4 fragColor;');
    expect(fs300).not.toContain('texture2D(');
    expect(fs300).not.toContain('gl_FragColor');

    // Default GLSL ES 1.00 path remains intact for fallback/compat
    expect(vs().startsWith('#version 300 es')).toBe(false);
    expect(fs()).toContain('uniform PointLight uLights[32];');

    const uboGl = {
      UNIFORM_BUFFER: 0x8a11,
      DYNAMIC_DRAW: 0x88e8,
      INVALID_INDEX: 0xffffffff,
      getUniformBlockIndex: vi.fn(() => 0),
      uniformBlockBinding: vi.fn(),
      createBuffer: vi.fn(() => ({ id: 'ubo-1' })),
      bindBuffer: vi.fn(),
      bufferData: vi.fn(),
      bufferSubData: vi.fn(),
      bindBufferBase: vi.fn(),
    };
    const uboState = createLightUboState(uboGl, { id: 'prog-300' });
    expect(uboState).toBeTruthy();
    expect(uboState.data.length).toBe(LIGHT_UBO_FLOATS);

    uploadLightsToUbo(
      uboGl,
      uboState,
      [{ pos: [3, 4, 2], color: [1, 0.6, 0.2], intensity: 2, type: 'point' }],
      normalizeZoneLight,
      normalizeAttenuation,
      lightTypeToCode
    );
    expect(uboState.intView[0]).toBe(1);
    expect(uboState.data[4]).toBe(3);
    expect(uboState.data[5]).toBe(4);
    expect(uboState.data[6]).toBe(2);
    expect(uboGl.bufferSubData).toHaveBeenCalledTimes(1);
  });

  it('builds per-instance transforms as T(anchor)·Rz(yaw)·T(center)·S(w,h) with a UV rect', () => {
    const { transformData, uvData, instanceCount } = buildSpriteInstanceData([
      {
        x: 10,
        y: 2,
        z: 0,
        rotate: Math.PI / 2,
        cx: 1,
        cz: 0.5,
        w: 2,
        h: 4,
        uLeft: 0.25,
        uRight: 0.75,
        vBottom: 0.1,
        vTop: 0.9,
      },
    ]);
    expect(instanceCount).toBe(1);
    // Rz(90°): local X maps to world +Y, quad width 2.
    expect(transformData[0]).toBeCloseTo(0, 5);
    expect(transformData[1]).toBeCloseTo(2, 5);
    expect(transformData[10]).toBeCloseTo(4, 5);
    // Anchor + rotated center: (10 + cos90*1, 2 + sin90*1, 0 + 0.5)
    expect(transformData[12]).toBeCloseTo(10, 5);
    expect(transformData[13]).toBeCloseTo(3, 5);
    expect(transformData[14]).toBeCloseTo(0.5, 5);
    expect(uvData[0]).toBeCloseTo(0.25, 6);
    expect(uvData[1]).toBeCloseTo(0.75, 6);
    expect(uvData[2]).toBeCloseTo(0.1, 6);
    expect(uvData[3]).toBeCloseTo(0.9, 6);
  });

  it('keeps the canonical shader contract for instancing (attributes + uniform)', () => {
    for (const glsl300 of [false, true]) {
      const src = vs({ glsl300 });
      expect(src).toContain('aInstanceMatrix');
      expect(src).toContain('aInstanceUV');
      expect(src).toContain('uUseInstancing');
    }
  });
});
