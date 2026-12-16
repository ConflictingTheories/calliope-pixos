/**
 * PixoSpritz Formalized Mana-Inspired Fantasy Pixel-Art Rig & Overlay Renderer
 *
 * Logical resolution: 48x64 crisp pixel art per cell, upscaled 2x nearest-neighbor
 * to 96x128 (384x512 4x4 sprite sheet: 4 walk frames x 4 directions S/W/E/N).
 *
 * Every base character sprite (`hero_base`, `soraia`, `orin`, `vespera`, `scout`)
 * and every modular Character Designer overlay (`hair`, `eyes`, `outfit`, `hat`,
 * `back`, `weapon`, `aura`) shares the exact same `MANA_RIG` anchor coordinates,
 * 4-tone hue-shifted color ramps, dark plum-indigo pixel outlines, and walk-cycle
 * bounce/stride/sway offsets so layered compositing is 100% pixel-aligned.
 */
import zlib from 'node:zlib';

export const MANA_RIG = Object.freeze({
  logicalW: 48,
  logicalH: 64,
  scale: 2,
  cellW: 96,
  cellH: 128,
  cols: 4,
  rows: 4,
  sheetW: 384,
  sheetH: 512,
  directions: ['S', 'W', 'E', 'N'],
  cx: 24,
  baseFootY: 58,
  ink: [28, 19, 40, 255],
  getPose(frame) {
    const bob = frame === 1 || frame === 3 ? -1 : 0;
    const stride = frame === 1 ? -1 : frame === 3 ? 1 : 0;
    const sway = frame === 1 ? -1 : frame === 3 ? 1 : 0;
    const footY = 58 + bob;
    const headY = 21 + bob;
    const torsoTopY = 30 + bob;
    const torsoBotY = 44 + bob;
    const leftLift = frame === 1 ? -2 : 0;
    const rightLift = frame === 3 ? -2 : 0;
    return { bob, stride, sway, footY, headY, torsoTopY, torsoBotY, leftLift, rightLift };
  },
});

// ---------------------------------------------------------------------------
// PNG Encoder (Zero-dependency)
// ---------------------------------------------------------------------------
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}

/**
 * Handles CRC32.
 * @param {Uint8Array|ArrayBuffer} buf - Buf.
 * @returns {number}
 */
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Handles PNG chunk.
 * @param {string} type - Type.
 * @param {Object} data - Data.
 * @returns {Array}
 */
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

/**
 * Encodes RGBA PNG.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @param {[number, number, number, number]} rgba - RGBA.
 * @returns {Array}
 */
export function encodeRgbaPng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// 4-Tone Mana Hue-Shifted Color Ramp Utilities
// ---------------------------------------------------------------------------
/**
 * Clamps the value.
 * @param {number} v - V.
 * @returns {number}
 */
function clamp(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/**
 * Generates a 5-step Mana-inspired ramp from a base RGB color:
 * { ink, shadow, mid, light, spec }
 * Shadows shift slightly cooler/violet; highlights shift warmer/golden.
 * @param {[number, number, number]} rgb - RGB.
 * @returns {Record<string, any>}
 */
export function makeManaRamp(rgb) {
  const [r, g, b] = rgb;
  return {
    ink: [clamp(r * 0.24 + 10), clamp(g * 0.2 + 6), clamp(b * 0.3 + 16), 255],
    shadow: [clamp(r * 0.62), clamp(g * 0.58), clamp(b * 0.72 + 12), 255],
    mid: [clamp(r), clamp(g), clamp(b), 255],
    light: [
      clamp(r + (255 - r) * 0.36 + 10),
      clamp(g + (255 - g) * 0.34 + 6),
      clamp(b + (255 - b) * 0.22),
      255,
    ],
    spec: [
      clamp(r + (255 - r) * 0.72 + 10),
      clamp(g + (255 - g) * 0.7 + 8),
      clamp(b + (255 - b) * 0.54),
      255,
    ],
  };
}

// ---------------------------------------------------------------------------
// Crisp Pixel-Art Grid Canvas (48x64 logical -> 96x128 2x nearest-neighbor)
// ---------------------------------------------------------------------------
class PixelGrid {
  /**
   * Creates a new PixelGrid instance.
   * @param {number} [w] - W.
   * @param {number} [h] - H.
   */
  constructor(w = MANA_RIG.logicalW, h = MANA_RIG.logicalH) {
    this.w = w;
    this.h = h;
    this.data = Buffer.alloc(w * h * 4, 0);
  }

  /**
   * Handles px.
   * @param {number} x - X.
   * @param {number} y - Y.
   * @param {number} col - Col.
   */
  px(x, y, col) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return;
    const a = col[3] ?? 255;
    if (a <= 0) return;
    const off = (iy * this.w + ix) * 4;
    if (a >= 255 || this.data[off + 3] === 0) {
      this.data[off] = clamp(col[0]);
      this.data[off + 1] = clamp(col[1]);
      this.data[off + 2] = clamp(col[2]);
      this.data[off + 3] = clamp(a);
      return;
    }
    const alpha = a / 255;
    const inv = 1 - alpha;
    this.data[off] = clamp(this.data[off] * inv + col[0] * alpha);
    this.data[off + 1] = clamp(this.data[off + 1] * inv + col[1] * alpha);
    this.data[off + 2] = clamp(this.data[off + 2] * inv + col[2] * alpha);
    this.data[off + 3] = clamp(Math.min(255, this.data[off + 3] + a * (1 - this.data[off + 3] / 255)));
  }

  /**
   * Handles rect.
   * @param {number} x - X.
   * @param {number} y - Y.
   * @param {number} w - W.
   * @param {number} h - H.
   * @param {number} col - Col.
   */
  rect(x, y, w, h, col) {
    const x0 = Math.round(x);
    const y0 = Math.round(y);
    for (let dy = 0; dy < Math.round(h); dy++) {
      for (let dx = 0; dx < Math.round(w); dx++) {
        this.px(x0 + dx, y0 + dy, col);
      }
    }
  }

  /**
   * Handles shaded rect.
   * @param {number} x - X.
   * @param {number} y - Y.
   * @param {number} w - W.
   * @param {number} h - H.
   * @param {*} ramp - Ramp.
   * @param {string} [lightSide] - Light side.
   */
  shadedRect(x, y, w, h, ramp, lightSide = 'left') {
    const x0 = Math.round(x);
    const y0 = Math.round(y);
    const rw = Math.round(w);
    const rh = Math.round(h);
    for (let dy = 0; dy < rh; dy++) {
      for (let dx = 0; dx < rw; dx++) {
        let col = ramp.mid;
        const topEdge = dy === 0;
        const botEdge = dy >= rh - 1;
        const litEdge = lightSide === 'left' ? dx <= Math.floor(rw * 0.25) : dx >= Math.floor(rw * 0.7);
        const shadeEdge = lightSide === 'left' ? dx >= rw - 2 : dx <= 1;
        if (topEdge && litEdge) col = ramp.spec;
        else if (topEdge || litEdge) col = ramp.light;
        else if (botEdge || shadeEdge) col = ramp.shadow;
        this.px(x0 + dx, y0 + dy, col);
      }
    }
  }

  /**
   * Handles ellipse.
   * @param {number} cx - Cx.
   * @param {number} cy - Cy.
   * @param {number} rx - Rx.
   * @param {number} ry - Ry.
   * @param {number} col - Col.
   */
  ellipse(cx, cy, rx, ry, col) {
    const rxi = Math.max(0.5, rx);
    const ryi = Math.max(0.5, ry);
    for (let dy = -Math.ceil(ryi); dy <= Math.ceil(ryi); dy++) {
      for (let dx = -Math.ceil(rxi); dx <= Math.ceil(rxi); dx++) {
        if ((dx * dx) / (rxi * rxi) + (dy * dy) / (ryi * ryi) <= 1.0) {
          this.px(cx + dx, cy + dy, col);
        }
      }
    }
  }

  /**
   * Handles shaded ellipse.
   * @param {number} cx - Cx.
   * @param {number} cy - Cy.
   * @param {number} rx - Rx.
   * @param {number} ry - Ry.
   * @param {*} ramp - Ramp.
   */
  shadedEllipse(cx, cy, rx, ry, ramp) {
    const rxi = Math.max(0.5, rx);
    const ryi = Math.max(0.5, ry);
    for (let dy = -Math.ceil(ryi); dy <= Math.ceil(ryi); dy++) {
      for (let dx = -Math.ceil(rxi); dx <= Math.ceil(rxi); dx++) {
        const nx = dx / rxi;
        const ny = dy / ryi;
        const d2 = nx * nx + ny * ny;
        if (d2 > 1.0) continue;
        const lum = -nx * 0.48 - ny * 0.58 + Math.sqrt(Math.max(0, 1 - d2)) * 0.4;
        const col =
          lum > 0.68 ? ramp.spec : lum > 0.34 ? ramp.light : lum < 0.02 ? ramp.shadow : ramp.mid;
        this.px(cx + dx, cy + dy, col);
      }
    }
  }

  /**
   * Handles poly.
   * @param {Array} points - Points.
   * @param {number} col - Col.
   */
  poly(points, col) {
    if (!points || points.length < 3) return;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [, py] of points) {
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      const nodes = [];
      let j = points.length - 1;
      for (let i = 0; i < points.length; i++) {
        const yi = points[i][1];
        const yj = points[j][1];
        if ((yi < y + 0.5 && yj >= y + 0.5) || (yj < y + 0.5 && yi >= y + 0.5)) {
          nodes.push(points[i][0] + ((y + 0.5 - yi) / (yj - yi)) * (points[j][0] - points[i][0]));
        }
        j = i;
      }
      nodes.sort((a, b) => a - b);
      for (let k = 0; k + 1 < nodes.length; k += 2) {
        for (let x = Math.floor(nodes[k]); x <= Math.ceil(nodes[k + 1]); x++) {
          this.px(x, y, col);
        }
      }
    }
  }

  /**
   * Handles shaded poly.
   * @param {Array} points - Points.
   * @param {*} ramp - Ramp.
   */
  shadedPoly(points, ramp) {
    if (!points || points.length < 3) return;
    let minY = Infinity;
    let maxY = -Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    for (const [px, py] of points) {
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
    }
    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      const nodes = [];
      let j = points.length - 1;
      for (let i = 0; i < points.length; i++) {
        const yi = points[i][1];
        const yj = points[j][1];
        if ((yi < y + 0.5 && yj >= y + 0.5) || (yj < y + 0.5 && yi >= y + 0.5)) {
          nodes.push(points[i][0] + ((y + 0.5 - yi) / (yj - yi)) * (points[j][0] - points[i][0]));
        }
        j = i;
      }
      nodes.sort((a, b) => a - b);
      const ny = (y - minY) / spanY - 0.5;
      for (let k = 0; k + 1 < nodes.length; k += 2) {
        for (let x = Math.floor(nodes[k]); x <= Math.ceil(nodes[k + 1]); x++) {
          const nx = (x - minX) / spanX - 0.5;
          const lum = -nx * 0.45 - ny * 0.55;
          const col =
            lum > 0.34 ? ramp.spec : lum > 0.14 ? ramp.light : lum < -0.18 ? ramp.shadow : ramp.mid;
          this.px(x, y, col);
        }
      }
    }
  }

  /**
   * Handles line.
   * @param {number} x0 - X0.
   * @param {number} y0 - Y0.
   * @param {number} x1 - X1.
   * @param {number} y1 - Y1.
   * @param {number} col - Col.
   */
  line(x0, y0, x1, y1, col) {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      this.px(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, col);
    }
  }

  /**
   * Handles glow.
   * @param {number} cx - Cx.
   * @param {number} cy - Cy.
   * @param {number} radius - Radius.
   * @param {number} col - Col.
   * @param {number} [maxAlpha] - Max alpha.
   */
  glow(cx, cy, radius, col, maxAlpha = 110) {
    for (let dy = -Math.ceil(radius); dy <= Math.ceil(radius); dy++) {
      for (let dx = -Math.ceil(radius); dx <= Math.ceil(radius); dx++) {
        const d = Math.hypot(dx, dy);
        if (d >= radius) continue;
        const t = 1 - d / radius;
        const a = Math.round(t * t * maxAlpha);
        if (a > 0) this.px(cx + dx, cy + dy, [col[0], col[1], col[2], a]);
      }
    }
  }

  /**
   * Adds a crisp 1-logical-pixel 4-connected dark tinted outline around opaque pixels.
   * @param {*} [outlineCol] - Outline col.
   * @param {number} [alphaThreshold] - Alpha threshold.
   */
  applyOutline(outlineCol = MANA_RIG.ink, alphaThreshold = 190) {
    const src = Buffer.from(this.data);
    const isSolid = (x, y) => {
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) return false;
      return src[(y * this.w + x) * 4 + 3] >= alphaThreshold;
    };
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (isSolid(x, y)) continue;
        if (isSolid(x - 1, y) || isSolid(x + 1, y) || isSolid(x, y - 1) || isSolid(x, y + 1)) {
          this.px(x, y, outlineCol);
        }
      }
    }
  }

  /**
   * Handles mirror x.
   * @returns {PixelGrid}
   */
  mirrorX() {
    const out = new PixelGrid(this.w, this.h);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const si = (y * this.w + x) * 4;
        const di = (y * this.w + (this.w - 1 - x)) * 4;
        out.data[di] = this.data[si];
        out.data[di + 1] = this.data[si + 1];
        out.data[di + 2] = this.data[si + 2];
        out.data[di + 3] = this.data[si + 3];
      }
    }
    return out;
  }

  /**
   * Handles composite over.
   * @param {*} top - Top.
   */
  compositeOver(top) {
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const i = (y * this.w + x) * 4;
        const a = top.data[i + 3];
        if (a > 0) {
          this.px(x, y, [top.data[i], top.data[i + 1], top.data[i + 2], a]);
        }
      }
    }
  }
}

/**
 * Blits a 48x64 logical PixelGrid onto a 384x512 RGBA sheet buffer with crisp 2x scaling.
 * @param {*} sheetBuf - Sheet buf.
 * @param {string} cellGrid - Cell grid.
 * @param {number} col - Col.
 * @param {number} row - Row.
 */
function blitLogicalCell2x(sheetBuf, cellGrid, col, row) {
  const ox = col * MANA_RIG.cellW;
  const oy = row * MANA_RIG.cellH;
  const sw = MANA_RIG.sheetW;
  for (let y = 0; y < cellGrid.h; y++) {
    for (let x = 0; x < cellGrid.w; x++) {
      const si = (y * cellGrid.w + x) * 4;
      const a = cellGrid.data[si + 3];
      if (a === 0) continue;
      const r = cellGrid.data[si];
      const g = cellGrid.data[si + 1];
      const b = cellGrid.data[si + 2];
      for (let sy = 0; sy < 2; sy++) {
        for (let sx = 0; sx < 2; sx++) {
          const dx = ox + x * 2 + sx;
          const dy = oy + y * 2 + sy;
          const di = (dy * sw + dx) * 4;
          if (a >= 255 || sheetBuf[di + 3] === 0) {
            sheetBuf[di] = r;
            sheetBuf[di + 1] = g;
            sheetBuf[di + 2] = b;
            sheetBuf[di + 3] = a;
          } else {
            const alpha = a / 255;
            const inv = 1 - alpha;
            sheetBuf[di] = clamp(sheetBuf[di] * inv + r * alpha);
            sheetBuf[di + 1] = clamp(sheetBuf[di + 1] * inv + g * alpha);
            sheetBuf[di + 2] = clamp(sheetBuf[di + 2] * inv + b * alpha);
            sheetBuf[di + 3] = clamp(Math.min(255, sheetBuf[di + 3] + a * (1 - sheetBuf[di + 3] / 255)));
          }
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Core Mana Pixel-Art Drawing Routines (48x64 logical grid)
// ---------------------------------------------------------------------------
/**
 * Draws mana eyes.
 * @param {number} g - G.
 * @param {number} cx - Cx.
 * @param {*} headY - Head y.
 * @param {boolean} isSide - Is side.
 * @param {*} irisRgb - Iris RGB.
 */
function drawManaEyes(g, cx, headY, isSide, irisRgb) {
  const iris = makeManaRamp(irisRgb);
  const ink = MANA_RIG.ink;
  if (isSide) {
    const ex = cx + 4;
    const ey = headY + 1;
    // Upper dark lash
    g.rect(ex - 1, ey - 2, 4, 1, ink);
    // Sclera & 3-tone jewel iris
    g.rect(ex, ey - 1, 2, 3, [246, 250, 255, 255]);
    g.rect(ex + 1, ey - 1, 2, 3, iris.mid);
    g.px(ex + 1, ey - 1, iris.ink);
    g.px(ex + 2, ey + 1, iris.spec);
    g.px(ex + 1, ey, [255, 255, 255, 255]);
  } else {
    for (const side of [-1, 1]) {
      const ex = cx + (side === -1 ? -4 : 2);
      const ey = headY + 1;
      // Curved upper lash
      g.rect(ex, ey - 2, 3, 1, ink);
      // Sclera
      g.rect(ex, ey - 1, 3, 3, [246, 250, 255, 255]);
      // Jewel iris (2x3)
      const ix = side === -1 ? ex + 1 : ex;
      g.rect(ix, ey - 1, 2, 3, iris.mid);
      g.rect(ix, ey - 1, 2, 1, iris.shadow);
      g.px(ix, ey + 1, iris.light);
      // Crisp specular catchlight
      g.px(ix, ey - 1, [255, 255, 255, 255]);
      g.px(ix + 1, ey + 1, iris.spec);
    }
  }
}

/**
 * Draws the clean modular Mana-inspired humanoid base body (no baked cloak, hat,
 * bulky armor, or weapon so every Character Designer layer aligns cleanly).
 * @param {number} g - G.
 * @param {string} spec - Spec.
 * @param {string} dir - Dir.
 * @param {number} frame - Frame.
 */
function drawBaseHumanoidCell(g, spec, dir, frame) {
  const { cx } = MANA_RIG;
  const pose = MANA_RIG.getPose(frame);
  const { stride, footY, headY, torsoTopY, torsoBotY, leftLift, rightLift } = pose;
  const isSide = dir === 'E';
  const isBack = dir === 'N';

  const skin = makeManaRamp(spec.skin || [246, 210, 182]);
  const linen = makeManaRamp(spec.secondary || [226, 216, 198]);
  const pants = makeManaRamp(spec.pants || [84, 74, 98]);
  const boot = makeManaRamp(spec.boot || [106, 68, 46]);
  const belt = makeManaRamp(spec.trim || [218, 166, 68]);
  const underHair = makeManaRamp(spec.underHair || [146, 102, 74]);

  // 1. Boots & Legs
  if (isSide) {
    // Back leg
    const bx = cx - 2 - stride * 3;
    g.shadedRect(bx - 2, footY - 12 + rightLift, 5, 7, pants, 'right');
    g.shadedRect(bx - 2, footY - 6 + rightLift, 6, 6, boot, 'right');
    // Front leg
    const fx = cx + 1 + stride * 3;
    g.shadedRect(fx - 2, footY - 13 + leftLift, 5, 7, pants, 'left');
    g.shadedRect(fx - 2, footY - 6 + leftLift, 7, 6, boot, 'left');
    g.rect(fx - 2, footY - 6 + leftLift, 5, 1, belt.light);
  } else {
    for (const [lx, lift] of [
      [cx - 6, leftLift],
      [cx + 1, rightLift],
    ]) {
      g.shadedRect(lx + 1, footY - 14 + lift, 4, 7, pants);
      g.shadedRect(lx, footY - 7 + lift, 5, 7, boot);
      g.rect(lx, footY - 7 + lift, 5, 1, belt.light);
    }
  }

  // 2. Clean Linen Under-Tunic
  const tw = isSide ? 5 : 7;
  g.shadedRect(cx - tw, torsoTopY, tw * 2, torsoBotY - torsoTopY + 3, linen);
  // Subtle leather belt
  g.shadedRect(cx - tw, torsoBotY - 2, tw * 2, 2, belt);
  g.px(cx, torsoBotY - 2, belt.spec);
  g.px(cx, torsoBotY - 1, [66, 212, 146, 255]);

  // 3. Arms & Hands
  const armY = torsoTopY + 2;
  if (isSide) {
    const ax = cx + 1 + stride * 2;
    g.shadedRect(ax - 2, armY, 4, 8, linen);
    g.shadedRect(ax - 1, armY + 7, 3, 3, skin);
  } else {
    // Left arm
    g.shadedRect(cx - tw - 3, armY + stride, 3, 8, linen);
    g.shadedRect(cx - tw - 3, armY + 7 + stride, 3, 3, skin);
    // Right arm
    g.shadedRect(cx + tw, armY - stride, 3, 8, linen);
    g.shadedRect(cx + tw, armY + 7 - stride, 3, 3, skin);
  }

  // 4. Neck & Head
  g.shadedRect(cx - 2, torsoTopY - 2, 4, 3, skin);
  const faceX = cx + (isSide ? 1 : 0);
  // Sculpted Mana chibi-heroic head silhouette
  g.shadedEllipse(faceX, headY, isSide ? 7 : 8, 8, skin);
  // Subtle ears
  if (!isSide) {
    g.px(faceX - 8, headY + 1, skin.mid);
    g.px(faceX - 8, headY + 2, skin.shadow);
    g.px(faceX + 8, headY + 1, skin.mid);
    g.px(faceX + 8, headY + 2, skin.shadow);
  } else {
    g.px(faceX - 4, headY + 1, skin.shadow);
  }

  if (isBack) {
    // Clean neutral hair cap on back of base head (covered by any hair overlay)
    g.shadedEllipse(cx, headY - 1, 8, 8, underHair);
  } else {
    // Minimal neutral under-crop along top hairline (fully covered by any hair overlay)
    g.shadedEllipse(faceX, headY - 6, isSide ? 6 : 7, 3, underHair);
    // Soft cheek blush & mouth
    if (isSide) {
      g.px(faceX + 4, headY + 3, [238, 154, 152, 160]);
      g.px(faceX + 5, headY + 5, [176, 108, 104, 255]);
    } else {
      g.px(faceX - 5, headY + 3, [238, 154, 152, 155]);
      g.px(faceX + 4, headY + 3, [238, 154, 152, 155]);
      g.rect(faceX - 1, headY + 5, 2, 1, [176, 108, 104, 255]);
    }
    // Base eyes (cleanly overridden by eye overlays)
    drawManaEyes(g, faceX, headY, isSide, spec.eye || [58, 148, 118]);
  }

  g.applyOutline(spec.outline || MANA_RIG.ink);
}

// ---------------------------------------------------------------------------
// Formalized Mana-Inspired Modular Overlay Cell Renderers
// ---------------------------------------------------------------------------
/**
 * Draws overlay cell.
 * @param {number} g - G.
 * @param {string} slot - Slot.
 * @param {Object} style - Style.
 * @param {Record<string, number>|number[]} palette - Palette.
 * @param {string} dir - Dir.
 * @param {number} frame - Frame.
 */
function drawOverlayCell(g, slot, style, palette, dir, frame) {
  const { cx } = MANA_RIG;
  const pose = MANA_RIG.getPose(frame);
  const { stride, sway, footY, headY, torsoTopY, torsoBotY } = pose;
  const isSide = dir === 'E';
  const isBack = dir === 'N';
  const faceX = cx + (isSide ? 1 : 0);

  const main = makeManaRamp(palette.main || [204, 126, 42]);
  const accent = makeManaRamp(palette.accent || [248, 206, 92]);
  const ink = palette.outline || MANA_RIG.ink;

  if (slot === 'hair') {
    if (isBack) {
      // Full rich back hair with Mana-style layered locks & specular halo
      g.shadedEllipse(cx, headY - 1, 9, 8.5, main);
      const tailLen = style === 'flowing' ? 16 : style === 'bob' ? 9 : 11;
      g.shadedPoly(
        [
          [cx - 9, headY],
          [cx + 9, headY],
          [cx + 9 + sway, headY + tailLen],
          [cx + 4 + sway, headY + tailLen - 3],
          [cx + sway, headY + tailLen + 1],
          [cx - 4 + sway, headY + tailLen - 3],
          [cx - 9 + sway, headY + tailLen],
        ],
        main
      );
      // Specular anime/Mana hair shine halo
      g.rect(cx - 5, headY - 5, 10, 1, main.spec);
      g.rect(cx - 3, headY - 6, 6, 1, main.light);
      if (style === 'crest') {
        g.shadedPoly(
          [
            [cx - 3, headY - 8],
            [cx, headY - 14],
            [cx + 3, headY - 8],
          ],
          accent
        );
      }
      g.applyOutline(ink);
      return;
    }

    // Front / Side Crown & Bangs (kept above headY - 3 so expressive Mana eyes stay 100% clear)
    g.shadedEllipse(faceX - (isSide ? 1 : 0), headY - 7, isSide ? 8 : 9, 4.2, main);
    // Specular shine arc
    g.rect(faceX - 4, headY - 8, 7, 1, main.spec);
    g.px(faceX - 2, headY - 9, main.light);

    if (style === 'crest') {
      // Heroic swept Mana crest ahoge + dynamic pointed bangs above brow
      g.shadedPoly(
        [
          [faceX - 3, headY - 9],
          [faceX + (isSide ? 2 : -1), headY - 15],
          [faceX + 4, headY - 12],
          [faceX + 3, headY - 8],
        ],
        main
      );
      g.px(faceX + (isSide ? 1 : -1), headY - 13, accent.spec);
      // Pointed forehead bangs framing brow without covering eyes
      g.shadedPoly(
        [
          [faceX - 8, headY - 7],
          [faceX + 8, headY - 7],
          [faceX + 7, headY - 3],
          [faceX + 4, headY - 4],
          [faceX, headY - 2],
          [faceX - 3, headY - 4],
          [faceX - 6, headY - 3],
          [faceX - 8, headY - 4],
        ],
        main
      );
      // Cheek-framing side locks outside eye columns
      g.shadedRect(faceX - 9, headY - 4, 3, 10, main);
      if (!isSide) g.shadedRect(faceX + 6, headY - 4, 3, 10, main);
      // Ribbon tie accents
      g.px(faceX - 8, headY + 3, accent.light);
      if (!isSide) g.px(faceX + 7, headY + 3, accent.light);
    } else if (style === 'flowing') {
      // Lush long flowing Mana-style locks cascading past shoulders
      g.shadedPoly(
        [
          [faceX - 8, headY - 7],
          [faceX + 8, headY - 7],
          [faceX + 8, headY - 3],
          [faceX + 3, headY - 4],
          [faceX, headY - 2],
          [faceX - 3, headY - 4],
          [faceX - 8, headY - 3],
        ],
        main
      );
      g.shadedPoly(
        [
          [faceX - 10, headY - 5],
          [faceX - 6, headY - 5],
          [faceX - 6 + sway, headY + 14],
          [faceX - 10 + sway, headY + 16],
        ],
        main
      );
      if (!isSide) {
        g.shadedPoly(
          [
            [faceX + 6, headY - 5],
            [faceX + 10, headY - 5],
            [faceX + 10 + sway, headY + 16],
            [faceX + 6 + sway, headY + 14],
          ],
          main
        );
      } else {
        // Long back ponytail / cascade on side view
        g.shadedPoly(
          [
            [faceX - 10, headY - 4],
            [faceX - 5, headY - 4],
            [faceX - 7 + sway, headY + 15],
            [faceX - 12 + sway, headY + 14],
          ],
          main
        );
      }
      g.rect(faceX - 9, headY + 5, 2, 1, accent.spec);
      if (!isSide) g.rect(faceX + 7, headY + 5, 2, 1, accent.spec);
    } else {
      // Lantern Bob: neat chin-length feathered bob with side hairpins
      g.shadedPoly(
        [
          [faceX - 8, headY - 7],
          [faceX + 8, headY - 7],
          [faceX + 7, headY - 3],
          [faceX + 2, headY - 4],
          [faceX - 2, headY - 3],
          [faceX - 8, headY - 4],
        ],
        main
      );
      g.shadedRect(faceX - 9, headY - 4, 3, 11, main);
      if (!isSide) g.shadedRect(faceX + 6, headY - 4, 3, 11, main);
      else g.shadedRect(faceX - 10, headY - 3, 4, 11, main);
      // Gem hairclip
      g.rect(faceX - 7, headY - 4, 2, 2, accent.light);
      g.px(faceX - 7, headY - 4, accent.spec);
    }
    g.applyOutline(ink);
    return;
  }

  if (slot === 'eyes') {
    if (isBack) return;
    drawManaEyes(g, faceX, headY, isSide, palette.main || [245, 184, 52]);
    return;
  }

  if (slot === 'outfit') {
    const tw = isSide ? 6 : 8;
    const skirtBot = style === 'scholar' ? footY - 4 : footY - 11;
    // Layered Mana Tunic / Battle Skirt
    g.shadedPoly(
      [
        [cx - tw + 1, torsoBotY - 2],
        [cx + tw - 1, torsoBotY - 2],
        [cx + tw + 2 + sway, skirtBot],
        [cx - tw - 2 + sway, skirtBot],
      ],
      main
    );
    // Gold embroidered hem
    g.rect(cx - tw - 1 + sway, skirtBot - 2, (tw + 1) * 2, 2, accent.mid);
    g.rect(cx - tw + sway, skirtBot - 2, tw * 2, 1, accent.spec);

    // Sculpted Bodice / Cuirass
    g.shadedRect(cx - tw, torsoTopY, tw * 2, torsoBotY - torsoTopY + 1, main);

    if (style === 'paladin') {
      // Spire Plate: sculpted steel breastplate + gold filigree + layered pauldrons
      g.shadedRect(cx - tw + 2, torsoTopY + 1, (tw - 2) * 2, 8, accent);
      g.shadedRect(cx - tw + 3, torsoTopY + 2, (tw - 3) * 2, 6, main);
      // Central emerald Mana crest
      g.rect(cx - 1, torsoTopY + 3, 2, 3, [64, 224, 152, 255]);
      g.px(cx - 1, torsoTopY + 3, [214, 255, 232, 255]);
      // Sculpted shoulder pauldrons
      if (isSide) {
        g.shadedEllipse(cx + 1, torsoTopY + 2, 5, 3.5, accent);
      } else {
        g.shadedEllipse(cx - tw - 1, torsoTopY + 2, 4.5, 3.5, accent);
        g.shadedEllipse(cx + tw + 1, torsoTopY + 2, 4.5, 3.5, accent);
      }
    } else if (style === 'scholar') {
      // Artificer Coat: emerald doublet + cream scarf/stole + brass buttons
      g.shadedRect(cx - 2, torsoTopY, 4, torsoBotY - torsoTopY + 6, accent);
      g.rect(cx - tw, torsoTopY, tw * 2, 2, accent.light);
      if (!isBack) {
        g.px(cx - 3, torsoTopY + 4, accent.spec);
        g.px(cx + 2, torsoTopY + 4, accent.spec);
        g.px(cx - 3, torsoTopY + 8, accent.spec);
        g.px(cx + 2, torsoTopY + 8, accent.spec);
      }
    } else {
      // Lantern Keeper Tunic: rich amber waistcoat + ivory collar + gilded shoulder trim
      g.shadedRect(cx - (isSide ? 2 : 3), torsoTopY + 1, isSide ? 4 : 6, torsoBotY - torsoTopY, accent);
      g.rect(cx - tw, torsoTopY, tw * 2, 2, accent.light);
      if (isSide) {
        g.shadedEllipse(cx + 1, torsoTopY + 2, 4, 2.5, accent);
      } else {
        g.shadedEllipse(cx - tw, torsoTopY + 2, 3.5, 2.5, accent);
        g.shadedEllipse(cx + tw, torsoTopY + 2, 3.5, 2.5, accent);
      }
    }

    // Ornate Mana Belt & Jewel Buckle
    g.shadedRect(cx - tw, torsoBotY - 3, tw * 2, 3, accent);
    if (!isBack) {
      g.rect(cx - 2, torsoBotY - 3, 4, 3, accent.spec);
      g.rect(cx - 1, torsoBotY - 2, 2, 1, [66, 232, 162, 255]);
    }

    // Sleeves matching outfit
    if (isSide) {
      g.shadedRect(cx - 1 + stride * 2, torsoTopY + 3, 4, 6, main);
      g.rect(cx - 1 + stride * 2, torsoTopY + 8, 4, 1, accent.light);
    } else {
      g.shadedRect(cx - tw - 3, torsoTopY + 3 + stride, 3, 6, main);
      g.rect(cx - tw - 3, torsoTopY + 8 + stride, 3, 1, accent.light);
      g.shadedRect(cx + tw, torsoTopY + 3 - stride, 3, 6, main);
      g.rect(cx + tw, torsoTopY + 8 - stride, 3, 1, accent.light);
    }

    g.applyOutline(ink);
    return;
  }

  if (slot === 'hat') {
    if (style === 'circlet') {
      // Ornate Suncrest Circlet with floating sapphire/mana gem & winged side filigree
      const hw = isSide ? 6 : 8;
      g.shadedRect(faceX - hw, headY - 7, hw * 2, 2, main);
      g.rect(faceX - hw + 1, headY - 7, hw * 2 - 2, 1, main.spec);
      if (!isBack) {
        const gx = isSide ? faceX + 4 : faceX;
        g.shadedPoly(
          [
            [gx, headY - 11],
            [gx + 2, headY - 7],
            [gx, headY - 5],
            [gx - 2, headY - 7],
          ],
          accent
        );
        g.px(gx, headY - 9, [255, 255, 255, 255]);
      }
      // Delicately winged gold temples
      g.px(faceX - hw - 1, headY - 8, main.light);
      g.px(faceX - hw - 2, headY - 9, main.spec);
      if (!isSide) {
        g.px(faceX + hw, headY - 8, main.light);
        g.px(faceX + hw + 1, headY - 9, main.spec);
      }
      g.applyOutline(ink);
    } else {
      // Traveler / Mage Hood with gold-embroidered cowl rim & pointed back peak (above brow)
      g.shadedEllipse(faceX - (isSide ? 1 : 0), headY - 7.5, isSide ? 9 : 10, 4.4, main);
      if (isBack) {
        g.shadedPoly(
          [
            [cx - 10, headY - 5],
            [cx + 10, headY - 5],
            [cx + 8, headY + 9],
            [cx, headY + 13],
            [cx - 8, headY + 9],
          ],
          main
        );
      } else {
        // Side cowl flaps framing cheeks cleanly outside eyes
        g.shadedRect(faceX - 10, headY - 6, 3, 14, main);
        if (!isSide) g.shadedRect(faceX + 7, headY - 6, 3, 14, main);
        else {
          // Pointed hood tail extending behind head on side view
          g.shadedPoly(
            [
              [faceX - 10, headY - 8],
              [faceX - 4, headY - 10],
              [faceX - 14, headY - 2],
              [faceX - 9, headY + 6],
            ],
            main
          );
        }
      }
      // Gold embroidered hood trim above eyes
      g.rect(faceX - 9, headY - 5, isSide ? 16 : 18, 1, accent.light);
      g.px(faceX, headY - 11, accent.spec);
      g.applyOutline(ink);
    }
    return;
  }

  if (slot === 'back') {
    if (style === 'wings') {
      // Translucent Luminous Aether / Mana Crystal Wings
      const flap = frame === 1 || frame === 3 ? -2 : 0;
      const drawWing = side => {
        // Soft ethereal aura behind feathers
        g.glow(cx + side * 12, torsoTopY + 4 + flap, 9, accent.mid, 85);
        // Upper primary wing plume
        g.shadedPoly(
          [
            [cx + side * 3, torsoTopY + 3],
            [cx + side * 16, torsoTopY - 6 + flap],
            [cx + side * 19, torsoTopY + 1 + flap],
            [cx + side * 14, torsoTopY + 9 + flap],
            [cx + side * 4, torsoTopY + 10],
          ],
          main
        );
        // Lower secondary wing plume
        g.shadedPoly(
          [
            [cx + side * 4, torsoTopY + 9],
            [cx + side * 14, torsoTopY + 12 + flap],
            [cx + side * 11, torsoTopY + 19 + flap],
            [cx + side * 4, torsoTopY + 15],
          ],
          accent
        );
        // Crisp crystalline feather highlights
        g.line(cx + side * 6, torsoTopY + 3, cx + side * 16, torsoTopY - 3 + flap, accent.spec);
        g.line(cx + side * 6, torsoTopY + 7, cx + side * 14, torsoTopY + 5 + flap, main.spec);
      };
      if (isSide) drawWing(-1);
      else {
        drawWing(-1);
        drawWing(1);
      }
      g.applyOutline([38, 64, 112, 220]);
    } else {
      // Ember Cloak: richly draped Mana-style mantle with fold shadows & gilded hem
      if (isSide) {
        g.shadedPoly(
          [
            [cx - 3, torsoTopY],
            [cx - 12 + sway, footY - 9],
            [cx - 16 + sway, footY - 5],
            [cx - 5 + sway, footY - 6],
            [cx, torsoTopY + 8],
          ],
          main
        );
        g.line(cx - 15 + sway, footY - 6, cx - 5 + sway, footY - 7, accent.light);
      } else {
        g.shadedPoly(
          [
            [cx - 9, torsoTopY],
            [cx + 9, torsoTopY],
            [cx + 14 + sway, footY - 6],
            [cx + 5 + sway, footY - 8],
            [cx - 5 + sway, footY - 8],
            [cx - 14 + sway, footY - 6],
          ],
          main
        );
        // Vertical drapery fold shadow creases
        g.line(cx - 5, torsoTopY + 3, cx - 8 + sway, footY - 9, main.shadow);
        g.line(cx + 5, torsoTopY + 3, cx + 8 + sway, footY - 9, main.shadow);
        // Gold brocade hem + clasp
        g.rect(cx - 13 + sway, footY - 8, 26, 2, accent.mid);
        g.rect(cx - 12 + sway, footY - 8, 24, 1, accent.spec);
        if (isBack) {
          g.rect(cx - 8, torsoTopY + 1, 16, 2, accent.light);
        }
      }
      g.applyOutline(ink);
    }
    return;
  }

  if (slot === 'weapon') {
    const handX = isSide ? cx + 6 + stride * 2 : cx + 10;
    const handY = torsoTopY + 10 - stride;
    if (style === 'lantern') {
      // Brass Hearth Lantern on curved crook with warm flickering ember flame
      const lx = handX + 1;
      const ly = handY;
      // Glowing hearth aura
      g.glow(lx, ly + 4, 8, [255, 198, 72], 125);
      // Curved brass handle & crook
      g.rect(lx - 1, ly - 10, 2, 11, main.mid);
      g.px(lx - 1, ly - 10, main.spec);
      g.rect(lx - 2, ly - 1, 5, 2, main.light);
      // Lantern glass housing + flickering inner flame
      g.rect(lx - 3, ly + 1, 7, 7, main.shadow);
      g.rect(lx - 2, ly + 2, 5, 5, accent.light);
      const flick = frame % 2 === 0 ? 0 : -1;
      g.rect(lx - 1, ly + 3 + flick, 3, 3, [255, 250, 214, 255]);
      g.px(lx, ly + 2 + flick, [255, 255, 255, 255]);
      // Brass cap & base
      g.rect(lx - 3, ly + 1, 7, 1, main.spec);
      g.rect(lx - 3, ly + 8, 7, 2, main.mid);
      g.applyOutline(ink);
    } else {
      // Sunforge Mana Greatsword with fuller shine, winged gold crossguard & emerald gem
      const sx = handX + 1;
      const sy = handY;
      // Leather grip & gold pommel
      g.rect(sx - 1, sy + 1, 2, 5, [104, 62, 36, 255]);
      g.rect(sx - 1, sy + 6, 3, 2, accent.light);
      // Gleaming steel broadsword blade rising cleanly upward
      g.shadedPoly(
        [
          [sx - 2, sy - 1],
          [sx + 2, sy - 1],
          [sx + 2, sy - 20],
          [sx, sy - 25],
          [sx - 2, sy - 20],
        ],
        main
      );
      // Blade specular edge & fuller
      g.line(sx - 1, sy - 3, sx - 1, sy - 21, main.spec);
      g.line(sx, sy - 3, sx, sy - 19, main.shadow);
      // Ornate winged gold crossguard + Mana emerald
      g.shadedRect(sx - 5, sy - 2, 10, 3, accent);
      g.rect(sx - 1, sy - 1, 2, 2, [68, 236, 158, 255]);
      g.px(sx - 1, sy - 1, [224, 255, 238, 255]);
      g.applyOutline(ink);
    }
    return;
  }

  if (slot === 'aura') {
    // Mana Resonance Rune Ring + Rising Crystalline Sparkles
    const phase = frame * (Math.PI * 0.5);
    const baseCol = palette.main || [255, 164, 54];
    const hiCol = palette.accent || [255, 232, 148];
    // Soft ground magic circle glow
    g.glow(cx, footY - 1, 14, baseCol, 78);
    // Crisp elliptical pixel rune ring at feet
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + phase * 0.25;
      const rx = cx + Math.cos(a) * 14;
      const ry = footY - 1 + Math.sin(a) * 4;
      g.px(rx, ry, i % 2 === 0 ? [...hiCol, 220] : [...baseCol, 185]);
    }
    // Floating Mana motes rising around character
    const motes = [
      [cx - 14, torsoBotY - ((frame * 4) % 18)],
      [cx + 13, torsoTopY + 6 - (((frame + 2) * 4) % 18)],
      [cx - 10, headY + 6 - (((frame + 1) * 3) % 14)],
      [cx + 11, headY + 10 - (((frame + 3) * 3) % 14)],
    ];
    for (const [mx, my] of motes) {
      g.glow(mx, my, 3, baseCol, 110);
      g.px(mx, my, [...hiCol, 255]);
      g.px(mx - 1, my, [...baseCol, 180]);
      g.px(mx + 1, my, [...baseCol, 180]);
      g.px(mx, my - 1, [...baseCol, 180]);
      g.px(mx, my + 1, [...baseCol, 180]);
    }
  }
}

// ---------------------------------------------------------------------------
// Public Sheet Generators (384x512 RGBA PNG Buffers)
// ---------------------------------------------------------------------------

/**
 * Generates a 384x512 transparent RGBA PNG overlay sheet aligned to `MANA_RIG`.
 * @param {string} slot - 'hair' | 'eyes' | 'outfit' | 'hat' | 'back' | 'weapon' | 'aura'
 * @param {string} style - style identifier
 * @param {object} palette - { main: [r,g,b], accent: [r,g,b], outline?: [r,g,b,a] }
 * @returns {*}
 */
export function generateOverlaySheet(slot, style, palette = {}) {
  const sheetBuf = Buffer.alloc(MANA_RIG.sheetW * MANA_RIG.sheetH * 4, 0);
  const dirs = MANA_RIG.directions;

  for (let row = 0; row < MANA_RIG.rows; row++) {
    const dir = dirs[row];
    const renderDir = dir === 'W' ? 'E' : dir;
    for (let col = 0; col < MANA_RIG.cols; col++) {
      let cell = new PixelGrid();
      drawOverlayCell(cell, slot, style, palette, renderDir, col);
      if (dir === 'W') cell = cell.mirrorX();
      blitLogicalCell2x(sheetBuf, cell, col, row);
    }
  }

  return encodeRgbaPng(MANA_RIG.sheetW, MANA_RIG.sheetH, sheetBuf);
}

/**
 * Generates the clean modular Mana-inspired base hero sprite sheet (384x512 PNG)
 * designed for Character Designer layering without double-drawn hair/cape/weapons.
 * @param {Object} [spec] - Spec.
 * @returns {*}
 */
export function generateBaseHeroSheet(spec = {}) {
  const sheetBuf = Buffer.alloc(MANA_RIG.sheetW * MANA_RIG.sheetH * 4, 0);
  const dirs = MANA_RIG.directions;

  for (let row = 0; row < MANA_RIG.rows; row++) {
    const dir = dirs[row];
    const renderDir = dir === 'W' ? 'E' : dir;
    for (let col = 0; col < MANA_RIG.cols; col++) {
      const cell = new PixelGrid();
      // Ambient ground shadow
      cell.ellipse(MANA_RIG.cx, MANA_RIG.baseFootY + 1, 10, 3, [14, 12, 24, 115]);
      cell.ellipse(MANA_RIG.cx, MANA_RIG.baseFootY + 1, 6, 2, [10, 8, 18, 90]);

      let body = new PixelGrid();
      drawBaseHumanoidCell(body, spec, renderDir, col);
      if (dir === 'W') body = body.mirrorX();
      cell.compositeOver(body);
      blitLogicalCell2x(sheetBuf, cell, col, row);
    }
  }

  return encodeRgbaPng(MANA_RIG.sheetW, MANA_RIG.sheetH, sheetBuf);
}

/**
 * Generates a fully composited character sprite sheet (384x512 PNG) by stacking
 * the formalized Mana base body with an ordered list of overlay descriptors
 * (`{ slot, style, main, accent }`), guaranteeing 100% visual parity between
 * Character Designer builds and in-game sprites.
 * @param {Object} [baseSpec] - Base spec.
 * @param {Array} [layers] - Layers.
 * @returns {*}
 */
export function generateCompositeCharacterSheet(baseSpec = {}, layers = []) {
  const sheetBuf = Buffer.alloc(MANA_RIG.sheetW * MANA_RIG.sheetH * 4, 0);
  const dirs = MANA_RIG.directions;

  const backSlots = new Set(['aura', 'back']);
  const frontOrder = ['eyes', 'outfit', 'hair', 'hat', 'weapon'];

  for (let row = 0; row < MANA_RIG.rows; row++) {
    const dir = dirs[row];
    const renderDir = dir === 'W' ? 'E' : dir;
    for (let col = 0; col < MANA_RIG.cols; col++) {
      const cell = new PixelGrid();
      cell.ellipse(MANA_RIG.cx, MANA_RIG.baseFootY + 1, 11, 3, [14, 12, 24, 118]);
      cell.ellipse(MANA_RIG.cx, MANA_RIG.baseFootY + 1, 6, 2, [10, 8, 18, 92]);

      let composed = new PixelGrid();

      // 1. Back layers (behind body on S/E/W; on N, back cloak draws OVER outfit!)
      for (const layer of layers) {
        if (!backSlots.has(layer.slot)) continue;
        if (renderDir === 'N' && layer.slot === 'back') continue;
        const ov = new PixelGrid();
        drawOverlayCell(ov, layer.slot, layer.style, layer, renderDir, col);
        composed.compositeOver(ov);
      }

      // 2. Base humanoid body
      const body = new PixelGrid();
      drawBaseHumanoidCell(body, baseSpec, renderDir, col);
      composed.compositeOver(body);

      // 3. Front layers in canonical Z-order
      for (const slotName of frontOrder) {
        for (const layer of layers) {
          if (layer.slot !== slotName) continue;
          const ov = new PixelGrid();
          drawOverlayCell(ov, layer.slot, layer.style, layer, renderDir, col);
          composed.compositeOver(ov);
        }
      }

      // 4. On North (back view), cloak/wings draw cleanly over the back of the outfit
      if (renderDir === 'N') {
        for (const layer of layers) {
          if (layer.slot !== 'back') continue;
          const ov = new PixelGrid();
          drawOverlayCell(ov, layer.slot, layer.style, layer, renderDir, col);
          composed.compositeOver(ov);
        }
      }

      if (dir === 'W') composed = composed.mirrorX();
      cell.compositeOver(composed);
      blitLogicalCell2x(sheetBuf, cell, col, row);
    }
  }

  return encodeRgbaPng(MANA_RIG.sheetW, MANA_RIG.sheetH, sheetBuf);
}
