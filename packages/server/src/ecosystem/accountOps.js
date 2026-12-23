/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import crypto from 'node:crypto';
import {
  hashPassword,
  verifyPassword,
  hashPasswordAsync,
  verifyPasswordAsync,
} from './passwordHash.js';

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

export function registerUserOp(store, { email, password, username, displayName, studioName = '' }) {
  const cleanEmail = String(email || '')
    .trim()
    .toLowerCase();
  const cleanUser = String(username || cleanEmail.split('@')[0] || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw httpError(400, 'A valid email address is required.');
  }
  if (!password || String(password).length < 6) {
    throw httpError(400, 'Password must be at least 6 characters.');
  }
  if (String(password).length > 128) {
    throw httpError(400, 'Password must be 128 characters or fewer.');
  }
  for (const existing of store.users.values()) {
    if (existing.email === cleanEmail) {
      throw httpError(400, 'An account with this email already exists.');
    }
    if (cleanUser && existing.username === cleanUser) {
      throw httpError(400, 'This username is already taken.');
    }
  }
  const id = `user-${crypto.randomUUID().slice(0, 8)}`;
  const record = {
    id,
    email: cleanEmail,
    username: cleanUser || id,
    displayName: String(displayName || cleanUser || 'PixoSpritz Creator').trim(),
    studioName: String(studioName || '').trim(),
    bio: '',
    role: 'creator',
    verifiedCreator: false,
    passwordHash: hashPassword(password),
    purchasedItemIds: ['asset-hero-rig-pack', 'game-emberfall-haven'],
    createdAt: new Date().toISOString(),
  };
  store.users.set(id, record);
  if (store._db) {
    store._runSqliteTransaction(() => store._upsertSqliteUser(record));
  } else {
    store._persist();
  }
  return store._sanitizeUser(record);
}

export function authenticateUserOp(store, { email, password }) {
  const cleanEmail = String(email || '')
    .trim()
    .toLowerCase();
  if (store._db) {
    const user = store._getSqliteUserByEmailOrUsername(cleanEmail);
    return user && verifyPassword(password, user.passwordHash) ? store._sanitizeUser(user) : null;
  }
  for (const user of store.users.values()) {
    if (user.email === cleanEmail || user.username === cleanEmail) {
      if (verifyPassword(password, user.passwordHash)) {
        return store._sanitizeUser(user);
      }
      break;
    }
  }
  return null;
}

export async function registerUserAsyncOp(
  store,
  { email, password, username, displayName, studioName = '' }
) {
  const cleanEmail = String(email || '')
    .trim()
    .toLowerCase();
  const cleanUser = String(username || cleanEmail.split('@')[0] || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw httpError(400, 'A valid email address is required.');
  }
  if (!password || String(password).length < 6) {
    throw httpError(400, 'Password must be at least 6 characters.');
  }
  if (String(password).length > 128) {
    throw httpError(400, 'Password must be 128 characters or fewer.');
  }
  const passwordHash = await hashPasswordAsync(password);
  for (const existing of store.users.values()) {
    if (existing.email === cleanEmail) {
      throw httpError(400, 'An account with this email already exists.');
    }
    if (cleanUser && existing.username === cleanUser) {
      throw httpError(400, 'This username is already taken.');
    }
  }
  const id = `user-${crypto.randomUUID().slice(0, 8)}`;
  const record = {
    id,
    email: cleanEmail,
    username: cleanUser || id,
    displayName: String(displayName || cleanUser || 'PixoSpritz Creator').trim(),
    studioName: String(studioName || '').trim(),
    bio: '',
    role: 'creator',
    verifiedCreator: false,
    passwordHash,
    purchasedItemIds: ['asset-hero-rig-pack', 'game-emberfall-haven'],
    createdAt: new Date().toISOString(),
  };
  store.users.set(id, record);
  if (store._db) {
    store._runSqliteTransaction(() => store._upsertSqliteUser(record));
  } else {
    store._persist();
  }
  return store._sanitizeUser(record);
}

export async function authenticateUserAsyncOp(store, { email, password }) {
  const cleanEmail = String(email || '')
    .trim()
    .toLowerCase();
  if (store._db) {
    const user = store._getSqliteUserByEmailOrUsername(cleanEmail);
    return user && (await verifyPasswordAsync(password, user.passwordHash))
      ? store._sanitizeUser(user)
      : null;
  }
  for (const user of store.users.values()) {
    if (user.email === cleanEmail || user.username === cleanEmail) {
      if (await verifyPasswordAsync(password, user.passwordHash)) {
        return store._sanitizeUser(user);
      }
      break;
    }
  }
  return null;
}

export function updateCreatorProfileOp(store, userId, patch = {}) {
  const user = store.users.get(userId);
  if (!user) throw httpError(404, 'Account not found.');
  if (typeof patch.displayName === 'string' && patch.displayName.trim()) {
    user.displayName = patch.displayName.trim().slice(0, 64);
  }
  if (typeof patch.studioName === 'string') {
    user.studioName = patch.studioName.trim().slice(0, 80);
  }
  if (typeof patch.bio === 'string') {
    user.bio = patch.bio.trim().slice(0, 280);
  }
  if (store._db) {
    store._runSqliteTransaction(() => store._upsertSqliteUser(user));
  } else {
    store._persist();
  }
  return store._sanitizeUser(user);
}

export function changePasswordOp(store, userId, { currentPassword, newPassword } = {}) {
  const user = store.users.get(userId);
  if (!user) throw httpError(404, 'Account not found.');
  if (!verifyPassword(currentPassword, user.passwordHash)) {
    throw httpError(403, 'Current password is incorrect.');
  }
  const next = String(newPassword || '');
  if (next.length < 6) {
    throw httpError(400, 'New password must be at least 6 characters.');
  }
  if (next.length > 128) {
    throw httpError(400, 'New password must be 128 characters or fewer.');
  }
  user.passwordHash = hashPassword(next);
  user.passwordUpdatedAt = new Date().toISOString();
  if (store._db) {
    store._runSqliteTransaction(() => store._upsertSqliteUser(user));
  } else {
    store._persist();
  }
  return { ok: true };
}

export async function changePasswordAsyncOp(store, userId, { currentPassword, newPassword } = {}) {
  const user = store.users.get(userId);
  if (!user) throw httpError(404, 'Account not found.');
  if (!(await verifyPasswordAsync(currentPassword, user.passwordHash))) {
    throw httpError(403, 'Current password is incorrect.');
  }
  const next = String(newPassword || '');
  if (next.length < 6) {
    throw httpError(400, 'New password must be at least 6 characters.');
  }
  if (next.length > 128) {
    throw httpError(400, 'New password must be 128 characters or fewer.');
  }
  user.passwordHash = await hashPasswordAsync(next);
  user.passwordUpdatedAt = new Date().toISOString();
  if (store._db) {
    store._runSqliteTransaction(() => store._upsertSqliteUser(user));
  } else {
    store._persist();
  }
  return { ok: true };
}

export function exportUserDataOp(store, userId) {
  const user = store.users.get(userId);
  if (!user) throw httpError(404, 'Account not found.');
  return {
    exportedAt: new Date().toISOString(),
    profile: store._sanitizeUser(user),
    listings: [...store.catalog.values()].filter(i => i.creatorId === userId),
    orders: [...store.orders.values()].filter(o => o.userId === userId),
    cloudSaves: [...store.cloudSaves.values()].filter(s => s.userId === userId),
    memoryCards: store.listMemoryCards(userId),
  };
}

export function deleteAccountOp(store, userId) {
  const user = store.users.get(userId);
  if (!user) throw httpError(404, 'Account not found.');
  store.users.delete(userId);

  const removedSaveIds = [];
  for (const [id, save] of store.cloudSaves) {
    if (save.userId === userId) {
      store.cloudSaves.delete(id);
      removedSaveIds.push(id);
    }
  }

  const removedCardIds = [];
  for (const [id, card] of store.memoryCards) {
    if (card.userId === userId) {
      store.memoryCards.delete(id);
      removedCardIds.push(id);
    }
  }

  const removedListingIds = [];
  for (const [id, item] of store.catalog) {
    if (item.creatorId === userId) {
      store.catalog.delete(id);
      removedListingIds.push(id);
    }
  }

  const removedRunIds = [];
  for (const [id, run] of store.challengeRuns) {
    if (run.userId === userId) {
      store.challengeRuns.delete(id);
      removedRunIds.push(id);
    }
  }

  const anonymizedOrders = [];
  for (const order of store.orders.values()) {
    if (order.userId === userId) {
      order.userId = null;
      order.email = '[deleted]';
      if (order.receipt) order.receipt.to = '[deleted]';
      anonymizedOrders.push(order);
    }
  }

  const updatedTokens = [];
  const now = new Date().toISOString();
  for (const tok of store.downloadTokens.values()) {
    if (tok.ownerUserId === userId) {
      tok.revoked = true;
      tok.revokedAt = now;
      updatedTokens.push(tok);
    }
  }

  if (store._db) {
    store._runSqliteTransaction(() => {
      store._db.prepare('DELETE FROM users WHERE id = ?').run(userId);
      store._db.prepare('DELETE FROM cloud_saves WHERE user_id = ?').run(userId);
      store._db.prepare('DELETE FROM memory_cards WHERE user_id = ?').run(userId);
      store._db.prepare('DELETE FROM challenge_runs WHERE user_id = ?').run(userId);
      for (const lid of removedListingIds) {
        store._db.prepare('DELETE FROM catalog WHERE id = ?').run(lid);
      }
      for (const ord of anonymizedOrders) store._upsertSqliteOrder(ord);
      for (const tok of updatedTokens) store._upsertSqliteToken(tok);
    });
  } else {
    store._persist();
  }
  return {
    ok: true,
    deletedUserId: userId,
    deletedCloudSaves: removedSaveIds.length,
    deletedMemoryCards: removedCardIds.length,
    deletedListings: removedListingIds.length,
    deletedChallengeRuns: removedRunIds.length,
    anonymizedOrders: anonymizedOrders.length,
  };
}
