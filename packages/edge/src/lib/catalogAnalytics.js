/**
 * Creator analytics and dashboard aggregation for D1 catalog items, payouts, and entitlements.
 */
import { serializeCatalogRow } from './catalogCore.js';

/**
 * Aggregates per-listing and overall creator analytics (downloads, plays, entitlements, PWYW, revenue).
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

  const listings = (listingsRes?.results || []).map(r => serializeCatalogRow(r));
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
    plays: l.playCount,
    downloads: l.downloadCount,
    favorites: l.favoriteCount,
    entitlements: entByItem.get(l.id)?.entitlements || 0,
    grossRevenueCents: entByItem.get(l.id)?.paidCents || 0,
    remixes: remixByItem.get(l.id) || 0,
    ratingAvg: l.ratingAvg,
    ratingCount: l.ratingCount,
  }));

  return {
    totals: {
      listingCount: listings.length,
      totalPlays: listings.reduce((s, l) => s + l.playCount, 0),
      totalDownloads: listings.reduce((s, l) => s + l.downloadCount, 0),
      totalFavorites: listings.reduce((s, l) => s + l.favoriteCount, 0),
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

  const listings = (listingsRes?.results || []).map(r => serializeCatalogRow(r));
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
      totalPlays: listings.reduce((sum, l) => sum + (Number(l.playCount) || 0), 0),
      totalDownloads: listings.reduce((sum, l) => sum + (Number(l.downloadCount) || 0), 0),
      totalRevenueCents,
      netCreatorRevenueCents,
      platformFeeBps: 1000,
    },
    listings,
    purchasedItems: Array.from(purchasedMap.values()),
  };
}
