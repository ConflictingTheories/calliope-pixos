/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import crypto from 'node:crypto';
import { promisify } from 'node:util';

const pbkdf2Async = promisify(crypto.pbkdf2);
const scryptAsync = promisify(crypto.scrypt);
const KEY_LEN = 32;
export const PBKDF2_ITERATIONS = 100_000;

/**
 * Synchronously hashes a password using canonical PBKDF2-SHA256
 * (`pbkdf2$<iterations>$<saltHex>$<hashHex>`), byte-compatible with
 * `packages/edge/src/lib/auth.js` (`hashPasswordWebCrypto`).
 * @param {string} password
 * @param {string} [saltHex]
 * @returns {string}
 */
export function hashPassword(password, saltHex = crypto.randomBytes(16).toString('hex')) {
  const saltBytes = Buffer.from(saltHex, 'hex');
  const derived = crypto
    .pbkdf2Sync(String(password), saltBytes, PBKDF2_ITERATIONS, KEY_LEN, 'sha256')
    .toString('hex');
  return `pbkdf2$${PBKDF2_ITERATIONS}$${saltHex}$${derived}`;
}

/**
 * Synchronously verifies a password against either the canonical
 * `pbkdf2$<iter>$<saltHex>$<hashHex>` format or legacy `<salt>:<scryptHex>`.
 * @param {string} password
 * @param {string} stored
 * @returns {boolean}
 */
export function verifyPassword(password, stored) {
  if (!stored || typeof stored !== 'string') return false;
  if (stored.startsWith('pbkdf2$')) {
    const parts = stored.split('$');
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]);
    if (!Number.isFinite(iterations) || iterations < 10_000) return false;
    const saltBytes = Buffer.from(parts[2], 'hex');
    const expected = Buffer.from(parts[3], 'hex');
    const derived = crypto.pbkdf2Sync(String(password), saltBytes, iterations, KEY_LEN, 'sha256');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }
  if (!stored.includes(':')) return false;
  const [salt, expectedHex] = stored.split(':');
  const derived = crypto.scryptSync(String(password), salt, KEY_LEN);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

/**
 * Asynchronously hashes a password using libuv thread-pool PBKDF2-SHA256,
 * byte-compatible with Cloudflare Edge WebCrypto (`packages/edge/src/lib/auth.js`).
 * @param {string} password
 * @param {string} [saltHex]
 * @returns {Promise<string>}
 */
export async function hashPasswordAsync(
  password,
  saltHex = crypto.randomBytes(16).toString('hex')
) {
  const saltBytes = Buffer.from(saltHex, 'hex');
  const derived = /** @type {Buffer} */ (
    await pbkdf2Async(String(password), saltBytes, PBKDF2_ITERATIONS, KEY_LEN, 'sha256')
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${saltHex}$${derived.toString('hex')}`;
}

/**
 * Asynchronously verifies a password against either canonical PBKDF2-SHA256
 * or legacy `<salt>:<scryptHex>` using constant-time comparison.
 * @param {string} password
 * @param {string} stored
 * @returns {Promise<boolean>}
 */
export async function verifyPasswordAsync(password, stored) {
  if (!stored || typeof stored !== 'string') return false;
  if (stored.startsWith('pbkdf2$')) {
    const parts = stored.split('$');
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]);
    if (!Number.isFinite(iterations) || iterations < 10_000) return false;
    const saltBytes = Buffer.from(parts[2], 'hex');
    const expected = Buffer.from(parts[3], 'hex');
    const derived = /** @type {Buffer} */ (
      await pbkdf2Async(String(password), saltBytes, iterations, KEY_LEN, 'sha256')
    );
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }
  if (!stored.includes(':')) return false;
  const [salt, expectedHex] = stored.split(':');
  const derived = /** @type {Buffer} */ (await scryptAsync(String(password), salt, KEY_LEN));
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}
