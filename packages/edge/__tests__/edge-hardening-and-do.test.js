// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker, { ZoneRoomDO } from '../src/index.js';
import { completeEdgeOAuthCallback } from '../src/lib/oauth.js';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '..', '..', '..', 'migrations');

function createMockD1() {
  const db = new DatabaseSync(':memory:');
  const migrationFiles = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter(f => f.endsWith('.sql'))
    .sort();
  for (const file of migrationFiles) {
    db.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
  return {
    prepare(sql) {
      let args = [];
      return {
        bind(...values) {
          args = values;
          return this;
        },
        async first() {
          return db.prepare(sql).get(...args) || null;
        },
        async all() {
          return { results: db.prepare(sql).all(...args) };
        },
        async run() {
          return db.prepare(sql).run(...args);
        },
      };
    },
  };
}

function createMockR2() {
  const store = new Map();
  return {
    async put(key, value, opts = {}) {
      store.set(key, {
        body: value instanceof Uint8Array ? value : new Uint8Array(value),
        ...opts,
      });
    },
    async get(key) {
      return store.get(key) || null;
    },
    async delete(key) {
      store.delete(key);
    },
  };
}

function createMockSocket() {
  const sent = [];
  let attachment = null;
  return {
    sent,
    send(raw) {
      sent.push(JSON.parse(raw));
    },
    serializeAttachment(obj) {
      attachment = JSON.parse(JSON.stringify(obj));
    },
    deserializeAttachment() {
      return attachment;
    },
  };
}

describe('Edge Security Hardening & ZoneRoomDO Hibernation / Portal Teleports', () => {
  let env;

  beforeEach(() => {
    env = {
      DB: createMockD1(),
      CARTRIDGES: createMockR2(),
      MEMORY_CARDS: createMockR2(),
      JWT_SECRET: 'hardening-test-secret-256bit',
      ADMIN_TOKEN: 'adm_hardening_token',
      DISABLE_RATE_LIMIT: '1',
      EXPOSE_TEST_TOKENS: '1',
      OAUTH_DISCORD_CLIENT_ID: 'disc_client_123',
      OAUTH_DISCORD_CLIENT_SECRET: 'disc_secret_456',
      OAUTH_DISCORD_AUTH_URL: 'https://discord.com/oauth2/authorize',
      OAUTH_DISCORD_TOKEN_URL: 'https://discord.com/api/oauth2/token',
      OAUTH_DISCORD_USERINFO_URL: 'https://discord.com/api/users/@me',
    };
  });

  it('enforces OAuth state + PKCE S256 challenge and blocks CSRF callbacks & unverified email takeover', async () => {
    // 1. Login redirect emits state, code_challenge (S256), and signed HttpOnly cookie
    const loginRes = await worker.fetch(
      new Request('https://pixospritz.test/api/auth/login/discord'),
      env
    );
    expect(loginRes.status).toBe(302);
    const loc = new URL(loginRes.headers.get('location'));
    expect(loc.searchParams.get('state')).toBeTruthy();
    expect(loc.searchParams.get('code_challenge')).toBeTruthy();
    expect(loc.searchParams.get('code_challenge_method')).toBe('S256');
    const oauthCookie = loginRes.headers.get('set-cookie') || '';
    expect(oauthCookie).toContain('pixos_oauth_ctx=');
    expect(oauthCookie).toContain('HttpOnly');

    // 2. Callback without state cookie is rejected (CSRF protection)
    const csrfRes = await worker.fetch(
      new Request(
        `https://pixospritz.test/api/auth/callback?provider=discord&code=abc&state=${loc.searchParams.get('state')}`
      ),
      env
    );
    expect(csrfRes.status).toBe(400);

    // 3. Callback with wrong state is rejected even with valid cookie
    const badStateRes = await worker.fetch(
      new Request(
        'https://pixospritz.test/api/auth/callback?provider=discord&code=abc&state=wrong',
        {
          headers: { Cookie: oauthCookie.split(';')[0] },
        }
      ),
      env
    );
    expect(badStateRes.status).toBe(400);

    // 4. Register a password account with alice@pixospritz.dev, then attempt unverified OAuth takeover
    const reg = await worker.fetch(
      new Request('https://pixospritz.test/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'alice@pixospritz.dev',
          username: 'alice',
          password: 'Password123!',
        }),
      }),
      env
    );
    expect(reg.status).toBe(201);

    let capturedVerifier = null;
    const mockFetch = async (url, init) => {
      if (String(url).includes('/oauth2/token')) {
        const params = new URLSearchParams(init.body);
        capturedVerifier = params.get('code_verifier');
        return new Response(JSON.stringify({ access_token: 'tok_disc' }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          id: '998877',
          username: 'evil_alice',
          email: 'alice@pixospritz.dev',
          verified: false,
        }),
        { status: 200 }
      );
    };

    const takeover = await completeEdgeOAuthCallback(
      'discord',
      'code_1',
      'https://pixospritz.test/api/auth/callback?provider=discord',
      env,
      mockFetch,
      { codeVerifier: 'pkce_verifier_sample' }
    );
    expect(capturedVerifier).toBe('pkce_verifier_sample');
    expect(takeover.status).toBe(409);
  });

  it('supports POST /api/auth/resend-verification and invalidates prior tokens', async () => {
    const regRes = await worker.fetch(
      new Request('http://localhost/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'verifyme@pixospritz.dev',
          username: 'verifyme',
          password: 'Password123!',
        }),
      }),
      env
    );
    const reg = await regRes.json();
    expect(regRes.status).toBe(201);
    const firstToken = reg.verificationToken;

    const resendRes = await worker.fetch(
      new Request('http://localhost/api/auth/resend-verification', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${reg.token}`,
        },
        body: '{}',
      }),
      env
    );
    const resend = await resendRes.json();
    expect(resendRes.status).toBe(200);
    expect(resend.verificationToken).toBeTruthy();
    expect(resend.verificationToken).not.toBe(firstToken);

    // Old token is invalidated
    const oldVerify = await worker.fetch(
      new Request('http://localhost/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: firstToken }),
      }),
      env
    );
    expect(oldVerify.status).toBe(400);

    // New token succeeds
    const newVerify = await worker.fetch(
      new Request('http://localhost/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: resend.verificationToken }),
      }),
      env
    );
    expect(newVerify.status).toBe(200);

    // Subsequent resend reports alreadyVerified
    const alreadyRes = await worker.fetch(
      new Request('http://localhost/api/auth/resend-verification', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${reg.token}`,
        },
        body: '{}',
      }),
      env
    );
    expect((await alreadyRes.json()).alreadyVerified).toBe(true);
  });

  it('resolves moderation reports via PATCH /api/admin/moderation/reports/:id and archives offending items', async () => {
    const regRes = await worker.fetch(
      new Request('http://localhost/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'reporter@pixospritz.dev',
          username: 'reporter',
          password: 'Password123!',
        }),
      }),
      env
    );
    const { token } = await regRes.json();

    // Publish an item to report
    const publishRes = await worker.fetch(
      new Request('http://localhost/api/creator/listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          id: 'bad-cart-1',
          title: 'Spam Cartridge',
          type: 'game',
        }),
      }),
      env
    );
    expect(publishRes.status).toBe(201);

    // File moderation report
    const repRes = await worker.fetch(
      new Request('http://localhost/api/moderation/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          targetType: 'catalog_item',
          targetId: 'bad-cart-1',
          reason: 'spam',
        }),
      }),
      env
    );
    const { report } = await repRes.json();
    expect(repRes.status).toBe(201);

    // Non-admin cannot resolve
    const unauth = await worker.fetch(
      new Request(`http://localhost/api/admin/moderation/reports/${report.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: 'actioned', action: 'archive_item' }),
      }),
      env
    );
    expect(unauth.status).toBe(403);

    // Admin resolves and archives the item
    const resolvedRes = await worker.fetch(
      new Request(`http://localhost/api/admin/moderation/reports/${report.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': env.ADMIN_TOKEN,
        },
        body: JSON.stringify({ status: 'actioned', action: 'archive_item' }),
      }),
      env
    );
    const resolved = await resolvedRes.json();
    expect(resolvedRes.status).toBe(200);
    expect(resolved.report.status).toBe('actioned');
    expect(resolved.report.actionApplied).toBe('archive_item');

    // Public catalog no longer lists the archived item
    const cat = await (await worker.fetch(new Request('http://localhost/api/catalog'), env)).json();
    expect(cat.items.find(i => i.id === 'bad-cart-1')).toBeUndefined();
  });

  it('persists ZoneRoomDO avatar/host/version across hibernation and allows rate-limited non-host portal teleports', () => {
    const sockets = [];
    const mockState = {
      acceptWebSocket(ws) {
        sockets.push(ws);
      },
      getWebSockets() {
        return sockets;
      },
    };

    const room = new ZoneRoomDO(mockState, env);
    const wsHost = createMockSocket();
    const wsGuest = createMockSocket();
    room.attachSocket('host_1', wsHost, { userId: 'u1', username: 'host' });
    room.attachSocket('guest_2', wsGuest, { userId: 'u2', username: 'guest' });

    room.handleClientMessage(
      'host_1',
      JSON.stringify({
        type: 'join-zone',
        payload: { zoneId: 'lantern_plaza', avatar: { x: 4, y: 5, z: 0 } },
      }),
      1000
    );
    room.handleClientMessage(
      'guest_2',
      JSON.stringify({
        type: 'join-zone',
        payload: { zoneId: 'lantern_plaza', avatar: { x: 2, y: 2, z: 0 } },
      }),
      1000
    );

    // Non-host speedhack without portalId is rejected
    room.handleClientMessage(
      'guest_2',
      JSON.stringify({
        type: 'update-avatar',
        payload: { seq: 1, avatar: { x: 40, y: 40, z: 0 } },
      }),
      2000
    );
    expect(
      wsGuest.sent.some(
        m => m.type === 'avatar-update-rejected' && m.payload.reason === 'speed-exceeded'
      )
    ).toBe(true);

    // Non-host legitimate portal teleport with portalId succeeds
    room.handleClientMessage(
      'guest_2',
      JSON.stringify({
        type: 'update-avatar',
        payload: { seq: 2, teleport: true, portalId: 'north_gate', avatar: { x: 42, y: 18, z: 1 } },
      }),
      2000
    );
    expect(room.clients.get('guest_2').avatar.x).toBe(42);
    expect(room.clients.get('guest_2').avatar.y).toBe(18);

    // Immediate second portal teleport inside 1500ms cooldown is rejected
    room.handleClientMessage(
      'guest_2',
      JSON.stringify({
        type: 'update-avatar',
        payload: { seq: 3, teleport: true, portalId: 'south_gate', avatar: { x: 2, y: 2, z: 0 } },
      }),
      2400
    );
    expect(room.clients.get('guest_2').avatar.x).toBe(42);

    // Simulate Durable Object hibernation wake into a fresh ZoneRoomDO instance
    const wokenRoom = new ZoneRoomDO(mockState, env);
    expect(wokenRoom.zoneId).toBe('lantern_plaza');
    expect(wokenRoom.hostId).toBe('host_1');
    expect(wokenRoom.version).toBeGreaterThanOrEqual(1);
    expect(wokenRoom.clients.get('guest_2').avatar.x).toBe(42);
    expect(wokenRoom.clients.get('guest_2').avatar.y).toBe(18);
  });

  it('rejects forged/revoked JWTs and extracts director role on ZoneRoomDO WebSocket upgrade', async () => {
    const { signJwt } = await import('../src/lib/crypto.js');
    const prevWsPair = globalThis.WebSocketPair;
    const prevResponse = globalThis.Response;
    class FakeSocket {
      accept() {}
      send() {}
      close() {}
      addEventListener() {}
    }
    globalThis.WebSocketPair = class {
      constructor() {
        this[0] = new FakeSocket();
        this[1] = new FakeSocket();
      }
    };
    globalThis.Response = class extends prevResponse {
      constructor(body, init) {
        if (init?.status === 101) {
          super(body, { ...init, status: 200 });
          Object.defineProperty(this, 'status', { value: 101 });
          Object.defineProperty(this, 'webSocket', { value: init.webSocket });
          return;
        }
        super(body, init);
      }
    };
    try {
      const secret = 'do-jwt-test-secret-0123456789abcdef';
      const revokedJtis = new Set(['jti_revoked']);
      const roomEnv = {
        JWT_SECRET: secret,
        REQUIRE_WS_AUTH: '1',
        DB: {
          prepare: () => ({
            bind: jti => ({
              first: async () => (revokedJtis.has(jti) ? { jti } : null),
            }),
          }),
        },
      };
      const room = new ZoneRoomDO({}, roomEnv);

      // 1. Forged token -> 401
      const badRes = await room.fetch(
        new Request('http://do/zone/ws?token=forged.bad.token', {
          headers: { upgrade: 'websocket' },
        })
      );
      expect(badRes.status).toBe(401);

      // 2. Revoked token -> 401
      const revokedTok = await signJwt(
        { sub: 'u_revoked', username: 'RevokedUser', role: 'player', jti: 'jti_revoked' },
        secret
      );
      const revRes = await room.fetch(
        new Request(`http://do/zone/ws?token=${revokedTok}`, {
          headers: { upgrade: 'websocket' },
        })
      );
      expect(revRes.status).toBe(401);

      // 3. Valid director JWT -> 101 with role & username extracted from payload
      const validTok = await signJwt(
        { sub: 'u_dir', username: 'DirectorOne', role: 'director', jti: 'jti_ok' },
        secret
      );
      const okRes = await room.fetch(
        new Request(`http://do/zone/ws?token=${validTok}`, {
          headers: { upgrade: 'websocket' },
        })
      );
      expect(okRes.status).toBe(101);
      const [entry] = [...room.clients.values()];
      expect(entry.userId).toBe('u_dir');
      expect(entry.username).toBe('DirectorOne');
      expect(entry.role).toBe('director');
    } finally {
      globalThis.WebSocketPair = prevWsPair;
      globalThis.Response = prevResponse;
    }
  });

  it('soft-archives items with active buyer entitlements and preserves buyer access while hiding from public', async () => {
    const { deleteCatalogItem } = await import('../src/lib/catalogPublish.js');
    const { streamCatalogItem } = await import('../src/lib/catalog.js');
    const now = new Date().toISOString();
    const cartR2 = new Map([['cartridges/game-perm.pxz', new Uint8Array([1, 2, 3, 4])]]);
    const buckets = {
      CARTRIDGES: {
        get: async k =>
          cartR2.has(k)
            ? { arrayBuffer: async () => cartR2.get(k).buffer, body: cartR2.get(k) }
            : null,
        delete: async k => cartR2.delete(k),
      },
    };
    const db = createMockD1();
    await db
      .prepare(
        `INSERT INTO catalog_items (
          id, slug, item_type, title, category, creator_id, creator_name, price_cents, pricing_mode,
          min_price_cents, r2_key, format, status, created_at, updated_at
        ) VALUES ('item_perm', 'game-perm', 'game', 'Perm Game', 'RPG', 'creator_1', 'Creator', 500, 'fixed', 500, 'cartridges/game-perm.pxz', '.pxz', 'published', ?, ?)`
      )
      .bind(now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO user_entitlements (id, user_id, item_id, source, paid_cents, status, granted_at)
         VALUES ('ent_perm', 'buyer_1', 'item_perm', 'purchase', 500, 'active', ?)`
      )
      .bind(now)
      .run();

    const delRes = await deleteCatalogItem({
      db,
      cartridgesBucket: buckets.CARTRIDGES,
      creatorId: 'creator_1',
      id: 'item_perm',
    });
    expect(delRes.status).toBe(200);
    expect(delRes.body.archived).toBe(true);
    expect(delRes.body.deleted).toBe(false);
    expect(cartR2.has('cartridges/game-perm.pxz')).toBe(true);

    // Unentitled anonymous user gets 404
    const anonStream = await streamCatalogItem({
      env: { DB: db, CARTRIDGES: buckets.CARTRIDGES },
      idOrSlug: 'item_perm',
      user: null,
    });
    expect(anonStream.status).toBe(404);

    // Entitled buyer still streams 200
    const buyerStream = await streamCatalogItem({
      env: { DB: db, CARTRIDGES: buckets.CARTRIDGES },
      idOrSlug: 'item_perm',
      user: { id: 'buyer_1' },
    });
    expect(buyerStream.status).toBe(200);
  });

  it('supports lockstep turns, shared-data persistence, session-role, and capabilities on ZoneRoomDO', async () => {
    const sockets = [];
    const storageMap = new Map();
    const mockState = {
      acceptWebSocket(ws) {
        sockets.push(ws);
      },
      getWebSockets() {
        return sockets;
      },
      storage: {
        async get(k) {
          return storageMap.get(k);
        },
        async put(k, v) {
          storageMap.set(k, JSON.parse(JSON.stringify(v)));
        },
      },
    };

    const room = new ZoneRoomDO(mockState, env);
    const wsHost = createMockSocket();
    const wsGuest = createMockSocket();
    room.attachSocket('host_1', wsHost, { userId: 'u1', username: 'host' });
    room.attachSocket('guest_2', wsGuest, { userId: 'u2', username: 'guest' });

    // 1. Capabilities advertised on connected frame
    const connected = wsHost.sent.find(m => m.type === 'connected');
    expect(connected?.payload?.capabilities).toEqual(
      expect.arrayContaining(['zone-sync', 'turn-lockstep', 'shared-data', 'session-roles'])
    );

    // 2. Lockstep turn-commit relays to peers with clientId + timestamp
    room.handleClientMessage(
      'host_1',
      JSON.stringify({
        type: 'turn-commit',
        payload: { turn: 3, seed: 99, commands: [{ unit: 'hero', move: [4, 5] }] },
      }),
      5000
    );
    const turnMsg = wsGuest.sent.find(m => m.type === 'turn-commit');
    expect(turnMsg?.payload?.turn).toBe(3);
    expect(turnMsg?.payload?.clientId).toBe('host_1');

    // 3. Non-host cannot change participant roles; host can promote/demote player <-> spectator
    room.handleClientMessage(
      'guest_2',
      JSON.stringify({
        type: 'session-role',
        payload: { targetClientId: 'host_1', role: 'spectator' },
      }),
      5100
    );
    expect(wsGuest.sent.some(m => m.type === 'error' && m.payload.message.includes('roles'))).toBe(
      true
    );

    room.handleClientMessage(
      'host_1',
      JSON.stringify({
        type: 'session-role',
        payload: { targetClientId: 'guest_2', role: 'spectator' },
      }),
      5200
    );
    expect(room.clients.get('guest_2').role).toBe('spectator');
    expect(
      wsGuest.sent.some(
        m =>
          m.type === 'session-role-changed' &&
          m.payload.clientId === 'guest_2' &&
          m.payload.role === 'spectator'
      )
    ).toBe(true);

    // 4. Shared data upload broadcasts to peers and persists across hibernation wake
    room.handleClientMessage(
      'host_1',
      JSON.stringify({
        type: 'shared-data-upload',
        payload: { id: 'ghost_1', collection: 'ghost-runs', data: { timeMs: 41200 } },
      }),
      5300
    );
    expect(
      wsGuest.sent.some(m => m.type === 'shared-data-upload' && m.payload.id === 'ghost_1')
    ).toBe(true);

    // Wake fresh DO instance from hibernated storage and list shared-data
    const woken = new ZoneRoomDO(mockState, env);
    woken.handleClientMessage(
      'guest_2',
      JSON.stringify({
        type: 'shared-data-list',
        payload: { collection: 'ghost-runs', limit: 10 },
      }),
      5400
    );
    await new Promise(resolve => setTimeout(resolve, 10));
    const listMsg = wsGuest.sent.find(m => m.type === 'shared-data-list');
    expect(listMsg?.payload?.collection).toBe('ghost-runs');
    expect(listMsg?.payload?.items).toHaveLength(1);
    expect(listMsg?.payload?.items[0].data.timeMs).toBe(41200);
  });

  it('prunes expired and closed edge_lobbies during scheduled cleanup', async () => {
    const { runScheduledCleanup } = await import('../src/index.js');
    const past = new Date(Date.now() - 60_000).toISOString();
    const future = new Date(Date.now() + 600_000).toISOString();
    const now = new Date().toISOString();

    await env.DB.prepare(
      `INSERT INTO edge_lobbies (id, zone_id, game_id, title, host_id, host_name, is_public, player_count, max_players, status, expires_at, created_at, updated_at)
       VALUES ('lob_exp', 'z1', 'g1', 'Expired', 'u1', 'H', 1, 1, 8, 'open', ?, ?, ?),
              ('lob_closed', 'z2', 'g1', 'Closed', 'u1', 'H', 1, 0, 8, 'closed', ?, ?, ?),
              ('lob_live', 'z3', 'g1', 'Live', 'u1', 'H', 1, 2, 8, 'open', ?, ?, ?)`
    )
      .bind(past, now, now, future, now, now, future, now, now)
      .run();

    const result = await runScheduledCleanup(env);
    expect(result.pruned).toBe(true);

    const remaining = await env.DB.prepare('SELECT id FROM edge_lobbies').all();
    expect(remaining.results.map(r => r.id)).toEqual(['lob_live']);
  });
});
