/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { create, lookAt, mul, normalize } from '../../../utils/math/matrix4.js';
import PixelVfxShadowRenderer from '../effects/PixelVfxShadowRenderer.js';
import { debugWarn } from '../../../utils/debugLogger.js';

/** Default shadow texture unit (TEXTURE0 = albedo/diffuse, TEXTURE1 = tile overlay). */
export const SHADOW_TEXTURE_UNIT = 2;

/**
 * Creates an OpenGL/WebGL column-major orthographic projection matrix.
 * Maps `[left, right] x [bottom, top] x [-near, -far]` into `[-1, 1]^3`.
 * @param {number} left
 * @param {number} right
 * @param {number} bottom
 * @param {number} top
 * @param {number} near
 * @param {number} far
 * @returns {Float32Array}
 */
export function createOrthoMatrix(left, right, bottom, top, near, far, out = null) {
  const m = out || new Float32Array(16);
  if (out) m.fill(0);
  const rl = 1 / (right - left || 1);
  const tb = 1 / (top - bottom || 1);
  const fn = 1 / (far - near || 1);
  m[0] = 2 * rl;
  m[5] = 2 * tb;
  m[10] = -2 * fn;
  m[12] = -(right + left) * rl;
  m[13] = -(top + bottom) * tb;
  m[14] = -(far + near) * fn;
  m[15] = 1;
  return m;
}

/**
 * ShadowManager - Manages directional shadow mapping for the PixoSpritz WebGL2 renderer.
 *
 * Renders a depth-only shadow map from the directional sun/moon light (`atmosphere.sunDirection`)
 * using a texel-snapped orthographic frustum fitted to the active zone and camera focus,
 * supporting alpha-tested billboarding sprites, 3D objects, and chunked tile geometry.
 */
export default class ShadowManager {
  /**
   * @param {import('../RenderManager.js').default} renderManager
   */
  constructor(renderManager) {
    /** @type {import('../RenderManager.js').default} */
    this.renderManager = renderManager;
    /** @type {import('../../index.js').default} */
    this.engine = renderManager.engine;

    /** @type {WebGLFramebuffer|null} */
    this.shadowFBO = null;
    /** @type {WebGLTexture|null} */
    this.shadowTexture = null;
    /** @type {boolean} */
    this.initialized = false;
    /** @type {boolean} */
    this.supported = false;
    /** @type {boolean} */
    this.passRenderedThisFrame = false;

    /** @type {Float32Array} */
    this.lightViewMatrix = create();
    /** @type {Float32Array} */
    this.lightProjMatrix = create();
    /** @type {Float32Array} */
    this.lightSpaceMatrix = create();
    /** @type {Array<{ view: Float32Array, proj: Float32Array, matrix: Float32Array, halfExtent: number }>} */
    this.cascadeMatrices = [];

    /**
     * Shadow configuration (tunable per-zone via `atmosphere.shadows` or `engine.setShadows()`).
     */
    const profile = renderManager?.engine?.performanceProfile || null;
    const isMobileTier = profile?.tier === 'mobile';
    const isBalancedTier = profile?.tier === 'balanced';
    this.config = {
      enabled: true,
      resolution: profile?.shadowResolution ?? (isMobileTier || isBalancedTier ? 1024 : 2048),
      depthFormat: profile?.shadowDepthFormat ?? (isMobileTier ? '16' : '24'),
      updateInterval: profile?.shadowUpdateInterval ?? (isMobileTier ? 2 : 1),
      pcfQuality: profile?.shadowQuality ?? (isMobileTier ? 0.0 : isBalancedTier ? 1.0 : 2.0),
      cascades: 1,
      cascadeSplitRatio: 0.35,
      texelSnap: true,
      bias: 0.0015,
      normalBias: 0.035,
      billboardOffset: 0.45,
      strength: 0.65,
      ambientOcclusion: 0.28,
      softness: 1.0,
      frustumHalfSize: 24.0,
      polygonOffsetFactor: 1.5,
      polygonOffsetUnits: 2.0,
      castFromTerrain: true,
      castFromObjects: true,
      castFromSprites: true,
      /** Sprite shadow style: 'directional' (depth shadow map) or 'pixel-vfx' (PixelVfxBuffer ground shadow). */
      spriteShadowMode: 'directional',
      /** Tuning options for 'pixel-vfx' sprite shadows. */
      pixelVfx: {
        resolution: 32,
        dither: true,
        pulse: true,
        color: null,
        maxStretch: 1.65,
      },
      /** Phase 2B: Always-on subtle ground contact shadow under sprites in directional mode. */
      contactShadow: {
        enabled: true,
        strength: 0.35,
        dither: true,
      },
    };

    /** @type {PixelVfxShadowRenderer} */
    this.pixelVfxRenderer = new PixelVfxShadowRenderer(this);

    this._lastUploadedFrame = -1;
    this._currentSunDir = [0.45, -0.55, 0.72];
    this._scratchCenter = [0, 0, 0];
    this._scratchEye = [0, 0, 0];
    this._scratchUp = [0, 0, 1];
    this._scratchFocus = [0, 0, 0];
    this._lastRenderedLightHash = '';
  }

  /**
   * Applies a resolved device performance profile to shadow mapping.
   * Rebuilds the depth FBO if resolution or depth format changes.
   * @param {object} profile
   */
  applyPerformanceProfile(profile) {
    if (!profile || typeof profile !== 'object') return;
    const prevRes = this.config.resolution;
    const prevFmt = this.config.depthFormat;
    this.config.resolution = profile.shadowResolution ?? prevRes;
    this.config.depthFormat = profile.shadowDepthFormat ?? prevFmt;
    this.config.updateInterval = profile.shadowUpdateInterval ?? 1;
    this.config.pcfQuality = profile.shadowQuality ?? 2.0;
    if (
      this.initialized &&
      (prevRes !== this.config.resolution || prevFmt !== this.config.depthFormat)
    ) {
      this.init();
    }
  }

  /**
   * On mobile tiers (`updateInterval > 1`), skips re-rendering the shadow depth map on
   * intermediate frames when the shadow map has already been rendered at least once.
   * @param {number} [frameCount=0]
   * @returns {boolean}
   */
  shouldSkipPass(frameCount = 0) {
    const interval = Math.max(1, Math.trunc(this.config.updateInterval || 1));
    if (interval <= 1 || !this.passRenderedThisFrame || !this.shadowTexture) return false;
    return frameCount % interval !== 0;
  }

  /**
   * Initializes the WebGL2 depth-only framebuffer and depth texture for shadow mapping.
   * sets `this.supported = false` if the context does not support depth FBOs.
   * @returns {boolean}
   */
  init() {
    const gl = this.engine?.gl;
    if (!gl) {
      this.supported = false;
      this.initialized = false;
      return false;
    }

    this._deleteBuffers(gl);

    const maxTex =
      typeof gl.getParameter === 'function' && gl.MAX_TEXTURE_SIZE
        ? gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048
        : 2048;
    const reqRes = Math.max(256, Math.min(maxTex, Math.floor(this.config.resolution || 2048)));
    this.config.resolution = reqRes;

    try {
      this.shadowFBO = gl.createFramebuffer();
      this.shadowTexture = gl.createTexture();
      this.renderManager?.stats?.trackTexture?.();

      gl.bindTexture(gl.TEXTURE_2D, this.shadowTexture);

      // WebGL2 core depth texture format (16-bit on mobile tier to halve TBDR bandwidth)
      const use16 = this.config.depthFormat === '16';
      const internalFormat = use16
        ? (gl.DEPTH_COMPONENT16 ?? 0x81a5)
        : (gl.DEPTH_COMPONENT24 ?? 0x81a6);
      const format = gl.DEPTH_COMPONENT ?? 0x1902;
      const type = use16 ? (gl.UNSIGNED_SHORT ?? 0x1403) : (gl.UNSIGNED_INT ?? 0x1405);
      const depthAttachment = gl.DEPTH_ATTACHMENT ?? 0x8d00;

      gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, reqRes, reqRes, 0, format, type, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        depthAttachment,
        gl.TEXTURE_2D,
        this.shadowTexture,
        0
      );

      // Depth-only framebuffer: explicitly disable color draw/read buffers in WebGL2
      if (typeof gl.drawBuffers === 'function') {
        gl.drawBuffers([gl.NONE ?? 0]);
      }
      if (typeof gl.readBuffer === 'function') {
        gl.readBuffer(gl.NONE ?? 0);
      }

      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      const complete = gl.FRAMEBUFFER_COMPLETE ?? 36053;
      this.supported = status === complete;
      if (!this.supported) {
        debugWarn(
          'ShadowManager',
          'ShadowManager: Shadow FBO is incomplete, disabling shadows:',
          status
        );
        this._deleteBuffers(gl);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      this.initialized = this.supported;
      return this.supported;
    } catch (err) {
      debugWarn('ShadowManager', 'ShadowManager: Failed to initialize shadow map FBO:', err);
      this._deleteBuffers(gl);
      this.supported = false;
      this.initialized = false;
      return false;
    }
  }

  /**
   * Updates shadow configuration options at runtime. Rebuilds FBO if resolution changed.
   * @param {Partial<typeof this.config>} [options={}]
   */
  configure(options = {}) {
    if (!options || typeof options !== 'object') return;
    const prevRes = this.config.resolution;
    const next = { ...this.config };

    if (options.enabled !== undefined) next.enabled = Boolean(options.enabled);
    if (Number.isFinite(Number(options.resolution))) {
      next.resolution = Math.max(256, Math.min(4096, Math.floor(Number(options.resolution))));
    }
    if (Number.isFinite(Number(options.bias))) next.bias = Math.max(0, Number(options.bias));
    if (Number.isFinite(Number(options.normalBias))) {
      next.normalBias = Math.max(0, Number(options.normalBias));
    }
    if (Number.isFinite(Number(options.billboardOffset))) {
      next.billboardOffset = Math.max(0, Number(options.billboardOffset));
    }
    if (Number.isFinite(Number(options.strength))) {
      next.strength = Math.max(0, Math.min(1, Number(options.strength)));
    }
    if (Number.isFinite(Number(options.ambientOcclusion))) {
      next.ambientOcclusion = Math.max(0, Math.min(0.85, Number(options.ambientOcclusion)));
    }
    if (Number.isFinite(Number(options.softness))) {
      next.softness = Math.max(0, Math.min(3, Number(options.softness)));
    }
    if (Number.isFinite(Number(options.frustumHalfSize))) {
      next.frustumHalfSize = Math.max(4, Number(options.frustumHalfSize));
    }
    if (Number.isFinite(Number(options.cascades))) {
      next.cascades = Math.max(1, Math.min(2, Math.floor(Number(options.cascades))));
    }
    if (Number.isFinite(Number(options.cascadeSplitRatio))) {
      next.cascadeSplitRatio = Math.max(0.15, Math.min(0.65, Number(options.cascadeSplitRatio)));
    }
    if (options.texelSnap !== undefined) {
      next.texelSnap = Boolean(options.texelSnap);
    }
    if (options.castFromTerrain !== undefined) {
      next.castFromTerrain = Boolean(options.castFromTerrain);
    }
    if (options.castFromObjects !== undefined) {
      next.castFromObjects = Boolean(options.castFromObjects);
    }
    if (options.castFromSprites !== undefined) {
      next.castFromSprites = Boolean(options.castFromSprites);
    }
    if (options.spriteShadowMode === 'directional' || options.spriteShadowMode === 'pixel-vfx') {
      next.spriteShadowMode = options.spriteShadowMode;
    }
    if (options.pixelVfx && typeof options.pixelVfx === 'object') {
      const pv = { ...(this.config.pixelVfx || {}) };
      if (Number.isFinite(Number(options.pixelVfx.resolution))) {
        pv.resolution = Math.max(16, Math.min(64, Math.floor(Number(options.pixelVfx.resolution))));
      }
      if (options.pixelVfx.dither !== undefined) pv.dither = Boolean(options.pixelVfx.dither);
      if (options.pixelVfx.pulse !== undefined) pv.pulse = Boolean(options.pixelVfx.pulse);
      if (options.pixelVfx.color === null || Array.isArray(options.pixelVfx.color)) {
        pv.color = options.pixelVfx.color;
      }
      if (Number.isFinite(Number(options.pixelVfx.maxStretch))) {
        pv.maxStretch = Math.max(1.0, Math.min(3.0, Number(options.pixelVfx.maxStretch)));
      }
      next.pixelVfx = pv;
    }
    if (options.contactShadow && typeof options.contactShadow === 'object') {
      const cs = { ...(this.config.contactShadow || {}) };
      if (options.contactShadow.enabled !== undefined) {
        cs.enabled = Boolean(options.contactShadow.enabled);
      }
      if (Number.isFinite(Number(options.contactShadow.strength))) {
        cs.strength = Math.max(0, Math.min(1, Number(options.contactShadow.strength)));
      }
      if (options.contactShadow.dither !== undefined) {
        cs.dither = Boolean(options.contactShadow.dither);
      }
      next.contactShadow = cs;
    }

    this.config = next;
    if (this.initialized && prevRes !== this.config.resolution && this.engine?.gl) {
      this.init();
    }
  }

  /**
   * Convenience toggle for enabling or disabling shadow mapping.
   * @param {boolean} enabled
   */
  setEnabled(enabled) {
    this.config.enabled = Boolean(enabled);
  }

  /**
   * Returns the active sprite shadow rendering mode ('directional' or 'pixel-vfx').
   * @returns {'directional'|'pixel-vfx'}
   */
  getSpriteShadowMode() {
    return this.config.spriteShadowMode === 'pixel-vfx' ? 'pixel-vfx' : 'directional';
  }

  /**
   * Returns true if sprites should cast into the directional depth shadow map.
   * @returns {boolean}
   */
  shouldSpritesCastDepthShadow() {
    return this.config.castFromSprites !== false && this.getSpriteShadowMode() !== 'pixel-vfx';
  }

  /**
   * Returns true if sprites should render pixel-art VFX ground shadows via PixelVfxShadowRenderer.
   * @returns {boolean}
   */
  isPixelVfxSpriteShadowActive() {
    return (
      this.config.enabled !== false &&
      this.config.castFromSprites !== false &&
      this.getSpriteShadowMode() === 'pixel-vfx'
    );
  }

  /**
   * Renders a pixel-art VFX ground shadow for a sprite when 'pixel-vfx' mode is active.
   * @param {import('../../scene/Sprite.js').default} sprite
   * @returns {boolean}
   */
  drawPixelVfxSpriteShadow(sprite) {
    if (!this.isPixelVfxSpriteShadowActive()) return false;
    return this.pixelVfxRenderer?.drawSpriteShadow?.(sprite) ?? false;
  }

  /**
   * Returns true when grounded sprite contact shadows should render in directional shadow mode.
   * @returns {boolean}
   */
  isContactShadowActive() {
    return (
      this.config.enabled !== false &&
      this.config.castFromSprites !== false &&
      this.config.contactShadow?.enabled !== false &&
      !this.isPixelVfxSpriteShadowActive()
    );
  }

  /**
   * Draws a tight grounded contact shadow directly beneath a sprite's feet.
   * @param {import('../../scene/Sprite.js').default} sprite
   * @returns {boolean}
   */
  drawSpriteContactShadow(sprite) {
    if (!this.isContactShadowActive() || !this.pixelVfxRenderer?.drawSpriteShadow) return false;
    const prevStrength = this.config.strength;
    const prevStretch = this.config.pixelVfx?.maxStretch;
    const prevDither = this.config.pixelVfx?.dither;
    try {
      this.config.strength = this.config.contactShadow?.strength ?? 0.35;
      if (this.config.pixelVfx) {
        this.config.pixelVfx.maxStretch = 1.15;
        this.config.pixelVfx.dither = this.config.contactShadow?.dither !== false;
      }
      return Boolean(this.pixelVfxRenderer.drawSpriteShadow(sprite));
    } finally {
      this.config.strength = prevStrength;
      if (this.config.pixelVfx) {
        this.config.pixelVfx.maxStretch = prevStretch;
        this.config.pixelVfx.dither = prevDither;
      }
    }
  }

  /**
   * Returns true if shadows are enabled, initialized, and active for the current lighting state.
   * @returns {boolean}
   */
  isActive() {
    if (!this.config.enabled || !this.supported || !this.initialized) return false;
    const rm = this.renderManager;
    const shadowProg = rm?.effectPrograms?.['shadow'];
    if (!shadowProg) return false;
    const atm = rm.atmosphere || {};
    const sunIntensity = atm.sunIntensity ?? 0.45;
    if (sunIntensity <= 0.01) return false;
    const rawDir = atm.sunDirection || [0.45, -0.55, 0.72];
    const dir = normalize(rawDir);
    if (dir[2] <= 0.05) return false;
    return true;
  }

  /**
   * Computes the horizontal yaw angle (in degrees, matching `Sprite.draw`'s rotation around `[0,0,-1]`)
   * so that a billboarding sprite quad faces directly toward the directional light during the shadow pass.
   * @param {number} [fallbackYawDeg=0]
   * @returns {number}
   */
  getLightYawDeg(fallbackYawDeg = 0) {
    const dir = this._currentSunDir || [0.45, -0.55, 0.72];
    const horizLen = Math.hypot(dir[0], dir[1]);
    if (horizLen < 1e-4) return fallbackYawDeg;
    return (Math.atan2(dir[0], dir[1]) * 180) / Math.PI;
  }

  /**
   * Computes the texel-snapped orthographic light-space view-projection matrix
   * fitted to the active zone bounds and camera focus target.
   * @returns {Float32Array}
   */
  computeLightSpaceMatrix() {
    const rm = this.renderManager;
    const atm = rm?.atmosphere || {};
    const sunDir = normalize(atm.sunDirection || [0.45, -0.55, 0.72]);
    this._currentSunDir = sunDir;

    // Determine focus center and half-extent from active zone + camera focus
    const zone = this.engine?.spritz?.world?.currentZone || null;
    const cam = rm?.camera;

    let centerX = 0;
    let centerY = 0;
    let centerZ = 0;
    let halfExtent = this.config.frustumHalfSize || 24.0;

    if (zone && Array.isArray(zone.size) && zone.size.length >= 2) {
      const bx = zone.bounds?.[0] ?? 0;
      const by = zone.bounds?.[1] ?? 0;
      const w = zone.size[0] || 16;
      const h = zone.size[1] || 16;
      const zoneCenterX = bx + w * 0.5;
      const zoneCenterY = by + h * 0.5;
      const zoneHalfDiag = Math.hypot(w, h) * 0.5 + 3.0;

      if (zoneHalfDiag <= halfExtent) {
        // Small/medium map fits completely inside the shadow frustum for maximum texel density
        centerX = zoneCenterX;
        centerY = zoneCenterY;
        halfExtent = Math.max(8.0, zoneHalfDiag);
      } else {
        // Large map: follow camera focus/look-at point
        const target = this._getCameraFocusPoint(cam, zoneCenterX, zoneCenterY);
        centerX = target[0];
        centerY = target[1];
        centerZ = target[2];
      }
    } else if (cam) {
      const target = this._getCameraFocusPoint(cam, 0, 0);
      centerX = target[0];
      centerY = target[1];
      centerZ = target[2];
    }

    const lightDist = halfExtent * 2.0 + 24.0;
    const near = 0.5;
    const far = lightDist * 2.0 + 36.0;

    const up = this._scratchUp;
    if (Math.abs(sunDir[2]) > 0.98) {
      up[0] = 0;
      up[1] = 1;
      up[2] = 0;
    } else {
      up[0] = 0;
      up[1] = 0;
      up[2] = 1;
    }
    const initialCenter = this._scratchCenter;
    initialCenter[0] = centerX;
    initialCenter[1] = centerY;
    initialCenter[2] = centerZ;
    const initialEye = this._scratchEye;
    initialEye[0] = centerX + sunDir[0] * lightDist;
    initialEye[1] = centerY + sunDir[1] * lightDist;
    initialEye[2] = centerZ + sunDir[2] * lightDist;

    const view = lookAt(initialEye, initialCenter, up);
    const proj = createOrthoMatrix(
      -halfExtent,
      halfExtent,
      -halfExtent,
      halfExtent,
      near,
      far,
      this.lightProjMatrix
    );

    // Exact clip-space origin texel snapping eliminates sub-texel shadow shimmer on camera pan
    const res = this.config.resolution || 2048;
    let combined = mul(proj, view);
    if (this.config.texelSnap !== false && res > 0) {
      const halfRes = res * 0.5;
      const shadowOriginX = combined[12] * halfRes;
      const shadowOriginY = combined[13] * halfRes;
      const roundOffsetX = (Math.round(shadowOriginX) - shadowOriginX) / halfRes;
      const roundOffsetY = (Math.round(shadowOriginY) - shadowOriginY) / halfRes;
      proj[12] += roundOffsetX;
      proj[13] += roundOffsetY;
      combined = mul(proj, view);
    }

    this.lightViewMatrix = view;
    this.lightProjMatrix = proj;
    if (combined instanceof Float32Array) {
      this.lightSpaceMatrix = combined;
    } else {
      for (let i = 0; i < 16; i++) this.lightSpaceMatrix[i] = combined[i];
    }

    // Only allocate/compute cascade matrices when multi-cascade shadows are enabled
    if (this.config.cascades === 2) {
      this.computeCascadeMatrices(sunDir, initialCenter, halfExtent);
    }

    return this.lightSpaceMatrix;
  }

  /**
   * Computes texel-snapped light-space matrices for 1 or 2 directional shadow cascades.
   * Cascade 0 covers the tight camera-focus near region for crisp sprite shadows;
   * Cascade 1 covers the full zone extent.
   * @param {number[]} [sunDir]
   * @param {number[]} [center]
   * @param {number} [farHalfExtent]
   * @returns {Array<{ view: Float32Array, proj: Float32Array, matrix: Float32Array, halfExtent: number }>}
   */
  computeCascadeMatrices(sunDir = null, center = null, farHalfExtent = null) {
    const dir = sunDir || this._currentSunDir || [0.45, -0.55, 0.72];
    const c = center || this._getCameraFocusPoint(this.renderManager?.camera, 0, 0);
    const fullExtent = farHalfExtent || this.config.frustumHalfSize || 24.0;
    const count = this.config.cascades === 2 ? 2 : 1;
    const split = this.config.cascadeSplitRatio ?? 0.35;
    const extents = count === 2 ? [Math.max(4.0, fullExtent * split), fullExtent] : [fullExtent];
    const up = Math.abs(dir[2]) > 0.98 ? [0, 1, 0] : [0, 0, 1];
    const res = this.config.resolution || 2048;
    const halfRes = res * 0.5;
    const snap = this.config.texelSnap !== false;
    const q = v => Math.round((Number(v) || 0) * 10000);
    const cacheKey = `${q(dir[0])},${q(dir[1])},${q(dir[2])}|${q(c[0])},${q(c[1])},${q(c[2])}|${q(fullExtent)}|${count}|${q(split)}|${res}|${snap ? 1 : 0}`;
    if (this._lastCascadeKey === cacheKey && this.cascadeMatrices.length === count) {
      return this.cascadeMatrices;
    }
    this._lastCascadeKey = cacheKey;

    if (!this._cascadeScratchEye) this._cascadeScratchEye = [0, 0, 0];
    if (!this._cascadePool) this._cascadePool = [];
    while (this._cascadePool.length < count) {
      this._cascadePool.push({
        view: create(),
        proj: create(),
        matrix: create(),
        halfExtent: fullExtent,
      });
    }

    const eye = this._cascadeScratchEye;
    const out = new Array(count);
    for (let i = 0; i < count; i++) {
      const ext = extents[i];
      const slot = this._cascadePool[i];
      const dist = ext * 2.0 + 24.0;
      eye[0] = c[0] + dir[0] * dist;
      eye[1] = c[1] + dir[1] * dist;
      eye[2] = c[2] + dir[2] * dist;
      const view = lookAt(eye, c, up);
      const proj = createOrthoMatrix(-ext, ext, -ext, ext, 0.5, dist * 2.0 + 36.0, slot.proj);
      let matrix = mul(proj, view);
      if (this.config.texelSnap !== false && halfRes > 0) {
        const sx = matrix[12] * halfRes;
        const sy = matrix[13] * halfRes;
        proj[12] += (Math.round(sx) - sx) / halfRes;
        proj[13] += (Math.round(sy) - sy) / halfRes;
        matrix = mul(proj, view);
      }
      slot.view = view;
      slot.proj = proj;
      for (let j = 0; j < 16; j++) slot.matrix[j] = matrix[j];
      slot.halfExtent = ext;
      out[i] = slot;
    }
    this.cascadeMatrices = out;
    return this.cascadeMatrices;
  }

  /**
   * @private
   * @param {*} cam - Cam.
   * @param {number} [fallbackX] - Fallback x.
   * @param {number} [fallbackY] - Fallback y.
   * @returns {Array<any>}
   */
  _getCameraFocusPoint(cam, fallbackX = 0, fallbackY = 0) {
    const out = this._scratchFocus;
    if (!cam) {
      out[0] = fallbackX;
      out[1] = fallbackY;
      out[2] = 0;
      return out;
    }
    if (cam.lookAtTarget && typeof cam.lookAtTarget.x === 'number') {
      out[0] = cam.lookAtTarget.x;
      out[1] = cam.lookAtTarget.y;
      out[2] = cam.lookAtTarget.z || 0;
      return out;
    }
    if (cam.cameraTarget && typeof cam.cameraTarget.x === 'number') {
      out[0] = cam.cameraTarget.x;
      out[1] = cam.cameraTarget.y;
      out[2] = cam.cameraTarget.z || 0;
      return out;
    }
    if (cam.center && typeof cam.center.x === 'number') {
      out[0] = cam.center.x;
      out[1] = cam.center.y;
      out[2] = cam.center.z || 0;
      return out;
    }
    if (cam.cameraPosition && typeof cam.cameraPosition.x === 'number') {
      out[0] = cam.cameraPosition.x;
      out[1] = cam.cameraPosition.y;
      out[2] = 0;
      return out;
    }
    out[0] = fallbackX;
    out[1] = fallbackY;
    out[2] = 0;
    return out;
  }

  /**
   * Begins the shadow depth render pass.
   * Returns `true` if the pass was started and the caller should render shadow casters.
   * @returns {boolean}
   */
  beginShadowPass() {
    this.passRenderedThisFrame = false;
    if (!this.isActive()) return false;

    const gl = this.engine?.gl;
    const rm = this.renderManager;
    const shadowProg = rm?.effectPrograms?.['shadow'];
    if (!gl || !shadowProg || !this.shadowFBO) return false;

    this.computeLightSpaceMatrix();

    rm.isShadowPass = true;
    rm.resetVertexAttribArrays();

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
    gl.viewport(0, 0, this.config.resolution, this.config.resolution);

    if (typeof gl.colorMask === 'function') {
      gl.colorMask(false, false, false, false);
    }
    gl.enable(gl.DEPTH_TEST);
    if (typeof gl.depthFunc === 'function') {
      gl.depthFunc(gl.LEQUAL ?? 515);
    }
    if (typeof gl.depthMask === 'function') {
      gl.depthMask(true);
    }
    gl.disable(gl.BLEND);
    if (gl.CULL_FACE !== undefined) {
      gl.disable(gl.CULL_FACE);
    }

    // Polygon offset reduces self-shadowing acne on coplanar triangles and cliffs
    if (gl.POLYGON_OFFSET_FILL !== undefined && typeof gl.polygonOffset === 'function') {
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(this.config.polygonOffsetFactor, this.config.polygonOffsetUnits);
    }

    if (typeof gl.clearDepth === 'function') {
      gl.clearDepth(1.0);
    }
    gl.clear(gl.DEPTH_BUFFER_BIT);

    gl.useProgram(shadowProg);
    this.passRenderedThisFrame = true;
    return true;
  }

  /**
   * Ends the shadow depth render pass and restores main viewport and framebuffer state.
   */
  endShadowPass() {
    const gl = this.engine?.gl;
    const rm = this.renderManager;
    if (rm) {
      rm.isShadowPass = false;
    }
    if (!gl) return;

    if (gl.POLYGON_OFFSET_FILL !== undefined) {
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    if (typeof gl.colorMask === 'function') {
      gl.colorMask(true, true, true, true);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const w = Math.max(1, gl.canvas?.width || 1);
    const h = Math.max(1, gl.canvas?.height || 1);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.BLEND);
  }

  /**
   * Binds the shadow depth texture on `TEXTURE2` and uploads shadow uniforms
   * to the main shader program. Called once per frame from `ShaderManager`.
   * @param {WebGLProgram} shaderProgram
   */
  bindForMainPass(shaderProgram) {
    const gl = this.engine?.gl;
    if (!gl || !shaderProgram) return;

    const active = this.passRenderedThisFrame && this.isActive() && Boolean(this.shadowTexture);

    if (shaderProgram.uShadowsEnabled) {
      gl.uniform1f(shaderProgram.uShadowsEnabled, active ? 1.0 : 0.0);
    }
    if (!active) return;

    const texUnit = (gl.TEXTURE0 ?? 33984) + SHADOW_TEXTURE_UNIT;
    gl.activeTexture(texUnit);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTexture);
    if (shaderProgram.uShadowMap) {
      gl.uniform1i(shaderProgram.uShadowMap, SHADOW_TEXTURE_UNIT);
    }
    // Always restore TEXTURE0 so diffuse/sprite textures bind to unit 0
    gl.activeTexture(gl.TEXTURE0 ?? 33984);

    if (shaderProgram.uLightSpaceMatrix) {
      gl.uniformMatrix4fv(shaderProgram.uLightSpaceMatrix, false, this.lightSpaceMatrix);
    }
    if (shaderProgram.uShadowBias) {
      gl.uniform1f(shaderProgram.uShadowBias, this.config.bias);
    }
    if (shaderProgram.uShadowNormalBias) {
      gl.uniform1f(shaderProgram.uShadowNormalBias, this.config.normalBias);
    }
    if (shaderProgram.uShadowBillboardOffset) {
      gl.uniform1f(shaderProgram.uShadowBillboardOffset, this.config.billboardOffset);
    }
    if (shaderProgram.uShadowStrength) {
      gl.uniform1f(shaderProgram.uShadowStrength, this.config.strength);
    }
    if (shaderProgram.uShadowAmbientOcclusion) {
      gl.uniform1f(shaderProgram.uShadowAmbientOcclusion, this.config.ambientOcclusion);
    }
    if (shaderProgram.uShadowSoftness) {
      gl.uniform1f(shaderProgram.uShadowSoftness, this.config.softness);
    }
    if (shaderProgram.uShadowQuality) {
      gl.uniform1f(shaderProgram.uShadowQuality, this.config.pcfQuality ?? 2.0);
    }
    if (shaderProgram.uShadowTexelSize) {
      const inv = 1.0 / Math.max(1, this.config.resolution || 2048);
      gl.uniform2f(shaderProgram.uShadowTexelSize, inv, inv);
    }
  }

  /**
   * @private
   * @param {WebGLRenderingContext} gl - GL.
   */
  _deleteBuffers(gl) {
    if (!gl) return;
    if (this.shadowFBO) gl.deleteFramebuffer(this.shadowFBO);
    if (this.shadowTexture) gl.deleteTexture(this.shadowTexture);
    this.shadowFBO = null;
    this.shadowTexture = null;
  }

  /**
   * Releases GPU resources owned by ShadowManager.
   */
  dispose() {
    this._deleteBuffers(this.engine?.gl);
    this.pixelVfxRenderer?.dispose?.();
    this.initialized = false;
    this.supported = false;
    this.passRenderedThisFrame = false;
  }
}
