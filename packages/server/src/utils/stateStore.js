/**
 * @fileoverview In-memory ephemeral state store for multiplayer zones and sessions with TTL cleanup.
 */

/**
 * In-memory state store managing zone snapshots, player positions, and client session records
 * with automatic TTL expiration.
 */
export class StateStore {
  /**
   * @param {object} [options]
   * @param {string} [options.prefix='pixospritz:'] - Key prefix for stored entries.
   * @param {number} [options.sessionTtl=300] - Session TTL in seconds.
   * @param {number} [options.zoneTtl=3600] - Zone state TTL in seconds.
   */
  constructor(options = {}) {
    this.prefix = options.prefix || 'pixospritz:';
    this.sessionTtl = options.sessionTtl || 300;
    this.zoneTtl = options.zoneTtl || 3600;

    /** @type {Map<string, any>} */
    this.memoryStore = new Map();
    /** @type {Map<string, number>} */
    this.memoryTtls = new Map();

    this.cleanupInterval = setInterval(() => this.cleanupExpired(), 60000);
    this.cleanupInterval.unref?.();
  }

  /**
   * Builds a namespaced storage key.
   * @param {string} type - Record namespace (`zone`, `zone-players`, `session`, etc.).
   * @param {string} id - Entity identifier.
   * @returns {string} Namespaced key.
   */
  key(type, id) {
    return `${this.prefix}${type}:${id}`;
  }

  /**
   * Reads a cloned record if present and unexpired (avoids JSON parse overhead).
   * @param {string} storageKey - Namespaced storage key.
   * @returns {any|null}
   * @private
   */
  _readJson(storageKey) {
    if (!this.memoryStore.has(storageKey)) return null;
    const expiresAt = this.memoryTtls.get(storageKey);
    if (expiresAt && Date.now() > expiresAt) {
      this.memoryStore.delete(storageKey);
      this.memoryTtls.delete(storageKey);
      return null;
    }
    const val = this.memoryStore.get(storageKey);
    return typeof globalThis.structuredClone === 'function'
      ? globalThis.structuredClone(val)
      : JSON.parse(JSON.stringify(val));
  }

  /**
   * Clones and writes a record with the given TTL in seconds (avoids JSON stringify overhead).
   * @param {string} storageKey - Namespaced storage key.
   * @param {any} value - Serializable payload.
   * @param {number} ttlSeconds - Time-to-live in seconds.
   * @private
   */
  _writeJson(storageKey, value, ttlSeconds) {
    const cloned =
      typeof globalThis.structuredClone === 'function'
        ? globalThis.structuredClone(value)
        : JSON.parse(JSON.stringify(value));
    this.memoryStore.set(storageKey, cloned);
    this.memoryTtls.set(storageKey, Date.now() + ttlSeconds * 1000);
  }

  /**
   * Saves serialized zone state.
   * @param {string} zoneId
   * @param {object} state
   * @returns {Promise<boolean>}
   */
  async saveZoneState(zoneId, state) {
    this._writeJson(this.key('zone', zoneId), state, this.zoneTtl);
    return true;
  }

  /**
   * Loads serialized zone state if present and unexpired.
   * @param {string} zoneId
   * @returns {Promise<object|null>}
   */
  async loadZoneState(zoneId) {
    return this._readJson(this.key('zone', zoneId));
  }

  /**
   * Deletes cached state and player positions for a zone.
   * @param {string} zoneId
   * @returns {Promise<boolean>}
   */
  async deleteZoneState(zoneId) {
    for (const k of [this.key('zone', zoneId), this.key('zone-players', zoneId)]) {
      this.memoryStore.delete(k);
      this.memoryTtls.delete(k);
    }
    return true;
  }

  /**
   * Saves a client session record with a `savedAt` timestamp.
   * @param {string} clientId
   * @param {object} sessionData
   * @returns {Promise<boolean>}
   */
  async saveSession(clientId, sessionData) {
    this._writeJson(
      this.key('session', clientId),
      { ...sessionData, savedAt: Date.now() },
      this.sessionTtl
    );
    return true;
  }

  /**
   * Loads a client session record if present and unexpired.
   * @param {string} clientId
   * @returns {Promise<object|null>}
   */
  async loadSession(clientId) {
    return this._readJson(this.key('session', clientId));
  }

  /**
   * Deletes a client session record.
   * @param {string} clientId
   * @returns {Promise<boolean>}
   */
  async deleteSession(clientId) {
    const k = this.key('session', clientId);
    this.memoryStore.delete(k);
    this.memoryTtls.delete(k);
    return true;
  }

  /**
   * Refreshes the TTL for an active client session.
   * @param {string} clientId
   * @returns {Promise<boolean>}
   */
  async extendSession(clientId) {
    const k = this.key('session', clientId);
    if (this._readJson(k) === null) return false;
    this.memoryTtls.set(k, Date.now() + this.sessionTtl * 1000);
    return true;
  }

  /**
   * Stores a player's latest position within a zone without full-zone deep cloning.
   * @param {string} zoneId
   * @param {string} playerId
   * @param {object} position
   * @returns {Promise<boolean>}
   */
  async savePlayerPosition(zoneId, playerId, position) {
    const k = this.key('zone-players', zoneId);
    const expiresAt = this.memoryTtls.get(k);
    let players = this.memoryStore.get(k);
    if (!players || (expiresAt && Date.now() > expiresAt)) {
      players = {};
      this.memoryStore.set(k, players);
    }
    players[playerId] = { ...position };
    this.memoryTtls.set(k, Date.now() + this.zoneTtl * 1000);
    return true;
  }

  /**
   * Returns all tracked player positions in a zone.
   * @param {string} zoneId
   * @returns {Promise<Record<string, object>>}
   */
  async getZonePlayers(zoneId) {
    return this._readJson(this.key('zone-players', zoneId)) || {};
  }

  /**
   * Removes a player position entry from a zone.
   * @param {string} zoneId
   * @param {string} playerId
   * @returns {Promise<boolean>}
   */
  async removePlayerFromZone(zoneId, playerId) {
    const k = this.key('zone-players', zoneId);
    const players = this.memoryStore.get(k);
    if (players && players[playerId]) {
      delete players[playerId];
      this.memoryTtls.set(k, Date.now() + this.zoneTtl * 1000);
    }
    return true;
  }

  /**
   * Removes expired entries from the in-memory map.
   */
  cleanupExpired() {
    const now = Date.now();
    for (const [k, expiresAt] of this.memoryTtls) {
      if (now > expiresAt) {
        this.memoryStore.delete(k);
        this.memoryTtls.delete(k);
      }
    }
  }

  /**
   * Returns store size statistics.
   * @returns {Promise<{ mode: string, memoryEntries: number }>}
   */
  async getStats() {
    return {
      mode: 'memory',
      memoryEntries: this.memoryStore.size,
    };
  }

  /**
   * Clears timers and releases stored entries.
   * @returns {Promise<void>}
   */
  async destroy() {
    clearInterval(this.cleanupInterval);
    this.memoryStore.clear();
    this.memoryTtls.clear();
  }
}

export default StateStore;
