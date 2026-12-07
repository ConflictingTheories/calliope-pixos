/**
 * Verdant Sanctum — HD-2D Painterly Pixel-Art & Tileset Renderer
 *
 * Pure-Node (zero native deps) deterministic procedural pixel-art engine that
 * renders 64x64 painterly tiles, 48x64 multi-directional outlined HD-2D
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

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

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
export function clamp255(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function mixColor(c1, c2, t, alphaOverride = null) {
  return [
    clamp255(lerp(c1[0], c2[0], t)),
    clamp255(lerp(c1[1], c2[1], t)),
    clamp255(lerp(c1[2], c2[2], t)),
    alphaOverride !== null ? alphaOverride : clamp255(lerp(c1[3] ?? 255, c2[3] ?? 255, t)),
  ];
}

export function shadeColor(c, factor) {
  // Subtle hue-shifted shading: darker -> slightly cooler/violet, lighter -> slightly warmer
  const r = factor < 1 ? c[0] * factor * 0.96 : c[0] + (255 - c[0]) * (factor - 1) * 0.9;
  const g = factor < 1 ? c[1] * factor * 0.98 : c[1] + (255 - c[1]) * (factor - 1) * 0.88;
  const b =
    factor < 1 ? c[2] * Math.min(1, factor * 1.07) : c[2] + (255 - c[2]) * (factor - 1) * 0.78;
  return [clamp255(r), clamp255(g), clamp255(b), c[3] ?? 255];
}

export function hash2(x, y, seed = 17) {
  let n =
    Math.imul(Math.floor(x) + 131, 374761393) +
    Math.imul(Math.floor(y) + 97, 668265263) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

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
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = new Uint8Array(width * height * 4);
  }

  getPixel(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.width || iy >= this.height) return [0, 0, 0, 0];
    const i = (iy * this.width + ix) * 4;
    return [this.data[i], this.data[i + 1], this.data[i + 2], this.data[i + 3]];
  }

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

  plotCol(x, y, col) {
    this.plot(x, y, col[0], col[1], col[2], col[3] ?? 255);
  }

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

  fillBevelRect(x, y, w, h, baseCol) {
    this.fillShadedRect(x, y, w, h, baseCol);
    const hi = shadeColor(baseCol, 1.32);
    const lo = shadeColor(baseCol, 0.62);
    this.fillRect(x, y, w, 1, hi);
    this.fillRect(x, y, 1, h, hi);
    this.fillRect(x, y + h - 1, w, 1, lo);
    this.fillRect(x + w - 1, y, 1, h, lo);
  }

  fillCircle(cx, cy, radius, col) {
    const [r, g, b, a = 255] = col;
    const r2 = radius * radius;
    for (let yy = Math.floor(cy - radius); yy <= Math.ceil(cy + radius); yy++) {
      for (let xx = Math.floor(cx - radius); xx <= Math.ceil(cx + radius); xx++) {
        if ((xx - cx) ** 2 + (yy - cy) ** 2 <= r2) this.plot(xx, yy, r, g, b, a);
      }
    }
  }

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

  toPng() {
    return encodePng(this.width, this.height, this.data);
  }
}

// ---------------------------------------------------------------------------
// 1. Painterly 64x64 HD-2D Tileset Generator (1024x512 = 16x8 atlas)
// ---------------------------------------------------------------------------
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
// 2. Hand-Crafted HD-2D Pixel-Art Character & Monster Sprites (24x32 @ 2x = 48x64)
// ---------------------------------------------------------------------------
function blitPixelMatrix(canvas, ox, oy, rows, palette, opts = {}) {
  const { scale = 2, mirrorX = false, dy = 0 } = opts;
  const h = rows.length;
  for (let y = 0; y < h; y++) {
    const row = rows[y];
    const w = row.length;
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const col = palette[ch];
      if (!col) continue;
      const px = mirrorX ? w - 1 - x : x;
      canvas.fillRect(ox + px * scale, oy + (y + dy) * scale, scale, scale, col);
    }
  }
}

function buildCharPalette(spec) {
  const prim = spec.primary || [34, 128, 86];
  const sec = spec.secondary || [236, 228, 204];
  const cloak = spec.cloak || shadeColor(prim, 0.78);
  const trim = spec.trim || [245, 196, 81];
  const hair = spec.hair || [244, 206, 92];
  const skin = spec.skin || [246, 212, 186];
  const boot = spec.boot || [94, 58, 36];
  const eye = spec.eye || [34, 112, 92];
  return {
    k: spec.outline || [20, 22, 32, 255],
    h: hair,
    H: shadeColor(hair, 0.72),
    l: shadeColor(hair, 1.3),
    s: skin,
    S: shadeColor(skin, 0.8),
    w: [248, 250, 255, 255],
    W: [192, 214, 232, 255],
    e: eye,
    a: prim,
    A: shadeColor(prim, 0.68),
    b: shadeColor(prim, 1.28),
    m: sec,
    M: shadeColor(sec, 0.74),
    c: cloak,
    C: shadeColor(cloak, 0.68),
    g: trim,
    G: shadeColor(trim, 1.32),
    d: boot,
    D: shadeColor(boot, 0.65),
    r: [224, 62, 96, 255],
    R: [148, 28, 56, 255],
    t: [108, 242, 255, 255],
    T: [44, 162, 196, 255],
    v: [72, 166, 78, 255],
    V: [42, 108, 48, 255],
    p: [158, 72, 198, 255],
    P: [98, 38, 128, 255],
    y: [255, 224, 96, 255],
    o: [142, 92, 52, 255],
    O: [88, 54, 28, 255],
  };
}

// Each matrix is 24 chars wide x 30 rows tall (blitted at 2x = 48x60 inside 48x64 cell)
const SPRITE_MATRICES = {
  // 1. AURELIA — Suncrest Knight (golden hair, emerald circlet, ivory/emerald armor, Sunblade)
  aurelia: {
    S: [
      '........kkkkkk..........',
      '......kkllhhhlkk........',
      '.....klhhllllhhlk.......',
      '....khhgGggggGghhk......',
      '....khhlhhhhhhlhhk......',
      '....kHhhsssssshhHk......',
      '....kHhswessweshHk..kk..',
      '....kHhsesssseshHk.kWwk.',
      '....kHhsSssssSshHk.kWwk.',
      '.....kHhsssssshHk..kWwk.',
      '....kkCkkksskkkCkk.kWwk.',
      '...kGgGkmmaammkGgGkKWwk.',
      '...kgggkmmaammkgggkKWwk.',
      '..kcCkgkmmbbmmkgkCckWwk.',
      '..kcCkakmmmmmmkakCckWwk.',
      '..kcCkakGggggGkakCckWwk.',
      '..kcCkskmaaaamkskGggGgk.',
      '..kcCkkkaabaaakkCkkggk..',
      '..kCckkaaaabaaakkCkkok..',
      '..kCckkAaaabaaAkkCkkok..',
      '..kCckkggGggGggkkCk.kk..',
      '...kkk.kAAkkAAk.kkk.....',
      '.......kddkkddk.........',
      '.......kggkkggk.........',
      '.......kddkkddk.........',
      '.......kDdkkDdk.........',
      '......kDDdkkDDdk........',
      '......kkkk..kkkk........',
    ],
    E: [
      '........kkkkkk..........',
      '......kkllhhhlkk........',
      '.....kllhhllhhlk........',
      '....khhhggGgggghk.......',
      '....kHhhhllllhhhk.......',
      '....kHhhhhsssshhk.......',
      '....kHhhhssswesk........',
      '....kHhhhsssesek....kk..',
      '....kHhhhhsssssk...kWwk.',
      '.....kHhhhSsssk....kWwk.',
      '.....kkCkkksskk....kWwk.',
      '....kccCkGgGmmk....kWwk.',
      '...kccCCkgggmamk...kWwk.',
      '...kccCCkmmmaamk...kWwk.',
      '...kccCCkmmaaaak..kGggk.',
      '...kccCCkggGgggk..kskgk.',
      '...kccCCkaabaaak.kkskk..',
      '...kccCCkaaaabak..kOk...',
      '...kccCCkAaaabak..kk....',
      '...kCccCkggGgggk........',
      '....kkk.kAAkAAk.........',
      '........kddkddk.........',
      '........kggkggk.........',
      '.......kddkkddk.........',
      '.......kDdkkDdk.........',
      '......kDDdkkDDdk........',
      '......kkkk..kkkk........',
    ],
    N: [
      '........kkkkkk..........',
      '......kkllhhhlkk........',
      '.....klhhllllhhlk.......',
      '....khhllllllllhhk......',
      '....khhhhhllhhhhhk......',
      '....kHhhhhhhhhhhHk......',
      '....kHhhHhhhhHhhHk..kk..',
      '....kHhhHhhhhHhhHk.kWwk.',
      '....kHhhHhhhhHhhHk.kWwk.',
      '.....kHHhhhhhhHHk..kWwk.',
      '....kkggkkkkkkggkk.kWwk.',
      '...kGgGkcCccCckGgGkKWwk.',
      '...kgggkcccccckgggkKWwk.',
      '..kcCckcccccccckCckKWwk.',
      '..kcCckccCccCcckCckKWwk.',
      '..kcCckcccccccckCckGggk.',
      '..kcCckccCccCcckCck.ggk.',
      '..kcCckcccccccckCck.kok.',
      '..kCcckccCccCcckCck.kk..',
      '..kCcckggGggGggkCck.....',
      '...kkCkCCCCCCCCkCkk.....',
      '....kkk.kddkkddk.kk.....',
      '........kggkkggk........',
      '........kddkkddk........',
      '........kDdkkDdk........',
      '.......kDDdkkDDdk.......',
      '.......kkkk..kkkk.......',
    ],
  },

  // 2. BRAMBLE — Oak Warden (horned bronze leaf-helm, broad pauldrons, oak/gold kite shield, hammer)
  bramble: {
    S: [
      '..kk..............kk....',
      '..kvk....kkkk....kvk....',
      '...kvk.kkggggkk.kvk.....',
      '...kVvkGgmmmmgGkVvk.....',
      '....kVkmMmmmmMmkVk......',
      '.....kkGggggggGkk...kkk.',
      '.....kMksseesskMk..kWwwk',
      '.....kMkssSssskMk..kWwwk',
      '......kksssssskk...kWwwk',
      '...kkkCkkkkkkkkCkkk.kok.',
      '..kGgGgkmmmaammkGgGk.kok',
      '..kggggkmmmaammkgggk.kok',
      '.kkoooOkmmbmmbmkmmmk.kok',
      '.koGooOkGgggggGkmmmk.kok',
      '.koGooOkmmaaaamkskmk.kok',
      '.kGGGGgkmaaaaamkskk..kok',
      '.koGooOkaaaabaaakkC..kk.',
      '.koGooOkAaaabaaAkCck....',
      '..koGoOkggGggGggkCck....',
      '...kOOk.kAAkkAAk.kk.....',
      '....kk..kddkkddk........',
      '........kggkkggk........',
      '.......kdddkkdddk.......',
      '.......kDDdkkDDdk.......',
      '......kDDDdkkDDDdk......',
      '......kkkkk..kkkkk......',
    ],
    E: [
      '......kk..kk............',
      '.......kvkvk............',
      '......kkggggkk..........',
      '.....kGgmmmmgGk.........',
      '.....kmMmmmmMmk.........',
      '.....kGggggggGk....kkk..',
      '.....kMksswesk....kWwwk.',
      '.....kMkssSssk....kWwwk.',
      '......kkssssk.....kWwwk.',
      '....kkCkkkkkk......kok..',
      '...kccCkGgGmmk.....kok..',
      '..kccCCkgggmamk....kok..',
      '..kccCCkmmmaamk....kok..',
      '..kccCCkGggggGk...kskk..',
      '..kccCCkoooGooOk..kok...',
      '..kccCCkoGooooOk..kok...',
      '..kccCCkGGGGGGgk..kk....',
      '..kccCCkoGooooOk........',
      '...kccCkoooGooOk........',
      '....kkk.kOoooOk.........',
      '........kddkddk.........',
      '........kggkggk.........',
      '.......kddkkddk.........',
      '.......kDDkkDDk.........',
      '......kDDdkkDDdk........',
      '......kkkk..kkkk........',
    ],
    N: [
      '..kk..............kk....',
      '..kvk....kkkk....kvk....',
      '...kvk.kkggggkk.kvk.....',
      '...kVvkGgmmmmgGkVvk.....',
      '....kVkmMmmmmMmkVk......',
      '.....kkGggggggGkk...kkk.',
      '.....kMmMMMMMMmMk..kWwwk',
      '.....kMmMMMMMMmMk..kWwwk',
      '......kMMMMMMMMk...kWwwk',
      '...kkkCkkkkkkkkCkkk.kok.',
      '..kGgGkcCccccCckGgGk.kok',
      '..kggggkcccccccckgggk.kok',
      '.kkoooOkcCccccCckCCck.kok',
      '.koGooOkcccccccckCCck.kok',
      '.koGooOkcCccccCckCCck.kok',
      '.kGGGGgkcccccccckCCck.kok',
      '.koGooOkcCccccCckCCck.kk.',
      '.koGooOkggGggGggkCCck....',
      '..koGoOkCCCCCCCCkCCk.....',
      '...kOOk.kddkkddk.kk......',
      '....kk..kggkkggk.........',
      '.......kdddkkdddk........',
      '.......kDDdkkDDdk........',
      '......kDDDdkkDDDdk.......',
      '......kkkkk..kkkkk.......',
    ],
  },

  // 3. ELDER ROWAN — Sanctum Sage (silver hair & flowing beard, layered sage robes, amber orb staff)
  elder_rowan: {
    S: [
      '........kkkkkk......kk..',
      '......kkllllllkk...kGyk.',
      '.....klhhllllhhlk..kyyk.',
      '....khhllllllllhhk.kGyk.',
      '....kHhhsssssshhHk..kok.',
      '....kHhswessweshHk..kok.',
      '....kHhsesssseshHk..kok.',
      '....kHhsSssssSshHk..kok.',
      '.....kHklwwwwlkHk...kok.',
      '.....kCklwwwwlkCk...kok.',
      '....kggkllwwllkggk..kok.',
      '...kgaagkllllkgaagk.kok.',
      '..kcCaaakllllkaaaCckkok.',
      '..kcCaaakmllmkaaaCckskk.',
      '..kcCaaakGggGkaaaCckok..',
      '..kcCaaakaabaaakaCckok..',
      '..kcCaaakaaabaaakCckok..',
      '..kCcaaaAaaabaaAaaCkok..',
      '..kCcaaaAaaabaaAaaCkok..',
      '..kCcaaaAaaabaaAaaCkok..',
      '..kCcaaaAaaabaaAaaCkok..',
      '..kCcgggGggggGggggCkok..',
      '...kCaaaaaaaaaaaaCk.kok.',
      '....kkddkkkkkkddkk..kok.',
      '.....kDDdk..kDDdk...kk..',
      '.....kkkk....kkkk.......',
    ],
    E: [
      '........kkkkkk.....kk...',
      '......kkllllllkk..kGyk..',
      '.....klhhllllhhlk.kyyk..',
      '....kHhhhllllhhhk.kGyk..',
      '....kHhhhhsssshhk..kok..',
      '....kHhhhssswesk...kok..',
      '....kHhhhsssesek...kok..',
      '....kHhhhhllwwk....kok..',
      '.....kHhhhllwwk....kok..',
      '.....kkCkklllk.....kok..',
      '....kccCkggagk.....kok..',
      '...kccCCkaaagk.....kok..',
      '...kccCCkaaaak....kskk..',
      '...kccCCkGggGk.....kok..',
      '...kccCCkaabak.....kok..',
      '...kccCCkaaabk.....kok..',
      '...kccCCkAaabk.....kok..',
      '...kccCCkAaabk.....kok..',
      '...kccCCkAaabk.....kok..',
      '...kccCCkAaabk.....kok..',
      '...kCccCkggGgk.....kok..',
      '....kCcckaaaak.....kok..',
      '.....kkk.kddk......kok..',
      '.........kDDdk.....kk...',
      '.........kkkk...........',
    ],
    N: [
      '........kkkkkk......kk..',
      '......kkllllllkk...kGyk.',
      '.....klhhllllhhlk..kyyk.',
      '....khhllllllllhhk.kGyk.',
      '....kHhhhhhhhhhhHk..kok.',
      '....kHhhHhhhhHhhHk..kok.',
      '....kHhhHhhhhHhhHk..kok.',
      '.....kHHhhhhhhHHk...kok.',
      '....kkggkkkkkkggkk..kok.',
      '...kgaagkcCccCkgaagkkok.',
      '..kcCaaakcccccckaaaCkok.',
      '..kcCaaakcCccCckaaaCkok.',
      '..kcCaaakcccccckaaaCkok.',
      '..kcCaaakcCccCckaaaCkok.',
      '..kcCaaakcccccckaaaCkok.',
      '..kCcaaaCccccccCaaaCkok.',
      '..kCcaaaCccccccCaaaCkok.',
      '..kCcaaaCccccccCaaaCkok.',
      '..kCcaaaCccccccCaaaCkok.',
      '..kCcgggGggggGggggCkok..',
      '...kCaaaaaaaaaaaaCk.kok.',
      '....kkddkkkkkkddkk..kok.',
      '.....kDDdk..kDDdk...kk..',
      '.....kkkk....kkkk.......',
    ],
  },

  // 4. WISP KEEPER — Bioluminescent Grotto Spirit (starlight halo, glowing eyes, floating spirit tail)
  wisp_keeper: {
    S: [
      '......kkkkkkkkkk........',
      '.....kttttwwttttk.......',
      '......kkkkkkkkkk........',
      '........kkkkkk..........',
      '......kkTTttTTkk........',
      '.....kTTtTTTTtTTk.......',
      '....kTTtwwwwwwtTTk......',
      '....kTTtwywwywtTTk......',
      '....kTTtwywwywtTTk......',
      '....kTTtwwwwwwtTTk......',
      '.....kTTttttttTTk...kk..',
      '....kkTkkkkkkkkTkk.kwtk.',
      '...kTTtTTttttTTtTTkkttk.',
      '..kTTttTttwwttTttTTk.kk.',
      '..kTTtTTttwwttTTtTTk....',
      '...kTtTTttwwttTTtTk.....',
      '...kTTtTttwwttTtTTk.....',
      '...kTTttTttttTttTTk.....',
      '....kTTtTTttTTtTTk......',
      '....kTTtTTttTTtTTk......',
      '....kTTtkkTTkktTTk......',
      '.....kTk..kk..kTk.......',
      '.....kk........kk.......',
    ],
    E: [
      '......kkkkkkkkkk........',
      '.....kttttwwttttk.......',
      '......kkkkkkkkkk........',
      '........kkkkkk..........',
      '......kkTTttTTkk........',
      '.....kTTtTTTTtTTk.......',
      '....kTTttTTwwwtTk.......',
      '....kTTttTTwywtTk.......',
      '....kTTttTTwywtTk.......',
      '....kTTttTTwwwtTk.......',
      '.....kTTtttttTTk...kk...',
      '....kkTkkkkkkkTkk.kwtk..',
      '...kTTtTTttttTTtTk.kk...',
      '...kTTttTttwwtTTtk......',
      '...kTTtTTttwwtTTtk......',
      '...kTTttTttwwtTTtk......',
      '....kTTtTTtttTTtk.......',
      '....kTTttTTttTTk........',
      '.....kTTtTTtTTk.........',
      '.....kTTtkkkTTk.........',
      '......kTk...kTk.........',
      '......kk.....kk.........',
    ],
    N: [
      '......kkkkkkkkkk........',
      '.....kttttwwttttk.......',
      '......kkkkkkkkkk........',
      '........kkkkkk..........',
      '......kkTTttTTkk........',
      '.....kTTtTTTTtTTk.......',
      '....kTTtTTTTTTtTTk......',
      '....kTTtTttttTtTTk......',
      '....kTTtTTTTTTtTTk......',
      '....kTTtTTTTTTtTTk......',
      '.....kTTTTTTTTTTk...kk..',
      '....kkTkkkkkkkkTkk.kwtk.',
      '...kTTtTTttttTTtTTk.kk..',
      '..kTTttTTtTTtTTttTTk....',
      '..kTTtTTTttttTTTtTTk....',
      '...kTtTTtTTTTtTTtTk.....',
      '...kTTtTTTTTTTTtTTk.....',
      '...kTTttTTTTTTttTTk.....',
      '....kTTtTTttTTtTTk......',
      '....kTTtkkTTkktTTk......',
      '.....kTk..kk..kTk.......',
      '.....kk........kk.......',
    ],
  },

  // 5. THORNSTALKER — Predatory Blight Beast (crimson dorsal thorns, glowing eyes, vine claws)
  thornstalker: {
    S: [
      '.....kk....kk....kk.....',
      '....krk...krk...krk.....',
      '....kRk.kkRRrkk.kRk.....',
      '...kkRrkVvVVvVkrRkk.....',
      '...kVVvVkkkkkkVvVVk.....',
      '..kVVvVkrRrrRrkVvVVk....',
      '..kVvvVkrryyrRkvvvVk....',
      '..kVvvVkrrrrrrkvvvVk....',
      '..kVvvVkkRRrRkkvvvVk....',
      '.kkVvvvVVrrrrVVvvvVkk...',
      '.kVvVvvVrrRRrrVvvVvVk...',
      'kVvvVkVVrRRRRrVVkVvvVk..',
      'kVvvVkVVrRRRRrVVkVvvVk..',
      'krRvVkVVrrRRrrVVkVvRrk..',
      'krRrk.kVVVrrVVVk.krRrk..',
      '.kkk..kVVvVVvVVk..kkk...',
      '......kVVk..kVVk........',
      '.....kVVVk..kVVVk.......',
      '.....kRddk..kddRk.......',
      '.....kRddk..kddRk.......',
      '....krRddk..kddRrk......',
      '....kkkkk....kkkkk......',
    ],
    E: [
      '....kk....kk............',
      '...krk...krk............',
      '...kRk..kkRrk...........',
      '..kkRrkkVvVVkk..........',
      '..kVVvVVkkkkkk..........',
      '..kVvvVVkrRrrRk.........',
      '..kVvvVVkrRryyk.........',
      '..kVvvVVkrrrrRk.........',
      '..kVVvVVkkRRrkk.........',
      '...kVVvvVVrrVVkk........',
      '...kVVvvVrrRRvVVk.......',
      '...kVVvvVrrRRvVVk.......',
      '...kVVvVVrrRRvkVvk......',
      '....kVVVVrrrrvkRrk......',
      '....kVVvVVVVVkkRrk......',
      '.....kVVk.kVVk.kk.......',
      '....kVVVk.kVVVk.........',
      '....kRddk.kddRk.........',
      '....kRddk.kddRk.........',
      '...krRddk.kddRrk........',
      '...kkkkk..kkkkk.........',
    ],
    N: [
      '.....kk....kk....kk.....',
      '....krk...krk...krk.....',
      '....kRk.kkRRrkk.kRk.....',
      '...kkRrkVvVVvVkrRkk.....',
      '...kVVvVVvrrvVVvVVk.....',
      '..kVVvVVvrrrrvVVvVVk....',
      '..kVvvVVvrRRrvVVvvVk....',
      '..kVvvVVvrrrrvVVvvVk....',
      '..kVvvVVVVrrVVVVvvVk....',
      '.kkVvvvVVVrrVVVvvvVkk...',
      '.kVvVvvVVvrrvVVvvVvVk...',
      'kVvvVkVVVvrrvVVVkVvvVk..',
      'kVvvVkVVVVrrVVVVkVvvVk..',
      'krRvVkVVVVVVVVVVkVvRrk..',
      'krRrk.kVVvVVvVVk.krRrk..',
      '.kkk..kVVk..kVVk..kkk...',
      '.....kVVVk..kVVVk.......',
      '.....kRddk..kddRk.......',
      '.....kRddk..kddRk.......',
      '....krRddk..kddRrk......',
      '....kkkkk....kkkkk......',
    ],
  },

  // 6. GILDED GOLEM — Boss Construct (floating gold crown halo, cyan crystal core, heavy gauntlets)
  gilded_golem: {
    S: [
      '......kkkkkkkkkk........',
      '.....kGGyyyyyyGGk.......',
      '......kkkkkkkkkk........',
      '.......kkkkkkkk.........',
      '......kGGggggGGk........',
      '......kgGggggGgk........',
      '......kGttttttGk........',
      '......kggggggggk........',
      '..kkkkkGggggggGkkkkk....',
      '.kGGGggkGGggGGkggGGGk...',
      'kGGgggGkGgttgGkGgggGGk..',
      'kGggggGkgttttgkGggggGk..',
      'kGggggGkgtwwtgkGggggGk..',
      'kggGGggkgttttgkggGGggk..',
      'kkoooOkGGgttgGGkOoooOk..',
      'koGooOkGggggggGkOooGok..',
      'koGooOkGGggggGGkOooGok..',
      'kooooOk.kggggk.kOooooOk.',
      '.kkkkk..kGggGk..kkkkk...',
      '.......kGGkkGGk.........',
      '......kGggkkggGk........',
      '......kGggkkggGk........',
      '......koookkoook........',
      '.....kGooGkkGooGk.......',
      '.....kGGGGkkGGGGk.......',
      '.....kkkkk..kkkkk.......',
    ],
    E: [
      '......kkkkkkkkkk........',
      '.....kGGyyyyyyGGk.......',
      '......kkkkkkkkkk........',
      '.......kkkkkkkk.........',
      '......kGGggggGGk........',
      '......kgGggggGgk........',
      '......kGggttttGk........',
      '......kggggggggk........',
      '.....kkGggggggGkk.......',
      '....kGGgGGGggGGggk......',
      '....kGggGGGttGGggk......',
      '....kGggGGttttGggk......',
      '....kGggGGtwwtGggk......',
      '....kggGGGttttGggk......',
      '....kkoooOGttGGggk......',
      '....koGooOGggggGgk......',
      '....koGooOGgggGGk.......',
      '....kooooOkggggk........',
      '.....kkkkk.kGggk........',
      '..........kGGkGGk.......',
      '.........kGggkggGk......',
      '.........kGggkggGk......',
      '.........koookoook......',
      '........kGooGkGooGk.....',
      '........kGGGGkGGGGk.....',
      '........kkkkk.kkkkk.....',
    ],
    N: [
      '......kkkkkkkkkk........',
      '.....kGGyyyyyyGGk.......',
      '......kkkkkkkkkk........',
      '.......kkkkkkkk.........',
      '......kGGggggGGk........',
      '......kgGggggGgk........',
      '......kggGGGGggk........',
      '......kggggggggk........',
      '..kkkkkGggggggGkkkkk....',
      '.kGGGggkGGggGGkggGGGk...',
      'kGGgggGkGggggGkGgggGGk..',
      'kGggggGkggGGggkGggggGk..',
      'kGggggGkggGGggkGggggGk..',
      'kggGGggkGggggGkggGGggk..',
      'kkoooOkGGggggGGkOoooOk..',
      'koGooOkGggggggGkOooGok..',
      'koGooOkGGggggGGkOooGok..',
      'kooooOk.kggggk.kOooooOk.',
      '.kkkkk..kGggGk..kkkkk...',
      '.......kGGkkGGk.........',
      '......kGggkkggGk........',
      '......kGggkkggGk........',
      '......koookkoook........',
      '.....kGooGkkGooGk.......',
      '.....kGGGGkkGGGGk.......',
      '.....kkkkk..kkkkk.......',
    ],
  },

  // 7. BLIGHT MOTH — Iridescent Winged Moth (wide violet/rose wings, gold eyespots, antennae)
  blight_moth: {
    S: [
      '......kk........kk......',
      '.....krk........krk.....',
      '..kkkk.kk......kk.kkkk..',
      '.kppPPk..kkkkkk..kPPppk.',
      'kppPPPpk.kPPPPk.kpPPPppk',
      'kpPyyPPpkPyyyyPkPppyyPpk',
      'kpPykPPpkPyPpyPkPppkyPpk',
      'kpPyyPPpkPPPPPPkPppyyPpk',
      'kppPPPppkPppppPkppPPPppk',
      '.kppPPppkPppppPkppPPppk.',
      '..krrrrpkPPppPPkprrrrk..',
      '..krrRRpkPPppPPkpRRrrk..',
      '...krrRpk.kPPk.kpRrrk...',
      '....krrpk.kPPk.kprrk....',
      '.....kkk..kPPk..kkk.....',
      '..........kppk..........',
      '...........kk...........',
    ],
    E: [
      '........kk..kk..........',
      '.......krk..krk.........',
      '....kkkk.kkkk...........',
      '...kppPPkPPPPk..........',
      '..kppPPPpkPyyPk.........',
      '..kpPyyPPkPyyPk.........',
      '..kpPykPPkPPPPk.........',
      '..kpPyyPPkPpppPk........',
      '..kppPPPpkPpppPk........',
      '...kppPPpkPPppPk........',
      '....krrrrkPPppk.........',
      '....krrRRk.kPPk.........',
      '.....krrRk.kPPk.........',
      '......krrk.kppk.........',
      '.......kk...kk..........',
    ],
    N: [
      '......kk........kk......',
      '.....krk........krk.....',
      '..kkkk.kk......kk.kkkk..',
      '.kppPPk..kkkkkk..kPPppk.',
      'kppPPPpk.kPPPPk.kpPPPppk',
      'kpPyyPPpkPPppPPkPppyyPpk',
      'kpPykPPpkPPppPPkPppkyPpk',
      'kpPyyPPpkPPPPPPkPppyyPpk',
      'kppPPPppkPPppPPkppPPPppk',
      '.kppPPppkPppppPkppPPppk.',
      '..krrrrpkPPppPPkprrrrk..',
      '..krrRRpkPPppPPkpRRrrk..',
      '...krrRpk.kPPk.kpRrrk...',
      '....krrpk.kPPk.kprrk....',
      '.....kkk..kPPk..kkk.....',
      '..........kppk..........',
      '...........kk...........',
    ],
  },
};

// Apply crisp pixel-art walk/hover animation by adjusting stride/wing rows per frame
function animateMatrix(id, baseRows, dir, frame) {
  if (frame === 0) return baseRows;
  const rows = baseRows.slice();
  if (id === 'blight_moth' && (frame === 1 || frame === 3)) {
    // Wing-flap fold inward on odd frames
    return rows.map(r => {
      const mid = Math.floor(r.length / 2);
      const left = r.slice(0, mid);
      const right = r.slice(mid);
      return `.${left.slice(0, -1)}${right.slice(1)}.`;
    });
  }
  if (id === 'wisp_keeper') {
    return rows; // Hovers smoothly via dy
  }
  // Leg stride for grounded characters/monsters (bottom 4 rows, inner boot columns only)
  const n = rows.length;
  if (n >= 6 && (frame === 1 || frame === 3)) {
    const shiftLeft = frame === 1;
    const orig = baseRows.slice();
    for (let y = n - 4; y < n; y++) {
      const r = orig[y];
      if (dir === 'E' || dir === 'W') {
        rows[y] = shiftLeft ? r.slice(1) + '.' : '.' + r.slice(0, -1);
      } else {
        // Only lift left boot (cols 5..11) or right boot (cols 12..18), leaving cloak/shield intact
        const prev = orig[y - 1];
        if (shiftLeft) {
          rows[y] = r.slice(0, 5) + prev.slice(5, 12) + r.slice(12);
        } else {
          rows[y] = r.slice(0, 12) + prev.slice(12, 19) + r.slice(19);
        }
      }
    }
  }
  return rows;
}

export function generateCharacterSheet(id, spec) {
  const sheet = new ArtCanvas(192, 256); // 4 cols (48px) x 4 rows (64px)
  const dirs = ['S', 'W', 'E', 'N'];
  const palette = buildCharPalette(spec);
  const templates = SPRITE_MATRICES[id] || SPRITE_MATRICES.aurelia;

  for (let r = 0; r < dirs.length; r++) {
    const dir = dirs[r];
    const templateKey = dir === 'W' ? 'E' : dir;
    const mirrorX = dir === 'W';
    const baseRows = templates[templateKey] || templates.S;

    for (let c = 0; c < 4; c++) {
      const ox = c * 48;
      const oy = r * 64;
      // Soft ambient ground shadow directly on sheet
      sheet.fillEllipse(ox + 24, oy + 59, 13, 4.5, [10, 16, 22, 128]);
      sheet.fillEllipse(ox + 24, oy + 59, 8, 2.5, [8, 12, 18, 92]);

      const animRows = animateMatrix(id, baseRows, dir, c);
      const hoverOffset =
        id === 'wisp_keeper' || id === 'blight_moth'
          ? Math.round(Math.sin(c * Math.PI * 0.5) * 2) - 2
          : c === 1 || c === 3
            ? -1
            : 0;
      const topPad = Math.max(0, 30 - animRows.length);

      if (id === 'wisp_keeper') {
        sheet.addGlow(ox + 24, oy + 30 + hoverOffset * 2, 18, [72, 232, 255], 78);
      } else if (id === 'gilded_golem') {
        sheet.addGlow(ox + 24, oy + 32, 11, [76, 238, 255], 68);
      }

      blitPixelMatrix(sheet, ox, oy, animRows, palette, {
        scale: 2,
        mirrorX,
        dy: topPad + hoverOffset,
      });
    }
  }
  return sheet.toPng();
}

// ---------------------------------------------------------------------------
// 3. Expressive 96x96 Framed HD-2D Character Portraits
// ---------------------------------------------------------------------------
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
// 4. High-Detail HD-2D Prop Sprites (48x64, 2 animated frames)
// ---------------------------------------------------------------------------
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
