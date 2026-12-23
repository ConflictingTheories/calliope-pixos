/**
 * Cloudflare D1 Multiplayer Lobby Directory Service
 * Provides public lobby discovery, private join-code lookup, heartbeat/capacity updates,
 * and automatic TTL expiration paired with ZoneRoomDO WebSocket rooms.
 */

const LOBBY_TTL_MS = 30 * 60 * 1000; // 30 minutes without heartbeat
const MAX_LOBBY_PLAYERS = 64;

function generateJoinCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

function serializeLobby(row) {
  return {
    id: row.id,
    zoneId: row.zone_id,
    gameId: row.game_id,
    title: row.title,
    hostId: row.host_id,
    hostName: row.host_name || '',
    joinCode: row.join_code || null,
    isPublic: Boolean(row.is_public),
    playerCount: Number(row.player_count) || 0,
    maxPlayers: Number(row.max_players) || 16,
    status: row.status || 'open',
    wsPath: `/ws/zone/${encodeURIComponent(row.zone_id)}`,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Lists active public lobbies (or looks up a private lobby by exact `joinCode`).
 * @param {any} db
 * @param {URLSearchParams} searchParams
 */
export async function listEdgeLobbies(db, searchParams) {
  const now = new Date().toISOString();
  const joinCode = String(searchParams.get('joinCode') || '')
    .trim()
    .toUpperCase();
  if (joinCode) {
    const row = await db
      .prepare(
        "SELECT * FROM edge_lobbies WHERE join_code = ? AND status != 'closed' AND expires_at > ? LIMIT 1"
      )
      .bind(joinCode, now)
      .first();
    return { lobbies: row ? [serializeLobby(row)] : [] };
  }

  const gameId = String(searchParams.get('gameId') || '').trim();
  const status = String(searchParams.get('status') || 'open').trim();
  const limit = Math.max(1, Math.min(50, Number(searchParams.get('limit')) || 24));

  const where = ['is_public = 1', 'expires_at > ?'];
  const params = [now];
  if (status && status !== 'all') {
    where.push('status = ?');
    params.push(status);
  }
  if (gameId) {
    where.push('game_id = ?');
    params.push(gameId);
  }
  params.push(limit);

  const res = await db
    .prepare(
      `SELECT * FROM edge_lobbies WHERE ${where.join(' AND ')} ORDER BY updated_at DESC LIMIT ?`
    )
    .bind(...params)
    .all();

  return { lobbies: (res?.results || []).map(serializeLobby) };
}

/**
 * Creates a new multiplayer lobby bound to a ZoneRoomDO `zoneId`.
 * @param {any} db
 * @param {{ id: string, username?: string, displayName?: string }} user
 * @param {Record<string, any>} body
 */
export async function createEdgeLobby(db, user, body) {
  const gameId = String(body?.gameId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  if (!gameId) {
    return { status: 400, body: { error: 'gameId is required.' } };
  }
  const title = String(body?.title || `${user.displayName || user.username || 'Host'}'s Room`)
    .trim()
    .slice(0, 80);
  const isPublic = body?.isPublic !== false;
  const maxPlayers = Math.max(2, Math.min(MAX_LOBBY_PLAYERS, Number(body?.maxPlayers) || 16));
  const id = `lob_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const zoneId = String(body?.zoneId || `${gameId}-${id.slice(4)}`)
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  const joinCode = isPublic ? null : generateJoinCode();
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + LOBBY_TTL_MS).toISOString();
  const hostName = String(user.displayName || user.username || 'Creator').slice(0, 64);

  await db
    .prepare(
      `INSERT INTO edge_lobbies (
        id, zone_id, game_id, title, host_id, host_name, join_code,
        is_public, player_count, max_players, status, expires_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'open', ?, ?, ?)`
    )
    .bind(
      id,
      zoneId,
      gameId,
      title,
      user.id,
      hostName,
      joinCode,
      isPublic ? 1 : 0,
      maxPlayers,
      expiresAt,
      now,
      now
    )
    .run();

  const created = await db
    .prepare('SELECT * FROM edge_lobbies WHERE id = ? LIMIT 1')
    .bind(id)
    .first();
  return { status: 201, body: { lobby: serializeLobby(created) } };
}

/**
 * Updates lobby status, player count, or extends heartbeat TTL (host only).
 * @param {any} db
 * @param {{ id: string }} user
 * @param {string} lobbyId
 * @param {Record<string, any>} body
 */
export async function updateEdgeLobby(db, user, lobbyId, body) {
  const existing = await db
    .prepare('SELECT * FROM edge_lobbies WHERE id = ? LIMIT 1')
    .bind(lobbyId)
    .first();
  if (!existing) return { status: 404, body: { error: 'Lobby not found.' } };
  if (existing.host_id !== user.id) {
    return { status: 403, body: { error: 'Only the lobby host can update this lobby.' } };
  }

  const nextStatus =
    body?.status && ['open', 'in_game', 'closed'].includes(body.status)
      ? body.status
      : existing.status;
  const nextPlayers =
    body?.playerCount !== undefined
      ? Math.max(0, Math.min(Number(existing.max_players) || 64, Number(body.playerCount) || 0))
      : existing.player_count;
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + LOBBY_TTL_MS).toISOString();

  await db
    .prepare(
      'UPDATE edge_lobbies SET status = ?, player_count = ?, expires_at = ?, updated_at = ? WHERE id = ?'
    )
    .bind(nextStatus, nextPlayers, expiresAt, now, lobbyId)
    .run();

  const updated = await db
    .prepare('SELECT * FROM edge_lobbies WHERE id = ? LIMIT 1')
    .bind(lobbyId)
    .first();
  return { status: 200, body: { lobby: serializeLobby(updated) } };
}

/**
 * Deletes a lobby (host only).
 * @param {any} db
 * @param {{ id: string }} user
 * @param {string} lobbyId
 */
export async function deleteEdgeLobby(db, user, lobbyId) {
  const existing = await db
    .prepare('SELECT host_id FROM edge_lobbies WHERE id = ? LIMIT 1')
    .bind(lobbyId)
    .first();
  if (!existing) return { status: 404, body: { error: 'Lobby not found.' } };
  if (existing.host_id !== user.id) {
    return { status: 403, body: { error: 'Only the lobby host can close this lobby.' } };
  }
  await db.prepare('DELETE FROM edge_lobbies WHERE id = ?').bind(lobbyId).run();
  return { status: 200, body: { ok: true, deleted: lobbyId } };
}
