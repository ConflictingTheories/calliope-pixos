// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../src/index.js';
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

function createMockR2() {
  const store = new Map();
  return {
    store,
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

async function registerUser(env, { email, username, displayName }) {
  const res = await worker.fetch(
    new Request('http://localhost/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, username, displayName, password: 'strong-password-123' }),
    }),
    env
  );
  return res.json();
}

describe('Wave 3 — Marketplace Completeness (Entitlements, Releases, PWYW, Analytics, Verification)', () => {
  let env;

  beforeEach(() => {
    env = {
      DB: createMockD1(),
      CARTRIDGES: createMockR2(),
      MEMORY_CARDS: createMockR2(),
      JWT_SECRET: 'wave3-test-jwt-secret-key',
      STRIPE_SECRET_KEY: 'sk_test_mock_key',
      STRIPE_WEBHOOK_SECRET: 'whsec_wave3_secret',
      EXPOSE_TEST_TOKENS: '1',
      DISABLE_RATE_LIMIT: '1',
    };
  });

  it('gates paid publishing and Stripe Connect behind email_verified, then unlocks after verification', async () => {
    const reg = await registerUser(env, {
      email: 'unverified@example.com',
      username: 'unverified_dev',
      displayName: 'Unverified Dev',
    });

    // Blocked from publishing paid listing
    const paidBlocked = await worker.fetch(
      new Request('http://localhost/api/creator/listings', {
        method: 'POST',
        headers: { Authorization: `Bearer ${reg.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Paid VN', slug: 'paid-vn', priceCents: 900 }),
      }),
      env
    );
    expect(paidBlocked.status).toBe(403);
    expect((await paidBlocked.json()).code).toBe('EMAIL_NOT_VERIFIED');

    // Blocked from Stripe Connect onboarding
    const connectBlocked = await worker.fetch(
      new Request('http://localhost/api/creator/stripe-connect', {
        method: 'POST',
        headers: { Authorization: `Bearer ${reg.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
      env
    );
    expect(connectBlocked.status).toBe(403);
    expect((await connectBlocked.json()).code).toBe('EMAIL_NOT_VERIFIED');

    // Verify email -> paid publishing now succeeds
    const verifyRes = await worker.fetch(
      new Request('http://localhost/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: reg.verificationToken }),
      }),
      env
    );
    expect(verifyRes.status).toBe(200);

    const paidOk = await worker.fetch(
      new Request('http://localhost/api/creator/listings', {
        method: 'POST',
        headers: { Authorization: `Bearer ${reg.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Paid VN',
          slug: 'paid-vn',
          pricingMode: 'pwyw',
          minPriceCents: 300,
          suggestedPriceCents: 700,
        }),
      }),
      env
    );
    expect(paidOk.status).toBe(201);
    const { listing } = await paidOk.json();
    expect(listing.pricingMode).toBe('pwyw');
    expect(listing.minPriceCents).toBe(300);
    expect(listing.suggestedPriceCents).toBe(700);
  });

  it('enforces PWYW floor, grants permanent entitlements on purchase/claim, and revokes on refund', async () => {
    const creator = await registerUser(env, {
      email: 'maker@example.com',
      username: 'maker',
      displayName: 'Maker',
    });
    await worker.fetch(
      new Request('http://localhost/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: creator.verificationToken }),
      }),
      env
    );
    const buyer = await registerUser(env, {
      email: 'buyer@example.com',
      username: 'buyer',
      displayName: 'Buyer',
    });

    // Publish PWYW item with $0 minimum (can be claimed free or tipped) + archive binary
    const zipV1 = new Uint8Array([
      0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 1, 1, 1,
    ]);
    const form = new FormData();
    form.set(
      'metadata',
      JSON.stringify({
        id: 'game-pwyw-short',
        title: 'Moonlit Cinema Short',
        type: 'game',
        pricingMode: 'pwyw',
        minPriceCents: 0,
        suggestedPriceCents: 500,
        version: '1.0.0',
        changelog: 'Initial 2.5HD festival cut',
      })
    );
    form.set('archive', new Blob([zipV1]), 'short.pxz');
    const pub = await worker.fetch(
      new Request('http://localhost/api/catalog', {
        method: 'POST',
        headers: { Authorization: `Bearer ${creator.token}` },
        body: form,
      }),
      env
    );
    expect(pub.status).toBe(201);
    const { item } = await pub.json();

    // PWYW item with min floor rejects below-floor amount
    const pubPaid = await worker.fetch(
      new Request('http://localhost/api/creator/listings', {
        method: 'POST',
        headers: { Authorization: `Bearer ${creator.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'game-pwyw-floor',
          title: 'Floor Test',
          pricingMode: 'pwyw',
          minPriceCents: 500,
          suggestedPriceCents: 900,
        }),
      }),
      env
    );
    expect(pubPaid.status).toBe(201);

    const belowFloor = await worker.fetch(
      new Request('http://localhost/api/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${buyer.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemIds: ['game-pwyw-floor'],
          customAmounts: { 'game-pwyw-floor': 200 },
        }),
      }),
      env
    );
    expect(belowFloor.status).toBe(400);

    // Claim $0 PWYW -> grants permanent entitlement in /api/library
    const freeOrder = await worker.fetch(
      new Request('http://localhost/api/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${buyer.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemIds: [item.id],
          customAmounts: { [item.id]: 0 },
        }),
      }),
      env
    );
    expect(freeOrder.status).toBe(201);

    const libRes = await worker.fetch(
      new Request('http://localhost/api/library', {
        headers: { Authorization: `Bearer ${buyer.token}` },
      }),
      env
    );
    expect(libRes.status).toBe(200);
    const lib = await libRes.json();
    expect(lib.entitlements).toHaveLength(1);
    expect(lib.entitlements[0].itemId).toBe(item.id);

    // Paid Stripe webhook grants entitlement & refund revokes it
    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO orders (id, user_id, status, total_cents, platform_fee_cents, creator_net_cents, currency, items_json, created_at, updated_at)
       VALUES ('ord_refund_test', ?, 'pending', 900, 90, 810, 'usd', ?, ?, ?)`
    )
      .bind(
        buyer.user.id,
        JSON.stringify([
          {
            id: 'game-pwyw-floor',
            title: 'Floor Test',
            priceCents: 900,
            pricingMode: 'pwyw',
            creatorId: creator.user.id,
          },
        ]),
        now,
        now
      )
      .run();

    const paidEvt = JSON.stringify({
      id: 'evt_w3_paid',
      type: 'checkout.session.completed',
      data: {
        object: {
          payment_intent: 'pi_w3_1',
          metadata: { order_id: 'ord_refund_test' },
          amount_total: 900,
        },
      },
    });
    const paidSig = await signStripeWebhook(paidEvt, env.STRIPE_WEBHOOK_SECRET);
    expect(
      (
        await worker.fetch(
          new Request('http://localhost/api/stripe-webhook', {
            method: 'POST',
            headers: { 'stripe-signature': paidSig },
            body: paidEvt,
          }),
          env
        )
      ).status
    ).toBe(200);

    const libAfterPaid = await (
      await worker.fetch(
        new Request('http://localhost/api/library', {
          headers: { Authorization: `Bearer ${buyer.token}` },
        }),
        env
      )
    ).json();
    expect(libAfterPaid.entitlements.some(e => e.itemId === 'game-pwyw-floor')).toBe(true);

    const refundEvt = JSON.stringify({
      id: 'evt_w3_refund',
      type: 'charge.refunded',
      data: { object: { payment_intent: 'pi_w3_1' } },
    });
    const refundSig = await signStripeWebhook(refundEvt, env.STRIPE_WEBHOOK_SECRET);
    expect(
      (
        await worker.fetch(
          new Request('http://localhost/api/stripe-webhook', {
            method: 'POST',
            headers: { 'stripe-signature': refundSig },
            body: refundEvt,
          }),
          env
        )
      ).status
    ).toBe(200);

    const libAfterRefund = await (
      await worker.fetch(
        new Request('http://localhost/api/library', {
          headers: { Authorization: `Bearer ${buyer.token}` },
        }),
        env
      )
    ).json();
    expect(libAfterRefund.entitlements.some(e => e.itemId === 'game-pwyw-floor')).toBe(false);
  });

  it('tracks versioned releases, historical version downloads, telemetry, and creator analytics', async () => {
    const creator = await registerUser(env, {
      email: 'studio@example.com',
      username: 'studio',
      displayName: 'Studio',
    });

    const zipV1 = new Uint8Array([
      0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 1, 0, 0,
    ]);
    const form1 = new FormData();
    form1.set(
      'metadata',
      JSON.stringify({
        id: 'game-podcast-ep1',
        title: 'Midnight Vinyl Podcast Ep. 1',
        version: '1.0.0',
        changelog: 'Pilot episode',
      })
    );
    form1.set('archive', new Blob([zipV1]), 'ep1-v1.pxz');
    await worker.fetch(
      new Request('http://localhost/api/catalog', {
        method: 'POST',
        headers: { Authorization: `Bearer ${creator.token}` },
        body: form1,
      }),
      env
    );

    // Publish v1.1.0 release with new binary & changelog
    const zipV2 = new Uint8Array([
      0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 1, 1, 0,
    ]);
    const form2 = new FormData();
    form2.set(
      'metadata',
      JSON.stringify({ version: '1.1.0', changelog: 'Added live captions & chapter markers' })
    );
    form2.set('archive', new Blob([zipV2]), 'ep1-v2.pxz');
    const relRes = await worker.fetch(
      new Request('http://localhost/api/creator/listings/game-podcast-ep1/releases', {
        method: 'POST',
        headers: { Authorization: `Bearer ${creator.token}` },
        body: form2,
      }),
      env
    );
    expect(relRes.status).toBe(201);

    const relList = await (
      await worker.fetch(new Request('http://localhost/api/catalog/game-podcast-ep1/releases'), env)
    ).json();
    expect(relList.releases.map(r => r.version)).toContain('1.0.0');
    expect(relList.releases.map(r => r.version)).toContain('1.1.0');

    // Download historical v1.0.0 binary via version param
    const dlTokRes = await worker.fetch(
      new Request('http://localhost/api/downloads/refresh', {
        method: 'POST',
        headers: { Authorization: `Bearer ${creator.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId: 'game-podcast-ep1', version: '1.0.0' }),
      }),
      env
    );
    const dlTok = await dlTokRes.json();
    expect(dlTok.version).toBe('1.0.0');
    const dlRes = await worker.fetch(new Request(`http://localhost${dlTok.download.fileUrl}`), env);
    expect(new Uint8Array(await dlRes.arrayBuffer())).toEqual(zipV1);

    // Verify creator analytics (downloads, entitlements, revenue)
    const analyticsRes = await worker.fetch(
      new Request('http://localhost/api/creator/analytics', {
        headers: { Authorization: `Bearer ${creator.token}` },
      }),
      env
    );
    expect(analyticsRes.status).toBe(200);
    const analytics = await analyticsRes.json();
    expect(analytics.totals).toMatchObject({
      listingCount: 1,
      totalDownloads: 1,
      totalEntitlements: 1,
    });
  });
});
