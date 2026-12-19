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
import { createScopedEventTarget as _createScopedEventTarget } from '../utils/eventTarget.js';

export {
  IDENTITY_4,
  IDENTITY_3,
  MAX_VIEWPORT_LIGHTS,
  SKYBOX_PRESETS,
  faceNormal,
  buildUnitCube,
  isPortalSprite,
  buildViewportCameraMatrices,
  getGeometryMaxZ,
  getEffectiveCellTopZ,
  emitMultiLevelStructure,
  screenToCell,
  pickViewportTarget,
  createViewportTextureFromImage,
  getCanonicalProgramInfo,
};

/**
 * Create a scoped EventTarget attached to a host context, avoiding global window leakage.
 * @returns {EventTarget}
 */
export function createScopedEventTarget(host = {}) {
  return _createScopedEventTarget(host);
}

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
 * Unit sprite quad (2 triangles = 6 vertices) for `gl.drawArraysInstanced(gl.TRIANGLES, ...)`.
 */
const INSTANCED_SPRITE_QUAD = new Float32Array([
  -0.5, -0.5, 0.0, 0.5, -0.5, 0.0, 0.5, 0.5, 0.0, -0.5, -0.5, 0.0, 0.5, 0.5, 0.0, -0.5, 0.5, 0.0,
]);

/**
 * Build a WebGL2 instanced sprite batch with column-major 4x4 per-instance transform matrices
 * (64-byte stride, 4 vec4 column attributes with divisor = 1).
 * @param {WebGL2RenderingContext} gl
 * @param {WebGLProgram|null} program
 * @param {Array<{ x?: number, y?: number, z?: number, scale?: number, rotate?: number }>} instances
 * @returns {{ vao: WebGLVertexArrayObject, quadBuffer: WebGLBuffer, buffer: WebGLBuffer, vertexCount: number, instanceCount: number, transformData: Float32Array }}
 */
export function buildInstancedSpriteBuffer(gl, program, instances = []) {
  const vertexCount = 6;
  const instanceCount = instances.length;
  const transformData = new Float32Array(instanceCount * 16);

  for (let i = 0; i < instanceCount; i += 1) {
    const inst = instances[i] || {};
    const m = transformData.subarray(i * 16, (i + 1) * 16);
    const x = Number(inst.x) || 0;
    const y = Number(inst.y) || 0;
    const z = Number(inst.z) || 0;
    const s = inst.scale !== undefined ? Number(inst.scale) : 1.0;
    const r = Number(inst.rotate) || 0;
    const c = Math.cos(r);
    const sn = Math.sin(r);

    // WebGL column-major 4x4 matrix: Translate(x,y,z) * RotateZ(r) * Scale(s)
    m[0] = c * s;
    m[1] = sn * s;
    m[2] = 0;
    m[3] = 0;
    m[4] = -sn * s;
    m[5] = c * s;
    m[6] = 0;
    m[7] = 0;
    m[8] = 0;
    m[9] = 0;
    m[10] = s;
    m[11] = 0;
    m[12] = x;
    m[13] = y;
    m[14] = z;
    m[15] = 1;
  }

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

  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);

  return { vao, quadBuffer, buffer: transformBuffer, vertexCount, instanceCount, transformData };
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

  const projLoc =
    uniforms.uProjectionMatrixLoc ?? gl.getUniformLocation(program, 'uProjectionMatrix');
  if (uniforms.uProjectionMatrix && projLoc) {
    gl.uniformMatrix4fv(projLoc, false, uniforms.uProjectionMatrix);
  }
  const viewLoc = uniforms.uViewMatrixLoc ?? gl.getUniformLocation(program, 'uViewMatrix');
  if (uniforms.uViewMatrix && viewLoc) {
    gl.uniformMatrix4fv(viewLoc, false, uniforms.uViewMatrix);
  }
  const modelLoc = uniforms.uModelMatrixLoc ?? gl.getUniformLocation(program, 'uModelMatrix');
  if (uniforms.uModelMatrix && modelLoc) {
    gl.uniformMatrix4fv(modelLoc, false, uniforms.uModelMatrix);
  }
  const scaleLoc = uniforms.uScaleLoc ?? gl.getUniformLocation(program, 'u_scale');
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
  init(canvas, contextAttrs = { antialias: false, depth: true, preserveDrawingBuffer: false }) {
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
