/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import vs from '../../../shaders/vs.js';
import fs from '../../../shaders/fs.js';
import shadowVs from '../../../shaders/shadow/vs.js';
import shadowFs from '../../../shaders/shadow/fs.js';
import shadowInit from '../../../shaders/shadow/init.js';
import { linkGlProgram } from '../ShaderManager.js';
import {
  supportsWebGL2Ubo,
  createLightUboState,
  disposeLightUboState,
} from '../lighting/lightUbo.js';
import { createFrameUboState, disposeFrameUboState } from '../lighting/frameUbo.js';
import EffectManager from '../effects/EffectManager.js';
import ShadowManager from '../lighting/ShadowManager.js';
import SkyboxManager from '../lighting/SkyboxManager.js';
import { IDENTITY_4 } from './viewportModels.js';
import { debugError } from '../../../utils/debugLogger.js';

export const MAX_VIEWPORT_LIGHTS = 32;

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
    skyboxManager: null,
    skyboxKey: null,
    _skyboxViewRot: new Float32Array(16),
    _skyboxVP: new Float32Array(16),
    _skyboxFinal: new Float32Array(16),
    _skyboxZUpToYUp: new Float32Array([1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1]),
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
  if (state.skyboxManager) {
    try {
      state.skyboxManager.dispose?.();
    } catch {
      // ignore teardown errors on lost contexts
    }
    state.skyboxManager = null;
    state.skyboxKey = null;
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

  if (!state.skyboxManager && typeof gl.createShader === 'function') {
    try {
      const skyAdapter = {
        engine: { gl, canvas: gl.canvas || { width: 800, height: 600 }, spritz: { zip: null } },
      };
      const sbm = new SkyboxManager(skyAdapter);
      sbm.init(null, 'cosmic').catch(() => {});
      state.skyboxManager = sbm;
      state.skyboxKey = 'cosmic';
    } catch {
      state.skyboxManager = null;
      state.skyboxKey = null;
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
    state.skyboxManager?.dispose?.();
    state.skyboxManager = null;
    state.skyboxKey = null;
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
