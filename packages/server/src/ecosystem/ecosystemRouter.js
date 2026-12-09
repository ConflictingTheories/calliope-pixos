/**
 * PixoSpritz Ecosystem HTTP REST Router (Zero external dependencies)
 *
 * Exposes PixoSpritz Account Auth, Creator Dashboard & Listings, Public Asset &
 * Game Storefront, Account + Guest Checkout (with email receipt & download links),
 * Community Shared Universes, Announcements, and Tutorials on the same port as
 * the PixoSpritz WebSocket server.
 */

const MAX_BODY_BYTES = 1024 * 1024; // 1MB

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function sendJson(res, statusCode, payload) {
  setCorsHeaders(res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request payload too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON body.'));
      }
    });
    req.on('error', reject);
  });
}

function extractAuthUser(req, authenticator, store) {
  const header = req.headers?.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const authResult = authenticator.authenticate(req);
  if (!authResult.authenticated || authResult.isGuest || !authResult.userId) return null;
  return store.getUserById(authResult.userId);
}

import { createStaticHost } from './staticHost.js';

/**
 * Creates a Node `http.createServer` request listener for the PixoSpritz Ecosystem API
 * and (optionally) the static website, docs, demos, Online Editor, and Online Console.
 * @param {{ store: import('./ecosystemStore.js').EcosystemStore, authenticator: any, serveStatic?: boolean, siteDir?: string }} deps
 */
export function createEcosystemRouter({
  store,
  authenticator,
  serveStatic = true,
  siteDir = null,
}) {
  const handleStatic = serveStatic ? createStaticHost({ siteDir }) : null;
  return async function handleHttpRequest(req, res) {
    setCorsHeaders(res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    try {
      // Health check
      if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, service: 'pixospritz-ecosystem', version: '2.0' });
      }

      // --- AUTH & PIXOSPRITZ ACCOUNTS ---
      if (req.method === 'POST' && pathname === '/api/auth/register') {
        const body = await readJsonBody(req);
        const user = store.registerUser(body);
        const token = authenticator.generateToken(user.id, {
          email: user.email,
          role: user.role,
          username: user.username,
        });
        return sendJson(res, 201, { user, token });
      }

      if (req.method === 'POST' && pathname === '/api/auth/login') {
        const body = await readJsonBody(req);
        const user = store.authenticateUser(body);
        if (!user) {
          return sendJson(res, 401, { error: 'Invalid email/username or password.' });
        }
        const token = authenticator.generateToken(user.id, {
          email: user.email,
          role: user.role,
          username: user.username,
        });
        return sendJson(res, 200, { user, token });
      }

      if (req.method === 'GET' && pathname === '/api/auth/me') {
        const user = extractAuthUser(req, authenticator, store);
        if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
        return sendJson(res, 200, { user });
      }

      // --- CREATOR DASHBOARD & DEVELOPER ACCOUNT ---
      if (req.method === 'GET' && pathname === '/api/creator/dashboard') {
        const user = extractAuthUser(req, authenticator, store);
        if (!user)
          return sendJson(res, 401, { error: 'Sign in to access your Creator Dashboard.' });
        return sendJson(res, 200, store.getCreatorDashboard(user.id));
      }

      if (req.method === 'PUT' && pathname === '/api/creator/profile') {
        const user = extractAuthUser(req, authenticator, store);
        if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
        const body = await readJsonBody(req);
        const profile = store.updateCreatorProfile(user.id, body);
        return sendJson(res, 200, { profile });
      }

      if (req.method === 'POST' && pathname === '/api/creator/listings') {
        const user = extractAuthUser(req, authenticator, store);
        if (!user) return sendJson(res, 401, { error: 'Sign in to publish store listings.' });
        const body = await readJsonBody(req);
        const listing = store.createListing(user.id, body);
        return sendJson(res, 201, { listing });
      }

      // --- PUBLIC ASSET & GAME STORE FRONT ---
      if (req.method === 'GET' && pathname === '/api/store/catalog') {
        const items = store.searchCatalog({
          type: url.searchParams.get('type') || '',
          q: url.searchParams.get('q') || '',
          category: url.searchParams.get('category') || '',
          universe: url.searchParams.get('universe') || '',
          featured: url.searchParams.get('featured') || '',
        });
        return sendJson(res, 200, { items, total: items.length });
      }

      if (req.method === 'POST' && pathname === '/api/store/checkout') {
        const body = await readJsonBody(req);
        const authUser = extractAuthUser(req, authenticator, store);
        const requestedMode = body.mode || (authUser ? 'account' : 'guest');
        const order = store.checkout({
          itemIds: body.itemIds || (body.itemId ? [body.itemId] : []),
          mode: requestedMode,
          userId: authUser?.id || null,
          guestEmail: body.guestEmail || '',
        });
        return sendJson(res, 201, { order, receipt: order.receipt });
      }

      if (req.method === 'GET' && pathname.startsWith('/api/downloads/')) {
        const token = decodeURIComponent(pathname.slice('/api/downloads/'.length));
        const resolved = store.resolveDownloadToken(token);
        if (!resolved) {
          return sendJson(res, 404, { error: 'Download link not found or expired.' });
        }
        return sendJson(res, 200, { download: resolved });
      }

      // --- COMMUNITY SHARED UNIVERSES, ANNOUNCEMENTS & TUTORIALS ---
      if (req.method === 'GET' && pathname === '/api/community/universes') {
        return sendJson(res, 200, { universes: store.listUniverses() });
      }

      if (req.method === 'POST' && pathname === '/api/community/universes') {
        const user = extractAuthUser(req, authenticator, store);
        if (!user) return sendJson(res, 401, { error: 'Sign in to create a Shared Universe.' });
        const body = await readJsonBody(req);
        const universe = store.createUniverse(user.id, body);
        return sendJson(res, 201, { universe });
      }

      if (req.method === 'GET' && pathname === '/api/community/announcements') {
        return sendJson(res, 200, { announcements: store.listAnnouncements() });
      }

      if (req.method === 'GET' && pathname === '/api/community/tutorials') {
        return sendJson(res, 200, { tutorials: store.listTutorials() });
      }

      if (!pathname.startsWith('/api/') && handleStatic && handleStatic(req, res, url)) {
        return;
      }

      return sendJson(res, 404, { error: `Unknown endpoint: ${pathname}` });
    } catch (err) {
      return sendJson(res, 400, { error: err?.message || 'Bad request.' });
    }
  };
}

export default createEcosystemRouter;
