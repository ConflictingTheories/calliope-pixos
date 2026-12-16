/**
 * PixoSpritz Brand Pixel-Art & 3D Geometry Kit (Zero-dependency pure Node).
 *
 * Implements the PixoSpritz 2.5D HD visual contract across themed packs,
 * official UI packs, editor starter templates, and demo formalization:
 *   - Logical 32x32 tiles -> 2x crisp nearest-neighbor 64x64 (512x512 / 1024x512 atlases)
 *   - Logical 48x64 characters -> 2x crisp 96x128 (384x512 4x4 sheets, S/W/E/N)
 *   - Logical 24x32 props -> 2x crisp 48x64 (96x64 2-frame sheets)
 *   - Logical 48x48 portraits -> 2x crisp 96x96 framed busts
 *   - 48x48 9-slice ornamental dialogue frames
 *   - Top-left 45-degree key light + hue-shifted 5-tone ramps + #181224 ink outline
 *   - Watertight 3D tile geometry library (including CONSOLE_3D and CURB_N/S_3D)
 */
import zlib from 'node:zlib';

// ---------------------------------------------------------------------------
// PNG Codec & Inspection
// ---------------------------------------------------------------------------
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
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

export function encodeRgbaPng(w, h, rgba) {
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y += 1) {
    raw[y * (stride + 1)] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export function encodePngDataUri(w, h, rgba) {
  return `data:image/png;base64,${encodeRgbaPng(w, h, rgba).toString('base64')}`;
}

export function readPngDimensions(bufOrUri) {
  let buf = bufOrUri;
  if (typeof bufOrUri === 'string') {
    const b64 = bufOrUri.replace(/^data:image\/png;base64,/, '');
    buf = Buffer.from(b64, 'base64');
  }
  if (!buf || buf.length < 24 || buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) {
    return null;
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bytes: buf.length,
  };
}

// ---------------------------------------------------------------------------
// Color & Deterministic Noise Utilities
// ---------------------------------------------------------------------------
export const PIXOSPRITZ_INK = [24, 18, 36, 255]; // #181224

function clamp255(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

export function hexToRgba(hex, a = 255) {
  if (Array.isArray(hex)) {
    return [clamp255(hex[0]), clamp255(hex[1]), clamp255(hex[2]), clamp255(hex[3] ?? a)];
  }
  const clean = String(hex).replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
}

export function mixRgba(c1, c2, t, aOverride = null) {
  const a = hexToRgba(c1);
  const b = hexToRgba(c2);
  return [
    clamp255(a[0] + (b[0] - a[0]) * t),
    clamp255(a[1] + (b[1] - a[1]) * t),
    clamp255(a[2] + (b[2] - a[2]) * t),
    aOverride !== null ? clamp255(aOverride) : clamp255(a[3] + (b[3] - a[3]) * t),
  ];
}

/**
 * Generates a 6-step hue-shifted ramp following the PixoSpritz lighting rule:
 * shadows shift slightly cool/plum-indigo, highlights shift slightly warm/gold.
 */
export function makeHueShiftedRamp(baseHex) {
  const [r, g, b] = hexToRgba(baseHex);
  return {
    ink: PIXOSPRITZ_INK,
    shadow: [clamp255(r * 0.42 + 8), clamp255(g * 0.36 + 5), clamp255(b * 0.54 + 14), 255],
    dark: [clamp255(r * 0.68 + 4), clamp255(g * 0.64 + 3), clamp255(b * 0.78 + 10), 255],
    base: [r, g, b, 255],
    light: [
      clamp255(r + (255 - r) * 0.34 + 8),
      clamp255(g + (255 - g) * 0.32 + 5),
      clamp255(b + (255 - b) * 0.2),
      255,
    ],
    hi: [
      clamp255(r + (255 - r) * 0.66 + 10),
      clamp255(g + (255 - g) * 0.64 + 8),
      clamp255(b + (255 - b) * 0.48),
      255,
    ],
  };
}

export function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function hash2(x, y, seed = 17) {
  let n =
    Math.imul(Math.floor(x) + 131, 374761393) +
    Math.imul(Math.floor(y) + 97, 668265263) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

// ---------------------------------------------------------------------------
// Logical Pixel Canvas + 2x Nearest-Neighbor Upscaler
// ---------------------------------------------------------------------------
export class PixelSheet {
  constructor(w, h, bgHex = null) {
    this.w = w;
    this.h = h;
    this.buf = new Uint8Array(w * h * 4);
    if (bgHex) {
      const bg = hexToRgba(bgHex, 255);
      for (let i = 0; i < w * h; i += 1) {
        this.buf[i * 4] = bg[0];
        this.buf[i * 4 + 1] = bg[1];
        this.buf[i * 4 + 2] = bg[2];
        this.buf[i * 4 + 3] = bg[3];
      }
    }
  }

  region(ox, oy, rw, rh) {
    const px = (x, y, col, a = 255) => {
      const ix = Math.round(x);
      const iy = Math.round(y);
      if (ix < 0 || ix >= rw || iy < 0 || iy >= rh) return;
      const gx = ox + ix;
      const gy = oy + iy;
      if (gx < 0 || gx >= this.w || gy < 0 || gy >= this.h) return;
      const [r, g, b, alpha] = Array.isArray(col) ? col : hexToRgba(col, a);
      const effA = alpha ?? 255;
      if (effA <= 0) return;
      const idx = (gy * this.w + gx) * 4;
      if (effA >= 255 || this.buf[idx + 3] === 0) {
        this.buf[idx] = clamp255(r);
        this.buf[idx + 1] = clamp255(g);
        this.buf[idx + 2] = clamp255(b);
        this.buf[idx + 3] = clamp255(effA);
      } else {
        const inv = 255 - effA;
        this.buf[idx] = clamp255((r * effA + this.buf[idx] * inv) / 255);
        this.buf[idx + 1] = clamp255((g * effA + this.buf[idx + 1] * inv) / 255);
        this.buf[idx + 2] = clamp255((b * effA + this.buf[idx + 2] * inv) / 255);
        this.buf[idx + 3] = clamp255(Math.min(255, this.buf[idx + 3] + effA * (1 - this.buf[idx + 3] / 255)));
      }
    };

    const getPx = (x, y) => {
      const ix = Math.round(x);
      const iy = Math.round(y);
      if (ix < 0 || ix >= rw || iy < 0 || iy >= rh) return [0, 0, 0, 0];
      const idx = ((oy + iy) * this.w + (ox + ix)) * 4;
      return [this.buf[idx], this.buf[idx + 1], this.buf[idx + 2], this.buf[idx + 3]];
    };

    const rect = (x, y, w, h, col, a = 255) => {
      const x0 = Math.round(x);
      const y0 = Math.round(y);
      const iw = Math.round(w);
      const ih = Math.round(h);
      for (let dy = 0; dy < ih; dy += 1) {
        for (let dx = 0; dx < iw; dx += 1) px(x0 + dx, y0 + dy, col, a);
      }
    };

    const border = (x, y, w, h, col, a = 255) => {
      const x0 = Math.round(x);
      const y0 = Math.round(y);
      const iw = Math.round(w);
      const ih = Math.round(h);
      for (let dx = 0; dx < iw; dx += 1) {
        px(x0 + dx, y0, col, a);
        px(x0 + dx, y0 + ih - 1, col, a);
      }
      for (let dy = 0; dy < ih; dy += 1) {
        px(x0, y0 + dy, col, a);
        px(x0 + iw - 1, y0 + dy, col, a);
      }
    };

    const bevelRect = (x, y, w, h, ramp) => {
      rect(x, y, w, h, ramp.base);
      // Top-left 45-degree key light highlight
      for (let dx = 0; dx < w - 1; dx += 1) px(x + dx, y, ramp.light);
      for (let dy = 0; dy < h - 1; dy += 1) px(x, y + dy, ramp.light);
      px(x, y, ramp.hi);
      px(x + 1, y, ramp.hi);
      px(x, y + 1, ramp.hi);
      // Bottom-right shadow edge
      for (let dx = 1; dx < w; dx += 1) px(x + dx, y + h - 1, ramp.shadow);
      for (let dy = 1; dy < h; dy += 1) px(x + w - 1, y + dy, ramp.shadow);
    };

    const ditherRect = (x, y, w, h, c1, c2) => {
      for (let dy = 0; dy < h; dy += 1) {
        for (let dx = 0; dx < w; dx += 1) {
          px(x + dx, y + dy, ((dx + dy) & 1) === 0 ? c1 : c2);
        }
      }
    };

    const circle = (cx, cy, r, col, a = 255) => {
      for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y += 1) {
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x += 1) {
          if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) px(x, y, col, a);
        }
      }
    };

    const ring = (cx, cy, rInner, rOuter, col, a = 255) => {
      for (let y = Math.floor(cy - rOuter); y <= Math.ceil(cy + rOuter); y += 1) {
        for (let x = Math.floor(cx - rOuter); x <= Math.ceil(cx + rOuter); x += 1) {
          const d2 = (x - cx) ** 2 + (y - cy) ** 2;
          if (d2 >= rInner * rInner && d2 <= rOuter * rOuter) px(x, y, col, a);
        }
      }
    };

    const ellipse = (cx, cy, rx, ry, col, a = 255) => {
      const rxi = Math.max(0.5, rx);
      const ryi = Math.max(0.5, ry);
      for (let y = Math.floor(cy - ryi); y <= Math.ceil(cy + ryi); y += 1) {
        for (let x = Math.floor(cx - rxi); x <= Math.ceil(cx + rxi); x += 1) {
          const nx = (x - cx) / rxi;
          const ny = (y - cy) / ryi;
          if (nx * nx + ny * ny <= 1.0) px(x, y, col, a);
        }
      }
    };

    const line = (x0, y0, x1, y1, col, a = 255) => {
      let ix0 = Math.round(x0);
      let iy0 = Math.round(y0);
      const ix1 = Math.round(x1);
      const iy1 = Math.round(y1);
      const dx = Math.abs(ix1 - ix0);
      const dy = Math.abs(iy1 - iy0);
      const sx = ix0 < ix1 ? 1 : -1;
      const sy = iy0 < iy1 ? 1 : -1;
      let err = dx - dy;
      while (true) {
        px(ix0, iy0, col, a);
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
    };

    const applyOutline = (inkCol = PIXOSPRITZ_INK, { minY = 0, maxY = rh - 1 } = {}) => {
      const points = [];
      for (let y = minY; y <= maxY; y += 1) {
        for (let x = 0; x < rw; x += 1) {
          const c = getPx(x, y);
          if (c[3] > 200) continue;
          const hasNeighbor =
            getPx(x - 1, y)[3] > 200 ||
            getPx(x + 1, y)[3] > 200 ||
            getPx(x, y - 1)[3] > 200 ||
            getPx(x, y + 1)[3] > 200;
          if (hasNeighbor) points.push([x, y]);
        }
      }
      for (const [x, y] of points) px(x, y, inkCol);
    };

    return {
      px,
      getPx,
      rect,
      border,
      bevelRect,
      ditherRect,
      circle,
      ring,
      ellipse,
      line,
      applyOutline,
      w: rw,
      h: rh,
    };
  }

  toUpscaledRgba(scale = 2) {
    if (scale === 1) return this.buf;
    const outW = this.w * scale;
    const outH = this.h * scale;
    const out = new Uint8Array(outW * outH * 4);
    for (let y = 0; y < this.h; y += 1) {
      for (let x = 0; x < this.w; x += 1) {
        const src = (y * this.w + x) * 4;
        for (let dy = 0; dy < scale; dy += 1) {
          for (let dx = 0; dx < scale; dx += 1) {
            const dst = ((y * scale + dy) * outW + (x * scale + dx)) * 4;
            out[dst] = this.buf[src];
            out[dst + 1] = this.buf[src + 1];
            out[dst + 2] = this.buf[src + 2];
            out[dst + 3] = this.buf[src + 3];
          }
        }
      }
    }
    return out;
  }

  toPngBuffer(scale = 1) {
    return encodeRgbaPng(this.w * scale, this.h * scale, this.toUpscaledRgba(scale));
  }

  toPngBuffer2x() {
    return this.toPngBuffer(2);
  }

  toPngDataUri(scale = 1) {
    return encodePngDataUri(this.w * scale, this.h * scale, this.toUpscaledRgba(scale));
  }

  toPngDataUri2x() {
    return this.toPngDataUri(2);
  }
}

/**
 * Creates a logical tile atlas (default 8x8 tiles of 32x32 -> 512x512 2x crisp).
 */
export function createTileAtlas(cols = 8, rows = 8, tileLogicalPx = 32, bgHex = '#181224') {
  const sheet = new PixelSheet(cols * tileLogicalPx, rows * tileLogicalPx, bgHex);
  return {
    tileContext(col, row) {
      return sheet.region(col * tileLogicalPx, row * tileLogicalPx, tileLogicalPx, tileLogicalPx);
    },
    toPngBuffer2x: () => sheet.toPngBuffer2x(),
    toPngDataUri2x: () => sheet.toPngDataUri2x(),
  };
}

// ---------------------------------------------------------------------------
// Brand-Consistent 32x32 Logical Tile Renderers (Top-Left 45 deg Key Light)
// ---------------------------------------------------------------------------
export function drawAshlarStone(ctx, pal, seed, { mossy = false, checker = false, cracked = false } = {}) {
  const rng = makeRng(seed);
  ctx.rect(0, 0, 32, 32, pal.base);
  if (checker) {
    for (let y = 0; y < 32; y += 8) {
      for (let x = 0; x < 32; x += 8) {
        const alt = ((x / 8 + y / 8) & 1) === 1;
        ctx.rect(x, y, 8, 8, alt ? pal.dark : pal.light);
        ctx.border(x, y, 8, 8, pal.shadow);
        ctx.px(x + 1, y + 1, alt ? pal.base : pal.hi);
        ctx.px(x + 2, y + 1, alt ? pal.base : pal.hi);
        ctx.px(x + 1, y + 2, alt ? pal.base : pal.hi);
      }
    }
    return;
  }
  const rows = [0, 8, 16, 24];
  rows.forEach((ry, ri) => {
    const offset = ri % 2 === 0 ? 0 : 8;
    for (let bx = -8; bx < 32; bx += 16) {
      const x = Math.max(0, bx + offset);
      const w = Math.min(32, bx + offset + 16) - x;
      if (w <= 0) continue;
      const fill = rng() > 0.55 ? pal.light : rng() > 0.2 ? pal.base : pal.dark;
      ctx.rect(x, ry, w, 8, fill);
      ctx.border(x, ry, w, 8, pal.shadow);
      for (let dx = 1; dx < w - 1; dx += 1) ctx.px(x + dx, ry + 1, pal.hi);
      ctx.px(x + 1, ry + 2, pal.light);
      if (rng() > 0.45 && w > 4) {
        const sx = x + 2 + Math.floor(rng() * (w - 4));
        ctx.px(sx, ry + 4, pal.dark);
        ctx.px(sx + 1, ry + 5, pal.hi);
      }
    }
  });
  if (cracked) {
    ctx.line(6, 5, 13, 12, pal.shadow);
    ctx.line(13, 12, 11, 20, pal.shadow);
    ctx.line(13, 12, 22, 16, pal.shadow);
  }
  if (mossy) {
    for (let i = 0; i < 36; i += 1) {
      const mx = Math.floor(rng() * 30) + 1;
      const my = Math.floor(rng() * 30) + 1;
      if (my % 8 <= 2 || mx % 16 <= 2 || rng() > 0.72) {
        ctx.px(mx, my, pal.altAccent || pal.accent);
        if (rng() > 0.45) ctx.px(mx + 1, my, pal.altLight || pal.accentHi || pal.light);
      }
    }
  }
}

export function drawMeadowGrass(ctx, pal, seed, { flowers = false, dirtPath = false } = {}) {
  const rng = makeRng(seed);
  ctx.rect(0, 0, 32, 32, pal.base);
  for (let y = 0; y < 32; y += 2) {
    for (let x = 0; x < 32; x += 2) {
      const n = hash2(x, y, seed);
      if (n > 0.7) ctx.rect(x, y, 2, 2, pal.light);
      else if (n < 0.25) ctx.rect(x, y, 2, 2, pal.dark);
    }
  }
  // Tufted grass blades with top-left warm tip
  for (let i = 0; i < 34; i += 1) {
    const gx = 1 + Math.floor(rng() * 29);
    const gy = 2 + Math.floor(rng() * 28);
    ctx.px(gx, gy, pal.dark);
    ctx.px(gx, gy - 1, pal.light);
    if (rng() > 0.45) ctx.px(gx - 1, gy - 1, pal.hi);
    if (rng() > 0.65) ctx.px(gx + 1, gy, pal.shadow);
  }
  if (dirtPath) {
    ctx.rect(6, 0, 20, 32, pal.altAccent || '#8c6239');
    for (let i = 0; i < 65; i += 1) {
      const x = 7 + Math.floor(rng() * 18);
      const y = Math.floor(rng() * 32);
      ctx.px(x, y, rng() > 0.5 ? pal.altLight || pal.hi : pal.shadow);
    }
    for (let y = 0; y < 32; y += 1) {
      const wobble = (y % 4 === 0 ? 1 : 0);
      ctx.px(6 + wobble, y, pal.dark);
      ctx.px(25 - wobble, y, pal.dark);
      if (y % 3 === 0) ctx.px(7 + wobble, y, pal.light);
    }
  }
  if (flowers) {
    const spots = [
      [6, 7],
      [22, 10],
      [11, 23],
      [25, 24],
    ];
    for (const [fx, fy] of spots) {
      ctx.px(fx, fy, '#fbbf24');
      ctx.px(fx - 1, fy, pal.accentHi);
      ctx.px(fx + 1, fy, pal.accent);
      ctx.px(fx, fy - 1, pal.accentHi);
      ctx.px(fx, fy + 1, pal.accent);
    }
  }
}

export function drawSciFiPlate(ctx, pal, seed, { conduit = false, grate = false, glow = false } = {}) {
  const rng = makeRng(seed);
  ctx.rect(0, 0, 32, 32, pal.base);
  ctx.border(0, 0, 32, 32, pal.shadow);
  // Top-left bevel
  for (let i = 1; i < 31; i += 1) {
    ctx.px(i, 1, pal.light);
    ctx.px(1, i, pal.light);
  }
  ctx.px(1, 1, pal.hi);
  // Brushed horizontal grain
  for (let i = 0; i < 24; i += 1) {
    const gx = 3 + Math.floor(rng() * 24);
    const gy = 3 + Math.floor(rng() * 26);
    ctx.rect(gx, gy, 3, 1, rng() > 0.5 ? pal.light : pal.dark);
  }
  // Corner rivets
  for (const [rx, ry] of [
    [3, 3],
    [28, 3],
    [3, 28],
    [28, 28],
  ]) {
    ctx.px(rx, ry, pal.shadow);
    ctx.px(rx - 1, ry - 1, pal.hi);
  }
  if (grate) {
    ctx.rect(5, 5, 22, 22, pal.shadow);
    for (let y = 6; y < 26; y += 3) {
      ctx.rect(6, y, 20, 2, pal.dark);
      ctx.rect(6, y, 20, 1, pal.light);
    }
    return;
  }
  if (conduit) {
    ctx.rect(0, 12, 32, 8, pal.shadow);
    ctx.rect(0, 14, 32, 4, pal.accent);
    ctx.rect(0, 15, 32, 2, pal.accentHi);
    for (let x = 4; x < 32; x += 8) {
      ctx.rect(x, 11, 2, 10, pal.light);
      ctx.px(x, 11, pal.hi);
    }
  } else if (glow) {
    ctx.border(6, 6, 20, 20, pal.accent);
    ctx.border(7, 7, 18, 18, pal.accentHi);
    ctx.rect(10, 10, 12, 12, pal.dark);
    ctx.circle(16, 16, 4, pal.accent);
    ctx.circle(15, 15, 2, pal.accentHi);
  } else {
    ctx.rect(6, 15, 20, 2, pal.dark);
    ctx.rect(15, 6, 2, 20, pal.dark);
    ctx.rect(6, 14, 20, 1, pal.light);
  }
}

// ---------------------------------------------------------------------------
// Urban Tileset Primitives (Asphalt, Crosswalk, Sidewalk Curb, Shopfront, Neon)
// ---------------------------------------------------------------------------
export function drawUrbanAsphalt(ctx, pal, seed, { wet = false, lane = false, crosswalk = false } = {}) {
  const rng = makeRng(seed);
  ctx.rect(0, 0, 32, 32, pal.dark);
  for (let y = 0; y < 32; y += 1) {
    for (let x = 0; x < 32; x += 1) {
      const n = hash2(x, y, seed);
      if (n > 0.82) ctx.px(x, y, pal.base);
      else if (n < 0.18) ctx.px(x, y, pal.shadow);
    }
  }
  if (lane) {
    ctx.rect(0, 14, 10, 3, pal.altLight || '#fbbf24');
    ctx.rect(18, 14, 10, 3, pal.altLight || '#fbbf24');
    ctx.rect(0, 14, 10, 1, pal.hi);
    ctx.rect(18, 14, 10, 1, pal.hi);
  }
  if (crosswalk) {
    for (let y = 2; y < 30; y += 8) {
      ctx.rect(3, y, 26, 5, '#e2e8f0');
      ctx.rect(3, y, 26, 1, '#ffffff');
      ctx.rect(3, y + 4, 26, 1, pal.light);
      // Tire scuff wear
      for (let i = 0; i < 6; i += 1) {
        const wx = 5 + Math.floor(rng() * 22);
        ctx.px(wx, y + Math.floor(rng() * 5), pal.base);
      }
    }
  }
  if (wet) {
    ctx.ellipse(16, 16, 9, 5, pal.shadow);
    ctx.ellipse(15, 15, 7, 3, pal.base);
    ctx.line(11, 15, 19, 15, pal.accent, 180);
    ctx.line(12, 16, 17, 16, pal.accentHi, 160);
  }
}

export function drawUrbanSidewalkCurb(ctx, pal, seed, { curbEdge = false } = {}) {
  ctx.rect(0, 0, 32, 32, pal.light);
  for (let y = 0; y < 32; y += 16) {
    for (let x = 0; x < 32; x += 16) {
      ctx.rect(x + 1, y + 1, 14, 14, pal.base);
      ctx.border(x, y, 16, 16, pal.dark);
      for (let i = 1; i < 15; i += 1) {
        ctx.px(x + i, y + 1, pal.hi);
        ctx.px(x + 1, y + i, pal.hi);
      }
    }
  }
  for (let i = 0; i < 18; i += 1) {
    const sx = Math.floor(hash2(i, 1, seed) * 30) + 1;
    const sy = Math.floor(hash2(i, 2, seed) * 30) + 1;
    ctx.px(sx, sy, pal.dark);
  }
  if (curbEdge) {
    // 5px crisp 0.15m visual curb step at bottom
    ctx.rect(0, 25, 32, 5, pal.hi);
    ctx.rect(0, 26, 32, 2, pal.light);
    ctx.rect(0, 29, 32, 3, pal.shadow);
  }
}

export function drawUrbanShopfront(ctx, pal, seed, { neon = false, frame = 0 } = {}) {
  ctx.rect(0, 0, 32, 32, pal.base);
  // Piers
  ctx.rect(0, 0, 4, 32, pal.light);
  ctx.rect(28, 0, 4, 32, pal.dark);
  ctx.rect(0, 0, 32, 4, pal.hi);
  // Awning
  for (let x = 3; x < 29; x += 4) {
    ctx.rect(x, 5, 2, 5, pal.altAccent || '#ff6b9d');
    ctx.rect(x + 2, 5, 2, 5, '#ececf1');
  }
  ctx.rect(3, 10, 26, 2, pal.shadow);
  // Lit interior shop window
  ctx.rect(5, 12, 22, 16, pal.shadow);
  ctx.rect(6, 13, 20, 14, pal.dark);
  ctx.rect(7, 14, 18, 8, pal.accent, 150);
  ctx.line(7, 14, 13, 20, pal.accentHi);
  ctx.rect(0, 28, 32, 4, pal.shadow);
  if (neon) {
    const glowCol = frame % 2 === 0 ? pal.accentHi : pal.altAccent || '#ff6b9d';
    ctx.border(7, 6, 18, 5, glowCol);
    ctx.rect(9, 8, 14, 1, '#ffffff');
  }
}

export function drawStairs(ctx, pal, dir) {
  ctx.rect(0, 0, 32, 32, pal.dark);
  for (let i = 0; i < 4; i += 1) {
    const start = i * 8;
    if (dir === 'N' || dir === 'S') {
      const y = dir === 'N' ? 24 - start : start;
      ctx.rect(0, y, 32, 8, pal.base);
      ctx.rect(0, y, 32, 2, pal.hi);
      ctx.rect(0, y + 6, 32, 2, pal.shadow);
      ctx.rect(1, y + 2, 30, 3, pal.light);
    } else {
      const x = dir === 'W' ? 24 - start : start;
      ctx.rect(x, 0, 8, 32, pal.base);
      ctx.rect(x, 0, 2, 32, pal.hi);
      ctx.rect(x + 6, 0, 2, 32, pal.shadow);
      ctx.rect(x + 2, 1, 3, 30, pal.light);
    }
  }
}

export function drawAnimatedWaterOrEnergy(ctx, pal, frame, kind) {
  ctx.rect(0, 0, 32, 32, pal.dark);
  const shift = frame * 4;
  if (kind === 'stars') {
    for (let y = 0; y < 32; y += 2) {
      for (let x = 0; x < 32; x += 2) {
        if ((x + y + shift) % 12 === 0) ctx.rect(x, y, 2, 2, pal.base, 140);
      }
    }
    for (let i = 0; i < 14; i += 1) {
      const sx = ((i * 11 + frame * 3) % 30) + 1;
      const sy = ((i * 7 + 5) % 30) + 1;
      const bright = (i + frame) % 3 === 0;
      ctx.px(sx, sy, bright ? pal.accentHi : pal.accent);
      if (bright) {
        ctx.px(sx - 1, sy, pal.accent, 150);
        ctx.px(sx + 1, sy, pal.accent, 150);
      }
    }
    return;
  }
  if (kind === 'neon') {
    drawUrbanAsphalt(ctx, pal, 420 + frame, { wet: true });
    const col = frame % 2 === 0 ? pal.accent : pal.altAccent || '#ff6b9d';
    ctx.rect(4, 13, 24, 5, pal.shadow);
    ctx.border(4, 13, 24, 5, col);
    ctx.rect(6 + (frame % 4) * 3, 15, 10, 1, pal.accentHi);
    return;
  }
  for (let y = 0; y < 32; y += 1) {
    for (let x = 0; x < 32; x += 1) {
      const wave = Math.sin((x + shift) * 0.4 + Math.cos((y + shift) * 0.35));
      if (wave > 0.65) ctx.px(x, y, pal.accentHi);
      else if (wave > 0.1) ctx.px(x, y, pal.accent);
      else if (wave > -0.4) ctx.px(x, y, pal.base);
      else ctx.px(x, y, pal.dark);
    }
  }
}

export function drawPillarTexture(ctx, pal, broken = false) {
  ctx.rect(0, 0, 32, 32, pal.dark);
  ctx.rect(2, 0, 28, 32, pal.base);
  for (let x = 5; x <= 25; x += 5) {
    ctx.rect(x, 0, 2, 32, pal.light);
    ctx.rect(x + 2, 0, 1, 32, pal.shadow);
  }
  ctx.rect(0, 0, 32, 4, pal.hi);
  ctx.rect(0, 28, 32, 4, pal.shadow);
  if (broken) {
    for (let x = 0; x < 32; x += 1) {
      const cut = 10 + ((x * 7) % 6);
      ctx.rect(x, 0, 1, cut, pal.shadow);
    }
  }
}

export function drawStainedGlass(ctx, pal) {
  ctx.rect(0, 0, 32, 32, pal.shadow);
  ctx.border(1, 1, 30, 30, pal.light);
  const colors = [pal.accent, pal.accentHi, pal.altAccent || pal.hi, pal.base];
  for (let y = 3; y < 29; y += 1) {
    for (let x = 3; x < 29; x += 1) {
      const dx = Math.abs(x - 15.5);
      const dy = Math.abs(y - 15.5);
      const d = Math.sqrt(dx * dx + dy * dy);
      if (Math.abs(dx - dy) < 0.8 || Math.abs(x - 15.5) < 0.8 || Math.abs(y - 15.5) < 0.8) {
        ctx.px(x, y, pal.shadow);
      } else {
        ctx.px(x, y, colors[Math.floor(d / 4) % colors.length]);
      }
    }
  }
  ctx.ring(15.5, 15.5, 11, 13, pal.shadow);
  ctx.circle(15.5, 15.5, 3, pal.accentHi);
}

export function drawRunePad(ctx, pal) {
  ctx.rect(0, 0, 32, 32, pal.dark);
  ctx.border(1, 1, 30, 30, pal.light);
  ctx.ring(15.5, 15.5, 9, 12, pal.accent);
  ctx.ring(15.5, 15.5, 10, 11, pal.accentHi);
  ctx.ring(15.5, 15.5, 4, 6, pal.accent);
  ctx.circle(15.5, 15.5, 2, pal.accentHi);
  for (const [rx, ry] of [
    [15, 3],
    [15, 27],
    [3, 15],
    [27, 15],
  ]) {
    ctx.rect(rx, ry, 2, 2, pal.accentHi);
  }
}

export function drawGearTile(ctx, pal, frame) {
  ctx.rect(0, 0, 32, 32, pal.shadow);
  ctx.border(1, 1, 30, 30, pal.dark);
  const angleOffset = (frame * Math.PI) / 8;
  for (let i = 0; i < 8; i += 1) {
    const a = angleOffset + (i * Math.PI) / 4;
    const tx = Math.round(15.5 + Math.cos(a) * 11);
    const ty = Math.round(15.5 + Math.sin(a) * 11);
    ctx.rect(tx - 1, ty - 1, 3, 3, pal.accent);
  }
  ctx.ring(15.5, 15.5, 6, 10, pal.accent);
  ctx.ring(15.5, 15.5, 7, 9, pal.accentHi);
  ctx.circle(15.5, 15.5, 3, pal.light);
  ctx.circle(15.5, 15.5, 1, pal.shadow);
}

export function drawCrystalTile(ctx, pal) {
  ctx.rect(0, 0, 32, 32, pal.dark);
  for (let y = 4; y < 28; y += 1) {
    const halfW = y < 14 ? Math.max(1, Math.floor((y - 3) * 0.8)) : Math.max(1, Math.floor((28 - y) * 0.65));
    for (let x = 16 - halfW; x <= 16 + halfW; x += 1) {
      const shade = x < 16 ? pal.accentHi : x === 16 ? pal.hi : pal.accent;
      ctx.px(x, y, shade);
    }
  }
  ctx.rect(10, 26, 12, 4, pal.light);
  ctx.border(10, 26, 12, 4, pal.shadow);
}

export function drawPipeTile(ctx, pal, vertical = false) {
  ctx.rect(0, 0, 32, 32, pal.dark);
  if (vertical) {
    ctx.rect(10, 0, 12, 32, pal.base);
    ctx.rect(12, 0, 3, 32, pal.hi);
    ctx.rect(19, 0, 3, 32, pal.shadow);
    ctx.rect(8, 12, 16, 4, pal.accent);
    ctx.rect(8, 13, 16, 1, pal.accentHi);
  } else {
    ctx.rect(0, 10, 32, 12, pal.base);
    ctx.rect(0, 12, 32, 3, pal.hi);
    ctx.rect(0, 19, 32, 3, pal.shadow);
    ctx.rect(12, 8, 4, 16, pal.accent);
    ctx.rect(13, 8, 1, 16, pal.accentHi);
  }
}

/**
 * Cross-Genre Unified Interactive Container / Chest rule:
 * Same bounding box, bevel, latch silhouette, and interactive highlight rim
 * across Fantasy, Sci-Fi, and Urban themes; only material/palette swaps!
 */
export function drawUnifiedChestTile(ctx, pal, { open = false, style = 'fantasy' } = {}) {
  ctx.rect(0, 0, 32, 32, pal.shadow);
  const bodyCol = style === 'scifi' ? pal.light : pal.base;
  const trimCol = style === 'urban' ? '#fbbf24' : pal.accent;
  ctx.rect(4, 12, 24, 16, bodyCol);
  ctx.border(4, 12, 24, 16, pal.dark);
  ctx.rect(4, open ? 5 : 9, 24, 6, pal.hi);
  ctx.border(4, open ? 5 : 9, 24, 6, pal.dark);
  if (open) ctx.rect(6, 11, 20, 4, pal.accentHi);
  ctx.rect(13, 13, 6, 5, trimCol);
  ctx.rect(15, 14, 2, 3, pal.accentHi);
}

export function drawHoloConsoleTile(ctx, pal, frame = 0) {
  ctx.rect(0, 0, 32, 32, pal.shadow);
  // Chassis
  ctx.rect(5, 8, 22, 20, pal.base);
  ctx.border(5, 8, 22, 20, pal.dark);
  ctx.rect(6, 9, 20, 2, pal.hi);
  // Crisp pixel-art screen graphic
  ctx.rect(7, 11, 18, 10, '#0a0a12');
  ctx.border(7, 11, 18, 10, pal.accent);
  const barW = 6 + ((frame * 4) % 10);
  ctx.rect(9, 13, barW, 2, pal.accentHi);
  ctx.rect(9, 16, 12, 1, pal.accent);
  ctx.rect(9, 18, 8, 1, pal.altAccent || '#ff6b9d');
  // Keyboard deck
  ctx.rect(7, 23, 18, 3, pal.light);
  ctx.px(9, 24, pal.accentHi);
  ctx.px(13, 24, pal.accentHi);
}

export function drawTorch(ctx, pal, frame) {
  ctx.rect(0, 0, 32, 32, pal.shadow);
  ctx.rect(14, 16, 4, 14, pal.base);
  ctx.rect(12, 14, 8, 3, pal.light);
  const sway = frame % 2 === 0 ? 0 : 1;
  ctx.circle(16 + sway, 10, 5, pal.accent);
  ctx.circle(16, 11, 3, pal.accentHi);
  ctx.px(16 - sway, 5, pal.accentHi);
}

export function drawBridge(ctx, pal, wood = false) {
  ctx.rect(0, 0, 32, 32, pal.shadow);
  for (let x = 0; x < 32; x += wood ? 4 : 8) {
    ctx.rect(x, 2, wood ? 3 : 7, 28, pal.base);
    ctx.rect(x, 2, 1, 28, pal.hi);
    ctx.rect(x, 2, wood ? 3 : 7, 2, pal.light);
  }
  ctx.rect(0, 0, 32, 3, pal.light);
  ctx.rect(0, 29, 32, 3, pal.light);
}

export function drawWallFace(ctx, pal, seed, style) {
  if (style === 'scifi' || style === 'magitek') {
    drawSciFiPlate(ctx, pal, seed, { conduit: true });
    return;
  }
  if (style === 'urban') {
    drawUrbanShopfront(ctx, pal, seed, { neon: true });
    return;
  }
  if (style === 'cliff' || style === 'jungle') {
    const rng = makeRng(seed);
    ctx.rect(0, 0, 32, 32, pal.altAccent || '#6e5240');
    ctx.rect(0, 0, 32, 6, pal.base);
    ctx.rect(0, 5, 32, 2, pal.dark);
    for (let y = 7; y < 32; y += 5) {
      for (let x = 0; x < 32; x += 8) {
        ctx.rect(x, y, 7, 4, rng() > 0.5 ? pal.altAccent || pal.base : pal.shadow);
      }
    }
    for (const vx of [5, 14, 24]) {
      const len = 10 + Math.floor(rng() * 14);
      for (let vy = 4; vy < len; vy += 1) ctx.px(vx, vy, pal.light);
    }
    return;
  }
  drawAshlarStone(ctx, pal, seed, { mossy: style === 'ruins', cracked: style === 'ruins' });
}

export function drawGeoPanelTile(ctx, basePal, geoHex) {
  const ramp = makeHueShiftedRamp(geoHex);
  ctx.rect(0, 0, 32, 32, basePal.dark);
  ctx.bevelRect(2, 2, 28, 28, ramp);
  ctx.border(4, 4, 24, 24, ramp.shadow);
  ctx.rect(6, 6, 20, 20, ramp.light);
  ctx.ditherRect(8, 8, 16, 16, ramp.base, ramp.light);
  ctx.rect(12, 12, 8, 8, ramp.hi);
  ctx.px(13, 13, '#ffffff');
}

// ---------------------------------------------------------------------------
// Brand-Consistent 48x64 -> 96x128 Character Sprite Sheet Renderer
// ---------------------------------------------------------------------------
const CHARACTER_ARCHETYPES = {
  hero: {
    skin: '#f2c19d',
    hair: '#4ecdc4',
    tunic: '#3b82f6',
    trim: '#fbbf24',
    pants: '#28324a',
    boots: '#3d281f',
    cape: '#1e3a8a',
    hat: 'none',
    weapon: 'blade',
  },
  ranger: {
    skin: '#eec09d',
    hair: '#8c4a2b',
    tunic: '#3d7a47',
    trim: '#d9a441',
    pants: '#3a2e25',
    boots: '#2d1e16',
    cape: '#244f2c',
    hat: 'hood',
    weapon: 'bow',
  },
  vanguard: {
    skin: '#e8b694',
    hair: '#323a4d',
    tunic: '#9ca3af',
    trim: '#ef4444',
    pants: '#262b38',
    boots: '#1f2937',
    cape: '#b91c1c',
    hat: 'helm',
    weapon: 'blade',
  },
  elder: {
    skin: '#eac1a4',
    hair: '#e5e7eb',
    tunic: '#6d4aff',
    trim: '#fbbf24',
    pants: '#312e81',
    boots: '#3a281d',
    cape: '#4c1d95',
    hat: 'hood',
    weapon: 'staff',
  },
  guide: {
    skin: '#f5ccb0',
    hair: '#ff6b9d',
    tunic: '#4ecdc4',
    trim: '#fef08a',
    pants: '#1e293b',
    boots: '#334155',
    cape: '#0f766e',
    hat: 'circlet',
    weapon: 'lantern',
  },
  npc: {
    skin: '#efc2a0',
    hair: '#b45309',
    tunic: '#d97706',
    trim: '#fde68a',
    pants: '#44403c',
    boots: '#292524',
    cape: 'none',
    hat: 'none',
    weapon: 'none',
  },
  artist: {
    skin: '#f0c4a3',
    hair: '#7c3aed',
    tunic: '#ec4899',
    trim: '#4ecdc4',
    pants: '#1e1b4b',
    boots: '#312e81',
    cape: 'none',
    hat: 'beret',
    weapon: 'staff',
  },
  starfighter: {
    skin: '#e6f4ff',
    hair: '#4ecdc4',
    tunic: '#38bdf8',
    trim: '#fbbf24',
    pants: '#1e293b',
    boots: '#0f172a',
    cape: 'thruster',
    hat: 'visor',
    weapon: 'blaster',
  },
  courier: {
    skin: '#efc3a4',
    hair: '#1e293b',
    tunic: '#22d3ee',
    trim: '#ff6b9d',
    pants: '#18181b',
    boots: '#27272a',
    cape: '#0e7490',
    hat: 'visor',
    weapon: 'holopad',
  },
};

function drawCharacterFrame(ctx, opts, dir, frame) {
  const bob = frame === 1 || frame === 3 ? -1 : 0;
  const stride = frame === 1 ? -1 : frame === 3 ? 1 : 0;
  const cx = 24;
  const footY = 58 + bob;

  const skinR = makeHueShiftedRamp(opts.skin);
  const hairR = makeHueShiftedRamp(opts.hair);
  const tunicR = makeHueShiftedRamp(opts.tunic);
  const trimR = makeHueShiftedRamp(opts.trim);
  const pantsR = makeHueShiftedRamp(opts.pants);
  const bootsR = makeHueShiftedRamp(opts.boots);
  const capeR = opts.cape && opts.cape !== 'none' ? makeHueShiftedRamp(opts.cape) : null;

  // Grounded shadow (drawn directly at y = 58, un-outlined)
  ctx.ellipse(cx, 59, 8, 2.4, [14, 10, 22, 130]);

  if (opts.archetype === 'starfighter') {
    // Sleek 2.5HD starfighter ship sprite facing direction, still crisp 48x64 -> 96x128
    const shiftY = bob;
    const hull = tunicR;
    const wing = pantsR;
    const glow = trimR;
    if (dir === 'N' || dir === 'S') {
      const noseY = dir === 'N' ? 16 + shiftY : 48 + shiftY;
      const tailY = dir === 'N' ? 46 + shiftY : 18 + shiftY;
      const dy = dir === 'N' ? 1 : -1;
      for (let i = 0; i < 28; i += 1) {
        const w = Math.max(1, Math.floor(i * 0.42));
        ctx.rect(cx - w, noseY + dy * i, w * 2 + 1, 1, i < 8 ? hull.hi : hull.base);
      }
      ctx.rect(cx - 14, tailY - dy * 8, 28, 6, wing.base);
      ctx.rect(cx - 14, tailY - dy * 8, 12, 2, wing.hi);
      ctx.rect(cx - 3, cx - 2 + shiftY, 6, 8, glow.hi);
      ctx.rect(cx - 5, tailY, 3, 4, '#fbbf24');
      ctx.rect(cx + 2, tailY, 3, 4, '#fbbf24');
    } else {
      const sign = dir === 'E' ? 1 : -1;
      ctx.rect(cx - 10, 26 + shiftY, 20, 12, hull.base);
      ctx.rect(cx - 8, 24 + shiftY, 16, 4, hull.hi);
      ctx.rect(cx + sign * 8, 29 + shiftY, 6, 6, hull.light);
      ctx.rect(cx - sign * 12, 28 + shiftY, 4, 8, '#fbbf24');
      ctx.rect(cx - 2, 25 + shiftY, 6, 5, glow.hi);
    }
    ctx.applyOutline(PIXOSPRITZ_INK, { minY: 8, maxY: 56 });
    return;
  }

  // Cape behind body on S/E/W
  if (capeR && dir !== 'N') {
    const capeX = dir === 'E' ? cx - 9 : dir === 'W' ? cx - 1 : cx - 7;
    const capeW = dir === 'S' ? 14 : 10;
    ctx.rect(capeX + (frame === 1 ? -1 : 0), 30 + bob, capeW, 20, capeR.shadow);
    ctx.rect(capeX + 1, 30 + bob, capeW - 3, 18, capeR.base);
  }

  // Legs / Boots
  const leftLegY = footY - 9 + (frame === 1 ? -2 : 0);
  const rightLegY = footY - 9 + (frame === 3 ? -2 : 0);
  if (dir === 'S' || dir === 'N') {
    ctx.bevelRect(cx - 5, leftLegY - 5, 4, 9, pantsR);
    ctx.bevelRect(cx + 1, rightLegY - 5, 4, 9, pantsR);
    ctx.bevelRect(cx - 6, leftLegY + 2, 5, 5, bootsR);
    ctx.bevelRect(cx + 1, rightLegY + 2, 5, 5, bootsR);
  } else {
    ctx.bevelRect(cx - 3 + stride, leftLegY - 5, 5, 9, pantsR);
    ctx.bevelRect(cx - 3 - stride, rightLegY - 5, 5, 9, pantsR);
    ctx.bevelRect(cx - 4 + stride, leftLegY + 2, 6, 5, bootsR);
    ctx.bevelRect(cx - 3 - stride, rightLegY + 2, 6, 5, bootsR);
  }

  // Torso / Tunic
  const torsoTop = 30 + bob;
  const torsoW = dir === 'S' || dir === 'N' ? 14 : 10;
  ctx.bevelRect(cx - Math.floor(torsoW / 2), torsoTop, torsoW, 15, tunicR);
  // Belt + Trim buckle
  ctx.rect(cx - Math.floor(torsoW / 2), torsoTop + 10, torsoW, 2, bootsR.shadow);
  ctx.rect(cx - 2, torsoTop + 10, 4, 2, trimR.hi);
  // Collar / Shoulder pauldrons
  ctx.rect(cx - Math.floor(torsoW / 2) - 1, torsoTop, torsoW + 2, 3, trimR.base);
  ctx.rect(cx - Math.floor(torsoW / 2), torsoTop, 5, 2, trimR.hi);

  // Arms
  const armSwing = frame === 1 ? -1 : frame === 3 ? 1 : 0;
  if (dir === 'S' || dir === 'N') {
    ctx.bevelRect(cx - 9, torsoTop + 2 + armSwing, 3, 10, tunicR);
    ctx.rect(cx - 9, torsoTop + 10 + armSwing, 3, 3, skinR.base);
    ctx.bevelRect(cx + 6, torsoTop + 2 - armSwing, 3, 10, tunicR);
    ctx.rect(cx + 6, torsoTop + 10 - armSwing, 3, 3, skinR.base);
  } else {
    ctx.bevelRect(cx - 2 + armSwing, torsoTop + 2, 4, 10, tunicR);
    ctx.rect(cx - 2 + armSwing, torsoTop + 10, 4, 3, skinR.base);
  }

  // Weapon / Prop held in hand
  const handX = dir === 'E' ? cx + 4 : dir === 'W' ? cx - 6 : cx + 7;
  const handY = torsoTop + 9 - armSwing;
  if (opts.weapon === 'blade') {
    ctx.rect(handX, handY - 9, 2, 10, '#e2e8f0');
    ctx.px(handX, handY - 10, '#ffffff');
    ctx.rect(handX - 1, handY, 4, 2, trimR.hi);
  } else if (opts.weapon === 'staff') {
    ctx.rect(handX, handY - 12, 2, 20, '#8c6239');
    ctx.circle(handX + 1, handY - 13, 2.5, trimR.hi);
  } else if (opts.weapon === 'lantern') {
    ctx.rect(handX, handY, 3, 4, '#fbbf24');
    ctx.px(handX + 1, handY + 1, '#ffffff');
  } else if (opts.weapon === 'bow') {
    ctx.line(handX, handY - 7, handX + 2, handY, '#8c6239');
    ctx.line(handX + 2, handY, handX, handY + 7, '#8c6239');
  } else if (opts.weapon === 'holopad' || opts.weapon === 'blaster') {
    ctx.rect(handX - 1, handY - 1, 4, 3, '#4ecdc4');
    ctx.px(handX, handY - 1, '#ffffff');
  }

  // Head
  const headY = 16 + bob;
  ctx.bevelRect(cx - 6, headY, 12, 13, skinR);

  // Face / Eyes (2px expressive eye + specular dot)
  if (dir === 'S') {
    ctx.rect(cx - 4, headY + 7, 2, 3, PIXOSPRITZ_INK);
    ctx.px(cx - 4, headY + 7, '#ffffff');
    ctx.rect(cx + 2, headY + 7, 2, 3, PIXOSPRITZ_INK);
    ctx.px(cx + 2, headY + 7, '#ffffff');
  } else if (dir === 'E') {
    ctx.rect(cx + 2, headY + 7, 2, 3, PIXOSPRITZ_INK);
    ctx.px(cx + 2, headY + 7, '#ffffff');
  } else if (dir === 'W') {
    ctx.rect(cx - 4, headY + 7, 2, 3, PIXOSPRITZ_INK);
    ctx.px(cx - 4, headY + 7, '#ffffff');
  }

  // Hair / Hat
  if (opts.hat === 'helm') {
    ctx.bevelRect(cx - 7, headY - 2, 14, 10, tunicR);
    ctx.rect(cx - 2, headY - 5, 4, 4, trimR.hi);
    if (dir === 'S') ctx.rect(cx - 4, headY + 6, 8, 2, '#181224');
  } else if (opts.hat === 'hood') {
    ctx.bevelRect(cx - 7, headY - 2, 14, 11, capeR || tunicR);
    if (dir === 'S') ctx.rect(cx - 4, headY + 5, 8, 7, skinR.base);
    if (dir === 'S') {
      ctx.rect(cx - 3, headY + 7, 2, 2, PIXOSPRITZ_INK);
      ctx.rect(cx + 1, headY + 7, 2, 2, PIXOSPRITZ_INK);
    }
  } else if (opts.hat === 'visor') {
    ctx.bevelRect(cx - 7, headY - 2, 14, 7, hairR);
    if (dir !== 'N') ctx.rect(cx - 5, headY + 5, 10, 3, '#4ecdc4');
    if (dir !== 'N') ctx.rect(cx - 4, headY + 5, 4, 1, '#ffffff');
  } else {
    // Stylized spiky / layered Pixospritz hair
    ctx.bevelRect(cx - 7, headY - 2, 14, 6, hairR);
    if (dir === 'N') {
      ctx.bevelRect(cx - 7, headY + 2, 14, 10, hairR);
    } else if (dir === 'S') {
      ctx.rect(cx - 6, headY + 3, 3, 3, hairR.base);
      ctx.rect(cx + 3, headY + 3, 3, 3, hairR.base);
    } else if (dir === 'E') {
      ctx.rect(cx - 7, headY + 2, 6, 9, hairR.dark);
    } else if (dir === 'W') {
      ctx.rect(cx + 1, headY + 2, 6, 9, hairR.dark);
    }
    if (opts.hat === 'circlet') {
      ctx.rect(cx - 6, headY + 2, 12, 2, trimR.hi);
      ctx.px(cx, headY + 2, '#4ecdc4');
    } else if (opts.hat === 'beret') {
      ctx.bevelRect(cx - 8, headY - 4, 15, 5, trimR);
    }
  }

  // Cape in front when facing North
  if (capeR && dir === 'N') {
    ctx.bevelRect(cx - 7, torsoTop + 1, 14, 19, capeR);
  }

  // 1px dark plum-obsidian pixel outline around character silhouette (above shadow)
  ctx.applyOutline(PIXOSPRITZ_INK, { minY: 6, maxY: 57 });
}

export function renderCharacterSheet({ archetype = 'hero', ...overrides } = {}) {
  const base = CHARACTER_ARCHETYPES[archetype] || CHARACTER_ARCHETYPES.hero;
  const opts = { archetype, ...base, ...overrides };
  // Logical 48x64 cells in 4x4 grid -> 192x256 logical -> 384x512 2x crisp
  const sheet = new PixelSheet(192, 256);
  const dirs = ['S', 'W', 'E', 'N'];
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      const ctx = sheet.region(c * 48, r * 64, 48, 64);
      drawCharacterFrame(ctx, opts, dirs[r], c);
    }
  }
  return sheet;
}

// ---------------------------------------------------------------------------
// Brand-Consistent 2-Frame Interactive Prop Sprite Renderer (48x64 or 32x32)
// ---------------------------------------------------------------------------
export function renderPropSpriteSheet({
  kind = 'crystal',
  accentHex = '#4ecdc4',
  baseHex = '#6e5038',
  cellLogical = [24, 32],
  scale = 2,
} = {}) {
  const [cw, ch] = cellLogical;
  const sheet = new PixelSheet(cw * 2, ch);
  const baseR = makeHueShiftedRamp(baseHex);
  const accR = makeHueShiftedRamp(accentHex);

  for (let f = 0; f < 2; f += 1) {
    const ctx = sheet.region(f * cw, 0, cw, ch);
    const cx = Math.floor(cw / 2);
    const cy = Math.floor(ch * 0.65);
    ctx.ellipse(cx, ch - 3, 7, 2, [14, 10, 22, 130]);

    if (kind === 'crystal') {
      const bob = f === 1 ? -1 : 0;
      for (let y = 5 + bob; y < ch - 6 + bob; y += 1) {
        const hw = y < 14 + bob ? Math.max(1, Math.floor((y - 4 - bob) * 0.7)) : Math.max(1, Math.floor((ch - 6 + bob - y) * 0.6));
        for (let x = cx - hw; x <= cx + hw; x += 1) {
          ctx.px(x, y, x < cx ? accR.hi : x === cx ? '#ffffff' : accR.base);
        }
      }
      ctx.bevelRect(cx - 5, ch - 7, 10, 4, baseR);
    } else if (kind === 'holo_console') {
      ctx.bevelRect(cx - 8, 9, 16, ch - 12, baseR);
      ctx.rect(cx - 6, 11, 12, 8, '#0a0a12');
      ctx.border(cx - 6, 11, 12, 8, accR.base);
      ctx.rect(cx - 4, 13, 5 + f * 3, 2, accR.hi);
      ctx.rect(cx - 4, 16, 7, 1, '#ff6b9d');
    } else if (kind === 'portal_arch') {
      ctx.bevelRect(cx - 9, 4, 4, ch - 7, baseR);
      ctx.bevelRect(cx + 5, 4, 4, ch - 7, baseR);
      ctx.bevelRect(cx - 10, 2, 20, 5, baseR);
      ctx.ellipse(cx, cy - 2, 5, 9, f === 0 ? accR.base : accR.light);
      ctx.ellipse(cx, cy - 2, 3, 6, accR.hi);
    } else if (kind === 'lantern_post') {
      ctx.bevelRect(cx - 2, 10, 4, ch - 13, baseR);
      ctx.rect(cx - 4, 6, 8, 6, accR.hi);
      ctx.rect(cx - 2, 7, 4, 4, f === 0 ? '#ffffff' : '#fbbf24');
    } else if (kind === 'fountain') {
      ctx.bevelRect(cx - 9, cy + 1, 18, 7, baseR);
      ctx.rect(cx - 7, cy + 2, 14, 3, accR.base);
      ctx.rect(cx - 2, 10 - f, 4, cy - 8 + f, accR.hi);
    } else {
      // Unified interactive chest (frame 0 closed, frame 1 open)
      ctx.bevelRect(cx - 8, cy - 2, 16, 10, baseR);
      ctx.bevelRect(cx - 8, f === 1 ? cy - 8 : cy - 5, 16, 5, accR);
      if (f === 1) ctx.rect(cx - 6, cy - 3, 12, 3, '#fff0a6');
      ctx.rect(cx - 2, cy - 1, 4, 4, '#fbbf24');
    }
    ctx.applyOutline(PIXOSPRITZ_INK, { minY: 1, maxY: ch - 4 });
  }
  return sheet.toPngBuffer(scale);
}

// ---------------------------------------------------------------------------
// Brand-Consistent 48x48 -> 96x96 Framed Character Portrait Renderer
// ---------------------------------------------------------------------------
export function renderPortrait96({
  skin = '#f2c19d',
  hair = '#4ecdc4',
  tunic = '#3b82f6',
  trim = '#fbbf24',
  bg = '#151520',
  accent = '#4ecdc4',
} = {}) {
  const sheet = new PixelSheet(48, 48, bg);
  const ctx = sheet.region(0, 0, 48, 48);
  const skinR = makeHueShiftedRamp(skin);
  const hairR = makeHueShiftedRamp(hair);
  const tunicR = makeHueShiftedRamp(tunic);
  const trimR = makeHueShiftedRamp(trim);

  // Ornamental PixoSpritz backdrop frame
  ctx.border(0, 0, 48, 48, PIXOSPRITZ_INK);
  ctx.border(1, 1, 46, 46, accent);
  ctx.border(2, 2, 44, 44, PIXOSPRITZ_INK);

  // Shoulders
  ctx.bevelRect(10, 32, 28, 14, tunicR);
  ctx.rect(14, 32, 20, 4, trimR.hi);
  // Neck & Head
  ctx.rect(20, 27, 8, 6, skinR.shadow);
  ctx.bevelRect(15, 12, 18, 18, skinR);
  // Eyes
  ctx.rect(18, 21, 3, 4, PIXOSPRITZ_INK);
  ctx.px(18, 21, '#ffffff');
  ctx.rect(27, 21, 3, 4, PIXOSPRITZ_INK);
  ctx.px(27, 21, '#ffffff');
  // Smile
  ctx.rect(22, 26, 4, 1, skinR.shadow);
  // Hair
  ctx.bevelRect(13, 9, 22, 8, hairR);
  ctx.rect(13, 15, 4, 9, hairR.base);
  ctx.rect(31, 15, 4, 9, hairR.dark);
  ctx.applyOutline(PIXOSPRITZ_INK, { minY: 4, maxY: 45 });
  return sheet.toPngBuffer2x();
}

// ---------------------------------------------------------------------------
// Brand-Consistent 48x48 9-Slice Ornamental Dialogue Frame Renderer
// ---------------------------------------------------------------------------
const UI_FRAME_THEMES = {
  'emberfall-parchment': { bg: '#231b15', outer: '#e2a856', inner: '#fff0a6', corner: '#f97316' },
  'verdant-sanctum': { bg: '#13211b', outer: '#52b788', inner: '#b7e4c7', corner: '#fbbf24' },
  'aether-glass': { bg: '#12182d', outer: '#4ecdc4', inner: '#a6fff8', corner: '#6d4aff' },
  'skyward-cobalt': { bg: '#111a2e', outer: '#38bdf8', inner: '#bae6fd', corner: '#fbbf24' },
  'yuletide-holly': { bg: '#1a1224', outer: '#e11d48', inner: '#fde68a', corner: '#22c55e' },
  'urban-neon': { bg: '#0a0a12', outer: '#4ecdc4', inner: '#ff6b9d', corner: '#fbbf24' },
};

export function renderNineSliceBorder48(themeId = 'aether-glass') {
  const t = UI_FRAME_THEMES[themeId] || UI_FRAME_THEMES['aether-glass'];
  const sheet = new PixelSheet(48, 48, t.bg);
  const ctx = sheet.region(0, 0, 48, 48);

  // Outer obsidian ink + chamfered outer bevel + inner filigree frame (matches 12px 9-slice)
  ctx.border(0, 0, 48, 48, PIXOSPRITZ_INK);
  ctx.border(1, 1, 46, 46, t.outer);
  ctx.border(2, 2, 44, 44, t.inner);
  ctx.border(3, 3, 42, 42, t.outer);
  ctx.border(4, 4, 40, 40, PIXOSPRITZ_INK);
  ctx.border(6, 6, 36, 36, t.outer);
  ctx.border(7, 7, 34, 34, PIXOSPRITZ_INK);

  // Chamfer outer corners to transparent
  for (const [cx, cy] of [
    [0, 0],
    [47, 0],
    [0, 47],
    [47, 47],
  ]) {
    const idx = (cy * 48 + cx) * 4;
    sheet.buf[idx + 3] = 0;
  }

  // Ornamental corner rivets / diamonds inside the 12x12 corner slices
  for (const [rx, ry] of [
    [3, 3],
    [41, 3],
    [3, 41],
    [41, 41],
  ]) {
    ctx.rect(rx, ry, 4, 4, t.corner);
    ctx.px(rx + 1, ry + 1, '#ffffff');
  }
  return sheet.toPngBuffer(1);
}

// ---------------------------------------------------------------------------
// Shared Watertight 3D Block Geometry Library (exact PixoSpritz schema)
// ---------------------------------------------------------------------------
export function makeBoxGeometry(x0, y0, z0, x1, y1, z1, { includeBottom = false } = {}) {
  const vertices = [];
  const surfaces = [];
  const uv = (u, v) => [
    [
      [0, v],
      [u, v],
      [u, 0],
    ],
    [
      [0, v],
      [u, 0],
      [0, 0],
    ],
  ];
  const pushQuad = (a, b, c, d, u = 1, v = 1) => {
    vertices.push([a, b, c], [a, c, d]);
    const [s1, s2] = uv(u, v);
    surfaces.push(s1, s2);
  };
  const dx = Number((x1 - x0).toFixed(3));
  const dy = Number((y1 - y0).toFixed(3));
  const dz = Number((z1 - z0).toFixed(3));
  pushQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], dx, dy);
  pushQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], dx, dz);
  pushQuad([x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], dx, dz);
  pushQuad([x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], dy, dz);
  pushQuad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], dy, dz);
  if (includeBottom) {
    pushQuad([x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0], dx, dy);
  }
  return { vertices, surfaces };
}

function mergeGeoms(type, boxes) {
  const vertices = [];
  const surfaces = [];
  for (const b of boxes) {
    vertices.push(...b.vertices);
    surfaces.push(...b.surfaces);
  }
  return { type, vertices, surfaces };
}

function makeStairGeometry(dir) {
  const steps = [];
  for (let i = 0; i < 4; i += 1) {
    const t0 = i * 0.25;
    const t1 = (i + 1) * 0.25;
    const z1 = (i + 1) * 0.25;
    if (dir === 'N') steps.push(makeBoxGeometry(0, 1 - t1, 0, 1, 1 - t0, z1));
    else if (dir === 'S') steps.push(makeBoxGeometry(0, t0, 0, 1, t1, z1));
    else if (dir === 'E') steps.push(makeBoxGeometry(t0, 0, 0, t1, 1, z1));
    else steps.push(makeBoxGeometry(1 - t1, 0, 0, 1 - t0, 1, z1));
  }
  return mergeGeoms(15, steps);
}

export function buildStandardGeometry() {
  const flatQuad = {
    vertices: [
      [
        [0, 1, 0],
        [1, 1, 0],
        [1, 0, 0],
      ],
      [
        [0, 1, 0],
        [1, 0, 0],
        [0, 0, 0],
      ],
    ],
    surfaces: [
      [
        [0, 1],
        [1, 1],
        [1, 0],
      ],
      [
        [0, 1],
        [1, 0],
        [0, 0],
      ],
    ],
  };
  const wallQuad = (a, b, c, d) => ({
    type: 0,
    vertices: [
      [a, b, c],
      [a, c, d],
    ],
    surfaces: [
      [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
      [
        [0, 0],
        [1, 1],
        [0, 1],
      ],
    ],
  });

  return {
    FLAT: { type: 15, ...flatQuad },
    FLAT_BLOCKED: { type: 0, ...flatQuad },
    WALL_T: wallQuad([0, 0, 0], [1, 0, 0], [1, 0, -1], [0, 0, -1]),
    WALL_B: wallQuad([0, 1, 0], [1, 1, 0], [1, 1, -1], [0, 1, -1]),
    WALL_L: wallQuad([0, 0, 0], [0, 1, 0], [0, 1, -1], [0, 0, -1]),
    WALL_R: wallQuad([1, 0, 0], [1, 1, 0], [1, 1, -1], [1, 0, -1]),
    STAIR_N_3D: makeStairGeometry('N'),
    STAIR_S_3D: makeStairGeometry('S'),
    STAIR_E_3D: makeStairGeometry('E'),
    STAIR_W_3D: makeStairGeometry('W'),
    PILLAR_3D: mergeGeoms(0, [
      makeBoxGeometry(0.1, 0.1, 0, 0.9, 0.9, 0.25),
      makeBoxGeometry(0.22, 0.22, 0.25, 0.78, 0.78, 1.85),
      makeBoxGeometry(0.1, 0.1, 1.85, 0.9, 0.9, 2.05, { includeBottom: true }),
    ]),
    PILLAR_BROKEN_3D: mergeGeoms(0, [
      makeBoxGeometry(0.1, 0.1, 0, 0.9, 0.9, 0.25),
      makeBoxGeometry(0.22, 0.22, 0.25, 0.78, 0.78, 0.92),
    ]),
    BRIDGE_DECK_3D: mergeGeoms(15, [
      makeBoxGeometry(0, 0, -0.04, 1, 1, 0.02, { includeBottom: true }),
      makeBoxGeometry(0, 0, 0, 1, 0.09, 0.26, { includeBottom: true }),
      makeBoxGeometry(0, 0.91, 0, 1, 1, 0.26, { includeBottom: true }),
    ]),
    SLAB_HALF_3D: mergeGeoms(15, [makeBoxGeometry(0, 0, 0, 1, 1, 0.5)]),
    ARCH_N_3D: mergeGeoms(15, [
      makeBoxGeometry(0, 0.2, 0, 0.22, 0.8, 1.6),
      makeBoxGeometry(0.78, 0.2, 0, 1, 0.8, 1.6),
      makeBoxGeometry(0, 0.15, 1.6, 1, 0.85, 2.0, { includeBottom: true }),
    ]),
    ARCH_E_3D: mergeGeoms(15, [
      makeBoxGeometry(0.2, 0, 0, 0.8, 0.22, 1.6),
      makeBoxGeometry(0.2, 0.78, 0, 0.8, 1, 1.6),
      makeBoxGeometry(0.15, 0, 1.6, 0.85, 1, 2.0, { includeBottom: true }),
    ]),
    RAILING_N_3D: mergeGeoms(0, [
      makeBoxGeometry(0, 0.05, 0, 0.14, 0.22, 0.48),
      makeBoxGeometry(0.86, 0.05, 0, 1, 0.22, 0.48),
      makeBoxGeometry(0, 0.08, 0.34, 1, 0.19, 0.46, { includeBottom: true }),
      makeBoxGeometry(0, 0.09, 0.14, 1, 0.18, 0.22, { includeBottom: true }),
    ]),
    CRATE_3D: mergeGeoms(0, [makeBoxGeometry(0.14, 0.14, 0, 0.86, 0.86, 0.76)]),
    OBELISK_3D: mergeGeoms(0, [
      makeBoxGeometry(0.12, 0.12, 0, 0.88, 0.88, 0.28),
      makeBoxGeometry(0.26, 0.26, 0.28, 0.74, 0.74, 1.55),
      makeBoxGeometry(0.36, 0.36, 1.55, 0.64, 0.64, 2.05),
    ]),
    CONSOLE_3D: mergeGeoms(0, [
      makeBoxGeometry(0.0, 0.2, 0.0, 1.0, 0.8, 0.85),
      makeBoxGeometry(0.06, 0.32, 0.85, 0.94, 0.76, 1.4, { includeBottom: true }),
    ]),
    CURB_N_3D: mergeGeoms(15, [makeBoxGeometry(0, 0, 0, 1, 1, 0.15)]),
    CURB_S_3D: mergeGeoms(15, [makeBoxGeometry(0, 0, 0, 1, 1, 0.15)]),
  };
}
