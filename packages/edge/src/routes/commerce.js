/**
 * Edge Route Module: Orders, Stripe Checkout, Webhooks & R2 Downloads
 */
import { authenticateRequest, json } from '../http.js';
import { readJsonBody } from '../lib/validation.js';
import {
  createCheckoutOrder,
  getPublicOrderStatus,
  handleStripeWebhook,
  redeemDownloadToken,
  refreshDownloadToken,
} from '../lib/commerce.js';

export async function handleCommerceRoutes(request, env, { url, pathname }) {
  if (
    (pathname === '/api/orders' ||
      pathname === '/api/store/checkout' ||
      pathname === '/api/store/stripe/create-checkout-session') &&
    request.method === 'POST'
  ) {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return parsed.response;
    const { body } = parsed;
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
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return parsed.response;
    const { body } = parsed;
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

  return null;
}
