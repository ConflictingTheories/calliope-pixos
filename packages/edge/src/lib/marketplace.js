/**
 * Marketplace Reviews, Remix Lineage, Trust & Safety Moderation Reports,
 * and Pixoverse Inter-Cartridge Portal Directory (D1-backed).
 */

/**
 * Lists reviews for a catalog item.
 * @param {any} db
 * @param {string} itemId
 */
export async function listItemReviews(db, itemId) {
  const res = await db
    .prepare(
      `SELECT id, item_id, user_id, username, rating, comment, created_at, updated_at
       FROM catalog_reviews WHERE item_id = ? ORDER BY updated_at DESC LIMIT 100`
    )
    .bind(itemId)
    .all();
  return (res?.results || []).map(r => ({
    id: r.id,
    itemId: r.item_id,
    userId: r.user_id,
    username: r.username,
    rating: Number(r.rating) || 0,
    comment: r.comment || '',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

/**
 * Upserts a user's 1..5 star review on a published catalog item and updates aggregate rating counters.
 * @param {any} db
 * @param {{ id: string, displayName?: string }} user
 * @param {string} itemId
 * @param {{ rating: number, comment?: string }} body
 */
export async function upsertItemReview(db, user, itemId, body) {
  const rating = Math.round(Number(body?.rating));
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    return { status: 400, body: { error: 'Rating must be an integer between 1 and 5.' } };
  }
  const comment = String(body?.comment || '')
    .trim()
    .slice(0, 1500);
  const item = await db
    .prepare('SELECT id FROM catalog_items WHERE id = ? OR slug = ? LIMIT 1')
    .bind(itemId, itemId)
    .first();
  if (!item) return { status: 404, body: { error: 'Catalog item not found.' } };

  const existing = await db
    .prepare('SELECT id, rating FROM catalog_reviews WHERE item_id = ? AND user_id = ? LIMIT 1')
    .bind(item.id, user.id)
    .first();
  const now = new Date().toISOString();

  if (existing) {
    const delta = rating - (Number(existing.rating) || 0);
    await db
      .prepare('UPDATE catalog_reviews SET rating = ?, comment = ?, updated_at = ? WHERE id = ?')
      .bind(rating, comment, now, existing.id)
      .run();
    await db
      .prepare('UPDATE catalog_items SET rating_sum = rating_sum + ? WHERE id = ?')
      .bind(delta, item.id)
      .run();
    return {
      status: 200,
      body: {
        review: {
          id: existing.id,
          itemId: item.id,
          userId: user.id,
          username: user.displayName || 'Player',
          rating,
          comment,
          updatedAt: now,
        },
      },
    };
  }

  const id = `rev_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  await db
    .prepare(
      `INSERT INTO catalog_reviews (id, item_id, user_id, username, rating, comment, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(id, item.id, user.id, user.displayName || 'Player', rating, comment, now, now)
    .run();
  await db
    .prepare(
      'UPDATE catalog_items SET rating_sum = rating_sum + ?, rating_count = rating_count + 1 WHERE id = ?'
    )
    .bind(rating, item.id)
    .run();

  return {
    status: 201,
    body: {
      review: {
        id,
        itemId: item.id,
        userId: user.id,
        username: user.displayName || 'Player',
        rating,
        comment,
        createdAt: now,
        updatedAt: now,
      },
    },
  };
}

/**
 * Lists published cartridges forked/remixed from `parentItemId`.
 * @param {any} db
 * @param {string} parentItemId
 */
export async function listItemRemixes(db, parentItemId) {
  const res = await db
    .prepare(
      `SELECT id, slug, title, creator_id, creator_name, version, download_count, created_at
       FROM catalog_items
       WHERE remix_of_id = ? AND status = 'published'
       ORDER BY download_count DESC, created_at DESC LIMIT 50`
    )
    .bind(parentItemId)
    .all();
  return (res?.results || []).map(r => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    creatorId: r.creator_id,
    creatorName: r.creator_name,
    version: r.version || '1.0.0',
    downloadCount: Number(r.download_count) || 0,
    createdAt: r.created_at,
  }));
}

/**
 * Submits a trust & safety moderation report into D1.
 * @param {any} db
 * @param {{ id: string }} user
 * @param {{ targetType: string, targetId: string, reason: string, details?: string }} body
 */
export async function createModerationReport(db, user, body) {
  const targetType = String(body?.targetType || '').trim();
  const targetId = String(body?.targetId || '').trim();
  const reason = String(body?.reason || '')
    .trim()
    .slice(0, 120);
  const details = String(body?.details || '')
    .trim()
    .slice(0, 2000);

  if (!['catalog_item', 'review', 'universe', 'user'].includes(targetType)) {
    return { status: 400, body: { error: 'Invalid targetType.' } };
  }
  if (!targetId || !reason) {
    return { status: 400, body: { error: 'targetId and reason are required.' } };
  }
  const id = `rep_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO moderation_reports (id, target_type, target_id, reporter_id, reason, details, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?)`
    )
    .bind(id, targetType, targetId, user.id, reason, details, now, now)
    .run();
  return {
    status: 201,
    body: { report: { id, targetType, targetId, reason, status: 'open', createdAt: now } },
  };
}

/**
 * Lists moderation reports for admin review.
 * @param {any} db
 * @param {string} [status='open']
 */
export async function listModerationReports(db, status = 'open') {
  const res = await db
    .prepare(
      `SELECT id, target_type, target_id, reporter_id, reason, details, status, created_at, updated_at
       FROM moderation_reports WHERE status = ? ORDER BY created_at DESC LIMIT 100`
    )
    .bind(status)
    .all();
  return (res?.results || []).map(r => ({
    id: r.id,
    targetType: r.target_type,
    targetId: r.target_id,
    reporterId: r.reporter_id,
    reason: r.reason,
    details: r.details,
    status: r.status,
    createdAt: r.created_at,
  }));
}

/**
 * Resolves or dismisses a moderation report and optionally executes a moderation action
 * (`archive_item` for catalog_items or `delete_review` for reviews).
 * @param {any} db
 * @param {string} reportId
 * @param {{ status?: string, action?: string }} body
 */
export async function resolveModerationReport(db, reportId, body) {
  const nextStatus = String(body?.status || 'resolved').trim();
  const action = String(body?.action || 'none').trim();
  if (!['resolved', 'dismissed', 'actioned'].includes(nextStatus)) {
    return { status: 400, body: { error: 'status must be resolved, dismissed, or actioned.' } };
  }
  if (!['none', 'archive_item', 'delete_review'].includes(action)) {
    return { status: 400, body: { error: 'Invalid moderation action.' } };
  }

  const report = await db
    .prepare('SELECT * FROM moderation_reports WHERE id = ? LIMIT 1')
    .bind(reportId)
    .first();
  if (!report) {
    return { status: 404, body: { error: 'Moderation report not found.' } };
  }

  const now = new Date().toISOString();
  let actionApplied = 'none';

  if (action === 'archive_item' && report.target_type === 'catalog_item') {
    await db
      .prepare(
        "UPDATE catalog_items SET status = 'archived', featured = 0, updated_at = ? WHERE id = ?"
      )
      .bind(now, report.target_id)
      .run();
    actionApplied = 'archive_item';
  } else if (action === 'delete_review' && report.target_type === 'review') {
    const rev = await db
      .prepare('SELECT id, item_id, rating FROM catalog_reviews WHERE id = ? LIMIT 1')
      .bind(report.target_id)
      .first();
    if (rev) {
      await db.prepare('DELETE FROM catalog_reviews WHERE id = ?').bind(rev.id).run();
      await db
        .prepare(
          'UPDATE catalog_items SET rating_sum = MAX(0, rating_sum - ?), rating_count = MAX(0, rating_count - 1) WHERE id = ?'
        )
        .bind(Number(rev.rating) || 0, rev.item_id)
        .run();
      actionApplied = 'delete_review';
    }
  }

  await db
    .prepare('UPDATE moderation_reports SET status = ?, updated_at = ? WHERE id = ?')
    .bind(nextStatus, now, reportId)
    .run();

  return {
    status: 200,
    body: {
      report: {
        id: report.id,
        targetType: report.target_type,
        targetId: report.target_id,
        status: nextStatus,
        actionApplied,
        updatedAt: now,
      },
    },
  };
}

/**
 * Lists inter-cartridge Pixoverse portals registered for a Shared Universe.
 * @param {any} db
 * @param {string} slugOrId
 */
export async function listUniversePortals(db, slugOrId) {
  const uni = await db
    .prepare('SELECT id, slug, name FROM universes WHERE id = ? OR slug = ? LIMIT 1')
    .bind(slugOrId, slugOrId)
    .first();
  if (!uni) return { status: 404, body: { error: 'Universe not found.' } };
  const res = await db
    .prepare(
      `SELECT id, universe_id, source_item_id, source_portal_id, target_item_id, target_zone_id, transfer_keys_json, created_by, created_at
       FROM universe_portals WHERE universe_id = ? ORDER BY created_at DESC LIMIT 100`
    )
    .bind(uni.id)
    .all();
  return {
    status: 200,
    body: {
      universe: { id: uni.id, slug: uni.slug, name: uni.name },
      portals: (res?.results || []).map(p => {
        let transferKeys = [];
        try {
          transferKeys = JSON.parse(p.transfer_keys_json || '[]');
        } catch {
          transferKeys = [];
        }
        return {
          id: p.id,
          universeId: p.universe_id,
          sourceItemId: p.source_item_id,
          sourcePortalId: p.source_portal_id,
          targetItemId: p.target_item_id,
          targetZoneId: p.target_zone_id,
          uri: `pxz://${uni.slug}/${p.target_item_id}#${p.target_zone_id}`,
          transferKeys,
          createdBy: p.created_by,
          createdAt: p.created_at,
        };
      }),
    },
  };
}

/**
 * Registers an inter-cartridge Pixoverse portal linking two cartridges inside a Shared Universe.
 * @param {any} db
 * @param {{ id: string }} user
 * @param {string} slugOrId
 * @param {{ sourceItemId: string, sourcePortalId?: string, targetItemId: string, targetZoneId?: string, transferKeys?: string[] }} body
 */
export async function registerUniversePortal(db, user, slugOrId, body) {
  const uni = await db
    .prepare('SELECT id, slug FROM universes WHERE id = ? OR slug = ? LIMIT 1')
    .bind(slugOrId, slugOrId)
    .first();
  if (!uni) return { status: 404, body: { error: 'Universe not found.' } };

  const sourceItemId = String(body?.sourceItemId || '').trim();
  const targetItemId = String(body?.targetItemId || '').trim();
  const sourcePortalId = String(body?.sourcePortalId || 'portal_main')
    .trim()
    .slice(0, 64);
  const targetZoneId = String(body?.targetZoneId || 'main')
    .trim()
    .slice(0, 64);
  const transferKeys = Array.isArray(body?.transferKeys)
    ? body.transferKeys
        .map(k => String(k).trim())
        .filter(Boolean)
        .slice(0, 16)
    : [];

  if (!sourceItemId || !targetItemId) {
    return { status: 400, body: { error: 'sourceItemId and targetItemId are required.' } };
  }

  const id = `prt_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO universe_portals (id, universe_id, source_item_id, source_portal_id, target_item_id, target_zone_id, transfer_keys_json, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      uni.id,
      sourceItemId,
      sourcePortalId,
      targetItemId,
      targetZoneId,
      JSON.stringify(transferKeys),
      user.id,
      now
    )
    .run();

  return {
    status: 201,
    body: {
      portal: {
        id,
        universeId: uni.id,
        sourceItemId,
        sourcePortalId,
        targetItemId,
        targetZoneId,
        uri: `pxz://${uni.slug}/${targetItemId}#${targetZoneId}`,
        transferKeys,
        createdAt: now,
      },
    },
  };
}
