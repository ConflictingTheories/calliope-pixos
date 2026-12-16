/**
 * Final Fantasy VIII Demake (Balamb Garden — SeeD Field Exam)
 * Procedural Pixel-Art, Tileset, Portrait & Prop Renderer (Pure Node / Zero Native Deps)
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
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Canvas & Math Primitives
// ---------------------------------------------------------------------------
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
  return [
    clamp255(lerp(c1[0], c2[0], t)),
    clamp255(lerp(c1[1], c2[1], t)),
    clamp255(lerp(c1[2], c2[2], t)),
    alpha !== null ? alpha : clamp255(lerp(c1[3] ?? 255, c2[3] ?? 255, t)),
  ];
}
/**
 * Handles shade color.
 * @param {number} c - C.
 * @param {number} factor - Factor.
 * @returns {Array<any>}
 */
function shadeColor(c, factor) {
  const r = factor < 1 ? c[0] * factor * 0.96 : c[0] + (255 - c[0]) * (factor - 1) * 0.9;
  const g = factor < 1 ? c[1] * factor * 0.98 : c[1] + (255 - c[1]) * (factor - 1) * 0.88;
  const b =
    factor < 1 ? c[2] * Math.min(1, factor * 1.07) : c[2] + (255 - c[2]) * (factor - 1) * 0.82;
  return [clamp255(r), clamp255(g), clamp255(b), c[3] ?? 255];
}
/**
 * Handles hash2.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {number} [seed] - Seed.
 * @returns {number}
 */
function hash2(x, y, seed = 17) {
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
function valueNoise(x, y, seed = 17) {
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
function fbm(x, y, seed = 17, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, y * freq, seed + i * 31) * amp;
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
 * Applies outline.
 * @param {ArtCanvas} cv - Cv.
 * @param {Array} [outlineColor] - Outline color.
 */
function applyOutline(cv, outlineColor = [22, 26, 38, 255]) {
  const src = new Uint8Array(cv.data);
  const alphaAt = (x, y) =>
    x < 0 || y < 0 || x >= cv.w || y >= cv.h ? 0 : src[(y * cv.w + x) * 4 + 3];
  for (let y = 0; y < cv.h; y++) {
    for (let x = 0; x < cv.w; x++) {
      if (alphaAt(x, y) > 20) continue;
      if (
        alphaAt(x - 1, y) > 40 ||
        alphaAt(x + 1, y) > 40 ||
        alphaAt(x, y - 1) > 40 ||
        alphaAt(x, y + 1) > 40
      ) {
        setPx(cv, x, y, outlineColor);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 1. Tileset Atlases (512x512 = 8 cols x 8 rows of 64x64 painterly tiles)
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
      const c = painter(x, y, x / 63, y / 63);
      if (c) setPx(atlas, ox + x, oy + y, c);
    }
  }
}

/**
 * Creates stair tile.
 * @param {*} baseC - Base c.
 * @param {*} stripeC - Stripe c.
 * @param {string} dir - Dir.
 * @returns {Function}
 */
function makeStairTile(baseC, stripeC, dir) {
  return (x, y) => {
    const pos = dir === 'N' ? 63 - y : dir === 'S' ? y : dir === 'W' ? 63 - x : x;
    const step = Math.floor(pos / 16);
    const local = pos % 16;
    const shade = 0.85 + step * 0.06;
    if (local === 0 || local === 1) return shadeColor(stripeC, 1.1);
    if (local === 15) return shadeColor(baseC, 0.72);
    const n = fbm(x * 0.14, y * 0.14, 19);
    return shadeColor(baseC, shade * (0.94 + n * 0.1));
  };
}

/**
 * Handles generate balamb garden atlas.
 * @returns {*}
 */
export function generateBalambGardenAtlas() {
  const cv = createCanvas(512, 512);
  const marbleLight = [228, 224, 214, 255];
  const marbleMid = [204, 206, 208, 255];
  const steelFrame = [116, 134, 152, 255];
  const cyanGlow = [76, 228, 240, 255];

  // (0,0) GARDEN_MARBLE - luminous cream & cool silver polished floor slabs
  drawTile(cv, 0, 0, (x, y) => {
    const seam = x === 0 || y === 0 || x === 32 || y === 32;
    const diag = Math.abs(x - y) < 8 ? 0.06 : 0;
    const n = fbm(x * 0.1, y * 0.1, 41);
    const base = mixColor(marbleLight, marbleMid, n * 0.55);
    return seam ? shadeColor(steelFrame, 0.88) : shadeColor(base, 0.96 + diag + n * 0.06);
  });

  // (1,0) GARDEN_MARBLE_ALT - diagonal skylight gleam floor
  drawTile(cv, 1, 0, (x, y) => {
    const seam = x === 0 || y === 0;
    const sheen = Math.max(0, 1 - Math.abs((x + y) / 64 - 1.0) * 2.2);
    const n = fbm(x * 0.09, y * 0.09, 43);
    const c = mixColor([212, 222, 232, 255], [244, 248, 252, 255], sheen * 0.75 + n * 0.15);
    return seam ? [102, 122, 140, 255] : c;
  });

  // (2,0) GARDEN_TEAL_RING - Iconic Balamb Garden glowing cyan recessed circular floor beacon
  drawTile(cv, 2, 0, (x, y) => {
    const d = Math.hypot(x - 31.5, y - 31.5);
    if (d > 26) return [192, 200, 208, 255];
    if (d > 22) return [84, 104, 122, 255];
    if (d > 17) return mixColor(cyanGlow, [180, 252, 255, 255], 0.45);
    if (d > 14) return [64, 86, 108, 255];
    return mixColor([170, 208, 220, 255], [220, 236, 244, 255], 1 - d / 14);
  });

  // (3,0) GARDEN_LIGHT_STRIP - metallic deck with embedded cyan light strip
  drawTile(cv, 3, 0, (x, y) => {
    if (y >= 28 && y <= 35) return mixColor(cyanGlow, [225, 255, 255, 255], 1 - Math.abs(y - 31.5) / 4);
    if (y === 26 || y === 37) return [62, 78, 96, 255];
    const n = hash2(x, y, 52);
    return shadeColor([198, 206, 214, 255], 0.95 + n * 0.06);
  });

  // (4,0) GARDEN_STEEL_WALL - brushed architectural alloy paneling + teal trim
  drawTile(cv, 4, 0, (x, y) => {
    if (y < 6 || y > 58) return [72, 86, 104, 255];
    if (y >= 29 && y <= 32) return cyanGlow;
    const panelEdge = x % 32 === 0;
    const grad = 1.08 - (y / 64) * 0.22;
    const base = mixColor([176, 188, 202, 255], [140, 154, 170, 255], (y / 64) * 0.7);
    return panelEdge ? [88, 102, 120, 255] : shadeColor(base, grad);
  });

  // (5,0) GARDEN_ARCH_WALL - Garden sweeping parabolic white ribs + luminous sky glass
  drawTile(cv, 5, 0, (x, y) => {
    const glass = x > 10 && x < 54 && y > 8 && y < 56;
    if (glass) {
      const sky = mixColor([118, 198, 244, 255], [218, 244, 255, 255], y / 64);
      const mullion = x % 16 === 0 || y % 20 === 0;
      return mullion ? [136, 152, 168, 255] : sky;
    }
    return mixColor([220, 226, 232, 255], [164, 176, 190, 255], y / 64);
  });

  // (6,0) GARDEN_DIR_PLINTH - Holographic center ring dais metallic platform
  drawTile(cv, 6, 0, (x, y) => {
    const d = Math.hypot(x - 31.5, y - 31.5);
    if (d > 29 && d < 32) return cyanGlow;
    return shadeColor([134, 152, 174, 255], 0.92 + (1 - Math.min(1, d / 32)) * 0.2);
  });

  // (7,0) GARDEN_CREVICE_BORDER - beveled metallic curb
  drawTile(cv, 7, 0, (x, y) => {
    const n = fbm(x * 0.15, y * 0.15, 77);
    return shadeColor([144, 156, 172, 255], 0.9 + n * 0.14);
  });

  // (0,1) GARDEN_QUAD_GRASS - sunlit groomed Quad courtyard lawn
  drawTile(cv, 0, 1, (x, y) => {
    const blade = valueNoise(x * 0.55, y * 0.35, 91);
    const mowerStripe = ((x >> 4) & 1) === 0 ? 1.04 : 0.96;
    const c = mixColor([68, 148, 72, 255], [116, 188, 92, 255], blade);
    return shadeColor(c, mowerStripe);
  });

  // (1,1) GARDEN_PLANTER - white architectural stone planter with manicured hedge
  drawTile(cv, 1, 1, (x, y) => {
    const border = x < 7 || x > 56 || y < 7 || y > 56;
    if (border) return [218, 214, 206, 255];
    const leaf = fbm(x * 0.32, y * 0.32, 105);
    const flower = hash2(x, y, 108) > 0.96 ? [168, 228, 255, 255] : null;
    return flower || mixColor([42, 108, 56, 255], [96, 168, 86, 255], leaf);
  });

  // (2,1) GARDEN_CREST_TILE - Crimson & gold Balamb SeeD Crest Floor Carpet
  drawTile(cv, 2, 1, (x, y) => {
    const d = Math.hypot(x - 31.5, y - 31.5);
    const gold = [224, 182, 74, 255];
    if (Math.abs(d - 22) < 2.2) return gold;
    if (d < 22 && (Math.abs(x - 31.5) < 2.2 || Math.abs(y - 31.5) < 2.2)) return gold;
    const n = fbm(x * 0.15, y * 0.15, 112);
    return d < 22
      ? mixColor([132, 34, 48, 255], [164, 48, 64, 255], n)
      : [188, 194, 202, 255];
  });

  // (3..6,1) STAIRS
  drawTile(cv, 3, 1, makeStairTile([212, 214, 218, 255], cyanGlow, 'N'));
  drawTile(cv, 4, 1, makeStairTile([212, 214, 218, 255], cyanGlow, 'S'));
  drawTile(cv, 5, 1, makeStairTile([212, 214, 218, 255], cyanGlow, 'E'));
  drawTile(cv, 6, 1, makeStairTile([212, 214, 218, 255], cyanGlow, 'W'));

  // (7,1) GARDEN_GLOW_PAD - luminous exit chevron tile
  drawTile(cv, 7, 1, (x, y) => {
    const dx = Math.abs(x - 31.5);
    const dy = y - 31.5;
    const chev = Math.abs(dy + dx * 0.7 - 6) < 4.5 || Math.abs(dy + dx * 0.7 + 8) < 4.5;
    return chev ? cyanGlow : [168, 186, 202, 255];
  });

  // (0..3,2) GARDEN_WATER_1..4 (animated courtyard fountain water)
  for (let f = 0; f < 4; f++) {
    drawTile(cv, f, 2, (x, y) => {
      const ripple = Math.sin((x + f * 8) * 0.28 + Math.cos((y - f * 4) * 0.25) * 2) * 0.5 + 0.5;
      const spec = hash2(x + f * 17, y, 210) > 0.97 ? 0.5 : 0;
      const c = mixColor([42, 134, 178, 255], [116, 224, 246, 255], ripple * 0.72 + spec);
      return c;
    });
  }

  // (4,2) GARDEN_WOOD_DECK
  drawTile(cv, 4, 2, (x, y) => {
    const plank = y % 16 === 0;
    const grain = fbm(x * 0.08, y * 0.45, 222);
    const c = mixColor([144, 102, 66, 255], [176, 132, 86, 255], grain);
    return plank ? shadeColor(c, 0.7) : c;
  });

  return encodePng(cv.w, cv.h, cv.data);
}

/**
 * Handles generate balamb overworld atlas.
 * @returns {*}
 */
export function generateBalambOverworldAtlas() {
  const cv = createCanvas(512, 512);

  // (0,0) OW_GRASS - Balamb island sunlit green coastal plains
  drawTile(cv, 0, 0, (x, y) => {
    const n = fbm(x * 0.14, y * 0.14, 301);
    const blade = hash2(x, y, 302) > 0.88 ? 0.14 : 0;
    return mixColor([74, 152, 74, 255], [134, 198, 92, 255], Math.min(1, n + blade));
  });

  // (1,0) OW_GRASS_FLOWER - grassy meadow with white/yellow wildflowers
  drawTile(cv, 1, 0, (x, y) => {
    const n = fbm(x * 0.14, y * 0.14, 305);
    const speck = hash2(x >> 1, y >> 1, 306);
    if (speck > 0.97) return [248, 232, 128, 255];
    if (speck > 0.94) return [242, 248, 255, 255];
    return mixColor([78, 156, 78, 255], [132, 194, 94, 255], n);
  });

  // (2,0) OW_FOREST - dense deep green Balamb woods
  drawTile(cv, 2, 0, (x, y) => {
    const lobe1 = Math.hypot(x - 20, y - 22);
    const lobe2 = Math.hypot(x - 44, y - 24);
    const lobe3 = Math.hypot(x - 32, y - 44);
    const minD = Math.min(lobe1, lobe2, lobe3);
    const shade = minD < 20 ? 1.0 - minD / 42 : 0.72;
    const n = fbm(x * 0.28, y * 0.28, 311);
    return shadeColor(mixColor([32, 82, 44, 255], [72, 148, 70, 255], n), shade);
  });

  // (3,0) OW_BEACH - warm golden coastal sand
  drawTile(cv, 3, 0, (x, y) => {
    const ripple = Math.sin(y * 0.35 + fbm(x * 0.1, y * 0.1, 315) * 3) * 0.5 + 0.5;
    return mixColor([212, 192, 142, 255], [238, 222, 174, 255], ripple * 0.65);
  });

  // (4,0) OW_ROAD - Balamb highway with crisp double-stripe feel
  drawTile(cv, 4, 0, (x, y) => {
    if (x < 6 || x > 57) return [126, 134, 142, 255];
    if (x >= 30 && x <= 33 && y % 16 < 10) return [236, 206, 98, 255];
    const grit = hash2(x, y, 320) * 0.08;
    return shadeColor([82, 90, 102, 255], 0.96 + grit);
  });

  // (5,0) OW_RAIL - Balamb train line gravel bed + ties + steel rails
  drawTile(cv, 5, 0, (x, y) => {
    if (x === 20 || x === 21 || x === 42 || x === 43) return [192, 202, 212, 255];
    if (y % 12 >= 4 && y % 12 <= 7 && x >= 14 && x <= 49) return [106, 78, 54, 255];
    const grit = fbm(x * 0.35, y * 0.35, 325);
    return mixColor([118, 114, 108, 255], [154, 148, 140, 255], grit);
  });

  // (6,0) OW_VOLCANIC_GROUND - Fire Cavern canyon approach ochre-red dirt
  drawTile(cv, 6, 0, (x, y) => {
    const n = fbm(x * 0.18, y * 0.18, 330);
    return mixColor([136, 78, 52, 255], [176, 110, 68, 255], n);
  });

  // (7,0) OW_CLIFF_SIDE - layered coastal limestone + basalt bluff
  drawTile(cv, 7, 0, (x, y) => {
    const strata = Math.sin(y * 0.38 + fbm(x * 0.14, y * 0.14, 333) * 4) * 0.5 + 0.5;
    return shadeColor(mixColor([96, 88, 82, 255], [148, 136, 122, 255], strata), 1.05 - y / 220);
  });

  // (0..3,1) OW_OCEAN_1..4 - shimmering Balamb Bay waves
  for (let f = 0; f < 4; f++) {
    drawTile(cv, f, 1, (x, y) => {
      const wave = Math.sin((x - f * 6) * 0.2 + Math.sin((y + f * 3) * 0.24) * 2) * 0.5 + 0.5;
      const foam = wave > 0.88 ? 0.65 : 0;
      return mixColor([34, 98, 168, 255], [148, 224, 248, 255], wave * 0.55 + foam);
    });
  }

  // (4,1) OW_TOWN_PAVING - bright Balamb harbor plaza stones
  drawTile(cv, 4, 1, (x, y) => {
    const seam = x % 16 === 0 || y % 16 === 0;
    const n = fbm(x * 0.15, y * 0.15, 344);
    const c = mixColor([192, 186, 174, 255], [218, 212, 198, 255], n);
    return seam ? shadeColor(c, 0.78) : c;
  });

  // (5,1) OW_VOLCANIC_CLIFF
  drawTile(cv, 5, 1, (x, y) => {
    const n = fbm(x * 0.2, y * 0.2, 349);
    return mixColor([78, 42, 34, 255], [126, 66, 46, 255], n);
  });

  // (6,1) OW_CAVERN_MOUTH - smoldering dark volcanic portal threshold
  drawTile(cv, 6, 1, (x, y) => {
    const d = Math.hypot(x - 31.5, y - 31.5);
    const core = Math.max(0, 1 - d / 26);
    return mixColor([64, 38, 34, 255], [248, 128, 42, 255], core * 0.85);
  });

  return encodePng(cv.w, cv.h, cv.data);
}

/**
 * Handles generate fire cavern atlas.
 * @returns {*}
 */
export function generateFireCavernAtlas() {
  const cv = createCanvas(512, 512);

  // (0,0) FC_FLOOR - obsidian basalt floor with warm ember sheen
  drawTile(cv, 0, 0, (x, y) => {
    const n = fbm(x * 0.16, y * 0.16, 401);
    const seam = valueNoise(x * 0.3, y * 0.3, 402) < 0.22;
    const c = mixColor([54, 42, 44, 255], [88, 66, 64, 255], n);
    return seam ? [36, 26, 28, 255] : c;
  });

  // (1,0) FC_CRACKED_MAGMA - fractured basalt over glowing magma seams
  drawTile(cv, 1, 0, (x, y) => {
    const ridge = Math.abs(fbm(x * 0.18, y * 0.18, 411) - 0.5);
    if (ridge < 0.045) return mixColor([248, 118, 36, 255], [255, 224, 96, 255], 1 - ridge / 0.045);
    const n = fbm(x * 0.2, y * 0.2, 412);
    return mixColor([48, 34, 36, 255], [82, 54, 48, 255], n);
  });

  // (2,0) FC_WALL - towering volcanic cavern rock wall
  drawTile(cv, 2, 0, (x, y) => {
    const n = fbm(x * 0.15, y * 0.25, 421);
    const glow = Math.max(0, (y - 38) / 26) * 0.35;
    return mixColor(mixColor([42, 30, 32, 255], [76, 52, 48, 255], n), [232, 92, 28, 255], glow);
  });

  // (3,0) FC_CLIFF_SIDE - striated basalt rock face lit from below by lava
  drawTile(cv, 3, 0, (x, y) => {
    const stria = Math.sin(y * 0.3 + fbm(x * 0.16, y * 0.16, 425) * 4) * 0.5 + 0.5;
    const emberLift = Math.max(0, (y - 40) / 24) * 0.4;
    return mixColor(mixColor([46, 32, 34, 255], [96, 62, 54, 255], stria), [244, 110, 36, 255], emberLift);
  });

  // (4,0) FC_BRIDGE - basalt stepping bridge with iron edge rivets
  drawTile(cv, 4, 0, (x, y) => {
    if (x < 6 || x > 57) return [72, 64, 68, 255];
    const plank = y % 12 === 0;
    const n = fbm(x * 0.2, y * 0.2, 430);
    const c = mixColor([104, 88, 86, 255], [134, 116, 110, 255], n);
    return plank ? shadeColor(c, 0.72) : c;
  });

  // (5,0) FC_DAIS - Ifrit ritual dais floor with glowing crimson seal ring
  drawTile(cv, 5, 0, (x, y) => {
    const d = Math.hypot(x - 31.5, y - 31.5);
    if (Math.abs(d - 22) < 2.5 || Math.abs(d - 12) < 2) return [255, 138, 42, 255];
    const n = fbm(x * 0.18, y * 0.18, 435);
    return mixColor([68, 42, 44, 255], [108, 64, 58, 255], n);
  });

  // (6..7,0) FC_VENT_1..2
  for (let f = 0; f < 2; f++) {
    drawTile(cv, 6 + f, 0, (x, y) => {
      const d = Math.hypot(x - 31.5, y - 31.5);
      if (d < 14 + f * 3) return mixColor([255, 128, 32, 255], [255, 240, 132, 255], 1 - d / 18);
      return [54, 38, 38, 255];
    });
  }

  // (0..3,1) FC_LAVA_1..4 - churning glowing magma river
  for (let f = 0; f < 4; f++) {
    drawTile(cv, f, 1, (x, y) => {
      const swirl = fbm(x * 0.12 + f * 0.9, y * 0.12 - f * 0.7, 450);
      if (swirl < 0.36) return mixColor([142, 34, 18, 255], [216, 64, 22, 255], swirl / 0.36);
      return mixColor([236, 92, 22, 255], [255, 232, 108, 255], (swirl - 0.36) / 0.64);
    });
  }

  // (4..7,1) Basalt Stairs
  drawTile(cv, 4, 1, makeStairTile([96, 72, 68, 255], [244, 124, 48, 255], 'N'));
  drawTile(cv, 5, 1, makeStairTile([96, 72, 68, 255], [244, 124, 48, 255], 'S'));
  drawTile(cv, 6, 1, makeStairTile([96, 72, 68, 255], [244, 124, 48, 255], 'E'));
  drawTile(cv, 7, 1, makeStairTile([96, 72, 68, 255], [244, 124, 48, 255], 'W'));

  return encodePng(cv.w, cv.h, cv.data);
}

// ---------------------------------------------------------------------------
// 2. FF8 Character Sprites (48x64 cells x 4 cols x 4 rows = 192x256)
// ---------------------------------------------------------------------------
/**
 * Draws humanoid cell.
 * @param {ArtCanvas} cv - Cv.
 * @param {*} ox - Ox.
 * @param {*} oy - Oy.
 * @param {string} dir - Dir.
 * @param {number} frame - Frame.
 * @param {string} cfg - Cfg.
 */
function drawHumanoidCell(cv, ox, oy, dir, frame, cfg) {
  const walkSin = Math.sin((frame / 4) * Math.PI * 2);
  const bob = frame % 2 === 1 ? -1 : 0;
  const legL = Math.round(walkSin * 3);
  const legR = Math.round(-walkSin * 3);
  const armSwing = Math.round(-walkSin * 2.5);
  const cx = ox + 24;
  const footY = oy + 58;

  // Ground shadow
  drawEllipse(cv, cx, footY + 1, 11, 3.5, [12, 14, 22, 110]);

  const darkBoot = cfg.boot || [38, 40, 48, 255];
  const pants = cfg.pants || [42, 46, 56, 255];
  const jacket = cfg.jacket || [40, 44, 54, 255];
  const trim = cfg.trim || [210, 214, 224, 255];
  const skin = cfg.skin || [242, 206, 182, 255];
  const hair = cfg.hair || [74, 50, 38, 255];
  const eyeC = cfg.eyes || [56, 114, 168, 255];

  if (dir === 'S' || dir === 'N') {
    const legOff = 4;
    fillRect(cv, cx - legOff - 2, footY - 17 + legL, 5, 13, pants);
    fillRect(cv, cx - legOff - 2, footY - 5 + legL, 5, 5, darkBoot);
    fillRect(cv, cx + legOff - 2, footY - 17 + legR, 5, 13, pants);
    fillRect(cv, cx + legOff - 2, footY - 5 + legR, 5, 5, darkBoot);

    // Belt / skirt detail
    fillRect(cv, cx - 7, footY - 21 + bob, 14, 4, cfg.skirt || trim);

    // Torso / Jacket
    fillRect(cv, cx - 8, footY - 33 + bob, 16, 13, jacket);
    if (cfg.shirt && dir === 'S') fillRect(cv, cx - 3, footY - 32 + bob, 6, 10, cfg.shirt);
    if (cfg.collar) fillRect(cv, cx - 7, footY - 34 + bob, 14, 4, cfg.collar);

    // Arms
    fillRect(cv, cx - 11, footY - 31 + bob + armSwing, 4, 11, jacket);
    fillRect(cv, cx - 11, footY - 21 + bob + armSwing, 4, 4, cfg.glove || skin);
    fillRect(cv, cx + 8, footY - 31 + bob - armSwing, 4, 11, jacket);
    fillRect(cv, cx + 8, footY - 21 + bob - armSwing, 4, 4, cfg.glove || skin);

    // Weapon silhouette for Squall / Quistis
    if (cfg.weapon === 'gunblade') {
      drawLine(cv, cx + 10, footY - 20 + bob, cx + 16, footY - 40 + bob, [216, 228, 240, 255], 2);
      fillRect(cv, cx + 8, footY - 21 + bob, 4, 3, [120, 82, 48, 255]);
    }
  } else {
    const flip = dir === 'W' ? -1 : 1;
    fillRect(cv, cx - 2 + legL, footY - 17, 5, 13, pants);
    fillRect(cv, cx - 2 + legL, footY - 5, 6, 5, darkBoot);
    fillRect(cv, cx - 3 + legR, footY - 17, 5, 13, shadeColor(pants, 0.85));
    fillRect(cv, cx - 3 + legR, footY - 5, 6, 5, darkBoot);

    fillRect(cv, cx - 6, footY - 33 + bob, 12, 16, jacket);
    if (cfg.collar) fillRect(cv, cx - 5, footY - 34 + bob, 10, 4, cfg.collar);
    fillRect(cv, cx + flip * 2, footY - 30 + bob + armSwing, 4, 12, jacket);
    fillRect(cv, cx + flip * 2, footY - 19 + bob + armSwing, 4, 4, cfg.glove || skin);
    if (cfg.weapon === 'gunblade') {
      drawLine(
        cv,
        cx + flip * 5,
        footY - 20 + bob,
        cx + flip * 14,
        footY - 38 + bob,
        [220, 232, 244, 255],
        2
      );
    }
  }

  // Head
  const headY = oy + 17 + bob;
  drawCircle(cv, cx, headY, 8.5, skin, true);
  if (dir === 'S') {
    // Eyes
    setPx(cv, cx - 3, headY + 1, eyeC);
    setPx(cv, cx - 3, headY + 2, eyeC);
    setPx(cv, cx + 3, headY + 1, eyeC);
    setPx(cv, cx + 3, headY + 2, eyeC);
    if (cfg.scar) {
      setPx(cv, cx + 2, headY - 2, [196, 84, 84, 255]);
      setPx(cv, cx + 3, headY, [196, 84, 84, 255]);
    }
    if (cfg.glasses) {
      drawLine(cv, cx - 5, headY + 1, cx + 5, headY + 1, [206, 232, 248, 220], 1);
    }
    if (cfg.tattoo) {
      setPx(cv, cx - 4, headY + 3, [186, 54, 54, 255]);
    }
  }

  // Hair styling by direction
  if (dir === 'N') {
    drawEllipse(cv, cx, headY - 1, 9, 9, hair);
  } else {
    drawEllipse(cv, cx, headY - 5, 9.5, 5.5, hair);
    if (cfg.hairStyle === 'spiky') {
      drawLine(cv, cx - 6, headY - 8, cx - 9, headY - 12, hair, 2);
      drawLine(cv, cx, headY - 9, cx + 1, headY - 13, hair, 2);
      drawLine(cv, cx + 5, headY - 8, cx + 9, headY - 11, hair, 2);
    } else if (cfg.hairStyle === 'long') {
      fillRect(cv, cx - 9, headY - 3, 3, 12, hair);
      fillRect(cv, cx + 6, headY - 3, 3, 12, hair);
    } else if (cfg.hairStyle === 'cowlick') {
      drawLine(cv, cx - 2, headY - 9, cx - 6, headY - 14, hair, 2);
      drawLine(cv, cx + 3, headY - 9, cx + 6, headY - 13, hair, 2);
    } else if (cfg.hairStyle === 'bob') {
      fillRect(cv, cx - 10, headY - 2, 4, 8, hair);
      fillRect(cv, cx + 6, headY - 2, 4, 8, hair);
    }
  }
}

const CHAR_CONFIGS = {
  squall: {
    jacket: [34, 36, 44, 255],
    shirt: [232, 236, 242, 255],
    collar: [214, 198, 178, 255],
    pants: [28, 30, 38, 255],
    boot: [20, 22, 28, 255],
    trim: [192, 198, 210, 255],
    glove: [44, 46, 54, 255],
    hair: [78, 52, 36, 255],
    hairStyle: 'spiky',
    scar: true,
    weapon: 'gunblade',
  },
  quistis: {
    jacket: [148, 38, 56, 255],
    shirt: [42, 38, 50, 255],
    skirt: [132, 34, 50, 255],
    pants: [228, 196, 174, 255],
    boot: [46, 36, 44, 255],
    hair: [212, 174, 92, 255],
    hairStyle: 'long',
    glasses: true,
  },
  zell: {
    jacket: [46, 76, 138, 255],
    shirt: [236, 238, 244, 255],
    collar: [186, 48, 54, 255],
    pants: [42, 52, 74, 255],
    glove: [194, 44, 48, 255],
    hair: [232, 202, 94, 255],
    hairStyle: 'cowlick',
    tattoo: true,
  },
  selphie: {
    jacket: [236, 206, 54, 255],
    shirt: [244, 246, 250, 255],
    skirt: [222, 184, 42, 255],
    pants: [240, 204, 178, 255],
    boot: [164, 94, 52, 255],
    hair: [116, 72, 46, 255],
    hairStyle: 'bob',
  },
  cadet_m: {
    jacket: [36, 56, 118, 255],
    shirt: [236, 240, 248, 255],
    collar: [224, 192, 82, 255],
    pants: [32, 42, 76, 255],
    hair: [74, 58, 46, 255],
  },
  cadet_f: {
    jacket: [36, 56, 118, 255],
    shirt: [236, 240, 248, 255],
    skirt: [32, 46, 98, 255],
    collar: [224, 192, 82, 255],
    pants: [240, 204, 182, 255],
    hair: [132, 82, 56, 255],
    hairStyle: 'long',
  },
};

/**
 * Handles generate ff8 character sheet.
 * @param {string} id - ID.
 * @returns {*}
 */
export function generateFF8CharacterSheet(id) {
  const cfg = CHAR_CONFIGS[id] || CHAR_CONFIGS.cadet_m;
  const cv = createCanvas(192, 256);
  const dirs = ['S', 'W', 'E', 'N'];
  for (let r = 0; r < 4; r++) {
    for (let f = 0; f < 4; f++) {
      const cell = createCanvas(48, 64);
      drawHumanoidCell(cell, 0, 0, dirs[r], f, cfg);
      applyOutline(cell, [20, 24, 34, 245]);
      // blit cell onto sheet
      for (let py = 0; py < 64; py++) {
        for (let px = 0; px < 48; px++) {
          const i = (py * 48 + px) * 4;
          if (cell.data[i + 3] > 0) {
            setPx(cv, f * 48 + px, r * 64 + py, [
              cell.data[i],
              cell.data[i + 1],
              cell.data[i + 2],
              cell.data[i + 3],
            ]);
          }
        }
      }
    }
  }
  return encodePng(cv.w, cv.h, cv.data);
}

// ---------------------------------------------------------------------------
// 3. FF8 Monster & GF Ifrit Sprite Sheets
// ---------------------------------------------------------------------------
/**
 * Handles generate ff8 monster sheet.
 * @param {string} kind - Kind.
 * @returns {*}
 */
export function generateFF8MonsterSheet(kind) {
  if (kind === 'ifrit') {
    const cv = createCanvas(384, 448); // 4 cols x 4 rows of 96x112
    const dirs = ['S', 'W', 'E', 'N'];
    for (let r = 0; r < 4; r++) {
      for (let f = 0; f < 4; f++) {
        const cell = createCanvas(96, 112);
        const cx = 48;
        const bob = Math.round(Math.sin((f / 4) * Math.PI * 2) * 3);
        const crimson = [174, 46, 34, 255];
        const darkSkin = [112, 28, 24, 255];
        const horn = [46, 36, 40, 255];
        const flameCore = [255, 224, 98, 255];
        const flameOut = [244, 102, 28, 230];

        drawEllipse(cell, cx, 104, 28, 6, [18, 8, 8, 130]);
        // Roaring flame aura behind shoulders
        drawEllipse(cell, cx - 20, 42 + bob, 14, 16 + (f % 2) * 3, flameOut);
        drawEllipse(cell, cx + 20, 42 + bob, 14, 16 + ((f + 1) % 2) * 3, flameOut);
        drawEllipse(cell, cx, 30 + bob, 18, 16 + (f % 2) * 4, flameCore);

        // Powerful lower legs & clawed feet
        fillRect(cell, cx - 18, 72 + bob, 12, 28, darkSkin);
        fillRect(cell, cx + 6, 72 + bob, 12, 28, darkSkin);
        fillRect(cell, cx - 20, 96 + bob, 14, 6, [52, 42, 44, 255]);
        fillRect(cell, cx + 6, 96 + bob, 14, 6, [52, 42, 44, 255]);

        // Muscular chest & arms
        drawEllipse(cell, cx, 56 + bob, 20, 22, crimson);
        fillRect(cell, cx - 28, 42 + bob + (f % 2) * 2, 11, 26, darkSkin);
        fillRect(cell, cx + 17, 42 + bob - (f % 2) * 2, 11, 26, darkSkin);
        drawCircle(cell, cx - 23, 70 + bob, 6, [255, 132, 42, 255], true);
        drawCircle(cell, cx + 23, 70 + bob, 6, [255, 132, 42, 255], true);

        // Head & sweeping obsidian horns
        drawCircle(cell, cx, 28 + bob, 11, crimson, true);
        drawLine(cell, cx - 6, 22 + bob, cx - 22, 8 + bob, horn, 4);
        drawLine(cell, cx + 6, 22 + bob, cx + 22, 8 + bob, horn, 4);
        if (dirs[r] !== 'N') {
          setPx(cell, cx - 4, 27 + bob, [255, 240, 96, 255]);
          setPx(cell, cx + 4, 27 + bob, [255, 240, 96, 255]);
        }
        applyOutline(cell, [28, 12, 12, 250]);
        for (let py = 0; py < 112; py++) {
          for (let px = 0; px < 96; px++) {
            const i = (py * 96 + px) * 4;
            if (cell.data[i + 3] > 0) {
              setPx(cv, f * 96 + px, r * 112 + py, [
                cell.data[i],
                cell.data[i + 1],
                cell.data[i + 2],
                cell.data[i + 3],
              ]);
            }
          }
        }
      }
    }
    return encodePng(cv.w, cv.h, cv.data);
  }

  // Standard 48x64 monster (bite_bug or bomb)
  const cv = createCanvas(192, 256);
  for (let r = 0; r < 4; r++) {
    for (let f = 0; f < 4; f++) {
      const cell = createCanvas(48, 64);
      const bob = Math.round(Math.sin((f / 4) * Math.PI * 2) * 3);
      drawEllipse(cell, 24, 58, 10, 3, [14, 10, 14, 110]);
      if (kind === 'bomb') {
        drawEllipse(cell, 24, 22 + bob, 10, 12 + (f % 2) * 3, [255, 198, 64, 235]);
        drawCircle(cell, 24, 34 + bob, 12, [196, 48, 34, 255], true);
        if (r !== 3) {
          drawCircle(cell, 19, 32 + bob, 2.2, [255, 244, 128, 255], true);
          drawCircle(cell, 29, 32 + bob, 2.2, [255, 244, 128, 255], true);
        }
      } else {
        // Bite Bug
        const flap = (f % 2) * 4;
        drawEllipse(cell, 15, 26 + bob - flap, 9, 4, [186, 224, 242, 190]);
        drawEllipse(cell, 33, 26 + bob - flap, 9, 4, [186, 224, 242, 190]);
        drawEllipse(cell, 24, 34 + bob, 8, 10, [92, 146, 62, 255]);
        drawCircle(cell, 24, 25 + bob, 4.5, [192, 86, 44, 255], true);
      }
      applyOutline(cell, [24, 16, 20, 245]);
      for (let py = 0; py < 64; py++) {
        for (let px = 0; px < 48; px++) {
          const i = (py * 48 + px) * 4;
          if (cell.data[i + 3] > 0) {
            setPx(cv, f * 48 + px, r * 64 + py, [
              cell.data[i],
              cell.data[i + 1],
              cell.data[i + 2],
              cell.data[i + 3],
            ]);
          }
        }
      }
    }
  }
  return encodePng(cv.w, cv.h, cv.data);
}

// ---------------------------------------------------------------------------
// 4. Illustrated 96x96 FF8 Portraits (Metallic Silver-Cyan SeeD HUD Frame)
// ---------------------------------------------------------------------------
/**
 * Handles generate ff8 portrait.
 * @param {string} id - ID.
 * @returns {*}
 */
export function generateFF8Portrait(id) {
  const cv = createCanvas(96, 96);
  // Dark cool-slate steel background gradient
  for (let y = 0; y < 96; y++) {
    for (let x = 0; x < 96; x++) {
      const border = x < 3 || x > 92 || y < 3 || y > 92;
      if (border) {
        const inner = x === 2 || x === 93 || y === 2 || y === 93;
        setPx(cv, x, y, inner ? [125, 211, 252, 255] : [148, 163, 184, 255]);
      } else {
        const bgTop = id === 'ifrit' ? [68, 22, 18, 255] : [24, 36, 56, 255];
        const bgBot = id === 'ifrit' ? [124, 42, 22, 255] : [52, 72, 102, 255];
        setPx(cv, x, y, mixColor(bgTop, bgBot, y / 96));
      }
    }
  }

  if (id === 'ifrit') {
    drawEllipse(cv, 48, 48, 34, 34, [244, 108, 30, 140]);
    drawEllipse(cv, 48, 78, 28, 18, [168, 44, 32, 255]);
    drawCircle(cv, 48, 46, 20, [154, 40, 30, 255], true);
    drawLine(cv, 36, 36, 16, 12, [44, 34, 38, 255], 6);
    drawLine(cv, 60, 36, 80, 12, [44, 34, 38, 255], 6);
    drawCircle(cv, 40, 44, 3, [255, 236, 98, 255], true);
    drawCircle(cv, 56, 44, 3, [255, 236, 98, 255], true);
    return encodePng(cv.w, cv.h, cv.data);
  }

  const cfg = CHAR_CONFIGS[id] || CHAR_CONFIGS.cadet_m;
  // Shoulders + jacket + collar
  drawEllipse(cv, 48, 86, 32, 20, cfg.jacket);
  if (cfg.shirt) fillRect(cv, 40, 70, 16, 22, cfg.shirt);
  if (cfg.collar) fillRect(cv, 34, 68, 28, 7, cfg.collar);

  // Neck + Face
  fillRect(cv, 42, 58, 12, 14, cfg.skin || [242, 206, 182, 255]);
  drawEllipse(cv, 48, 45, 17, 19, cfg.skin || [242, 206, 182, 255]);

  // Eyes & facial traits
  fillRect(cv, 39, 43, 4, 4, cfg.eyes || [56, 114, 168, 255]);
  fillRect(cv, 53, 43, 4, 4, cfg.eyes || [56, 114, 168, 255]);
  if (cfg.scar) drawLine(cv, 50, 34, 56, 49, [196, 84, 84, 230], 2);
  if (cfg.glasses) drawLine(cv, 36, 44, 60, 44, [212, 240, 255, 220], 2);
  if (cfg.tattoo) fillRect(cv, 36, 49, 4, 3, [192, 52, 54, 255]);

  // Iconic Hair
  drawEllipse(cv, 48, 30, 19, 11, cfg.hair);
  if (cfg.hairStyle === 'spiky') {
    drawLine(cv, 36, 26, 26, 16, cfg.hair, 5);
    drawLine(cv, 48, 22, 46, 12, cfg.hair, 5);
    drawLine(cv, 58, 25, 68, 15, cfg.hair, 5);
  } else if (cfg.hairStyle === 'long') {
    fillRect(cv, 27, 30, 7, 36, cfg.hair);
    fillRect(cv, 62, 30, 7, 36, cfg.hair);
  } else if (cfg.hairStyle === 'cowlick') {
    drawLine(cv, 46, 22, 34, 10, cfg.hair, 5);
    drawLine(cv, 52, 22, 62, 12, cfg.hair, 5);
  } else if (cfg.hairStyle === 'bob') {
    fillRect(cv, 26, 32, 7, 24, cfg.hair);
    fillRect(cv, 63, 32, 7, 24, cfg.hair);
  }

  return encodePng(cv.w, cv.h, cv.data);
}

// ---------------------------------------------------------------------------
// 5. Animated FF8 Interactive Props (96x64 = 2 frames of 48x64)
// ---------------------------------------------------------------------------
/**
 * Handles generate ff8 prop sheet.
 * @param {string} kind - Kind.
 * @returns {*}
 */
export function generateFF8PropSheet(kind) {
  const cv = createCanvas(96, 64);
  for (let f = 0; f < 2; f++) {
    const ox = f * 48;
    const cx = ox + 24;
    if (kind === 'draw_point') {
      // Swirling luminescent FF8 Draw Point plasma orb
      drawEllipse(cv, cx, 56, 10, 3, [64, 212, 248, 90]);
      const r = 11 + f * 2;
      drawCircle(cv, cx, 34, r + 4, [56, 189, 248, 85], true);
      drawCircle(cv, cx, 34, r, [125, 228, 255, 215], true);
      drawCircle(cv, cx, 34, 5, [242, 252, 255, 255], true);
      setPx(cv, cx - 9 + f * 3, 24, [212, 248, 255, 240]);
      setPx(cv, cx + 9 - f * 3, 44, [212, 248, 255, 240]);
    } else if (kind === 'save_point') {
      // Floating emerald-cyan diamond Save Point crystal
      drawEllipse(cv, cx, 56, 9, 3, [52, 211, 153, 95]);
      const bob = f * 2;
      for (let dy = -12; dy <= 12; dy++) {
        const halfW = Math.max(1, 10 - Math.abs(dy) * 0.8);
        fillRect(
          cv,
          cx - halfW,
          34 + dy - bob,
          halfW * 2,
          1,
          dy < 0 ? [110, 244, 212, 245] : [32, 178, 148, 245],
          true
        );
      }
      drawCircle(cv, cx - 2, 29 - bob, 2.5, [236, 255, 248, 255], true);
    } else if (kind === 'directory_kiosk') {
      fillRect(cv, cx - 10, 44, 20, 14, [96, 116, 138, 255]);
      fillRect(cv, cx - 7, 20, 14, 24, [152, 174, 196, 255]);
      fillRect(cv, cx - 5, 24 - f, 10, 12, [76, 224, 248, 235]);
    } else {
      // Subtle non-blocking zone transition chevron beacon
      drawEllipse(cv, cx, 48, 12, 4, [96, 224, 248, f === 0 ? 115 : 175]);
      drawLine(cv, cx - 6, 44 - f, cx, 38 - f, [168, 244, 255, 230], 2);
      drawLine(cv, cx + 6, 44 - f, cx, 38 - f, [168, 244, 255, 230], 2);
    }
  }
  return encodePng(cv.w, cv.h, cv.data);
}
