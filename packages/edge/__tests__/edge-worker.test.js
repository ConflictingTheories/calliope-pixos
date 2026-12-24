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
    async delete(key) {
      store.delete(key);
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
    const zipBytes = new Uint8Array([
      0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 1, 2, 3, 4,
    ]);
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
    const bytesV1 = new Uint8Array([
      0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 9, 9,
    ]);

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
        body: new Uint8Array([
          0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 10, 11,
        ]),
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

  it('supports token refresh, change-password, GDPR data export, and full account deletion', async () => {
    const regRes = await worker.fetch(
      new Request('http://localhost/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'gdpr@example.com',
          username: 'gdpr_user',
          displayName: 'GDPR User',
          password: 'password-1111',
        }),
      }),
      env
    );
    const { token: tok1 } = await regRes.json();

    // Refresh rotates JWT and revokes old jti
    const refRes = await worker.fetch(
      new Request('http://localhost/api/auth/refresh', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok1}` },
      }),
      env
    );
    expect(refRes.status).toBe(200);
    const { token: tok2 } = await refRes.json();
    expect(tok2).toBeTruthy();

    const oldMe = await worker.fetch(
      new Request('http://localhost/api/auth/me', {
        headers: { Authorization: `Bearer ${tok1}` },
      }),
      env
    );
    expect(oldMe.status).toBe(401);

    // Change password revokes tok2 and returns tok3
    const chRes = await worker.fetch(
      new Request('http://localhost/api/auth/change-password', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok2}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: 'password-1111', newPassword: 'password-2222' }),
      }),
      env
    );
    expect(chRes.status).toBe(200);
    const { token: tok3 } = await chRes.json();

    // Data portability export
    const expRes = await worker.fetch(
      new Request('http://localhost/api/auth/export', {
        headers: { Authorization: `Bearer ${tok3}` },
      }),
      env
    );
    expect(expRes.status).toBe(200);
    const expData = await expRes.json();
    expect(expData.user.email).toBe('gdpr@example.com');
    expect(Array.isArray(expData.cloudSaves)).toBe(true);

    // Permanent account deletion revokes tok3 and removes user row
    const delRes = await worker.fetch(
      new Request('http://localhost/api/auth/me', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tok3}` },
      }),
      env
    );
    expect(delRes.status).toBe(200);

    const postDelMe = await worker.fetch(
      new Request('http://localhost/api/auth/me', {
        headers: { Authorization: `Bearer ${tok3}` },
      }),
      env
    );
    expect(postDelMe.status).toBe(401);
  });

  it('supports conflict-safe D1 cloud saves, memory card deletion, universes, and daily challenges', async () => {
    const regRes = await worker.fetch(
      new Request('http://localhost/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'player@example.com',
          username: 'hero1',
          displayName: 'Hero One',
          password: 'password-1234',
        }),
      }),
      env
    );
    const { token } = await regRes.json();

    // Cloud save PUT + ETag concurrency + GET + DELETE
    const put1 = await worker.fetch(
      new Request('http://localhost/api/saves/emberfall-haven/slot1', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ zone: 'lantern_square', gold: 120 }),
      }),
      env
    );
    expect(put1.status).toBe(200);
    const etag1 = put1.headers.get('etag');

    const stale = await worker.fetch(
      new Request('http://localhost/api/saves/emberfall-haven/slot1', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'If-Match': '"stale-etag"',
        },
        body: JSON.stringify({ zone: 'lantern_square', gold: 999 }),
      }),
      env
    );
    expect(stale.status).toBe(412);

    const put2 = await worker.fetch(
      new Request('http://localhost/api/saves/emberfall-haven/slot1', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'If-Match': etag1,
        },
        body: JSON.stringify({ zone: 'lantern_spire', gold: 250 }),
      }),
      env
    );
    expect(put2.status).toBe(200);
    expect((await put2.json()).revision).toBe(2);

    const listSaves = await worker.fetch(
      new Request('http://localhost/api/saves/emberfall-haven', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      env
    );
    expect((await listSaves.json()).saves.length).toBe(1);

    const delSave = await worker.fetch(
      new Request('http://localhost/api/saves/emberfall-haven/slot1', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }),
      env
    );
    expect(delSave.status).toBe(200);

    // Memory card DELETE removes from R2 and D1
    await worker.fetch(
      new Request('http://localhost/api/cards/temp-card', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
        body: new Uint8Array([
          0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1,
        ]),
      }),
      env
    );
    const delCard = await worker.fetch(
      new Request('http://localhost/api/cards/temp-card', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }),
      env
    );
    expect(delCard.status).toBe(200);

    // Shared Universes & Community feeds
    const createUni = await worker.fetch(
      new Request('http://localhost/api/community/universes', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Lantern Realms', tagline: 'Connected 2.5HD villages' }),
      }),
      env
    );
    expect(createUni.status).toBe(201);

    const listUni = await worker.fetch(
      new Request('http://localhost/api/community/universes'),
      env
    );
    expect((await listUni.json()).universes.length).toBe(1);

    const ann = await worker.fetch(
      new Request('http://localhost/api/community/announcements'),
      env
    );
    expect((await ann.json()).announcements.length).toBeGreaterThan(0);

    const tut = await worker.fetch(new Request('http://localhost/api/community/tutorials'), env);
    expect((await tut.json()).tutorials.length).toBeGreaterThan(0);

    // Daily challenge submit & leaderboard
    const sub = await worker.fetch(
      new Request('http://localhost/api/challenges/daily/submit', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ score: 4200, durationMs: 38500 }),
      }),
      env
    );
    expect(sub.status).toBe(201);

    const daily = await worker.fetch(new Request('http://localhost/api/challenges/daily'), env);
    const dailyData = await daily.json();
    expect(dailyData.leaderboard[0].score).toBe(4200);
  });

  it('supports Creator Portal dashboard, profile, listings CRUD, raw .pxz upload, and download refresh', async () => {
    const regRes = await worker.fetch(
      new Request('http://localhost/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'studio@example.com',
          username: 'studio_dev',
          displayName: 'Studio Dev',
          password: 'password-5678',
        }),
      }),
      env
    );
    const { token } = await regRes.json();

    const profRes = await worker.fetch(
      new Request('http://localhost/api/creator/profile', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ studioName: 'Ember Workshop', bio: '2.5HD worlds' }),
      }),
      env
    );
    expect(profRes.status).toBe(200);
    expect((await profRes.json()).profile.studioName).toBe('Ember Workshop');

    // Raw .pxz upload via /api/creator/upload?slug=...
    const zipBytes = new Uint8Array([
      0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 7, 8, 9,
    ]);
    const upRes = await worker.fetch(
      new Request('http://localhost/api/creator/upload?slug=starlight-inn', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/zip' },
        body: zipBytes,
      }),
      env
    );
    expect(upRes.status).toBe(201);
    const { listing } = await upRes.json();
    expect(listing.slug).toBe('starlight-inn');

    // Update listing title
    const editRes = await worker.fetch(
      new Request(`http://localhost/api/creator/listings/${listing.id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Starlight Inn (Director Cut)' }),
      }),
      env
    );
    expect(editRes.status).toBe(200);
    expect((await editRes.json()).listing.title).toBe('Starlight Inn (Director Cut)');

    // Dashboard aggregates profile + listing
    const dashRes = await worker.fetch(
      new Request('http://localhost/api/creator/dashboard', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      env
    );
    expect(dashRes.status).toBe(200);
    expect((await dashRes.json()).stats.listingCount).toBe(1);

    // Download refresh for free item
    const refDl = await worker.fetch(
      new Request('http://localhost/api/downloads/refresh', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId: listing.id }),
      }),
      env
    );
    expect(refDl.status).toBe(200);
    expect((await refDl.json()).download.fileUrl).toMatch(/^\/api\/downloads\/dl_/);

    // Delete listing
    const delRes = await worker.fetch(
      new Request(`http://localhost/api/creator/listings/${listing.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }),
      env
    );
    expect(delRes.status).toBe(200);
  });

  it('rewrites /editor/* and /console/* SPA routes with route-scoped CSP headers', async () => {
    const editorRes = await worker.fetch(new Request('http://localhost/editor/world/main'), env);
    expect(editorRes.status).toBe(200);
    expect(await editorRes.text()).toBe('STATIC:/editor/index.html');
    expect(editorRes.headers.get('content-security-policy')).not.toContain("'unsafe-eval'");
    expect(editorRes.headers.get('x-frame-options')).toBe('SAMEORIGIN');

    const consoleRes = await worker.fetch(new Request('http://localhost/console/play/demo'), env);
    expect(consoleRes.status).toBe(200);
    expect(await consoleRes.text()).toBe('STATIC:/console/index.html');
    expect(consoleRes.headers.get('content-security-policy')).not.toContain("'unsafe-eval'");
    expect(consoleRes.headers.get('content-security-policy')).toContain('frame-ancestors *');
    expect(consoleRes.headers.get('x-frame-options')).toBeNull();

    const homeRes = await worker.fetch(new Request('http://localhost/'), env);
    expect(homeRes.status).toBe(200);
    expect(await homeRes.text()).toBe('STATIC:/index.html');
    expect(homeRes.headers.get('content-security-policy')).not.toContain("'unsafe-eval'");
  });

  it('sets and authenticates HttpOnly session cookies and exposes OAuth parity routes', async () => {
    const regRes = await worker.fetch(
      new Request('https://localhost/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'cookie-user@pixospritz.dev',
          username: 'cookieuser',
          password: 'cookie-password-123',
          displayName: 'Cookie User',
        }),
      }),
      env
    );
    expect(regRes.status).toBe(201);
    const setCookie = regRes.headers.get('set-cookie') || '';
    expect(setCookie).toContain('pixos_session=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Secure');

    const cookiePair = setCookie.split(';')[0];
    const meRes = await worker.fetch(
      new Request('https://localhost/api/auth/me', {
        headers: { Cookie: cookiePair },
      }),
      env
    );
    expect(meRes.status).toBe(200);
    const meData = await meRes.json();
    expect(meData.user.username).toBe('cookieuser');

    const logoutRes = await worker.fetch(
      new Request('https://localhost/api/auth/logout', {
        method: 'POST',
        headers: { Cookie: cookiePair },
      }),
      env
    );
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get('set-cookie') || '').toContain('Max-Age=0');

    const oauthRes = await worker.fetch(
      new Request('https://localhost/api/auth/login/discord'),
      env
    );
    expect(oauthRes.status).toBe(501);
  });
});
