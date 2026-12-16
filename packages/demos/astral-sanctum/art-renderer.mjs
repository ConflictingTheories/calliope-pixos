/**
 * Astral Sanctum: Sovereign of the Eclipse
 * High-Craft Procedural Pixel-Art Renderer (Pure Node / Zero Native Deps)
 *
 * Generates FFIV/FFV/FFVI-inspired 128x128 boss & summon eidolon sprite sheets,
 * crisp 48x64 2.5HD party characters, 96x96 ornate portraits, 512x512 obsidian
 * & gold star-temple tileset atlas, animated props, and stained-glass backdrop.
 */
import zlib from 'node:zlib';

// ---------------------------------------------------------------------------
// Pure-JS PNG Encoder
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
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Pixel Canvas & Shading Primitives (with Ordered Bayer Dithering)
// ---------------------------------------------------------------------------
const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/**
 * Handles clamp255.
 * @param {number} v - V.
 * @returns {number}
 */
function clamp255(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}
/**
 * Linearly interpolates the value.
 * @param {number} a - A.
 * @param {number} b - B.
 * @param {number} t - T.
 * @returns {*}
 */
function lerp(a, b, t) {
  return a + (b - a) * t;
}
/**
 * Handles mix color.
 * @param {*} c1 - C1.
 * @param {*} c2 - C2.
 * @param {number} t - T.
 * @param {number} [alpha] - Alpha.
 * @returns {Array<any>}
 */
function mixColor(c1, c2, t, alpha = null) {
  const ct = Math.max(0, Math.min(1, t));
  return [
    clamp255(lerp(c1[0], c2[0], ct)),
    clamp255(lerp(c1[1], c2[1], ct)),
    clamp255(lerp(c1[2], c2[2], ct)),
    alpha !== null ? alpha : clamp255(lerp(c1[3] ?? 255, c2[3] ?? 255, ct)),
  ];
}
/**
 * Handles dither color.
 * @param {*} c1 - C1.
 * @param {*} c2 - C2.
 * @param {number} t - T.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @returns {*}
 */
function ditherColor(c1, c2, t, x, y) {
  const b = (BAYER4[((y % 4) + 4) % 4][((x % 4) + 4) % 4] + 0.5) / 16;
  return t > b ? c2 : c1;
}
/**
 * Handles shade color.
 * @param {number} c - C.
 * @param {number} factor - Factor.
 * @returns {Array<any>}
 */
function shadeColor(c, factor) {
  const r = factor < 1 ? c[0] * factor * 0.94 : c[0] + (255 - c[0]) * (factor - 1) * 0.9;
  const g = factor < 1 ? c[1] * factor * 0.96 : c[1] + (255 - c[1]) * (factor - 1) * 0.88;
  const b =
    factor < 1 ? c[2] * Math.min(1, factor * 1.1) : c[2] + (255 - c[2]) * (factor - 1) * 0.84;
  return [clamp255(r), clamp255(g), clamp255(b), c[3] ?? 255];
}
/**
 * Handles hash2.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {number} [seed] - Seed.
 * @returns {number}
 */
function hash2(x, y, seed = 29) {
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
function valueNoise(x, y, seed = 29) {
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
 * Handles fbm.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {number} [seed] - Seed.
 * @param {number} [octaves] - Octaves.
 * @returns {number}
 */
function fbm(x, y, seed = 29, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, y * freq, seed + i * 37) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/**
 * Creates canvas.
 * @param {number} w - W.
 * @param {number} h - H.
 * @returns {{ w: number, h: number, data: Uint8Array }}
 */
export function createCanvas(w, h) {
  return { w, h, data: new Uint8Array(w * h * 4) };
}
/**
 * Sets px.
 * @param {ArtCanvas} cv - Cv.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {number} c - C.
 */
function setPx(cv, x, y, c) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix >= cv.w || iy >= cv.h) return;
  const idx = (iy * cv.w + ix) * 4;
  cv.data[idx] = clamp255(c[0]);
  cv.data[idx + 1] = clamp255(c[1]);
  cv.data[idx + 2] = clamp255(c[2]);
  cv.data[idx + 3] = clamp255(c[3] ?? 255);
}
/**
 * Handles blend px.
 * @param {ArtCanvas} cv - Cv.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {number} c - C.
 */
function blendPx(cv, x, y, c) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix >= cv.w || iy >= cv.h) return;
  const idx = (iy * cv.w + ix) * 4;
  const sa = (c[3] ?? 255) / 255;
  if (sa <= 0) return;
  if (sa >= 1) {
    setPx(cv, ix, iy, c);
    return;
  }
  const da = cv.data[idx + 3] / 255;
  const oa = sa + da * (1 - sa);
  if (oa <= 0) return;
  cv.data[idx] = clamp255((c[0] * sa + cv.data[idx] * da * (1 - sa)) / oa);
  cv.data[idx + 1] = clamp255((c[1] * sa + cv.data[idx + 1] * da * (1 - sa)) / oa);
  cv.data[idx + 2] = clamp255((c[2] * sa + cv.data[idx + 2] * da * (1 - sa)) / oa);
  cv.data[idx + 3] = clamp255(oa * 255);
}
/**
 * Handles fill rect.
 * @param {ArtCanvas} cv - Cv.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {number} w - W.
 * @param {number} h - H.
 * @param {number} c - C.
 * @param {boolean} [blend] - Blend.
 */
function fillRect(cv, x, y, w, h, c, blend = false) {
  const x0 = Math.max(0, Math.round(x));
  const y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(cv.w - 1, Math.round(x + w - 1));
  const y1 = Math.min(cv.h - 1, Math.round(y + h - 1));
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      if (blend) blendPx(cv, px, py, c);
      else setPx(cv, px, py, c);
    }
  }
}
/**
 * Draws circle.
 * @param {ArtCanvas} cv - Cv.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @param {number} r - R.
 * @param {number} c - C.
 * @param {boolean} [blend] - Blend.
 */
function drawCircle(cv, cx, cy, r, c, blend = true) {
  const x0 = Math.floor(cx - r);
  const x1 = Math.ceil(cx + r);
  const y0 = Math.floor(cy - r);
  const y1 = Math.ceil(cy + r);
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      const d = Math.hypot(px - cx, py - cy);
      if (d <= r) {
        if (blend) blendPx(cv, px, py, c);
        else setPx(cv, px, py, c);
      }
    }
  }
}
/**
 * Draws ellipse.
 * @param {ArtCanvas} cv - Cv.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @param {number} rx - Rx.
 * @param {number} ry - Ry.
 * @param {Function} colorFn - Color fn.
 */
function drawEllipse(cv, cx, cy, rx, ry, colorFn) {
  const x0 = Math.floor(cx - rx - 1);
  const x1 = Math.ceil(cx + rx + 1);
  const y0 = Math.floor(cy - ry - 1);
  const y1 = Math.ceil(cy + ry + 1);
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      const nx = (px - cx) / rx;
      const ny = (py - cy) / ry;
      const d2 = nx * nx + ny * ny;
      if (d2 <= 1) {
        const col = typeof colorFn === 'function' ? colorFn(nx, ny, d2, px, py) : colorFn;
        if (col) blendPx(cv, px, py, col);
      }
    }
  }
}
/**
 * Draws ring.
 * @param {ArtCanvas} cv - Cv.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @param {number} rx - Rx.
 * @param {number} ry - Ry.
 * @param {number} thickness - Thickness.
 * @param {number} c - C.
 */
function drawRing(cv, cx, cy, rx, ry, thickness, c) {
  const steps = Math.max(64, Math.ceil(Math.max(rx, ry) * 6));
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const x = cx + Math.cos(a) * rx;
    const y = cy + Math.sin(a) * ry;
    if (thickness <= 1.2) blendPx(cv, x, y, c);
    else drawCircle(cv, x, y, thickness * 0.5, c, true);
  }
}
/**
 * Draws line.
 * @param {ArtCanvas} cv - Cv.
 * @param {number} x0 - X0.
 * @param {number} y0 - Y0.
 * @param {number} x1 - X1.
 * @param {number} y1 - Y1.
 * @param {number} c - C.
 * @param {number} [thickness] - Thickness.
 */
function drawLine(cv, x0, y0, x1, y1, c, thickness = 1) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1) * 2;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = lerp(x0, x1, t);
    const y = lerp(y0, y1, t);
    if (thickness <= 1) blendPx(cv, x, y, c);
    else drawCircle(cv, x, y, thickness * 0.5, c, true);
  }
}
/**
 * Draws diamond.
 * @param {ArtCanvas} cv - Cv.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @param {number} rx - Rx.
 * @param {number} ry - Ry.
 * @param {number} c - C.
 */
function drawDiamond(cv, cx, cy, rx, ry, c) {
  for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++) {
    const frac = 1 - Math.abs(dy) / ry;
    if (frac <= 0) continue;
    const hw = Math.max(0.5, rx * frac);
    fillRect(cv, cx - hw, cy + dy, hw * 2, 1, c, true);
  }
}
/**
 * Applies outline.
 * @param {ArtCanvas} cv - Cv.
 * @param {Array} [outlineColor] - Outline color.
 */
function applyOutline(cv, outlineColor = [14, 12, 26, 255]) {
  const src = new Uint8Array(cv.data);
  const alphaAt = (x, y) =>
    x < 0 || y < 0 || x >= cv.w || y >= cv.h ? 0 : src[(y * cv.w + x) * 4 + 3];
  for (let y = 0; y < cv.h; y++) {
    for (let x = 0; x < cv.w; x++) {
      if (alphaAt(x, y) > 25) continue;
      if (
        alphaAt(x - 1, y) > 45 ||
        alphaAt(x + 1, y) > 45 ||
        alphaAt(x, y - 1) > 45 ||
        alphaAt(x, y + 1) > 45
      ) {
        setPx(cv, x, y, outlineColor);
      }
    }
  }
}
/**
 * Handles blit cell.
 * @param {*} dst - Dst.
 * @param {string} src - Src.
 * @param {*} ox - Ox.
 * @param {*} oy - Oy.
 */
function blitCell(dst, src, ox, oy) {
  for (let py = 0; py < src.h; py++) {
    for (let px = 0; px < src.w; px++) {
      const i = (py * src.w + px) * 4;
      if (src.data[i + 3] > 0) {
        setPx(dst, ox + px, oy + py, [
          src.data[i],
          src.data[i + 1],
          src.data[i + 2],
          src.data[i + 3],
        ]);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 1. Obsidian & Gold Star-Temple Tileset Atlas (512x512 = 8x8 of 64x64)
// ---------------------------------------------------------------------------
/**
 * Draws tile.
 * @param {*} atlas - Atlas.
 * @param {number} col - Col.
 * @param {number} row - Row.
 * @param {Function} painter - Painter.
 */
function drawTile(atlas, col, row, painter) {
  const ox = col * 64;
  const oy = row * 64;
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const c = painter(x, y);
      if (c) setPx(atlas, ox + x, oy + y, c);
    }
  }
}

/**
 * Creates stair tile.
 * @param {*} baseC - Base c.
 * @param {*} goldC - Gold c.
 * @param {string} dir - Dir.
 * @returns {Function}
 */
function makeStairTile(baseC, goldC, dir) {
  return (x, y) => {
    const pos = dir === 'N' ? 63 - y : dir === 'S' ? y : dir === 'W' ? 63 - x : x;
    const step = Math.floor(pos / 16);
    const local = pos % 16;
    if (local === 0 || local === 1) return goldC;
    if (local === 15) return shadeColor(baseC, 0.65);
    const n = fbm(x * 0.16, y * 0.16, 88);
    return shadeColor(baseC, (0.86 + step * 0.06) * (0.92 + n * 0.14));
  };
}

/**
 * Handles generate astral sanctum atlas.
 * @returns {*}
 */
export function generateAstralSanctumAtlas() {
  const cv = createCanvas(512, 512);
  const obsidian = [32, 30, 52, 255];
  const obsidianHi = [54, 52, 86, 255];
  const gold = [234, 194, 92, 255];
  const goldDim = [164, 126, 52, 255];
  const cyanStar = [92, 224, 255, 255];
  const crimson = [138, 28, 56, 255];

  // (0,0) ASTRAL_MARBLE - polished obsidian stone with inlaid gold constellation seams
  drawTile(cv, 0, 0, (x, y) => {
    if (x === 0 || y === 0) return goldDim;
    if ((x === 32 && y % 4 < 2) || (y === 32 && x % 4 < 2)) return [84, 78, 124, 255];
    const n = fbm(x * 0.11, y * 0.11, 101);
    const starSpeck = hash2(x, y, 102) > 0.985 ? cyanStar : null;
    return starSpeck || mixColor(obsidian, obsidianHi, n);
  });

  // (1,0) ASTRAL_MARBLE_ALT - diagonal gilded star-vein marble
  drawTile(cv, 1, 0, (x, y) => {
    if (x === 0 || y === 0) return goldDim;
    const diag = Math.abs(x + y - 63) <= 1;
    if (diag) return mixColor(goldDim, gold, 0.6);
    const n = fbm(x * 0.12, y * 0.12, 109);
    return mixColor([26, 24, 44, 255], [48, 46, 78, 255], n);
  });

  // (2,0) ASTRAL_RUNE_RING - glowing astrolabe floor ring
  drawTile(cv, 2, 0, (x, y) => {
    const d = Math.hypot(x - 31.5, y - 31.5);
    if (Math.abs(d - 24) < 2.2) return gold;
    if (Math.abs(d - 16) < 2.0) return mixColor(cyanStar, [220, 250, 255, 255], 0.5);
    if (d < 16 && (Math.abs(x - 31.5) < 1.3 || Math.abs(y - 31.5) < 1.3)) return goldDim;
    const n = fbm(x * 0.15, y * 0.15, 113);
    return mixColor([24, 24, 48, 255], [46, 52, 92, 255], n);
  });

  // (3,0) ASTRAL_CARPET - royal crimson temple runner with gold filigree borders
  drawTile(cv, 3, 0, (x, y) => {
    if (x < 5 || x > 58) return obsidian;
    if (x === 5 || x === 6 || x === 57 || x === 58) return gold;
    if (x === 9 || x === 54) return goldDim;
    const motif = (Math.abs((x - 31.5) % 16) + Math.abs((y % 16) - 8)) < 4;
    if (motif && x > 14 && x < 50) return mixColor(crimson, gold, 0.45);
    const n = fbm(x * 0.2, y * 0.2, 121);
    return mixColor([106, 20, 44, 255], [156, 36, 66, 255], n);
  });

  // (4,0) ASTRAL_WALL - carved obsidian bastion wall with gold frieze
  drawTile(cv, 4, 0, (x, y) => {
    if (y < 6 || y > 57) return [20, 18, 34, 255];
    if (y === 8 || y === 9 || y === 54 || y === 55) return gold;
    if (x % 16 === 0) return [18, 16, 30, 255];
    const n = fbm(x * 0.14, y * 0.18, 131);
    return shadeColor(mixColor([34, 30, 56, 255], [64, 58, 98, 255], n), 1.08 - (y / 64) * 0.25);
  });

  // (5,0) ASTRAL_STAINED_GLASS - luminous eclipse stained-glass cathedral wall
  drawTile(cv, 5, 0, (x, y) => {
    const inGlass = x > 10 && x < 53 && y > 6 && y < 58;
    if (!inGlass) return mixColor([28, 24, 46, 255], [52, 46, 82, 255], y / 64);
    if (x === 11 || x === 52 || y === 7 || y === 57) return gold;
    const d = Math.hypot(x - 31.5, y - 28);
    if (d < 11) return [14, 10, 28, 255];
    if (d < 14) return [255, 224, 112, 255];
    const pane = mixColor([64, 42, 152, 255], [56, 178, 242, 255], y / 64);
    if (x % 14 === 0 || y % 16 === 0) return [24, 20, 42, 255];
    return pane;
  });

  // (6,0) ASTRAL_DAIS - Sovereign Eclipse Altar floor with golden sun-moon seal
  drawTile(cv, 6, 0, (x, y) => {
    const d = Math.hypot(x - 31.5, y - 31.5);
    if (Math.abs(d - 26) < 2.5) return gold;
    if (Math.abs(d - 14) < 2.0) return cyanStar;
    if (d < 12) return [18, 14, 34, 255];
    const ray = Math.abs(Math.sin(Math.atan2(y - 31.5, x - 31.5) * 6)) > 0.94;
    if (ray && d > 14 && d < 25) return goldDim;
    const n = fbm(x * 0.14, y * 0.14, 141);
    return mixColor([36, 26, 66, 255], [68, 48, 114, 255], n);
  });

  // (7,0) ASTRAL_BRIDGE - luminous starlight-edged obsidian bridge slab
  drawTile(cv, 7, 0, (x, y) => {
    if (y < 5 || y > 58) return gold;
    if (y === 6 || y === 57) return cyanStar;
    const seam = x % 16 === 0;
    const n = fbm(x * 0.16, y * 0.16, 149);
    const c = mixColor([40, 38, 68, 255], [68, 64, 108, 255], n);
    return seam ? shadeColor(c, 0.72) : c;
  });

  // (0..3,1) ASTRAL_VOID_1..4 - animated cosmic nebula chasm with twinkling stars
  for (let f = 0; f < 4; f++) {
    drawTile(cv, f, 1, (x, y) => {
      const neb = fbm(x * 0.08 + f * 0.45, y * 0.08 - f * 0.3, 210);
      const star = hash2(x + f * 3, y, 215);
      if (star > 0.992) return [245, 250, 255, 255];
      if (star > 0.986) return [132, 224, 255, 255];
      const base = mixColor([8, 8, 22, 255], [56, 28, 112, 255], neb);
      return neb > 0.62 ? mixColor(base, [48, 148, 218, 255], (neb - 0.62) * 2.2) : base;
    });
  }

  // (4..7,1) ASTRAL_STAIR_N/S/E/W
  drawTile(cv, 4, 1, makeStairTile([46, 42, 74, 255], gold, 'N'));
  drawTile(cv, 5, 1, makeStairTile([46, 42, 74, 255], gold, 'S'));
  drawTile(cv, 6, 1, makeStairTile([46, 42, 74, 255], gold, 'E'));
  drawTile(cv, 7, 1, makeStairTile([46, 42, 74, 255], gold, 'W'));

  // (0,2) ASTRAL_PORTAL_PAD - swirling violet-cyan dimensional rift pad
  drawTile(cv, 0, 2, (x, y) => {
    const dx = x - 31.5;
    const dy = y - 31.5;
    const d = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    const spiral = Math.sin(ang * 4 + d * 0.35) * 0.5 + 0.5;
    if (d < 26) {
      return mixColor([86, 36, 178, 255], [110, 240, 255, 255], spiral * (1 - d / 32));
    }
    return d < 29 ? gold : obsidian;
  });

  // (1,2) ASTRAL_PILLAR_TEX - fluted obsidian & gold column
  drawTile(cv, 1, 2, (x, y) => {
    if (y < 6 || y > 58) return goldDim;
    const flute = Math.sin(x * 0.5) * 0.14;
    return shadeColor([52, 48, 84, 255], 0.96 + flute);
  });

  return encodePng(cv.w, cv.h, cv.data);
}

// ---------------------------------------------------------------------------
// 2. FFIV/FFV/FFVI-Inspired 128x128 Boss: Aurelion, Sovereign of the Eclipse
//    (512x512 sheet = 4 cols x 4 rows of 128x128 frames)
// ---------------------------------------------------------------------------
/**
 * Draws wing.
 * @param {ArtCanvas} cv - Cv.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @param {number} side - Side.
 * @param {number} angleDeg - Angle deg.
 * @param {number} len - Len.
 * @param {number} spread - Spread.
 * @param {*} phase - Phase.
 * @param {*} cBase - C base.
 * @param {string} cMid - C mid.
 * @param {*} cTip - C tip.
 */
function drawWing(cv, cx, cy, side, angleDeg, len, spread, phase, cBase, cMid, cTip) {
  const rad = (angleDeg * Math.PI) / 180;
  const feathers = 7;
  for (let i = 0; i < feathers; i++) {
    const frac = i / (feathers - 1);
    const a = rad + side * (frac - 0.5) * spread + Math.sin(phase + frac * 1.6) * 0.08;
    const flen = len * (0.68 + 0.36 * Math.sin(frac * Math.PI));
    const x1 = cx + Math.cos(a) * flen * side;
    const y1 = cy + Math.sin(a) * flen;
    const steps = Math.ceil(flen);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const px = lerp(cx, x1, t);
      const py = lerp(cy, y1, t);
      const col =
        t < 0.45
          ? ditherColor(cBase, cMid, t / 0.45, Math.round(px), Math.round(py))
          : ditherColor(cMid, cTip, (t - 0.45) / 0.55, Math.round(px), Math.round(py));
      const w = Math.max(1.2, (1 - Math.abs(t - 0.35)) * 4.2);
      drawCircle(cv, px, py, w * 0.55, col, true);
    }
    // Radiant gold feather tip accent
    drawCircle(cv, x1, y1, 1.8, [255, 232, 138, 255], true);
  }
}

/**
 * Handles generate aurelion boss sheet.
 * @returns {*}
 */
export function generateAurelionBossSheet() {
  const cv = createCanvas(512, 512);
  const goldBright = [255, 228, 120, 255];
  const goldMid = [224, 174, 62, 255];
  const goldDark = [148, 102, 32, 255];
  const armorDark = [34, 24, 64, 255];
  const armorMid = [68, 46, 124, 255];
  const armorHi = [118, 86, 186, 255];
  const starCyan = [112, 238, 255, 255];
  const starWhite = [245, 252, 255, 255];
  const wingDeep = [52, 26, 118, 255];
  const wingMid = [88, 126, 224, 255];
  const wingTip = [248, 206, 108, 255];

  for (let row = 0; row < 4; row++) {
    for (let f = 0; f < 4; f++) {
      const cell = createCanvas(128, 128);
      const phase = (f / 4) * Math.PI * 2;
      const hover = Math.round(Math.sin(phase) * 3.5);
      const cx = 64;
      const cy = 62 + hover;

      // Ground eclipse shadow sigil
      drawEllipse(cell, cx, 118, 34, 7, [16, 8, 34, 145]);
      drawRing(cell, cx, 118, 28, 5, 1.2, [234, 194, 92, 130]);

      // Outer celestial halo & spinning astrolabe rings behind boss
      drawRing(cell, cx, cy - 18, 38, 38, 1.8, [234, 194, 92, 150]);
      drawRing(cell, cx, cy - 18, 30, 30, 1.2, [112, 238, 255, 135]);
      for (let r = 0; r < 8; r++) {
        const ra = phase * 0.5 + (r / 8) * Math.PI * 2;
        const rx = cx + Math.cos(ra) * 38;
        const ry = cy - 18 + Math.sin(ra) * 38;
        drawDiamond(cell, rx, ry, 2.5, 2.5, r % 2 === 0 ? goldBright : starCyan);
      }

      // 6 Seraphic Iridescent Wings (3 pairs: upper, mid, lower)
      const flap = Math.sin(phase) * 8;
      drawWing(cell, cx - 10, cy - 14, -1, -38 - flap, 44, 0.72, phase, wingDeep, wingMid, wingTip);
      drawWing(cell, cx + 10, cy - 14, 1, -38 - flap, 44, 0.72, phase, wingDeep, wingMid, wingTip);
      drawWing(cell, cx - 12, cy - 2, -1, -4 - flap * 0.6, 48, 0.64, phase + 0.8, [88, 26, 126, 255], [164, 72, 218, 255], starCyan);
      drawWing(cell, cx + 12, cy - 2, 1, -4 - flap * 0.6, 48, 0.64, phase + 0.8, [88, 26, 126, 255], [164, 72, 218, 255], starCyan);
      drawWing(cell, cx - 9, cy + 12, -1, 30 + flap * 0.5, 36, 0.55, phase + 1.5, wingDeep, [64, 168, 224, 255], goldBright);
      drawWing(cell, cx + 9, cy + 12, 1, 30 + flap * 0.5, 36, 0.55, phase + 1.5, wingDeep, [64, 168, 224, 255], goldBright);

      // Flowing celestial robes / lower mantle with dithering
      drawEllipse(cell, cx, cy + 28, 17, 24, (nx, ny, _d2, px, py) => {
        if (ny < -0.3) return null;
        const t = Math.min(1, Math.abs(nx) * 0.7 + (ny + 0.3) * 0.45);
        return ditherColor(armorHi, armorDark, t, px, py);
      });
      // Gold robe filigree stole
      fillRect(cell, cx - 3, cy + 12, 6, 36, goldMid);
      fillRect(cell, cx - 1, cy + 14, 2, 32, goldBright);

      // Ornate Sovereign Armor Torso & Pauldrons
      drawEllipse(cell, cx, cy - 2, 15, 17, (nx, ny, _d2, px, py) => {
        const shade = Math.min(1, Math.hypot(nx + 0.2, ny + 0.2) * 0.9);
        return ditherColor(armorHi, armorDark, shade, px, py);
      });
      // Sculpted Gold Pauldrons
      drawEllipse(cell, cx - 16, cy - 10, 9, 7, (nx, ny) =>
        ny < 0 ? goldBright : mixColor(goldMid, goldDark, Math.abs(nx))
      );
      drawEllipse(cell, cx + 16, cy - 10, 9, 7, (nx, ny) =>
        ny < 0 ? goldBright : mixColor(goldMid, goldDark, Math.abs(nx))
      );

      // Glowing Starlight Core on Chest
      drawCircle(cell, cx, cy - 2, 6.5, [64, 198, 255, 120], true);
      drawDiamond(cell, cx, cy - 2, 4.5, 5.5, starCyan);
      drawDiamond(cell, cx, cy - 2, 2.2, 2.8, starWhite);

      // Sovereign Crowned Helm & Eclipse Crest
      drawEllipse(cell, cx, cy - 23, 9, 10, armorMid);
      // Visor / Glowing Eyes
      if (row !== 3) {
        fillRect(cell, cx - 6, cy - 24, 12, 4, [16, 12, 30, 255]);
        fillRect(cell, cx - 4, cy - 23, 3, 2, starCyan);
        fillRect(cell, cx + 1, cy - 23, 3, 2, starCyan);
      }
      // Tall Golden Eclipse Crown Horns
      drawLine(cell, cx - 5, cy - 30, cx - 13, cy - 46, goldBright, 2.6);
      drawLine(cell, cx + 5, cy - 30, cx + 13, cy - 46, goldBright, 2.6);
      drawLine(cell, cx, cy - 32, cx, cy - 48, goldMid, 2.2);
      drawCircle(cell, cx, cy - 42, 4.2, [14, 10, 28, 255], true);
      drawRing(cell, cx, cy - 42, 5.2, 5.2, 1.3, goldBright);

      // Orbiting Crystal Blades (left & right)
      const bladeBobL = Math.round(Math.cos(phase) * 4);
      const bladeBobR = Math.round(Math.sin(phase) * 4);
      drawDiamond(cell, cx - 34, cy + 4 + bladeBobL, 3.5, 13, starCyan);
      drawDiamond(cell, cx - 34, cy + 4 + bladeBobL, 1.5, 9, starWhite);
      drawDiamond(cell, cx + 34, cy + 4 + bladeBobR, 3.5, 13, starCyan);
      drawDiamond(cell, cx + 34, cy + 4 + bladeBobR, 1.5, 9, starWhite);

      applyOutline(cell, [14, 10, 26, 255]);
      blitCell(cv, cell, f * 128, row * 128);
    }
  }
  return encodePng(cv.w, cv.h, cv.data);
}

// ---------------------------------------------------------------------------
// 3. FFV/FFVI-Inspired 128x128 Summon Eidolon: Bahamut Astralis
//    (512x512 sheet = 4 cols x 4 rows of 128x128 frames)
// ---------------------------------------------------------------------------
/**
 * Handles generate bahamut summon sheet.
 * @returns {*}
 */
export function generateBahamutSummonSheet() {
  const cv = createCanvas(512, 512);
  const scaleDark = [24, 42, 106, 255];
  const scaleMid = [48, 102, 198, 255];
  const scaleHi = [118, 196, 255, 255];
  const gold = [252, 214, 96, 255];
  const flare = [210, 248, 255, 255];

  for (let row = 0; row < 4; row++) {
    for (let f = 0; f < 4; f++) {
      const cell = createCanvas(128, 128);
      const phase = (f / 4) * Math.PI * 2;
      const bob = Math.round(Math.sin(phase) * 4);
      const cx = 64;
      const cy = 62 + bob;

      drawEllipse(cell, cx, 118, 32, 6, [12, 22, 52, 135]);

      // Sweeping Starlight Dragon Wings
      const flap = Math.sin(phase) * 10;
      drawWing(cell, cx - 12, cy - 8, -1, -24 - flap, 50, 0.85, phase, scaleDark, scaleMid, scaleHi);
      drawWing(cell, cx + 12, cy - 8, 1, -24 - flap, 50, 0.85, phase, scaleDark, scaleMid, scaleHi);

      // Sweeping Celestial Tail
      for (let t = 0; t <= 24; t++) {
        const frac = t / 24;
        const tx = cx + Math.sin(frac * 4 + phase) * 18;
        const ty = cy + 20 + frac * 30;
        drawCircle(cell, tx, ty, (1 - frac * 0.65) * 6, ditherColor(scaleMid, scaleDark, frac, Math.round(tx), Math.round(ty)), true);
      }

      // Armored Dragon Torso & Radiant Megaflare Chest Core
      drawEllipse(cell, cx, cy + 4, 18, 24, (nx, ny, _d2, px, py) =>
        ditherColor(scaleHi, scaleDark, Math.min(1, Math.hypot(nx, ny * 0.8)), px, py)
      );
      drawCircle(cell, cx, cy + 2, 10, [92, 212, 255, 130], true);
      drawDiamond(cell, cx, cy + 2, 6, 8, flare);

      // Dragon Forelimbs & Golden Claws
      drawLine(cell, cx - 14, cy, cx - 26, cy + 16, scaleMid, 6);
      drawLine(cell, cx + 14, cy, cx + 26, cy + 16, scaleMid, 6);
      drawCircle(cell, cx - 27, cy + 18, 3.5, gold, true);
      drawCircle(cell, cx + 27, cy + 18, 3.5, gold, true);

      // Neck & Horned Dragon Head
      drawLine(cell, cx, cy - 14, cx, cy - 30, scaleMid, 10);
      drawEllipse(cell, cx, cy - 34, 12, 9, scaleHi);
      drawLine(cell, cx - 8, cy - 38, cx - 24, cy - 54, gold, 3.2);
      drawLine(cell, cx + 8, cy - 38, cx + 24, cy - 54, gold, 3.2);
      drawLine(cell, cx, cy - 40, cx, cy - 54, flare, 2.5);
      if (row !== 3) {
        fillRect(cell, cx - 6, cy - 35, 3, 2, [255, 236, 98, 255]);
        fillRect(cell, cx + 3, cy - 35, 3, 2, [255, 236, 98, 255]);
      }

      applyOutline(cell, [12, 16, 38, 255]);
      blitCell(cv, cell, f * 128, row * 128);
    }
  }
  return encodePng(cv.w, cv.h, cv.data);
}

// ---------------------------------------------------------------------------
// 4. 2.5HD Party Character Sprites (48x64 cells x 4x4 = 192x256)
// ---------------------------------------------------------------------------
const HERO_CONFIGS = {
  lyra_valkyrie: {
    armor: [186, 46, 84, 255],
    cape: [64, 34, 118, 255],
    trim: [244, 206, 98, 255],
    pants: [42, 36, 62, 255],
    skin: [246, 214, 192, 255],
    hair: [228, 236, 248, 255],
    eyes: [92, 216, 255, 255],
    weapon: 'halberd',
  },
  orion_chronomage: {
    armor: [38, 72, 152, 255],
    cape: [28, 42, 92, 255],
    trim: [236, 198, 86, 255],
    pants: [32, 34, 54, 255],
    skin: [238, 202, 178, 255],
    hair: [64, 52, 108, 255],
    eyes: [248, 208, 92, 255],
    weapon: 'astrolabe',
  },
  sera_summoner: {
    armor: [42, 134, 136, 255],
    cape: [226, 232, 244, 255],
    trim: [246, 204, 96, 255],
    pants: [48, 46, 74, 255],
    skin: [244, 212, 188, 255],
    hair: [236, 182, 92, 255],
    eyes: [76, 224, 186, 255],
    weapon: 'grimoire',
  },
};

/**
 * Handles generate astral hero sheet.
 * @param {string} id - ID.
 * @returns {*}
 */
export function generateAstralHeroSheet(id) {
  const cfg = HERO_CONFIGS[id] || HERO_CONFIGS.lyra_valkyrie;
  const cv = createCanvas(192, 256);
  const dirs = ['S', 'W', 'E', 'N'];
  for (let r = 0; r < 4; r++) {
    for (let f = 0; f < 4; f++) {
      const cell = createCanvas(48, 64);
      const dir = dirs[r];
      const walkSin = Math.sin((f / 4) * Math.PI * 2);
      const bob = f % 2 === 1 ? -1 : 0;
      const legL = Math.round(walkSin * 3);
      const legR = Math.round(-walkSin * 3);
      const cx = 24;
      const footY = 58;

      drawEllipse(cell, cx, footY + 1, 11, 3.5, [12, 10, 26, 120]);
      // Flowing Cape behind torso
      fillRect(cell, cx - 10, footY - 31 + bob, 20, 20, cfg.cape);
      // Legs & Boots
      fillRect(cell, cx - 6, footY - 16 + legL, 5, 11, cfg.pants);
      fillRect(cell, cx - 6, footY - 5 + legL, 5, 5, [34, 30, 48, 255]);
      fillRect(cell, cx + 1, footY - 16 + legR, 5, 11, cfg.pants);
      fillRect(cell, cx + 1, footY - 5 + legR, 5, 5, [34, 30, 48, 255]);
      // Armor Torso + Gold Trim
      fillRect(cell, cx - 8, footY - 33 + bob, 16, 16, cfg.armor);
      fillRect(cell, cx - 8, footY - 20 + bob, 16, 3, cfg.trim);
      fillRect(cell, cx - 2, footY - 32 + bob, 4, 12, cfg.trim);

      // Signature Weapon
      if (cfg.weapon === 'halberd') {
        drawLine(cell, cx + 11, footY - 6 + bob, cx + 15, footY - 46 + bob, cfg.trim, 2);
        drawDiamond(cell, cx + 15, footY - 44 + bob, 4, 6, [156, 238, 255, 255]);
      } else if (cfg.weapon === 'astrolabe') {
        drawLine(cell, cx + 11, footY - 8 + bob, cx + 13, footY - 42 + bob, cfg.trim, 2);
        drawRing(cell, cx + 13, footY - 44 + bob, 5, 5, 1.4, [112, 232, 255, 255]);
      } else if (cfg.weapon === 'grimoire') {
        fillRect(cell, cx + 9, footY - 26 + bob, 6, 8, [64, 42, 132, 255]);
        fillRect(cell, cx + 10, footY - 25 + bob, 4, 6, cfg.trim);
      }

      // Head & Hair
      const headY = 17 + bob;
      drawCircle(cell, cx, headY, 8.5, cfg.skin, true);
      if (dir === 'S') {
        fillRect(cell, cx - 4, headY + 1, 2, 2, cfg.eyes);
        fillRect(cell, cx + 2, headY + 1, 2, 2, cfg.eyes);
      }
      if (dir === 'N') {
        drawEllipse(cell, cx, headY - 1, 9.5, 9.5, cfg.hair);
      } else {
        drawEllipse(cell, cx, headY - 5, 9.5, 5.5, cfg.hair);
        fillRect(cell, cx - 9, headY - 3, 3, 12, cfg.hair);
        fillRect(cell, cx + 6, headY - 3, 3, 12, cfg.hair);
        // Gold circlet
        fillRect(cell, cx - 7, headY - 5, 14, 2, cfg.trim);
      }

      applyOutline(cell, [16, 14, 30, 250]);
      blitCell(cv, cell, f * 48, r * 64);
    }
  }
  return encodePng(cv.w, cv.h, cv.data);
}

// ---------------------------------------------------------------------------
// 5. Ornate 96x96 Astral Portraits
// ---------------------------------------------------------------------------
/**
 * Handles generate astral portrait.
 * @param {string} id - ID.
 * @returns {*}
 */
export function generateAstralPortrait(id) {
  const cv = createCanvas(96, 96);
  const gold = [242, 204, 96, 255];
  const cyan = [108, 234, 255, 255];
  for (let y = 0; y < 96; y++) {
    for (let x = 0; x < 96; x++) {
      const border = x < 3 || x > 92 || y < 3 || y > 92;
      if (border) {
        const inner = x === 2 || x === 93 || y === 2 || y === 93;
        setPx(cv, x, y, inner ? cyan : gold);
      } else {
        const top = id === 'aurelion_archon' ? [28, 12, 54, 255] : [18, 28, 62, 255];
        const bot = id === 'aurelion_archon' ? [74, 26, 118, 255] : [44, 68, 128, 255];
        setPx(cv, x, y, mixColor(top, bot, y / 96));
      }
    }
  }

  if (id === 'aurelion_archon') {
    drawRing(cv, 48, 48, 34, 34, 2, [242, 204, 96, 180]);
    drawEllipse(cv, 48, 80, 30, 18, [56, 36, 108, 255]);
    drawEllipse(cv, 48, 48, 18, 20, [74, 52, 136, 255]);
    fillRect(cv, 34, 44, 28, 8, [16, 12, 32, 255]);
    fillRect(cv, 39, 46, 6, 4, cyan);
    fillRect(cv, 51, 46, 6, 4, cyan);
    drawLine(cv, 36, 32, 20, 10, gold, 4);
    drawLine(cv, 60, 32, 76, 10, gold, 4);
    drawCircle(cv, 48, 18, 7, [14, 10, 28, 255], true);
    drawRing(cv, 48, 18, 8, 8, 2, gold);
    return encodePng(cv.w, cv.h, cv.data);
  }

  if (id === 'bahamut_astralis') {
    drawCircle(cv, 48, 50, 32, [64, 178, 255, 90], true);
    drawEllipse(cv, 48, 54, 22, 18, [48, 108, 208, 255]);
    drawLine(cv, 36, 42, 14, 14, gold, 5);
    drawLine(cv, 60, 42, 82, 14, gold, 5);
    drawDiamond(cv, 48, 32, 6, 12, [215, 248, 255, 255]);
    fillRect(cv, 37, 50, 6, 4, [255, 236, 98, 255]);
    fillRect(cv, 53, 50, 6, 4, [255, 236, 98, 255]);
    return encodePng(cv.w, cv.h, cv.data);
  }

  const cfg = HERO_CONFIGS[id] || HERO_CONFIGS.lyra_valkyrie;
  drawEllipse(cv, 48, 86, 32, 20, cfg.armor);
  fillRect(cv, 42, 58, 12, 14, cfg.skin);
  drawEllipse(cv, 48, 46, 17, 19, cfg.skin);
  fillRect(cv, 39, 44, 4, 4, cfg.eyes);
  fillRect(cv, 53, 44, 4, 4, cfg.eyes);
  drawEllipse(cv, 48, 30, 20, 12, cfg.hair);
  fillRect(cv, 26, 30, 7, 34, cfg.hair);
  fillRect(cv, 63, 30, 7, 34, cfg.hair);
  fillRect(cv, 32, 31, 32, 4, cfg.trim);
  return encodePng(cv.w, cv.h, cv.data);
}

// ---------------------------------------------------------------------------
// 6. Animated Astral Props (128x80 = 2 frames of 64x80)
// ---------------------------------------------------------------------------
/**
 * Handles generate astral prop sheet.
 * @param {string} kind - Kind.
 * @returns {*}
 */
export function generateAstralPropSheet(kind) {
  const cv = createCanvas(128, 80);
  for (let f = 0; f < 2; f++) {
    const ox = f * 64;
    const cx = ox + 32;
    if (kind === 'astral_brazier') {
      fillRect(cv, cx - 10, 56, 20, 16, [52, 46, 82, 255]);
      fillRect(cv, cx - 12, 52, 24, 5, [224, 184, 78, 255]);
      drawEllipse(cv, cx, 38 - f * 2, 11, 14 + f * 2, [96, 184, 255, 190]);
      drawEllipse(cv, cx, 42 - f, 6, 9, [232, 250, 255, 255]);
    } else if (kind === 'eclipse_crystal') {
      drawEllipse(cv, cx, 70, 12, 4, [112, 228, 255, 100]);
      const bob = f * 3;
      drawDiamond(cv, cx, 38 - bob, 11, 20, [92, 178, 255, 235]);
      drawDiamond(cv, cx - 2, 34 - bob, 5, 12, [224, 248, 255, 255]);
    } else if (kind === 'summon_pedestal') {
      fillRect(cv, cx - 14, 52, 28, 20, [44, 38, 74, 255]);
      fillRect(cv, cx - 16, 48, 32, 5, [238, 198, 88, 255]);
      drawRing(cv, cx, 32 - f * 2, 12, 12, 2, [112, 234, 255, 220]);
      drawDiamond(cv, cx, 32 - f * 2, 5, 8, [255, 232, 120, 255]);
    } else {
      // dimension_portal (non-blocking swirling rift)
      drawEllipse(cv, cx, 62, 18, 6, [132, 74, 246, f === 0 ? 150 : 210]);
      drawRing(cv, cx, 40, 14 + f * 2, 22, 2.2, [112, 236, 255, 220]);
      drawCircle(cv, cx, 40, 8, [228, 182, 255, 195], true);
    }
  }
  return encodePng(cv.w, cv.h, cv.data);
}

// ---------------------------------------------------------------------------
// 7. Stained-Glass Eclipse Altar Cutaway Backdrop (320x180)
// ---------------------------------------------------------------------------
/**
 * Handles generate eclipse backdrop.
 * @returns {*}
 */
export function generateEclipseBackdrop() {
  const cv = createCanvas(320, 180);
  for (let y = 0; y < 180; y++) {
    for (let x = 0; x < 320; x++) {
      const grad = y / 180;
      const bg = mixColor([10, 8, 28, 255], [46, 22, 82, 255], grad);
      const star = hash2(x, y, 509) > 0.994 ? [242, 248, 255, 255] : null;
      setPx(cv, x, y, star || bg);
    }
  }
  // Giant Eclipse Corona in center sky
  drawCircle(cv, 160, 74, 46, [112, 74, 232, 95], true);
  drawCircle(cv, 160, 74, 34, [252, 208, 96, 210], true);
  drawCircle(cv, 160, 74, 28, [12, 8, 26, 255], true);
  drawRing(cv, 160, 74, 54, 54, 1.5, [238, 198, 92, 140]);
  // Cathedral Pillars framing left and right
  fillRect(cv, 18, 0, 24, 180, [24, 20, 44, 255]);
  fillRect(cv, 40, 0, 3, 180, [212, 174, 76, 255]);
  fillRect(cv, 278, 0, 24, 180, [24, 20, 44, 255]);
  fillRect(cv, 277, 0, 3, 180, [212, 174, 76, 255]);
  return encodePng(cv.w, cv.h, cv.data);
}
