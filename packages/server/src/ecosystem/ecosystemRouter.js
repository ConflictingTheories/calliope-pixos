/**
 * PixoSpritz Ecosystem HTTP REST Router (Zero external dependencies)
 *
 * Exposes PixoSpritz Account Auth, Creator Dashboard & Free Game Gallery Listings,
 * Public Asset Storefront (free + official paid `.pxpack`s via Stripe Checkout),
 * Stripe Webhook Fulfillment (HMAC-SHA256 verified), Community Shared Universes,
 * Announcements, and Tutorials on the same port as the WebSocket server.
 */
import { createStaticHost } from './staticHost.js';
import { createStripeCheckoutSession, verifyStripeSignature } from './stripeGateway.js';

const MAX_BODY_BYTES = 1024 * 1024; // 1MB

function resolveCorsOrigin(req) {
  const configured = (process.env.PIXOS_CORS_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  if (configured.length === 0) return '*';
  const origin = req.headers?.origin || '';
  return configured.includes(origin) ? origin : configured[0];
}

function setSecurityAndCorsHeaders(req, res) {
  res.setHeader('Access-Control-Allow-Origin', resolveCorsOrigin(req));
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Stripe-Signature');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
}

function sendJson(req, res, statusCode, payload) {
  setSecurityAndCorsHeaders(req, res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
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

async function readJsonBody(req) {
  const buf = await readRawBody(req);
  if (buf.length === 0) return {};
  try {
    return JSON.parse(buf.toString('utf8'));
  } catch {
    throw new Error('Invalid JSON body.');
  }
}

function extractAuthUser(req, authenticator, store) {
  const header = req.headers?.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const authResult = authenticator.authenticate(req);
  if (!authResult.authenticated || authResult.isGuest || !authResult.userId) return null;
  return store.getUserById(authResult.userId);
}

/**
 * Simple sliding-window rate limiter keyed by client IP + route bucket.
 */
function createRateLimiter({ windowMs = 60_000, max = 30 } = {}) {
  const hits = new Map();
  return function check(key) {
    const now = Date.now();
    const list = (hits.get(key) || []).filter(ts => now - ts < windowMs);
    if (list.length >= max) {
      hits.set(key, list);
      return false;
    }
    list.push(now);
    hits.set(key, list);
    return true;
  };
}

/**
 * Creates a Node `http.createServer` request listener for the PixoSpritz Ecosystem API
 * and (optionally) the static website, docs, demos, Online Editor, and Online Console.
 * @param {{
 *   store: import('./ecosystemStore.js').EcosystemStore,
 *   authenticator: any,
 *   serveStatic?: boolean,
 *   siteDir?: string,
 *   stripeSecretKey?: string,
 *   stripeWebhookSecret?: string,
 *   fetchImpl?: typeof fetch,
 *   rateLimitMax?: number,
 * }} deps
 */
export function createEcosystemRouter({
  store,
  authenticator,
  serveStatic = true,
  siteDir = null,
  stripeSecretKey = process.env.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET || '',
  fetchImpl = globalThis.fetch,
  rateLimitMax = 60,
}) {
  const handleStatic = serveStatic ? createStaticHost({ siteDir }) : null;
  const authLimiter = createRateLimiter({ windowMs: 60_000, max: rateLimitMax });
  const checkoutLimiter = createRateLimiter({ windowMs: 60_000, max: rateLimitMax });

  return async function handleHttpRequest(req, res) {
    setSecurityAndCorsHeaders(req, res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;
    const clientIp =
      req.headers?.['x-forwarded-for']?.split(',')[0]?.trim() ||
      req.socket?.remoteAddress ||
      'local';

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
        const user = store.registerUser(body);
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
        const user = store.authenticateUser(body);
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
        const user = extractAuthUser(req, authenticator, store);
        if (!user) {
          return sendJson(req, res, 401, { error: 'Sign in to publish to the Game Gallery.' });
        }
        const body = await readJsonBody(req);
        const listing = store.createListing(user.id, body);
        return sendJson(req, res, 201, { listing });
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

      // Direct free claim or dev checkout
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

        const origin = `https://${req.headers.host || 'pixospritz.com'}`;
        const session = await createStripeCheckoutSession({
          secretKey: stripeSecretKey,
          items,
          orderId: order.id,
          customerEmail: order.email,
          successUrl: body.successUrl || `${origin}/store.html?checkout=success&order=${order.id}`,
          cancelUrl: body.cancelUrl || `${origin}/store.html?checkout=cancelled`,
          metadata: {
            userId: order.userId || 'guest',
            itemIds: items.map(i => i.id).join(','),
          },
          fetchImpl,
        });
        order.stripeSessionId = session.sessionId;
        store._persist();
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
        return sendJson(req, res, 200, { received: true, ignored: true });
      }

      if (req.method === 'GET' && pathname.startsWith('/api/downloads/')) {
        const token = decodeURIComponent(pathname.slice('/api/downloads/'.length));
        const resolved = store.resolveDownloadToken(token);
        if (!resolved) {
          return sendJson(req, res, 404, { error: 'Download link not found or expired.' });
        }
        return sendJson(req, res, 200, { download: resolved });
      }

      // --- COMMUNITY SHARED UNIVERSES, ANNOUNCEMENTS & TUTORIALS ---
      if (req.method === 'GET' && pathname === '/api/community/universes') {
        return sendJson(req, res, 200, { universes: store.listUniverses() });
      }

      if (req.method === 'POST' && pathname === '/api/community/universes') {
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

      if (!pathname.startsWith('/api/') && handleStatic && handleStatic(req, res, url)) {
        return;
      }

      return sendJson(req, res, 404, { error: `Unknown endpoint: ${pathname}` });
    } catch (err) {
      return sendJson(req, res, err?.statusCode || 400, { error: err?.message || 'Bad request.' });
    }
  };
}

export default createEcosystemRouter;
