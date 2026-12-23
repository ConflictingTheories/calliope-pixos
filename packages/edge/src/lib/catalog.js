/**
 * D1 + R2 Catalog service for PixoSpritz (.pxz games & .pxpack asset kits).
 * Built for 1,000s+ community cartridges with:
 * - Strict separation between Official Reference Demos (`origin = 'official_demo'`) and
 *   Community Marketplace listings (`origin = 'community'`)
 * - SQLite FTS5 BM25 full-text search, normalized `catalog_tags`, multi-facet filtering,
 *   multi-mode sorting, and paginated responses (`total`, `hasMore`, `nextCursor`)
 * - Direct R2 streaming / public CDN `playUrl` (`pxzUrl`), PWYW pricing, versioned releases,
 *   play/download telemetry, favorites, creator analytics, and email_verified monetization gating.
 */
export const VALID_ORIGINS = new Set(['community', 'official_demo']);
export const VALID_MEDIUMS = new Set(['game', 'visual-novel', 'cinema', 'podcast']);
export const VALID_CONTENT_RATINGS = new Set(['everyone', 'teen', 'mature']);

export {
  publishCatalogItem,
  updateCatalogItem,
  listCatalogReleases,
  publishCatalogRelease,
  deleteCatalogItem,
} from './catalogPublish.js';
export { getCreatorAnalytics, getCreatorDashboard } from './catalogAnalytics.js';

/**
 * Sanitizes a user query string into a safe SQLite FTS5 MATCH expression
 * (prefix-matching each alphanumeric token so punctuation never throws syntax errors).
 * @param {string} raw
 * @returns {string}
 */
export function buildFtsQuery(raw) {
  const tokens = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_.\-\s]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8);
  if (tokens.length === 0) return '';
  return tokens.map(t => `"${t.replace(/"/g, '')}"*`).join(' ');
}

/**
 * Resolves a playable `.pxz` / downloadable archive URL for a catalog row.
 * Free/public R2 items can be served via a custom R2 CDN origin if configured,
 * otherwise via `/api/catalog/:id/stream`.
 * @param {Record<string, any>} row
 * @param {{ cdnBaseUrl?: string }} [opts]
 * @returns {string|null}
 */
export function resolveCatalogPlayUrl(row, opts = {}) {
  if (!row?.r2_key) return null;
  const pricingMode = row.pricing_mode || (Number(row.price_cents) > 0 ? 'fixed' : 'free');
  const isFree =
    pricingMode === 'free' ||
    (pricingMode === 'pwyw' && Number(row.min_price_cents) === 0) ||
    Number(row.price_cents) === 0;
  const cdn = String(opts.cdnBaseUrl || '')
    .trim()
    .replace(/\/+$/, '');
  if (cdn && isFree) {
    return `${cdn}/${row.r2_key}`;
  }
  return `/api/catalog/${encodeURIComponent(row.id)}/stream`;
}

/**
 * Normalizes a D1 `catalog_items` row into a clean public API object.
 * @param {Record<string, any>} row
 * @param {{ cdnBaseUrl?: string }} [opts]
 * @returns {Record<string, any>}
 */
export function serializeCatalogRow(row, opts = {}) {
  let tags = [];
  let metadata = {};
  try {
    tags = JSON.parse(row.tags_json || '[]');
  } catch {
    tags = [];
  }
  try {
    metadata = JSON.parse(row.metadata_json || '{}');
  } catch {
    metadata = {};
  }
  const playUrl = resolveCatalogPlayUrl(row, opts);
  const pricingMode = row.pricing_mode || (Number(row.price_cents) > 0 ? 'fixed' : 'free');
  return {
    id: row.id,
    slug: row.slug,
    type: row.item_type,
    origin: row.origin || 'community',
    medium: row.medium || 'game',
    pocketReady: Boolean(row.pocket_ready),
    contentRating: row.content_rating || 'everyone',
    engineVersion: row.engine_version || '1.2.0',
    title: row.title,
    category: row.category,
    description: row.description,
    creatorId: row.creator_id,
    creatorName: row.creator_name,
    universeId: row.universe_id || null,
    format: row.format,
    status: row.status,
    featured: Boolean(row.featured),
    priceCents: Number(row.price_cents) || 0,
    pricingMode,
    suggestedPriceCents: Number(row.suggested_price_cents) || 0,
    minPriceCents: Number(row.min_price_cents) || 0,
    currency: row.currency || 'usd',
    r2Key: row.r2_key || null,
    playUrl,
    pxzUrl: row.item_type === 'game' ? playUrl : null,
    sha256: row.sha256 || null,
    sizeBytes: Number(row.size_bytes) || 0,
    playCount: Number(row.play_count) || 0,
    downloadCount: Number(row.download_count) || 0,
    favoriteCount: Number(row.favorite_count) || 0,
    version: row.version || '1.0.0',
    remixOfId: row.remix_of_id || null,
    ratingCount: Number(row.rating_count) || 0,
    ratingAvg:
      Number(row.rating_count) > 0
        ? Math.round((Number(row.rating_sum) / Number(row.rating_count)) * 100) / 100
        : null,
    thumbnailUrl: row.thumbnail_url || null,
    tags,
    metadata,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Lists published catalog items from D1 with FTS5 full-text search, multi-facet filters,
 * configurable sort order, and full pagination metadata (`items`, `total`, `hasMore`, `nextCursor`).
 * @param {any} db
 * @param {URLSearchParams} params
 * @param {{ cdnBaseUrl?: string }} [opts]
 * @returns {Promise<{ items: Array<Record<string, any>>, total: number, limit: number, offset: number, hasMore: boolean, nextCursor: string|null }>}
 */
export async function queryCatalogItems(db, params, opts = {}) {
  const clauses = ["c.status = 'published'"];
  const binds = [];
  const joins = [];

  const type = params.get('type');
  if (type === 'game' || type === 'asset') {
    clauses.push('c.item_type = ?');
    binds.push(type);
  }
  const origin = params.get('origin');
  if (origin && origin !== 'all' && VALID_ORIGINS.has(origin)) {
    clauses.push('c.origin = ?');
    binds.push(origin);
  }
  const medium = params.get('medium');
  if (medium && medium !== 'all' && VALID_MEDIUMS.has(medium)) {
    clauses.push('c.medium = ?');
    binds.push(medium);
  }
  const category = params.get('category');
  if (category && category !== 'all') {
    clauses.push('c.category = ?');
    binds.push(category);
  }
  const universeId = params.get('universeId') || params.get('universe');
  if (universeId && universeId !== 'all') {
    clauses.push('c.universe_id = ?');
    binds.push(universeId);
  }
  const creatorId = params.get('creatorId');
  if (creatorId) {
    clauses.push('c.creator_id = ?');
    binds.push(creatorId);
  }
  if (params.get('featured') === '1' || params.get('featured') === 'true') {
    clauses.push('c.featured = 1');
  }
  if (params.get('pocketReady') === '1' || params.get('pocketReady') === 'true') {
    clauses.push('c.pocket_ready = 1');
  }
  const pricing = params.get('pricing');
  if (pricing === 'free') {
    clauses.push("(c.pricing_mode = 'free' OR (c.pricing_mode = 'fixed' AND c.price_cents = 0))");
  } else if (pricing === 'paid') {
    clauses.push("(c.pricing_mode = 'fixed' AND c.price_cents > 0)");
  } else if (pricing === 'pwyw') {
    clauses.push("c.pricing_mode = 'pwyw'");
  }
  const tag = params.get('tag')?.trim().toLowerCase();
  if (tag) {
    joins.push('INNER JOIN catalog_tags ct ON ct.item_id = c.id');
    clauses.push('ct.tag = ?');
    binds.push(tag);
  }

  const rawQ = params.get('q')?.trim() || '';
  const ftsQuery = buildFtsQuery(rawQ);
  if (ftsQuery) {
    joins.push('INNER JOIN catalog_fts fts ON fts.rowid = c.rowid');
    clauses.push('catalog_fts MATCH ?');
    binds.push(ftsQuery);
  }

  const limit = Math.max(1, Math.min(100, Number(params.get('limit')) || 24));
  const rawCursor = params.get('cursor');
  const offset =
    rawCursor !== null && rawCursor !== ''
      ? Math.max(0, Number(rawCursor) || 0)
      : Math.max(0, Number(params.get('offset')) || 0);

  const sort = String(params.get('sort') || (ftsQuery ? 'relevance' : 'featured')).toLowerCase();
  let orderBy = 'c.featured DESC, c.updated_at DESC, c.id ASC';
  switch (sort) {
    case 'relevance':
      orderBy = ftsQuery ? 'bm25(catalog_fts) ASC, c.featured DESC, c.play_count DESC' : orderBy;
      break;
    case 'newest':
      orderBy = 'c.created_at DESC, c.id ASC';
      break;
    case 'popular':
    case 'plays':
      orderBy = 'c.play_count DESC, c.download_count DESC, c.updated_at DESC, c.id ASC';
      break;
    case 'downloads':
      orderBy = 'c.download_count DESC, c.play_count DESC, c.updated_at DESC, c.id ASC';
      break;
    case 'top_rated':
      orderBy =
        '(CASE WHEN c.rating_count > 0 THEN CAST(c.rating_sum AS REAL) / c.rating_count ELSE 0 END) DESC, c.rating_count DESC, c.play_count DESC';
      break;
    case 'price_asc':
      orderBy = 'c.price_cents ASC, c.updated_at DESC, c.id ASC';
      break;
    case 'featured':
    default:
      orderBy = 'c.featured DESC, c.play_count DESC, c.updated_at DESC, c.id ASC';
      break;
  }

  const fromSql = `FROM catalog_items c ${joins.join(' ')} WHERE ${clauses.join(' AND ')}`;
  const [countRow, rowsRes] = await Promise.all([
    db
      .prepare(`SELECT COUNT(DISTINCT c.id) AS total ${fromSql}`)
      .bind(...binds)
      .first(),
    db
      .prepare(`SELECT DISTINCT c.* ${fromSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
      .bind(...binds, limit, offset)
      .all(),
  ]);

  const total = Number(countRow?.total) || 0;
  const items = (rowsRes?.results || []).map(r => serializeCatalogRow(r, opts));
  const nextOffset = offset + items.length;
  const hasMore = nextOffset < total;

  return {
    items,
    total,
    limit,
    offset,
    hasMore,
    nextCursor: hasMore ? String(nextOffset) : null,
  };
}

/**
 * Legacy helper returning only the items array.
 * @param {any} db
 * @param {URLSearchParams} params
 * @param {{ cdnBaseUrl?: string }} [opts]
 * @returns {Promise<Array<Record<string, any>>>}
 */
export async function listCatalogItems(db, params, opts = {}) {
  const res = await queryCatalogItems(db, params, opts);
  return res.items;
}

/**
 * Returns live marketplace facet counts (mediums, categories, top tags) for sidebar filters.
 * @param {any} db
 * @param {URLSearchParams} params
 */
export async function getCatalogFacets(db, params) {
  const clauses = ["status = 'published'"];
  const binds = [];
  const type = params?.get('type');
  if (type === 'game' || type === 'asset') {
    clauses.push('item_type = ?');
    binds.push(type);
  }
  const origin = params?.get('origin');
  if (origin && origin !== 'all' && VALID_ORIGINS.has(origin)) {
    clauses.push('origin = ?');
    binds.push(origin);
  }
  const where = clauses.join(' AND ');

  const [mediumRes, catRes, tagRes] = await Promise.all([
    db
      .prepare(
        `SELECT medium AS key, COUNT(*) AS count FROM catalog_items WHERE ${where} GROUP BY medium ORDER BY count DESC`
      )
      .bind(...binds)
      .all(),
    db
      .prepare(
        `SELECT category AS key, COUNT(*) AS count FROM catalog_items WHERE ${where} GROUP BY category ORDER BY count DESC LIMIT 30`
      )
      .bind(...binds)
      .all(),
    db
      .prepare(
        `SELECT ct.tag AS key, COUNT(*) AS count
         FROM catalog_tags ct
         INNER JOIN catalog_items c ON c.id = ct.item_id
         WHERE ${where.replace(/\b(status|item_type|origin)\b/g, 'c.$1')}
         GROUP BY ct.tag
         ORDER BY count DESC, ct.tag ASC
         LIMIT 30`
      )
      .bind(...binds)
      .all(),
  ]);

  return {
    mediums: (mediumRes?.results || []).map(r => ({ key: r.key, count: Number(r.count) || 0 })),
    categories: (catRes?.results || []).map(r => ({ key: r.key, count: Number(r.count) || 0 })),
    tags: (tagRes?.results || []).map(r => ({ key: r.key, count: Number(r.count) || 0 })),
  };
}

/**
 * Fetches a single catalog item by ID or slug from D1.
 * @param {any} db
 * @param {string} idOrSlug
 * @param {{ cdnBaseUrl?: string }} [opts]
 * @returns {Promise<Record<string, any>|null>}
 */
export async function getCatalogItem(db, idOrSlug, opts = {}) {
  const row = await db
    .prepare('SELECT * FROM catalog_items WHERE id = ? OR slug = ? LIMIT 1')
    .bind(idOrSlug, idOrSlug)
    .first();
  return row ? serializeCatalogRow(row, opts) : null;
}

/**
 * Streams a published `.pxz`/`.pxpack` binary directly from R2 for Console playback.
 * Free/public items stream openly with immutable caching; paid items require an active entitlement.
 * @param {{ env: any, idOrSlug: string, user?: { id: string }|null }} ctx
 */
export async function streamCatalogItem({ env, idOrSlug, user = null }) {
  const row = await env.DB.prepare(
    "SELECT id, slug, item_type, creator_id, format, r2_key, sha256, price_cents, pricing_mode, min_price_cents, status FROM catalog_items WHERE (id = ? OR slug = ?) AND status IN ('published', 'archived') LIMIT 1"
  )
    .bind(idOrSlug, idOrSlug)
    .first();
  if (!row || !row.r2_key) {
    return new Response(JSON.stringify({ error: 'Playable cartridge archive not found.' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  const isArchived = row.status === 'archived';
  if (isArchived) {
    if (!user?.id) {
      return new Response(JSON.stringify({ error: 'Playable cartridge archive not found.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }
    if (user.id !== row.creator_id) {
      const ent = await env.DB.prepare(
        "SELECT id FROM user_entitlements WHERE user_id = ? AND item_id = ? AND status = 'active' LIMIT 1"
      )
        .bind(user.id, row.id)
        .first();
      if (!ent) {
        return new Response(JSON.stringify({ error: 'Playable cartridge archive not found.' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        });
      }
    }
  }

  const pricingMode = row.pricing_mode || (Number(row.price_cents) > 0 ? 'fixed' : 'free');
  const isFree =
    pricingMode === 'free' ||
    (pricingMode === 'pwyw' && Number(row.min_price_cents) === 0) ||
    Number(row.price_cents) === 0;

  if (!isFree) {
    if (!user?.id) {
      return new Response(
        JSON.stringify({ error: 'Sign in and purchase this cartridge to play.' }),
        {
          status: 401,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        }
      );
    }
    if (user.id !== row.creator_id) {
      const ent = await env.DB.prepare(
        "SELECT id FROM user_entitlements WHERE user_id = ? AND item_id = ? AND status = 'active' LIMIT 1"
      )
        .bind(user.id, row.id)
        .first();
      if (!ent) {
        return new Response(JSON.stringify({ error: 'Purchase required to stream this item.' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        });
      }
    }
  }

  const obj = await env.CARTRIDGES.get(row.r2_key);
  if (!obj) {
    return new Response(JSON.stringify({ error: 'Archive missing in R2 storage.' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  await env.DB.prepare('UPDATE catalog_items SET play_count = play_count + 1 WHERE id = ?')
    .bind(row.id)
    .run();

  const filename = `${row.slug || row.id}${row.format || '.pxz'}`;
  const headers = {
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `inline; filename="${filename}"`,
    'Cache-Control': isFree ? 'public, max-age=3600' : 'private, no-store',
  };
  if (row.sha256) headers.ETag = `"${row.sha256}"`;
  return new Response(obj.body, { status: 200, headers });
}

/**
 * Records a play event for telemetry (`POST /api/catalog/:id/play`).
 * @param {any} db
 * @param {string} idOrSlug
 */
export async function recordCatalogPlay(db, idOrSlug) {
  const row = await db
    .prepare(
      "SELECT id FROM catalog_items WHERE (id = ? OR slug = ?) AND status = 'published' LIMIT 1"
    )
    .bind(idOrSlug, idOrSlug)
    .first();
  if (!row) return { status: 404, body: { error: 'Catalog item not found.' } };
  await db
    .prepare('UPDATE catalog_items SET play_count = play_count + 1 WHERE id = ?')
    .bind(row.id)
    .run();
  return { status: 200, body: { ok: true, id: row.id } };
}

/**
 * Adds or removes a user favorite/pin and maintains `catalog_items.favorite_count`.
 * @param {any} db
 * @param {string} userId
 * @param {string} idOrSlug
 * @param {boolean} favorited
 */
export async function setCatalogFavorite(db, userId, idOrSlug, favorited) {
  const row = await db
    .prepare(
      "SELECT id FROM catalog_items WHERE (id = ? OR slug = ?) AND status = 'published' LIMIT 1"
    )
    .bind(idOrSlug, idOrSlug)
    .first();
  if (!row) return { status: 404, body: { error: 'Catalog item not found.' } };

  const existing = await db
    .prepare('SELECT 1 AS hit FROM user_favorites WHERE user_id = ? AND item_id = ? LIMIT 1')
    .bind(userId, row.id)
    .first();

  if (favorited && !existing) {
    await db
      .prepare('INSERT INTO user_favorites (user_id, item_id, created_at) VALUES (?, ?, ?)')
      .bind(userId, row.id, new Date().toISOString())
      .run();
    await db
      .prepare('UPDATE catalog_items SET favorite_count = favorite_count + 1 WHERE id = ?')
      .bind(row.id)
      .run();
  } else if (!favorited && existing) {
    await db
      .prepare('DELETE FROM user_favorites WHERE user_id = ? AND item_id = ?')
      .bind(userId, row.id)
      .run();
    await db
      .prepare('UPDATE catalog_items SET favorite_count = MAX(0, favorite_count - 1) WHERE id = ?')
      .bind(row.id)
      .run();
  }
  return { status: 200, body: { ok: true, itemId: row.id, favorited: Boolean(favorited) } };
}

/**
 * Lists a user's favorited/pinned catalog items.
 * @param {any} db
 * @param {string} userId
 * @param {{ cdnBaseUrl?: string }} [opts]
 */
export async function listUserFavorites(db, userId, opts = {}) {
  const res = await db
    .prepare(
      `SELECT c.*
       FROM user_favorites f
       INNER JOIN catalog_items c ON c.id = f.item_id
       WHERE f.user_id = ? AND c.status = 'published'
       ORDER BY f.created_at DESC
       LIMIT 200`
    )
    .bind(userId)
    .all();
  return (res?.results || []).map(r => serializeCatalogRow(r, opts));
}
