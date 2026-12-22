/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { dispatchEngineEvent } from '../utils/eventTarget.js';
import { debugWarn } from '../../utils/debugLogger.js';

/**
 * Attaches live-session, lockstep turn-commit, vote, shared-data, and custom-event
 * protocol methods onto a `NetworkManager` prototype/instance so `NetworkManager.js`
 * stays focused on WebSocket transport and zone/avatar sync.
 */

export function getSharedStorageKey(mgr, safeCollection) {
  const gameId = String(mgr.engine?.spritz?.manifest?.id || 'default').replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );
  return `pixos_shared_${gameId}_${safeCollection}`;
}

export function onSessionEvent(mgr, event, cb) {
  mgr._sessionListeners = mgr._sessionListeners || {};
  (mgr._sessionListeners[event] = mgr._sessionListeners[event] || []).push(cb);
}

export function emitSessionEvent(mgr, event, payload) {
  const listeners = (mgr._sessionListeners || {})[event] || [];
  for (const cb of listeners) {
    try {
      cb(payload);
    } catch (e) {
      debugWarn('networkSessionProtocol', 'Session listener error:', e);
    }
  }
}

export function sendTurnCommandBatch(mgr, batch) {
  const payload = {
    type: 'turn-command-batch',
    turn: batch?.turn ?? 1,
    playerId: batch?.playerId || mgr.clientId || 'local',
    seed: batch?.seed ?? Date.now(),
    commands: Array.isArray(batch?.commands) ? batch.commands : [],
    timestamp: Date.now(),
  };
  if (mgr.send) mgr.send('turn-command-batch', payload);
  return payload;
}

export function sendTurnCommit(mgr, batch) {
  const payload = {
    type: 'turn-commit',
    turn: batch?.turn ?? 1,
    playerId: batch?.playerId || mgr.clientId || 'local',
    seed: batch?.seed ?? Date.now(),
    commands: Array.isArray(batch?.commands) ? batch.commands : [],
    timestamp: Date.now(),
  };
  if (mgr.send) mgr.send('turn-commit', payload);
  return payload;
}

export function handleTurnCommit(mgr, payload) {
  mgr.lastTurnBatch = payload;
  mgr.engine?.eventSystem?.emit?.('net:turn-commit', payload);
  dispatchEngineEvent(mgr.engine, 'pixos:turn-commit', payload);
  return payload;
}

export function sendVote(mgr, topicId, choice, meta = {}) {
  const payload = {
    type: 'session-vote',
    topicId: String(topicId || ''),
    voterId: mgr.clientId || 'local',
    choice: String(choice ?? ''),
    meta: meta && typeof meta === 'object' ? meta : {},
    timestamp: Date.now(),
  };
  if (mgr.send) mgr.send('session-vote', payload);
  return payload;
}

export function handleVote(mgr, payload) {
  mgr.engine?.eventSystem?.emit?.('net:vote', payload);
  dispatchEngineEvent(mgr.engine, 'pixos:vote', payload);
  return payload;
}

export function uploadSharedData(mgr, collection, record) {
  const safeCollection = String(collection || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  const entry = {
    id: record?.id || `${safeCollection}_${Date.now()}`,
    collection: safeCollection,
    data: record && typeof record === 'object' ? { ...record } : {},
    uploadedAt: Date.now(),
  };
  if (mgr.send) mgr.send('shared-data-upload', entry);
  try {
    if (typeof localStorage !== 'undefined') {
      const key = getSharedStorageKey(mgr, safeCollection);
      const existing = JSON.parse(localStorage.getItem(key) || '[]');
      existing.push(entry);
      localStorage.setItem(key, JSON.stringify(existing.slice(-20)));
    }
  } catch {
    /* ignore */
  }
  return entry;
}

export function handleSharedDataUpload(mgr, payload) {
  mgr.engine?.eventSystem?.emit?.('net:shared-data-upload', payload);
  dispatchEngineEvent(mgr.engine, 'pixos:shared-data-upload', payload);
  return payload;
}

export function requestSharedData(mgr, collection = 'default', limit = 20) {
  const safeCollection = String(collection || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  if (mgr.send) mgr.send('shared-data-list', { collection: safeCollection, limit });
}

export function handleSharedDataList(mgr, payload) {
  const safeCollection = String(payload?.collection || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  const items = Array.isArray(payload?.items) ? payload.items : [];
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        getSharedStorageKey(mgr, safeCollection),
        JSON.stringify(items.slice(-20))
      );
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }
  mgr.engine?.eventSystem?.emit?.('net:shared-data-list', { collection: safeCollection, items });
  dispatchEngineEvent(mgr.engine, 'pixos:shared-data-list', {
    collection: safeCollection,
    items,
  });
  return items;
}

export function getSharedData(mgr, collection = 'default') {
  const safeCollection = String(collection || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  try {
    if (typeof localStorage !== 'undefined') {
      return JSON.parse(localStorage.getItem(getSharedStorageKey(mgr, safeCollection)) || '[]');
    }
  } catch {
    /* ignore */
  }
  return [];
}

export function sendCustomEvent(mgr, eventType, data = {}) {
  const payload = {
    eventType: String(eventType || ''),
    senderId: mgr.clientId || 'local',
    data: data && typeof data === 'object' ? data : {},
    timestamp: Date.now(),
  };
  if (mgr.send) mgr.send('custom-event', payload);
  return payload;
}

export function handleCustomEvent(mgr, payload) {
  mgr.engine?.eventSystem?.emit?.('net:custom-event', payload);
  if (payload?.eventType) {
    mgr.engine?.eventSystem?.emit?.(`net:custom:${payload.eventType}`, payload);
  }
  dispatchEngineEvent(mgr.engine, 'pixos:custom-event', payload);
  return payload;
}
