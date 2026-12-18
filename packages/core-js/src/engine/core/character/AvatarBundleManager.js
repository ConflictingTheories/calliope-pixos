/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2026 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import JSZip from 'jszip';
import {
  createMemoryCardDoc,
  validateMemoryCardDoc,
  validateAvatarBundle,
  checkByocCompatibility,
  projectAvatarForWorld,
  commitWorldSaveToAvatar,
  isSafeAvatarAssetPath,
} from 'pixospritz-specs/byoc';

const DETERMINISTIC_DATE = new Date('2020-01-01T00:00:00.000Z');

/**
 * AvatarBundleManager (MemoryCardManager) — Runtime manager for PixoSpritz `.pxa`
 * Memory Cards: holds multiple BYOC Avatar Slots (sprites, rigs, animations,
 * wardrobe, shareable items/skills), per-game save slots (for both BYOC and
 * non-BYOC games), and trophy unlocks in a single portable `.pxa` archive.
 */
export default class AvatarBundleManager {
  /**
   * Creates a new AvatarBundleManager / MemoryCardManager instance.
   * @param {GLEngine} [engine] - Engine.
   */
  constructor(engine = null) {
    this.engine = engine;
    /** @type {Record<string, any>} */
    this.cardDoc = createMemoryCardDoc();
    /** @type {Map<string, { doc: Record<string, any>, assets: Map<string, Uint8Array> }>} */
    this.avatars = new Map();
    /** @type {string|null} */
    this.activeAvatarId = null;
    /** @type {Map<string, Record<string, any>>} key: `${universeId}/${gameId}/${slotId}` */
    this.saves = new Map();
    /** @type {Map<string, Record<string, string>>} gameId -> { trophyId: unlockedAt } */
    this.trophies = new Map();
    /** @type {Map<string, Record<string, any>>} key: `${gameId}/${replayId}` */
    this.replays = new Map();
    /** @type {Record<string, any>|null} */
    this.activeProjection = null;
  }

  /**
   * Active BYOC avatar document (first/selected avatar slot on the Memory Card).
   * @returns {Record<string, any>|null}
   */
  get avatarDoc() {
    if (!this.activeAvatarId) return null;
    return this.avatars.get(this.activeAvatarId)?.doc || null;
  }

  /**
   * Replaces or mounts the active avatar document directly on the Memory Card.
   * @param {Record<string, any>|null} doc
   */
  set avatarDoc(doc) {
    if (!doc) {
      if (this.activeAvatarId) {
        this.avatars.delete(this.activeAvatarId);
      }
      this.activeAvatarId = this.avatars.keys().next().value || null;
      this.cardDoc.activeAvatarId = this.activeAvatarId;
      return;
    }
    const id = String(doc.id || 'avatar');
    const existingAssets = this.avatars.get(id)?.assets || new Map();
    this.avatars.set(id, { doc, assets: existingAssets });
    this.activeAvatarId = id;
    this.cardDoc.activeAvatarId = id;
    this._syncCardIndex();
  }

  /**
   * Binary assets map (`relativePath -> Uint8Array`) for the active Avatar Slot.
   * @returns {Map<string, Uint8Array>}
   */
  get assets() {
    if (!this.activeAvatarId) return new Map();
    const slot = this.avatars.get(this.activeAvatarId);
    return slot ? slot.assets : new Map();
  }

  /**
   * Sets binary assets map for the active Avatar Slot.
   * @param {Map<string, Uint8Array>} map
   */
  set assets(map) {
    if (!this.activeAvatarId) return;
    const slot = this.avatars.get(this.activeAvatarId);
    if (slot) {
      slot.assets = map instanceof Map ? map : new Map();
    }
  }

  /**
   * Clears runtime projection and resets mounted Memory Card state cleanly.
   */
  clear() {
    this.cardDoc = createMemoryCardDoc();
    this.avatars.clear();
    this.activeAvatarId = null;
    this.saves.clear();
    this.trophies.clear();
    this.replays.clear();
    this.activeProjection = null;
  }

  /**
   * Builds a composite save key inside the Memory Card.
   * @param {string} universeId
   * @param {string} gameId
   * @param {string|number} slotId
   * @returns {string}
   */
  _saveKey(universeId, gameId, slotId) {
    const u = String(universeId || 'standalone').replace(/[^a-zA-Z0-9._-]/g, '_');
    const g = String(gameId || 'default').replace(/[^a-zA-Z0-9._-]/g, '_');
    const s = String(slotId).replace(/[^a-zA-Z0-9._-]/g, '_');
    return `${u}/${g}/${s}`;
  }

  /**
   * Refreshes `cardDoc` indexes from live in-memory maps.
   * @param {{ touch?: boolean }} [options]
   */
  _syncCardIndex({ touch = true } = {}) {
    const fallbackTs =
      this.cardDoc.updatedAt || this.cardDoc.createdAt || DETERMINISTIC_DATE.toISOString();
    this.cardDoc.activeAvatarId = this.activeAvatarId;
    this.cardDoc.avatars = Array.from(this.avatars.values()).map(({ doc }) => ({
      id: doc.id,
      name: doc.name,
      persona: doc.persona || null,
      rigProfileId: doc.rigProfile?.id || null,
      level: Number(doc.progression?.level) || 1,
      updatedAt: doc.updatedAt || fallbackTs,
    }));
    this.cardDoc.saves = Array.from(this.saves.values()).map(save => ({
      universeId: save.universeId || 'standalone',
      gameId: save.gameId || 'default',
      slotId: String(save.slotId ?? '0'),
      slotName: save.slotName || `Slot ${save.slotId}`,
      zone: save.player?.zone || 'unknown',
      branch: save.branch || 'main',
      parentId: save.parentId ?? null,
      avatarId: save.avatarId ?? null,
      timestamp: save.timestamp || fallbackTs,
    }));
    this.cardDoc.trophies = Array.from(this.trophies.keys()).sort();
    if (touch) {
      this.cardDoc.updatedAt = new Date().toISOString();
    }
  }

  /**
   * Lists all Avatar Slots mounted on this Memory Card.
   * @returns {Array<Record<string, any>>}
   */
  listAvatars() {
    return Array.from(this.avatars.values()).map(({ doc }) => doc);
  }

  /**
   * Selects an existing Avatar Slot as the active BYOC character.
   * @param {string} avatarId
   * @returns {boolean}
   */
  selectAvatar(avatarId) {
    if (!this.avatars.has(avatarId)) return false;
    this.activeAvatarId = avatarId;
    this.activeProjection = null;
    this._syncCardIndex();
    return true;
  }

  /**
   * Inserts or updates an Avatar Slot on this Memory Card.
   * @param {Record<string, any>} avatarDoc
   * @param {Map<string, Uint8Array>} [assets]
   * @returns {Record<string, any>}
   */
  upsertAvatar(avatarDoc, assets = null) {
    const id = String(avatarDoc.id || 'avatar');
    const existing = this.avatars.get(id);
    const nextAssets =
      assets instanceof Map ? new Map(assets) : existing ? new Map(existing.assets) : new Map();
    this.avatars.set(id, { doc: avatarDoc, assets: nextAssets });
    if (!this.activeAvatarId) this.activeAvatarId = id;
    this._syncCardIndex();
    return avatarDoc;
  }

  /**
   * Removes an Avatar Slot from this Memory Card.
   * @param {string} avatarId
   * @returns {boolean}
   */
  removeAvatar(avatarId) {
    const removed = this.avatars.delete(avatarId);
    if (removed && this.activeAvatarId === avatarId) {
      this.activeAvatarId = this.avatars.keys().next().value || null;
      this.activeProjection = null;
    }
    this._syncCardIndex();
    return removed;
  }

  /**
   * Stores a game save slot directly on the Memory Card (works for BYOC and non-BYOC games).
   * @param {string} universeId
   * @param {string} gameId
   * @param {string|number} slotId
   * @param {Record<string, any>} saveData
   */
  putSave(universeId, gameId, slotId, saveData) {
    const key = this._saveKey(universeId, gameId, slotId);
    this.saves.set(key, saveData);
    this._syncCardIndex();
  }

  /**
   * Retrieves a game save slot from the Memory Card.
   * @param {string} universeId
   * @param {string} gameId
   * @param {string|number} slotId
   * @returns {Record<string, any>|null}
   */
  getSave(universeId, gameId, slotId) {
    const key = this._saveKey(universeId, gameId, slotId);
    return this.saves.get(key) || null;
  }

  /**
   * Lists all save slots for a game on this Memory Card.
   * @param {string} gameId
   * @param {string} [universeId]
   * @returns {Array<Record<string, any>>}
   */
  listSaves(gameId = null, universeId = null) {
    return Array.from(this.saves.values()).filter(s => {
      if (gameId && s.gameId !== gameId) return false;
      if (universeId && (s.universeId || 'standalone') !== universeId) return false;
      return true;
    });
  }

  /**
   * Deletes a game save slot from this Memory Card.
   * @param {string} universeId
   * @param {string} gameId
   * @param {string|number} slotId
   * @returns {boolean}
   */
  deleteSave(universeId, gameId, slotId) {
    const key = this._saveKey(universeId, gameId, slotId);
    const removed = this.saves.delete(key);
    if (removed) this._syncCardIndex();
    return removed;
  }

  /**
   * Stores unlocked trophies for a game on this Memory Card.
   * @param {string} gameId
   * @param {Record<string, string>} unlockedMap
   */
  putTrophies(gameId, unlockedMap) {
    if (!gameId) return;
    this.trophies.set(String(gameId), { ...(unlockedMap || {}) });
    this._syncCardIndex();
  }

  /**
   * Retrieves unlocked trophies for a game from this Memory Card.
   * @param {string} gameId
   * @returns {Record<string, string>}
   */
  getTrophies(gameId) {
    return this.trophies.get(String(gameId)) || {};
  }

  /**
   * Stores a deterministic input replay on this Memory Card.
   * @param {string} gameId
   * @param {string} replayId
   * @param {Record<string, any>} replayDoc
   */
  putReplay(gameId, replayId, replayDoc) {
    const g = String(gameId || 'default').replace(/[^a-zA-Z0-9._-]/g, '_');
    const r = String(replayId || 'replay').replace(/[^a-zA-Z0-9._-]/g, '_');
    this.replays.set(`${g}/${r}`, replayDoc);
    this._syncCardIndex();
  }

  /**
   * Lists replays stored on this Memory Card (optionally filtered by gameId).
   * @param {string|null} [gameId]
   * @returns {Array<Record<string, any>>}
   */
  listReplays(gameId = null) {
    return Array.from(this.replays.values()).filter(r => (!gameId ? true : r.gameId === gameId));
  }

  /**
   * Retrieves a replay by gameId and replayId.
   * @param {string} gameId
   * @param {string} replayId
   * @returns {Record<string, any>|null}
   */
  getReplay(gameId, replayId) {
    const g = String(gameId || 'default').replace(/[^a-zA-Z0-9._-]/g, '_');
    const r = String(replayId || 'replay').replace(/[^a-zA-Z0-9._-]/g, '_');
    return this.replays.get(`${g}/${r}`) || null;
  }

  /**
   * Loads and validates a `.pxa` archive from binary bytes.
   * Supports both full v2 Memory Cards (`card.json` + `avatars/` + `saves/` + `trophies/`)
   * and single-avatar `.pxa` bundles (root `avatar.json`, mounted into an Avatar Slot).
   * Rejects unsafe paths (`..`, absolute, URI schemes) and invalid schemas.
   * @param {Uint8Array|ArrayBuffer} bytes
   * @returns {Promise<{ cardDoc: Record<string, any>, avatarDoc: Record<string, any>|null, validation: any, assetCount: number, saveCount: number }>}
   */
  async loadFromBytes(bytes) {
    const zip = await JSZip.loadAsync(bytes);
    const allPaths = [];

    for (const [name, entry] of Object.entries(zip.files)) {
      if (entry.dir) continue;
      const clean = name.replace(/^\/+/, '');
      if (!isSafeAvatarAssetPath(clean)) {
        throw new Error(`Unsafe path inside .pxa archive: "${name}"`);
      }
      allPaths.push(clean);
    }

    const cardEntry = zip.file('card.json');
    if (cardEntry) {
      const cardDoc = JSON.parse(await cardEntry.async('string'));
      const cardValidation = validateMemoryCardDoc(cardDoc);
      if (!cardValidation.valid) {
        const firstErr = cardValidation.issues.find(i => i.severity === 'error');
        const err = new Error(firstErr?.message || 'Invalid .pxa memory card manifest');
        err.issues = cardValidation.issues;
        throw err;
      }

      const nextAvatars = new Map();
      const nextSaves = new Map();
      const nextTrophies = new Map();
      let totalAssets = 0;

      // Load all avatar slots under avatars/<avatarId>/avatar.json
      const avatarJsonPaths = allPaths
        .filter(p => /^avatars\/[^/]+\/avatar\.json$/.test(p))
        .sort();
      for (const avPath of avatarJsonPaths) {
        const slotPrefix = avPath.slice(0, avPath.length - 'avatar.json'.length);
        const avDoc = JSON.parse(await zip.file(avPath).async('string'));
        const relFiles = allPaths
          .filter(p => p.startsWith(slotPrefix))
          .map(p => p.slice(slotPrefix.length));
        const avValidation = validateAvatarBundle(avDoc, { archiveFiles: relFiles });
        if (!avValidation.valid) {
          const firstErr = avValidation.issues.find(i => i.severity === 'error');
          const err = new Error(firstErr?.message || `Invalid avatar slot "${avPath}"`);
          err.issues = avValidation.issues;
          throw err;
        }
        const avAssets = new Map();
        for (const rel of relFiles) {
          if (rel === 'avatar.json') continue;
          avAssets.set(rel, await zip.file(`${slotPrefix}${rel}`).async('uint8array'));
          totalAssets += 1;
        }
        nextAvatars.set(avDoc.id, { doc: avDoc, assets: avAssets });
      }

      // Load all game saves under saves/<universeId>/<gameId>/<slotId>.json
      const savePaths = allPaths
        .filter(p => /^saves\/[^/]+\/[^/]+\/[^/]+\.json$/.test(p))
        .sort();
      for (const sp of savePaths) {
        const saveData = JSON.parse(await zip.file(sp).async('string'));
        const parts = sp.slice('saves/'.length, -'.json'.length).split('/');
        const key = this._saveKey(
          saveData.universeId || parts[0],
          saveData.gameId || parts[1],
          saveData.slotId ?? parts[2]
        );
        nextSaves.set(key, saveData);
      }

      // Load all trophies under trophies/<gameId>.json
      const trophyPaths = allPaths.filter(p => /^trophies\/[^/]+\.json$/.test(p)).sort();
      for (const tp of trophyPaths) {
        const gameId = tp.slice('trophies/'.length, -'.json'.length);
        const parsed = JSON.parse(await zip.file(tp).async('string'));
        if (parsed && typeof parsed === 'object') {
          nextTrophies.set(gameId, parsed.unlocked || parsed);
        }
      }

      const nextReplays = new Map();
      const replayPaths = allPaths.filter(p => /^replays\/[^/]+\/[^/]+\.json$/.test(p)).sort();
      for (const rp of replayPaths) {
        const key = rp.slice('replays/'.length, -'.json'.length);
        const parsed = JSON.parse(await zip.file(rp).async('string'));
        if (parsed && typeof parsed === 'object') nextReplays.set(key, parsed);
      }

      this.cardDoc = cardDoc;
      this.avatars = nextAvatars;
      this.saves = nextSaves;
      this.trophies = nextTrophies;
      this.replays = nextReplays;
      this.activeAvatarId =
        cardDoc.activeAvatarId && nextAvatars.has(cardDoc.activeAvatarId)
          ? cardDoc.activeAvatarId
          : nextAvatars.keys().next().value || null;
      this.activeProjection = null;
      this._syncCardIndex();

      return {
        cardDoc: this.cardDoc,
        avatarDoc: this.avatarDoc,
        validation: cardValidation,
        assetCount: totalAssets,
        saveCount: nextSaves.size,
      };
    }

    // Single-avatar .pxa bundle (root avatar.json) — mount into an Avatar Slot on the Memory Card
    const avatarEntry = zip.file('avatar.json');
    if (!avatarEntry) {
      throw new Error('Invalid .pxa archive: missing card.json or avatar.json');
    }
    const loadedAssets = new Map();
    for (const clean of allPaths) {
      if (clean !== 'avatar.json') {
        loadedAssets.set(clean, await zip.file(clean).async('uint8array'));
      }
    }
    const avatarDoc = JSON.parse(await avatarEntry.async('string'));
    const validation = validateAvatarBundle(avatarDoc, { archiveFiles: allPaths });
    if (!validation.valid) {
      const firstErr = validation.issues.find(i => i.severity === 'error');
      const err = new Error(firstErr?.message || 'Invalid .pxa avatar bundle');
      err.issues = validation.issues;
      throw err;
    }

    this.avatars.set(avatarDoc.id, { doc: avatarDoc, assets: loadedAssets });
    this.activeAvatarId = avatarDoc.id;
    this.activeProjection = null;
    this._syncCardIndex();

    return {
      cardDoc: this.cardDoc,
      avatarDoc,
      validation,
      assetCount: loadedAssets.size,
      saveCount: this.saves.size,
    };
  }

  /**
   * Checks compatibility and projects the active Avatar Slot for a target game manifest.
   * @param {object} gameManifest
   * @param {{ universeId?: string, worldId?: string }} [context]
   * @returns {{ compatible: boolean, mode: string, reasons: string[] }|{ character: any }}
   */
  projectForGame(gameManifest, context = {}) {
    const doc = this.avatarDoc;
    if (!doc) {
      return { compatible: false, mode: 'rejected', reasons: ['No .pxa avatar loaded'] };
    }
    const compat = checkByocCompatibility(doc, gameManifest);
    if (!compat.compatible) {
      this.activeProjection = null;
      return compat;
    }
    const projected = projectAvatarForWorld(doc, gameManifest, context);
    this.activeProjection = projected;
    return { ...compat, character: projected };
  }

  /**
   * Commits a game's save state back into the active Avatar Slot, harvesting
   * any newly earned `shareable: true` wardrobe pieces, items, skills, and local
   * asset bytes (`earnedAssets`: Map<relativePath, Uint8Array>).
   * @param {object} gameManifest
   * @param {object} worldSaveState
   * @param {{ universeId?: string, worldId?: string, timestamp?: string, earnedAssets?: Record<string, Uint8Array>|Map<string, Uint8Array> }} [context]
   * @returns {Record<string, any>}
   */
  commitSave(gameManifest, worldSaveState, context = {}) {
    const doc = this.avatarDoc;
    if (!doc) {
      throw new Error('Cannot commit save: no .pxa avatar loaded');
    }
    const updatedDoc = commitWorldSaveToAvatar(doc, gameManifest, worldSaveState, context);
    const slot = this.avatars.get(this.activeAvatarId);
    slot.doc = updatedDoc;
    const earnedAssets = context.earnedAssets;
    if (earnedAssets) {
      const entries =
        earnedAssets instanceof Map ? earnedAssets.entries() : Object.entries(earnedAssets);
      for (const [relPath, data] of entries) {
        if (!isSafeAvatarAssetPath(relPath)) continue;
        slot.assets.set(relPath, data instanceof Uint8Array ? data : new Uint8Array(data || 0));
      }
    }
    this._syncCardIndex();
    return updatedDoc;
  }

  /**
   * Exports the mounted `.pxa` Memory Card (manifest, all Avatar Slots + assets,
   * all game save slots, and trophy unlocks) as a deterministic ZIP `Uint8Array`.
   * @returns {Promise<Uint8Array>}
   */
  async exportToBytes() {
    this._syncCardIndex({ touch: false });
    const zip = new JSZip();

    zip.file('card.json', JSON.stringify(this.cardDoc, null, 2) + '\n', {
      date: DETERMINISTIC_DATE,
    });

    // Write every Avatar Slot under avatars/<id>/
    for (const avatarId of Array.from(this.avatars.keys()).sort()) {
      const { doc, assets } = this.avatars.get(avatarId);
      const prefix = `avatars/${avatarId}/`;
      zip.file(`${prefix}avatar.json`, JSON.stringify(doc, null, 2) + '\n', {
        date: DETERMINISTIC_DATE,
      });
      for (const relPath of Array.from(assets.keys()).sort()) {
        zip.file(`${prefix}${relPath}`, assets.get(relPath), { date: DETERMINISTIC_DATE });
      }
    }

    // Write every game save slot under saves/<universeId>/<gameId>/<slotId>.json
    for (const key of Array.from(this.saves.keys()).sort()) {
      const saveData = this.saves.get(key);
      zip.file(`saves/${key}.json`, JSON.stringify(saveData, null, 2) + '\n', {
        date: DETERMINISTIC_DATE,
      });
    }

    // Write every game's trophy unlocks under trophies/<gameId>.json
    for (const gameId of Array.from(this.trophies.keys()).sort()) {
      const unlocked = this.trophies.get(gameId);
      zip.file(`trophies/${gameId}.json`, JSON.stringify({ gameId, unlocked }, null, 2) + '\n', {
        date: DETERMINISTIC_DATE,
      });
    }

    // Write every replay under replays/<gameId>/<replayId>.json
    for (const key of Array.from(this.replays.keys()).sort()) {
      const replayDoc = this.replays.get(key);
      zip.file(`replays/${key}.json`, JSON.stringify(replayDoc, null, 2) + '\n', {
        date: DETERMINISTIC_DATE,
      });
    }

    for (const entry of Object.values(zip.files)) {
      entry.date = DETERMINISTIC_DATE;
    }

    return zip.generateAsync({
      type: 'uint8array',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
  }

  /**
   * Persists the mounted `.pxa` Memory Card (manifest, avatar slots, binary assets,
   * saves, and trophies) into the Dexie `PixoVault` IndexedDB database so state
   * survives browser reloads without requiring manual file export.
   * @param {object} [database] - `Database` (PixoVault) instance; defaults to `engine.database`.
   * @returns {Promise<boolean>}
   */
  async persistToVault(database = null) {
    const db = database?.db || this.engine?.database?.db || null;
    if (!db?.cards) return false;
    this._syncCardIndex({ touch: false });
    const cardId = this.cardDoc.cardId || 'default-card';
    const bytes = await this.exportToBytes();
    await db.cards.put({
      id: cardId,
      name: this.cardDoc.name || 'PixoSpritz Memory Card',
      activeAvatarId: this.activeAvatarId,
      updatedAt: this.cardDoc.updatedAt || new Date().toISOString(),
      cardDoc: this.cardDoc,
      bytes,
    });
    if (db.avatars) {
      for (const [id, slot] of this.avatars.entries()) {
        await db.avatars.put({
          id,
          cardId,
          name: slot.doc?.name || id,
          updatedAt: slot.doc?.updatedAt || this.cardDoc.updatedAt,
          doc: slot.doc,
        });
      }
    }
    return true;
  }

  /**
   * Hydrates the `.pxa` Memory Card from the Dexie `PixoVault` IndexedDB database.
   * @param {object} [database] - `Database` (PixoVault) instance; defaults to `engine.database`.
   * @param {string} [cardId='default-card']
   * @returns {Promise<boolean>} True if a stored card was found and mounted.
   */
  async hydrateFromVault(database = null, cardId = 'default-card') {
    const db = database?.db || this.engine?.database?.db || null;
    if (!db?.cards) return false;
    const record = await db.cards.get(cardId);
    if (!record?.bytes) return false;
    const bytes =
      record.bytes instanceof Uint8Array ? record.bytes : new Uint8Array(record.bytes);
    if (bytes.length === 0) return false;
    await this.loadFromBytes(bytes);
    return true;
  }
}
