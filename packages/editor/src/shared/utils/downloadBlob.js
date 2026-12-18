/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Triggers a browser download for a Blob and revokes the object URL afterwards.
 * @param {Blob} blob - Data blob to download.
 * @param {string} filename - Suggested download filename.
 * @param {object} [options]
 * @param {number} [options.revokeMs=4000] - Delay before revoking the temporary object URL.
 */
export function downloadBlob(blob, filename, { revokeMs = 4000 } = {}) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), revokeMs);
}
