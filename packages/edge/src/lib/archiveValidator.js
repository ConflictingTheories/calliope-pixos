/**
 * Zero-dependency Edge Worker ZIP archive validator for `.pxz` & `.pxpack` uploads.
 * Inspects ZIP local/central headers directly on Uint8Array bytes to reject
 * zip-slip path traversal, excessive file counts, and uncompressed zip-bombs.
 */

export const MAX_ARCHIVE_BYTES = 64 * 1024 * 1024; // 64 MB
export const MAX_UNCOMPRESSED_BYTES = 128 * 1024 * 1024; // 128 MB uncompressed cap
export const MAX_ARCHIVE_ENTRIES = 2048;
export const MAX_COMPRESSION_RATIO = 100;
const ZIP64_SENTINEL_32 = 0xffffffff;

const ZIP_CENTRAL_SIG = 0x02014b50;
const ZIP_EOCD_SIG = 0x06054b50;

/**
 * Checks a single archive entry filename for zip-slip traversal or unsafe characters.
 * @param {string} name
 * @returns {boolean}
 */
export function isSafeArchivePath(name) {
  if (!name || typeof name !== 'string') return false;
  if (name.includes('\0') || name.includes('\\')) return false;
  if (name.startsWith('/') || /^[a-zA-Z]:/.test(name)) return false;
  const parts = name.split('/');
  for (const part of parts) {
    if (part === '..') return false;
  }
  return true;
}

/**
 * Validates a `.pxz` or `.pxpack` ZIP binary for structural safety.
 * When a full Central Directory (EOCD) is present, verifies every entry path against
 * zip-slip traversal, entry count cap, and uncompressed size budget.
 * @param {Uint8Array} binary
 * @param {{ requireManifest?: boolean }} [opts]
 * @returns {{ valid: boolean, error?: string, entryCount?: number, totalUncompressedBytes?: number, hasManifest?: boolean }}
 */
export function validatePxzBinary(binary, opts = {}) {
  if (!(binary instanceof Uint8Array) || binary.byteLength === 0) {
    return { valid: false, error: 'Uploaded archive is empty.' };
  }
  if (binary.byteLength > MAX_ARCHIVE_BYTES) {
    return {
      valid: false,
      error: `Archive size exceeds ${MAX_ARCHIVE_BYTES} byte limit.`,
    };
  }
  if (binary.byteLength < 4 || binary[0] !== 0x50 || binary[1] !== 0x4b) {
    return {
      valid: false,
      error: 'Uploaded file must be a valid ZIP-based .pxz or .pxpack archive.',
    };
  }

  const view = new DataView(binary.buffer, binary.byteOffset, binary.byteLength);
  const decoder = new TextDecoder();

  // Locate End of Central Directory (EOCD) if present (full ZIP archives)
  let eocdOffset = -1;
  const minEocdPos = Math.max(0, binary.byteLength - 65557);
  for (let pos = binary.byteLength - 22; pos >= minEocdPos; pos--) {
    if (view.getUint32(pos, true) === ZIP_EOCD_SIG) {
      eocdOffset = pos;
      break;
    }
  }

  if (eocdOffset === -1) {
    return {
      valid: false,
      error:
        'Uploaded archive is truncated or missing a ZIP End of Central Directory (EOCD) record.',
    };
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  if (totalEntries > MAX_ARCHIVE_ENTRIES) {
    return {
      valid: false,
      error: `Archive contains too many entries (${totalEntries} > ${MAX_ARCHIVE_ENTRIES}).`,
    };
  }
  if (cdOffset + cdSize > binary.byteLength) {
    return { valid: false, error: 'Corrupt ZIP central directory offset.' };
  }

  let cursor = cdOffset;
  let totalUncompressedBytes = 0;
  let hasManifest = false;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > binary.byteLength || view.getUint32(cursor, true) !== ZIP_CENTRAL_SIG) {
      return { valid: false, error: 'Malformed ZIP central directory header.' };
    }
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);

    if (compressedSize === ZIP64_SENTINEL_32 || uncompressedSize === ZIP64_SENTINEL_32) {
      return { valid: false, error: 'ZIP64 archives are not permitted for .pxz/.pxpack uploads.' };
    }
    if (
      uncompressedSize > 1024 * 1024 &&
      compressedSize > 0 &&
      uncompressedSize / compressedSize > MAX_COMPRESSION_RATIO
    ) {
      return {
        valid: false,
        error: `Archive entry exceeds maximum safe compression ratio (${MAX_COMPRESSION_RATIO}:1).`,
      };
    }

    if (cursor + 46 + nameLen > binary.byteLength) {
      return { valid: false, error: 'Truncated ZIP entry filename.' };
    }
    const name = decoder.decode(binary.subarray(cursor + 46, cursor + 46 + nameLen));
    if (!isSafeArchivePath(name)) {
      return { valid: false, error: `Unsafe archive entry path (zip-slip rejected): ${name}` };
    }
    if (name === 'manifest.json') hasManifest = true;

    totalUncompressedBytes += uncompressedSize;
    if (totalUncompressedBytes > MAX_UNCOMPRESSED_BYTES) {
      return {
        valid: false,
        error: `Uncompressed archive exceeds ${MAX_UNCOMPRESSED_BYTES} byte zip-bomb limit.`,
      };
    }
    cursor += 46 + nameLen + extraLen + commentLen;
  }

  if (opts.requireManifest && !hasManifest) {
    return { valid: false, error: 'Cartridge archive is missing root manifest.json.' };
  }

  return {
    valid: true,
    entryCount: totalEntries,
    totalUncompressedBytes,
    hasManifest,
  };
}
