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
import { normalizeZoneLight, lightTypeToCode } from './LightManager.js';
import EffectManager from './EffectManager.js';
import ShadowManager from './ShadowManager.js';
import { resolveAtmosphereConfig } from '../scene/atmospherePresets.js';
import { applyPostEffects } from '../scene/zone/ZonePostEffects.js';
import {
  ensureScratchCapacity,
  getGeometryMaxZ,
  getEffectiveCellTopZ,
  emitMultiLevelStructure,
  buildStaticTerrainMesh,
  screenToCell,
} from './ViewportMeshBuilder.js';
import {
  faceNormal,
  buildUnitCube,
  isPortalSprite,
  bindScratchTriangleBuffers,
  renderEditorOverlays,
} from '../debug/DebugOverlayRenderer.js';

export const IDENTITY_4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export const IDENTITY_3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
export const MAX_VIEWPORT_LIGHTS = 32;

export {
  SKYBOX_PRESETS,
  faceNormal,
  buildUnitCube,
  isPortalSprite,
  getGeometryMaxZ,
  getEffectiveCellTopZ,
  emitMultiLevelStructure,
  screenToCell,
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
    lastPostSig: null,
    shadowManager: null,
    shadowAdapter: null,
    shadowProgram: null,
    scratch: {
      positions: new Float32Array(3 * 6 * 6),
      normals: new Float32Array(3 * 6 * 6),
      uvs: new Float32Array(2 * 6 * 6),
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
    },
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
      state.staticMesh.buffers = null;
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
    state.texture = null;
    state.program = null;
    state.programInfo = null;
  }
  state.gl = gl;
  state.staticMesh.deps = null;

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
}

function renderModelPreviewMesh(state, gl, info, obj, mesh, isSelected, evaluateAnimation) {
  const [x = 0, y = 0, z = 0] = Array.isArray(obj.pos) ? obj.pos : [];
  const vCount = mesh.vertexCount;
  if (!vCount) return;
  ensureScratchCapacity(state, vCount);
  const scratch = state.scratch;

  const scaleArr = Array.isArray(obj.scale)
    ? obj.scale
    : typeof obj.scale === 'number'
      ? [obj.scale, obj.scale, obj.scale]
      : [1, 1, 1];
  let sx = scaleArr[0] ?? 1;
  let sy = scaleArr[1] ?? 1;
  let sz = scaleArr[2] ?? 1;

  const rotDeg = Array.isArray(obj.rotation) ? obj.rotation : [0, 0, 0];
  const facingYaw =
    obj.facing === 'Up'
      ? Math.PI
      : obj.facing === 'Left'
        ? -Math.PI / 2
        : obj.facing === 'Right'
          ? Math.PI / 2
          : 0;
  const rx = ((rotDeg[0] ?? 0) * Math.PI) / 180;
  const ry = ((rotDeg[1] ?? 0) * Math.PI) / 180;
  let rz = ((rotDeg[2] ?? 0) * Math.PI) / 180 + facingYaw;

  let animTx = 0;
  let animTy = 0;
  let animTz = 0;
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
    const firstPose =
      pose instanceof Map ? pose.values().next().value : pose ? Object.values(pose)[0] : null;
    if (firstPose) {
      if (firstPose.translation) {
        animTx = firstPose.translation[0] || 0;
        animTy = -(firstPose.translation[2] || 0);
        animTz = firstPose.translation[1] || 0;
      }
      if (firstPose.scale) {
        sx *= firstPose.scale[0] ?? 1;
        sy *= firstPose.scale[2] ?? 1;
        sz *= firstPose.scale[1] ?? 1;
      }
      if (firstPose.rotation) {
        const [, qy, , qw] = firstPose.rotation;
        rz += 2 * Math.atan2(qy || 0, qw ?? 1);
      }
    }
  }

  const cx = Math.cos(rx),
    sxR = Math.sin(rx);
  const cy = Math.cos(ry),
    syR = Math.sin(ry);
  const cz = Math.cos(rz),
    szR = Math.sin(rz);

  for (let i = 0; i < vCount; i++) {
    const px = mesh.positions[i * 3] * sx;
    const py = mesh.positions[i * 3 + 1] * sy;
    const pz = mesh.positions[i * 3 + 2] * sz;

    const y1 = py * cx - pz * sxR;
    const z1 = py * sxR + pz * cx;
    const x2 = px * cy + z1 * syR;
    const z2 = -px * syR + z1 * cy;
    const x3 = x2 * cz - y1 * szR;
    const y3 = x2 * szR + y1 * cz;

    scratch.positions[i * 3] = x3 + x + 0.5 + animTx;
    scratch.positions[i * 3 + 1] = y3 + y + 0.5 + animTy;
    scratch.positions[i * 3 + 2] = z2 + z + animTz;

    const nx = mesh.normals[i * 3];
    const ny = mesh.normals[i * 3 + 1];
    const nz = mesh.normals[i * 3 + 2];
    scratch.normals[i * 3] = nx * cz - ny * szR;
    scratch.normals[i * 3 + 1] = nx * szR + ny * cz;
    scratch.normals[i * 3 + 2] = nz;
    scratch.uvs[i * 2] = 0;
    scratch.uvs[i * 2 + 1] = 0;
  }

  const color = isSelected
    ? [1.0, 0.9, 0.35]
    : mesh.baseColor
      ? [mesh.baseColor[0] ?? 0.55, mesh.baseColor[1] ?? 0.78, mesh.baseColor[2] ?? 1.0]
      : [0.42, 0.66, 1.0];

  if (info.useSampler) gl.uniform1f(info.useSampler, 0.0);
  if (info.useDiffuse) gl.uniform1f(info.useDiffuse, 0.0);
  if (info.uDiffuse) gl.uniform3f?.(info.uDiffuse, color[0], color[1], color[2]);
  if (info.colorMultiplier) gl.uniform4f?.(info.colorMultiplier, 1.0, 1.0, 1.0, 1.0);
  if (info.uUnlit) gl.uniform1f(info.uUnlit, 0.0);

  bindScratchTriangleBuffers(
    state,
    gl,
    info,
    scratch.positions.subarray(0, vCount * 3),
    scratch.normals.subarray(0, vCount * 3),
    scratch.uvs.subarray(0, vCount * 2)
  );
  gl.drawArrays(gl.TRIANGLES, 0, vCount);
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

  return em.activeEffects.length > 0;
}

/**
 * Executes the real `ShadowManager` directional depth shadow pass for static terrain.
 * @param {Record<string, any>} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {Record<string, any>} resolvedAtmo
 * @param {Array<Array<any>>} cells
 * @param {boolean} hasTexture
 */
function runViewportShadowPass(state, gl, resolvedAtmo, cells, hasTexture) {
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
  shadowMgr.configure(shadowCfg);
  shadowAdapter.atmosphere = resolvedAtmo;
  const cols = cells[0]?.length || 16;
  const rows = cells.length || 16;
  shadowAdapter.engine.spritz.world.currentZone = { size: [cols, rows], bounds: [0, 0] };

  if (shadowCfg.castFromTerrain === false) {
    shadowMgr.passRenderedThisFrame = false;
    return;
  }

  if (!shadowMgr.beginShadowPass()) return;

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
    lights = [],
    lightsEnabled = true,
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
    if (built.vertexCount > 0) {
      const scratch = state.scratch;
      gl.bindBuffer(gl.ARRAY_BUFFER, sBufs.position);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        scratch.positions.subarray(0, built.vertexCount * 3),
        gl.STATIC_DRAW
      );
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
    }
  }

  // Resolve atmosphere identically to ZoneRenderer.applyAtmosphere()
  const resolvedAtmo = resolveAtmosphereConfig(atmosphere);
  const hasTexture = Boolean(state.texture);

  // 1. Directional Shadow Depth Pass (identical to runtime ShadowManager)
  if (viewMode !== '2D') {
    runViewportShadowPass(state, gl, resolvedAtmo, cells, hasTexture);
  } else if (state.shadowManager) {
    state.shadowManager.passRenderedThisFrame = false;
  }

  // 2. Post-Processing FBO Begin (identical to runtime EffectManager)
  const postActive = syncViewportPostEffects(state, gl, resolvedAtmo, postProcessing);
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
  if (cameraPos && info.uCameraPosition) {
    gl.uniform3f(info.uCameraPosition, cameraPos[0], cameraPos[1], cameraPos[2]);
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

  // Atmosphere, hemisphere ambient, rim light, and fog (exact parity with ZoneRenderer)
  const sd = Array.isArray(resolvedAtmo.sunDirection)
    ? resolvedAtmo.sunDirection
    : [0.45, -0.55, 0.72];
  const sc = Array.isArray(resolvedAtmo.sunColor) ? resolvedAtmo.sunColor : [1.0, 0.96, 0.88];
  const sunInt = typeof resolvedAtmo.sunIntensity === 'number' ? resolvedAtmo.sunIntensity : 0.45;
  const skyC = Array.isArray(resolvedAtmo.skyAmbient)
    ? resolvedAtmo.skyAmbient
    : Array.isArray(resolvedAtmo.skyColor)
      ? resolvedAtmo.skyColor
      : [0.68, 0.74, 0.86];
  const groundC = Array.isArray(resolvedAtmo.groundAmbient)
    ? resolvedAtmo.groundAmbient
    : Array.isArray(resolvedAtmo.groundColor)
      ? resolvedAtmo.groundColor
      : [0.36, 0.34, 0.42];
  const rimC = Array.isArray(resolvedAtmo.rimLightColor)
    ? resolvedAtmo.rimLightColor
    : [0.85, 0.9, 1.0];
  const rimStrength =
    typeof resolvedAtmo.rimLightStrength === 'number' ? resolvedAtmo.rimLightStrength : 0.24;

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
  // Disable distance fog in 2D top-down ortho mode where camera Z = 200
  const fogOn =
    viewMode !== '2D' &&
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
    const atten = Array.isArray(nl.attenuation) ? nl.attenuation : [1.0, 0.14, 0.03];
    const scatter = Array.isArray(nl.scatteringCoefficients)
      ? nl.scatteringCoefficients
      : [0.0, 0.0, 0.0];
    const density = typeof nl.density === 'number' ? nl.density : 1.0;

    if (loc.enabled) gl.uniform1f(loc.enabled, nl.enabled !== false ? 1.0 : 0.0);
    if (loc.position) gl.uniform3f(loc.position, pos[0] ?? 0, pos[1] ?? 0, pos[2] ?? 0);
    if (loc.color) {
      gl.uniform3f(loc.color, nl.color[0] ?? 1, nl.color[1] ?? 1, nl.color[2] ?? 1);
    }
    if (loc.attenuation)
      gl.uniform3f(loc.attenuation, atten[0] ?? 1.0, atten[1] ?? 0.14, atten[2] ?? 0.03);
    if (loc.direction) gl.uniform3f(loc.direction, dir[0] ?? 0, dir[1] ?? 0, dir[2] ?? -1);
    if (loc.scatteringCoefficients) {
      gl.uniform3f(loc.scatteringCoefficients, scatter[0] ?? 0, scatter[1] ?? 0, scatter[2] ?? 0);
    }
    if (loc.density) gl.uniform1f(loc.density, density);
    if (loc.lightType) gl.uniform1f(loc.lightType, lightTypeToCode(nl.type));
    if (loc.coneCos) {
      const clampedDeg = Math.max(1, Math.min(89, Number(nl.angle) || 45));
      gl.uniform1f(loc.coneCos, Math.cos((clampedDeg * Math.PI) / 180));
    }
  }
  for (let i = lightCount; i < MAX_VIEWPORT_LIGHTS; i++) {
    const loc = info.uLights[i];
    if (loc?.enabled) gl.uniform1f(loc.enabled, 0.0);
  }

  if (hasTexture) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.texture);
    if (info.uSampler) gl.uniform1i(info.uSampler, 0);
  }

  // Draw terrain with debug grid & heatmap flags active
  if (info.uShowGrid) gl.uniform1f(info.uShowGrid, showGridFlag ? 1.0 : 0.0);
  if (info.uHeightHeatmap) gl.uniform1f(info.uHeightHeatmap, heightHeatmap ? 1.0 : 0.0);

  if (sm.vertexCount > 0 && sm.buffers) {
    bindStaticBufferSet(gl, info, sm.buffers);
    if (info.useSampler) gl.uniform1f(info.useSampler, hasTexture ? 1.0 : 0.0);
    if (info.uDiffuse) {
      if (hasTexture) gl.uniform3f(info.uDiffuse, 1.0, 1.0, 1.0);
      else gl.uniform3f(info.uDiffuse, 0.62, 0.62, 0.66);
    }
    gl.drawArrays(gl.TRIANGLES, 0, sm.vertexCount);
  }

  // Draw editor/debug overlays via shared DebugOverlayRenderer
  renderEditorOverlays(state, gl, info, scene, (obj, mesh, isSel) => {
    renderModelPreviewMesh(state, gl, info, obj, mesh, isSel, options.evaluateAnimation);
  });

  // 4. Post-Processing Composite Pass (HDR ToneMap, Dual-Kawase Bloom, SSAO, DoF, FXAA, etc.)
  if (postActive) {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    state.effectManager.endScene(nowMs);
  }
}
