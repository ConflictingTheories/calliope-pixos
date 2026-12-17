/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine   	       **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import SaveSlot from './SaveSlot';
import SaveMigration from './SaveMigration';
import { Vector } from '@Engine/utils/math/vector.js';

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
    this.loadMetadata();
  }

  /**
   * Applies `manifest.saveConfig` settings at cartridge boot.
   * @param {object} [saveConfig]
   */
  configureFromManifest(saveConfig) {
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
   * Gets game ID.
   * @returns {string}
   */
  _getGameId() {
    return this.engine?.spritz?.manifest?.id || 'default';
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
      console.error('Failed to load save metadata:', e);
      this.slots = [];
    }
  }

  /**
   * Saves slot metadata to LocalStorage (strips oversized full-res screenshots to protect quota).
   */
  saveMetadata() {
    try {
      const serialized = this.slots.map(s => {
        const item = s.serialize();
        if (typeof item.thumbnail === 'string' && item.thumbnail.length > 32768) {
          item.thumbnail = null;
        }
        return item;
      });
      localStorage.setItem(this._getMetadataStorageKey(), JSON.stringify(serialized));
    } catch (e) {
      console.error('Failed to save save metadata:', e);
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
   * Captures a screenshot of the current game state.
   * @returns {Promise<string|null>} - Base64-encoded PNG screenshot or null.
   */
  async captureScreenshot() {
    try {
      const canvas = this.engine.canvas;
      if (!canvas) return null;

      // Re-render current frame synchronously before readback because WebGL2
      // contexts created with preserveDrawingBuffer: false clear the buffer after compositing.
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

      return canvas.toDataURL('image/png');
    } catch (e) {
      console.warn('Failed to capture screenshot:', e);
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
      console.warn('Failed to generate checksum:', e);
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
    if (this.saveEnabled === false) {
      return false;
    }
    // Branching options: namespace scopes the save (e.g. "universe:main"),
    // parentId links to the save this branched from, branch names the timeline.
    const spritz = this.engine.spritz;
    const world = spritz ? spritz.world : null;
    const avatar = world ? world.avatarManager?.avatar : null;
    const manifest = spritz?.manifest || {};

    if (!world || !avatar) {
      console.error('Cannot save: world or avatar not initialized');
      return false;
    }

    // Collect active character sheet & StateRegistry snapshot for cohesive persistence
    const activeByocDoc = this.engine.avatarBundleManager?.avatarDoc || null;
    const activeProjection = this.engine.avatarBundleManager?.activeProjection || null;
    const charMgr = world.characters || null;
    let activeCharacterSnapshot = null;
    if (charMgr) {
      const targetCharId =
        activeByocDoc?.id ||
        avatar.characterId ||
        avatar.id ||
        Array.from(charMgr.characters?.keys?.() || [])[0];
      const sheet = targetCharId ? charMgr.getCharacter?.(targetCharId) : null;
      if (sheet && typeof sheet.serialize === 'function') {
        activeCharacterSnapshot = sheet.serialize();
      }
    }
    const stateRegistrySnapshot = this.engine.stateRegistry?.serializeForSave?.() || null;

    // Build save data according to schema
    const saveData = {
      version: SaveMigration.CURRENT_VERSION,
      format: 'pxsave',
      gameId: manifest.id || 'default',
      gameVersion: manifest.version || '1.0.0',
      timestamp: new Date().toISOString(),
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
        position: [avatar.pos?.x ?? 0, avatar.pos?.y ?? 0, avatar.pos?.z ?? 0],
        facing: avatar.facing || 0,
        sprite: avatar.id ? String(avatar.id) : null,
        state: avatar.state || 'idle',
      },
      character: activeCharacterSnapshot,
      flags:
        this.includeFlags !== false && this.engine.store?.all ? { ...this.engine.store.all() } : {},
      stateRegistry: stateRegistrySnapshot,
      zones: this.collectZoneStates(world),
    };

    // Automatically sync world progress back into the active BYOC .pxa Universal Avatar
    if (activeByocDoc && typeof this.engine.avatarBundleManager?.commitSave === 'function') {
      try {
        this.engine.avatarBundleManager.commitSave(
          manifest,
          {
            level: activeCharacterSnapshot?.level ?? activeProjection?.level ?? 1,
            exp: activeCharacterSnapshot?.exp ?? activeProjection?.exp ?? 0,
            stats: activeCharacterSnapshot?.stats || {},
            equipment: activeCharacterSnapshot?.equipment || {},
            inventory: activeCharacterSnapshot?.inventory || [],
            skills: activeCharacterSnapshot?.skills || [],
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
        console.warn('Failed to sync save to active BYOC avatar:', byocErr);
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

    try {
      const db = this.engine.database || this.engine.db;
      const desktopBridge = typeof window !== 'undefined' ? window.pixosDesktop : null;
      if (!db?.db && !desktopBridge?.writeSave) {
        console.error('Database not initialized');
        return false;
      }

      if (desktopBridge?.writeSave) {
        await desktopBridge.writeSave(`${saveData.gameId}__${slotKey}`, saveData);
      }

      // 1. Replace previous entries for this [gameId, slotId] so IndexedDB does not grow unbounded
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
          slotId: slotKey,
          gameId: saveData.gameId,
          timestamp: Date.now(), // Store numeric timestamp for sorting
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
      return true;
    } catch (e) {
      console.error('Failed to save game:', e);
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
      const slotKey = String(slotId);
      const db = this.engine.database || this.engine.db;
      const desktopBridge = typeof window !== 'undefined' ? window.pixosDesktop : null;
      if (!db?.db && !desktopBridge?.readSave) {
        console.error('Database not initialized');
        return false;
      }

      // 1. Prefer desktop save file when available, then IndexedDB scoped to [gameId, slotId]
      let saveData = null;
      if (desktopBridge?.readSave) {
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
        console.warn(`No save found for slot ${slotId}`);
        return false;
      }

      // 2. Verify checksum BEFORE migrating (migration modifies version/fields)
      if (saveData.checksum) {
        const storedChecksum = saveData.checksum;
        const dataWithoutChecksum = { ...saveData };
        delete dataWithoutChecksum.checksum;
        const currentChecksum = await this.generateChecksum(dataWithoutChecksum);
        if (currentChecksum && currentChecksum !== storedChecksum) {
          console.warn(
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

      // 3. Migrate save data if needed
      if (saveData.version !== SaveMigration.CURRENT_VERSION || saveData.format !== 'pxsave') {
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
        console.error('Invalid save data format');
        return false;
      }

      // 5. Apply state to engine
      const spritz = this.engine.spritz;
      const world = spritz ? spritz.world : null;
      if (!world) {
        console.error('Cannot load: world not initialized');
        return false;
      }

      // Load zone first (prefer zip loader when running from a .pxz archive)
      const zip = spritz?.zip || world?.spritz?.zip;
      if (zip && typeof world.loadZoneFromZip === 'function') {
        await world.loadZoneFromZip(saveData.player.zone, zip, false);
      } else {
        await world.loadZone(saveData.player.zone);
      }

      // Restore player position and state (preserve live WebGL picking objId)
      const avatar = world.avatarManager?.avatar || world.currentZone?.avatar;
      if (avatar) {
        avatar.pos = new Vector(
          saveData.player.position[0],
          saveData.player.position[1],
          saveData.player.position[2]
        );
        avatar.facing = saveData.player.facing || saveData.player.direction || 0;
        if (saveData.player.state) avatar.state = saveData.player.state;
      }

      // Clear stale store flags before restoring saved flags
      if (typeof this.engine.store?.clear === 'function') {
        this.engine.store.clear();
      }
      if (saveData.flags && typeof saveData.flags === 'object' && this.engine.store?.set) {
        for (const [k, v] of Object.entries(saveData.flags)) {
          this.engine.store.set(k, v);
        }
      }

      // Restore StateRegistry persisted object states
      if (
        saveData.stateRegistry &&
        typeof this.engine.stateRegistry?.restoreFromSave === 'function'
      ) {
        this.engine.stateRegistry.restoreFromSave(saveData.stateRegistry);
      }

      // Restore active character sheet state if saved
      if (saveData.character && world.characters?.createCharacter) {
        const restoredSheet = world.characters.createCharacter(saveData.character);
        if (avatar && typeof world.characters.bindSprite === 'function') {
          world.characters.bindSprite(restoredSheet.id, avatar);
        }
      }

      // Restore zone states
      if (saveData.zones) {
        this.applyZoneStates(world, saveData.zones);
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
      console.error('Failed to load game:', e);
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
    try {
      const gameId = this._getGameId();
      const slotKey = String(slotId);
      const db = this.engine.database || this.engine.db;
      const desktopBridge = typeof window !== 'undefined' ? window.pixosDesktop : null;
      if (!db?.db && !desktopBridge?.readSave && !desktopBridge?.deleteSave) {
        console.error('Database not initialized');
        return false;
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
      console.error('Failed to delete save:', e);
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
      console.error('Failed to check save:', e);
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

  /**
   * Forks an existing save into a new branch — a "what if" timeline.
   * The forked save starts as a copy of the parent's state.
   * @param {string|number} saveId - ID of the save to fork.
   * @param {string} branchName - Name for the new branch.
   * @param {string} name - Display name for the forked save.
   * @returns {Promise<string|null>} - New save ID, or null on failure.
   */
  async forkSave(saveId, branchName, name = null) {
    try {
      const gameId = this._getGameId();
      const sourceKey = String(saveId);
      const db = this.engine.database || this.engine.db;
      const desktopBridge = typeof window !== 'undefined' ? window.pixosDesktop : null;
      if (!db?.db && !desktopBridge?.readSave) {
        console.error('Database not initialized');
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
        console.warn(`No save found for id ${saveId}`);
        return null;
      }
      const newId = String(this.generateSaveId());
      const forkedData = {
        ...JSON.parse(JSON.stringify(parentData)),
        slotId: newId,
        slotName: name || `${parentData.slotName} (${branchName})`,
        timestamp: new Date().toISOString(),
        parentId: sourceKey,
        branch: branchName,
        // namespace inherited from parent
      };
      // Parent checksum is stale after mutation — recompute
      delete forkedData.checksum;
      const forkChecksum = await this.generateChecksum(forkedData);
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
      this.slots.push(slot);
      this.saveMetadata();
      return newId;
    } catch (e) {
      console.error('Failed to fork save:', e);
      return null;
    }
  }

  /**
   * Lists all saves in a namespace, optionally filtered by branch.
   * @param {string} namespace - Namespace to list (default 'default').
   * @param {string|null} branch - Branch filter, or null for all branches.
   * @returns {SaveSlot[]}
   */
  listSaves(namespace = 'default', branch = null) {
    return this.slots.filter(s => {
      if (s.namespace !== namespace) return false;
      if (branch !== null && s.branch !== branch) return false;
      return true;
    });
  }

  /**
   * Lists all branch names in a namespace.
   * @param {string} namespace - Namespace to inspect.
   * @returns {string[]}
   */
  getBranches(namespace = 'default') {
    const branches = new Set();
    for (const s of this.slots) {
      if (s.namespace === namespace) branches.add(s.branch);
    }
    return [...branches];
  }

  /**
   * Returns the save tree for a namespace: roots with nested children.
   * @param {string} namespace - Namespace to inspect.
   * @returns {Object[]} - Tree nodes { slot, children }.
   */
  getTree(namespace = 'default') {
    const saves = this.listSaves(namespace);
    const byId = new Map(saves.map(s => [String(s.id), { slot: s, children: [] }]));
    const roots = [];
    for (const node of byId.values()) {
      const nodeId = String(node.slot.id);
      const parentId = node.slot.parentId != null ? String(node.slot.parentId) : null;
      // Guard: self-parent or missing parent -> treat as root (no cycles)
      if (parentId && parentId !== nodeId && byId.has(parentId)) {
        byId.get(parentId).children.push(node);
      } else {
        roots.push(node);
      }
    }
    // Sort children by timestamp (cycle-safe via visited set)
    const sortTree = (nodes, visited = new Set()) => {
      nodes.sort((a, b) => a.slot.timestamp - b.slot.timestamp);
      for (const n of nodes) {
        const nid = String(n.slot.id);
        if (visited.has(nid)) continue; // cycle guard
        visited.add(nid);
        sortTree(n.children, visited);
      }
    };
    sortTree(roots);
    return roots;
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

  /**
   * Releases auto-save timers on engine shutdown.
   */
  dispose() {
    this.disableAutoSave();
  }
}
