/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Store - Per-engine key-value store for game state and session data.
 */
export default class Store {
  /**
   * Creates an isolated Store instance.
   */
  constructor() {
    /** @type {Object.<string, any>} */
    this.store = {};
  }

  /**
   * Returns a copy of the key-values in the store (note - only a copy is provided).
   * @returns {Object.<string, any>} A copy of the store object.
   */
  all = () => {
    return Object.assign({}, this.store);
  };

  /**
   * Gets list of keys (no values).
   * @returns {string[]} Array of keys.
   */
  keys = () => {
    return Object.keys(this.store);
  };

  /**
   * Gets list of values from store (no keys).
   * @returns {any[]} Array of values.
   */
  values = () => {
    return Object.keys(this.store).map(key => this.store[key]);
  };

  /**
   * Returns size of keystore.
   * @returns {number} The number of keys in the store.
   */
  size = () => {
    return Object.keys(this.store).length;
  };

  /**
   * Checks whether a key exists in the store.
   * @param {string} key - The key to check.
   * @returns {boolean} True if key exists.
   */
  has = key => {
    return Object.prototype.hasOwnProperty.call(this.store, key);
  };

  /**
   * Fetches value from store.
   * @param {string} key - The key to retrieve.
   * @returns {any} The value associated with the key.
   * @throws {string} If the key does not exist.
   */
  get = key => {
    if (!this.has(key)) {
      throw new Error('Store: no key set');
    }
    return this.store[key];
  };

  _cloneValue = value => {
    if (!value || typeof value !== 'object') return value;
    try {
      if (typeof globalThis.structuredClone === 'function') {
        return globalThis.structuredClone(value);
      }
    } catch {
      // Fall back to shallow copy for non-cloneable host objects (e.g. functions/DOM nodes)
    }
    return Array.isArray(value) ? [...value] : { ...value };
  };

  /**
   * Adds key to store but only if not existing.
   * @param {string} key - The key to add.
   * @param {any} value - The value to store.
   * @returns {any} The stored value.
   * @throws {string} If the key already exists.
   */
  add = (key, value) => {
    if (this.has(key)) {
      throw new Error('key already exists');
    }
    return (this.store[key] = this._cloneValue(value));
  };

  /**
   * Sets key in store (no checks for existing - just overwrites).
   * @param {string} key - The key to set.
   * @param {any} changes - The value to store.
   * @returns {any} The stored value.
   */
  set = (key, changes) => {
    return (this.store[key] = this._cloneValue(changes));
  };

  /**
   * Deletes key from store.
   * @param {string} key - The key to delete.
   * @returns {*|null} Null.
   */
  delete = key => {
    delete this.store[key];
    return null;
  };

  /**
   * Clears all keys from the store (e.g., before loading a save state).
   */
  clear = () => {
    this.store = {};
  };
}
