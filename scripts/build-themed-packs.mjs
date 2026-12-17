#!/usr/bin/env node
/**
 * Generates themed PixoSpritz `.pxpack` tileset & 3D geometry asset packs
 * with crisp 2x-upscaled 32x32->64x64 pixel-art PNG atlases, complete
 * `tileset.json`, `tiles.json`, `geometry.json`, and `pack.json`.
 *
 * Outputs:
 *   - Unpacked source packs in `packages/demos/packs/<id>/`
 *   - Validated `.pxpack` archives in `packages/website/packs/<id>.pxpack`
 *
 * Usage: node scripts/build-themed-packs.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { PACK_FORMAT, PACK_FORMAT_VERSION, validatePackArchive } from '../packages/specs/src/pack.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const PACKS_SRC_DIR = path.join(REPO_ROOT, 'packages', 'demos', 'packs');
const PACKS_OUT_DIR = path.join(REPO_ROOT, 'packages', 'website', 'packs');
const FIXED_DATE = new Date('2026-01-01T00:00:00.000Z');

// ---------------------------------------------------------------------------
// Minimal Pure-JS RGBA PNG Encoder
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
function encodePng(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y += 1) {
    raw[y * (w * 4 + 1)] = 0;
    raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Pixel-Art Drawing Canvas (256x256 logical -> 512x512 2x crisp PNG)
// 8x8 tiles of 32x32 logical pixels (64x64 output pixels per tile)
// ---------------------------------------------------------------------------
function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hexToRgba(hex, a = 255) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
}

function createSheet(bgHex = '#0c0d14') {
  const W = 256;
  const H = 256;
  const buf = new Uint8Array(W * H * 4);
  const bg = hexToRgba(bgHex, 255);
  for (let i = 0; i < W * H; i += 1) {
    buf[i * 4] = bg[0];
    buf[i * 4 + 1] = bg[1];
    buf[i * 4 + 2] = bg[2];
    buf[i * 4 + 3] = bg[3];
  }

  function tileContext(col, row) {
    const ox = col * 32;
    const oy = row * 32;
    const px = (x, y, hex, a = 255) => {
      if (x < 0 || x >= 32 || y < 0 || y >= 32) return;
      const [r, g, b, alpha] = Array.isArray(hex) ? hex : hexToRgba(hex, a);
      const idx = ((oy + y) * W + (ox + x)) * 4;
      if (alpha >= 255) {
        buf[idx] = r;
        buf[idx + 1] = g;
        buf[idx + 2] = b;
        buf[idx + 3] = 255;
      } else if (alpha > 0) {
        const inv = 255 - alpha;
        buf[idx] = Math.round((r * alpha + buf[idx] * inv) / 255);
        buf[idx + 1] = Math.round((g * alpha + buf[idx + 1] * inv) / 255);
        buf[idx + 2] = Math.round((b * alpha + buf[idx + 2] * inv) / 255);
        buf[idx + 3] = 255;
      }
    };
    const rect = (x, y, w, h, hex, a = 255) => {
      for (let dy = 0; dy < h; dy += 1) {
        for (let dx = 0; dx < w; dx += 1) px(x + dx, y + dy, hex, a);
      }
    };
    const border = (x, y, w, h, hex, a = 255) => {
      for (let dx = 0; dx < w; dx += 1) {
        px(x + dx, y, hex, a);
        px(x + dx, y + h - 1, hex, a);
      }
      for (let dy = 0; dy < h; dy += 1) {
        px(x, y + dy, hex, a);
        px(x + w - 1, y + dy, hex, a);
      }
    };
    const circle = (cx, cy, r, hex, a = 255) => {
      for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y += 1) {
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x += 1) {
          if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) px(x, y, hex, a);
        }
      }
    };
    const ring = (cx, cy, rInner, rOuter, hex, a = 255) => {
      for (let y = Math.floor(cy - rOuter); y <= Math.ceil(cy + rOuter); y += 1) {
        for (let x = Math.floor(cx - rOuter); x <= Math.ceil(cx + rOuter); x += 1) {
          const d2 = (x - cx) ** 2 + (y - cy) ** 2;
          if (d2 >= rInner * rInner && d2 <= rOuter * rOuter) px(x, y, hex, a);
        }
      }
    };
    return { px, rect, border, circle, ring };
  }

  function toPngBuffer2x() {
    const outW = 512;
    const outH = 512;
    const out = new Uint8Array(outW * outH * 4);
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        const src = (y * W + x) * 4;
        for (let dy = 0; dy < 2; dy += 1) {
          for (let dx = 0; dx < 2; dx += 1) {
            const dst = ((y * 2 + dy) * outW + (x * 2 + dx)) * 4;
            out[dst] = buf[src];
            out[dst + 1] = buf[src + 1];
            out[dst + 2] = buf[src + 2];
            out[dst + 3] = buf[src + 3];
          }
        }
      }
    }
    return encodePng(outW, outH, out);
  }

  return { tileContext, toPngBuffer2x };
}

// ---------------------------------------------------------------------------
// Shared Watertight 3D Block Geometry Library (exact PixoSpritz schema)
// ---------------------------------------------------------------------------
function makeBoxGeometry(x0, y0, z0, x1, y1, z1, { includeBottom = false } = {}) {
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
  // Top
  pushQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], dx, dy);
  // North (y0)
  pushQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], dx, dz);
  // South (y1)
  pushQuad([x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], dx, dz);
  // West (x0)
  pushQuad([x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], dy, dz);
  // East (x1)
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
  };
}

// ---------------------------------------------------------------------------
// Reusable Pixel-Art Tile Primitives
// ---------------------------------------------------------------------------
function drawAshlarFloor(ctx, pal, seed, { mossy = false, checker = false } = {}) {
  const rng = makeRng(seed);
  ctx.rect(0, 0, 32, 32, pal.base);
  if (checker) {
    for (let y = 0; y < 32; y += 8) {
      for (let x = 0; x < 32; x += 8) {
        const alt = ((x / 8 + y / 8) & 1) === 1;
        ctx.rect(x, y, 8, 8, alt ? pal.dark : pal.light);
        ctx.border(x, y, 8, 8, pal.shadow);
        ctx.px(x + 1, y + 1, alt ? pal.base : pal.hi);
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
      ctx.rect(x, ry, w, 8, rng() > 0.5 ? pal.base : pal.light);
      ctx.border(x, ry, w, 8, pal.shadow);
      for (let dx = 1; dx < w - 1; dx += 1) ctx.px(x + dx, ry + 1, pal.hi);
      if (rng() > 0.6) ctx.px(x + 2 + Math.floor(rng() * Math.max(1, w - 4)), ry + 4, pal.dark);
    }
  });
  if (mossy) {
    for (let i = 0; i < 24; i += 1) {
      const mx = Math.floor(rng() * 30) + 1;
      const my = Math.floor(rng() * 30) + 1;
      if (my % 8 <= 1 || mx % 16 <= 1) {
        ctx.px(mx, my, pal.accent);
        if (rng() > 0.5) ctx.px(mx + 1, my, pal.accentHi || pal.accent);
      }
    }
  }
}

function drawSciFiPlate(ctx, pal, seed, { conduit = false, grate = false, glow = false } = {}) {
  const rng = makeRng(seed);
  ctx.rect(0, 0, 32, 32, pal.base);
  ctx.border(0, 0, 32, 32, pal.shadow);
  ctx.border(1, 1, 30, 30, pal.light);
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
    ctx.rect(0, 13, 32, 6, pal.shadow);
    ctx.rect(0, 14, 32, 4, pal.accent);
    ctx.rect(0, 15, 32, 2, pal.accentHi);
    for (let x = 4; x < 32; x += 8) {
      ctx.rect(x, 12, 2, 8, pal.light);
    }
  } else if (glow) {
    ctx.border(6, 6, 20, 20, pal.accent);
    ctx.border(7, 7, 18, 18, pal.accentHi);
    ctx.rect(10, 10, 12, 12, pal.dark);
    ctx.circle(16, 16, 4, pal.accent);
    ctx.circle(16, 16, 2, pal.accentHi);
  } else {
    ctx.rect(6, 15, 20, 2, pal.dark);
    ctx.rect(15, 6, 2, 20, pal.dark);
    if (rng() > 0.4) ctx.rect(8, 8, 5, 5, pal.light);
  }
}

function drawStairs(ctx, pal, dir) {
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

function drawAnimatedWaterOrEnergy(ctx, pal, frame, kind) {
  ctx.rect(0, 0, 32, 32, pal.dark);
  const shift = frame * 4;
  if (kind === 'stars') {
    const rng = makeRng(900 + frame * 17);
    void rng;
    for (let y = 0; y < 32; y += 2) {
      for (let x = 0; x < 32; x += 2) {
        if ((x + y + shift) % 12 === 0) ctx.rect(x, y, 2, 2, pal.base, 140);
      }
    }
    for (let i = 0; i < 14; i += 1) {
      const sx = (i * 11 + frame * 3) % 30 + 1;
      const sy = (i * 7 + 5) % 30 + 1;
      const bright = (i + frame) % 3 === 0;
      ctx.px(sx, sy, bright ? pal.accentHi : pal.accent);
      if (bright) {
        ctx.px(sx - 1, sy, pal.accent, 150);
        ctx.px(sx + 1, sy, pal.accent, 150);
      }
    }
    return;
  }
  // Flowing waves / energy bands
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

function drawPillarTexture(ctx, pal, broken = false) {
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

function drawStainedGlass(ctx, pal) {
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
        const idx = Math.floor(d / 4) % colors.length;
        ctx.px(x, y, colors[idx]);
      }
    }
  }
  ctx.ring(15.5, 15.5, 11, 13, pal.shadow);
  ctx.circle(15.5, 15.5, 3, pal.accentHi);
}

function drawRunePad(ctx, pal) {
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

function drawLushGrass(ctx, pal, seed, { flowers = false, dirtPath = false } = {}) {
  const rng = makeRng(seed);
  ctx.rect(0, 0, 32, 32, pal.base);
  for (let i = 0; i < 120; i += 1) {
    const x = Math.floor(rng() * 32);
    const y = Math.floor(rng() * 32);
    const c = rng() > 0.65 ? pal.hi : rng() > 0.3 ? pal.light : pal.dark;
    ctx.px(x, y, c);
    if (y > 0 && rng() > 0.6) ctx.px(x, y - 1, pal.light);
  }
  if (dirtPath) {
    ctx.rect(6, 0, 20, 32, pal.altAccent);
    for (let i = 0; i < 60; i += 1) {
      const x = 6 + Math.floor(rng() * 20);
      const y = Math.floor(rng() * 32);
      ctx.px(x, y, rng() > 0.5 ? pal.altLight || pal.hi : pal.shadow);
    }
    for (let y = 0; y < 32; y += 2) {
      ctx.px(6, y, pal.dark);
      ctx.px(25, y, pal.dark);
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
      ctx.px(fx, fy, pal.accentHi);
      ctx.px(fx - 1, fy, pal.accent);
      ctx.px(fx + 1, fy, pal.accent);
      ctx.px(fx, fy - 1, pal.accent);
      ctx.px(fx, fy + 1, pal.accent);
    }
  }
}

function drawGearTile(ctx, pal, frame) {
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

function drawCrystalTile(ctx, pal) {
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

function drawPipeTile(ctx, pal, vertical = false) {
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

function drawPropChest(ctx, pal, open = false) {
  ctx.rect(0, 0, 32, 32, pal.shadow);
  ctx.rect(4, 12, 24, 16, pal.base);
  ctx.border(4, 12, 24, 16, pal.dark);
  ctx.rect(4, open ? 5 : 9, 24, 6, pal.light);
  ctx.border(4, open ? 5 : 9, 24, 6, pal.dark);
  if (open) ctx.rect(6, 11, 20, 4, pal.accentHi);
  ctx.rect(13, 13, 6, 5, pal.accent);
  ctx.rect(15, 14, 2, 3, pal.accentHi);
}

function drawTorch(ctx, pal, frame) {
  ctx.rect(0, 0, 32, 32, pal.shadow);
  ctx.rect(14, 16, 4, 14, pal.base);
  ctx.rect(12, 14, 8, 3, pal.light);
  const sway = frame % 2 === 0 ? 0 : 1;
  ctx.circle(16 + sway, 10, 5, pal.accent);
  ctx.circle(16, 11, 3, pal.accentHi);
  ctx.px(16 - sway, 5, pal.accentHi);
}

function drawBridge(ctx, pal, wood = false) {
  ctx.rect(0, 0, 32, 32, pal.shadow);
  for (let x = 0; x < 32; x += wood ? 4 : 8) {
    ctx.rect(x, 2, wood ? 3 : 7, 28, pal.base);
    ctx.rect(x, 2, 1, 28, pal.hi);
    ctx.rect(x, 2, wood ? 3 : 7, 2, pal.light);
  }
  ctx.rect(0, 0, 32, 3, pal.light);
  ctx.rect(0, 29, 32, 3, pal.light);
}

function drawWallFace(ctx, pal, seed, style) {
  if (style === 'scifi') {
    drawSciFiPlate(ctx, pal, seed, { conduit: true });
    return;
  }
  if (style === 'cliff') {
    const rng = makeRng(seed);
    ctx.rect(0, 0, 32, 32, pal.altAccent);
    ctx.rect(0, 0, 32, 6, pal.base);
    ctx.rect(0, 5, 32, 2, pal.dark);
    for (let y = 7; y < 32; y += 5) {
      for (let x = 0; x < 32; x += 8) {
        ctx.rect(x, y, 7, 4, rng() > 0.5 ? pal.altAccent : pal.shadow);
      }
    }
    // Hanging vines
    for (const vx of [5, 14, 24]) {
      const len = 10 + Math.floor(rng() * 14);
      for (let vy = 4; vy < len; vy += 1) ctx.px(vx, vy, pal.light);
    }
    return;
  }
  drawAshlarFloor(ctx, pal, seed, { mossy: style === 'ruins' });
}

// ---------------------------------------------------------------------------
// Theme Definitions (directly adapted from user's two tileset reference sheets)
// ---------------------------------------------------------------------------
const THEMED_PACKS = [
  {
    id: 'space-opera-station',
    name: 'Space Opera & Precursor Spaceport Tileset',
    tilesetName: 'spaceport_deck',
    prefix: 'SPACE',
    universeId: 'uni-aether-frontier',
    author: 'PixoSpritz Official',
    description:
      'Brushed bulkhead plating, animated cyan energy conduits, viewport starfields, hex grates, airlocks, reactor consoles, and modular 3D catwalk geometry for sci-fi RPGs.',
    tags: ['Free', 'Tileset', 'Space Opera', 'Sci-Fi', '3D Geometry'],
    previewBadge: 'Free · Space Opera',
    bgColor: [10, 14, 24],
    style: 'scifi',
    animKind: 'stars',
    emitter: 'sparks',
    lightColor: [0.22, 0.88, 1.0],
    palette: {
      shadow: '#141b29',
      dark: '#222d40',
      base: '#4b5b73',
      light: '#7487a1',
      hi: '#a8bbd4',
      accent: '#18b6d9',
      accentHi: '#7ef3ff',
      altAccent: '#6d4aff',
    },
  },
  {
    id: 'medieval-twilight-citadel',
    name: 'Medieval & Twilight Clockwork Citadel Tileset',
    tilesetName: 'twilight_citadel',
    prefix: 'CITADEL',
    universeId: 'uni-emberfall',
    author: 'PixoSpritz Official',
    description:
      'Gothic castle ashlar, checkerboard marble halls, luminous stained-glass lancets, animated brass clockwork gears, wrought-iron railings, and vaulted 3D arches.',
    tags: ['Free', 'Tileset', 'Medieval', 'Castle', 'Clockwork'],
    previewBadge: 'Free · Medieval Citadel',
    bgColor: [18, 15, 28],
    style: 'castle',
    animKind: 'gears',
    emitter: 'embers',
    lightColor: [1.0, 0.72, 0.32],
    palette: {
      shadow: '#1a1626',
      dark: '#2e2940',
      base: '#4e4866',
      light: '#736c8f',
      hi: '#a39cc2',
      accent: '#d99838',
      accentHi: '#ffe07d',
      altAccent: '#9b4de0',
    },
  },
  {
    id: 'jungle-mana-overworld',
    name: 'Jungle & Mana Overworld Tileset',
    tilesetName: 'mana_overworld',
    prefix: 'MANA',
    universeId: 'uni-verdant-isles',
    author: 'PixoSpritz Official',
    description:
      'Lush layered meadows, wildflower glades, dirt paths, vine-draped earthen cliffs, animated rivers, wooden & mossy stone bridges, and floating island geometry.',
    tags: ['Free', 'Tileset', 'Jungle', 'Overworld', 'Fantasy'],
    previewBadge: 'Free · Mana Overworld',
    bgColor: [14, 28, 18],
    style: 'jungle',
    animKind: 'water',
    emitter: 'fireflies',
    lightColor: [0.45, 0.95, 0.62],
    palette: {
      shadow: '#1b301c',
      dark: '#2c542b',
      base: '#458038',
      light: '#6dad47',
      hi: '#a6db69',
      accent: '#3098d9',
      accentHi: '#9ee8ff',
      altAccent: '#8c6239',
      altLight: '#b88a58',
    },
  },
  {
    id: 'ancient-colossus-ruins',
    name: 'Overgrown Colossus & Ancient Ruins Tileset',
    tilesetName: 'colossus_ruins',
    prefix: 'RUINS',
    universeId: 'uni-verdant-isles',
    author: 'PixoSpritz Official',
    description:
      'Weathered mossy monoliths, glowing cyan rune stones, cracked flagstones, shattered & intact fluted 3D columns, ruined arches, and crystal obelisks.',
    tags: ['Free', 'Tileset', 'Ruins', 'Ancient', '3D Geometry'],
    previewBadge: 'Free · Ancient Ruins',
    bgColor: [18, 22, 20],
    style: 'ruins',
    animKind: 'energy',
    emitter: 'pollen',
    lightColor: [0.32, 0.96, 0.88],
    palette: {
      shadow: '#252924',
      dark: '#42473e',
      base: '#6f7568',
      light: '#949b8c',
      hi: '#c2c9b8',
      accent: '#34d8c5',
      accentHi: '#a6fff4',
      altAccent: '#4f7a3d',
    },
  },
  {
    id: 'magitek-precursor-foundry',
    name: 'Magitek & Precursor Foundry Tileset',
    tilesetName: 'magitek_foundry',
    prefix: 'MAGITEK',
    universeId: 'uni-aether-frontier',
    author: 'PixoSpritz Official',
    description:
      'Riveted iron and rusted steel decking, grated vents, copper pipe networks, animated magitek fluid conduits, brass gears, and industrial catwalks.',
    tags: ['Free', 'Tileset', 'Magitek', 'Steampunk', 'Industrial'],
    previewBadge: 'Free · Magitek Foundry',
    bgColor: [24, 18, 14],
    style: 'magitek',
    animKind: 'gears',
    emitter: 'sparks',
    lightColor: [0.35, 0.95, 0.55],
    palette: {
      shadow: '#241a15',
      dark: '#453126',
      base: '#6e5240',
      light: '#997358',
      hi: '#cc9f76',
      accent: '#38c97a',
      accentHi: '#9effc8',
      altAccent: '#c46b33',
    },
  },
  {
    id: 'celestial-sanctuary',
    name: 'Celestial & Astral Sanctuary Tileset',
    tilesetName: 'celestial_sanctuary',
    prefix: 'CELESTIAL',
    universeId: 'uni-aether-frontier',
    author: 'PixoSpritz Official',
    description:
      'Animated starfield void, floating astral flagstones, stained-glass mosaic medallions, luminous crystal spires, and arcane portal rings.',
    tags: ['Free', 'Tileset', 'Celestial', 'Astral', 'Fantasy'],
    previewBadge: 'Free · Celestial Sanctuary',
    bgColor: [10, 8, 24],
    style: 'celestial',
    animKind: 'stars',
    emitter: 'sparks',
    lightColor: [0.64, 0.48, 1.0],
    palette: {
      shadow: '#121029',
      dark: '#23204a',
      base: '#4a4c7a',
      light: '#767ab0',
      hi: '#b5bbf0',
      accent: '#8a5cff',
      accentHi: '#d4c2ff',
      altAccent: '#38d9f5',
    },
  },
  {
    id: 'rpg-props-interactables',
    name: 'RPG Props, Breakables & Interactables Pack',
    tilesetName: 'rpg_props',
    prefix: 'PROP',
    universeId: 'uni-emberfall',
    author: 'PixoSpritz Official',
    description:
      'Treasure chests (closed/open), glowing rune pads, animated torches, crates, barrels, doors, ladders, levers, and elemental crystal props with 3D geometry.',
    tags: ['Free', 'Tileset', 'Props', 'Interactables', 'RPG'],
    previewBadge: 'Free · RPG Props',
    bgColor: [16, 14, 20],
    style: 'props',
    animKind: 'energy',
    emitter: 'embers',
    lightColor: [1.0, 0.78, 0.35],
    palette: {
      shadow: '#1c1714',
      dark: '#3b2d23',
      base: '#6e5038',
      light: '#9e7652',
      hi: '#d4aa7d',
      accent: '#f0b429',
      accentHi: '#fff0a6',
      altAccent: '#3cc7f4',
    },
  },
];

function renderThemeAtlas(theme) {
  const sheet = createSheet(theme.palette.shadow);
  const pal = theme.palette;
  const seedBase = theme.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 31, 100);

  // Row 0: Primary floors, wall, accent wall, dais, bridge
  if (theme.style === 'scifi' || theme.style === 'magitek') {
    drawSciFiPlate(sheet.tileContext(0, 0), pal, seedBase + 1);
    drawSciFiPlate(sheet.tileContext(1, 0), pal, seedBase + 2, { grate: true });
    drawSciFiPlate(sheet.tileContext(2, 0), pal, seedBase + 3, { conduit: true });
    drawSciFiPlate(sheet.tileContext(3, 0), pal, seedBase + 4, { glow: true });
    drawWallFace(sheet.tileContext(4, 0), pal, seedBase + 5, 'scifi');
    drawStainedGlass(sheet.tileContext(5, 0), pal);
    drawRunePad(sheet.tileContext(6, 0), pal);
    drawBridge(sheet.tileContext(7, 0), pal, false);
  } else if (theme.style === 'jungle') {
    drawLushGrass(sheet.tileContext(0, 0), pal, seedBase + 1);
    drawLushGrass(sheet.tileContext(1, 0), pal, seedBase + 2, { flowers: true });
    drawLushGrass(sheet.tileContext(2, 0), pal, seedBase + 3, { dirtPath: true });
    drawRunePad(sheet.tileContext(3, 0), pal);
    drawWallFace(sheet.tileContext(4, 0), pal, seedBase + 5, 'cliff');
    drawAshlarFloor(sheet.tileContext(5, 0), pal, seedBase + 6, { mossy: true });
    drawAshlarFloor(sheet.tileContext(6, 0), pal, seedBase + 7);
    drawBridge(sheet.tileContext(7, 0), pal, true);
  } else if (theme.style === 'props') {
    drawAshlarFloor(sheet.tileContext(0, 0), pal, seedBase + 1);
    drawPropChest(sheet.tileContext(1, 0), pal, false);
    drawPropChest(sheet.tileContext(2, 0), pal, true);
    drawRunePad(sheet.tileContext(3, 0), pal);
    drawAshlarFloor(sheet.tileContext(4, 0), pal, seedBase + 5);
    drawStainedGlass(sheet.tileContext(5, 0), pal);
    drawRunePad(sheet.tileContext(6, 0), pal);
    drawBridge(sheet.tileContext(7, 0), pal, true);
  } else {
    drawAshlarFloor(sheet.tileContext(0, 0), pal, seedBase + 1, { mossy: theme.style === 'ruins' });
    drawAshlarFloor(sheet.tileContext(1, 0), pal, seedBase + 2, {
      checker: theme.style === 'castle',
      mossy: theme.style === 'ruins',
    });
    drawRunePad(sheet.tileContext(2, 0), pal);
    drawStainedGlass(sheet.tileContext(3, 0), pal);
    drawWallFace(sheet.tileContext(4, 0), pal, seedBase + 5, theme.style);
    drawStainedGlass(sheet.tileContext(5, 0), pal);
    drawRunePad(sheet.tileContext(6, 0), pal);
    drawBridge(sheet.tileContext(7, 0), pal, false);
  }

  // Row 1: 4-frame animated tile (water / starfield / gears / energy) + 4 cardinal stairs
  for (let f = 0; f < 4; f += 1) {
    if (theme.animKind === 'gears') {
      drawGearTile(sheet.tileContext(f, 1), pal, f);
    } else {
      drawAnimatedWaterOrEnergy(sheet.tileContext(f, 1), pal, f, theme.animKind);
    }
  }
  drawStairs(sheet.tileContext(4, 1), pal, 'N');
  drawStairs(sheet.tileContext(5, 1), pal, 'S');
  drawStairs(sheet.tileContext(6, 1), pal, 'E');
  drawStairs(sheet.tileContext(7, 1), pal, 'W');

  // Row 2: Portal pad, pillar, broken pillar, archway, railing, half-slab, crate/console, crystal obelisk
  drawRunePad(sheet.tileContext(0, 2), pal);
  drawPillarTexture(sheet.tileContext(1, 2), pal, false);
  drawPillarTexture(sheet.tileContext(2, 2), pal, true);
  drawAshlarFloor(sheet.tileContext(3, 2), pal, seedBase + 20, { mossy: theme.style === 'ruins' });
  drawBridge(sheet.tileContext(4, 2), pal, theme.style === 'jungle');
  drawAshlarFloor(sheet.tileContext(5, 2), pal, seedBase + 22);
  drawPropChest(sheet.tileContext(6, 2), pal, false);
  drawCrystalTile(sheet.tileContext(7, 2), pal);

  // Row 3: Conduit/Pipe H, Pipe V, Torch F1, Torch F2
  drawPipeTile(sheet.tileContext(0, 3), pal, false);
  drawPipeTile(sheet.tileContext(1, 3), pal, true);
  drawTorch(sheet.tileContext(2, 3), pal, 0);
  drawTorch(sheet.tileContext(3, 3), pal, 1);

  return sheet.toPngBuffer2x();
}

function buildThemeDescriptors(theme) {
  const P = theme.prefix;
  const pngFilename = `${theme.tilesetName}_tiles.png`;
  const textures = {
    [`${P}_FLOOR`]: [0, 0],
    [`${P}_FLOOR_ALT`]: [1, 0],
    [`${P}_PATH`]: [2, 0],
    [`${P}_ACCENT_FLOOR`]: [3, 0],
    [`${P}_WALL`]: [4, 0],
    [`${P}_WINDOW`]: [5, 0],
    [`${P}_DAIS`]: [6, 0],
    [`${P}_BRIDGE`]: [7, 0],
    [`${P}_ANIM_1`]: [0, 1],
    [`${P}_ANIM_2`]: [1, 1],
    [`${P}_ANIM_3`]: [2, 1],
    [`${P}_ANIM_4`]: [3, 1],
    [`${P}_STAIR_N`]: [4, 1],
    [`${P}_STAIR_S`]: [5, 1],
    [`${P}_STAIR_E`]: [6, 1],
    [`${P}_STAIR_W`]: [7, 1],
    [`${P}_PORTAL_PAD`]: [0, 2],
    [`${P}_PILLAR`]: [1, 2],
    [`${P}_PILLAR_BROKEN`]: [2, 2],
    [`${P}_ARCH`]: [3, 2],
    [`${P}_RAILING`]: [4, 2],
    [`${P}_TERRACE`]: [5, 2],
    [`${P}_PROP`]: [6, 2],
    [`${P}_CRYSTAL`]: [7, 2],
    [`${P}_PIPE_H`]: [0, 3],
    [`${P}_PIPE_V`]: [1, 3],
    [`${P}_TORCH_1`]: [2, 3],
    [`${P}_TORCH_2`]: [3, 3],
  };

  const tilesetJson = {
    name: theme.tilesetName,
    src: pngFilename,
    sheetSize: [512, 512],
    tileSize: 64,
    bgColor: theme.bgColor,
    textures,
    sideTextures: {
      [`${P}_FLOOR`]: `${P}_WALL`,
      [`${P}_FLOOR_ALT`]: `${P}_WALL`,
      [`${P}_PATH`]: `${P}_WALL`,
      [`${P}_ACCENT_FLOOR`]: `${P}_WALL`,
      [`${P}_DAIS`]: `${P}_WALL`,
      [`${P}_BRIDGE`]: `${P}_WALL`,
      [`${P}_TERRACE`]: `${P}_WALL`,
      [`${P}_STAIR_N`]: `${P}_WALL`,
      [`${P}_STAIR_S`]: `${P}_WALL`,
      [`${P}_STAIR_E`]: `${P}_WALL`,
      [`${P}_STAIR_W`]: `${P}_WALL`,
    },
    animations: {
      [`${P}_ANIM_1`]: {
        frames: [`${P}_ANIM_1`, `${P}_ANIM_2`, `${P}_ANIM_3`, `${P}_ANIM_4`],
        fps: 4,
      },
      [`${P}_TORCH_1`]: {
        frames: [`${P}_TORCH_1`, `${P}_TORCH_2`],
        fps: 6,
      },
    },
    emissive: {
      [`${P}_ACCENT_FLOOR`]: 0.38,
      [`${P}_WINDOW`]: 0.45,
      [`${P}_DAIS`]: 0.35,
      [`${P}_PORTAL_PAD`]: 0.6,
      [`${P}_CRYSTAL`]: 0.65,
      [`${P}_TORCH_1`]: 0.7,
    },
    tileLights: {
      [`${P}_PORTAL_PAD`]: {
        color: theme.lightColor,
        radius: 4.0,
        intensity: 0.65,
        flicker: { speed: 2.5, amount: 0.1 },
      },
      [`${P}_CRYSTAL`]: {
        color: theme.lightColor,
        radius: 3.6,
        intensity: 0.58,
        flicker: { speed: 1.8, amount: 0.08 },
      },
      [`${P}_TORCH_1`]: {
        color: [1.0, 0.68, 0.25],
        radius: 3.2,
        intensity: 0.6,
        flicker: { speed: 5.5, amount: 0.16 },
      },
    },
    tileEmitters: {
      [`${P}_PORTAL_PAD`]: { preset: theme.emitter, rate: 4 },
      [`${P}_TORCH_1`]: { preset: 'embers', rate: 5 },
    },
    tileMetadata: {
      [`${P}_FLOOR`]: { flags: { solid: false } },
      [`${P}_FLOOR_ALT`]: { flags: { solid: false } },
      [`${P}_PATH`]: { flags: { solid: false } },
      [`${P}_ACCENT_FLOOR`]: { flags: { solid: false } },
      [`${P}_DAIS`]: { flags: { solid: false } },
      [`${P}_BRIDGE`]: { flags: { solid: false } },
      [`${P}_TERRACE`]: { flags: { solid: false } },
      [`${P}_PORTAL_PAD`]: { flags: { solid: false, interactive: true } },
      [`${P}_ARCH`]: { flags: { solid: false } },
      [`${P}_WALL`]: { flags: { solid: true } },
      [`${P}_WINDOW`]: { flags: { solid: true } },
      [`${P}_PILLAR`]: { flags: { solid: true } },
      [`${P}_PILLAR_BROKEN`]: { flags: { solid: true } },
      [`${P}_RAILING`]: { flags: { solid: true } },
      [`${P}_PROP`]: { flags: { solid: true, interactive: true } },
      [`${P}_CRYSTAL`]: { flags: { solid: true, interactive: true } },
      [`${P}_ANIM_1`]: {
        flags: { solid: true, ...(theme.animKind === 'water' ? { water: true } : { hazard: true }) },
      },
      [`${P}_STAIR_N`]: { flags: { stairs: true } },
      [`${P}_STAIR_S`]: { flags: { stairs: true } },
      [`${P}_STAIR_E`]: { flags: { stairs: true } },
      [`${P}_STAIR_W`]: { flags: { stairs: true } },
    },
  };

  const fullBlock = tex => [
    'WALL_T',
    tex,
    1,
    'WALL_B',
    tex,
    1,
    'WALL_L',
    tex,
    1,
    'WALL_R',
    tex,
    1,
    'FLAT_BLOCKED',
    tex,
    1,
  ];

  const tilesJson = {
    [`${P}_FLOOR`]: ['FLAT', `${P}_FLOOR`, 0],
    [`${P}_FLOOR_ALT`]: ['FLAT', `${P}_FLOOR_ALT`, 0],
    [`${P}_PATH`]: ['FLAT', `${P}_PATH`, 0],
    [`${P}_ACCENT_FLOOR`]: ['FLAT', `${P}_ACCENT_FLOOR`, 0],
    [`${P}_DAIS`]: ['FLAT', `${P}_DAIS`, 0],
    [`${P}_PORTAL_PAD`]: ['FLAT', `${P}_PORTAL_PAD`, 0],
    [`${P}_WALL`]: fullBlock(`${P}_WALL`),
    [`${P}_WINDOW`]: fullBlock(`${P}_WINDOW`),
    [`${P}_ANIM_1`]: ['FLAT_BLOCKED', `${P}_ANIM_1`, 0],
    [`${P}_BRIDGE`]: ['BRIDGE_DECK_3D', `${P}_BRIDGE`, 0],
    [`${P}_TERRACE`]: ['SLAB_HALF_3D', `${P}_TERRACE`, 0],
    [`${P}_PILLAR`]: ['PILLAR_3D', `${P}_PILLAR`, 0],
    [`${P}_PILLAR_BROKEN`]: ['PILLAR_BROKEN_3D', `${P}_PILLAR_BROKEN`, 0],
    [`${P}_ARCH_N`]: ['ARCH_N_3D', `${P}_ARCH`, 0],
    [`${P}_ARCH_E`]: ['ARCH_E_3D', `${P}_ARCH`, 0],
    [`${P}_RAILING`]: ['RAILING_N_3D', `${P}_RAILING`, 0],
    [`${P}_PROP`]: ['CRATE_3D', `${P}_PROP`, 0],
    [`${P}_CRYSTAL`]: ['OBELISK_3D', `${P}_CRYSTAL`, 0],
    [`${P}_PIPE_H`]: ['FLAT_BLOCKED', `${P}_PIPE_H`, 0],
    [`${P}_PIPE_V`]: ['FLAT_BLOCKED', `${P}_PIPE_V`, 0],
    [`${P}_TORCH`]: ['OBELISK_3D', `${P}_TORCH_1`, 0],
    [`${P}_STAIR_N`]: ['STAIR_N_3D', `${P}_STAIR_N`, 0],
    [`${P}_STAIR_S`]: ['STAIR_S_3D', `${P}_STAIR_S`, 0],
    [`${P}_STAIR_E`]: ['STAIR_E_3D', `${P}_STAIR_E`, 0],
    [`${P}_STAIR_W`]: ['STAIR_W_3D', `${P}_STAIR_W`, 0],
  };

  const geometryJson = buildStandardGeometry();

  const relTileset = `tilesets/${theme.tilesetName}/tileset.json`;
  const relTiles = `tilesets/${theme.tilesetName}/tiles.json`;
  const relGeom = `tilesets/${theme.tilesetName}/geometry.json`;
  const relPng = `textures/${pngFilename}`;

  const packJson = {
    format: PACK_FORMAT,
    formatVersion: PACK_FORMAT_VERSION,
    id: theme.id,
    name: theme.name,
    version: '1.0.0',
    author: theme.author,
    description: theme.description,
    tags: theme.tags,
    contents: {
      tilesets: [
        {
          id: theme.tilesetName,
          name: theme.name,
          files: [relTileset, relTiles, relGeom, relPng],
          preview: relPng,
        },
      ],
    },
  };

  const curatedPngPath = path.join(PACKS_SRC_DIR, theme.id, relPng);
  const pngBuffer =
    fs.existsSync(curatedPngPath) && !process.argv.includes('--regenerate-art')
      ? fs.readFileSync(curatedPngPath)
      : renderThemeAtlas(theme);

  return {
    packJson,
    files: {
      [relTileset]: JSON.stringify(tilesetJson, null, 2) + '\n',
      [relTiles]: JSON.stringify(tilesJson, null, 2) + '\n',
      [relGeom]: JSON.stringify(geometryJson, null, 2) + '\n',
      [relPng]: pngBuffer,
    },
  };
}

export async function buildThemedPacks({
  srcRoot = PACKS_SRC_DIR,
  outDir = PACKS_OUT_DIR,
} = {}) {
  fs.mkdirSync(srcRoot, { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });
  const built = [];

  for (const theme of THEMED_PACKS) {
    const { packJson, files } = buildThemeDescriptors(theme);
    const packJsonStr = JSON.stringify(packJson, null, 2) + '\n';
    const sortedPaths = Object.keys(files).sort();

    // 1. Validate against canonical pixospritz-specs contract
    const validation = validatePackArchive(['pack.json', ...sortedPaths], packJson);
    if (!validation.valid) {
      throw new Error(
        `Invalid themed pack "${theme.id}": ${validation.issues.map(i => i.message).join('; ')}`
      );
    }

    // 2. Write unpacked source directory in packages/demos/packs/<id>/
    const packDir = path.join(srcRoot, theme.id);
    fs.mkdirSync(packDir, { recursive: true });
    fs.writeFileSync(path.join(packDir, 'pack.json'), packJsonStr, 'utf8');
    for (const relPath of sortedPaths) {
      const fullPath = path.join(packDir, relPath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, files[relPath]);
    }

    // 3. Build deterministic .pxpack archive in packages/website/packs/<id>.pxpack
    const zip = new JSZip();
    zip.file('pack.json', packJsonStr, { date: FIXED_DATE });
    for (const relPath of sortedPaths) {
      zip.file(relPath, files[relPath], { date: FIXED_DATE });
    }
    const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    const pxpackPath = path.join(outDir, `${theme.id}.pxpack`);
    fs.writeFileSync(pxpackPath, buf);

    built.push({
      id: theme.id,
      name: theme.name,
      tilesetName: theme.tilesetName,
      filename: `${theme.id}.pxpack`,
      bytes: buf.length,
      universeId: theme.universeId,
      tags: theme.tags,
      description: theme.description,
      previewBadge: theme.previewBadge,
    });
  }

  return built;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const results = await buildThemedPacks();
  for (const item of results) {
    console.log(`[themed-packs] Built ${item.filename} (${item.bytes} bytes)`);
  }
}
