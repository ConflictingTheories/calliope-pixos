/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import SaveSlot from './SaveSlot';
import SaveMigration from './SaveMigration';
import { Vector } from '@Engine/utils/math/vector.js';
import { openWorldZone } from '../scene/worldZoneStack.js';
import { debugError, debugWarn } from '../../utils/debugLogger.js';
import * as cloudSaga from './saveCloudAndSaga.js';

/**
 * SaveManager handles persisting and loading game state.
 * Supports LocalStorage for metadata and IndexedDB for save data.
 */
export default class SaveManager {
  /**
   * @param {GLEngine} engine - Reference to the engine.
   */
  constructor(engine) {
    this.engine = engine;
    this.slots = [];
    this.metadataKey = 'pixos_save_metadata';
    this.saveEnabled = true;
    this.maxSlots = 10;
    this.quicksaveEnabled = true;
    this.includeFlags = true;
    this.includeInventory = true;
    this.autoSaveEnabled = false;
    this.autoSaveInterval = null;
    this.autoSaveSlotId = 0; // Slot 0 reserved for auto-save
    /** @type {Promise<any>} Serializes concurrent save/delete writes to prevent IndexedDB races */
    this._writeQueue = Promise.resolve();
    this.loadMetadata();
  }

  /**
   * Runs a write operation sequentially on the save mutex queue.
   * @template T
   * @param {() => Promise<T>} fn
   * @returns {Promise<T>}
   */
  _enqueueWrite(fn) {
    const next = this._writeQueue.then(fn, fn);
    this._writeQueue = next.catch(() => {});
    return next;
  }

  /**
   * Applies `manifest.saveConfig` settings at cartridge boot.
   * @param {object} [saveConfig]
   */
  configureFromManifest(saveConfig) {
    // Reload metadata now that manifest.id is available (constructor ran before manifest load)
    this.loadMetadata();
    if (!saveConfig || typeof saveConfig !== 'object') return;
    if (typeof saveConfig.enabled === 'boolean') this.saveEnabled = saveConfig.enabled;
    const slots = saveConfig.slots ?? saveConfig.maxSlots;
    if (typeof slots === 'number' && slots > 0) this.maxSlots = Math.floor(slots);
    if (typeof saveConfig.quicksave === 'boolean') this.quicksaveEnabled = saveConfig.quicksave;
    if (typeof saveConfig.includeFlags === 'boolean') this.includeFlags = saveConfig.includeFlags;
    if (typeof saveConfig.includeInventory === 'boolean') {
      this.includeInventory = saveConfig.includeInventory;
    }
    if (typeof saveConfig.autosave === 'boolean') {
      if (saveConfig.autosave) {
        const intervalSec =
          typeof saveConfig.autosaveInterval === 'number' && saveConfig.autosaveInterval > 0
            ? saveConfig.autosaveInterval
            : 300;
        this.enableAutoSave?.(intervalSec * 1000);
      } else {
        this.disableAutoSave?.();
      }
    }
  }

  /**
   * Gets game ID (stable per-cartridge slug even when manifest omits `id`).
   * @returns {string}
   */
  _getGameId() {
    const manifest = this.engine?.spritz?.manifest;
    if (manifest?.id) return String(manifest.id);
    if (manifest?.title) {
      const slug = String(manifest.title)
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '');
      if (slug) return slug;
    }
    return 'default';
  }

  /**
   * Resolves the active player/avatar sprite across standard and custom-named demos.
   * @param {object|null} world
   * @param {string|null} [preferredId=null]
   * @returns {object|null}
   */
  _resolveAvatar(world, preferredId = null) {
    if (!world) return null;
    const zone = world.currentZone || null;
    if (preferredId) {
      const byId = zone?.getSpriteById?.(preferredId) || world.spriteDict?.[preferredId];
      if (byId) return byId;
    }
    if (world.avatarManager?.avatar) return world.avatarManager.avatar;
    if (zone?.avatar) return zone.avatar;
    if (world.avatar) return world.avatar;
    const spriteList = Array.isArray(zone?.spriteList) ? zone.spriteList : [];
    const bound = spriteList.find(s => s && (s.id === 'avatar' || s.bindCamera));
    if (bound) return bound;
    return spriteList[0] || null;
  }

  /**
   * Gets universe ID.
   * @returns {string}
   */
  _getUniverseId() {
    return this.engine?.spritz?.manifest?.universe?.id || 'standalone';
  }

  /**
   * Gets metadata storage key.
   * @returns {string}
   */
  _getMetadataStorageKey() {
    return `${this.metadataKey}:${this._getGameId()}`;
  }

  /**
   * Loads save slot metadata from LocalStorage (scoped by active gameId).
   */
  loadMetadata() {
    if (typeof localStorage === 'undefined') {
      this.slots = [];
      return;
    }
    try {
      const gameId = this._getGameId();
      const scoped = localStorage.getItem(this._getMetadataStorageKey());
      const raw = scoped ?? localStorage.getItem(this.metadataKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const filtered = scoped ? parsed : parsed.filter(s => !s?.gameId || s.gameId === gameId);
          this.slots = filtered.map(s => new SaveSlot(String(s.id), s));
          return;
        }
      }
      this.slots = [];
    } catch (e) {
      debugError('SaveManager', 'Failed to load save metadata:', e);
      this.slots = [];
    }
  }

  /**
   * Rebuilds slot metadata from IndexedDB if localStorage was cleared or desynchronized.
   * @returns {Promise<SaveSlot[]>}
   */
  async reconcileMetadataFromDb() {
    const db = this.engine?.database || this.engine?.db;
    if (!db?.db?.saves) return this.slots;
    try {
      const gameId = this._getGameId();
      const rows = await db.db.saves.where('gameId').equals(gameId).toArray();
      if (!rows.length) return this.slots;
      const bySlot = new Map(this.slots.map(s => [String(s.id), s]));
      let added = false;
      for (const row of rows) {
        const key = String(row.slotId);
        if (!bySlot.has(key) && row.data) {
          const d = row.data;
          bySlot.set(
            key,
            new SaveSlot(key, {
              name: d.slotName || `Slot ${key}`,
              timestamp: row.timestamp || Date.parse(d.timestamp) || Date.now(),
              zone: d.player?.zone || 'unknown',
              gameId: d.gameId || gameId,
              version: d.version,
              namespace: d.namespace,
              branch: d.branch,
              parentId: d.parentId,
              label: d.label,
            })
          );
          added = true;
        }
      }
      if (added) {
        this.slots = Array.from(bySlot.values());
        this.saveMetadata();
      }
    } catch {
      // Keep existing slots if IndexedDB query is unavailable
    }
    return this.slots;
  }

  /**
   * Returns true when a storage exception represents a browser quota limit.
   * @param {unknown} err
   * @returns {boolean}
   */
  _isQuotaExceededError(err) {
    if (!err || typeof err !== 'object') return false;
    const e = /** @type {{ name?: string, code?: number }} */ (err);
    return (
      e.name === 'QuotaExceededError' ||
      e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      e.code === 22 ||
      e.code === 1014
    );
  }

  /**
   * Saves slot metadata to LocalStorage (strips oversized full-res screenshots to protect quota,
   * and falls back to thumbnail-free compact metadata on QuotaExceededError).
   */
  saveMetadata() {
    if (typeof localStorage === 'undefined') return;
    const key = this._getMetadataStorageKey();
    const serialized = this.slots.map(s => {
      const item = s.serialize();
      if (typeof item.thumbnail === 'string' && item.thumbnail.length > 32768) {
        item.thumbnail = null;
      }
      return item;
    });
    try {
      localStorage.setItem(key, JSON.stringify(serialized));
    } catch (e) {
      if (this._isQuotaExceededError(e)) {
        // Retry without thumbnails so save slot indices remain intact on tight mobile/Safari quotas
        const compact = serialized.map(item => ({ ...item, thumbnail: null }));
        try {
          localStorage.setItem(key, JSON.stringify(compact));
          this.engine?._callbackManager?.emit?.('save:quota-warning', {
            gameId: this._getGameId(),
            recovered: true,
            reason: 'Thumbnails omitted to fit localStorage quota',
          });
          return;
        } catch (retryErr) {
          this.engine?._callbackManager?.emit?.('save:quota-warning', {
            gameId: this._getGameId(),
            recovered: false,
            reason: retryErr?.message || 'localStorage quota exceeded',
          });
          debugError(
            'SaveManager',
            'Failed to save compact save metadata after quota error:',
            retryErr
          );
          return;
        }
      }
      debugError('SaveManager', 'Failed to save save metadata:', e);
    }
  }

  /**
   * Returns a list of all save slots.
   * @returns {SaveSlot[]}
   */
  getSlots() {
    return this.slots;
  }

  /**
   * Captures a compact thumbnail screenshot of the current game state.
   * When the engine loop is actively running, captures immediately after the next
   * `endScene()` pass so WebGL2 does not incur a synchronous double full-scene render.
   * @returns {Promise<string|null>} - Base64-encoded thumbnail or null.
   */
  async captureScreenshot() {
    try {
      const canvas = this.engine.canvas;
      if (!canvas) return null;

      const encodeCanvas = sourceCanvas => {
        // Downscale to a compact thumbnail (240x135) so it stays well under the 32 KB
        // localStorage metadata budget instead of being generated at full-res and discarded.
        if (typeof document !== 'undefined' && sourceCanvas.width > 240) {
          const thumbW = 240;
          const thumbH = Math.max(
            1,
            Math.round((sourceCanvas.height / Math.max(1, sourceCanvas.width)) * thumbW)
          );
          const off = document.createElement('canvas');
          off.width = thumbW;
          off.height = thumbH;
          const ctx = off.getContext?.('2d');
          if (ctx) {
            ctx.drawImage(sourceCanvas, 0, 0, thumbW, thumbH);
            const jpeg = off.toDataURL('image/jpeg', 0.72);
            if (jpeg && jpeg.startsWith('data:image/')) return jpeg;
          }
        }
        return sourceCanvas.toDataURL('image/png');
      };

      // Prefer zero-hitch post-frame capture on the live render loop (includes post-FX).
      if (typeof this.engine.requestFrameCapture === 'function') {
        const liveShot = await this.engine.requestFrameCapture(encodeCanvas, 120);
        if (liveShot) return liveShot;
      }

      // Fallback when paused/stopped/headless: render once synchronously if needed.
      if (
        this.engine.gl &&
        this.engine.spritz?.loaded &&
        typeof this.engine.spritz?.render === 'function'
      ) {
        try {
          this.engine.renderManager?.clearScreen?.();
          this.engine.spritz.render(this.engine, performance.now());
        } catch {
          // Fall back to direct readback if synchronous draw is unavailable
        }
      }

      return encodeCanvas(canvas);
    } catch (e) {
      debugWarn('SaveManager', 'Failed to capture screenshot:', e);
      return null;
    }
  }

  /**
   * Generates a SHA-256 checksum for save data integrity.
   * @param {Object} data - Save data to checksum.
   * @returns {Promise<string>} - Checksum in format "sha256:hex".
   */
  async generateChecksum(data) {
    try {
      const encoder = new TextEncoder();
      const dataStr = JSON.stringify(data);
      const dataBuffer = encoder.encode(dataStr);
      const hashBuffer = await crypto.subtle.digest('SHA-256', dataBuffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
      return `sha256:${hashHex}`;
    } catch (e) {
      debugWarn('SaveManager', 'Failed to generate checksum:', e);
      return null;
    }
  }

  /**
   * Saves the current game state to a slot.
   * @param {number} slotId - The ID of the slot to save to.
   * @param {string} name - A name for the save.
   * @param {{ namespace?: any, branch?: any, parentId?: string, label?: string, captureScreenshot?: any }} options - Additional save options.
   * @param {boolean} options.captureScreenshot - Whether to capture a screenshot.
   * @returns {Promise<boolean>}
   */
  async saveGame(slotId, name = null, options = {}) {
    return this._enqueueWrite(() => this._saveGameImpl(slotId, name, options));
  }

  async _saveGameImpl(slotId, name = null, options = {}) {
    if (this.saveEnabled === false) {
      return false;
    }
    // Branching options: namespace scopes the save (e.g. "universe:main"),
    // parentId links to the save this branched from, branch names the timeline.
    const spritz = this.engine.spritz;
    const world = spritz ? spritz.world : null;
    const avatar = this._resolveAvatar(world);
    const manifest = spritz?.manifest || {};

    if (!world) {
      debugError('SaveManager', 'Cannot save: world not initialized');
      return false;
    }

    // Collect active character sheet, full party, and StateRegistry snapshot
    const memoryCard = this.engine.avatarBundleManager || null;
    const activeByocDoc = memoryCard?.avatarDoc || null;
    const activeProjection = memoryCard?.activeProjection || null;
    const charMgr = world.characters || null;
    let activeCharacterSnapshot = null;
    if (charMgr) {
      const targetCharId =
        activeByocDoc?.id ||
        avatar?.characterId ||
        avatar?.id ||
        Array.from(charMgr.characters?.keys?.() || [])[0];
      const sheet = targetCharId ? charMgr.getCharacter?.(targetCharId) : null;
      if (sheet && typeof sheet.serialize === 'function') {
        activeCharacterSnapshot = sheet.serialize();
      }
    }

    // Capture full party state (CharacterManager + UnitDatabase) when present
    const unitDb = this.engine.unitDatabase || null;
    const hasUnitParty = Boolean(unitDb?.party?.length);
    const hasWorldChars = Boolean(charMgr?.characters?.size);
    const partySnapshot =
      hasUnitParty || hasWorldChars
        ? {
            ...(hasWorldChars && typeof charMgr.serialize === 'function'
              ? { characters: charMgr.serialize() }
              : {}),
            ...(hasUnitParty && typeof unitDb.serialize === 'function'
              ? { unitDatabase: unitDb.serialize() }
              : {}),
          }
        : null;

    // Deduplicated canonical flags (filtered by StateRegistry persistInSave / scope)
    const rawRegistrySnap = this.engine.stateRegistry?.serializeForSave?.() || null;
    const canonicalFlags =
      this.includeFlags === false
        ? {}
        : rawRegistrySnap?.flags
          ? { ...rawRegistrySnap.flags }
          : this.engine.store?.all
            ? { ...this.engine.store.all() }
            : {};
    const stateRegistrySnapshot = rawRegistrySnap
      ? {
          objects: rawRegistrySnap.objects || {},
          bindingCount: rawRegistrySnap.bindingCount || 0,
        }
      : null;

    const universeId = manifest.universe?.id || 'standalone';

    // Build canonical .pxa Memory Card save slot
    const avatarPos = avatar?.pos;
    const posArr = Array.isArray(avatarPos)
      ? [avatarPos[0] ?? 0, avatarPos[1] ?? 0, avatarPos[2] ?? 0]
      : [avatarPos?.x ?? 0, avatarPos?.y ?? 0, avatarPos?.z ?? 0];
    const saveData = {
      version: SaveMigration.CURRENT_VERSION,
      format: SaveMigration.FORMAT,
      universeId,
      gameId: this._getGameId(),
      gameVersion: manifest.version || '1.0.0',
      timestamp: new Date().toISOString(),
      playTime: Math.max(0, Math.round(Number(this.engine.simTime) || 0)),
      slotId: String(slotId),
      slotName: name || `Slot ${slotId}`,
      namespace: options.namespace || activeProjection?.saveNamespace || 'default',
      branch: options.branch || 'main',
      parentId:
        options.parentId !== undefined && options.parentId !== null
          ? String(options.parentId)
          : null,
      label: options.label || null,
      avatarId: activeByocDoc?.id || activeCharacterSnapshot?.id || null,
      player: {
        zone: world.currentZoneId || 'unknown',
        position: posArr,
        facing: avatar?.facing ?? 0,
        sprite: avatar?.id ? String(avatar.id) : null,
        state: avatar?.state || 'idle',
      },
      character: activeCharacterSnapshot,
      party: partySnapshot,
      flags: canonicalFlags,
      stateRegistry: stateRegistrySnapshot,
      zones: this.collectZoneStates(world),
    };

    // Automatically sync world progress + shareable items/skills back into the active BYOC Avatar Slot
    if (activeByocDoc && typeof memoryCard?.commitSave === 'function') {
      try {
        const inv = Array.isArray(activeCharacterSnapshot?.inventory)
          ? activeCharacterSnapshot.inventory
          : [];
        const sk = Array.isArray(activeCharacterSnapshot?.skills)
          ? activeCharacterSnapshot.skills
          : [];
        memoryCard.commitSave(
          manifest,
          {
            level: activeCharacterSnapshot?.level ?? activeProjection?.level ?? 1,
            exp: activeCharacterSnapshot?.exp ?? activeProjection?.exp ?? 0,
            stats: activeCharacterSnapshot?.stats || {},
            equipment: activeCharacterSnapshot?.equipment || {},
            inventory: inv,
            skills: sk,
            earnedItems: inv.filter(i => i && typeof i === 'object' && i.shareable === true),
            earnedSkills: sk.filter(s => s && typeof s === 'object' && s.shareable === true),
            flags: saveData.flags,
            checkpoint: {
              slotId: saveData.slotId,
              zone: saveData.player.zone,
              position: saveData.player.position,
            },
          },
          { timestamp: saveData.timestamp }
        );
      } catch (byocErr) {
        debugWarn('SaveManager', 'Failed to sync save to active BYOC avatar:', byocErr);
      }
    }

    // Capture screenshot if requested
    if (options.captureScreenshot !== false) {
      saveData.screenshot = await this.captureScreenshot();
    }

    // Generate checksum
    const checksum = await this.generateChecksum(saveData);
    if (checksum) {
      saveData.checksum = checksum;
    }

    const slotKey = String(slotId);

    // Store save slot directly onto the mounted .pxa Memory Card
    if (typeof memoryCard?.putSave === 'function') {
      memoryCard.putSave(universeId, saveData.gameId, slotKey, saveData);
    }

    try {
      const db = this.engine.database || this.engine.db;
      const desktopBridge = typeof window !== 'undefined' ? window.pixosDesktop : null;
      if (!db?.db && !desktopBridge?.writeSave && typeof memoryCard?.putSave !== 'function') {
        debugError('SaveManager', 'Database not initialized');
        return false;
      }

      if (desktopBridge?.writeSave) {
        await desktopBridge.writeSave(`${saveData.gameId}__${slotKey}`, saveData);
      }

      // 1. Replace previous entries for this [gameId, slotId] in IndexedDB PixoVault
      if (db?.db?.saves) {
        const existing = await db.db.saves.where('slotId').anyOf(slotId, slotKey).toArray();
        const matchingIds = existing
          .filter(row => (row.gameId || 'default') === saveData.gameId)
          .map(row => row.id)
          .filter(id => id !== undefined);
        if (matchingIds.length > 0 && typeof db.db.saves.bulkDelete === 'function') {
          await db.db.saves.bulkDelete(matchingIds);
        } else if (matchingIds.length > 0) {
          for (const rowId of matchingIds) {
            await db.db.saves.delete(rowId);
          }
        }
        await db.dbAdd('saves', {
          cardId: memoryCard?.cardDoc?.cardId || 'default-card',
          slotId: slotKey,
          gameId: saveData.gameId,
          timestamp: Date.now(),
          data: saveData,
        });
      }

      // 2. Update metadata
      let slot = this.slots.find(s => String(s.id) === slotKey && s.gameId === saveData.gameId);
      if (!slot) {
        slot = new SaveSlot(slotKey);
        this.slots.push(slot);
      }
      slot.name = name || slot.name || `Slot ${slotKey}`;
      slot.timestamp = Date.now();
      slot.zone = saveData.player.zone;
      slot.gameId = saveData.gameId;
      slot.version = saveData.version;
      slot.namespace = saveData.namespace;
      slot.branch = saveData.branch;
      slot.parentId = saveData.parentId;
      slot.label = saveData.label;
      if (saveData.screenshot) {
        slot.thumbnail = saveData.screenshot;
      }

      this.saveMetadata();
      this.engine?._callbackManager?.emit?.('save:completed', {
        slotId: slotKey,
        gameId: saveData.gameId,
        name: saveData.slotName,
      });
      return true;
    } catch (e) {
      debugError('SaveManager', 'Failed to save game:', e);
      return false;
    }
  }

  /**
   * Collects per-zone state for saving.
   * @param {World} world - World instance.
   * @returns {Record<string, any>} - Zone states.
   */
  collectZoneStates(world) {
    const zones = {};

    // Collect state from all loaded zones (World uses zoneDict)
    const zoneDict = world.zoneDict || {};
    for (const [zoneId, zone] of Object.entries(zoneDict)) {
      if (zone && typeof zone === 'object') {
        zones[zoneId] = {
          visited: true,
          cleared: zone.cleared || false,
          entities: zone.entityStates || {},
          triggers: zone.triggeredEvents || [],
        };
      }
    }

    return zones;
  }

  /**
   * Loads game state from a slot.
   * @param {number} slotId - The ID of the slot to load from.
   * @returns {Promise<boolean>}
   * @param {{ allowCorrupted?: boolean }} [options] - Options.
   */
  async loadGame(slotId, options = {}) {
    try {
      const gameId = this._getGameId();
      const universeId = this._getUniverseId();
      const slotKey = String(slotId);
      const db = this.engine.database || this.engine.db;
      const memoryCard = this.engine.avatarBundleManager || null;
      const desktopBridge = typeof window !== 'undefined' ? window.pixosDesktop : null;
      if (!db?.db && !desktopBridge?.readSave && typeof memoryCard?.getSave !== 'function') {
        debugError('SaveManager', 'Database not initialized');
        return false;
      }

      // 1. Check mounted .pxa Memory Card, then desktop bridge, then IndexedDB PixoVault
      let saveData = null;
      if (typeof memoryCard?.getSave === 'function') {
        saveData = memoryCard.getSave(universeId, gameId, slotKey);
      }
      if (!saveData && desktopBridge?.readSave) {
        const res = await desktopBridge.readSave(`${gameId}__${slotKey}`);
        if (res?.ok && res.data) {
          saveData = res.data;
        }
      }
      if (!saveData && db?.db?.saves) {
        const allEntries = await db.db.saves
          .where('slotId')
          .anyOf(slotId, slotKey)
          .sortBy('timestamp');
        const scopedEntries = allEntries.filter(e => (e.gameId || 'default') === gameId);
        if (scopedEntries.length > 0) {
          saveData = scopedEntries[scopedEntries.length - 1].data;
        }
      }

      if (!saveData) {
        debugWarn('SaveManager', `No save found for slot ${slotId}`);
        return false;
      }

      // 2. Verify checksum BEFORE normalizing
      if (saveData.checksum) {
        const storedChecksum = saveData.checksum;
        const dataWithoutChecksum = { ...saveData };
        delete dataWithoutChecksum.checksum;
        const currentChecksum = await this.generateChecksum(dataWithoutChecksum);
        if (currentChecksum && currentChecksum !== storedChecksum) {
          debugWarn(
            'SaveManager',
            'Save data checksum mismatch - refusing corrupted save unless allowCorrupted is set'
          );
          this.engine?._callbackManager?.emit?.('save:corrupted', {
            slotId,
            gameId,
            expected: storedChecksum,
            actual: currentChecksum,
          });
          if (!options.allowCorrupted) {
            return false;
          }
        }
      }

      // 3. Normalize save data if needed
      if (
        saveData.version !== SaveMigration.CURRENT_VERSION ||
        saveData.format !== SaveMigration.FORMAT
      ) {
        saveData = await SaveMigration.migrate(saveData);
        if (saveData.checksum) {
          const dataWithoutChecksum = { ...saveData };
          delete dataWithoutChecksum.checksum;
          const refreshed = await this.generateChecksum(dataWithoutChecksum);
          if (refreshed) saveData.checksum = refreshed;
        }
      }

      // 4. Validate save data
      if (!SaveMigration.validate(saveData)) {
        debugError('SaveManager', 'Invalid save data format');
        return false;
      }

      // 5. Apply state to engine
      const spritz = this.engine.spritz;
      const world = spritz ? spritz.world : null;
      if (!world) {
        debugError('SaveManager', 'Cannot load: world not initialized');
        return false;
      }

      // Snapshot live state so a mid-restore error rolls back
      const prevFlags =
        typeof this.engine.store?.all === 'function' ? { ...this.engine.store.all() } : null;
      const prevSimTime = this.engine.simTime;
      const applySavedFlags = () => {
        if (typeof this.engine.store?.clear === 'function') {
          this.engine.store.clear();
        }
        if (saveData.flags && typeof saveData.flags === 'object' && this.engine.store?.set) {
          for (const [k, v] of Object.entries(saveData.flags)) {
            this.engine.store.set(k, v);
          }
        }
      };

      // Pre-apply flags before opening a different zone so init scripts see restored flags,
      // and skip redundant zone reload if already in the target zone.
      applySavedFlags();
      const targetZone = saveData.player?.zone;
      if (targetZone && targetZone !== 'unknown' && world.currentZoneId !== targetZone) {
        await openWorldZone(world, targetZone, {
          skipCache: false,
          zip: spritz?.zip || world?.spritz?.zip,
        });
      }

      // Restore player position and state (preserve live WebGL picking objId)
      const avatar = this._resolveAvatar(world, saveData.player?.sprite || null);
      if (avatar && Array.isArray(saveData.player?.position)) {
        if (avatar._tileStep) avatar._tileStep = null;
        const [px = 0, py = 0, pz = 0] = saveData.player.position;
        avatar.pos = new Vector(px, py, pz);
        const savedFacing = saveData.player.facing ?? saveData.player.direction ?? 0;
        if (typeof savedFacing === 'string' && typeof avatar.setFacing === 'function') {
          avatar.setFacing(savedFacing);
        } else {
          avatar.facing = savedFacing;
        }
        if (saveData.player.state) avatar.state = saveData.player.state;
        const cam = this.engine?.renderManager?.camera;
        if (cam && typeof cam.setTarget === 'function') {
          cam.setTarget([px, py, pz]);
        }
      }

      try {
        // Re-apply flags after openWorldZone so zone init scripts cannot clobber saved state
        applySavedFlags();

        if (
          saveData.stateRegistry &&
          typeof this.engine.stateRegistry?.restoreFromSave === 'function'
        ) {
          this.engine.stateRegistry.restoreFromSave(saveData.stateRegistry);
        }

        if (saveData.party?.characters && typeof world.characters?.deserialize === 'function') {
          world.characters.deserialize(saveData.party.characters);
        }
        if (
          saveData.party?.unitDatabase &&
          typeof this.engine.unitDatabase?.deserialize === 'function'
        ) {
          this.engine.unitDatabase.deserialize(saveData.party.unitDatabase);
        }

        if (saveData.character && world.characters?.createCharacter) {
          const restoredSheet = world.characters.createCharacter(saveData.character);
          if (avatar && typeof world.characters.bindSprite === 'function') {
            world.characters.bindSprite(restoredSheet.id, avatar);
          }
        }

        if (typeof saveData.playTime === 'number' && Number.isFinite(saveData.playTime)) {
          this.engine.simTime = saveData.playTime;
        }

        if (saveData.zones) {
          this.applyZoneStates(world, saveData.zones);
        }
      } catch (restoreErr) {
        if (prevFlags && typeof this.engine.store?.clear === 'function') {
          this.engine.store.clear();
          for (const [k, v] of Object.entries(prevFlags)) {
            this.engine.store.set(k, v);
          }
        }
        this.engine.simTime = prevSimTime;
        throw restoreErr;
      }

      this.engine?.menuManager?.hide?.();
      if (!this.engine?.uiFocus?.isGameplayLocked?.()) {
        world.isPaused = false;
      }

      this.engine?._callbackManager?.emit?.('save:loaded', {
        slotId,
        zone: saveData.player?.zone || null,
        gameId: saveData.gameId || null,
        branch: saveData.branch || 'main',
        avatarId: saveData.avatarId || null,
      });

      return true;
    } catch (e) {
      debugError('SaveManager', 'Failed to load game:', e);
      return false;
    }
  }

  /**
   * Applies saved zone states to the world.
   * @param {World} world - World instance.
   * @param {Object} zoneStates - Saved zone states.
   */
  applyZoneStates(world, zoneStates) {
    const zoneDict = world.zoneDict || {};
    for (const [zoneId, state] of Object.entries(zoneStates)) {
      const zone = zoneDict[zoneId];
      if (zone) {
        if (state.cleared !== undefined) zone.cleared = state.cleared;
        if (state.entities) zone.entityStates = state.entities;
        if (state.triggers) zone.triggeredEvents = state.triggers;
      }
    }
  }

  /**
   * Deletes a save slot.
   * @param {number} slotId - The ID of the slot to delete.
   * @returns {Promise<boolean>}
   */
  async deleteSave(slotId) {
    return this._enqueueWrite(() => this._deleteSaveImpl(slotId));
  }

  async _deleteSaveImpl(slotId) {
    try {
      const gameId = this._getGameId();
      const universeId = this._getUniverseId();
      const slotKey = String(slotId);
      const db = this.engine.database || this.engine.db;
      const memoryCard = this.engine.avatarBundleManager || null;
      const desktopBridge = typeof window !== 'undefined' ? window.pixosDesktop : null;
      if (
        !db?.db &&
        !desktopBridge?.readSave &&
        !desktopBridge?.deleteSave &&
        typeof memoryCard?.deleteSave !== 'function'
      ) {
        debugError('SaveManager', 'Database not initialized');
        return false;
      }

      if (typeof memoryCard?.deleteSave === 'function') {
        memoryCard.deleteSave(universeId, gameId, slotKey);
      }

      if (desktopBridge?.deleteSave) {
        await desktopBridge.deleteSave(`${gameId}__${slotKey}`);
      }

      if (db?.db?.saves) {
        const existing = await db.db.saves.where('slotId').anyOf(slotId, slotKey).toArray();
        const matchingIds = existing
          .filter(row => (row.gameId || 'default') === gameId)
          .map(row => row.id)
          .filter(id => id !== undefined);
        for (const rowId of matchingIds) {
          await db.db.saves.delete(rowId);
        }
      }
      this.slots = this.slots.filter(
        s => !(String(s.id) === slotKey && (s.gameId || 'default') === gameId)
      );
      this.saveMetadata();
      return true;
    } catch (e) {
      debugError('SaveManager', 'Failed to delete save:', e);
      return false;
    }
  }

  /**
   * Checks if a save slot exists.
   * @param {number|string} slotId - The ID of the slot to check.
   * @returns {Promise<boolean>}
   */
  async hasSave(slotId) {
    try {
      const gameId = this._getGameId();
      const slotKey = String(slotId);
      const desktopBridge = typeof window !== 'undefined' ? window.pixosDesktop : null;
      if (desktopBridge?.readSave) {
        const res = await desktopBridge.readSave(`${gameId}__${slotKey}`);
        if (res?.ok && res.data) return true;
      }
      const db = this.engine.database || this.engine.db;
      if (!db || !db.db) {
        return false;
      }

      const entries = await db.db.saves.where('slotId').anyOf(slotId, slotKey).toArray();
      return entries.some(e => (e.gameId || 'default') === gameId);
    } catch (e) {
      debugError('SaveManager', 'Failed to check save:', e);
      return false;
    }
  }

  /**
   * Generates a unique save ID.
   * @returns {string}
   */
  generateSaveId() {
    return `save_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  async forkSave(saveId, branchName, name = null) {
    return cloudSaga.forkSave(this, saveId, branchName, name);
  }

  listSaves(namespace = 'default', branch = null) {
    return cloudSaga.listSaves(this, namespace, branch);
  }

  getBranches(namespace = 'default') {
    return cloudSaga.getBranches(this, namespace);
  }

  getTree(namespace = 'default') {
    return cloudSaga.getTree(this, namespace);
  }

  /**
   * Enables auto-save functionality.
   * @param {number} intervalMs - Auto-save interval in milliseconds (default: 60000 = 1 minute).
   * @param {number} slotId - Slot ID to use for auto-save (default: 0).
   */
  enableAutoSave(intervalMs = 60000, slotId = 0) {
    this.disableAutoSave();
    this.autoSaveEnabled = true;
    this.autoSaveSlotId = slotId;
    this.autoSaveInterval = setInterval(() => {
      this.saveGame(slotId, 'Auto-save', { captureScreenshot: false });
    }, intervalMs);
  }

  /**
   * Disables auto-save functionality.
   */
  disableAutoSave() {
    this.autoSaveEnabled = false;
    if (this.autoSaveInterval) {
      clearInterval(this.autoSaveInterval);
      this.autoSaveInterval = null;
    }
  }

  /**
   * Performs a quick save (auto-save slot).
   * @returns {Promise<boolean>}
   */
  async quickSave() {
    if (this.quicksaveEnabled === false) return false;
    return this.saveGame(this.autoSaveSlotId, 'Quick Save');
  }

  listImportableSagaSaves(sourceGameIds = null, universeId = null) {
    return cloudSaga.listImportableSagaSaves(this, sourceGameIds, universeId);
  }

  async importFromGame(sourceGameId, slotId, options = {}) {
    return cloudSaga.importFromGame(this, sourceGameId, slotId, options);
  }

  async syncSlotToCloud(slotId, options = {}) {
    return cloudSaga.syncSlotToCloud(this, slotId, options);
  }

  async pullSlotFromCloud(slotId, options = {}) {
    return cloudSaga.pullSlotFromCloud(this, slotId, options);
  }

  /**
   * Releases auto-save timers on engine shutdown.
   */
  dispose() {
    this.disableAutoSave();
  }
}
