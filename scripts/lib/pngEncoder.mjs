/**
 * Shared zero-dependency RGBA PNG encoder for PixoSpritz build scripts and
 * procedural demo art renderers.
 */
import zlib from 'node:zlib';

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

/**
 * Computes the IEEE 802.3 CRC-32 checksum of a byte buffer.
 * @param {Uint8Array|Buffer} buf
 * @returns {number}
 */
export function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Wraps a PNG chunk payload with its 4-byte length, ASCII type, and CRC-32.
 * @param {string} type - 4-character ASCII chunk type (e.g. 'IHDR', 'IDAT', 'IEND').
 * @param {Buffer} data
 * @returns {Buffer}
 */
export function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

/**
 * Encodes an RGBA pixel buffer (Uint8Array or Buffer) into a PNG Buffer.
 * @param {number} width
 * @param {number} height
 * @param {Uint8Array|Buffer} rgba
 * @param {{ level?: number }} [options]
 * @returns {Buffer}
 */
export function encodePng(width, height, rgba, { level = 6 } = {}) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  const bytes = rgba instanceof Uint8Array ? rgba : new Uint8Array(rgba);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: None
    raw.set(bytes.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 6; // RGBA
  const idat = zlib.deflateSync(raw, { level });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export const encodeRgbaPng = encodePng;
