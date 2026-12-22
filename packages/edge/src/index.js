/**
 * PixoSpritz Cloudflare Worker Entrypoint
 * Unified Edge API (D1 + R2 + Stripe + Static Assets + SPA Rewrites + CSP + Scheduled Retention Cron).
 */
import { verifyJwt } from './lib/crypto.js';
import {
  changeEdgePassword,
  completeEdgePasswordReset,
  deleteEdgeAccount,
  exportEdgeUserData,
  loginEdgeUser,
  logoutEdgeUser,
  refreshEdgeToken,
  registerEdgeUser,
  requestEdgePasswordReset,
  updateEdgeProfile,
  verifyEdgeEmail,
} from './lib/auth.js';
import {
  deleteCatalogItem,
  getCatalogItem,
  getCreatorAnalytics,
  getCreatorDashboard,
  listCatalogItems,
  listCatalogReleases,
  publishCatalogItem,
  publishCatalogRelease,
  updateCatalogItem,
} from './lib/catalog.js';
import {
  createCheckoutOrder,
  getPublicOrderStatus,
  handleStripeWebhook,
  listUserEntitlements,
  redeemDownloadToken,
  refreshDownloadToken,
} from './lib/commerce.js';
import {
  deleteUserMemoryCard,
  getUserMemoryCard,
  listUserMemoryCards,
  putUserMemoryCard,
} from './lib/memoryCards.js';
import {
  createStripeConnectOnboarding,
  disbursePendingPayouts,
  getCreatorPayoutSummary,
  isAuthorizedAdmin,
} from './lib/payouts.js';
import {
  createUniverse,
  deleteCloudSave,
  getCloudSave,
  getDailyChallenge,
  listCloudSaves,
  listCommunityAnnouncements,
  listCommunityTutorials,
  listUniverses,
  putCloudSave,
  submitDailyChallenge,
} from './lib/playerData.js';
import { getStateMachinesContract } from './lib/stateMachines.js';
import { checkDistributedRateLimit } from './lib/rateLimit.js';
import {
  createModerationReport,
  listItemRemixes,
  listItemReviews,
  listModerationReports,
  listUniversePortals,
  registerUniversePortal,
  upsertItemReview,
} from './lib/marketplace.js';
import { ZoneRoomDO } from './durable/ZoneRoomDO.js';

export { ZoneRoomDO };

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};

const CSP_MARKETING =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; media-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https: wss:; worker-src 'self'; frame-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self';";

const CSP_STUDIO =
  "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https: wss: http://localhost:* ws://localhost:* blob: data:; worker-src 'self' blob:; frame-src 'self' blob:; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self';";

const CSP_CONSOLE =
  "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https: wss: blob: data:; worker-src 'self' blob:; frame-src 'self' blob:; frame-ancestors *; object-src 'none'; base-uri 'self'; form-action 'self';";

const AUTH_RATE_LIMIT = 30;
const API_WRITE_RATE_LIMIT = 120;

function buildCorsHeaders(request, env) {
  const origin = request?.headers?.get?.('origin');
  if (!origin) return {};
  const allowedList = String(env?.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const allowOrigin =
    allowedList.length === 0 || allowedList.includes(origin) ? origin : allowedList[0];
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'Authorization, Content-Type, If-Match, X-Admin-Token, X-Pixos-Card-Label',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(data, status = 200, extraHeaders = {}) {
  return Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

function parseHosts(env) {
  try {
    return JSON.parse(env.HOSTS || '{}');
  } catch {
    return {};
  }
}

const SESSION_COOKIE_NAME = 'pixos_session';
const SESSION_COOKIE_MAX_AGE = 7 * 24 * 60 * 60; // 7 days

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

function extractRequestToken(request) {
  const authHeader = request.headers.get('authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice(7).trim();
    if (t) return t;
  }
  const cookies = parseCookies(request.headers.get('cookie') || '');
  return cookies[SESSION_COOKIE_NAME] || null;
}

function extractAuthHeaderOrCookie(request) {
  const authHeader = request.headers.get('authorization') || '';
  if (authHeader.startsWith('Bearer ')) return authHeader;
  const token = extractRequestToken(request);
  return token ? `Bearer ${token}` : '';
}

function buildSessionCookieHeaders(request, token) {
  const isHttps = String(request?.url || '').startsWith('https://');
  const secure = isHttps ? '; Secure' : '';
  if (!token) {
    return {
      'Set-Cookie': `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`,
    };
  }
  return {
    'Set-Cookie': `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_COOKIE_MAX_AGE}${secure}`,
  };
}

/**
 * Extracts and verifies a Bearer JWT or HttpOnly session cookie against `env.JWT_SECRET`
 * and the D1 `revoked_tokens` table.
 * @param {Request} request
 * @param {any} env
 * @returns {Promise<{ id: string, email: string, role: string, displayName: string }|null>}
 */
async function authenticateRequest(request, env) {
  const token = extractRequestToken(request);
  if (!token) return null;
  const verified = await verifyJwt(token, env.JWT_SECRET);
  const subject = verified.payload?.sub || verified.payload?.userId;
  if (!verified.valid || !subject) return null;

  if (env.DB && verified.payload.jti) {
    const revoked = await env.DB.prepare('SELECT jti FROM revoked_tokens WHERE jti = ? LIMIT 1')
      .bind(verified.payload.jti)
      .first();
    if (revoked) return null;
  }

  return {
    id: String(subject),
    email: String(verified.payload.email || ''),
    role: String(verified.payload.role || 'creator'),
    displayName: String(verified.payload.username || verified.payload.displayName || 'Creator'),
  };
}

/**
 * Applies route-scoped security & CSP headers and archive MIME types to static asset responses.
 * @param {Response} response
 * @param {string} pathname
 * @returns {Response}
 */
function withStaticSecurityHeaders(response, pathname) {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    headers.set(k, v);
  }
  if (pathname.startsWith('/editor')) {
    headers.set('X-Frame-Options', 'SAMEORIGIN');
    headers.set('Content-Security-Policy', CSP_STUDIO);
  } else if (pathname.startsWith('/console')) {
    headers.delete('X-Frame-Options');
    headers.set('Content-Security-Policy', CSP_CONSOLE);
  } else {
    headers.set('X-Frame-Options', 'SAMEORIGIN');
    headers.set('Content-Security-Policy', CSP_MARKETING);
  }
  if (/\.(?:pxz|pxpack|pxa)$/i.test(pathname)) {
    headers.set('Content-Type', 'application/octet-stream');
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * Resolves clean page routes and SPA fallbacks for Studio (`/editor/*`) and Console (`/console/*`).
 * @param {string} pathname
 * @returns {string}
 */
function resolveStaticPathname(pathname) {
  if (pathname === '/') return '/index.html';
  if (pathname === '/docs') return '/docs.html';
  if (pathname === '/store') return '/store.html';
  if (pathname === '/games') return '/games.html';
  if (pathname === '/creator') return '/creator.html';
  if (pathname === '/editor' || pathname === '/editor/') return '/editor/index.html';
  if (pathname.startsWith('/editor/') && !/\.[a-zA-Z0-9]+$/.test(pathname)) {
    return '/editor/index.html';
  }
  if (pathname === '/console' || pathname === '/console/') return '/console/index.html';
  if (pathname.startsWith('/console/') && !/\.[a-zA-Z0-9]+$/.test(pathname)) {
    return '/console/index.html';
  }
  return pathname;
}

/**
 * Hourly scheduled retention cleanup for expired tokens in D1.
 * @param {any} env
 */
export async function runScheduledCleanup(env) {
  if (!env.DB) return { pruned: false };
  const now = new Date().toISOString();
  await env.DB.prepare('DELETE FROM revoked_tokens WHERE expires_at <= ?').bind(now).run();
  await env.DB.prepare('DELETE FROM auth_tokens WHERE expires_at <= ? OR used_at IS NOT NULL')
    .bind(now)
    .run();
  await env.DB.prepare('DELETE FROM download_tokens WHERE expires_at <= ?').bind(now).run();
  return { pruned: true, timestamp: now };
}

function finalizeEdgeResponse(response, { requestId, method, pathname, startedAt, corsHeaders }) {
  const headers = new Headers(response.headers);
  headers.set('X-Request-Id', requestId);
  if (pathname.startsWith('/api/')) {
    for (const [k, v] of Object.entries(corsHeaders)) {
      if (!headers.has(k)) headers.set(k, v);
    }
    const durationMs = Math.max(0, Date.now() - startedAt);
    const logLine = JSON.stringify({
      level: response.status >= 500 ? 'error' : response.status >= 400 ? 'warn' : 'info',
      event: 'http_request',
      requestId,
      method,
      path: pathname,
      status: response.status,
      durationMs,
    });
    if (response.status >= 500) {
      console.error(logLine);
    } else if (response.status >= 400) {
      console.warn(logLine);
    } else {
      console.info(logLine);
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function handleEdgeRequest(request, env, corsHeaders) {
  const url = new URL(request.url);
  const { pathname, searchParams } = url;

  // 0. CORS Preflight & Edge Rate Limiting for /api/*
  if (pathname.startsWith('/api/') && request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: { ...SECURITY_HEADERS, ...corsHeaders },
    });
  }
  if (pathname.startsWith('/api/') && env.DISABLE_RATE_LIMIT !== '1') {
    const clientIp = request.headers.get('cf-connecting-ip') || 'edge-local';
    if (pathname.startsWith('/api/auth/') && request.method === 'POST') {
      const rl = await checkDistributedRateLimit(env, `auth:${clientIp}`, AUTH_RATE_LIMIT);
      if (!rl.allowed) {
        return json({ error: 'Too many authentication attempts. Try shortly.' }, 429, corsHeaders);
      }
    } else if (request.method !== 'GET' && request.method !== 'HEAD') {
      const rl = await checkDistributedRateLimit(env, `write:${clientIp}`, API_WRITE_RATE_LIMIT);
      if (!rl.allowed) {
        return json({ error: 'Rate limit exceeded. Try shortly.' }, 429, corsHeaders);
      }
    }
  }

  // 0b. Durable Object Multiplayer & Live Premiere Zone Rooms
  const wsZoneMatch = pathname.match(/^\/ws\/zone\/([a-zA-Z0-9_-]+)$/);
  if (wsZoneMatch) {
    if (!env.ZONE_ROOMS) return json({ error: 'Zone rooms binding unavailable.' }, 503);
    const zoneId = wsZoneMatch[1];
    const stub = env.ZONE_ROOMS.get(env.ZONE_ROOMS.idFromName(zoneId));
    const doUrl = new URL(request.url);
    doUrl.searchParams.set('zoneId', zoneId);
    return stub.fetch(new Request(doUrl, request));
  }

  const zoneStatusMatch = pathname.match(/^\/api\/zones\/([a-zA-Z0-9_-]+)\/status$/);
  if (zoneStatusMatch && request.method === 'GET') {
    if (!env.ZONE_ROOMS) return json({ error: 'Zone rooms binding unavailable.' }, 503);
    const zoneId = zoneStatusMatch[1];
    const stub = env.ZONE_ROOMS.get(env.ZONE_ROOMS.idFromName(zoneId));
    const doUrl = new URL(`https://zone-room.internal/status?zoneId=${encodeURIComponent(zoneId)}`);
    return stub.fetch(new Request(doUrl, { method: 'GET' }));
  }

  // 1. Health & Readiness Endpoint
  if (pathname === '/api/health' && request.method === 'GET') {
    const hosts = parseHosts(env);
    const ok = Boolean(env.DB && env.CARTRIDGES && env.MEMORY_CARDS && env.JWT_SECRET);
    return json(
      {
        ok,
        runtime: 'cloudflare-worker',
        database: Boolean(env.DB),
        r2_cartridges: Boolean(env.CARTRIDGES),
        r2_memory_cards: Boolean(env.MEMORY_CARDS),
        durable_objects: Boolean(env.ZONE_ROOMS),
        rate_limiter: Boolean(env.RATE_LIMITER),
        assets: Boolean(env.ASSETS),
        auth: Boolean(env.JWT_SECRET),
        payment: Boolean(env.STRIPE_SECRET_KEY),
        webhook: Boolean(env.STRIPE_WEBHOOK_SECRET),
        admin: Boolean(env.ADMIN_TOKEN),
        hosts: Object.values(hosts).filter(Boolean),
      },
      ok ? 200 : 503
    );
  }

  // 2. State Machine Contract
  if (pathname === '/api/state-machines' && request.method === 'GET') {
    return json(getStateMachinesContract());
  }

  // 2b. D1 Auth & Account Lifecycle
  if (pathname.startsWith('/api/auth/')) {
    if (!env.DB || !env.JWT_SECRET) return json({ error: 'Auth service unavailable.' }, 503);
    const oauthMatch = pathname.match(/^\/api\/auth\/login\/(discord|github|google|itch)$/);
    if (oauthMatch && request.method === 'GET') {
      const provider = oauthMatch[1];
      const upper = provider.toUpperCase();
      const clientId = env[`OAUTH_${upper}_CLIENT_ID`];
      const authorizeBase = env[`OAUTH_${upper}_AUTH_URL`];
      if (!clientId || !authorizeBase) {
        return json(
          { error: `OAuth provider "${provider}" is not configured on this Edge deployment.` },
          501
        );
      }
      const redirectUri = `${url.origin}/api/auth/callback?provider=${provider}`;
      const target = new URL(authorizeBase);
      target.searchParams.set('client_id', clientId);
      target.searchParams.set('redirect_uri', redirectUri);
      target.searchParams.set('response_type', 'code');
      return Response.redirect(target.toString(), 302);
    }
    if (pathname === '/api/auth/callback' && request.method === 'GET') {
      const provider = searchParams.get('provider') || '';
      const code = searchParams.get('code') || '';
      if (!provider || !code) {
        return json({ error: 'Missing OAuth provider or authorization code.' }, 400);
      }
      return json(
        {
          error: `OAuth callback exchange for "${provider}" requires configured provider secrets.`,
        },
        501
      );
    }
    if (pathname === '/api/auth/me' && request.method === 'GET') {
      const user = await authenticateRequest(request, env);
      if (!user) return json({ error: 'Authentication required.' }, 401);
      const row = await env.DB.prepare(
        'SELECT id, email, username, display_name, studio_name, bio, role, email_verified, created_at FROM users WHERE id = ? LIMIT 1'
      )
        .bind(user.id)
        .first();
      if (!row) return json({ error: 'User not found.' }, 404);
      return json({
        user: {
          id: row.id,
          email: row.email,
          username: row.username,
          displayName: row.display_name,
          studioName: row.studio_name || '',
          bio: row.bio || '',
          role: row.role,
          emailVerified: Boolean(row.email_verified),
          createdAt: row.created_at,
        },
      });
    }
    if (pathname === '/api/auth/me' && request.method === 'DELETE') {
      const user = await authenticateRequest(request, env);
      if (!user) return json({ error: 'Authentication required.' }, 401);
      const res = await deleteEdgeAccount(env, user.id, extractAuthHeaderOrCookie(request));
      return json(res.body, res.status, buildSessionCookieHeaders(request, null));
    }
    if (pathname === '/api/auth/export' && request.method === 'GET') {
      const user = await authenticateRequest(request, env);
      if (!user) return json({ error: 'Authentication required.' }, 401);
      const res = await exportEdgeUserData(env, user.id);
      return json(res.body, res.status);
    }
    if (pathname === '/api/auth/refresh' && request.method === 'POST') {
      const res = await refreshEdgeToken(env, extractAuthHeaderOrCookie(request));
      const cookieHdr = res.body?.token ? buildSessionCookieHeaders(request, res.body.token) : {};
      return json(res.body, res.status, cookieHdr);
    }
    if (pathname === '/api/auth/logout' && request.method === 'POST') {
      const res = await logoutEdgeUser(env, extractAuthHeaderOrCookie(request));
      return json(res.body, res.status, buildSessionCookieHeaders(request, null));
    }
    if (request.method === 'POST') {
      let body = {};
      try {
        body = await request.json();
      } catch {
        return json({ error: 'Invalid JSON body.' }, 400);
      }
      if (pathname === '/api/auth/register') {
        const res = await registerEdgeUser(env, body);
        const cookieHdr = res.body?.token ? buildSessionCookieHeaders(request, res.body.token) : {};
        return json(res.body, res.status, cookieHdr);
      }
      if (pathname === '/api/auth/login') {
        const res = await loginEdgeUser(env, body);
        const cookieHdr = res.body?.token ? buildSessionCookieHeaders(request, res.body.token) : {};
        return json(res.body, res.status, cookieHdr);
      }
      if (pathname === '/api/auth/change-password') {
        const user = await authenticateRequest(request, env);
        if (!user) return json({ error: 'Authentication required.' }, 401);
        const res = await changeEdgePassword(
          env,
          user.id,
          body,
          extractAuthHeaderOrCookie(request)
        );
        const cookieHdr = res.body?.token ? buildSessionCookieHeaders(request, res.body.token) : {};
        return json(res.body, res.status, cookieHdr);
      }
      if (
        pathname === '/api/auth/forgot-password' ||
        pathname === '/api/auth/request-password-reset'
      ) {
        const res = await requestEdgePasswordReset(env, body);
        return json(res.body, res.status);
      }
      if (pathname === '/api/auth/reset-password') {
        const res = await completeEdgePasswordReset(env, body);
        return json(res.body, res.status);
      }
      if (pathname === '/api/auth/verify-email') {
        const res = await verifyEdgeEmail(env, body);
        return json(res.body, res.status);
      }
    }
    return json({ error: 'Auth route not found.' }, 404);
  }

  // 3. D1 + R2 Catalog Endpoints
  if (pathname === '/api/catalog' || pathname === '/api/store/catalog') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    if (request.method === 'GET') {
      const items = await listCatalogItems(env.DB, searchParams);
      return json({ items, count: items.length });
    }
    if (request.method === 'POST') {
      const user = await authenticateRequest(request, env);
      if (!user) return json({ error: 'Authentication required.' }, 401);
      if (!env.CARTRIDGES) return json({ error: 'R2 cartridge storage unavailable.' }, 503);
      try {
        const contentType = request.headers.get('content-type') || '';
        let payload = {};
        let binary = null;
        if (contentType.includes('multipart/form-data')) {
          const form = await request.formData();
          payload = JSON.parse(String(form.get('metadata') || '{}'));
          const file = form.get('archive');
          if (file && typeof file.arrayBuffer === 'function') {
            binary = new Uint8Array(await file.arrayBuffer());
          }
        } else {
          payload = await request.json();
        }
        const created = await publishCatalogItem({
          db: env.DB,
          cartridgesBucket: env.CARTRIDGES,
          creator: user,
          payload,
          binary,
          requireVerifiedEmail: env.REQUIRE_VERIFIED_EMAIL === '1',
        });
        return json({ item: created, listing: created }, 201);
      } catch (err) {
        return json(
          {
            error: err?.message || 'Failed to publish catalog item.',
            ...(err?.code ? { code: err.code } : {}),
          },
          err?.status || 400,
          corsHeaders
        );
      }
    }
    return json({ error: 'Method not allowed.' }, 405);
  }

  const catalogMatch = pathname.match(/^\/api\/catalog\/([a-zA-Z0-9_-]+)$/);
  if (catalogMatch && request.method === 'GET') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const item = await getCatalogItem(env.DB, catalogMatch[1]);
    return item ? json({ item }) : json({ error: 'Catalog item not found.' }, 404);
  }

  const catalogReviewsMatch = pathname.match(/^\/api\/catalog\/([a-zA-Z0-9_-]+)\/reviews$/);
  if (catalogReviewsMatch) {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    if (request.method === 'GET') {
      const reviews = await listItemReviews(env.DB, catalogReviewsMatch[1]);
      return json({ reviews });
    }
    if (request.method === 'POST') {
      const user = await authenticateRequest(request, env);
      if (!user) return json({ error: 'Authentication required.' }, 401);
      let body = {};
      try {
        body = await request.json();
      } catch {
        return json({ error: 'Invalid JSON body.' }, 400);
      }
      const res = await upsertItemReview(env.DB, user, catalogReviewsMatch[1], body);
      return json(res.body, res.status);
    }
    return json({ error: 'Method not allowed.' }, 405);
  }

  const catalogRemixesMatch = pathname.match(/^\/api\/catalog\/([a-zA-Z0-9_-]+)\/remixes$/);
  if (catalogRemixesMatch && request.method === 'GET') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const remixes = await listItemRemixes(env.DB, catalogRemixesMatch[1]);
    return json({ remixes });
  }

  const catalogReleasesMatch = pathname.match(/^\/api\/catalog\/([a-zA-Z0-9_-]+)\/releases$/);
  if (catalogReleasesMatch && request.method === 'GET') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const releases = await listCatalogReleases(env.DB, catalogReleasesMatch[1]);
    return releases ? json({ releases }) : json({ error: 'Catalog item not found.' }, 404);
  }

  // 3b. Permanent User Library / Entitlements
  if (
    (pathname === '/api/library' || pathname === '/api/entitlements') &&
    request.method === 'GET'
  ) {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const entitlements = await listUserEntitlements(env.DB, user.id);
    return json({ entitlements, count: entitlements.length });
  }

  // 4. Commerce, Orders, Stripe Webhook & R2 Downloads
  if (
    (pathname === '/api/orders' ||
      pathname === '/api/store/checkout' ||
      pathname === '/api/store/stripe/create-checkout-session') &&
    request.method === 'POST'
  ) {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    let body = {};
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Invalid JSON body.' }, 400);
    }
    const res = await createCheckoutOrder({
      env,
      user,
      itemIds: body.itemIds || (body.itemId ? [body.itemId] : []),
      customAmounts:
        body.customAmounts && typeof body.customAmounts === 'object' ? body.customAmounts : {},
      successUrl: body.successUrl || `${url.origin}/store.html?checkout=success`,
      cancelUrl: body.cancelUrl || `${url.origin}/store.html?checkout=cancelled`,
    });
    return json(res.body, res.status);
  }

  const orderStatusMatch = pathname.match(/^\/api\/orders\/([a-zA-Z0-9_-]+)\/status$/);
  if (orderStatusMatch && request.method === 'GET') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const status = await getPublicOrderStatus(env.DB, orderStatusMatch[1]);
    return status ? json(status) : json({ error: 'Order not found.' }, 404);
  }

  if (
    (pathname === '/api/stripe-webhook' || pathname === '/api/store/stripe/webhook') &&
    request.method === 'POST'
  ) {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const res = await handleStripeWebhook({ request, env });
    return json(res.body, res.status);
  }

  if (pathname === '/api/downloads/refresh' && request.method === 'POST') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    let body = {};
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Invalid JSON body.' }, 400);
    }
    const res = await refreshDownloadToken({
      env,
      user,
      itemId: body.itemId,
      version: body.version || null,
    });
    return json(res.body, res.status);
  }

  const downloadMatch = pathname.match(/^\/api\/downloads\/([a-zA-Z0-9_-]+)$/);
  if (downloadMatch && request.method === 'GET') {
    if (!env.DB || !env.CARTRIDGES) return json({ error: 'Storage unavailable.' }, 503);
    return redeemDownloadToken({ env, token: downloadMatch[1] });
  }

  // 4b. Creator Portal, Listings, Releases, Analytics, Uploads & Stripe Connect Payouts
  if (pathname === '/api/creator/dashboard' && request.method === 'GET') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const dashboard = await getCreatorDashboard(env.DB, user);
    return json(dashboard);
  }

  if (pathname === '/api/creator/analytics' && request.method === 'GET') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const analytics = await getCreatorAnalytics(env.DB, user);
    return json(analytics);
  }

  if (pathname === '/api/creator/profile' && request.method === 'PUT') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    let body = {};
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Invalid JSON body.' }, 400);
    }
    const res = await updateEdgeProfile(env, user.id, body);
    return json(res.body, res.status);
  }

  if (pathname === '/api/creator/listings' && request.method === 'POST') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    let body = {};
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Invalid JSON body.' }, 400);
    }
    try {
      const tags = Array.isArray(body.tags)
        ? body.tags
        : typeof body.tags === 'string'
          ? body.tags
              .split(',')
              .map(s => s.trim())
              .filter(Boolean)
          : [];
      const listing = await publishCatalogItem({
        db: env.DB,
        cartridgesBucket: env.CARTRIDGES,
        creator: user,
        payload: { ...body, tags },
        requireVerifiedEmail: env.REQUIRE_VERIFIED_EMAIL === '1',
      });
      return json({ listing, item: listing }, 201);
    } catch (err) {
      return json(
        {
          error: err?.message || 'Failed to publish listing.',
          ...(err?.code ? { code: err.code } : {}),
        },
        err?.status || 400,
        corsHeaders
      );
    }
  }

  const creatorReleaseMatch = pathname.match(
    /^\/api\/creator\/listings\/([a-zA-Z0-9_-]+)\/releases$/
  );
  if (creatorReleaseMatch && request.method === 'POST') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    try {
      const contentType = request.headers.get('content-type') || '';
      let payload = {};
      let binary = null;
      if (contentType.includes('multipart/form-data')) {
        const form = await request.formData();
        payload = JSON.parse(String(form.get('metadata') || '{}'));
        const file = form.get('archive');
        if (file && typeof file.arrayBuffer === 'function') {
          binary = new Uint8Array(await file.arrayBuffer());
        }
      } else {
        payload = await request.json();
      }
      const res = await publishCatalogRelease({
        db: env.DB,
        cartridgesBucket: env.CARTRIDGES,
        creator: user,
        itemId: creatorReleaseMatch[1],
        payload,
        binary,
      });
      return json(res.body, res.status);
    } catch (err) {
      return json({ error: err?.message || 'Failed to publish release.' }, 400, corsHeaders);
    }
  }

  const creatorListingMatch = pathname.match(/^\/api\/creator\/listings\/([a-zA-Z0-9_-]+)$/);
  if (creatorListingMatch) {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    if (request.method === 'PUT') {
      let body = {};
      try {
        body = await request.json();
      } catch {
        return json({ error: 'Invalid JSON body.' }, 400);
      }
      const res = await updateCatalogItem({
        db: env.DB,
        creatorId: user.id,
        id: creatorListingMatch[1],
        patch: body,
      });
      return json(res.body, res.status);
    }
    if (request.method === 'DELETE') {
      const res = await deleteCatalogItem({
        db: env.DB,
        cartridgesBucket: env.CARTRIDGES,
        creatorId: user.id,
        id: creatorListingMatch[1],
      });
      return json(res.body, res.status);
    }
    return json({ error: 'Method not allowed.' }, 405);
  }

  if (pathname === '/api/creator/upload' && request.method === 'POST') {
    if (!env.DB || !env.CARTRIDGES) return json({ error: 'Storage unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    try {
      const slug = String(searchParams.get('slug') || 'untitled-spritz')
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64);
      const title = searchParams.get('title') || slug.replace(/-/g, ' ');
      const binary = new Uint8Array(await request.arrayBuffer());
      const listing = await publishCatalogItem({
        db: env.DB,
        cartridgesBucket: env.CARTRIDGES,
        creator: user,
        payload: { slug, title, type: 'game' },
        binary,
        requireVerifiedEmail: env.REQUIRE_VERIFIED_EMAIL === '1',
      });
      return json({ listing, item: listing }, 201);
    } catch (err) {
      return json({ error: err?.message || 'Upload failed.' }, 400);
    }
  }

  if (pathname === '/api/creator/payouts' && request.method === 'GET') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const summary = await getCreatorPayoutSummary(env.DB, user.id);
    return json(summary);
  }

  if (pathname === '/api/creator/stripe-connect' && request.method === 'POST') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    let body = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }
    const res = await createStripeConnectOnboarding({
      env,
      user,
      returnUrl: body.returnUrl || `${url.origin}/creator.html?connect=complete`,
      refreshUrl: body.refreshUrl || `${url.origin}/creator.html?connect=refresh`,
    });
    return json(res.body, res.status);
  }

  if (pathname === '/api/admin/payouts/disburse' && request.method === 'POST') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    if (!isAuthorizedAdmin(request, env))
      return json({ error: 'Admin authorization required.' }, 403);
    const res = await disbursePendingPayouts({ env });
    return json(res.body, res.status);
  }

  // 5. R2 + D1 .pxa Memory Card Cloud Locker (with ETag concurrency)
  if (pathname === '/api/cards' && request.method === 'GET') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const cards = await listUserMemoryCards(env.DB, user.id);
    return json({ cards });
  }

  const cardMatch = pathname.match(/^\/api\/cards\/([a-zA-Z0-9_-]+)$/);
  if (cardMatch) {
    if (!env.DB || !env.MEMORY_CARDS) return json({ error: 'Storage unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    if (request.method === 'GET') {
      return getUserMemoryCard({
        db: env.DB,
        bucket: env.MEMORY_CARDS,
        userId: user.id,
        cardId: cardMatch[1],
      });
    }
    if (request.method === 'PUT') {
      const bytes = new Uint8Array(await request.arrayBuffer());
      const res = await putUserMemoryCard({
        db: env.DB,
        bucket: env.MEMORY_CARDS,
        userId: user.id,
        cardId: cardMatch[1],
        label: request.headers.get('x-pixos-card-label') || 'Memory Card',
        bytes,
        ifMatch: request.headers.get('if-match'),
      });
      return json(res.body, res.status, res.headers || {});
    }
    if (request.method === 'DELETE') {
      const res = await deleteUserMemoryCard({
        db: env.DB,
        bucket: env.MEMORY_CARDS,
        userId: user.id,
        cardId: cardMatch[1],
      });
      return json(res.body, res.status);
    }
    return json({ error: 'Method not allowed.' }, 405);
  }

  // 5b. D1 Cloud Saves (conflict-safe ETag concurrency)
  const saveSlotMatch = pathname.match(/^\/api\/saves\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+)$/);
  if (saveSlotMatch) {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const [, gameId, slotId] = saveSlotMatch;
    if (request.method === 'GET') {
      const res = await getCloudSave(env.DB, user.id, gameId, slotId);
      return json(res.body, res.status, res.headers || {});
    }
    if (request.method === 'PUT') {
      let payload = {};
      try {
        payload = await request.json();
      } catch {
        return json({ error: 'Invalid JSON body.' }, 400);
      }
      const res = await putCloudSave({
        db: env.DB,
        userId: user.id,
        gameId,
        slotId,
        payload,
        ifMatch: request.headers.get('if-match'),
      });
      return json(res.body, res.status, res.headers || {});
    }
    if (request.method === 'DELETE') {
      const res = await deleteCloudSave(env.DB, user.id, gameId, slotId);
      return json(res.body, res.status);
    }
    return json({ error: 'Method not allowed.' }, 405);
  }

  const saveListMatch = pathname.match(/^\/api\/saves\/([a-zA-Z0-9_-]+)$/);
  if (saveListMatch && request.method === 'GET') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const res = await listCloudSaves(env.DB, user.id, saveListMatch[1]);
    return json(res.body, res.status);
  }

  // 5c. Shared Universes, Community Feeds & Daily Challenges
  if (pathname === '/api/community/universes') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    if (request.method === 'GET') {
      const universes = await listUniverses(env.DB);
      return json({ universes });
    }
    if (request.method === 'POST') {
      const user = await authenticateRequest(request, env);
      if (!user) return json({ error: 'Authentication required.' }, 401);
      let body = {};
      try {
        body = await request.json();
      } catch {
        return json({ error: 'Invalid JSON body.' }, 400);
      }
      const res = await createUniverse(env.DB, user, body);
      return json(res.body, res.status);
    }
    return json({ error: 'Method not allowed.' }, 405);
  }

  const universePortalsMatch = pathname.match(
    /^\/api\/community\/universes\/([a-zA-Z0-9_-]+)\/portals$/
  );
  if (universePortalsMatch) {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    if (request.method === 'GET') {
      const res = await listUniversePortals(env.DB, universePortalsMatch[1]);
      return json(res.body, res.status);
    }
    if (request.method === 'POST') {
      const user = await authenticateRequest(request, env);
      if (!user) return json({ error: 'Authentication required.' }, 401);
      let body = {};
      try {
        body = await request.json();
      } catch {
        return json({ error: 'Invalid JSON body.' }, 400);
      }
      const res = await registerUniversePortal(env.DB, user, universePortalsMatch[1], body);
      return json(res.body, res.status);
    }
    return json({ error: 'Method not allowed.' }, 405);
  }

  if (pathname === '/api/moderation/reports' && request.method === 'POST') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    let body = {};
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Invalid JSON body.' }, 400);
    }
    const res = await createModerationReport(env.DB, user, body);
    return json(res.body, res.status);
  }

  if (pathname === '/api/admin/moderation/reports' && request.method === 'GET') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    if (!isAuthorizedAdmin(request, env)) {
      return json({ error: 'Admin authorization required.' }, 403);
    }
    const status = searchParams.get('status') || 'open';
    const reports = await listModerationReports(env.DB, status);
    return json({ reports });
  }

  if (pathname === '/api/community/announcements' && request.method === 'GET') {
    return json({ announcements: listCommunityAnnouncements() });
  }

  if (pathname === '/api/community/tutorials' && request.method === 'GET') {
    return json({ tutorials: listCommunityTutorials() });
  }

  if (pathname === '/api/challenges/daily' && request.method === 'GET') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const challenge = await getDailyChallenge(env.DB);
    return json(challenge);
  }

  if (pathname === '/api/challenges/daily/submit' && request.method === 'POST') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    let body = {};
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Invalid JSON body.' }, 400);
    }
    const res = await submitDailyChallenge(env.DB, user, body);
    return json(res.body, res.status);
  }

  // 6. Static Assets Fallback (Website + Studio + Console + SPA Rewrites + Route-Scoped CSP)
  if (env.ASSETS) {
    const targetPathname = resolveStaticPathname(pathname);
    const assetReq =
      targetPathname !== pathname
        ? new Request(new URL(`${targetPathname}${url.search}`, url), request)
        : request;
    const assetRes = await env.ASSETS.fetch(assetReq);
    return withStaticSecurityHeaders(assetRes, pathname);
  }

  return json({ error: 'Not found.' }, 404);
}

export default {
  async fetch(request, env) {
    const startedAt = Date.now();
    const requestId =
      request.headers.get('x-request-id') ||
      (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `req-${startedAt}`);
    const corsHeaders = buildCorsHeaders(request, env);
    const pathname = new URL(request.url).pathname;
    try {
      const response = await handleEdgeRequest(request, env, corsHeaders);
      return finalizeEdgeResponse(response, {
        requestId,
        method: request.method,
        pathname,
        startedAt,
        corsHeaders,
      });
    } catch (err) {
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'unhandled_exception',
          requestId,
          method: request.method,
          path: pathname,
          message: err?.message || String(err),
        })
      );
      return finalizeEdgeResponse(json({ error: 'Internal server error.', requestId }, 500), {
        requestId,
        method: request.method,
        pathname,
        startedAt,
        corsHeaders,
      });
    }
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(runScheduledCleanup(env));
  },
};
