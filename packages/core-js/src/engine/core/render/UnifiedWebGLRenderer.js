/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * UnifiedWebGLRenderer — Single canonical WebGL2 instanced/VAO renderer hosted in
 * `packages/core-js`. Consumed by both the Studio Editor and the Console runtime
 * so authoring and playback share the exact same vs.js/fs.js shader program,
 * light normalization, shadow depth, HDR post-process, and VAO/instanced sprite batching.
 */
'use strict';

import vs from '../../shaders/vs.js';
import fs from '../../shaders/fs.js';
import { linkGlProgram } from './ShaderManager.js';
import { SKYBOX_PRESETS } from './SkyboxManager.js';
import { normalizeZoneLight, normalizeAttenuation, lightTypeToCode } from './LightManager.js';
import EffectManager from './EffectManager.js';
import ShadowManager from './ShadowManager.js';
import { resolveAtmosphereConfig } from '../scene/atmospherePresets.js';
import {
  IDENTITY_4,
  IDENTITY_3,
  renderSpritePreviewBillboard,
  renderModelPreviewMesh,
} from './viewportModels.js';
import { syncViewportPostEffects, runViewportShadowPass } from './viewportShadowAndPost.js';
import {
  buildViewportCameraMatrices,
  getGeometryMaxZ,
  getEffectiveCellTopZ,
  emitMultiLevelStructure,
  screenToCell,
  pickViewportTarget,
} from './ViewportMeshBuilder.js';
import {
  faceNormal,
  buildUnitCube,
  isPortalSprite,
  renderEditorOverlays,
} from '../debug/DebugOverlayRenderer.js';
import { createScopedEventTarget as _createScopedEventTarget } from '../utils/eventTarget.js';

export { IDENTITY_4, IDENTITY_3 };
export const MAX_VIEWPORT_LIGHTS = 32;

export {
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
};

/**
 * Create a scoped EventTarget attached to a host context, avoiding global window leakage.
 * @returns {EventTarget}
 */
export function createScopedEventTarget(host = {}) {
  return _createScopedEventTarget(host);
}

/**
 * Create a WebGL texture from an HTMLImageElement / ImageBitmap with crisp pixel-art NEAREST filtering.
 * @param {WebGL2RenderingContext} gl
 * @param {TexImageSource} image
 * @param {{ minFilter?: number, magFilter?: number, wrapS?: number, wrapT?: number, flipY?: boolean }} [options]
 * @returns {WebGLTexture}
 */
export function createViewportTextureFromImage(gl, image, options = {}) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  if (typeof options.flipY === 'boolean') {
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, options.flipY);
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, options.wrapS ?? gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, options.wrapT ?? gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, options.minFilter ?? gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, options.magFilter ?? gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  return texture;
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
    // Column 0
    m[0] = c * s;
    m[1] = sn * s;
    m[2] = 0;
    m[3] = 0;
    // Column 1
    m[4] = -sn * s;
    m[5] = c * s;
    m[6] = 0;
    m[7] = 0;
    // Column 2
    m[8] = 0;
    m[9] = 0;
    m[10] = s;
    m[11] = 0;
    // Column 3 (translation)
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
 * Get or cache canonical attribute/uniform locations for the shared vs.js/fs.js shader program.
 * @param {Record<string, any>} state
 * @param {WebGL2RenderingContext} gl
 * @param {WebGLProgram} program
 * @returns {Record<string, any>}
 */
export function getCanonicalProgramInfo(state, gl, program) {
  if (state.programInfo && state.programInfo.program === program) {
    return state.programInfo;
  }
  const uLights = [];
  for (let i = 0; i < MAX_VIEWPORT_LIGHTS; i += 1) {
    uLights.push({
      enabled: gl.getUniformLocation(program, `uLights[${i}].enabled`),
      color: gl.getUniformLocation(program, `uLights[${i}].color`),
      position: gl.getUniformLocation(program, `uLights[${i}].position`),
      attenuation: gl.getUniformLocation(program, `uLights[${i}].attenuation`),
      direction: gl.getUniformLocation(program, `uLights[${i}].direction`),
      scatteringCoefficients: gl.getUniformLocation(
        program,
        `uLights[${i}].scatteringCoefficients`
      ),
      density: gl.getUniformLocation(program, `uLights[${i}].density`),
      lightType: gl.getUniformLocation(program, `uLights[${i}].lightType`),
      coneCos: gl.getUniformLocation(program, `uLights[${i}].coneCos`),
    });
  }

  const info = {
    program,
    aVertexPosition: gl.getAttribLocation(program, 'aVertexPosition'),
    aVertexNormal: gl.getAttribLocation(program, 'aVertexNormal'),
    aTextureCoord: gl.getAttribLocation(program, 'aTextureCoord'),
    aVertexAO: gl.getAttribLocation(program, 'aVertexAO'),
    aVertexEmissive: gl.getAttribLocation(program, 'aVertexEmissive'),
    uModelMatrix: gl.getUniformLocation(program, 'uModelMatrix'),
    uViewMatrix: gl.getUniformLocation(program, 'uViewMatrix'),
    uProjectionMatrix: gl.getUniformLocation(program, 'uProjectionMatrix'),
    uNormalMatrix: gl.getUniformLocation(program, 'uNormalMatrix'),
    uCameraPosition: gl.getUniformLocation(program, 'uCameraPosition'),
    scale: gl.getUniformLocation(program, 'u_scale'),
    runTransition: gl.getUniformLocation(program, 'runTransition'),
    useSampler: gl.getUniformLocation(program, 'useSampler'),
    useDiffuse: gl.getUniformLocation(program, 'useDiffuse'),
    isSelected: gl.getUniformLocation(program, 'isSelected'),
    colorMultiplier: gl.getUniformLocation(program, 'uColorMultiplier'),
    uSampler: gl.getUniformLocation(program, 'uSampler'),
    uDiffuseMap: gl.getUniformLocation(program, 'uDiffuseMap'),
    uTileOverlayMap: gl.getUniformLocation(program, 'uTileOverlayMap'),
    uNormalMap: gl.getUniformLocation(program, 'uNormalMap'),
    uEmissiveMap: gl.getUniformLocation(program, 'uEmissiveMap'),
    uUseNormalMap: gl.getUniformLocation(program, 'uUseNormalMap'),
    uNormalStrength: gl.getUniformLocation(program, 'uNormalStrength'),
    uUseEmissiveMap: gl.getUniformLocation(program, 'uUseEmissiveMap'),
    uEmissiveStrength: gl.getUniformLocation(program, 'uEmissiveStrength'),
    uEmissiveColor: gl.getUniformLocation(program, 'uEmissiveColor'),
    uBounceStrength: gl.getUniformLocation(program, 'uBounceStrength'),
    uDepthBias: gl.getUniformLocation(program, 'uDepthBias'),
    uUsePbr: gl.getUniformLocation(program, 'uUsePbr'),
    uMetallic: gl.getUniformLocation(program, 'uMetallic'),
    uRoughness: gl.getUniformLocation(program, 'uRoughness'),
    uWetness: gl.getUniformLocation(program, 'uWetness'),
    uWindTime: gl.getUniformLocation(program, 'uWindTime'),
    uWindStrength: gl.getUniformLocation(program, 'uWindStrength'),
    uWindDirection: gl.getUniformLocation(program, 'uWindDirection'),
    uSwayWeight: gl.getUniformLocation(program, 'uSwayWeight'),
    uDiffuse: gl.getUniformLocation(program, 'uDiffuse'),
    uSpecular: gl.getUniformLocation(program, 'uSpecular'),
    uSpecularExponent: gl.getUniformLocation(program, 'uSpecularExponent'),
    uAmbientColor: gl.getUniformLocation(program, 'uAmbientColor'),
    uSunDirection: gl.getUniformLocation(program, 'uSunDirection'),
    uSunColor: gl.getUniformLocation(program, 'uSunColor'),
    uSunIntensity: gl.getUniformLocation(program, 'uSunIntensity'),
    uSkyAmbient: gl.getUniformLocation(program, 'uSkyAmbient'),
    uGroundAmbient: gl.getUniformLocation(program, 'uGroundAmbient'),
    uCameraNear: gl.getUniformLocation(program, 'uCameraNear'),
    uCameraFar: gl.getUniformLocation(program, 'uCameraFar'),
    uFogEnabled: gl.getUniformLocation(program, 'uFogEnabled'),
    uFogColor: gl.getUniformLocation(program, 'uFogColor'),
    uFogNear: gl.getUniformLocation(program, 'uFogNear'),
    uFogFar: gl.getUniformLocation(program, 'uFogFar'),
    uFogHeightFalloff: gl.getUniformLocation(program, 'uFogHeightFalloff'),
    uSilhouettePass: gl.getUniformLocation(program, 'uSilhouettePass'),
    uRimLightStrength: gl.getUniformLocation(program, 'uRimLightStrength'),
    uRimLightColor: gl.getUniformLocation(program, 'uRimLightColor'),
    uIsBillboard: gl.getUniformLocation(program, 'uIsBillboard'),
    uUnlit: gl.getUniformLocation(program, 'uUnlit'),
    uUseTileOverlay: gl.getUniformLocation(program, 'uUseTileOverlay'),
    uHdrOutput: gl.getUniformLocation(program, 'uHdrOutput'),
    uShowGrid: gl.getUniformLocation(program, 'uShowGrid'),
    uHeightHeatmap: gl.getUniformLocation(program, 'uHeightHeatmap'),
    uShadowsEnabled: gl.getUniformLocation(program, 'uShadowsEnabled'),
    uReceiveShadow: gl.getUniformLocation(program, 'uReceiveShadow'),
    uShadowMap: gl.getUniformLocation(program, 'uShadowMap'),
    uLightSpaceMatrix: gl.getUniformLocation(program, 'uLightSpaceMatrix'),
    uShadowBias: gl.getUniformLocation(program, 'uShadowBias'),
    uShadowNormalBias: gl.getUniformLocation(program, 'uShadowNormalBias'),
    uShadowBillboardOffset: gl.getUniformLocation(program, 'uShadowBillboardOffset'),
    uShadowStrength: gl.getUniformLocation(program, 'uShadowStrength'),
    uShadowAmbientOcclusion: gl.getUniformLocation(program, 'uShadowAmbientOcclusion'),
    uShadowSoftness: gl.getUniformLocation(program, 'uShadowSoftness'),
    uShadowTexelSize: gl.getUniformLocation(program, 'uShadowTexelSize'),
    uLightCount: gl.getUniformLocation(program, 'uLightCount'),
    uLights,
  };
  state.programInfo = info;
  return info;
}

/**
 * Render a frame using the unified 2.5HD WebGL2 pipeline.
 * @param {Record<string, any>} state
 * @param {WebGL2RenderingContext} gl
 * @param {Float32Array} projectionMatrix
 * @param {Float32Array} viewMatrix
 * @param {Record<string, any>} _camera
 * @param {Record<string, any>} scene
 * @param {{ evaluateAnimation?: Function, frameTimeSec?: number, disableShadows?: boolean, wireframeEnabled?: boolean, lightsEnabled?: boolean, heightHeatmap?: boolean }} [options]
 */
export function renderUnifiedFrame(
  state,
  gl,
  projectionMatrix,
  viewMatrix,
  _camera,
  scene,
  options = {}
) {
  const {
    cells = [],
    objects = [],
    lights = [],
    modelMeshCache = null,
    atmosphere = null,
    postProcessing = null,
    viewMode = '3D',
    showGridFlag = false,
    cameraPos = [],
  } = scene || {};

  if (!state?.program || !cells.length) return;

  const lightsEnabled = options.lightsEnabled !== false;
  const resolvedAtmo = resolveAtmosphereConfig(atmosphere || null);
  const hasTexture = Boolean(state.texture);

  if (viewMode !== '2D' && !options.disableShadows) {
    runViewportShadowPass(
      state,
      gl,
      resolvedAtmo,
      cells,
      hasTexture,
      objects,
      modelMeshCache,
      options.evaluateAnimation,
      scene,
      options.frameTimeSec != null ? options.frameTimeSec : null
    );
  }

  const postActive =
    atmosphere !== false && !options.wireframeEnabled
      ? syncViewportPostEffects(state, gl, resolvedAtmo, postProcessing)
      : false;
  if (postActive) {
    state.effectManager.beginScene();
  }

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  if (gl.canvas?.width && gl.canvas?.height) {
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
  }

  const program = state.program;
  gl.useProgram(program);
  const info = getCanonicalProgramInfo(state, gl, program);

  if (info.uSampler) gl.uniform1i(info.uSampler, 0);
  if (info.uDiffuseMap) gl.uniform1i(info.uDiffuseMap, 0);
  if (info.uTileOverlayMap) gl.uniform1i(info.uTileOverlayMap, 1);
  if (info.uShadowMap) gl.uniform1i(info.uShadowMap, 2);
  if (info.uNormalMap) gl.uniform1i(info.uNormalMap, 3);
  if (info.uEmissiveMap) gl.uniform1i(info.uEmissiveMap, 4);

  if (info.aVertexAO !== -1 && info.aVertexAO !== undefined) {
    gl.disableVertexAttribArray(info.aVertexAO);
    gl.vertexAttrib1f(info.aVertexAO, 1.0);
  }
  if (info.aVertexEmissive !== -1 && info.aVertexEmissive !== undefined) {
    gl.disableVertexAttribArray(info.aVertexEmissive);
    gl.vertexAttrib1f(info.aVertexEmissive, 0.0);
  }

  if (info.uProjectionMatrix) gl.uniformMatrix4fv(info.uProjectionMatrix, false, projectionMatrix);
  if (info.uViewMatrix) gl.uniformMatrix4fv(info.uViewMatrix, false, viewMatrix);
  if (info.uModelMatrix) gl.uniformMatrix4fv(info.uModelMatrix, false, IDENTITY_4);
  if (info.uNormalMatrix) gl.uniformMatrix3fv(info.uNormalMatrix, false, IDENTITY_3);
  if (info.scale) gl.uniform3f(info.scale, 1.0, 1.0, 1.0);
  if (info.uCameraPosition) {
    if (_camera && Number.isFinite(_camera.centerX) && Number.isFinite(_camera.centerY)) {
      gl.uniform3f(
        info.uCameraPosition,
        _camera.centerX,
        _camera.centerY,
        (Number.isFinite(_camera.centerZ) ? _camera.centerZ : 0) - 1
      );
    } else if (cameraPos.length >= 3) {
      gl.uniform3f(info.uCameraPosition, cameraPos[0], cameraPos[1], cameraPos[2]);
    }
  }
  if (info.runTransition) gl.uniform1f(info.runTransition, 0.0);
  if (info.isSelected) gl.uniform1f(info.isSelected, 0.0);
  if (info.useDiffuse) gl.uniform1f(info.useDiffuse, 0.0);
  if (info.colorMultiplier) gl.uniform4f(info.colorMultiplier, 1.0, 1.0, 1.0, 1.0);
  if (info.uSpecular) gl.uniform3f(info.uSpecular, 0.18, 0.18, 0.18);
  if (info.uSpecularExponent) gl.uniform1f(info.uSpecularExponent, 24.0);
  if (info.uSilhouettePass) gl.uniform1f(info.uSilhouettePass, 0.0);
  if (info.uIsBillboard) gl.uniform1f(info.uIsBillboard, 0.0);
  if (info.uUnlit) gl.uniform1f(info.uUnlit, 0.0);
  if (info.uUseTileOverlay) gl.uniform1f(info.uUseTileOverlay, 0.0);
  if (info.uUseNormalMap) gl.uniform1f(info.uUseNormalMap, 0.0);
  if (info.uNormalStrength) gl.uniform1f(info.uNormalStrength, 1.0);
  if (info.uUseEmissiveMap) gl.uniform1f(info.uUseEmissiveMap, 0.0);
  if (info.uEmissiveStrength) gl.uniform1f(info.uEmissiveStrength, 1.0);
  if (info.uEmissiveColor) gl.uniform3f(info.uEmissiveColor, 0.0, 0.0, 0.0);
  if (info.uBounceStrength) gl.uniform1f(info.uBounceStrength, resolvedAtmo.bounceStrength ?? 0.18);
  if (info.uDepthBias) gl.uniform1f(info.uDepthBias, 0.0);
  if (info.uUsePbr) gl.uniform1f(info.uUsePbr, 0.0);
  if (info.uMetallic) gl.uniform1f(info.uMetallic, 0.0);
  if (info.uRoughness) gl.uniform1f(info.uRoughness, 0.55);
  if (info.uWetness) gl.uniform1f(info.uWetness, resolvedAtmo.wetness ?? 0.0);
  if (info.uWindTime)
    gl.uniform1f(info.uWindTime, (performance.now ? performance.now() : 0) * 0.001);
  if (info.uWindStrength) gl.uniform1f(info.uWindStrength, resolvedAtmo.windStrength ?? 0.0);
  if (info.uWindDirection && gl.uniform2f) {
    const wd = resolvedAtmo.windDirection || [1.0, 0.35];
    gl.uniform2f(info.uWindDirection, wd[0] ?? 1.0, wd[1] ?? 0.35);
  }
  if (info.uSwayWeight) gl.uniform1f(info.uSwayWeight, 0.0);
  if (info.uHdrOutput) {
    const hdrActive = Boolean(postActive && state.effectManager?.isHdrActive?.());
    gl.uniform1f(info.uHdrOutput, hdrActive ? 1.0 : 0.0);
  }
  if (info.uCameraNear) gl.uniform1f(info.uCameraNear, 0.1);
  if (info.uCameraFar) gl.uniform1f(info.uCameraFar, 1000.0);

  if (state.shadowManager && state.shadowManager.passRenderedThisFrame) {
    state.shadowManager.bindForMainPass(info);
    if (info.uReceiveShadow) gl.uniform1f(info.uReceiveShadow, 1.0);
  } else {
    if (info.uShadowsEnabled) gl.uniform1f(info.uShadowsEnabled, 0.0);
    if (info.uReceiveShadow) gl.uniform1f(info.uReceiveShadow, 0.0);
  }

  const sd = Array.isArray(resolvedAtmo.sunDirection)
    ? resolvedAtmo.sunDirection
    : [0.45, -0.55, 0.72];
  const sc = lightsEnabled
    ? Array.isArray(resolvedAtmo.sunColor)
      ? resolvedAtmo.sunColor
      : [1.0, 0.96, 0.88]
    : [1.0, 1.0, 1.0];
  const sunInt = lightsEnabled
    ? typeof resolvedAtmo.sunIntensity === 'number'
      ? resolvedAtmo.sunIntensity
      : 0.45
    : 0.35;
  const skyC = lightsEnabled
    ? Array.isArray(resolvedAtmo.skyAmbient)
      ? resolvedAtmo.skyAmbient
      : [0.68, 0.74, 0.86]
    : [0.84, 0.86, 0.9];
  const groundC = lightsEnabled
    ? Array.isArray(resolvedAtmo.groundAmbient)
      ? resolvedAtmo.groundAmbient
      : [0.36, 0.34, 0.42]
    : [0.64, 0.64, 0.68];
  const rimC = Array.isArray(resolvedAtmo.rimLightColor)
    ? resolvedAtmo.rimLightColor
    : [0.85, 0.9, 1.0];
  const rimStrength = lightsEnabled
    ? typeof resolvedAtmo.rimLightStrength === 'number'
      ? resolvedAtmo.rimLightStrength
      : 0.24
    : 0.08;

  if (info.uAmbientColor)
    gl.uniform3f(info.uAmbientColor, skyC[0] ?? 0.68, skyC[1] ?? 0.74, skyC[2] ?? 0.86);
  if (info.uSunDirection)
    gl.uniform3f(info.uSunDirection, sd[0] ?? 0.45, sd[1] ?? -0.55, sd[2] ?? 0.72);
  if (info.uSunColor) gl.uniform3f(info.uSunColor, sc[0] ?? 1.0, sc[1] ?? 0.96, sc[2] ?? 0.88);
  if (info.uSunIntensity) gl.uniform1f(info.uSunIntensity, sunInt);
  if (info.uSkyAmbient)
    gl.uniform3f(info.uSkyAmbient, skyC[0] ?? 0.68, skyC[1] ?? 0.74, skyC[2] ?? 0.86);
  if (info.uGroundAmbient)
    gl.uniform3f(info.uGroundAmbient, groundC[0] ?? 0.36, groundC[1] ?? 0.34, groundC[2] ?? 0.42);
  if (info.uRimLightStrength) gl.uniform1f(info.uRimLightStrength, rimStrength);
  if (info.uRimLightColor)
    gl.uniform3f(info.uRimLightColor, rimC[0] ?? 0.85, rimC[1] ?? 0.9, rimC[2] ?? 1.0);

  const fogDensity = typeof resolvedAtmo.fogDensity === 'number' ? resolvedAtmo.fogDensity : 0;
  const fogOn =
    viewMode !== '2D' &&
    atmosphere !== false &&
    !options.wireframeEnabled &&
    Boolean(resolvedAtmo.fogEnabled || fogDensity > 0.001 || resolvedAtmo.fog?.enabled);
  const fc = Array.isArray(resolvedAtmo.fogColor) ? resolvedAtmo.fogColor : [0.08, 0.06, 0.14];
  const fogNear =
    typeof resolvedAtmo.fogNear === 'number'
      ? resolvedAtmo.fogNear
      : Math.max(4.0, 24.0 / (1.0 + Math.max(0, fogDensity)));
  const fogFar =
    typeof resolvedAtmo.fogFar === 'number'
      ? resolvedAtmo.fogFar
      : Math.max(fogNear + 12.0, 95.0 / (1.0 + Math.max(0, fogDensity) * 0.8));

  if (info.uFogEnabled) gl.uniform1f(info.uFogEnabled, fogOn ? 1.0 : 0.0);
  if (info.uFogColor) gl.uniform3f(info.uFogColor, fc[0] ?? 0.08, fc[1] ?? 0.06, fc[2] ?? 0.14);
  if (info.uFogNear) gl.uniform1f(info.uFogNear, fogNear);
  if (info.uFogFar) gl.uniform1f(info.uFogFar, fogFar);
  if (info.uFogHeightFalloff)
    gl.uniform1f(info.uFogHeightFalloff, resolvedAtmo.fogHeightFalloff ?? 0.0);

  const activeLights = lightsEnabled && Array.isArray(lights) ? lights : [];
  const lightCount = Math.min(activeLights.length, MAX_VIEWPORT_LIGHTS);
  if (info.uLightCount) gl.uniform1i(info.uLightCount, lightCount);

  for (let i = 0; i < lightCount; i += 1) {
    const nl = normalizeZoneLight(activeLights[i]);
    const loc = info.uLights[i];
    const pos = Array.isArray(nl.pos) ? nl.pos : [0, 0, 0];
    const dir = Array.isArray(nl.direction) ? nl.direction : [0, 0, -1];
    const atten = normalizeAttenuation(nl.attenuation);
    const scatter = Array.isArray(nl.scatteringCoefficients)
      ? nl.scatteringCoefficients
      : [0.06, 0.05, 0.04];

    if (loc.enabled) gl.uniform1f(loc.enabled, nl.enabled !== false ? 1.0 : 0.0);
    if (loc.position) gl.uniform3f(loc.position, pos[0] ?? 0, pos[1] ?? 0, pos[2] ?? 0);
    if (loc.color) gl.uniform3f(loc.color, nl.color[0] ?? 1, nl.color[1] ?? 1, nl.color[2] ?? 1);
    if (loc.attenuation)
      gl.uniform3f(loc.attenuation, atten[0] ?? 1.0, atten[1] ?? 0.25, atten[2] ?? 0.12);
    if (loc.direction) gl.uniform3f(loc.direction, dir[0] ?? 0, dir[1] ?? 0, dir[2] ?? -1);
    if (loc.scatteringCoefficients)
      gl.uniform3f(
        loc.scatteringCoefficients,
        scatter[0] ?? 0.06,
        scatter[1] ?? 0.05,
        scatter[2] ?? 0.04
      );
    if (loc.density) gl.uniform1f(loc.density, typeof nl.density === 'number' ? nl.density : 0.8);
    if (loc.lightType) gl.uniform1f(loc.lightType, lightTypeToCode(nl.type));
    if (loc.coneCos) {
      const clampedDeg = Math.max(1, Math.min(89, Number(nl.angle) || 45));
      gl.uniform1f(loc.coneCos, Math.cos((clampedDeg * Math.PI) / 180));
    }
  }
  const prevLightCount = state.lastLightCount ?? MAX_VIEWPORT_LIGHTS;
  for (let i = lightCount; i < prevLightCount; i += 1) {
    const loc = info.uLights[i];
    if (loc?.enabled) gl.uniform1f(loc.enabled, 0.0);
  }
  state.lastLightCount = lightCount;

  if (hasTexture) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.texture);
  }

  if (info.uShowGrid) gl.uniform1f(info.uShowGrid, showGridFlag ? 1.0 : 0.0);
  if (info.uHeightHeatmap) gl.uniform1f(info.uHeightHeatmap, options.heightHeatmap ? 1.0 : 0.0);

  if (state.staticMesh && state.staticMesh.vertexCount > 0) {
    if (state.staticMesh.vao) {
      gl.bindVertexArray(state.staticMesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, state.staticMesh.vertexCount);
      gl.bindVertexArray(null);
    } else if (state.staticMesh.buffers) {
      gl.drawArrays(gl.TRIANGLES, 0, state.staticMesh.vertexCount);
    }
  }

  renderEditorOverlays(
    state,
    gl,
    info,
    scene,
    (obj, mesh, isSel, isHov) =>
      renderModelPreviewMesh(
        state,
        gl,
        info,
        obj,
        mesh,
        isSel,
        isHov,
        options.evaluateAnimation,
        scene,
        options
      ),
    (entity, spritePreview, isSel, isHov) =>
      renderSpritePreviewBillboard(
        state,
        gl,
        info,
        entity,
        spritePreview,
        isSel,
        isHov,
        viewMatrix,
        scene,
        options
      )
  );

  if (postActive) {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    state.effectManager.endScene(nowMs);
  }
}

/**
 * Class wrapper around the canonical WebGL2 VAO/instanced rendering pipeline.
 */
export class UnifiedWebGLRenderer {
  constructor() {
    this.gl = null;
    this.canvas = null;
    this.events = createScopedEventTarget(this);
    this.state = {
      program: null,
      programInfo: null,
      effectManager: null,
      shadowManager: null,
      texture: null,
      staticMesh: null,
      lastLightCount: 0,
    };
  }

  /**
   * Initialize the WebGL2 context and link the canonical vs.js/fs.js shader program.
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
    this.state.program = linkGlProgram(gl, vs, fs);
    if (this.state.program) {
      this.state.programInfo = getCanonicalProgramInfo(this.state, gl, this.state.program);
    }
    try {
      this.state.effectManager = new EffectManager(gl, canvas.width || 640, canvas.height || 360);
      this.state.shadowManager = new ShadowManager(gl);
    } catch {
      // Optional post/shadow managers in minimal WebGL environments
    }
    if (typeof CustomEvent === 'function' && typeof this.events?.dispatchEvent === 'function') {
      this.events.dispatchEvent(
        new CustomEvent('initialized', { detail: { width: canvas.width, height: canvas.height } })
      );
    }
    return Boolean(this.state.program);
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
    const gl = this.gl;
    if (gl && this.state.program) {
      gl.deleteProgram(this.state.program);
    }
    this.state.effectManager?.dispose?.();
    this.state.shadowManager?.dispose?.();
    this.state.program = null;
    this.state.programInfo = null;
    this.gl = null;
    this.canvas = null;
  }
}

export default UnifiedWebGLRenderer;
