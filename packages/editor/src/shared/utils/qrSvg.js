/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Compact, zero-dependency ISO/IEC 18004 QR code encoder (Byte mode, ECC Level L,
 * versions 1-6, up to 134 UTF-8 bytes) returning a boolean matrix or SVG data URI.
 */

// GF(256) with primitive polynomial 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, ecCount) {
  const gen = rsGenerator(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return res;
}

// [version, dataBytes, ecBytesPerBlock, numBlocks, alignmentCenters]
const VERSION_TABLE = [
  null,
  [1, 19, 7, 1, []],
  [2, 34, 10, 1, [6, 18]],
  [3, 55, 15, 1, [6, 22]],
  [4, 80, 20, 1, [6, 26]],
  [5, 108, 26, 1, [6, 30]],
  [6, 136, 18, 2, [6, 34]],
];

// ECC Level L, Mask 0 format string (15 bits, pre-masked with 0x5412)
const FORMAT_BITS_L_M0 = 0x77c4;

function utf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') {
    return Array.from(new TextEncoder().encode(str));
  }
  const out = [];
  for (let i = 0; i < str.length; i++) {
    out.push(str.charCodeAt(i) & 0xff);
  }
  return out;
}

function selectVersion(byteLen) {
  for (let v = 1; v < VERSION_TABLE.length; v++) {
    // Byte mode header: 4 bits mode + 8 bits length (+ 4 bits terminator)
    if (byteLen + 2 <= VERSION_TABLE[v][1]) return v;
  }
  return 6;
}

function encodeCodewords(bytes, version) {
  const [, totalData, ecPerBlock, blocks] = VERSION_TABLE[version];
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  const maxPayload = totalData - 2;
  const payload = bytes.length > maxPayload ? bytes.slice(0, maxPayload) : bytes;

  pushBits(0b0100, 4); // Byte mode
  pushBits(payload.length, 8);
  for (const b of payload) pushBits(b, 8);

  const maxBits = totalData * 8;
  const term = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < term; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
    data.push(val);
  }
  let padToggle = true;
  while (data.length < totalData) {
    data.push(padToggle ? 0xec : 0x11);
    padToggle = !padToggle;
  }

  const blockSize = Math.floor(totalData / blocks);
  const dataBlocks = [];
  const ecBlocks = [];
  for (let b = 0; b < blocks; b++) {
    const slice = data.slice(b * blockSize, (b + 1) * blockSize);
    dataBlocks.push(slice);
    ecBlocks.push(Array.from(rsRemainder(slice, ecPerBlock)));
  }

  const out = [];
  for (let i = 0; i < blockSize; i++) {
    for (let b = 0; b < blocks; b++) out.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (let b = 0; b < blocks; b++) out.push(ecBlocks[b][i]);
  }
  return out;
}

/**
 * Builds a square QR boolean matrix for the given text string.
 * @param {string} text
 * @returns {boolean[][]}
 */
export function buildQrMatrix(text) {
  const bytes = utf8Bytes(String(text || ''));
  const version = selectVersion(bytes.length);
  const [, , , , alignCenters] = VERSION_TABLE[version];
  const size = 17 + version * 4;
  const modules = Array.from({ length: size }, () => Array(size).fill(false));
  const reserved = Array.from({ length: size }, () => Array(size).fill(false));

  const setModule = (r, c, val, isFunc = true) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    modules[r][c] = Boolean(val);
    if (isFunc) reserved[r][c] = true;
  };

  const placeFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const border = inOuter && (dr === 0 || dr === 6 || dc === 0 || dc === 6);
        const center = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setModule(r, c, border || center, true);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Alignment patterns
  for (const ar of alignCenters) {
    for (const ac of alignCenters) {
      if (
        (ar === 6 && ac === 6) ||
        (ar === 6 && ac === size - 7) ||
        (ar === size - 7 && ac === 6)
      ) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setModule(ar + dr, ac + dc, dark, true);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setModule(6, i, i % 2 === 0, true);
    setModule(i, 6, i % 2 === 0, true);
  }

  // Dark module
  setModule(size - 8, 8, true, true);

  // Reserve format info areas
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][size - 1 - i] = true;
    reserved[size - 1 - i][8] = true;
  }

  // Place data bits (zigzag columns from right to left)
  const codewords = encodeCodewords(bytes, version);
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = col - dx;
        if (reserved[r][c]) continue;
        let bit = false;
        if (bitIdx < totalBits) {
          bit = ((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx++;
        }
        // Apply mask 0: (r + c) % 2 === 0
        modules[r][c] = (r + c) % 2 === 0 ? !bit : bit;
      }
    }
    upward = !upward;
  }

  // Write format info (ECC L, Mask 0)
  for (let i = 0; i < 15; i++) {
    const bit = ((FORMAT_BITS_L_M0 >>> i) & 1) === 1;
    if (i < 6) setModule(8, i, bit, true);
    else if (i < 8) setModule(8, i + 1, bit, true);
    else setModule(14 - i, 8, bit, true);

    if (i < 8) setModule(size - 1 - i, 8, bit, true);
    else setModule(8, size - 15 + i, bit, true);
  }

  return modules;
}

/**
 * Renders a crisp inline SVG markup string for a QR code.
 * @param {string} text
 * @param {{ size?: number, quietZone?: number }} [opts]
 * @returns {string}
 */
export function renderQrSvg(text, { size = 132, quietZone = 2 } = {}) {
  const matrix = buildQrMatrix(text);
  const dim = matrix.length + quietZone * 2;
  let path = '';
  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix.length; c++) {
      if (matrix[r][c]) {
        path += `M${c + quietZone},${r + quietZone}h1v1h-1z`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${size}" height="${size}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${dim}" height="${dim}" fill="#ffffff"/><path d="${path}" fill="#111827"/></svg>`;
}

/**
 * Returns a base64 SVG data URI suitable for `<img src={...} />`.
 * @param {string} text
 * @param {{ size?: number, quietZone?: number }} [opts]
 * @returns {string}
 */
export function renderQrSvgDataUri(text, opts) {
  const svg = renderQrSvg(text, opts);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
