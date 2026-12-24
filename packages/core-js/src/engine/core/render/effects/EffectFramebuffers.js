/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * EffectFramebuffers — WebGL2 off-screen framebuffer, HDR (RGBA16F), MSAA,
 * sampleable depth texture, color-only ping-pong FBO, Dual-Kawase bloom mip chain,
 * and TBDR `invalidateFramebuffer` lifecycle helpers for `EffectManager`.
 */

import { debugError } from '../../../utils/debugLogger.js';

/**
 * Creates a 2D color texture with linear clamping for FBO attachments.
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {number} width
 * @param {number} height
 * @param {number} internalFormat
 * @param {number} format
 * @param {number} type
 * @returns {WebGLTexture}
 */
export function createColorTexture(gl, width, height, internalFormat, format, type) {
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
 * Releases all framebuffer, texture, and renderbuffer resources owned by an EffectManager.
 * @param {import('./EffectManager.js').default} mgr
 */
export function destroyEffectFramebuffers(mgr) {
  const gl = mgr.gl;
  if (!gl) return;
  if (mgr.sceneFBO) gl.deleteFramebuffer(mgr.sceneFBO);
  if (mgr.sceneTexture) gl.deleteTexture(mgr.sceneTexture);
  if (mgr.sceneDepthBuffer) gl.deleteRenderbuffer(mgr.sceneDepthBuffer);
  if (mgr.sceneDepthTexture) gl.deleteTexture(mgr.sceneDepthTexture);
  if (mgr.msaaFBO) gl.deleteFramebuffer(mgr.msaaFBO);
  if (mgr.msaaColorBuffer) gl.deleteRenderbuffer(mgr.msaaColorBuffer);
  if (mgr.msaaDepthBuffer) gl.deleteRenderbuffer(mgr.msaaDepthBuffer);
  if (mgr.pingPongFBO) gl.deleteFramebuffer(mgr.pingPongFBO);
  if (mgr.pingPongTexture) gl.deleteTexture(mgr.pingPongTexture);
  if (mgr.pingPongFBO2) gl.deleteFramebuffer(mgr.pingPongFBO2);
  if (mgr.pingPongTexture2) gl.deleteTexture(mgr.pingPongTexture2);
  for (const mip of mgr.bloomMips) {
    if (mip.fbo) gl.deleteFramebuffer(mip.fbo);
    if (mip.texture) gl.deleteTexture(mip.texture);
  }

  mgr.sceneFBO = null;
  mgr.sceneTexture = null;
  mgr.sceneDepthBuffer = null;
  mgr.sceneDepthTexture = null;
  mgr.msaaFBO = null;
  mgr.msaaColorBuffer = null;
  mgr.msaaDepthBuffer = null;
  mgr.pingPongFBO = null;
  mgr.pingPongTexture = null;
  mgr.pingPongFBO2 = null;
  mgr.pingPongTexture2 = null;
  mgr.bloomMips = [];
  mgr.hdrActive = false;
  mgr.msaaActive = false;
  mgr.msaaSamples = 0;
  mgr.hasDepthTexture = false;
}

/**
 * Detects WebGL2 and float-renderable HDR capabilities on the active GL context.
 * @param {import('./EffectManager.js').default} mgr
 */
export function detectEffectCapabilities(mgr) {
  const gl = mgr.gl;
  mgr.isWebGL2 =
    Boolean(gl) &&
    typeof gl.renderbufferStorageMultisample === 'function' &&
    typeof gl.blitFramebuffer === 'function';

  let hasColorFloatExt = false;
  if (mgr.isWebGL2 && typeof gl.getExtension === 'function') {
    hasColorFloatExt = Boolean(
      gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
    );
  }

  mgr.hdrSupported = Boolean(
    mgr.isWebGL2 &&
    hasColorFloatExt &&
    typeof gl.RGBA16F === 'number' &&
    typeof gl.HALF_FLOAT === 'number'
  );
}

/**
 * Creates and attaches a sampleable `DEPTH_COMPONENT24` texture to the currently bound scene FBO.
 * @param {import('./EffectManager.js').default} mgr
 * @param {number} width
 * @param {number} height
 */
export function attachEffectDepthTexture(mgr, width, height) {
  const gl = mgr.gl;
  if (mgr.sceneDepthBuffer) {
    gl.deleteRenderbuffer(mgr.sceneDepthBuffer);
    mgr.sceneDepthBuffer = null;
  }
  mgr.sceneDepthTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, mgr.sceneDepthTexture);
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
    mgr.sceneDepthTexture,
    0
  );
  mgr.hasDepthTexture = true;
}

/**
 * Lazily upgrades `sceneFBO` to a sampleable depth texture when a depth-sampling effect is enabled
 * under `lazyDepthTexture: true` (mobile profile).
 * @param {import('./EffectManager.js').default} mgr
 * @returns {boolean}
 */
export function ensureEffectDepthTexture(mgr) {
  if (mgr.hasDepthTexture || !mgr.sceneFBO || !mgr.isWebGL2) return mgr.hasDepthTexture;
  const gl = mgr.gl;
  if (
    typeof gl.DEPTH_COMPONENT24 !== 'number' ||
    typeof gl.DEPTH_COMPONENT !== 'number' ||
    typeof gl.UNSIGNED_INT !== 'number'
  ) {
    return false;
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, mgr.sceneFBO);
  attachEffectDepthTexture(mgr, mgr.width, mgr.height);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    if (mgr.sceneDepthTexture) gl.deleteTexture(mgr.sceneDepthTexture);
    mgr.sceneDepthTexture = null;
    mgr.hasDepthTexture = false;
    mgr.sceneDepthBuffer = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, mgr.sceneDepthBuffer);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, mgr.width, mgr.height);
    gl.framebufferRenderbuffer(
      gl.FRAMEBUFFER,
      gl.DEPTH_ATTACHMENT,
      gl.RENDERBUFFER,
      mgr.sceneDepthBuffer
    );
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return mgr.hasDepthTexture;
}

/**
 * Signals Apple/mobile TBDR GPUs to discard framebuffer attachments instead of flushing them to DRAM.
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {number} target
 * @param {number[]} attachments
 */
export function invalidateEffectFbo(gl, target, attachments) {
  if (typeof gl?.invalidateFramebuffer === 'function' && attachments?.length) {
    try {
      gl.invalidateFramebuffer(target, attachments);
    } catch {
      // Ignore on drivers/mocks that reject attachment arrays
    }
  }
}

/**
 * Sets up the framebuffers for off-screen rendering (HDR/LDR scene FBO,
 * sampleable depth texture on WebGL2, optional MSAA resolve FBO, ping-pong
 * FBOs, and Dual-Kawase bloom mip chain).
 * @param {import('./EffectManager.js').default} mgr
 */
export function setupEffectFramebuffers(mgr) {
  const gl = mgr.gl;
  if (!gl) return;
  const width = Math.max(1, Math.floor(mgr.width || 1));
  const height = Math.max(1, Math.floor(mgr.height || 1));
  mgr.width = width;
  mgr.height = height;

  destroyEffectFramebuffers(mgr);
  detectEffectCapabilities(mgr);

  const wantHdr = Boolean(mgr.pipelineConfig.hdr && mgr.hdrSupported);
  let internalFormat = wantHdr ? gl.RGBA16F : gl.RGBA;
  let format = gl.RGBA;
  let type = wantHdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  const canDepthTex = Boolean(
    mgr.isWebGL2 &&
    typeof gl.DEPTH_COMPONENT24 === 'number' &&
    typeof gl.DEPTH_COMPONENT === 'number' &&
    typeof gl.UNSIGNED_INT === 'number'
  );

  // 1. Create scene FBO (resolved target when MSAA is active, or direct target otherwise)
  mgr.sceneFBO = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, mgr.sceneFBO);

  mgr.sceneTexture = createColorTexture(gl, width, height, internalFormat, format, type);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, mgr.sceneTexture, 0);

  const wantDepthTex =
    canDepthTex && (!mgr.pipelineConfig.lazyDepthTexture || mgr._activeEffectsNeedDepth());
  if (wantDepthTex) {
    attachEffectDepthTexture(mgr, width, height);
  } else {
    mgr.sceneDepthBuffer = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, mgr.sceneDepthBuffer);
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
      mgr.sceneDepthBuffer
    );
    mgr.hasDepthTexture = false;
  }

  // Fallback to safe 8-bit RGBA + DEPTH_COMPONENT16 renderbuffer if HDR/depth texture FBO is incomplete
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    if (mgr.sceneTexture) gl.deleteTexture(mgr.sceneTexture);
    if (mgr.sceneDepthTexture) gl.deleteTexture(mgr.sceneDepthTexture);
    if (mgr.sceneDepthBuffer) gl.deleteRenderbuffer(mgr.sceneDepthBuffer);
    mgr.sceneDepthTexture = null;
    mgr.hasDepthTexture = false;

    internalFormat = gl.RGBA;
    format = gl.RGBA;
    type = gl.UNSIGNED_BYTE;
    mgr.hdrActive = false;

    mgr.sceneTexture = createColorTexture(gl, width, height, internalFormat, format, type);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      mgr.sceneTexture,
      0
    );

    mgr.sceneDepthBuffer = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, mgr.sceneDepthBuffer);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
    gl.framebufferRenderbuffer(
      gl.FRAMEBUFFER,
      gl.DEPTH_ATTACHMENT,
      gl.RENDERBUFFER,
      mgr.sceneDepthBuffer
    );
  } else {
    mgr.hdrActive = wantHdr;
  }

  // 2. Create optional WebGL2 MSAA FBO for antialiased 3D scene rendering
  if (mgr.isWebGL2 && mgr.pipelineConfig.msaaSamples > 1) {
    const maxSamples =
      typeof gl.MAX_SAMPLES === 'number' && typeof gl.getParameter === 'function'
        ? Number(gl.getParameter(gl.MAX_SAMPLES)) || 0
        : 0;
    const samples = Math.min(mgr.pipelineConfig.msaaSamples, maxSamples);
    if (samples > 1) {
      const msaaColorFormat = mgr.hdrActive ? gl.RGBA16F : gl.RGBA8 || gl.RGBA;
      const msaaDepthFormat = gl.DEPTH_COMPONENT24 || gl.DEPTH_COMPONENT16;
      mgr.msaaFBO = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, mgr.msaaFBO);

      mgr.msaaColorBuffer = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, mgr.msaaColorBuffer);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, msaaColorFormat, width, height);
      gl.framebufferRenderbuffer(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.RENDERBUFFER,
        mgr.msaaColorBuffer
      );

      mgr.msaaDepthBuffer = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, mgr.msaaDepthBuffer);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, msaaDepthFormat, width, height);
      gl.framebufferRenderbuffer(
        gl.FRAMEBUFFER,
        gl.DEPTH_ATTACHMENT,
        gl.RENDERBUFFER,
        mgr.msaaDepthBuffer
      );

      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
        mgr.msaaActive = true;
        mgr.msaaSamples = samples;
      } else {
        gl.deleteFramebuffer(mgr.msaaFBO);
        gl.deleteRenderbuffer(mgr.msaaColorBuffer);
        gl.deleteRenderbuffer(mgr.msaaDepthBuffer);
        mgr.msaaFBO = null;
        mgr.msaaColorBuffer = null;
        mgr.msaaDepthBuffer = null;
        mgr.msaaActive = false;
        mgr.msaaSamples = 0;
      }
    }
  }

  // 3. Create two color-only ping-pong FBOs (matching scene HDR/LDR format, no depth attachment)
  //    so post-processing passes never bind sceneFBO as a draw target while sampling sceneDepthTexture.
  mgr.pingPongFBO = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, mgr.pingPongFBO);

  mgr.pingPongTexture = createColorTexture(gl, width, height, internalFormat, format, type);
  gl.framebufferTexture2D(
    gl.FRAMEBUFFER,
    gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D,
    mgr.pingPongTexture,
    0
  );

  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    debugError('EffectManager', 'Ping-pong FBO 1 is incomplete');
  }

  mgr.pingPongFBO2 = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, mgr.pingPongFBO2);

  mgr.pingPongTexture2 = createColorTexture(gl, width, height, internalFormat, format, type);
  gl.framebufferTexture2D(
    gl.FRAMEBUFFER,
    gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D,
    mgr.pingPongTexture2,
    0
  );

  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    debugError('EffectManager', 'Ping-pong FBO 2 is incomplete');
  }

  // 4. Create Dual-Kawase bloom mip chain (half-res down to 1/16-res)
  if (mgr.pipelineConfig.dualKawaseBloom && width >= 4 && height >= 4) {
    const levels = Math.max(1, Math.min(6, mgr.pipelineConfig.bloomMipLevels || 4));
    let mipW = width;
    let mipH = height;
    for (let i = 0; i < levels; i++) {
      mipW = Math.max(1, Math.floor(mipW / 2));
      mipH = Math.max(1, Math.floor(mipH / 2));
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      const texture = createColorTexture(gl, mipW, mipH, internalFormat, format, type);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
        mgr.bloomMips.push({ fbo, texture, width: mipW, height: mipH });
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
