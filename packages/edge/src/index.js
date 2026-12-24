/**
 * PixoSpritz Cloudflare Worker Entrypoint
 * Unified Edge API (D1 + R2 + Stripe + Durable Objects + Static Assets + SPA Rewrites + CSP + Cron).
 */
import {
  API_WRITE_RATE_LIMIT,
  AUTH_RATE_LIMIT,
  SECURITY_HEADERS,
  buildCorsHeaders,
  finalizeEdgeResponse,
  json,
  parseHosts,
  resolveStaticPathname,
  withStaticSecurityHeaders,
} from './http.js';
import { runAtomicBatch } from './lib/db.js';
import { checkDistributedRateLimit } from './lib/rateLimit.js';
import { getStateMachinesContract } from './lib/stateMachines.js';
import { handleAuthRoutes } from './routes/auth.js';
import { handleCatalogRoutes } from './routes/catalog.js';
import { handleCommerceRoutes } from './routes/commerce.js';
import { handleCreatorRoutes } from './routes/creator.js';
import { handlePlayerRoutes } from './routes/player.js';
import { handleZoneRoutes } from './routes/zones.js';
import { ZoneRoomDO } from './durable/ZoneRoomDO.js';

export { ZoneRoomDO };

const ROUTE_HANDLERS = [
  handleZoneRoutes,
  handleAuthRoutes,
  handleCatalogRoutes,
  handleCommerceRoutes,
  handleCreatorRoutes,
  handlePlayerRoutes,
];

/**
 * Hourly scheduled retention cleanup for expired tokens and stale lobbies in D1 (atomic batch).
 * @param {any} env
 */
export async function runScheduledCleanup(env) {
  if (!env.DB) return { pruned: false };
  const now = new Date().toISOString();
  await runAtomicBatch(env.DB, [
    env.DB.prepare('DELETE FROM revoked_tokens WHERE expires_at <= ?').bind(now),
    env.DB.prepare('DELETE FROM auth_tokens WHERE expires_at <= ? OR used_at IS NOT NULL').bind(
      now
    ),
    env.DB.prepare('DELETE FROM download_tokens WHERE expires_at <= ?').bind(now),
    env.DB.prepare("DELETE FROM edge_lobbies WHERE expires_at <= ? OR status = 'closed'").bind(now),
  ]);
  return { pruned: true, timestamp: now };
}

async function handleEdgeRequest(request, env, corsHeaders) {
  const url = new URL(request.url);
  const { pathname, searchParams } = url;
  const hosts = parseHosts(env);
  const isConsoleHost =
    Boolean(hosts.console) &&
    url.hostname.toLowerCase() === String(hosts.console).trim().toLowerCase();

  // Dedicated Console origin isolation: never expose account/creator auth APIs on the untrusted
  // cartridge player subdomain so session cookies and account endpoints remain origin-isolated.
  if (
    isConsoleHost &&
    (pathname.startsWith('/api/auth/') ||
      pathname.startsWith('/api/creator/') ||
      pathname.startsWith('/api/admin/') ||
      pathname.startsWith('/api/orders'))
  ) {
    return json(
      { error: 'Account and creator APIs are not available on the isolated Console origin.' },
      403,
      corsHeaders
    );
  }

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

  // 1. Health & Readiness Endpoint
  if (pathname === '/api/health' && request.method === 'GET') {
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

  // 3. Modular Domain Route Dispatch
  const ctx = { url, pathname, searchParams, corsHeaders };
  for (const handler of ROUTE_HANDLERS) {
    const response = await handler(request, env, ctx);
    if (response) return response;
  }

  // 4. Static Assets Fallback (Website + Studio + Console + SPA Rewrites + Route-Scoped CSP)
  if (env.ASSETS) {
    const effectivePath =
      isConsoleHost && (pathname === '/' || pathname === '/index.html')
        ? '/console/index.html'
        : pathname;
    const targetPathname = resolveStaticPathname(effectivePath);
    const assetReq =
      targetPathname !== pathname
        ? new Request(new URL(`${targetPathname}${url.search}`, url), request)
        : request;
    const assetRes = await env.ASSETS.fetch(assetReq);
    return withStaticSecurityHeaders(assetRes, isConsoleHost ? '/console/index.html' : pathname);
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
