/**
 * Shared catalog constants, row serializers, and single-item lookup helpers
 * used across `catalog.js`, `catalogAnalytics.js`, and `catalogPublish.js`.
 */

export const VALID_ORIGINS = new Set(['community', 'official_demo']);
export const VALID_MEDIUMS = new Set(['game', 'visual-novel', 'cinema', 'podcast']);
export const VALID_CONTENT_RATINGS = new Set(['everyone', 'teen', 'mature']);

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
