/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { create, frustum, perspective, multiply, invert } from '../../utils/math/matrix4.js';
import { degToRad } from '../../utils/math/vector.js';

/**
 * Sets up the projection matrix based on the camera's field of view and canvas aspect ratio.
 * Configures the WebGL viewport and depth/blend states.
 * @param {import('./RenderManager.js').default} rm
 */
export function initProjectionForRenderManager(rm) {
  const { gl } = rm.engine;
  const fieldOfView = degToRad(rm.camera.fov);
  const viewW = Math.max(1, rm._cachedClientWidth || gl.canvas.width || 1);
  const viewH = Math.max(1, rm._cachedClientHeight || gl.canvas.height || 1);
  const aspect = viewW / viewH;
  const zNear = rm.camera.zNear ?? 0.1;
  const zFar = rm.camera.zFar ?? 160.0;

  gl.enable(gl.DEPTH_TEST);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.enable(gl.BLEND);
  gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);

  if (!rm.camera.uViewMat) {
    rm.camera.uViewMat = create();
  }
  const projKey = `${viewW}:${viewH}:${rm.camera.fov}:${zNear}:${zFar}`;
  if (rm._lastProjKey !== projKey || !rm.uProjMat) {
    rm.uProjMat = perspective(fieldOfView, aspect, zNear, zFar);
    // PixoSpritz uses a Z-up world with top-down screen-Y orientation; inverting clip Y
    // aligns tile/sprite projection with the 2D HUD and picker coordinates.
    rm.uProjMat[5] *= -1;
    rm._lastProjKey = projKey;
  }
}

/**
 * Applies a 1x1 pixel frustum for optimized object picking.
 * Narrows the view to a single pixel under the mouse cursor while matching
 * the Y-inverted clip space used by `initProjectionForRenderManager`.
 * @param {import('./RenderManager.js').default} rm
 */
export function applyPixelFrustumForRenderManager(rm) {
  const { gl } = rm.engine;
  const zNear = rm.camera.zNear ?? 0.1;
  const zFar = rm.camera.zFar ?? 160.0;

  const canvasW = Math.max(1, gl.canvas.width || gl.canvas.clientWidth || 1);
  const canvasH = Math.max(1, gl.canvas.height || gl.canvas.clientHeight || 1);
  const clientW = Math.max(1, gl.canvas.clientWidth || canvasW);
  const clientH = Math.max(1, gl.canvas.clientHeight || canvasH);
  const aspect = clientW / clientH;
  const top = Math.tan(degToRad(rm.camera.fov) * 0.5) * zNear;
  const bottom = -top;
  const left = aspect * bottom;
  const right = aspect * top;
  const width = Math.abs(right - left);
  const height = Math.abs(top - bottom);

  // Use canvas mouse position (already scaled to gl.canvas buffer pixels).
  const mousePos = rm.engine.inputManager?.mouse?.position;
  const rawPixelX = mousePos && Number.isFinite(mousePos.x) ? mousePos.x : 0;
  const rawPixelY = mousePos && Number.isFinite(mousePos.y) ? mousePos.y : 0;
  const pixelX = Math.max(0, Math.min(canvasW - 1, rawPixelX));
  const pixelY = Math.max(0, Math.min(canvasH - 1, rawPixelY));

  // Match initProjection()'s clip-Y flip (top of DOM canvas maps to bottom=-top pre-flip).
  const subLeft = left + (pixelX * width) / canvasW;
  const subBottom = bottom + (pixelY * height) / canvasH;
  const subWidth = width / canvasW;
  const subHeight = height / canvasH;

  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.viewport(0, 0, 1, 1); // Set viewport to 1x1 pixel

  rm._lastProjKey = null;
  rm.uProjMat = frustum(subLeft, subLeft + subWidth, subBottom, subBottom + subHeight, zNear, zFar);
  rm.uProjMat[5] *= -1; // Apply the same Y-axis inversion as in initProjection
  rm.uProjMat[9] *= -1;
}

/**
 * Renders the skybox using an inverse view-rotation projection matrix mapped
 * from world Z-up to skybox Y-up coordinates so the sky orbits with camera yaw/pitch.
 * @param {import('./RenderManager.js').default} rm
 */
export function renderSkyboxForRenderManager(rm) {
  if (!rm.engine.spritz.loaded) return;
  let matrix = rm.uProjMat;
  if (rm.camera?.uViewMat && rm.uProjMat) {
    const vm = rm.camera.uViewMat;
    const viewRot = rm._skyboxViewRot || (rm._skyboxViewRot = new Float32Array(16));
    viewRot[0] = vm[0];
    viewRot[1] = vm[1];
    viewRot[2] = vm[2];
    viewRot[3] = 0;
    viewRot[4] = vm[4];
    viewRot[5] = vm[5];
    viewRot[6] = vm[6];
    viewRot[7] = 0;
    viewRot[8] = vm[8];
    viewRot[9] = vm[9];
    viewRot[10] = vm[10];
    viewRot[11] = 0;
    viewRot[12] = 0;
    viewRot[13] = 0;
    viewRot[14] = 0;
    viewRot[15] = 1;
    const vpScratch = rm._skyboxVP || (rm._skyboxVP = new Float32Array(16));
    multiply(vpScratch, rm.uProjMat, viewRot);
    const vpInv = invert(vpScratch);
    // Column-major basis swap: world (X, Y, Z) -> skybox (X, Z, -Y)
    const zUpToYUp =
      rm._skyboxZUpToYUp ||
      (rm._skyboxZUpToYUp = new Float32Array([1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1]));
    const finalScratch = rm._skyboxFinal || (rm._skyboxFinal = new Float32Array(16));
    multiply(finalScratch, zUpToYUp, vpInv);
    matrix = finalScratch;
  }
  rm.skyboxManager.renderSkybox(matrix);
}

/**
 * Handles canvas resize events. Updates projection matrix and viewport.
 * @param {import('./RenderManager.js').default} rm
 * @param {number} width
 * @param {number} height
 * @param {number} [clientWidth]
 * @param {number} [clientHeight]
 */
export function handleResizeForRenderManager(rm, width, height, clientWidth, clientHeight) {
  const { gl } = rm.engine;
  const safeW = Math.max(1, Math.floor(width || 1));
  const safeH = Math.max(1, Math.floor(height || 1));
  rm._cachedClientWidth = clientWidth || safeW;
  rm._cachedClientHeight = clientHeight || safeH;

  // Update viewport
  gl.viewport(0, 0, safeW, safeH);

  // Recalculate projection matrix with new aspect ratio
  const fieldOfView = degToRad(rm.camera.fov);
  const aspect = safeW / safeH;
  const zNear = rm.camera.zNear ?? 0.1;
  const zFar = rm.camera.zFar ?? 160.0;

  rm.uProjMat = perspective(fieldOfView, aspect, zNear, zFar);
  // Maintain Y-flip for coordinate system compatibility
  rm.uProjMat[5] *= -1;
  rm._lastProjKey = `${safeW}:${safeH}:${rm.camera.fov}:${zNear}:${zFar}`;

  // Update effect manager
  rm.effectManager.handleResize(safeW, safeH);
}

/**
 * Configures crisp pixel-art integer scaling and canvas sampling behavior.
 * @param {import('./RenderManager.js').default} rm
 * @param {{ integerScale?: boolean, crispSampling?: boolean, baseWidth?: number, baseHeight?: number }} [opts={}]
 */
export function setPixelArtScalingForRenderManager(rm, opts = {}) {
  if (typeof opts.integerScale === 'boolean') {
    rm.pixelArtScaling.integerScale = opts.integerScale;
  }
  if (typeof opts.crispSampling === 'boolean') {
    rm.pixelArtScaling.crispSampling = opts.crispSampling;
  }
  if (Number.isFinite(Number(opts.baseWidth)) && Number(opts.baseWidth) > 0) {
    rm.pixelArtScaling.baseWidth = Math.trunc(Number(opts.baseWidth));
  }
  if (Number.isFinite(Number(opts.baseHeight)) && Number(opts.baseHeight) > 0) {
    rm.pixelArtScaling.baseHeight = Math.trunc(Number(opts.baseHeight));
  }
  const canvas = rm.engine?.gl?.canvas;
  if (canvas) {
    if (canvas.style) {
      canvas.style.imageRendering = rm.pixelArtScaling.crispSampling ? 'pixelated' : 'auto';
    }
    if (rm.pixelArtScaling.integerScale) {
      const availW =
        canvas.parentElement?.clientWidth ||
        canvas.clientWidth ||
        canvas.width ||
        rm.pixelArtScaling.baseWidth;
      const availH =
        canvas.parentElement?.clientHeight ||
        canvas.clientHeight ||
        canvas.height ||
        rm.pixelArtScaling.baseHeight;
      const scale = Math.max(
        1,
        Math.floor(
          Math.min(availW / rm.pixelArtScaling.baseWidth, availH / rm.pixelArtScaling.baseHeight)
        )
      );
      rm.pixelArtScaling.activeScale = scale;
    } else {
      rm.pixelArtScaling.activeScale = 1;
    }
  }
  return { ...rm.pixelArtScaling };
}
