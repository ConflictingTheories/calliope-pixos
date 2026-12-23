import { EventEmitter } from 'node:events';
import { describe, it, expect, vi } from 'vitest';
import { TokenStore, JwtManager } from '../src/auth/index.js';
import { MessageValidator } from '../src/utils/security.js';
import LobbyHandler, { LobbyStatus } from '../src/v2/lobbyHandler.js';
import ZoneHandler from '../src/v2/zoneHandler.js';
import SessionHandler from '../src/v2/sessionHandler.js';
import { createLobbyRouter } from '../src/v2/lobbyRouter.js';

function makeRequest(handler, { method = 'GET', url = '/', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.headers = { host: 'localhost:8080', ...headers };
    req.socket = { remoteAddress: '127.0.0.1' };
    req.destroy = () => {};

    const resHeaders = {};
    let statusCode = 200;
    const chunks = [];
    const res = {
      setHeader(k, v) {
        resHeaders[k.toLowerCase()] = v;
      },
      writeHead(code, hdrs = {}) {
        statusCode = code;
        for (const [k, v] of Object.entries(hdrs)) resHeaders[k.toLowerCase()] = v;
      },
      end(chunk) {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        const buf = Buffer.concat(chunks);
        let json = null;
        try {
          json = JSON.parse(buf.toString('utf8'));
        } catch {
          // non-JSON
        }
        resolve({ status: statusCode, headers: resHeaders, buffer: buf, json });
      },
    };

    Promise.resolve(handler(req, res)).catch(reject);
    if (body !== null) {
      const payload = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
      req.emit('data', payload);
    }
    req.emit('end');
  });
}

function createFakeClientManager(ids = ['host-1', 'player-2']) {
  const map = new Map();
  for (const id of ids) {
    map.set(id, {
      id,
      zoneId: null,
      avatar: null,
      messages: [],
      isReady: () => true,
      getZoneId() {
        return this.zoneId;
      },
      setZoneId(z) {
        this.zoneId = z;
      },
      getAvatar() {
        return this.avatar;
      },
      setAvatar(a) {
        this.avatar = a;
      },
      sendMessage(type, payload) {
        this.messages.push({ type, payload });
      },
    });
  }
  return {
    clients: map,
    getClient: id => map.get(id) || null,
    handleDisconnect: vi.fn(),
  };
}

describe('Game Gateway & Lobby Server Hardening', () => {
  it('exposes health, metrics, lobbies, zones, and sessions with zero commerce/store routes', async () => {
    const cm = createFakeClientManager();
    const zoneHandler = new ZoneHandler(cm);
    const sessionHandler = new SessionHandler(cm, zoneHandler);
    const lobbyHandler = new LobbyHandler(cm, zoneHandler, {
      gameId: 'lantern-plaza-mp',
      region: 'us-west',
    });
    const router = createLobbyRouter({
      lobbyHandler,
      zoneHandler,
      sessionHandler,
      getRuntimeMetrics: () => ({
        websocketClients: 2,
        connectedClients: 2,
        zones: zoneHandler.zones.size,
        lobbies: lobbyHandler.lobbies.size,
        sessions: sessionHandler.sessions.size,
      }),
      gameId: 'lantern-plaza-mp',
      region: 'us-west',
    });

    // Health reports pure game gateway role
    const health = await makeRequest(router, { url: '/api/health' });
    expect(health.status).toBe(200);
    expect(health.json.ok).toBe(true);
    expect(health.json.service).toBe('pixospritz-game-server');
    expect(health.json.role).toBe('lobby-gateway');
    expect(health.json.gameId).toBe('lantern-plaza-mp');
    expect(health.json.payments).toBeUndefined();

    // Commerce / store / auth routes are completely removed (404)
    for (const deadRoute of [
      '/api/store/catalog',
      '/api/store/checkout',
      '/api/creator/listings',
      '/api/auth/register',
      '/api/saves/game/slot-1',
    ]) {
      const res = await makeRequest(router, { url: deadRoute });
      expect(res.status).toBe(404);
    }

    // Allocate a public lobby and a private join-code lobby over HTTP
    const pub = await makeRequest(router, {
      method: 'POST',
      url: '/api/lobbies',
      body: { name: 'Lantern Plaza Raid', zoneId: 'plaza_hub', maxPlayers: 4 },
    });
    expect(pub.status).toBe(201);
    expect(pub.json.lobby.visibility).toBe('public');
    expect(pub.json.lobby.maxPlayers).toBe(4);

    const priv = await makeRequest(router, {
      method: 'POST',
      url: '/api/lobbies',
      body: { name: 'Guild Secret', zoneId: 'duel_courtyard', visibility: 'private' },
    });
    expect(priv.status).toBe(201);
    expect(priv.json.lobby.joinCode).toBeTruthy();

    // GET /api/lobbies lists only public lobbies
    const list = await makeRequest(router, { url: '/api/lobbies' });
    expect(list.status).toBe(200);
    expect(list.json.lobbies).toHaveLength(1);
    expect(list.json.lobbies[0].name).toBe('Lantern Plaza Raid');

    // DELETE closes a lobby
    const del = await makeRequest(router, {
      method: 'DELETE',
      url: `/api/lobbies/${pub.json.lobby.lobbyId}`,
    });
    expect(del.status).toBe(200);
    expect(del.json.closed).toBe(true);

    // Zones & metrics endpoints
    zoneHandler.handleJoinZone('host-1', { zoneId: 'plaza_hub', avatar: { x: 1, y: 1, z: 0 } });
    const zones = await makeRequest(router, { url: '/api/zones' });
    expect(zones.status).toBe(200);
    expect(zones.json.zones).toHaveLength(1);
    expect(zones.json.zones[0].zoneId).toBe('plaza_hub');

    const metrics = await makeRequest(router, { url: '/api/metrics' });
    expect(metrics.status).toBe(200);
    expect(metrics.json.runtime.zones).toBe(1);
    expect(metrics.json.runtime.lobbies).toBe(1);
  });

  it('orchestrates WebSocket lobby lifecycle: create, join, ready, host migration, start, kick', () => {
    const cm = createFakeClientManager(['host-1', 'player-2', 'player-3']);
    const zoneHandler = new ZoneHandler(cm);
    const lobbyHandler = new LobbyHandler(cm, zoneHandler);

    lobbyHandler.handleCreateLobby('host-1', {
      name: 'Boss Arena',
      zoneId: 'sanctum',
      maxPlayers: 2,
      visibility: 'private',
      joinCode: 'ASHEN9',
    });
    const created = cm.getClient('host-1').messages.at(-1);
    expect(created.type).toBe('lobby-created');
    const lobbyId = created.payload.lobbyId;

    // Joining without valid join code is rejected
    lobbyHandler.handleJoinLobby('player-2', { lobbyId });
    expect(cm.getClient('player-2').messages.at(-1).payload.code).toBe('INVALID_JOIN_CODE');

    // Joining by join code succeeds
    lobbyHandler.handleJoinLobby('player-2', { joinCode: 'ASHEN9' });
    expect(cm.getClient('player-2').messages.at(-1).type).toBe('lobby-joined');

    // Third player blocked by maxPlayers = 2
    lobbyHandler.handleJoinLobby('player-3', { joinCode: 'ASHEN9' });
    expect(cm.getClient('player-3').messages.at(-1).payload.code).toBe('LOBBY_FULL');

    // Non-host cannot start match
    lobbyHandler.handleLobbyStart('player-2', {});
    expect(cm.getClient('player-2').messages.at(-1).payload.code).toBe('NOT_HOST');

    // Host marks ready & starts match
    lobbyHandler.handleLobbyReady('player-2', { ready: true });
    lobbyHandler.handleLobbyStart('host-1', { zoneId: 'boss_room' });
    expect(lobbyHandler.getLobby(lobbyId).status).toBe(LobbyStatus.IN_GAME);
    expect(cm.getClient('player-2').messages.at(-1)).toMatchObject({
      type: 'lobby-started',
      payload: { lobbyId, zoneId: 'boss_room' },
    });

    // Host disconnects -> host migrates to player-2
    lobbyHandler.handleDisconnect('host-1');
    expect(lobbyHandler.getLobby(lobbyId).hostId).toBe('player-2');

    // Last player leaves -> lobby auto-closes
    lobbyHandler.handleDisconnect('player-2');
    expect(lobbyHandler.getLobby(lobbyId)).toBeNull();
  });

  it('TokenStore cleanup only evicts expired tokens and preserves active revocations', () => {
    const jwt = new JwtManager('secret', 3600);
    const store = new TokenStore();
    try {
      const activeTok = jwt.generate({ userId: 'u1' });
      store.revoke(activeTok, Date.now() + 60_000);
      store.revoke('expired-tok', Date.now() - 1000);
      store.cleanup();
      expect(store.isRevoked(activeTok)).toBe(true);
      expect(store.isRevoked('expired-tok')).toBe(false);
    } finally {
      store.destroy();
    }
  });

  it('MessageValidator rejects arrays for object fields and validates lobby/turn/custom-event schemas', () => {
    const validator = new MessageValidator();
    expect(validator.validate('zone-state', { zoneId: 'z1', state: ['not', 'obj'] }).valid).toBe(
      false
    );
    expect(validator.validate('turn-command-batch', { commands: 'not-array' }).valid).toBe(false);
    expect(validator.validate('turn-command-batch', { turnId: 't1', commands: [] }).valid).toBe(
      true
    );
    expect(validator.validate('custom-event', { name: 'ping', data: { ok: true } }).valid).toBe(
      true
    );
    expect(
      validator.validate('create-lobby', { name: 'Arena', maxPlayers: 4, visibility: 'public' })
        .valid
    ).toBe(true);
    expect(validator.validate('join-lobby', { joinCode: 'ABC123' }).valid).toBe(true);
    expect(validator.validate('lobby-kick', {}).valid).toBe(false);
    expect(validator.validate('lobby-kick', { targetClientId: 'p2' }).valid).toBe(true);
  });
});
