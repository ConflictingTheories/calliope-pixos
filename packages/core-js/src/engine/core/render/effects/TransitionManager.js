/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { fetchTransitionShaderFiles } from '../shaders.js';
import { linkGlProgram } from '../ShaderManager.js';
import { debugWarn } from '../../../utils/debugLogger.js';

/**
 * Canonical mapping from transition names/aliases to native pixel transition kinds
 * supported by `PixelVfxOverlayRenderer.playPixelTransition(kind, options)`.
 * Used by TransitionManager, PxcPlayer, CutsceneManager, and scripting bindings.
 */
export const PIXEL_TRANSITION_ALIASES = Object.freeze({
  bayer_fade: { type: 'bayer_fade' },
  iris_wipe: { type: 'iris_wipe' },
  iris: { type: 'iris_wipe' },
  iris_in: { type: 'iris_wipe', direction: 'in' },
  iris_out: { type: 'iris_wipe', direction: 'out' },
  circle: { type: 'iris_wipe' },
  scanline_wipe: { type: 'scanline_wipe' },
  shutter: { type: 'scanline_wipe' },
  blinds: { type: 'scanline_wipe' },
  battle_shatter: { type: 'battle_shatter' },
  pixelate_dissolve: { type: 'pixelate_dissolve' },
  pixel_dissolve: { type: 'pixelate_dissolve' },
  dissolve: { type: 'pixelate_dissolve' },
  dither: { type: 'pixelate_dissolve' },
  radial_flash: { type: 'radial_flash' },
  flash: { type: 'radial_flash' },
  dimension_crack: { type: 'dimension_crack' },
  white_out: { type: 'white_out' },
  white: { type: 'white_out' },
  white_flash: { type: 'white_out' },
  clock_wipe: { type: 'clock_wipe' },
  clock: { type: 'clock_wipe' },
  vortex_swirl: { type: 'vortex_swirl' },
  vortex: { type: 'vortex_swirl' },
  swirl_pixel: { type: 'vortex_swirl' },
  glitch_tear: { type: 'glitch_tear' },
  glitch: { type: 'glitch_tear' },
});

/** Canonical WebGL shader transition names (matching `fetchTransitionShaderFiles`). */
export const SHADER_TRANSITIONS = Object.freeze([
  'fade',
  'fade-in',
  'fade-out',
  'fade_in',
  'fade_out',
  'fadeIn',
  'fadeOut',
  'cross',
  'crossblur',
  'cross-blur',
  'swirl',
  'blur',
  'blur-in',
  'blur-out',
  'diamond_wipe',
  'curtain',
  'wipe',
]);

const SHADER_TRANSITION_SET = new Set(SHADER_TRANSITIONS.map(n => n.toLowerCase()));

/** Canonical set of all valid transition names across both pixel and WebGL pipelines. */
export const ALL_KNOWN_TRANSITIONS = Object.freeze([
  'none',
  ...Object.keys(PIXEL_TRANSITION_ALIASES),
  ...SHADER_TRANSITIONS,
]);

const ALL_KNOWN_TRANSITION_SET = new Set(ALL_KNOWN_TRANSITIONS.map(n => n.toLowerCase()));

/**
 * Returns true if `name` is a recognized PixoSpritz transition effect (pixel or shader).
 * Used by preflight validation and `.pxc` authoring tools to prevent silent fade fallbacks.
 * @param {string} name
 * @returns {boolean}
 */
export function isKnownTransition(name) {
  if (!name || typeof name !== 'string') return false;
  return ALL_KNOWN_TRANSITION_SET.has(name.trim().toLowerCase());
}

/**
 * Maps pixel transition kinds to their closest WebGL shader fallback when running
 * in pure WebGL mode without a 2D pixel VFX overlay.
 */
const PIXEL_TO_SHADER_FALLBACK = Object.freeze({
  bayer_fade: 'fade',
  iris_wipe: 'fade',
  scanline_wipe: 'wipe',
  battle_shatter: 'swirl',
  pixelate_dissolve: 'blur',
  radial_flash: 'fade',
  dimension_crack: 'swirl',
  white_out: 'fade',
  clock_wipe: 'swirl',
  vortex_swirl: 'swirl',
  glitch_tear: 'cross',
});

/**
 * Resolves any transition name or alias into a canonical descriptor:
 *   - `{ kind: 'none', durationMs: 0 }`
 *   - `{ kind: 'pixel', type, direction, durationMs }`
 *   - `{ kind: 'shader', effect, direction, durationMs, unknown? }`
 * @param {string} [effect='fade']
 * @param {{ duration?: number, durationMs?: any, direction?: any }} [options={}]
 * @returns {{kind: 'none'|'pixel'|'shader', type?: string, effect?: string, direction: 'in'|'out', durationMs: number, unknown?: boolean, requestedEffect?: string}}
 */
export function resolveTransition(effect = 'fade', options = {}) {
  const rawName = String(effect || 'fade').trim();
  const lower = rawName.toLowerCase();
  if (lower === 'none') {
    return { kind: 'none', direction: 'out', durationMs: 0, requestedEffect: rawName };
  }

  const durationMs = Math.max(0, Number(options.duration ?? options.durationMs ?? 500));
  let explicitDir = options.direction ? String(options.direction).toLowerCase() : null;
  if (!explicitDir) {
    if (lower.endsWith('-in') || lower.endsWith('_in') || lower === 'fadein') explicitDir = 'in';
    else if (lower.endsWith('-out') || lower.endsWith('_out') || lower === 'fadeout')
      explicitDir = 'out';
  }

  const pixelSpec = PIXEL_TRANSITION_ALIASES[lower];
  if (pixelSpec) {
    const direction = explicitDir || pixelSpec.direction || 'out';
    return {
      kind: 'pixel',
      type: pixelSpec.type,
      direction: direction === 'in' ? 'in' : 'out',
      durationMs,
      requestedEffect: rawName,
    };
  }

  const known = SHADER_TRANSITION_SET.has(lower);
  let shaderEffect = lower;
  if (
    !known ||
    lower === 'fade_in' ||
    lower === 'fade_out' ||
    lower === 'fadein' ||
    lower === 'fadeout'
  ) {
    shaderEffect = 'fade';
  }

  return {
    kind: 'shader',
    effect: shaderEffect,
    direction: explicitDir === 'in' ? 'in' : 'out',
    durationMs,
    unknown: !known,
    requestedEffect: rawName,
  };
}

/**
 * TransitionManager - Unified screen transition coordinator.
 * Routes pixel overlay transitions (bayer_fade, iris_wipe, battle_shatter, etc.)
 * through the pixel VFX overlay and WebGL shader transitions (fade, cross, blur, swirl)
 * through the WebGL transition quad.
 */
export default class TransitionManager {
  /**
   * Creates an instance of TransitionManager.
   * @param {import('../RenderManager.js').default} renderManager - The render manager instance.
   */
  constructor(renderManager) {
    /** @type {import('../RenderManager.js').default} */
    this.renderManager = renderManager;
    /** @type {import('../../index.js').default} */
    this.engine = renderManager.engine;

    /** @type {boolean} */
    this.isTransitioning = false;
    /** @type {string|null} */
    this.transitionEffect = null;
    /** @type {'out'|'in'} */
    this.transitionDirection = 'out';
    /** @type {number} */
    this.transitionDuration = 0;
    /** @type {number} */
    this.transitionStartTime = 0;
    /** @type {function(): void|null} */
    this.transitionCallback = null;
    /** @type {Object.<string, {program: WebGLProgram, buffer: WebGLBuffer, uProgress: WebGLUniformLocation, uDirection: WebGLUniformLocation}>} */
    this.transitionGL = {};
  }

  /**
   * Begins a screen transition (pixel overlay or WebGL shader).
   * @param {{effect?: string, type?: string, direction?: 'out'|'in', duration?: number, durationMs?: number, color?: string, edge?: string}} params
   * @returns {Promise<void>} Resolves when the transition has completed.
   */
  start(params = {}) {
    if (this.engine?.lifecycle && !this.engine.lifecycle.matches('running')) {
      return Promise.resolve();
    }
    const resolved = resolveTransition(params.effect || params.type || 'fade', params);
    if (resolved.kind === 'none') {
      return Promise.resolve();
    }

    if (resolved.unknown) {
      this.engine?._callbackManager?.emit?.('transition:unknown', {
        requestedEffect: resolved.requestedEffect,
        fallback: 'fade',
      });
      if (typeof console !== 'undefined') {
        debugWarn(
          'TransitionManager',
          `[TransitionManager] Unknown transition "${resolved.requestedEffect}"; falling back to "fade".`
        );
      }
    }

    // Unified routing: prefer pixel VFX overlay when available unless forceShader is requested,
    // otherwise degrade deterministically via PIXEL_TO_SHADER_FALLBACK.
    if (
      resolved.kind === 'pixel' &&
      !params.forceShader &&
      typeof this.engine?.playPixelTransition === 'function'
    ) {
      return Promise.resolve(
        this.engine.playPixelTransition(resolved.type, {
          ...params,
          duration: resolved.durationMs,
          durationMs: resolved.durationMs,
          direction: resolved.direction,
        })
      );
    }

    const effect =
      resolved.kind === 'shader'
        ? resolved.effect
        : PIXEL_TO_SHADER_FALLBACK[resolved.type] || 'fade';
    const direction = resolved.direction;
    const duration = resolved.durationMs;

    const schedule = () => {
      this.isTransitioning = true;
      this.transitionEffect = effect;
      this.transitionDirection = direction;
      this.transitionDuration = duration;
      this.transitionStartTime = performance.now();
      return new Promise(resolve => {
        this.transitionCallback = resolve;
      });
    };

    if (this.isTransitioning) {
      const prevCallback = this.transitionCallback;
      return new Promise(resolve => {
        this.transitionCallback = () => {
          prevCallback?.();
          schedule().then(resolve);
        };
      });
    }

    return schedule();
  }

  /**
   * Updates an in-progress transition. Should be called once per frame.
   * @returns {void}
   */
  update() {
    if (!this.isTransitioning) {
      return;
    }

    const now = performance.now();
    let progress =
      this.transitionDuration > 0
        ? (now - this.transitionStartTime) / this.transitionDuration
        : 1.0;
    if (!Number.isFinite(progress) || progress >= 1.0) {
      progress = 1.0;
    }

    this.render(progress);

    if (progress >= 1.0) {
      this.isTransitioning = false;
      const cb = this.transitionCallback;
      this.transitionCallback = null;
      cb && cb();
    }
  }

  /**
   * Renders the transition overlay.
   * @param {number} progress - Progress value between 0 and 1.
   * @returns {void}
   */
  render(progress) {
    if (!this.engine.spritz.loaded) return;

    const gl = this.engine.gl;
    const effect = this.transitionEffect || 'fade';

    this.initProgram(effect);
    const trans = this.transitionGL[effect];
    if (!trans) {
      if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'development') {
        debugWarn('TransitionManager', `Transition effect "${effect}" program not found.`);
      }
      return;
    }

    // Ensure transition renders directly onto the default framebuffer at full viewport size
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (typeof gl.bindVertexArray === 'function') {
      gl.bindVertexArray(null);
    }
    if (gl.canvas && gl.canvas.width > 0 && gl.canvas.height > 0) {
      gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    }

    // Draw the quad (avoid gl.getParameter / gl.isEnabled GPU pipeline stalls)
    gl.useProgram(trans.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, trans.buffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    gl.uniform1f(trans.uProgress, progress);
    // Transition fragment shaders declare `uniform float uDirection;` where >0.5 means 'in' (clearing black)
    gl.uniform1f(trans.uDirection, this.transitionDirection === 'in' ? 1.0 : 0.0);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Restore canonical engine WebGL state
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    gl.disableVertexAttribArray(0);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.useProgram(null);
    if (this.renderManager) {
      this.renderManager._activeProgram = null;
      this.renderManager._frameUniformsUploadedFrame = -1;
    }
  }

  /**
   * Compiles and caches a transition shader program.
   * @param {string} effect - Name of the transition effect.
   * @returns {void}
   */
  initProgram(effect) {
    const gl = this.engine.gl;
    if (this.transitionGL[effect]) return;

    let effectName = effect;
    if (effectName.startsWith('fade')) {
      effectName = 'fade';
    }

    const [vsSource, fsSource] = fetchTransitionShaderFiles(effectName);
    const program = linkGlProgram(gl, vsSource, fsSource, {
      label: `transition:${effect}`,
      bindAttribs: [[0, 'aPosition']],
    });

    const quadBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    const vertices = new Float32Array([-1.0, -1.0, -1.0, 1.0, 1.0, -1.0, 1.0, 1.0]);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);

    const uProgress = gl.getUniformLocation(program, 'uProgress');
    const uDirection = gl.getUniformLocation(program, 'uDirection');

    this.transitionGL[effect] = {
      program,
      buffer: quadBuffer,
      uProgress,
      uDirection,
    };
  }

  /**
   * Stops the current transition immediately.
   * @returns {void}
   */
  stop() {
    this.isTransitioning = false;
    const cb = this.transitionCallback;
    this.transitionCallback = null;
    cb && cb();
  }

  /**
   * Releases all cached WebGL transition programs and buffers.
   * @returns {void}
   */
  dispose() {
    this.stop();
    const gl = this.engine?.gl;
    if (gl) {
      for (const trans of Object.values(this.transitionGL)) {
        if (trans?.buffer) gl.deleteBuffer(trans.buffer);
        if (trans?.program) gl.deleteProgram(trans.program);
      }
    }
    this.transitionGL = {};
  }
}
