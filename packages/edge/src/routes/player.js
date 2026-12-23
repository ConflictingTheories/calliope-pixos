/**
 * Edge Route Module: Memory Cards, Cloud Saves, Universes, Moderation & Challenges
 */
import { authenticateRequest, json } from '../http.js';
import { readJsonBody } from '../lib/validation.js';
import {
  deleteUserMemoryCard,
  getUserMemoryCard,
  listUserMemoryCards,
  putUserMemoryCard,
} from '../lib/memoryCards.js';
import {
  createModerationReport,
  listModerationReports,
  listUniversePortals,
  registerUniversePortal,
  resolveModerationReport,
} from '../lib/marketplace.js';
import { isAuthorizedAdmin } from '../lib/payouts.js';
import {
  createUniverse,
  deleteCloudSave,
  getCloudSave,
  getDailyChallenge,
  listCloudSaves,
  listCommunityAnnouncements,
  listCommunityTutorials,
  listUniverses,
  putCloudSave,
  submitDailyChallenge,
} from '../lib/playerData.js';

export async function handlePlayerRoutes(request, env, { pathname, searchParams }) {
  if (pathname === '/api/cards' && request.method === 'GET') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const cards = await listUserMemoryCards(env.DB, user.id);
    return json({ cards });
  }

  const cardMatch = pathname.match(/^\/api\/cards\/([a-zA-Z0-9_-]+)$/);
  if (cardMatch) {
    if (!env.DB || !env.MEMORY_CARDS) return json({ error: 'Storage unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    if (request.method === 'GET') {
      return getUserMemoryCard({
        db: env.DB,
        bucket: env.MEMORY_CARDS,
        userId: user.id,
        cardId: cardMatch[1],
      });
    }
    if (request.method === 'PUT') {
      const bytes = new Uint8Array(await request.arrayBuffer());
      const res = await putUserMemoryCard({
        db: env.DB,
        bucket: env.MEMORY_CARDS,
        userId: user.id,
        cardId: cardMatch[1],
        label: request.headers.get('x-pixos-card-label') || 'Memory Card',
        bytes,
        ifMatch: request.headers.get('if-match'),
      });
      return json(res.body, res.status, res.headers || {});
    }
    if (request.method === 'DELETE') {
      const res = await deleteUserMemoryCard({
        db: env.DB,
        bucket: env.MEMORY_CARDS,
        userId: user.id,
        cardId: cardMatch[1],
      });
      return json(res.body, res.status);
    }
    return json({ error: 'Method not allowed.' }, 405);
  }

  const saveSlotMatch = pathname.match(/^\/api\/saves\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+)$/);
  if (saveSlotMatch) {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const [, gameId, slotId] = saveSlotMatch;
    if (request.method === 'GET') {
      const res = await getCloudSave(env.DB, user.id, gameId, slotId);
      return json(res.body, res.status, res.headers || {});
    }
    if (request.method === 'PUT') {
      let payload = {};
      try {
        payload = await request.json();
      } catch {
        return json({ error: 'Invalid JSON body.' }, 400);
      }
      const res = await putCloudSave({
        db: env.DB,
        userId: user.id,
        gameId,
        slotId,
        payload,
        ifMatch: request.headers.get('if-match'),
      });
      return json(res.body, res.status, res.headers || {});
    }
    if (request.method === 'DELETE') {
      const res = await deleteCloudSave(env.DB, user.id, gameId, slotId);
      return json(res.body, res.status);
    }
    return json({ error: 'Method not allowed.' }, 405);
  }

  const saveListMatch = pathname.match(/^\/api\/saves\/([a-zA-Z0-9_-]+)$/);
  if (saveListMatch && request.method === 'GET') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const res = await listCloudSaves(env.DB, user.id, saveListMatch[1]);
    return json(res.body, res.status);
  }

  if (pathname === '/api/community/universes') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    if (request.method === 'GET') {
      const universes = await listUniverses(env.DB);
      return json({ universes });
    }
    if (request.method === 'POST') {
      const user = await authenticateRequest(request, env);
      if (!user) return json({ error: 'Authentication required.' }, 401);
      const parsed = await readJsonBody(request);
      if (!parsed.ok) return parsed.response;
      const { body } = parsed;
      const res = await createUniverse(env.DB, user, body);
      return json(res.body, res.status);
    }
    return json({ error: 'Method not allowed.' }, 405);
  }

  const universePortalsMatch = pathname.match(
    /^\/api\/community\/universes\/([a-zA-Z0-9_-]+)\/portals$/
  );
  if (universePortalsMatch) {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    if (request.method === 'GET') {
      const res = await listUniversePortals(env.DB, universePortalsMatch[1]);
      return json(res.body, res.status);
    }
    if (request.method === 'POST') {
      const user = await authenticateRequest(request, env);
      if (!user) return json({ error: 'Authentication required.' }, 401);
      const parsed = await readJsonBody(request);
      if (!parsed.ok) return parsed.response;
      const { body } = parsed;
      const res = await registerUniversePortal(env.DB, user, universePortalsMatch[1], body);
      return json(res.body, res.status);
    }
    return json({ error: 'Method not allowed.' }, 405);
  }

  if (pathname === '/api/moderation/reports' && request.method === 'POST') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return parsed.response;
    const { body } = parsed;
    const res = await createModerationReport(env.DB, user, body);
    return json(res.body, res.status);
  }

  if (pathname === '/api/admin/moderation/reports' && request.method === 'GET') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    if (!isAuthorizedAdmin(request, env)) {
      return json({ error: 'Admin authorization required.' }, 403);
    }
    const status = searchParams.get('status') || 'open';
    const reports = await listModerationReports(env.DB, status);
    return json({ reports });
  }

  const adminModResolveMatch = pathname.match(
    /^\/api\/admin\/moderation\/reports\/([a-zA-Z0-9_-]+)$/
  );
  if (adminModResolveMatch && request.method === 'PATCH') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    if (!isAuthorizedAdmin(request, env)) {
      return json({ error: 'Admin authorization required.' }, 403);
    }
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return parsed.response;
    const { body } = parsed;
    const res = await resolveModerationReport(env.DB, adminModResolveMatch[1], body);
    return json(res.body, res.status);
  }

  if (pathname === '/api/community/announcements' && request.method === 'GET') {
    return json({ announcements: listCommunityAnnouncements() });
  }

  if (pathname === '/api/community/tutorials' && request.method === 'GET') {
    return json({ tutorials: listCommunityTutorials() });
  }

  if (pathname === '/api/challenges/daily' && request.method === 'GET') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const challenge = await getDailyChallenge(env.DB);
    return json(challenge);
  }

  if (pathname === '/api/challenges/daily/submit' && request.method === 'POST') {
    if (!env.DB) return json({ error: 'Database binding unavailable.' }, 503);
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return parsed.response;
    const { body } = parsed;
    const res = await submitDailyChallenge(env.DB, user, body);
    return json(res.body, res.status);
  }

  return null;
}
