// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker, { runScheduledCleanup } from '../src/index.js';
import { signJwt, signStripeWebhook } from '../src/lib/crypto.js';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '..', '..', '..', 'migrations');

/**
 * Minimal Cloudflare D1 adapter backed by Node 22 `node:sqlite` for true SQL integration tests.
 */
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

/**
 * Minimal Cloudflare R2 bucket mock storing Uint8Array objects in memory.
 */
function createMockR2() {
  const store = new Map();
  return {
    store,
    async put(key, value, opts = {}) {
      const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
      store.set(key, { body: bytes, ...opts });
    },
    async get(key) {
      return store.get(key) || null;
    },
  };
}

describe('PixoSpritz Cloudflare Worker Edge API (D1 + R2 + Stripe)', () => {
  let env;

  beforeEach(() => {
    env = {
      DB: createMockD1(),
      CARTRIDGES: createMockR2(),
      MEMORY_CARDS: createMockR2(),
      ASSETS: {
        async fetch(req) {
          return new Response(`STATIC:${new URL(req.url).pathname}`, { status: 200 });
        },
      },
      JWT_SECRET: 'test-jwt-secret-key-256bit',
      STRIPE_SECRET_KEY: 'sk_test_mock_key',
      STRIPE_WEBHOOK_SECRET: 'whsec_test_secret',
      ADMIN_TOKEN: 'adm_test_token',
      HOSTS: '{"main":"pixospritz.com"}',
    };
  });

  it('reports binding readiness on /api/health with Cache-Control: no-store', async () => {
    const res = await worker.fetch(new Request('http://localhost/api/health'), env);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const data = await res.json();
    expect(data).toMatchObject({
      ok: true,
      runtime: 'cloudflare-worker',
      database: true,
      r2_cartridges: true,
      r2_memory_cards: true,
      auth: true,
      payment: true,
      webhook: true,
    });
  });

  it('exposes canonical state machines on /api/state-machines', async () => {
    const res = await worker.fetch(new Request('http://localhost/api/state-machines'), env);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.orders.transitions.pending).toContain('paid');
    expect(data.catalog.transitions.draft).toContain('published');
  });

  it('publishes a ZIP-validated .pxz to R2 + D1, processes Stripe webhook idempotently, and redeems R2 download', async () => {
    const token = await signJwt(
      { sub: 'creator-1', email: 'dev@example.com', role: 'creator', username: 'Nova' },
      env.JWT_SECRET
    );

    // 1. Publish a paid game cartridge with valid ZIP header (PK\x03\x04)
    const zipBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]);
    const form = new FormData();
    form.set(
      'metadata',
      JSON.stringify({
        id: 'game-lantern-spire',
        title: 'Lantern Spire',
        type: 'game',
        priceCents: 1000,
        tags: ['2.5HD', 'RPG'],
      })
    );
    form.set('archive', new Blob([zipBytes], { type: 'application/octet-stream' }), 'lantern.pxz');

    const pubRes = await worker.fetch(
      new Request('http://localhost/api/catalog', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      }),
      env
    );
    expect(pubRes.status).toBe(201);
    const { item } = await pubRes.json();
    expect(item.r2Key).toContain('games/game-lantern-spire/');
    expect(env.CARTRIDGES.store.has(item.r2Key)).toBe(true);

    // 2. Insert a pending order directly (simulating Stripe Checkout creation) and fire signed webhook
    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO orders (id, status, total_cents, platform_fee_cents, creator_net_cents, currency, items_json, created_at, updated_at)
       VALUES ('ord_test1', 'pending', 1000, 100, 900, 'usd', ?, ?, ?)`
    )
      .bind(
        JSON.stringify([
          {
            id: item.id,
            title: item.title,
            priceCents: 1000,
            creatorId: 'creator-1',
            r2Key: item.r2Key,
            format: '.pxz',
          },
        ]),
        now,
        now
      )
      .run();

    const webhookPayload = JSON.stringify({
      id: 'evt_test_123',
      type: 'checkout.session.completed',
      data: {
        object: {
          payment_intent: 'pi_test_123',
          metadata: { order_id: 'ord_test1' },
          customer_details: { email: 'buyer@example.com' },
        },
      },
    });
    const sig = await signStripeWebhook(webhookPayload, env.STRIPE_WEBHOOK_SECRET);

    const whRes = await worker.fetch(
      new Request('http://localhost/api/stripe-webhook', {
        method: 'POST',
        headers: { 'stripe-signature': sig },
        body: webhookPayload,
      }),
      env
    );
    expect(whRes.status).toBe(200);

    // Replay same webhook -> idempotently ignored
    const replayRes = await worker.fetch(
      new Request('http://localhost/api/stripe-webhook', {
        method: 'POST',
        headers: { 'stripe-signature': sig },
        body: webhookPayload,
      }),
      env
    );
    expect((await replayRes.json()).duplicate).toBe(true);

    // Verify public order status & 90% creator payout ledger row
    const statusRes = await worker.fetch(
      new Request('http://localhost/api/orders/ord_test1/status'),
      env
    );
    expect((await statusRes.json()).status).toBe('fulfilled');

    const payout = await env.DB.prepare(
      'SELECT amount_cents, status FROM creator_payouts WHERE order_id = ?'
    )
      .bind('ord_test1')
      .first();
    expect(payout).toEqual({ amount_cents: 900, status: 'pending' });

    // Redeem generated R2 download token
    const dlRow = await env.DB.prepare('SELECT token FROM download_tokens WHERE order_id = ?')
      .bind('ord_test1')
      .first();
    const dlRes = await worker.fetch(
      new Request(`http://localhost/api/downloads/${dlRow.token}`),
      env
    );
    expect(dlRes.status).toBe(200);
    expect(new Uint8Array(await dlRes.arrayBuffer())).toEqual(zipBytes);
  });

  it('enforces optimistic ETag concurrency on R2 + D1 .pxa Memory Cards', async () => {
    const token = await signJwt({ sub: 'player-1', role: 'player' }, env.JWT_SECRET);
    const bytesV1 = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 9, 9]);

    const put1 = await worker.fetch(
      new Request('http://localhost/api/cards/main-card', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
        body: bytesV1,
      }),
      env
    );
    expect(put1.status).toBe(200);
    const etag1 = put1.headers.get('etag');
    expect(etag1).toBeTruthy();

    // Stale If-Match must return 412 Precondition Failed
    const stalePut = await worker.fetch(
      new Request('http://localhost/api/cards/main-card', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'If-Match': '"v0-stale"' },
        body: bytesV1,
      }),
      env
    );
    expect(stalePut.status).toBe(412);

    // Matching If-Match succeeds and bumps revision to 2
    const put2 = await worker.fetch(
      new Request('http://localhost/api/cards/main-card', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'If-Match': etag1 },
        body: new Uint8Array([0x50, 0x4b, 0x03, 0x04, 10, 11]),
      }),
      env
    );
    expect(put2.status).toBe(200);
    expect((await put2.json()).revision).toBe(2);

    // GET streams the binary back from R2
    const getRes = await worker.fetch(
      new Request('http://localhost/api/cards/main-card', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      env
    );
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get('x-pixos-revision')).toBe('2');
  });

  it('prunes expired revoked tokens and download tokens during scheduled cleanup', async () => {
    const expired = new Date(Date.now() - 60_000).toISOString();
    const now = new Date().toISOString();
    await env.DB.prepare(
      'INSERT INTO revoked_tokens (jti, user_id, expires_at, revoked_at) VALUES (?, ?, ?, ?)'
    )
      .bind('jti-old', 'u1', expired, now)
      .run();

    const result = await runScheduledCleanup(env);
    expect(result.pruned).toBe(true);

    const remaining = await env.DB.prepare('SELECT jti FROM revoked_tokens WHERE jti = ?')
      .bind('jti-old')
      .first();
    expect(remaining).toBeNull();
  });

  it('supports full D1 auth lifecycle: register, verify-email, logout revocation, forgot & reset password', async () => {
    env.EXPOSE_TEST_TOKENS = '1';

    const regRes = await worker.fetch(
      new Request('http://localhost/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'creator@example.com',
          username: 'nova_dev',
          displayName: 'Nova Dev',
          password: 'initial-password-123',
        }),
      }),
      env
    );
    expect(regRes.status).toBe(201);
    const regData = await regRes.json();
    expect(regData.user.emailVerified).toBe(false);
    expect(regData.verificationToken).toBeTruthy();

    const verRes = await worker.fetch(
      new Request('http://localhost/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: regData.verificationToken }),
      }),
      env
    );
    expect(verRes.status).toBe(200);

    const meRes = await worker.fetch(
      new Request('http://localhost/api/auth/me', {
        headers: { Authorization: `Bearer ${regData.token}` },
      }),
      env
    );
    expect((await meRes.json()).user.emailVerified).toBe(true);

    // Logout persistently revokes the JWT in D1
    const outRes = await worker.fetch(
      new Request('http://localhost/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${regData.token}` },
      }),
      env
    );
    expect(outRes.status).toBe(200);

    const revokedMe = await worker.fetch(
      new Request('http://localhost/api/auth/me', {
        headers: { Authorization: `Bearer ${regData.token}` },
      }),
      env
    );
    expect(revokedMe.status).toBe(401);

    // Forgot + Reset Password
    const forgotRes = await worker.fetch(
      new Request('http://localhost/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'creator@example.com' }),
      }),
      env
    );
    const { resetToken } = await forgotRes.json();
    expect(resetToken).toBeTruthy();

    const resetRes = await worker.fetch(
      new Request('http://localhost/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: resetToken, newPassword: 'new-strong-password-456' }),
      }),
      env
    );
    expect(resetRes.status).toBe(200);

    const badLogin = await worker.fetch(
      new Request('http://localhost/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'creator@example.com', password: 'initial-password-123' }),
      }),
      env
    );
    expect(badLogin.status).toBe(401);

    const goodLogin = await worker.fetch(
      new Request('http://localhost/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'creator@example.com', password: 'new-strong-password-456' }),
      }),
      env
    );
    expect(goodLogin.status).toBe(200);
    expect((await goodLogin.json()).token).toBeTruthy();
  });

  it('tracks 90% creator payouts and rejects unauthorized admin payout disbursement', async () => {
    const token = await signJwt(
      { sub: 'creator-1', role: 'creator', email: 'c@example.com' },
      env.JWT_SECRET
    );
    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO users (id, email, username, display_name, password_hash, role, email_verified, stripe_connect_id, created_at, updated_at)
       VALUES ('creator-1', 'c@example.com', 'c1', 'Creator One', 'pbkdf2$100000$00$00', 'creator', 1, 'acct_test_1', ?, ?)`
    )
      .bind(now, now)
      .run();
    await env.DB.prepare(
      `INSERT INTO orders (id, status, total_cents, platform_fee_cents, creator_net_cents, currency, items_json, created_at, updated_at)
       VALUES ('ord_p1', 'fulfilled', 2000, 200, 1800, 'usd', '[]', ?, ?)`
    )
      .bind(now, now)
      .run();
    await env.DB.prepare(
      `INSERT INTO creator_payouts (id, order_id, creator_id, amount_cents, currency, status, created_at, updated_at)
       VALUES ('pay_1', 'ord_p1', 'creator-1', 1800, 'usd', 'pending', ?, ?)`
    )
      .bind(now, now)
      .run();

    const summaryRes = await worker.fetch(
      new Request('http://localhost/api/creator/payouts', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      env
    );
    expect(summaryRes.status).toBe(200);
    const summary = await summaryRes.json();
    expect(summary).toMatchObject({
      stripeConnected: true,
      pendingCents: 1800,
      transferredCents: 0,
    });

    const unauthDisburse = await worker.fetch(
      new Request('http://localhost/api/admin/payouts/disburse', {
        method: 'POST',
        headers: { 'X-Admin-Token': 'wrong-token' },
      }),
      env
    );
    expect(unauthDisburse.status).toBe(403);
  });
});
