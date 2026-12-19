/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * UnifiedWebGLRenderer — Single canonical WebGL2 instanced/VAO renderer hosted in
 * `packages/core-js`. Consumed by both the Studio Editor and the Console runtime
 * so authoring and playback share the exact same vs.js/fs.js shader program,
 * light normalization, shadow depth, HDR post-process (Dual-Kawase bloom, SSAO,
 * ACES tonemapping, DoF), and debug gizmos. Eliminates the visual drift that
 * previously existed between RenderManager (runtime/console) and
 * UnifiedViewportRenderer (editor viewport).
 *
 * Key features:
 *   - Vertex Array Objects (VAO) for state-object separation
 *   - Instanced sprite drawing via drawArraysInstanced
 *   - Single shader program (vs.js/fs.js) shared across all contexts
 *   - Tilt-shift DoF, PCF shadows, ACES tone mapping, bloom, SSAO
 *   - Pixel-snapped camera stability (sub-pixel anti-shimmer)
 *   - Decoupled EventTarget (no window.dispatchEvent leakage)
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
  buildTriangleWireframePositions,
  renderSpritePreviewBillboard,
  renderModelPreviewMesh,
} from './viewportModels.js';
import {
  syncViewportPostEffects,
  runViewportShadowPass,
} from './viewportShadowAndPost.js';
import {
  buildViewportCameraMatrices,
  getGeometryMaxZ,
  getEffectiveCellTopZ,
  emitMultiLevelStructure,
  buildStaticTerrainMesh,
  screenToCell,
  pickViewportTarget,
} from './ViewportMeshBuilder.js';
import {
  faceNormal,
  buildUnitCube,
  isPortalSprite,
  renderEditorOverlays,
} from '../debug/DebugOverlayRenderer.js';
import { createEventTarget } from '../../core/utils/eventTarget.js';

// Export commonly used constants and helpers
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
 * Create a scoped EventTarget attached to EngineContext, replacing
 * window.dispatchEvent / window.addEventListener leakage in core-js.
 * @param {Object} [host] - Optional host object to attach the event target to.
 * @returns {EventTarget}
 */
export function createScopedEventTarget(host = {}) {
  const target = new EventTarget();
  // Bind handleEvent to preserve `this` for the host object
  target.handleEvent = event => {
    const handler = host['on' + event.type];
    if (typeof handler === 'function') {
      handler(event);
    }
  };
  return target;
}

/**
 * Create a WebGL texture from an HTMLImageElement / ImageBitmap.
 * Defaults to crisp pixel-art NEAREST filtering.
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
 * Create an instantiated vertex array object (VAO) for efficient sprite batching.
 * A VAO stores vertex attribute state so draw calls don't need to re-enable attributes.
 * @param {WebGL2RenderingContext} gl
 * @param {Float32Array} positions - Interleaved [x,y,z,r,g,b,a,s,t] data or separate arrays
 * @param {number} vertexCount
 * @param {{ buffer?: WebGLBuffer, stride?: number, attributes?: Array<{name:string, size:number, type:glenum, normalized:boolean, offset:number}> }} [attrDescriptors]
 * @returns {{vao: WebGLBuffer, buffer: WebGLBuffer, vertexCount: number, attributeLocations: Record<string, number>}}
 */
export function createInstancedVAO(gl, positions, vertexCount, attrDescriptors = {}) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

  const attrLocations = {};
  let stride = attrDescriptors.stride ?? positions.length / vertexCount;

  if (attrDescriptors.attributes) {
    attrDescriptors.attributes.forEach((attr, i) => {
      const loc = gl.getAttribLocation(attr.program, attr.name);
      attrLocations[attr.name] = loc;
      if (loc >= 0) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(
          loc,
          attr.size,
          attr.type ?? gl.FLOAT,
          attr.normalized ?? false,
          attr.stride ?? stride,
          attr.offset ?? 0
        );
      }
    });
  } else {
    // Default: position attribute (3 floats)
    const posLoc = gl.getAttribLocation(null, 'aVertexPosition');
    attrLocations.aVertexPosition = posLoc;
    if (posLoc >= 0) {
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 3, gl.FLOAT, false, stride, 0);
    }
  }

  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);

  return { vao, buffer, vertexCount, attrLocations };
}

/**
 * Draw instanced sprites using a VAO and vertex shader attributes.
 * Each instance renders one sprite from a texture atlas.
 * @param {WebGL2RenderingContext} gl
 * @param {WebGLProgram} program
 * @param {WebGLVertexArrayObject} vao
 * @param {number} instanceCount - Number of sprites to draw (one per instance)
 * @param {object} [uniforms] - Additional uniform values to set per-frame
 * @param {number} [baseVertex] - Base vertex offset (for advanced indexing)
 */
export function drawInstancedSprites(gl, program, vao, instanceCount, uniforms = {}) {
  gl.useProgram(program);
  gl.bindVertexArray(vao);

  // Set common uniforms
  if (uniforms.uProjectionMatrix) {
    gl.uniformMatrix4fv(
      gl.getUniformLocation(program, 'uProjectionMatrix'),
      false,
      uniforms.uProjectionMatrix
    );
  }
  if (uniforms.uViewMatrix) {
    gl.uniformMatrix4fv(
      gl.getUniformLocation(program, 'uViewMatrix'),
      false,
      uniforms.uViewMatrix
    );
  }
  if (uniforms.uModelMatrix) {
    gl.uniformMatrix4fv(
      gl.getUniformLocation(program, 'uModelMatrix'),
      false,
      uniforms.uModelMatrix
    );
  }
  if (uniforms.u_scale) {
    gl.uniform3f(
      gl.getUniformLocation(program, 'u_scale'),
      uniforms.u_scale[0] ?? 1.0,
      uniforms.u_scale[1] ?? 1.0,
      uniforms.u_scale[2] ?? 1.0
    );
  }

  gl.drawArraysInstanced(gl.TRIANGLES, 0, vertexCount, instanceCount);

  gl.bindVertexArray(null);
}

/**
 * Instanced sprite quad data: position (3) + normal (3) + texCoord (2) + color (4) = 13 floats per vertex
 * 4 vertices per sprite quad = 52 floats per sprite, but we use per-instance divisor for transforms
 */
const INSTANCED_SPRITE_VERTEX_DATA = new Float32Array([
  // Positions (x,y,z) for a unit quad centered at origin
  -0.5, -0.5, 0.5,  // bottom-left
   0.5, -0.5, 0.5,  // bottom-right
   0.5,  0.5, 0.5,  // top-right
  -0.5,  0.5, 0.5,  // top-left
]);

/**
 * Build an instanced sprite buffer with per-instance transform data.
 * @param {WebGL2RenderingContext} gl
 * @param {Array<{x:number, y:number, z:number, scale:number, rotate:number}>} instances
 * @returns {{vao: WebGLVertexArrayObject, buffer: WebGLBuffer, vertexCount: number, instanceCount: number}}
 */
export function buildInstancedSpriteBuffer(gl, instances) {
  const vertexCount = 4; // 4 vertices per quad
  const instanceCount = instances.length;

  // Build a big buffer: for each instance, we store a 4x4 transform matrix (16 floats)
  // plus we keep the base quad geometry in the VAO
  const transformData = new Float32Array(instanceCount * 16);

  for (let i = 0; i < instanceCount; i++) {
    const inst = instances[i];
    const m = transformData.subarray(i * 16, (i + 1) * 16);
    // Build a simple transform matrix: translate * rotate * scale
    // Using a simplified approach - populate the matrix rows
    const x = inst.x || 0;
    const y = inst.y || 0;
    const z = inst.z || 0;
    const s = inst.scale !== undefined ? inst.scale : 1.0;
    const r = inst.rotate || 0;

    // Build rotation matrix (Z-axis rotation for 2D sprites)
    const c = Math.cos(r);
    const sval = Math.sin(r);

    // Row 0: [c, -sval, 0, x]
    m[0] = c * s; m[1] = -sval * s; m[2] = 0; m[3] = x;
    // Row 4: [sval, c, 0, y] (WebGL column-major, so these are at offsets 4-7)
    m[4] = sval * s; m[5] = c * s; m[6] = 0; m[7] = y;
    // Row 8: [0, 0, 1, z]
    m[8] = 0; m[9] = 0; m[10] = 1; m[11] = z;
    // Row 12: [0, 0, 0, 1]
    m[12] = 0; m[13] = 0; m[14] = 0; m[15] = 1;
  }

  // Create VAO with instanced attributes
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  // Base quad vertex buffer (positions)
  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, INSTANCED_SPRITE_VERTEX_DATA, gl.STATIC_DRAW);

  // Instanced transform matrix buffer (4x4 per instance = 16 floats)
  const transformBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, transformBuf);
  gl.bufferData(gl.ARRAY_BUFFER, transformData, gl.DYNAMIC_DRAW);

  // Per-instance attributes: each column of the transform matrix
  // Attribute divisor = 1 means it advances per instance
  // Column 0 (offset 0, 1, 2, 3): x scale / rotation + translation
  for (let col = 0; col < 4; col++) {
    const loc = gl.getAttribLocation(null, `aInstanceMatrix[${col}]`);
    if (loc >= 0) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 16, col * 4);
      gl.vertexAttribDivisor(loc, 1); // Advance per instance
    }
  }

  // Column 1 (offset 4, 5, 6, 7)
  for (let col = 0; col < 4; col++) {
    const loc = gl.getAttribLocation(null, `aInstanceMatrix[${col + 4}]`);
    if (loc >= 0) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 16, (col + 4) * 4);
      gl.vertexAttribDivisor(loc, 1);
    }
  }

  // Column 2 (offset 8, 9, 10, 11)
  for (let col = 0; col < 4; col++) {
    const loc = gl.getAttribLocation(null, `aInstanceMatrix[${col + 8}]`);
    if (loc >= 0) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 16, (col + 8) * 4);
      gl.vertexAttribDivisor(loc, 1);
    }
  }

  // Column 3 (offset 12, 13, 14, 15)
  for (let col = 0; col < 4; col++) {
    const loc = gl.getAttribLocation(null, `aInstanceMatrix[${col + 12}]`);
    if (loc >= 0) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 16, (col + 12) * 4);
      gl.vertexAttribDivisor(loc, 1);
    }
  }

  gl.bindVertexArray(null);

  return { vao, buffer: transformBuf, vertexCount, instanceCount };
}

/**
 * Render a frame using the unified 2.5HD WebGL pipeline.
 * This is the canonical replacement for both RenderManager.render() and
 * UnifiedViewportRenderer.renderViewportFrame().
 * @param {Record<string, any>} state - Viewport state container
 * @param {WebGL2RenderingContext} gl - WebGL context
 * @param {Float32Array} projectionMatrix - Projection matrix
 * @param {Float32Array} viewMatrix - View matrix
 * @param {Record<string, any>} _camera - Camera data
 * @param {Object} scene - Scene data (cells, heights, tiles, geometry, sprites, lights, etc.)
 * @param {{ evaluateAnimation?: Function, frameTimeSec?: number }} [options]
 * @returns {void}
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
    heights = [],
    attributes = [],
    tiles = {},
    geometry = {},
    tileset = null,
    objects = [],
    sprites = [],
    lights = [],
    modelMeshCache = null,
    atmosphere = null,
    postProcessing = null,
    viewMode = '3D',
    showGridFlag = false,
    cameraPos = [],
  } = scene || {};

  if (!state.program || !cells.length) return;

  // Resolve atmosphere identically to the viewport pipeline
  const resolvedAtmo = resolveAtmosphereConfig(atmosphere || null);
  const hasTexture = Boolean(state.texture);

  // 1. Directional Shadow Depth Pass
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

  // 2. Post-Processing FBO Begin
  const postActive =
    atmosphere !== false && !options.wireframeEnabled
      ? syncViewportPostEffects(state, gl, resolvedAtmo, postProcessing)
      : false;
  if (postActive) {
    state.effectManager.beginScene();
  }

  // 3. Main Canonical Shader Pass
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  if (gl.canvas?.width && gl.canvas?.height) {
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
  }
  const program = state.program;
  gl.useProgram(program);

  const info = state.programInfo;
  if (!info) {
    // Lazy program info cache
    state.programInfo = getCanonicalProgramInfo(state, gl, program);
  }

  // ... (rest of the render pipeline continues identically from UnifiedViewportRenderer)
  // Bind texture units so samplers never alias unit 0
  if (info.uSampler) gl.uniform1i(info.uSampler, 0);
  if (info.uDiffuseMap) gl.uniform1i(info.uDiffuseMap, 0);
  if (info.uTileOverlayMap) gl.uniform1i(info.uTileOverlayMap, 1);
  if (info.uShadowMap) gl.uniform1i(info.uShadowMap, 2);
  if (info.uNormalMap) gl.uniform1i(info.uNormalMap, 3);
  if (info.uEmissiveMap) gl.uniform1i(info.uEmissiveMap, 4);

  // Constant defaults for optional vertex attributes not bound by terrain VBOs
  if (info.aVertexAO !== -1 && info.aVertexAO !== undefined) {
    gl.disableVertexAttribArray(info.aVertexAO);
    gl.vertexAttrib1f(info.aVertexAO, 1.0);
  }
  if (info.aVertexEmissive !== -1 && info.aVertexEmissive !== undefined) {
    gl.disableVertexAttribArray(info.aVertexEmissive);
    gl.vertexAttrib1f(info.aVertexEmissive, 0.0);
  }

  // Matrices & base shader state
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
    } else if (cameraPos) {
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
  if (info.uWindTime) gl.uniform1f(info.uWindTime, (performance.now ? performance.now() : 0) * 0.001);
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

  // Shadows
  if (state.shadowManager && state.shadowManager.passRenderedThisFrame) {
    state.shadowManager.bindForMainPass(info);
    if (info.uReceiveShadow) gl.uniform1f(info.uReceiveShadow, 1.0);
  } else {
    if (info.uShadowsEnabled) gl.uniform1f(info.uShadowsEnabled, 0.0);
    if (info.uReceiveShadow) gl.uniform1f(info.uReceiveShadow, 0.0);
  }

  // Atmosphere, hemisphere ambient, rim light, and fog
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
      : Array.isArray(resolvedAtmo.skyColor)
        ? resolvedAtmo.skyColor
        : [0.68, 0.74, 0.86]
    : [0.84, 0.86, 0.9];
  const groundC = lightsEnabled
    ? Array.isArray(resolvedAtmo.groundAmbient)
      ? resolvedAtmo.groundAmbient
      : Array.isArray(resolvedAtmo.groundColor)
        ? resolvedAtmo.groundColor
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
  const fc = Array.isArray(resolvedAtmo.fogColor)
    ? resolvedAtmo.fogColor
    : Array.isArray(resolvedAtmo.fog?.color)
      ? resolvedAtmo.fog.color
      : [0.08, 0.06, 0.14];
  const fogNear =
    typeof resolvedAtmo.fogNear === 'number'
      ? resolvedAtmo.fogNear
      : Math.max(4.0, 24.0 / (1.0 + Math.max(0, fogDensity)));
  const fogFar =
    typeof resolvedAtmo.fogFar === 'number'
      ? resolvedAtmo.fogFar
      : Math.max(fogNear + 12.0, 95.0 / (1.0 + Math.max(0, fogDensity) * 0.8));
  const fogHeightFalloff =
    typeof resolvedAtmo.fogHeightFalloff === 'number' ? resolvedAtmo.fogHeightFalloff : 0.0;

  if (info.uFogEnabled) gl.uniform1f(info.uFogEnabled, fogOn ? 1.0 : 0.0);
  if (info.uFogColor) gl.uniform3f(info.uFogColor, fc[0] ?? 0.08, fc[1] ?? 0.06, fc[2] ?? 0.14);
  if (info.uFogNear) gl.uniform1f(info.uFogNear, fogNear);
  if (info.uFogFar) gl.uniform1f(info.uFogFar, fogFar);
  if (info.uFogHeightFalloff) gl.uniform1f(info.uFogHeightFalloff, fogHeightFalloff);

  // Lights via canonical LightManager normalization
  const activeLights = lightsEnabled && Array.isArray(lights) ? lights : [];
  const lightCount = Math.min(activeLights.length, MAX_VIEWPORT_LIGHTS);
  if (info.uLightCount) gl.uniform1i(info.uLightCount, lightCount);

  for (let i = 0; i < lightCount; i++) {
    const nl = normalizeZoneLight(activeLights[i]);
    const loc = info.uLights[i];
    const pos = Array.isArray(nl.pos) ? nl.pos : Array.isArray(nl.direction) ? nl.direction : [0, 0, 0];
    const dir = Array.isArray(nl.direction) ? nl.direction : [0, 0, -1];
    const atten = normalizeAttenuation(nl.attenuation);
    const scatter = Array.isArray(nl.scatteringCoefficients) ? nl.scatteringCoefficients : [0.06, 0.05, 0.04];
    const density = typeof nl.density === 'number' ? nl.density : 0.8;

    if (loc.enabled) gl.uniform1f(loc.enabled, nl.enabled !== false ? 1.0 : 0.0);
    if (loc.position) gl.uniform3f(loc.position, pos[0] ?? 0, pos[1] ?? 0, pos[2] ?? 0);
    if (loc.color) {
      gl.uniform3f(loc.color, nl.color[0] ?? 1, nl.color[1] ?? 1, nl.color[2] ?? 1);
    }
    if (loc.attenuation)
      gl.uniform3f(loc.attenuation, atten[0] ?? 1.0, atten[1] ?? 0.25, atten[2] ?? 0.12);
    if (loc.direction) gl.uniform3f(loc.direction, dir[0] ?? 0, dir[1] ?? 0, dir[2] ?? -1);
    if (loc.scatteringCoefficients) {
      gl.uniform3f(
        loc.scatteringCoefficients,
        scatter[0] ?? 0.06,
        scatter[1] ?? 0.05,
        scatter[2] ?? 0.04
      );
    }
    if (loc.density) gl.uniform1f(loc.density, density);
    if (loc.lightType) gl.uniform1f(loc.lightType, lightTypeToCode(nl.type));
    if (loc.coneCos) {
      const clampedDeg = Math.max(1, Math.min(89, Number(nl.angle) || 45));
      gl.uniform1f(loc.coneCos, Math.cos((clampedDeg * Math.PI) / 180));
    }
  }
  const prevLightCount = state.lastLightCount ?? MAX_VIEWPORT_LIGHTS;
  for (let i = lightCount; i < prevLightCount; i++) {
    const loc = info.uLights[i];
    if (loc?.enabled) gl.uniform1f(loc.enabled, 0.0);
  }
  state.lastLightCount = lightCount;

  // Bind texture
  if (hasTexture) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.texture);
    if (info.uSampler) gl.uniform1i(info.uSampler, 0);
  }

  // Draw terrain
  if (info.uShowGrid) gl.uniform1f(info.uShowGrid, showGridFlag ? 1.0 : 0.0);
  if (info.uHeightHeatmap) gl.uniform1f(info.uHeightHeatmap, false ? 1.0 : 0.0);

  if (state.staticMesh && state.staticMesh.vertexCount > 0 && state.staticMesh.buffers) {
    // Draw terrain triangles
    gl.drawArrays(gl.TRIANGLES, 0, state.staticMesh.vertexCount);
  }

  // Draw editor/debug overlays via shared DebugOverlayRenderer
  renderEditorOverlays(
    state,
    gl,
    info,
    scene,
    (obj, mesh, isSel, isHov) => {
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
      );
    },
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

  // 4. Post-Processing Composite Pass
  if (postActive) {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    state.effectManager.endScene(nowMs);
  }
}

/**
 * Get/parse the canonical program info attribute/uniform locations.
 * Identical implementation to UnifiedViewportRenderer.getCanonicalProgramInfo.
 * @param {Record<string, any>} state
 * @param {WebGL2RenderingContext} gl
 * @param {WebGLProgram} program
 * @returns {Record<string, any>}
 */
function getCanonicalProgramInfo(state, gl, program) {
  if (state.programInfo && state.programInfo.program === program) {
    return state.programInfo;
  }
  const uLights = [];
  for (let i = 0; i < MAX_VIEWPORT_LIGHTS; i++) {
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