/**
 * Edge Route Module: Catalog, Search, R2 Streaming, Favorites, Reviews, Remixes & Library
 */
import { authenticateRequest, json } from '../http.js';
import { readJsonBody } from '../lib/validation.js';
import {
  getCatalogFacets,
  getCatalogItem,
  listCatalogReleases,
  listUserFavorites,
  publishCatalogItem,
  queryCatalogItems,
  recordCatalogPlay,
  setCatalogFavorite,
  streamCatalogItem,
} from '../lib/catalog.js';
import { listUserEntitlements } from '../lib/commerce.js';
import { listItemRemixes, listItemReviews, upsertItemReview } from '../lib/marketplace.js';

export async function handleCatalogRoutes(request, env, { pathname, searchParams, corsHeaders }) {
  const cdnBaseUrl = env.PIXOS_CARTRIDGE_CDN_URL || '';

  if (pathname === '/api/catalog/facets' && request.method === 'GET') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const facets = await getCatalogFacets(env.DB, searchParams);
    return json(facets);
  }

  if (pathname === '/api/catalog' || pathname === '/api/store/catalog') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    if (request.method === 'GET') {
      const page = await queryCatalogItems(env.DB, searchParams, { cdnBaseUrl });
      return json({ ...page, count: page.items.length });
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
          cdnBaseUrl,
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

  const catalogStreamMatch = pathname.match(/^\/api\/catalog\/([a-zA-Z0-9_-]+)\/stream$/);
  if (catalogStreamMatch && request.method === 'GET') {
    if (!env.DB || !env.CARTRIDGES) return json({ error: 'Storage unavailable.' }, 503);
    const user = await authenticateRequest(request, env).catch(() => null);
    return streamCatalogItem({ env, idOrSlug: catalogStreamMatch[1], user });
  }

  const catalogPlayMatch = pathname.match(/^\/api\/catalog\/([a-zA-Z0-9_-]+)\/play$/);
  if (catalogPlayMatch && request.method === 'POST') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const res = await recordCatalogPlay(env.DB, catalogPlayMatch[1]);
    return json(res.body, res.status);
  }

  const catalogFavMatch = pathname.match(/^\/api\/catalog\/([a-zA-Z0-9_-]+)\/favorite$/);
  if (catalogFavMatch && (request.method === 'POST' || request.method === 'DELETE')) {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const res = await setCatalogFavorite(
      env.DB,
      user.id,
      catalogFavMatch[1],
      request.method === 'POST'
    );
    return json(res.body, res.status);
  }

  if (pathname === '/api/favorites' && request.method === 'GET') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const items = await listUserFavorites(env.DB, user.id, { cdnBaseUrl });
    return json({ items, count: items.length });
  }

  const catalogMatch = pathname.match(/^\/api\/catalog\/([a-zA-Z0-9_-]+)$/);
  if (catalogMatch && request.method === 'GET') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const item = await getCatalogItem(env.DB, catalogMatch[1], { cdnBaseUrl });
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
      const parsed = await readJsonBody(request);
      if (!parsed.ok) return parsed.response;
      const { body } = parsed;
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

  return null;
}
