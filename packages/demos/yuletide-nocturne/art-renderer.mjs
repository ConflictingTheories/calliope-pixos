/**
 * Yuletide Nocturne — Cohesive JRPG Pixel-Art, Tileset & .pxa Overlay Renderer
 *
 * Aesthetic Lineage: Disgaea 2 × Sword of Mana × The Nightmare Before Christmas
 * Pure-Node (zero native deps) deterministic pixel-art engine producing:
 *   - 1024x512 winter tileset atlas (64x64 tiles with hue-shifted twilight shading)
 *   - 384x512 4x4 4-dir MANA_RIG character sprites & modular .pxa overlays (48x64 -> 2x 96x128)
 *   - 96x96 holly-and-gold gothic framed JRPG dialogue portraits
 *   - 96x64 2-frame animated 2.5HD interactive props (clues, sleigh, wardrobe mirror, candy cage)
 */
import zlib from 'node:zlib';

// ---------------------------------------------------------------------------
// Shared MANA_RIG Anchor Specification (100% compatible with .pxa rig_96x128_4dir)
// ---------------------------------------------------------------------------
export const YULE_RIG = Object.freeze({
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
  ink: [24, 16, 40, 255],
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
// Zero-Dependency PNG Encoder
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
// Color, Noise & Hue-Shifted Mana/Disgaea Ramp Utilities
// ---------------------------------------------------------------------------
function clamp255(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function shadeColor(c, factor) {
  // Hue-shifted shadows toward twilight violet, highlights toward starlight gold
  const r = factor < 1 ? c[0] * factor * 0.94 : c[0] + (255 - c[0]) * (factor - 1) * 0.92;
  const g = factor < 1 ? c[1] * factor * 0.93 : c[1] + (255 - c[1]) * (factor - 1) * 0.88;
  const b =
    factor < 1 ? c[2] * Math.min(1.08, factor * 1.12) : c[2] + (255 - c[2]) * (factor - 1) * 0.78;
  return [clamp255(r), clamp255(g), clamp255(b), c[3] ?? 255];
}

export function makeRamp(rgb) {
  const [r, g, b] = rgb;
  return {
    ink: [clamp255(r * 0.22 + 12), clamp255(g * 0.16 + 8), clamp255(b * 0.34 + 22), 255],
    shadow: [clamp255(r * 0.58), clamp255(g * 0.54), clamp255(b * 0.74 + 16), 255],
    mid: [clamp255(r), clamp255(g), clamp255(b), 255],
    light: [
      clamp255(r + (255 - r) * 0.38 + 8),
      clamp255(g + (255 - g) * 0.36 + 6),
      clamp255(b + (255 - b) * 0.24),
      255,
    ],
    spec: [
      clamp255(r + (255 - r) * 0.74 + 10),
      clamp255(g + (255 - g) * 0.72 + 8),
      clamp255(b + (255 - b) * 0.58),
      255,
    ],
  };
}

function hash2(x, y, seed = 29) {
  let n =
    Math.imul(Math.floor(x) + 131, 374761393) +
    Math.imul(Math.floor(y) + 97, 668265263) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x, y, seed = 29) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  return lerp(
    lerp(hash2(ix, iy, seed), hash2(ix + 1, iy, seed), ux),
    lerp(hash2(ix, iy + 1, seed), hash2(ix + 1, iy + 1, seed), ux),
    uy
  );
}

function fbm2(x, y, seed = 29, octaves = 3) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    val += valueNoise(x * freq, y * freq, seed + o * 37) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return val / norm;
}

// ---------------------------------------------------------------------------
// Crisp PixelGrid (for 48x64 logical sprites, props, portraits, tiles)
// ---------------------------------------------------------------------------
class PixelGrid {
  constructor(w = YULE_RIG.logicalW, h = YULE_RIG.logicalH) {
    this.w = w;
    this.h = h;
    this.data = Buffer.alloc(w * h * 4, 0);
  }

  px(x, y, col) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return;
    const a = col[3] ?? 255;
    if (a <= 0) return;
    const off = (iy * this.w + ix) * 4;
    if (a >= 255 || this.data[off + 3] === 0) {
      this.data[off] = clamp255(col[0]);
      this.data[off + 1] = clamp255(col[1]);
      this.data[off + 2] = clamp255(col[2]);
      this.data[off + 3] = clamp255(a);
      return;
    }
    const alpha = a / 255;
    const inv = 1 - alpha;
    this.data[off] = clamp255(this.data[off] * inv + col[0] * alpha);
    this.data[off + 1] = clamp255(this.data[off + 1] * inv + col[1] * alpha);
    this.data[off + 2] = clamp255(this.data[off + 2] * inv + col[2] * alpha);
    this.data[off + 3] = clamp255(Math.min(255, this.data[off + 3] + a * (1 - this.data[off + 3] / 255)));
  }

  rect(x, y, w, h, col) {
    const x0 = Math.round(x);
    const y0 = Math.round(y);
    for (let dy = 0; dy < Math.round(h); dy++) {
      for (let dx = 0; dx < Math.round(w); dx++) {
        this.px(x0 + dx, y0 + dy, col);
      }
    }
  }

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
        const litEdge = lightSide === 'left' ? dx <= Math.floor(rw * 0.25) : dx >= Math.floor(rw * 0.72);
        const shadeEdge = lightSide === 'left' ? dx >= rw - 2 : dx <= 1;
        if (topEdge && litEdge) col = ramp.spec;
        else if (topEdge || litEdge) col = ramp.light;
        else if (botEdge || shadeEdge) col = ramp.shadow;
        this.px(x0 + dx, y0 + dy, col);
      }
    }
  }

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

  line(x0, y0, x1, y1, col) {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      this.px(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, col);
    }
  }

  glow(cx, cy, radius, col, maxAlpha = 115) {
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

  applyOutline(outlineCol = YULE_RIG.ink, alphaThreshold = 185) {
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

  toPng() {
    return encodePng(this.w, this.h, this.data);
  }
}

function blitLogicalCell2x(sheetBuf, cellGrid, col, row) {
  const ox = col * YULE_RIG.cellW;
  const oy = row * YULE_RIG.cellH;
  const sw = YULE_RIG.sheetW;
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
            sheetBuf[di] = clamp255(sheetBuf[di] * inv + r * alpha);
            sheetBuf[di + 1] = clamp255(sheetBuf[di + 1] * inv + g * alpha);
            sheetBuf[di + 2] = clamp255(sheetBuf[di + 2] * inv + b * alpha);
            sheetBuf[di + 3] = clamp255(Math.min(255, sheetBuf[di + 3] + a * (1 - sheetBuf[di + 3] / 255)));
          }
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 1. Winter JRPG 1024x512 Tileset Atlas (64x64 Tiles)
// ---------------------------------------------------------------------------
export function generateYuletideTilesetAtlas() {
  const S = 64;
  const atlas = new PixelGrid(1024, 512);

  const paintTile = (col, row, fn) => {
    const ox = col * S;
    const oy = row * S;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        fn(x, y, ox + x, oy + y);
      }
    }
  };

  // [0,0] SNOW_DRIFT — moonlit twilight-violet shaded winter snow with frost sparkles
  paintTile(0, 0, (x, y, ax, ay) => {
    const drift = fbm2(x / 16, y / 14, 13, 3);
    const wave = Math.sin(x * 0.16 + drift * 3.4) * 0.5 + 0.5;
    const hi = drift > 0.62 ? 18 : 0;
    const sh = wave < 0.28 ? -20 : 0;
    atlas.px(ax, ay, [212 + hi + sh * 0.9, 224 + hi + sh * 0.7, 246 + hi * 0.4 + sh * 0.2]);
  });
  for (let i = 0; i < 16; i++) {
    const sx = Math.floor(hash2(i, 1, 77) * 58) + 3;
    const sy = Math.floor(hash2(i, 2, 77) * 58) + 3;
    atlas.px(sx, sy, [255, 255, 255]);
    if (i % 3 === 0) atlas.px(sx + 1, sy, [190, 232, 255]);
  }

  // [1,0] SNOW_HOLLY — crisp snow with crooked evergreen holly sprigs & crimson berries
  paintTile(1, 0, (x, y, ax, ay) => {
    const drift = fbm2(x / 16, y / 14, 21, 3);
    const sh = drift < 0.36 ? -16 : 6;
    atlas.px(ax, ay, [208 + sh, 222 + sh * 0.8, 244 + sh * 0.4]);
  });
  for (const [hx, hy] of [
    [15, 16],
    [46, 22],
    [22, 46],
    [48, 48],
  ]) {
    const bx = S + hx;
    atlas.ellipse(bx - 4, hy + 1, 5, 2.5, [24, 86, 62]);
    atlas.ellipse(bx + 4, hy + 1, 5, 2.5, [32, 112, 76]);
    atlas.ellipse(bx, hy - 3, 2.5, 4.5, [38, 128, 86]);
    atlas.ellipse(bx - 1, hy + 1, 2, 2, [224, 34, 68]);
    atlas.ellipse(bx + 2, hy + 2, 2, 2, [242, 54, 84]);
    atlas.px(bx - 1, hy, [255, 198, 208]);
  }

  // [2,0] CANDY_COBBLE — snow-dusted North Pole flagstones with twilight indigo mortar
  paintTile(2, 0, (x, y, ax, ay) => {
    const rowIdx = Math.floor(y / 16);
    const stagger = (rowIdx % 2) * 16;
    const lx = (x + stagger) % 32;
    const ly = y % 16;
    const tid = Math.floor((x + stagger) / 32);
    const mortar = lx < 2 || ly < 2;
    const tone = (hash2(tid, rowIdx, 41) - 0.5) * 22;
    const snowDust = fbm2(x / 9, y / 9, 43, 2);
    if (mortar) {
      atlas.px(ax, ay, snowDust > 0.58 ? [216, 232, 250] : [54, 52, 82]);
    } else {
      const bev = ly === 2 || lx === 2 ? 20 : ly === 15 || lx === 31 ? -22 : 0;
      const frost = snowDust > 0.72 ? 32 : 0;
      atlas.px(ax, ay, [142 + tone + bev + frost, 150 + tone + bev + frost, 182 + tone + bev + frost]);
    }
  });

  // [3,0] WORKSHOP_PARQUET — warm ruby-walnut toyshop floorboards with gold star inlay
  paintTile(3, 0, (x, y, ax, ay) => {
    const plank = Math.floor(y / 12);
    const seam = y % 12 === 0 || (x + (plank % 2) * 32) % 64 === 0;
    const grain = fbm2(x / 18, y / 3, 55, 2) * 18;
    const md = Math.abs(x - 31.5) + Math.abs(y - 31.5);
    const goldEdge = x === 2 || y === 2 || x === 61 || y === 61 || (md >= 15 && md <= 17);
    if (goldEdge) {
      atlas.px(ax, ay, [242, 196, 78]);
    } else if (md < 15) {
      const glow = 0.84 + (1 - md / 16) * 0.28;
      atlas.px(ax, ay, [168 * glow, 38 * glow, 56 * glow]);
    } else if (seam) {
      atlas.px(ax, ay, [64, 34, 24]);
    } else {
      const bev = y % 12 === 1 ? 12 : y % 12 === 11 ? -12 : 0;
      atlas.px(ax, ay, [146 + grain + bev, 86 + grain * 0.7 + bev, 52 + grain * 0.5 + bev]);
    }
  });

  // [4,0] TOY_GEAR_FLOOR — brass clockwork toymaker floor tile
  paintTile(4, 0, (x, y, ax, ay) => {
    const d = Math.hypot(x - 31.5, y - 31.5);
    const ang = Math.atan2(y - 31.5, x - 31.5);
    const tooth = Math.sin(ang * 8) > 0.25 ? 4 : 0;
    const rim = x < 3 || y < 3 || x > 60 || y > 60;
    if (rim) {
      atlas.px(ax, ay, [82, 54, 42]);
    } else if (d < 20 + tooth && d > 11) {
      const shine = 0.88 + Math.sin(ang * 2) * 0.16;
      atlas.px(ax, ay, [216 * shine, 168 * shine, 68 * shine]);
    } else if (d <= 6) {
      atlas.px(ax, ay, [246, 208, 96]);
    } else {
      atlas.px(ax, ay, [78, 52, 64]);
    }
  });

  // [5,0] FROST_CLIFF — Nightmare-Before-Christmas indigo crag with snow cornice & icicles
  paintTile(5, 0, (x, y, ax, ay) => {
    const rowBand = Math.floor(y / 12);
    const off = (rowBand % 2) * 14;
    const lx = (x + off) % 28;
    const ly = y % 12;
    const snowDepth = 15 + Math.sin(x * 0.24) * 4 + (hash2(x >> 2, 0, 81) > 0.68 ? 10 : 0);
    if (y < snowDepth) {
      const icicle = y > snowDepth - 5 && Math.sin(x * 0.9) > 0.5;
      atlas.px(ax, ay, icicle ? [156, 224, 255] : [224, 236, 252]);
    } else if (ly === 0 || lx === 0) {
      atlas.px(ax, ay, [34, 30, 58]);
    } else {
      const stone = (hash2(Math.floor((x + off) / 28), rowBand, 73) - 0.5) * 22;
      const bev = ly === 1 ? 14 : ly === 11 ? -14 : 0;
      atlas.px(ax, ay, [64 + stone + bev, 68 + stone + bev, 112 + stone + bev]);
    }
  });

  // [6,0] TIMBER_WALL — cozy Santa's Workshop red-timber cabin wall with holly garland
  paintTile(6, 0, (x, y, ax, ay) => {
    const frieze = y >= 5 && y <= 13;
    const log = Math.floor(y / 12);
    const ly = y % 12;
    const grain = fbm2(x / 10, y / 4, 89, 2) * 16;
    if (frieze) {
      const swag = Math.sin(x * 0.22) * 2.5 + 9;
      if (Math.abs(y - swag) < 3.2) {
        const berry = Math.floor(x) % 14 === 6 && Math.abs(y - swag) < 1.8;
        atlas.px(ax, ay, berry ? [236, 44, 72] : [36, 134, 76]);
      } else {
        atlas.px(ax, ay, [238, 192, 76]);
      }
    } else if (ly === 0) {
      atlas.px(ax, ay, [64, 24, 28]);
    } else {
      const bev = ly === 1 ? 16 : ly === 11 ? -18 : 0;
      atlas.px(ax, ay, [148 + grain + bev, 46 + grain * 0.5 + bev, 48 + grain * 0.5 + bev]);
    }
  });

  // [7,0] ICE_CAVERN_WALL — dramatic midnight-violet ice cavern wall with cyan crystals
  paintTile(7, 0, (x, y, ax, ay) => {
    const facet = fbm2(x / 9, y / 9, 97, 3);
    const vein = Math.abs(Math.sin(x * 0.14 + y * 0.12 + facet * 3.2));
    if (vein > 0.96) atlas.px(ax, ay, [118, 246, 255]);
    else if (vein > 0.91) atlas.px(ax, ay, [78, 146, 214]);
    else {
      const b = 0.62 + facet * 0.64;
      atlas.px(ax, ay, [36 * b, 34 * b, 78 * b]);
    }
  });
  for (const [cx, cy] of [
    [16, 24],
    [46, 42],
  ]) {
    atlas.glow(7 * S + cx, cy, 12, [108, 232, 255], 95);
    atlas.poly(
      [
        [7 * S + cx, cy - 9],
        [7 * S + cx + 4, cy + 2],
        [7 * S + cx, cy + 7],
        [7 * S + cx - 4, cy + 2],
      ],
      [148, 244, 255]
    );
  }

  // [8,0] ICE_CAVERN_FLOOR — frozen glacier slate flagstones
  paintTile(8, 0, (x, y, ax, ay) => {
    const lx = x % 32;
    const ly = y % 32;
    const n = fbm2(x / 10, y / 10, 107, 2);
    if (lx < 2 || ly < 2) {
      atlas.px(ax, ay, [26, 36, 68]);
    } else {
      const sheen = lx === 2 || ly === 2 ? 22 : 0;
      atlas.px(ax, ay, [54 + n * 24 + sheen, 82 + n * 34 + sheen, 134 + n * 40 + sheen]);
    }
  });

  // [9,0] WOOD_BRIDGE — snow-dusted timber bridge with dark iron rails
  paintTile(9, 0, (x, y, ax, ay) => {
    const rail = x < 6 || x > 57;
    const seam = y % 12 === 0;
    const grain = fbm2(x / 14, y / 3, 113, 2) * 20;
    if (rail) {
      atlas.px(ax, ay, x < 3 || x > 60 ? [220, 236, 252] : [64, 54, 78]);
    } else if (seam) {
      atlas.px(ax, ay, [46, 32, 34]);
    } else {
      const snowEdge = x < 11 || x > 52 ? 42 : 0;
      atlas.px(ax, ay, [132 + grain + snowEdge, 88 + grain * 0.7 + snowEdge, 62 + snowEdge * 1.1]);
    }
  });

  // [10..13, 0] STAIR_N/S/E/W — frost-rimmed stone steps
  const paintStair = (col, axis, dir) => {
    paintTile(col, 0, (x, y, ax, ay) => {
      const c = axis === 'y' ? (dir > 0 ? y : 63 - y) : dir > 0 ? x : 63 - x;
      const tread = c % 16;
      const stepIdx = Math.floor(c / 16);
      const shade = tread < 3 ? -36 : tread === 3 ? 28 : tread > 13 ? -12 : (3 - stepIdx) * 5;
      atlas.px(ax, ay, [164 + shade, 174 + shade, 206 + shade]);
    });
  };
  paintStair(10, 'y', -1);
  paintStair(11, 'y', 1);
  paintStair(12, 'x', 1);
  paintStair(13, 'x', -1);

  // [14,0] SLEIGH_PAD — enchanted crimson-and-gold Starlight Sleigh launch pad
  paintTile(14, 0, (x, y, ax, ay) => {
    const d = Math.hypot(x - 31.5, y - 31.5);
    const ang = Math.atan2(y - 31.5, x - 31.5);
    const star = Math.abs(Math.sin(ang * 4)) > 0.88 && d < 24;
    const border = x < 4 || y < 4 || x > 59 || y > 59;
    if (border) atlas.px(ax, ay, [242, 196, 76]);
    else if (star || (d > 21 && d < 24) || d < 7) atlas.px(ax, ay, [255, 232, 128]);
    else atlas.px(ax, ay, [158, 28, 52]);
  });

  // [15,0] FESTIVE_RUG — plush crimson-and-emerald workshop rug with gold filigree
  paintTile(15, 0, (x, y, ax, ay) => {
    const border = x < 5 || y < 5 || x > 58 || y > 58;
    const inner = x === 6 || y === 6 || x === 57 || y === 57;
    if (border) atlas.px(ax, ay, [26, 108, 68]);
    else if (inner) atlas.px(ax, ay, [246, 204, 82]);
    else {
      const diamond = (Math.abs((x % 16) - 8) + Math.abs((y % 16) - 8)) < 3;
      atlas.px(ax, ay, diamond ? [212, 68, 86] : [164, 28, 48]);
    }
  });

  // [1..4, 1] AURORA_WATER_1..4 — frozen starlight pond reflecting emerald-violet aurora
  for (let f = 0; f < 4; f++) {
    paintTile(1 + f, 1, (x, y, ax, ay) => {
      const wave = Math.sin((x + f * 16) * 0.16 + Math.cos((y + f * 8) * 0.14) * 2.1) * 0.5 + 0.5;
      const aurora = Math.sin((x + y + f * 14) * 0.1) * 0.5 + 0.5;
      const gl = wave > 0.86 ? 52 : 0;
      atlas.px(ax, ay, [
        26 + aurora * 54 + gl,
        92 + (1 - aurora) * 96 + wave * 28 + gl,
        148 + aurora * 76 + gl,
      ]);
    });
  }

  // [5..8, 1] HEARTH_FIRE_1..4 — cozy Santa's Workshop animated fireplace embers
  for (let f = 0; f < 4; f++) {
    const ox = (5 + f) * S;
    paintTile(5 + f, 1, (x, y, ax, ay) => {
      const rim = x < 6 || y < 6 || x > 57 || y > 57;
      atlas.px(ax, ay, rim ? [96, 62, 54] : [48, 28, 26]);
    });
    const sway = (f % 2 === 0 ? -2 : 2);
    atlas.glow(ox + 32, S + 32, 24, [255, 134, 42], 150);
    atlas.ellipse(ox + 32 + sway, S + 32, 15, 13, [238, 72, 32]);
    atlas.ellipse(ox + 32 - sway * 0.5, S + 31, 10, 9, [255, 174, 52]);
    atlas.ellipse(ox + 32, S + 32, 5, 5, [255, 248, 186]);
  }

  // [9..12, 1] CANDY_LANTERN_1..4 — peppermint-striped gothic streetlamp pedestal
  for (let f = 0; f < 4; f++) {
    const ox = (9 + f) * S;
    const pulse = 1 + Math.sin(f * Math.PI * 0.5) * 0.14;
    paintTile(9 + f, 1, (x, y, ax, ay) => {
      const stripe = Math.floor((x + y) / 8) % 2 === 0;
      const rim = x > 14 && x < 50 && y > 14 && y < 50;
      if (rim) atlas.px(ax, ay, stripe ? [226, 46, 72] : [248, 244, 248]);
      else atlas.px(ax, ay, [168, 182, 214]);
    });
    atlas.rect(ox + 19, S + 19, 26, 26, [36, 28, 52]);
    atlas.glow(ox + 32, S + 32, 22 * pulse, [255, 206, 82], 145);
    atlas.ellipse(ox + 32, S + 32, 9 * pulse, 9 * pulse, [255, 214, 96]);
    atlas.ellipse(ox + 32, S + 32, 4.5, 4.5, [255, 252, 224]);
  }

  // [13..15, 1] + [0, 2] ICE_CRYSTAL_1..4 — Sasquatch Lair glowing violet-cyan crystal beacon
  for (let f = 0; f < 4; f++) {
    const col = f < 3 ? 13 + f : 0;
    const row = f < 3 ? 1 : 2;
    const ox = col * S;
    const oy = row * S;
    const pulse = Math.sin(f * Math.PI * 0.5);
    paintTile(col, row, (x, y, ax, ay) => {
      const d = Math.hypot(x - 31.5, y - 31.5);
      const ring = Math.abs(d - (17 + pulse * 3)) < 2.2 || d < 8;
      if (d > 28) atlas.px(ax, ay, [42, 46, 86]);
      else if (ring) atlas.px(ax, ay, [146, 248, 255]);
      else atlas.px(ax, ay, [78 + pulse * 18, 66 + pulse * 16, 168 + pulse * 26]);
    });
    atlas.glow(ox + 32, oy + 32, 20, [118, 232, 255], 100);
  }

  return atlas.toPng();
}

// ---------------------------------------------------------------------------
// 2. Expressive Disgaea × Mana Humanoid Base & Modular .pxa Overlays (48x64 -> 96x128)
// ---------------------------------------------------------------------------
function drawAnimeEyes(g, cx, headY, isSide, irisRgb) {
  const iris = makeRamp(irisRgb);
  const ink = YULE_RIG.ink;
  if (isSide) {
    const ex = cx + 4;
    const ey = headY + 1;
    g.rect(ex - 1, ey - 2, 4, 1, ink);
    g.rect(ex, ey - 1, 2, 3, [246, 250, 255, 255]);
    g.rect(ex + 1, ey - 1, 2, 3, iris.mid);
    g.px(ex + 1, ey - 1, iris.ink);
    g.px(ex + 2, ey + 1, iris.spec);
    g.px(ex + 1, ey, [255, 255, 255, 255]);
  } else {
    for (const side of [-1, 1]) {
      const ex = cx + (side === -1 ? -4 : 2);
      const ey = headY + 1;
      g.rect(ex, ey - 2, 3, 1, ink);
      g.rect(ex, ey - 1, 3, 3, [246, 250, 255, 255]);
      const ix = side === -1 ? ex + 1 : ex;
      g.rect(ix, ey - 1, 2, 3, iris.mid);
      g.rect(ix, ey - 1, 2, 1, iris.shadow);
      g.px(ix, ey + 1, iris.light);
      g.px(ix, ey - 1, [255, 255, 255, 255]);
      g.px(ix + 1, ey + 1, iris.spec);
    }
  }
}

function drawBaseHumanoidCell(g, spec, dir, frame) {
  const { cx } = YULE_RIG;
  const pose = YULE_RIG.getPose(frame);
  const { stride, footY, headY, torsoTopY, torsoBotY, leftLift, rightLift } = pose;
  const isSide = dir === 'E';
  const isBack = dir === 'N';

  const skin = makeRamp(spec.skin || [248, 214, 188]);
  const linen = makeRamp(spec.secondary || [228, 224, 236]);
  const pants = makeRamp(spec.pants || [62, 56, 94]);
  const boot = makeRamp(spec.boot || [88, 50, 44]);
  const belt = makeRamp(spec.trim || [242, 196, 78]);
  const underHair = makeRamp(spec.underHair || [102, 74, 96]);

  if (isSide) {
    const bx = cx - 2 - stride * 3;
    g.shadedRect(bx - 2, footY - 12 + rightLift, 5, 7, pants, 'right');
    g.shadedRect(bx - 2, footY - 6 + rightLift, 6, 6, boot, 'right');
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

  const tw = isSide ? 5 : 7;
  g.shadedRect(cx - tw, torsoTopY, tw * 2, torsoBotY - torsoTopY + 3, linen);
  g.shadedRect(cx - tw, torsoBotY - 2, tw * 2, 2, belt);

  const armY = torsoTopY + 2;
  if (isSide) {
    const ax = cx + 1 + stride * 2;
    g.shadedRect(ax - 2, armY, 4, 8, linen);
    g.shadedRect(ax - 1, armY + 7, 3, 3, skin);
  } else {
    g.shadedRect(cx - tw - 3, armY + stride, 3, 8, linen);
    g.shadedRect(cx - tw - 3, armY + 7 + stride, 3, 3, skin);
    g.shadedRect(cx + tw, armY - stride, 3, 8, linen);
    g.shadedRect(cx + tw, armY + 7 - stride, 3, 3, skin);
  }

  g.shadedRect(cx - 2, torsoTopY - 2, 4, 3, skin);
  const faceX = cx + (isSide ? 1 : 0);
  g.shadedEllipse(faceX, headY, isSide ? 7 : 8, 8, skin);

  if (isBack) {
    g.shadedEllipse(cx, headY - 1, 8, 8, underHair);
  } else {
    g.shadedEllipse(faceX, headY - 6, isSide ? 6 : 7, 3, underHair);
    if (isSide) {
      g.px(faceX + 4, headY + 3, [242, 152, 162, 165]);
      g.px(faceX + 5, headY + 5, [178, 102, 110, 255]);
    } else {
      g.px(faceX - 5, headY + 3, [242, 152, 162, 160]);
      g.px(faceX + 4, headY + 3, [242, 152, 162, 160]);
      g.rect(faceX - 1, headY + 5, 2, 1, [178, 102, 110, 255]);
    }
    drawAnimeEyes(g, faceX, headY, isSide, spec.eye || [246, 196, 68]);
  }
  g.applyOutline(spec.outline || YULE_RIG.ink);
}

function drawYuletideOverlayCell(g, slot, style, palette, dir, frame) {
  const { cx } = YULE_RIG;
  const pose = YULE_RIG.getPose(frame);
  const { stride, sway, footY, headY, torsoTopY, torsoBotY } = pose;
  const isSide = dir === 'E';
  const isBack = dir === 'N';
  const faceX = cx + (isSide ? 1 : 0);

  const main = makeRamp(palette.main || [34, 156, 86]);
  const accent = makeRamp(palette.accent || [226, 44, 68]);
  const gold = makeRamp([248, 206, 78]);
  const ermine = makeRamp([246, 246, 252]);
  const ink = palette.outline || YULE_RIG.ink;

  if (slot === 'outfit') {
    const tw = isSide ? 6 : 8;
    if (style === 'elf') {
      // Disgaea × Mana Festive Elf Tunic: emerald velvet, jagged jester-point crimson collar, gold bells, candy-striped sleeves
      const skirtBot = footY - 10;
      g.shadedPoly(
        [
          [cx - tw + 1, torsoBotY - 2],
          [cx + tw - 1, torsoBotY - 2],
          [cx + tw + 3 + sway, skirtBot],
          [cx + 3 + sway, skirtBot - 3],
          [cx + sway, skirtBot + 1],
          [cx - 3 + sway, skirtBot - 3],
          [cx - tw - 3 + sway, skirtBot],
        ],
        main
      );
      g.shadedRect(cx - tw, torsoTopY, tw * 2, torsoBotY - torsoTopY + 1, main);
      // Jagged Disgaea-style crimson holiday collar with tiny gold bells
      g.shadedPoly(
        [
          [cx - tw - 1, torsoTopY],
          [cx + tw + 1, torsoTopY],
          [cx + tw, torsoTopY + 5],
          [cx + 3, torsoTopY + 3],
          [cx, torsoTopY + 6],
          [cx - 3, torsoTopY + 3],
          [cx - tw, torsoTopY + 5],
        ],
        accent
      );
      g.px(cx, torsoTopY + 6, gold.spec);
      if (!isSide) {
        g.px(cx - tw + 1, torsoTopY + 5, gold.spec);
        g.px(cx + tw - 1, torsoTopY + 5, gold.spec);
      }
      // Gold-buckled elf belt
      g.shadedRect(cx - tw, torsoBotY - 3, tw * 2, 3, makeRamp([56, 36, 48]));
      if (!isBack) {
        g.rect(cx - 2, torsoBotY - 3, 4, 3, gold.light);
        g.px(cx, torsoBotY - 2, gold.spec);
      }
      // Peppermint-striped cuffs on sleeves
      if (isSide) {
        g.shadedRect(cx - 1 + stride * 2, torsoTopY + 3, 4, 6, main);
        g.rect(cx - 1 + stride * 2, torsoTopY + 7, 4, 2, ermine.light);
        g.px(cx + stride * 2, torsoTopY + 7, accent.mid);
      } else {
        g.shadedRect(cx - tw - 3, torsoTopY + 3 + stride, 3, 6, main);
        g.rect(cx - tw - 3, torsoTopY + 7 + stride, 3, 2, ermine.light);
        g.px(cx - tw - 2, torsoTopY + 7 + stride, accent.mid);
        g.shadedRect(cx + tw, torsoTopY + 3 - stride, 3, 6, main);
        g.rect(cx + tw, torsoTopY + 7 - stride, 3, 2, ermine.light);
        g.px(cx + tw + 1, torsoTopY + 7 - stride, accent.mid);
      }
      g.applyOutline(ink);
      return;
    }

    if (style === 'santa') {
      // Grand Father Christmas plush crimson coat with white ermine trim & brass belt
      const skirtBot = footY - 7;
      g.shadedPoly(
        [
          [cx - tw - 1, torsoBotY - 2],
          [cx + tw + 1, torsoBotY - 2],
          [cx + tw + 3 + sway, skirtBot],
          [cx - tw - 3 + sway, skirtBot],
        ],
        main
      );
      g.shadedRect(cx - tw - 1, torsoTopY, (tw + 1) * 2, torsoBotY - torsoTopY + 1, main);
      // Ermine fur hem & center trim
      g.shadedRect(cx - tw - 3 + sway, skirtBot - 3, (tw + 3) * 2, 3, ermine);
      if (!isBack) g.shadedRect(cx - 2, torsoTopY, 4, skirtBot - torsoTopY, ermine);
      // Wide black leather belt + gleaming gold buckle
      g.shadedRect(cx - tw - 1, torsoBotY - 3, (tw + 1) * 2, 3, makeRamp([42, 32, 46]));
      if (!isBack) {
        g.rect(cx - 3, torsoBotY - 4, 6, 4, gold.light);
        g.rect(cx - 1, torsoBotY - 3, 2, 2, makeRamp([42, 32, 46]).mid);
      }
      // Plush sleeves with fur cuffs
      if (isSide) {
        g.shadedRect(cx - 1 + stride * 2, torsoTopY + 3, 5, 6, main);
        g.rect(cx - 1 + stride * 2, torsoTopY + 8, 5, 2, ermine.spec);
      } else {
        g.shadedRect(cx - tw - 4, torsoTopY + 3 + stride, 4, 6, main);
        g.rect(cx - tw - 4, torsoTopY + 8 + stride, 4, 2, ermine.spec);
        g.shadedRect(cx + tw, torsoTopY + 3 - stride, 4, 6, main);
        g.rect(cx + tw, torsoTopY + 8 - stride, 4, 2, ermine.spec);
      }
      g.applyOutline(ink);
      return;
    }

    // Default winter courier / nutcracker coat
    const skirtBot = footY - 10;
    g.shadedPoly(
      [
        [cx - tw + 1, torsoBotY - 2],
        [cx + tw - 1, torsoBotY - 2],
        [cx + tw + 2 + sway, skirtBot],
        [cx - tw - 2 + sway, skirtBot],
      ],
      main
    );
    g.shadedRect(cx - tw, torsoTopY, tw * 2, torsoBotY - torsoTopY + 1, main);
    g.shadedRect(cx - tw - 1, torsoTopY, (tw + 1) * 2, 3, accent);
    g.shadedRect(cx - tw, torsoBotY - 3, tw * 2, 3, gold);
    if (isSide) {
      g.shadedRect(cx - 1 + stride * 2, torsoTopY + 3, 4, 6, main);
    } else {
      g.shadedRect(cx - tw - 3, torsoTopY + 3 + stride, 3, 6, main);
      g.shadedRect(cx + tw, torsoTopY + 3 - stride, 3, 6, main);
    }
    g.applyOutline(ink);
    return;
  }

  if (slot === 'hat') {
    if (style === 'elf') {
      // Jaunty curved Disgaea/Nightmare-Before-Christmas pointed Elf Cap with fur brim, elf ears & gold jingle bell!
      const tipX = isSide ? faceX - 11 + sway : faceX + 11 + sway;
      const tipY = headY - 12 + (frame % 2 === 1 ? -1 : 0);
      g.shadedPoly(
        [
          [faceX - 9, headY - 6],
          [faceX + 9, headY - 6],
          [faceX + 6, headY - 14],
          [tipX, tipY],
          [faceX - 3, headY - 14],
        ],
        main
      );
      // Crimson diagonal stripe across elf cap
      g.line(faceX - 4, headY - 10, faceX + 5, headY - 8, accent.mid);
      // Fluffy white fur cuff brim
      g.shadedRect(faceX - 9, headY - 7, 18, 3, ermine);
      // Cute pointed elf ears peeking beneath the fur brim
      if (!isSide) {
        g.poly(
          [
            [faceX - 8, headY - 1],
            [faceX - 13, headY - 3],
            [faceX - 8, headY + 2],
          ],
          [246, 212, 186, 255]
        );
        g.poly(
          [
            [faceX + 8, headY - 1],
            [faceX + 13, headY - 3],
            [faceX + 8, headY + 2],
          ],
          [246, 212, 186, 255]
        );
      }
      // Gleaming golden jingle bell at the curved hat tip
      g.shadedEllipse(tipX, tipY + 1, 2.5, 2.5, gold);
      g.px(tipX - 1, tipY, [255, 255, 255, 255]);
      g.applyOutline(ink);
      return;
    }

    if (style === 'santa') {
      const tipX = isSide ? faceX - 10 + sway : faceX + 10 + sway;
      g.shadedPoly(
        [
          [faceX - 9, headY - 6],
          [faceX + 9, headY - 6],
          [faceX + 5, headY - 15],
          [tipX, headY - 10],
          [faceX - 4, headY - 14],
        ],
        main
      );
      g.shadedRect(faceX - 10, headY - 7, 20, 3, ermine);
      g.shadedEllipse(tipX, headY - 9, 3, 3, ermine);
      g.applyOutline(ink);
      return;
    }

    // Starlight winter beanie / shako
    g.shadedEllipse(faceX, headY - 8, 9, 5, main);
    g.shadedRect(faceX - 9, headY - 7, 18, 3, accent);
    g.shadedEllipse(faceX + sway, headY - 14, 3, 3, ermine);
    g.applyOutline(ink);
    return;
  }

  if (slot === 'hair') {
    if (isBack) {
      g.shadedEllipse(cx, headY - 1, 9, 8.5, main);
      g.shadedPoly(
        [
          [cx - 9, headY],
          [cx + 9, headY],
          [cx + 9 + sway, headY + 11],
          [cx + sway, headY + 12],
          [cx - 9 + sway, headY + 11],
        ],
        main
      );
      g.rect(cx - 5, headY - 5, 10, 1, main.spec);
      g.applyOutline(ink);
      return;
    }
    g.shadedEllipse(faceX, headY - 7, isSide ? 8 : 9, 4.2, main);
    g.rect(faceX - 4, headY - 8, 7, 1, main.spec);
    g.shadedPoly(
      [
        [faceX - 8, headY - 7],
        [faceX + 8, headY - 7],
        [faceX + 7, headY - 3],
        [faceX + 3, headY - 4],
        [faceX, headY - 2],
        [faceX - 3, headY - 4],
        [faceX - 8, headY - 3],
      ],
      main
    );
    g.shadedRect(faceX - 9, headY - 4, 3, 10, main);
    if (!isSide) g.shadedRect(faceX + 6, headY - 4, 3, 10, main);
    g.applyOutline(ink);
    return;
  }

  if (slot === 'eyes') {
    if (!isBack) drawAnimeEyes(g, faceX, headY, isSide, palette.main || [248, 206, 78]);
    return;
  }

  if (slot === 'back') {
    if (isSide) {
      g.shadedPoly(
        [
          [cx - 3, torsoTopY],
          [cx - 12 + sway, footY - 8],
          [cx - 16 + sway, footY - 5],
          [cx - 5 + sway, footY - 6],
          [cx, torsoTopY + 8],
        ],
        main
      );
      g.line(cx - 15 + sway, footY - 6, cx - 5 + sway, footY - 7, ermine.spec);
    } else {
      g.shadedPoly(
        [
          [cx - 9, torsoTopY],
          [cx + 9, torsoTopY],
          [cx + 14 + sway, footY - 6],
          [cx - 14 + sway, footY - 6],
        ],
        main
      );
      g.rect(cx - 13 + sway, footY - 8, 26, 2, ermine.light);
    }
    g.applyOutline(ink);
    return;
  }

  if (slot === 'weapon') {
    const handX = isSide ? cx + 7 + stride * 2 : cx + 11;
    const handY = torsoTopY + 7 - stride + (frame % 2 === 1 ? -1 : 0);
    if (style === 'christmas_wish') {
      // The First Gift of Christmas — radiant floating Golden Starlight Bell/Crystal Charm!
      g.glow(handX, handY - 3, 9, [255, 224, 96], 150);
      g.glow(handX, handY - 3, 5, [118, 255, 214], 90);
      // 8-point crystalline Christmas Star
      g.shadedPoly(
        [
          [handX, handY - 10],
          [handX + 2, handY - 5],
          [handX + 7, handY - 3],
          [handX + 2, handY - 1],
          [handX, handY + 4],
          [handX - 2, handY - 1],
          [handX - 7, handY - 3],
          [handX - 2, handY - 5],
        ],
        gold
      );
      g.px(handX, handY - 3, [255, 255, 255, 255]);
      g.px(handX - 4, handY - 8, [186, 255, 232, 230]);
      g.px(handX + 5, handY + 2, [255, 238, 168, 230]);
      g.applyOutline([68, 42, 18, 235]);
      return;
    }

    // Default Festive Candy-Star Staff
    g.rect(handX - 1, handY - 14, 2, 22, main.mid);
    g.glow(handX, handY - 16, 6, [255, 218, 86], 130);
    g.shadedEllipse(handX, handY - 16, 3.5, 3.5, gold);
    g.px(handX, handY - 17, [255, 255, 255, 255]);
    g.applyOutline(ink);
    return;
  }

  if (slot === 'aura') {
    const phase = frame * (Math.PI * 0.5);
    const baseCol = palette.main || [255, 212, 78];
    const hiCol = palette.accent || [118, 255, 214];
    g.glow(cx, footY - 1, 14, baseCol, 85);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + phase * 0.25;
      const rx = cx + Math.cos(a) * 14;
      const ry = footY - 1 + Math.sin(a) * 4;
      g.px(rx, ry, i % 2 === 0 ? [...hiCol, 225] : [...baseCol, 195]);
    }
    const motes = [
      [cx - 14, torsoBotY - ((frame * 4) % 18)],
      [cx + 13, torsoTopY + 6 - (((frame + 2) * 4) % 18)],
      [cx - 10, headY + 4 - (((frame + 1) * 3) % 14)],
      [cx + 12, headY + 8 - (((frame + 3) * 3) % 14)],
    ];
    for (const [mx, my] of motes) {
      g.glow(mx, my, 3, baseCol, 120);
      g.px(mx, my, [255, 255, 255, 255]);
      g.px(mx - 1, my, [...hiCol, 195]);
      g.px(mx + 1, my, [...hiCol, 195]);
      g.px(mx, my - 1, [...baseCol, 195]);
      g.px(mx, my + 1, [...baseCol, 195]);
    }
  }
}

// ---------------------------------------------------------------------------
// 3. Bespoke Boss Sprite: Bramblefrost Sasquatch (Nightmare Before Christmas × Disgaea 2)
// ---------------------------------------------------------------------------
function drawSasquatchCell(g, dir, frame) {
  const { cx } = YULE_RIG;
  const pose = YULE_RIG.getPose(frame);
  const { stride, sway, footY } = pose;
  const isSide = dir === 'E';
  const isBack = dir === 'N';

  const fur = makeRamp([148, 162, 206]);
  const deepFur = makeRamp([76, 82, 134]);
  const horn = makeRamp([118, 226, 255]);
  const scarfRed = makeRamp([216, 44, 72]);
  const scarfGold = makeRamp([246, 204, 82]);
  const ink = [20, 14, 38, 255];

  // Huge stomping frosted feet
  const lLift = frame === 1 ? -3 : 0;
  const rLift = frame === 3 ? -3 : 0;
  g.shadedEllipse(cx - 8, footY - 4 + lLift, 6, 5, deepFur);
  g.shadedEllipse(cx + 8, footY - 4 + rLift, 6, 5, deepFur);
  // Claws
  for (const fx of [cx - 11, cx - 8, cx - 5, cx + 5, cx + 8, cx + 11]) {
    g.px(fx, footY, horn.spec);
  }

  // Towering shaggy hunched torso (Nightmare-Before-Christmas silhouette)
  const bw = isSide ? 11 : 16;
  g.shadedEllipse(cx, footY - 22, bw, 17, fur);
  // Shaggy chest tuft
  if (!isBack) {
    g.shadedPoly(
      [
        [cx - 8, footY - 28],
        [cx + 8, footY - 28],
        [cx + 6, footY - 14],
        [cx, footY - 10],
        [cx - 6, footY - 14],
      ],
      makeRamp([214, 224, 246])
    );
  }

  // Long muscular yeti arms with frosted claws
  if (!isSide) {
    for (const side of [-1, 1]) {
      const ax = cx + side * 15;
      const ay = footY - 26 + side * stride * 2;
      g.shadedPoly(
        [
          [ax - 4, ay - 6],
          [ax + 4, ay - 6],
          [ax + 5 + side * 2, ay + 14],
          [ax - 4 + side * 2, ay + 14],
        ],
        deepFur
      );
      g.px(ax + side * 2 - 2, ay + 15, horn.spec);
      g.px(ax + side * 2, ay + 16, horn.spec);
      g.px(ax + side * 2 + 2, ay + 15, horn.spec);
    }
  } else {
    g.shadedPoly(
      [
        [cx - 3, footY - 30],
        [cx + 6, footY - 30],
        [cx + 9 + stride * 3, footY - 10],
        [cx + stride * 3, footY - 10],
      ],
      deepFur
    );
  }

  // Crooked patched holiday scarf fluttering in the blizzard!
  g.shadedRect(cx - bw + 2, footY - 36, (bw - 2) * 2, 4, scarfRed);
  for (let sx = cx - bw + 4; sx < cx + bw - 3; sx += 4) {
    g.rect(sx, footY - 36, 2, 4, scarfGold.mid);
  }
  // Trailing scarf tail
  g.shadedPoly(
    [
      [cx + 6, footY - 33],
      [cx + 12, footY - 33],
      [cx + 16 + sway * 2, footY - 20],
      [cx + 10 + sway * 2, footY - 20],
    ],
    scarfRed
  );

  // Expressive Sasquatch Head + Curled Icicle Horns
  const hx = cx + (isSide ? 3 : 0);
  const hy = footY - 43;
  g.shadedEllipse(hx, hy, 10, 9, fur);
  // Curled Nightmare-Before-Christmas frost horns
  g.shadedPoly(
    [
      [hx - 7, hy - 5],
      [hx - 15, hy - 14],
      [hx - 11, hy - 16],
      [hx - 4, hy - 8],
    ],
    horn
  );
  g.shadedPoly(
    [
      [hx + 7, hy - 5],
      [hx + 15, hy - 14],
      [hx + 11, hy - 16],
      [hx + 4, hy - 8],
    ],
    horn
  );
  if (!isBack) {
    // Expressive glowing amber eyes + underbite tusks
    if (isSide) {
      g.rect(hx + 3, hy - 2, 4, 2, [255, 206, 62, 255]);
      g.px(hx + 5, hy - 2, [255, 255, 255, 255]);
    } else {
      g.rect(hx - 6, hy - 2, 4, 2, [255, 206, 62, 255]);
      g.rect(hx + 2, hy - 2, 4, 2, [255, 206, 62, 255]);
      g.px(hx - 5, hy - 2, [255, 255, 255, 255]);
      g.px(hx + 3, hy - 2, [255, 255, 255, 255]);
    }
    // Crooked grin & cute tusks
    g.rect(hx - 4, hy + 4, 8, 2, ink);
    g.px(hx - 3, hy + 3, [250, 250, 255, 255]);
    g.px(hx + 2, hy + 3, [250, 250, 255, 255]);
  }
  g.applyOutline(ink);
}

// ---------------------------------------------------------------------------
// Public Sheet Generators (384x512 RGBA PNG Buffers)
// ---------------------------------------------------------------------------
export function generateYuletideOverlaySheet(slot, style, palette = {}) {
  const sheetBuf = Buffer.alloc(YULE_RIG.sheetW * YULE_RIG.sheetH * 4, 0);
  for (let row = 0; row < YULE_RIG.rows; row++) {
    const dir = YULE_RIG.directions[row];
    const renderDir = dir === 'W' ? 'E' : dir;
    for (let col = 0; col < YULE_RIG.cols; col++) {
      let cell = new PixelGrid();
      drawYuletideOverlayCell(cell, slot, style, palette, renderDir, col);
      if (dir === 'W') cell = cell.mirrorX();
      blitLogicalCell2x(sheetBuf, cell, col, row);
    }
  }
  return encodePng(YULE_RIG.sheetW, YULE_RIG.sheetH, sheetBuf);
}

export function generateYuletideBaseHeroSheet(spec = {}) {
  const sheetBuf = Buffer.alloc(YULE_RIG.sheetW * YULE_RIG.sheetH * 4, 0);
  for (let row = 0; row < YULE_RIG.rows; row++) {
    const dir = YULE_RIG.directions[row];
    const renderDir = dir === 'W' ? 'E' : dir;
    for (let col = 0; col < YULE_RIG.cols; col++) {
      const cell = new PixelGrid();
      cell.ellipse(YULE_RIG.cx, YULE_RIG.baseFootY + 1, 10, 3, [14, 10, 28, 118]);
      let body = new PixelGrid();
      drawBaseHumanoidCell(body, spec, renderDir, col);
      if (dir === 'W') body = body.mirrorX();
      cell.compositeOver(body);
      blitLogicalCell2x(sheetBuf, cell, col, row);
    }
  }
  return encodePng(YULE_RIG.sheetW, YULE_RIG.sheetH, sheetBuf);
}

export function generateYuletideCharacterSheet(id, spec = {}, layers = []) {
  const sheetBuf = Buffer.alloc(YULE_RIG.sheetW * YULE_RIG.sheetH * 4, 0);
  const backSlots = new Set(['aura', 'back']);
  const frontOrder = ['eyes', 'outfit', 'hair', 'hat', 'weapon'];

  for (let row = 0; row < YULE_RIG.rows; row++) {
    const dir = YULE_RIG.directions[row];
    const renderDir = dir === 'W' ? 'E' : dir;
    for (let col = 0; col < YULE_RIG.cols; col++) {
      const cell = new PixelGrid();
      cell.ellipse(YULE_RIG.cx, YULE_RIG.baseFootY + 1, id === 'sasquatch' ? 15 : 11, 3.5, [14, 10, 28, 128]);
      let composed = new PixelGrid();

      if (id === 'sasquatch') {
        drawSasquatchCell(composed, renderDir, col);
      } else {
        for (const layer of layers) {
          if (!backSlots.has(layer.slot)) continue;
          if (renderDir === 'N' && layer.slot === 'back') continue;
          const ov = new PixelGrid();
          drawYuletideOverlayCell(ov, layer.slot, layer.style, layer, renderDir, col);
          composed.compositeOver(ov);
        }
        const body = new PixelGrid();
        drawBaseHumanoidCell(body, spec, renderDir, col);
        composed.compositeOver(body);

        // Santa's grand flowing snow-white beard overlay on non-back views
        if (id === 'santa_claus' && renderDir !== 'N') {
          const pose = YULE_RIG.getPose(col);
          const bx = YULE_RIG.cx + (renderDir === 'E' ? 2 : 0);
          composed.shadedPoly(
            [
              [bx - 6, pose.headY + 3],
              [bx + 6, pose.headY + 3],
              [bx + 5, pose.headY + 14],
              [bx, pose.headY + 17],
              [bx - 5, pose.headY + 14],
            ],
            makeRamp([242, 246, 252])
          );
        }

        for (const slotName of frontOrder) {
          for (const layer of layers) {
            if (layer.slot !== slotName) continue;
            const ov = new PixelGrid();
            drawYuletideOverlayCell(ov, layer.slot, layer.style, layer, renderDir, col);
            composed.compositeOver(ov);
          }
        }
        if (renderDir === 'N') {
          for (const layer of layers) {
            if (layer.slot !== 'back') continue;
            const ov = new PixelGrid();
            drawYuletideOverlayCell(ov, layer.slot, layer.style, layer, renderDir, col);
            composed.compositeOver(ov);
          }
        }
      }

      if (dir === 'W') composed = composed.mirrorX();
      cell.compositeOver(composed);
      blitLogicalCell2x(sheetBuf, cell, col, row);
    }
  }
  return encodePng(YULE_RIG.sheetW, YULE_RIG.sheetH, sheetBuf);
}

// ---------------------------------------------------------------------------
// 4. 96x96 Gothic-Festive Framed JRPG Dialogue Portraits
// ---------------------------------------------------------------------------
export function generateYuletidePortrait(id, spec) {
  const p = new PixelGrid(96, 96);
  for (let y = 0; y < 96; y++) {
    for (let x = 0; x < 96; x++) {
      const d = Math.hypot(x - 48, y - 42) / 68;
      const glow = Math.max(0, 1 - d);
      p.px(x, y, [
        spec.bg[0] * (0.55 + glow * 0.78),
        spec.bg[1] * (0.55 + glow * 0.78),
        spec.bg[2] * (0.55 + glow * 0.78),
      ]);
    }
  }

  const bust = new PixelGrid(96, 96);
  if (id === 'sasquatch') {
    const fur = makeRamp([148, 162, 206]);
    const horn = makeRamp([118, 226, 255]);
    bust.shadedEllipse(48, 82, 36, 26, fur);
    bust.shadedRect(18, 66, 60, 12, makeRamp([216, 44, 72]));
    bust.shadedEllipse(48, 48, 24, 22, fur);
    bust.shadedPoly([[28, 36], [10, 14], [24, 12], [36, 28]], horn);
    bust.shadedPoly([[68, 36], [86, 14], [72, 12], [60, 28]], horn);
    bust.rect(34, 42, 10, 5, [255, 206, 62]);
    bust.rect(52, 42, 10, 5, [255, 206, 62]);
    bust.px(37, 43, [255, 255, 255]);
    bust.px(55, 43, [255, 255, 255]);
    bust.rect(36, 56, 24, 5, [24, 16, 40]);
    bust.rect(39, 54, 4, 4, [250, 250, 255]);
    bust.rect(53, 54, 4, 4, [250, 250, 255]);
  } else {
    const coat = makeRamp(spec.primary || [36, 146, 84]);
    const accent = makeRamp(spec.accent || [224, 44, 68]);
    const skin = makeRamp(spec.skin || [248, 214, 188]);
    const hair = makeRamp(spec.hair || [236, 202, 118]);
    const ermine = makeRamp([246, 246, 252]);

    bust.shadedEllipse(48, 86, 34, 24, coat);
    bust.shadedRect(30, 66, 36, 8, accent);
    bust.shadedRect(42, 58, 12, 12, skin);
    bust.shadedEllipse(48, 46, 20, 21, skin);
    bust.shadedEllipse(48, 31, 22, 14, hair);

    if (id === 'jingle' || id === 'pip') {
      // Pointed elf ears & festive jingle cap
      bust.shadedPoly([[28, 44], [14, 38], [28, 52]], skin);
      bust.shadedPoly([[68, 44], [82, 38], [68, 52]], skin);
      bust.shadedPoly([[24, 32], [72, 32], [66, 12], [82, 18], [40, 10]], coat);
      bust.shadedRect(24, 29, 48, 6, ermine);
      bust.shadedEllipse(82, 18, 5, 5, makeRamp([248, 206, 78]));
    } else if (id === 'santa_claus') {
      bust.shadedPoly([[24, 32], [72, 32], [60, 10], [80, 20], [36, 10]], coat);
      bust.shadedRect(22, 29, 52, 7, ermine);
      bust.shadedEllipse(80, 20, 6, 6, ermine);
      bust.shadedPoly([[28, 54], [68, 54], [60, 84], [48, 90], [36, 84]], ermine);
    }

    // Expressive eyes
    bust.rect(37, 43, 7, 7, [250, 252, 255]);
    bust.rect(39, 44, 4, 5, spec.eye || [42, 148, 102]);
    bust.px(39, 44, [255, 255, 255]);
    bust.rect(52, 43, 7, 7, [250, 252, 255]);
    bust.rect(53, 44, 4, 5, spec.eye || [42, 148, 102]);
    bust.px(53, 44, [255, 255, 255]);
    bust.rect(43, 56, 10, 2, [192, 112, 118]);
  }

  bust.applyOutline([22, 14, 36, 245]);
  p.compositeOver(bust);

  // Ornate holly-and-gold gothic border
  const gold = [245, 198, 76];
  p.rect(0, 0, 96, 4, gold);
  p.rect(0, 92, 96, 4, gold);
  p.rect(0, 0, 4, 96, gold);
  p.rect(92, 0, 4, 96, gold);
  for (const [cx, cy] of [
    [6, 6],
    [90, 6],
    [6, 90],
    [90, 90],
  ]) {
    p.ellipse(cx, cy, 3.5, 3.5, [224, 38, 68]);
    p.px(cx - 1, cy - 1, [255, 212, 220]);
  }
  return p.toPng();
}

// ---------------------------------------------------------------------------
// 5. Animated 2.5HD Prop Sprites (96x64 = 2 frames of 48x64)
// ---------------------------------------------------------------------------
export function generateYuletidePropSheet(kind) {
  const sheet = new PixelGrid(96, 64);
  for (let f = 0; f < 2; f++) {
    const ox = f * 48;
    const sub = new PixelGrid(48, 64);

    if (kind === 'clue_footprints') {
      sub.glow(24, 42, 16 + f * 2, [118, 224, 255], 115);
      for (const [fx, fy] of [[18, 44], [30, 34]]) {
        sub.ellipse(fx, fy, 6, 8, [68, 96, 152]);
        sub.ellipse(fx - 4, fy - 8, 2.2, 2.5, [92, 134, 196]);
        sub.ellipse(fx, fy - 9, 2.2, 2.5, [92, 134, 196]);
        sub.ellipse(fx + 4, fy - 8, 2.2, 2.5, [92, 134, 196]);
      }
    } else if (kind === 'clue_ribbon') {
      sub.glow(24, 34, 14 + f * 2, [255, 96, 124], 110);
      // Crooked gothic post + torn red Santa velvet + silver fur tuft
      sub.rect(22, 18, 4, 38, [56, 48, 76]);
      sub.poly([[24, 28], [38, 24 + f * 2], [35, 34 + f * 2], [24, 35]], [226, 38, 66]);
      sub.ellipse(26, 30, 5, 4, [204, 214, 242]);
    } else if (kind === 'clue_ledger') {
      sub.glow(24, 36, 15 + f * 2, [255, 208, 86], 125);
      // Open Naughty-or-Nice gilded ledger with frost claw slashes
      sub.shadedRect(10, 26, 28, 22, makeRamp([158, 32, 52]));
      sub.rect(13, 29, 10, 16, [248, 240, 216]);
      sub.rect(25, 29, 10, 16, [248, 240, 216]);
      sub.line(15, 32, 33, 42, [118, 224, 255]);
      sub.line(18, 30, 34, 39, [118, 224, 255]);
    } else if (kind === 'santas_sleigh') {
      sub.glow(24, 38, 20 + f * 2, [255, 214, 88], 120);
      // Golden runners
      sub.line(6, 52, 42, 52, [248, 206, 78]);
      sub.line(42, 52, 45, 45, [248, 206, 78]);
      // Crimson curved sleigh body with gold filigree
      sub.shadedPoly([[8, 32], [38, 32], [41, 47], [10, 47]], makeRamp([204, 34, 58]));
      sub.rect(10, 34, 28, 3, [248, 206, 78]);
      sub.rect(13, 24, 9, 8, [42, 168, 96]);
      sub.rect(24, 26, 8, 6, [246, 202, 78]);
    } else if (kind === 'wardrobe_mirror') {
      sub.glow(24, 32, 16 + f * 2, [104, 242, 186], 115);
      sub.shadedRect(12, 12, 24, 42, makeRamp([236, 186, 68]));
      sub.shadedRect(15, 16, 18, 34, makeRamp([124, 218, 246]));
      sub.line(17, 22, 24, 18, [255, 255, 255]);
      sub.ellipse(24, 12, 5, 3, [34, 152, 82]);
      sub.px(24, 12, [236, 44, 68]);
    } else if (kind === 'candy_cage') {
      sub.glow(24, 34, 18 + f * 2, [255, 112, 148], 105);
      sub.shadedRect(8, 12, 32, 44, makeRamp([168, 226, 255]));
      for (let bx = 11; bx <= 35; bx += 6) {
        for (let by = 14; by < 54; by += 4) {
          sub.rect(bx, by, 3, 2, (by / 4) % 2 === 0 ? [226, 38, 66] : [250, 246, 252]);
        }
      }
      sub.rect(8, 12, 32, 4, [248, 206, 78]);
      sub.rect(8, 52, 32, 4, [248, 206, 78]);
    } else if (kind === 'first_gift_box') {
      sub.glow(24, 34, 18 + f * 3, [255, 222, 92], 155);
      sub.shadedRect(12, 28, 24, 22, makeRamp([224, 38, 68]));
      sub.rect(22, 28, 4, 22, [248, 206, 78]);
      sub.rect(12, 37, 24, 4, [248, 206, 78]);
      sub.shadedEllipse(20, 25, 5, 3, makeRamp([248, 206, 78]));
      sub.shadedEllipse(28, 25, 5, 3, makeRamp([248, 206, 78]));
    } else {
      // Snowy holly-wreathed gothic portal arch
      sub.glow(24, 34, 19, f ? [118, 248, 214] : [132, 188, 255], 125);
      sub.ellipse(24, 36, 11, 19, f ? [96, 242, 206] : [92, 168, 246]);
      sub.ellipse(24, 36, 6, 12, [226, 255, 252]);
      sub.shadedRect(7, 16, 7, 40, makeRamp([118, 124, 162]));
      sub.shadedRect(34, 16, 7, 40, makeRamp([118, 124, 162]));
      sub.shadedPoly([[6, 18], [14, 8], [34, 8], [42, 18], [34, 18], [24, 13], [14, 18]], makeRamp([226, 238, 252]));
      sub.ellipse(24, 11, 5, 3.5, [34, 146, 82]);
      sub.px(24, 11, [236, 42, 68]);
    }

    sub.applyOutline([22, 14, 38, 235]);
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 48; x++) {
        const i = (y * 48 + x) * 4;
        if (sub.data[i + 3] > 0) {
          sheet.px(ox + x, y, [sub.data[i], sub.data[i + 1], sub.data[i + 2], sub.data[i + 3]]);
        }
      }
    }
  }
  return sheet.toPng();
}
