/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz Game Gateway & Lobby HTTP Router.
 *
 * Pure networked game orchestration surface — zero e-commerce, accounts, or store logic.
 * All marketplace, accounts, creator catalog, and Stripe billing live in `packages/edge`.
 */

const MAX_JSON_BODY_BYTES = 32 * 1024;

function resolveAllowedOrigin(req) {
  const origin = req.headers?.origin || '';
  const configured = process.env.PIXOS_CORS_ORIGINS || process.env.ALLOWED_ORIGINS || '';
  if (!configured.trim()) {
    return process.env.NODE_ENV === 'production' ? null : origin || '*';
  }
  const list = configured
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  if (list.includes('*')) return '*';
  return list.includes(origin) ? origin : null;
}

function setGatewayHeaders(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  const allowOrigin = resolveAllowedOrigin(req);
  if (allowOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Vary', 'Origin');
  }
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > MAX_JSON_BODY_BYTES) {
        const err = new Error('Request body too large.');
        err.statusCode = 413;
        reject(err);
        req.destroy?.();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        const err = new Error('Invalid JSON payload.');
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function isAuthorizedAdmin(req) {
  const expected = process.env.ADMIN_TOKEN || process.env.PIXOS_GATEWAY_ADMIN_TOKEN || '';
  if (!expected) return false;
  const auth = req.headers?.authorization || '';
  if (!auth.startsWith('Bearer ')) return false;
  return auth.slice(7).trim() === expected;
}

/**
 * Creates the HTTP request handler for a PixoSpritz Network Game Gateway node.
 * @param {{
 *   lobbyHandler: import('./lobbyHandler.js').default,
 *   zoneHandler: import('./zoneHandler.js').default,
 *   sessionHandler: import('./sessionHandler.js').default,
 *   authenticator?: import('../auth/Authenticator.js').default,
 *   getRuntimeMetrics: () => Record<string, any>,
 *   gameId?: string|null,
 *   region?: string,
 * }} opts
 */
export function createLobbyRouter({
  lobbyHandler,
  zoneHandler,
  sessionHandler,
  authenticator = null,
  getRuntimeMetrics,
  gameId = process.env.PIXOS_GAME_ID || null,
  region = process.env.PIXOS_GATEWAY_REGION || 'local',
}) {
  return async function handleGatewayRequest(req, res) {
    setGatewayHeaders(req, res);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || '/', `http://${req.headers?.host || 'localhost'}`);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    try {
      // 1. Health / Readiness
      if (req.method === 'GET' && (pathname === '/health' || pathname === '/api/health')) {
        return sendJson(res, 200, {
          ok: true,
          service: 'pixospritz-game-server',
          role: 'lobby-gateway',
          gameId,
          region,
          uptimeSec: Math.round(process.uptime()),
          runtime: getRuntimeMetrics(),
        });
      }

      // 2. Operational Metrics
      if (req.method === 'GET' && (pathname === '/metrics' || pathname === '/api/metrics')) {
        const memory = process.memoryUsage();
        return sendJson(res, 200, {
          ok: true,
          service: 'pixospritz-game-server',
          role: 'lobby-gateway',
          gameId,
          region,
          uptimeSec: Math.round(process.uptime()),
          node: process.version,
          memory: {
            rssBytes: memory.rss,
            heapUsedBytes: memory.heapUsed,
            heapTotalBytes: memory.heapTotal,
            externalBytes: memory.external,
          },
          runtime: getRuntimeMetrics(),
        });
      }

      // 3. Lobbies Discovery & Allocation
      if (pathname === '/lobbies' || pathname === '/api/lobbies') {
        if (req.method === 'GET') {
          const lobbies = lobbyHandler.listLobbies({
            zoneId: url.searchParams.get('zoneId') || undefined,
            status: url.searchParams.get('status') || undefined,
            q: url.searchParams.get('q') || undefined,
          });
          return sendJson(res, 200, { lobbies, count: lobbies.length });
        }

        if (req.method === 'POST') {
          if (authenticator?.required) {
            const auth = authenticator.authenticate(req);
            if (!auth.authenticated) {
              return sendJson(res, 401, { error: auth.error || 'Authentication required.' });
            }
          }
          const body = await readJsonBody(req);
          const lobby = lobbyHandler.createLobby(body, null);
          return sendJson(res, 201, {
            lobby: lobbyHandler.serializeLobby(lobby, { includeJoinCode: true }),
          });
        }

        return sendJson(res, 405, { error: 'Method not allowed.' });
      }

      const lobbyMatch = pathname.match(/^\/(?:api\/)?lobbies\/([a-zA-Z0-9_-]+)$/);
      if (lobbyMatch) {
        const lobbyId = lobbyMatch[1];
        if (req.method === 'GET') {
          const lobby = lobbyHandler.getLobby(lobbyId);
          if (!lobby) return sendJson(res, 404, { error: 'Lobby not found.' });
          return sendJson(res, 200, { lobby: lobbyHandler.serializeLobby(lobby) });
        }
        if (req.method === 'DELETE') {
          const lobby = lobbyHandler.getLobby(lobbyId);
          if (!lobby) return sendJson(res, 404, { error: 'Lobby not found.' });
          const auth = authenticator ? authenticator.authenticate(req) : { authenticated: false };
          const isHost = auth.authenticated && auth.userId && auth.userId === lobby.hostId;
          if (!isHost && !isAuthorizedAdmin(req) && process.env.NODE_ENV === 'production') {
            return sendJson(res, 403, { error: 'Host or admin authorization required.' });
          }
          lobbyHandler.closeLobby(lobby.id, 'closed-via-http');
          return sendJson(res, 200, { ok: true, lobbyId: lobby.id, closed: true });
        }
        return sendJson(res, 405, { error: 'Method not allowed.' });
      }

      // 4. Active Zones Introspection
      if (req.method === 'GET' && (pathname === '/zones' || pathname === '/api/zones')) {
        const zones = [];
        for (const [zoneId, clients] of zoneHandler.zones.entries()) {
          const snap = zoneHandler.roomSnapshots.get(zoneId);
          zones.push({
            zoneId,
            playerCount: clients.size,
            hostId: zoneHandler.zoneHosts.get(zoneId) || null,
            version: snap?.version ?? 0,
          });
        }
        return sendJson(res, 200, { zones, count: zones.length });
      }

      const zoneMatch = pathname.match(/^\/(?:api\/)?zones\/([a-zA-Z0-9_-]+)$/);
      if (req.method === 'GET' && zoneMatch) {
        const zoneId = zoneMatch[1];
        const clients = zoneHandler.getZone(zoneId);
        if (!clients) return sendJson(res, 404, { error: 'Zone not active on this gateway.' });
        const snap = zoneHandler.roomSnapshots.get(zoneId);
        return sendJson(res, 200, {
          zoneId,
          playerCount: clients.size,
          hostId: zoneHandler.zoneHosts.get(zoneId) || null,
          version: snap?.version ?? 0,
        });
      }

      // 5. Active Live Sessions Discovery
      if (req.method === 'GET' && (pathname === '/sessions' || pathname === '/api/sessions')) {
        const sessions = [...sessionHandler.sessions.values()]
          .filter(s => s.live)
          .map(s => ({
            sessionId: s.id,
            title: s.title,
            description: s.description,
            zoneId: s.zoneId,
            hostId: s.hostId,
            participantCount: s.participants.size,
            startedAt: s.startedAt,
          }));
        return sendJson(res, 200, { sessions, count: sessions.length });
      }

      return sendJson(res, 404, {
        error: `Unknown game gateway endpoint: ${pathname}`,
      });
    } catch (err) {
      const status = Number(err?.statusCode) || 500;
      const message = status >= 500 ? 'Internal gateway error.' : err?.message || 'Bad request.';
      return sendJson(res, status, { error: message });
    }
  };
}

export default createLobbyRouter;
