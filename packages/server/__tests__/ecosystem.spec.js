import { EventEmitter } from 'node:events';
import { describe, test, expect, beforeEach, afterEach } from 'vitest';
import { EcosystemStore } from '../src/ecosystem/ecosystemStore.js';
import { createEcosystemRouter } from '../src/ecosystem/ecosystemRouter.js';
import { Authenticator } from '../src/auth/index.js';

async function invokeRoute(router, { method = 'GET', url = '/', headers = {}, body = null }) {
  const req = new EventEmitter();
  req.method = method;
  req.url = url;
  req.headers = { host: 'pixospritz.local', ...headers };

  let statusCode = 200;
  let responseBody = '';
  const responseHeaders = {};
  const res = {
    setHeader(k, v) {
      responseHeaders[k.toLowerCase()] = v;
    },
    writeHead(code, hdrs = {}) {
      statusCode = code;
      for (const [k, v] of Object.entries(hdrs)) {
        responseHeaders[k.toLowerCase()] = v;
      }
    },
    end(chunk = '') {
      responseBody += chunk;
    },
  };

  const pending = router(req, res);
  if (body !== null) {
    req.emit('data', Buffer.from(JSON.stringify(body)));
  }
  req.emit('end');
  await pending;

  return {
    status: statusCode,
    headers: responseHeaders,
    json: responseBody ? JSON.parse(responseBody) : null,
  };
}

describe('PixoSpritz Ecosystem API', () => {
  let store;
  let authenticator;
  let router;

  beforeEach(() => {
    store = new EcosystemStore();
    authenticator = new Authenticator({ required: false, tokenExpiry: 3600 });
    router = createEcosystemRouter({ store, authenticator });
  });

  afterEach(() => {
    authenticator.destroy();
  });

  test('serves public asset & game catalogs, universes, announcements, and tutorials', async () => {
    const assetsRes = await invokeRoute(router, { url: '/api/store/catalog?type=asset&q=modular' });
    expect(assetsRes.status).toBe(200);
    expect(assetsRes.json.items.some(i => i.id === 'asset-hero-rig-pack')).toBe(true);
    expect(assetsRes.json.items.every(i => i.downloadPath.endsWith('.pxpack'))).toBe(true);

    const gamesRes = await invokeRoute(router, { url: '/api/store/catalog?type=game' });
    expect(gamesRes.status).toBe(200);
    expect(gamesRes.json.items.some(i => i.id === 'game-emberfall-haven')).toBe(true);
    expect(gamesRes.json.items.some(i => i.id === 'game-balamb-garden')).toBe(true);

    const uniRes = await invokeRoute(router, { url: '/api/community/universes' });
    expect(uniRes.json.universes.length).toBeGreaterThanOrEqual(3);

    const annRes = await invokeRoute(router, { url: '/api/community/announcements' });
    expect(annRes.json.announcements.length).toBeGreaterThanOrEqual(3);

    const tutRes = await invokeRoute(router, { url: '/api/community/tutorials' });
    expect(tutRes.json.tutorials.length).toBeGreaterThanOrEqual(3);
  });

  test('supports guest checkout with email receipt and verifiable download link', async () => {
    const res = await invokeRoute(router, {
      method: 'POST',
      url: '/api/store/checkout',
      body: {
        itemIds: ['asset-pixel-vfx-grimoire'],
        mode: 'guest',
        guestEmail: 'guest@example.com',
      },
    });
    expect(res.status).toBe(201);
    expect(res.json.order.mode).toBe('guest');
    expect(res.json.receipt.to).toBe('guest@example.com');
    expect(res.json.receipt.deliveryMode).toBe('guest-email');
    expect(res.json.receipt.downloadLinks.length).toBe(1);

    const dlRes = await invokeRoute(router, { url: res.json.receipt.downloadLinks[0].url });
    expect(dlRes.status).toBe(200);
    expect(dlRes.json.download.itemId).toBe('asset-pixel-vfx-grimoire');
    expect(dlRes.json.download.downloadsUsed).toBe(1);
  });

  test('supports creator account registration, listing publication, account checkout, and dashboard redownloads', async () => {
    const regRes = await invokeRoute(router, {
      method: 'POST',
      url: '/api/auth/register',
      body: {
        email: 'aria@manaforge.io',
        password: 'demo-passphrase-99',
        username: 'ariaforge',
        displayName: 'Aria Forge',
        studioName: 'ManaForge Pixel Studio',
      },
    });
    expect(regRes.status).toBe(201);
    const { token } = regRes.json;
    expect(token).toBeTruthy();

    const listRes = await invokeRoute(router, {
      method: 'POST',
      url: '/api/creator/listings',
      headers: { authorization: `Bearer ${token}` },
      body: {
        type: 'game',
        title: 'Starlight Mana Chronicles',
        category: 'Fantasy RPG Spritz',
        priceCents: 0,
        universeId: 'uni-emberfall',
        tags: ['RPG', 'Mana', 'Pixel Art'],
      },
    });
    expect(listRes.status).toBe(201);
    expect(listRes.json.listing.creatorName).toBe('ManaForge Pixel Studio');
    expect(listRes.json.listing.priceCents).toBe(0);

    const buyRes = await invokeRoute(router, {
      method: 'POST',
      url: '/api/store/checkout',
      headers: { authorization: `Bearer ${token}` },
      body: {
        itemIds: ['game-aether-chronicles'],
        mode: 'account',
      },
    });
    expect(buyRes.status).toBe(201);
    expect(buyRes.json.order.mode).toBe('account');

    const dashRes = await invokeRoute(router, {
      url: '/api/creator/dashboard',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(dashRes.status).toBe(200);
    expect(dashRes.json.listings.some(l => l.id === listRes.json.listing.id)).toBe(true);
    expect(dashRes.json.purchasedItems.some(i => i.id === 'game-aether-chronicles')).toBe(true);
    expect(dashRes.json.orders.length).toBe(1);
  });

  test('serves static website pages, public creator docs, demos, and editor/console redirects', async () => {
    const rawInvoke = async url => {
      const req = new EventEmitter();
      req.method = 'GET';
      req.url = url;
      req.headers = { host: 'localhost:8080' };
      let status = 200;
      const headers = {};
      const chunks = [];
      const res = {
        setHeader(k, v) {
          headers[k.toLowerCase()] = v;
        },
        writeHead(code, hdrs = {}) {
          status = code;
          for (const [k, v] of Object.entries(hdrs)) headers[k.toLowerCase()] = v;
        },
        end(chunk) {
          if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        },
      };
      const pending = router(req, res);
      req.emit('end');
      await pending;
      return { status, headers, text: Buffer.concat(chunks).toString('utf8') };
    };

    const home = await rawInvoke('/');
    expect(home.status).toBe(200);
    expect(home.headers['content-type']).toContain('text/html');
    expect(home.text).toContain('PixoSpritz');

    const docs = await rawInvoke('/docs.html');
    expect(docs.status).toBe(200);
    expect(docs.text).toContain('Mental Models');

    const store = await rawInvoke('/store.html');
    expect(store.status).toBe(200);
    expect(store.text).toContain('PixoSpritz Asset Library');

    const games = await rawInvoke('/games.html');
    expect(games.status).toBe(200);
    expect(games.text).toContain('Community Shared Universes');

    const creator = await rawInvoke('/creator.html');
    expect(creator.status).toBe(200);
    expect(creator.text).toContain('Creator Dashboard');

    const demoManifest = await rawInvoke('/demos/emberfall-haven/manifest.json');
    expect(demoManifest.status).toBe(200);
    expect(demoManifest.headers['content-type']).toContain('application/json');

    const editorRedirect = await rawInvoke('/editor?mode=demo');
    expect(editorRedirect.status).toBe(302);
    expect(editorRedirect.headers.location).toBe('/editor/?mode=demo');

    const consoleRedirect = await rawInvoke('/console');
    expect(consoleRedirect.status).toBe(302);
    expect(consoleRedirect.headers.location).toBe('/console/');

    const unknownApi = await rawInvoke('/api/does-not-exist');
    expect(unknownApi.status).toBe(404);
  });
});
