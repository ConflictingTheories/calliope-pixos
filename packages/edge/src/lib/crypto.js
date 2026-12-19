/**
 * Web Crypto primitives for Cloudflare Workers & Node 22:
 * - Constant-time byte comparison
 * - SHA-256 hex digest
 * - HMAC-SHA256 JWT signing & verification
 * - Stripe-Signature HMAC-SHA256 webhook verification with replay window
 */

const encoder = new TextEncoder();

/**
 * Constant-time equality check over two UTF-8 strings or Uint8Arrays.
 * @param {string|Uint8Array} a
 * @param {string|Uint8Array} b
 * @returns {boolean}
 */
export function timingSafeEqual(a, b) {
  const bufA = typeof a === 'string' ? encoder.encode(a) : a;
  const bufB = typeof b === 'string' ? encoder.encode(b) : b;
  if (bufA.length !== bufB.length) return false;
  let diff = 0;
  for (let i = 0; i < bufA.length; i += 1) {
    diff |= bufA[i] ^ bufB[i];
  }
  return diff === 0;
}

/**
 * Computes lowercase hex SHA-256 over a string, ArrayBuffer, or Uint8Array.
 * @param {string|ArrayBuffer|Uint8Array} input
 * @returns {Promise<string>}
 */
export async function sha256Hex(input) {
  const data = typeof input === 'string' ? encoder.encode(input) : input;
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Computes HMAC-SHA256 raw bytes using Web Crypto.
 * @param {string} secret
 * @param {string} payload
 * @returns {Promise<Uint8Array>}
 */
export async function hmacSha256(secret, payload) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return new Uint8Array(sig);
}

/**
 * Encodes bytes as RFC 4648 base64url without padding.
 * @param {Uint8Array|string} input
 * @returns {string}
 */
export function base64UrlEncode(input) {
  const bytes = typeof input === 'string' ? encoder.encode(input) : input;
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Decodes a base64url string to UTF-8 text.
 * @param {string} str
 * @returns {string}
 */
export function base64UrlDecode(str) {
  const padded = str
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(str.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Signs an HS256 JWT with `iat`, `exp`, and unique `jti`.
 * @param {Record<string, unknown>} payload
 * @param {string} secret
 * @param {number} [expiresInSec=3600]
 * @returns {Promise<string>}
 */
export async function signJwt(payload, secret, expiresInSec = 3600) {
  if (!secret) throw new Error('JWT_SECRET is required');
  const now = Math.floor(Date.now() / 1000);
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const claims = {
    ...payload,
    jti: payload.jti || crypto.randomUUID(),
    iat: now,
    exp: now + expiresInSec,
  };
  const bodyB64 = base64UrlEncode(JSON.stringify(claims));
  const sigBytes = await hmacSha256(secret, `${headerB64}.${bodyB64}`);
  return `${headerB64}.${bodyB64}.${base64UrlEncode(sigBytes)}`;
}

/**
 * Verifies an HS256 JWT signature and expiration.
 * @param {string} token
 * @param {string} secret
 * @returns {Promise<{ valid: boolean, payload?: Record<string, any>, error?: string }>}
 */
export async function verifyJwt(token, secret) {
  if (!token || !secret) return { valid: false, error: 'Missing token or secret' };
  const parts = String(token).split('.');
  if (parts.length !== 3) return { valid: false, error: 'Malformed JWT' };
  const [headerB64, bodyB64, sigB64] = parts;
  try {
    const header = JSON.parse(base64UrlDecode(headerB64));
    if (header.alg !== 'HS256') return { valid: false, error: 'Unsupported algorithm' };
    const expectedSig = base64UrlEncode(await hmacSha256(secret, `${headerB64}.${bodyB64}`));
    if (!timingSafeEqual(sigB64, expectedSig)) {
      return { valid: false, error: 'Invalid signature' };
    }
    const payload = JSON.parse(base64UrlDecode(bodyB64));
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp === 'number' && payload.exp <= now) {
      return { valid: false, error: 'Token expired' };
    }
    return { valid: true, payload };
  } catch {
    return { valid: false, error: 'Invalid token encoding' };
  }
}

/**
 * Generates a valid `Stripe-Signature` header (for tests and local webhook replay).
 * @param {string} rawBody
 * @param {string} webhookSecret
 * @param {number} [timestampSec]
 * @returns {Promise<string>}
 */
export async function signStripeWebhook(
  rawBody,
  webhookSecret,
  timestampSec = Math.floor(Date.now() / 1000)
) {
  const sigBytes = await hmacSha256(webhookSecret, `${timestampSec}.${rawBody}`);
  const hex = Array.from(sigBytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
  return `t=${timestampSec},v1=${hex}`;
}

/**
 * Verifies a Stripe webhook `Stripe-Signature` header against the raw body with replay tolerance.
 * @param {string} rawBody
 * @param {string|null} signatureHeader
 * @param {string} webhookSecret
 * @param {{ toleranceSec?: number, nowSec?: number }} [options]
 * @returns {Promise<{ valid: boolean, reason?: string }>}
 */
export async function verifyStripeWebhook(
  rawBody,
  signatureHeader,
  webhookSecret,
  { toleranceSec = 300, nowSec = Math.floor(Date.now() / 1000) } = {}
) {
  if (!webhookSecret) return { valid: false, reason: 'Webhook secret not configured.' };
  if (!signatureHeader) return { valid: false, reason: 'Missing Stripe-Signature header.' };
  const parts = String(signatureHeader)
    .split(',')
    .map(p => p.trim());
  const timestampPart = parts.find(p => p.startsWith('t='));
  const v1Sigs = parts.filter(p => p.startsWith('v1=')).map(p => p.slice(3));
  if (!timestampPart || v1Sigs.length === 0) {
    return { valid: false, reason: 'Malformed Stripe-Signature header.' };
  }
  const timestamp = Number(timestampPart.slice(2));
  if (!Number.isFinite(timestamp) || Math.abs(nowSec - timestamp) > toleranceSec) {
    return { valid: false, reason: 'Webhook timestamp outside replay tolerance window.' };
  }
  const expectedBytes = await hmacSha256(webhookSecret, `${timestamp}.${rawBody}`);
  const expectedHex = Array.from(expectedBytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
  const matched = v1Sigs.some(sig => timingSafeEqual(sig, expectedHex));
  return matched ? { valid: true } : { valid: false, reason: 'Signature verification failed.' };
}
