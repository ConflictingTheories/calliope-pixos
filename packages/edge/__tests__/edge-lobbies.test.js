// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import edgeWorker from '../src/index.js';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');

function createSqliteD1Shim() {
  const db = new DatabaseSync(':memory:');
  for (const file of ['0001_core_users_and_auth.sql', '0008_edge_lobbies.sql']) {
    db.exec(readFileSync(resolve(process.cwd(), 'migrations', file), 'utf8'));
  }
  const wrap = (sql, params = []) => ({
    bind: (...next) => wrap(sql, next),
    first: async () => db.prepare(sql).get(...params) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...params) }),
    run: async () => {
      const info = db.prepare(sql).run(...params);
      return { success: true, meta: { changes: info.changes } };
    },
  });
  return {
    prepare: sql => wrap(sql, []),
    batch: async stmts => {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

describe('Edge Multiplayer Lobby Directory (/api/lobbies)', () => {
  it('supports creating public & private join-code lobbies, listing, host updates, and deletion', async () => {
    const env = {
      DB: createSqliteD1Shim(),
      JWT_SECRET: 'test-lobby-secret-1234567890',
      DISABLE_RATE_LIMIT: '1',
    };

    const regRes = await edgeWorker.fetch(
      new Request('https://pixospritz.test/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'host@pixospritz.test',
          password: 'password123',
          username: 'lobbyhost',
          displayName: 'Lobby Host',
        }),
      }),
      env
    );
    const { token } = await regRes.json();

    // 1. Create public lobby
    const pubRes = await edgeWorker.fetch(
      new Request('https://pixospritz.test/api/lobbies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          gameId: 'lantern-plaza-mp',
          title: 'Evening Lantern Plaza',
          isPublic: true,
          maxPlayers: 12,
        }),
      }),
      env
    );
    expect(pubRes.status).toBe(201);
    const { lobby: pubLobby } = await pubRes.json();
    expect(pubLobby.gameId).toBe('lantern-plaza-mp');
    expect(pubLobby.isPublic).toBe(true);
    expect(pubLobby.joinCode).toBeNull();
    expect(pubLobby.wsPath).toBe(`/ws/zone/${pubLobby.zoneId}`);

    // 2. Create private join-code lobby
    const privRes = await edgeWorker.fetch(
      new Request('https://pixospritz.test/api/lobbies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          gameId: 'lantern-plaza-mp',
          title: 'Friends Only Guild',
          isPublic: false,
        }),
      }),
      env
    );
    expect(privRes.status).toBe(201);
    const { lobby: privLobby } = await privRes.json();
    expect(privLobby.isPublic).toBe(false);
    expect(privLobby.joinCode).toMatch(/^[A-Z0-9]{6}$/);

    // 3. Public listing returns only public lobby
    const listRes = await edgeWorker.fetch(
      new Request('https://pixospritz.test/api/lobbies?gameId=lantern-plaza-mp'),
      env
    );
    expect(listRes.status).toBe(200);
    const { lobbies: publicList } = await listRes.json();
    expect(publicList).toHaveLength(1);
    expect(publicList[0].id).toBe(pubLobby.id);

    // 4. Private lookup by joinCode succeeds
    const codeRes = await edgeWorker.fetch(
      new Request(`https://pixospritz.test/api/lobbies?joinCode=${privLobby.joinCode}`),
      env
    );
    const { lobbies: codeList } = await codeRes.json();
    expect(codeList).toHaveLength(1);
    expect(codeList[0].id).toBe(privLobby.id);

    // 5. Host updates playerCount & status
    const patchRes = await edgeWorker.fetch(
      new Request(`https://pixospritz.test/api/lobbies/${pubLobby.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ playerCount: 4, status: 'in_game' }),
      }),
      env
    );
    expect(patchRes.status).toBe(200);
    const { lobby: updated } = await patchRes.json();
    expect(updated.playerCount).toBe(4);
    expect(updated.status).toBe('in_game');

    // 6. Host deletes lobby
    const delRes = await edgeWorker.fetch(
      new Request(`https://pixospritz.test/api/lobbies/${pubLobby.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }),
      env
    );
    expect(delRes.status).toBe(200);
  });
});
