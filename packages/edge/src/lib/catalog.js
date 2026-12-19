/**
 * D1 + R2 Catalog service for PixoSpritz (.pxz games & .pxpack asset kits).
 * Replaces in-memory Map hydration with direct indexed D1 queries and R2 object storage.
 */
import { sha256Hex } from './crypto.js';

const MAX_CARTRIDGE_BYTES = 64 * 1024 * 1024; // 64 MB cap per uploaded cartridge/pack

/**
 * Normalizes a D1 `catalog_items` row into a clean public API object.
 * @param {Record<string, any>} row
 * @returns {Record<string, any>}
 */
export function serializeCatalogRow(row) {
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
  return {
    id: row.id,
    slug: row.slug,
    type: row.item_type,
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
    currency: row.currency || 'usd',
    r2Key: row.r2_key || null,
    sha256: row.sha256 || null,
    sizeBytes: Number(row.size_bytes) || 0,
    thumbnailUrl: row.thumbnail_url || null,
    tags,
    metadata,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Lists published catalog items directly from D1 with optional type, category, featured, and search filters.
 * @param {any} db
 * @param {URLSearchParams} params
 * @returns {Promise<Array<Record<string, any>>>}
 */
export async function listCatalogItems(db, params) {
  const clauses = ["status = 'published'"];
  const binds = [];

  const type = params.get('type');
  if (type === 'game' || type === 'asset') {
    clauses.push('item_type = ?');
    binds.push(type);
  }
  const category = params.get('category');
  if (category) {
    clauses.push('category = ?');
    binds.push(category);
  }
  const creatorId = params.get('creatorId');
  if (creatorId) {
    clauses.push('creator_id = ?');
    binds.push(creatorId);
  }
  if (params.get('featured') === '1' || params.get('featured') === 'true') {
    clauses.push('featured = 1');
  }
  const q = params.get('q')?.trim();
  if (q) {
    clauses.push('(title LIKE ? OR description LIKE ? OR tags_json LIKE ?)');
    const pattern = `%${q}%`;
    binds.push(pattern, pattern, pattern);
  }

  const limit = Math.max(1, Math.min(100, Number(params.get('limit')) || 50));
  const offset = Math.max(0, Number(params.get('offset')) || 0);

  const sql = `
    SELECT * FROM catalog_items
    WHERE ${clauses.join(' AND ')}
    ORDER BY featured DESC, updated_at DESC
    LIMIT ? OFFSET ?
  `;
  const result = await db
    .prepare(sql)
    .bind(...binds, limit, offset)
    .all();
  return (result?.results || []).map(serializeCatalogRow);
}

/**
 * Fetches a single catalog item by ID or slug from D1.
 * @param {any} db
 * @param {string} idOrSlug
 * @returns {Promise<Record<string, any>|null>}
 */
export async function getCatalogItem(db, idOrSlug) {
  const row = await db
    .prepare('SELECT * FROM catalog_items WHERE id = ? OR slug = ? LIMIT 1')
    .bind(idOrSlug, idOrSlug)
    .first();
  return row ? serializeCatalogRow(row) : null;
}

/**
 * Validates and uploads a binary `.pxz` / `.pxpack` archive to R2, then upserts metadata in D1.
 * @param {{ db: any, cartridgesBucket: any, creator: { id: string, displayName: string }, payload: Record<string, any>, binary?: Uint8Array|null }} opts
 * @returns {Promise<Record<string, any>>}
 */
export async function publishCatalogItem({
  db,
  cartridgesBucket,
  creator,
  payload,
  binary = null,
}) {
  const title = String(payload.title || '').trim();
  if (!title || title.length > 120) {
    throw new Error('Title is required and must be 120 characters or fewer.');
  }
  const itemType = payload.type === 'asset' ? 'asset' : 'game';
  const format = itemType === 'game' ? '.pxz' : '.pxpack';
  const slug = String(payload.slug || title)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (!slug) throw new Error('A valid slug or title is required.');

  const priceCents = Math.max(0, Math.min(50_000, Math.round(Number(payload.priceCents) || 0)));
  const id = payload.id || `${itemType}-${slug}`;
  const now = new Date().toISOString();

  let r2Key = payload.r2Key || null;
  let sha256 = payload.sha256 || null;
  let sizeBytes = Number(payload.sizeBytes) || 0;

  if (binary) {
    if (binary.byteLength === 0 || binary.byteLength > MAX_CARTRIDGE_BYTES) {
      throw new Error(`Archive size must be between 1 byte and ${MAX_CARTRIDGE_BYTES} bytes.`);
    }
    // Verify ZIP magic header (PK\x03\x04)
    if (binary.byteLength < 4 || binary[0] !== 0x50 || binary[1] !== 0x4b) {
      throw new Error('Uploaded file must be a valid ZIP-based .pxz or .pxpack archive.');
    }
    sha256 = await sha256Hex(binary);
    sizeBytes = binary.byteLength;
    r2Key = `${itemType}s/${id}/${sha256.slice(0, 16)}${format}`;
    await cartridgesBucket.put(r2Key, binary, {
      httpMetadata: { contentType: 'application/octet-stream' },
      customMetadata: {
        itemId: id,
        creatorId: creator.id,
        sha256,
      },
    });
  }

  const status =
    payload.status === 'draft' || payload.status === 'unlisted' ? payload.status : 'published';
  const tagsJson = JSON.stringify(Array.isArray(payload.tags) ? payload.tags.slice(0, 12) : []);
  const metadataJson = JSON.stringify(
    payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {}
  );

  await db
    .prepare(
      `INSERT INTO catalog_items (
        id, slug, item_type, title, category, description, creator_id, creator_name,
        universe_id, format, status, featured, price_cents, currency, r2_key, sha256,
        size_bytes, thumbnail_url, tags_json, metadata_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'usd', ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        category = excluded.category,
        description = excluded.description,
        status = excluded.status,
        price_cents = excluded.price_cents,
        r2_key = COALESCE(excluded.r2_key, catalog_items.r2_key),
        sha256 = COALESCE(excluded.sha256, catalog_items.sha256),
        size_bytes = CASE WHEN excluded.size_bytes > 0 THEN excluded.size_bytes ELSE catalog_items.size_bytes END,
        thumbnail_url = COALESCE(excluded.thumbnail_url, catalog_items.thumbnail_url),
        tags_json = excluded.tags_json,
        metadata_json = excluded.metadata_json,
        updated_at = excluded.updated_at`
    )
    .bind(
      id,
      slug,
      itemType,
      title,
      String(payload.category || (itemType === 'game' ? '2.5HD Game' : 'Asset Pack')),
      String(payload.description || '').slice(0, 2000),
      creator.id,
      creator.displayName,
      payload.universeId || null,
      format,
      status,
      0,
      priceCents,
      r2Key,
      sha256,
      sizeBytes,
      payload.thumbnailUrl || null,
      tagsJson,
      metadataJson,
      now,
      now
    )
    .run();

  return getCatalogItem(db, id);
}
