/**
 * PixoSpritz Stripe Payment Gateway (Zero External Dependencies)
 *
 * Uses Node.js built-in `crypto` and `fetch` to:
 *  1. Create Stripe Checkout Sessions with server-authoritative catalog prices.
 *  2. Verify Stripe webhook signatures (`Stripe-Signature: t=...,v1=...`) using
 *     HMAC-SHA256, constant-time comparison, and replay-window enforcement.
 *
 * Only platform-owned `.pxpack` asset packs may be sold at launch; creator
 * monetization is disabled until post-launch Creator Economy updates.
 */
import crypto from 'node:crypto';

const DEFAULT_TOLERANCE_SECONDS = 300; // 5 minutes

/**
 * Generates a valid Stripe-Signature header value (useful for webhook tests).
 * @param {string|Buffer} rawBody
 * @param {string} webhookSecret
 * @param {number} [timestampSec]
 * @returns {string}
 */
export function signStripePayload(
  rawBody,
  webhookSecret,
  timestampSec = Math.floor(Date.now() / 1000)
) {
  const payload = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
  const signedPayload = `${timestampSec}.${payload}`;
  const sig = crypto
    .createHmac('sha256', webhookSecret)
    .update(signedPayload, 'utf8')
    .digest('hex');
  return `t=${timestampSec},v1=${sig}`;
}

/**
 * Verifies a Stripe webhook `Stripe-Signature` header against the raw request body.
 * @param {string|Buffer} rawBody
 * @param {string} signatureHeader
 * @param {string} webhookSecret
 * @param {{ toleranceSeconds?: number, nowSec?: number }} [options]
 * @returns {{ valid: boolean, reason?: string, timestamp?: number }}
 */
export function verifyStripeSignature(rawBody, signatureHeader, webhookSecret, options = {}) {
  if (!webhookSecret) {
    return { valid: false, reason: 'Webhook secret is not configured.' };
  }
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return { valid: false, reason: 'Missing Stripe-Signature header.' };
  }

  const parts = signatureHeader.split(',').map(p => p.trim());
  let timestamp = null;
  const v1Sigs = [];
  for (const part of parts) {
    const [k, v] = part.split('=');
    if (k === 't') timestamp = Number(v);
    if (k === 'v1' && v) v1Sigs.push(v);
  }

  if (!Number.isFinite(timestamp) || v1Sigs.length === 0) {
    return { valid: false, reason: 'Malformed Stripe-Signature header.' };
  }

  const tolerance = options.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;
  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - timestamp) > tolerance) {
    return { valid: false, reason: 'Webhook timestamp outside replay tolerance window.' };
  }

  const payload = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(`${timestamp}.${payload}`, 'utf8')
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'hex');

  for (const candidate of v1Sigs) {
    if (!/^[0-9a-f]+$/i.test(candidate) || candidate.length !== expected.length) continue;
    const candidateBuf = Buffer.from(candidate, 'hex');
    if (
      candidateBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      return { valid: true, timestamp };
    }
  }

  return { valid: false, reason: 'Signature verification failed.' };
}

/**
 * Encodes nested key-value params for Stripe's `application/x-www-form-urlencoded` API.
 * @param {Array<{ title: string, description?: string, priceCents: number }>} items
 * @param {object} opts
 * @returns {string}
 */
function buildCheckoutFormBody(items, opts) {
  const params = new URLSearchParams();
  params.set('mode', 'payment');
  params.set('success_url', opts.successUrl);
  params.set('cancel_url', opts.cancelUrl);
  if (opts.customerEmail) params.set('customer_email', opts.customerEmail);
  if (opts.clientReferenceId) params.set('client_reference_id', opts.clientReferenceId);

  items.forEach((item, idx) => {
    params.set(`line_items[${idx}][quantity]`, '1');
    params.set(`line_items[${idx}][price_data][currency]`, 'usd');
    params.set(
      `line_items[${idx}][price_data][unit_amount]`,
      String(Math.max(50, Math.round(item.priceCents)))
    );
    params.set(`line_items[${idx}][price_data][product_data][name]`, item.title);
    if (item.description) {
      params.set(
        `line_items[${idx}][price_data][product_data][description]`,
        item.description.slice(0, 200)
      );
    }
  });

  for (const [k, v] of Object.entries(opts.metadata || {})) {
    if (v != null) params.set(`metadata[${k}]`, String(v));
  }
  return params.toString();
}

/**
 * Creates a Stripe Checkout Session using server-side catalog prices.
 * @param {object} params
 * @param {string} params.secretKey - `STRIPE_SECRET_KEY`
 * @param {Array<object>} params.items - Verified paid catalog items
 * @param {string} params.orderId
 * @param {string} [params.customerEmail]
 * @param {string} params.successUrl
 * @param {string} params.cancelUrl
 * @param {object} [params.metadata]
 * @param {typeof fetch} [params.fetchImpl]
 * @returns {Promise<{ sessionId: any, checkoutUrl: any, paymentStatus: string }>}
 */
export async function createStripeCheckoutSession({
  secretKey,
  items,
  orderId,
  customerEmail = '',
  successUrl,
  cancelUrl,
  metadata = {},
  fetchImpl = globalThis.fetch,
}) {
  if (!secretKey) {
    const err = new Error(
      'Stripe payments are not configured on this server (missing STRIPE_SECRET_KEY).'
    );
    err.statusCode = 503;
    throw err;
  }
  if (!Array.isArray(items) || items.length === 0) {
    const err = new Error(
      'At least one paid item is required to create a Stripe Checkout Session.'
    );
    err.statusCode = 400;
    throw err;
  }

  const body = buildCheckoutFormBody(items, {
    successUrl,
    cancelUrl,
    customerEmail,
    clientReferenceId: orderId,
    metadata: { orderId, ...metadata },
  });

  const res = await fetchImpl('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Stripe API error (${res.status})`);
    err.statusCode = res.status >= 400 && res.status < 600 ? res.status : 502;
    throw err;
  }

  return {
    sessionId: data.id,
    checkoutUrl: data.url,
    paymentStatus: data.payment_status || 'unpaid',
  };
}
