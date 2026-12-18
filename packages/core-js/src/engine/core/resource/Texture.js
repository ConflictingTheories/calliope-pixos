/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import ActionQueue from '@Engine/core/queue/index.js';
import Loadable from '@Engine/core/queue/Loadable.js';
export class Texture extends Loadable {
  /**
   * Texture objects for use with the pixos engine
   * @param {string} src
   * @param {} engine
   */
  constructor(src, engine) {
    super();
    this.engine = engine;
    this.src = src;
    this.glTexture = engine.gl.createTexture();
    this.image = new Image();
    this.image.onload = this._onImageLoaded.bind(this);
    this.image.src = src;
    this.loaded = false;
    this.onLoadActions = new ActionQueue();
  }

  /**
   * Load Texture from Image
   */
  _onImageLoaded() {
    let { gl } = this.engine;
    gl.bindTexture(gl.TEXTURE_2D, this.glTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.loaded = true;
    this.onLoadActions.run();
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
