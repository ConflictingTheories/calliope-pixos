/**
 * PixoSpritz Ecosystem HTTP REST Router (Zero external dependencies)
 *
 * Exposes PixoSpritz Account Auth, Creator Dashboard & Free Game Gallery Listings,
 * Public Asset Storefront (free + official paid `.pxpack`s via Stripe Checkout),
 * Stripe Webhook Fulfillment (HMAC-SHA256 verified), Community Shared Universes,
 * Announcements, and Tutorials on the same port as the WebSocket server.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStaticHost } from './staticHost.js';
import { createStripeCheckoutSession, verifyStripeSignature } from './stripeGateway.js';
import { validateUploadedCartridge } from './pxzUploadValidator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PACKS_DIR = path.resolve(__dirname, '..', '..', '..', 'website', 'packs');
const DEFAULT_UPLOADS_DIR = path.resolve(__dirname, '..', '..', 'data', 'uploads');
const MAX_BODY_BYTES = 1024 * 1024; // 1MB
const DEFAULT_MAX_UPLOAD_BYTES = 16 * 1024 * 1024; // 16MB

let _warnedWildcardCorsInProd = false;

/**
 * @param {import('http').IncomingMessage} req - Req.
 * @returns {string|null}
 */
function resolveCorsOrigin(req) {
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
function setSecurityAndCorsHeaders(req, res, { allowEmbed = false } = {}) {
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
function resolveSafeRedirectUrl(candidate, allowedOrigin, fallbackUrl) {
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
function sendJson(req, res, statusCode, payload) {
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
function readRawBody(req, maxBytes = MAX_BODY_BYTES) {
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
async function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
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
function extractAuthUser(req, authenticator, store) {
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
function resolvePackArtifactPath(packsDir, downloadPath) {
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
function sanitizeUploadSlug(rawSlug, fallbackTitle = 'cartridge') {
  const cleaned = String(rawSlug || fallbackTitle || 'cartridge')
    .toLowerCase()
    .replace(/\.pxz$/i, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  if (!cleaned || !/^[a-z0-9][a-z0-9-]*$/.test(cleaned)) return null;
  return cleaned;
}

/**
 * Creates a Node `http.createServer` request listener for the PixoSpritz Ecosystem API
 * and (optionally) the static website, docs, demos, Online Editor, and Online Console.
 * @param {{ store: any, authenticator: Authenticator, serveStatic?: boolean, siteDir?: any, [key: string]: any }} options - Options object.
 * @returns {Function}
 */
export function createEcosystemRouter({
  store,
  authenticator,
  serveStatic = true,
  siteDir = null,
  packsDir = null,
  uploadsDir = process.env.PIXOS_UPLOAD_DIR || null,
  maxUploadBytes = DEFAULT_MAX_UPLOAD_BYTES,
  trustProxy = process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true',
  stripeSecretKey = process.env.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET || '',
  fetchImpl = globalThis.fetch,
  rateLimitMax = 60,
  rateLimitMaxEntries = 10_000,
}) {
  const handleStatic = serveStatic ? createStaticHost({ siteDir }) : null;
  const resolvedPacksDir =
    packsDir || (siteDir ? path.resolve(siteDir, 'packs') : DEFAULT_PACKS_DIR);
  const resolvedUploadsDir = path.resolve(uploadsDir || DEFAULT_UPLOADS_DIR);
  const authLimiter = createRateLimiter({
    windowMs: 60_000,
    max: rateLimitMax,
    maxEntries: rateLimitMaxEntries,
  });
  const checkoutLimiter = createRateLimiter({
    windowMs: 60_000,
    max: rateLimitMax,
    maxEntries: rateLimitMaxEntries,
  });
  const creatorLimiter = createRateLimiter({
    windowMs: 60_000,
    max: rateLimitMax,
    maxEntries: rateLimitMaxEntries,
  });

  return async function handleHttpRequest(req, res) {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;
    const embedVal = (url.searchParams.get('embed') || '').toLowerCase();
    const allowEmbed =
      pathname.startsWith('/console') &&
      (embedVal === '1' || embedVal === 'true' || embedVal === 'yes');
    setSecurityAndCorsHeaders(req, res, { allowEmbed });
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const forwardedIp = trustProxy ? req.headers?.['x-forwarded-for']?.split(',')[0]?.trim() : null;
    const clientIp = forwardedIp || req.socket?.remoteAddress || 'local';

    try {
      // Health check
      if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(req, res, 200, {
          ok: true,
          service: 'pixospritz-ecosystem',
          version: '2.0',
          payments: {
            provider: 'stripe',
            configured: Boolean(stripeSecretKey),
            creatorSellingEnabled: false,
            freeGameGalleryEnabled: true,
          },
        });
      }

      // --- AUTH & PIXOSPRITZ ACCOUNTS ---
      if (req.method === 'POST' && pathname === '/api/auth/register') {
        if (!authLimiter(`auth:${clientIp}`)) {
          return sendJson(req, res, 429, {
            error: 'Too many authentication attempts. Try shortly.',
          });
        }
        const body = await readJsonBody(req);
        const user = await (store.registerUserAsync
          ? store.registerUserAsync(body)
          : store.registerUser(body));
        const token = authenticator.generateToken(user.id, {
          email: user.email,
          role: user.role,
          username: user.username,
        });
        return sendJson(req, res, 201, { user, token });
      }

      if (req.method === 'POST' && pathname === '/api/auth/login') {
        if (!authLimiter(`auth:${clientIp}`)) {
          return sendJson(req, res, 429, {
            error: 'Too many authentication attempts. Try shortly.',
          });
        }
        const body = await readJsonBody(req);
        const user = await (store.authenticateUserAsync
          ? store.authenticateUserAsync(body)
          : store.authenticateUser(body));
        if (!user) {
          return sendJson(req, res, 401, { error: 'Invalid email/username or password.' });
        }
        const token = authenticator.generateToken(user.id, {
          email: user.email,
          role: user.role,
          username: user.username,
        });
        return sendJson(req, res, 200, { user, token });
      }

      if (req.method === 'GET' && pathname === '/api/auth/me') {
        const user = extractAuthUser(req, authenticator, store);
        if (!user) return sendJson(req, res, 401, { error: 'Authentication required.' });
        return sendJson(req, res, 200, { user });
      }

      if (req.method === 'POST' && pathname === '/api/auth/logout') {
        const header = req.headers?.authorization || '';
        if (header.startsWith('Bearer ')) {
          authenticator.revokeToken(header.slice(7));
        }
        return sendJson(req, res, 200, { ok: true });
      }

      if (req.method === 'POST' && pathname === '/api/auth/refresh') {
        const header = req.headers?.authorization || '';
        if (!header.startsWith('Bearer ')) {
          return sendJson(req, res, 401, { error: 'Authentication required.' });
        }
        const currentToken = header.slice(7);
        const user = extractAuthUser(req, authenticator, store);
        if (!user) return sendJson(req, res, 401, { error: 'Invalid or expired token.' });
        const refreshed = authenticator.jwtManager.refresh(currentToken);
        if (!refreshed.success) {
          return sendJson(req, res, 401, { error: refreshed.error || 'Token refresh failed.' });
        }
        authenticator.revokeToken(currentToken);
        return sendJson(req, res, 200, { user, token: refreshed.token });
      }

      if (req.method === 'POST' && pathname === '/api/auth/change-password') {
        if (!authLimiter(`auth:${clientIp}`)) {
          return sendJson(req, res, 429, {
            error: 'Too many authentication attempts. Try shortly.',
          });
        }
        const user = extractAuthUser(req, authenticator, store);
        if (!user) return sendJson(req, res, 401, { error: 'Authentication required.' });
        const body = await readJsonBody(req);
        const result = await (store.changePasswordAsync
          ? store.changePasswordAsync(user.id, body)
          : store.changePassword(user.id, body));
        const header = req.headers?.authorization || '';
        if (header.startsWith('Bearer ')) {
          authenticator.revokeToken(header.slice(7));
        }
        authenticator.revokeUserTokens?.(user.id);
        const token = authenticator.generateToken(user.id, {
          email: user.email,
          role: user.role,
          username: user.username,
        });
        return sendJson(req, res, 200, { ...result, token });
      }

      if (req.method === 'GET' && pathname === '/api/auth/export') {
        const user = extractAuthUser(req, authenticator, store);
        if (!user) return sendJson(req, res, 401, { error: 'Authentication required.' });
        return sendJson(req, res, 200, store.exportUserData(user.id));
      }

      if (req.method === 'DELETE' && pathname === '/api/auth/me') {
        const user = extractAuthUser(req, authenticator, store);
        if (!user) return sendJson(req, res, 401, { error: 'Authentication required.' });
        const header = req.headers?.authorization || '';
        if (header.startsWith('Bearer ')) {
          authenticator.revokeToken(header.slice(7));
        }
        return sendJson(req, res, 200, store.deleteAccount(user.id));
      }

      // --- CLOUD MEMORY CARDS (.pxa) ---
      if (pathname === '/api/cards' && req.method === 'GET') {
        const user = extractAuthUser(req, authenticator, store);
        if (!user) return sendJson(req, res, 401, { error: 'Authentication required.' });
        return sendJson(req, res, 200, { cards: store.listMemoryCards(user.id) });
      }

      if (pathname.startsWith('/api/cards/')) {
        const user = extractAuthUser(req, authenticator, store);
        if (!user) return sendJson(req, res, 401, { error: 'Authentication required.' });
        const cardId = decodeURIComponent(pathname.slice('/api/cards/'.length)).split('/')[0];
        if (!cardId) return sendJson(req, res, 400, { error: 'cardId is required.' });

        if (req.method === 'GET') {
          const card = store.getMemoryCard(user.id, cardId);
          if (!card) return sendJson(req, res, 404, { error: 'Cloud Memory Card not found.' });
          setSecurityAndCorsHeaders(req, res);
          res.writeHead(200, {
            'Content-Type': 'application/zip',
            'Content-Length': card.buffer.length,
            'Content-Disposition': `attachment; filename="${card.cardId}.pxa"`,
            'X-Card-Updated-At': card.updatedAt || '',
            'Cache-Control': 'private, no-store',
          });
          res.end(card.buffer);
          return;
        }

        if (req.method === 'PUT') {
          const maxCardBytes = 4 * 1024 * 1024;
          const ctype = String(req.headers?.['content-type'] || '').toLowerCase();
          let buf;
          let meta = {
            name: url.searchParams.get('name') || cardId,
            activeAvatarId: url.searchParams.get('activeAvatarId') || null,
            avatarCount: Number(url.searchParams.get('avatarCount')) || 0,
            saveCount: Number(url.searchParams.get('saveCount')) || 0,
          };
          if (ctype.includes('application/json')) {
            const body = await readJsonBody(req, Math.ceil(maxCardBytes * 1.4) + 16 * 1024);
            const b64 = String(body.dataBase64 || '').replace(/^data:[^;]+;base64,/, '');
            buf = Buffer.from(b64, 'base64');
            meta = { ...meta, ...body };
          } else {
            buf = await readRawBody(req, maxCardBytes);
          }
          const card = store.putMemoryCard(user.id, cardId, buf, meta);
          return sendJson(req, res, 200, { card });
        }

        if (req.method === 'DELETE') {
          return sendJson(req, res, 200, store.deleteMemoryCard(user.id, cardId));
        }
      }

      // --- CLOUD SAVE SYNC ---
      if (pathname.startsWith('/api/saves/')) {
        const user = extractAuthUser(req, authenticator, store);
        if (!user) return sendJson(req, res, 401, { error: 'Authentication required.' });
        const segments = pathname
          .slice('/api/saves/'.length)
          .split('/')
          .filter(Boolean)
          .map(decodeURIComponent);
        const [gameId, slotId] = segments;
        if (!gameId) return sendJson(req, res, 400, { error: 'gameId is required.' });
        if (req.method === 'GET' && !slotId) {
          return sendJson(req, res, 200, { slots: store.listCloudSaves(user.id, gameId) });
        }
        if (req.method === 'GET' && slotId) {
          const save = store.getCloudSave(user.id, gameId, slotId);
          if (!save) return sendJson(req, res, 404, { error: 'Cloud save slot not found.' });
          return sendJson(req, res, 200, { save });
        }
        if (req.method === 'PUT' && slotId) {
          const body = await readJsonBody(req, 600 * 1024);
          const save = store.putCloudSave(user.id, gameId, slotId, body.data ?? body);
          return sendJson(req, res, 200, { save });
        }
        if (req.method === 'DELETE' && slotId) {
          return sendJson(req, res, 200, store.deleteCloudSave(user.id, gameId, slotId));
        }
      }

      // --- CREATOR DASHBOARD & DEVELOPER ACCOUNT ---
      if (req.method === 'GET' && pathname === '/api/creator/dashboard') {
        const user = extractAuthUser(req, authenticator, store);
        if (!user) {
          return sendJson(req, res, 401, { error: 'Sign in to access your Creator Dashboard.' });
        }
        return sendJson(req, res, 200, store.getCreatorDashboard(user.id));
      }

      if (req.method === 'PUT' && pathname === '/api/creator/profile') {
        const user = extractAuthUser(req, authenticator, store);
        if (!user) return sendJson(req, res, 401, { error: 'Authentication required.' });
        const body = await readJsonBody(req);
        const profile = store.updateCreatorProfile(user.id, body);
        return sendJson(req, res, 200, { profile });
      }

      if (req.method === 'POST' && pathname === '/api/creator/listings') {
        if (!creatorLimiter(`creator:${clientIp}`)) {
          return sendJson(req, res, 429, {
            error: 'Too many creator write requests. Try shortly.',
          });
        }
        const user = extractAuthUser(req, authenticator, store);
        if (!user) {
          return sendJson(req, res, 401, { error: 'Sign in to publish to the Game Gallery.' });
        }
        const body = await readJsonBody(req);
        const listing = store.createListing(user.id, body);
        return sendJson(req, res, 201, { listing });
      }

      if (
        (req.method === 'PUT' || req.method === 'DELETE') &&
        pathname.startsWith('/api/creator/listings/')
      ) {
        if (!creatorLimiter(`creator:${clientIp}`)) {
          return sendJson(req, res, 429, {
            error: 'Too many creator write requests. Try shortly.',
          });
        }
        const user = extractAuthUser(req, authenticator, store);
        if (!user) {
          return sendJson(req, res, 401, { error: 'Authentication required.' });
        }
        const listingId = decodeURIComponent(pathname.slice('/api/creator/listings/'.length));
        if (req.method === 'PUT') {
          const body = await readJsonBody(req);
          const updated = store.updateListing(user.id, listingId, body);
          return sendJson(req, res, 200, { listing: updated });
        }
        const result = store.deleteListing(user.id, listingId);
        return sendJson(req, res, 200, result);
      }

      if (req.method === 'POST' && pathname === '/api/creator/upload') {
        if (!creatorLimiter(`creator:${clientIp}`)) {
          return sendJson(req, res, 429, {
            error: 'Too many creator write requests. Try shortly.',
          });
        }
        const user = extractAuthUser(req, authenticator, store);
        if (!user) {
          return sendJson(req, res, 401, { error: 'Sign in to upload a .pxz cartridge.' });
        }
        const maxJsonEnvelopeBytes = Math.ceil(maxUploadBytes * 1.4) + 64 * 1024;
        const ctype = String(req.headers?.['content-type'] || '').toLowerCase();
        let zipBuf;
        let metaOverrides = {};
        if (ctype.includes('application/json') || !ctype) {
          const body = await readJsonBody(req, maxJsonEnvelopeBytes);
          const b64 = String(body.dataBase64 || '').replace(/^data:[^;]+;base64,/, '');
          zipBuf = Buffer.from(b64, 'base64');
          metaOverrides = body;
        } else {
          zipBuf = await readRawBody(req, maxUploadBytes);
        }

        const validation = validateUploadedCartridge(zipBuf, { maxBytes: maxUploadBytes });
        if (!validation.valid) {
          return sendJson(req, res, validation.statusCode || 400, {
            error: validation.error,
            ...(validation.issues ? { issues: validation.issues } : {}),
          });
        }

        const slug = sanitizeUploadSlug(
          metaOverrides.slug || url.searchParams.get('slug') || metaOverrides.filename,
          validation.manifest.title
        );
        if (!slug) {
          return sendJson(req, res, 400, { error: 'Valid cartridge slug is required.' });
        }

        const cartridgeUrl = `/api/uploads/${slug}.pxz`;
        const existingOwnerListing = [...store.catalog.values()].find(
          item => item.manifestUrl === cartridgeUrl || item.downloadPath === cartridgeUrl
        );
        if (
          existingOwnerListing &&
          existingOwnerListing.creatorId &&
          existingOwnerListing.creatorId !== user.id &&
          user.role !== 'admin'
        ) {
          return sendJson(req, res, 409, {
            error: `Slug "${slug}" is already owned by another creator. Choose a different slug.`,
          });
        }

        fs.mkdirSync(resolvedUploadsDir, { recursive: true });
        const targetPath = path.resolve(resolvedUploadsDir, `${slug}.pxz`);
        if (!targetPath.startsWith(`${resolvedUploadsDir}${path.sep}`)) {
          return sendJson(req, res, 400, { error: 'Invalid upload destination path.' });
        }
        fs.writeFileSync(targetPath, zipBuf);

        const playUrl = `/console/?manifest=${encodeURIComponent(cartridgeUrl)}`;
        const embedHtml = `<iframe src="${playUrl}&embed=1" width="960" height="640" style="border:0" allowfullscreen></iframe>`;
        const listing = store.createListing(user.id, {
          type: 'game',
          title: metaOverrides.title || validation.manifest.title,
          description: metaOverrides.description || validation.manifest.description || '',
          category:
            metaOverrides.category || metaOverrides.genre || validation.manifest.genre || 'RPG',
          universeId: metaOverrides.universeId || null,
          tags: metaOverrides.tags || [],
          pxzUrl: cartridgeUrl,
          manifestUrl: cartridgeUrl,
          downloadPath: cartridgeUrl,
          remixedFromId: metaOverrides.remixedFromId || null,
          priceCents: 0,
        });
        return sendJson(req, res, 201, {
          ok: true,
          slug,
          bytes: validation.bytes,
          cartridgeUrl,
          playUrl,
          embedHtml,
          listing,
        });
      }

      if (req.method === 'GET' && pathname.startsWith('/api/uploads/')) {
        const rawSlug = decodeURIComponent(pathname.slice('/api/uploads/'.length));
        const slug = sanitizeUploadSlug(rawSlug, '');
        if (!slug) {
          return sendJson(req, res, 400, { error: 'Invalid cartridge upload slug.' });
        }
        const filePath = path.resolve(resolvedUploadsDir, `${slug}.pxz`);
        if (
          !filePath.startsWith(`${resolvedUploadsDir}${path.sep}`) ||
          !fs.existsSync(filePath) ||
          !fs.statSync(filePath).isFile()
        ) {
          return sendJson(req, res, 404, { error: 'Uploaded cartridge not found.' });
        }
        const stat = fs.statSync(filePath);
        setSecurityAndCorsHeaders(req, res);
        res.writeHead(200, {
          'Content-Type': 'application/zip',
          'Content-Length': stat.size,
          'Content-Disposition': `inline; filename="${slug}.pxz"`,
          'Cache-Control': 'public, max-age=300',
        });
        if (typeof res.on === 'function' && typeof res.write === 'function') {
          fs.createReadStream(filePath).pipe(res);
        } else {
          res.end(fs.readFileSync(filePath));
        }
        return;
      }

      // --- PUBLIC ASSET STORE & FREE GAME GALLERY ---
      if (req.method === 'GET' && pathname === '/api/store/catalog') {
        const items = store.searchCatalog({
          type: url.searchParams.get('type') || '',
          q: url.searchParams.get('q') || '',
          category: url.searchParams.get('category') || '',
          universe: url.searchParams.get('universe') || '',
          featured: url.searchParams.get('featured') || '',
        });
        return sendJson(req, res, 200, {
          items,
          total: items.length,
          stripeConfigured: Boolean(stripeSecretKey),
          creatorSellingEnabled: false,
        });
      }

      // Free-only claim endpoint; paid items must go through Stripe Checkout + webhook
      if (req.method === 'POST' && pathname === '/api/store/checkout') {
        if (!checkoutLimiter(`checkout:${clientIp}`)) {
          return sendJson(req, res, 429, { error: 'Too many checkout requests. Try shortly.' });
        }
        const body = await readJsonBody(req);
        const authUser = extractAuthUser(req, authenticator, store);
        const requestedMode = body.mode || (authUser ? 'account' : 'guest');
        const order = store.checkout({
          itemIds: body.itemIds || (body.itemId ? [body.itemId] : []),
          mode: requestedMode,
          userId: authUser?.id || null,
          guestEmail: body.guestEmail || '',
        });
        return sendJson(req, res, 201, { order, receipt: order.receipt });
      }

      // Production Stripe Checkout Session creation (server-authoritative pricing)
      if (req.method === 'POST' && pathname === '/api/store/stripe/create-checkout-session') {
        if (!checkoutLimiter(`stripe:${clientIp}`)) {
          return sendJson(req, res, 429, { error: 'Too many checkout requests. Try shortly.' });
        }
        const body = await readJsonBody(req);
        const authUser = extractAuthUser(req, authenticator, store);
        const requestedMode = body.mode || (authUser ? 'account' : 'guest');
        const { order, items } = store.createPendingStripeOrder({
          itemIds: body.itemIds || (body.itemId ? [body.itemId] : []),
          mode: requestedMode,
          userId: authUser?.id || null,
          guestEmail: body.guestEmail || '',
        });

        // Free items fulfill immediately without hitting Stripe
        if (order.totalCents === 0) {
          const fulfilled = store.fulfillOrder(order.id);
          return sendJson(req, res, 201, {
            free: true,
            order: fulfilled,
            receipt: fulfilled.receipt,
          });
        }

        const host = req.headers.host || 'pixospritz.com';
        const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
          .split(',')[0]
          .trim();
        const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(?::|$)/i.test(host);
        const proto =
          forwardedProto === 'http' || forwardedProto === 'https'
            ? forwardedProto
            : req.socket?.encrypted || !isLocal
              ? 'https'
              : 'http';
        const origin = `${proto}://${host}`;
        const safeSuccessUrl = resolveSafeRedirectUrl(
          body.successUrl,
          origin,
          `${origin}/store.html?checkout=success&order=${order.id}`
        );
        const safeCancelUrl = resolveSafeRedirectUrl(
          body.cancelUrl,
          origin,
          `${origin}/store.html?checkout=cancelled`
        );
        const session = await createStripeCheckoutSession({
          secretKey: stripeSecretKey,
          items,
          orderId: order.id,
          customerEmail: order.email,
          successUrl: safeSuccessUrl,
          cancelUrl: safeCancelUrl,
          metadata: {
            userId: order.userId || 'guest',
            itemIds: items.map(i => i.id).join(','),
          },
          fetchImpl,
        });
        order.stripeSessionId = session.sessionId;
        if (typeof store.saveOrder === 'function') store.saveOrder(order);
        else store._persist();
        return sendJson(req, res, 201, {
          free: false,
          orderId: order.id,
          sessionId: session.sessionId,
          checkoutUrl: session.checkoutUrl,
        });
      }

      // Stripe Webhook Receiver (HMAC-SHA256 verified)
      if (req.method === 'POST' && pathname === '/api/store/stripe/webhook') {
        const rawBody = await readRawBody(req);
        const sigHeader = req.headers?.['stripe-signature'] || '';
        const check = verifyStripeSignature(rawBody, sigHeader, stripeWebhookSecret);
        if (!check.valid) {
          return sendJson(req, res, 400, { error: `Stripe webhook rejected: ${check.reason}` });
        }
        let event;
        try {
          event = JSON.parse(rawBody.toString('utf8'));
        } catch {
          return sendJson(req, res, 400, { error: 'Invalid Stripe webhook JSON.' });
        }

        if (event.type === 'checkout.session.completed') {
          const obj = event.data?.object || {};
          const orderId = obj.client_reference_id || obj.metadata?.orderId;
          if (orderId) {
            const fulfilled = store.fulfillOrder(orderId, {
              stripeSessionId: obj.id,
              paymentIntentId: obj.payment_intent || null,
            });
            return sendJson(req, res, 200, {
              received: true,
              fulfilled: Boolean(fulfilled),
              orderId,
            });
          }
        }

        if (event.type === 'checkout.session.expired') {
          const obj = event.data?.object || {};
          const order = store.findOrderByStripeRef({
            orderId: obj.client_reference_id || obj.metadata?.orderId,
            stripeSessionId: obj.id,
          });
          if (order) {
            store.expireOrder(order.id);
            return sendJson(req, res, 200, {
              received: true,
              expired: true,
              orderId: order.id,
            });
          }
        }

        if (event.type === 'charge.refunded') {
          const obj = event.data?.object || {};
          const order = store.findOrderByStripeRef({
            orderId: obj.metadata?.orderId,
            paymentIntentId: obj.payment_intent || null,
            stripeSessionId: obj.checkout_session || null,
          });
          if (order) {
            store.revokeOrder(order.id, 'refunded');
            return sendJson(req, res, 200, {
              received: true,
              revoked: true,
              orderId: order.id,
            });
          }
        }

        return sendJson(req, res, 200, { received: true, ignored: true });
      }

      if (req.method === 'POST' && pathname === '/api/downloads/refresh') {
        const user = extractAuthUser(req, authenticator, store);
        if (!user) return sendJson(req, res, 401, { error: 'Authentication required.' });
        const body = await readJsonBody(req);
        const refreshed = store.refreshDownloadToken(user.id, body.itemId);
        return sendJson(req, res, 200, { download: refreshed });
      }

      if (req.method === 'GET' && pathname.startsWith('/api/downloads/')) {
        const rawSuffix = pathname.slice('/api/downloads/'.length);
        const isFileEndpoint = rawSuffix.endsWith('/file');
        const token = decodeURIComponent(
          isFileEndpoint ? rawSuffix.slice(0, -'/file'.length) : rawSuffix
        );
        const wantsBinary = isFileEndpoint || url.searchParams.get('download') === '1';
        const resolved = store.resolveDownloadToken(token, { incrementCount: false });
        if (!resolved) {
          return sendJson(req, res, 404, { error: 'Download link not found or expired.' });
        }

        if (wantsBinary) {
          const rawPath = resolved.downloadPath || resolved.item?.downloadPath;
          const candidateDirs = [resolvedPacksDir, resolvedUploadsDir];
          let artifactPath = null;
          for (const dir of candidateDirs) {
            const p = resolvePackArtifactPath(dir, rawPath);
            if (p && fs.existsSync(p) && fs.statSync(p).isFile()) {
              artifactPath = p;
              break;
            }
          }
          if (!artifactPath) {
            return sendJson(req, res, 404, { error: 'Download artifact file not found.' });
          }
          const stat = fs.statSync(artifactPath);
          store.resolveDownloadToken(token, { incrementCount: true });
          const safeFilename = path.basename(artifactPath).replace(/"/g, '');
          setSecurityAndCorsHeaders(req, res);
          res.writeHead(200, {
            'Content-Type': 'application/octet-stream',
            'Content-Length': stat.size,
            'Content-Disposition': `attachment; filename="${safeFilename}"`,
            'Cache-Control': 'private, no-store',
          });
          if (typeof res.on === 'function' && typeof res.write === 'function') {
            fs.createReadStream(artifactPath).pipe(res);
          } else {
            res.end(fs.readFileSync(artifactPath));
          }
          return;
        }

        return sendJson(req, res, 200, { download: resolved });
      }

      // --- COMMUNITY SHARED UNIVERSES, ANNOUNCEMENTS & TUTORIALS ---
      if (req.method === 'GET' && pathname === '/api/community/universes') {
        return sendJson(req, res, 200, { universes: store.listUniverses() });
      }

      if (req.method === 'POST' && pathname === '/api/community/universes') {
        if (!creatorLimiter(`creator:${clientIp}`)) {
          return sendJson(req, res, 429, {
            error: 'Too many creator write requests. Try shortly.',
          });
        }
        const user = extractAuthUser(req, authenticator, store);
        if (!user)
          return sendJson(req, res, 401, { error: 'Sign in to create a Shared Universe.' });
        const body = await readJsonBody(req);
        const universe = store.createUniverse(user.id, body);
        return sendJson(req, res, 201, { universe });
      }

      if (req.method === 'GET' && pathname === '/api/community/announcements') {
        return sendJson(req, res, 200, { announcements: store.listAnnouncements() });
      }

      if (req.method === 'GET' && pathname === '/api/community/tutorials') {
        return sendJson(req, res, 200, { tutorials: store.listTutorials() });
      }

      // --- DAILY CHALLENGES & REPLAY LEADERBOARDS ---
      if (req.method === 'GET' && pathname === '/api/challenges/daily') {
        const gameId = url.searchParams.get('gameId') || 'default';
        const date = url.searchParams.get('date') || undefined;
        return sendJson(req, res, 200, store.getDailyChallenge(gameId, date));
      }

      if (req.method === 'POST' && pathname === '/api/challenges/daily/submit') {
        const user = extractAuthUser(req, authenticator, store);
        if (!user) return sendJson(req, res, 401, { error: 'Authentication required.' });
        const body = await readJsonBody(req, 320 * 1024);
        return sendJson(req, res, 200, store.submitChallengeRun(user.id, body));
      }

      if (!pathname.startsWith('/api/') && handleStatic && handleStatic(req, res, url)) {
        return;
      }

      return sendJson(req, res, 404, { error: `Unknown endpoint: ${pathname}` });
    } catch (err) {
      const status = Number(err?.statusCode) || 500;
      const message = status >= 500 ? 'Internal server error.' : err?.message || 'Bad request.';
      return sendJson(req, res, status, { error: message });
    }
  };
}

export default createEcosystemRouter;
