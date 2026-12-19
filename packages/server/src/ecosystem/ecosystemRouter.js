/**
 * PixoSpritz Ecosystem REST API Router
 * Dispatches auth, cloud save, memory card, creator, store, upload, community,
 * and challenge routes.
 */
import path from 'node:path';
import { createStaticHost } from './staticHost.js';
import { handleAuthRoute } from './authRoutes.js';
import { handleCreatorRoute } from './creatorRoutes.js';
import { handlePlayerDataRoute } from './playerDataRoutes.js';
import { handleStoreRoute } from './storeRoutes.js';
import {
  DEFAULT_MAX_UPLOAD_BYTES,
  DEFAULT_PACKS_DIR,
  DEFAULT_UPLOADS_DIR,
  createRateLimiter,
  extractAuthUser,
  readJsonBody,
  sendJson,
  setSecurityAndCorsHeaders,
} from './routerHttp.js';

export { createRateLimiter };

/**
 * Creates a Node `http.createServer` request listener for the PixoSpritz Ecosystem API
 * and (optionally) the static website, docs, demos, Online Editor, and Online Console.
 * @param {{ store: any, authenticator: any, serveStatic?: boolean, siteDir?: any, [key: string]: any }} options - Options object.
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
  getRuntimeMetrics = null,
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

      if (req.method === 'GET' && (pathname === '/metrics' || pathname === '/api/metrics')) {
        const memory = process.memoryUsage();
        return sendJson(req, res, 200, {
          ok: true,
          service: 'pixospritz-ecosystem',
          uptimeSec: Math.round(process.uptime()),
          node: process.version,
          memory: {
            rssBytes: memory.rss,
            heapUsedBytes: memory.heapUsed,
            heapTotalBytes: memory.heapTotal,
            externalBytes: memory.external,
          },
          storage: store.getStorageStats?.() ?? null,
          runtime: getRuntimeMetrics?.() ?? null,
        });
      }

      if (pathname.startsWith('/api/auth/')) {
        if (
          await handleAuthRoute({ req, res, pathname, store, authenticator, authLimiter, clientIp })
        ) {
          return;
        }
      } else if (
        pathname === '/api/cards' ||
        pathname.startsWith('/api/cards/') ||
        pathname.startsWith('/api/saves/')
      ) {
        if (await handlePlayerDataRoute({ req, res, url, pathname, store, authenticator })) {
          return;
        }
      } else if (pathname.startsWith('/api/creator/') || pathname.startsWith('/api/uploads/')) {
        if (
          await handleCreatorRoute({
            req,
            res,
            url,
            pathname,
            store,
            authenticator,
            creatorLimiter,
            clientIp,
            resolvedUploadsDir,
            maxUploadBytes,
          })
        ) {
          return;
        }
      } else if (pathname.startsWith('/api/store/') || pathname.startsWith('/api/downloads/')) {
        if (
          await handleStoreRoute({
            req,
            res,
            url,
            pathname,
            store,
            authenticator,
            checkoutLimiter,
            clientIp,
            resolvedPacksDir,
            resolvedUploadsDir,
            stripeSecretKey,
            stripeWebhookSecret,
            fetchImpl,
          })
        ) {
          return;
        }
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
        if (!user) {
          return sendJson(req, res, 401, { error: 'Sign in to create a Shared Universe.' });
        }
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
