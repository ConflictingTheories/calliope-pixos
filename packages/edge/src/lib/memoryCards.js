/**
 * R2 + D1 Memory Card (.pxa) Cloud Locker with optimistic ETag concurrency control.
 * Prevents multi-device save overwrites (desktop vs mobile) via `If-Match` revision checks.
 */
import { sha256Hex } from './crypto.js';

const MAX_CARD_BYTES = 16 * 1024 * 1024; // 16 MB per .pxa Memory Card

/**
 * Lists a user's cloud-synced `.pxa` Memory Cards from D1.
 * @param {any} db
 * @param {string} userId
 */
export async function listUserMemoryCards(db, userId) {
  const res = await db
    .prepare(
      'SELECT card_id, label, revision, etag, size_bytes, sha256, updated_at FROM memory_cards WHERE user_id = ? ORDER BY updated_at DESC'
    )
    .bind(userId)
    .all();
  return (res?.results || []).map(row => ({
    cardId: row.card_id,
    label: row.label,
    revision: Number(row.revision) || 1,
    etag: row.etag,
    sizeBytes: Number(row.size_bytes) || 0,
    sha256: row.sha256,
    updatedAt: row.updated_at,
  }));
}

/**
 * Stores a `.pxa` binary archive in R2 and updates its D1 metadata row with ETag concurrency control.
 * If `ifMatch` is provided and does not match the current ETag, returns 412 Precondition Failed.
 * @param {{ db: any, bucket: any, userId: string, cardId: string, label?: string, bytes: Uint8Array, ifMatch?: string|null }} opts
 */
export async function putUserMemoryCard({
  db,
  bucket,
  userId,
  cardId,
  label = 'Memory Card',
  bytes,
  ifMatch = null,
}) {
  const safeCardId = String(cardId || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  if (!safeCardId) return { status: 400, body: { error: 'Invalid cardId.' } };
  if (!bytes || bytes.byteLength === 0 || bytes.byteLength > MAX_CARD_BYTES) {
    return {
      status: 400,
      body: { error: `Memory card must be between 1 byte and ${MAX_CARD_BYTES} bytes.` },
    };
  }

  const existing = await db
    .prepare(
      'SELECT id, revision, etag FROM memory_cards WHERE user_id = ? AND card_id = ? LIMIT 1'
    )
    .bind(userId, safeCardId)
    .first();

  if (ifMatch && existing && existing.etag !== ifMatch.replace(/^"|"$/g, '')) {
    return {
      status: 412,
      body: {
        error: 'Memory card has a newer revision in the cloud. Pull before pushing.',
        currentRevision: Number(existing.revision) || 1,
        currentEtag: existing.etag,
      },
    };
  }

  const sha256 = await sha256Hex(bytes);
  const nextRevision = (Number(existing?.revision) || 0) + 1;
  const etag = `v${nextRevision}-${sha256.slice(0, 12)}`;
  const r2Key = `cards/${userId}/${safeCardId}.pxa`;
  const now = new Date().toISOString();

  await bucket.put(r2Key, bytes, {
    httpMetadata: { contentType: 'application/octet-stream' },
    customMetadata: { userId, cardId: safeCardId, revision: String(nextRevision), sha256 },
  });

  if (existing) {
    await db
      .prepare(
        `UPDATE memory_cards SET label = ?, revision = ?, etag = ?, r2_key = ?, size_bytes = ?, sha256 = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(label, nextRevision, etag, r2Key, bytes.byteLength, sha256, now, existing.id)
      .run();
  } else {
    const id = `mc_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    await db
      .prepare(
        `INSERT INTO memory_cards (id, user_id, card_id, label, revision, etag, r2_key, size_bytes, sha256, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(id, userId, safeCardId, label, nextRevision, etag, r2Key, bytes.byteLength, sha256, now)
      .run();
  }

  return {
    status: 200,
    headers: { ETag: `"${etag}"` },
    body: {
      ok: true,
      cardId: safeCardId,
      revision: nextRevision,
      etag,
      sizeBytes: bytes.byteLength,
      sha256,
      updatedAt: now,
    },
  };
}

/**
 * Streams a user's `.pxa` binary archive from R2 with `ETag` and `X-Pixos-Revision` headers.
 * @param {{ db: any, bucket: any, userId: string, cardId: string }} opts
 */
export async function getUserMemoryCard({ db, bucket, userId, cardId }) {
  const row = await db
    .prepare(
      'SELECT card_id, revision, etag, r2_key, sha256 FROM memory_cards WHERE user_id = ? AND card_id = ? LIMIT 1'
    )
    .bind(userId, cardId)
    .first();
  if (!row) {
    return new Response(JSON.stringify({ error: 'Memory card not found.' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
  const obj = await bucket.get(row.r2_key);
  if (!obj) {
    return new Response(JSON.stringify({ error: 'Memory card archive missing in R2.' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
  return new Response(obj.body, {
    status: 200,
    headers: {
      'Content-Type': 'application/octet-stream',
      ETag: `"${row.etag}"`,
      'X-Pixos-Revision': String(row.revision),
      'X-Pixos-Sha256': row.sha256,
      'Cache-Control': 'private, no-store',
    },
  });
}

/**
 * Deletes a user's `.pxa` Memory Card from R2 and D1.
 * @param {{ db: any, bucket: any, userId: string, cardId: string }} opts
 */
export async function deleteUserMemoryCard({ db, bucket, userId, cardId }) {
  const row = await db
    .prepare('SELECT id, r2_key FROM memory_cards WHERE user_id = ? AND card_id = ? LIMIT 1')
    .bind(userId, cardId)
    .first();
  if (!row) return { status: 404, body: { error: 'Memory card not found.' } };
  if (row.r2_key && typeof bucket?.delete === 'function') {
    await bucket.delete(row.r2_key).catch(() => {});
  }
  await db.prepare('DELETE FROM memory_cards WHERE id = ?').bind(row.id).run();
  return { status: 200, body: { ok: true, deleted: true, cardId } };
}
