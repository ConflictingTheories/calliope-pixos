/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Zero-dependency pure-Node PNG optimizer for template assets.
 *
 * - Strips non-essential ancillary metadata chunks.
 * - Converts <=256-color RGB/RGBA PNGs losslessly to 8-bit indexed (PLTE + tRNS).
 * - Quantizes large (>64 KB) >256-color RGBA PNGs via 4D median-cut to 256-color
 *   indexed PNG while preserving exact alpha === 0 transparency at palette index 0.
 * - Uses adaptive per-row PNG scanline filtering + zlib level 9.
 * - Never returns a buffer larger than the input.
 */

import zlib from 'node:zlib';

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function decodeRgbOrRgba(buf) {
  if (buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIG)) return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const depth = buf[24];
  const colorType = buf[25];
  const interlace = buf[28];
  if (depth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 3 && colorType !== 6)) {
    return null;
  }

  const idats = [];
  let plteChunk = null;
  let trnsChunk = null;
  let offset = 8;
  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const chunkData = buf.subarray(offset + 8, offset + 8 + length);
    if (type === 'IDAT') idats.push(chunkData);
    else if (type === 'PLTE') plteChunk = chunkData;
    else if (type === 'tRNS') trnsChunk = chunkData;
    offset += 12 + length;
  }
  if (idats.length === 0) return null;
  if (colorType === 3 && !plteChunk) return null;

  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 1;
  const stride = width * bpp;
  const inflated = zlib.inflateSync(Buffer.concat(idats));
  if (inflated.length < height * (stride + 1)) return null;

  const rgba = Buffer.alloc(width * height * 4);
  const raw = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const f = inflated[y * (stride + 1)];
    const rowIn = y * (stride + 1) + 1;
    const rowOut = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? raw[rowOut + x - bpp] : 0;
      const b = y > 0 ? raw[rowOut - stride + x] : 0;
      const c = x >= bpp && y > 0 ? raw[rowOut - stride + x - bpp] : 0;
      let val = inflated[rowIn + x];
      if (f === 1) val = (val + a) & 0xff;
      else if (f === 2) val = (val + b) & 0xff;
      else if (f === 3) val = (val + ((a + b) >> 1)) & 0xff;
      else if (f === 4) val = (val + paeth(a, b, c)) & 0xff;
      raw[rowOut + x] = val;
    }
  }

  if (colorType === 6) {
    raw.copy(rgba);
  } else if (colorType === 2) {
    for (let i = 0, j = 0; i < raw.length; i += 3, j += 4) {
      rgba[j] = raw[i];
      rgba[j + 1] = raw[i + 1];
      rgba[j + 2] = raw[i + 2];
      rgba[j + 3] = 255;
    }
  } else {
    const palCount = Math.floor(plteChunk.length / 3);
    for (let i = 0, j = 0; i < raw.length; i++, j += 4) {
      const idx = Math.min(raw[i], palCount - 1);
      rgba[j] = plteChunk[idx * 3];
      rgba[j + 1] = plteChunk[idx * 3 + 1];
      rgba[j + 2] = plteChunk[idx * 3 + 2];
      rgba[j + 3] = trnsChunk && idx < trnsChunk.length ? trnsChunk[idx] : 255;
    }
  }
  return { width, height, rgba };
}

function encodeIndexedPng(width, height, indices, palette) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 3; // indexed color
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const plte = Buffer.alloc(palette.length * 3);
  let lastNonOpaque = -1;
  for (let i = 0; i < palette.length; i++) {
    const [r, g, b, a] = palette[i];
    plte[i * 3] = r;
    plte[i * 3 + 1] = g;
    plte[i * 3 + 2] = b;
    if (a < 255) lastNonOpaque = i;
  }

  // Adaptive per-row scanline filtering (None vs Sub vs Up vs Paeth)
  const filtered = Buffer.alloc(height * (width + 1));
  const rowCand = [
    Buffer.alloc(width),
    Buffer.alloc(width),
    Buffer.alloc(width),
    Buffer.alloc(width),
  ];

  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    const prevOff = (y - 1) * width;
    let bestFilter = 0;
    let bestScore = Infinity;

    for (let mode = 0; mode < 4; mode++) {
      const cand = rowCand[mode];
      let score = 0;
      const fType = mode === 3 ? 4 : mode;
      for (let x = 0; x < width; x++) {
        const cur = indices[rowOff + x];
        let v = cur;
        if (fType === 1) {
          const a = x > 0 ? indices[rowOff + x - 1] : 0;
          v = (cur - a) & 0xff;
        } else if (fType === 2) {
          const b = y > 0 ? indices[prevOff + x] : 0;
          v = (cur - b) & 0xff;
        } else if (fType === 4) {
          const a = x > 0 ? indices[rowOff + x - 1] : 0;
          const b = y > 0 ? indices[prevOff + x] : 0;
          const c = x > 0 && y > 0 ? indices[prevOff + x - 1] : 0;
          v = (cur - paeth(a, b, c)) & 0xff;
        }
        cand[x] = v;
        score += v < 128 ? v : 256 - v;
      }
      if (score < bestScore) {
        bestScore = score;
        bestFilter = fType;
      }
    }

    const outOff = y * (width + 1);
    filtered[outOff] = bestFilter;
    const bestBuf = bestFilter === 4 ? rowCand[3] : rowCand[bestFilter];
    bestBuf.copy(filtered, outOff + 1);
  }

  const idatData = zlib.deflateSync(filtered, { level: 9 });
  const chunks = [PNG_SIG, makeChunk('IHDR', ihdr), makeChunk('PLTE', plte)];
  if (lastNonOpaque >= 0) {
    const trns = Buffer.alloc(lastNonOpaque + 1);
    for (let i = 0; i <= lastNonOpaque; i++) trns[i] = palette[i][3];
    chunks.push(makeChunk('tRNS', trns));
  }
  chunks.push(makeChunk('IDAT', idatData), makeChunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(chunks);
}

/**
 * 4D RGBA median-cut quantization to <=256 palette entries.
 * Reserves index 0 for fully transparent pixels (a === 0).
 */
function quantizeRgbaToIndexed(width, height, rgba, maxColors = 256) {
  const pixelCount = width * height;
  // Quantize to 5-bit per channel histogram buckets for fast deterministic median-cut
  const bucketMap = new Map();
  let hasTransparent = false;

  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a === 0) {
      hasTransparent = true;
      continue;
    }
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const key = ((r >> 3) << 15) | ((g >> 3) << 10) | ((b >> 3) << 5) | (a >> 3);
    let entry = bucketMap.get(key);
    if (!entry) {
      entry = { rSum: 0, gSum: 0, bSum: 0, aSum: 0, count: 0 };
      bucketMap.set(key, entry);
    }
    entry.rSum += r;
    entry.gSum += g;
    entry.bSum += b;
    entry.aSum += a;
    entry.count++;
  }

  const colors = Array.from(bucketMap.values(), e => ({
    r: Math.round(e.rSum / e.count),
    g: Math.round(e.gSum / e.count),
    b: Math.round(e.bSum / e.count),
    a: Math.round(e.aSum / e.count),
    count: e.count,
  }));

  const targetOpaqueColors = hasTransparent ? maxColors - 1 : maxColors;

  function makeBox(items) {
    let rMin = 255,
      rMax = 0,
      gMin = 255,
      gMax = 0,
      bMin = 255,
      bMax = 0,
      aMin = 255,
      aMax = 0;
    let total = 0;
    for (const c of items) {
      if (c.r < rMin) rMin = c.r;
      if (c.r > rMax) rMax = c.r;
      if (c.g < gMin) gMin = c.g;
      if (c.g > gMax) gMax = c.g;
      if (c.b < bMin) bMin = c.b;
      if (c.b > bMax) bMax = c.b;
      if (c.a < aMin) aMin = c.a;
      if (c.a > aMax) aMax = c.a;
      total += c.count;
    }
    const rRange = rMax - rMin;
    const gRange = gMax - gMin;
    const bRange = bMax - bMin;
    const aRange = aMax - aMin;
    const maxRange = Math.max(rRange, gRange, bRange, aRange);
    const axis =
      maxRange === rRange ? 'r' : maxRange === gRange ? 'g' : maxRange === bRange ? 'b' : 'a';
    return { items, total, maxRange, axis };
  }

  const boxes = colors.length > 0 ? [makeBox(colors)] : [];
  while (boxes.length < targetOpaqueColors) {
    let bestIdx = -1;
    let bestScore = -1;
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      if (box.items.length < 2 || box.maxRange === 0) continue;
      const score = box.maxRange * Math.sqrt(box.total);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;

    const box = boxes.splice(bestIdx, 1)[0];
    const axis = box.axis;
    box.items.sort((a, b) => a[axis] - b[axis]);
    const half = box.total / 2;
    let acc = 0;
    let split = 1;
    for (let i = 0; i < box.items.length - 1; i++) {
      acc += box.items[i].count;
      if (acc >= half) {
        split = i + 1;
        break;
      }
    }
    boxes.push(makeBox(box.items.slice(0, split)), makeBox(box.items.slice(split)));
  }

  const palette = [];
  if (hasTransparent) palette.push([0, 0, 0, 0]);
  for (const box of boxes) {
    let rSum = 0,
      gSum = 0,
      bSum = 0,
      aSum = 0,
      total = 0;
    for (const c of box.items) {
      rSum += c.r * c.count;
      gSum += c.g * c.count;
      bSum += c.b * c.count;
      aSum += c.a * c.count;
      total += c.count;
    }
    palette.push([
      Math.round(rSum / total),
      Math.round(gSum / total),
      Math.round(bSum / total),
      Math.round(aSum / total),
    ]);
  }
  if (palette.length === 0) palette.push([0, 0, 0, 0]);

  const startIdx = hasTransparent ? 1 : 0;
  const nearestCache = new Map();
  const indices = new Uint8Array(pixelCount);

  for (let p = 0; p < pixelCount; p++) {
    const off = p * 4;
    const a = rgba[off + 3];
    if (a === 0 && hasTransparent) {
      indices[p] = 0;
      continue;
    }
    const r = rgba[off];
    const g = rgba[off + 1];
    const b = rgba[off + 2];
    const key = ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
    let idx = nearestCache.get(key);
    if (idx === undefined) {
      let bestDist = Infinity;
      let bestI = startIdx;
      for (let i = startIdx; i < palette.length; i++) {
        const pal = palette[i];
        const dr = r - pal[0];
        const dg = g - pal[1];
        const db = b - pal[2];
        const da = a - pal[3];
        const dist = dr * dr + dg * dg + db * db + da * da * 2;
        if (dist < bestDist) {
          bestDist = dist;
          bestI = i;
          if (dist === 0) break;
        }
      }
      idx = bestI;
      nearestCache.set(key, idx);
    }
    indices[p] = idx;
  }

  return encodeIndexedPng(width, height, indices, palette);
}

/**
 * Optimizes a PNG buffer:
 * - Losslessly indexes <=maxColors RGB/RGBA/indexed images.
 * - Quantizes large (>quantizeThresholdBytes) images to maxColors-color indexed PNG.
 * - Returns the original buffer unchanged if optimization does not shrink it.
 * @param {Buffer} buf
 * @param {{ quantizeThresholdBytes?: number, maxColors?: number }} [options]
 * @returns {Buffer}
 */
export function optimizePngBuffer(buf, options = {}) {
  const { quantizeThresholdBytes = 64 * 1024, maxColors = 256 } = options;
  const decoded = decodeRgbOrRgba(buf);
  if (!decoded) return buf;

  const { width, height, rgba } = decoded;
  const pixelCount = width * height;
  const paletteMap = new Map();
  const palette = [];
  let exceedsMax = false;

  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    const r = a === 0 ? 0 : rgba[i];
    const g = a === 0 ? 0 : rgba[i + 1];
    const b = a === 0 ? 0 : rgba[i + 2];
    const key = ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
    if (!paletteMap.has(key)) {
      if (palette.length >= maxColors) {
        exceedsMax = true;
        break;
      }
      paletteMap.set(key, palette.length);
      palette.push([r, g, b, a]);
    }
  }

  let candidate;
  if (!exceedsMax) {
    const indices = new Uint8Array(pixelCount);
    for (let p = 0; p < pixelCount; p++) {
      const off = p * 4;
      const a = rgba[off + 3];
      const r = a === 0 ? 0 : rgba[off];
      const g = a === 0 ? 0 : rgba[off + 1];
      const b = a === 0 ? 0 : rgba[off + 2];
      const key = ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
      indices[p] = paletteMap.get(key);
    }
    candidate = encodeIndexedPng(width, height, indices, palette);
  } else if (buf.length >= quantizeThresholdBytes) {
    candidate = quantizeRgbaToIndexed(width, height, rgba, maxColors);
  } else {
    return buf;
  }

  return candidate.length < buf.length ? candidate : buf;
}

/**
 * Optimizes a `data:image/png;base64,...` data URI if possible.
 * @param {string} dataUri
 * @param {{ quantizeThresholdBytes?: number, maxColors?: number }} [options]
 * @returns {string}
 */
export function optimizePngDataUri(dataUri, options = {}) {
  if (typeof dataUri !== 'string' || !dataUri.startsWith('data:image/png;base64,')) {
    return dataUri;
  }
  const origBuf = Buffer.from(dataUri.slice('data:image/png;base64,'.length), 'base64');
  const optBuf = optimizePngBuffer(origBuf, options);
  if (optBuf === origBuf) return dataUri;
  return `data:image/png;base64,${optBuf.toString('base64')}`;
}
