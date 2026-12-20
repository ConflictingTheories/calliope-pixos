/**
 * Stripe Connect Creator Onboarding & 90% Revenue-Share Payout Disbursement (D1 + Stripe).
 */
import { timingSafeEqual } from './crypto.js';
import { canTransition, PAYOUT_TRANSITIONS } from './stateMachines.js';

/**
 * Returns a creator's payout summary and ledger rows from D1.
 * @param {any} db
 * @param {string} creatorId
 */
export async function getCreatorPayoutSummary(db, creatorId) {
  const userRow = await db
    .prepare('SELECT stripe_connect_id FROM users WHERE id = ? LIMIT 1')
    .bind(creatorId)
    .first();
  const rows = await db
    .prepare(
      `SELECT id, order_id, amount_cents, currency, status, stripe_transfer_id, created_at, updated_at
       FROM creator_payouts WHERE creator_id = ? ORDER BY created_at DESC LIMIT 100`
    )
    .bind(creatorId)
    .all();

  const payouts = (rows?.results || []).map(r => ({
    id: r.id,
    orderId: r.order_id,
    amountCents: Number(r.amount_cents) || 0,
    currency: r.currency || 'usd',
    status: r.status,
    stripeTransferId: r.stripe_transfer_id || null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  const pendingCents = payouts
    .filter(p => p.status === 'pending')
    .reduce((sum, p) => sum + p.amountCents, 0);
  const transferredCents = payouts
    .filter(p => p.status === 'transferred')
    .reduce((sum, p) => sum + p.amountCents, 0);

  return {
    stripeConnected: Boolean(userRow?.stripe_connect_id),
    pendingCents,
    transferredCents,
    payouts,
  };
}

/**
 * Creates (or reuses) a Stripe Connect Express account for a creator and returns an onboarding link.
 * @param {{ env: any, user: { id: string, email: string }, returnUrl: string, refreshUrl: string, fetchImpl?: typeof fetch }} opts
 */
export async function createStripeConnectOnboarding({
  env,
  user,
  returnUrl,
  refreshUrl,
  fetchImpl = globalThis.fetch,
}) {
  if (!env.STRIPE_SECRET_KEY) {
    return { status: 503, body: { error: 'Stripe Connect is not configured on this deployment.' } };
  }

  const userRow = await env.DB.prepare(
    'SELECT stripe_connect_id, email_verified FROM users WHERE id = ? LIMIT 1'
  )
    .bind(user.id)
    .first();
  if (userRow && !userRow.email_verified) {
    return {
      status: 403,
      body: {
        error: 'Verify your email address before connecting Stripe payouts.',
        code: 'EMAIL_NOT_VERIFIED',
      },
    };
  }
  let accountId = userRow?.stripe_connect_id || null;

  if (!accountId) {
    const accForm = new URLSearchParams();
    accForm.set('type', 'express');
    if (user.email) accForm.set('email', user.email);
    accForm.set('capabilities[transfers][requested]', 'true');
    accForm.set('metadata[pixos_user_id]', user.id);

    const accRes = await fetchImpl('https://api.stripe.com/v1/accounts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Idempotency-Key': `connect_${user.id}`,
      },
      body: accForm.toString(),
    });
    const accJson = await accRes.json();
    if (!accRes.ok || !accJson?.id) {
      return {
        status: 502,
        body: { error: accJson?.error?.message || 'Failed to create Stripe Connect account.' },
      };
    }
    accountId = accJson.id;
    await env.DB.prepare('UPDATE users SET stripe_connect_id = ?, updated_at = ? WHERE id = ?')
      .bind(accountId, new Date().toISOString(), user.id)
      .run();
  }

  const linkForm = new URLSearchParams();
  linkForm.set('account', accountId);
  linkForm.set('type', 'account_onboarding');
  linkForm.set('return_url', returnUrl);
  linkForm.set('refresh_url', refreshUrl);

  const linkRes = await fetchImpl('https://api.stripe.com/v1/account_links', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: linkForm.toString(),
  });
  const linkJson = await linkRes.json();
  if (!linkRes.ok || !linkJson?.url) {
    return {
      status: 502,
      body: { error: linkJson?.error?.message || 'Failed to create Stripe onboarding link.' },
    };
  }

  return {
    status: 200,
    body: {
      ok: true,
      stripeAccountId: accountId,
      onboardingUrl: linkJson.url,
    },
  };
}

/**
 * Verifies the admin bearer or X-Admin-Token header in constant time.
 * @param {Request} request
 * @param {any} env
 * @returns {boolean}
 */
export function isAuthorizedAdmin(request, env) {
  if (!env.ADMIN_TOKEN) return false;
  const headerToken =
    request.headers.get('x-admin-token') ||
    (request.headers.get('authorization')?.startsWith('Bearer ')
      ? request.headers.get('authorization').slice(7).trim()
      : '');
  if (!headerToken) return false;
  return timingSafeEqual(headerToken, env.ADMIN_TOKEN);
}

/**
 * Disburses pending creator payouts to onboarded Stripe Connect accounts via idempotent Transfers.
 * @param {{ env: any, fetchImpl?: typeof fetch }} opts
 */
export async function disbursePendingPayouts({ env, fetchImpl = globalThis.fetch }) {
  if (!env.STRIPE_SECRET_KEY) {
    return { status: 503, body: { error: 'Stripe is not configured.' } };
  }

  const pendingRes = await env.DB.prepare(
    `SELECT p.id, p.order_id, p.creator_id, p.amount_cents, p.currency, p.status, u.stripe_connect_id
     FROM creator_payouts p
     INNER JOIN users u ON u.id = p.creator_id
     WHERE p.status = 'pending' AND u.stripe_connect_id IS NOT NULL AND u.stripe_connect_id != ''
     ORDER BY p.created_at ASC
     LIMIT 50`
  ).all();

  const rows = pendingRes?.results || [];
  let transferred = 0;
  let failed = 0;
  const results = [];

  for (const row of rows) {
    if (!canTransition(PAYOUT_TRANSITIONS, row.status, 'transferred')) continue;
    const form = new URLSearchParams();
    form.set('amount', String(row.amount_cents));
    form.set('currency', row.currency || 'usd');
    form.set('destination', row.stripe_connect_id);
    form.set('transfer_group', row.order_id);
    form.set('metadata[payout_id]', row.id);
    form.set('metadata[order_id]', row.order_id);

    const now = new Date().toISOString();
    const res = await fetchImpl('https://api.stripe.com/v1/transfers', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Idempotency-Key': `transfer_${row.id}`,
      },
      body: form.toString(),
    });
    const json = await res.json().catch(() => ({}));

    if (res.ok && json?.id) {
      await env.DB.prepare(
        "UPDATE creator_payouts SET status = 'transferred', stripe_transfer_id = ?, updated_at = ? WHERE id = ?"
      )
        .bind(json.id, now, row.id)
        .run();
      transferred += 1;
      results.push({ payoutId: row.id, status: 'transferred', transferId: json.id });
    } else {
      await env.DB.prepare(
        "UPDATE creator_payouts SET status = 'failed', updated_at = ? WHERE id = ?"
      )
        .bind(now, row.id)
        .run();
      failed += 1;
      results.push({
        payoutId: row.id,
        status: 'failed',
        error: json?.error?.message || `HTTP ${res.status}`,
      });
    }
  }

  return {
    status: 200,
    body: { ok: true, processed: rows.length, transferred, failed, results },
  };
}
