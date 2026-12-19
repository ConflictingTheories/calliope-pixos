/**
 * Cloud Memory Card (.pxa) and cloud save slot route handlers for the Ecosystem API.
 */
import {
  extractAuthUser,
  readJsonBody,
  readRawBody,
  sendJson,
  setSecurityAndCorsHeaders,
} from './routerHttp.js';

const MAX_MEMORY_CARD_BYTES = 4 * 1024 * 1024; // 4MB
const MAX_CLOUD_SAVE_BYTES = 600 * 1024; // 600KB

/**
 * Handles `/api/cards*` and `/api/saves/*` routes. Returns `true` when matched.
 * @param {{
 *   req: import('http').IncomingMessage,
 *   res: import('http').ServerResponse,
 *   url: URL,
 *   pathname: string,
 *   store: any,
 *   authenticator: any,
 * }} ctx
 * @returns {Promise<boolean>}
 */
export async function handlePlayerDataRoute({ req, res, url, pathname, store, authenticator }) {
  // --- CLOUD MEMORY CARDS (.pxa) ---
  if (pathname === '/api/cards' && req.method === 'GET') {
    const user = extractAuthUser(req, authenticator, store);
    if (!user) {
      sendJson(req, res, 401, { error: 'Authentication required.' });
      return true;
    }
    sendJson(req, res, 200, { cards: store.listMemoryCards(user.id) });
    return true;
  }

  if (pathname.startsWith('/api/cards/')) {
    const user = extractAuthUser(req, authenticator, store);
    if (!user) {
      sendJson(req, res, 401, { error: 'Authentication required.' });
      return true;
    }
    const cardId = decodeURIComponent(pathname.slice('/api/cards/'.length)).split('/')[0];
    if (!cardId) {
      sendJson(req, res, 400, { error: 'cardId is required.' });
      return true;
    }

    if (req.method === 'GET') {
      const card = store.getMemoryCard(user.id, cardId);
      if (!card) {
        sendJson(req, res, 404, { error: 'Cloud Memory Card not found.' });
        return true;
      }
      setSecurityAndCorsHeaders(req, res);
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Length': card.buffer.length,
        'Content-Disposition': `attachment; filename="${card.cardId}.pxa"`,
        'X-Card-Updated-At': card.updatedAt || '',
        'Cache-Control': 'private, no-store',
      });
      res.end(card.buffer);
      return true;
    }

    if (req.method === 'PUT') {
      const ctype = String(req.headers?.['content-type'] || '').toLowerCase();
      let buf;
      let meta = {
        name: url.searchParams.get('name') || cardId,
        activeAvatarId: url.searchParams.get('activeAvatarId') || null,
        avatarCount: Number(url.searchParams.get('avatarCount')) || 0,
        saveCount: Number(url.searchParams.get('saveCount')) || 0,
      };
      if (ctype.includes('application/json')) {
        const body = await readJsonBody(req, Math.ceil(MAX_MEMORY_CARD_BYTES * 1.4) + 16 * 1024);
        const b64 = String(body.dataBase64 || '').replace(/^data:[^;]+;base64,/, '');
        buf = Buffer.from(b64, 'base64');
        meta = { ...meta, ...body };
      } else {
        buf = await readRawBody(req, MAX_MEMORY_CARD_BYTES);
      }
      const card = store.putMemoryCard(user.id, cardId, buf, meta);
      sendJson(req, res, 200, { card });
      return true;
    }

    if (req.method === 'DELETE') {
      sendJson(req, res, 200, store.deleteMemoryCard(user.id, cardId));
      return true;
    }
  }

  // --- CLOUD SAVE SYNC ---
  if (pathname.startsWith('/api/saves/')) {
    const user = extractAuthUser(req, authenticator, store);
    if (!user) {
      sendJson(req, res, 401, { error: 'Authentication required.' });
      return true;
    }
    const segments = pathname
      .slice('/api/saves/'.length)
      .split('/')
      .filter(Boolean)
      .map(decodeURIComponent);
    const [gameId, slotId] = segments;
    if (!gameId) {
      sendJson(req, res, 400, { error: 'gameId is required.' });
      return true;
    }
    if (req.method === 'GET' && !slotId) {
      sendJson(req, res, 200, { slots: store.listCloudSaves(user.id, gameId) });
      return true;
    }
    if (req.method === 'GET' && slotId) {
      const save = store.getCloudSave(user.id, gameId, slotId);
      if (!save) {
        sendJson(req, res, 404, { error: 'Cloud save slot not found.' });
        return true;
      }
      sendJson(req, res, 200, { save });
      return true;
    }
    if (req.method === 'PUT' && slotId) {
      const body = await readJsonBody(req, MAX_CLOUD_SAVE_BYTES);
      const save = store.putCloudSave(user.id, gameId, slotId, body.data ?? body);
      sendJson(req, res, 200, { save });
      return true;
    }
    if (req.method === 'DELETE' && slotId) {
      sendJson(req, res, 200, store.deleteCloudSave(user.id, gameId, slotId));
      return true;
    }
  }

  return false;
}
