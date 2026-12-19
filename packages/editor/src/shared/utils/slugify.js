/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Converts arbitrary input into a lowercase identifier slug.
 * @param {string} raw - Input string.
 * @param {object} [options]
 * @param {string} [options.separator='_'] - Replacement character for non-alphanumeric runs.
 * @param {string} [options.fallback='item'] - Returned when input yields an empty slug.
 * @param {boolean} [options.stripExtension=false] - Strip a trailing file extension before slugifying.
 * @param {boolean} [options.preserveHyphens=false] - Keep existing `-` characters when separator is `_`.
 * @param {number} [options.maxLength=64] - Maximum slug length.
 * @returns {string}
 */
export function slugify(
  raw,
  {
    separator = '_',
    fallback = 'item',
    stripExtension = false,
    preserveHyphens = false,
    maxLength = 64,
  } = {}
) {
  let s = String(raw || '')
    .trim()
    .toLowerCase();
  if (stripExtension) {
    s = s.replace(/\.[^.]+$/, '');
  }
  const replaceRe = preserveHyphens ? /[^a-z0-9_-]+/g : /[^a-z0-9]+/g;
  const esc = separator.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const trimRe = new RegExp(`^${esc}+|${esc}+$`, 'g');
  const cleaned = s.replace(replaceRe, separator).replace(trimRe, '').slice(0, maxLength);
  return cleaned || fallback;
}
