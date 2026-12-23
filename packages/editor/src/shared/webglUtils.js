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
function isMobileWebKitOrCoarse() {
  if (typeof window === 'undefined' && typeof navigator === 'undefined') return false;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const platform = typeof navigator !== 'undefined' ? navigator.platform || '' : '';
  const touch = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
  return /iPhone|iPad|iPod|Android|Mobile|Silk/i.test(ua) || (platform === 'MacIntel' && touch > 1);
}

export function initWebGL2(canvas, options = {}) {
  const isTauriWebView =
    typeof window !== 'undefined' && window.pixosDesktop?.runtime === 'tauri-v2';
  const isMobile = isMobileWebKitOrCoarse();
  const gl = canvas.getContext('webgl2', {
    antialias: !(isTauriWebView || isMobile),
    alpha: options.alpha !== false,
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
  const isMobile = isMobileWebKitOrCoarse();
  const ratio = Math.min(globalThis.devicePixelRatio || 1, isTauriWebView || isMobile ? 1.5 : 2);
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

/**
 * Attach `webglcontextlost` and `webglcontextrestored` listeners to a canvas
 * and return an unsubscribe cleanup function.
 * @param {HTMLCanvasElement|null} canvas
 * @param {Function} [onLost]
 * @param {Function} [onRestored]
 * @returns {() => void}
 */
export function attachContextLossHandlers(canvas, onLost, onRestored) {
  if (!canvas || typeof canvas.addEventListener !== 'function') return () => {};
  const handleLost = event => {
    event.preventDefault();
    onLost?.(event);
  };
  const handleRestored = event => {
    onRestored?.(event);
  };
  canvas.addEventListener('webglcontextlost', handleLost, false);
  canvas.addEventListener('webglcontextrestored', handleRestored, false);
  return () => {
    canvas.removeEventListener('webglcontextlost', handleLost, false);
    canvas.removeEventListener('webglcontextrestored', handleRestored, false);
  };
}

/**
 * Explicitly release GPU resources for a WebGL context on unmount.
 * @param {WebGL2RenderingContext|WebGLRenderingContext|null} gl
 */
export function releaseWebGLContext(gl) {
  if (!gl || typeof gl.getExtension !== 'function') return;
  try {
    if (typeof gl.isContextLost === 'function' && gl.isContextLost()) return;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    // Non-fatal: browser may already have reclaimed the context
  }
}
