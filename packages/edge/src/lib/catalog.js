/**
 * D1 + R2 Catalog service for PixoSpritz (.pxz games & .pxpack asset kits).
 * Supports PWYW pricing, versioned releases (`catalog_releases`), play/embed telemetry,
 * creator analytics, and email_verified monetization gating.
 */
import { sha256Hex } from './crypto.js';
import { validatePxzBinary } from './archiveValidator.js';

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
    pricingMode: row.pricing_mode || (Number(row.price_cents) > 0 ? 'fixed' : 'free'),
    suggestedPriceCents: Number(row.suggested_price_cents) || 0,
    minPriceCents: Number(row.min_price_cents) || 0,
    currency: row.currency || 'usd',
    r2Key: row.r2_key || null,
    sha256: row.sha256 || null,
    sizeBytes: Number(row.size_bytes) || 0,
    downloadCount: Number(row.download_count) || 0,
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
 * Normalizes pricing mode and PWYW bounds for a catalog listing.
 */
function resolvePricingFields(payload, fallback = {}) {
  const rawMode = String(payload?.pricingMode ?? fallback.pricing_mode ?? '').toLowerCase();
  const priceCents = Math.max(
    0,
    Math.min(50_000, Math.round(Number(payload?.priceCents ?? fallback.price_cents) || 0))
  );
  const minPriceCents = Math.max(
    0,
    Math.min(50_000, Math.round(Number(payload?.minPriceCents ?? fallback.min_price_cents) || 0))
  );
  const suggestedPriceCents = Math.max(
    minPriceCents,
    Math.min(
      50_000,
      Math.round(Number(payload?.suggestedPriceCents ?? fallback.suggested_price_cents) || 0)
    )
  );
  let pricingMode = 'fixed';
  if (rawMode === 'pwyw') {
    pricingMode = 'pwyw';
  } else if (rawMode === 'free' || (rawMode !== 'fixed' && priceCents === 0)) {
    pricingMode = 'free';
  }
  return {
    pricingMode,
    priceCents: pricingMode === 'free' ? 0 : pricingMode === 'pwyw' ? minPriceCents : priceCents,
    minPriceCents: pricingMode === 'pwyw' ? minPriceCents : 0,
    suggestedPriceCents: pricingMode === 'pwyw' ? Math.max(minPriceCents, suggestedPriceCents) : 0,
  };
}

/**
 * Enforces email verification before a registered creator can monetize listings
 * (or publish any listing when `requireVerifiedAll` is enabled).
 */
async function assertCreatorEmailVerified(db, creatorId, { isMonetized, requireVerifiedAll }) {
  if (!isMonetized && !requireVerifiedAll) return;
  const userRow = await db
    .prepare('SELECT email_verified FROM users WHERE id = ? LIMIT 1')
    .bind(creatorId)
    .first();
  if (userRow && !userRow.email_verified) {
    const err = new Error('Verify your email address before publishing paid listings.');
    err.status = 403;
    err.code = 'EMAIL_NOT_VERIFIED';
    throw err;
  }
}

/**
 * Records or updates a versioned release entry in `catalog_releases`.
 */
async function upsertReleaseRecord(
  db,
  { itemId, version, changelog, r2Key, sha256, sizeBytes, creatorId, now }
) {
  const relId = `rel_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  await db
    .prepare(
      `INSERT INTO catalog_releases (id, item_id, version, changelog, r2_key, sha256, size_bytes, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(item_id, version) DO UPDATE SET
         changelog = CASE WHEN excluded.changelog != '' THEN excluded.changelog ELSE catalog_releases.changelog END,
         r2_key = COALESCE(excluded.r2_key, catalog_releases.r2_key),
         sha256 = COALESCE(excluded.sha256, catalog_releases.sha256),
         size_bytes = CASE WHEN excluded.size_bytes > 0 THEN excluded.size_bytes ELSE catalog_releases.size_bytes END`
    )
    .bind(relId, itemId, version, changelog, r2Key, sha256, sizeBytes, creatorId, now)
    .run();
}

/**
 * Validates and uploads a binary `.pxz` / `.pxpack` archive to R2, then upserts metadata in D1.
 * @param {{ db: any, cartridgesBucket: any, creator: { id: string, displayName: string }, payload: Record<string, any>, binary?: Uint8Array|null, requireVerifiedEmail?: boolean }} opts
 * @returns {Promise<Record<string, any>>}
 */
export async function publishCatalogItem({
  db,
  cartridgesBucket,
  creator,
  payload,
  binary = null,
  requireVerifiedEmail = false,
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

  const pricing = resolvePricingFields(payload);
  const isMonetized =
    pricing.priceCents > 0 ||
    (pricing.pricingMode === 'pwyw' &&
      (pricing.minPriceCents > 0 || pricing.suggestedPriceCents > 0));
  await assertCreatorEmailVerified(db, creator.id, {
    isMonetized,
    requireVerifiedAll: requireVerifiedEmail,
  });

  const id = payload.id || `${itemType}-${slug}`;
  const now = new Date().toISOString();

  // Enforce listing ownership before allowing an update to an existing ID (prevents IDOR)
  const existing = await db
    .prepare(
      'SELECT id, creator_id, r2_key, sha256, size_bytes FROM catalog_items WHERE id = ? LIMIT 1'
    )
    .bind(id)
    .first();
  if (existing && existing.creator_id !== creator.id) {
    const err = new Error('You do not own this listing.');
    err.status = 403;
    throw err;
  }

  let r2Key = existing?.r2_key || null;
  let sha256 = existing?.sha256 || null;
  let sizeBytes = Number(existing?.size_bytes) || 0;

  if (binary) {
    const check = validatePxzBinary(binary);
    if (!check.valid) {
      throw new Error(check.error || 'Invalid archive.');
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

  const version =
    String(payload.version || '1.0.0')
      .trim()
      .slice(0, 32) || '1.0.0';
  const changelog = String(payload.changelog || '')
    .trim()
    .slice(0, 2000);
  const remixOfId = payload.remixOfId ? String(payload.remixOfId).trim().slice(0, 80) : null;

  await db
    .prepare(
      `INSERT INTO catalog_items (
        id, slug, item_type, title, category, description, creator_id, creator_name,
        universe_id, format, status, featured, price_cents, pricing_mode, suggested_price_cents,
        min_price_cents, currency, r2_key, sha256, size_bytes, version, remix_of_id,
        thumbnail_url, tags_json, metadata_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'usd', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        category = excluded.category,
        description = excluded.description,
        status = excluded.status,
        price_cents = excluded.price_cents,
        pricing_mode = excluded.pricing_mode,
        suggested_price_cents = excluded.suggested_price_cents,
        min_price_cents = excluded.min_price_cents,
        r2_key = COALESCE(excluded.r2_key, catalog_items.r2_key),
        sha256 = COALESCE(excluded.sha256, catalog_items.sha256),
        size_bytes = CASE WHEN excluded.size_bytes > 0 THEN excluded.size_bytes ELSE catalog_items.size_bytes END,
        version = excluded.version,
        remix_of_id = COALESCE(excluded.remix_of_id, catalog_items.remix_of_id),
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
      pricing.priceCents,
      pricing.pricingMode,
      pricing.suggestedPriceCents,
      pricing.minPriceCents,
      r2Key,
      sha256,
      sizeBytes,
      version,
      remixOfId,
      payload.thumbnailUrl || null,
      tagsJson,
      metadataJson,
      now,
      now
    )
    .run();

  await upsertReleaseRecord(db, {
    itemId: id,
    version,
    changelog: changelog || (existing ? 'Updated build' : 'Initial release'),
    r2Key,
    sha256,
    sizeBytes,
    creatorId: creator.id,
    now,
  });

  return getCatalogItem(db, id);
}

/**
 * Updates an existing catalog listing owned by the authenticated creator.
 * @param {{ db: any, creatorId: string, id: string, patch: Record<string, any> }} opts
 */
export async function updateCatalogItem({ db, creatorId, id, patch }) {
  const existing = await db
    .prepare('SELECT * FROM catalog_items WHERE id = ? LIMIT 1')
    .bind(id)
    .first();
  if (!existing) return { status: 404, body: { error: 'Listing not found.' } };
  if (existing.creator_id !== creatorId) {
    return { status: 403, body: { error: 'You do not own this listing.' } };
  }

  const title =
    patch?.title !== undefined
      ? String(patch.title).trim().slice(0, 120) || existing.title
      : existing.title;
  const description =
    patch?.description !== undefined
      ? String(patch.description).slice(0, 2000)
      : existing.description;
  const category =
    patch?.category !== undefined
      ? String(patch.category).trim().slice(0, 64) || existing.category
      : existing.category;
  const status =
    patch?.status === 'draft' ||
    patch?.status === 'published' ||
    patch?.status === 'unlisted' ||
    patch?.status === 'archived'
      ? patch.status
      : existing.status;

  const pricing = resolvePricingFields(patch, existing);
  const isMonetized =
    pricing.priceCents > 0 ||
    (pricing.pricingMode === 'pwyw' &&
      (pricing.minPriceCents > 0 || pricing.suggestedPriceCents > 0));
  try {
    await assertCreatorEmailVerified(db, creatorId, { isMonetized, requireVerifiedAll: false });
  } catch (err) {
    return { status: err.status || 403, body: { error: err.message, code: err.code } };
  }

  const tagsJson = Array.isArray(patch?.tags)
    ? JSON.stringify(patch.tags.slice(0, 12))
    : existing.tags_json;
  const now = new Date().toISOString();

  await db
    .prepare(
      `UPDATE catalog_items
       SET title = ?, description = ?, category = ?, status = ?, price_cents = ?, pricing_mode = ?, suggested_price_cents = ?, min_price_cents = ?, tags_json = ?, updated_at = ?
       WHERE id = ?`
    )
    .bind(
      title,
      description,
      category,
      status,
      pricing.priceCents,
      pricing.pricingMode,
      pricing.suggestedPriceCents,
      pricing.minPriceCents,
      tagsJson,
      now,
      id
    )
    .run();

  const listing = await getCatalogItem(db, id);
  return { status: 200, body: { listing } };
}

/**
 * Lists versioned releases & changelogs for a catalog item.
 * @param {any} db
 * @param {string} idOrSlug
 */
export async function listCatalogReleases(db, idOrSlug) {
  const item = await db
    .prepare('SELECT id FROM catalog_items WHERE id = ? OR slug = ? LIMIT 1')
    .bind(idOrSlug, idOrSlug)
    .first();
  if (!item) return null;
  const res = await db
    .prepare(
      `SELECT id, item_id, version, changelog, r2_key, sha256, size_bytes, created_by, created_at
       FROM catalog_releases WHERE item_id = ? ORDER BY created_at DESC LIMIT 50`
    )
    .bind(item.id)
    .all();
  return (res?.results || []).map(r => ({
    id: r.id,
    itemId: r.item_id,
    version: r.version,
    changelog: r.changelog || '',
    r2Key: r.r2_key || null,
    sha256: r.sha256 || null,
    sizeBytes: Number(r.size_bytes) || 0,
    createdBy: r.created_by,
    createdAt: r.created_at,
  }));
}

/**
 * Publishes a new versioned release with changelog and optional archive binary.
 * @param {{ db: any, cartridgesBucket?: any, creator: { id: string }, itemId: string, payload: Record<string, any>, binary?: Uint8Array|null }} opts
 */
export async function publishCatalogRelease({
  db,
  cartridgesBucket,
  creator,
  itemId,
  payload,
  binary = null,
}) {
  const existing = await db
    .prepare('SELECT * FROM catalog_items WHERE id = ? OR slug = ? LIMIT 1')
    .bind(itemId, itemId)
    .first();
  if (!existing) return { status: 404, body: { error: 'Listing not found.' } };
  if (existing.creator_id !== creator.id) {
    return { status: 403, body: { error: 'You do not own this listing.' } };
  }
  const version = String(payload?.version || '')
    .trim()
    .slice(0, 32);
  if (!version)
    return { status: 400, body: { error: 'A release version (e.g. 1.1.0) is required.' } };
  const changelog = String(payload?.changelog || '')
    .trim()
    .slice(0, 2000);

  let r2Key = existing.r2_key || null;
  let sha256 = existing.sha256 || null;
  let sizeBytes = Number(existing.size_bytes) || 0;
  if (binary) {
    const check = validatePxzBinary(binary);
    if (!check.valid) return { status: 400, body: { error: check.error || 'Invalid archive.' } };
    if (!cartridgesBucket) {
      return { status: 503, body: { error: 'R2 cartridge storage unavailable.' } };
    }
    sha256 = await sha256Hex(binary);
    sizeBytes = binary.byteLength;
    r2Key = `${existing.item_type}s/${existing.id}/${version}-${sha256.slice(0, 12)}${existing.format || '.pxz'}`;
    await cartridgesBucket.put(r2Key, binary, {
      httpMetadata: { contentType: 'application/octet-stream' },
      customMetadata: { itemId: existing.id, version, creatorId: creator.id, sha256 },
    });
  }

  const now = new Date().toISOString();
  await upsertReleaseRecord(db, {
    itemId: existing.id,
    version,
    changelog,
    r2Key,
    sha256,
    sizeBytes,
    creatorId: creator.id,
    now,
  });
  await db
    .prepare(
      `UPDATE catalog_items
       SET version = ?, r2_key = COALESCE(?, r2_key), sha256 = COALESCE(?, sha256),
           size_bytes = CASE WHEN ? > 0 THEN ? ELSE size_bytes END, updated_at = ?
       WHERE id = ?`
    )
    .bind(version, r2Key, sha256, sizeBytes, sizeBytes, now, existing.id)
    .run();

  const releases = await listCatalogReleases(db, existing.id);
  const release = releases?.find(r => r.version === version) || null;
  return { status: 201, body: { release, listing: await getCatalogItem(db, existing.id) } };
}

/**
 * Deletes an existing catalog listing owned by the authenticated creator (and removes R2 binary if present).
 * @param {{ db: any, cartridgesBucket?: any, creatorId: string, id: string }} opts
 */
export async function deleteCatalogItem({ db, cartridgesBucket, creatorId, id }) {
  const existing = await db
    .prepare('SELECT id, creator_id, r2_key FROM catalog_items WHERE id = ? LIMIT 1')
    .bind(id)
    .first();
  if (!existing) return { status: 404, body: { error: 'Listing not found.' } };
  if (existing.creator_id !== creatorId) {
    return { status: 403, body: { error: 'You do not own this listing.' } };
  }
  if (existing.r2_key && typeof cartridgesBucket?.delete === 'function') {
    await cartridgesBucket.delete(existing.r2_key).catch(() => {});
  }
  await db.prepare('DELETE FROM catalog_items WHERE id = ?').bind(id).run();
  return { status: 200, body: { ok: true, deleted: true, id } };
}

/**
 * Aggregates per-listing and overall creator analytics (downloads, plays, embeds, entitlements, PWYW, revenue).
 * @param {any} db
 * @param {{ id: string }} user
 */
export async function getCreatorAnalytics(db, user) {
  const [listingsRes, payoutsRes, entRes, remixRes] = await Promise.all([
    db
      .prepare('SELECT * FROM catalog_items WHERE creator_id = ? ORDER BY updated_at DESC')
      .bind(user.id)
      .all(),
    db
      .prepare('SELECT amount_cents, status FROM creator_payouts WHERE creator_id = ?')
      .bind(user.id)
      .all(),
    db
      .prepare(
        `SELECT e.item_id, e.source, e.paid_cents
         FROM user_entitlements e
         INNER JOIN catalog_items c ON c.id = e.item_id
         WHERE c.creator_id = ? AND e.status = 'active'`
      )
      .bind(user.id)
      .all(),
    db
      .prepare(
        `SELECT remix_of_id, COUNT(*) AS cnt
         FROM catalog_items
         WHERE remix_of_id IN (SELECT id FROM catalog_items WHERE creator_id = ?)
         GROUP BY remix_of_id`
      )
      .bind(user.id)
      .all(),
  ]);

  const listings = (listingsRes?.results || []).map(serializeCatalogRow);
  const entByItem = new Map();
  let totalEntitlements = 0;
  let pwywRevenueCents = 0;
  for (const row of entRes?.results || []) {
    totalEntitlements += 1;
    const entry = entByItem.get(row.item_id) || { entitlements: 0, paidCents: 0 };
    entry.entitlements += 1;
    entry.paidCents += Number(row.paid_cents) || 0;
    entByItem.set(row.item_id, entry);
    if (row.source === 'pwyw') pwywRevenueCents += Number(row.paid_cents) || 0;
  }
  const remixByItem = new Map(
    (remixRes?.results || []).map(r => [r.remix_of_id, Number(r.cnt) || 0])
  );
  const netCreatorRevenueCents = (payoutsRes?.results || [])
    .filter(p => p.status !== 'reversed')
    .reduce((sum, p) => sum + (Number(p.amount_cents) || 0), 0);
  const totalRevenueCents = Math.round(netCreatorRevenueCents / 0.9);

  const items = listings.map(l => ({
    id: l.id,
    slug: l.slug,
    title: l.title,
    version: l.version,
    pricingMode: l.pricingMode,
    priceCents: l.priceCents,
    downloads: l.downloadCount,
    entitlements: entByItem.get(l.id)?.entitlements || 0,
    grossRevenueCents: entByItem.get(l.id)?.paidCents || 0,
    remixes: remixByItem.get(l.id) || 0,
    ratingAvg: l.ratingAvg,
    ratingCount: l.ratingCount,
  }));

  return {
    totals: {
      listingCount: listings.length,
      totalDownloads: listings.reduce((s, l) => s + l.downloadCount, 0),
      totalEntitlements,
      totalRemixes: items.reduce((s, i) => s + i.remixes, 0),
      pwywRevenueCents,
      totalRevenueCents,
      netCreatorRevenueCents,
      platformFeeBps: 1000,
    },
    items,
  };
}

/**
 * Aggregates the authenticated creator's profile, listings, revenue stats, and purchased items.
 * @param {any} db
 * @param {{ id: string }} user
 */
export async function getCreatorDashboard(db, user) {
  const userRow = await db
    .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
    .bind(user.id)
    .first();
  const [listingsRes, payoutsRes, ordersRes, entRes] = await Promise.all([
    db
      .prepare('SELECT * FROM catalog_items WHERE creator_id = ? ORDER BY updated_at DESC')
      .bind(user.id)
      .all(),
    db
      .prepare('SELECT amount_cents, status FROM creator_payouts WHERE creator_id = ?')
      .bind(user.id)
      .all(),
    db
      .prepare("SELECT items_json FROM orders WHERE user_id = ? AND status = 'fulfilled'")
      .bind(user.id)
      .all(),
    db
      .prepare(
        `SELECT e.item_id, c.title, c.format, c.version, e.source, e.granted_at
         FROM user_entitlements e
         INNER JOIN catalog_items c ON c.id = e.item_id
         WHERE e.user_id = ? AND e.status = 'active'`
      )
      .bind(user.id)
      .all(),
  ]);

  const listings = (listingsRes?.results || []).map(serializeCatalogRow);
  const netCreatorRevenueCents = (payoutsRes?.results || [])
    .filter(p => p.status !== 'reversed')
    .reduce((sum, p) => sum + (Number(p.amount_cents) || 0), 0);
  const totalRevenueCents = Math.round(netCreatorRevenueCents / 0.9);
  const purchasedMap = new Map();
  for (const row of entRes?.results || []) {
    purchasedMap.set(row.item_id, {
      id: row.item_id,
      title: row.title,
      format: row.format,
      version: row.version,
      source: row.source,
      grantedAt: row.granted_at,
    });
  }
  for (const row of ordersRes?.results || []) {
    try {
      for (const item of JSON.parse(row.items_json || '[]')) {
        if (item?.id && !purchasedMap.has(item.id)) purchasedMap.set(item.id, item);
      }
    } catch {
      // ignore malformed order JSON
    }
  }

  return {
    profile: userRow
      ? {
          id: userRow.id,
          email: userRow.email,
          username: userRow.username,
          displayName: userRow.display_name,
          studioName: userRow.studio_name || '',
          bio: userRow.bio || '',
          role: userRow.role,
          emailVerified: Boolean(userRow.email_verified),
          purchasedItemIds: Array.from(purchasedMap.keys()),
        }
      : null,
    stats: {
      listingCount: listings.length,
      totalDownloads: listings.reduce((sum, l) => sum + (Number(l.downloadCount) || 0), 0),
      totalRevenueCents,
      netCreatorRevenueCents,
      platformFeeBps: 1000,
    },
    listings,
    purchasedItems: Array.from(purchasedMap.values()),
  };
}
