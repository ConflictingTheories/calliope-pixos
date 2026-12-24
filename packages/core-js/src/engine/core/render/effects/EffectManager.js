/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import effects, {
  commonVS,
  bloomPrefilter,
  kawaseDownsample,
  kawaseUpsample,
  bloomComposite,
  finalComposite,
} from '../../../shaders/effects/index.js';
import { linkGlProgram } from '../ShaderManager.js';
import { PXSLTranspiler } from '../../../shaders/pxsl/transpiler.js';
import { emitEngineTelemetry } from '../../../utils/telemetry.js';
import { runDualKawaseBloomPass } from './DualKawaseBloom.js';
import {
  attachEffectDepthTexture,
  createColorTexture,
  destroyEffectFramebuffers,
  detectEffectCapabilities,
  ensureEffectDepthTexture,
  invalidateEffectFbo,
  setupEffectFramebuffers,
} from './EffectFramebuffers.js';
import {
  bindDepthUniforms,
  executeEndScenePasses,
  resolveMsaaToScene,
  setEffectUniforms,
  uploadFusedTailUniforms,
} from './EffectPassRunner.js';
import { debugWarn } from '../../../utils/debugLogger.js';

const DEPTH_SAMPLING_EFFECTS = new Set(['lightShafts', 'ssao', 'waterReflection']);

/**
 * EffectManager - Manages the WebGL2 HDR post-processing pipeline, off-screen
 * framebuffers (RGBA16F HDR, optional MSAA resolve, sampleable depth texture,
 * Dual-Kawase multi-mip bloom pyramid), and both built-in GLSL and custom
 * GLSL/PXSL post-processing effects.
 *
 * degrades to 8-bit LDR FBOs and single-pass bloom on WebGL1 or
 * headless/mock contexts.
 */
export default class EffectManager {
  /**
   * @param {import('../RenderManager.js').default} renderManager - Reference to the RenderManager.
   */
  constructor(renderManager) {
    this.renderManager = renderManager;
    this.engine = renderManager.engine;
    this.gl = this.engine.gl;

    /** @type {Object.<string, {vs: string, fs: string, defaults?: Record<string, number|number[]>}>} */
    this.registry = { ...effects };
    /** @type {Object.<string, WebGLProgram>} */
    this.programs = {};
    /** @type {{ prefilter: WebGLProgram|null, downsample: WebGLProgram|null, upsample: WebGLProgram|null, composite: WebGLProgram|null }} */
    this._bloomPrograms = {
      prefilter: null,
      downsample: null,
      upsample: null,
      composite: null,
    };
    this._bloomCompileAttempted = false;
    /** @type {WebGLProgram|null} */
    this._finalCompositeProgram = null;
    this._finalCompositeAttempted = false;

    /** @type {string[]} */
    this.activeEffects = [];
    /** @type {Object.<string, Record<string, number|number[]>>} */
    this.effectParams = {};
    /** @type {boolean} */
    this._skippedBeginScene = false;

    const profile = renderManager?.engine?.performanceProfile || null;
    const isTauriWebView =
      profile?.isTauri ??
      (typeof window !== 'undefined' && window.pixosDesktop?.runtime === 'tauri-v2');
    const isMobileTier = profile?.tier === 'mobile';
    const isBalancedTier = profile?.tier === 'balanced' || (!profile && isTauriWebView);
    /**
     * Configurable post-processing pipeline options.
     * @type {{ hdr: boolean, msaaSamples: number, autoToneMap: boolean, toneMapMode: number, toneMapExposure: number, dualKawaseBloom: boolean, bloomMipLevels: number, lazyDepthTexture: boolean, focalShiftSamples: number, ssaoSamples: number, fuseFinalPass: boolean }}
     */
    this.pipelineConfig = {
      hdr: profile?.hdr ?? (isMobileTier ? false : true),
      msaaSamples: profile?.msaaSamples ?? (isMobileTier || isBalancedTier ? 0 : 4),
      autoToneMap: true,
      toneMapMode: 0, // 0 = ACES Filmic, 1 = AgX, 2 = Reinhard
      toneMapExposure: 1.0,
      dualKawaseBloom: true,
      bloomMipLevels: profile?.bloomMipLevels ?? (isMobileTier ? 2 : isBalancedTier ? 3 : 4),
      lazyDepthTexture: Boolean(profile?.lazyDepthTexture),
      focalShiftSamples:
        profile?.focalShiftSamples ?? (isMobileTier ? 8 : isBalancedTier ? 16 : 24),
      ssaoSamples: profile?.ssaoSamples ?? (isMobileTier ? 4 : isBalancedTier ? 6 : 8),
      fuseFinalPass: profile?.fuseFinalPass ?? Boolean(profile || isTauriWebView),
    };

    // Runtime capability flags populated during _setupFramebuffers()
    /** @type {boolean} */
    this.isWebGL2 = false;
    /** @type {boolean} */
    this.hdrSupported = false;
    /** @type {boolean} */
    this.hdrActive = false;
    /** @type {boolean} */
    this.msaaActive = false;
    /** @type {number} */
    this.msaaSamples = 0;
    /** @type {boolean} */
    this.hasDepthTexture = false;

    /** @type {WebGLFramebuffer|null} */
    this.sceneFBO = null;
    /** @type {WebGLTexture|null} */
    this.sceneTexture = null;
    /** @type {WebGLRenderbuffer|null} */
    this.sceneDepthBuffer = null;
    /** @type {WebGLTexture|null} */
    this.sceneDepthTexture = null;

    /** @type {WebGLFramebuffer|null} */
    this.msaaFBO = null;
    /** @type {WebGLRenderbuffer|null} */
    this.msaaColorBuffer = null;
    /** @type {WebGLRenderbuffer|null} */
    this.msaaDepthBuffer = null;

    /** @type {WebGLFramebuffer|null} */
    this.pingPongFBO = null;
    /** @type {WebGLTexture|null} */
    this.pingPongTexture = null;
    /** @type {WebGLFramebuffer|null} */
    this.pingPongFBO2 = null;
    /** @type {WebGLTexture|null} */
    this.pingPongTexture2 = null;

    /** @type {Array<{ fbo: WebGLFramebuffer, texture: WebGLTexture, width: number, height: number }>} */
    this.bloomMips = [];

    /** @type {WebGLBuffer|null} */
    this.quadBuffer = null;
    /** @type {WebGLVertexArrayObject|null} */
    this._quadVao = null;
    this._quadVaoBoundProgram = null;

    /** @type {number} */
    this.width = 0;
    /** @type {number} */
    this.height = 0;
  }

  /**
   * Initializes the effect manager, creating framebuffers and compiling default effects.
   */
  init() {
    const gl = this.gl;
    this.width = gl.canvas.width;
    this.height = gl.canvas.height;

    this._setupFramebuffers();
    this._setupQuadBuffer();
    this._initEffects();
  }

  /**
   * Updates post-processing pipeline settings (HDR, MSAA, auto tone mapping,
   * Dual-Kawase bloom). Rebuilds framebuffers when GPU allocations change.
   * @param {Partial<typeof this.pipelineConfig>} [opts={}]
   * @returns {object} Current pipeline status snapshot.
   */
  configurePipeline(opts = {}) {
    if (!opts || typeof opts !== 'object') return this.getPipelineStatus();
    const prev = { ...this.pipelineConfig };

    if (typeof opts.hdr === 'boolean') this.pipelineConfig.hdr = opts.hdr;
    if (Number.isFinite(Number(opts.msaaSamples))) {
      this.pipelineConfig.msaaSamples = Math.max(
        0,
        Math.min(8, Math.trunc(Number(opts.msaaSamples)))
      );
    }
    if (typeof opts.autoToneMap === 'boolean') this.pipelineConfig.autoToneMap = opts.autoToneMap;
    if (Number.isFinite(Number(opts.toneMapMode))) {
      this.pipelineConfig.toneMapMode = Math.max(
        0,
        Math.min(2, Math.trunc(Number(opts.toneMapMode)))
      );
    }
    if (Number.isFinite(Number(opts.toneMapExposure))) {
      this.pipelineConfig.toneMapExposure = Math.max(0.05, Number(opts.toneMapExposure));
    }
    if (typeof opts.dualKawaseBloom === 'boolean') {
      this.pipelineConfig.dualKawaseBloom = opts.dualKawaseBloom;
    }
    if (Number.isFinite(Number(opts.bloomMipLevels))) {
      this.pipelineConfig.bloomMipLevels = Math.max(
        1,
        Math.min(6, Math.trunc(Number(opts.bloomMipLevels)))
      );
    }
    if (typeof opts.lazyDepthTexture === 'boolean') {
      this.pipelineConfig.lazyDepthTexture = opts.lazyDepthTexture;
    }
    if (Number.isFinite(Number(opts.focalShiftSamples))) {
      this.pipelineConfig.focalShiftSamples = Math.max(
        4,
        Math.min(24, Math.trunc(Number(opts.focalShiftSamples)))
      );
    }
    if (Number.isFinite(Number(opts.ssaoSamples))) {
      this.pipelineConfig.ssaoSamples = Math.max(
        4,
        Math.min(8, Math.trunc(Number(opts.ssaoSamples)))
      );
    }
    if (typeof opts.fuseFinalPass === 'boolean') {
      this.pipelineConfig.fuseFinalPass = opts.fuseFinalPass;
    }

    const needsRebuild =
      this.width > 0 &&
      this.height > 0 &&
      (prev.hdr !== this.pipelineConfig.hdr ||
        prev.msaaSamples !== this.pipelineConfig.msaaSamples ||
        prev.dualKawaseBloom !== this.pipelineConfig.dualKawaseBloom ||
        prev.bloomMipLevels !== this.pipelineConfig.bloomMipLevels ||
        prev.lazyDepthTexture !== this.pipelineConfig.lazyDepthTexture);

    if (needsRebuild) {
      this._setupFramebuffers();
    }
    return this.getPipelineStatus();
  }

  /**
   * Applies a resolved device performance profile to the post-processing pipeline.
   * @param {object} profile
   */
  applyPerformanceProfile(profile) {
    if (!profile || typeof profile !== 'object') return this.getPipelineStatus();
    return this.configurePipeline({
      hdr: profile.hdr,
      msaaSamples: profile.msaaSamples,
      bloomMipLevels: profile.bloomMipLevels,
      lazyDepthTexture: profile.lazyDepthTexture,
      focalShiftSamples: profile.focalShiftSamples,
      ssaoSamples: profile.ssaoSamples,
      fuseFinalPass: profile.fuseFinalPass ?? true,
    });
  }

  /**
   * Returns true when the main scene pass is currently rendering into an active HDR FBO.
   * Used by ShaderManager to set `uHdrOutput` so linear HDR radiance bypasses early LDR clamping.
   * @returns {boolean}
   */
  isHdrActive() {
    return Boolean(this.hdrActive && this.activeEffects.length > 0);
  }

  /**
   * Returns a diagnostic snapshot of the post-processing pipeline state.
   * @returns {{ isWebGL2: boolean, hdrSupported: boolean, hdrActive: boolean, msaaActive: boolean, msaaSamples: number, hasDepthTexture: boolean, bloomMipCount: number, activeEffects: string[] }}
   */
  getPipelineStatus() {
    return {
      isWebGL2: this.isWebGL2,
      hdrSupported: this.hdrSupported,
      hdrActive: this.isHdrActive(),
      msaaActive: this.msaaActive,
      msaaSamples: this.msaaSamples,
      hasDepthTexture: this.hasDepthTexture,
      bloomMipCount: this.bloomMips.length,
      activeEffects: [...this.activeEffects],
    };
  }

  _destroyFramebuffers() {
    destroyEffectFramebuffers(this);
  }

  _createColorTexture(width, height, internalFormat, format, type) {
    return createColorTexture(this.gl, width, height, internalFormat, format, type);
  }

  _detectCapabilities() {
    detectEffectCapabilities(this);
  }

  _setupFramebuffers() {
    setupEffectFramebuffers(this);
  }

  _attachDepthTexture(width, height) {
    attachEffectDepthTexture(this, width, height);
  }

  _ensureDepthTexture() {
    return ensureEffectDepthTexture(this);
  }

  _invalidateFbo(target, attachments) {
    invalidateEffectFbo(this.gl, target, attachments);
  }

  /**
   * Sets up a full-screen quad buffer (and WebGL2 VAO when available).
   * @private
   */
  _setupQuadBuffer() {
    const gl = this.gl;
    if (this._quadVao && typeof gl.deleteVertexArray === 'function') {
      gl.deleteVertexArray(this._quadVao);
      this._quadVao = null;
    }
    if (this.quadBuffer) {
      gl.deleteBuffer(this.quadBuffer);
      this.quadBuffer = null;
    }
    this.quadBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
    const vertices = new Float32Array([
      -1.0, -1.0, 1.0, -1.0, -1.0, 1.0, -1.0, 1.0, 1.0, -1.0, 1.0, 1.0,
    ]);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);

    if (typeof gl.createVertexArray === 'function' && typeof gl.bindVertexArray === 'function') {
      this._quadVao = gl.createVertexArray();
      gl.bindVertexArray(this._quadVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      this._quadVaoBoundProgram = null;
    }
  }

  /**
   * Lazy shader initialization: avoids compiling all ~20 unused post-processing shaders
   * synchronously on boot (critical for fast mobile iOS Safari startup).
   * Individual effect programs and Dual-Kawase bloom stages compile on first use.
   * @private
   */
  _initEffects() {
    // Intentionally lazy — programs compile via getEffectProgram() / _ensureBloomPrograms()
  }

  /**
   * Lazily compiles the internal Dual-Kawase bloom shader stages on first bloom use.
   * @private
   */
  _ensureBloomPrograms() {
    if (this._bloomCompileAttempted || !this.gl) return this._bloomPrograms;
    this._bloomCompileAttempted = true;
    const internalBloom = {
      prefilter: bloomPrefilter,
      downsample: kawaseDownsample,
      upsample: kawaseUpsample,
      composite: bloomComposite,
    };
    for (const [key, config] of Object.entries(internalBloom)) {
      try {
        this._bloomPrograms[key] = this._compileProgram(`bloom_${key}`, config);
      } catch (e) {
        this._bloomPrograms[key] = null;
        emitEngineTelemetry('EffectManager', 'bloom-stage-init-failed', {
          stage: key,
          message: e?.message || String(e),
        });
        debugWarn('EffectManager', `Failed to initialize Dual-Kawase bloom stage "${key}":`, e);
      }
    }
    return this._bloomPrograms;
  }

  /**
   * Lazily compiles the fused finalComposite shader (toneMap + colorGrade + vignette + filmGrain).
   * @private
   */
  _ensureFinalCompositeProgram() {
    if (this._finalCompositeAttempted || !this.gl) return this._finalCompositeProgram;
    this._finalCompositeAttempted = true;
    try {
      this._finalCompositeProgram = this._compileProgram('finalComposite', finalComposite);
    } catch (e) {
      this._finalCompositeProgram = null;
      emitEngineTelemetry('EffectManager', 'effect-init-failed', {
        effectId: 'finalComposite',
        message: e?.message || String(e),
      });
    }
    return this._finalCompositeProgram;
  }

  /**
   * Dynamically registers a custom post-processing effect (GLSL or PXSL).
   * Compiles immediately if a WebGL context is available.
   * @param {string} id - Unique effect identifier.
   * @param {string|{vs?: string, fs: string, defaults?: Record<string, number|number[]>}} configOrPxsl
   * @param {Record<string, number|number[]>} [defaults] - Optional default uniform values (used when passing a PXSL string).
   * @returns {boolean}
   */
  registerEffect(id, configOrPxsl, defaults = null) {
    if (!id || !configOrPxsl) return false;
    const key = String(id);
    let entry;
    if (typeof configOrPxsl === 'string') {
      if (!PXSLTranspiler.isPXSL(configOrPxsl)) {
        throw new Error(`EffectManager.registerEffect("${key}"): string source must be PXSL.`);
      }
      const transpiled = PXSLTranspiler.transpile(configOrPxsl);
      entry = {
        vs: transpiled.vs || commonVS,
        fs: transpiled.fs,
        defaults: defaults && typeof defaults === 'object' ? { ...defaults } : {},
      };
    } else if (configOrPxsl && typeof configOrPxsl.fs === 'string') {
      entry = {
        vs: configOrPxsl.vs || commonVS,
        fs: configOrPxsl.fs,
        defaults: configOrPxsl.defaults ? { ...configOrPxsl.defaults } : {},
      };
    } else {
      throw new Error(
        `EffectManager.registerEffect("${key}"): expected PXSL string or { vs?, fs, defaults? }.`
      );
    }

    this.registry[key] = entry;
    if (this.gl) {
      if (this.programs[key]) {
        this.gl.deleteProgram(this.programs[key]);
      }
      this.programs[key] = this._compileProgram(key, entry);
    }
    return true;
  }

  /**
   * Checks whether an effect ID is registered (built-in or custom).
   * @param {string} effectId
   * @returns {boolean}
   */
  hasEffect(effectId) {
    if (!effectId) return false;
    const id = String(effectId);
    return Boolean(this.programs[id] || this.registry[id]);
  }

  /**
   * Returns (and lazily compiles if needed) the WebGL program for a registered effect.
   * @param {string} effectId
   * @returns {WebGLProgram|null}
   */
  getEffectProgram(effectId) {
    if (!effectId) return null;
    const id = String(effectId);
    if (this.programs[id]) return this.programs[id];
    const entry = this.registry[id];
    if (!entry || !this.gl) return null;
    const program = this._compileProgram(id, entry);
    this.programs[id] = program;
    return program;
  }

  /**
   * Lists all registered effect IDs (built-in + custom).
   * @returns {string[]}
   */
  listEffects() {
    return Object.keys(this.registry);
  }

  /**
   * Compiles a shader program from source using the canonical ShaderManager helper.
   * @param {string} id - Effect identifier.
   * @param {object} config - Effect configuration (vs, fs).
   * @returns {WebGLProgram}
   * @private
   */
  _compileProgram(id, config) {
    const gl = this.gl;
    const program = linkGlProgram(gl, config.vs || commonVS, config.fs, {
      label: `effect:${id}`,
    });

    // Cache attribute and generic uniform locations
    program.aPosition = gl.getAttribLocation(program, 'aPosition');
    program.uTexture = gl.getUniformLocation(program, 'uTexture');
    program.uResolution = gl.getUniformLocation(program, 'uResolution');
    program.uTime = gl.getUniformLocation(program, 'uTime');

    // Cache specific uniforms if they exist in the shader (keep program.uniforms flat for compatibility)
    program.uniforms = {};
    program.uniformTypes = {};
    const extracted = this._extractUniforms(config.fs);
    for (const { name, type } of extracted) {
      program.uniforms[name] = gl.getUniformLocation(program, name);
      program.uniformTypes[name] = type;
    }

    return program;
  }

  /**
   * Extracts uniform declarations (`{ type, name }`) from GLSL source.
   * @private
   * @param {string} source - Source.
   * @returns {Array<any>}
   */
  _extractUniforms(source) {
    const uniforms = [];
    const regex = /uniform\s+(float|int|vec[234]|mat[234]|sampler2D)\s+(\w+)\s*;/g;
    let match;
    while ((match = regex.exec(source)) !== null) {
      uniforms.push({ type: match[1], name: match[2] });
    }
    return uniforms;
  }

  /**
   * Enables a post-processing effect.
   * @param {string} effectId - The ID of the effect to enable.
   */
  enableEffect(effectId) {
    if (!effectId) return;
    const id = String(effectId);
    if (!this.hasEffect(id)) return;
    if (!this.activeEffects.includes(id)) {
      this.activeEffects.push(id);
    }
    if (this.gl) this.getEffectProgram(id);
    if (this.pipelineConfig.lazyDepthTexture && DEPTH_SAMPLING_EFFECTS.has(id)) {
      this._ensureDepthTexture();
    }
  }

  /**
   * Enables a post-processing effect and optionally updates its uniform parameters.
   * Safe to call in headless/test environments where shader programs may not be compiled.
   * @param {string} effectId - The ID of the effect to enable.
   * @param {Record<string, number|number[]>} [params] - Optional uniform overrides.
   * @returns {boolean}
   */
  applyEffect(effectId, params = null) {
    if (!effectId) return false;
    const id = String(effectId);
    if (!this.hasEffect(id)) return false;
    if (!this.activeEffects.includes(id)) {
      this.activeEffects.push(id);
    }
    if (params && typeof params === 'object') {
      this.setEffectParams(id, params);
    }
    if (
      this.pipelineConfig.lazyDepthTexture &&
      (DEPTH_SAMPLING_EFFECTS.has(id) ||
        (id === 'focalShift' && Number(this.effectParams.focalShift?.uUseDepth ?? 0) > 0.5))
    ) {
      this._ensureDepthTexture();
    }
    return true;
  }

  /**
   * Disables a post-processing effect.
   * @param {string} effectId - The ID of the effect to disable.
   */
  disableEffect(effectId) {
    this.activeEffects = this.activeEffects.filter(id => id !== effectId);
    if (this._tweens) {
      this._tweens = this._tweens.filter(tw => tw.effectId !== effectId);
    }
  }

  /**
   * Stores per-effect uniform parameter overrides (e.g. `{ uThreshold: 0.82 }`).
   * @param {string} effectId
   * @param {Record<string, number|number[]>} params
   */
  setEffectParams(effectId, params) {
    if (!effectId || !params || typeof params !== 'object') return;
    this.effectParams[effectId] = { ...(this.effectParams[effectId] || {}), ...params };
  }

  /**
   * Smoothly tweens numeric/vector uniform parameters on an effect over `durationMs`.
   * @param {string} effectId
   * @param {Record<string, number|number[]>} targetParams
   * @param {number} [durationMs=400]
   * @param {boolean} [disableOnComplete=false]
   * @returns {boolean}
   */
  tweenEffectParams(effectId, targetParams, durationMs = 400, disableOnComplete = false) {
    if (!effectId || !targetParams || typeof targetParams !== 'object') return false;
    if (!this.applyEffect(effectId)) return false;
    const dur = Math.max(0, Number(durationMs) || 0);
    if (dur === 0) {
      this.setEffectParams(effectId, targetParams);
      if (disableOnComplete) this.disableEffect(effectId);
      return true;
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const current = this.effectParams[effectId] || {};
    const fromParams = {};
    for (const [k, targetVal] of Object.entries(targetParams)) {
      if (k in current) {
        fromParams[k] = Array.isArray(current[k]) ? [...current[k]] : current[k];
      } else if (Array.isArray(targetVal)) {
        fromParams[k] = targetVal.map(() => 0);
      } else {
        fromParams[k] = 0;
      }
    }
    this._tweens = this._tweens || [];
    this._tweens.push({
      effectId: String(effectId),
      fromParams,
      targetParams: { ...targetParams },
      startTime: now,
      durationMs: dur,
      disableOnComplete: Boolean(disableOnComplete),
    });
    return true;
  }

  /**
   * Advances any active parameter tweens.
   * @param {number} [nowMs]
   */
  updateTweens(nowMs) {
    if (!this._tweens || this._tweens.length === 0) return;
    const now = Number.isFinite(nowMs)
      ? nowMs
      : typeof performance !== 'undefined'
        ? performance.now()
        : Date.now();
    const remaining = [];
    for (const tw of this._tweens) {
      const rawT = Math.min(1, Math.max(0, (now - tw.startTime) / tw.durationMs));
      // Smooth cubic ease-out
      const t = 1 - Math.pow(1 - rawT, 3);
      const next = {};
      for (const [k, targetVal] of Object.entries(tw.targetParams)) {
        const fromVal = tw.fromParams[k];
        if (Array.isArray(targetVal) && Array.isArray(fromVal)) {
          next[k] = targetVal.map((tv, i) => (fromVal[i] ?? 0) + (tv - (fromVal[i] ?? 0)) * t);
        } else if (Number.isFinite(Number(targetVal))) {
          const fv = Number(fromVal) || 0;
          next[k] = fv + (Number(targetVal) - fv) * t;
        }
      }
      this.setEffectParams(tw.effectId, next);
      if (rawT < 1) {
        remaining.push(tw);
      } else if (tw.disableOnComplete) {
        this.disableEffect(tw.effectId);
      }
    }
    this._tweens = remaining;
  }

  /**
   * Snapshots active effects and params for cutscene/mode teardown restoration.
   * @returns {{ activeEffects: Array<any>, effectParams: Record<string, any> }}
   */
  snapshot() {
    const paramsCopy = {};
    for (const [k, v] of Object.entries(this.effectParams || {})) {
      paramsCopy[k] = { ...v };
    }
    return {
      activeEffects: [...this.activeEffects],
      effectParams: paramsCopy,
    };
  }

  /**
   * Restores a previously captured post-effect snapshot.
   * @param {{ activeEffects: string[], effectParams: Record<string, any> }|null} snap
   */
  restore(snap) {
    if (!snap) return;
    this.activeEffects = Array.isArray(snap.activeEffects) ? [...snap.activeEffects] : [];
    this.effectParams = {};
    if (snap.effectParams && typeof snap.effectParams === 'object') {
      for (const [k, v] of Object.entries(snap.effectParams)) {
        this.effectParams[k] = { ...v };
      }
    }
    this._tweens = [];
  }

  /**
   * Clears all active effects.
   */
  clearEffects() {
    this.activeEffects = [];
    this.effectParams = {};
    this._tweens = [];
  }

  /**
   * Returns the active target framebuffer for scene rendering
   * (msaaFBO when MSAA is active, else sceneFBO if effects are active, else null).
   * @returns {WebGLFramebuffer|null}
   */
  getTargetFBO() {
    if (this.activeEffects.length === 0) return null;
    return this.msaaActive && this.msaaFBO ? this.msaaFBO : this.sceneFBO;
  }

  /**
   * Prepares the engine for scene rendering by binding the scene (or MSAA) FBO.
   */
  beginScene() {
    this.updateTweens();
    if (this.activeEffects.length === 0) {
      this._skippedBeginScene = true;
      return;
    }
    this._skippedBeginScene = false;
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.getTargetFBO());
    gl.viewport(0, 0, this.width, this.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  /**
   * Resolves the multisampled MSAA FBO into the sampleable scene FBO (color + depth).
   * @private
   */
  _resolveMsaaToScene() {
    resolveMsaaToScene(this);
  }

  /**
   * Returns true if any currently active post-processing shader samples `uDepthTexture`.
   * @private
   * @returns {boolean}
   */
  _activeEffectsNeedDepth() {
    for (let i = 0; i < this.activeEffects.length; i++) {
      const id = this.activeEffects[i];
      if (DEPTH_SAMPLING_EFFECTS.has(id)) return true;
      if (id === 'focalShift' && Number(this.effectParams.focalShift?.uUseDepth ?? 0) > 0.5) {
        return true;
      }
      const prog = this.programs[id];
      if (prog?.uniforms?.uDepthTexture !== undefined && prog.uniforms.uDepthTexture !== null) {
        return true;
      }
    }
    return false;
  }

  /**
   * Draws the full-screen quad using the currently bound program.
   * Uses a cached WebGL2 VAO when available to avoid per-pass attrib array toggling.
   * @private
   * @param {WebGLProgram} program
   */
  _drawFullscreenQuad(program) {
    const gl = this.gl;
    let aPosition = program.aPosition;
    if (typeof aPosition !== 'number') {
      aPosition = gl.getAttribLocation(program, 'aPosition');
      program.aPosition = aPosition;
    }
    if (this._quadVao && aPosition === 0 && typeof gl.bindVertexArray === 'function') {
      gl.bindVertexArray(this._quadVao);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      return;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
    for (let i = 0; i < 6; i++) {
      if (i !== aPosition) gl.disableVertexAttribArray?.(i);
    }
    if (aPosition >= 0) {
      gl.enableVertexAttribArray(aPosition);
      gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  /**
   * Executes the multi-mip Dual-Kawase bloom pyramid and composites onto `destFbo`.
   * @private
   * @param {WebGLTexture} sourceTex
   * @param {WebGLFramebuffer|null} destFbo
   * @returns {boolean} True if Dual-Kawase succeeded, false to fall back to single-pass bloom.
   */
  _runDualKawaseBloom(sourceTex, destFbo) {
    this._ensureBloomPrograms();
    return runDualKawaseBloomPass(this, sourceTex, destFbo);
  }

  /**
   * Binds scene depth texture and camera near/far uniforms if declared by a shader.
   * @private
   * @param {WebGLProgram} program
   */
  _bindDepthUniforms(program) {
    bindDepthUniforms(this, program);
  }

  /**
   * Completes scene rendering and applies active effects to the screen.
   * Resolves MSAA when active, executes multi-mip Dual-Kawase bloom, and
   * automatically applies HDR filmic tone mapping when HDR is active.
   * @param {number} timestamp - Current timestamp for animations.
   */
  endScene(timestamp) {
    executeEndScenePasses(this, timestamp);
  }

  /**
   * Uploads combined uniforms for the fused `finalComposite` pass.
   * @private
   */
  _uploadFusedTailUniforms(program, tailIds, autoToneMapAdded) {
    uploadFusedTailUniforms(this, program, tailIds, autoToneMapAdded);
  }

  /**
   * Sets effect-specific uniforms by merging co-located registry defaults with runtime overrides.
   * @private
   * @param {string} effectId - Effect ID.
   * @param {*} program - Program.
   * @param {Record<string, number|number[]>} [extraOverrides] - Optional transient uniform overrides.
   */
  _setEffectUniforms(effectId, program, extraOverrides = null) {
    setEffectUniforms(this, effectId, program, extraOverrides);
  }

  /**
   * @param {number} width - Width.
   * @param {number} height - Height.
   */
  handleResize(width, height) {
    this.width = Math.max(1, Math.floor(width || 1));
    this.height = Math.max(1, Math.floor(height || 1));
    this._setupFramebuffers();
  }

  /**
   * Releases post-processing FBOs, textures, buffers, and shader programs.
   */
  dispose() {
    const gl = this.gl;
    this._destroyFramebuffers();
    if (gl) {
      if (this._quadVao && typeof gl.deleteVertexArray === 'function') {
        gl.deleteVertexArray(this._quadVao);
      }
      if (this.quadBuffer) gl.deleteBuffer(this.quadBuffer);
      for (const program of Object.values(this.programs || {})) {
        if (program) gl.deleteProgram(program);
      }
      for (const program of Object.values(this._bloomPrograms || {})) {
        if (program) gl.deleteProgram(program);
      }
      if (this._finalCompositeProgram) gl.deleteProgram(this._finalCompositeProgram);
    }
    this._quadVao = null;
    this.quadBuffer = null;
    this.programs = {};
    this._bloomPrograms = { prefilter: null, downsample: null, upsample: null, composite: null };
    this._bloomCompileAttempted = false;
    this._finalCompositeProgram = null;
    this._finalCompositeAttempted = false;
    this.activeEffects = [];
    this.effectParams = {};
  }
}
