import zlib from 'node:zlib';
import { validateManifest } from '../../../specs/src/validator.js';

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;

/**
 * Minimal, dependency-free ZIP inspector built on Node's `node:zlib`.
 * Lists entry filenames, rejects path-traversal entries, and extracts `manifest.json`.
 * @param {*} zipBuf - ZIP buf.
 * @returns {{ error: string }|{ entries: Array<any>, manifest: Record<string, any> }}
 */
export function extractManifestFromZipBuffer(zipBuf) {
  if (!Buffer.isBuffer(zipBuf) || zipBuf.length < 22) {
    return { error: 'Uploaded file is not a valid .pxz ZIP archive.' };
  }

  let eocdOffset = -1;
  const searchStart = Math.max(0, zipBuf.length - 65557);
  for (let pos = zipBuf.length - 22; pos >= searchStart; pos--) {
    if (zipBuf.readUInt32LE(pos) === EOCD_SIG) {
      eocdOffset = pos;
      break;
    }
  }
  if (eocdOffset < 0) {
    return { error: 'Uploaded file is not a valid .pxz ZIP archive (missing EOCD).' };
  }

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
  if (cdOffset >= zipBuf.length) {
    return { error: 'Corrupt .pxz central directory offset.' };
  }

  const MAX_UNCOMPRESSED_BYTES = 128 * 1024 * 1024; // 128 MB cumulative cap

  let cursor = cdOffset;
  const entries = [];
  let manifestEntry = null;
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries && cursor + 46 <= zipBuf.length; i++) {
    if (zipBuf.readUInt32LE(cursor) !== CD_SIG) {
      return { error: 'Corrupt .pxz central directory header.' };
    }
    const method = zipBuf.readUInt16LE(cursor + 10);
    const compressedSize = zipBuf.readUInt32LE(cursor + 20);
    const uncompressedSize = zipBuf.readUInt32LE(cursor + 24);
    const nameLen = zipBuf.readUInt16LE(cursor + 28);
    const extraLen = zipBuf.readUInt16LE(cursor + 30);
    const commentLen = zipBuf.readUInt16LE(cursor + 32);
    const localHeaderOffset = zipBuf.readUInt32LE(cursor + 42);
    const name = zipBuf.toString('utf8', cursor + 46, cursor + 46 + nameLen);

    if (
      name.includes('..') ||
      name.startsWith('/') ||
      name.includes('\\') ||
      name.includes('\0') ||
      name.includes(':')
    ) {
      return { error: `Unsafe archive entry path rejected: ${name}` };
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
      return { error: 'Archive uncompressed payload exceeds maximum allowed size.' };
    }
    entries.push(name);
    if (name === 'manifest.json') {
      manifestEntry = { method, compressedSize, localHeaderOffset };
    }
    cursor += 46 + nameLen + extraLen + commentLen;
  }

  if (!manifestEntry) {
    return { error: 'Cartridge archive must contain manifest.json at the archive root.' };
  }

  const lh = manifestEntry.localHeaderOffset;
  if (lh + 30 > zipBuf.length || zipBuf.readUInt32LE(lh) !== LFH_SIG) {
    return { error: 'Corrupt local file header for manifest.json.' };
  }
  const lhNameLen = zipBuf.readUInt16LE(lh + 26);
  const lhExtraLen = zipBuf.readUInt16LE(lh + 28);
  const dataStart = lh + 30 + lhNameLen + lhExtraLen;
  const dataEnd = dataStart + manifestEntry.compressedSize;
  if (dataEnd > zipBuf.length) {
    return { error: 'Truncated manifest.json payload in .pxz archive.' };
  }

  const rawSlice = zipBuf.subarray(dataStart, dataEnd);
  let manifestText;
  try {
    if (manifestEntry.method === 0) {
      manifestText = rawSlice.toString('utf8');
    } else if (manifestEntry.method === 8) {
      manifestText = zlib
        .inflateRawSync(rawSlice, { maxOutputLength: 2 * 1024 * 1024 })
        .toString('utf8');
    } else {
      return { error: `Unsupported ZIP compression method (${manifestEntry.method}).` };
    }
  } catch (err) {
    return { error: `Failed to decompress manifest.json: ${err.message}` };
  }

  let manifest;
  try {
    manifest = JSON.parse(manifestText);
  } catch {
    return { error: 'manifest.json inside .pxz archive is not valid JSON.' };
  }

  return { entries, manifest };
}

/**
 * Validates an uploaded `.pxz` cartridge archive and its `manifest.json` against `@pixospritz/specs`.
 * @param {*} zipBuf - ZIP buf.
 * @param {{ maxBytes?: any }} [options] - Options object.
 * @returns {{ valid: boolean, statusCode: number, error: string }|{ valid: boolean, statusCode: number, error: any }|{ valid: boolean, statusCode: number, error: string, issues: any }}
 */
export function validateUploadedCartridge(zipBuf, { maxBytes = 16 * 1024 * 1024 } = {}) {
  if (!Buffer.isBuffer(zipBuf) || zipBuf.length === 0) {
    return { valid: false, statusCode: 400, error: 'Empty .pxz upload payload.' };
  }
  if (zipBuf.length > maxBytes) {
    return {
      valid: false,
      statusCode: 413,
      error: `Uploaded .pxz exceeds maximum size of ${maxBytes} bytes.`,
    };
  }

  const extracted = extractManifestFromZipBuffer(zipBuf);
  if (extracted.error) {
    return { valid: false, statusCode: 400, error: extracted.error };
  }

  const report = validateManifest(extracted.manifest, { compatPolicy: null });
  if (!report.valid) {
    return {
      valid: false,
      statusCode: 400,
      error: 'manifest.json failed PixoSpritz spec validation.',
      issues: report.issues.filter(i => i.severity === 'error'),
    };
  }

  return {
    valid: true,
    manifest: extracted.manifest,
    entries: extracted.entries,
    bytes: zipBuf.length,
  };
}
