/**
 * Deterministic Sprite Post-Processor for PixoSpritz AI Asset Pipeline
 *
 * Implements:
 * 1. Corner-sampled adaptive HSV flood-fill chroma-key removal + edge despill
 * 2. Alpha-projection valley detection (fixes diffusion grid drift)
 * 3. Median-height normalization & exact foot-baseline pinning
 * 4. Shared 32-color palette quantization seeded from Frame 0
 * 5. Pre-commit pixel metrics for asset-validation.js
 */

import { ASSET_LAYOUTS } from 'pixospritz-specs/asset-layouts';

/**
 * Convert RGB [0..255] to HSV (h in [0..360), s in [0..1], v in [0..1]).
 * @param {number} r - R.
 * @param {number} g - G.
 * @param {number} b - B.
 * @returns {{ h: number, s: number, v: number }}
 */
export function rgbToHsv(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 1e-6) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }
  const s = max > 1e-6 ? d / max : 0;
  return { h, s, v: max };
}

/**
 * Executes hue distance.
 * @param {number} h1 - H1.
 * @param {number} h2 - H2.
 * @returns {number}
 */
function hueDistance(h1, h2) {
  const diff = Math.abs(h1 - h2);
  return Math.min(diff, 360 - diff);
}

/**
 * Adaptive border flood-fill chroma removal + edge despill on an RGBA pixel buffer.
 * Returns a new Uint8ClampedArray.
 * @param {[number, number, number, number]} rgba - RGBA.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @param {{ hueTolerance?: any, satTolerance?: any, valTolerance?: any, despill?: any, keyRgb?: any }} [options] - Options.
 * @returns {Uint8ClampedArray}
 */
export function removeChromaKey(rgba, width, height, options = {}) {
  const out = new Uint8ClampedArray(rgba);
  const hueTol = options.hueTolerance ?? 32;
  const satTol = options.satTolerance ?? 0.35;
  const valTol = options.valTolerance ?? 0.35;
  const despill = options.despill !== false;

  // Sample the 4 corners to determine key color unless explicitly supplied
  const corners = [
    0,
    (width - 1) * 4,
    (height - 1) * width * 4,
    ((height - 1) * width + (width - 1)) * 4,
  ];
  let keyR = 255;
  let keyG = 0;
  let keyB = 255;
  if (Array.isArray(options.keyRgb) && options.keyRgb.length === 3) {
    [keyR, keyG, keyB] = options.keyRgb;
  } else {
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let count = 0;
    for (const idx of corners) {
      if (out[idx + 3] > 0) {
        rSum += out[idx];
        gSum += out[idx + 1];
        bSum += out[idx + 2];
        count++;
      }
    }
    if (count > 0) {
      keyR = Math.round(rSum / count);
      keyG = Math.round(gSum / count);
      keyB = Math.round(bSum / count);
    }
  }
  const keyHsv = rgbToHsv(keyR, keyG, keyB);

  const isKeyPixel = idx => {
    const a = out[idx + 3];
    if (a === 0) return true;
    const hsv = rgbToHsv(out[idx], out[idx + 1], out[idx + 2]);
    if (keyHsv.s < 0.12) {
      // Neutral key fallback (e.g. flat gray/white)
      return hsv.s < 0.18 && Math.abs(hsv.v - keyHsv.v) <= valTol;
    }
    return (
      hueDistance(hsv.h, keyHsv.h) <= hueTol &&
      Math.abs(hsv.s - keyHsv.s) <= satTol &&
      Math.abs(hsv.v - keyHsv.v) <= valTol
    );
  };

  // BFS flood-fill starting from all border pixels matching the chroma key
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const enqueue = (x, y) => {
    const p = y * width + x;
    if (visited[p]) return;
    if (isKeyPixel(p * 4)) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < width; x++) {
    enqueue(x, 0);
    enqueue(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    enqueue(0, y);
    enqueue(width - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    const idx = p * 4;
    out[idx] = 0;
    out[idx + 1] = 0;
    out[idx + 2] = 0;
    out[idx + 3] = 0;

    const x = p % width;
    const y = (p - x) / width;
    if (x > 0) enqueue(x - 1, y);
    if (x + 1 < width) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y + 1 < height) enqueue(x, y + 1);
  }

  // Edge despill: attenuate key-color fringe on pixels adjacent to transparent background
  if (despill && keyHsv.s >= 0.25) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        const idx = p * 4;
        if (out[idx + 3] === 0) continue;
        const hasTransparentNeighbor =
          (x > 0 && out[(p - 1) * 4 + 3] === 0) ||
          (x + 1 < width && out[(p + 1) * 4 + 3] === 0) ||
          (y > 0 && out[(p - width) * 4 + 3] === 0) ||
          (y + 1 < height && out[(p + width) * 4 + 3] === 0);
        if (!hasTransparentNeighbor) continue;
        const hsv = rgbToHsv(out[idx], out[idx + 1], out[idx + 2]);
        if (hueDistance(hsv.h, keyHsv.h) <= hueTol * 1.4) {
          // Pull fringe toward neutral luminance
          const lum = Math.round(out[idx] * 0.299 + out[idx + 1] * 0.587 + out[idx + 2] * 0.114);
          out[idx] = Math.round(out[idx] * 0.35 + lum * 0.65);
          out[idx + 1] = Math.round(out[idx + 1] * 0.35 + lum * 0.65);
          out[idx + 2] = Math.round(out[idx + 2] * 0.35 + lum * 0.65);
        }
      }
    }
  }

  return out;
}

/**
 * Alpha-projection valley detection to slice a spritesheet into `count` cells along `axis` ('x' | 'y').
 * Returns an array of `count + 1` integer cut coordinates `[0, cut1, ..., size]`.
 * @param {[number, number, number, number]} rgba - RGBA.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @param {number} count - Count.
 * @param {string} [axis] - Axis.
 * @returns {number[]}
 */
export function findAlphaValleys(rgba, width, height, count, axis = 'x') {
  const size = axis === 'x' ? width : height;
  const proj = new Float32Array(size);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = rgba[(y * width + x) * 4 + 3];
      if (a > 16) {
        proj[axis === 'x' ? x : y] += 1;
      }
    }
  }

  const cuts = [0];
  const nominal = size / count;
  const searchRadius = Math.max(2, Math.floor(nominal * 0.22));

  for (let i = 1; i < count; i++) {
    const center = Math.round(i * nominal);
    const start = Math.max(cuts[i - 1] + 1, center - searchRadius);
    const end = Math.min(size - 1, center + searchRadius);
    let bestPos = center;
    let bestVal = Infinity;
    for (let p = start; p <= end; p++) {
      if (proj[p] < bestVal) {
        bestVal = proj[p];
        bestPos = p;
      }
    }
    cuts.push(bestPos);
  }
  cuts.push(size);
  return cuts;
}

/**
 * Slice, normalize height to Frame 0, center horizontally, and pin feet to exact `footBaselineY`.
 * @param {[number, number, number, number]} rgba - RGBA.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @param {{ layout?: any, cols?: any, rows?: any, frameWidth?: number, [key: string]: any }} [options] - Options.
 * @returns {{ rgba: Uint8ClampedArray, width: number, height: number }}
 */
export function normalizeAndPinFrames(rgba, width, height, options = {}) {
  const layout = options.layout || ASSET_LAYOUTS.tacticalUnitSprite;
  const cols = options.cols ?? layout.cols ?? 4;
  const rows = options.rows ?? layout.views?.length ?? layout.rows ?? 2;
  const frameWidth = options.frameWidth ?? layout.frameWidth ?? 64;
  const frameHeight = options.frameHeight ?? layout.frameHeight ?? 96;
  const footBaselineY =
    options.footBaselineY ?? layout.footBaselineY ?? Math.round(frameHeight * 0.9167);

  const xCuts = findAlphaValleys(rgba, width, height, cols, 'x');
  const yCuts = findAlphaValleys(rgba, width, height, rows, 'y');

  const outW = cols * frameWidth;
  const outH = rows * frameHeight;
  const out = new Uint8ClampedArray(outW * outH * 4);

  // Measure bounding boxes per cell
  const boxes = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = xCuts[c];
      const x1 = xCuts[c + 1];
      const y0 = yCuts[r];
      const y1 = yCuts[r + 1];
      let minX = x1;
      let maxX = x0 - 1;
      let minY = y1;
      let maxY = y0 - 1;
      let sumX = 0;
      let count = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          if (rgba[(y * width + x) * 4 + 3] > 16) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
            sumX += x;
            count++;
          }
        }
      }
      boxes.push({
        r,
        c,
        empty: count === 0,
        minX,
        maxX,
        minY,
        maxY,
        w: count > 0 ? maxX - minX + 1 : 0,
        h: count > 0 ? maxY - minY + 1 : 0,
        centroidX: count > 0 ? sumX / count : (x0 + x1) / 2,
      });
    }
  }

  // Reference height from Frame 0 (or median of non-empty frames)
  const nonEmptyHeights = boxes
    .filter(b => !b.empty)
    .map(b => b.h)
    .sort((a, b) => a - b);
  const refH =
    !boxes[0]?.empty && boxes[0]?.h > 0
      ? boxes[0].h
      : nonEmptyHeights.length > 0
        ? nonEmptyHeights[Math.floor(nonEmptyHeights.length / 2)]
        : frameHeight * 0.75;

  const targetCharH = Math.min(footBaselineY - 2, Math.max(8, Math.round(frameHeight * 0.78)));
  const baseScale = refH > 0 ? targetCharH / refH : 1;

  for (const box of boxes) {
    if (box.empty) continue;
    const dstH = Math.max(1, Math.min(footBaselineY, Math.round(box.h * baseScale)));
    const scale = dstH / box.h;
    const dstW = Math.max(1, Math.min(frameWidth, Math.round(box.w * scale)));

    const cellOriginX = box.c * frameWidth;
    const cellOriginY = box.r * frameHeight;
    const relCentroid = (box.centroidX - box.minX) * scale;
    let dstLeft = Math.round(frameWidth / 2 - relCentroid);
    dstLeft = Math.max(0, Math.min(frameWidth - dstW, dstLeft));
    const dstTop = Math.max(0, footBaselineY - dstH + 1);

    // Nearest-neighbor resample into normalized frame
    for (let dy = 0; dy < dstH; dy++) {
      const sy = Math.min(box.maxY, box.minY + Math.floor(dy / scale));
      const outY = cellOriginY + dstTop + dy;
      if (outY < cellOriginY || outY >= cellOriginY + frameHeight) continue;
      for (let dx = 0; dx < dstW; dx++) {
        const sx = Math.min(box.maxX, box.minX + Math.floor(dx / scale));
        const outX = cellOriginX + dstLeft + dx;
        if (outX < cellOriginX || outX >= cellOriginX + frameWidth) continue;
        const srcIdx = (sy * width + sx) * 4;
        const dstIdx = (outY * outW + outX) * 4;
        out[dstIdx] = rgba[srcIdx];
        out[dstIdx + 1] = rgba[srcIdx + 1];
        out[dstIdx + 2] = rgba[srcIdx + 2];
        out[dstIdx + 3] = rgba[srcIdx + 3];
      }
    }
  }

  return { rgba: out, width: outW, height: outH };
}

/**
 * Quantize an RGBA spritesheet to a shared N-color palette seeded from Frame 0
 * (default 32 colors) using 5-bit RGB bucketing + nearest-palette mapping.
 * @param {[number, number, number, number]} rgba - RGBA.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @param {number} [maxColors] - Max colors.
 * @param {number} [frameWidth] - Frame width.
 * @param {number} [frameHeight] - Frame height.
 * @returns {{ rgba: Uint8ClampedArray, palette: Array<any> }|{ rgba: Uint8ClampedArray }}
 */
export function quantizePalette(
  rgba,
  width,
  height,
  maxColors = 32,
  frameWidth = width,
  frameHeight = height
) {
  const out = new Uint8ClampedArray(rgba);
  const buckets = new Map();

  // Seed palette histogram from Frame 0 (or full image if Frame 0 is empty)
  const sampleRegion = (rw, rh) => {
    for (let y = 0; y < rh; y++) {
      for (let x = 0; x < rw; x++) {
        const idx = (y * width + x) * 4;
        if (out[idx + 3] < 128) continue;
        const key = ((out[idx] >> 3) << 10) | ((out[idx + 1] >> 3) << 5) | (out[idx + 2] >> 3);
        const entry = buckets.get(key);
        if (entry) {
          entry.r += out[idx];
          entry.g += out[idx + 1];
          entry.b += out[idx + 2];
          entry.n++;
        } else {
          buckets.set(key, { r: out[idx], g: out[idx + 1], b: out[idx + 2], n: 1 });
        }
      }
    }
  };

  sampleRegion(Math.min(width, frameWidth), Math.min(height, frameHeight));
  if (buckets.size === 0) sampleRegion(width, height);
  if (buckets.size === 0) return { rgba: out, palette: [] };

  const palette = [...buckets.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, maxColors)
    .map(b => [Math.round(b.r / b.n), Math.round(b.g / b.n), Math.round(b.b / b.n)]);

  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] < 128) {
      out[i + 3] = 0;
      continue;
    }
    const r = out[i];
    const g = out[i + 1];
    const b = out[i + 2];
    let best = palette[0];
    let bestDist = Infinity;
    for (let p = 0; p < palette.length; p++) {
      const dr = r - palette[p][0];
      const dg = g - palette[p][1];
      const db = b - palette[p][2];
      const d = dr * dr + dg * dg + db * db;
      if (d < bestDist) {
        bestDist = d;
        best = palette[p];
      }
    }
    out[i] = best[0];
    out[i + 1] = best[1];
    out[i + 2] = best[2];
    out[i + 3] = 255;
  }

  return { rgba: out, palette };
}

/**
 * Compute pixel-level validation metrics for a processed spritesheet.
 * @param {[number, number, number, number]} rgba - RGBA.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @param {{ cols?: any, rows?: any }} [options] - Options.
 * @returns {{ cornersTransparent: boolean, frames: Array<any>, footYVariance: number }}
 */
export function measureSpritesheetMetrics(rgba, width, height, options = {}) {
  const cols = options.cols ?? 4;
  const rows = options.rows ?? 2;
  const fw = Math.floor(width / cols);
  const fh = Math.floor(height / rows);

  const cornerIndices = [
    0,
    (width - 1) * 4,
    (height - 1) * width * 4,
    ((height - 1) * width + (width - 1)) * 4,
  ];
  const cornersTransparent = cornerIndices.every(idx => rgba[idx + 3] === 0);

  const frames = [];
  const footYs = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let opaque = 0;
      let maxY = -1;
      for (let y = 0; y < fh; y++) {
        for (let x = 0; x < fw; x++) {
          const a = rgba[((r * fh + y) * width + (c * fw + x)) * 4 + 3];
          if (a > 16) {
            opaque++;
            if (y > maxY) maxY = y;
          }
        }
      }
      const opaqueRatio = fw * fh > 0 ? opaque / (fw * fh) : 0;
      frames.push({ row: r, col: c, opaqueRatio, footY: maxY });
      if (maxY >= 0) footYs.push(maxY);
    }
  }

  const footYVariance = footYs.length > 1 ? Math.max(...footYs) - Math.min(...footYs) : 0;

  return { cornersTransparent, frames, footYVariance };
}

/**
 * Full deterministic post-processing pipeline for an RGBA spritesheet buffer.
 * @param {[number, number, number, number]} rgba - RGBA.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @param {{ layout?: any, maxPaletteColors?: any, frameWidth?: number, frameHeight?: number, [key: string]: any }} [options] - Options.
 * @returns {Record<string, any>}
 */
export function postProcessSpritesheetBuffer(rgba, width, height, options = {}) {
  const layout = options.layout || ASSET_LAYOUTS.tacticalUnitSprite;
  const keyed = removeChromaKey(rgba, width, height, options);
  const pinned = normalizeAndPinFrames(keyed, width, height, { layout, ...options });
  const quantized = quantizePalette(
    pinned.rgba,
    pinned.width,
    pinned.height,
    options.maxPaletteColors ?? layout.maxPaletteColors ?? 32,
    options.frameWidth ?? layout.frameWidth ?? 64,
    options.frameHeight ?? layout.frameHeight ?? 96
  );
  const metrics = measureSpritesheetMetrics(quantized.rgba, pinned.width, pinned.height, {
    cols: options.cols ?? layout.cols ?? 4,
    rows: options.rows ?? layout.views?.length ?? layout.rows ?? 2,
  });

  return {
    rgba: quantized.rgba,
    width: pinned.width,
    height: pinned.height,
    palette: quantized.palette,
    metrics,
  };
}
