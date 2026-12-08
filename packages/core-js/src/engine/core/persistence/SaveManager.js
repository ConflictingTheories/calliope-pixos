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
   * @param {Object} engine - Reference to the engine.
   */
  constructor(engine) {
    this.engine = engine;
    this.slots = [];
    this.metadataKey = 'pixos_save_metadata';
    this.autoSaveEnabled = false;
    this.autoSaveInterval = null;
    this.autoSaveSlotId = 0; // Slot 0 reserved for auto-save
    this.loadMetadata();
  }

  /**
   * Loads save slot metadata from LocalStorage.
   */
  loadMetadata() {
    try {
      const data = localStorage.getItem(this.metadataKey);
      if (data) {
        const parsed = JSON.parse(data);
        this.slots = parsed.map(s => new SaveSlot(s.id, s));
      }
    } catch (e) {
      console.error('Failed to load save metadata:', e);
      this.slots = [];
    }
  }

  /**
   * Saves slot metadata to LocalStorage.
   */
  saveMetadata() {
    try {
      const serialized = this.slots.map(s => s.serialize());
      localStorage.setItem(this.metadataKey, JSON.stringify(serialized));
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

      // Convert canvas to base64 PNG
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
   * @param {Object} options - Additional save options.
   * @param {boolean} options.captureScreenshot - Whether to capture a screenshot.
   * @returns {Promise<boolean>}
   */
  async saveGame(slotId, name = null, options = {}) {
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

    // Build save data according to schema
    const saveData = {
      version: SaveMigration.CURRENT_VERSION,
      format: 'pxsave',
      gameId: manifest.id || 'default',
      gameVersion: manifest.version || '1.0.0',
      timestamp: new Date().toISOString(),
      slotId: slotId.toString(),
      slotName: name || `Slot ${slotId}`,
      namespace: options.namespace || 'default',
      branch: options.branch || 'main',
      parentId: options.parentId ?? null,
      label: options.label || null,
      player: {
        zone: world.currentZoneId || 'unknown',
        position: [avatar.pos?.x ?? 0, avatar.pos?.y ?? 0, avatar.pos?.z ?? 0],
        facing: avatar.facing || 0,
        sprite: avatar.objId || null,
        state: avatar.state || 'idle',
      },
      flags: this.engine.store?.all ? { ...this.engine.store.all() } : {},
      zones: this.collectZoneStates(world),
    };

    // Capture screenshot if requested
    if (options.captureScreenshot !== false) {
      saveData.screenshot = await this.captureScreenshot();
    }

    // Generate checksum
    const checksum = await this.generateChecksum(saveData);
    if (checksum) {
      saveData.checksum = checksum;
    }

    try {
      // Ensure database is initialized
      const db = this.engine.database || this.engine.db;
      if (!db || !db.db) {
        console.error('Database not initialized');
        return false;
      }

      // 1. Replace previous entries for this slot so IndexedDB does not grow unbounded
      if (db.db.saves?.where) {
        await db.db.saves.where('slotId').equals(slotId).delete();
      }
      await db.dbAdd('saves', {
        slotId,
        gameId: saveData.gameId,
        timestamp: Date.now(), // Store numeric timestamp for sorting
        data: saveData,
      });

      // 2. Update metadata
      let slot = this.slots.find(s => s.id === slotId);
      if (!slot) {
        slot = new SaveSlot(slotId);
        this.slots.push(slot);
      }
      slot.name = name || slot.name || `Slot ${slotId}`;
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
   * @param {Object} world - World instance.
   * @returns {Object} - Zone states.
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
   */
  async loadGame(slotId) {
    try {
      // Ensure database is initialized
      const db = this.engine.database || this.engine.db;
      if (!db || !db.db) {
        console.error('Database not initialized');
        return false;
      }

      // 1. Get data from IndexedDB
      const entries = await db.db.saves.where('slotId').equals(slotId).sortBy('timestamp');

      if (!entries || entries.length === 0) {
        console.warn(`No save found for slot ${slotId}`);
        return false;
      }

      let saveData = entries[entries.length - 1].data;

      // 2. Migrate save data if needed
      if (saveData.version !== SaveMigration.CURRENT_VERSION) {
        saveData = await SaveMigration.migrate(saveData);
      }

      // 3. Validate save data
      if (!SaveMigration.validate(saveData)) {
        console.error('Invalid save data format');
        return false;
      }

      // 4. Verify checksum if present (hash data WITHOUT the stored checksum)
      if (saveData.checksum) {
        const storedChecksum = saveData.checksum;
        const { checksum: _dropped, ...dataWithoutChecksum } = saveData;
        const currentChecksum = await this.generateChecksum(dataWithoutChecksum);
        if (currentChecksum !== storedChecksum) {
          console.warn('Save data checksum mismatch - data may be corrupted');
          // Continue anyway, but warn user
        }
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

      // Restore player position and state
      const avatar = world.avatarManager?.avatar || world.currentZone?.avatar;
      if (avatar) {
        avatar.pos = new Vector(
          saveData.player.position[0],
          saveData.player.position[1],
          saveData.player.position[2]
        );
        avatar.facing = saveData.player.facing || saveData.player.direction || 0;
        if (saveData.player.sprite) avatar.objId = saveData.player.sprite;
        if (saveData.player.state) avatar.state = saveData.player.state;
      }

      // Restore game store flags
      if (saveData.flags && typeof saveData.flags === 'object' && this.engine.store?.set) {
        for (const [k, v] of Object.entries(saveData.flags)) {
          this.engine.store.set(k, v);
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
      });

      return true;
    } catch (e) {
      console.error('Failed to load game:', e);
      return false;
    }
  }

  /**
   * Applies saved zone states to the world.
   * @param {Object} world - World instance.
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
      // Ensure database is initialized
      const db = this.engine.database || this.engine.db;
      if (!db || !db.db) {
        console.error('Database not initialized');
        return false;
      }

      await db.db.saves.where('slotId').equals(slotId).delete();
      this.slots = this.slots.filter(s => s.id !== slotId);
      this.saveMetadata();
      return true;
    } catch (e) {
      console.error('Failed to delete save:', e);
      return false;
    }
  }

  /**
   * Checks if a save slot exists.
   * @param {number} slotId - The ID of the slot to check.
   * @returns {Promise<boolean>}
   */
  async hasSave(slotId) {
    try {
      // Ensure database is initialized
      const db = this.engine.database || this.engine.db;
      if (!db || !db.db) {
        return false;
      }

      const entries = await db.db.saves.where('slotId').equals(slotId).count();
      return entries > 0;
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
      const db = this.engine.database || this.engine.db;
      if (!db || !db.db) {
        console.error('Database not initialized');
        return null;
      }
      const entries = await db.db.saves.where('slotId').equals(saveId).sortBy('timestamp');
      if (!entries || entries.length === 0) {
        console.warn(`No save found for id ${saveId}`);
        return null;
      }
      const parentData = entries[entries.length - 1].data;
      const newId = this.generateSaveId();
      const forkedData = {
        ...JSON.parse(JSON.stringify(parentData)),
        slotId: newId.toString(),
        slotName: name || `${parentData.slotName} (${branchName})`,
        timestamp: new Date().toISOString(),
        parentId: saveId.toString(),
        branch: branchName,
        // namespace inherited from parent
      };
      // Parent checksum is stale after mutation — recompute
      delete forkedData.checksum;
      const forkChecksum = await this.generateChecksum(forkedData);
      if (forkChecksum) forkedData.checksum = forkChecksum;
      await db.db.saves.add({
        slotId: newId,
        gameId: forkedData.gameId,
        timestamp: Date.now(),
        data: forkedData,
      });
      const slot = new SaveSlot(newId, {
        name: forkedData.slotName,
        namespace: forkedData.namespace,
        branch: branchName,
        parentId: saveId.toString(),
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
    return this.saveGame(this.autoSaveSlotId, 'Quick Save');
  }

  /**
   * Releases auto-save timers on engine shutdown.
   */
  dispose() {
    this.disableAutoSave();
  }
}
