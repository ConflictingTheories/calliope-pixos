/**
 * PixoSpritz Cloudflare Worker Entrypoint
 * Unified Edge API (D1 + R2 + Stripe + Static Assets + Scheduled Retention Cron).
 */
import { verifyJwt } from './lib/crypto.js';
import {
  completeEdgePasswordReset,
  loginEdgeUser,
  logoutEdgeUser,
  registerEdgeUser,
  requestEdgePasswordReset,
  verifyEdgeEmail,
} from './lib/auth.js';
import { getCatalogItem, listCatalogItems, publishCatalogItem } from './lib/catalog.js';
import {
  createCheckoutOrder,
  getPublicOrderStatus,
  handleStripeWebhook,
  redeemDownloadToken,
} from './lib/commerce.js';
import { getUserMemoryCard, listUserMemoryCards, putUserMemoryCard } from './lib/memoryCards.js';
import {
  createStripeConnectOnboarding,
  disbursePendingPayouts,
  getCreatorPayoutSummary,
  isAuthorizedAdmin,
} from './lib/payouts.js';
import { getStateMachinesContract } from './lib/stateMachines.js';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};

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

/**
 * Extracts and verifies a Bearer JWT against `env.JWT_SECRET` and the D1 `revoked_tokens` table.
 * @param {Request} request
 * @param {any} env
 * @returns {Promise<{ id: string, email: string, role: string, displayName: string }|null>}
 */
async function authenticateRequest(request, env) {
  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const verified = await verifyJwt(token, env.JWT_SECRET);
  if (!verified.valid || !verified.payload?.sub) return null;

  if (env.DB && verified.payload.jti) {
    const revoked = await env.DB.prepare('SELECT jti FROM revoked_tokens WHERE jti = ? LIMIT 1')
      .bind(verified.payload.jti)
      .first();
    if (revoked) return null;
  }

  return {
    id: String(verified.payload.sub),
    email: String(verified.payload.email || ''),
    role: String(verified.payload.role || 'player'),
    displayName: String(verified.payload.username || verified.payload.displayName || 'Creator'),
  };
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname, searchParams } = url;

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
      if (pathname === '/api/auth/me' && request.method === 'GET') {
        const user = await authenticateRequest(request, env);
        if (!user) return json({ error: 'Authentication required.' }, 401);
        const row = await env.DB.prepare(
          'SELECT id, email, username, display_name, role, email_verified, created_at FROM users WHERE id = ? LIMIT 1'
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
            role: row.role,
            emailVerified: Boolean(row.email_verified),
            createdAt: row.created_at,
          },
        });
      }
      if (pathname === '/api/auth/logout' && request.method === 'POST') {
        const res = await logoutEdgeUser(env, request.headers.get('authorization'));
        return json(res.body, res.status);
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
          return json(res.body, res.status);
        }
        if (pathname === '/api/auth/login') {
          const res = await loginEdgeUser(env, body);
          return json(res.body, res.status);
        }
        if (pathname === '/api/auth/forgot-password') {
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
          });
          return json({ item: created }, 201);
        } catch (err) {
          return json({ error: err?.message || 'Failed to publish catalog item.' }, 400);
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

    // 4. Commerce, Orders, Stripe Webhook & R2 Downloads
    if (pathname === '/api/orders' && request.method === 'POST') {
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
        itemIds: body.itemIds,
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

    if (pathname === '/api/stripe-webhook' && request.method === 'POST') {
      if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
      const res = await handleStripeWebhook({ request, env });
      return json(res.body, res.status);
    }

    const downloadMatch = pathname.match(/^\/api\/downloads\/([a-zA-Z0-9_-]+)$/);
    if (downloadMatch && request.method === 'GET') {
      if (!env.DB || !env.CARTRIDGES) return json({ error: 'Storage unavailable.' }, 503);
      return redeemDownloadToken({ env, token: downloadMatch[1] });
    }

    // 4b. Creator Stripe Connect Onboarding & 90% Revenue-Share Payouts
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
      return json({ error: 'Method not allowed.' }, 405);
    }

    // 6. Static Assets Fallback (Website + Studio + Console + Pre-rendered SEO pages)
    if (env.ASSETS) {
      if (pathname === '/') {
        return env.ASSETS.fetch(new Request(new URL(`/index.html${url.search}`, url), request));
      }
      if (pathname === '/docs') {
        return env.ASSETS.fetch(new Request(new URL(`/docs.html${url.search}`, url), request));
      }
      if (pathname === '/store') {
        return env.ASSETS.fetch(new Request(new URL(`/store.html${url.search}`, url), request));
      }
      if (pathname === '/games') {
        return env.ASSETS.fetch(new Request(new URL(`/games.html${url.search}`, url), request));
      }
      if (pathname === '/creator') {
        return env.ASSETS.fetch(new Request(new URL(`/creator.html${url.search}`, url), request));
      }
      return env.ASSETS.fetch(request);
    }

    return json({ error: 'Not found.' }, 404);
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(runScheduledCleanup(env));
  },
};
