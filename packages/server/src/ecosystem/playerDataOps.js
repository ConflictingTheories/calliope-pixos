/**
 * Cloud save slots, portable `.pxa` Memory Cards, and Daily Challenge operations
 * extracted from EcosystemStore to keep domain modules focused and maintainable.
 */

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

export function buildCloudSaveKey(userId, gameId, slotId) {
  const cleanGame = String(gameId || '')
    .trim()
    .slice(0, 80);
  const cleanSlot = String(slotId || '')
    .trim()
    .slice(0, 64);
  if (!cleanGame || !cleanSlot) {
    throw httpError(400, 'Both gameId and slotId are required.');
  }
  return `${userId}:${cleanGame}:${cleanSlot}`;
}

export function putCloudSaveOp(store, userId, gameId, slotId, data) {
  if (!store.users.has(userId)) throw httpError(404, 'Account not found.');
  const id = buildCloudSaveKey(userId, gameId, slotId);
  if (!store.cloudSaves.has(id)) {
    let userSaveCount = 0;
    for (const s of store.cloudSaves.values()) {
      if (s.userId === userId) userSaveCount += 1;
    }
    if (userSaveCount >= 50) {
      throw httpError(413, 'Cloud save quota exceeded (maximum 50 slots per account).');
    }
  }
  const serialized = JSON.stringify(data ?? {});
  if (serialized.length > 512 * 1024) {
    throw httpError(413, 'Cloud save payload exceeds 512KB limit.');
  }
  const record = {
    id,
    userId,
    gameId: String(gameId).trim().slice(0, 80),
    slotId: String(slotId).trim().slice(0, 64),
    data: data ?? {},
    bytes: serialized.length,
    updatedAt: new Date().toISOString(),
  };
  store.cloudSaves.set(id, record);
  if (store._db) {
    store._runSqliteTransaction(() => store._upsertSqliteCloudSave(record));
  } else {
    store._persist();
  }
  return record;
}

export function listCloudSavesOp(store, userId, gameId) {
  const cleanGame = String(gameId || '').trim();
  return [...store.cloudSaves.values()]
    .filter(s => s.userId === userId && s.gameId === cleanGame)
    .map(({ id, gameId: gid, slotId, bytes, updatedAt }) => ({
      id,
      gameId: gid,
      slotId,
      bytes,
      updatedAt,
    }));
}

export function getCloudSaveOp(store, userId, gameId, slotId) {
  const id = buildCloudSaveKey(userId, gameId, slotId);
  return store.cloudSaves.get(id) || null;
}

export function deleteCloudSaveOp(store, userId, gameId, slotId) {
  const id = buildCloudSaveKey(userId, gameId, slotId);
  const existed = store.cloudSaves.delete(id);
  if (existed) {
    if (store._db) {
      store._runSqliteTransaction(() => {
        store._db.prepare('DELETE FROM cloud_saves WHERE id = ?').run(id);
      });
    } else {
      store._persist();
    }
  }
  return { ok: true, deleted: existed };
}

export function buildMemoryCardKey(userId, cardId) {
  const clean = String(cardId || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 64);
  if (!clean) throw httpError(400, 'cardId is required.');
  return `${userId}:${clean}`;
}

export function putMemoryCardOp(store, userId, cardId, buffer, meta = {}) {
  if (!store.users.has(userId)) throw httpError(404, 'Account not found.');
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
    throw httpError(400, 'Invalid .pxa Memory Card archive (expected ZIP payload).');
  }
  if (buf.length > 4 * 1024 * 1024) {
    throw httpError(413, 'Memory Card exceeds 4MB cloud sync limit.');
  }
  const id = buildMemoryCardKey(userId, cardId);
  if (!store.memoryCards.has(id)) {
    let userCardCount = 0;
    for (const c of store.memoryCards.values()) {
      if (c.userId === userId) userCardCount += 1;
    }
    if (userCardCount >= 10) {
      throw httpError(413, 'Memory Card quota exceeded (maximum 10 cards per account).');
    }
  }
  const cleanCardId = id.slice(userId.length + 1);
  const summary = {
    id,
    userId,
    cardId: cleanCardId,
    name: String(meta.name || cleanCardId).slice(0, 64),
    activeAvatarId: meta.activeAvatarId ? String(meta.activeAvatarId).slice(0, 64) : null,
    avatarCount: Math.max(0, Number(meta.avatarCount) || 0),
    saveCount: Math.max(0, Number(meta.saveCount) || 0),
    bytes: buf.length,
    updatedAt: new Date().toISOString(),
  };
  const fullRecord = { ...summary, dataBase64: buf.toString('base64') };
  if (store._db) {
    store.memoryCards.set(id, summary);
    store._runSqliteTransaction(() => store._upsertSqliteMemoryCard(fullRecord));
  } else {
    store.memoryCards.set(id, fullRecord);
    store._persist();
  }
  return summary;
}

export function listMemoryCardsOp(store, userId) {
  return [...store.memoryCards.values()]
    .filter(c => c.userId === userId)
    .map(c => ({
      id: c.id,
      userId: c.userId,
      cardId: c.cardId,
      name: c.name,
      activeAvatarId: c.activeAvatarId,
      avatarCount: c.avatarCount,
      saveCount: c.saveCount,
      bytes: c.bytes,
      updatedAt: c.updatedAt,
    }));
}

export function getMemoryCardOp(store, userId, cardId) {
  const id = buildMemoryCardKey(userId, cardId);
  const record = store.memoryCards.get(id);
  if (!record) return null;
  let dataBase64 = record.dataBase64;
  if (!dataBase64 && store._db) {
    const row = store._db.prepare('SELECT data FROM memory_cards WHERE id = ?').get(id);
    if (row?.data) {
      try {
        dataBase64 = JSON.parse(row.data).dataBase64 || '';
      } catch {
        dataBase64 = '';
      }
    }
  }
  const summary = { ...record };
  delete summary.dataBase64;
  return { ...summary, buffer: Buffer.from(dataBase64 || '', 'base64') };
}

export function deleteMemoryCardOp(store, userId, cardId) {
  const id = buildMemoryCardKey(userId, cardId);
  const existed = store.memoryCards.delete(id);
  if (existed) {
    if (store._db) {
      store._runSqliteTransaction(() => {
        store._db.prepare('DELETE FROM memory_cards WHERE id = ?').run(id);
      });
    } else {
      store._persist();
    }
  }
  return { ok: true, deleted: existed };
}

export function getDailyChallengeOp(
  store,
  gameId,
  utcDate = new Date().toISOString().slice(0, 10)
) {
  const cleanGame = String(gameId || 'default')
    .trim()
    .slice(0, 80);
  const cleanDate = String(utcDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const challengeId = `daily:${cleanGame}:${cleanDate}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < challengeId.length; i++) {
    h ^= challengeId.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  const seed = h >>> 0;
  const leaderboard = [...store.challengeRuns.values()]
    .filter(r => r.challengeId === challengeId)
    .sort((a, b) => b.score - a.score || a.durationMs - b.durationMs)
    .slice(0, 50)
    .map((r, idx) => ({
      rank: idx + 1,
      userId: r.userId,
      displayName: r.displayName,
      score: r.score,
      durationMs: r.durationMs,
      hasReplay: Boolean(r.replay),
      submittedAt: r.submittedAt,
    }));
  return { challengeId, gameId: cleanGame, date: cleanDate, seed, leaderboard };
}

export function submitChallengeRunOp(store, userId, input = {}) {
  const user = store.users.get(userId);
  if (!user) throw httpError(404, 'Account not found.');
  const gameId = String(input.gameId || '')
    .trim()
    .slice(0, 80);
  if (!gameId) throw httpError(400, 'gameId is required.');
  const score = Number(input.score);
  if (!Number.isFinite(score) || score < 0) {
    throw httpError(400, 'A valid non-negative numeric score is required.');
  }
  const durationMs = Math.max(0, Math.round(Number(input.durationMs) || 0));
  const daily = getDailyChallengeOp(store, gameId, input.date);
  const id = `${daily.challengeId}:${userId}`;
  const existing = store.challengeRuns.get(id);
  const isBetter =
    !existing ||
    score > existing.score ||
    (score === existing.score && durationMs > 0 && durationMs < existing.durationMs);

  let replay = null;
  if (input.replay && typeof input.replay === 'object') {
    const serialized = JSON.stringify(input.replay);
    if (serialized.length > 256 * 1024) {
      throw httpError(413, 'Replay payload exceeds 256KB limit.');
    }
    replay = input.replay;
  }

  const record = isBetter
    ? {
        id,
        challengeId: daily.challengeId,
        gameId,
        userId,
        displayName: user.displayName || user.username,
        score,
        durationMs,
        replay,
        submittedAt: new Date().toISOString(),
      }
    : existing;

  if (isBetter) {
    store.challengeRuns.set(id, record);
    if (store._db) {
      store._runSqliteTransaction(() => store._upsertSqliteChallengeRun(record));
    } else {
      store._persist();
    }
  }
  const refreshed = getDailyChallengeOp(store, gameId, daily.date);
  const rank = refreshed.leaderboard.findIndex(entry => entry.userId === userId) + 1;
  return { run: record, rank, leaderboard: refreshed.leaderboard };
}
