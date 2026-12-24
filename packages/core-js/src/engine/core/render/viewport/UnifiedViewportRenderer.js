/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * UnifiedViewportRenderer — Single canonical viewport renderer hosted in
 * `packages/core-js` and consumed by the Studio Editor so editor and runtime
 * share the exact same `vs.js`/`fs.js` shader program, `resolveAtmosphereConfig`,
 * `LightManager` light normalization, `ShadowManager` directional depth shadows,
 * `EffectManager` HDR/MSAA/Dual-Kawase/SSAO/DoF post-processing, and
 * `DebugOverlayRenderer` gizmos.
 */

import {
  createViewportTextureFromImage,
  createViewportState,
  disposeViewportState,
  loadViewportAtlasTexture,
  initViewportProgram,
  MAX_VIEWPORT_LIGHTS,
} from './viewportStateLifecycle.js';
import { SKYBOX_PRESETS, applyZoneSkybox } from '../lighting/SkyboxManager.js';
import { multiply, invert } from '../../../utils/math/matrix4.js';
import {
  normalizeZoneLight,
  normalizeAttenuation,
  lightTypeToCode,
} from '../lighting/LightManager.js';
import { uploadLightsToUbo } from '../lighting/lightUbo.js';
import { uploadFrameToUbo } from '../lighting/frameUbo.js';
import { resolveAtmosphereConfig } from '../../scene/atmospherePresets.js';
import {
  IDENTITY_4,
  IDENTITY_3,
  buildTriangleWireframePositions,
  renderSpritePreviewBillboard,
  renderModelPreviewMesh,
  renderViewportParticles3D,
} from './viewportModels.js';
import { syncViewportPostEffects, runViewportShadowPass } from './viewportShadowAndPost.js';
import {
  buildViewportCameraMatrices,
  projectWorldToScreenPercent,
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
} from '../../debug/DebugOverlayRenderer.js';

export {
  IDENTITY_4,
  IDENTITY_3,
  createViewportTextureFromImage,
  createViewportState,
  disposeViewportState,
  loadViewportAtlasTexture,
  initViewportProgram,
  MAX_VIEWPORT_LIGHTS,
};

export {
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
};

/**
 * Cache all attribute & uniform locations of the canonical `vs.js`/`fs.js` program.
 * @param {Record<string, any>} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {WebGLProgram} program
 * @returns {Record<string, any>}
 */
export function getCanonicalProgramInfo(state, gl, program) {
  if (state.programInfo && state.programInfo.program === program) {
    return state.programInfo;
  }
  const uLights = [];
  // Skip 288 uniform location lookups when GLSL 300 LightsBlock UBO is active
  if (!state.lightUbo) {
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
  }

  const info = {
    program,
    aVertexPosition: gl.getAttribLocation(program, 'aVertexPosition'),
    aVertexNormal: gl.getAttribLocation(program, 'aVertexNormal'),
    aTextureCoord: gl.getAttribLocation(program, 'aTextureCoord'),
    aVertexAO: gl.getAttribLocation(program, 'aVertexAO'),
    aVertexEmissive: gl.getAttribLocation(program, 'aVertexEmissive'),
    aVertexSurface: gl.getAttribLocation(program, 'aVertexSurface'),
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

function ensureStaticBuffers(state, gl) {
  const sm = state.staticMesh;
  if (sm.buffers && sm.gl === gl) return sm.buffers;
  sm.gl = gl;
  sm.buffers = {
    position: gl.createBuffer(),
    normal: gl.createBuffer(),
    uv: gl.createBuffer(),
    ao: gl.createBuffer(),
    emissive: gl.createBuffer(),
    surface: gl.createBuffer(),
  };
  return sm.buffers;
}

function bindStaticBufferSet(gl, info, buffers) {
  if (info.aVertexPosition !== -1) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.position);
    gl.enableVertexAttribArray(info.aVertexPosition);
    gl.vertexAttribPointer(info.aVertexPosition, 3, gl.FLOAT, false, 0, 0);
  }
  if (info.aVertexNormal !== -1) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.normal);
    gl.enableVertexAttribArray(info.aVertexNormal);
    gl.vertexAttribPointer(info.aVertexNormal, 3, gl.FLOAT, false, 0, 0);
  }
  if (info.aTextureCoord !== -1) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.uv);
    gl.enableVertexAttribArray(info.aTextureCoord);
    gl.vertexAttribPointer(info.aTextureCoord, 2, gl.FLOAT, false, 0, 0);
  }
  if (buffers.ao && info.aVertexAO !== -1 && info.aVertexAO !== undefined) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.ao);
    gl.enableVertexAttribArray(info.aVertexAO);
    gl.vertexAttribPointer(info.aVertexAO, 1, gl.FLOAT, false, 0, 0);
  }
  if (buffers.emissive && info.aVertexEmissive !== -1 && info.aVertexEmissive !== undefined) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.emissive);
    gl.enableVertexAttribArray(info.aVertexEmissive);
    gl.vertexAttribPointer(info.aVertexEmissive, 1, gl.FLOAT, false, 0, 0);
  }
  if (buffers.surface && info.aVertexSurface !== -1 && info.aVertexSurface !== undefined) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.surface);
    gl.enableVertexAttribArray(info.aVertexSurface);
    gl.vertexAttribPointer(info.aVertexSurface, 2, gl.FLOAT, false, 0, 0);
  }
}

/**
 * Render a full map/zone viewport frame using core-js's canonical `vs.js`/`fs.js`
 * shader pipeline, `resolveAtmosphereConfig`, `LightManager`, `ShadowManager`,
 * `EffectManager`, and `DebugOverlayRenderer`.
 * @param {Record<string, any>} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {Float32Array|number[]} projectionMatrix
 * @param {Float32Array|number[]} viewMatrix
 * @param {Record<string, any>} _camera
 * @param {boolean} showGridFlag
 * @param {number[]|null} cameraPos
 * @param {Record<string, any>} scene
 * @param {{ evaluateAnimation?: Function, frameTimeSec?: number }} [options]
 */
export function renderViewportFrame(
  state,
  gl,
  projectionMatrix,
  viewMatrix,
  _camera,
  showGridFlag,
  cameraPos,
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
    modelMeshCache = null,
    lights = [],
    lightsEnabled = true,
    shadowsEnabled = true,
    texturesEnabled = true,
    atmosphereEnabled = true,
    wireframeEnabled = false,
    showTiles = true,
    heightHeatmap = false,
    atmosphere = null,
    postProcessing = null,
    viewMode = '3D',
  } = scene;

  if (!state.program || !cells.length) return;

  // Rebuild static terrain VBOs up front so both shadow pass and main pass share them
  const sm = state.staticMesh;
  const atlasW = state.atlasSize?.[0] || 0;
  const atlasH = state.atlasSize?.[1] || 0;
  const deps = sm.deps;
  const needsRebuild =
    !deps ||
    sm.gl !== gl ||
    deps.cells !== cells ||
    deps.heights !== heights ||
    deps.attributes !== attributes ||
    deps.tiles !== tiles ||
    deps.geometry !== geometry ||
    deps.tileset !== tileset ||
    deps.atlasW !== atlasW ||
    deps.atlasH !== atlasH;

  if (needsRebuild) {
    const built = buildStaticTerrainMesh(state, scene);
    sm.vertexCount = built.vertexCount;
    sm.missingCells = built.missingCells;
    sm.deps = { cells, heights, attributes, tiles, geometry, tileset, atlasW, atlasH };
    const sBufs = ensureStaticBuffers(state, gl);
    sm.wireframeDeps = null;
    if (built.vertexCount > 0) {
      const scratch = state.scratch;
      const posSlice = scratch.positions.subarray(0, built.vertexCount * 3);
      sm.positionsCopy = new Float32Array(posSlice);
      gl.bindBuffer(gl.ARRAY_BUFFER, sBufs.position);
      gl.bufferData(gl.ARRAY_BUFFER, posSlice, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, sBufs.normal);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        scratch.normals.subarray(0, built.vertexCount * 3),
        gl.STATIC_DRAW
      );
      gl.bindBuffer(gl.ARRAY_BUFFER, sBufs.uv);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        scratch.uvs.subarray(0, built.vertexCount * 2),
        gl.STATIC_DRAW
      );
      if (sBufs.ao && scratch.ao) {
        gl.bindBuffer(gl.ARRAY_BUFFER, sBufs.ao);
        gl.bufferData(gl.ARRAY_BUFFER, scratch.ao.subarray(0, built.vertexCount), gl.STATIC_DRAW);
      }
      if (sBufs.emissive && scratch.emissive) {
        gl.bindBuffer(gl.ARRAY_BUFFER, sBufs.emissive);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          scratch.emissive.subarray(0, built.vertexCount),
          gl.STATIC_DRAW
        );
      }
      if (sBufs.surface && scratch.surface) {
        gl.bindBuffer(gl.ARRAY_BUFFER, sBufs.surface);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          scratch.surface.subarray(0, built.vertexCount * 2),
          gl.STATIC_DRAW
        );
      }
      if (typeof gl.createVertexArray === 'function' && typeof gl.bindVertexArray === 'function') {
        if (!sm.vao) sm.vao = gl.createVertexArray();
        const vaoInfo = getCanonicalProgramInfo(state, gl, state.program);
        gl.bindVertexArray(sm.vao);
        bindStaticBufferSet(gl, vaoInfo, sBufs);
        gl.bindVertexArray(null);
      }
    } else {
      sm.positionsCopy = null;
    }
  }

  // Resolve atmosphere identically to ZoneRenderer.applyAtmosphere()
  const resolvedAtmo = resolveAtmosphereConfig(atmosphereEnabled ? atmosphere : null);
  const hasTexture = Boolean(state.texture) && texturesEnabled !== false;

  // 1. Directional Shadow Depth Pass (identical to runtime ShadowManager, gated by shadowsEnabled)
  if (viewMode !== '2D' && shadowsEnabled !== false && !wireframeEnabled) {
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
      Number.isFinite(options.frameTimeSec) ? options.frameTimeSec : null
    );
  } else if (state.shadowManager) {
    state.shadowManager.passRenderedThisFrame = false;
  }

  // 2. Post-Processing FBO Begin (identical to runtime EffectManager, gated by atmosphereEnabled)
  const postActive =
    atmosphereEnabled !== false && !wireframeEnabled
      ? syncViewportPostEffects(state, gl, resolvedAtmo, postProcessing)
      : false;
  if (postActive) {
    state.effectManager.beginScene();
  }

  // 3. Main Canonical Shader Pass
  gl.enable?.(gl.DEPTH_TEST);
  gl.enable?.(gl.BLEND);
  gl.blendFunc?.(gl.SRC_ALPHA ?? 770, gl.ONE_MINUS_SRC_ALPHA ?? 771);
  if (gl.canvas?.width && gl.canvas?.height) {
    gl.viewport?.(0, 0, gl.canvas.width, gl.canvas.height);
  }
  const program = state.program;
  gl.useProgram(program);
  const info = getCanonicalProgramInfo(state, gl, program);

  // Bind distinct texture units so samplers never alias unit 0
  if (info.uSampler) gl.uniform1i(info.uSampler, 0);
  if (info.uDiffuseMap) gl.uniform1i(info.uDiffuseMap, 0);
  if (info.uTileOverlayMap) gl.uniform1i(info.uTileOverlayMap, 1);
  if (info.uShadowMap) gl.uniform1i(info.uShadowMap, 2);
  if (info.uNormalMap) gl.uniform1i(info.uNormalMap, 3);
  if (info.uEmissiveMap) gl.uniform1i(info.uEmissiveMap, 4);

  // Constant defaults for optional vertex attributes not bound by terrain VBOs
  if (info.aVertexAO !== -1 && info.aVertexAO !== undefined) {
    gl.disableVertexAttribArray?.(info.aVertexAO);
    gl.vertexAttrib1f?.(info.aVertexAO, 1.0);
  }
  if (info.aVertexEmissive !== -1 && info.aVertexEmissive !== undefined) {
    gl.disableVertexAttribArray?.(info.aVertexEmissive);
    gl.vertexAttrib1f?.(info.aVertexEmissive, 0.0);
  }
  if (info.aVertexSurface !== -1 && info.aVertexSurface !== undefined) {
    gl.disableVertexAttribArray?.(info.aVertexSurface);
    gl.vertexAttrib2f?.(info.aVertexSurface, 0.0, 0.0);
  }

  // Matrices & base shader state (per-object uniforms always set; frame-level
  // uniforms are uploaded once via FrameBlock UBO when active, skipping redundant gl.uniform* calls)
  if (info.uModelMatrix) gl.uniformMatrix4fv(info.uModelMatrix, false, IDENTITY_4);
  if (info.uNormalMatrix) gl.uniformMatrix3fv?.(info.uNormalMatrix, false, IDENTITY_3);
  if (info.scale) gl.uniform3f(info.scale, 1.0, 1.0, 1.0);
  if (info.runTransition) gl.uniform1f(info.runTransition, 0.0);
  if (info.isSelected) gl.uniform1f(info.isSelected, 0.0);
  if (info.useDiffuse) gl.uniform1f(info.useDiffuse, 0.0);
  if (info.colorMultiplier) gl.uniform4f?.(info.colorMultiplier, 1.0, 1.0, 1.0, 1.0);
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
  if (info.uDepthBias) gl.uniform1f(info.uDepthBias, 0.0);
  if (info.uUsePbr) gl.uniform1f(info.uUsePbr, 0.0);
  if (info.uMetallic) gl.uniform1f(info.uMetallic, 0.0);
  if (info.uRoughness) gl.uniform1f(info.uRoughness, 0.55);
  if (info.uWetness) gl.uniform1f(info.uWetness, 0.0);
  if (info.uSwayWeight) gl.uniform1f(info.uSwayWeight, 0.0);

  // Bind directional shadow map uniforms (or disable)
  if (state.shadowManager && state.shadowManager.passRenderedThisFrame) {
    state.shadowManager.bindForMainPass(info);
    if (info.uReceiveShadow) gl.uniform1f(info.uReceiveShadow, 1.0);
  } else {
    if (info.uShadowsEnabled) gl.uniform1f(info.uShadowsEnabled, 0.0);
    if (info.uReceiveShadow) gl.uniform1f(info.uReceiveShadow, 0.0);
  }

  // Atmosphere, hemisphere ambient, rim light, and fog (exact parity with ZoneRenderer).
  // When the Studio Editor "Lights" toggle is off, switch to bright neutral fill lighting
  // so dark/night scenes remain clearly readable while authoring.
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
  if (info.uRimLightStrength) gl.uniform1f(info.uRimLightStrength, rimStrength);
  if (info.uRimLightColor)
    gl.uniform3f(info.uRimLightColor, rimC[0] ?? 0.85, rimC[1] ?? 0.9, rimC[2] ?? 1.0);

  const fogDensity = typeof resolvedAtmo.fogDensity === 'number' ? resolvedAtmo.fogDensity : 0;
  // Disable distance fog in 2D top-down ortho mode or when Atmosphere preview is toggled off
  const fogOn =
    viewMode !== '2D' &&
    atmosphereEnabled !== false &&
    !wireframeEnabled &&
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
  const nowSec = (performance.now?.() || 0) * 0.001;
  const hdrActive = Boolean(postActive && state.effectManager?.isHdrActive?.());
  const camPosArr =
    _camera && Number.isFinite(_camera.centerX) && Number.isFinite(_camera.centerY)
      ? [
          _camera.centerX,
          _camera.centerY,
          (Number.isFinite(_camera.centerZ) ? _camera.centerZ : 0) - 1,
        ]
      : cameraPos || [0, 0, 0];

  if (state.frameUbo) {
    uploadFrameToUbo(gl, state.frameUbo, {
      viewMatrix,
      projectionMatrix,
      cameraPosition: camPosArr,
      cameraNear: 0.1,
      cameraFar: 1000.0,
      sunDirection: sd,
      sunColor: sc,
      sunIntensity: sunInt,
      skyAmbient: skyC,
      groundAmbient: groundC,
      bounceStrength: resolvedAtmo.bounceStrength ?? 0.18,
      fogEnabled: fogOn,
      fogColor: fc,
      fogNear,
      fogFar,
      fogHeightFalloff,
      time: nowSec,
      windTime: nowSec,
      windDirection: resolvedAtmo.windDirection || [1.0, 0.35],
      windStrength: resolvedAtmo.windStrength ?? 0.0,
      hdrOutput: hdrActive,
    });
  } else {
    if (info.uProjectionMatrix)
      gl.uniformMatrix4fv(info.uProjectionMatrix, false, projectionMatrix);
    if (info.uViewMatrix) gl.uniformMatrix4fv(info.uViewMatrix, false, viewMatrix);
    if (info.uCameraPosition) {
      gl.uniform3f(info.uCameraPosition, camPosArr[0], camPosArr[1], camPosArr[2]);
    }
    if (info.uBounceStrength)
      gl.uniform1f(info.uBounceStrength, resolvedAtmo.bounceStrength ?? 0.18);
    if (info.uWindTime) gl.uniform1f(info.uWindTime, nowSec);
    if (info.uWindStrength) gl.uniform1f(info.uWindStrength, resolvedAtmo.windStrength ?? 0.0);
    if (info.uWindDirection && gl.uniform2f) {
      const wd = resolvedAtmo.windDirection || [1.0, 0.35];
      gl.uniform2f(info.uWindDirection, wd[0] ?? 1.0, wd[1] ?? 0.35);
    }
    if (info.uHdrOutput) gl.uniform1f(info.uHdrOutput, hdrActive ? 1.0 : 0.0);
    if (info.uCameraNear) gl.uniform1f(info.uCameraNear, 0.1);
    if (info.uCameraFar) gl.uniform1f(info.uCameraFar, 1000.0);
    if (info.uSunDirection)
      gl.uniform3f(info.uSunDirection, sd[0] ?? 0.45, sd[1] ?? -0.55, sd[2] ?? 0.72);
    if (info.uSunColor) gl.uniform3f(info.uSunColor, sc[0] ?? 1.0, sc[1] ?? 0.96, sc[2] ?? 0.88);
    if (info.uSunIntensity) gl.uniform1f(info.uSunIntensity, sunInt);
    if (info.uSkyAmbient)
      gl.uniform3f(info.uSkyAmbient, skyC[0] ?? 0.68, skyC[1] ?? 0.74, skyC[2] ?? 0.86);
    if (info.uGroundAmbient)
      gl.uniform3f(info.uGroundAmbient, groundC[0] ?? 0.36, groundC[1] ?? 0.34, groundC[2] ?? 0.42);
    if (info.uFogEnabled) gl.uniform1f(info.uFogEnabled, fogOn ? 1.0 : 0.0);
    if (info.uFogColor) gl.uniform3f(info.uFogColor, fc[0] ?? 0.08, fc[1] ?? 0.06, fc[2] ?? 0.14);
    if (info.uFogNear) gl.uniform1f(info.uFogNear, fogNear);
    if (info.uFogFar) gl.uniform1f(info.uFogFar, fogFar);
    if (info.uFogHeightFalloff) gl.uniform1f(info.uFogHeightFalloff, fogHeightFalloff);
  }

  // Lights via canonical LightManager normalization (WebGL2 UBO single-upload or GLSL 1.00 fallback).
  // Filter out `null` slots produced by index-preserving editor layer masking so hiding
  // lights never passes null into normalizeZoneLight / UBO packing.
  const activeLights =
    lightsEnabled && Array.isArray(lights) ? lights.filter(l => l && typeof l === 'object') : [];
  const lightCount = Math.min(activeLights.length, MAX_VIEWPORT_LIGHTS);
  if (state.lightUbo) {
    uploadLightsToUbo(
      gl,
      state.lightUbo,
      activeLights,
      normalizeZoneLight,
      normalizeAttenuation,
      lightTypeToCode
    );
  } else {
    if (info.uLightCount) gl.uniform1i(info.uLightCount, lightCount);

    for (let i = 0; i < lightCount; i++) {
      const nl = normalizeZoneLight(activeLights[i]);
      const loc = info.uLights[i];
      const pos = Array.isArray(nl.pos)
        ? nl.pos
        : Array.isArray(nl.direction)
          ? nl.direction
          : [0, 0, 0];
      const dir = Array.isArray(nl.direction) ? nl.direction : [0, 0, -1];
      const atten = normalizeAttenuation(nl.attenuation);
      const scatter = Array.isArray(nl.scatteringCoefficients)
        ? nl.scatteringCoefficients
        : [0.06, 0.05, 0.04];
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
  }
  state.lastLightCount = lightCount;

  if (hasTexture) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.texture);
    if (info.uSampler) gl.uniform1i(info.uSampler, 0);
  }

  // Draw terrain with debug grid & heatmap flags active
  if (info.uShowGrid) gl.uniform1f(info.uShowGrid, showGridFlag ? 1.0 : 0.0);
  if (info.uHeightHeatmap) gl.uniform1f(info.uHeightHeatmap, heightHeatmap ? 1.0 : 0.0);

  if (showTiles !== false && sm.vertexCount > 0 && sm.buffers) {
    if (wireframeEnabled && sm.positionsCopy) {
      if (sm.wireframeDeps !== sm.deps || !sm.wireframeBuffer) {
        if (!sm.wireframeBuffer) sm.wireframeBuffer = gl.createBuffer();
        const wirePos = buildTriangleWireframePositions(sm.positionsCopy, sm.vertexCount);
        gl.bindBuffer(gl.ARRAY_BUFFER, sm.wireframeBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, wirePos, gl.STATIC_DRAW);
        sm.wireframeVertexCount = wirePos.length / 3;
        sm.wireframeDeps = sm.deps;
      }
      if (info.aVertexPosition !== -1) {
        gl.bindBuffer(gl.ARRAY_BUFFER, sm.wireframeBuffer);
        gl.enableVertexAttribArray(info.aVertexPosition);
        gl.vertexAttribPointer(info.aVertexPosition, 3, gl.FLOAT, false, 0, 0);
      }
      if (info.aVertexNormal !== -1) {
        gl.disableVertexAttribArray?.(info.aVertexNormal);
        gl.vertexAttrib3f?.(info.aVertexNormal, 0, 0, 1);
      }
      if (info.aTextureCoord !== -1) {
        gl.disableVertexAttribArray?.(info.aTextureCoord);
        gl.vertexAttrib2f?.(info.aTextureCoord, 0, 0);
      }
      if (info.useSampler) gl.uniform1f(info.useSampler, 0.0);
      if (info.uUnlit) gl.uniform1f(info.uUnlit, 1.0);
      if (info.uDiffuse) gl.uniform3f(info.uDiffuse, 0.38, 0.82, 1.0);
      gl.drawArrays(gl.LINES, 0, sm.wireframeVertexCount);
      if (info.uUnlit) gl.uniform1f(info.uUnlit, 0.0);
    } else {
      if (sm.vao && typeof gl.bindVertexArray === 'function') {
        gl.bindVertexArray(sm.vao);
      } else {
        bindStaticBufferSet(gl, info, sm.buffers);
      }
      if (info.useSampler) gl.uniform1f(info.useSampler, hasTexture ? 1.0 : 0.0);
      if (info.uDiffuse) {
        if (hasTexture) gl.uniform3f(info.uDiffuse, 1.0, 1.0, 1.0);
        else gl.uniform3f(info.uDiffuse, 0.62, 0.62, 0.66);
      }
      gl.drawArrays(gl.TRIANGLES, 0, sm.vertexCount);
      if (sm.vao && typeof gl.bindVertexArray === 'function') {
        gl.bindVertexArray(null);
      }
    }
    // Reset terrain-only per-vertex AO, emissive & surface attributes before drawing 3D objects/overlays
    if (info.aVertexAO !== -1 && info.aVertexAO !== undefined) {
      gl.disableVertexAttribArray?.(info.aVertexAO);
      gl.vertexAttrib1f?.(info.aVertexAO, 1.0);
    }
    if (info.aVertexEmissive !== -1 && info.aVertexEmissive !== undefined) {
      gl.disableVertexAttribArray?.(info.aVertexEmissive);
      gl.vertexAttrib1f?.(info.aVertexEmissive, 0.0);
    }
    if (info.aVertexSurface !== -1 && info.aVertexSurface !== undefined) {
      gl.disableVertexAttribArray?.(info.aVertexSurface);
      gl.vertexAttrib2f?.(info.aVertexSurface, 0.0, 0.0);
    }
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

  // 3b. In-scene 3D particle VFX (rendered before post-processing so HDR bloom & DoF apply)
  if (Array.isArray(scene.particles3D) && scene.particles3D.length > 0 && !wireframeEnabled) {
    renderViewportParticles3D(state, gl, info, scene.particles3D, viewMatrix);
  }

  // 3c. Early-Z Skybox pass (1:1 parity with RenderManager + SkyboxManager)
  if (
    viewMode !== '2D' &&
    atmosphereEnabled !== false &&
    !wireframeEnabled &&
    state.skyboxManager?.initialized &&
    (scene.skybox || scene.skyboxShader)
  ) {
    const nextKey = JSON.stringify([
      scene.skyboxShader || null,
      scene.skybox || null,
      scene.skyboxParams || null,
    ]);
    if (state.skyboxKey !== nextKey) {
      state.skyboxKey = nextKey;
      applyZoneSkybox(state.skyboxManager, scene).catch(() => {});
    }
    const vm = viewMatrix;
    const viewRot = state._skyboxViewRot || (state._skyboxViewRot = new Float32Array(16));
    viewRot[0] = vm[0];
    viewRot[1] = vm[1];
    viewRot[2] = vm[2];
    viewRot[3] = 0;
    viewRot[4] = vm[4];
    viewRot[5] = vm[5];
    viewRot[6] = vm[6];
    viewRot[7] = 0;
    viewRot[8] = vm[8];
    viewRot[9] = vm[9];
    viewRot[10] = vm[10];
    viewRot[11] = 0;
    viewRot[12] = 0;
    viewRot[13] = 0;
    viewRot[14] = 0;
    viewRot[15] = 1;
    const vpScratch = state._skyboxVP || (state._skyboxVP = new Float32Array(16));
    multiply(vpScratch, projectionMatrix, viewRot);
    const vpInv = invert(vpScratch);
    const zUpToYUp =
      state._skyboxZUpToYUp ||
      (state._skyboxZUpToYUp = new Float32Array([1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1]));
    const finalScratch = state._skyboxFinal || (state._skyboxFinal = new Float32Array(16));
    multiply(finalScratch, zUpToYUp, vpInv);
    state.skyboxManager.renderSkybox(finalScratch);
  }

  // 4. Post-Processing Composite Pass (HDR ToneMap, Dual-Kawase Bloom, SSAO, DoF, FXAA, etc.)
  if (postActive) {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    state.effectManager.endScene(nowMs);
  }
}
