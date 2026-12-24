/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – Blob URL previews
 * Binary previews (images, audio) must use Blob URLs, not
 * base64 data URIs.  Data URIs inflate memory ~33% and keep the
 * whole payload in the React tree; Blob URLs reference the bytes
 * without copying.  Every created URL MUST be revoked on
 * replacement or unmount — the helpers below make that the default.
 */

/**
 * Create an object URL for binary preview content.
 * @param {Uint8Array|Blob} bytes
 * @param {string} mime
 * @returns {string} blob: URL (empty string when bytes are empty)
 */
export function createPreviewUrl(bytes, mime = 'application/octet-stream') {
  if (!bytes || bytes.length === 0) return '';
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type: mime });
  return URL.createObjectURL(blob);
}

/**
 * Revoke a previously created preview URL. Safe to call with ''.
 * @param {string} url - URL.
 */
export function revokePreviewUrl(url) {
  if (url && typeof url === 'string' && url.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
}
