/**
 * D1 + R2 + Stripe Commerce service for PixoSpritz.
 * Enforces server-side D1 pricing + PWYW minimum floors, idempotent Stripe webhook processing
 * via `stripe_events`, permanent `user_entitlements`, 90/10 creator revenue split ledger,
 * and capped R2 download tokens (with optional historical release targeting).
 */
import { verifyStripeWebhook } from './crypto.js';
import { runAtomicBatch } from './db.js';
import {
  canTransition,
  ORDER_STATUS_LABELS,
  ORDER_TERMINAL,
  ORDER_TRANSITIONS,
} from './stateMachines.js';

const PLATFORM_FEE_RATE = 0.1; // Creators keep 90% of hub sales
const DOWNLOAD_TOKEN_TTL_MS = 72 * 60 * 60 * 1000; // 72 hours

/**
 * Grants permanent active entitlements in D1 for all items in a fulfilled order or claim.
 */
export async function grantEntitlements(db, { userId, orderId = null, items }) {
  if (!userId || !Array.isArray(items) || items.length === 0) return [];
  const now = new Date().toISOString();
  const granted = [];
  for (const item of items) {
    if (!item?.id) continue;
    const entId = `ent_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const source =
      item.pricingMode === 'pwyw'
        ? 'pwyw'
        : Number(item.priceCents) > 0
          ? 'purchase'
          : 'free_claim';
    const paidCents = Math.max(0, Number(item.priceCents) || 0);
    await db
      .prepare(
        `INSERT INTO user_entitlements (
          id, user_id, item_id, order_id, source, paid_cents, currency, status, granted_at, revoked_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, NULL)
        ON CONFLICT(user_id, item_id) DO UPDATE SET
          order_id = COALESCE(excluded.order_id, user_entitlements.order_id),
          source = excluded.source,
          paid_cents = MAX(user_entitlements.paid_cents, excluded.paid_cents),
          status = 'active',
          revoked_at = NULL`
      )
      .bind(entId, userId, item.id, orderId, source, paidCents, item.currency || 'usd', now)
      .run();
    granted.push({ itemId: item.id, source, paidCents, grantedAt: now });
  }
  return granted;
}

/**
 * Lists a user's permanent active entitlements joined with catalog metadata.
 * @param {any} db
 * @param {string} userId
 */
export async function listUserEntitlements(db, userId) {
  const res = await db
    .prepare(
      `SELECT e.id, e.item_id, e.order_id, e.source, e.paid_cents, e.currency, e.granted_at,
              c.slug, c.item_type, c.title, c.category, c.creator_name, c.format, c.version, c.thumbnail_url
       FROM user_entitlements e
       INNER JOIN catalog_items c ON c.id = e.item_id
       WHERE e.user_id = ? AND e.status = 'active'
       ORDER BY e.granted_at DESC LIMIT 200`
    )
    .bind(userId)
    .all();
  return (res?.results || []).map(r => ({
    id: r.id,
    itemId: r.item_id,
    slug: r.slug,
    type: r.item_type,
    title: r.title,
    category: r.category,
    creatorName: r.creator_name,
    format: r.format,
    version: r.version || '1.0.0',
    thumbnailUrl: r.thumbnail_url || null,
    orderId: r.order_id || null,
    source: r.source,
    paidCents: Number(r.paid_cents) || 0,
    currency: r.currency || 'usd',
    grantedAt: r.granted_at,
  }));
}

/**
 * Creates a server-priced order in D1 and optionally initiates a Stripe Checkout session.
 * Enforces fixed server prices and PWYW minimum floors.
 * @param {{ env: any, user?: { id: string, email: string }|null, itemIds: string[], customAmounts?: Record<string, number>, successUrl: string, cancelUrl: string, fetchImpl?: typeof fetch }} opts
 */
export async function createCheckoutOrder({
  env,
  user = null,
  itemIds,
  customAmounts = {},
  successUrl,
  cancelUrl,
  fetchImpl = globalThis.fetch,
}) {
  if (!Array.isArray(itemIds) || itemIds.length === 0 || itemIds.length > 20) {
    return { status: 400, body: { error: 'Provide between 1 and 20 catalog item IDs.' } };
  }

  const resolvedItems = [];
  let totalCents = 0;
  for (const id of itemIds) {
    const row = await env.DB.prepare(
      "SELECT id, title, price_cents, pricing_mode, suggested_price_cents, min_price_cents, currency, creator_id, r2_key, format FROM catalog_items WHERE id = ? AND status = 'published' LIMIT 1"
    )
      .bind(String(id))
      .first();
    if (!row) {
      return { status: 404, body: { error: `Catalog item not found or unpublished: ${id}` } };
    }
    const pricingMode = row.pricing_mode || (Number(row.price_cents) > 0 ? 'fixed' : 'free');
    let priceCents = Math.max(0, Number(row.price_cents) || 0);
    if (pricingMode === 'pwyw') {
      const minFloor = Math.max(0, Number(row.min_price_cents) || 0);
      const suggested = Math.max(minFloor, Number(row.suggested_price_cents) || priceCents);
      const rawCustom = customAmounts?.[row.id];
      if (rawCustom !== undefined && rawCustom !== null && rawCustom !== '') {
        const parsed = Math.round(Number(rawCustom));
        if (!Number.isFinite(parsed) || parsed < minFloor || parsed > 100_000) {
          return {
            status: 400,
            body: {
              error: `Pay-what-you-want amount for ${row.title} must be at least ${minFloor} cents.`,
              minPriceCents: minFloor,
            },
          };
        }
        priceCents = parsed;
      } else {
        priceCents = suggested;
      }
    } else if (pricingMode === 'free') {
      priceCents = 0;
    }
    totalCents += priceCents;
    resolvedItems.push({
      id: row.id,
      title: row.title,
      priceCents,
      pricingMode,
      currency: row.currency || 'usd',
      creatorId: row.creator_id,
      r2Key: row.r2_key || '',
      format: row.format || '.pxz',
    });
  }

  const platformFeeCents = Math.round(totalCents * PLATFORM_FEE_RATE);
  const creatorNetCents = totalCents - platformFeeCents;
  const orderId = `ord_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const now = new Date().toISOString();

  // Free orders fulfill immediately, grant permanent entitlements, and issue download tokens without hitting Stripe
  if (totalCents === 0) {
    await env.DB.prepare(
      `INSERT INTO orders (
        id, user_id, customer_email, status, total_cents, platform_fee_cents,
        creator_net_cents, currency, items_json, created_at, updated_at
      ) VALUES (?, ?, ?, 'fulfilled', 0, 0, 0, 'usd', ?, ?, ?)`
    )
      .bind(orderId, user?.id || null, user?.email || '', JSON.stringify(resolvedItems), now, now)
      .run();

    const entitlements = await grantEntitlements(env.DB, {
      userId: user?.id || null,
      orderId,
      items: resolvedItems,
    });
    const downloadTokens = await issueDownloadTokens(env.DB, orderId, resolvedItems);
    return {
      status: 201,
      body: { orderId, status: 'fulfilled', totalCents: 0, entitlements, downloadTokens },
    };
  }

  if (totalCents > 0 && !user?.id) {
    return {
      status: 401,
      body: {
        error: 'Sign in to purchase paid items so your entitlements are linked to your account.',
      },
    };
  }

  if (!env.STRIPE_SECRET_KEY) {
    return {
      status: 503,
      body: { error: 'Stripe payments are not configured on this deployment.' },
    };
  }

  const form = new URLSearchParams();
  form.set('mode', 'payment');
  form.set('success_url', successUrl);
  form.set('cancel_url', cancelUrl);
  form.set('client_reference_id', orderId);
  form.set('metadata[order_id]', orderId);
  if (user?.email) form.set('customer_email', user.email);

  resolvedItems.forEach((item, idx) => {
    form.set(`line_items[${idx}][quantity]`, '1');
    form.set(`line_items[${idx}][price_data][currency]`, item.currency);
    form.set(`line_items[${idx}][price_data][unit_amount]`, String(item.priceCents));
    form.set(`line_items[${idx}][price_data][product_data][name]`, item.title);
  });

  const stripeRes = await fetchImpl('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Idempotency-Key': orderId,
    },
    body: form.toString(),
  });
  const session = await stripeRes.json();
  if (!stripeRes.ok || !session?.id) {
    return {
      status: 502,
      body: { error: session?.error?.message || 'Failed to create Stripe Checkout session.' },
    };
  }

  await env.DB.prepare(
    `INSERT INTO orders (
      id, user_id, customer_email, status, total_cents, platform_fee_cents,
      creator_net_cents, currency, stripe_session_id, items_json, created_at, updated_at
    ) VALUES (?, ?, ?, 'pending', ?, ?, ?, 'usd', ?, ?, ?, ?)`
  )
    .bind(
      orderId,
      user?.id || null,
      user?.email || '',
      totalCents,
      platformFeeCents,
      creatorNetCents,
      session.id,
      JSON.stringify(resolvedItems),
      now,
      now
    )
    .run();

  return {
    status: 201,
    body: {
      orderId,
      status: 'pending',
      totalCents,
      checkoutUrl: session.url,
      stripeSessionId: session.id,
    },
  };
}

/**
 * Issues expiring, capped download tokens in D1 for all R2-backed items in a fulfilled order.
 * @param {any} db
 * @param {string} orderId
 * @param {Array<{ id: string, r2Key?: string }>} items
 */
async function issueDownloadTokens(db, orderId, items) {
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + DOWNLOAD_TOKEN_TTL_MS).toISOString();
  const tokens = [];
  for (const item of items) {
    if (!item.r2Key) continue;
    const token = `dl_${crypto.randomUUID().replace(/-/g, '')}`;
    await db
      .prepare(
        `INSERT INTO download_tokens (token, order_id, item_id, r2_key, max_downloads, download_count, expires_at, created_at)
         VALUES (?, ?, ?, ?, 5, 0, ?, ?)`
      )
      .bind(token, orderId, item.id, item.r2Key, expiresAt, now)
      .run();
    tokens.push({ itemId: item.id, token, expiresAt });
  }
  return tokens;
}

/**
 * Processes Stripe webhooks with signature verification, replay protection, and D1 idempotency.
 * @param {{ request: Request, env: any }} ctx
 */
export async function handleStripeWebhook({ request, env }) {
  const rawBody = await request.text();
  const sigHeader = request.headers.get('stripe-signature');
  const check = await verifyStripeWebhook(rawBody, sigHeader, env.STRIPE_WEBHOOK_SECRET);
  if (!check.valid) {
    return { status: 400, body: { error: check.reason || 'Invalid webhook signature.' } };
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return { status: 400, body: { error: 'Malformed JSON payload.' } };
  }

  if (!event?.id || !event?.type) {
    return { status: 400, body: { error: 'Missing Stripe event id or type.' } };
  }

  // Idempotency guard via `stripe_events`
  const seen = await env.DB.prepare('SELECT id FROM stripe_events WHERE id = ? LIMIT 1')
    .bind(event.id)
    .first();
  if (seen) {
    return { status: 200, body: { ok: true, duplicate: true } };
  }

  const now = new Date().toISOString();

  if (event.type === 'checkout.session.completed') {
    const session = event.data?.object || {};
    if (
      session.payment_status !== undefined &&
      session.payment_status !== 'paid' &&
      session.payment_status !== 'no_payment_required'
    ) {
      return {
        status: 200,
        body: { ok: true, ignored: true, reason: `payment_status=${session.payment_status}` },
      };
    }
    const orderId = session.metadata?.order_id || session.client_reference_id;
    if (orderId) {
      const order = await env.DB.prepare('SELECT * FROM orders WHERE id = ? LIMIT 1')
        .bind(orderId)
        .first();
      if (order && canTransition(ORDER_TRANSITIONS, order.status, 'paid')) {
        if (
          typeof session.amount_total === 'number' &&
          Number(order.total_cents) > 0 &&
          session.amount_total !== Number(order.total_cents)
        ) {
          return {
            status: 400,
            body: { error: 'Stripe payment amount does not match order total.' },
          };
        }
        const items = JSON.parse(order.items_json || '[]');
        const batchStmts = [
          env.DB.prepare(
            'INSERT INTO stripe_events (id, event_type, processed_at) VALUES (?, ?, ?)'
          ).bind(event.id, event.type, now),
          env.DB.prepare(
            `UPDATE orders SET status = 'fulfilled', stripe_payment_intent = ?, customer_email = COALESCE(NULLIF(?, ''), customer_email), updated_at = ?
             WHERE id = ? AND status = 'pending'`
          ).bind(
            session.payment_intent || null,
            session.customer_details?.email || '',
            now,
            orderId
          ),
        ];

        // Record 90% creator payout ledger rows atomically alongside order fulfillment
        const byCreator = new Map();
        for (const item of items) {
          if (!item.creatorId || !item.priceCents) continue;
          const net = item.priceCents - Math.round(item.priceCents * PLATFORM_FEE_RATE);
          byCreator.set(item.creatorId, (byCreator.get(item.creatorId) || 0) + net);
        }
        for (const [creatorId, amountCents] of byCreator.entries()) {
          batchStmts.push(
            env.DB.prepare(
              `INSERT INTO creator_payouts (id, order_id, creator_id, amount_cents, currency, status, created_at, updated_at)
               VALUES (?, ?, ?, ?, 'usd', 'pending', ?, ?)`
            ).bind(
              `pay_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
              orderId,
              creatorId,
              amountCents,
              now,
              now
            )
          );
        }

        try {
          await runAtomicBatch(env.DB, batchStmts);
        } catch (err) {
          if (/UNIQUE constraint|PRIMARY KEY/i.test(String(err?.message || err))) {
            return { status: 200, body: { ok: true, duplicate: true } };
          }
          throw err;
        }
        await grantEntitlements(env.DB, {
          userId: order.user_id || null,
          orderId,
          items,
        });
        await issueDownloadTokens(env.DB, orderId, items);
        return { status: 200, body: { ok: true, eventId: event.id, type: event.type } };
      }
    }
  } else if (event.type === 'charge.refunded' || event.type === 'charge.dispute.created') {
    const paymentIntent = event.data?.object?.payment_intent;
    if (paymentIntent) {
      const order = await env.DB.prepare(
        'SELECT id, status FROM orders WHERE stripe_payment_intent = ? LIMIT 1'
      )
        .bind(paymentIntent)
        .first();
      if (order && canTransition(ORDER_TRANSITIONS, order.status, 'refunded')) {
        try {
          await runAtomicBatch(env.DB, [
            env.DB.prepare(
              'INSERT INTO stripe_events (id, event_type, processed_at) VALUES (?, ?, ?)'
            ).bind(event.id, event.type, now),
            env.DB.prepare(
              "UPDATE orders SET status = 'refunded', updated_at = ? WHERE id = ? AND status != 'refunded'"
            ).bind(now, order.id),
            env.DB.prepare(
              "UPDATE creator_payouts SET status = 'reversed', updated_at = ? WHERE order_id = ? AND status = 'pending'"
            ).bind(now, order.id),
            env.DB.prepare(
              "UPDATE user_entitlements SET status = 'revoked', revoked_at = ? WHERE order_id = ?"
            ).bind(now, order.id),
            env.DB.prepare('UPDATE download_tokens SET max_downloads = 0 WHERE order_id = ?').bind(
              order.id
            ),
          ]);
        } catch (err) {
          if (/UNIQUE constraint|PRIMARY KEY/i.test(String(err?.message || err))) {
            return { status: 200, body: { ok: true, duplicate: true } };
          }
          throw err;
        }
        return { status: 200, body: { ok: true, eventId: event.id, type: event.type } };
      }
    }
  }

  // Record idempotency marker only after fulfillment/refund completes so failures remain retryable
  await env.DB.prepare(
    'INSERT INTO stripe_events (id, event_type, processed_at) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING'
  )
    .bind(event.id, event.type, now)
    .run();

  return { status: 200, body: { ok: true, eventId: event.id, type: event.type } };
}

/**
 * Returns public, zero-PII order status for receipts and status pages.
 * @param {any} db
 * @param {string} orderId
 */
export async function getPublicOrderStatus(db, orderId) {
  const row = await db
    .prepare(
      'SELECT id, status, total_cents, currency, items_json, created_at, updated_at FROM orders WHERE id = ? LIMIT 1'
    )
    .bind(orderId)
    .first();
  if (!row) return null;
  const items = JSON.parse(row.items_json || '[]').map(i => ({
    id: i.id,
    title: i.title,
    format: i.format,
  }));
  return {
    id: row.id,
    status: row.status,
    label: ORDER_STATUS_LABELS[row.status] || row.status,
    terminal: ORDER_TERMINAL.includes(row.status),
    next: ORDER_TRANSITIONS[row.status] || [],
    totalCents: Number(row.total_cents) || 0,
    currency: row.currency || 'usd',
    items,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Redeems a download token and streams the `.pxz`/`.pxpack` binary directly from R2.
 * @param {{ env: any, token: string }} ctx
 */
export async function redeemDownloadToken({ env, token }) {
  const row = await env.DB.prepare('SELECT * FROM download_tokens WHERE token = ? LIMIT 1')
    .bind(token)
    .first();
  if (!row) {
    return new Response(JSON.stringify({ error: 'Invalid download token.' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
  if (Date.parse(row.expires_at) <= Date.now()) {
    return new Response(JSON.stringify({ error: 'Download token has expired.' }), {
      status: 410,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
  if (Number(row.download_count) >= Number(row.max_downloads)) {
    return new Response(JSON.stringify({ error: 'Download limit reached for this token.' }), {
      status: 429,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  const obj = await env.CARTRIDGES.get(row.r2_key);
  if (!obj) {
    return new Response(JSON.stringify({ error: 'Archive object missing in R2 storage.' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  // Atomically claim a download slot so concurrent requests cannot exceed max_downloads
  const claim = await env.DB.prepare(
    'UPDATE download_tokens SET download_count = download_count + 1 WHERE token = ? AND download_count < max_downloads'
  )
    .bind(token)
    .run();
  if (claim?.meta && typeof claim.meta.changes === 'number' && claim.meta.changes === 0) {
    return new Response(JSON.stringify({ error: 'Download limit reached for this token.' }), {
      status: 429,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  // Track real download telemetry on the catalog item
  await env.DB.prepare('UPDATE catalog_items SET download_count = download_count + 1 WHERE id = ?')
    .bind(row.item_id)
    .run();

  const filename = row.r2_key.split('/').pop() || `${row.item_id}.pxz`;
  const contentType = /\.pxz$/i.test(filename)
    ? 'application/x-pixospritz+zip'
    : 'application/octet-stream';
  return new Response(obj.body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}

/**
 * Re-issues a fresh download token for an item the authenticated user permanently owns
 * (via `user_entitlements` or legacy fulfilled `orders`) or for a free published catalog item.
 * Optionally targets a specific historical version from `catalog_releases`.
 * @param {{ env: any, user: { id: string }, itemId: string, version?: string|null }} opts
 */
export async function refreshDownloadToken({ env, user, itemId, version = null }) {
  const safeItemId = String(itemId || '').trim();
  if (!safeItemId) return { status: 400, body: { error: 'itemId is required.' } };

  const item = await env.DB.prepare(
    "SELECT id, price_cents, pricing_mode, min_price_cents, r2_key, version, status FROM catalog_items WHERE id = ? AND status IN ('published', 'archived') LIMIT 1"
  )
    .bind(safeItemId)
    .first();
  if (!item) {
    return { status: 404, body: { error: 'Downloadable catalog item not found.' } };
  }

  let targetR2Key = item.r2_key;
  let resolvedVersion = item.version || '1.0.0';
  if (version) {
    const rel = await env.DB.prepare(
      'SELECT r2_key, version FROM catalog_releases WHERE item_id = ? AND version = ? LIMIT 1'
    )
      .bind(safeItemId, String(version).trim())
      .first();
    if (!rel || !rel.r2_key) {
      return { status: 404, body: { error: `Release version not found: ${version}` } };
    }
    targetR2Key = rel.r2_key;
    resolvedVersion = rel.version;
  }
  if (!targetR2Key) {
    return { status: 404, body: { error: 'Downloadable catalog item not found.' } };
  }

  let matchedOrderId = null;
  let hasEntitlement = false;
  const entitlement = await env.DB.prepare(
    "SELECT id, order_id FROM user_entitlements WHERE user_id = ? AND item_id = ? AND status = 'active' LIMIT 1"
  )
    .bind(user.id, safeItemId)
    .first();
  if (entitlement) {
    hasEntitlement = true;
    matchedOrderId = entitlement.order_id || null;
  }

  if (!matchedOrderId) {
    const orders = await env.DB.prepare(
      "SELECT id, items_json FROM orders WHERE user_id = ? AND status = 'fulfilled' ORDER BY created_at DESC LIMIT 50"
    )
      .bind(user.id)
      .all();
    for (const ord of orders?.results || []) {
      try {
        const items = JSON.parse(ord.items_json || '[]');
        if (items.some(i => i?.id === safeItemId)) {
          matchedOrderId = ord.id;
          hasEntitlement = true;
          break;
        }
      } catch {
        // ignore malformed JSON
      }
    }
  }

  const isFreeItem =
    item.pricing_mode === 'free' ||
    (item.pricing_mode === 'pwyw' && Number(item.min_price_cents) === 0) ||
    Number(item.price_cents) === 0;

  if (!hasEntitlement && !isFreeItem) {
    return { status: 403, body: { error: 'Purchase required to refresh download link.' } };
  }

  if (!matchedOrderId) {
    const now = new Date().toISOString();
    matchedOrderId = `ord_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    await env.DB.prepare(
      `INSERT INTO orders (
        id, user_id, customer_email, status, total_cents, platform_fee_cents,
        creator_net_cents, currency, items_json, created_at, updated_at
      ) VALUES (?, ?, '', 'fulfilled', 0, 0, 0, 'usd', ?, ?, ?)`
    )
      .bind(
        matchedOrderId,
        user.id,
        JSON.stringify([{ id: item.id, r2Key: targetR2Key }]),
        now,
        now
      )
      .run();
    if (!hasEntitlement) {
      await grantEntitlements(env.DB, {
        userId: user.id,
        orderId: matchedOrderId,
        items: [{ id: item.id, priceCents: 0, pricingMode: item.pricing_mode }],
      });
    }
  }

  const [issued] = await issueDownloadTokens(env.DB, matchedOrderId, [
    { id: item.id, r2Key: targetR2Key },
  ]);
  return {
    status: 200,
    body: {
      ok: true,
      version: resolvedVersion,
      download: {
        ...issued,
        fileUrl: `/api/downloads/${issued.token}`,
      },
    },
  };
}
