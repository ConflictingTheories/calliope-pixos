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

import vs from '../../shaders/vs.js';
import fs from '../../shaders/fs.js';
import shadowVs from '../../shaders/shadow/vs.js';
import shadowFs from '../../shaders/shadow/fs.js';
import shadowInit from '../../shaders/shadow/init.js';
import { linkGlProgram } from './ShaderManager.js';
import { SKYBOX_PRESETS } from './SkyboxManager.js';
import { normalizeZoneLight, normalizeAttenuation, lightTypeToCode } from './LightManager.js';
import {
  supportsWebGL2Ubo,
  createLightUboState,
  uploadLightsToUbo,
  disposeLightUboState,
} from './lightUbo.js';
import { createFrameUboState, uploadFrameToUbo, disposeFrameUboState } from './frameUbo.js';
import EffectManager from './EffectManager.js';
import ShadowManager from './ShadowManager.js';
import { resolveAtmosphereConfig } from '../scene/atmospherePresets.js';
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
} from '../debug/DebugOverlayRenderer.js';
import { debugError } from '../../utils/debugLogger.js';

export { IDENTITY_4, IDENTITY_3 };
export const MAX_VIEWPORT_LIGHTS = 32;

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
 * Create a WebGL texture from an HTMLImageElement / ImageBitmap.
 * Defaults to crisp pixel-art NEAREST filtering; callers can override filters or flipY.
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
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
 * Create an isolated viewport rendering state container.
 * @returns {Record<string, any>}
 */
export function createViewportState() {
  return {
    gl: null,
    program: null,
    programInfo: null,
    lightUbo: null,
    frameUbo: null,
    glsl300: false,
    texture: null,
    atlasSize: null,
    effectManager: null,
    effectAdapter: null,
    lastPostRef: undefined,
    lastPostSig: null,
    shadowManager: null,
    shadowAdapter: null,
    shadowProgram: null,
    shadowCacheKey: null,
    scratch: {
      positions: new Float32Array(3 * 6 * 6),
      normals: new Float32Array(3 * 6 * 6),
      uvs: new Float32Array(2 * 6 * 6),
      ao: new Float32Array(6 * 6).fill(1.0),
      emissive: new Float32Array(6 * 6),
      surface: new Float32Array(2 * 6 * 6),
      buffers: null,
      gl: null,
      vertexCount: 0,
    },
    staticMesh: {
      key: null,
      gl: null,
      vao: null,
      buffers: null,
      vertexCount: 0,
      missingCells: [],
      deps: null,
      wireframeBuffer: null,
      wireframeVertexCount: 0,
      wireframeDeps: null,
      positionsCopy: null,
    },
    modelBuffers: new Map(),
    modelTextures: new Map(),
    lastLightCount: MAX_VIEWPORT_LIGHTS,
  };
}

/**
 * Dispose all GPU resources owned by a viewport state container.
 * @param {Record<string, any>} state
 */
export function disposeViewportState(state) {
  if (!state) return;
  if (state.effectManager) {
    try {
      state.effectManager.dispose?.();
    } catch {
      // ignore teardown errors on lost contexts
    }
    state.effectManager = null;
    state.effectAdapter = null;
    state.lastPostSig = null;
  }
  if (state.shadowManager) {
    try {
      state.shadowManager.dispose?.();
    } catch {
      // ignore teardown errors on lost contexts
    }
    state.shadowManager = null;
    state.shadowAdapter = null;
  }
  const gl = state.gl;
  if (gl) {
    if (state.shadowProgram) {
      gl.deleteProgram?.(state.shadowProgram);
      state.shadowProgram = null;
    }
    if (state.lightUbo) {
      disposeLightUboState(gl, state.lightUbo);
      state.lightUbo = null;
    }
    if (state.frameUbo) {
      disposeFrameUboState(gl, state.frameUbo);
      state.frameUbo = null;
    }
    if (state.program) {
      gl.deleteProgram(state.program);
      state.program = null;
    }
    if (state.texture) {
      gl.deleteTexture(state.texture);
      state.texture = null;
    }
    if (state.scratch?.buffers) {
      const b = state.scratch.buffers;
      if (b.position) gl.deleteBuffer(b.position);
      if (b.normal) gl.deleteBuffer(b.normal);
      if (b.uv) gl.deleteBuffer(b.uv);
      state.scratch.buffers = null;
    }
    if (state.staticMesh?.vao) {
      gl.deleteVertexArray?.(state.staticMesh.vao);
      state.staticMesh.vao = null;
    }
    if (state.staticMesh?.buffers) {
      const sb = state.staticMesh.buffers;
      if (sb.position) gl.deleteBuffer(sb.position);
      if (sb.normal) gl.deleteBuffer(sb.normal);
      if (sb.uv) gl.deleteBuffer(sb.uv);
      if (sb.ao) gl.deleteBuffer(sb.ao);
      if (sb.emissive) gl.deleteBuffer(sb.emissive);
      if (sb.surface) gl.deleteBuffer(sb.surface);
      state.staticMesh.buffers = null;
    }
    if (state.staticMesh?.wireframeBuffer) {
      gl.deleteBuffer(state.staticMesh.wireframeBuffer);
      state.staticMesh.wireframeBuffer = null;
      state.staticMesh.wireframeVertexCount = 0;
      state.staticMesh.wireframeDeps = null;
    }
    if (state.modelBuffers) {
      for (const mb of state.modelBuffers.values()) {
        if (mb.position) gl.deleteBuffer(mb.position);
        if (mb.normal) gl.deleteBuffer(mb.normal);
        if (mb.uv) gl.deleteBuffer(mb.uv);
        if (mb.wireframe) gl.deleteBuffer(mb.wireframe);
      }
      state.modelBuffers.clear();
    }
    if (state.modelTextures) {
      for (const mt of state.modelTextures.values()) {
        if (mt?.texture) gl.deleteTexture(mt.texture);
      }
      state.modelTextures.clear();
    }
    if (typeof gl.isContextLost !== 'function' || !gl.isContextLost()) {
      try {
        gl.getExtension?.('WEBGL_lose_context')?.loseContext?.();
      } catch {
        // Best-effort GPU context release on viewport teardown
      }
    }
  }
  state.gl = null;
  state.programInfo = null;
}

/**
 * Load a tileset atlas image URL/data-URI into the viewport state.
 * @param {Record<string, any>} state
 * @param {string|null} textureAtlas
 * @param {Function} [onAtlasLoaded]
 * @returns {Function} Cancel callback.
 */
export function loadViewportAtlasTexture(state, textureAtlas, onAtlasLoaded) {
  if (!textureAtlas) return () => {};
  let cancelled = false;
  const img = new Image();
  img.onload = () => {
    if (cancelled) return;
    state.atlasSize = [img.naturalWidth || img.width, img.naturalHeight || img.height];
    state.staticMesh.deps = null;
    if (state.gl) {
      if (state.texture) state.gl.deleteTexture(state.texture);
      state.texture = createViewportTextureFromImage(state.gl, img);
    }
    onAtlasLoaded?.(img);
  };
  img.onerror = () => {
    if (!cancelled) onAtlasLoaded?.(null);
  };
  img.src = textureAtlas;
  return () => {
    cancelled = true;
  };
}

/**
 * Lazily initializes the canonical core-js EffectManager & ShadowManager for a
 * real WebGL viewport context (skipped on minimal mock GL contexts).
 * @param {Record<string, any>} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 */
function ensureSubsystems(state, gl) {
  const canFbo =
    Boolean(gl) &&
    Boolean(gl.canvas) &&
    typeof gl.createFramebuffer === 'function' &&
    typeof gl.checkFramebufferStatus === 'function' &&
    typeof gl.framebufferTexture2D === 'function' &&
    typeof gl.createRenderbuffer === 'function';
  if (!canFbo) return;

  if (!state.effectManager) {
    try {
      const adapter = {
        engine: { gl },
        camera: { zNear: 0.1, zFar: 1000.0 },
      };
      const em = new EffectManager(adapter);
      em.init();
      state.effectAdapter = adapter;
      state.effectManager = em;
      state.lastPostSig = null;
    } catch {
      state.effectManager = null;
      state.effectAdapter = null;
    }
  }

  if (!state.shadowManager && typeof gl.DEPTH_COMPONENT24 === 'number') {
    try {
      const zoneStub = { size: [16, 16], bounds: [0, 0] };
      const shadowAdapter = {
        engine: { gl, spritz: { world: { currentZone: zoneStub } } },
        atmosphere: {},
        uModelMat: IDENTITY_4,
        scale: { toArray: () => [1, 1, 1] },
        effectPrograms: {},
        isShadowPass: false,
        resetVertexAttribArrays: () => {
          for (let i = 0; i < 8; i++) gl.disableVertexAttribArray?.(i);
        },
        shadowManager: null,
      };
      const shadowProg = linkGlProgram(gl, shadowVs(), shadowFs(), {
        label: 'unified-viewport-shadow',
        bindAttribs: [
          [0, 'aVertexPosition'],
          [1, 'aTextureCoord'],
        ],
      });
      shadowInit.call(shadowAdapter, shadowProg);
      shadowAdapter.effectPrograms.shadow = shadowProg;
      const sm = new ShadowManager(shadowAdapter);
      shadowAdapter.shadowManager = sm;
      sm.init();
      if (sm.supported) {
        state.shadowProgram = shadowProg;
        state.shadowAdapter = shadowAdapter;
        state.shadowManager = sm;
      } else {
        gl.deleteProgram?.(shadowProg);
        sm.dispose();
      }
    } catch {
      state.shadowManager = null;
      state.shadowAdapter = null;
      state.shadowProgram = null;
    }
  }
}

/**
 * Compile and link core-js's canonical `vs.js`/`fs.js` shader program on the
 * viewport's WebGL context and optionally load the tileset atlas.
 * @param {Record<string, any>} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {string|null} [textureAtlas=null]
 * @param {Function} [onAtlasLoaded]
 * @returns {WebGLProgram|null}
 */
export function initViewportProgram(state, gl, textureAtlas = null, onAtlasLoaded = null) {
  const prevGl = state.gl;
  if (prevGl && prevGl !== gl) {
    state.effectManager?.dispose?.();
    state.effectManager = null;
    state.effectAdapter = null;
    state.lastPostSig = null;
    state.shadowManager?.dispose?.();
    state.shadowManager = null;
    state.shadowAdapter = null;
    state.shadowProgram = null;
    if (state.scratch?.buffers) state.scratch.buffers = null;
    if (state.staticMesh?.buffers) state.staticMesh.buffers = null;
    if (state.staticMesh) {
      state.staticMesh.vao = null;
      state.staticMesh.wireframeBuffer = null;
      state.staticMesh.wireframeVertexCount = 0;
      state.staticMesh.wireframeDeps = null;
    }
    state.modelBuffers?.clear?.();
    state.modelTextures?.clear?.();
    state.lightUbo = null;
    state.frameUbo = null;
    state.glsl300 = false;
    state.texture = null;
    state.program = null;
    state.programInfo = null;
  }
  state.gl = gl;
  state.staticMesh.deps = null;
  state.lastLightCount = MAX_VIEWPORT_LIGHTS;

  if (state.lightUbo) {
    disposeLightUboState(gl, state.lightUbo);
    state.lightUbo = null;
  }
  if (state.frameUbo) {
    disposeFrameUboState(gl, state.frameUbo);
    state.frameUbo = null;
  }
  if (state.program) {
    gl.deleteProgram(state.program);
    state.program = null;
  }

  const useGlsl300 = supportsWebGL2Ubo(gl);
  let program = null;
  try {
    program = linkGlProgram(gl, vs({ glsl300: useGlsl300 }), fs({ glsl300: useGlsl300 }), {
      label: 'unified-viewport-main',
      bindAttribs: [
        [0, 'aVertexPosition'],
        [1, 'aTextureCoord'],
        [2, 'aVertexNormal'],
      ],
    });
    state.glsl300 = useGlsl300;
  } catch (err) {
    if (useGlsl300) {
      try {
        program = linkGlProgram(gl, vs({ glsl300: false }), fs({ glsl300: false }), {
          label: 'unified-viewport-main-fallback',
          bindAttribs: [
            [0, 'aVertexPosition'],
            [1, 'aTextureCoord'],
            [2, 'aVertexNormal'],
          ],
        });
        state.glsl300 = false;
      } catch (fallbackErr) {
        debugError(
          'UnifiedViewportRenderer',
          'UnifiedViewportRenderer shader link failed:',
          fallbackErr
        );
        return null;
      }
    } else {
      debugError('UnifiedViewportRenderer', 'UnifiedViewportRenderer shader link failed:', err);
      return null;
    }
  }

  state.program = program;
  state.programInfo = null;
  state.lightUbo = state.glsl300 ? createLightUboState(gl, program) : null;
  state.frameUbo = state.glsl300 ? createFrameUboState(gl, program) : null;

  ensureSubsystems(state, gl);

  if (textureAtlas && !state.texture) {
    const img = new Image();
    img.onload = () => {
      if (state.gl !== gl) return;
      if (state.texture) gl.deleteTexture(state.texture);
      state.texture = createViewportTextureFromImage(gl, img);
      state.atlasSize = [img.naturalWidth || img.width, img.naturalHeight || img.height];
      state.staticMesh.deps = null;
      onAtlasLoaded?.(img);
    };
    img.src = textureAtlas;
  }

  return program;
}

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

  // Matrices & base shader state
  if (info.uProjectionMatrix) gl.uniformMatrix4fv(info.uProjectionMatrix, false, projectionMatrix);
  if (info.uViewMatrix) gl.uniformMatrix4fv(info.uViewMatrix, false, viewMatrix);
  if (info.uModelMatrix) gl.uniformMatrix4fv(info.uModelMatrix, false, IDENTITY_4);
  if (info.uNormalMatrix) gl.uniformMatrix3fv?.(info.uNormalMatrix, false, IDENTITY_3);
  if (info.scale) gl.uniform3f(info.scale, 1.0, 1.0, 1.0);
  // Match Console ShaderManager.js:315 (uploads camera focus target so Blinn-Phong
  // specular never produces artificial mirror glare on flat ground tiles and fog
  // distance radiates naturally from the viewed map center rather than zoom distance).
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
  if (info.uBounceStrength) gl.uniform1f(info.uBounceStrength, resolvedAtmo.bounceStrength ?? 0.18);
  if (info.uDepthBias) gl.uniform1f(info.uDepthBias, 0.0);
  if (info.uUsePbr) gl.uniform1f(info.uUsePbr, 0.0);
  if (info.uMetallic) gl.uniform1f(info.uMetallic, 0.0);
  if (info.uRoughness) gl.uniform1f(info.uRoughness, 0.55);
  if (info.uWetness) gl.uniform1f(info.uWetness, 0.0);
  if (info.uWindTime) gl.uniform1f(info.uWindTime, (performance.now?.() || 0) * 0.001);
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

  if (state.frameUbo) {
    const camPosArr =
      _camera && Number.isFinite(_camera.centerX) && Number.isFinite(_camera.centerY)
        ? [
            _camera.centerX,
            _camera.centerY,
            (Number.isFinite(_camera.centerZ) ? _camera.centerZ : 0) - 1,
          ]
        : cameraPos || [0, 0, 0];
    const nowSec = (performance.now?.() || 0) * 0.001;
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
      hdrOutput: Boolean(postActive && state.effectManager?.isHdrActive?.()),
    });
  } else {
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

  // 4. Post-Processing Composite Pass (HDR ToneMap, Dual-Kawase Bloom, SSAO, DoF, FXAA, etc.)
  if (postActive) {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    state.effectManager.endScene(nowMs);
  }
}
