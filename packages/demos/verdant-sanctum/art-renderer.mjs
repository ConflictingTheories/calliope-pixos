/**
 * Verdant Sanctum — 2.5HD Painterly Pixel-Art & Tileset Renderer
 *
 * Pure-Node (zero native deps) deterministic procedural pixel-art engine that
 * renders 64x64 painterly tiles, 48x64 multi-directional outlined 2.5HD
 * character/monster/prop sprites, and 96x96 framed dialogue portraits.
 */
import zlib from 'node:zlib';

// ---------------------------------------------------------------------------
// PNG Encoder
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
 * Encodes PNG.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @param {[number, number, number, number]} rgba - RGBA.
 * @returns {Array}
 */
export function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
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
// Color & Noise Utilities
// ---------------------------------------------------------------------------
/**
 * Handles clamp255.
 * @param {number} v - V.
 * @returns {number}
 */
export function clamp255(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/**
 * Linearly interpolates the value.
 * @param {number} a - A.
 * @param {number} b - B.
 * @param {number} t - T.
 * @returns {*}
 */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Handles mix color.
 * @param {*} c1 - C1.
 * @param {*} c2 - C2.
 * @param {number} t - T.
 * @param {*} [alphaOverride] - Alpha override.
 * @returns {Array<any>}
 */
export function mixColor(c1, c2, t, alphaOverride = null) {
  return [
    clamp255(lerp(c1[0], c2[0], t)),
    clamp255(lerp(c1[1], c2[1], t)),
    clamp255(lerp(c1[2], c2[2], t)),
    alphaOverride !== null ? alphaOverride : clamp255(lerp(c1[3] ?? 255, c2[3] ?? 255, t)),
  ];
}

/**
 * Handles shade color.
 * @param {number} c - C.
 * @param {number} factor - Factor.
 * @returns {Array<any>}
 */
export function shadeColor(c, factor) {
  // Subtle hue-shifted shading: darker -> slightly cooler/violet, lighter -> slightly warmer
  const r = factor < 1 ? c[0] * factor * 0.96 : c[0] + (255 - c[0]) * (factor - 1) * 0.9;
  const g = factor < 1 ? c[1] * factor * 0.98 : c[1] + (255 - c[1]) * (factor - 1) * 0.88;
  const b =
    factor < 1 ? c[2] * Math.min(1, factor * 1.07) : c[2] + (255 - c[2]) * (factor - 1) * 0.78;
  return [clamp255(r), clamp255(g), clamp255(b), c[3] ?? 255];
}

/**
 * Handles hash2.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {number} [seed] - Seed.
 * @returns {number}
 */
export function hash2(x, y, seed = 17) {
  let n =
    Math.imul(Math.floor(x) + 131, 374761393) +
    Math.imul(Math.floor(y) + 97, 668265263) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/**
 * Handles value noise.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {number} [seed] - Seed.
 * @returns {*}
 */
export function valueNoise(x, y, seed = 17) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}

/**
 * Handles fbm2.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {number} [seed] - Seed.
 * @param {number} [octaves] - Octaves.
 * @returns {number}
 */
export function fbm2(x, y, seed = 17, octaves = 3) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    val += valueNoise(x * freq, y * freq, seed + o * 31) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return val / norm;
}

// ---------------------------------------------------------------------------
// Layered Pixel-Art Canvas
// ---------------------------------------------------------------------------
export class ArtCanvas {
  /**
   * Creates a new ArtCanvas instance.
   * @param {number} width - Width.
   * @param {number} height - Height.
   */
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = new Uint8Array(width * height * 4);
  }

  /**
   * Gets pixel.
   * @param {number} x - X.
   * @param {number} y - Y.
   * @returns {number[]|Array<any>}
   */
  getPixel(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.width || iy >= this.height) return [0, 0, 0, 0];
    const i = (iy * this.width + ix) * 4;
    return [this.data[i], this.data[i + 1], this.data[i + 2], this.data[i + 3]];
  }

  /**
   * Handles plot.
   * @param {number} x - X.
   * @param {number} y - Y.
   * @param {number} r - R.
   * @param {number} g - G.
   * @param {number} b - B.
   * @param {number} [a] - A.
   */
  plot(x, y, r, g, b, a = 255) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.width || iy >= this.height || a <= 0) return;
    const i = (iy * this.width + ix) * 4;
    if (a >= 255 || this.data[i + 3] === 0) {
      this.data[i] = clamp255(r);
      this.data[i + 1] = clamp255(g);
      this.data[i + 2] = clamp255(b);
      this.data[i + 3] = clamp255(a);
      return;
    }
    const alpha = a / 255;
    const inv = 1 - alpha;
    this.data[i] = clamp255(this.data[i] * inv + r * alpha);
    this.data[i + 1] = clamp255(this.data[i + 1] * inv + g * alpha);
    this.data[i + 2] = clamp255(this.data[i + 2] * inv + b * alpha);
    this.data[i + 3] = clamp255(Math.min(255, this.data[i + 3] + a * (1 - this.data[i + 3] / 255)));
  }

  /**
   * Handles plot col.
   * @param {number} x - X.
   * @param {number} y - Y.
   * @param {number} col - Col.
   */
  plotCol(x, y, col) {
    this.plot(x, y, col[0], col[1], col[2], col[3] ?? 255);
  }

  /**
   * Adds glow.
   * @param {number} cx - Cx.
   * @param {number} cy - Cy.
   * @param {number} radius - Radius.
   * @param {number} col - Col.
   * @param {number} [maxAlpha] - Max alpha.
   */
  addGlow(cx, cy, radius, col, maxAlpha = 140) {
    for (let yy = Math.floor(cy - radius); yy <= Math.ceil(cy + radius); yy++) {
      for (let xx = Math.floor(cx - radius); xx <= Math.ceil(cx + radius); xx++) {
        const d = Math.hypot(xx - cx, yy - cy);
        if (d >= radius) continue;
        const t = 1 - d / radius;
        const a = Math.round(t * t * maxAlpha);
        if (a > 0) this.plot(xx, yy, col[0], col[1], col[2], a);
      }
    }
  }

  /**
   * Handles fill rect.
   * @param {number} x - X.
   * @param {number} y - Y.
   * @param {number} w - W.
   * @param {number} h - H.
   * @param {number} col - Col.
   */
  fillRect(x, y, w, h, col) {
    const [r, g, b, a = 255] = col;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.floor(x + w);
    const y1 = Math.floor(y + h);
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) this.plot(xx, yy, r, g, b, a);
    }
  }

  /**
   * Handles fill shaded rect.
   * @param {number} x - X.
   * @param {number} y - Y.
   * @param {number} w - W.
   * @param {number} h - H.
   * @param {number} baseCol - Base col.
   * @param {number} [lightDir] - Light dir.
   */
  fillShadedRect(x, y, w, h, baseCol, lightDir = -0.35) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.floor(x + w);
    const y1 = Math.floor(y + h);
    for (let yy = y0; yy < y1; yy++) {
      const ny = (yy - y0) / Math.max(1, h - 1);
      for (let xx = x0; xx < x1; xx++) {
        const nx = (xx - x0) / Math.max(1, w - 1) - 0.5;
        const shade = 1.12 - ny * 0.28 + nx * lightDir;
        this.plotCol(xx, yy, shadeColor(baseCol, shade));
      }
    }
  }

  /**
   * Handles fill bevel rect.
   * @param {number} x - X.
   * @param {number} y - Y.
   * @param {number} w - W.
   * @param {number} h - H.
   * @param {number} baseCol - Base col.
   */
  fillBevelRect(x, y, w, h, baseCol) {
    this.fillShadedRect(x, y, w, h, baseCol);
    const hi = shadeColor(baseCol, 1.32);
    const lo = shadeColor(baseCol, 0.62);
    this.fillRect(x, y, w, 1, hi);
    this.fillRect(x, y, 1, h, hi);
    this.fillRect(x, y + h - 1, w, 1, lo);
    this.fillRect(x + w - 1, y, 1, h, lo);
  }

  /**
   * Handles fill circle.
   * @param {number} cx - Cx.
   * @param {number} cy - Cy.
   * @param {number} radius - Radius.
   * @param {number} col - Col.
   */
  fillCircle(cx, cy, radius, col) {
    const [r, g, b, a = 255] = col;
    const r2 = radius * radius;
    for (let yy = Math.floor(cy - radius); yy <= Math.ceil(cy + radius); yy++) {
      for (let xx = Math.floor(cx - radius); xx <= Math.ceil(cx + radius); xx++) {
        if ((xx - cx) ** 2 + (yy - cy) ** 2 <= r2) this.plot(xx, yy, r, g, b, a);
      }
    }
  }

  /**
   * Handles fill shaded ellipse.
   * @param {number} cx - Cx.
   * @param {number} cy - Cy.
   * @param {number} rx - Rx.
   * @param {number} ry - Ry.
   * @param {number} baseCol - Base col.
   * @param {number} [lightOffsetX] - Light offset x.
   * @param {number} [lightOffsetY] - Light offset y.
   */
  fillShadedEllipse(cx, cy, rx, ry, baseCol, lightOffsetX = -0.35, lightOffsetY = -0.38) {
    for (let yy = Math.floor(cy - ry); yy <= Math.ceil(cy + ry); yy++) {
      for (let xx = Math.floor(cx - rx); xx <= Math.ceil(cx + rx); xx++) {
        const nx = (xx - cx) / Math.max(0.5, rx);
        const ny = (yy - cy) / Math.max(0.5, ry);
        const d2 = nx * nx + ny * ny;
        if (d2 > 1) continue;
        const nz = Math.sqrt(Math.max(0, 1 - d2));
        const dot = nx * lightOffsetX + ny * lightOffsetY + nz * 0.82;
        const shade = 0.68 + Math.max(0, dot) * 0.56;
        this.plotCol(xx, yy, shadeColor(baseCol, shade));
      }
    }
  }

  /**
   * Handles fill ellipse.
   * @param {number} cx - Cx.
   * @param {number} cy - Cy.
   * @param {number} rx - Rx.
   * @param {number} ry - Ry.
   * @param {number} col - Col.
   */
  fillEllipse(cx, cy, rx, ry, col) {
    const [r, g, b, a = 255] = col;
    for (let yy = Math.floor(cy - ry); yy <= Math.ceil(cy + ry); yy++) {
      for (let xx = Math.floor(cx - rx); xx <= Math.ceil(cx + rx); xx++) {
        const dx = (xx - cx) / Math.max(0.5, rx);
        const dy = (yy - cy) / Math.max(0.5, ry);
        if (dx * dx + dy * dy <= 1) this.plot(xx, yy, r, g, b, a);
      }
    }
  }

  /**
   * Draws line.
   * @param {number} x0 - X0.
   * @param {number} y0 - Y0.
   * @param {number} x1 - X1.
   * @param {number} y1 - Y1.
   * @param {number} col - Col.
   * @param {number} [thickness] - Thickness.
   */
  drawLine(x0, y0, x1, y1, col, thickness = 1) {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const px = lerp(x0, x1, t);
      const py = lerp(y0, y1, t);
      if (thickness <= 1) this.plotCol(px, py, col);
      else this.fillCircle(px, py, thickness * 0.5, col);
    }
  }

  /**
   * Handles fill polygon.
   * @param {Array} points - Points.
   * @param {number} col - Col.
   * @param {boolean} [shaded] - Shaded.
   */
  fillPolygon(points, col, shaded = false) {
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
    const yStart = Math.max(0, Math.floor(minY));
    const yEnd = Math.min(this.height - 1, Math.ceil(maxY));
    for (let y = yStart; y <= yEnd; y++) {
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
        const x0 = Math.max(0, Math.floor(nodes[k]));
        const x1 = Math.min(this.width - 1, Math.ceil(nodes[k + 1]));
        for (let x = x0; x <= x1; x++) {
          if (shaded) {
            const ty = (y - minY) / Math.max(1, maxY - minY);
            const tx = (x - minX) / Math.max(1, maxX - minX) - 0.5;
            this.plotCol(x, y, shadeColor(col, 1.14 - ty * 0.32 - tx * 0.24));
          } else {
            this.plotCol(x, y, col);
          }
        }
      }
    }
  }

  /**
   * Blits a sub-canvas onto this canvas, applying a crisp dark hue-shifted
   * pixel-art outline around opaque sprite pixels (excluding ground shadows).
   * @param {string} sub - Sub.
   * @param {number} dx - Dx.
   * @param {number} dy - Dy.
   * @param {Array} [outlineColor] - Outline color.
   */
  blitWithOutline(sub, dx, dy, outlineColor = [18, 22, 32, 245]) {
    const w = sub.width;
    const h = sub.height;
    const isSolid = (x, y) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return false;
      return sub.data[(y * w + x) * 4 + 3] >= 180;
    };
    // Pass 1: 4-connected outline pixels
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (isSolid(x, y)) continue;
        if (isSolid(x - 1, y) || isSolid(x + 1, y) || isSolid(x, y - 1) || isSolid(x, y + 1)) {
          this.plotCol(dx + x, dy + y, outlineColor);
        }
      }
    }
    // Pass 2: sprite pixels on top
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const a = sub.data[i + 3];
        if (a > 0) {
          this.plot(dx + x, dy + y, sub.data[i], sub.data[i + 1], sub.data[i + 2], a);
        }
      }
    }
  }

  /**
   * Handles to PNG.
   * @returns {*}
   */
  toPng() {
    return encodePng(this.width, this.height, this.data);
  }
}

// ---------------------------------------------------------------------------
// 1. Painterly 64x64 2.5HD Tileset Generator (1024x512 = 16x8 atlas)
// ---------------------------------------------------------------------------
/**
 * Handles generate garden tileset atlas.
 * @returns {*}
 */
export function generateGardenTilesetAtlas() {
  const S = 64;
  const atlas = new ArtCanvas(1024, 512);

  const paintTile = (col, row, fn) => {
    const ox = col * S;
    const oy = row * S;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        fn(x, y, ox + x, oy + y);
      }
    }
  };

  // GRASS [0,0] — sunlit layered meadow with grass blades & dappled shade
  paintTile(0, 0, (x, y, ax, ay) => {
    const patch = fbm2(x / 18, y / 18, 11, 3);
    const blade = valueNoise(x / 2.2, y / 6.5, 19);
    const sun = 0.84 + patch * 0.34;
    let r = 56 * sun + (blade > 0.68 ? 22 : 0);
    let g = 132 * sun + (blade > 0.68 ? 34 : 0);
    let b = 62 * sun + (blade > 0.68 ? 10 : 0);
    if (blade < 0.24) {
      r *= 0.84;
      g *= 0.86;
      b *= 0.9;
    }
    atlas.plot(ax, ay, r, g, b);
  });
  // Crisp grass blade highlights
  for (let i = 0; i < 24; i++) {
    const gx = Math.floor(hash2(i, 1, 101) * 58) + 3;
    const gy = Math.floor(hash2(i, 2, 101) * 56) + 5;
    atlas.drawLine(gx, gy, gx - 1, gy - 4, [118, 196, 94]);
    atlas.drawLine(gx + 1, gy, gx + 2, gy - 3, [142, 212, 106]);
  }

  // WILDFLOWER [1,0] — lush meadow with multi-petal flowers & shadows
  paintTile(1, 0, (x, y, ax, ay) => {
    const patch = fbm2(x / 16, y / 16, 23, 3);
    const blade = valueNoise(x / 2.4, y / 6.0, 29);
    const sun = 0.84 + patch * 0.32;
    atlas.plot(
      ax,
      ay,
      54 * sun + (blade > 0.7 ? 18 : 0),
      128 * sun + (blade > 0.7 ? 28 : 0),
      58 * sun
    );
  });
  const blossoms = [
    [14, 15, [252, 206, 68], [255, 248, 200]],
    [45, 13, [242, 108, 154], [255, 224, 130]],
    [28, 34, [116, 188, 252], [255, 250, 215]],
    [50, 44, [246, 98, 124], [255, 236, 150]],
    [15, 48, [254, 216, 86], [255, 252, 225]],
    [35, 53, [248, 244, 234], [250, 196, 64]],
    [37, 20, [252, 168, 92], [255, 245, 195]],
  ];
  for (const [fx, fy, petal, center] of blossoms) {
    atlas.fillEllipse(S + fx, fy + 4, 4, 2, [28, 66, 36, 130]);
    atlas.drawLine(S + fx, fy + 4, S + fx, fy, [48, 118, 56]);
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      atlas.fillCircle(S + fx + Math.cos(a) * 3, fy + Math.sin(a) * 3, 2.2, petal);
    }
    atlas.fillCircle(S + fx, fy, 1.8, center);
  }

  // PATH_STONE [2,0] — staggered beveled sandstone flagstones with mossy crevices
  paintTile(2, 0, (x, y, ax, ay) => {
    const rowIdx = Math.floor(y / 16);
    const stagger = (rowIdx % 2) * 16;
    const lx = (x + stagger) % 32;
    const ly = y % 16;
    const tileIdX = Math.floor((x + stagger) / 32);
    const mortar = lx < 2 || ly < 2;
    const grain = fbm2(x / 8, y / 8, 37, 2);
    const tone = (hash2(tileIdX, rowIdx, 41) - 0.5) * 26;
    if (mortar) {
      const moss = fbm2(x / 6, y / 6, 43, 2) > 0.62;
      atlas.plot(ax, ay, moss ? 62 : 98, moss ? 116 : 92, moss ? 58 : 78);
    } else {
      const bevelTop = ly === 2 || lx === 2 ? 22 : 0;
      const bevelBot = ly === 15 || lx === 31 ? -24 : 0;
      const r = 192 + tone + grain * 18 + bevelTop + bevelBot;
      const g = 180 + tone + grain * 16 + bevelTop + bevelBot;
      const b = 152 + tone * 0.8 + grain * 14 + bevelTop + bevelBot;
      atlas.plot(ax, ay, r, g, b);
    }
  });

  // MARBLE_PLAZA [3,0] — inlaid palace ivory marble with emerald medallion & gold filigree
  paintTile(3, 0, (x, y, ax, ay) => {
    const vein = Math.sin(x * 0.14 + fbm2(x / 12, y / 12, 51, 2) * 5.2);
    const veinDark = Math.abs(vein) < 0.12 ? -14 : 0;
    const edge = x < 2 || y < 2 || x > 61 || y > 61;
    const goldTrim = x === 3 || y === 3 || x === 60 || y === 60;
    const md = Math.abs(x - 31.5) + Math.abs(y - 31.5);
    if (edge) {
      atlas.plot(ax, ay, 134, 128, 114);
    } else if (goldTrim || (md >= 17 && md <= 19.2)) {
      const shimmer = 0.92 + 0.14 * Math.sin((x + y) * 0.25);
      atlas.plot(ax, ay, 224 * shimmer, 184 * shimmer, 78 * shimmer);
    } else if (md < 17) {
      const gem = 0.85 + (1 - md / 18) * 0.3;
      atlas.plot(ax, ay, 66 * gem, 152 * gem, 118 * gem);
    } else {
      const hi = x < 5 || y < 5 ? 10 : x > 58 || y > 58 ? -12 : 0;
      atlas.plot(ax, ay, 228 + veinDark + hi, 224 + veinDark + hi, 210 + veinDark + hi);
    }
  });

  // ROSE_HEDGE [4,0] — sculpted 3D foliage clusters with blooming crimson roses
  paintTile(4, 0, (x, y, ax, ay) => {
    const n = fbm2(x / 9, y / 9, 61, 3);
    const border = x < 3 || x > 60 || y < 3 || y > 60;
    const topLight = 1.08 - (y / 64) * 0.22;
    const base = border ? 0.55 : 0.72 + n * 0.52;
    atlas.plot(ax, ay, 28 * base * topLight, 98 * base * topLight, 40 * base * topLight);
  });
  for (let i = 0; i < 36; i++) {
    const lx = 5 + hash2(i, 1, 67) * 54;
    const ly = 5 + hash2(i, 2, 67) * 54;
    atlas.fillShadedEllipse(4 * S + lx, ly, 6, 5, [44, 126, 56]);
  }
  for (const [rx, ry] of [
    [16, 17],
    [46, 15],
    [32, 34],
    [18, 48],
    [48, 47],
  ]) {
    atlas.fillCircle(4 * S + rx, ry + 1, 6.2, [96, 18, 38]);
    atlas.fillCircle(4 * S + rx, ry, 5.2, [202, 42, 78]);
    atlas.fillCircle(4 * S + rx - 1, ry - 1, 3.2, [244, 96, 130]);
    atlas.plot(4 * S + rx - 2, ry - 2, 255, 206, 218);
  }

  // MOSS_CLIFF [5,0] — stratified limestone cliff with draping emerald ivy & moss
  paintTile(5, 0, (x, y, ax, ay) => {
    const rowBand = Math.floor(y / 12);
    const off = (rowBand % 2) * 14;
    const lx = (x + off) % 28;
    const ly = y % 12;
    const mortar = ly === 0 || lx === 0;
    const stone = (hash2(Math.floor((x + off) / 28), rowBand, 73) - 0.5) * 28;
    const grain = fbm2(x / 7, y / 7, 79, 2) * 20;
    const mossDepth =
      14 + Math.sin(x * 0.22) * 5 + Math.cos(x * 0.48) * 3 + (hash2(x >> 2, 0, 81) > 0.65 ? 9 : 0);
    if (y < mossDepth) {
      const m = fbm2(x / 6, y / 6, 83, 2);
      const edgeDark = y > mossDepth - 2.5 ? 0.65 : 1.0;
      atlas.plot(
        ax,
        ay,
        (46 + m * 24) * edgeDark,
        (124 + m * 46) * edgeDark,
        (52 + m * 16) * edgeDark
      );
    } else if (mortar) {
      atlas.plot(ax, ay, 66, 62, 56);
    } else {
      const bev = ly === 1 ? 16 : ly === 11 ? -18 : 0;
      atlas.plot(
        ax,
        ay,
        136 + stone + grain + bev,
        126 + stone + grain + bev,
        110 + stone + grain + bev
      );
    }
  });

  // ROSEWOOD_WALL [6,0] — ornate castle rosewood ashlar + embossed gold frieze
  paintTile(6, 0, (x, y, ax, ay) => {
    const frieze = y >= 6 && y <= 12;
    const dentil = y >= 13 && y <= 15 && Math.floor(x / 6) % 2 === 0;
    const row = Math.floor(y / 12);
    const off = (row % 2) * 16;
    const lx = (x + off) % 32;
    const ly = y % 12;
    const mortar = ly === 0 || lx === 0;
    const n = fbm2(x / 9, y / 9, 89, 2) * 18;
    if (frieze) {
      const shine = y === 7 || y === 8 ? 1.18 : y === 12 ? 0.72 : 1.0;
      const motif = Math.sin(x * 0.52) > 0.35 ? 1.1 : 0.92;
      atlas.plot(ax, ay, 224 * shine * motif, 178 * shine * motif, 68 * shine);
    } else if (dentil) {
      atlas.plot(ax, ay, 172, 132, 72);
    } else if (mortar) {
      atlas.plot(ax, ay, 48, 34, 42);
    } else {
      const bev = ly === 1 ? 14 : ly === 11 ? -16 : 0;
      atlas.plot(ax, ay, 118 + n + bev, 74 + n * 0.7 + bev, 86 + n * 0.8 + bev);
    }
  });

  // GROTTO_ROCK [7,0] — deep midnight slate with glowing cyan crystal veins
  paintTile(7, 0, (x, y, ax, ay) => {
    const facet = fbm2(x / 10, y / 10, 97, 3);
    const crack = Math.abs(Math.sin(x * 0.13 + y * 0.11 + facet * 3.0));
    if (crack > 0.96) {
      atlas.plot(ax, ay, 92, 242, 255);
    } else if (crack > 0.92) {
      atlas.plot(ax, ay, 42, 148, 178);
    } else {
      const b = 0.65 + facet * 0.6;
      atlas.plot(ax, ay, 34 * b, 46 * b, 74 * b);
    }
  });
  // Glowing crystal shards
  for (const [cx, cy] of [
    [16, 26],
    [46, 44],
  ]) {
    atlas.addGlow(7 * S + cx, cy, 11, [56, 232, 255], 95);
    atlas.fillPolygon(
      [
        [7 * S + cx, cy - 8],
        [7 * S + cx + 4, cy + 2],
        [7 * S + cx, cy + 6],
        [7 * S + cx - 4, cy + 2],
      ],
      [118, 246, 255],
      true
    );
  }

  // GROTTO_FLOOR [8,0] — polished damp cavern slate flagstones
  paintTile(8, 0, (x, y, ax, ay) => {
    const lx = x % 32;
    const ly = y % 32;
    const seam = lx < 2 || ly < 2;
    const n = fbm2(x / 10, y / 10, 107, 2);
    if (seam) {
      atlas.plot(ax, ay, 20, 32, 52);
    } else {
      const sheen = lx === 2 || ly === 2 ? 16 : 0;
      atlas.plot(ax, ay, 38 + n * 22 + sheen, 54 + n * 28 + sheen, 82 + n * 34 + sheen);
    }
  });

  // WOOD_BRIDGE [9,0] — rich weathered cedar planks with rails & iron rivets
  paintTile(9, 0, (x, y, ax, ay) => {
    const rail = x < 6 || x > 57;
    const railInner = x === 6 || x === 57;
    const seam = y % 12 === 0;
    const grain = fbm2(x / 14, y / 3, 113, 2) * 26;
    if (rail) {
      const hi = x === 1 || x === 59 ? 24 : 0;
      atlas.plot(ax, ay, 98 + hi, 62 + hi * 0.7, 36 + hi * 0.5);
    } else if (railInner || seam) {
      atlas.plot(ax, ay, 54, 34, 18);
    } else {
      const bev = y % 12 === 1 ? 14 : y % 12 === 11 ? -14 : 0;
      atlas.plot(ax, ay, 152 + grain + bev, 102 + grain * 0.7 + bev, 58 + grain * 0.4 + bev);
    }
  });
  for (let py = 6; py < 64; py += 12) {
    atlas.fillCircle(9 * S + 10, py, 1.5, [68, 62, 58]);
    atlas.fillCircle(9 * S + 53, py, 1.5, [68, 62, 58]);
  }

  // STAIR_N/S/E/W [10..13, 0] — chiseled 4-step stone staircases
  const paintStair = (col, axis, dir) => {
    paintTile(col, 0, (x, y, ax, ay) => {
      const c = axis === 'y' ? (dir > 0 ? y : 63 - y) : dir > 0 ? x : 63 - x;
      const tread = c % 16;
      const stepIdx = Math.floor(c / 16);
      const grain = fbm2(x / 8, y / 8, 127 + col, 2) * 14;
      const shade = tread < 3 ? -38 : tread === 3 ? 22 : tread > 13 ? -12 : (3 - stepIdx) * 4;
      atlas.plot(ax, ay, 186 + shade + grain, 178 + shade + grain, 158 + shade + grain);
    });
  };
  paintStair(10, 'y', -1);
  paintStair(11, 'y', 1);
  paintStair(12, 'x', 1);
  paintStair(13, 'x', -1);

  // GEO_EMERALD [14,0], GEO_AMBER [15,0], GEO_AZURE [0,1] — glowing crystalline geo panels
  const paintGeo = (col, row, rgb) => {
    paintTile(col, row, (x, y, ax, ay) => {
      const border = x < 4 || y < 4 || x > 59 || y > 59;
      const innerRim = x === 4 || y === 4 || x === 59 || y === 59;
      const d = Math.hypot(x - 31.5, y - 31.5);
      const md = Math.abs(x - 31.5) + Math.abs(y - 31.5);
      const rune = Math.abs(md - 18) < 2.0 || Math.abs(d - 10) < 1.8 || d < 4;
      if (border) {
        atlas.plot(ax, ay, 42, 46, 58);
      } else if (innerRim || rune) {
        atlas.plot(
          ax,
          ay,
          Math.min(255, rgb[0] + 85),
          Math.min(255, rgb[1] + 85),
          Math.min(255, rgb[2] + 85)
        );
      } else {
        const g = 0.58 + 0.42 * (1 - d / 44);
        atlas.plot(ax, ay, rgb[0] * g, rgb[1] * g, rgb[2] * g);
      }
    });
  };
  paintGeo(14, 0, [48, 214, 134]);
  paintGeo(15, 0, [246, 178, 56]);
  paintGeo(0, 1, [66, 176, 250]);

  // KOI_WATER_1..4 [1..4, 1] — animated sunlit pond with caustics, lily pad & swimming koi
  for (let f = 0; f < 4; f++) {
    const ox = (1 + f) * S;
    paintTile(1 + f, 1, (x, y, ax, ay) => {
      const caustic =
        Math.sin((x + f * 16) * 0.18 + Math.cos((y + f * 8) * 0.16) * 2.2) * 0.5 + 0.5;
      const n = fbm2((x + f * 10) / 14, y / 14, 151, 2);
      const gl = caustic > 0.84 ? 48 : 0;
      atlas.plot(
        ax,
        ay,
        28 + n * 24 + gl,
        118 + n * 38 + caustic * 24 + gl,
        168 + n * 34 + caustic * 26 + gl
      );
    });
    // Lily pad with notch & pink lotus bud
    atlas.fillCircle(ox + 48, S + 16, 9, [42, 132, 64]);
    atlas.fillCircle(ox + 47, S + 15, 7, [62, 162, 78]);
    atlas.drawLine(ox + 48, S + 16, ox + 56, S + 12, [34, 128, 174], 2);
    atlas.fillCircle(ox + 47, S + 15, 3, [248, 152, 186]);
    atlas.plot(ox + 46, S + 14, 255, 232, 240);
    // Swimming koi fish (curved path across 4 frames)
    const angle = f * Math.PI * 0.5;
    const kx = 24 + Math.cos(angle) * 10;
    const ky = 38 + Math.sin(angle) * 7;
    const wag = f % 2 === 0 ? -2 : 2;
    atlas.fillEllipse(ox + kx, S + ky + 2, 8, 4, [18, 66, 98, 120]);
    atlas.fillEllipse(ox + kx, S + ky, 7.5, 3.6, [248, 118, 44]);
    atlas.fillEllipse(ox + kx + 2, S + ky, 3.5, 2.2, [255, 246, 234]);
    atlas.fillPolygon(
      [
        [ox + kx - 6, S + ky],
        [ox + kx - 12, S + ky - 3 + wag],
        [ox + kx - 12, S + ky + 3 + wag],
      ],
      [252, 154, 72]
    );
  }

  // FOUNTAIN_1..4 [5..8, 1] — tiered carved marble fountain with animated water jets
  for (let f = 0; f < 4; f++) {
    const ox = (5 + f) * S;
    paintTile(5 + f, 1, (x, y, ax, ay) => {
      const d = Math.hypot(x - 31.5, y - 31.5);
      const ripple = Math.sin(d * 0.48 - f * 1.57) * 24;
      if (d > 29) {
        atlas.plot(ax, ay, 214, 208, 194);
      } else if (d > 24.5) {
        const hi = y < 32 ? 18 : -16;
        atlas.plot(ax, ay, 196 + hi, 190 + hi, 176 + hi);
      } else if (d > 22.5) {
        atlas.plot(ax, ay, 132, 128, 118);
      } else {
        atlas.plot(ax, ay, 66 + ripple, 182 + ripple, 236);
      }
    });
    atlas.fillShadedEllipse(ox + 32, S + 32, 10, 10, [218, 214, 200]);
    atlas.addGlow(ox + 32, S + 32, 12, [196, 244, 255], 125);
    atlas.fillCircle(ox + 32, S + 32, 5 + (f % 2), [232, 250, 255]);
    for (let j = 0; j < 4; j++) {
      const a = j * Math.PI * 0.5 + f * 0.25;
      atlas.drawLine(
        ox + 32,
        S + 32,
        ox + 32 + Math.cos(a) * 14,
        S + 32 + Math.sin(a) * 14,
        [200, 246, 255, 190],
        1.6
      );
    }
  }

  // LANTERN_1..4 [9..12, 1] — carved stone lantern pedestal with warm flickering flame
  for (let f = 0; f < 4; f++) {
    const ox = (9 + f) * S;
    const pulse = 1 + Math.sin(f * Math.PI * 0.5) * 0.14;
    paintTile(9 + f, 1, (x, y, ax, ay) => {
      const n = fbm2(x / 8, y / 8, 163, 2) * 14;
      atlas.plot(ax, ay, 178 + n, 170 + n, 152 + n);
    });
    atlas.fillBevelRect(ox + 14, S + 14, 36, 36, [92, 82, 74]);
    atlas.fillRect(ox + 18, S + 18, 28, 28, [44, 38, 36]);
    atlas.addGlow(ox + 32, S + 32, 22 * pulse, [255, 198, 72], 140);
    atlas.fillCircle(ox + 32, S + 32, 10 * pulse, [255, 206, 86]);
    atlas.fillCircle(ox + 32, S + 32, 5.5, [255, 250, 214]);
  }

  // RUNE_POOL_1..4 [13..15, 1] + [0, 2] — glowing bioluminescent arcane water basin
  for (let f = 0; f < 4; f++) {
    const col = f < 3 ? 13 + f : 0;
    const row = f < 3 ? 1 : 2;
    const ox = col * S;
    const oy = row * S;
    const pulse = Math.sin(f * Math.PI * 0.5);
    paintTile(col, row, (x, y, ax, ay) => {
      const d = Math.hypot(x - 31.5, y - 31.5);
      const ring = Math.abs(d - (17 + pulse * 3.5)) < 2.2 || Math.abs(d - 9) < 1.6;
      if (d > 28) atlas.plot(ax, ay, 36, 48, 72);
      else if (ring || d < 5) atlas.plot(ax, ay, 134, 250, 255);
      else atlas.plot(ax, ay, 24, 136 + pulse * 20, 192 + pulse * 22);
    });
    atlas.addGlow(ox + 32, oy + 32, 20, [74, 240, 255], 95);
  }

  // BRAZIER_1..4 [1..4, 2] — iron bastion fire-bowl with leaping animated flames
  for (let f = 0; f < 4; f++) {
    const ox = (1 + f) * S;
    const oy = 2 * S;
    paintTile(1 + f, 2, (x, y, ax, ay) => {
      const n = fbm2(x / 8, y / 8, 173, 2) * 14;
      atlas.plot(ax, ay, 108 + n, 74 + n * 0.8, 84 + n * 0.8);
    });
    atlas.fillCircle(ox + 32, oy + 32, 19, [52, 42, 48]);
    atlas.fillCircle(ox + 32, oy + 32, 15, [86, 62, 58]);
    atlas.addGlow(ox + 32, oy + 32, 24, [255, 118, 32], 145);
    const sway = (f % 2 === 0 ? -1 : 1) * 2;
    atlas.fillCircle(ox + 32 + sway, oy + 31, 12, [238, 74, 28]);
    atlas.fillCircle(ox + 32 - sway * 0.5, oy + 30, 8.5, [255, 162, 44]);
    atlas.fillCircle(ox + 32, oy + 31, 4.8, [255, 244, 168]);
  }

  // Ceremonial pads [5..7, 2]
  paintTile(5, 2, (x, y, ax, ay) => {
    const d = Math.hypot(x - 31.5, y - 31.5);
    const ray = Math.abs(Math.sin(Math.atan2(y - 31.5, x - 31.5) * 6)) > 0.92 && d < 24 && d > 9;
    if (ray || (d < 24 && d > 20) || d < 8) atlas.plot(ax, ay, 244, 200, 82);
    else atlas.plot(ax, ay, 212, 206, 188);
  });
  paintTile(6, 2, (x, y, ax, ay) => {
    const d = Math.hypot(x - 31.5, y - 31.5);
    const ring = Math.abs(d - 20) < 2.2 || d < 12;
    atlas.plot(ax, ay, ring ? 82 : 38, ring ? 236 : 58, ring ? 216 : 84);
  });
  paintTile(7, 2, (x, y, ax, ay) => {
    const d = Math.hypot(x - 31.5, y - 31.5);
    const ring = Math.abs(d - 22) < 2.4 || d < 14;
    atlas.plot(ax, ay, ring ? 242 : 148, ring ? 188 : 112, ring ? 78 : 104);
  });

  return atlas.toPng();
}

// ---------------------------------------------------------------------------
// 2. Hi-Res 2.5HD.5 Disgaea-Grade Character & Monster Sprites (96x128 native, 384x512 4x4)
// ---------------------------------------------------------------------------

/**
 * Draws a crisp 3-band anime cel-shaded polygon with optional colored-ink outline
 * and rim-light edge (Disgaea 2 / Disgaea 5 2.5HD style).
 * @param {string} sub - Sub.
 * @param {Array} points - Points.
 * @param {number} baseCol - Base col.
 * @param {Object} [opts] - Opts.
 */
function fillCelPoly(sub, points, baseCol, opts = {}) {
  if (!points || points.length < 3) return;
  const { ink = [22, 20, 34, 255], rimCol = null, lightX = -0.45, lightY = -0.55 } = opts;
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
  const hiCol = shadeColor(baseCol, 1.24);
  const midCol = baseCol;
  const loCol = shadeColor(baseCol, 0.72);
  const yStart = Math.max(0, Math.floor(minY));
  const yEnd = Math.min(sub.height - 1, Math.ceil(maxY));
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);

  for (let y = yStart; y <= yEnd; y++) {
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
    const ty = (y - minY) / spanY - 0.5;
    for (let k = 0; k + 1 < nodes.length; k += 2) {
      const x0 = Math.max(0, Math.floor(nodes[k]));
      const x1 = Math.min(sub.width - 1, Math.ceil(nodes[k + 1]));
      for (let x = x0; x <= x1; x++) {
        const tx = (x - minX) / spanX - 0.5;
        const lum = tx * lightX + ty * lightY;
        const col = lum > 0.2 ? hiCol : lum < -0.14 ? loCol : midCol;
        sub.plotCol(x, y, col);
      }
      if (rimCol && x1 - x0 >= 3) {
        sub.plotCol(x1 - 1, y, rimCol);
      }
    }
  }
  if (ink) {
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      sub.drawLine(a[0], a[1], b[0], b[1], ink, 1);
    }
  }
}

/**
 * Draws a crisp 3-band anime cel-shaded ellipse with optional dark-ink border.
 * @param {string} sub - Sub.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @param {number} rx - Rx.
 * @param {number} ry - Ry.
 * @param {number} baseCol - Base col.
 * @param {Object} [opts] - Opts.
 */
function fillCelEllipse(sub, cx, cy, rx, ry, baseCol, opts = {}) {
  const { ink = [22, 20, 34, 255], rimCol = null } = opts;
  const hiCol = shadeColor(baseCol, 1.24);
  const loCol = shadeColor(baseCol, 0.72);
  const y0 = Math.max(0, Math.floor(cy - ry - 1));
  const y1 = Math.min(sub.height - 1, Math.ceil(cy + ry + 1));
  const x0 = Math.max(0, Math.floor(cx - rx - 1));
  const x1 = Math.min(sub.width - 1, Math.ceil(cx + rx + 1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const nx = (x - cx) / Math.max(0.5, rx);
      const ny = (y - cy) / Math.max(0.5, ry);
      const d2 = nx * nx + ny * ny;
      if (d2 > 1.0) continue;
      if (ink && d2 > 0.84) {
        sub.plotCol(x, y, ink);
        continue;
      }
      if (rimCol && nx > 0.55 && d2 > 0.55) {
        sub.plotCol(x, y, rimCol);
        continue;
      }
      const lum = -nx * 0.45 - ny * 0.55 + Math.sqrt(Math.max(0, 1 - d2)) * 0.35;
      const col = lum > 0.42 ? hiCol : lum < 0.04 ? loCol : baseCol;
      sub.plotCol(x, y, col);
    }
  }
}

/**
 * Expressive Disgaea-style anime eye (7x9px detail on 96x128 canvas):
 * curved upper eyelash, sclera shadow, 3-tone iris, pupil, twin catchlights.
 * @param {CanvasRenderingContext2D} sub - Sub.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @param {*} irisCol - Iris col.
 * @param {Object} [opts] - Opts.
 */
function drawAnimeEye(sub, cx, cy, irisCol, opts = {}) {
  const { narrow = false, ink = [20, 18, 30, 255] } = opts;
  const ew = narrow ? 4 : 6;
  const eh = 7;
  const x0 = Math.round(cx - ew / 2);
  const y0 = Math.round(cy - eh / 2);
  // Crisp white sclera + soft top eyelid shadow
  sub.fillRect(x0, y0 + 1, ew, eh - 1, [248, 250, 255]);
  sub.fillRect(x0, y0 + 1, ew, 1, [202, 212, 232]);
  // 3-tone iris (dark upper, vivid mid, bright lower crescent)
  const iw = narrow ? 3 : 4;
  const ix = x0 + (narrow ? 1 : 1);
  sub.fillRect(ix, y0 + 2, iw, 4, irisCol);
  sub.fillRect(ix, y0 + 2, iw, 2, shadeColor(irisCol, 0.58));
  sub.fillRect(ix, y0 + 5, iw, 1, shadeColor(irisCol, 1.48));
  // Pupil
  sub.fillRect(ix + 1, y0 + 3, Math.max(1, iw - 2), 2, [18, 20, 32]);
  // Twin specular catchlights
  sub.plot(ix, y0 + 2, 255, 255, 255);
  sub.plot(ix + iw - 1, y0 + 5, 255, 255, 255);
  // Thick curved upper lash + delicate lower lash
  sub.fillRect(x0 - 1, y0, ew + 2, 2, ink);
  sub.plotCol(x0 - 1, y0 + 2, ink);
  sub.plotCol(x0 + ew, y0 + 2, ink);
  sub.fillRect(x0 + 1, y0 + eh, ew - 2, 1, shadeColor(ink, 1.35));
}

/**
 * Handles mirror canvas x.
 * @param {string} src - Src.
 * @returns {ArtCanvas}
 */
function mirrorCanvasX(src) {
  const out = new ArtCanvas(src.width, src.height);
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      const si = (y * src.width + x) * 4;
      const di = (y * src.width + (src.width - 1 - x)) * 4;
      out.data[di] = src.data[si];
      out.data[di + 1] = src.data[si + 1];
      out.data[di + 2] = src.data[si + 2];
      out.data[di + 3] = src.data[si + 3];
    }
  }
  return out;
}

/**
 * Renders Disgaea-proportioned 2.5HD humanoid heroes & NPCs (Aurelia, Bramble, Elder Rowan)
 * natively at 96x128 with layered armor, billowing cape, weapons, and expressive anime faces.
 * @param {CanvasRenderingContext2D} sub - Sub.
 * @param {string} spec - Spec.
 * @param {string} dir - Dir.
 * @param {number} frame - Frame.
 */
function drawHiResHumanoid(sub, spec, dir, frame) {
  const cx = 48;
  const ink = spec.outline || [22, 20, 34, 255];
  const rim = [196, 228, 255, 190];
  const stride = frame === 1 ? -1 : frame === 3 ? 1 : 0;
  const bob = frame === 1 || frame === 3 ? -3 : frame === 2 ? -1 : 0;
  const sway = frame === 1 ? -4 : frame === 3 ? 4 : frame === 2 ? 1 : 0;
  const footY = 117 + bob;
  const isSide = dir === 'E';
  const isBack = dir === 'N';
  const isWarden = spec.archetype === 'warden';
  const isSage = spec.archetype === 'sage';
  const isKnight = spec.archetype === 'knight';

  const cloakCol = spec.cloak || shadeColor(spec.primary, 0.78);
  const hairCol = spec.hair || [244, 206, 92];
  const skinCol = spec.skin || [246, 212, 186];
  const trimCol = spec.trim || [245, 196, 81];
  const pauldronCol = spec.pauldron || trimCol;

  // 1. Back flowing cape (behind character on S & E)
  if (!isBack) {
    if (isSide) {
      fillCelPoly(
        sub,
        [
          [cx - 8, footY - 68],
          [cx - 22 + sway, footY - 22],
          [cx - 32 + sway, footY - 12],
          [cx - 10 + sway * 0.5, footY - 14],
          [cx - 2, footY - 54],
        ],
        shadeColor(cloakCol, 0.85),
        { ink, rimCol: rim }
      );
      // Gold cape hem trim
      sub.drawLine(cx - 30 + sway, footY - 14, cx - 10 + sway * 0.5, footY - 16, trimCol, 2);
    } else {
      fillCelPoly(
        sub,
        [
          [cx - 17, footY - 68],
          [cx + 17, footY - 68],
          [cx + 27 + sway, footY - 13],
          [cx + 10 + sway * 0.6, footY - 17],
          [cx - 10 + sway * 0.6, footY - 17],
          [cx - 27 + sway, footY - 13],
        ],
        shadeColor(cloakCol, 0.8),
        { ink }
      );
      // Inner cape fold crease lines
      sub.drawLine(
        cx - 12,
        footY - 62,
        cx - 18 + sway,
        footY - 16,
        shadeColor(cloakCol, 0.55),
        1.4
      );
      sub.drawLine(
        cx + 12,
        footY - 62,
        cx + 18 + sway,
        footY - 16,
        shadeColor(cloakCol, 0.55),
        1.4
      );
      sub.drawLine(cx - 25 + sway, footY - 15, cx + 25 + sway, footY - 15, trimCol, 2);
    }
  }

  // 2. Boots, Greaves & Legs
  const leftLift = frame === 1 ? -6 : 0;
  const rightLift = frame === 3 ? -6 : 0;
  if (isSide) {
    // Back leg
    const bx = cx - 4 - stride * 7;
    fillCelPoly(
      sub,
      [
        [bx - 5, footY - 30 + rightLift],
        [bx + 5, footY - 30 + rightLift],
        [bx + 6, footY - 4 + rightLift],
        [bx + 11, footY + rightLift],
        [bx - 5, footY + rightLift],
      ],
      shadeColor(spec.boot, 0.78),
      { ink }
    );
    // Front leg with armored cuff & gold knee plate
    const fx = cx + 2 + stride * 7;
    fillCelPoly(
      sub,
      [
        [fx - 6, footY - 32 + leftLift],
        [fx + 6, footY - 32 + leftLift],
        [fx + 7, footY - 5 + leftLift],
        [fx + 13, footY + leftLift],
        [fx - 6, footY + leftLift],
      ],
      spec.boot,
      { ink, rimCol: rim }
    );
    fillCelPoly(
      sub,
      [
        [fx - 6, footY - 26 + leftLift],
        [fx + 7, footY - 26 + leftLift],
        [fx + 7, footY - 21 + leftLift],
        [fx - 6, footY - 21 + leftLift],
      ],
      trimCol,
      { ink }
    );
  } else {
    // Left & Right boots
    for (const [lx, lift] of [
      [cx - 11, leftLift],
      [cx + 3, rightLift],
    ]) {
      // Thigh / tights
      fillCelPoly(
        sub,
        [
          [lx + 1, footY - 36 + lift],
          [lx + 10, footY - 36 + lift],
          [lx + 10, footY - 22 + lift],
          [lx + 1, footY - 22 + lift],
        ],
        shadeColor(spec.secondary, 0.78),
        { ink }
      );
      // Boot shaft & cuffed toe
      fillCelPoly(
        sub,
        [
          [lx, footY - 24 + lift],
          [lx + 11, footY - 24 + lift],
          [lx + 12, footY - 2 + lift],
          [lx - 1, footY - 2 + lift],
        ],
        spec.boot,
        { ink }
      );
      // Gold knee guard & cuff band
      fillCelPoly(
        sub,
        [
          [lx, footY - 25 + lift],
          [lx + 11, footY - 25 + lift],
          [lx + 11, footY - 20 + lift],
          [lx, footY - 20 + lift],
        ],
        trimCol,
        { ink }
      );
    }
  }

  // 3. Pleated Battle Skirt / Layered Archmage Robes
  const skirtTopY = footY - 46;
  const skirtBotY = isSage ? footY - 8 : footY - 23;
  const skirtHalfTop = isSide ? 11 : isWarden ? 17 : 15;
  const skirtHalfBot = isSide ? 16 : isSage ? 24 : isWarden ? 22 : 21;
  fillCelPoly(
    sub,
    [
      [cx - skirtHalfTop, skirtTopY],
      [cx + skirtHalfTop, skirtTopY],
      [cx + skirtHalfBot + sway * 0.4, skirtBotY],
      [cx - skirtHalfBot + sway * 0.4, skirtBotY],
    ],
    spec.primary,
    { ink, rimCol: rim }
  );
  // Pleat fold lines & ornate gold hem
  for (const pf of isSide ? [-4, 4] : [-10, 0, 10]) {
    sub.drawLine(
      cx + pf * 0.7,
      skirtTopY + 3,
      cx + pf + sway * 0.35,
      skirtBotY - 3,
      shadeColor(spec.primary, 0.56),
      1.3
    );
  }
  fillCelPoly(
    sub,
    [
      [cx - skirtHalfBot + 1 + sway * 0.4, skirtBotY - 4],
      [cx + skirtHalfBot - 1 + sway * 0.4, skirtBotY - 4],
      [cx + skirtHalfBot + sway * 0.4, skirtBotY],
      [cx - skirtHalfBot + sway * 0.4, skirtBotY],
    ],
    trimCol,
    { ink }
  );

  // 4. Sculpted Armored Cuirass / Tunic Torso
  const torsoW = isSide ? 12 : isWarden ? 19 : 16;
  const torsoTopY = footY - 72;
  const torsoBotY = footY - 44;
  fillCelPoly(
    sub,
    [
      [cx - torsoW, torsoTopY + 2],
      [cx + torsoW, torsoTopY + 2],
      [cx + torsoW - 3, torsoBotY],
      [cx - torsoW + 3, torsoBotY],
    ],
    spec.secondary,
    { ink, rimCol: rim }
  );
  // Central tabard / emblem panel + corset/armor seam
  fillCelPoly(
    sub,
    [
      [cx - (isSide ? 4 : 7), torsoTopY + 3],
      [cx + (isSide ? 6 : 7), torsoTopY + 3],
      [cx + (isSide ? 5 : 5), torsoBotY],
      [cx - (isSide ? 3 : 5), torsoBotY],
    ],
    spec.primary,
    { ink }
  );
  // Gold filigree collar & armored belt with emerald buckle
  fillCelPoly(
    sub,
    [
      [cx - torsoW + 2, torsoBotY - 5],
      [cx + torsoW - 2, torsoBotY - 5],
      [cx + torsoW - 2, torsoBotY + 1],
      [cx - torsoW + 2, torsoBotY + 1],
    ],
    trimCol,
    { ink }
  );
  fillCelPoly(
    sub,
    [
      [cx - 4, torsoBotY - 6],
      [cx + 4, torsoBotY - 6],
      [cx + 4, torsoBotY + 2],
      [cx - 4, torsoBotY + 2],
    ],
    shadeColor(trimCol, 1.25),
    { ink }
  );
  sub.fillCircle(cx, torsoBotY - 2, 2.2, [68, 224, 148]);

  // 5. Arms, Gauntlets & Sculpted Shoulder Pauldrons
  const armSwing = stride * 5;
  if (!isSide) {
    // Left arm
    fillCelPoly(
      sub,
      [
        [cx - torsoW - 6, torsoTopY + 6],
        [cx - torsoW + 1, torsoTopY + 6],
        [cx - torsoW, torsoTopY + 28 + armSwing],
        [cx - torsoW - 7, torsoTopY + 28 + armSwing],
      ],
      spec.primary,
      { ink }
    );
    fillCelEllipse(sub, cx - torsoW - 3, torsoTopY + 30 + armSwing, 4, 4, skinCol, { ink });
    // Right arm
    fillCelPoly(
      sub,
      [
        [cx + torsoW - 1, torsoTopY + 6],
        [cx + torsoW + 6, torsoTopY + 6],
        [cx + torsoW + 7, torsoTopY + 28 - armSwing],
        [cx + torsoW, torsoTopY + 28 - armSwing],
      ],
      spec.primary,
      { ink }
    );
    fillCelEllipse(sub, cx + torsoW + 3, torsoTopY + 30 - armSwing, 4, 4, skinCol, { ink });
    // Layered Pauldrons
    fillCelEllipse(sub, cx - torsoW - 1, torsoTopY + 6, 9, 7, pauldronCol, { ink, rimCol: rim });
    fillCelEllipse(sub, cx + torsoW + 1, torsoTopY + 6, 9, 7, pauldronCol, { ink, rimCol: rim });
  } else {
    // Side foreground arm + pauldron
    fillCelPoly(
      sub,
      [
        [cx - 4, torsoTopY + 8],
        [cx + 6, torsoTopY + 8],
        [cx + 8 + armSwing * 0.7, torsoTopY + 28],
        [cx - 2 + armSwing * 0.7, torsoTopY + 28],
      ],
      spec.primary,
      { ink }
    );
    fillCelEllipse(sub, cx + 4 + armSwing * 0.7, torsoTopY + 30, 4.2, 4.2, skinCol, { ink });
    fillCelEllipse(sub, cx + 1, torsoTopY + 7, 9.5, 7, pauldronCol, { ink, rimCol: rim });
  }

  // 6. Signature Weapons & Shields (high-detail Disgaea silhouettes)
  if (isKnight) {
    // Sunblade Greatsword (gleaming steel blade, central fuller, ruby-set gilded crossguard)
    const wx = isSide ? cx + 16 + armSwing * 0.5 : cx + torsoW + 6;
    const wy = torsoTopY + 26 - armSwing;
    // Pommel & leather grip
    fillCelPoly(
      sub,
      [
        [wx - 2, wy + 2],
        [wx + 3, wy + 2],
        [wx + 3, wy + 12],
        [wx - 2, wy + 12],
      ],
      [112, 68, 38],
      { ink }
    );
    fillCelEllipse(sub, wx + 0.5, wy + 13, 3.5, 3, trimCol, { ink });
    // Gleaming broadsword blade pointing upward/diagonally
    fillCelPoly(
      sub,
      [
        [wx - 4, wy - 2],
        [wx + 5, wy - 2],
        [wx + 6, wy - 44],
        [wx + 0.5, wy - 56],
        [wx - 5, wy - 44],
      ],
      [216, 236, 252],
      { ink, rimCol: [255, 255, 255] }
    );
    // Blade fuller shine
    sub.drawLine(wx + 0.5, wy - 6, wx + 0.5, wy - 46, [132, 162, 192], 1.5);
    sub.drawLine(wx - 2, wy - 8, wx - 2, wy - 44, [255, 255, 255], 1.2);
    // Ornate winged gold crossguard + emerald jewel
    fillCelPoly(
      sub,
      [
        [wx - 11, wy - 4],
        [wx + 12, wy - 4],
        [wx + 9, wy + 3],
        [wx - 8, wy + 3],
      ],
      trimCol,
      { ink }
    );
    sub.fillCircle(wx + 0.5, wy - 0.5, 2.5, [62, 226, 146]);
  } else if (isWarden) {
    // Colossal Oak & Gold Kite Shield
    const sx = isSide ? cx - 2 : cx - torsoW - 14;
    const sy = torsoTopY + 10;
    fillCelPoly(
      sub,
      [
        [sx, sy],
        [sx + 20, sy],
        [sx + 19, sy + 24],
        [sx + 10, sy + 38],
        [sx + 1, sy + 24],
      ],
      [124, 82, 46],
      { ink, rimCol: trimCol }
    );
    // Gold cross & central emerald boss
    fillCelPoly(
      sub,
      [
        [sx + 8, sy + 2],
        [sx + 12, sy + 2],
        [sx + 12, sy + 32],
        [sx + 8, sy + 32],
      ],
      trimCol,
      { ink }
    );
    fillCelPoly(
      sub,
      [
        [sx + 2, sy + 11],
        [sx + 18, sy + 11],
        [sx + 18, sy + 15],
        [sx + 2, sy + 15],
      ],
      trimCol,
      { ink }
    );
    sub.fillCircle(sx + 10, sy + 13, 3, [76, 220, 134]);

    // Heavy Steel Warhammer
    const hx = isSide ? cx + 18 + armSwing * 0.5 : cx + torsoW + 9;
    const hy = torsoTopY + 26 - armSwing;
    fillCelPoly(
      sub,
      [
        [hx - 2, hy - 32],
        [hx + 2, hy - 32],
        [hx + 2, hy + 14],
        [hx - 2, hy + 14],
      ],
      [118, 82, 48],
      { ink }
    );
    fillCelPoly(
      sub,
      [
        [hx - 11, hy - 44],
        [hx + 11, hy - 44],
        [hx + 12, hy - 30],
        [hx - 12, hy - 30],
      ],
      [176, 182, 192],
      { ink, rimCol: [248, 250, 255] }
    );
    sub.fillRect(hx - 2, hy - 43, 4, 12, trimCol);
  } else if (isSage) {
    // Tall Gnarled Sun-Amber Archstaff
    const sx = isSide ? cx + 16 : cx + torsoW + 9;
    const sy = footY - 4;
    fillCelPoly(
      sub,
      [
        [sx - 2, sy - 86],
        [sx + 3, sy - 86],
        [sx + 3, sy],
        [sx - 2, sy],
      ],
      [126, 86, 48],
      { ink }
    );
    // Gold staff cradle + radiant floating amber crystal orb
    fillCelPoly(
      sub,
      [
        [sx - 7, sy - 92],
        [sx - 3, sy - 84],
        [sx + 4, sy - 84],
        [sx + 8, sy - 92],
        [sx + 5, sy - 88],
        [sx - 4, sy - 88],
      ],
      trimCol,
      { ink }
    );
    sub.addGlow(sx + 0.5, sy - 96, 13, [255, 206, 78], 135);
    fillCelEllipse(sub, sx + 0.5, sy - 96, 6.5, 6.5, [255, 212, 86], { ink });
    sub.fillCircle(sx - 1.5, sy - 98, 2.2, [255, 252, 224]);
  }

  // 7. Back-View Cape & Hair Over Shoulders (N view)
  if (isBack) {
    fillCelPoly(
      sub,
      [
        [cx - 19, torsoTopY + 3],
        [cx + 19, torsoTopY + 3],
        [cx + 27 + sway, footY - 14],
        [cx - 27 + sway, footY - 14],
      ],
      cloakCol,
      { ink, rimCol: rim }
    );
    sub.drawLine(
      cx - 10,
      torsoTopY + 8,
      cx - 15 + sway,
      footY - 18,
      shadeColor(cloakCol, 0.6),
      1.6
    );
    sub.drawLine(
      cx + 10,
      torsoTopY + 8,
      cx + 15 + sway,
      footY - 18,
      shadeColor(cloakCol, 0.6),
      1.6
    );
    fillCelPoly(
      sub,
      [
        [cx - 26 + sway, footY - 18],
        [cx + 26 + sway, footY - 18],
        [cx + 27 + sway, footY - 13],
        [cx - 27 + sway, footY - 13],
      ],
      trimCol,
      { ink }
    );
  }

  // 8. Neck & Expressive Anime Head
  const headY = torsoTopY - 15;
  fillCelPoly(
    sub,
    [
      [cx - 4, torsoTopY - 4],
      [cx + 4, torsoTopY - 4],
      [cx + 4, torsoTopY + 5],
      [cx - 4, torsoTopY + 5],
    ],
    shadeColor(skinCol, 0.88),
    { ink }
  );

  // Back hair volume (behind face)
  if (!isWarden) {
    fillCelEllipse(sub, cx - (isSide ? 4 : 0), headY - 2, 18, 17, shadeColor(hairCol, 0.85), {
      ink,
    });
  }

  // Sculpted Anime Face (tapered chin)
  if (!isBack) {
    const faceOffX = isSide ? 4 : 0;
    fillCelPoly(
      sub,
      [
        [cx - 12 + faceOffX, headY - 10],
        [cx + 12 + faceOffX, headY - 10],
        [cx + 12 + faceOffX, headY + 4],
        [cx + 6 + faceOffX, headY + 12],
        [cx + faceOffX, headY + 14],
        [cx - 6 + faceOffX, headY + 12],
        [cx - 12 + faceOffX, headY + 4],
      ],
      skinCol,
      { ink }
    );
    // Subtle anime blush & mouth
    if (!isWarden) {
      if (isSide) {
        sub.fillEllipse(cx + 9, headY + 6, 2.5, 1.2, [242, 152, 152, 130]);
        drawAnimeEye(sub, cx + 10, headY + 1, spec.eye || [38, 118, 92], { narrow: true, ink });
        sub.drawLine(cx + 8, headY + 9, cx + 12, headY + 9, [178, 108, 102], 1);
      } else {
        sub.fillEllipse(cx - 8, headY + 6, 2.8, 1.3, [242, 152, 152, 125]);
        sub.fillEllipse(cx + 8, headY + 6, 2.8, 1.3, [242, 152, 152, 125]);
        drawAnimeEye(sub, cx - 6, headY + 1, spec.eye || [38, 118, 92], { ink });
        drawAnimeEye(sub, cx + 6, headY + 1, spec.eye || [38, 118, 92], { ink });
        sub.drawLine(cx - 2, headY + 9, cx + 2, headY + 9, [178, 108, 102], 1);
      }
    }
  }

  // 9. Hair / Helmet / Circlet / Beard
  if (isWarden) {
    // Sculpted Bronze Horned Paladin Greathelm + Twin Verdant Leaf Plumes
    fillCelEllipse(sub, cx, headY - 4, 17, 15, [156, 130, 78], { ink, rimCol: rim });
    // Visor brow band & glowing eyes inside helm slit
    fillCelPoly(
      sub,
      [
        [cx - 15, headY - 4],
        [cx + 15, headY - 4],
        [cx + 14, headY + 2],
        [cx - 14, headY + 2],
      ],
      trimCol,
      { ink }
    );
    if (!isBack) {
      const vx = isSide ? cx + 6 : cx;
      sub.fillRect(vx - (isSide ? 5 : 9), headY + 2, isSide ? 11 : 18, 5, [28, 24, 34]);
      if (isSide) {
        sub.fillRect(vx + 1, headY + 3, 4, 2, [132, 246, 158]);
      } else {
        sub.fillRect(cx - 6, headY + 3, 4, 2, [132, 246, 158]);
        sub.fillRect(cx + 2, headY + 3, 4, 2, [132, 246, 158]);
      }
    }
    // Sweeping emerald leaf-horns
    fillCelPoly(
      sub,
      [
        [cx - 13, headY - 7],
        [cx - 28, headY - 26],
        [cx - 16, headY - 21],
        [cx - 7, headY - 12],
      ],
      [76, 176, 82],
      { ink, rimCol: [176, 248, 168] }
    );
    fillCelPoly(
      sub,
      [
        [cx + 13, headY - 7],
        [cx + 28, headY - 26],
        [cx + 16, headY - 21],
        [cx + 7, headY - 12],
      ],
      [76, 176, 82],
      { ink, rimCol: [176, 248, 168] }
    );
  } else if (isBack) {
    // Full lush back hair with layered strands & specular anime hair halo
    fillCelEllipse(sub, cx, headY - 3, 18.5, 17.5, hairCol, { ink, rimCol: rim });
    fillCelPoly(
      sub,
      [
        [cx - 17, headY + 2],
        [cx + 17, headY + 2],
        [cx + 19 + sway * 0.5, headY + 22],
        [cx + 9 + sway * 0.4, headY + 17],
        [cx + sway * 0.4, headY + 23],
        [cx - 9 + sway * 0.4, headY + 17],
        [cx - 19 + sway * 0.5, headY + 22],
      ],
      hairCol,
      { ink }
    );
    // Anime hair shine halo band
    sub.fillEllipse(cx, headY - 9, 13, 2.6, shadeColor(hairCol, 1.38));
  } else {
    // Crown + Swept Anime Bangs + Side Locks
    fillCelEllipse(sub, cx - (isSide ? 2 : 0), headY - 10, 17, 11, hairCol, { ink, rimCol: rim });
    // Specular anime hair shine band
    sub.fillEllipse(cx - (isSide ? 2 : 0), headY - 12, 11, 2.3, shadeColor(hairCol, 1.4));
    // Pointed front bangs
    const bx = isSide ? 4 : 0;
    fillCelPoly(
      sub,
      [
        [cx - 15 + bx, headY - 12],
        [cx + 14 + bx, headY - 12],
        [cx + 13 + bx, headY - 2],
        [cx + 8 + bx, headY - 6],
        [cx + 4 + bx, headY - 1],
        [cx - 1 + bx, headY - 6],
        [cx - 6 + bx, headY - 1],
        [cx - 11 + bx, headY - 6],
        [cx - 15 + bx, headY - 1],
      ],
      hairCol,
      { ink }
    );
    // Flowing twin side-locks framing the cheeks
    fillCelPoly(
      sub,
      [
        [cx - 17 + bx * 0.5, headY - 9],
        [cx - 11 + bx * 0.5, headY - 9],
        [cx - 10 + bx * 0.5, headY + 15],
        [cx - 16 + bx * 0.5 + sway * 0.3, headY + 20],
      ],
      hairCol,
      { ink }
    );
    if (!isSide) {
      fillCelPoly(
        sub,
        [
          [cx + 11, headY - 9],
          [cx + 17, headY - 9],
          [cx + 16 + sway * 0.3, headY + 20],
          [cx + 10, headY + 15],
        ],
        hairCol,
        { ink }
      );
    }
    if (isKnight) {
      // Gilded Suncrest Circlet with emerald centerpiece
      fillCelPoly(
        sub,
        [
          [cx - 13 + bx * 0.5, headY - 13],
          [cx + 13 + bx * 0.5, headY - 13],
          [cx + 12 + bx * 0.5, headY - 9],
          [cx - 12 + bx * 0.5, headY - 9],
        ],
        trimCol,
        { ink }
      );
      sub.fillCircle(cx + bx * 0.6, headY - 11, 2.8, [72, 232, 152]);
      sub.plot(cx + bx * 0.6 - 1, headY - 12, 236, 255, 244);
    }
    if (isSage) {
      // Dignified flowing silver beard & mustache
      fillCelPoly(
        sub,
        [
          [cx - 10 + bx, headY + 7],
          [cx + 10 + bx, headY + 7],
          [cx + 8 + bx, headY + 25],
          [cx + bx, headY + 31],
          [cx - 8 + bx, headY + 25],
        ],
        [232, 238, 246],
        { ink }
      );
      sub.drawLine(cx - 4 + bx, headY + 12, cx - 3 + bx, headY + 26, [186, 198, 214], 1.2);
      sub.drawLine(cx + 4 + bx, headY + 12, cx + 3 + bx, headY + 26, [186, 198, 214], 1.2);
    }
  }
}

/**
 * Draws hi res wisp keeper.
 * @param {string} sub - Sub.
 * @param {string} dir - Dir.
 * @param {number} frame - Frame.
 */
function drawHiResWispKeeper(sub, dir, frame) {
  const cx = 48;
  const ink = [16, 36, 58, 255];
  const hover = Math.round(Math.sin(frame * Math.PI * 0.5) * 5);
  const sway = Math.round(Math.cos(frame * Math.PI * 0.5) * 4);
  const baseY = 104 + hover;
  const isSide = dir === 'E';
  const isBack = dir === 'N';

  sub.addGlow(cx, baseY - 46, 36, [68, 234, 255], 95);

  // Flowing multi-layered spirit robe tail
  fillCelPoly(
    sub,
    [
      [cx - 18, baseY - 54],
      [cx + 18, baseY - 54],
      [cx + 26 + sway, baseY - 4],
      [cx + 11 + sway * 0.6, baseY - 18],
      [cx + sway * 0.5, baseY + 2],
      [cx - 11 + sway * 0.6, baseY - 18],
      [cx - 26 + sway, baseY - 4],
    ],
    [32, 126, 162],
    { ink, rimCol: [176, 252, 255] }
  );
  fillCelPoly(
    sub,
    [
      [cx - 11, baseY - 52],
      [cx + 11, baseY - 52],
      [cx + 13 + sway * 0.5, baseY - 16],
      [cx, baseY - 24],
      [cx - 13 + sway * 0.5, baseY - 16],
    ],
    [104, 234, 248],
    { ink }
  );
  // Draped ethereal sleeves
  fillCelPoly(
    sub,
    [
      [cx - 20, baseY - 54],
      [cx - 12, baseY - 54],
      [cx - 24, baseY - 30],
      [cx - 30, baseY - 38],
    ],
    [42, 152, 186],
    { ink }
  );
  fillCelPoly(
    sub,
    [
      [cx + 12, baseY - 54],
      [cx + 20, baseY - 54],
      [cx + 30, baseY - 38],
      [cx + 24, baseY - 30],
    ],
    [42, 152, 186],
    { ink }
  );

  // Hooded luminous spirit head
  fillCelEllipse(sub, cx, baseY - 70, 18, 19, [26, 104, 142], { ink, rimCol: [168, 252, 255] });
  if (!isBack) {
    const ox = isSide ? 5 : 0;
    fillCelEllipse(sub, cx + ox, baseY - 68, 12, 13, [196, 244, 255], { ink });
    if (isSide) {
      drawAnimeEye(sub, cx + 9, baseY - 68, [255, 214, 72], { narrow: true, ink });
    } else {
      drawAnimeEye(sub, cx - 5, baseY - 68, [255, 214, 72], { ink });
      drawAnimeEye(sub, cx + 5, baseY - 68, [255, 214, 72], { ink });
    }
  }
  // Floating starlight halo ring
  sub.addGlow(cx, baseY - 94, 14, [156, 252, 255], 125);
  fillCelEllipse(sub, cx, baseY - 94, 18, 4.5, [184, 252, 255], { ink });

  // Orbiting arcane rune sphere
  const orbX = cx + Math.cos(frame * Math.PI * 0.5) * 28;
  const orbY = baseY - 46 + Math.sin(frame * Math.PI * 0.5) * 8;
  sub.addGlow(orbX, orbY, 12, [132, 252, 255], 155);
  fillCelEllipse(sub, orbX, orbY, 5.5, 5.5, [218, 255, 255], { ink });
}

/**
 * Draws hi res thornstalker.
 * @param {CanvasRenderingContext2D} sub - Sub.
 * @param {string} dir - Dir.
 * @param {number} frame - Frame.
 */
function drawHiResThornstalker(sub, dir, frame) {
  const cx = 48;
  const ink = [28, 12, 22, 255];
  const lunge = frame === 1 ? -5 : frame === 3 ? 5 : 0;
  const bob = frame % 2 === 1 ? -3 : 0;
  const baseY = 117 + bob;
  const isSide = dir === 'E';
  const isBack = dir === 'N';

  // Digitigrade briar legs with crimson claws
  for (const [lx, shift] of [
    [cx - 16, lunge],
    [cx + 6, -lunge],
  ]) {
    fillCelPoly(
      sub,
      [
        [lx + shift * 0.5, baseY - 34],
        [lx + 11 + shift * 0.5, baseY - 34],
        [lx + 13 + shift, baseY - 6],
        [lx + 15 + shift, baseY],
        [lx - 2 + shift, baseY],
        [lx + shift, baseY - 8],
      ],
      [64, 34, 52],
      { ink }
    );
    sub.fillPolygon(
      [
        [lx + shift, baseY],
        [lx + 4 + shift, baseY],
        [lx + 2 + shift, baseY - 5],
      ],
      [226, 66, 102]
    );
  }

  // Jagged crimson dorsal thorn spines
  for (let s = -2; s <= 2; s++) {
    fillCelPoly(
      sub,
      [
        [cx + s * 10 - 5, baseY - 64],
        [cx + s * 10 + 5, baseY - 64],
        [cx + s * 12, baseY - 88 + Math.abs(s) * 5],
      ],
      [218, 52, 92],
      { ink, rimCol: [255, 168, 188] }
    );
  }

  // Hunched bark & briar muscular torso
  fillCelEllipse(sub, cx, baseY - 52, 25, 22, [64, 122, 60], { ink, rimCol: [148, 214, 124] });
  fillCelEllipse(sub, cx, baseY - 48, 16, 16, [122, 36, 68], { ink });

  // Long sinewy vine arms & razor crimson claws
  for (const side of [-1, 1]) {
    const ax = cx + side * 22;
    const ay = baseY - 54;
    const ex = cx + side * 34;
    const ey = baseY - 26 + side * lunge;
    fillCelPoly(
      sub,
      [
        [ax - 4, ay],
        [ax + 4, ay],
        [ex + 5, ey],
        [ex - 5, ey],
      ],
      [54, 114, 52],
      { ink }
    );
    // 3 crimson claws
    for (const c of [-4, 0, 4]) {
      fillCelPoly(
        sub,
        [
          [ex + c - 2, ey],
          [ex + c + 2, ey],
          [ex + c + side * 3, ey + 11],
        ],
        [232, 64, 102],
        { ink }
      );
    }
  }

  // Predatory briar head & glowing feral crimson eyes
  const hx = isSide ? cx + 7 : cx;
  fillCelEllipse(sub, hx, baseY - 72, 18, 14, [82, 42, 72], { ink, rimCol: [232, 124, 158] });
  if (!isBack) {
    if (isSide) {
      fillCelPoly(
        sub,
        [
          [hx + 4, baseY - 75],
          [hx + 14, baseY - 73],
          [hx + 6, baseY - 69],
        ],
        [255, 86, 126],
        { ink }
      );
    } else {
      fillCelPoly(
        sub,
        [
          [hx - 11, baseY - 75],
          [hx - 2, baseY - 72],
          [hx - 9, baseY - 69],
        ],
        [255, 86, 126],
        { ink }
      );
      fillCelPoly(
        sub,
        [
          [hx + 11, baseY - 75],
          [hx + 2, baseY - 72],
          [hx + 9, baseY - 69],
        ],
        [255, 86, 126],
        { ink }
      );
    }
    // Fanged maw
    sub.fillRect(hx - 6, baseY - 64, 12, 3, [28, 12, 22]);
    sub.plot(hx - 4, baseY - 63, 255, 248, 242);
    sub.plot(hx + 3, baseY - 63, 255, 248, 242);
  }
}

/**
 * Draws hi res gilded golem.
 * @param {CanvasRenderingContext2D} sub - Sub.
 * @param {string} dir - Dir.
 * @param {number} frame - Frame.
 */
function drawHiResGildedGolem(sub, dir, frame) {
  const cx = 48;
  const ink = [32, 22, 12, 255];
  const rim = [255, 244, 186];
  const stomp = frame === 1 ? -4 : frame === 3 ? 4 : 0;
  const bob = frame % 2 === 1 ? -2 : 0;
  const baseY = 118 + bob;
  const isSide = dir === 'E';
  const isBack = dir === 'N';

  // Armored pillar legs
  for (const [lx, lift] of [
    [cx - 21, frame === 1 ? -5 : 0],
    [cx + 4, frame === 3 ? -5 : 0],
  ]) {
    fillCelPoly(
      sub,
      [
        [lx, baseY - 34 + lift],
        [lx + 17, baseY - 34 + lift],
        [lx + 19, baseY + lift],
        [lx - 2, baseY + lift],
      ],
      [136, 112, 72],
      { ink, rimCol: rim }
    );
    fillCelPoly(
      sub,
      [
        [lx - 1, baseY - 22 + lift],
        [lx + 18, baseY - 22 + lift],
        [lx + 18, baseY - 15 + lift],
        [lx - 1, baseY - 15 + lift],
      ],
      [216, 178, 76],
      { ink }
    );
  }

  // Broad-shouldered gilded chest fortress
  const cw = isSide ? 18 : 28;
  fillCelPoly(
    sub,
    [
      [cx - cw, baseY - 82],
      [cx + cw, baseY - 82],
      [cx + cw - 8, baseY - 34],
      [cx - cw + 8, baseY - 34],
    ],
    [192, 152, 68],
    { ink, rimCol: rim }
  );
  // Glowing cyan arcane diamond core
  if (!isBack) {
    const coreX = isSide ? cx + 8 : cx;
    sub.addGlow(coreX, baseY - 58, 17, [72, 238, 255], 145);
    fillCelPoly(
      sub,
      [
        [coreX, baseY - 72],
        [coreX + 10, baseY - 58],
        [coreX, baseY - 44],
        [coreX - 10, baseY - 58],
      ],
      [122, 246, 255],
      { ink, rimCol: [255, 255, 255] }
    );
  }

  // Massive articulated pauldrons & piston gauntlets
  if (!isSide) {
    for (const [side, dy] of [
      [-1, stomp],
      [1, -stomp],
    ]) {
      const px = cx + side * 32;
      fillCelPoly(
        sub,
        [
          [px - 10, baseY - 86 + dy],
          [px + 10, baseY - 86 + dy],
          [px + 11, baseY - 62 + dy],
          [px - 11, baseY - 62 + dy],
        ],
        [232, 192, 82],
        { ink, rimCol: rim }
      );
      fillCelPoly(
        sub,
        [
          [px - 9, baseY - 60 + dy],
          [px + 9, baseY - 60 + dy],
          [px + 10, baseY - 34 + dy],
          [px - 10, baseY - 34 + dy],
        ],
        [148, 118, 72],
        { ink }
      );
    }
  } else {
    fillCelPoly(
      sub,
      [
        [cx - 10, baseY - 84 + stomp],
        [cx + 12, baseY - 84 + stomp],
        [cx + 14, baseY - 58 + stomp],
        [cx - 10, baseY - 58 + stomp],
      ],
      [232, 192, 82],
      { ink, rimCol: rim }
    );
    fillCelPoly(
      sub,
      [
        [cx - 8, baseY - 56 + stomp],
        [cx + 11, baseY - 56 + stomp],
        [cx + 12, baseY - 32 + stomp],
        [cx - 8, baseY - 32 + stomp],
      ],
      [148, 118, 72],
      { ink }
    );
  }

  // Sculpted construct head + floating double solar halo
  fillCelPoly(
    sub,
    [
      [cx - 13, baseY - 102],
      [cx + 13, baseY - 102],
      [cx + 11, baseY - 80],
      [cx - 11, baseY - 80],
    ],
    [206, 168, 82],
    { ink, rimCol: rim }
  );
  if (!isBack) {
    const vx = isSide ? cx + 5 : cx;
    sub.addGlow(vx, baseY - 92, 9, [96, 246, 255], 120);
    sub.fillRect(vx - 8, baseY - 94, 16, 4, [118, 248, 255]);
  }
  sub.addGlow(cx, baseY - 110, 14, [255, 224, 108], 115);
  fillCelEllipse(sub, cx, baseY - 110, 18, 4.5, [252, 224, 112], { ink });
}

/**
 * Draws hi res blight moth.
 * @param {string} sub - Sub.
 * @param {string} dir - Dir.
 * @param {number} frame - Frame.
 */
function drawHiResBlightMoth(sub, dir, frame) {
  const cx = 48;
  const ink = [30, 14, 42, 255];
  const hover = Math.round(Math.sin(frame * Math.PI * 0.5) * 6);
  const flap = frame === 1 || frame === 3 ? 0.68 : 1.0;
  const baseY = 98 + hover;
  const isSide = dir === 'E';
  const isBack = dir === 'N';
  const wSpan = Math.round(38 * flap);

  // Scalloped upper & lower iridescent wings
  const drawWingPair = side => {
    fillCelPoly(
      sub,
      [
        [cx + side * 4, baseY - 56],
        [cx + side * (8 + wSpan), baseY - 86],
        [cx + side * (10 + wSpan), baseY - 58],
        [cx + side * (4 + wSpan * 0.8), baseY - 42],
        [cx + side * 4, baseY - 40],
      ],
      [148, 62, 192],
      { ink, rimCol: [242, 152, 232] }
    );
    fillCelPoly(
      sub,
      [
        [cx + side * 4, baseY - 44],
        [cx + side * (4 + Math.round(wSpan * 0.82)), baseY - 24],
        [cx + side * (2 + Math.round(wSpan * 0.55)), baseY - 14],
        [cx + side * 6, baseY - 22],
      ],
      [204, 72, 146],
      { ink }
    );
    if (wSpan > 22) {
      const ex = cx + side * Math.round(wSpan * 0.62);
      const ey = baseY - 62;
      fillCelEllipse(sub, ex, ey, 6.5, 6.5, [252, 208, 86], { ink });
      fillCelEllipse(sub, ex, ey, 3.2, 3.2, [64, 22, 82], { ink: null });
      sub.plot(ex - 1, ey - 1, 255, 255, 255);
    }
  };

  if (isSide) {
    drawWingPair(-1);
  } else {
    drawWingPair(-1);
    drawWingPair(1);
  }

  // Plush velvet segmented abdomen & thorax
  fillCelEllipse(sub, cx, baseY - 32, 10, 17, [98, 46, 128], { ink });
  fillCelEllipse(sub, cx, baseY - 56, 13, 13, [128, 62, 156], { ink, rimCol: [216, 148, 236] });
  // Feathery plumed antennae
  sub.drawLine(cx - 5, baseY - 68, cx - 18, baseY - 88, [242, 154, 214], 2.5);
  sub.drawLine(cx + 5, baseY - 68, cx + 18, baseY - 88, [242, 154, 214], 2.5);
  sub.fillCircle(cx - 18, baseY - 88, 2.5, [255, 224, 118]);
  sub.fillCircle(cx + 18, baseY - 88, 2.5, [255, 224, 118]);
  if (!isBack) {
    if (isSide) {
      drawAnimeEye(sub, cx + 6, baseY - 57, [255, 206, 72], { narrow: true, ink });
    } else {
      drawAnimeEye(sub, cx - 5, baseY - 57, [255, 206, 72], { ink });
      drawAnimeEye(sub, cx + 5, baseY - 57, [255, 206, 72], { ink });
    }
  }
}

/**
 * Handles generate character sheet.
 * @param {string} id - ID.
 * @param {{ outline?: any }} spec - Spec.
 * @returns {*}
 */
export function generateCharacterSheet(id, spec) {
  const W = 96;
  const H = 128;
  const sheet = new ArtCanvas(W * 4, H * 4); // 384x512 native 2.5HD 4x4 sheet
  const dirs = ['S', 'W', 'E', 'N'];
  const outlineCol = spec.outline || [18, 20, 30, 245];

  for (let r = 0; r < dirs.length; r++) {
    const dir = dirs[r];
    const renderDir = dir === 'W' ? 'E' : dir;
    for (let c = 0; c < 4; c++) {
      const ox = c * W;
      const oy = r * H;
      // Soft ambient ground shadow directly on sheet
      sheet.fillEllipse(ox + W / 2, oy + H - 10, 26, 8, [10, 16, 22, 126]);
      sheet.fillEllipse(ox + W / 2, oy + H - 10, 16, 5, [8, 12, 18, 92]);

      let sub = new ArtCanvas(W, H);
      if (id === 'wisp_keeper') drawHiResWispKeeper(sub, renderDir, c);
      else if (id === 'thornstalker') drawHiResThornstalker(sub, renderDir, c);
      else if (id === 'gilded_golem') drawHiResGildedGolem(sub, renderDir, c);
      else if (id === 'blight_moth') drawHiResBlightMoth(sub, renderDir, c);
      else drawHiResHumanoid(sub, spec, renderDir, c);

      if (dir === 'W') sub = mirrorCanvasX(sub);
      sheet.blitWithOutline(sub, ox, oy, outlineCol);
    }
  }
  return sheet.toPng();
}

// ---------------------------------------------------------------------------
// 3. Expressive 96x96 Framed 2.5HD Character Portraits
// ---------------------------------------------------------------------------
/**
 * Handles generate portrait.
 * @param {string} id - ID.
 * @param {string} spec - Spec.
 * @returns {*}
 */
export function generatePortrait(id, spec) {
  const p = new ArtCanvas(96, 96);
  // Atmospheric lit radial-gradient backdrop
  for (let y = 0; y < 96; y++) {
    for (let x = 0; x < 96; x++) {
      const d = Math.hypot(x - 48, y - 40) / 68;
      const glow = Math.max(0, 1 - d);
      const r = spec.bg[0] * (0.55 + glow * 0.75);
      const g = spec.bg[1] * (0.55 + glow * 0.75);
      const b = spec.bg[2] * (0.55 + glow * 0.75);
      p.plot(x, y, r, g, b);
    }
  }

  const bust = new ArtCanvas(96, 96);
  if (id === 'blight_moth') {
    bust.fillPolygon(
      [
        [48, 54],
        [8, 20],
        [14, 68],
      ],
      [152, 66, 192],
      true
    );
    bust.fillPolygon(
      [
        [48, 54],
        [88, 20],
        [82, 68],
      ],
      [152, 66, 192],
      true
    );
    bust.fillCircle(24, 42, 7, [252, 206, 88]);
    bust.fillCircle(72, 42, 7, [252, 206, 88]);
    bust.fillShadedEllipse(48, 62, 18, 22, [118, 58, 146]);
    bust.drawLine(40, 42, 26, 16, [242, 154, 214], 3);
    bust.drawLine(56, 42, 70, 16, [242, 154, 214], 3);
    bust.fillCircle(41, 56, 5, [255, 224, 96]);
    bust.fillCircle(55, 56, 5, [255, 224, 96]);
  } else if (id === 'gilded_golem') {
    bust.fillBevelRect(16, 56, 64, 36, [186, 148, 68]);
    bust.addGlow(48, 76, 16, [92, 242, 255], 150);
    bust.fillPolygon(
      [
        [48, 64],
        [58, 76],
        [48, 88],
        [38, 76],
      ],
      [132, 248, 255],
      true
    );
    bust.fillBevelRect(28, 24, 40, 34, [206, 168, 84]);
    bust.fillEllipse(48, 16, 26, 6, [252, 224, 112]);
    bust.fillRect(34, 38, 28, 6, [104, 246, 255]);
  } else if (id === 'thornstalker') {
    bust.fillShadedEllipse(48, 78, 34, 24, [68, 118, 62]);
    for (let s = -2; s <= 2; s++) {
      bust.fillPolygon(
        [
          [48 + s * 11 - 4, 42],
          [48 + s * 11 + 4, 42],
          [48 + s * 13, 18 + Math.abs(s) * 4],
        ],
        [218, 56, 94],
        true
      );
    }
    bust.fillShadedEllipse(48, 50, 24, 20, [82, 44, 72]);
    bust.fillPolygon(
      [
        [34, 46],
        [44, 50],
        [36, 53],
      ],
      [255, 88, 128]
    );
    bust.fillPolygon(
      [
        [62, 46],
        [52, 50],
        [60, 53],
      ],
      [255, 88, 128]
    );
  } else if (id === 'wisp_keeper') {
    bust.addGlow(48, 52, 34, [72, 232, 255], 110);
    bust.fillShadedEllipse(48, 84, 30, 26, [34, 128, 162]);
    bust.fillShadedEllipse(48, 50, 24, 26, [28, 108, 144]);
    bust.fillShadedEllipse(48, 52, 17, 18, [196, 242, 252]);
    bust.fillEllipse(48, 20, 24, 5, [172, 252, 255]);
    bust.fillCircle(41, 50, 4, [255, 244, 134]);
    bust.fillCircle(55, 50, 4, [255, 244, 134]);
  } else {
    // Detailed humanoid bust (Aurelia, Bramble, Elder Rowan)
    bust.fillShadedEllipse(48, 86, 36, 26, spec.cloak || spec.primary);
    bust.fillShadedEllipse(48, 86, 24, 20, spec.secondary);
    bust.fillRect(36, 68, 24, 5, spec.trim);
    bust.fillShadedRect(42, 58, 12, 14, shadeColor(spec.skin, 0.92));
    bust.fillShadedEllipse(48, 46, 20, 22, spec.skin);

    if (spec.archetype === 'warden') {
      bust.fillShadedEllipse(48, 34, 23, 17, [154, 128, 76]);
      bust.fillRect(26, 36, 44, 5, [238, 196, 82]);
      bust.fillPolygon(
        [
          [26, 36],
          [12, 12],
          [34, 24],
        ],
        [78, 162, 74],
        true
      );
      bust.fillPolygon(
        [
          [70, 36],
          [84, 12],
          [62, 24],
        ],
        [78, 162, 74],
        true
      );
    } else {
      bust.fillShadedEllipse(48, 30, 23, 15, spec.hair);
      bust.fillShadedRect(25, 30, 8, 26, spec.hair);
      bust.fillShadedRect(63, 30, 8, 26, spec.hair);
      if (spec.archetype === 'knight') {
        bust.fillRect(28, 28, 40, 4, [250, 212, 92]);
        bust.fillCircle(48, 30, 3, [76, 226, 152]);
      }
      if (spec.archetype === 'sage') {
        bust.fillPolygon(
          [
            [32, 54],
            [64, 54],
            [56, 82],
            [40, 82],
          ],
          [232, 238, 246],
          true
        );
      }
    }
    // Eyes with specular catchlights
    bust.fillRect(37, 44, 7, 7, [250, 252, 255]);
    bust.fillRect(39, 45, 4, 5, spec.eye || [32, 62, 92]);
    bust.plot(39, 45, 255, 255, 255);
    bust.fillRect(52, 44, 7, 7, [250, 252, 255]);
    bust.fillRect(53, 45, 4, 5, spec.eye || [32, 62, 92]);
    bust.plot(53, 45, 255, 255, 255);
    // Warm smile
    bust.fillRect(43, 57, 10, 2, [192, 118, 114]);
  }

  p.blitWithOutline(bust, 0, 0, [16, 20, 28, 240]);

  // Ornate botanical gilded double border
  p.fillRect(0, 0, 96, 4, spec.trim);
  p.fillRect(0, 92, 96, 4, spec.trim);
  p.fillRect(0, 0, 4, 96, spec.trim);
  p.fillRect(92, 0, 4, 96, spec.trim);
  p.fillRect(4, 4, 88, 1, shadeColor(spec.trim, 0.55));
  p.fillRect(4, 91, 88, 1, shadeColor(spec.trim, 0.55));
  p.fillRect(4, 4, 1, 88, shadeColor(spec.trim, 0.55));
  p.fillRect(91, 4, 1, 88, shadeColor(spec.trim, 0.55));
  // Corner gems
  for (const [cx, cy] of [
    [5, 5],
    [90, 5],
    [5, 90],
    [90, 90],
  ]) {
    p.fillCircle(cx, cy, 3.2, [74, 222, 138]);
    p.plot(cx - 1, cy - 1, 224, 255, 236);
  }

  return p.toPng();
}

// ---------------------------------------------------------------------------
// 4. High-Detail 2.5HD Prop Sprites (48x64, 2 animated frames)
// ---------------------------------------------------------------------------
/**
 * Handles generate prop sheet.
 * @param {string} kind - Kind.
 * @returns {*}
 */
export function generatePropSheet(kind) {
  const sheet = new ArtCanvas(96, 64);
  for (let f = 0; f < 2; f++) {
    const ox = f * 48;
    sheet.fillEllipse(ox + 24, 57, 16, 5, [10, 14, 18, 128]);
    const sub = new ArtCanvas(48, 64);

    if (kind === 'chest') {
      // Ornate curved-lid oak & brass treasure chest
      sub.fillBevelRect(9, 34, 30, 21, [126, 72, 38]);
      sub.fillShadedEllipse(24, 34, 15, 7, f ? [168, 102, 52] : [142, 82, 42]);
      // Brass reinforcement straps
      sub.fillRect(13, 28, 3, 27, [238, 194, 76]);
      sub.fillRect(32, 28, 3, 27, [238, 194, 76]);
      sub.fillRect(9, 34, 30, 3, [238, 194, 76]);
      // Lockplate & emerald gem
      sub.fillBevelRect(20, 32, 8, 10, [248, 212, 92]);
      sub.fillCircle(24, 37, 2, [68, 228, 148]);
      if (f === 1) {
        sub.addGlow(24, 26, 16, [255, 228, 108], 165);
        sub.fillCircle(24, 29, 6, [255, 248, 196]);
      }
    } else if (kind === 'sundial') {
      // Fluted ivory marble pedestal + gilded zodiac dial + gleaming gnomon
      sub.fillBevelRect(12, 50, 24, 6, [188, 182, 166]);
      sub.fillShadedRect(17, 32, 14, 19, [212, 206, 190]);
      sub.fillRect(20, 34, 2, 15, [172, 166, 150]);
      sub.fillRect(26, 34, 2, 15, [172, 166, 150]);
      sub.fillShadedEllipse(24, 31, 17, 7, [242, 198, 78]);
      sub.fillShadedEllipse(24, 30, 13, 5, [224, 218, 200]);
      // Angled brass gnomon
      sub.fillPolygon(
        [
          [24, 30],
          [32, 30],
          [25, 14 - f],
        ],
        [248, 208, 86],
        true
      );
      sub.addGlow(25, 14 - f, 7 + f * 2, [255, 244, 154], 150);
    } else if (kind === 'portal_arch') {
      // Mossy carved Gothic botanical stone arch + swirling arcane energy vortex
      sub.addGlow(24, 34, 19, f ? [92, 248, 220] : [56, 212, 244], 125);
      sub.fillEllipse(24, 35, 11, 20, f ? [92, 248, 220] : [52, 202, 238]);
      sub.fillEllipse(24, 35, 6, 13, [214, 255, 250]);
      // Stone pillars & arch crown
      sub.fillBevelRect(7, 16, 7, 40, [156, 164, 172]);
      sub.fillBevelRect(34, 16, 7, 40, [156, 164, 172]);
      sub.fillPolygon(
        [
          [6, 18],
          [14, 8],
          [34, 8],
          [42, 18],
          [34, 18],
          [24, 13],
          [14, 18],
        ],
        [176, 184, 190],
        true
      );
      // Keystone gold emblem & moss vines
      sub.fillCircle(24, 11, 3.2, [245, 196, 81]);
      sub.fillCircle(11, 17, 4, [58, 148, 72]);
      sub.fillCircle(37, 22, 3.5, [58, 148, 72]);
    } else {
      // Ornate curved wrought-iron botanical lamppost with hanging lantern
      sub.fillBevelRect(18, 50, 12, 6, [54, 48, 52]);
      sub.fillShadedRect(22, 14, 4, 37, [62, 56, 62]);
      sub.drawLine(24, 14, 34, 14, [72, 66, 72], 2.5);
      sub.drawLine(24, 21, 31, 14, [72, 66, 72], 1.5);
      // Hanging glass lantern cage + glowing flame
      sub.addGlow(33, 24, 13 + f * 2, [255, 204, 82], 150);
      sub.fillRect(29, 18, 8, 12, [255, 212, 98]);
      sub.fillCircle(33, 24, 3.5 + f * 0.5, [255, 252, 220]);
      sub.fillRect(28, 16, 10, 2, [58, 52, 58]);
      sub.fillRect(28, 30, 10, 2, [58, 52, 58]);
    }

    sheet.blitWithOutline(sub, ox, 0, [18, 22, 30, 235]);
  }
  return sheet.toPng();
}
