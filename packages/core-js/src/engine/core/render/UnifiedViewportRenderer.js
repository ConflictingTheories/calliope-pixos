/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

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
import EffectManager from './EffectManager.js';
import ShadowManager from './ShadowManager.js';
import { resolveAtmosphereConfig } from '../scene/atmospherePresets.js';
import { applyPostEffects } from '../scene/zone/ZonePostEffects.js';
import {
  create as createMat4,
  create3 as createMat3,
  translate as translateMat4,
  rotate as rotateMat4,
  normalFromMat4,
} from '../../utils/math/matrix4.js';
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
  bindScratchTriangleBuffers,
  renderDebugMarker,
  renderEditorOverlays,
} from '../debug/DebugOverlayRenderer.js';

export const IDENTITY_4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export const IDENTITY_3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
export const MAX_VIEWPORT_LIGHTS = 32;

const DEG_TO_RAD = Math.PI / 180;
const _modelMatScratch = createMat4();
const _normalMatScratch = createMat3();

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
 * Create a crisp pixel-art WebGL texture from an HTMLImageElement / ImageBitmap.
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {TexImageSource} image
 * @returns {WebGLTexture}
 */
export function createViewportTextureFromImage(gl, image) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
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
      buffers: null,
      gl: null,
      vertexCount: 0,
    },
    staticMesh: {
      key: null,
      gl: null,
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
    if (state.staticMesh?.buffers) {
      const sb = state.staticMesh.buffers;
      if (sb.position) gl.deleteBuffer(sb.position);
      if (sb.normal) gl.deleteBuffer(sb.normal);
      if (sb.uv) gl.deleteBuffer(sb.uv);
      if (sb.ao) gl.deleteBuffer(sb.ao);
      if (sb.emissive) gl.deleteBuffer(sb.emissive);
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
 * real WebGL viewport context (gracefully skipped on minimal mock GL contexts).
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
      state.staticMesh.wireframeBuffer = null;
      state.staticMesh.wireframeVertexCount = 0;
      state.staticMesh.wireframeDeps = null;
    }
    state.modelBuffers?.clear?.();
    state.modelTextures?.clear?.();
    state.texture = null;
    state.program = null;
    state.programInfo = null;
  }
  state.gl = gl;
  state.staticMesh.deps = null;
  state.lastLightCount = MAX_VIEWPORT_LIGHTS;

  if (state.program) {
    gl.deleteProgram(state.program);
    state.program = null;
  }

  let program = null;
  try {
    program = linkGlProgram(gl, vs(), fs(), {
      label: 'unified-viewport-main',
      bindAttribs: [
        [0, 'aVertexPosition'],
        [1, 'aTextureCoord'],
        [2, 'aVertexNormal'],
      ],
    });
  } catch (err) {
    console.error('UnifiedViewportRenderer shader link failed:', err);
    return null;
  }

  state.program = program;
  state.programInfo = null;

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
}

function getModelGlBuffers(state, gl, mesh) {
  if (!state.modelBuffers) state.modelBuffers = new Map();
  const cached = state.modelBuffers.get(mesh);
  if (cached && cached.positionsRef === mesh.positions) return cached;
  if (cached) {
    if (cached.position) gl.deleteBuffer(cached.position);
    if (cached.normal) gl.deleteBuffer(cached.normal);
    if (cached.uv) gl.deleteBuffer(cached.uv);
  }

  const position = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, position);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);

  const normal = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, normal);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);

  const uv = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, uv);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    mesh.uvs || new Float32Array((mesh.vertexCount || 0) * 2),
    gl.STATIC_DRAW
  );

  const entry = { position, normal, uv, wireframe: null, positionsRef: mesh.positions };
  state.modelBuffers.set(mesh, entry);
  return entry;
}

/**
 * Builds a triangle-edge `LINES` vertex array (6 vertices per triangle) from a `TRIANGLES` position array.
 * @param {Float32Array} positions
 * @param {number} vertexCount
 * @returns {Float32Array}
 */
function buildTriangleWireframePositions(positions, vertexCount) {
  const triCount = Math.floor(vertexCount / 3);
  const out = new Float32Array(triCount * 6 * 3);
  for (let t = 0; t < triCount; t++) {
    const s = t * 9;
    const d = t * 18;
    // v0 -> v1
    out[d] = positions[s];
    out[d + 1] = positions[s + 1];
    out[d + 2] = positions[s + 2];
    out[d + 3] = positions[s + 3];
    out[d + 4] = positions[s + 4];
    out[d + 5] = positions[s + 5];
    // v1 -> v2
    out[d + 6] = positions[s + 3];
    out[d + 7] = positions[s + 4];
    out[d + 8] = positions[s + 5];
    out[d + 9] = positions[s + 6];
    out[d + 10] = positions[s + 7];
    out[d + 11] = positions[s + 8];
    // v2 -> v0
    out[d + 12] = positions[s + 6];
    out[d + 13] = positions[s + 7];
    out[d + 14] = positions[s + 8];
    out[d + 15] = positions[s];
    out[d + 16] = positions[s + 1];
    out[d + 17] = positions[s + 2];
  }
  return out;
}

/**
 * Lazily loads and caches a WebGLTexture for a 3D model submesh data URL.
 * @param {Record<string, any>} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {string} dataUrl
 * @param {Function} [onLoaded]
 * @returns {WebGLTexture|null}
 */
function getOrLoadModelTexture(state, gl, dataUrl, onLoaded, { nearest = false } = {}) {
  if (!dataUrl || typeof Image === 'undefined') return null;
  if (!state.modelTextures) state.modelTextures = new Map();
  const cached = state.modelTextures.get(dataUrl);
  if (cached) return cached.texture || null;
  const entry = { status: 'loading', texture: null };
  state.modelTextures.set(dataUrl, entry);
  const img = new Image();
  img.onload = () => {
    if (state.gl !== gl) return;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const isWebGL2 =
      typeof globalThis.WebGL2RenderingContext !== 'undefined' &&
      gl instanceof globalThis.WebGL2RenderingContext;
    const isPot = n => n > 0 && (n & (n - 1)) === 0;
    const canRepeat =
      !nearest &&
      (isWebGL2 ||
        (isPot(img.naturalWidth || img.width) && isPot(img.naturalHeight || img.height)));
    const wrap = canRepeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    entry.texture = tex;
    entry.status = 'ready';
    onLoaded?.();
  };
  img.onerror = () => {
    entry.status = 'error';
  };
  img.src = dataUrl;
  return null;
}

const FACING_TO_DIR = {
  Down: 'S',
  Up: 'N',
  Left: 'W',
  Right: 'E',
  S: 'S',
  N: 'N',
  E: 'E',
  W: 'W',
  SE: 'SE',
  SW: 'SW',
  NE: 'NE',
  NW: 'NW',
};

/**
 * Renders a placed sprite (or sprite-backed object) as a textured camera-facing
 * billboard quad in the editor viewport. Returns `false` if the texture is not
 * available/loaded yet so the caller falls back to the visible cube token marker.
 * @param {Record<string, any>} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {Record<string, any>} info
 * @param {Record<string, any>} entity
 * @param {Record<string, any>} spritePreview
 * @param {boolean} isSelected
 * @param {Float32Array|number[]} viewMatrix
 * @param {Record<string, any>} scene
 * @param {Record<string, any>} [options]
 * @returns {boolean}
 */
function renderSpritePreviewBillboard(
  state,
  gl,
  info,
  entity,
  spritePreview,
  isSelected,
  isHovered,
  viewMatrix,
  scene,
  options
) {
  if (!spritePreview?.textureDataUrl) return false;
  const texturesEnabled = scene?.texturesEnabled !== false;
  const wireframeEnabled = Boolean(scene?.wireframeEnabled);

  const tex = getOrLoadModelTexture(
    state,
    gl,
    spritePreview.textureDataUrl,
    options?.onTextureLoaded || scene?.onTextureLoaded,
    { nearest: true }
  );
  if (!tex && !wireframeEnabled) return false;

  const x = (Array.isArray(entity?.pos) ? Number(entity.pos[0]) || 0 : 0) + 0.5;
  const y = (Array.isArray(entity?.pos) ? Number(entity.pos[1]) || 0 : 0) + 0.5;
  const z = resolveObjectWorldZ(entity, scene);

  const defScale = Array.isArray(spritePreview.scale) ? spritePreview.scale : [1, 1, 1];
  const entScale = Array.isArray(entity?.scale)
    ? entity.scale
    : typeof entity?.scale === 'number'
      ? [entity.scale, entity.scale, entity.scale]
      : [1, 1, 1];
  const sx = (Number(defScale[0]) || 1) * (Number(entScale[0]) || 1);
  const sz =
    (Number(defScale[2]) || Number(defScale[1]) || 1) *
    (Number(entScale[2]) || Number(entScale[1]) || 1);
  const aspect = Number.isFinite(spritePreview.aspectRatio) ? spritePreview.aspectRatio : 1.0;
  const quadH = Math.max(0.4, Math.min(4.0, 1.15 * sz));
  const halfW = (quadH * aspect * Math.max(0.35, Math.min(4.0, sx))) / 2;

  let rx =
    Array.isArray(viewMatrix) || ArrayBuffer.isView(viewMatrix) ? Number(viewMatrix[0]) || 1 : 1;
  let ry =
    Array.isArray(viewMatrix) || ArrayBuffer.isView(viewMatrix) ? Number(viewMatrix[4]) || 0 : 0;
  const rLen = Math.hypot(rx, ry);
  if (rLen > 1e-4) {
    rx /= rLen;
    ry /= rLen;
  } else {
    rx = 1;
    ry = 0;
  }
  const nx = ry;
  const ny = -rx;

  const dirKey = FACING_TO_DIR[entity?.facing] || 'S';
  const uv = spritePreview.uvByDir?.[dirKey] || spritePreview.defaultUv || [0, 0, 1, 1];
  const [u0, v0, u1, v1] = uv;

  const bl = [x - rx * halfW, y - ry * halfW, z];
  const br = [x + rx * halfW, y + ry * halfW, z];
  const tr = [x + rx * halfW, y + ry * halfW, z + quadH];
  const tl = [x - rx * halfW, y - ry * halfW, z + quadH];

  const scratch = state.scratch;
  if (wireframeEnabled) {
    const edges = [bl, br, br, tr, tr, tl, tl, bl];
    for (let i = 0; i < edges.length; i++) {
      scratch.positions[i * 3] = edges[i][0];
      scratch.positions[i * 3 + 1] = edges[i][1];
      scratch.positions[i * 3 + 2] = edges[i][2];
      scratch.normals[i * 3] = nx;
      scratch.normals[i * 3 + 1] = ny;
      scratch.normals[i * 3 + 2] = 0.25;
      scratch.uvs[i * 2] = 0;
      scratch.uvs[i * 2 + 1] = 0;
    }
    if (info.useSampler) gl.uniform1f(info.useSampler, 0.0);
    if (info.uUnlit) gl.uniform1f(info.uUnlit, 1.0);
    if (info.uDiffuse) {
      if (isSelected) gl.uniform3f?.(info.uDiffuse, 1.0, 0.9, 0.35);
      else if (isHovered) gl.uniform3f?.(info.uDiffuse, 0.48, 0.94, 1.0);
      else gl.uniform3f?.(info.uDiffuse, 0.37, 0.9, 0.6);
    }
    bindScratchTriangleBuffers(
      state,
      gl,
      info,
      scratch.positions.subarray(0, 24),
      scratch.normals.subarray(0, 24),
      scratch.uvs.subarray(0, 16)
    );
    gl.drawArrays(gl.LINES, 0, 8);
    if (info.uUnlit) gl.uniform1f(info.uUnlit, 0.0);
    return true;
  }

  const verts = [
    [bl, u0, v1],
    [br, u1, v1],
    [tr, u1, v0],
    [bl, u0, v1],
    [tr, u1, v0],
    [tl, u0, v0],
  ];
  for (let i = 0; i < 6; i++) {
    const [p, u, v] = verts[i];
    scratch.positions[i * 3] = p[0];
    scratch.positions[i * 3 + 1] = p[1];
    scratch.positions[i * 3 + 2] = p[2];
    scratch.normals[i * 3] = nx;
    scratch.normals[i * 3 + 1] = ny;
    scratch.normals[i * 3 + 2] = 0.35;
    scratch.uvs[i * 2] = u;
    scratch.uvs[i * 2 + 1] = v;
  }

  if (isSelected || isHovered) {
    renderDebugMarker(
      state,
      gl,
      info,
      [x - 0.5, y - 0.5, z + 0.015],
      isSelected ? [1.0, 0.88, 0.28] : [0.35, 0.88, 1.0],
      {
        size: 0.78,
        height: 0.04,
        alpha: isSelected ? 0.85 : 0.65,
        unlit: true,
      }
    );
  }

  if (info.uModelMatrix) gl.uniformMatrix4fv(info.uModelMatrix, false, IDENTITY_4);
  if (info.uNormalMatrix) gl.uniformMatrix3fv?.(info.uNormalMatrix, false, IDENTITY_3);
  if (info.scale) gl.uniform3f(info.scale, 1.0, 1.0, 1.0);
  if (info.uIsBillboard) gl.uniform1f(info.uIsBillboard, 1.0);
  if (info.uUnlit) gl.uniform1f(info.uUnlit, 0.0);
  if (info.colorMultiplier) gl.uniform4f?.(info.colorMultiplier, 1.0, 1.0, 1.0, 1.0);

  if (texturesEnabled && tex) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (info.uSampler) gl.uniform1i(info.uSampler, 0);
    if (info.useSampler) gl.uniform1f(info.useSampler, 1.0);
    if (info.uDiffuse) {
      if (isSelected) gl.uniform3f?.(info.uDiffuse, 1.0, 0.94, 0.58);
      else if (isHovered) gl.uniform3f?.(info.uDiffuse, 0.72, 0.96, 1.0);
      else gl.uniform3f?.(info.uDiffuse, 1.0, 1.0, 1.0);
    }
  } else {
    if (info.useSampler) gl.uniform1f(info.useSampler, 0.0);
    if (info.uDiffuse) {
      if (isSelected) gl.uniform3f?.(info.uDiffuse, 1.0, 0.9, 0.35);
      else if (isHovered) gl.uniform3f?.(info.uDiffuse, 0.48, 0.92, 1.0);
      else gl.uniform3f?.(info.uDiffuse, 0.72, 0.74, 0.78);
    }
  }

  bindScratchTriangleBuffers(
    state,
    gl,
    info,
    scratch.positions.subarray(0, 18),
    scratch.normals.subarray(0, 18),
    scratch.uvs.subarray(0, 12)
  );
  gl.drawArrays(gl.TRIANGLES, 0, 6);

  if (info.uIsBillboard) gl.uniform1f(info.uIsBillboard, 0.0);
  if (info.useSampler) gl.uniform1f(info.useSampler, 0.0);
  if (state.texture) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.texture);
  }
  return true;
}

const _subModelMatScratch = createMat4();

/**
 * Resolves a placed object's world Z elevation: uses explicit `obj.pos[2]` when
 * numeric, or snaps to the terrain cell top Z (matching `ModelObject.onLoadFromZip()`).
 */
function resolveObjectWorldZ(obj, scene) {
  const rawZ = Array.isArray(obj?.pos) ? obj.pos[2] : undefined;
  if (typeof rawZ === 'number' && Number.isFinite(rawZ)) return rawZ;
  if (!scene?.cells?.length) return 0;
  const x = Array.isArray(obj?.pos) ? Number(obj.pos[0]) || 0 : 0;
  const y = Array.isArray(obj?.pos) ? Number(obj.pos[1]) || 0 : 0;
  const topZ = getEffectiveCellTopZ(
    scene.cells,
    scene.heights,
    scene.tiles,
    scene.geometry,
    Math.floor(x),
    Math.floor(y)
  );
  return topZ <= -1.99 ? 0 : topZ;
}

/**
 * Builds the canonical object-level model matrix, base scale, and optional glTF
 * evaluated animation pose map matching `ModelObject.draw()` + `drawGLTF()`.
 * @param {Record<string, any>} obj
 * @param {Record<string, any>} mesh
 * @param {Function} [evaluateAnimation]
 * @param {Record<string, any>|null} [scene=null]
 * @returns {{ modelMatrix: Float32Array, baseScale: [number, number, number], poseMap: Map<number, any>|null }}
 */
function buildModelWorldTransform(obj, mesh, evaluateAnimation, scene = null) {
  const x = Array.isArray(obj?.pos) ? Number(obj.pos[0]) || 0 : 0;
  const y = Array.isArray(obj?.pos) ? Number(obj.pos[1]) || 0 : 0;
  const z = resolveObjectWorldZ(obj, scene);
  const norm = Number.isFinite(mesh.normScale) && mesh.normScale > 0 ? mesh.normScale : 1;

  const scaleArr = Array.isArray(obj.scale)
    ? obj.scale
    : typeof obj.scale === 'number'
      ? [obj.scale, obj.scale, obj.scale]
      : [1, 1, 1];
  const sx = norm * (Number(scaleArr[0]) || 1);
  const sy = norm * (Number(scaleArr[1]) || 1);
  const sz = norm * (Number(scaleArr[2]) || 1);

  const modelMat = _modelMatScratch;
  for (let i = 0; i < 16; i++) modelMat[i] = IDENTITY_4[i];

  // Match ModelObject.draw(): drawOffset (0.5, 0.5, 0) + world pos
  translateMat4(modelMat, modelMat, [0.5, 0.5, 0]);
  translateMat4(modelMat, modelMat, [x, y, z]);

  const isYUp = mesh.modelSpace === 'y-up';
  if (isYUp) {
    // Canonical Y-up model space -> Z-up world space (identical to ModelObject.draw)
    rotateMat4(modelMat, modelMat, 90 * DEG_TO_RAD, [1, 0, 0]);
  }

  const rotDeg = Array.isArray(obj.rotation) ? obj.rotation : [0, 0, 0];
  const rx = Number(rotDeg[0]) || 0;
  let ry = Number(rotDeg[1]) || 0;
  let rz = Number(rotDeg[2]) || 0;

  // Apply facing yaw only when no explicit rotation is authored (matches ModelObject.draw)
  const hasExplicitRotation = Math.abs(rx) > 1e-4 || Math.abs(ry) > 1e-4 || Math.abs(rz) > 1e-4;
  if (!hasExplicitRotation) {
    const facingYawDeg =
      obj.facing === 'Up' ? 180 : obj.facing === 'Left' ? -90 : obj.facing === 'Right' ? 90 : 0;
    if (isYUp) ry += facingYawDeg;
    else rz += facingYawDeg;
  }

  if (rx) rotateMat4(modelMat, modelMat, rx * DEG_TO_RAD, [1, 0, 0]);
  if (ry) rotateMat4(modelMat, modelMat, ry * DEG_TO_RAD, [0, 1, 0]);
  if (rz) rotateMat4(modelMat, modelMat, rz * DEG_TO_RAD, [0, 0, 1]);

  let poseMap = null;
  if (
    typeof evaluateAnimation === 'function' &&
    mesh.animations?.length > 0 &&
    (obj.animation || obj.animationAutoplay !== false)
  ) {
    const speed = typeof obj.animationSpeed === 'number' ? obj.animationSpeed : 1;
    const timeSec =
      ((typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000) * speed;
    const pose = evaluateAnimation(
      mesh.animations,
      mesh.nodes,
      obj.animation || 0,
      timeSec,
      obj.animationLoop !== false
    );
    if (pose instanceof Map) poseMap = pose;
  }

  return { modelMatrix: modelMat, baseScale: [sx, sy, sz], poseMap };
}

/**
 * Applies per-mesh glTF ownerNode (or animated node) TRS onto a copy of `baseModelMat`,
 * matching `ModelObject.drawGLTF()` so static & animated glTF node scales/offsets match Console.
 */
function resolveSubmeshTransform(baseModelMat, baseScale, mesh, sub, poseMap) {
  const nodes = Array.isArray(mesh?.nodes) ? mesh.nodes : null;
  const ownerNode =
    nodes && sub?.meshIndex !== undefined ? nodes.find(n => n?.mesh === sub.meshIndex) : null;
  const animTrs = ownerNode && poseMap ? poseMap.get(ownerNode.index) : null;
  const trs = animTrs || ownerNode || null;
  if (!trs) {
    return { modelMatrix: baseModelMat, effScale: baseScale };
  }
  const subMat = _subModelMatScratch;
  for (let i = 0; i < 16; i++) subMat[i] = baseModelMat[i];
  let sx = baseScale[0];
  let sy = baseScale[1];
  let sz = baseScale[2];
  if (trs.translation && (trs.translation[0] || trs.translation[1] || trs.translation[2])) {
    translateMat4(subMat, subMat, trs.translation);
  }
  if (trs.rotation && trs.rotation.length === 4) {
    const [qx = 0, qy = 0, qz = 0, qw = 1] = trs.rotation;
    const clampedW = Math.max(-1, Math.min(1, qw));
    const angle = 2 * Math.acos(clampedW);
    const s = Math.sqrt(Math.max(0, 1 - clampedW * clampedW));
    if (angle > 1e-5 && s > 1e-5) {
      rotateMat4(subMat, subMat, angle, [qx / s, qy / s, qz / s]);
    }
  }
  if (trs.scale && trs.scale.length === 3) {
    sx *= Number(trs.scale[0]) || 1;
    sy *= Number(trs.scale[1]) || 1;
    sz *= Number(trs.scale[2]) || 1;
  }
  return { modelMatrix: subMat, effScale: [sx, sy, sz] };
}

function renderModelPreviewMesh(
  state,
  gl,
  info,
  obj,
  mesh,
  isSelected,
  isHovered,
  evaluateAnimation,
  scene,
  options
) {
  const vCount = mesh?.vertexCount || 0;
  if (!vCount || !mesh.positions) return;

  const texturesEnabled = scene?.texturesEnabled !== false;
  const wireframeEnabled = Boolean(scene?.wireframeEnabled);

  const {
    modelMatrix: baseModelMat,
    baseScale,
    poseMap,
  } = buildModelWorldTransform(obj, mesh, evaluateAnimation, scene);
  const buffers = getModelGlBuffers(state, gl, mesh);

  if (wireframeEnabled) {
    if (!buffers.wireframe) {
      buffers.wireframe = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers.wireframe);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        buildTriangleWireframePositions(mesh.positions, vCount),
        gl.STATIC_DRAW
      );
    }
    if (info.aVertexPosition !== -1) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers.wireframe);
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
  } else {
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
  }

  if (info.useSampler) gl.uniform1f(info.useSampler, 0.0);
  if (info.useDiffuse) gl.uniform1f(info.useDiffuse, 0.0);
  if (info.colorMultiplier) gl.uniform4f?.(info.colorMultiplier, 1.0, 1.0, 1.0, 1.0);
  if (info.uUnlit) gl.uniform1f(info.uUnlit, wireframeEnabled ? 1.0 : 0.0);

  const submeshes =
    Array.isArray(mesh.submeshes) && mesh.submeshes.length > 0
      ? mesh.submeshes
      : [{ start: 0, count: vCount, baseColor: mesh.baseColor }];

  let boundModelTex = false;
  for (const sub of submeshes) {
    const { modelMatrix, effScale } = resolveSubmeshTransform(
      baseModelMat,
      baseScale,
      mesh,
      sub,
      poseMap
    );
    if (info.uModelMatrix) gl.uniformMatrix4fv(info.uModelMatrix, false, modelMatrix);
    if (info.uNormalMatrix) {
      const nm = normalFromMat4(_normalMatScratch, modelMatrix) || IDENTITY_3;
      gl.uniformMatrix3fv?.(info.uNormalMatrix, false, nm);
    }
    if (info.scale) gl.uniform3f(info.scale, effScale[0], effScale[1], effScale[2]);

    const modelTex =
      texturesEnabled && !wireframeEnabled && sub.textureDataUrl
        ? getOrLoadModelTexture(
            state,
            gl,
            sub.textureDataUrl,
            options?.onTextureLoaded || scene?.onTextureLoaded
          )
        : null;

    if (modelTex) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, modelTex);
      if (info.uSampler) gl.uniform1i(info.uSampler, 0);
      if (info.useSampler) gl.uniform1f(info.useSampler, 1.0);
      boundModelTex = true;
      const tint = isSelected
        ? [1.0, 0.92, 0.45]
        : isHovered
          ? [0.68, 0.95, 1.0]
          : sub.baseColor
            ? [sub.baseColor[0] ?? 1.0, sub.baseColor[1] ?? 1.0, sub.baseColor[2] ?? 1.0]
            : [1.0, 1.0, 1.0];
      if (info.uDiffuse) gl.uniform3f?.(info.uDiffuse, tint[0], tint[1], tint[2]);
    } else {
      if (info.useSampler) gl.uniform1f(info.useSampler, 0.0);
      const color = isSelected
        ? [1.0, 0.9, 0.35]
        : isHovered
          ? [0.48, 0.92, 1.0]
          : wireframeEnabled
            ? [0.95, 0.72, 0.25]
            : sub.baseColor
              ? [sub.baseColor[0] ?? 0.7, sub.baseColor[1] ?? 0.7, sub.baseColor[2] ?? 0.7]
              : [0.7, 0.7, 0.7];
      if (info.uDiffuse) gl.uniform3f?.(info.uDiffuse, color[0], color[1], color[2]);
    }
    const spec = Array.isArray(sub.specular) ? sub.specular : [0.15, 0.15, 0.18];
    const specExp = Number.isFinite(sub.specularExponent) ? sub.specularExponent : 16.0;
    if (info.uSpecular) gl.uniform3f?.(info.uSpecular, spec[0], spec[1], spec[2]);
    if (info.uSpecularExponent) gl.uniform1f?.(info.uSpecularExponent, specExp);
    if (wireframeEnabled) {
      gl.drawArrays(gl.LINES, sub.start * 2, sub.count * 2);
    } else {
      gl.drawArrays(gl.TRIANGLES, sub.start, sub.count);
    }
  }

  // Restore canonical atlas texture, identity model/scale/specular state for subsequent draws
  if (boundModelTex && state.texture) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.texture);
  }
  if (info.useSampler) gl.uniform1f(info.useSampler, 0.0);
  if (info.uUnlit) gl.uniform1f(info.uUnlit, 0.0);
  if (info.uModelMatrix) gl.uniformMatrix4fv(info.uModelMatrix, false, IDENTITY_4);
  if (info.uNormalMatrix) gl.uniformMatrix3fv?.(info.uNormalMatrix, false, IDENTITY_3);
  if (info.scale) gl.uniform3f(info.scale, 1.0, 1.0, 1.0);
  if (info.uSpecular) gl.uniform3f?.(info.uSpecular, 0.18, 0.18, 0.18);
  if (info.uSpecularExponent) gl.uniform1f?.(info.uSpecularExponent, 24.0);
}

/**
 * Syncs `EffectManager` active effects with `scene.postProcessing` using the
 * exact same `applyPostEffects()` helper as the live game runtime.
 * @param {Record<string, any>} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {Record<string, any>} resolvedAtmo
 * @param {Record<string, any>|null} postProcessing
 * @returns {boolean} True when post-processing FBO pass is active.
 */
function syncViewportPostEffects(state, gl, resolvedAtmo, postProcessing) {
  const em = state.effectManager;
  if (!em) return false;

  const w = Math.max(1, gl.canvas?.width || 1);
  const h = Math.max(1, gl.canvas?.height || 1);
  if (em.width !== w || em.height !== h) {
    em.handleResize(w, h);
  }

  const pp = postProcessing && typeof postProcessing === 'object' ? postProcessing : null;
  if (state.lastPostRef !== pp) {
    state.lastPostRef = pp;
    let sig = '';
    try {
      sig = pp ? JSON.stringify(pp) : '';
    } catch {
      sig = String(Date.now());
    }
    if (state.lastPostSig !== sig) {
      state.lastPostSig = sig;
      applyPostEffects(em, pp, resolvedAtmo, false);
    }
  }

  return em.activeEffects.length > 0;
}

/**
 * Executes the real `ShadowManager` directional depth shadow pass for static terrain
 * and placed 3D model objects.
 * @param {Record<string, any>} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {Record<string, any>} resolvedAtmo
 * @param {Array<Array<any>>} cells
 * @param {boolean} hasTexture
 * @param {Array<any>} [objects=[]]
 * @param {Map<string, any>|null} [modelMeshCache=null]
 * @param {Function} [evaluateAnimation]
 */
function runViewportShadowPass(
  state,
  gl,
  resolvedAtmo,
  cells,
  hasTexture,
  objects = [],
  modelMeshCache = null,
  evaluateAnimation = null,
  scene = null
) {
  const shadowMgr = state.shadowManager;
  const shadowProg = state.shadowProgram;
  const shadowAdapter = state.shadowAdapter;
  const sm = state.staticMesh;
  if (!shadowMgr || !shadowProg || !shadowAdapter || !sm.buffers || sm.vertexCount <= 0) return;

  const rawShadows = resolvedAtmo.shadows;
  const shadowCfg =
    typeof rawShadows === 'boolean'
      ? { enabled: rawShadows }
      : rawShadows && typeof rawShadows === 'object'
        ? rawShadows
        : { enabled: true };
  const cols = cells[0]?.length || 16;
  const rows = cells.length || 16;
  const sunDir = Array.isArray(resolvedAtmo.sunDirection)
    ? resolvedAtmo.sunDirection.join(',')
    : '';
  const hasAnimatedObjects =
    Array.isArray(objects) &&
    modelMeshCache &&
    objects.some(o => {
      const m = modelMeshCache.get(o?.type);
      return Boolean(m?.animations?.length > 0 && (o.animation || o.animationAutoplay !== false));
    });
  const shadowKey = hasAnimatedObjects
    ? null
    : `${sm.vertexCount}:${cols}x${rows}:${objects?.length || 0}:${sunDir}:${Boolean(shadowCfg.enabled)}:${shadowCfg.resolution || ''}:${shadowCfg.castFromTerrain !== false}:${shadowCfg.castFromObjects !== false}`;

  if (
    shadowKey &&
    state.shadowCacheKey === shadowKey &&
    state.shadowCacheDeps === sm.deps &&
    state.shadowCacheObjects === objects &&
    shadowMgr.passRenderedThisFrame
  ) {
    return;
  }

  shadowMgr.configure(shadowCfg);
  shadowAdapter.atmosphere = resolvedAtmo;
  shadowAdapter.engine.spritz.world.currentZone = { size: [cols, rows], bounds: [0, 0] };

  if (shadowCfg.castFromTerrain === false && shadowCfg.castFromObjects === false) {
    shadowMgr.passRenderedThisFrame = false;
    state.shadowCacheKey = null;
    return;
  }

  if (!shadowMgr.beginShadowPass()) return;
  state.shadowCacheKey = shadowKey;
  state.shadowCacheDeps = sm.deps;
  state.shadowCacheObjects = objects;

  if (shadowCfg.castFromTerrain !== false) {
    shadowAdapter.uModelMat = IDENTITY_4;
    if (shadowProg.aVertexPosition >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, sm.buffers.position);
      gl.enableVertexAttribArray(shadowProg.aVertexPosition);
      gl.vertexAttribPointer(shadowProg.aVertexPosition, 3, gl.FLOAT, false, 0, 0);
    }
    if (shadowProg.aTextureCoord >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, sm.buffers.uv);
      gl.enableVertexAttribArray(shadowProg.aTextureCoord);
      gl.vertexAttribPointer(shadowProg.aTextureCoord, 2, gl.FLOAT, false, 0, 0);
    }
    if (hasTexture && state.texture) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, state.texture);
    }
    shadowProg.setMatrixUniforms({ sampler: hasTexture ? 1.0 : 0.0, alphaCutoff: 0.15 });
    gl.drawArrays(gl.TRIANGLES, 0, sm.vertexCount);
  }

  if (
    shadowCfg.castFromObjects !== false &&
    Array.isArray(objects) &&
    objects.length > 0 &&
    modelMeshCache
  ) {
    for (const obj of objects) {
      const mesh = modelMeshCache.get(obj?.type);
      if (!mesh || !mesh.vertexCount || !mesh.positions) continue;
      const {
        modelMatrix: baseModelMat,
        baseScale,
        poseMap,
      } = buildModelWorldTransform(obj, mesh, evaluateAnimation, scene);
      const buffers = getModelGlBuffers(state, gl, mesh);
      if (shadowProg.aVertexPosition >= 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers.position);
        gl.enableVertexAttribArray(shadowProg.aVertexPosition);
        gl.vertexAttribPointer(shadowProg.aVertexPosition, 3, gl.FLOAT, false, 0, 0);
      }
      if (shadowProg.aTextureCoord >= 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers.uv);
        gl.enableVertexAttribArray(shadowProg.aTextureCoord);
        gl.vertexAttribPointer(shadowProg.aTextureCoord, 2, gl.FLOAT, false, 0, 0);
      }
      const submeshes =
        Array.isArray(mesh.submeshes) && mesh.submeshes.length > 0
          ? mesh.submeshes
          : [{ start: 0, count: mesh.vertexCount }];
      for (const sub of submeshes) {
        const { modelMatrix, effScale } = resolveSubmeshTransform(
          baseModelMat,
          baseScale,
          mesh,
          sub,
          poseMap
        );
        shadowAdapter.uModelMat = modelMatrix;
        shadowProg.setMatrixUniforms({ scale: effScale, sampler: 0.0, alphaCutoff: 0.0 });
        gl.drawArrays(gl.TRIANGLES, sub.start, sub.count);
      }
    }
    shadowAdapter.uModelMat = IDENTITY_4;
  }

  shadowMgr.endShadowPass();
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
 * @param {{ evaluateAnimation?: Function }} [options]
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
      scene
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
  if (info.uWetness) gl.uniform1f(info.uWetness, resolvedAtmo.wetness ?? 0.0);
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

  // Bind directional shadow map uniforms (or disable cleanly)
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

  if (info.uFogEnabled) gl.uniform1f(info.uFogEnabled, fogOn ? 1.0 : 0.0);
  if (info.uFogColor) gl.uniform3f(info.uFogColor, fc[0] ?? 0.08, fc[1] ?? 0.06, fc[2] ?? 0.14);
  if (info.uFogNear) gl.uniform1f(info.uFogNear, fogNear);
  if (info.uFogFar) gl.uniform1f(info.uFogFar, fogFar);
  if (info.uFogHeightFalloff) gl.uniform1f(info.uFogHeightFalloff, fogHeightFalloff);

  // Lights via canonical LightManager normalization (exact parity with PointLight.draw)
  const activeLights = lightsEnabled && Array.isArray(lights) ? lights : [];
  const lightCount = Math.min(activeLights.length, MAX_VIEWPORT_LIGHTS);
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
  state.lastLightCount = lightCount;

  if (hasTexture) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.texture);
    if (info.uSampler) gl.uniform1i(info.uSampler, 0);
  }

  // Draw terrain with debug grid & heatmap flags active
  if (info.uShowGrid) gl.uniform1f(info.uShowGrid, showGridFlag ? 1.0 : 0.0);
  if (info.uHeightHeatmap) gl.uniform1f(info.uHeightHeatmap, heightHeatmap ? 1.0 : 0.0);

  if (sm.vertexCount > 0 && sm.buffers) {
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
      bindStaticBufferSet(gl, info, sm.buffers);
      if (info.useSampler) gl.uniform1f(info.useSampler, hasTexture ? 1.0 : 0.0);
      if (info.uDiffuse) {
        if (hasTexture) gl.uniform3f(info.uDiffuse, 1.0, 1.0, 1.0);
        else gl.uniform3f(info.uDiffuse, 0.62, 0.62, 0.66);
      }
      gl.drawArrays(gl.TRIANGLES, 0, sm.vertexCount);
    }
    // Reset terrain-only per-vertex AO & emissive attributes before drawing 3D objects/overlays
    if (info.aVertexAO !== -1 && info.aVertexAO !== undefined) {
      gl.disableVertexAttribArray?.(info.aVertexAO);
      gl.vertexAttrib1f?.(info.aVertexAO, 1.0);
    }
    if (info.aVertexEmissive !== -1 && info.aVertexEmissive !== undefined) {
      gl.disableVertexAttribArray?.(info.aVertexEmissive);
      gl.vertexAttrib1f?.(info.aVertexEmissive, 0.0);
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

  // 4. Post-Processing Composite Pass (HDR ToneMap, Dual-Kawase Bloom, SSAO, DoF, FXAA, etc.)
  if (postActive) {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    state.effectManager.endScene(nowMs);
  }
}
