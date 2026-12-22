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
} from '../../shaders/effects/index.js';
import { linkGlProgram } from './ShaderManager.js';
import { PXSLTranspiler } from '../../shaders/pxsl/transpiler.js';
import { emitEngineTelemetry } from '../../utils/telemetry.js';
import { runDualKawaseBloomPass } from './DualKawaseBloom.js';
import { debugError, debugWarn } from '../../utils/debugLogger.js';

const HDR_LINEAR_EFFECTS = new Set(['lightShafts', 'bloom', 'focalShift']);
const FUSIBLE_TAIL_EFFECTS = new Set(['toneMap', 'colorGrade', 'vignette', 'filmGrain']);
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
   * @param {import('./RenderManager.js').default} renderManager - Reference to the RenderManager.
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
     * @type {{ hdr: boolean, msaaSamples: number, autoToneMap: boolean, toneMapMode: number, toneMapExposure: number, dualKawaseBloom: boolean, bloomMipLevels: number, lazyDepthTexture: boolean, focalShiftSamples: number, fuseFinalPass: boolean }}
     */
    this.pipelineConfig = {
      hdr: isMobileTier ? false : true,
      msaaSamples: isMobileTier || isBalancedTier ? 0 : 4,
      autoToneMap: true,
      toneMapMode: 0, // 0 = ACES Filmic, 1 = AgX, 2 = Reinhard
      toneMapExposure: 1.0,
      dualKawaseBloom: true,
      bloomMipLevels: isMobileTier ? 2 : isBalancedTier ? 3 : 4,
      lazyDepthTexture: Boolean(profile?.lazyDepthTexture),
      focalShiftSamples:
        profile?.focalShiftSamples ?? (isMobileTier ? 8 : isBalancedTier ? 16 : 24),
      fuseFinalPass: Boolean(isMobileTier || isBalancedTier),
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
      fuseFinalPass: profile.tier === 'mobile' || profile.tier === 'balanced',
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

  /**
   * Releases all framebuffer, texture, and renderbuffer resources.
   * @private
   */
  _destroyFramebuffers() {
    const gl = this.gl;
    if (!gl) return;
    if (this.sceneFBO) gl.deleteFramebuffer(this.sceneFBO);
    if (this.sceneTexture) gl.deleteTexture(this.sceneTexture);
    if (this.sceneDepthBuffer) gl.deleteRenderbuffer(this.sceneDepthBuffer);
    if (this.sceneDepthTexture) gl.deleteTexture(this.sceneDepthTexture);
    if (this.msaaFBO) gl.deleteFramebuffer(this.msaaFBO);
    if (this.msaaColorBuffer) gl.deleteRenderbuffer(this.msaaColorBuffer);
    if (this.msaaDepthBuffer) gl.deleteRenderbuffer(this.msaaDepthBuffer);
    if (this.pingPongFBO) gl.deleteFramebuffer(this.pingPongFBO);
    if (this.pingPongTexture) gl.deleteTexture(this.pingPongTexture);
    if (this.pingPongFBO2) gl.deleteFramebuffer(this.pingPongFBO2);
    if (this.pingPongTexture2) gl.deleteTexture(this.pingPongTexture2);
    for (const mip of this.bloomMips) {
      if (mip.fbo) gl.deleteFramebuffer(mip.fbo);
      if (mip.texture) gl.deleteTexture(mip.texture);
    }

    this.sceneFBO = null;
    this.sceneTexture = null;
    this.sceneDepthBuffer = null;
    this.sceneDepthTexture = null;
    this.msaaFBO = null;
    this.msaaColorBuffer = null;
    this.msaaDepthBuffer = null;
    this.pingPongFBO = null;
    this.pingPongTexture = null;
    this.pingPongFBO2 = null;
    this.pingPongTexture2 = null;
    this.bloomMips = [];
    this.hdrActive = false;
    this.msaaActive = false;
    this.msaaSamples = 0;
    this.hasDepthTexture = false;
  }

  /**
   * Creates a 2D color texture with linear clamping for FBO attachments.
   * @private
   * @param {number} width
   * @param {number} height
   * @param {number} internalFormat
   * @param {number} format
   * @param {number} type
   * @returns {WebGLTexture}
   */
  _createColorTexture(width, height, internalFormat, format, type) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, format, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  /**
   * Detects WebGL2 and float-renderable HDR capabilities on the active GL context.
   * @private
   */
  _detectCapabilities() {
    const gl = this.gl;
    this.isWebGL2 =
      Boolean(gl) &&
      typeof gl.renderbufferStorageMultisample === 'function' &&
      typeof gl.blitFramebuffer === 'function';

    let hasColorFloatExt = false;
    if (this.isWebGL2 && typeof gl.getExtension === 'function') {
      hasColorFloatExt = Boolean(
        gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
      );
    }

    this.hdrSupported = Boolean(
      this.isWebGL2 &&
      hasColorFloatExt &&
      typeof gl.RGBA16F === 'number' &&
      typeof gl.HALF_FLOAT === 'number'
    );
  }

  /**
   * Sets up the framebuffers for off-screen rendering (HDR/LDR scene FBO,
   * sampleable depth texture on WebGL2, optional MSAA resolve FBO, ping-pong
   * FBO, and Dual-Kawase bloom mip chain).
   * @private
   */
  _setupFramebuffers() {
    const gl = this.gl;
    if (!gl) return;
    const width = Math.max(1, Math.floor(this.width || 1));
    const height = Math.max(1, Math.floor(this.height || 1));
    this.width = width;
    this.height = height;

    this._destroyFramebuffers();
    this._detectCapabilities();

    const wantHdr = Boolean(this.pipelineConfig.hdr && this.hdrSupported);
    let internalFormat = wantHdr ? gl.RGBA16F : gl.RGBA;
    let format = gl.RGBA;
    let type = wantHdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    const canDepthTex = Boolean(
      this.isWebGL2 &&
      typeof gl.DEPTH_COMPONENT24 === 'number' &&
      typeof gl.DEPTH_COMPONENT === 'number' &&
      typeof gl.UNSIGNED_INT === 'number'
    );

    // 1. Create scene FBO (resolved target when MSAA is active, or direct target otherwise)
    this.sceneFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFBO);

    this.sceneTexture = this._createColorTexture(width, height, internalFormat, format, type);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      this.sceneTexture,
      0
    );

    const wantDepthTex =
      canDepthTex && (!this.pipelineConfig.lazyDepthTexture || this._activeEffectsNeedDepth());
    if (wantDepthTex) {
      this._attachDepthTexture(width, height);
    } else {
      this.sceneDepthBuffer = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.sceneDepthBuffer);
      gl.renderbufferStorage(
        gl.RENDERBUFFER,
        gl.DEPTH_COMPONENT24 || gl.DEPTH_COMPONENT16,
        width,
        height
      );
      gl.framebufferRenderbuffer(
        gl.FRAMEBUFFER,
        gl.DEPTH_ATTACHMENT,
        gl.RENDERBUFFER,
        this.sceneDepthBuffer
      );
      this.hasDepthTexture = false;
    }

    // Fallback to safe 8-bit RGBA + DEPTH_COMPONENT16 renderbuffer if HDR/depth texture FBO is incomplete
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      if (this.sceneTexture) gl.deleteTexture(this.sceneTexture);
      if (this.sceneDepthTexture) gl.deleteTexture(this.sceneDepthTexture);
      if (this.sceneDepthBuffer) gl.deleteRenderbuffer(this.sceneDepthBuffer);
      this.sceneDepthTexture = null;
      this.hasDepthTexture = false;

      internalFormat = gl.RGBA;
      format = gl.RGBA;
      type = gl.UNSIGNED_BYTE;
      this.hdrActive = false;

      this.sceneTexture = this._createColorTexture(width, height, internalFormat, format, type);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        this.sceneTexture,
        0
      );

      this.sceneDepthBuffer = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.sceneDepthBuffer);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
      gl.framebufferRenderbuffer(
        gl.FRAMEBUFFER,
        gl.DEPTH_ATTACHMENT,
        gl.RENDERBUFFER,
        this.sceneDepthBuffer
      );
    } else {
      this.hdrActive = wantHdr;
    }

    // 2. Create optional WebGL2 MSAA FBO for antialiased 3D scene rendering
    if (this.isWebGL2 && this.pipelineConfig.msaaSamples > 1) {
      const maxSamples =
        typeof gl.MAX_SAMPLES === 'number' && typeof gl.getParameter === 'function'
          ? Number(gl.getParameter(gl.MAX_SAMPLES)) || 0
          : 0;
      const samples = Math.min(this.pipelineConfig.msaaSamples, maxSamples);
      if (samples > 1) {
        const msaaColorFormat = this.hdrActive ? gl.RGBA16F : gl.RGBA8 || gl.RGBA;
        const msaaDepthFormat = gl.DEPTH_COMPONENT24 || gl.DEPTH_COMPONENT16;
        this.msaaFBO = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.msaaFBO);

        this.msaaColorBuffer = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, this.msaaColorBuffer);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, msaaColorFormat, width, height);
        gl.framebufferRenderbuffer(
          gl.FRAMEBUFFER,
          gl.COLOR_ATTACHMENT0,
          gl.RENDERBUFFER,
          this.msaaColorBuffer
        );

        this.msaaDepthBuffer = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, this.msaaDepthBuffer);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, msaaDepthFormat, width, height);
        gl.framebufferRenderbuffer(
          gl.FRAMEBUFFER,
          gl.DEPTH_ATTACHMENT,
          gl.RENDERBUFFER,
          this.msaaDepthBuffer
        );

        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
          this.msaaActive = true;
          this.msaaSamples = samples;
        } else {
          gl.deleteFramebuffer(this.msaaFBO);
          gl.deleteRenderbuffer(this.msaaColorBuffer);
          gl.deleteRenderbuffer(this.msaaDepthBuffer);
          this.msaaFBO = null;
          this.msaaColorBuffer = null;
          this.msaaDepthBuffer = null;
          this.msaaActive = false;
          this.msaaSamples = 0;
        }
      }
    }

    // 3. Create two color-only ping-pong FBOs (matching scene HDR/LDR format, no depth attachment)
    //    so post-processing passes never bind sceneFBO as a draw target while sampling sceneDepthTexture.
    this.pingPongFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pingPongFBO);

    this.pingPongTexture = this._createColorTexture(width, height, internalFormat, format, type);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      this.pingPongTexture,
      0
    );

    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      debugError('EffectManager', 'Ping-pong FBO 1 is incomplete');
    }

    this.pingPongFBO2 = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pingPongFBO2);

    this.pingPongTexture2 = this._createColorTexture(width, height, internalFormat, format, type);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      this.pingPongTexture2,
      0
    );

    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      debugError('EffectManager', 'Ping-pong FBO 2 is incomplete');
    }

    // 4. Create Dual-Kawase bloom mip chain (half-res down to 1/16-res)
    if (this.pipelineConfig.dualKawaseBloom && width >= 4 && height >= 4) {
      const levels = Math.max(1, Math.min(6, this.pipelineConfig.bloomMipLevels || 4));
      let mipW = width;
      let mipH = height;
      for (let i = 0; i < levels; i++) {
        mipW = Math.max(1, Math.floor(mipW / 2));
        mipH = Math.max(1, Math.floor(mipH / 2));
        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        const texture = this._createColorTexture(mipW, mipH, internalFormat, format, type);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
          this.bloomMips.push({ fbo, texture, width: mipW, height: mipH });
        } else {
          gl.deleteFramebuffer(fbo);
          gl.deleteTexture(texture);
          break;
        }
        if (mipW === 1 && mipH === 1) break;
      }
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /**
   * Creates and attaches a sampleable `DEPTH_COMPONENT24` texture to the currently bound scene FBO.
   * @private
   */
  _attachDepthTexture(width, height) {
    const gl = this.gl;
    if (this.sceneDepthBuffer) {
      gl.deleteRenderbuffer(this.sceneDepthBuffer);
      this.sceneDepthBuffer = null;
    }
    this.sceneDepthTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.sceneDepthTexture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.DEPTH_COMPONENT24,
      width,
      height,
      0,
      gl.DEPTH_COMPONENT,
      gl.UNSIGNED_INT,
      null
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST || gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST || gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.DEPTH_ATTACHMENT,
      gl.TEXTURE_2D,
      this.sceneDepthTexture,
      0
    );
    this.hasDepthTexture = true;
  }

  /**
   * Lazily upgrades `sceneFBO` to a sampleable depth texture when a depth-sampling effect is enabled
   * under `lazyDepthTexture: true` (mobile profile).
   * @private
   */
  _ensureDepthTexture() {
    if (this.hasDepthTexture || !this.sceneFBO || !this.isWebGL2) return this.hasDepthTexture;
    const gl = this.gl;
    if (
      typeof gl.DEPTH_COMPONENT24 !== 'number' ||
      typeof gl.DEPTH_COMPONENT !== 'number' ||
      typeof gl.UNSIGNED_INT !== 'number'
    ) {
      return false;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFBO);
    this._attachDepthTexture(this.width, this.height);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      if (this.sceneDepthTexture) gl.deleteTexture(this.sceneDepthTexture);
      this.sceneDepthTexture = null;
      this.hasDepthTexture = false;
      this.sceneDepthBuffer = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.sceneDepthBuffer);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, this.width, this.height);
      gl.framebufferRenderbuffer(
        gl.FRAMEBUFFER,
        gl.DEPTH_ATTACHMENT,
        gl.RENDERBUFFER,
        this.sceneDepthBuffer
      );
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return this.hasDepthTexture;
  }

  /**
   * Signals Apple/mobile TBDR GPUs to discard framebuffer attachments instead of flushing them to DRAM.
   * @private
   */
  _invalidateFbo(target, attachments) {
    const gl = this.gl;
    if (typeof gl?.invalidateFramebuffer === 'function' && attachments?.length) {
      try {
        gl.invalidateFramebuffer(target, attachments);
      } catch {
        // Ignore on drivers/mocks that reject attachment arrays
      }
    }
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
    if (!this.msaaActive || !this.msaaFBO || !this.sceneFBO) return;
    const gl = this.gl;
    if (typeof gl.blitFramebuffer !== 'function') return;

    const readTarget = gl.READ_FRAMEBUFFER || gl.FRAMEBUFFER;
    const drawTarget = gl.DRAW_FRAMEBUFFER || gl.FRAMEBUFFER;
    gl.bindFramebuffer(readTarget, this.msaaFBO);
    gl.bindFramebuffer(drawTarget, this.sceneFBO);
    gl.blitFramebuffer(
      0,
      0,
      this.width,
      this.height,
      0,
      0,
      this.width,
      this.height,
      gl.COLOR_BUFFER_BIT,
      gl.NEAREST || gl.LINEAR
    );
    const needDepth = this.hasDepthTexture && this._activeEffectsNeedDepth();
    if (needDepth) {
      gl.blitFramebuffer(
        0,
        0,
        this.width,
        this.height,
        0,
        0,
        this.width,
        this.height,
        gl.DEPTH_BUFFER_BIT,
        gl.NEAREST || gl.LINEAR
      );
    }
    // Apple/mobile TBDR: discard multisampled renderbuffer tile memory after resolving
    // so the GPU never flushes 4x MSAA buffers back to DRAM.
    const msaaAttachments = [];
    if (gl.COLOR_ATTACHMENT0 !== undefined) msaaAttachments.push(gl.COLOR_ATTACHMENT0);
    if (gl.DEPTH_ATTACHMENT !== undefined) msaaAttachments.push(gl.DEPTH_ATTACHMENT);
    this._invalidateFbo(readTarget, msaaAttachments);

    gl.bindFramebuffer(readTarget, null);
    gl.bindFramebuffer(drawTarget, null);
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
    const aPosition =
      typeof program.aPosition === 'number'
        ? program.aPosition
        : gl.getAttribLocation(program, 'aPosition');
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
    const gl = this.gl;
    const uniforms = program.uniforms || {};
    if (uniforms.uHasDepthTexture !== undefined && uniforms.uHasDepthTexture !== null) {
      gl.uniform1f(uniforms.uHasDepthTexture, this.hasDepthTexture ? 1.0 : 0.0);
    }
    if (
      this.hasDepthTexture &&
      this.sceneDepthTexture &&
      uniforms.uDepthTexture !== undefined &&
      uniforms.uDepthTexture !== null
    ) {
      const tex1 = gl.TEXTURE1 || gl.TEXTURE0 + 1;
      gl.activeTexture(tex1);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneDepthTexture);
      gl.uniform1i(uniforms.uDepthTexture, 1);
      gl.activeTexture(gl.TEXTURE0);
    }
    const cam = this.renderManager?.camera;
    if (uniforms.uCameraNear !== undefined && uniforms.uCameraNear !== null) {
      gl.uniform1f(uniforms.uCameraNear, cam?.zNear ?? 0.1);
    }
    if (uniforms.uCameraFar !== undefined && uniforms.uCameraFar !== null) {
      gl.uniform1f(uniforms.uCameraFar, cam?.zFar ?? 160.0);
    }
  }

  /**
   * Completes scene rendering and applies active effects to the screen.
   * Resolves MSAA when active, executes multi-mip Dual-Kawase bloom, and
   * automatically applies HDR filmic tone mapping when HDR is active.
   * @param {number} timestamp - Current timestamp for animations.
   */
  endScene(timestamp) {
    if (this._skippedBeginScene) {
      this._skippedBeginScene = false;
      return;
    }
    if (this.activeEffects.length === 0) return;

    const gl = this.gl;
    this._resolveMsaaToScene();

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    // Build effective pass queue: run linear HDR passes before toneMap, LDR passes after toneMap
    const autoToneMapAdded = Boolean(
      this.hdrActive &&
      this.pipelineConfig.autoToneMap &&
      !this.activeEffects.includes('toneMap') &&
      this.getEffectProgram('toneMap')
    );
    const hasToneMap =
      this.hdrActive && (autoToneMapAdded || this.activeEffects.includes('toneMap'));
    let passes;
    if (hasToneMap) {
      const withoutToneMap = this.activeEffects.filter(id => id !== 'toneMap');
      const hdrPasses = withoutToneMap.filter(id => HDR_LINEAR_EFFECTS.has(id));
      const ldrPasses = withoutToneMap.filter(id => !HDR_LINEAR_EFFECTS.has(id));
      passes = [...hdrPasses, 'toneMap', ...ldrPasses];
    } else {
      passes = [...this.activeEffects];
    }

    // Fuse 2+ consecutive tail effects from { toneMap, colorGrade, vignette, filmGrain } into 1 pass
    // on mobile/balanced tiers (or when explicitly enabled via `pipelineConfig.fuseFinalPass`).
    let fusedTailStart = passes.length;
    let fusedTail = null;
    if (this.pipelineConfig.fuseFinalPass) {
      for (let i = passes.length - 1; i >= 0; i--) {
        if (FUSIBLE_TAIL_EFFECTS.has(passes[i])) fusedTailStart = i;
        else break;
      }
      fusedTail = passes.length - fusedTailStart >= 2 ? passes.slice(fusedTailStart) : null;
      if (fusedTail) {
        const fusedProg = this._ensureFinalCompositeProgram();
        if (fusedProg) {
          passes = passes.slice(0, fusedTailStart);
          passes.push('__finalComposite__');
        }
      }
    }

    let useFirstPingPong = true;
    let currentSourceTex = this.sceneTexture;
    let prevSourceFbo = this.sceneFBO;

    for (let i = 0; i < passes.length; i++) {
      const effectId = passes[i];
      const isLast = i === passes.length - 1;
      const targetFbo = useFirstPingPong ? this.pingPongFBO : this.pingPongFBO2;
      const targetTex = useFirstPingPong ? this.pingPongTexture : this.pingPongTexture2;
      const destFbo = isLast ? null : targetFbo;

      // Fused final composite pass (toneMap + colorGrade + vignette + filmGrain)
      if (effectId === '__finalComposite__' && fusedTail) {
        const program = this._finalCompositeProgram;
        gl.bindFramebuffer(gl.FRAMEBUFFER, destFbo);
        gl.viewport(0, 0, this.width, this.height);
        gl.useProgram(program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, currentSourceTex);
        gl.uniform1i(program.uTexture, 0);
        gl.uniform1f(program.uTime, timestamp / 1000);
        this._uploadFusedTailUniforms(program, fusedTail, autoToneMapAdded);
        this._drawFullscreenQuad(program);
        if (prevSourceFbo && prevSourceFbo !== this.sceneFBO) {
          this._invalidateFbo(gl.FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]);
        }
        prevSourceFbo = destFbo;
        continue;
      }

      // Use multi-mip Dual-Kawase bloom pyramid when enabled and available
      if (
        effectId === 'bloom' &&
        this.pipelineConfig.dualKawaseBloom &&
        this._runDualKawaseBloom(currentSourceTex, destFbo)
      ) {
        if (!isLast) {
          currentSourceTex = targetTex;
          prevSourceFbo = targetFbo;
          useFirstPingPong = !useFirstPingPong;
        }
        continue;
      }

      // Render to screen if last, otherwise to color-only ping-pong target
      gl.bindFramebuffer(gl.FRAMEBUFFER, destFbo);
      gl.viewport(0, 0, this.width, this.height);

      const program = this.getEffectProgram(effectId);
      if (!program) {
        debugWarn('EffectManager', `EffectManager: No program for effect ${effectId}`);
        continue;
      }

      gl.useProgram(program);

      // Bind current source texture
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, currentSourceTex);
      gl.uniform1i(program.uTexture, 0);

      // Optional depth texture & frustum uniforms (focalShift depth DoF, lightShafts occlusion, SSAO)
      this._bindDepthUniforms(program);

      // Standard uniforms
      gl.uniform2f(program.uResolution, this.width, this.height);
      gl.uniform1f(program.uTime, timestamp / 1000);

      // Effect-specific uniforms (with implicit pipelineConfig overrides for auto toneMap & depth DoF)
      if (effectId === 'toneMap' && autoToneMapAdded && !this.effectParams.toneMap) {
        this._setEffectUniforms('toneMap', program, {
          uMode: this.pipelineConfig.toneMapMode,
          uExposure: this.pipelineConfig.toneMapExposure,
        });
      } else if (effectId === 'focalShift') {
        const extra = { uMaxSamples: this.pipelineConfig.focalShiftSamples ?? 24 };
        if (
          Number(this.effectParams.focalShift?.uUseDepth ?? 0) > 0.5 &&
          this.effectParams.focalShift?.uFocusDistance === undefined
        ) {
          extra.uFocusDistance = this.renderManager?.camera?.cameraDistance ?? 16.5;
        }
        this._setEffectUniforms('focalShift', program, extra);
      } else {
        this._setEffectUniforms(effectId, program);
      }

      this._drawFullscreenQuad(program);

      // Swap color-only ping-pong targets (never write back to sceneFBO, which owns sceneDepthTexture)
      if (!isLast) {
        currentSourceTex = targetTex;
        prevSourceFbo = targetFbo;
        useFirstPingPong = !useFirstPingPong;
      }
    }

    // Apple TBDR: discard sceneFBO depth once post-FX finished reading it
    // Use READ_FRAMEBUFFER so sceneFBO is never rebound as a draw target.
    if (
      this.sceneFBO &&
      gl.DEPTH_ATTACHMENT !== undefined &&
      typeof gl.invalidateFramebuffer === 'function'
    ) {
      const readTarget = gl.READ_FRAMEBUFFER || gl.FRAMEBUFFER;
      gl.bindFramebuffer(readTarget, this.sceneFBO);
      this._invalidateFbo(readTarget, [gl.DEPTH_ATTACHMENT]);
      gl.bindFramebuffer(readTarget, null);
    }

    if (typeof gl.bindVertexArray === 'function') {
      gl.bindVertexArray(null);
    }

    const tex1 = gl.TEXTURE1 || gl.TEXTURE0 + 1;
    gl.activeTexture(tex1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc?.(gl.SRC_ALPHA ?? 770, gl.ONE_MINUS_SRC_ALPHA ?? 771);
  }

  /**
   * Uploads combined uniforms for the fused `finalComposite` pass.
   * @private
   */
  _uploadFusedTailUniforms(program, tailIds, autoToneMapAdded) {
    const gl = this.gl;
    const u = program.uniforms || {};
    const hasTm = tailIds.includes('toneMap');
    const hasCg = tailIds.includes('colorGrade');
    const hasVig = tailIds.includes('vignette');
    const hasGrain = tailIds.includes('filmGrain');

    if (u.uApplyToneMap) gl.uniform1f(u.uApplyToneMap, hasTm ? 1.0 : 0.0);
    if (hasTm) {
      const def = this.registry.toneMap?.defaults || {};
      const ov = this.effectParams.toneMap || {};
      const mode =
        autoToneMapAdded && !this.effectParams.toneMap
          ? this.pipelineConfig.toneMapMode
          : (ov.uMode ?? def.uMode ?? 0);
      const exp =
        autoToneMapAdded && !this.effectParams.toneMap
          ? this.pipelineConfig.toneMapExposure
          : (ov.uExposure ?? def.uExposure ?? 1.0);
      const tint = ov.uTint ?? def.uTint ?? [1, 1, 1];
      if (u.uTmMode) gl.uniform1i(u.uTmMode, Math.trunc(Number(mode) || 0));
      if (u.uTmExposure) gl.uniform1f(u.uTmExposure, Number(exp) || 1.0);
      if (u.uTmGamma) gl.uniform1f(u.uTmGamma, Number(ov.uGamma ?? def.uGamma ?? 1.0));
      if (u.uTmContrast) gl.uniform1f(u.uTmContrast, Number(ov.uContrast ?? def.uContrast ?? 1.0));
      if (u.uTmSaturation)
        gl.uniform1f(u.uTmSaturation, Number(ov.uSaturation ?? def.uSaturation ?? 1.0));
      if (u.uTmTint)
        gl.uniform3f(u.uTmTint, Number(tint[0]) || 1, Number(tint[1]) || 1, Number(tint[2]) || 1);
    }

    if (u.uApplyColorGrade) gl.uniform1f(u.uApplyColorGrade, hasCg ? 1.0 : 0.0);
    if (hasCg) {
      const def = this.registry.colorGrade?.defaults || {};
      const ov = this.effectParams.colorGrade || {};
      const tint = ov.uTint ?? def.uTint ?? [1, 1, 1];
      const fCol = ov.uFlashColor ?? def.uFlashColor ?? [1, 1, 1];
      if (u.uCgTint)
        gl.uniform3f(u.uCgTint, Number(tint[0]) || 1, Number(tint[1]) || 1, Number(tint[2]) || 1);
      if (u.uCgExposure) gl.uniform1f(u.uCgExposure, Number(ov.uExposure ?? def.uExposure ?? 1.0));
      if (u.uCgContrast) gl.uniform1f(u.uCgContrast, Number(ov.uContrast ?? def.uContrast ?? 1.0));
      if (u.uCgSaturation)
        gl.uniform1f(u.uCgSaturation, Number(ov.uSaturation ?? def.uSaturation ?? 1.0));
      if (u.uCgFlash) gl.uniform1f(u.uCgFlash, Number(ov.uFlash ?? def.uFlash ?? 0.0));
      if (u.uCgFlashColor)
        gl.uniform3f(
          u.uCgFlashColor,
          Number(fCol[0]) || 1,
          Number(fCol[1]) || 1,
          Number(fCol[2]) || 1
        );
    }

    if (u.uApplyVignette) gl.uniform1f(u.uApplyVignette, hasVig ? 1.0 : 0.0);
    if (hasVig) {
      const def = this.registry.vignette?.defaults || {};
      const ov = this.effectParams.vignette || {};
      if (u.uVigIntensity)
        gl.uniform1f(u.uVigIntensity, Number(ov.uIntensity ?? def.uIntensity ?? 0.5));
      if (u.uVigSoftness)
        gl.uniform1f(u.uVigSoftness, Number(ov.uSoftness ?? def.uSoftness ?? 0.5));
    }

    if (u.uApplyFilmGrain) gl.uniform1f(u.uApplyFilmGrain, hasGrain ? 1.0 : 0.0);
    if (hasGrain) {
      const def = this.registry.filmGrain?.defaults || {};
      const ov = this.effectParams.filmGrain || {};
      if (u.uGrainIntensity)
        gl.uniform1f(u.uGrainIntensity, Number(ov.uIntensity ?? def.uIntensity ?? 0.25));
    }
  }

  /**
   * Sets effect-specific uniforms by merging co-located registry defaults with runtime overrides.
   * @private
   * @param {string} effectId - Effect ID.
   * @param {*} program - Program.
   * @param {Record<string, number|number[]>} [extraOverrides] - Optional transient uniform overrides.
   */
  _setEffectUniforms(effectId, program, extraOverrides = null) {
    const gl = this.gl;
    const uniforms = program.uniforms || {};
    const types = program.uniformTypes || {};
    const defaults = this.registry?.[effectId]?.defaults || {};
    const overrides = this.effectParams?.[effectId] || {};
    const merged = extraOverrides
      ? { ...defaults, ...overrides, ...extraOverrides }
      : { ...defaults, ...overrides };

    for (const [key, val] of Object.entries(merged)) {
      const loc = uniforms[key];
      if (loc === undefined || loc === null) continue;
      const type = types[key] || 'float';
      if (type === 'int') {
        if (Number.isFinite(Number(val))) gl.uniform1i(loc, Math.trunc(Number(val)));
      } else if (type === 'vec2' && Array.isArray(val) && val.length >= 2) {
        gl.uniform2f(loc, Number(val[0]) || 0, Number(val[1]) || 0);
      } else if (type === 'vec3' && Array.isArray(val) && val.length >= 3) {
        gl.uniform3f(loc, Number(val[0]) || 0, Number(val[1]) || 0, Number(val[2]) || 0);
      } else if (type === 'vec4' && Array.isArray(val) && val.length >= 4) {
        gl.uniform4f(
          loc,
          Number(val[0]) || 0,
          Number(val[1]) || 0,
          Number(val[2]) || 0,
          Number(val[3]) || 0
        );
      } else if (Number.isFinite(Number(val))) {
        gl.uniform1f(loc, Number(val));
      }
    }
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
