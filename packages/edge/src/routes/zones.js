/**
 * Edge Route Module: Durable Object Multiplayer Zones & Lobby Directory
 */
import { authenticateRequest, json } from '../http.js';
import { signJwt } from '../lib/crypto.js';
import {
  createEdgeLobby,
  deleteEdgeLobby,
  listEdgeLobbies,
  updateEdgeLobby,
} from '../lib/lobbies.js';
import { readJsonBody } from '../lib/validation.js';

const WS_TICKET_TTL_SEC = 30;

export async function handleZoneRoutes(request, env, { pathname, searchParams }) {
  const wsZoneMatch = pathname.match(/^\/ws\/zone\/([a-zA-Z0-9_-]+)$/);
  if (wsZoneMatch) {
    if (!env.ZONE_ROOMS) return json({ error: 'Zone rooms binding unavailable.' }, 503);
    const zoneId = wsZoneMatch[1];
    const stub = env.ZONE_ROOMS.get(env.ZONE_ROOMS.idFromName(zoneId));
    const doUrl = new URL(request.url);
    doUrl.searchParams.set('zoneId', zoneId);
    return stub.fetch(new Request(doUrl, request));
  }

  const zoneTicketMatch = pathname.match(/^\/api\/zones\/([a-zA-Z0-9_-]+)\/ticket$/);
  if (zoneTicketMatch) {
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
    if (!env.JWT_SECRET) return json({ error: 'Auth secret unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const zoneId = zoneTicketMatch[1];
    const ticket = await signJwt(
      {
        typ: 'ws_ticket',
        sub: user.id,
        username: user.displayName,
        role: user.role,
        zoneId,
      },
      env.JWT_SECRET,
      WS_TICKET_TTL_SEC
    );
    return json({ ticket, zoneId, expiresInSec: WS_TICKET_TTL_SEC }, 201);
  }

  const zoneStatusMatch = pathname.match(/^\/api\/zones\/([a-zA-Z0-9_-]+)\/status$/);
  if (zoneStatusMatch && request.method === 'GET') {
    if (!env.ZONE_ROOMS) return json({ error: 'Zone rooms binding unavailable.' }, 503);
    const zoneId = zoneStatusMatch[1];
    const stub = env.ZONE_ROOMS.get(env.ZONE_ROOMS.idFromName(zoneId));
    const doUrl = new URL(`https://zone-room.internal/status?zoneId=${encodeURIComponent(zoneId)}`);
    return stub.fetch(new Request(doUrl, { method: 'GET' }));
  }

  if (pathname === '/api/lobbies') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    if (request.method === 'GET') {
      const res = await listEdgeLobbies(env.DB, searchParams);
      return json(res);
    }
    if (request.method === 'POST') {
      const user = await authenticateRequest(request, env);
      if (!user) return json({ error: 'Authentication required.' }, 401);
      const parsed = await readJsonBody(request);
      if (!parsed.ok) return parsed.response;
      const res = await createEdgeLobby(env.DB, user, parsed.body);
      return json(res.body, res.status);
    }
    return json({ error: 'Method not allowed.' }, 405);
  }

  const lobbyMatch = pathname.match(/^\/api\/lobbies\/([a-zA-Z0-9_-]+)$/);
  if (lobbyMatch) {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    if (request.method === 'PATCH') {
      const parsed = await readJsonBody(request);
      if (!parsed.ok) return parsed.response;
      const res = await updateEdgeLobby(env.DB, user, lobbyMatch[1], parsed.body);
      return json(res.body, res.status);
    }
    if (request.method === 'DELETE') {
      const res = await deleteEdgeLobby(env.DB, user, lobbyMatch[1]);
      return json(res.body, res.status);
    }
    return json({ error: 'Method not allowed.' }, 405);
  }

  return null;
}
