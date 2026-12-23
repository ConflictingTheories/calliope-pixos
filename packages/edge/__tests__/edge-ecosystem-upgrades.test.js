// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker, { ZoneRoomDO } from '../src/index.js';
import { signJwt } from '../src/lib/crypto.js';
import { isSafeArchivePath, validatePxzBinary } from '../src/lib/archiveValidator.js';
import { checkDistributedRateLimit, resetIsolateRateBuckets } from '../src/lib/rateLimit.js';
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

function createMockSocket() {
  const sent = [];
  return {
    sent,
    accept() {},
    send(msg) {
      sent.push(JSON.parse(msg));
    },
    addEventListener() {},
  };
}

describe('Cloudflare Edge + Durable Objects Ecosystem Upgrades', () => {
  let env;

  beforeEach(() => {
    resetIsolateRateBuckets();
    const rooms = new Map();
    env = {
      DB: createMockD1(),
      CARTRIDGES: createMockR2(),
      MEMORY_CARDS: createMockR2(),
      ZONE_ROOMS: {
        idFromName: name => name,
        get: id => {
          if (!rooms.has(id)) rooms.set(id, new ZoneRoomDO({}, env));
          return rooms.get(id);
        },
      },
      JWT_SECRET: 'test-jwt-secret-key-256bit',
      ADMIN_TOKEN: 'adm_test_token',
      HOSTS: '{"main":"pixospritz.com"}',
    };
  });

  it('validates .pxz ZIP binaries and rejects zip-slip path traversal', () => {
    expect(isSafeArchivePath('maps/town/map.json')).toBe(true);
    expect(isSafeArchivePath('../etc/passwd')).toBe(false);
    expect(isSafeArchivePath('/abs/path.json')).toBe(false);

    // Full ZIP (Local Header + Central Directory + EOCD) with unsafe filename "../evil.pxs"
    const badName = new TextEncoder().encode('../evil.pxs');
    const localLen = 30 + badName.length;
    const cdLen = 46 + badName.length;
    const buf = new Uint8Array(localLen + cdLen + 22);
    const dv = new DataView(buf.buffer);
    // Local file header
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(26, badName.length, true);
    buf.set(badName, 30);
    // Central directory header
    dv.setUint32(localLen, 0x02014b50, true);
    dv.setUint16(localLen + 28, badName.length, true);
    buf.set(badName, localLen + 46);
    // End of Central Directory (EOCD)
    const eocdOff = localLen + cdLen;
    dv.setUint32(eocdOff, 0x06054b50, true);
    dv.setUint16(eocdOff + 8, 1, true);
    dv.setUint16(eocdOff + 10, 1, true);
    dv.setUint32(eocdOff + 12, cdLen, true);
    dv.setUint32(eocdOff + 16, localLen, true);

    const res = validatePxzBinary(buf);
    expect(res.valid).toBe(false);
    expect(res.error).toContain('Unsafe archive entry path');
  });

  it('uses native Cloudflare RATE_LIMITER binding when available', async () => {
    const boundEnv = {
      RATE_LIMITER: {
        async limit({ key }) {
          return { success: key !== 'blocked-ip' };
        },
      },
    };
    expect(await checkDistributedRateLimit(boundEnv, 'ok-ip', 10)).toEqual({
      allowed: true,
      source: 'binding',
    });
    expect(await checkDistributedRateLimit(boundEnv, 'blocked-ip', 10)).toEqual({
      allowed: false,
      source: 'binding',
    });
  });

  it('runs ZoneRoomDO multiplayer relay with anti-speedhack rejection, deltas, host failover, and status API', async () => {
    const room = new ZoneRoomDO({}, env);
    const s1 = createMockSocket();
    const s2 = createMockSocket();

    room.attachSocket('p1', s1);
    room.attachSocket('p2', s2);
    expect(room.hostId).toBe('p1');

    room.handleClientMessage(
      'p1',
      JSON.stringify({
        type: 'join-zone',
        payload: { zoneId: 'plaza', avatar: { x: 1, y: 1, z: 0 } },
      })
    );
    room.handleClientMessage(
      'p2',
      JSON.stringify({
        type: 'join-zone',
        payload: { zoneId: 'plaza', avatar: { x: 2, y: 2, z: 0 } },
      })
    );

    // Valid move broadcasts avatar-delta to p2
    room.handleClientMessage(
      'p1',
      JSON.stringify({ type: 'update-avatar', payload: { seq: 1, avatar: { x: 3, y: 1, z: 0 } } })
    );
    expect(s2.sent.some(m => m.type === 'avatar-delta' && m.payload.delta.x === 3)).toBe(true);

    // Speed-hack jump > 12 tiles is rejected with ackSeq
    room.handleClientMessage(
      'p1',
      JSON.stringify({ type: 'update-avatar', payload: { seq: 2, avatar: { x: 99, y: 1, z: 0 } } })
    );
    expect(
      s1.sent.some(
        m =>
          m.type === 'avatar-update-rejected' &&
          m.payload.reason === 'speed-exceeded' &&
          m.payload.ackSeq === 2
      )
    ).toBe(true);

    // Non-host, non-director cannot broadcast director-only session cues
    room.handleClientMessage(
      'p2',
      JSON.stringify({ type: 'session-cue', payload: { cue: 'camera-pan' } })
    );
    expect(
      s2.sent.some(
        m => m.type === 'error' && String(m.payload.message).includes('host or a director')
      )
    ).toBe(true);

    // Oversized frames (> 4KB) are rejected safely
    room.handleClientMessage('p2', 'x'.repeat(5000));
    expect(
      s2.sent.some(m => m.type === 'error' && String(m.payload.message).includes('maximum'))
    ).toBe(true);

    // Host failover when p1 disconnects
    room.handleClientClose('p1');
    expect(room.hostId).toBe('p2');

    // Edge HTTP status endpoint delegates to ZONE_ROOMS DO
    const statusRes = await worker.fetch(
      new Request('http://localhost/api/zones/plaza/status'),
      env
    );
    expect(statusRes.status).toBe(200);
    expect((await statusRes.json()).zoneId).toBe('plaza');
  });

  it('tracks real downloads, ratings/reviews, remix lineage, moderation reports, and Pixoverse portals', async () => {
    const creatorTok = await signJwt(
      { sub: 'creator-1', email: 'c@example.com', role: 'creator', username: 'Nova' },
      env.JWT_SECRET
    );
    const playerTok = await signJwt(
      { sub: 'player-2', email: 'p@example.com', role: 'player', username: 'Kai' },
      env.JWT_SECRET
    );

    // 1. Publish base cartridge + remix cartridge
    const zipBytes = new Uint8Array([
      0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 1, 2, 3,
    ]);
    const pubBase = await worker.fetch(
      new Request('http://localhost/api/creator/upload?slug=ember-village', {
        method: 'POST',
        headers: { Authorization: `Bearer ${creatorTok}`, 'Content-Type': 'application/zip' },
        body: zipBytes,
      }),
      env
    );
    expect(pubBase.status).toBe(201);
    const baseItem = (await pubBase.json()).item;

    const pubRemix = await worker.fetch(
      new Request('http://localhost/api/creator/listings', {
        method: 'POST',
        headers: { Authorization: `Bearer ${playerTok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Ember Village Winter Remix',
          slug: 'ember-village-winter',
          type: 'game',
          version: '1.2.0',
          remixOfId: baseItem.id,
        }),
      }),
      env
    );
    expect(pubRemix.status).toBe(201);

    const remixesRes = await worker.fetch(
      new Request(`http://localhost/api/catalog/${baseItem.id}/remixes`),
      env
    );
    expect((await remixesRes.json()).remixes.length).toBe(1);

    // 2. Redeem free download -> increments real download_count in catalog & creator dashboard
    const dlTokRes = await worker.fetch(
      new Request('http://localhost/api/downloads/refresh', {
        method: 'POST',
        headers: { Authorization: `Bearer ${playerTok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId: baseItem.id }),
      }),
      env
    );
    const dlUrl = (await dlTokRes.json()).download.fileUrl;
    const dlRes = await worker.fetch(new Request(`http://localhost${dlUrl}`), env);
    expect(dlRes.status).toBe(200);

    const dashRes = await worker.fetch(
      new Request('http://localhost/api/creator/dashboard', {
        headers: { Authorization: `Bearer ${creatorTok}` },
      }),
      env
    );
    expect((await dashRes.json()).stats.totalDownloads).toBe(1);

    // 3. Reviews & average rating
    const revRes = await worker.fetch(
      new Request(`http://localhost/api/catalog/${baseItem.id}/reviews`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${playerTok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating: 5, comment: 'Gorgeous 2.5HD lighting!' }),
      }),
      env
    );
    expect(revRes.status).toBe(201);
    const itemAfter = await (
      await worker.fetch(new Request(`http://localhost/api/catalog/${baseItem.id}`), env)
    ).json();
    expect(itemAfter.item.ratingAvg).toBe(5);
    expect(itemAfter.item.ratingCount).toBe(1);

    // 4. Moderation report + admin review queue
    const repRes = await worker.fetch(
      new Request('http://localhost/api/moderation/reports', {
        method: 'POST',
        headers: { Authorization: `Bearer ${playerTok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'catalog_item',
          targetId: baseItem.id,
          reason: 'broken-assets',
        }),
      }),
      env
    );
    expect(repRes.status).toBe(201);
    const adminRepRes = await worker.fetch(
      new Request('http://localhost/api/admin/moderation/reports', {
        headers: { 'X-Admin-Token': env.ADMIN_TOKEN },
      }),
      env
    );
    expect((await adminRepRes.json()).reports.length).toBe(1);

    // 5. Pixoverse Shared Universe Inter-Cartridge Portal
    await worker.fetch(
      new Request('http://localhost/api/community/universes', {
        method: 'POST',
        headers: { Authorization: `Bearer ${creatorTok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Emberverse', slug: 'emberverse' }),
      }),
      env
    );
    const prtRes = await worker.fetch(
      new Request('http://localhost/api/community/universes/emberverse/portals', {
        method: 'POST',
        headers: { Authorization: `Bearer ${creatorTok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceItemId: baseItem.id,
          sourcePortalId: 'north_gate',
          targetItemId: 'game-ember-village-winter',
          targetZoneId: 'snow_gate',
          transferKeys: ['gold', 'quest_lantern'],
        }),
      }),
      env
    );
    expect(prtRes.status).toBe(201);
    const portalsList = await (
      await worker.fetch(
        new Request('http://localhost/api/community/universes/emberverse/portals'),
        env
      )
    ).json();
    expect(portalsList.portals[0].uri).toBe('pxz://emberverse/game-ember-village-winter#snow_gate');
  });

  it('completes OAuth 2.0 callback exchange, upserts D1 user, and signs JWT', async () => {
    const oauthEnv = {
      ...env,
      OAUTH_DISCORD_CLIENT_ID: 'cid_test',
      OAUTH_DISCORD_CLIENT_SECRET: 'csec_test',
      OAUTH_DISCORD_TOKEN_URL: 'mock://oauth/token',
      OAUTH_DISCORD_USERINFO_URL: 'mock://oauth/userinfo',
    };
    const mockFetch = async url => {
      if (url === 'mock://oauth/token') {
        return new Response(JSON.stringify({ access_token: 'tok_abc' }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          id: '99123',
          username: 'LanternDev',
          global_name: 'Lantern Dev',
          email: 'lantern@example.com',
          verified: true,
        }),
        { status: 200 }
      );
    };
    const res = await completeEdgeOAuthCallback(
      'discord',
      'code_xyz',
      'mock://callback',
      oauthEnv,
      mockFetch
    );
    expect(res.status).toBe(200);
    expect(res.token).toBeTruthy();
    expect(res.user.email).toBe('lantern@example.com');
    expect(res.user.emailVerified).toBe(true);
    expect(res.user.username).toBe('lanterndev');
  });
});
