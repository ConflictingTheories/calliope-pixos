/**
 * Dual-Buffer Integer Pixel Framebuffer for PixoSpritz Pixel-Art VFX & Transitions.
 *
 * Native PixoSpritz architecture:
 * - Integer-snapped `color` buffer (Uint32Array, packed ABGR little-endian for fast ImageData blit)
 * - Separate `light` buffer (Uint32Array, additive emissive glow for crisp pixel-art bloom)
 * - Layer-aware drawing (`back` behind actor, `front` in front of actor)
 * - Deterministic PRNG and 4x4 Bayer ordered dithering for authentic retro effects & transitions
 */

import { mulberry32 } from '../physics/FixedStep.js';

export const BAYER_4X4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/**
 * Creates a dual-buffer pixel framebuffer.
 * @param {number} w - Logical pixel width (e.g. 280 or 320)
 * @param {number} h - Logical pixel height (e.g. 110 or 180)
 * @param {number} [ox=0] - World X origin offset
 * @param {number} [oy=0] - World Y origin offset
 * @returns {Record<string, any>}
 */
export function createPixelFrame(w = 280, h = 110, ox = 0, oy = 0) {
  const width = Math.max(1, Math.floor(w));
  const height = Math.max(1, Math.floor(h));
  return {
    w: width,
    h: height,
    ox: Math.floor(ox),
    oy: Math.floor(oy),
    color: new Uint32Array(width * height),
    light: new Uint32Array(width * height),
  };
}

/**
 * Clears both color and light buffers.
 * @param {number} frame - Frame.
 */
export function clearPixelFrame(frame) {
  frame.color.fill(0);
  frame.light.fill(0);
}

/**
 * Deterministic Mulberry32 PRNG.
 * @param {number} [seed] - Seed.
 * @returns {Function}
 */
export function createRng(seed = 1337) {
  return mulberry32(Number(seed) >>> 0 || 1);
}

/**
 * Packs 8-bit RGBA into little-endian ABGR Uint32.
 * @param {number} r - R.
 * @param {number} g - G.
 * @param {number} b - B.
 * @param {number} [a] - A.
 * @returns {number}
 */
export function packRgba(r, g, b, a = 255) {
  return (
    (((Math.max(0, Math.min(255, a | 0)) & 0xff) << 24) |
      ((Math.max(0, Math.min(255, b | 0)) & 0xff) << 16) |
      ((Math.max(0, Math.min(255, g | 0)) & 0xff) << 8) |
      (Math.max(0, Math.min(255, r | 0)) & 0xff)) >>>
    0
  );
}

/**
 * Parses `#rgb` or `#rrggbb` hex into packed ABGR Uint32 with optional alpha (0-255).
 * @param {string} [hex] - Hex.
 * @param {number} [alpha] - Alpha.
 */
export function parseHexColor(hex = '#ffffff', alpha = 255) {
  const s = String(hex || '#ffffff')
    .trim()
    .replace(/^#/, '');
  let r = 255;
  let g = 255;
  let b = 255;
  if (s.length === 3) {
    r = parseInt(s[0] + s[0], 16) || 0;
    g = parseInt(s[1] + s[1], 16) || 0;
    b = parseInt(s[2] + s[2], 16) || 0;
  } else if (s.length >= 6) {
    r = parseInt(s.slice(0, 2), 16) || 0;
    g = parseInt(s.slice(2, 4), 16) || 0;
    b = parseInt(s.slice(4, 6), 16) || 0;
  }
  return packRgba(r, g, b, alpha);
}

/**
 * Returns true if pixel `(x, y)` passes a 4x4 ordered Bayer threshold `t` in `[0, 1]`.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {number} t - T.
 * @returns {boolean}
 */
export function bayerTest(x, y, t) {
  if (t <= 0) return false;
  if (t >= 1) return true;
  const idx = ((y & 3) << 2) | (x & 3);
  return t > BAYER_4X4[idx] / 16;
}

/**
 * Alpha-over blends src onto dst (both packed ABGR).
 * @param {*} dst - Dst.
 * @param {string} src - Src.
 */
function blendOver(dst, src) {
  const sa = (src >>> 24) & 0xff;
  if (sa === 0) return dst;
  if (sa === 255) return src;
  const da = (dst >>> 24) & 0xff;
  if (da === 0) return src;
  const inv = 255 - sa;
  const r = (((src & 0xff) * sa + (dst & 0xff) * inv) / 255) | 0;
  const g = ((((src >>> 8) & 0xff) * sa + ((dst >>> 8) & 0xff) * inv) / 255) | 0;
  const b = ((((src >>> 16) & 0xff) * sa + ((dst >>> 16) & 0xff) * inv) / 255) | 0;
  const a = Math.min(255, (sa + (da * inv) / 255) | 0);
  return packRgba(r, g, b, a);
}

/**
 * Additive blend for the emissive light buffer.
 * @param {*} dst - Dst.
 * @param {string} src - Src.
 */
function blendAdd(dst, src) {
  const sa = (src >>> 24) & 0xff;
  if (sa === 0) return dst;
  const scale = sa / 255;
  const r = Math.min(255, (dst & 0xff) + (((src & 0xff) * scale) | 0));
  const g = Math.min(255, ((dst >>> 8) & 0xff) + ((((src >>> 8) & 0xff) * scale) | 0));
  const b = Math.min(255, ((dst >>> 16) & 0xff) + ((((src >>> 16) & 0xff) * scale) | 0));
  const a = Math.min(255, ((dst >>> 24) & 0xff) + sa);
  return packRgba(r, g, b, a);
}

/**
 * Plots a single integer-snapped pixel into color and optional light buffers.
 * @param {number} frame - Frame.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {number} colorAbgr - Color abgr.
 * @param {number} [lightAbgr] - Light abgr.
 */
export function plotPixel(frame, x, y, colorAbgr, lightAbgr = 0) {
  const px = Math.floor(x) - frame.ox;
  const py = Math.floor(y) - frame.oy;
  if (px < 0 || py < 0 || px >= frame.w || py >= frame.h) return;
  const idx = py * frame.w + px;
  if (colorAbgr) frame.color[idx] = blendOver(frame.color[idx], colorAbgr);
  if (lightAbgr) frame.light[idx] = blendAdd(frame.light[idx], lightAbgr);
}

/**
 * Draws a filled integer-snapped rectangle.
 * @param {number} frame - Frame.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {number} w - W.
 * @param {number} h - H.
 * @param {number} colorAbgr - Color abgr.
 * @param {number} [lightAbgr] - Light abgr.
 */
export function drawPixelRect(frame, x, y, w, h, colorAbgr, lightAbgr = 0) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = x0 + Math.floor(w);
  const y1 = y0 + Math.floor(h);
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      plotPixel(frame, px, py, colorAbgr, lightAbgr);
    }
  }
}

/**
 * Draws a filled pixel circle.
 * @param {number} frame - Frame.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @param {number} r - R.
 * @param {number} colorAbgr - Color abgr.
 * @param {number} [lightAbgr] - Light abgr.
 */
export function drawPixelCircle(frame, cx, cy, r, colorAbgr, lightAbgr = 0) {
  const ri = Math.max(0, Math.round(r));
  const r2 = ri * ri;
  for (let dy = -ri; dy <= ri; dy++) {
    for (let dx = -ri; dx <= ri; dx++) {
      if (dx * dx + dy * dy <= r2) {
        plotPixel(frame, cx + dx, cy + dy, colorAbgr, lightAbgr);
      }
    }
  }
}

/**
 * Draws an elliptical pixel ring (isometric-friendly when yScale < 1).
 * @param {number} frame - Frame.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @param {number} rx - Rx.
 * @param {number} ry - Ry.
 * @param {number} colorAbgr - Color abgr.
 * @param {number} [lightAbgr] - Light abgr.
 * @param {number} [thickness] - Thickness.
 */
export function drawPixelRing(frame, cx, cy, rx, ry, colorAbgr, lightAbgr = 0, thickness = 1) {
  const steps = Math.max(16, Math.ceil(Math.max(rx, ry) * 6));
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    for (let t = 0; t < thickness; t++) {
      const px = cx + Math.cos(a) * Math.max(0, rx - t);
      const py = cy + Math.sin(a) * Math.max(0, ry - t * (ry / Math.max(1, rx)));
      plotPixel(frame, px, py, colorAbgr, lightAbgr);
    }
  }
}

/**
 * Draws a Bresenham integer pixel line.
 * @param {number} frame - Frame.
 * @param {number} x0 - X0.
 * @param {number} y0 - Y0.
 * @param {number} x1 - X1.
 * @param {number} y1 - Y1.
 * @param {number} colorAbgr - Color abgr.
 * @param {number} [lightAbgr] - Light abgr.
 * @param {number} [width] - Width.
 */
export function drawPixelLine(frame, x0, y0, x1, y1, colorAbgr, lightAbgr = 0, width = 1) {
  let ix0 = Math.round(x0);
  let iy0 = Math.round(y0);
  const ix1 = Math.round(x1);
  const iy1 = Math.round(y1);
  const dx = Math.abs(ix1 - ix0);
  const dy = Math.abs(iy1 - iy0);
  const sx = ix0 < ix1 ? 1 : -1;
  const sy = iy0 < iy1 ? 1 : -1;
  let err = dx - dy;

  for (let guard = 0; guard < 1024; guard++) {
    if (width <= 1) {
      plotPixel(frame, ix0, iy0, colorAbgr, lightAbgr);
    } else {
      drawPixelCircle(frame, ix0, iy0, Math.floor(width / 2), colorAbgr, lightAbgr);
    }
    if (ix0 === ix1 && iy0 === iy1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      ix0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      iy0 += sy;
    }
  }
}

/**
 * Draws a 4-point pixel sparkle / glint star.
 * @param {number} frame - Frame.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @param {*} armLen - Arm len.
 * @param {number} colorAbgr - Color abgr.
 * @param {number} [lightAbgr] - Light abgr.
 */
export function drawPixelSparkle(frame, cx, cy, armLen, colorAbgr, lightAbgr = 0) {
  const n = Math.max(1, Math.round(armLen));
  plotPixel(frame, cx, cy, colorAbgr, lightAbgr);
  for (let i = 1; i <= n; i++) {
    plotPixel(frame, cx + i, cy, colorAbgr, lightAbgr);
    plotPixel(frame, cx - i, cy, colorAbgr, lightAbgr);
    plotPixel(frame, cx, cy + i, colorAbgr, lightAbgr);
    plotPixel(frame, cx, cy - i, colorAbgr, lightAbgr);
  }
}

/**
 * Composites `frame.color` and pixel-snapped additive `frame.light` halo
 * into a Uint32Array (or ImageData.data) of matching dimensions.
 * @param {number} frame - Frame.
 * @param {*} [outUint32] - Out uint32.
 * @param {{ bloomIntensity?: number }} [options] - Options object.
 * @returns {Uint32Array}
 */
function addLightContribution(out, tIdx, lr, lg, lb, la, factor) {
  const dst = out[tIdx];
  const dr = dst & 0xff;
  const dg = (dst >>> 8) & 0xff;
  const db = (dst >>> 16) & 0xff;
  const da = (dst >>> 24) & 0xff;
  const s = (la / 255) * factor;
  out[tIdx] = packRgba(
    Math.min(255, dr + ((lr * s) | 0)),
    Math.min(255, dg + ((lg * s) | 0)),
    Math.min(255, db + ((lb * s) | 0)),
    Math.min(255, da + ((la * factor) | 0))
  );
}

export function compositePixelFrame(frame, outUint32 = null, { bloomIntensity = 0.45 } = {}) {
  const len = frame.w * frame.h;
  const out = outUint32 || new Uint32Array(len);
  const { w, h, color, light } = frame;

  // Copy base color
  out.set(color);

  // Add crisp 1-pixel Manhattan glow from light buffer (zero per-pixel closures!)
  if (bloomIntensity > 0) {
    const kCenter = Math.min(1, bloomIntensity * 1.4);
    const kNeighbor = bloomIntensity * 0.45;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const idx = row + x;
        const l = light[idx];
        if (!l) continue;
        const la = (l >>> 24) & 0xff;
        if (!la) continue;
        const lr = l & 0xff;
        const lg = (l >>> 8) & 0xff;
        const lb = (l >>> 16) & 0xff;

        addLightContribution(out, idx, lr, lg, lb, la, kCenter);
        if (x > 0) addLightContribution(out, idx - 1, lr, lg, lb, la, kNeighbor);
        if (x + 1 < w) addLightContribution(out, idx + 1, lr, lg, lb, la, kNeighbor);
        if (y > 0) addLightContribution(out, idx - w, lr, lg, lb, la, kNeighbor);
        if (y + 1 < h) addLightContribution(out, idx + w, lr, lg, lb, la, kNeighbor);
      }
    }
  }
  return out;
}

/**
 * Blits a PixelFrame onto a 2D canvas context with crisp nearest-neighbor scaling.
 * Reuses cached offscreen `<canvas>` + `ImageData` on `frame` to prevent allocating
 * 60 detached GPU IOSurfaces/sec on iOS Safari / WebKit!
 */
export function blitPixelFrameToCanvas(
  frame,
  ctx,
  destX = 0,
  destY = 0,
  destW = null,
  destH = null
) {
  if (!ctx || typeof document === 'undefined') return;
  const dw = destW ?? ctx.canvas?.width ?? frame.w;
  const dh = destH ?? ctx.canvas?.height ?? frame.h;

  let off = frame._offCanvas;
  let octx = frame._offCtx;
  let img = frame._imgData;
  let u32 = frame._u32;

  if (!off || off.width !== frame.w || off.height !== frame.h || !octx || !img || !u32) {
    off = document.createElement('canvas');
    off.width = frame.w;
    off.height = frame.h;
    octx = off.getContext('2d');
    if (!octx) return;
    img = octx.createImageData?.(frame.w, frame.h);
    if (!img || !img.data || img.data.byteLength < frame.w * frame.h * 4) return;
    u32 = new Uint32Array(img.data.buffer, img.data.byteOffset, frame.w * frame.h);
    frame._offCanvas = off;
    frame._offCtx = octx;
    frame._imgData = img;
    frame._u32 = u32;
  }

  compositePixelFrame(frame, u32);
  octx.putImageData?.(img, 0, 0);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(off, 0, 0, frame.w, frame.h, destX, destY, dw, dh);
  ctx.restore();
}
