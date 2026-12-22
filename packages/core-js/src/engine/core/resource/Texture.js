/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import ActionQueue from '@Engine/core/queue/index.js';
import Loadable from '@Engine/core/queue/Loadable.js';
import { debugWarn } from '../../utils/debugLogger.js';

/** KTX2 12-byte file identifier magic bytes (`«KTX 20»\r\n\x1A\n`). */
export const KTX2_MAGIC = Object.freeze([
  0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a,
]);

/**
 * Parses a KTX2 container header so the engine can inspect dimensions, mip levels,
 * supercompression, and VkFormat without external decoder dependencies.
 * @param {ArrayBuffer|Uint8Array} input
 * @returns {{ valid: boolean, vkFormat?: number, pixelWidth?: number, pixelHeight?: number, pixelDepth?: number, levelCount?: number, supercompressionScheme?: number }}
 */
export function parseKtx2Header(input) {
  if (!input) return { valid: false };
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength < 80) return { valid: false };
  for (let i = 0; i < KTX2_MAGIC.length; i++) {
    if (bytes[i] !== KTX2_MAGIC[i]) return { valid: false };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    valid: true,
    vkFormat: view.getUint32(12, true),
    pixelWidth: view.getUint32(20, true),
    pixelHeight: view.getUint32(24, true),
    pixelDepth: view.getUint32(28, true),
    levelCount: Math.max(1, view.getUint32(40, true)),
    supercompressionScheme: view.getUint32(44, true),
  };
}

/**
 * Probes the active WebGL context for hardware compressed texture extensions
 * (ASTC, BC7/BPTC, ETC2, S3TC, PVRTC) used for KTX2 / BasisU GPU uploads.
 * @param {WebGL2RenderingContext|WebGLRenderingContext|null} gl
 * @returns {{ astc: object|null, bptc: object|null, etc: object|null, s3tc: object|null, pvrtc: object|null, preferred: string }}
 */
export function detectCompressedTextureFormats(gl) {
  if (!gl || typeof gl.getExtension !== 'function') {
    return { astc: null, bptc: null, etc: null, s3tc: null, pvrtc: null, preferred: 'rgba8' };
  }
  const astc = gl.getExtension('WEBGL_compressed_texture_astc') || null;
  const bptc = gl.getExtension('EXT_texture_compression_bptc') || null;
  const etc = gl.getExtension('WEBGL_compressed_texture_etc') || null;
  const s3tc = gl.getExtension('WEBGL_compressed_texture_s3tc') || null;
  const pvrtc = gl.getExtension('WEBGL_compressed_texture_pvrtc') || null;
  const preferred = astc
    ? 'astc'
    : bptc
      ? 'bc7'
      : etc
        ? 'etc2'
        : s3tc
          ? 's3tc'
          : pvrtc
            ? 'pvrtc'
            : 'rgba8';
  return { astc, bptc, etc, s3tc, pvrtc, preferred };
}

export class Texture extends Loadable {
  /**
   * Texture objects for use with the pixos engine.
   * Supports crisp pixel-art nearest filtering (default), optional mipmaps for 3D/skybox/normal maps,
   * GPU context-loss rehydration, and optional compressed KTX2/BasisU payloads.
   * @param {string} src
   * @param {object} engine
   * @param {{ mipmaps?: boolean, linear?: boolean, wrap?: 'clamp'|'repeat', compressed?: { internalFormat: number, width: number, height: number, data?: Uint8Array, mipLevels?: Array<{ width: number, height: number, data: Uint8Array }> } }} [options]
   */
  constructor(src, engine, options = {}) {
    super();
    this.engine = engine;
    this.src = src;
    this.options = options || {};
    this.glTexture = engine.gl.createTexture();
    this.loaded = false;
    this.onLoadActions = new ActionQueue();
    this._compressed = options?.compressed || null;

    if (this._compressed) {
      this.image = null;
      this._uploadCompressed(this._compressed);
    } else {
      this.image = new Image();
      this.image.onload = this._onImageLoaded.bind(this);
      this.image.onerror = this._onImageError.bind(this);
      this.image.src = src;
    }
  }

  /**
   * Uploads pre-transcoded GPU compressed texture levels via `gl.compressedTexImage2D`.
   * @param {{ internalFormat: number, width: number, height: number, data?: Uint8Array, mipLevels?: Array<{ width: number, height: number, data: Uint8Array }> }} comp
   */
  _uploadCompressed(comp) {
    const gl = this.engine?.gl;
    if (!gl || !this.glTexture || !comp) return;
    gl.bindTexture(gl.TEXTURE_2D, this.glTexture);
    const levels =
      Array.isArray(comp.mipLevels) && comp.mipLevels.length > 0
        ? comp.mipLevels
        : [{ width: comp.width, height: comp.height, data: comp.data }];
    for (let lvl = 0; lvl < levels.length; lvl++) {
      const m = levels[lvl];
      if (typeof gl.compressedTexImage2D === 'function' && m?.data) {
        gl.compressedTexImage2D(
          gl.TEXTURE_2D,
          lvl,
          comp.internalFormat,
          m.width,
          m.height,
          0,
          m.data
        );
      }
    }
    const useLinear = this.options.linear !== false;
    const minFilter =
      levels.length > 1
        ? useLinear
          ? gl.LINEAR_MIPMAP_LINEAR
          : gl.NEAREST_MIPMAP_NEAREST
        : useLinear
          ? gl.LINEAR
          : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, useLinear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFilter);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.loaded = true;
    this.onLoadActions.run();
  }

  /**
   * Load Texture from Image
   */
  _onImageLoaded() {
    const gl = this.engine?.gl;
    if (!gl || !this.glTexture) return;
    gl.bindTexture(gl.TEXTURE_2D, this.glTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.image);
    const useMipmaps = Boolean(this.options?.mipmaps) && typeof gl.generateMipmap === 'function';
    const useLinear = Boolean(this.options?.linear);
    if (useMipmaps) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        useLinear ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST_MIPMAP_NEAREST
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, useLinear ? gl.LINEAR : gl.NEAREST);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, useLinear ? gl.LINEAR : gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, useLinear ? gl.LINEAR : gl.NEAREST);
    }
    if (this.options?.wrap === 'clamp') {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.loaded = true;
    this.onLoadActions.run();
  }

  /**
   * Handles image decode/network failure so dependent loaders never hang indefinitely.
   * @param {Event|string|null} err
   */
  _onImageError(err) {
    debugWarn('Texture', `[Texture] Failed to load texture: ${this.src}`, err);
    this.loadError = err || true;
    this.loaded = true;
    this.onLoadActions.run();
  }

  /**
   * Re-creates and re-uploads this GPU texture after a WebGL context loss/restore.
   * @returns {boolean}
   */
  rehydrate() {
    const gl = this.engine?.gl;
    if (!gl) return false;
    this.glTexture = gl.createTexture();
    if (this._compressed) {
      this._uploadCompressed(this._compressed);
      return true;
    }
    if (this.image && (this.image.complete || this.loaded)) {
      this._onImageLoaded();
      return true;
    }
    return false;
  }

  /**
   * Bind texture to Uniform
   */
  attach() {
    let { gl } = this.engine;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.glTexture);
    const rm = this.engine.renderManager;
    if (rm && !rm.isShadowPass && !rm.isPickerPass && rm.shaderProgram?.samplerUniform) {
      gl.uniform1i(rm.shaderProgram.samplerUniform, 0);
    }
  }

  /**
   * Releases GPU texture and revokes blob object URLs.
   */
  dispose() {
    if (this.image) {
      this.image.onload = null;
      this.image.onerror = null;
    }
    const gl = this.engine?.gl;
    if (gl && this.glTexture) {
      gl.deleteTexture(this.glTexture);
    }
    this.glTexture = null;
    if (
      typeof this.src === 'string' &&
      this.src.startsWith('blob:') &&
      typeof URL !== 'undefined'
    ) {
      URL.revokeObjectURL(this.src);
    }
    this.loaded = false;
  }
}

/**
 * ColorTexture class.
 */
export class ColorTexture extends Loadable {
  /**
   * Solid colour texture to use in engine
   * @param {number[]} color
   * @param {GLEngine} engine
   */
  constructor(color, engine) {
    super();
    this.engine = engine;
    this.color = color;
    this.glTexture = engine.gl.createTexture();
    this.loaded = false;
    this.onLoadActions = new ActionQueue();
    this.loadTexture();
  }

  /**
   * Load Texture from Image
   */
  loadTexture() {
    let { gl } = this.engine;
    const level = 0;
    const internalFormat = gl.RGBA;
    const width = 1;
    const height = 1;
    const border = 0;
    const srcFormat = gl.RGBA;
    const srcType = gl.UNSIGNED_BYTE;
    const pixel = new Uint8Array([...this.color]);

    gl.bindTexture(gl.TEXTURE_2D, this.glTexture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      level,
      internalFormat,
      width,
      height,
      border,
      srcFormat,
      srcType,
      pixel
    );
    this.loaded = true;
    this.onLoadActions.run();
  }

  /**
   * Re-creates and re-uploads this solid color texture after WebGL context loss/restore.
   * @returns {boolean}
   */
  rehydrate() {
    const gl = this.engine?.gl;
    if (!gl) return false;
    this.glTexture = gl.createTexture();
    this.loadTexture();
    return true;
  }

  /**
   * Bind texture to Uniform
   */
  attach() {
    let { gl } = this.engine;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.glTexture);
    const rm = this.engine.renderManager;
    if (rm && !rm.isShadowPass && !rm.isPickerPass && rm.shaderProgram?.samplerUniform) {
      gl.uniform1i(rm.shaderProgram.samplerUniform, 0);
    }
  }

  /**
   * Releases GPU texture resources.
   */
  dispose() {
    const gl = this.engine?.gl;
    if (gl && this.glTexture) {
      gl.deleteTexture(this.glTexture);
    }
    this.glTexture = null;
    this.loaded = false;
  }
}
