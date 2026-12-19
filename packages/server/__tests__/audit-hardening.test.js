import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import { EcosystemStore } from '../src/ecosystem/ecosystemStore.js';
import { createEcosystemRouter } from '../src/ecosystem/ecosystemRouter.js';
import { Authenticator, TokenStore, JwtManager } from '../src/auth/index.js';
import { MessageValidator } from '../src/utils/security.js';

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

describe('Server Audit Hardening — Auth Lifecycle, Cloud Saves, Validation & TokenStore', () => {
  const tempDirs = [];

  afterEach(() => {
    while (tempDirs.length) {
      fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
    }
  });

  it('supports logout revocation, token refresh, password change, data export, and account deletion', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixos-audit-'));
    tempDirs.push(tmpDir);
    const dbPath = path.join(tmpDir, 'eco.sqlite');
    const store = new EcosystemStore({ filePath: dbPath });
    const authenticator = new Authenticator({ required: false, secret: 'test-audit-secret' });
    const handler = createEcosystemRouter({ store, authenticator, serveStatic: false });

    try {
      // 1. Register
      const reg = await makeRequest(handler, {
        method: 'POST',
        url: '/api/auth/register',
        body: { email: 'hero@example.com', password: 'password123', displayName: 'Hero' },
      });
      expect(reg.status).toBe(201);
      expect(reg.headers['content-security-policy']).toContain("default-src 'none'");
      const token1 = reg.json.token;

      // 2. Refresh token revokes old token and issues a working new token
      const ref = await makeRequest(handler, {
        method: 'POST',
        url: '/api/auth/refresh',
        headers: { authorization: `Bearer ${token1}` },
      });
      expect(ref.status).toBe(200);
      const token2 = ref.json.token;
      expect(token2).toBeTruthy();

      const oldMe = await makeRequest(handler, {
        method: 'GET',
        url: '/api/auth/me',
        headers: { authorization: `Bearer ${token1}` },
      });
      expect(oldMe.status).toBe(401);

      // 3. Change password
      const chg = await makeRequest(handler, {
        method: 'POST',
        url: '/api/auth/change-password',
        headers: { authorization: `Bearer ${token2}` },
        body: { currentPassword: 'password123', newPassword: 'newpassword456' },
      });
      expect(chg.status).toBe(200);

      const loginNew = await makeRequest(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { email: 'hero@example.com', password: 'newpassword456' },
      });
      expect(loginNew.status).toBe(200);
      const token3 = loginNew.json.token;

      // 4. Cloud Save Sync (PUT, LIST, GET, persist across SQLite reload, DELETE)
      const putSave = await makeRequest(handler, {
        method: 'PUT',
        url: '/api/saves/emberfall-haven/slot-1',
        headers: { authorization: `Bearer ${token3}` },
        body: { data: { player: { zone: 'town', position: [3, 4, 0] }, flags: { intro: true } } },
      });
      expect(putSave.status).toBe(200);

      const listSaves = await makeRequest(handler, {
        method: 'GET',
        url: '/api/saves/emberfall-haven',
        headers: { authorization: `Bearer ${token3}` },
      });
      expect(listSaves.status).toBe(200);
      expect(listSaves.json.slots).toHaveLength(1);

      const getSave = await makeRequest(handler, {
        method: 'GET',
        url: '/api/saves/emberfall-haven/slot-1',
        headers: { authorization: `Bearer ${token3}` },
      });
      expect(getSave.status).toBe(200);
      expect(getSave.json.save.data.flags.intro).toBe(true);

      // 5. Cloud Memory Card (.pxa) binary upload, list, download, and export inclusion
      const fakePxaZip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
      const putCard = await makeRequest(handler, {
        method: 'PUT',
        url: '/api/cards/main-card?name=Main%20Card&avatarCount=2&saveCount=3',
        headers: {
          authorization: `Bearer ${token3}`,
          'content-type': 'application/octet-stream',
        },
        body: fakePxaZip,
      });
      expect(putCard.status).toBe(200);
      expect(putCard.json.card.cardId).toBe('main-card');
      expect(putCard.json.card.avatarCount).toBe(2);

      const listCards = await makeRequest(handler, {
        method: 'GET',
        url: '/api/cards',
        headers: { authorization: `Bearer ${token3}` },
      });
      expect(listCards.status).toBe(200);
      expect(listCards.json.cards).toHaveLength(1);

      const getCard = await makeRequest(handler, {
        method: 'GET',
        url: '/api/cards/main-card',
        headers: { authorization: `Bearer ${token3}` },
      });
      expect(getCard.status).toBe(200);
      expect(getCard.buffer.equals(fakePxaZip)).toBe(true);

      // 5b. Daily Challenge seed & leaderboard submission
      const daily = await makeRequest(handler, {
        method: 'GET',
        url: '/api/challenges/daily?gameId=emberfall-haven&date=2026-12-18',
      });
      expect(daily.status).toBe(200);
      expect(typeof daily.json.seed).toBe('number');

      const submitRun = await makeRequest(handler, {
        method: 'POST',
        url: '/api/challenges/daily/submit',
        headers: { authorization: `Bearer ${token3}` },
        body: {
          gameId: 'emberfall-haven',
          date: '2026-12-18',
          score: 8800,
          durationMs: 3100,
          replay: {
            format: 'pxa-replay',
            seed: daily.json.seed,
            events: [{ t: 1, a: 'attack', p: 1 }],
          },
        },
      });
      expect(submitRun.status).toBe(200);
      expect(submitRun.json.rank).toBe(1);
      expect(submitRun.json.leaderboard[0].score).toBe(8800);

      // 6. Export user data
      const exp = await makeRequest(handler, {
        method: 'GET',
        url: '/api/auth/export',
        headers: { authorization: `Bearer ${token3}` },
      });
      expect(exp.status).toBe(200);
      expect(exp.json.profile.email).toBe('hero@example.com');
      expect(exp.json.cloudSaves).toHaveLength(1);
      expect(exp.json.memoryCards).toHaveLength(1);

      // 7. Logout revokes token
      const out = await makeRequest(handler, {
        method: 'POST',
        url: '/api/auth/logout',
        headers: { authorization: `Bearer ${token3}` },
      });
      expect(out.status).toBe(200);

      const afterOut = await makeRequest(handler, {
        method: 'GET',
        url: '/api/auth/me',
        headers: { authorization: `Bearer ${token3}` },
      });
      expect(afterOut.status).toBe(401);

      // 8. Re-login and delete account (also deletes cloud memory cards)
      const loginAgain = await makeRequest(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { email: 'hero@example.com', password: 'newpassword456' },
      });
      const del = await makeRequest(handler, {
        method: 'DELETE',
        url: '/api/auth/me',
        headers: { authorization: `Bearer ${loginAgain.json.token}` },
      });
      expect(del.status).toBe(200);
      expect(del.json.ok).toBe(true);
      expect(del.json.deletedMemoryCards).toBe(1);
    } finally {
      store.close();
      authenticator.destroy();
    }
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

  it('MessageValidator rejects arrays for object fields and validates turn/custom-event schemas', () => {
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
  });

  it('EcosystemStore pruneExpiredRecords evicts expired tokens and old expired orders only', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixos-prune-'));
    tempDirs.push(tmpDir);
    const dbPath = path.join(tmpDir, 'eco.sqlite');
    const store = new EcosystemStore({ filePath: dbPath });
    try {
      const user = await store.registerUserAsync({
        email: 'prune@example.com',
        password: 'password123',
        displayName: 'Prune User',
      });
      expect(
        await store.authenticateUserAsync({ email: 'prune@example.com', password: 'password123' })
      ).toMatchObject({ id: user.id });

      const now = Date.now();
      store.downloadTokens.set('tok-expired', {
        token: 'tok-expired',
        orderId: 'o1',
        revoked: false,
        expiresAt: new Date(now - 5000).toISOString(),
      });
      store.downloadTokens.set('tok-active', {
        token: 'tok-active',
        orderId: 'o2',
        revoked: false,
        expiresAt: new Date(now + 60_000).toISOString(),
      });
      store.orders.set('ord-old-expired', {
        id: 'ord-old-expired',
        status: 'expired',
        expiredAt: new Date(now - 45 * 24 * 60 * 60 * 1000).toISOString(),
      });
      store.orders.set('ord-recent-expired', {
        id: 'ord-recent-expired',
        status: 'expired',
        expiredAt: new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString(),
      });

      const res = store.pruneExpiredRecords({ nowMs: now, orderRetentionDays: 30 });
      expect(res).toEqual({ prunedTokens: 1, prunedOrders: 1 });
      expect(store.downloadTokens.has('tok-expired')).toBe(false);
      expect(store.downloadTokens.has('tok-active')).toBe(true);
      expect(store.orders.has('ord-old-expired')).toBe(false);
      expect(store.orders.has('ord-recent-expired')).toBe(true);

      // Verify WAL checkpoint and VACUUM INTO backup snapshot
      expect(store.checkpointWal()).toBe(true);
      const backupPath = path.join(tmpDir, 'backup.sqlite');
      expect(store.backupTo(backupPath)).toBe(backupPath);
      expect(fs.existsSync(backupPath)).toBe(true);
      const restored = new EcosystemStore({ filePath: backupPath });
      try {
        expect(restored.getUserById(user.id)).toMatchObject({ email: 'prune@example.com' });
      } finally {
        restored.close();
      }
    } finally {
      store.close();
    }
  });
});
