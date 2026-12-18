/*
 * ---------------------------------------------------------------
 *          PixoSpritz – Editor – WebGL Utilities
 * ---------------------------------------------------------------
 * Copyright (c) 2022‑2025  Kyle Derby MacInnis
 *
 * Minimal WebGL2 context initialization and DPR-aware viewport resize
 * helpers shared by Studio's canonical `WebGL3DCanvas`.
 * All shader programs, lighting, shadows, post-processing, and matrix math
 * live in `pixospritz-core` (`UnifiedViewportRenderer` / `ViewportMeshBuilder`).
 */

/**
 * Initialize a WebGL 2.0 context with alpha blending and depth testing enabled.
 * @param {HTMLCanvasElement} canvas - Target canvas element.
 * @returns {WebGL2RenderingContext|null}
 */
export function initWebGL2(canvas) {
  const gl = canvas.getContext('webgl2', {
    antialias: true,
    alpha: true,
    premultipliedAlpha: false,
  });

  if (!gl) {
    console.error('WebGL 2.0 not supported');
    return null;
  }

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  return gl;
}

/**
 * Resize the canvas backing store to match its CSS layout box (capped at 2x DPR)
 * and update the WebGL viewport accordingly.
 * @param {HTMLCanvasElement} canvas - Target canvas element.
 * @param {WebGL2RenderingContext} gl - Active WebGL2 rendering context.
 * @returns {boolean} True when the backing store dimensions changed.
 */
export function resizeCanvas(canvas, gl) {
  const displayWidth = canvas.clientWidth;
  const displayHeight = canvas.clientHeight;
  if (displayWidth <= 0 || displayHeight <= 0) return false;

  const ratio = Math.min(globalThis.devicePixelRatio || 1, 2);
  const backingWidth = Math.max(1, Math.round(displayWidth * ratio));
  const backingHeight = Math.max(1, Math.round(displayHeight * ratio));

  if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
    canvas.width = backingWidth;
    canvas.height = backingHeight;
    gl.viewport(0, 0, backingWidth, backingHeight);
    return true;
  }
  return false;
}
