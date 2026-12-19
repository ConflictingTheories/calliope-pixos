/**
 * Public storefront, Stripe Checkout, webhook fulfillment, and download route handlers.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createStripeCheckoutSession, verifyStripeSignature } from './stripeGateway.js';
import {
  extractAuthUser,
  readJsonBody,
  readRawBody,
  resolvePackArtifactPath,
  resolveSafeRedirectUrl,
  sendJson,
  setSecurityAndCorsHeaders,
} from './routerHttp.js';

/**
 * Handles `/api/store/*` and `/api/downloads/*` routes. Returns `true` when matched.
 * @param {{
 *   req: import('http').IncomingMessage,
 *   res: import('http').ServerResponse,
 *   url: URL,
 *   pathname: string,
 *   store: any,
 *   authenticator: any,
 *   checkoutLimiter: Function,
 *   clientIp: string,
 *   resolvedPacksDir: string,
 *   resolvedUploadsDir: string,
 *   stripeSecretKey: string,
 *   stripeWebhookSecret: string,
 *   fetchImpl: typeof globalThis.fetch,
 * }} ctx
 * @returns {Promise<boolean>}
 */
export async function handleStoreRoute({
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
}) {
  if (req.method === 'GET' && pathname === '/api/store/catalog') {
    const items = store.searchCatalog({
      type: url.searchParams.get('type') || '',
      q: url.searchParams.get('q') || '',
      category: url.searchParams.get('category') || '',
      universe: url.searchParams.get('universe') || '',
      featured: url.searchParams.get('featured') || '',
    });
    sendJson(req, res, 200, {
      items,
      total: items.length,
      stripeConfigured: Boolean(stripeSecretKey),
      creatorSellingEnabled: false,
    });
    return true;
  }

  // Free-only claim endpoint; paid items must go through Stripe Checkout + webhook.
  if (req.method === 'POST' && pathname === '/api/store/checkout') {
    if (!checkoutLimiter(`checkout:${clientIp}`)) {
      sendJson(req, res, 429, { error: 'Too many checkout requests. Try shortly.' });
      return true;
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
    sendJson(req, res, 201, { order, receipt: order.receipt });
    return true;
  }

  // Production Stripe Checkout Session creation (server-authoritative pricing).
  if (req.method === 'POST' && pathname === '/api/store/stripe/create-checkout-session') {
    if (!checkoutLimiter(`stripe:${clientIp}`)) {
      sendJson(req, res, 429, { error: 'Too many checkout requests. Try shortly.' });
      return true;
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

    // Free items fulfill immediately without hitting Stripe.
    if (order.totalCents === 0) {
      const fulfilled = store.fulfillOrder(order.id);
      sendJson(req, res, 201, {
        free: true,
        order: fulfilled,
        receipt: fulfilled.receipt,
      });
      return true;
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
    sendJson(req, res, 201, {
      free: false,
      orderId: order.id,
      sessionId: session.sessionId,
      checkoutUrl: session.checkoutUrl,
    });
    return true;
  }

  // Stripe Webhook Receiver (HMAC-SHA256 verified).
  if (req.method === 'POST' && pathname === '/api/store/stripe/webhook') {
    const rawBody = await readRawBody(req);
    const sigHeader = req.headers?.['stripe-signature'] || '';
    const check = verifyStripeSignature(rawBody, sigHeader, stripeWebhookSecret);
    if (!check.valid) {
      sendJson(req, res, 400, { error: `Stripe webhook rejected: ${check.reason}` });
      return true;
    }
    let event;
    try {
      event = JSON.parse(rawBody.toString('utf8'));
    } catch {
      sendJson(req, res, 400, { error: 'Invalid Stripe webhook JSON.' });
      return true;
    }

    if (event.type === 'checkout.session.completed') {
      const obj = event.data?.object || {};
      const orderId = obj.client_reference_id || obj.metadata?.orderId;
      if (orderId) {
        const fulfilled = store.fulfillOrder(orderId, {
          stripeSessionId: obj.id,
          paymentIntentId: obj.payment_intent || null,
        });
        sendJson(req, res, 200, {
          received: true,
          fulfilled: Boolean(fulfilled),
          orderId,
        });
        return true;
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
        sendJson(req, res, 200, { received: true, expired: true, orderId: order.id });
        return true;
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
        sendJson(req, res, 200, { received: true, revoked: true, orderId: order.id });
        return true;
      }
    }

    sendJson(req, res, 200, { received: true, ignored: true });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/downloads/refresh') {
    const user = extractAuthUser(req, authenticator, store);
    if (!user) {
      sendJson(req, res, 401, { error: 'Authentication required.' });
      return true;
    }
    const body = await readJsonBody(req);
    const refreshed = store.refreshDownloadToken(user.id, body.itemId);
    sendJson(req, res, 200, { download: refreshed });
    return true;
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
      sendJson(req, res, 404, { error: 'Download link not found or expired.' });
      return true;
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
        sendJson(req, res, 404, { error: 'Download artifact file not found.' });
        return true;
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
      return true;
    }

    sendJson(req, res, 200, { download: resolved });
    return true;
  }

  return false;
}
