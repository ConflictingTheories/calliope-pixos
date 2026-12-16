import fs from 'fs';
import path from 'path';

/**
 * SharedDataStore - Lightweight, zero-dependency persistence layer for
 * asynchronous game-defined shared collections (ghost runs, custom squads,
 * leaderboards, community rooms). Uses an in-memory map backed by an optional
 * JSON file on disk so a solopreneur server needs no external DB to start.
 */
export default class SharedDataStore {
  /**
   * @param {object} [options]
   * @param {string|null} [options.filePath=null] - Optional JSON file path for disk persistence.
   * @param {number} [options.maxPerCollection=100] - Max entries retained per collection.
   */
  constructor(options = {}) {
    this.filePath = options.filePath || null;
    this.maxPerCollection = Math.max(1, Number(options.maxPerCollection) || 100);
    /** @type {Map<string, Array<object>>} */
    this.collections = new Map();
    if (this.filePath) {
      this._loadFromDisk();
    }
  }

  /**
   * Sanitizes key.
   * @param {*} collection - Collection.
   * @returns {*}
   */
  _sanitizeKey(collection) {
    return String(collection || 'default')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 64);
  }

  /**
   * Loads from disk.
   */
  _loadFromDisk() {
    try {
      if (this.filePath && fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            if (Array.isArray(v)) this.collections.set(this._sanitizeKey(k), v);
          }
        }
      }
    } catch (e) {
      console.warn('[SharedDataStore] Failed to load persisted data:', e.message);
    }
  }

  /**
   * Saves to disk.
   */
  _saveToDisk() {
    if (!this.filePath) return;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const plain = {};
      for (const [k, v] of this.collections.entries()) {
        plain[k] = v;
      }
      fs.writeFileSync(this.filePath, JSON.stringify(plain, null, 2), 'utf8');
    } catch (e) {
      console.warn('[SharedDataStore] Failed to persist data:', e.message);
    }
  }

  /**
   * Appends or updates a record in a named collection.
   * @param {string} collection
   * @param {object} record
   * @returns {object}
   */
  put(collection, record) {
    const key = this._sanitizeKey(collection);
    const list = this.collections.get(key) || [];
    const entry = {
      id: record?.id || `${key}_${Date.now()}`,
      collection: key,
      clientId: record?.clientId || null,
      data: record?.data && typeof record.data === 'object' ? record.data : record || {},
      uploadedAt: record?.uploadedAt || Date.now(),
    };
    const existingIdx = list.findIndex(item => item.id === entry.id);
    if (existingIdx >= 0) {
      list[existingIdx] = entry;
    } else {
      list.push(entry);
    }
    const trimmed = list.slice(-this.maxPerCollection);
    this.collections.set(key, trimmed);
    this._saveToDisk();
    return entry;
  }

  /**
   * Returns the latest records in a collection.
   * @param {string} collection
   * @param {number} [limit=20]
   * @returns {Array<object>}
   */
  list(collection, limit = 20) {
    const key = this._sanitizeKey(collection);
    const items = this.collections.get(key) || [];
    const cap = Math.max(1, Math.min(this.maxPerCollection, Number(limit) || 20));
    return items.slice(-cap);
  }
}
