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
});
