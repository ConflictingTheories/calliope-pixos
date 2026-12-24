/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * WebGL2 Uniform Buffer Object (UBO) packer for the canonical 32-light array (`LightsBlock`).
 * Replaces up to 288 per-frame `gl.uniform*` calls with a single `gl.bufferSubData` upload
 * using a pre-allocated std140 Float32Array (zero per-frame heap allocations).
 */

export const MAX_UBO_LIGHTS = 32;
export const LIGHT_UBO_BINDING = 0;
// std140 layout:
//   ivec4 uLightMeta              -> 4 floats  (offset 0)
//   vec4 uLightPosType[32]        -> 128 floats (offset 4)
//   vec4 uLightColorEnabled[32]   -> 128 floats (offset 132)
//   vec4 uLightAttenDensity[32]   -> 128 floats (offset 260)
//   vec4 uLightDirCone[32]        -> 128 floats (offset 388)
//   vec4 uLightScatter[32]        -> 128 floats (offset 516)
export const LIGHT_UBO_FLOATS = 4 + MAX_UBO_LIGHTS * 20; // 644 floats = 2576 bytes

/**
 * Returns true when the WebGL context supports WebGL2 Uniform Buffer Objects.
 * @param {WebGLRenderingContext|WebGL2RenderingContext|null} gl
 * @returns {boolean}
 */
export function supportsWebGL2Ubo(gl) {
  const gl2 = /** @type {any} */ (gl);
  return Boolean(
    gl2 &&
    gl2.UNIFORM_BUFFER !== undefined &&
    typeof gl2.getUniformBlockIndex === 'function' &&
    typeof gl2.uniformBlockBinding === 'function' &&
    typeof gl2.bindBufferBase === 'function' &&
    typeof gl2.bufferSubData === 'function'
  );
}

/**
 * Creates a reusable std140 UBO buffer bound to `LightsBlock` on a GLSL ES 3.00 program.
 * Returns null if the context or program does not expose `LightsBlock`.
 * @param {WebGL2RenderingContext} gl
 * @param {WebGLProgram} program
 * @returns {{ buffer: WebGLBuffer, data: Float32Array, intView: Int32Array, blockIndex: number }|null}
 */
export function createLightUboState(gl, program) {
  if (!supportsWebGL2Ubo(gl) || !program) return null;
  const blockIndex = gl.getUniformBlockIndex(program, 'LightsBlock');
  const invalidIndex = gl.INVALID_INDEX ?? 0xffffffff;
  if (
    blockIndex === undefined ||
    blockIndex === null ||
    blockIndex === invalidIndex ||
    blockIndex < 0
  ) {
    return null;
  }
  gl.uniformBlockBinding(program, blockIndex, LIGHT_UBO_BINDING);
  const buffer = gl.createBuffer();
  const data = new Float32Array(LIGHT_UBO_FLOATS);
  const intView = new Int32Array(data.buffer);
  gl.bindBuffer(gl.UNIFORM_BUFFER, buffer);
  gl.bufferData(gl.UNIFORM_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  gl.bindBufferBase(gl.UNIFORM_BUFFER, LIGHT_UBO_BINDING, buffer);
  gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  return { buffer, data, intView, blockIndex };
}

/**
 * Packs normalized scene lights into the pre-allocated std140 Float32Array and uploads
 * the entire block in a single `gl.bufferSubData` call.
 * @param {WebGL2RenderingContext} gl
 * @param {{ buffer: WebGLBuffer, data: Float32Array, intView: Int32Array }} uboState
 * @param {Array<Record<string, any>>} lights
 * @param {(raw: any) => Record<string, any>} normalizeLight
 * @param {(raw: any) => number[]} normalizeAtten
 * @param {(type: string) => number} typeToCode
 */
const DEFAULT_POS_ARR = [0, 0, 0];
const DEFAULT_DIR_ARR = [0, 0, -1];
const DEFAULT_SCATTER_ARR = [0.06, 0.05, 0.04];

export function uploadLightsToUbo(
  gl,
  uboState,
  lights,
  normalizeLight,
  normalizeAtten,
  typeToCode
) {
  if (!uboState?.buffer) return;
  const { data, intView } = uboState;
  const srcLen = Array.isArray(lights) ? lights.length : 0;

  const posBase = 4;
  const colBase = 132;
  const attenBase = 260;
  const dirBase = 388;
  const scatBase = 516;

  let count = 0;
  for (let s = 0; s < srcLen && count < MAX_UBO_LIGHTS; s += 1) {
    const raw = lights[s];
    if (!raw || typeof raw !== 'object') continue;
    const nl = normalizeLight(raw);
    const pos = Array.isArray(nl.pos)
      ? nl.pos
      : Array.isArray(nl.direction)
        ? nl.direction
        : DEFAULT_POS_ARR;
    const dir = Array.isArray(nl.direction) ? nl.direction : DEFAULT_DIR_ARR;
    const atten =
      Array.isArray(nl.attenuation) && nl.attenuation.length >= 3
        ? nl.attenuation
        : normalizeAtten(nl.attenuation);
    const scatter = Array.isArray(nl.scatteringCoefficients)
      ? nl.scatteringCoefficients
      : DEFAULT_SCATTER_ARR;
    const clampedDeg = Math.max(1, Math.min(89, Number(nl.angle) || 45));
    const coneCos =
      nl._cachedAngleDeg === clampedDeg
        ? nl._cachedConeCos
        : Math.cos((clampedDeg * Math.PI) / 180);
    if (nl && typeof nl === 'object' && nl._cachedAngleDeg !== clampedDeg) {
      nl._cachedAngleDeg = clampedDeg;
      nl._cachedConeCos = coneCos;
    }

    const o = count * 4;
    data[posBase + o] = pos[0] ?? 0;
    data[posBase + o + 1] = pos[1] ?? 0;
    data[posBase + o + 2] = pos[2] ?? 0;
    data[posBase + o + 3] = typeToCode(nl.type);

    data[colBase + o] = nl.color[0] ?? 1;
    data[colBase + o + 1] = nl.color[1] ?? 1;
    data[colBase + o + 2] = nl.color[2] ?? 1;
    data[colBase + o + 3] = nl.enabled !== false ? 1.0 : 0.0;

    data[attenBase + o] = atten[0] ?? 1.0;
    data[attenBase + o + 1] = atten[1] ?? 0.25;
    data[attenBase + o + 2] = atten[2] ?? 0.12;
    data[attenBase + o + 3] = typeof nl.density === 'number' ? nl.density : 0.8;

    data[dirBase + o] = dir[0] ?? 0;
    data[dirBase + o + 1] = dir[1] ?? 0;
    data[dirBase + o + 2] = dir[2] ?? -1;
    data[dirBase + o + 3] = coneCos;

    data[scatBase + o] = scatter[0] ?? 0.06;
    data[scatBase + o + 1] = scatter[1] ?? 0.05;
    data[scatBase + o + 2] = scatter[2] ?? 0.04;
    data[scatBase + o + 3] = 0.0;
    count += 1;
  }

  intView[0] = count;
  intView[1] = 0;
  intView[2] = 0;
  intView[3] = 0;

  gl.bindBuffer(gl.UNIFORM_BUFFER, uboState.buffer);
  gl.bufferSubData(gl.UNIFORM_BUFFER, 0, data);
  gl.bindBufferBase(gl.UNIFORM_BUFFER, LIGHT_UBO_BINDING, uboState.buffer);
  gl.bindBuffer(gl.UNIFORM_BUFFER, null);
}

/**
 * Deletes the GPU buffer associated with a Light UBO state.
 * @param {WebGL2RenderingContext|null} gl
 * @param {{ buffer?: WebGLBuffer }|null} uboState
 */
export function disposeLightUboState(gl, uboState) {
  if (gl && uboState?.buffer) {
    gl.deleteBuffer?.(uboState.buffer);
    uboState.buffer = null;
  }
}
