/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * UnifiedWebGLRenderer — Canonical WebGL2 instanced/VAO renderer facade hosted in
 * `packages/core-js`. Delegates shader compilation, GLSL ES 3.00 Light UBO packing,
 * shadow depth, HDR post-process, and frame rendering directly to `UnifiedViewportRenderer`
 * so Studio Editor and Console Runtime execute the exact same rendering pipeline.
 */
'use strict';

import {
  IDENTITY_4,
  IDENTITY_3,
  MAX_VIEWPORT_LIGHTS,
  SKYBOX_PRESETS,
  faceNormal,
  buildUnitCube,
  isPortalSprite,
  buildViewportCameraMatrices,
  projectWorldToScreenPercent,
  getGeometryMaxZ,
  getEffectiveCellTopZ,
  emitMultiLevelStructure,
  screenToCell,
  pickViewportTarget,
  createViewportTextureFromImage,
  createViewportState,
  disposeViewportState,
  initViewportProgram,
  getCanonicalProgramInfo,
  renderViewportFrame,
} from './UnifiedViewportRenderer.js';
import { createScopedEventTarget } from '../../utils/eventTarget.js';

export {
  IDENTITY_4,
  IDENTITY_3,
  MAX_VIEWPORT_LIGHTS,
  SKYBOX_PRESETS,
  faceNormal,
  buildUnitCube,
  isPortalSprite,
  buildViewportCameraMatrices,
  projectWorldToScreenPercent,
  getGeometryMaxZ,
  getEffectiveCellTopZ,
  emitMultiLevelStructure,
  screenToCell,
  pickViewportTarget,
  createViewportTextureFromImage,
  getCanonicalProgramInfo,
  createScopedEventTarget,
};

/**
 * Create a Vertex Array Object (VAO) for static or batched mesh geometry.
 * @param {WebGL2RenderingContext} gl
 * @param {WebGLProgram|null} program
 * @param {Float32Array} positions
 * @param {number} vertexCount
 * @param {{ stride?: number, attributes?: Array<{ name: string, size: number, type?: number, normalized?: boolean, stride?: number, offset?: number }> }} [attrDescriptors]
 * @returns {{ vao: WebGLVertexArrayObject, buffer: WebGLBuffer, vertexCount: number, attrLocations: Record<string, number> }}
 */
export function createInstancedVAO(gl, program, positions, vertexCount, attrDescriptors = {}) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

  const attrLocations = {};
  const defaultStride =
    attrDescriptors.stride ??
    (vertexCount > 0
      ? Math.round((positions.byteLength || positions.length * 4) / vertexCount)
      : 0);

  if (Array.isArray(attrDescriptors.attributes) && attrDescriptors.attributes.length > 0) {
    for (const attr of attrDescriptors.attributes) {
      const targetProgram = attr.program || program;
      const loc = targetProgram ? gl.getAttribLocation(targetProgram, attr.name) : -1;
      attrLocations[attr.name] = loc;
      if (loc >= 0) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(
          loc,
          attr.size,
          attr.type ?? gl.FLOAT,
          attr.normalized ?? false,
          attr.stride ?? defaultStride,
          attr.offset ?? 0
        );
      }
    }
  } else if (program) {
    const posLoc = gl.getAttribLocation(program, 'aVertexPosition');
    attrLocations.aVertexPosition = posLoc;
    if (posLoc >= 0) {
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 3, gl.FLOAT, false, defaultStride, 0);
    }
  }

  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);

  return { vao, buffer: buf, vertexCount, attrLocations };
}

/**
 * Unit sprite quad in the engine's XZ billboard plane (2 triangles = 6 vertices).
 * Matches the winding of `Sprite`'s local quad: top-right, top-left, bottom-left,
 * top-right, bottom-left, bottom-right.
 */
export const INSTANCED_SPRITE_QUAD = new Float32Array([
  0.5, 0.0, 0.5, -0.5, 0.0, 0.5, -0.5, 0.0, -0.5, 0.5, 0.0, 0.5, -0.5, 0.0, -0.5, 0.5, 0.0, -0.5,
]);

/**
 * Builds per-instance transform and UV data for a batched sprite draw.
 *
 * Each instance describes a world-space billboard:
 * - `x,y,z`: ground anchor (foot pivot) in world space.
 * - `rotate`: billboard yaw in radians around the world Z axis.
 * - `cx,cz`: quad center in local space (from a sprite's quad bounds).
 * - `w,h`: quad width/height in world units.
 * - `uLeft,uRight,vBottom,vTop`: the sprite-sheet UV rect for the current frame
 *   (already mirror-corrected).
 *
 * The generated matrix is `T(anchor) * Rz(yaw) * T(cx,0,cz) * S(w,1,h)`, which is
 * exactly the transform `Sprite.draw()` applies to its local quad.
 *
 * @param {Array<{ x?: number, y?: number, z?: number, scale?: number, rotate?: number, cx?: number, cz?: number, w?: number, h?: number, uLeft?: number, uRight?: number, vBottom?: number, vTop?: number }>} instances
 * @returns {{ transformData: Float32Array, uvData: Float32Array, instanceCount: number }}
 */
export function buildSpriteInstanceData(instances = [], outBuffers = null) {
  const instanceCount = instances.length;
  const requiredTransforms = instanceCount * 16;
  const requiredUvs = instanceCount * 4;
  const transformData =
    outBuffers?.transformData && outBuffers.transformData.length >= requiredTransforms
      ? outBuffers.transformData.subarray(0, requiredTransforms)
      : new Float32Array(requiredTransforms);
  const uvData =
    outBuffers?.uvData && outBuffers.uvData.length >= requiredUvs
      ? outBuffers.uvData.subarray(0, requiredUvs)
      : new Float32Array(requiredUvs);

  for (let i = 0; i < instanceCount; i += 1) {
    const inst = instances[i] || {};
    const m = transformData.subarray(i * 16, (i + 1) * 16);
    const x = Number(inst.x) || 0;
    const y = Number(inst.y) || 0;
    const z = Number(inst.z) || 0;
    const s = inst.scale !== undefined ? Number(inst.scale) : 1.0;
    const r = Number(inst.rotate) || 0;
    const cx = Number(inst.cx) || 0;
    const cz = Number(inst.cz) || 0;
    const w = (inst.w !== undefined ? Number(inst.w) : 1.0) * s;
    const h = (inst.h !== undefined ? Number(inst.h) : 1.0) * s;
    const c = Math.cos(r);
    const sn = Math.sin(r);

    // Column 0: rotated local X axis scaled by quad width.
    m[0] = c * w;
    m[1] = sn * w;
    m[2] = 0;
    m[3] = 0;
    // Column 1: rotated local Y axis (billboard plane normal direction).
    m[4] = -sn;
    m[5] = c;
    m[6] = 0;
    m[7] = 0;
    // Column 2: local Z axis (vertical) scaled by quad height.
    m[8] = 0;
    m[9] = 0;
    m[10] = h;
    m[11] = 0;
    // Column 3: anchor + rotated local center.
    m[12] = x + c * cx;
    m[13] = y + sn * cx;
    m[14] = z + cz;
    m[15] = 1;

    const u = uvData.subarray(i * 4, (i + 1) * 4);
    u[0] = inst.uLeft !== undefined ? Number(inst.uLeft) : 0;
    u[1] = inst.uRight !== undefined ? Number(inst.uRight) : 1;
    u[2] = inst.vBottom !== undefined ? Number(inst.vBottom) : 0;
    u[3] = inst.vTop !== undefined ? Number(inst.vTop) : 1;
  }

  return { transformData, uvData, instanceCount };
}

/**
 * Build a WebGL2 instanced sprite batch with column-major 4x4 per-instance transform matrices
 * (64-byte stride, 4 vec4 column attributes with divisor = 1) plus a per-instance UV rect.
 * @param {WebGL2RenderingContext} gl
 * @param {WebGLProgram|null} program
 * @param {Array<{ x?: number, y?: number, z?: number, scale?: number, rotate?: number, cx?: number, cz?: number, w?: number, h?: number, uLeft?: number, uRight?: number, vBottom?: number, vTop?: number }>} instances
 * @returns {{ vao: WebGLVertexArrayObject, quadBuffer: WebGLBuffer, buffer: WebGLBuffer, uvBuffer: WebGLBuffer, vertexCount: number, instanceCount: number, transformData: Float32Array, uvData: Float32Array }}
 */
export function buildInstancedSpriteBuffer(gl, program, instances = []) {
  const vertexCount = 6;
  const { transformData, uvData, instanceCount } = buildSpriteInstanceData(instances);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const quadBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, INSTANCED_SPRITE_QUAD, gl.STATIC_DRAW);

  if (program) {
    const posLoc = gl.getAttribLocation(program, 'aVertexPosition');
    if (posLoc >= 0) {
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 3, gl.FLOAT, false, 12, 0);
    }
  }

  const transformBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, transformBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, transformData, gl.DYNAMIC_DRAW);

  const MAT4_BYTE_STRIDE = 64; // 16 floats * 4 bytes
  if (program) {
    const baseLoc = gl.getAttribLocation(program, 'aInstanceMatrix');
    for (let col = 0; col < 4; col += 1) {
      const loc =
        baseLoc >= 0 ? baseLoc + col : gl.getAttribLocation(program, `aInstanceMatrix${col}`);
      if (loc >= 0) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, MAT4_BYTE_STRIDE, col * 16);
        gl.vertexAttribDivisor(loc, 1);
      }
    }
  }

  const uvBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, uvData, gl.DYNAMIC_DRAW);
  if (program) {
    const uvLoc = gl.getAttribLocation(program, 'aInstanceUV');
    if (uvLoc >= 0) {
      gl.enableVertexAttribArray(uvLoc);
      gl.vertexAttribPointer(uvLoc, 4, gl.FLOAT, false, 16, 0);
      gl.vertexAttribDivisor(uvLoc, 1);
    }
  }

  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);

  return {
    vao,
    quadBuffer,
    buffer: transformBuffer,
    uvBuffer,
    vertexCount,
    instanceCount,
    transformData,
    uvData,
  };
}

/**
 * Releases all WebGL resources owned by an instanced sprite batch.
 * @param {WebGL2RenderingContext|null} gl
 * @param {object|null} batch
 */
export function disposeInstancedSpriteBuffer(gl, batch) {
  if (!gl || !batch) return;
  if (batch.vao && typeof gl.deleteVertexArray === 'function') {
    gl.deleteVertexArray(batch.vao);
  }
  if (typeof gl.deleteBuffer === 'function') {
    if (batch.quadBuffer) gl.deleteBuffer(batch.quadBuffer);
    if (batch.buffer) gl.deleteBuffer(batch.buffer);
    if (batch.uvBuffer) gl.deleteBuffer(batch.uvBuffer);
  }
  batch.vao = null;
  batch.quadBuffer = null;
  batch.buffer = null;
  batch.uvBuffer = null;
  batch.instanceCount = 0;
}

const instancedUniformLocCache = new WeakMap();

/**
 * Resolves and caches the standard instanced-sprite uniform locations for a WebGLProgram.
 * Avoids per-frame `gl.getUniformLocation` driver stalls in `drawInstancedSprites`.
 * @param {WebGL2RenderingContext} gl
 * @param {WebGLProgram} program
 * @returns {{ proj: WebGLUniformLocation|null, view: WebGLUniformLocation|null, model: WebGLUniformLocation|null, scale: WebGLUniformLocation|null }}
 */
function getCachedInstancedUniformLocs(gl, program) {
  let cached = instancedUniformLocCache.get(program);
  if (!cached) {
    cached = {
      proj: gl.getUniformLocation(program, 'uProjectionMatrix'),
      view: gl.getUniformLocation(program, 'uViewMatrix'),
      model: gl.getUniformLocation(program, 'uModelMatrix'),
      scale: gl.getUniformLocation(program, 'u_scale'),
    };
    instancedUniformLocCache.set(program, cached);
  }
  return cached;
}

/**
 * Draw instanced sprites using a VAO and `gl.drawArraysInstanced`.
 * @param {WebGL2RenderingContext} gl
 * @param {WebGLProgram} program
 * @param {WebGLVertexArrayObject} vao
 * @param {number} vertexCount
 * @param {number} instanceCount
 * @param {Record<string, any>} [uniforms]
 */
export function drawInstancedSprites(gl, program, vao, vertexCount, instanceCount, uniforms = {}) {
  if (!instanceCount || !vertexCount) return;
  gl.useProgram(program);
  gl.bindVertexArray(vao);

  const locs =
    uniforms.uProjectionMatrixLoc !== undefined &&
    uniforms.uViewMatrixLoc !== undefined &&
    uniforms.uModelMatrixLoc !== undefined &&
    uniforms.uScaleLoc !== undefined
      ? null
      : getCachedInstancedUniformLocs(gl, program);

  const projLoc = uniforms.uProjectionMatrixLoc ?? locs?.proj ?? null;
  if (uniforms.uProjectionMatrix && projLoc) {
    gl.uniformMatrix4fv(projLoc, false, uniforms.uProjectionMatrix);
  }
  const viewLoc = uniforms.uViewMatrixLoc ?? locs?.view ?? null;
  if (uniforms.uViewMatrix && viewLoc) {
    gl.uniformMatrix4fv(viewLoc, false, uniforms.uViewMatrix);
  }
  const modelLoc = uniforms.uModelMatrixLoc ?? locs?.model ?? null;
  if (uniforms.uModelMatrix && modelLoc) {
    gl.uniformMatrix4fv(modelLoc, false, uniforms.uModelMatrix);
  }
  const scaleLoc = uniforms.uScaleLoc ?? locs?.scale ?? null;
  if (uniforms.u_scale && scaleLoc) {
    gl.uniform3f(
      scaleLoc,
      uniforms.u_scale[0] ?? 1.0,
      uniforms.u_scale[1] ?? 1.0,
      uniforms.u_scale[2] ?? 1.0
    );
  }

  gl.drawArraysInstanced(gl.TRIANGLES, 0, vertexCount, instanceCount);
  gl.bindVertexArray(null);
}

/**
 * Render a frame using the canonical `UnifiedViewportRenderer` 2.5HD WebGL2 pipeline.
 * @param {Record<string, any>} state
 * @param {WebGL2RenderingContext} gl
 * @param {Float32Array} projectionMatrix
 * @param {Float32Array} viewMatrix
 * @param {Record<string, any>} camera
 * @param {Record<string, any>} scene
 * @param {{ evaluateAnimation?: Function, frameTimeSec?: number, disableShadows?: boolean, wireframeEnabled?: boolean, lightsEnabled?: boolean, heightHeatmap?: boolean }} [options]
 */
export function renderUnifiedFrame(
  state,
  gl,
  projectionMatrix,
  viewMatrix,
  camera,
  scene,
  options = {}
) {
  const s = scene || {};
  return renderViewportFrame(
    state,
    gl,
    projectionMatrix,
    viewMatrix,
    camera,
    Boolean(s.showGridFlag),
    Array.isArray(s.cameraPos) ? s.cameraPos : null,
    {
      ...s,
      lightsEnabled: options.lightsEnabled ?? s.lightsEnabled ?? true,
      shadowsEnabled: options.disableShadows ? false : (s.shadowsEnabled ?? true),
      atmosphereEnabled: s.atmosphere === false ? false : (s.atmosphereEnabled ?? true),
      wireframeEnabled: options.wireframeEnabled ?? s.wireframeEnabled ?? false,
      heightHeatmap: options.heightHeatmap ?? s.heightHeatmap ?? false,
    },
    options
  );
}

/**
 * Class wrapper around the canonical WebGL2 VAO/instanced rendering pipeline.
 */
export class UnifiedWebGLRenderer {
  constructor() {
    this.gl = null;
    this.canvas = null;
    this.events = createScopedEventTarget(this);
    this.state = createViewportState();
  }

  /**
   * Initialize the WebGL2 context and link the canonical vs.js/fs.js shader program
   * (automatically enabling GLSL ES 3.00 + LightsBlock UBO when supported).
   * @param {HTMLCanvasElement} canvas
   * @param {WebGLContextAttributes} [contextAttrs]
   * @returns {boolean}
   */
  init(
    canvas,
    contextAttrs = { alpha: false, antialias: false, depth: true, preserveDrawingBuffer: false }
  ) {
    if (!canvas) return false;
    const gl = canvas.getContext('webgl2', contextAttrs);
    if (!gl) return false;
    this.canvas = canvas;
    this.gl = gl;
    const program = initViewportProgram(this.state, gl);
    if (program) {
      this.state.programInfo = getCanonicalProgramInfo(this.state, gl, program);
    }
    if (typeof CustomEvent === 'function' && typeof this.events?.dispatchEvent === 'function') {
      this.events.dispatchEvent(
        new CustomEvent('initialized', { detail: { width: canvas.width, height: canvas.height } })
      );
    }
    return Boolean(program);
  }

  createSpriteBatch(instances) {
    if (!this.gl || !this.state.program) return null;
    return buildInstancedSpriteBuffer(this.gl, this.state.program, instances);
  }

  /**
   * Updates an existing instanced sprite batch in-place, reusing typed arrays and
   * GPU buffers via `gl.bufferSubData` whenever capacity allows (zero per-frame allocs).
   * @param {object} batch
   * @param {Array<object>} instances
   * @returns {object|null}
   */
  updateSpriteBatch(batch, instances = []) {
    if (!this.gl || !batch) return null;
    const gl = this.gl;
    const prevCap = Math.floor((batch.transformData?.length || 0) / 16);
    const { transformData, uvData, instanceCount } = buildSpriteInstanceData(instances, {
      transformData: batch.transformData,
      uvData: batch.uvData,
    });
    const grew = instanceCount > prevCap;
    if (grew) {
      batch.transformData = transformData;
      batch.uvData = uvData;
    }
    batch.instanceCount = instanceCount;
    if (instanceCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffer);
      if (grew) {
        gl.bufferData(gl.ARRAY_BUFFER, transformData, gl.DYNAMIC_DRAW);
      } else {
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, transformData);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, batch.uvBuffer);
      if (grew) {
        gl.bufferData(gl.ARRAY_BUFFER, uvData, gl.DYNAMIC_DRAW);
      } else {
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, uvData);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }
    return batch;
  }

  drawSpriteBatch(batch, uniforms = {}) {
    if (!this.gl || !this.state.program || !batch) return;
    drawInstancedSprites(
      this.gl,
      this.state.program,
      batch.vao,
      batch.vertexCount,
      batch.instanceCount,
      uniforms
    );
  }

  disposeBatch(batch) {
    if (!this.gl || !batch) return;
    disposeInstancedSpriteBuffer(this.gl, batch);
  }

  renderFrame(projectionMatrix, viewMatrix, camera, scene, options = {}) {
    if (!this.gl || !this.state.program) return;
    renderUnifiedFrame(this.state, this.gl, projectionMatrix, viewMatrix, camera, scene, options);
  }

  resize(width, height) {
    if (!this.canvas || !this.gl) return;
    this.canvas.width = Math.max(1, Math.round(width));
    this.canvas.height = Math.max(1, Math.round(height));
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.state.effectManager?.resize?.(this.canvas.width, this.canvas.height);
  }

  dispose() {
    disposeViewportState(this.state);
    this.gl = null;
    this.canvas = null;
  }
}

export default UnifiedWebGLRenderer;
