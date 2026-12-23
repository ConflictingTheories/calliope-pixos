/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import SaveSlot from './SaveSlot';
import { debugError, debugWarn } from '../../utils/debugLogger.js';

/**
 * Forks an existing save into a new branch ("what if" timeline).
 * @param {import('./SaveManager.js').default} sm
 * @param {string|number} saveId
 * @param {string} branchName
 * @param {string|null} [name]
 * @returns {Promise<string|null>}
 */
export async function forkSave(sm, saveId, branchName, name = null) {
  try {
    const gameId = sm._getGameId();
    const sourceKey = String(saveId);
    const db = sm.engine.database || sm.engine.db;
    const desktopBridge = typeof window !== 'undefined' ? window.pixosDesktop : null;
    if (!db?.db && !desktopBridge?.readSave) {
      debugError('SaveManager', 'Database not initialized');
      return null;
    }
    let parentData = null;
    if (desktopBridge?.readSave) {
      const res = await desktopBridge.readSave(`${gameId}__${sourceKey}`);
      if (res?.ok && res.data) {
        parentData = res.data;
      }
    }
    if (!parentData && db?.db?.saves) {
      const entries = await db.db.saves
        .where('slotId')
        .anyOf(saveId, sourceKey)
        .sortBy('timestamp');
      const scoped = entries.filter(e => (e.gameId || 'default') === gameId);
      if (scoped.length > 0) {
        parentData = scoped[scoped.length - 1].data;
      }
    }
    if (!parentData) {
      debugWarn('SaveManager', `No save found for id ${saveId}`);
      return null;
    }
    const newId = String(sm.generateSaveId());
    const clonedParent =
      typeof globalThis.structuredClone === 'function'
        ? globalThis.structuredClone(parentData)
        : JSON.parse(JSON.stringify(parentData));
    const forkedData = {
      ...clonedParent,
      slotId: newId,
      slotName: name || `${parentData.slotName} (${branchName})`,
      timestamp: new Date().toISOString(),
      parentId: sourceKey,
      branch: branchName,
    };
    delete forkedData.checksum;
    const forkChecksum = await sm.generateChecksum(forkedData);
    if (forkChecksum) forkedData.checksum = forkChecksum;
    if (desktopBridge?.writeSave) {
      await desktopBridge.writeSave(`${forkedData.gameId || gameId}__${newId}`, forkedData);
    }
    if (db?.db?.saves) {
      await db.db.saves.add({
        slotId: newId,
        gameId: forkedData.gameId || gameId,
        timestamp: Date.now(),
        data: forkedData,
      });
    }
    const slot = new SaveSlot(newId, {
      name: forkedData.slotName,
      namespace: forkedData.namespace,
      branch: branchName,
      parentId: sourceKey,
      gameId: forkedData.gameId,
      zone: forkedData.player?.zone,
      version: forkedData.version,
    });
    sm.slots.push(slot);
    sm.saveMetadata();
    return newId;
  } catch (e) {
    debugError('SaveManager', 'Failed to fork save:', e);
    return null;
  }
}

/**
 * Lists all saves in a namespace, optionally filtered by branch.
 * @param {import('./SaveManager.js').default} sm
 * @param {string} [namespace]
 * @param {string|null} [branch]
 * @returns {SaveSlot[]}
 */
export function listSaves(sm, namespace = 'default', branch = null) {
  return sm.slots.filter(s => {
    if (s.namespace !== namespace) return false;
    if (branch !== null && s.branch !== branch) return false;
    return true;
  });
}

/**
 * Lists all branch names in a namespace.
 * @param {import('./SaveManager.js').default} sm
 * @param {string} [namespace]
 * @returns {string[]}
 */
export function getBranches(sm, namespace = 'default') {
  const branches = new Set();
  for (const s of sm.slots) {
    if (s.namespace === namespace) branches.add(s.branch);
  }
  return [...branches];
}

/**
 * Returns the cycle-safe save tree for a namespace: roots with nested children.
 * @param {import('./SaveManager.js').default} sm
 * @param {string} [namespace]
 * @returns {Object[]}
 */
export function getTree(sm, namespace = 'default') {
  const saves = sm.listSaves(namespace);
  const byId = new Map(saves.map(s => [String(s.id), { slot: s, children: [] }]));
  const roots = [];
  for (const node of byId.values()) {
    const nodeId = String(node.slot.id);
    const parentId = node.slot.parentId != null ? String(node.slot.parentId) : null;
    if (parentId && parentId !== nodeId && byId.has(parentId)) {
      byId.get(parentId).children.push(node);
    } else {
      roots.push(node);
    }
  }
  const sortTree = (nodes, visited = new Set()) => {
    nodes.sort((a, b) => a.slot.timestamp - b.slot.timestamp);
    for (const n of nodes) {
      const nid = String(n.slot.id);
      if (visited.has(nid)) continue;
      visited.add(nid);
      sortTree(n.children, visited);
    }
  };
  sortTree(roots);
  return roots;
}

/**
 * Lists save slots from earlier episodes or sibling games in a Saga on the mounted `.pxa` Memory Card.
 * @param {import('./SaveManager.js').default} sm
 * @param {string[]|null} [sourceGameIds]
 * @param {string|null} [universeId]
 * @returns {Array<Record<string, any>>}
 */
export function listImportableSagaSaves(sm, sourceGameIds = null, universeId = null) {
  const manifest = sm.engine?.spritz?.manifest || {};
  const ids = Array.isArray(sourceGameIds)
    ? sourceGameIds
    : Array.isArray(manifest?.saga?.importSavesFrom)
      ? manifest.saga.importSavesFrom
      : [];
  const memoryCard = sm.engine?.avatarBundleManager;
  if (!ids.length || typeof memoryCard?.listSaves !== 'function') return [];
  const targetUniverse = universeId || manifest?.saga?.universeId || manifest?.universe?.id || null;
  const results = [];
  for (const gid of ids) {
    const slots = memoryCard.listSaves(gid, targetUniverse);
    for (const s of slots) results.push(s);
  }
  return results.sort((a, b) => Date.parse(b.timestamp || 0) - Date.parse(a.timestamp || 0));
}

/**
 * Imports story flags, party roster, currency, and persisted object state from a previous episode.
 * @param {import('./SaveManager.js').default} sm
 * @param {string} sourceGameId
 * @param {string|number} slotId
 * @param {object} [options]
 */
export async function importFromGame(sm, sourceGameId, slotId, options = {}) {
  const memoryCard = sm.engine?.avatarBundleManager || null;
  const universeId = options.universeId || sm._getUniverseId();
  const slotKey = String(slotId);
  let sourceSave =
    typeof memoryCard?.getSave === 'function'
      ? memoryCard.getSave(universeId, sourceGameId, slotKey) ||
        memoryCard.getSave('standalone', sourceGameId, slotKey)
      : null;

  if (!sourceSave) {
    const db = sm.engine?.database || sm.engine?.db;
    if (db?.db?.saves) {
      const entries = await db.db.saves.where('slotId').anyOf(slotId, slotKey).sortBy('timestamp');
      const scoped = entries.filter(e => e.gameId === sourceGameId);
      if (scoped.length > 0) sourceSave = scoped[scoped.length - 1].data;
    }
  }

  if (!sourceSave) {
    return { ok: false, importedFlags: 0, importedParty: false, sourceGameId, slotId: slotKey };
  }

  let importedFlags = 0;
  if (options.includeFlags !== false && sourceSave.flags && sm.engine?.store?.set) {
    const prefix = typeof options.flagPrefix === 'string' ? options.flagPrefix : '';
    for (const [k, v] of Object.entries(sourceSave.flags)) {
      sm.engine.store.set(`${prefix}${k}`, v);
      importedFlags += 1;
    }
  }

  let importedParty = false;
  const world = sm.engine?.spritz?.world || null;
  if (options.includeParty !== false && sourceSave.party) {
    if (sourceSave.party.characters && typeof world?.characters?.deserialize === 'function') {
      world.characters.deserialize(sourceSave.party.characters);
      importedParty = true;
    }
    if (
      sourceSave.party.unitDatabase &&
      typeof sm.engine?.unitDatabase?.deserialize === 'function'
    ) {
      const cloned =
        typeof globalThis.structuredClone === 'function'
          ? globalThis.structuredClone(sourceSave.party.unitDatabase)
          : JSON.parse(JSON.stringify(sourceSave.party.unitDatabase));
      if (typeof options.levelCap === 'number' && Array.isArray(cloned.party)) {
        for (const u of cloned.party) {
          if (u.level > options.levelCap) u.level = options.levelCap;
          if (u.sheetData?.level > options.levelCap) u.sheetData.level = options.levelCap;
        }
      }
      sm.engine.unitDatabase.deserialize(cloned);
      importedParty = true;
    }
  }

  if (
    options.includeObjects === true &&
    sourceSave.stateRegistry &&
    typeof sm.engine?.stateRegistry?.restoreFromSave === 'function'
  ) {
    sm.engine.stateRegistry.restoreFromSave({
      objects: sourceSave.stateRegistry.objects || {},
    });
  }

  sm.engine?._callbackManager?.emit?.('save:saga-imported', {
    sourceGameId,
    slotId: slotKey,
    universeId,
    importedFlags,
    importedParty,
  });

  return { ok: true, importedFlags, importedParty, sourceGameId, slotId: slotKey };
}

/**
 * Uploads a local save slot to the PixoSpritz Ecosystem Cloud Save API.
 * @param {import('./SaveManager.js').default} sm
 * @param {number|string} slotId
 * @param {{ apiBase?: string, token?: string, fetchImpl?: Function }} [options]
 */
export async function syncSlotToCloud(
  sm,
  slotId,
  { apiBase = '/api', token, fetchImpl = globalThis.fetch } = {}
) {
  if (!token) return { ok: false, error: 'Authentication token required.' };
  const gameId = sm._getGameId();
  const slotKey = String(slotId);
  const db = sm.engine.database || sm.engine.db;
  let saveData =
    sm.engine.avatarBundleManager?.getSave?.(sm._getUniverseId(), gameId, slotKey) || null;
  if (!saveData && db?.db?.saves) {
    const entries = await db.db.saves.where('slotId').anyOf(slotId, slotKey).sortBy('timestamp');
    const scoped = entries.filter(e => (e.gameId || 'default') === gameId);
    if (scoped.length > 0) saveData = scoped[scoped.length - 1].data;
  }
  if (!saveData) return { ok: false, error: `No local save found in slot ${slotKey}.` };
  const res = await fetchImpl(
    `${apiBase.replace(/\/+$/, '')}/saves/${encodeURIComponent(gameId)}/${encodeURIComponent(slotKey)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ data: saveData }),
    }
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, error: json.error || `Cloud save sync failed (${res.status})` };
  return { ok: true, save: json.save };
}

/**
 * Pulls a cloud save slot from the PixoSpritz Ecosystem API into local IndexedDB.
 * @param {import('./SaveManager.js').default} sm
 * @param {number|string} slotId
 * @param {{ apiBase?: string, token?: string, fetchImpl?: Function }} [options]
 */
export async function pullSlotFromCloud(
  sm,
  slotId,
  { apiBase = '/api', token, fetchImpl = globalThis.fetch } = {}
) {
  if (!token) return { ok: false, error: 'Authentication token required.' };
  const gameId = sm._getGameId();
  const slotKey = String(slotId);
  const res = await fetchImpl(
    `${apiBase.replace(/\/+$/, '')}/saves/${encodeURIComponent(gameId)}/${encodeURIComponent(slotKey)}`,
    { method: 'GET', headers: { Authorization: `Bearer ${token}` } }
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.save?.data) {
    return { ok: false, error: json.error || `Cloud save pull failed (${res.status})` };
  }
  const saveData = json.save.data;
  const db = sm.engine.database || sm.engine.db;
  if (db?.db?.saves) {
    await db.dbAdd('saves', {
      cardId: sm.engine.avatarBundleManager?.cardDoc?.cardId || 'default-card',
      slotId: slotKey,
      gameId,
      timestamp: Date.now(),
      data: saveData,
    });
  }
  await sm.reconcileMetadataFromDb();
  return { ok: true, save: saveData };
}
