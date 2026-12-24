// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker, { ZoneRoomDO } from '../src/index.js';
import {
  buildCorsHeaders,
  CSP_CONSOLE,
  CSP_STUDIO,
  withStaticSecurityHeaders,
} from '../src/http.js';
import { signStripeWebhook } from '../src/lib/crypto.js';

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

describe('P0 Security Hardening — CORS, token_version, WS Tickets, Portal Registry & MIME', () => {
  let env;

  beforeEach(() => {
    env = {
      DB: createMockD1(),
      JWT_SECRET: 'p0-security-test-secret-256bit',
      DISABLE_RATE_LIMIT: '1',
      EXPOSE_TEST_TOKENS: '1',
    };
  });

  it('blocks untrusted Origin reflection in buildCorsHeaders when ALLOWED_ORIGINS is unset', () => {
    const prodApi = 'https://pixospritz.com';
    const untrustedOrigin = ['https', '://', 'untrusted.test'].join('');
    const evilReq = new Request(prodApi, {
      headers: { Origin: untrustedOrigin },
    });
    const evilHeaders = buildCorsHeaders(evilReq, {});
    expect(evilHeaders['Access-Control-Allow-Origin']).toBeUndefined();
    expect(evilHeaders.Vary).toBe('Origin');

    const trustedReq = new Request(prodApi, {
      headers: { Origin: prodApi },
    });
    const trustedHeaders = buildCorsHeaders(trustedReq, {});
    expect(trustedHeaders['Access-Control-Allow-Origin']).toBe(prodApi);

    // Localhost origin is allowed only on loopback requests
    const localReq = new Request('http://localhost/api/catalog', {
      headers: { Origin: 'http://localhost' },
    });
    expect(buildCorsHeaders(localReq, {})['Access-Control-Allow-Origin']).toBe('http://localhost');
    const localToProdReq = new Request(prodApi, {
      headers: { Origin: 'http://localhost' },
    });
    expect(buildCorsHeaders(localToProdReq, {})['Access-Control-Allow-Origin']).toBeUndefined();
  });

  it('invalidates all prior user JWTs on password change and password reset via token_version', async () => {
    const regRes = await worker.fetch(
      new Request('http://localhost/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'tvtest@pixospritz.dev',
          username: 'tvtest',
          password: 'OldPassword123!',
        }),
      }),
      env
    );
    expect(regRes.status).toBe(201);
    const { token: sessionA } = await regRes.json();

    // Second login from another device
    const loginRes = await worker.fetch(
      new Request('http://localhost/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'tvtest@pixospritz.dev', password: 'OldPassword123!' }),
      }),
      env
    );
    expect(loginRes.status).toBe(200);
    const { token: sessionB } = await loginRes.json();

    // Change password using sessionA -> invalidates BOTH sessionA and sessionB
    const changeRes = await worker.fetch(
      new Request('http://localhost/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionA}`,
        },
        body: JSON.stringify({
          currentPassword: 'OldPassword123!',
          newPassword: 'NewPassword456!',
        }),
      }),
      env
    );
    expect(changeRes.status).toBe(200);
    const { token: sessionC } = await changeRes.json();

    const meB = await worker.fetch(
      new Request('http://localhost/api/auth/me', {
        headers: { Authorization: `Bearer ${sessionB}` },
      }),
      env
    );
    expect(meB.status).toBe(401);

    const meC = await worker.fetch(
      new Request('http://localhost/api/auth/me', {
        headers: { Authorization: `Bearer ${sessionC}` },
      }),
      env
    );
    expect(meC.status).toBe(200);

    // Password reset also bumps token_version and invalidates sessionC
    const reqReset = await worker.fetch(
      new Request('http://localhost/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'tvtest@pixospritz.dev' }),
      }),
      env
    );
    const { resetToken } = await reqReset.json();
    const completeReset = await worker.fetch(
      new Request('http://localhost/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: resetToken, newPassword: 'ResetPassword789!' }),
      }),
      env
    );
    expect(completeReset.status).toBe(200);

    const meCAfterReset = await worker.fetch(
      new Request('http://localhost/api/auth/me', {
        headers: { Authorization: `Bearer ${sessionC}` },
      }),
      env
    );
    expect(meCAfterReset.status).toBe(401);
  });

  it('issues single-use zone-bound WS join tickets and rejects reuse, wrong zone, or API misuse', async () => {
    const regRes = await worker.fetch(
      new Request('http://localhost/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'wsuser@pixospritz.dev',
          username: 'wsuser',
          password: 'Password123!',
        }),
      }),
      env
    );
    const { token } = await regRes.json();

    const ticketRes = await worker.fetch(
      new Request('http://localhost/api/zones/lantern_plaza/ticket', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }),
      env
    );
    expect(ticketRes.status).toBe(201);
    const { ticket, zoneId, expiresInSec } = await ticketRes.json();
    expect(zoneId).toBe('lantern_plaza');
    expect(expiresInSec).toBe(30);

    // Ticket cannot be used to call /api/auth/me
    const apiMisuse = await worker.fetch(
      new Request('http://localhost/api/auth/me', {
        headers: { Authorization: `Bearer ${ticket}` },
      }),
      env
    );
    expect(apiMisuse.status).toBe(401);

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
      const wrongZoneRoom = new ZoneRoomDO({}, { ...env, REQUIRE_WS_AUTH: '1' });
      const wrongRes = await wrongZoneRoom.fetch(
        new Request(`http://do/zone/ws?zoneId=other_zone&ticket=${ticket}`, {
          headers: { upgrade: 'websocket' },
        })
      );
      expect(wrongRes.status).toBe(401);

      const room = new ZoneRoomDO({}, { ...env, REQUIRE_WS_AUTH: '1' });
      const firstJoin = await room.fetch(
        new Request(`http://do/zone/ws?zoneId=lantern_plaza&ticket=${ticket}`, {
          headers: { upgrade: 'websocket' },
        })
      );
      expect(firstJoin.status).toBe(101);

      // Single-use: replaying the same ticket fails with 401
      const replayJoin = await room.fetch(
        new Request(`http://do/zone/ws?zoneId=lantern_plaza&ticket=${ticket}`, {
          headers: { upgrade: 'websocket' },
        })
      );
      expect(replayJoin.status).toBe(401);
    } finally {
      globalThis.WebSocketPair = prevWsPair;
      globalThis.Response = prevResponse;
    }
  });

  it('enforces registered zone portals on non-host teleports and serves canonical .pxz MIME type', () => {
    const mkSock = () => {
      const sent = [];
      return {
        sent,
        send(raw) {
          sent.push(JSON.parse(raw));
        },
      };
    };
    const room = new ZoneRoomDO({}, env);
    const wsHost = mkSock();
    const wsGuest = mkSock();
    room.attachSocket('host_1', wsHost, { userId: 'u1', username: 'host' });
    room.attachSocket('guest_2', wsGuest, { userId: 'u2', username: 'guest' });

    // Host registers valid portals
    room.handleClientMessage(
      'host_1',
      JSON.stringify({ type: 'register-portals', payload: { portals: ['north_gate'] } }),
      1000
    );
    expect(wsHost.sent.some(m => m.type === 'portals-registered' && m.payload.count === 1)).toBe(
      true
    );

    // Guest attempting unregistered portalId is rejected with unknown-portal
    room.handleClientMessage(
      'guest_2',
      JSON.stringify({
        type: 'update-avatar',
        payload: { seq: 1, teleport: true, portalId: 'forged_portal', avatar: { x: 50, y: 50 } },
      }),
      3000
    );
    expect(
      wsGuest.sent.some(
        m => m.type === 'avatar-update-rejected' && m.payload.reason === 'unknown-portal'
      )
    ).toBe(true);

    // Guest using registered portalId succeeds
    room.handleClientMessage(
      'guest_2',
      JSON.stringify({
        type: 'update-avatar',
        payload: { seq: 2, teleport: true, portalId: 'north_gate', avatar: { x: 50, y: 50 } },
      }),
      3000
    );
    expect(room.clients.get('guest_2').avatar.x).toBe(50);

    // Static .pxz response carries canonical MIME type
    const res = withStaticSecurityHeaders(new Response(new Uint8Array([1, 2])), '/demos/a.pxz');
    expect(res.headers.get('Content-Type')).toBe('application/x-pixospritz+zip');
    expect(CSP_STUDIO).not.toContain("'unsafe-eval'");
    expect(CSP_CONSOLE).not.toContain("'unsafe-eval'");
  });

  it('reverses pending payouts and revokes entitlements on Stripe charge.dispute.created', async () => {
    const webhookSecret = 'whsec_dispute_test';
    const disputeEnv = { ...env, STRIPE_WEBHOOK_SECRET: webhookSecret };
    const now = new Date().toISOString();
    await disputeEnv.DB.prepare(
      `INSERT INTO orders (id, user_id, status, total_cents, platform_fee_cents, creator_net_cents, currency, stripe_payment_intent, items_json, created_at, updated_at)
       VALUES ('ord_disp1', 'buyer_d', 'fulfilled', 1000, 100, 900, 'usd', 'pi_disp_1', '[]', ?, ?)`
    )
      .bind(now, now)
      .run();
    await disputeEnv.DB.prepare(
      `INSERT INTO creator_payouts (id, order_id, creator_id, amount_cents, currency, status, created_at, updated_at)
       VALUES ('pay_disp1', 'ord_disp1', 'creator_d', 900, 'usd', 'pending', ?, ?)`
    )
      .bind(now, now)
      .run();
    await disputeEnv.DB.prepare(
      `INSERT INTO catalog_items (id, slug, item_type, title, category, creator_id, creator_name, price_cents, pricing_mode, min_price_cents, r2_key, format, status, created_at, updated_at)
       VALUES ('item_d', 'item-d', 'game', 'Dispute Game', 'RPG', 'creator_d', 'Creator D', 1000, 'fixed', 1000, 'games/item-d.pxz', '.pxz', 'published', ?, ?)`
    )
      .bind(now, now)
      .run();
    await disputeEnv.DB.prepare(
      `INSERT INTO user_entitlements (id, user_id, item_id, order_id, source, paid_cents, status, granted_at)
       VALUES ('ent_disp1', 'buyer_d', 'item_d', 'ord_disp1', 'purchase', 1000, 'active', ?)`
    )
      .bind(now)
      .run();

    const payload = JSON.stringify({
      id: 'evt_dispute_1',
      type: 'charge.dispute.created',
      data: { object: { payment_intent: 'pi_disp_1' } },
    });
    const sig = await signStripeWebhook(payload, webhookSecret);
    const res = await worker.fetch(
      new Request('http://localhost/api/stripe-webhook', {
        method: 'POST',
        headers: { 'stripe-signature': sig },
        body: payload,
      }),
      disputeEnv
    );
    expect(res.status).toBe(200);

    const payout = await disputeEnv.DB.prepare('SELECT status FROM creator_payouts WHERE id = ?')
      .bind('pay_disp1')
      .first();
    const ent = await disputeEnv.DB.prepare('SELECT status FROM user_entitlements WHERE id = ?')
      .bind('ent_disp1')
      .first();
    expect(payout.status).toBe('reversed');
    expect(ent.status).toBe('revoked');
  });
});
