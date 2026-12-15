import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEMOS = path.join(REPO, 'packages', 'demos');

// ---------------------------------------------------------------------------
// Minimal Pure-JS RGBA PNG Encoder (zero external dependencies)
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
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y += 1) {
    raw[y * (w * 4 + 1)] = 0;
    const srcOff = y * w * 4;
    raw.set(rgba.subarray(srcOff, srcOff + w * 4), y * (w * 4 + 1) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
function writePng(filePath, w, h, rgba) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, encodePng(w, h, rgba));
}

// ---------------------------------------------------------------------------
// Deterministic PRNG & Periodic Multi-Octave Noise
// ---------------------------------------------------------------------------
function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fbmField(sz, seed, baseFreq = 2, octaves = 4) {
  const rng = makeRng(seed);
  const acc = new Float32Array(sz * sz);
  let amp = 1.0;
  let total = 0.0;
  for (let o = 0; o < octaves; o += 1) {
    const freq = baseFreq * (1 << o);
    for (let j = 0; j < 2; j += 1) {
      const px = rng() * Math.PI * 2;
      const py = rng() * Math.PI * 2;
      const ang = rng() * Math.PI * 2;
      const kx = Math.round(Math.cos(ang) * freq) || 1;
      const ky = Math.round(Math.sin(ang) * freq) || 1;
      for (let y = 0; y < sz; y += 1) {
        for (let x = 0; x < sz; x += 1) {
          acc[y * sz + x] += amp * Math.sin(((x * kx + y * ky) / sz) * Math.PI * 2 + px + py * 0.5);
        }
      }
      total += amp;
    }
    amp *= 0.55;
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < acc.length; i += 1) {
    acc[i] /= total;
    if (acc[i] < lo) lo = acc[i];
    if (acc[i] > hi) hi = acc[i];
  }
  const span = Math.max(1e-5, hi - lo);
  for (let i = 0; i < acc.length; i += 1) acc[i] = (acc[i] - lo) / span;
  return acc;
}

// 4x4 Bayer dithering matrix for crisp 16-bit/32-bit 2.5HD pixel transitions
const BAYER4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
].map(v => v / 16 - 0.5);

// Lush Botanical & Tomb-of-the-Unknown-King Palettes
const PAL_LUSH_GRASS = [
  [13, 44, 38],
  [22, 68, 44],
  [38, 102, 48],
  [66, 140, 54],
  [112, 178, 66],
  [168, 214, 90],
  [214, 236, 134],
];
const PAL_JUNGLE = [
  [9, 32, 34],
  [16, 54, 46],
  [28, 84, 52],
  [52, 122, 58],
  [96, 162, 68],
  [156, 206, 94],
];
const PAL_SKY_GRASS = [
  [18, 56, 46],
  [34, 92, 54],
  [58, 134, 60],
  [98, 176, 70],
  [152, 212, 88],
  [208, 238, 126],
];
const PAL_DUSK_GRASS = [
  [18, 38, 40],
  [32, 64, 48],
  [54, 96, 54],
  [88, 132, 64],
  [140, 168, 82],
  [198, 206, 118],
];
const PAL_MOSSY_STONE = [
  [32, 34, 44],
  [62, 66, 76],
  [98, 100, 106],
  [138, 134, 126],
  [178, 164, 140],
  [216, 200, 168],
];
const PAL_CLIFF_EARTH = [
  [38, 24, 26],
  [74, 46, 38],
  [114, 74, 54],
  [152, 106, 74],
  [188, 144, 102],
];
const PAL_MARBLE = [
  [114, 104, 96],
  [158, 148, 134],
  [198, 188, 170],
  [228, 220, 200],
  [246, 240, 224],
];
const PAL_SACRED_WATER = [
  [12, 56, 72],
  [20, 96, 112],
  [42, 148, 156],
  [96, 198, 198],
  [178, 236, 228],
  [242, 254, 246],
];
const PAL_OCEAN = [
  [14, 48, 92],
  [22, 86, 142],
  [44, 138, 188],
  [96, 188, 222],
  [184, 232, 246],
  [244, 252, 255],
];
const PAL_LAVA = [
  [28, 16, 24],
  [82, 20, 20],
  [168, 42, 18],
  [234, 104, 26],
  [254, 186, 56],
  [255, 244, 164],
];
const PAL_WOOD = [
  [42, 24, 18],
  [78, 46, 28],
  [118, 74, 44],
  [156, 104, 62],
  [194, 142, 88],
];
const FLOWERS = [
  [232, 88, 148],  // Bougainvillea magenta
  [178, 126, 236], // Tomb lavender/violet
  [252, 208, 76],  // Sun marigold gold
  [246, 242, 252], // Jasmine white
  [244, 136, 92],  // Hibiscus coral
];

function setPx(buf, w, h, x, y, col, a = 255, wrap = false) {
  let px = x;
  let py = y;
  if (wrap) {
    px = ((x % w) + w) % w;
    py = ((y % h) + h) % h;
  } else if (px < 0 || py < 0 || px >= w || py >= h) {
    return;
  }
  const o = (py * w + px) * 4;
  buf[o] = col[0];
  buf[o + 1] = col[1];
  buf[o + 2] = col[2];
  buf[o + 3] = a;
}

function quantizeRamp(sz, field, pal, dither = 0.3) {
  const out = new Uint8Array(sz * sz * 4);
  const maxIdx = pal.length - 1;
  for (let y = 0; y < sz; y += 1) {
    for (let x = 0; x < sz; x += 1) {
      const b = BAYER4[(y & 3) * 4 + (x & 3)];
      const v = Math.max(0, Math.min(1, field[y * sz + x])) * maxIdx + b * dither;
      const idx = Math.max(0, Math.min(maxIdx, Math.round(v)));
      setPx(out, sz, sz, x, y, pal[idx]);
    }
  }
  return out;
}

function drawGrassTuft(buf, sz, cx, cy, pal, rng) {
  const blades = [[-2, -3], [-1, -4], [0, -5], [1, -4], [2, -3]];
  for (const [bx, by] of blades) {
    if (rng() < 0.22) continue;
    const steps = Math.max(2, Math.abs(by));
    for (let s = 0; s < steps; s += 1) {
      const t = s / Math.max(1, steps - 1);
      const px = cx + Math.round(bx * t);
      const py = cy - s;
      const ci = s === 0 ? 1 : s === steps - 1 ? pal.length - 1 : Math.min(pal.length - 2, 2 + s);
      setPx(buf, sz, sz, px, py, pal[ci], 255, true);
    }
  }
  setPx(buf, sz, sz, cx - 1, cy + 1, pal[0], 255, true);
  setPx(buf, sz, sz, cx, cy + 1, pal[0], 255, true);
  setPx(buf, sz, sz, cx + 1, cy + 1, pal[0], 255, true);
}

function drawFlowerCluster(buf, sz, cx, cy, col, leafPal) {
  for (const [dx, dy] of [[-2, 1], [-1, 1], [0, 2], [1, 1], [2, 1]]) setPx(buf, sz, sz, cx + dx, cy + dy, leafPal[0], 255, true);
  for (const [dx, dy] of [[-2, 0], [2, 0], [-1, 1], [1, 1]]) setPx(buf, sz, sz, cx + dx, cy + dy, leafPal[3], 255, true);
  const hi = col.map(c => Math.min(255, Math.round(c * 1.18 + 18)));
  const sh = col.map(c => Math.max(0, Math.round(c * 0.65)));
  for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) setPx(buf, sz, sz, cx + dx, cy + dy, col, 255, true);
  setPx(buf, sz, sz, cx - 1, cy - 1, hi, 255, true);
  setPx(buf, sz, sz, cx + 1, cy + 1, sh, 255, true);
  setPx(buf, sz, sz, cx, cy, [255, 246, 178], 255, true);
}

function tileLushMeadow(sz, seed, pal = PAL_LUSH_GRASS, wildflowers = false, density = 28) {
  const b1 = fbmField(sz, seed, 2, 4);
  const b2 = fbmField(sz, seed + 77, 5, 3);
  const sun = fbmField(sz, seed + 13, 2, 2);
  const field = new Float32Array(sz * sz);
  for (let i = 0; i < field.length; i += 1) {
    const base = b1[i] * 0.65 + b2[i] * 0.35;
    field[i] = Math.min(1, base * 0.72 + Math.max(0, sun[i] - 0.45) * 0.64);
  }
  const buf = quantizeRamp(sz, field, pal, 0.36);
  const rng = makeRng(seed + 100);
  for (let i = 0; i < density; i += 1) {
    drawGrassTuft(buf, sz, Math.floor(rng() * sz), Math.floor(rng() * sz), pal, rng);
  }
  if (wildflowers) {
    const count = Math.max(5, Math.floor(sz / 8));
    for (let i = 0; i < count; i += 1) {
      drawFlowerCluster(
        buf,
        sz,
        4 + Math.floor(rng() * (sz - 8)),
        4 + Math.floor(rng() * (sz - 8)),
        FLOWERS[i % FLOWERS.length],
        pal
      );
    }
  }
  return buf;
}

function tileJungleCanopy(sz, seed, withBlossoms = true) {
  const base = fbmField(sz, seed, 3, 4);
  for (let i = 0; i < base.length; i += 1) base[i] *= 0.55;
  const buf = quantizeRamp(sz, base, PAL_JUNGLE, 0.3);
  const rng = makeRng(seed + 55);
  const clusters = Math.max(18, Math.floor(sz * 0.55));
  for (let k = 0; k < clusters; k += 1) {
    const cx = Math.floor(rng() * sz);
    const cy = Math.floor(rng() * sz);
    const rad = 3 + Math.floor(rng() * 4);
    for (let dy = -rad; dy <= rad; dy += 1) {
      for (let dx = -rad; dx <= rad; dx += 1) {
        const d2 = dx * dx + dy * dy;
        if (d2 <= rad * rad) {
          const l = (-dx * 0.45 - dy * 0.75) / Math.max(1, rad);
          let ci = l > 0.48 ? 5 : l > 0.15 ? 4 : l > -0.15 ? 3 : l > -0.45 ? 2 : 1;
          if (d2 >= (rad - 1) * (rad - 1) && dy > 0) ci = 0;
          setPx(buf, sz, sz, cx + dx, cy + dy, PAL_JUNGLE[ci], 255, true);
        }
      }
    }
  }
  // Arching tropical fern fronds
  for (let f = 0; f < 6; f += 1) {
    const fx = Math.floor(rng() * sz);
    const fy = Math.floor(rng() * sz);
    const ang = rng() * Math.PI * 2;
    for (let t = 1; t < 10; t += 1) {
      const px = fx + Math.round(Math.cos(ang) * t);
      const py = fy + Math.round(Math.sin(ang) * t);
      setPx(buf, sz, sz, px, py, PAL_JUNGLE[t > 6 ? 5 : 4], 255, true);
      setPx(buf, sz, sz, px + Math.round(-Math.sin(ang) * 2), py + Math.round(Math.cos(ang) * 2), PAL_JUNGLE[3], 255, true);
      setPx(buf, sz, sz, px - Math.round(-Math.sin(ang) * 2), py - Math.round(Math.cos(ang) * 2), PAL_JUNGLE[2], 255, true);
    }
  }
  if (withBlossoms) {
    const count = Math.max(7, Math.floor(sz / 7));
    for (let i = 0; i < count; i += 1) {
      drawFlowerCluster(
        buf,
        sz,
        4 + Math.floor(rng() * (sz - 8)),
        4 + Math.floor(rng() * (sz - 8)),
        FLOWERS[i % FLOWERS.length],
        PAL_JUNGLE
      );
    }
  }
  return buf;
}

function tileMossyCobbles(sz, seed, pal = PAL_MOSSY_STONE, mossAmount = 0.65, rows = 4, cols = 4) {
  const rng = makeRng(seed);
  const pts = [];
  const tints = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const px = ((c + 0.5 + (rng() - 0.5) * 0.44 + (r % 2 ? 0.5 : 0)) * (sz / cols) + sz) % sz;
      const py = ((r + 0.5 + (rng() - 0.5) * 0.4) * (sz / rows) + sz) % sz;
      pts.push([px, py]);
      tints.push((rng() - 0.5) * 0.32);
    }
  }
  const grain = fbmField(sz, seed + 17, 4, 3);
  const mossNoise = fbmField(sz, seed + 91, 3, 4);
  const stoneField = new Float32Array(sz * sz);
  const edgeArr = new Float32Array(sz * sz);
  const scaleDen = (sz / Math.max(rows, cols)) * 0.65;

  for (let y = 0; y < sz; y += 1) {
    for (let x = 0; x < sz; x += 1) {
      let d1 = 1e6;
      let d2 = 1e6;
      let sid = 0;
      let bvx = 0;
      let bvy = 0;
      for (let i = 0; i < pts.length; i += 1) {
        let dx = ((x - pts[i][0] + sz * 0.5) % sz + sz) % sz - sz * 0.5;
        let dy = ((y - pts[i][1] + sz * 0.5) % sz + sz) % sz - sz * 0.5;
        const dist = Math.hypot(dx, dy) * 0.65 + Math.max(Math.abs(dx), Math.abs(dy)) * 0.45;
        if (dist < d1) {
          d2 = d1;
          d1 = dist;
          sid = i;
          bvx = dx;
          bvy = dy;
        } else if (dist < d2) {
          d2 = dist;
        }
      }
      const idx = y * sz + x;
      edgeArr[idx] = d2 - d1;
      const bevel = Math.max(-0.4, Math.min(0.4, (-bvx * 0.45 - bvy * 0.65) / scaleDen));
      stoneField[idx] = Math.max(0, Math.min(1, 0.52 + tints[sid] + bevel * 0.55 + (grain[idx] - 0.5) * 0.28));
    }
  }
  const buf = quantizeRamp(sz, stoneField, pal, 0.25);
  const mossField = new Float32Array(sz * sz);
  for (let i = 0; i < mossField.length; i += 1) mossField[i] = Math.min(1, mossNoise[i] * 0.85 + 0.15);
  const mossBuf = quantizeRamp(sz, mossField, PAL_LUSH_GRASS, 0.25);

  const groutW = sz >= 64 ? 1.5 : 1.1;
  const nearW = sz >= 64 ? 3.5 : 2.2;
  const mossMask = new Uint8Array(sz * sz);
  for (let y = 0; y < sz; y += 1) {
    for (let x = 0; x < sz; x += 1) {
      const i = y * sz + x;
      const e = edgeArr[i];
      const mn = mossNoise[i];
      if (e < groutW) setPx(buf, sz, sz, x, y, pal[0]);
      if ((e < groutW && mn > 1 - mossAmount) || (e < nearW && mn > 1.15 - mossAmount * 0.75)) {
        const o = i * 4;
        buf[o] = mossBuf[o];
        buf[o + 1] = mossBuf[o + 1];
        buf[o + 2] = mossBuf[o + 2];
        mossMask[i] = 1;
      }
    }
  }
  for (let t = 0; t < Math.floor(12 * mossAmount); t += 1) {
    const gx = 2 + Math.floor(rng() * (sz - 4));
    const gy = 2 + Math.floor(rng() * (sz - 4));
    if (mossMask[gy * sz + gx]) drawGrassTuft(buf, sz, gx, gy, PAL_LUSH_GRASS, rng);
  }
  return buf;
}

function tileMossyCliffWall(sz, seed, pal = PAL_CLIFF_EARTH, mossCap = true, carvedRuin = false) {
  const buf = tileMossyCobbles(sz, seed, pal, mossCap ? 0.42 : 0.08, 4, 3);
  const rng = makeRng(seed + 44);
  if (carvedRuin && sz >= 64) {
    for (let x = 0; x < sz; x += 1) {
      setPx(buf, sz, sz, x, 10, pal[pal.length - 1]);
      setPx(buf, sz, sz, x, 11, pal[pal.length - 1]);
      setPx(buf, sz, sz, x, 12, pal[0]);
      setPx(buf, sz, sz, x, 13, pal[0]);
    }
    for (let bx = 4; bx < sz - 10; bx += 16) {
      for (let y = 26; y < 36; y += 1) {
        for (let x = bx; x < bx + 10; x += 1) {
          const isEdge = x === bx || x === bx + 9 || y === 26 || y === 35;
          const isCore = x >= bx + 3 && x <= bx + 6 && y >= 29 && y <= 32;
          setPx(buf, sz, sz, x, y, pal[isEdge || isCore ? 1 : 3]);
        }
      }
    }
  }
  if (mossCap) {
    const capH = Math.max(6, Math.floor(sz / 6));
    for (let x = 0; x < sz; x += 1) {
      const drip = Math.round(Math.sin(x * 0.35 + seed) * 3 + rng() * 4);
      const depth = Math.min(sz - 2, capH + Math.max(0, drip));
      for (let y = 0; y < depth; y += 1) {
        const t = y / Math.max(1, depth);
        const ci = y < 2 ? 6 : t < 0.35 ? 5 : t < 0.72 ? 3 : 1;
        setPx(buf, sz, sz, x, y, PAL_LUSH_GRASS[ci]);
      }
      setPx(buf, sz, sz, x, depth, PAL_LUSH_GRASS[0]);
    }
    const vines = Math.max(3, Math.floor(sz / 14));
    for (let v = 0; v < vines; v += 1) {
      const vx = 3 + Math.floor(rng() * (sz - 6));
      const vlen = Math.floor(sz * (0.35 + rng() * 0.45));
      for (let vy = capH - 2; vy < vlen; vy += 1) {
        const px = (vx + Math.round(Math.sin(vy * 0.3 + vx) * 1.3) + sz) % sz;
        setPx(buf, sz, sz, px, vy, PAL_LUSH_GRASS[1]);
        if (vy % 3 === 0) {
          const side = Math.floor(vy / 3) % 2 === 0 ? 1 : -1;
          setPx(buf, sz, sz, (px + side + sz) % sz, vy, PAL_LUSH_GRASS[4]);
          if (vy + 1 < sz) setPx(buf, sz, sz, (px + side + sz) % sz, vy + 1, PAL_LUSH_GRASS[2]);
        }
      }
    }
  }
  return buf;
}

function tileSacredWater(sz, frame = 0, pal = PAL_SACRED_WATER, lilyPad = false) {
  const rng = makeRng(707);
  const pts = Array.from({ length: 12 }, () => [rng() * sz, rng() * sz]);
  const swell = fbmField(sz, 715, 2, 3);
  const field = new Float32Array(sz * sz);
  const webArr = new Float32Array(sz * sz);
  const sx = frame * (sz / 4) * 0.5;
  const sy = frame * (sz / 4) * 0.25;
  const div = sz >= 64 ? 4.2 : 2.6;

  for (let y = 0; y < sz; y += 1) {
    for (let x = 0; x < sz; x += 1) {
      let d1 = 1e6;
      let d2 = 1e6;
      for (const [px, py] of pts) {
        const qx = (px + sx) % sz;
        const qy = (py + sy) % sz;
        const dx = ((x - qx + sz * 0.5) % sz + sz) % sz - sz * 0.5;
        const dy = ((y - qy + sz * 0.5) % sz + sz) % sz - sz * 0.5;
        const dist = Math.hypot(dx, dy);
        if (dist < d1) {
          d2 = d1;
          d1 = dist;
        } else if (dist < d2) {
          d2 = dist;
        }
      }
      const web = Math.pow(Math.max(0, Math.min(1, 1 - (d2 - d1) / div)), 1.65);
      const i = y * sz + x;
      webArr[i] = web;
      field[i] = Math.min(1, swell[i] * 0.42 + 0.16 + web * 0.68);
    }
  }
  const buf = quantizeRamp(sz, field, pal, 0.22);
  for (let y = 0; y < sz; y += 1) {
    for (let x = 0; x < sz; x += 1) {
      if (webArr[y * sz + x] > 0.78) setPx(buf, sz, sz, x, y, pal[pal.length - 1]);
    }
  }
  if (lilyPad && sz >= 64) {
    const lx = ((44 + frame) % (sz - 12)) + 6;
    const ly = 18 + (frame % 2);
    for (let dy = -7; dy <= 7; dy += 1) {
      for (let dx = -8; dx <= 8; dx += 1) {
        if ((dx * dx) / 64 + (dy * dy) / 49 <= 1 && !(dx > 2 && Math.abs(dy) < 2)) {
          const ci = dy < -2 ? 4 : dy < 2 ? 3 : 1;
          setPx(buf, sz, sz, lx + dx, ly + dy, PAL_LUSH_GRASS[ci], 255, true);
        }
      }
    }
    drawFlowerCluster(buf, sz, lx - 1, ly - 1, [248, 152, 188], PAL_LUSH_GRASS);
  }
  return buf;
}

function tileMarblePlaza(sz, seed, brassInlay = true, mossCorners = true) {
  const grain = fbmField(sz, seed, 2, 4);
  const vein = fbmField(sz, seed + 19, 3, 3);
  const field = new Float32Array(sz * sz);
  for (let i = 0; i < field.length; i += 1) {
    const vl = Math.exp(-Math.pow((vein[i] - 0.52) * 14, 2)) * 0.25;
    field[i] = Math.max(0, Math.min(1, grain[i] * 0.68 + 0.26 - vl));
  }
  const buf = quantizeRamp(sz, field, PAL_MARBLE, 0.2);
  const half = sz >> 1;
  for (const g of [0, half]) {
    for (let i = 0; i < sz; i += 1) {
      setPx(buf, sz, sz, i, g, PAL_MARBLE[0]);
      setPx(buf, sz, sz, g, i, PAL_MARBLE[0]);
      setPx(buf, sz, sz, i, (g + 1) % sz, PAL_MARBLE[PAL_MARBLE.length - 1]);
      setPx(buf, sz, sz, (g + 1) % sz, i, PAL_MARBLE[PAL_MARBLE.length - 1]);
    }
  }
  if (brassInlay && sz >= 64) {
    for (let y = 0; y < sz; y += 1) {
      for (let x = 0; x < sz; x += 1) {
        const d = Math.abs(x - half) + Math.abs(y - half);
        if (d >= 16 && d <= 18) setPx(buf, sz, sz, x, y, [214, 174, 86]);
        else if (d === 15) setPx(buf, sz, sz, x, y, [128, 96, 44]);
        else if (d === 19) setPx(buf, sz, sz, x, y, [248, 224, 146]);
      }
    }
  }
  if (mossCorners && sz >= 64) {
    const rng = makeRng(seed + 5);
    for (const [cx, cy] of [[2, 2], [half + 1, half + 1], [sz - 3, 2]]) {
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [2, 0], [1, 1]]) {
        if (rng() < 0.8) setPx(buf, sz, sz, cx + dx, cy + dy, PAL_LUSH_GRASS[dx + dy < 2 ? 3 : 4], 255, true);
      }
    }
  }
  return buf;
}

function tileWoodBridge(sz, seed) {
  const grain = fbmField(sz, seed, 2, 4);
  for (let i = 0; i < grain.length; i += 1) grain[i] = Math.min(1, grain[i] * 0.6 + 0.24);
  const buf = quantizeRamp(sz, grain, PAL_WOOD, 0.25);
  const plank = Math.max(8, sz >> 2);
  for (let y = 0; y < sz; y += plank) {
    for (let x = 0; x < sz; x += 1) {
      setPx(buf, sz, sz, x, y, PAL_WOOD[0]);
      setPx(buf, sz, sz, x, (y + 1) % sz, PAL_WOOD[PAL_WOOD.length - 1]);
    }
    setPx(buf, sz, sz, 3, (y + 3) % sz, [54, 58, 70]);
    setPx(buf, sz, sz, 4, (y + 3) % sz, [54, 58, 70]);
    setPx(buf, sz, sz, sz - 5, (y + 3) % sz, [54, 58, 70]);
    setPx(buf, sz, sz, sz - 4, (y + 3) % sz, [54, 58, 70]);
  }
  return buf;
}

function tileStairs(sz, dir, pal = PAL_MOSSY_STONE, trim = [108, 178, 72]) {
  const buf = new Uint8Array(sz * sz * 4);
  const grain = fbmField(sz, 140, 3, 3);
  const stepH = sz >> 2;
  for (let s = 0; s < 4; s += 1) {
    const baseV = (dir === 'S' || dir === 'E' ? s : 3 - s) * 0.16 + 0.32;
    for (let dy = 0; dy < stepH; dy += 1) {
      const y = s * stepH + dy;
      for (let x = 0; x < sz; x += 1) {
        const v = Math.max(0, Math.min(1, baseV + (grain[y * sz + x] - 0.5) * 0.22));
        const idx = Math.max(0, Math.min(pal.length - 1, Math.round(v * (pal.length - 1))));
        let col = pal[idx];
        if (dy === 0) col = pal[pal.length - 1];
        else if (dy === 1) col = trim;
        else if (dy === stepH - 1 || x < 2 || x >= sz - 2) col = pal[0];
        if (dir === 'N' || dir === 'S') setPx(buf, sz, sz, x, y, col);
        else setPx(buf, sz, sz, y, x, col);
      }
    }
  }
  return buf;
}

function tileGlowPad(sz, baseTile, glowCol, frame = 0) {
  const buf = new Uint8Array(baseTile);
  const half = sz / 2;
  const rOut = sz * 0.36 + (frame % 2) * 1.5;
  const rIn = sz * 0.22;
  const hi = glowCol.map(c => Math.min(255, Math.round(c * 1.35 + 45)));
  const core = glowCol.map((c, i) => Math.min(255, Math.round(c * 0.5 + [240, 252, 255][i] * 0.5)));
  for (let y = 0; y < sz; y += 1) {
    for (let x = 0; x < sz; x += 1) {
      const d = Math.hypot(x - half, y - half);
      if (d <= rOut && d >= rOut - 3) setPx(buf, sz, sz, x, y, glowCol);
      else if (d <= rIn && d >= rIn - 2.5) setPx(buf, sz, sz, x, y, hi);
      else if (d < rIn - 3.5) setPx(buf, sz, sz, x, y, core);
    }
  }
  return buf;
}

function tileObsidianLava(sz, cracked = false, seed = 201) {
  const buf = tileMossyCobbles(sz, seed, [[22, 16, 26], [44, 30, 42], [74, 48, 56], [108, 68, 66], [144, 92, 78]], 0, 4, 4);
  if (cracked) {
    for (let y = 0; y < sz; y += 1) {
      for (let x = 0; x < sz; x += 1) {
        const o = (y * sz + x) * 4;
        if (buf[o] < 32 && buf[o + 1] < 24) {
          const core = (x + y) % 3 === 0;
          setPx(buf, sz, sz, x, y, core ? [255, 224, 92] : [248, 128, 32]);
        }
      }
    }
  }
  return buf;
}

function blit(dst, dw, dh, src, sw, sh, dx, dy) {
  for (let y = 0; y < sh; y += 1) {
    const ty = dy + y;
    if (ty < 0 || ty >= dh) continue;
    for (let x = 0; x < sw; x += 1) {
      const tx = dx + x;
      if (tx < 0 || tx >= dw) continue;
      const so = (y * sw + x) * 4;
      const to = (ty * dw + tx) * 4;
      dst[to] = src[so];
      dst[to + 1] = src[so + 1];
      dst[to + 2] = src[so + 2];
      dst[to + 3] = src[so + 3];
    }
  }
}

// ---------------------------------------------------------------------------
// Painterly Botanical & Ancient Ruin Landmark Sprites
// ---------------------------------------------------------------------------
function addOutline(rgba, w, h, col = [14, 28, 26]) {
  const out = new Uint8Array(rgba);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (rgba[(y * w + x) * 4 + 3] > 180) continue;
      const hasN =
        (y > 0 && rgba[((y - 1) * w + x) * 4 + 3] > 180) ||
        (y < h - 1 && rgba[((y + 1) * w + x) * 4 + 3] > 180) ||
        (x > 0 && rgba[(y * w + x - 1) * 4 + 3] > 180) ||
        (x < w - 1 && rgba[(y * w + x + 1) * 4 + 3] > 180);
      if (hasN) setPx(out, w, h, x, y, col, 255);
    }
  }
  return out;
}

function paintLeafClump(rgba, w, h, cx, cy, rx, ry, pal, rng, blossoms = true) {
  const nSub = Math.max(14, Math.floor((rx * ry) / 11));
  for (let i = 0; i < nSub; i += 1) {
    const ang = rng() * Math.PI * 2;
    const dist = rng() * 0.88;
    const sx = Math.round(cx + Math.cos(ang) * rx * dist);
    const sy = Math.round(cy + Math.sin(ang) * ry * dist);
    const sr = 3 + Math.floor(rng() * 4);
    for (let dy = -sr; dy <= sr; dy += 1) {
      for (let dx = -sr; dx <= sr; dx += 1) {
        if (dx * dx + dy * dy <= sr * sr + Math.floor(rng() * 3) - 1) {
          const px = sx + dx;
          const py = sy + dy;
          if (px >= 0 && px < w && py >= 0 && py < h) {
            const nx = (px - cx) / Math.max(1, rx);
            const ny = (py - cy) / Math.max(1, ry);
            const lit = -0.35 * nx - 0.72 * ny + (dy < 0 ? 0.28 : -0.18);
            let ci = lit > 0.55 ? 5 : lit > 0.22 ? 4 : lit > -0.12 ? 3 : lit > -0.45 ? 2 : 1;
            if (ny > 0.55 && dy > 0) ci = 0;
            setPx(rgba, w, h, px, py, pal[Math.min(ci, pal.length - 1)]);
          }
        }
      }
    }
  }
  if (blossoms) {
    const count = Math.max(3, Math.floor(rx / 5));
    for (let b = 0; b < count; b += 1) {
      const bx = Math.round(cx + (rng() - 0.5) * rx * 1.4);
      const by = Math.round(cy + (rng() - 0.5) * ry * 1.2);
      const fc = FLOWERS[b % FLOWERS.length];
      for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) setPx(rgba, w, h, bx + dx, by + dy, fc);
      setPx(rgba, w, h, bx, by, [255, 248, 196]);
    }
  }
}

function renderSacredTreeSheet(variant) {
  const sheet = new Uint8Array(256 * 128 * 4);
  for (let frame = 0; frame < 2; frame += 1) {
    const rgba = new Uint8Array(128 * 128 * 4);
    const rng = makeRng(variant === 'ancient' ? 300 : variant === 'cypress' ? 400 : 500);
    const sway = frame === 1 ? 1 : 0;
    for (let y = 106; y <= 120; y += 1) {
      for (let x = 24; x <= 104; x += 1) {
        if (((x - 64) / 38) ** 2 + ((y - 114) / 7) ** 2 <= 1) setPx(rgba, 128, 128, x, y, [14, 24, 24], 115);
      }
    }
    if (variant === 'ancient') {
      for (let y = 62; y < 113; y += 1) {
        const t = (y - 62) / 50;
        const hw = Math.round(8 + t ** 2.2 * 16);
        const cx = 64 + Math.round(Math.sin(t * 4) * 2);
        for (let x = cx - hw; x <= cx + hw; x += 1) {
          const u = (x - cx) / Math.max(1, hw);
          const ci = u < -0.35 ? 4 : u < 0.05 ? 3 : u < 0.45 ? 2 : 1;
          setPx(rgba, 128, 128, x, y, y > 96 && Math.abs(u) > 0.45 && (x + y) % 3 === 0 ? PAL_LUSH_GRASS[3] : PAL_WOOD[ci]);
        }
      }
      for (const [lx, ly, rx, ry] of [
        [40 + sway, 58, 22, 16], [88 + sway, 58, 22, 16], [64 + sway, 52, 28, 18],
        [46 + sway, 40, 20, 15], [82 + sway, 40, 20, 15], [64 + sway, 28, 24, 16],
      ]) {
        paintLeafClump(rgba, 128, 128, lx, ly, rx, ry, PAL_JUNGLE, rng, true);
      }
      for (const vx of [34, 48, 78, 92]) {
        const vlen = 14 + Math.floor(rng() * 12);
        for (let dy = 0; dy < vlen; dy += 1) {
          setPx(rgba, 128, 128, vx + sway + Math.round(Math.sin(dy * 0.3 + frame) * 1.2), 62 + dy, PAL_LUSH_GRASS[dy % 2 === 0 ? 4 : 2]);
        }
      }
    } else if (variant === 'cypress') {
      for (let y = 88; y < 114; y += 1) {
        for (let x = 59; x < 70; x += 1) setPx(rgba, 128, 128, x, y, PAL_WOOD[x < 63 ? 3 : x < 67 ? 2 : 1]);
      }
      for (const [lx, ly, rx, ry] of [
        [64 + sway, 84, 22, 14], [64 + sway, 68, 19, 14], [64 + sway, 52, 16, 13], [64 + sway, 36, 13, 12], [64 + sway, 22, 9, 10],
      ]) {
        paintLeafClump(rgba, 128, 128, lx, ly, rx, ry, PAL_LUSH_GRASS, rng, true);
      }
    } else {
      for (let y = 86; y < 115; y += 1) {
        const t = (y - 86) / 29;
        const hw = Math.round(24 - Math.sin(t * Math.PI * 0.7) * 5);
        for (let x = 64 - hw; x <= 64 + hw; x += 1) {
          const u = (x - 64) / Math.max(1, hw);
          const ci = y < 90 ? 5 : u < -0.2 ? 4 : u < 0.35 ? 3 : 1;
          setPx(rgba, 128, 128, x, y, y === 94 && ((x & 3) < 2) ? PAL_MOSSY_STONE[1] : PAL_MOSSY_STONE[ci]);
        }
      }
      for (let y = 54; y < 88; y += 1) {
        const cx = 64 + Math.round((88 - y) * 0.08);
        for (let x = cx - 4; x <= cx + 4; x += 1) setPx(rgba, 128, 128, x, y, PAL_WOOD[x < cx ? 3 : 1]);
      }
      paintLeafClump(rgba, 128, 128, 52 + sway, 76, 14, 10, PAL_JUNGLE, rng, true);
      paintLeafClump(rgba, 128, 128, 76 + sway, 76, 14, 10, PAL_JUNGLE, rng, true);
      for (const deg of [-155, -125, -95, -60, -25, 10, 170]) {
        const ang = ((deg + sway * 3) * Math.PI) / 180;
        for (let t = 1; t < 34; t += 1) {
          const fx = Math.round(65 + Math.cos(ang) * t * 1.15);
          const fy = Math.round(52 + Math.sin(ang) * t * 0.85 + t * t * 0.022);
          for (let lw = -2; lw <= 2; lw += 1) setPx(rgba, 128, 128, fx, fy + lw, PAL_JUNGLE[lw < 0 ? 5 : lw === 0 ? 4 : 2]);
        }
      }
    }
    blit(sheet, 256, 128, addOutline(rgba, 128, 128), 128, 128, frame * 128, 0);
  }
  return sheet;
}

function renderMossyFountainSheet(w, h) {
  const sheet = new Uint8Array(w * 2 * h * 4);
  const stoneNoise = fbmField(64, 812, 4, 3);
  for (let frame = 0; frame < 2; frame += 1) {
    const rgba = new Uint8Array(w * h * 4);
    const cx = w >> 1;
    const by = Math.floor(h * 0.78);
    const rx = Math.floor(w * 0.36);
    const ry = Math.floor(h * 0.14);
    for (let y = by + 4; y < Math.min(h, by + ry + 14); y += 1) {
      for (let x = cx - rx - 4; x <= cx + rx + 4; x += 1) {
        if (((x - cx) / (rx + 4)) ** 2 + ((y - (by + ry + 4)) / 9) ** 2 <= 1) setPx(rgba, w, h, x, y, [14, 22, 26], 110);
      }
    }
    for (let y = by - ry; y < by + ry + 14; y += 1) {
      for (let x = cx - rx; x <= cx + rx; x += 1) {
        const nx = (x - cx) / Math.max(1, rx);
        const ny = (y - by) / Math.max(1, ry);
        const nVal = stoneNoise[((y & 63) * 64) + (x & 63)];
        if (nx * nx + ny * ny <= 1) {
          if (nx * nx + ny * ny <= 0.68) {
            const ripple = Math.sin(Math.hypot(x - cx, (y - by) * 2.2) * 0.6 - frame * 1.6);
            setPx(rgba, w, h, x, y, PAL_SACRED_WATER[ripple > 0.45 ? 4 : ripple > -0.2 ? 3 : 2]);
          } else {
            const lit = Math.max(0, Math.min(1, 0.55 - nx * 0.25 - ny * 0.28 + (nVal - 0.5) * 0.28));
            setPx(rgba, w, h, x, y, PAL_MOSSY_STONE[Math.min(5, Math.max(1, Math.round(lit * 5)))]);
          }
        } else if (Math.abs(nx) <= 1 && y > by && y < by + Math.floor(ry * 1.25)) {
          const lit = Math.max(0, Math.min(1, 0.48 - nx * 0.32 - ((y - by) / (ry * 1.5)) * 0.2 + (nVal - 0.5) * 0.26));
          let ci = Math.min(5, Math.max(1, Math.round(lit * 5)));
          if (Math.abs(x - cx) % 10 === 0) ci = Math.max(1, ci - 1);
          setPx(rgba, w, h, x, y, PAL_MOSSY_STONE[ci]);
        }
      }
    }
    for (let y = Math.floor(h * 0.22); y < by; y += 1) {
      const t = (y - h * 0.22) / (by - h * 0.22);
      const pw = Math.max(3, Math.round(w * (0.05 + Math.sin(t * Math.PI) * 0.045)));
      for (let x = cx - pw; x <= cx + pw; x += 1) {
        const u = (x - cx) / Math.max(1, pw);
        const nVal = stoneNoise[((y & 63) * 64) + (x & 63)];
        const lit = Math.max(0, Math.min(1, 0.52 - u * 0.35 + (nVal - 0.5) * 0.22));
        setPx(rgba, w, h, x, y, PAL_MOSSY_STONE[Math.min(5, Math.max(1, Math.round(lit * 5)))]);
      }
    }
    const uy = Math.floor(h * 0.44);
    const urx = Math.floor(w * 0.18);
    for (let y = uy - 4; y <= uy + 7; y += 1) {
      const hw = Math.round(urx * (1 - Math.max(0, y - uy) / 14));
      for (let x = cx - hw; x <= cx + hw; x += 1) {
        const u = (x - cx) / Math.max(1, hw);
        const lit = y < uy ? 0.85 : Math.max(0.15, 0.52 - u * 0.32);
        setPx(rgba, w, h, x, y, PAL_MOSSY_STONE[Math.min(5, Math.max(1, Math.round(lit * 5)))]);
      }
    }
    for (const sx of [-1, 1]) {
      for (const scale of [0.58, 1.0]) {
        for (let i = 0; i <= 40; i += 1) {
          const t = i / 40;
          const wx = Math.round(cx + sx * (3 + t * w * 0.25 * scale));
          const wy = Math.round(h * 0.25 - Math.sin(t * Math.PI) * (h * 0.1 * scale) + t * (by - h * 0.25));
          const ci = (i + frame * 3) % 5 === 0 ? 5 : 4;
          setPx(rgba, w, h, wx, wy, PAL_SACRED_WATER[ci], 235);
          setPx(rgba, w, h, wx + sx, wy, PAL_SACRED_WATER[3], 180);
          if (i > 35) setPx(rgba, w, h, wx + (i % 3) - 1, wy - 1, PAL_SACRED_WATER[5], 210);
        }
      }
    }
    const rng = makeRng(820);
    for (const vx of [cx - rx + 7, cx - 12, cx + 10, cx + rx - 9]) {
      paintLeafClump(rgba, w, h, vx, by + 3, 5, 4, PAL_LUSH_GRASS, rng, false);
      for (let dy = 3; dy < 12; dy += 1) {
        setPx(rgba, w, h, vx + Math.round(Math.sin(dy * 0.5) * 1.2), by + dy, PAL_LUSH_GRASS[dy < 7 ? 4 : 2]);
      }
    }
    blit(sheet, w * 2, h, addOutline(rgba, w, h, [22, 30, 36]), w, h, frame * w, 0);
  }
  return sheet;
}

function renderMossyPortalArchSheet(w, h) {
  const sheet = new Uint8Array(w * 2 * h * 4);
  for (let f = 0; f < 2; f += 1) {
    const rgba = new Uint8Array(w * h * 4);
    const cx = w >> 1;
    const pw = Math.max(6, Math.floor(w / 5));
    for (const px0 of [4, w - 4 - pw]) {
      for (let y = 10; y < h - 4; y += 1) {
        for (let x = px0; x < px0 + pw; x += 1) {
          let ci = x < px0 + (pw >> 1) ? 4 : 2;
          if (y % 9 === 0) ci = 1;
          setPx(rgba, w, h, x, y, PAL_MOSSY_STONE[ci]);
        }
        if (y % 6 >= 2 && y % 6 <= 3 && y > 16 && y < h - 10) {
          setPx(rgba, w, h, px0 + (pw >> 1), y, (Math.floor(y / 6) + f) % 2 === 0 ? [124, 232, 255] : [252, 214, 102]);
        }
      }
    }
    for (let y = 6; y < 16; y += 1) {
      for (let x = 3; x < w - 3; x += 1) setPx(rgba, w, h, x, y, PAL_MOSSY_STONE[y < 9 ? 5 : y < 13 ? 3 : 1]);
    }
    for (let y = 16; y < h - 5; y += 1) {
      for (let x = 4 + pw; x < w - 4 - pw; x += 1) {
        const wave = Math.sin(y * 0.35 + f * 1.8) * 0.5 + 0.5;
        setPx(rgba, w, h, x, y, PAL_SACRED_WATER[wave > 0.6 ? 4 : 3], wave > 0.5 ? 155 : 110);
      }
    }
    for (let x = 4; x < w - 4; x += 1) {
      for (let y = 4; y < 10 + (x % 3); y += 1) setPx(rgba, w, h, x, y, PAL_LUSH_GRASS[y < 7 ? 5 : 3]);
    }
    for (const vx of [7, cx - 5, cx + 6, w - 8]) {
      for (let dy = 10; dy < Math.min(h - 4, 26); dy += 1) setPx(rgba, w, h, vx, dy, PAL_LUSH_GRASS[dy % 2 === 0 ? 4 : 2]);
    }
    blit(sheet, w * 2, h, addOutline(rgba, w, h, [18, 28, 30]), w, h, f * w, 0);
  }
  return sheet;
}

function renderDrawPointShrineSheet() {
  const sheet = new Uint8Array(128 * 80 * 4);
  for (let f = 0; f < 2; f += 1) {
    const rgba = new Uint8Array(64 * 80 * 4);
    const cx = 32;
    const bob = f === 1 ? -2 : 0;
    for (let y = 42; y < 72; y += 1) {
      const hw = y > 64 ? 12 : y > 47 ? 9 : 11;
      for (let x = cx - hw; x <= cx + hw; x += 1) {
        let ci = x < cx ? 4 : 2;
        if (y === 42 || y === 65) ci = 5;
        setPx(rgba, 64, 80, x, y, PAL_MOSSY_STONE[ci]);
      }
      if (y % 5 === 0 && y > 49 && y < 63) setPx(rgba, 64, 80, cx, y, [128, 232, 255]);
    }
    for (const fx of [20, 24, 40, 44]) {
      for (let dy = 0; dy < 5; dy += 1) setPx(rgba, 64, 80, fx + (fx > cx ? 1 : -1) * (dy >> 1), 70 - dy, PAL_LUSH_GRASS[dy > 2 ? 4 : 2]);
    }
    const oy = 26 + bob;
    for (let y = 8; y < 44; y += 1) {
      for (let x = 14; x < 50; x += 1) {
        const d = Math.hypot(x - cx, y - oy);
        if (d < 5.5) setPx(rgba, 64, 80, x, y, [242, 254, 255]);
        else if (d < 10.5) setPx(rgba, 64, 80, x, y, [96, 224, 255], 235);
        else if (d < 14.5) {
          const ang = Math.atan2(y - oy, x - cx);
          setPx(rgba, 64, 80, x, y, Math.sin(ang * 3 + f * 1.4) > -0.1 ? [182, 128, 255] : [86, 196, 248], Math.sin(ang * 3 + f * 1.4) > -0.1 ? 195 : 105);
        }
      }
    }
    blit(sheet, 128, 80, addOutline(rgba, 64, 80, [22, 28, 42]), 64, 80, f * 64, 0);
  }
  return sheet;
}

// ---------------------------------------------------------------------------
// 1. Balamb Garden Lush Overhaul
// ---------------------------------------------------------------------------
function buildBalambGarden() {
  const root = path.join(DEMOS, 'balamb-garden');
  const artTiles = path.join(root, 'assets', 'art', 'tiles');
  const artSprites = path.join(root, 'assets', 'art', 'sprites');

  // balamb_garden_tiles.png (512x512)
  const g = new Uint8Array(512 * 512 * 4);
  const placeG = (col, row, tile) => blit(g, 512, 512, tile, 64, 64, col * 64, row * 64);
  const marble = tileMarblePlaza(64, 10, false, true);
  const marbleAlt = tileMarblePlaza(64, 14, true, false);
  placeG(0, 0, marble);
  placeG(1, 0, marbleAlt);
  const ribbon = new Uint8Array(marble);
  for (let y = 12; y <= 52; y += 1) {
    for (let x = 0; x < 64; x += 1) {
      let col = [64, 84, 114];
      if (y >= 20 && y <= 44) col = [232, 152, 82];
      else if (y >= 16 && y <= 48) col = [196, 112, 58];
      if (y === 17 || y === 46) col = [244, 232, 204];
      setPx(ribbon, 64, 64, x, y, col);
    }
  }
  placeG(2, 0, ribbon);
  const strip = new Uint8Array(marbleAlt);
  for (let y = 24; y <= 40; y += 1) {
    for (let x = 0; x < 64; x += 1) setPx(strip, 64, 64, x, y, y >= 30 && y <= 34 ? [232, 254, 255] : y >= 27 && y <= 37 ? [88, 212, 236] : [48, 66, 90]);
  }
  placeG(3, 0, strip);
  const wall = tileMossyCliffWall(64, 31, PAL_MOSSY_STONE, false, true);
  for (let y = 28; y < 32; y += 1) for (let x = 0; x < 64; x += 1) setPx(wall, 64, 64, x, y, [78, 198, 224]);
  placeG(4, 0, wall);
  const arch = new Uint8Array(wall);
  for (let y = 10; y <= 48; y += 1) {
    for (let x = 14; x <= 50; x += 1) setPx(arch, 64, 64, x, y, y < 24 ? [196, 236, 254] : [138, 204, 242]);
  }
  placeG(5, 0, arch);
  placeG(6, 0, tileGlowPad(64, marbleAlt, [76, 208, 236], 0));
  placeG(7, 0, tileMossyCliffWall(64, 64, PAL_MOSSY_STONE, true, false));
  placeG(0, 1, tileLushMeadow(64, 41, PAL_LUSH_GRASS, true, 30));
  const planter = tileJungleCanopy(64, 42, true);
  for (let y = 0; y < 64; y += 1) {
    for (let x = 0; x < 64; x += 1) {
      if (x < 6 || x > 57 || y < 6 || y > 57) {
        const o = (y * 64 + x) * 4;
        planter[o] = marble[o]; planter[o + 1] = marble[o + 1]; planter[o + 2] = marble[o + 2];
      }
    }
  }
  placeG(1, 1, planter);
  placeG(2, 1, tileGlowPad(64, marble, [236, 184, 72], 0));
  ['N', 'S', 'E', 'W'].forEach((dn, i) => placeG(3 + i, 1, tileStairs(64, dn, PAL_MARBLE, [92, 208, 234])));
  placeG(7, 1, tileGlowPad(64, marbleAlt, [104, 238, 252], 1));
  for (let f = 0; f < 4; f += 1) placeG(f, 2, tileSacredWater(64, f, PAL_SACRED_WATER, f % 2 === 0));
  placeG(4, 2, tileWoodBridge(64, 85));
  writePng(path.join(artTiles, 'balamb_garden_tiles.png'), 512, 512, g);

  // balamb_overworld_tiles.png (512x512)
  const ow = new Uint8Array(512 * 512 * 4);
  const placeO = (col, row, tile) => blit(ow, 512, 512, tile, 64, 64, col * 64, row * 64);
  placeO(0, 0, tileLushMeadow(64, 101, PAL_LUSH_GRASS, false, 32));
  placeO(1, 0, tileLushMeadow(64, 104, PAL_LUSH_GRASS, true, 32));
  placeO(2, 0, tileJungleCanopy(64, 110, true));
  const sandF = fbmField(64, 115, 2, 4);
  for (let i = 0; i < sandF.length; i += 1) sandF[i] = Math.min(1, sandF[i] * 0.6 + 0.25);
  placeO(3, 0, quantizeRamp(64, sandF, [[168, 134, 88], [206, 174, 118], [236, 208, 152], [252, 236, 188]], 0.25));
  const road = tileMossyCobbles(64, 118, PAL_MOSSY_STONE, 0.35, 4, 4);
  for (let y = 0; y < 64; y += 1) if (Math.floor(y / 10) % 2 === 0) for (let x = 30; x < 34; x += 1) setPx(road, 64, 64, x, y, [236, 208, 112]);
  placeO(4, 0, road);
  const rail = tileMossyCobbles(64, 119, PAL_CLIFF_EARTH, 0.38, 5, 5);
  for (let y = 0; y < 64; y += 8) for (let dy = 0; dy < 3; dy += 1) for (let x = 10; x < 54; x += 1) setPx(rail, 64, 64, x, y + dy, PAL_WOOD[1]);
  for (let y = 0; y < 64; y += 1) {
    for (let x = 16; x < 20; x += 1) setPx(rail, 64, 64, x, y, [196, 206, 222]);
    for (let x = 44; x < 48; x += 1) setPx(rail, 64, 64, x, y, [196, 206, 222]);
  }
  placeO(5, 0, rail);
  placeO(6, 0, tileObsidianLava(64, false, 120));
  placeO(7, 0, tileMossyCliffWall(64, 122, PAL_CLIFF_EARTH, true));
  for (let f = 0; f < 4; f += 1) placeO(f, 1, tileSacredWater(64, f, PAL_OCEAN, false));
  const cobaltPal = [[48, 62, 96], [78, 100, 144], [118, 142, 182], [168, 186, 212], [212, 220, 232]];
  const townPave = tileMossyCobbles(64, 150, cobaltPal, 0.28, 5, 5);
  placeO(4, 1, townPave);
  placeO(5, 1, tileMossyCliffWall(64, 128, [[34, 22, 28], [68, 44, 42], [108, 68, 56], [146, 94, 70]], false));
  const mouth = tileMossyCliffWall(64, 129, [[34, 22, 28], [68, 44, 42], [108, 68, 56], [146, 94, 70]], false);
  for (let y = 18; y < 64; y += 1) {
    const hw = 17.5 - Math.max(0, 30 - y) * 0.75;
    for (let x = 0; x < 64; x += 1) {
      if (Math.abs(x - 31.5) <= hw) setPx(mouth, 64, 64, x, y, y >= 48 && Math.abs(x - 31.5) <= 6 ? [255, 202, 74] : y >= 40 && Math.abs(x - 31.5) <= 10 ? [232, 94, 26] : [20, 10, 14]);
    }
  }
  placeO(6, 1, mouth);
  placeO(7, 1, tileWoodBridge(64, 161));
  const stucco = tileMarblePlaza(64, 172, false, true);
  for (let y = 0; y < 5; y += 1) for (let x = 0; x < 64; x += 1) setPx(stucco, 64, 64, x, y, [92, 122, 172]);
  for (let y = 18; y <= 44; y += 1) for (let x = 22; x <= 42; x += 1) setPx(stucco, 64, 64, x, y, [246, 206, 114]);
  placeO(0, 2, stucco);
  placeO(1, 2, tileGlowPad(64, townPave, [242, 194, 84], 0));
  writePng(path.join(artTiles, 'balamb_overworld_tiles.png'), 512, 512, ow);

  // fire_cavern_tiles.png (512x512)
  const fc = new Uint8Array(512 * 512 * 4);
  const placeF = (col, row, tile) => blit(fc, 512, 512, tile, 64, 64, col * 64, row * 64);
  const vcliff = tileMossyCliffWall(64, 205, [[28, 18, 24], [58, 36, 38], [94, 58, 50], [134, 82, 64]], false);
  placeF(0, 0, tileObsidianLava(64, false, 201));
  placeF(1, 0, tileObsidianLava(64, true, 204));
  placeF(2, 0, vcliff);
  placeF(3, 0, vcliff);
  placeF(4, 0, tileWoodBridge(64, 208));
  placeF(5, 0, tileGlowPad(64, tileObsidianLava(64, false, 209), [248, 144, 42], 0));
  placeF(6, 0, tileGlowPad(64, tileObsidianLava(64, true, 210), [255, 178, 48], 0));
  placeF(7, 0, tileGlowPad(64, tileObsidianLava(64, true, 211), [255, 214, 88], 1));
  for (let f = 0; f < 4; f += 1) placeF(f, 1, tileSacredWater(64, f, PAL_LAVA, false));
  ['N', 'S', 'E', 'W'].forEach((dn, i) => placeF(4 + i, 1, tileStairs(64, dn, [[28, 18, 24], [58, 36, 38], [94, 58, 50], [134, 82, 64]], [248, 134, 38])));
  writePng(path.join(artTiles, 'fire_cavern_tiles.png'), 512, 512, fc);

  // Lush botanical & landmark sprites
  writePng(path.join(artSprites, 'prop_pine_tree.png'), 256, 128, renderSacredTreeSheet('ancient'));
  writePng(path.join(artSprites, 'prop_cypress_tree.png'), 256, 128, renderSacredTreeSheet('cypress'));
  writePng(path.join(artSprites, 'prop_potted_palm.png'), 256, 128, renderSacredTreeSheet('potted_palm'));
  writePng(path.join(artSprites, 'prop_fountain_statue.png'), 256, 128, renderMossyFountainSheet(128, 128));
  writePng(path.join(artSprites, 'draw_point.png'), 128, 80, renderDrawPointShrineSheet());
  writePng(path.join(artSprites, 'zone_portal.png'), 128, 80, renderMossyPortalArchSheet(64, 80));
  console.log('✓ Overhauled balamb-garden tilesets & lush foliage/fountain/draw-point sprites');
}

// ---------------------------------------------------------------------------
// 2. Bespoke 1024x512 Lush Atlases for Emberfall, Verdant Sanctum & Skyward
// ---------------------------------------------------------------------------
function build1024Atlas(outPath, grassPal, stonePal, cliffPal, waterPal, seedOff, lilyPads) {
  const atlas = new Uint8Array(1024 * 512 * 4);
  const put = (col, row, tile) => blit(atlas, 1024, 512, tile, 64, 64, col * 64, row * 64);
  const grass = tileLushMeadow(64, 10 + seedOff, grassPal, false, 30);
  const flower = tileLushMeadow(64, 15 + seedOff, grassPal, true, 32);
  const cobble = tileMossyCobbles(64, 20 + seedOff, stonePal, 0.7, 4, 4);
  const marble = tileMarblePlaza(64, 25 + seedOff, true, true);
  const hedge = tileJungleCanopy(64, 30 + seedOff, true);
  const cliff = tileMossyCliffWall(64, 35 + seedOff, cliffPal, true, false);
  const wall = tileMossyCliffWall(64, 40 + seedOff, stonePal, true, true);
  const grottoPal = [[24, 34, 46], [44, 62, 78], [74, 98, 114], [112, 138, 152]];
  const grottoRock = tileMossyCliffWall(64, 45 + seedOff, grottoPal, true, false);
  const grottoFloor = tileMossyCobbles(64, 50 + seedOff, grottoPal, 0.48, 4, 4);
  const bridge = tileWoodBridge(64, 55 + seedOff);

  put(0, 0, grass);
  put(1, 0, flower);
  put(2, 0, cobble);
  put(3, 0, marble);
  put(4, 0, hedge);
  put(5, 0, cliff);
  put(6, 0, wall);
  put(7, 0, grottoRock);
  put(8, 0, grottoFloor);
  put(9, 0, bridge);
  ['N', 'S', 'E', 'W'].forEach((dn, i) => put(10 + i, 0, tileStairs(64, dn, stonePal, PAL_LUSH_GRASS[4])));
  put(14, 0, tileGlowPad(64, marble, [72, 224, 154], 0));
  put(15, 0, tileGlowPad(64, marble, [248, 198, 72], 0));

  put(0, 1, tileGlowPad(64, marble, [76, 206, 252], 0));
  for (let f = 0; f < 4; f += 1) put(1 + f, 1, tileSacredWater(64, f, waterPal, lilyPads));
  for (let f = 0; f < 4; f += 1) put(5 + f, 1, tileGlowPad(64, tileSacredWater(64, f, waterPal, false), [186, 246, 255], f));
  for (let f = 0; f < 4; f += 1) put(9 + f, 1, tileGlowPad(64, cobble, [254, 196, 78], f));
  for (let f = 0; f < 3; f += 1) put(13 + f, 1, tileGlowPad(64, tileSacredWater(64, f, waterPal, false), [92, 244, 255], f));

  put(0, 2, tileGlowPad(64, tileSacredWater(64, 3, waterPal, false), [92, 244, 255], 3));
  for (let f = 0; f < 4; f += 1) put(1 + f, 2, tileGlowPad(64, tileObsidianLava(64, true, 60 + f), [255, 134, 42], f));
  put(5, 2, tileGlowPad(64, marble, [248, 212, 92], 0));
  put(6, 2, tileGlowPad(64, grottoFloor, [86, 236, 248], 0));
  put(7, 2, tileGlowPad(64, cobble, [242, 168, 74], 0));

  writePng(outPath, 1024, 512, atlas);
}

// ---------------------------------------------------------------------------
// 3. Aether Chronicles 512x512 (32x32 tiles) Lush Overhaul
// ---------------------------------------------------------------------------
function buildAetherChronicles() {
  const atlas = new Uint8Array(512 * 512 * 4);
  const put = (col, row, tile) => blit(atlas, 512, 512, tile, 32, 32, col * 32, row * 32);
  const cobble = tileMossyCobbles(32, 503, PAL_MOSSY_STONE, 0.65, 3, 3);
  const precursor = tileMarblePlaza(32, 504, false, false);

  put(0, 0, tileLushMeadow(32, 501, PAL_LUSH_GRASS, false, 14));
  put(1, 0, tileLushMeadow(32, 502, PAL_LUSH_GRASS, true, 14));
  put(2, 0, cobble);
  put(3, 0, precursor);
  put(4, 0, tileMossyCliffWall(32, 505, PAL_MOSSY_STONE, true));
  put(5, 0, tileMossyCliffWall(32, 506, PAL_CLIFF_EARTH, true));
  put(6, 0, tileWoodBridge(32, 507));
  put(7, 0, tileSacredWater(32, 0, PAL_SACRED_WATER, false));
  put(8, 0, tileGlowPad(32, precursor, [72, 212, 255], 0));
  put(9, 0, tileGlowPad(32, precursor, [252, 206, 78], 0));
  put(10, 0, tileGlowPad(32, cobble, [242, 86, 86], 0));
  put(11, 0, tileGlowPad(32, cobble, [86, 178, 252], 0));
  put(12, 0, precursor);
  put(13, 0, tileSacredWater(32, 1, PAL_LAVA, false));
  put(14, 0, tileGlowPad(32, cobble, [98, 242, 216], 1));
  put(15, 0, tileGlowPad(32, precursor, [246, 198, 72], 1));
  writePng(path.join(DEMOS, 'aether-chronicles', 'textures', 'precursor_tiles.png'), 512, 512, atlas);
  writePng(path.join(DEMOS, 'aether-chronicles', 'textures', 'sprites', 'portal.png'), 128, 48, renderMossyPortalArchSheet(64, 48));
  writePng(path.join(DEMOS, 'aether-chronicles', 'textures', 'sprites', 'fountain.png'), 128, 48, renderMossyFountainSheet(64, 48));
  console.log('✓ Overhauled aether-chronicles tileset & mossy portal/fountain sprites');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildBalambGarden();
  build1024Atlas(path.join(DEMOS, 'emberfall-haven', 'textures', 'emberfall_tiles.png'), PAL_DUSK_GRASS, PAL_MOSSY_STONE, PAL_CLIFF_EARTH, PAL_SACRED_WATER, 100, true);
  build1024Atlas(path.join(DEMOS, 'verdant-sanctum', 'textures', 'garden_tiles.png'), PAL_LUSH_GRASS, PAL_MOSSY_STONE, PAL_CLIFF_EARTH, PAL_SACRED_WATER, 200, true);
  build1024Atlas(path.join(DEMOS, 'skyward-citadel', 'textures', 'skyward_tiles.png'), PAL_SKY_GRASS, PAL_MARBLE, PAL_CLIFF_EARTH, PAL_OCEAN, 300, false);

  const arch96 = renderMossyPortalArchSheet(48, 64);
  for (const demo of ['emberfall-haven', 'verdant-sanctum', 'skyward-citadel']) {
    writePng(path.join(DEMOS, demo, 'textures', 'sprites', 'portal_arch.png'), 96, 64, arch96);
  }
  console.log('✓ Overhauled emberfall-haven, verdant-sanctum & skyward-citadel lush tilesets & mossy portal arches');

  buildAetherChronicles();
  console.log('ALL 5 DEMOS OVERHAULED WITH LUSH 2.5HD PIXEL ART!');
}
