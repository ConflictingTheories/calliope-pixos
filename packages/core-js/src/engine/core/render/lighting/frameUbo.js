/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { supportsWebGL2Ubo } from './lightUbo.js';

/**
 * WebGL2 Uniform Buffer Object (UBO) packer for frame-constant camera,
 * atmosphere, fog, wind, and HDR parameters (`FrameBlock`, binding = 1).
 * Replaces ~20 per-frame `gl.uniform*` calls across VS and FS with a single
 * 256-byte `gl.bufferSubData` upload using a pre-allocated std140 Float32Array.
 */
export const FRAME_UBO_BINDING = 1;
export const FRAME_UBO_FLOATS = 64; // 64 floats = 256 bytes (std140 aligned)

/**
 * Shared GLSL ES 3.00 std140 `FrameBlock` declaration for vertex and fragment shaders.
 */
export const FRAME_UBO_GLSL = `layout(std140) uniform FrameBlock {
  highp mat4 uFrameViewMatrix;
  highp mat4 uFrameProjMatrix;
  highp vec4 uFrameCameraPosNear;
  highp vec4 uFrameSunDirIntensity;
  highp vec4 uFrameSunColCamFar;
  highp vec4 uFrameSkyAmbientBounce;
  highp vec4 uFrameGroundAmbientFogEn;
  highp vec4 uFrameFogColorNear;
  highp vec4 uFrameFogFarFalloffTime;
  highp vec4 uFrameWindDirStrHdr;
};`;

/**
 * Creates a reusable std140 UBO buffer bound to `FrameBlock` on a GLSL ES 3.00 program.
 * Returns null if the context or program does not expose `FrameBlock`.
 * @param {WebGL2RenderingContext} gl
 * @param {WebGLProgram} program
 * @returns {{ buffer: WebGLBuffer, data: Float32Array, blockIndex: number }|null}
 */
export function createFrameUboState(gl, program) {
  if (!supportsWebGL2Ubo(gl) || !program) return null;
  const blockIndex = gl.getUniformBlockIndex(program, 'FrameBlock');
  const invalidIndex = gl.INVALID_INDEX ?? 0xffffffff;
  if (
    blockIndex === undefined ||
    blockIndex === null ||
    blockIndex === invalidIndex ||
    blockIndex < 0
  ) {
    return null;
  }
  gl.uniformBlockBinding(program, blockIndex, FRAME_UBO_BINDING);
  const buffer = gl.createBuffer();
  const data = new Float32Array(FRAME_UBO_FLOATS);
  gl.bindBuffer(gl.UNIFORM_BUFFER, buffer);
  gl.bufferData(gl.UNIFORM_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  gl.bindBufferBase(gl.UNIFORM_BUFFER, FRAME_UBO_BINDING, buffer);
  gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  return { buffer, data, blockIndex };
}

/**
 * Packs frame-constant uniforms into the pre-allocated std140 Float32Array
 * and uploads them in a single `gl.bufferSubData` call.
 * @param {WebGL2RenderingContext} gl
 * @param {{ buffer: WebGLBuffer, data: Float32Array }|null} uboState
 * @param {Record<string, any>} frame
 */
export function uploadFrameToUbo(gl, uboState, frame) {
  if (!uboState?.buffer || !frame) return;
  const d = uboState.data;

  const vm = frame.viewMatrix;
  const pm = frame.projectionMatrix;
  if (vm && vm.length >= 16) {
    for (let i = 0; i < 16; i++) d[i] = vm[i];
  }
  if (pm && pm.length >= 16) {
    for (let i = 0; i < 16; i++) d[16 + i] = pm[i];
  }

  const cp = frame.cameraPosition;
  d[32] = cp ? (cp[0] ?? cp.x ?? 0) : 0;
  d[33] = cp ? (cp[1] ?? cp.y ?? 0) : 0;
  d[34] = cp ? (cp[2] ?? cp.z ?? 0) : 0;
  d[35] = frame.cameraNear ?? 0.5;

  const sd = frame.sunDirection;
  d[36] = sd ? (sd[0] ?? 0.45) : 0.45;
  d[37] = sd ? (sd[1] ?? -0.55) : -0.55;
  d[38] = sd ? (sd[2] ?? 0.72) : 0.72;
  d[39] = frame.sunIntensity ?? 0.45;

  const sc = frame.sunColor;
  d[40] = sc ? (sc[0] ?? 1.0) : 1.0;
  d[41] = sc ? (sc[1] ?? 0.96) : 0.96;
  d[42] = sc ? (sc[2] ?? 0.88) : 0.88;
  d[43] = frame.cameraFar ?? 160.0;

  const sky = frame.skyAmbient;
  d[44] = sky ? (sky[0] ?? 0.68) : 0.68;
  d[45] = sky ? (sky[1] ?? 0.74) : 0.74;
  d[46] = sky ? (sky[2] ?? 0.86) : 0.86;
  d[47] = frame.bounceStrength ?? 0.18;

  const gnd = frame.groundAmbient;
  d[48] = gnd ? (gnd[0] ?? 0.36) : 0.36;
  d[49] = gnd ? (gnd[1] ?? 0.34) : 0.34;
  d[50] = gnd ? (gnd[2] ?? 0.42) : 0.42;
  d[51] = frame.fogEnabled ? 1.0 : 0.0;

  const fc = frame.fogColor;
  d[52] = fc ? (fc[0] ?? 0.08) : 0.08;
  d[53] = fc ? (fc[1] ?? 0.06) : 0.06;
  d[54] = fc ? (fc[2] ?? 0.14) : 0.14;
  d[55] = frame.fogNear ?? 22.0;

  d[56] = frame.fogFar ?? 85.0;
  d[57] = frame.fogHeightFalloff ?? 0.0;
  d[58] = frame.time ?? 0.0;
  d[59] = frame.windTime ?? frame.time ?? 0.0;

  const wd = frame.windDirection;
  d[60] = wd ? (wd[0] ?? 1.0) : 1.0;
  d[61] = wd ? (wd[1] ?? 0.35) : 0.35;
  d[62] = frame.windStrength ?? 0.0;
  d[63] = frame.hdrOutput ? 1.0 : 0.0;

  gl.bindBuffer(gl.UNIFORM_BUFFER, uboState.buffer);
  gl.bufferSubData(gl.UNIFORM_BUFFER, 0, d);
  gl.bindBufferBase(gl.UNIFORM_BUFFER, FRAME_UBO_BINDING, uboState.buffer);
  gl.bindBuffer(gl.UNIFORM_BUFFER, null);
}

/**
 * Deletes the GPU buffer associated with a Frame UBO state.
 * @param {WebGL2RenderingContext|null} gl
 * @param {{ buffer?: WebGLBuffer|null }|null} uboState
 */
export function disposeFrameUboState(gl, uboState) {
  if (gl && uboState?.buffer) {
    gl.deleteBuffer?.(uboState.buffer);
    uboState.buffer = null;
  }
}
