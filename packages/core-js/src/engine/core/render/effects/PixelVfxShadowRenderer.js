/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import {
  createPixelFrame,
  clearPixelFrame,
  bayerTest,
  packRgba,
  plotPixel,
  compositePixelFrame,
} from '../../vfx/PixelVfxBuffer.js';
import { translate } from '../../../utils/math/matrix4.js';

/**
 * PixelVfxShadowRenderer - Generates lively, pixel-art ground shadows for sprites
 * using the native PixoSpritz dual-buffer Pixel VFX pipeline (`PixelVfxBuffer`).
 *
 * Features:
 * - Integer-snapped pixel framebuffer (`gl.NEAREST` upload) for razor-sharp pixel art
 * - 4x4 ordered Bayer-dithered penumbra matching PixoSpritz pixel VFX transitions/effects
 * - Directional sun stretch & offset reacting to `atmosphere.sunDirection`
 * - Height-above-ground squash & dither fade for jumping / arcing / flying sprites
 * - Subtle walk/idle animation pulse for lively retro grounding
 */
export default class PixelVfxShadowRenderer {
  /**
   * @param {import('../lighting/ShadowManager.js').default} shadowManager
   */
  constructor(shadowManager) {
    /** @type {import('../lighting/ShadowManager.js').default} */
    this.shadowManager = shadowManager;
    /** @type {import('../RenderManager.js').default} */
    this.renderManager = shadowManager.renderManager;
    /** @type {import('../../index.js').default} */
    this.engine = shadowManager.engine;

    /** @type {object|null} */
    this.frame = null;
    /** @type {Uint32Array|null} */
    this._compositeU32 = null;
    /** @type {Uint8Array|null} */
    this._uploadBytes = null;
    /** @type {WebGLTexture|null} */
    this.texture = null;
    /** @type {Map<string, WebGLTexture>} Cached shadow textures keyed by quantized stateKey */
    this._textureCache = new Map();
    /** @type {WebGLBuffer|null} */
    this.quadPosBuf = null;
    /** @type {WebGLBuffer|null} */
    this.quadTexBuf = null;
    /** @type {string|null} */
    this._lastStateKey = null;
    /** @type {number} */
    this._resolution = 32;
  }

  /**
   * Lazily initializes the pixel framebuffer, GL texture (`gl.NEAREST`), and unit XY quad buffers.
   * @param {number} [resolution=32]
   * @returns {boolean}
   */
  ensureResources(resolution = 32) {
    const gl = this.engine?.gl;
    const rm = this.renderManager;
    if (!gl || !rm) return false;

    const res = Math.max(16, Math.min(64, Math.floor(resolution || 32)));
    if (!this.frame || this._resolution !== res) {
      this._resolution = res;
      this.frame = createPixelFrame(res, res);
      this._compositeU32 = new Uint32Array(res * res);
      this._uploadBytes = new Uint8Array(this._compositeU32.buffer);
      this._lastStateKey = null;
    }

    if (!this.texture && typeof gl.createTexture === 'function') {
      this.texture = gl.createTexture();
      rm.stats?.trackTexture?.();
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }

    if (!this.quadPosBuf && typeof rm.createBuffer === 'function') {
      // Centered unit quad on the XY ground plane ([-0.5..0.5] x [-0.5..0.5], Z = 0)
      const verts = new Float32Array([
        -0.5, -0.5, 0.0, 0.5, -0.5, 0.0, 0.5, 0.5, 0.0, -0.5, -0.5, 0.0, 0.5, 0.5, 0.0, -0.5, 0.5,
        0.0,
      ]);
      const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]);
      this.quadPosBuf = rm.createBuffer(verts, gl.STATIC_DRAW, 3);
      this.quadTexBuf = rm.createBuffer(uvs, gl.STATIC_DRAW, 2);
    }

    return Boolean(this.frame && this.texture && this.quadPosBuf && this.quadTexBuf);
  }

  /**
   * Rasterizes a crisp pixel-art shadow into the `PixelVfxBuffer` frame.
   * Exposed as a pure/testable method so unit tests can inspect generated pixels directly.
   * @param {object} params
   * @param {number[]} [params.sunDir=[0.45, -0.55, 0.72]] - Normalized direction toward sun
   * @param {number} [params.heightAboveGround=0] - Vertical height above ground in world units
   * @param {number} [params.pulsePhase=0] - Lively animation phase [0..2PI]
   * @param {number} [params.strength=0.65] - Shadow opacity strength [0..1]
   * @param {number[]} [params.tint=[18, 20, 38]] - RGB shadow tint [0..255]
   * @param {boolean} [params.dither=true] - Enable 4x4 Bayer ordered dithering on penumbra
   * @param {number} [params.maxStretch=1.65] - Maximum directional elongation
   * @returns {object} The populated PixelVfxBuffer frame
   */
  rasterizeShadowFrame({
    sunDir = [0.45, -0.55, 0.72],
    heightAboveGround = 0,
    pulsePhase = 0,
    strength = 0.65,
    tint = [18, 20, 38],
    dither = true,
    maxStretch = 1.65,
  } = {}) {
    const res = this._resolution || 32;
    if (!this.frame || this.frame.w !== res || this.frame.h !== res) {
      this.frame = createPixelFrame(res, res);
      this._compositeU32 = new Uint32Array(res * res);
      this._uploadBytes = new Uint8Array(this._compositeU32.buffer);
    }

    clearPixelFrame(this.frame);

    const sx = Number(sunDir[0]) || 0;
    const sy = Number(sunDir[1]) || 0;
    const sz = Math.max(0.08, Math.min(1.0, Number(sunDir[2]) || 0.72));
    const horizLen = Math.hypot(sx, sy);

    // Shadow casts opposite to the horizontal sun direction
    const dirX = horizLen > 1e-4 ? -sx / horizLen : 0;
    const dirY = horizLen > 1e-4 ? -sy / horizLen : 0;
    const perpX = -dirY;
    const perpY = dirX;

    // Height attenuation: jumping/arcing sprites shrink and soften their ground shadow
    const h = Math.max(0, Number(heightAboveGround) || 0);
    const heightScale = Math.max(0.32, 1.0 / (1.0 + h * 0.55));
    const heightAlpha = Math.max(0.22, 1.0 / (1.0 + h * 0.75));

    // Subtle pixel-snapped breathing / walk pulse
    const pulse = 1.0 + Math.sin(pulsePhase) * 0.055;

    // Stretch along shadow direction based on sun elevation (low sun => longer pixel shadow)
    const cotElev = Math.min(maxStretch, 1.0 + (horizLen / sz) * 0.42);
    const halfRes = res * 0.5;
    const rx = halfRes * 0.44 * cotElev * heightScale * pulse; // Along shadow axis
    const ry = halfRes * 0.34 * heightScale * (2.0 - pulse * 0.96); // Across shadow axis

    // Shift shadow body subtly along the cast direction while keeping contact core under feet
    const shiftFrac = Math.min(0.14, (cotElev - 1.0) * 0.22);
    const cx = halfRes + dirX * halfRes * shiftFrac;
    const cy = halfRes + dirY * halfRes * shiftFrac;

    const rCol = Math.max(0, Math.min(255, Math.round(tint[0] ?? 18)));
    const gCol = Math.max(0, Math.min(255, Math.round(tint[1] ?? 20)));
    const bCol = Math.max(0, Math.min(255, Math.round(tint[2] ?? 38)));

    const baseAlpha = Math.max(0, Math.min(0.92, (Number(strength) || 0.65) * heightAlpha));
    const coreColor = packRgba(rCol, gCol, bCol, Math.round(baseAlpha * 255));
    const midColor = packRgba(rCol, gCol, bCol, Math.round(baseAlpha * 0.72 * 255));
    const edgeColor = packRgba(rCol, gCol, bCol, Math.round(baseAlpha * 0.42 * 255));

    const invRx = 1.0 / Math.max(1.0, rx);
    const invRy = 1.0 / Math.max(1.0, ry);

    for (let y = 0; y < res; y++) {
      for (let x = 0; x < res; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;

        // Project onto shadow-aligned axes
        const u = (dx * dirX + dy * dirY) * invRx;
        const v = (dx * perpX + dy * perpY) * invRy;
        const dist2 = u * u + v * v;
        if (dist2 > 1.0) continue;

        const dist = Math.sqrt(dist2);
        // Tight contact core + Bayer-dithered pixel-art penumbra
        if (dist <= 0.56) {
          plotPixel(this.frame, x, y, coreColor);
        } else if (dist <= 0.8) {
          if (!dither || bayerTest(x, y, 0.78)) {
            plotPixel(this.frame, x, y, midColor);
          }
        } else {
          const edgeT = Math.max(0, Math.min(1, (1.0 - dist) / 0.2));
          if (!dither || bayerTest(x, y, edgeT * 0.85)) {
            plotPixel(this.frame, x, y, edgeColor);
          }
        }
      }
    }

    return this.frame;
  }

  /**
   * Renders a lively ground-projected Pixel VFX shadow underneath a sprite.
   * @param {import('../../scene/Sprite.js').default} sprite
   * @returns {boolean} True if a shadow was drawn
   */
  drawSpriteShadow(sprite) {
    if (!sprite || !sprite.loaded || sprite.visible === false || sprite.removed) return false;
    if (sprite.castShadow === false) return false;

    const rm = this.renderManager;
    const gl = this.engine?.gl;
    const shader = rm?.shaderProgram;
    if (!rm || !gl || !shader) return false;

    const cfg = this.shadowManager.config;
    const pvfx = cfg.pixelVfx || {};
    if (!this.ensureResources(pvfx.resolution || 32)) return false;

    const atm = rm.atmosphere || {};
    const rawSun = atm.sunDirection || [0.45, -0.55, 0.72];
    const sunLen = Math.hypot(rawSun[0], rawSun[1], rawSun[2]) || 1;
    const sunDir = [rawSun[0] / sunLen, rawSun[1] / sunLen, rawSun[2] / sunLen];
    if (sunDir[2] <= 0.05) return false;

    // Resolve sprite's canonical world-space ground anchor (includes drawOffset)
    const anchor =
      typeof sprite.getGroundAnchorWorldPos === 'function'
        ? sprite.getGroundAnchorWorldPos()
        : [
            (Array.isArray(sprite.pos) ? (sprite.pos[0] ?? 0) : (sprite.pos?.x ?? 0)) + 0.5,
            (Array.isArray(sprite.pos) ? (sprite.pos[1] ?? 0) : (sprite.pos?.y ?? 0)) + 0.5,
            Array.isArray(sprite.pos) ? (sprite.pos[2] ?? 0) : (sprite.pos?.z ?? 0),
          ];
    const centerX = anchor[0];
    const centerY = anchor[1];
    const anchorZ = anchor[2];
    const w =
      sprite._worldSize?.[0] ??
      (Array.isArray(sprite.worldSize) ? Number(sprite.worldSize[0]) || 1 : 1);
    const h =
      sprite._worldSize?.[1] ??
      (Array.isArray(sprite.worldSize) ? Number(sprite.worldSize[1]) || 1 : 1);

    let groundZ = anchorZ;
    if (sprite.zone && typeof sprite.zone.getHeight === 'function') {
      const objCount = sprite.zone.objects?.length ?? 0;
      const cached = sprite._shadowGroundCache;
      if (
        cached &&
        cached.zone === sprite.zone &&
        cached.cx === centerX &&
        cached.cy === centerY &&
        cached.az === anchorZ &&
        cached.objCount === objCount
      ) {
        groundZ = cached.groundZ;
      } else {
        try {
          const sampled = sprite.zone.getHeight(centerX, centerY, anchorZ);
          if (
            typeof sampled === 'number' &&
            Number.isFinite(sampled) &&
            sampled <= anchorZ + 0.05
          ) {
            groundZ = sampled;
          }
        } catch {
          groundZ = anchorZ;
        }
        sprite._shadowGroundCache = {
          zone: sprite.zone,
          cx: centerX,
          cy: centerY,
          az: anchorZ,
          objCount,
          groundZ,
        };
      }
    }
    const heightAboveGround = Math.max(0, anchorZ - groundZ);

    // Lively pixel-art pulse driven by animation frame and low-frequency clock
    const nowSec =
      typeof performance !== 'undefined'
        ? performance.now() * 0.001
        : (this.engine?.time || 0) * 0.001;
    const isMoving =
      sprite.currentAnimation === 'walk' ||
      sprite.currentAnimation === 'run' ||
      Boolean(sprite._arcMove);
    const pulsePhase =
      pvfx.pulse === false
        ? 0
        : isMoving
          ? (sprite.animFrame || 0) * 1.57
          : Math.floor(nowSec * 6) * 0.45;

    // Derive cool ambient-tinted shadow color (or user override)
    const groundAmb = atm.groundAmbient || [0.36, 0.34, 0.42];
    const tint = Array.isArray(pvfx.color)
      ? pvfx.color
      : [
          Math.round(Math.max(8, Math.min(48, groundAmb[0] * 42))),
          Math.round(Math.max(8, Math.min(52, groundAmb[1] * 46))),
          Math.round(Math.max(16, Math.min(72, groundAmb[2] * 78))),
        ];

    // Fade shadow gently as sun approaches horizon
    const elevFade = Math.max(0, Math.min(1, (sunDir[2] - 0.05) / 0.17));
    const effectiveStrength = (cfg.strength ?? 0.65) * elevFade;
    if (effectiveStrength <= 0.01) return false;

    // Quantized state key avoids redundant texImage2D uploads across static frames
    const stateKey = [
      this._resolution,
      Math.round(sunDir[0] * 20),
      Math.round(sunDir[1] * 20),
      Math.round(sunDir[2] * 20),
      Math.round(heightAboveGround * 10),
      Math.round(Math.sin(pulsePhase) * 4),
      Math.round(effectiveStrength * 20),
      tint[0],
      tint[1],
      tint[2],
      pvfx.dither === false ? 0 : 1,
    ].join(':');

    let cachedTex = this._textureCache.get(stateKey);
    if (!cachedTex) {
      this._lastStateKey = stateKey;
      this.rasterizeShadowFrame({
        sunDir,
        heightAboveGround,
        pulsePhase,
        strength: effectiveStrength,
        tint,
        dither: pvfx.dither !== false,
        maxStretch: pvfx.maxStretch ?? 1.65,
      });
      compositePixelFrame(this.frame, this._compositeU32, { bloomIntensity: 0 });
      if (this._textureCache.size >= 24) {
        const oldestKey = this._textureCache.keys().next().value;
        const oldestTex = this._textureCache.get(oldestKey);
        this._textureCache.delete(oldestKey);
        if (oldestTex && oldestTex !== this.texture) gl.deleteTexture?.(oldestTex);
      }
      cachedTex = typeof gl.createTexture === 'function' ? gl.createTexture() : this.texture;
      gl.activeTexture(gl.TEXTURE0 ?? 33984);
      gl.bindTexture(gl.TEXTURE_2D, cachedTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        this.frame.w,
        this.frame.h,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        this._uploadBytes
      );
      this._textureCache.set(stateKey, cachedTex);
    } else {
      gl.activeTexture(gl.TEXTURE0 ?? 33984);
      gl.bindTexture(gl.TEXTURE_2D, cachedTex);
    }

    if (shader.samplerUniform) {
      gl.uniform1i(shader.samplerUniform, 0);
    }

    // Quad footprint scales with sprite world size; keep castOffset tight so the shadow
    // contact core stays anchored directly under the sprite's feet at (px + 0.5, py + 0.5).
    const quadSpan = Math.max(0.85, Math.max(w * 0.85, h * 0.55) * 1.25);
    const horizLen = Math.hypot(sunDir[0], sunDir[1]);
    const castOffset = Math.min(0.14, (horizLen / Math.max(0.3, sunDir[2])) * 0.06);
    const offX = horizLen > 1e-4 ? (-sunDir[0] / horizLen) * castOffset : 0;
    const offY = horizLen > 1e-4 ? (-sunDir[1] / horizLen) * castOffset : 0;

    rm.mvPushMatrix();
    translate(rm.uModelMat, rm.uModelMat, [centerX + offX, centerY + offY, groundZ + 0.018]);

    if (shader.aVertexNormal !== -1 && shader.aVertexNormal !== undefined) {
      gl.disableVertexAttribArray(shader.aVertexNormal);
      gl.vertexAttrib3f(shader.aVertexNormal, 0, 0, 1);
    }

    rm.bindBuffer(this.quadPosBuf, shader.aVertexPosition);
    rm.bindBuffer(this.quadTexBuf, shader.aTextureCoord);

    shader.setMatrixUniforms({
      id: [0, 0, 0, 0],
      scale: [quadSpan, quadSpan, 1.0],
      sampler: 1.0,
      isBillboard: false,
      receiveShadow: false,
      unlit: true,
      rimLightStrength: 0.0,
      colorMultiplier: [1.0, 1.0, 1.0, 1.0],
    });

    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, this.quadPosBuf.numItems);
    gl.depthMask(true);

    rm.mvPopMatrix();
    return true;
  }

  /**
   * Releases WebGL texture and buffer resources.
   */
  dispose() {
    const gl = this.engine?.gl;
    if (gl) {
      for (const tex of this._textureCache.values()) {
        if (tex && tex !== this.texture) gl.deleteTexture(tex);
      }
      if (this.texture) gl.deleteTexture(this.texture);
      if (this.quadPosBuf) gl.deleteBuffer(this.quadPosBuf);
      if (this.quadTexBuf) gl.deleteBuffer(this.quadTexBuf);
    }
    this._textureCache.clear();
    this.texture = null;
    this.quadPosBuf = null;
    this.quadTexBuf = null;
    this.frame = null;
    this._compositeU32 = null;
    this._uploadBytes = null;
    this._lastStateKey = null;
  }
}
