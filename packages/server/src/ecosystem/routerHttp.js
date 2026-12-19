/**
 * Shared HTTP, CORS, security header, body parsing, and rate-limiter helpers
 * for the PixoSpritz Ecosystem REST API router.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_PACKS_DIR = path.resolve(__dirname, '..', '..', '..', 'website', 'packs');
export const DEFAULT_UPLOADS_DIR = path.resolve(__dirname, '..', '..', 'data', 'uploads');
export const MAX_BODY_BYTES = 1024 * 1024; // 1MB
export const DEFAULT_MAX_UPLOAD_BYTES = 16 * 1024 * 1024; // 16MB

let _warnedWildcardCorsInProd = false;

/**
 * @param {import('http').IncomingMessage} req - Req.
 * @returns {string|null}
 */
export function resolveCorsOrigin(req) {
  const configured = (process.env.PIXOS_CORS_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  if (configured.length === 0) {
    if (process.env.NODE_ENV === 'production') {
      if (!_warnedWildcardCorsInProd) {
        _warnedWildcardCorsInProd = true;
        console.warn(
          '[EcosystemRouter] PIXOS_CORS_ORIGINS is not set in production; denying cross-origin requests.'
        );
      }
      return null;
    }
    return '*';
  }
  const origin = req.headers?.origin || '';
  return configured.includes(origin) ? origin : null;
}

/**
 * Sets security and cors headers.
 * @param {import('http').IncomingMessage} req - Req.
 * @param {import('http').ServerResponse} res - Res.
 * @param {{ allowEmbed?: boolean }} [options] - Options object.
 */
export function setSecurityAndCorsHeaders(req, res, { allowEmbed = false } = {}) {
  const corsOrigin = resolveCorsOrigin(req);
  if (corsOrigin) {
    res.setHeader('Access-Control-Allow-Origin', corsOrigin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Stripe-Signature');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!allowEmbed) {
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  }
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  const forwardedProto = String(req.headers?.['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim();
  if (req.socket?.encrypted || forwardedProto === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

/**
 * @param {*} candidate - Candidate.
 * @param {*} allowedOrigin - Allowed origin.
 * @param {string} fallbackUrl - Fallback URL.
 * @returns {string}
 */
export function resolveSafeRedirectUrl(candidate, allowedOrigin, fallbackUrl) {
  if (!candidate || typeof candidate !== 'string') return fallbackUrl;
  try {
    const parsed = new URL(candidate, allowedOrigin);
    if (parsed.origin !== new URL(allowedOrigin).origin) return fallbackUrl;
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return fallbackUrl;
    return parsed.toString();
  } catch {
    return fallbackUrl;
  }
}

/**
 * Sends JSON.
 * @param {import('http').IncomingMessage} req - Req.
 * @param {import('http').ServerResponse} res - Res.
 * @param {number} statusCode - Status code.
 * @param {Object} payload - Payload.
 */
export function sendJson(req, res, statusCode, payload) {
  setSecurityAndCorsHeaders(req, res);
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

/**
 * Reads raw body.
 * @param {import('http').IncomingMessage} req - Req.
 * @param {*} [maxBytes] - Max bytes.
 * @returns {Promise}
 */
export function readRawBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        const err = new Error('Request payload too large.');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/**
 * Reads JSON body.
 * @param {import('http').IncomingMessage} req - Req.
 * @param {*} [maxBytes] - Max bytes.
 * @returns {Promise<Record<string, any>>}
 */
export async function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  const buf = await readRawBody(req, maxBytes);
  if (buf.length === 0) return {};
  try {
    return JSON.parse(buf.toString('utf8'));
  } catch {
    const err = new Error('Invalid JSON body.');
    err.statusCode = 400;
    throw err;
  }
}

/**
 * Extracts auth user.
 * @param {import('http').IncomingMessage} req - Req.
 * @param {Authenticator} authenticator - Authenticator.
 * @param {EcosystemStore} store - Store.
 * @returns {Record<string, any>|string|null}
 */
export function extractAuthUser(req, authenticator, store) {
  const header = req.headers?.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const authResult = authenticator.authenticate(req);
  if (!authResult.authenticated || authResult.isGuest || !authResult.userId) return null;
  return store.getUserById(authResult.userId);
}

/**
 * Bounded sliding-window rate limiter keyed by client IP + route bucket.
 * Sweeps expired keys and evicts oldest entries when capacity is reached.
 * @param {{ windowMs?: number, max?: number, maxEntries?: number }} [options] - Options object.
 * @returns {Function}
 */
export function createRateLimiter({ windowMs = 60_000, max = 30, maxEntries = 10_000 } = {}) {
  const hits = new Map();
  return function check(key, now = Date.now()) {
    if (hits.size >= maxEntries && !hits.has(key)) {
      for (const [k, timestamps] of hits) {
        const active = timestamps.filter(ts => now - ts < windowMs);
        if (active.length === 0) hits.delete(k);
        else hits.set(k, active);
      }
      while (hits.size >= maxEntries) {
        const oldestKey = hits.keys().next().value;
        if (oldestKey === undefined) break;
        hits.delete(oldestKey);
      }
    }
    const list = (hits.get(key) || []).filter(ts => now - ts < windowMs);
    if (list.length >= max) {
      hits.delete(key);
      hits.set(key, list);
      return false;
    }
    list.push(now);
    hits.delete(key);
    hits.set(key, list);
    return true;
  };
}

/**
 * @param {*} packsDir - Packs dir.
 * @param {string} downloadPath - Download path.
 * @returns {Record<string, any>|string|null}
 */
export function resolvePackArtifactPath(packsDir, downloadPath) {
  if (!packsDir || !downloadPath) return null;
  const filename = path.basename(String(downloadPath).split('?')[0]);
  if (!filename || filename === '.' || filename === '..') return null;
  const base = path.resolve(packsDir);
  const full = path.resolve(base, filename);
  if (full !== base && !full.startsWith(`${base}${path.sep}`)) return null;
  return full;
}

/**
 * Sanitizes upload slug.
 * @param {string} rawSlug - Raw slug.
 * @param {string} [fallbackTitle] - Fallback title.
 * @returns {Record<string, any>|string|null}
 */
export function sanitizeUploadSlug(rawSlug, fallbackTitle = 'cartridge') {
  const cleaned = String(rawSlug || fallbackTitle || 'cartridge')
    .toLowerCase()
    .replace(/\.pxz$/i, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  if (!cleaned || !/^[a-z0-9][a-z0-9-]*$/.test(cleaned)) return null;
  return cleaned;
}
