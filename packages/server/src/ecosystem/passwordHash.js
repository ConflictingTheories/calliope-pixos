/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);
const KEY_LEN = 32;

/**
 * Synchronously hashes a password using scrypt (kept for sync unit tests/seeding).
 * @param {string} password
 * @param {string} [salt]
 * @returns {string}
 */
export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, KEY_LEN).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Synchronously verifies a password against a stored `salt:hash` string.
 * @param {string} password
 * @param {string} stored
 * @returns {boolean}
 */
export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, expectedHex] = stored.split(':');
  const derived = crypto.scryptSync(String(password), salt, KEY_LEN);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

/**
 * Asynchronously hashes a password using libuv thread-pool scrypt so the Node
 * event loop stays responsive during concurrent registrations.
 * @param {string} password
 * @param {string} [salt]
 * @returns {Promise<string>}
 */
export async function hashPasswordAsync(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = /** @type {Buffer} */ (await scryptAsync(String(password), salt, KEY_LEN));
  return `${salt}:${derived.toString('hex')}`;
}

/**
 * Asynchronously verifies a password against a stored `salt:hash` string using
 * libuv thread-pool scrypt and constant-time comparison.
 * @param {string} password
 * @param {string} stored
 * @returns {Promise<boolean>}
 */
export async function verifyPasswordAsync(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, expectedHex] = stored.split(':');
  const derived = /** @type {Buffer} */ (await scryptAsync(String(password), salt, KEY_LEN));
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}
