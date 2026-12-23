// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../src/index.js';
import { signJwt } from '../src/lib/crypto.js';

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

const VALID_ZIP = new Uint8Array([
  0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 1, 2, 3, 4,
]);

describe('Marketplace Scale — FTS5 Search, Pagination, Origin Separation, R2 Stream & Favorites', () => {
  let env;
  let creatorToken;
  let adminToken;
  let playerToken;

  beforeEach(async () => {
    env = {
      DB: createMockD1(),
      CARTRIDGES: createMockR2(),
      MEMORY_CARDS: createMockR2(),
      JWT_SECRET: 'scale-test-jwt-secret-256bit',
      ADMIN_TOKEN: 'adm_scale_token',
      DISABLE_RATE_LIMIT: '1',
    };
    creatorToken = await signJwt(
      { sub: 'creator-1', email: 'creator@pixospritz.dev', role: 'creator', username: 'kyle' },
      env.JWT_SECRET
    );
    adminToken = await signJwt(
      { sub: 'admin-1', email: 'admin@pixospritz.dev', role: 'admin', username: 'pixos_team' },
      env.JWT_SECRET
    );
    playerToken = await signJwt(
      { sub: 'player-1', email: 'player@pixospritz.dev', role: 'player', username: 'aria' },
      env.JWT_SECRET
    );

    const publish = async (token, meta) => {
      const form = new FormData();
      form.set('metadata', JSON.stringify(meta));
      form.set('archive', new Blob([VALID_ZIP], { type: 'application/octet-stream' }), 'game.pxz');
      const res = await worker.fetch(
        new Request('http://localhost/api/catalog', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        }),
        env
      );
      expect(res.status).toBe(201);
      return (await res.json()).item;
    };

    // 1. Official Reference Demo (admin only)
    await publish(adminToken, {
      id: 'demo-emberfall',
      title: 'Emberfall Haven',
      type: 'game',
      origin: 'official_demo',
      medium: 'game',
      category: '2.5HD RPG',
      description: 'Official 2.5HD lantern diorama RPG reference showcase.',
      tags: ['rpg', '2.5hd', 'lantern'],
      pocketReady: true,
      priceCents: 0,
    });

    // 2. Community Free Visual Novel
    await publish(creatorToken, {
      id: 'comm-moonlit-vn',
      title: 'Moonlit Conservatory',
      type: 'game',
      origin: 'official_demo', // Non-admin attempt must be downgraded to 'community'
      medium: 'visual-novel',
      category: 'Visual Novel',
      description: 'Branching conservatory mystery with painterly portraits.',
      tags: ['mystery', 'vn', '2.5hd'],
      pocketReady: true,
      priceCents: 0,
    });

    // 3. Community Paid Tactics RPG
    await publish(creatorToken, {
      id: 'comm-starlight-tactics',
      title: 'Starlight Bastion Tactics',
      type: 'game',
      medium: 'game',
      category: 'Tactical RPG',
      description: 'Isometric grid strategy with elevated stone terraces.',
      tags: ['tactics', 'rpg', 'grid'],
      pocketReady: false,
      pricingMode: 'fixed',
      priceCents: 999,
    });

    // 4. Community Animated Podcast
    await publish(creatorToken, {
      id: 'comm-midnight-cast',
      title: 'Midnight Frequency Podcast',
      type: 'game',
      medium: 'podcast',
      category: 'Animated Podcast',
      description: 'Three-host nocturnal radio booth with reactive camera cuts.',
      tags: ['podcast', 'audio', 'noir'],
      pocketReady: false,
      priceCents: 0,
    });
  });

  it('strictly separates official_demo from community listings and blocks non-admin spoofing', async () => {
    const commRes = await worker.fetch(
      new Request('http://localhost/api/catalog?type=game&origin=community'),
      env
    );
    const comm = await commRes.json();
    expect(comm.total).toBe(3);
    expect(comm.items.every(i => i.origin === 'community')).toBe(true);
    expect(comm.items.map(i => i.id)).toContain('comm-moonlit-vn');

    const officialRes = await worker.fetch(
      new Request('http://localhost/api/catalog?type=game&origin=official_demo'),
      env
    );
    const official = await officialRes.json();
    expect(official.total).toBe(1);
    expect(official.items[0].id).toBe('demo-emberfall');
  });

  it('supports FTS5 full-text search, multi-facet filtering, sorting, pagination, and facets', async () => {
    // FTS5 search
    const searchRes = await worker.fetch(
      new Request('http://localhost/api/catalog?origin=community&q=conservatory'),
      env
    );
    const search = await searchRes.json();
    expect(search.total).toBe(1);
    expect(search.items[0].id).toBe('comm-moonlit-vn');
    expect(search.items[0].pxzUrl).toBe('/api/catalog/comm-moonlit-vn/stream');

    // Exact tag + pocketReady + medium filtering
    const pocketRes = await worker.fetch(
      new Request(
        'http://localhost/api/catalog?origin=community&pocketReady=1&medium=visual-novel'
      ),
      env
    );
    const pocket = await pocketRes.json();
    expect(pocket.total).toBe(1);
    expect(pocket.items[0].id).toBe('comm-moonlit-vn');

    const tagRes = await worker.fetch(
      new Request('http://localhost/api/catalog?origin=all&tag=rpg'),
      env
    );
    const tagged = await tagRes.json();
    expect(tagged.total).toBe(2);

    // Pagination metadata (limit=2 -> page 1 hasMore=true, page 2 hasMore=false)
    const page1Res = await worker.fetch(
      new Request('http://localhost/api/catalog?origin=community&limit=2&offset=0&sort=newest'),
      env
    );
    const page1 = await page1Res.json();
    expect(page1.items).toHaveLength(2);
    expect(page1.total).toBe(3);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).toBe('2');

    const page2Res = await worker.fetch(
      new Request(
        `http://localhost/api/catalog?origin=community&limit=2&cursor=${page1.nextCursor}&sort=newest`
      ),
      env
    );
    const page2 = await page2Res.json();
    expect(page2.items).toHaveLength(1);
    expect(page2.hasMore).toBe(false);
    expect(page2.nextCursor).toBeNull();

    // Facets endpoint
    const facetsRes = await worker.fetch(
      new Request('http://localhost/api/catalog/facets?origin=community&type=game'),
      env
    );
    const facets = await facetsRes.json();
    expect(facets.mediums.length).toBe(3);
    expect(facets.tags.some(t => t.key === 'podcast')).toBe(true);
  });

  it('streams free cartridges from R2 with play_count telemetry and gates paid streams behind entitlements', async () => {
    // Free community cartridge streams openly and increments playCount
    const streamRes = await worker.fetch(
      new Request('http://localhost/api/catalog/comm-moonlit-vn/stream'),
      env
    );
    expect(streamRes.status).toBe(200);
    expect(new Uint8Array(await streamRes.arrayBuffer())).toEqual(VALID_ZIP);

    const afterItem = await (
      await worker.fetch(new Request('http://localhost/api/catalog/comm-moonlit-vn'), env)
    ).json();
    expect(afterItem.item.playCount).toBe(1);

    // Paid cartridge blocks anonymous (401) and non-owner (403)
    const anonPaid = await worker.fetch(
      new Request('http://localhost/api/catalog/comm-starlight-tactics/stream'),
      env
    );
    expect(anonPaid.status).toBe(401);

    const nonOwnerPaid = await worker.fetch(
      new Request('http://localhost/api/catalog/comm-starlight-tactics/stream', {
        headers: { Authorization: `Bearer ${playerToken}` },
      }),
      env
    );
    expect(nonOwnerPaid.status).toBe(403);

    // Grant entitlement -> player can now stream
    await env.DB.prepare(
      `INSERT INTO user_entitlements (id, user_id, item_id, source, paid_cents, currency, status, granted_at)
       VALUES ('ent_1', 'player-1', 'comm-starlight-tactics', 'purchase', 999, 'usd', 'active', ?)`
    )
      .bind(new Date().toISOString())
      .run();

    const entitledPaid = await worker.fetch(
      new Request('http://localhost/api/catalog/comm-starlight-tactics/stream', {
        headers: { Authorization: `Bearer ${playerToken}` },
      }),
      env
    );
    expect(entitledPaid.status).toBe(200);
  });

  it('supports user favorites and updates favoriteCount', async () => {
    const favRes = await worker.fetch(
      new Request('http://localhost/api/catalog/comm-moonlit-vn/favorite', {
        method: 'POST',
        headers: { Authorization: `Bearer ${playerToken}` },
      }),
      env
    );
    expect(favRes.status).toBe(200);

    const listFav = await (
      await worker.fetch(
        new Request('http://localhost/api/favorites', {
          headers: { Authorization: `Bearer ${playerToken}` },
        }),
        env
      )
    ).json();
    expect(listFav.count).toBe(1);
    expect(listFav.items[0].id).toBe('comm-moonlit-vn');
    expect(listFav.items[0].favoriteCount).toBe(1);

    await worker.fetch(
      new Request('http://localhost/api/catalog/comm-moonlit-vn/favorite', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${playerToken}` },
      }),
      env
    );
    const afterUnfav = await (
      await worker.fetch(new Request('http://localhost/api/catalog/comm-moonlit-vn'), env)
    ).json();
    expect(afterUnfav.item.favoriteCount).toBe(0);
  });
});
