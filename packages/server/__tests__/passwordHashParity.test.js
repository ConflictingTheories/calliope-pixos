// @vitest-environment node
import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  hashPassword,
  hashPasswordAsync,
  verifyPassword,
  verifyPasswordAsync,
} from '../src/ecosystem/passwordHash.js';
import { hashPasswordWebCrypto, verifyPasswordWebCrypto } from '../../edge/src/lib/auth.js';

describe('Cross-runtime password hash parity (packages/server <-> packages/edge)', () => {
  it('server PBKDF2 hashes verify cleanly in Cloudflare Edge WebCrypto', async () => {
    const syncHash = hashPassword('pixo-25hd-launch!');
    const asyncHash = await hashPasswordAsync('pixo-25hd-launch!');

    expect(syncHash.startsWith('pbkdf2$100000$')).toBe(true);
    expect(asyncHash.startsWith('pbkdf2$100000$')).toBe(true);
    expect(await verifyPasswordWebCrypto('pixo-25hd-launch!', syncHash)).toBe(true);
    expect(await verifyPasswordWebCrypto('pixo-25hd-launch!', asyncHash)).toBe(true);
    expect(await verifyPasswordWebCrypto('wrong-pass', syncHash)).toBe(false);
  });

  it('Edge WebCrypto PBKDF2 hashes verify cleanly in Node server', async () => {
    const edgeHash = await hashPasswordWebCrypto('sky-prism-diorama');
    expect(verifyPassword('sky-prism-diorama', edgeHash)).toBe(true);
    expect(await verifyPasswordAsync('sky-prism-diorama', edgeHash)).toBe(true);
    expect(verifyPassword('wrong-pass', edgeHash)).toBe(false);
  });

  it('retains backward compatibility with legacy Node scrypt hashes', async () => {
    const salt = '0123456789abcdef0123456789abcdef';
    const derived = crypto.scryptSync('legacy-pass', salt, 32).toString('hex');
    const legacyStored = `${salt}:${derived}`;

    expect(verifyPassword('legacy-pass', legacyStored)).toBe(true);
    expect(await verifyPasswordAsync('legacy-pass', legacyStored)).toBe(true);
    expect(verifyPassword('bad-pass', legacyStored)).toBe(false);
  });
});
