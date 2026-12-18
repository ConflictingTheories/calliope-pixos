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

import Dexie from 'dexie';

export const DATABASE_NAME = 'pixospritz';
export const LEGACY_DATABASE_NAME = 'hyperspace';

export default class Database {
  /**
   * Initializes the PixoSpritz IndexedDB save database.
   * @param {{ dbName?: string }} [options]
   */
  constructor(options = {}) {
    const dbName = options.dbName || DATABASE_NAME;
    this.db = new Dexie(dbName);
    this.db.version(1).stores({
      saves: '++id, slotId, gameId, [gameId+slotId], timestamp',
    });

    if (dbName === DATABASE_NAME) {
      this._legacyMigrationPromise = this.migrateLegacySaves().catch(() => {});
    }
  }

  /**
   * One-time best-effort migration of saves from the legacy `'hyperspace'`
   * IndexedDB database into `'pixospritz'` when the new store is empty.
   * Safe no-op in headless/test environments without IndexedDB.
   * @returns {Promise<number>} Number of migrated save records.
   */
  migrateLegacySaves = async () => {
    if (typeof indexedDB === 'undefined' || typeof Dexie.exists !== 'function') {
      return 0;
    }
    const legacyExists = await Dexie.exists(LEGACY_DATABASE_NAME);
    if (!legacyExists) return 0;

    const currentCount = await this.db.saves.count();
    if (currentCount > 0) return 0;

    const legacyDb = new Dexie(LEGACY_DATABASE_NAME);
    legacyDb.version(1).stores({
      saves: '++id, slotId, gameId, [gameId+slotId], timestamp',
    });
    legacyDb.version(2).stores({
      saves: '++id, slotId, gameId, [gameId+slotId], timestamp',
    });

    try {
      await legacyDb.open();
      if (!legacyDb.tables.some(t => t.name === 'saves')) return 0;
      const legacySaves = await legacyDb.table('saves').toArray();
      if (!legacySaves.length) return 0;
      const records = legacySaves.map(({ id: _ignored, ...rest }) => rest);
      await this.db.saves.bulkAdd(records);
      return records.length;
    } finally {
      legacyDb.close();
    }
  };

  /**
   * Fetch a record by primary key from the given store.
   * @param {string} store - Object store name (e.g. `'saves'`).
   * @param {number|string} key - Primary key.
   * @returns {Promise<Record<string, any>|undefined>}
   */
  dbGet = async (store, key) => {
    return await this.db[store].get(key);
  };

  /**
   * Insert a new record into the store and return its generated key.
   * @param {string} store - Object store name.
   * @param {Record<string, any>} value - Record payload.
   * @returns {Promise<number|string>}
   */
  dbAdd = async (store, value) => {
    return await this.db[store].add({ ...value });
  };

  /**
   * Patch an existing record in the store and return the count of modified rows.
   * @param {string} store - Object store name.
   * @param {number|string} id - Primary key.
   * @param {Record<string, any>} changes - Partial property updates.
   * @returns {Promise<number>}
   */
  dbUpdate = async (store, id, changes) => {
    return await this.db[store].update(id, { ...changes });
  };

  /**
   * Delete a record from the store by primary key.
   * @param {string} store - Object store name.
   * @param {number|string} id - Primary key.
   * @returns {Promise<void>}
   */
  dbRemove = async (store, id) => {
    return await this.db[store].delete(id);
  };
}
