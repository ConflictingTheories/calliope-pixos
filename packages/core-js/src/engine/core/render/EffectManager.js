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

import effects from '../../shaders/effects/index.js';

/**
 * EffectManager - Manages post-processing effects and their framebuffers.
 */
export default class EffectManager {
  /**
   * @param {import('./manager.js').default} renderManager - Reference to the RenderManager.
   */
  constructor(renderManager) {
    this.renderManager = renderManager;
    this.engine = renderManager.engine;
    this.gl = this.engine.gl;

    /** @type {Object.<string, WebGLProgram>} */
    this.programs = {};
    /** @type {string[]} */
    this.activeEffects = [];
    /** @type {Object.<string, Record<string, number>>} */
    this.effectParams = {};

    /** @type {WebGLFramebuffer|null} */
    this.sceneFBO = null;
    /** @type {WebGLTexture|null} */
    this.sceneTexture = null;
    /** @type {WebGLRenderbuffer|null} */
    this.sceneDepthBuffer = null;

    /** @type {WebGLFramebuffer|null} */
    this.pingPongFBO = null;
    /** @type {WebGLTexture|null} */
    this.pingPongTexture = null;

    /** @type {WebGLBuffer|null} */
    this.quadBuffer = null;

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
   * Sets up the framebuffers for off-screen rendering.
   * @private
   */
  _setupFramebuffers() {
    const gl = this.gl;
    if (!gl) return;
    const width = Math.max(1, Math.floor(this.width || 1));
    const height = Math.max(1, Math.floor(this.height || 1));
    this.width = width;
    this.height = height;

    // Cleanup existing if resizing
    if (this.sceneFBO) gl.deleteFramebuffer(this.sceneFBO);
    if (this.sceneTexture) gl.deleteTexture(this.sceneTexture);
    if (this.sceneDepthBuffer) gl.deleteRenderbuffer(this.sceneDepthBuffer);
    if (this.pingPongFBO) gl.deleteFramebuffer(this.pingPongFBO);
    if (this.pingPongTexture) gl.deleteTexture(this.pingPongTexture);

    // Create scene FBO
    this.sceneFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFBO);

    // Create color texture
    this.sceneTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      this.sceneTexture,
      0
    );

    // Create depth renderbuffer
    this.sceneDepthBuffer = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.sceneDepthBuffer);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
    gl.framebufferRenderbuffer(
      gl.FRAMEBUFFER,
      gl.DEPTH_ATTACHMENT,
      gl.RENDERBUFFER,
      this.sceneDepthBuffer
    );

    // Create ping-pong FBO
    this.pingPongFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pingPongFBO);

    this.pingPongTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.pingPongTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      this.pingPongTexture,
      0
    );

    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      console.error('Ping-pong FBO is incomplete');
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /**
   * Sets up a full-screen quad buffer.
   * @private
   */
  _setupQuadBuffer() {
    const gl = this.gl;
    this.quadBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
    const vertices = new Float32Array([
      -1.0, -1.0, 1.0, -1.0, -1.0, 1.0, -1.0, 1.0, 1.0, -1.0, 1.0, 1.0,
    ]);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  }

  /**
   * Compiles and initializes all shaders in the effects library.
   * @private
   */
  _initEffects() {
    for (const [id, config] of Object.entries(effects)) {
      try {
        this.programs[id] = this._compileProgram(id, config);
      } catch (e) {
        console.error(`Failed to initialize effect "${id}":`, e);
      }
    }
  }

  /**
   * Compiles a shader program from source.
   * @param {string} id - Effect identifier.
   * @param {object} config - Effect configuration (vs, fs).
   * @returns {WebGLProgram}
   * @private
   */
  _compileProgram(id, config) {
    const gl = this.gl;
    const vertexShader = this._loadShader(gl.VERTEX_SHADER, config.vs);
    const fragmentShader = this._loadShader(gl.FRAGMENT_SHADER, config.fs);

    const program = gl.createProgram();
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);

    const linked = gl.getProgramParameter(program, gl.LINK_STATUS);
    const info = linked ? '' : gl.getProgramInfoLog(program);
    gl.detachShader(program, vertexShader);
    gl.detachShader(program, fragmentShader);
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);

    if (!linked) {
      gl.deleteProgram(program);
      throw new Error(`Could not link effect program "${id}": ${info}`);
    }

    // Cache generic uniform locations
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
   * Loads and compiles a shader.
   * @private
   */
  _loadShader(type, source) {
    const gl = this.gl;
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`Shader compile error: ${info}`);
    }
    return shader;
  }

  /**
   * Extracts uniform declarations (`{ type, name }`) from GLSL source.
   * @private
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
    if (this.programs[effectId] && !this.activeEffects.includes(effectId)) {
      this.activeEffects.push(effectId);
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
    if (!this.programs[id] && !effects[id]) return false;
    if (!this.activeEffects.includes(id)) {
      this.activeEffects.push(id);
    }
    if (params && typeof params === 'object') {
      this.setEffectParams(id, params);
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
    const now =
      Number.isFinite(nowMs) ? nowMs : typeof performance !== 'undefined' ? performance.now() : Date.now();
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
   * Returns the active target framebuffer for scene rendering (sceneFBO if effects are active, else null).
   * @returns {WebGLFramebuffer|null}
   */
  getTargetFBO() {
    return this.activeEffects.length > 0 ? this.sceneFBO : null;
  }

  /**
   * Prepares the engine for scene rendering by binding the scene FBO.
   */
  beginScene() {
    this.updateTweens();
    if (this.activeEffects.length === 0) return;
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFBO);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  /**
   * Completes scene rendering and applies active effects to the screen.
   * @param {number} timestamp - Current timestamp for animations.
   */
  endScene(timestamp) {
    if (this.activeEffects.length === 0) return;

    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    let currentDest = this.pingPongFBO;
    let currentSourceTex = this.sceneTexture;

    for (let i = 0; i < this.activeEffects.length; i++) {
      const effectId = this.activeEffects[i];
      const isLast = i === this.activeEffects.length - 1;

      // Render to screen if last, otherwise to currentDest
      gl.bindFramebuffer(gl.FRAMEBUFFER, isLast ? null : currentDest);
      gl.viewport(0, 0, this.width, this.height);

      const program = this.programs[effectId];
      if (!program) {
        console.warn(`EffectManager: No program for effect ${effectId}`);
        continue;
      }

      gl.useProgram(program);

      // Bind current source texture
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, currentSourceTex);
      gl.uniform1i(program.uTexture, 0);

      // Standard uniforms
      gl.uniform2f(program.uResolution, this.width, this.height);
      gl.uniform1f(program.uTime, timestamp / 1000);

      // Effect-specific uniforms
      this._setEffectUniforms(effectId, program);

      // Draw quad
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
      const aPosition = gl.getAttribLocation(program, 'aPosition');
      if (aPosition >= 0) {
        gl.enableVertexAttribArray(aPosition);
        gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0);
      }

      gl.drawArrays(gl.TRIANGLES, 0, 6);

      // Swap for next iteration
      if (!isLast) {
        currentSourceTex =
          currentDest === this.pingPongFBO ? this.pingPongTexture : this.sceneTexture;
        currentDest = currentDest === this.pingPongFBO ? this.sceneFBO : this.pingPongFBO;
      }
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
  }

  /**
   * Sets effect-specific uniforms based on effect configuration.
   * @private
   */
  _setEffectUniforms(effectId, program) {
    const gl = this.gl;
    const uniforms = program.uniforms || {};
    const types = program.uniformTypes || {};

    // Default configuration for all 12 built-in post-processing effects
    switch (effectId) {
      case 'crt':
        if (uniforms.uCurvature) gl.uniform1f(uniforms.uCurvature, 0.1);
        if (uniforms.uScanlines) gl.uniform1f(uniforms.uScanlines, 0.5);
        if (uniforms.uVignette) gl.uniform1f(uniforms.uVignette, 0.3);
        break;
      case 'bloom':
        if (uniforms.uThreshold) gl.uniform1f(uniforms.uThreshold, 0.78);
        if (uniforms.uIntensity) gl.uniform1f(uniforms.uIntensity, 0.28);
        if (uniforms.uRadius) gl.uniform1f(uniforms.uRadius, 1.8);
        break;
      case 'scanlines':
        if (uniforms.uIntensity) gl.uniform1f(uniforms.uIntensity, 0.25);
        if (uniforms.uCount) gl.uniform1f(uniforms.uCount, 240.0);
        if (uniforms.uSpeed) gl.uniform1f(uniforms.uSpeed, 0.05);
        break;
      case 'chromaticAberration':
        if (uniforms.uAmount) gl.uniform1f(uniforms.uAmount, 0.005);
        if (uniforms.uDirection) gl.uniform2f(uniforms.uDirection, 0.0, 0.0);
        break;
      case 'posterize':
        if (uniforms.uLevels) gl.uniform1f(uniforms.uLevels, 6.0);
        break;
      case 'grayscale':
      case 'sepia':
      case 'thermal':
        if (uniforms.uIntensity) gl.uniform1f(uniforms.uIntensity, 0.8);
        break;
      case 'displacement':
        if (uniforms.uAmplitude) gl.uniform1f(uniforms.uAmplitude, 0.015);
        if (uniforms.uFrequency) gl.uniform1f(uniforms.uFrequency, 18.0);
        if (uniforms.uSpeed) gl.uniform1f(uniforms.uSpeed, 2.0);
        if (uniforms.uWaveType) gl.uniform1i(uniforms.uWaveType, 0);
        break;
      case 'vignette':
        if (uniforms.uIntensity) gl.uniform1f(uniforms.uIntensity, 0.24);
        if (uniforms.uSoftness) gl.uniform1f(uniforms.uSoftness, 0.65);
        break;
      case 'pixelate':
        if (uniforms.uPixelSize) gl.uniform1f(uniforms.uPixelSize, 4.0);
        break;
      case 'filmGrain':
        if (uniforms.uIntensity) gl.uniform1f(uniforms.uIntensity, 0.35);
        break;
      case 'focalShift':
        if (uniforms.uFocusY) gl.uniform1f(uniforms.uFocusY, 0.5);
        if (uniforms.uFocusRange) gl.uniform1f(uniforms.uFocusRange, 0.22);
        if (uniforms.uBlurAmount) gl.uniform1f(uniforms.uBlurAmount, 1.6);
        if (uniforms.uBokehBoost) gl.uniform1f(uniforms.uBokehBoost, 0.45);
        if (uniforms.uTiltAngle) gl.uniform1f(uniforms.uTiltAngle, 0.0);
        break;
      case 'radialBlur':
        if (uniforms.uCenter) gl.uniform2f(uniforms.uCenter, 0.5, 0.5);
        if (uniforms.uStrength) gl.uniform1f(uniforms.uStrength, 0.06);
        if (uniforms.uEdgeDarken) gl.uniform1f(uniforms.uEdgeDarken, 0.35);
        break;
      case 'colorGrade':
        if (uniforms.uTint) gl.uniform3f(uniforms.uTint, 1.0, 1.0, 1.0);
        if (uniforms.uExposure) gl.uniform1f(uniforms.uExposure, 1.0);
        if (uniforms.uContrast) gl.uniform1f(uniforms.uContrast, 1.0);
        if (uniforms.uSaturation) gl.uniform1f(uniforms.uSaturation, 1.0);
        if (uniforms.uFlash) gl.uniform1f(uniforms.uFlash, 0.0);
        if (uniforms.uFlashColor) gl.uniform3f(uniforms.uFlashColor, 1.0, 1.0, 1.0);
        break;
    }

    const overrides = this.effectParams?.[effectId];
    if (overrides) {
      for (const [key, val] of Object.entries(overrides)) {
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
  }

  /**
   * Handles resize events by recreating framebuffers.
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
    if (gl) {
      if (this.sceneFBO) gl.deleteFramebuffer(this.sceneFBO);
      if (this.sceneTexture) gl.deleteTexture(this.sceneTexture);
      if (this.sceneDepthBuffer) gl.deleteRenderbuffer(this.sceneDepthBuffer);
      if (this.pingPongFBO) gl.deleteFramebuffer(this.pingPongFBO);
      if (this.pingPongTexture) gl.deleteTexture(this.pingPongTexture);
      if (this.quadBuffer) gl.deleteBuffer(this.quadBuffer);
      for (const program of Object.values(this.programs || {})) {
        if (program) gl.deleteProgram(program);
      }
    }
    this.sceneFBO = null;
    this.sceneTexture = null;
    this.sceneDepthBuffer = null;
    this.pingPongFBO = null;
    this.pingPongTexture = null;
    this.quadBuffer = null;
    this.programs = {};
    this.activeEffects = [];
    this.effectParams = {};
  }
}
