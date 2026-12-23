/**
 * Edge Route Module: Creator Portal, Releases, Uploads & Stripe Connect Payouts
 */
import { authenticateRequest, json } from '../http.js';
import { readJsonBody } from '../lib/validation.js';
import { createR2PresignedPutUrl } from '../lib/r2Presign.js';
import { updateEdgeProfile } from '../lib/auth.js';
import {
  deleteCatalogItem,
  getCreatorAnalytics,
  getCreatorDashboard,
  publishCatalogItem,
  publishCatalogRelease,
  updateCatalogItem,
} from '../lib/catalog.js';
import {
  createStripeConnectOnboarding,
  disbursePendingPayouts,
  getCreatorPayoutSummary,
  isAuthorizedAdmin,
} from '../lib/payouts.js';

export async function handleCreatorRoutes(
  request,
  env,
  { url, pathname, searchParams, corsHeaders }
) {
  const cdnBaseUrl = env.PIXOS_CARTRIDGE_CDN_URL || '';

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
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return parsed.response;
    const { body } = parsed;
    const res = await updateEdgeProfile(env, user.id, body);
    return json(res.body, res.status);
  }

  if (pathname === '/api/creator/listings' && request.method === 'POST') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return parsed.response;
    const { body } = parsed;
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
        cdnBaseUrl,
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
      const parsed = await readJsonBody(request);
      if (!parsed.ok) return parsed.response;
      const { body } = parsed;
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

  if (pathname === '/api/creator/upload-url' && request.method === 'POST') {
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const parsed = await readJsonBody(request, { allowEmpty: true });
    if (!parsed.ok) return parsed.response;
    const { body } = parsed;
    if (!env.R2_ACCOUNT_ID || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY) {
      return json(
        {
          error:
            'Direct R2 presigned uploads require R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY secrets.',
        },
        501
      );
    }
    const MAX_PRESIGN_BYTES = 64 * 1024 * 1024;
    const rawContentLength = body.contentLength ?? body.sizeBytes;
    const contentLength =
      rawContentLength !== undefined && rawContentLength !== null ? Number(rawContentLength) : null;
    if (
      contentLength !== null &&
      (!Number.isFinite(contentLength) || contentLength <= 0 || contentLength > MAX_PRESIGN_BYTES)
    ) {
      return json(
        { error: `contentLength must be between 1 and ${MAX_PRESIGN_BYTES} bytes.` },
        400
      );
    }
    const contentType =
      typeof body.contentType === 'string' && body.contentType.trim()
        ? body.contentType.trim()
        : 'application/octet-stream';
    const slug = String(body.slug || 'untitled-cartridge')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);
    const ext = body.format === '.pxpack' ? '.pxpack' : '.pxz';
    const key = `staging-uploads/${user.id}/${slug}-${Date.now()}${ext}`;
    const presigned = await createR2PresignedPutUrl({
      accountId: env.R2_ACCOUNT_ID,
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      bucket: env.PIXOS_CARTRIDGE_BUCKET || 'pixospritz-cartridges',
      key,
      expiresSec: 900,
      ...(contentLength !== null ? { contentLength } : {}),
      contentType,
    });
    return json({ ok: true, ...presigned, requiredHeaders: { 'Content-Type': contentType } }, 200);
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
        cdnBaseUrl,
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
    if (!isAuthorizedAdmin(request, env)) {
      return json({ error: 'Admin authorization required.' }, 403);
    }
    const res = await disbursePendingPayouts({ env });
    return json(res.body, res.status);
  }

  return null;
}
