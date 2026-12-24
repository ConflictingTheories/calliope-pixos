/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import directionsSpec from 'pixospritz-specs/constants/directions.json';
import { paintChecker } from '../../shared/utils/paintChecker.js';

export { paintChecker };

export const DIRECTIONS = directionsSpec.spriteSheetRowOrder;

/**
 * Resolves the frame index list for an animation and direction.
 * @param {Record<string, any> | null} anim - Animation definition.
 * @param {string} dir - Direction key.
 * @returns {Array<number>}
 */
export const getAnimFrames = (anim, dir) => {
  if (!anim || !anim.frames) return [];
  if (Array.isArray(anim.frames)) return anim.frames;
  if (dir && Array.isArray(anim.frames[dir])) return anim.frames[dir];
  const firstArr = Object.values(anim.frames).find(Array.isArray);
  return firstArr || [];
};

export const DIRECTION_LABEL = {
  S: 'South',
  SW: 'South-West',
  W: 'West',
  NW: 'North-West',
  N: 'North',
  NE: 'North-East',
  E: 'East',
  SE: 'South-East',
};

/**
 * Clamps a numeric input to an integer within [min, max].
 * @param {any} value - Input value.
 * @param {number} min - Minimum bound.
 * @param {number} max - Maximum bound.
 * @returns {number}
 */
export const clampInt = (value, min, max) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.trunc(n)));
};

/**
 * Draws a single DPR-crisp cropped frame (and optional onion-skin previous frame)
 * into a preview canvas without distorting non-square or edge-clipped frames.
 * @param {HTMLCanvasElement} canvas - Target preview canvas.
 * @param {HTMLImageElement | null} image - Decoded spritesheet image.
 * @param {number[] | { x: number, y: number } | null} frame - Frame origin `[x, y]`.
 * @param {number[]} tile - Cell size `[tw, th]`.
 * @param {number} boxScale - Preview scale multiplier.
 * @param {number[] | null} anchor - Draw offset `[ax, ay]`.
 * @param {number[] | { x: number, y: number } | null} [onionFrame] - Optional previous frame for onion-skinning.
 */
export function drawFramePreview(canvas, image, frame, tile, boxScale, anchor, onionFrame = null) {
  if (!canvas) return;
  const logicalSize = Number(canvas.dataset?.logicalSize) || 192;
  const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  const backing = Math.round(logicalSize * dpr);
  if (canvas.width !== backing || canvas.height !== backing) {
    canvas.width = backing;
    canvas.height = backing;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, logicalSize, logicalSize);
  paintChecker(ctx, logicalSize, logicalSize, 10);
  if (!image || !frame || !tile) return;

  const [tw, th] = tile;
  const natW = image.naturalWidth || image.width || 0;
  const natH = image.naturalHeight || image.height || 0;
  if (natW <= 0 || natH <= 0) return;

  const available = logicalSize * 0.82 * (boxScale || 1);
  const fit = Math.min(available / Math.max(1, tw), available / Math.max(1, th));
  const dw = tw * fit;
  const dh = th * fit;
  const maxShiftX = (logicalSize - dw) / 2;
  const maxShiftY = (logicalSize - dh) / 2;
  const shiftX = Math.max(-maxShiftX, Math.min(maxShiftX, (anchor?.[0] || 0) * fit));
  const shiftY = Math.max(-maxShiftY, Math.min(maxShiftY, (anchor?.[1] || 0) * fit));
  const ox = (logicalSize - dw) / 2 + shiftX;
  const oy = (logicalSize - dh) / 2 + shiftY;

  // Ground baseline reference
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(logicalSize * 0.12, logicalSize * 0.86);
  ctx.lineTo(logicalSize * 0.88, logicalSize * 0.86);
  ctx.stroke();

  const paintOne = (f, alpha) => {
    const fx = Array.isArray(f) ? f[0] : f?.x;
    const fy = Array.isArray(f) ? f[1] : f?.y;
    if (!Number.isFinite(fx) || !Number.isFinite(fy)) return;

    const rawX = Math.floor(fx);
    const rawY = Math.floor(fy);
    const srcX = Math.max(0, rawX);
    const srcY = Math.max(0, rawY);
    const srcEndX = Math.min(natW, rawX + tw);
    const srcEndY = Math.min(natH, rawY + th);
    const srcW = srcEndX - srcX;
    const srcH = srcEndY - srcY;
    const outOfBounds = rawX < 0 || rawY < 0 || rawX + tw > natW || rawY + th > natH;

    if (srcW > 0 && srcH > 0) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(
        image,
        srcX,
        srcY,
        srcW,
        srcH,
        ox + (srcX - rawX) * fit,
        oy + (srcY - rawY) * fit,
        srcW * fit,
        srcH * fit
      );
      ctx.restore();
    }

    if (outOfBounds && alpha >= 0.99) {
      ctx.save();
      ctx.strokeStyle = '#ef4444';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(ox, oy, dw, dh);
      ctx.restore();
    }
  };

  if (onionFrame) paintOne(onionFrame, 0.28);
  paintOne(frame, 1);
}
