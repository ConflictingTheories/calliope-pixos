/**
 * Cloudflare D1 Player Data, Cloud Saves, Shared Universes & Daily Challenges service.
 * Powers `/api/saves/*`, `/api/community/*`, and `/api/challenges/*` on the Edge Worker.
 */
import { sha256Hex } from './crypto.js';

const MAX_SAVE_BYTES = 2 * 1024 * 1024; // 2 MB JSON save cap per slot

const DEFAULT_ANNOUNCEMENTS = [
  {
    id: 'ann-v11-launch',
    tag: 'Release',
    date: '2026-12-18',
    title: 'PixoSpritz 1.1.0 — Unified 2.5HD Edge Ecosystem',
    summary:
      'D1 + R2 cloud saves, portable .pxa Memory Cards, 90% creator revenue share, and turnkey WebGL2 2.5HD lighting.',
  },
];

const DEFAULT_TUTORIALS = [
  {
    id: 'tut-mental-models',
    level: 'Beginner',
    duration: '8 min',
    category: 'Foundations',
    title: 'PixoSpritz Mental Models & 2.5HD Dioramas',
    summary: 'How zones, tilesets, lights, SpritzCut timelines, and .pxz cartridges fit together.',
    href: 'docs.html?topic=mental-models',
  },
  {
    id: 'tut-cutscenes',
    level: 'Intermediate',
    duration: '12 min',
    category: 'Storytelling',
    title: 'Directing SpritzCut 2.0 Cutscenes & Pixel VFX',
    summary: 'Choreograph camera rails, branching dialogue, subtitles, and spell bursts.',
    href: 'docs.html?topic=cutscenes-vfx',
  },
];

function sanitizeKey(raw, maxLen = 64) {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, maxLen);
}

/**
 * Lists all cloud save slots for a user and game from D1.
 * @param {any} db
 * @param {string} userId
 * @param {string} gameId
 */
export async function listCloudSaves(db, userId, gameId) {
  const safeGameId = sanitizeKey(gameId);
  if (!safeGameId) return { status: 400, body: { error: 'Invalid gameId.' } };
  const res = await db
    .prepare(
      `SELECT slot_id, revision, etag, size_bytes, updated_at
       FROM cloud_saves WHERE user_id = ? AND game_id = ? ORDER BY updated_at DESC`
    )
    .bind(userId, safeGameId)
    .all();
  return {
    status: 200,
    body: {
      gameId: safeGameId,
      saves: (res?.results || []).map(row => ({
        slotId: row.slot_id,
        revision: Number(row.revision) || 1,
        etag: row.etag,
        sizeBytes: Number(row.size_bytes) || 0,
        updatedAt: row.updated_at,
      })),
    },
  };
}

/**
 * Fetches a single cloud save slot from D1 with ETag headers.
 * @param {any} db
 * @param {string} userId
 * @param {string} gameId
 * @param {string} slotId
 */
export async function getCloudSave(db, userId, gameId, slotId) {
  const safeGameId = sanitizeKey(gameId);
  const safeSlotId = sanitizeKey(slotId);
  if (!safeGameId || !safeSlotId) {
    return { status: 400, body: { error: 'Invalid gameId or slotId.' } };
  }
  const row = await db
    .prepare(
      `SELECT slot_id, revision, etag, data_json, size_bytes, updated_at
       FROM cloud_saves WHERE user_id = ? AND game_id = ? AND slot_id = ? LIMIT 1`
    )
    .bind(userId, safeGameId, safeSlotId)
    .first();
  if (!row) return { status: 404, body: { error: 'Cloud save not found.' } };

  let data = null;
  try {
    data = row.data_json ? JSON.parse(row.data_json) : null;
  } catch {
    data = null;
  }
  return {
    status: 200,
    headers: { ETag: `"${row.etag}"`, 'X-Pixos-Revision': String(row.revision) },
    body: {
      gameId: safeGameId,
      slotId: row.slot_id,
      revision: Number(row.revision) || 1,
      etag: row.etag,
      sizeBytes: Number(row.size_bytes) || 0,
      updatedAt: row.updated_at,
      data,
    },
  };
}

/**
 * Upserts a cloud save slot in D1 with optimistic ETag concurrency control (`If-Match`).
 * @param {{ db: any, userId: string, gameId: string, slotId: string, payload: unknown, ifMatch?: string|null }} opts
 */
export async function putCloudSave({ db, userId, gameId, slotId, payload, ifMatch = null }) {
  const safeGameId = sanitizeKey(gameId);
  const safeSlotId = sanitizeKey(slotId);
  if (!safeGameId || !safeSlotId) {
    return { status: 400, body: { error: 'Invalid gameId or slotId.' } };
  }

  const serialized = JSON.stringify(payload ?? {});
  const sizeBytes = new TextEncoder().encode(serialized).byteLength;
  if (sizeBytes > MAX_SAVE_BYTES) {
    return { status: 413, body: { error: `Cloud save exceeds ${MAX_SAVE_BYTES} byte limit.` } };
  }

  const existing = await db
    .prepare(
      'SELECT id, revision, etag FROM cloud_saves WHERE user_id = ? AND game_id = ? AND slot_id = ? LIMIT 1'
    )
    .bind(userId, safeGameId, safeSlotId)
    .first();

  if (ifMatch && existing && existing.etag !== ifMatch.replace(/^"|"$/g, '')) {
    return {
      status: 412,
      body: {
        error: 'Cloud save has a newer revision. Pull before pushing.',
        currentRevision: Number(existing.revision) || 1,
        currentEtag: existing.etag,
      },
    };
  }

  const digest = await sha256Hex(serialized);
  const nextRevision = (Number(existing?.revision) || 0) + 1;
  const etag = `s${nextRevision}-${digest.slice(0, 12)}`;
  const now = new Date().toISOString();

  if (existing) {
    await db
      .prepare(
        `UPDATE cloud_saves SET revision = ?, etag = ?, data_json = ?, size_bytes = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(nextRevision, etag, serialized, sizeBytes, now, existing.id)
      .run();
  } else {
    const id = `sav_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    await db
      .prepare(
        `INSERT INTO cloud_saves (id, user_id, game_id, slot_id, revision, etag, data_json, size_bytes, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(id, userId, safeGameId, safeSlotId, nextRevision, etag, serialized, sizeBytes, now)
      .run();
  }

  return {
    status: 200,
    headers: { ETag: `"${etag}"`, 'X-Pixos-Revision': String(nextRevision) },
    body: {
      ok: true,
      gameId: safeGameId,
      slotId: safeSlotId,
      revision: nextRevision,
      etag,
      sizeBytes,
      updatedAt: now,
    },
  };
}

/**
 * Deletes a cloud save slot in D1.
 * @param {any} db
 * @param {string} userId
 * @param {string} gameId
 * @param {string} slotId
 */
export async function deleteCloudSave(db, userId, gameId, slotId) {
  const safeGameId = sanitizeKey(gameId);
  const safeSlotId = sanitizeKey(slotId);
  if (!safeGameId || !safeSlotId) {
    return { status: 400, body: { error: 'Invalid gameId or slotId.' } };
  }
  await db
    .prepare('DELETE FROM cloud_saves WHERE user_id = ? AND game_id = ? AND slot_id = ?')
    .bind(userId, safeGameId, safeSlotId)
    .run();
  return { status: 200, body: { ok: true, deleted: true } };
}

/**
 * Lists active Shared Universes from D1.
 * @param {any} db
 */
export async function listUniverses(db) {
  const res = await db
    .prepare(
      "SELECT id, slug, name, description, owner_id, status, metadata_json, created_at, updated_at FROM universes WHERE status = 'active' ORDER BY created_at DESC LIMIT 100"
    )
    .all();
  return (res?.results || []).map(row => {
    let meta = {};
    try {
      meta = JSON.parse(row.metadata_json || '{}');
    } catch {
      meta = {};
    }
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      tagline: meta.tagline || row.description || '',
      description: row.description || '',
      ownerId: row.owner_id,
      curator: meta.curator || 'PixoSpritz Community',
      license: meta.license || 'Open Pixoverse',
      tags: Array.isArray(meta.tags) ? meta.tags : [],
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  });
}

/**
 * Creates a Shared Universe in D1.
 * @param {any} db
 * @param {{ id: string, displayName: string }} user
 * @param {Record<string, any>} body
 */
export async function createUniverse(db, user, body) {
  const name = String(body?.name || '').trim();
  if (!name || name.length > 80) {
    return { status: 400, body: { error: 'Universe name is required (max 80 chars).' } };
  }
  const slug = String(body?.slug || name)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (!slug) return { status: 400, body: { error: 'Valid slug is required.' } };

  const existing = await db
    .prepare('SELECT id FROM universes WHERE slug = ? LIMIT 1')
    .bind(slug)
    .first();
  if (existing)
    return { status: 409, body: { error: 'A universe with that slug already exists.' } };

  const id = `uni_${slug}`;
  const now = new Date().toISOString();
  const description = String(body?.description || body?.tagline || '').slice(0, 1000);
  const metadata = {
    curator: user.displayName || 'Creator',
    license: String(body?.license || 'Open Pixoverse').slice(0, 64),
    tagline: String(body?.tagline || description).slice(0, 240),
    tags: Array.isArray(body?.tags) ? body.tags.slice(0, 8) : [],
  };

  await db
    .prepare(
      `INSERT INTO universes (id, slug, name, description, owner_id, status, metadata_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?)`
    )
    .bind(id, slug, name, description, user.id, JSON.stringify(metadata), now, now)
    .run();

  return {
    status: 201,
    body: {
      universe: {
        id,
        slug,
        name,
        description,
        ownerId: user.id,
        ...metadata,
        createdAt: now,
        updatedAt: now,
      },
    },
  };
}

/**
 * Returns today's daily challenge definition and top leaderboard runs from D1.
 * @param {any} db
 */
export async function getDailyChallenge(db) {
  const dayKey = new Date().toISOString().slice(0, 10);
  const challengeId = `daily-${dayKey}`;
  const res = await db
    .prepare(
      `SELECT r.id, r.user_id, r.score, r.duration_ms, r.created_at, u.username, u.display_name
       FROM challenge_runs r
       LEFT JOIN users u ON u.id = r.user_id
       WHERE r.challenge_id = ?
       ORDER BY r.score DESC, r.duration_ms ASC
       LIMIT 25`
    )
    .bind(challengeId)
    .all();

  return {
    challengeId,
    date: dayKey,
    title: `Daily 2.5HD Trial — ${dayKey}`,
    leaderboard: (res?.results || []).map((row, idx) => ({
      rank: idx + 1,
      runId: row.id,
      userId: row.user_id,
      username: row.username || 'player',
      displayName: row.display_name || row.username || 'Player',
      score: Number(row.score) || 0,
      durationMs: Number(row.duration_ms) || 0,
      createdAt: row.created_at,
    })),
  };
}

/**
 * Submits a daily challenge run into D1.
 * @param {any} db
 * @param {{ id: string }} user
 * @param {Record<string, any>} body
 */
export async function submitDailyChallenge(db, user, body) {
  const dayKey = new Date().toISOString().slice(0, 10);
  const challengeId = sanitizeKey(body?.challengeId || `daily-${dayKey}`) || `daily-${dayKey}`;
  const score = Math.max(0, Math.min(10_000_000, Math.round(Number(body?.score) || 0)));
  const durationMs = Math.max(100, Math.min(86_400_000, Math.round(Number(body?.durationMs) || 0)));
  const id = `run_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const now = new Date().toISOString();
  const metadataJson = JSON.stringify(
    body?.metadata && typeof body.metadata === 'object' ? body.metadata : {}
  );

  await db
    .prepare(
      `INSERT INTO challenge_runs (id, challenge_id, user_id, score, duration_ms, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(id, challengeId, user.id, score, durationMs, metadataJson, now)
    .run();

  return {
    status: 201,
    body: {
      ok: true,
      run: { id, challengeId, userId: user.id, score, durationMs, createdAt: now },
    },
  };
}

export function listCommunityAnnouncements() {
  return DEFAULT_ANNOUNCEMENTS;
}

export function listCommunityTutorials() {
  return DEFAULT_TUTORIALS;
}
