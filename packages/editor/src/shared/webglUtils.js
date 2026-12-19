/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – WebGL Utilities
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
  const isTauriWebView =
    typeof window !== 'undefined' && window.pixosDesktop?.runtime === 'tauri-v2';
  const gl = canvas.getContext('webgl2', {
    antialias: !isTauriWebView,
    alpha: !isTauriWebView,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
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
 * Resize the canvas backing store to match its CSS layout box (capped at 2x DPR,
 * or 1.5x in Tauri WKWebView for smooth Metal fillrate) and update the WebGL viewport.
 * @param {HTMLCanvasElement} canvas - Target canvas element.
 * @param {WebGL2RenderingContext} gl - Active WebGL2 rendering context.
 * @returns {boolean} True when the backing store dimensions changed.
 */
export function resizeCanvas(canvas, gl) {
  const displayWidth = canvas.clientWidth;
  const displayHeight = canvas.clientHeight;
  if (displayWidth <= 0 || displayHeight <= 0) return false;

  const isTauriWebView =
    typeof window !== 'undefined' && window.pixosDesktop?.runtime === 'tauri-v2';
  const ratio = Math.min(globalThis.devicePixelRatio || 1, isTauriWebView ? 1.5 : 2);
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
