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

import Dexie from 'dexie';

export const DATABASE_NAME = 'pixospritz';
export const DEFAULT_CARD_ID = 'default-card';

/**
 * PixoVault (`Database`) — Unified IndexedDB backing store for `.pxa` Memory Cards:
 *   - `cards`:    Memory Card manifests (`card.json`)
 *   - `saves`:    Per-game save slots (`saves/<universeId>/<gameId>/<slotId>.json`)
 *   - `avatars`:  BYOC Avatar Slots (`avatars/<avatarId>/avatar.json`)
 *   - `assets`:   Binary assets attached to Avatar Slots (portraits, sprites, overlays)
 *   - `trophies`: Per-game unlocked trophies
 */
export default class Database {
  /**
   * Initializes the PixoSpritz IndexedDB vault.
   * @param {{ dbName?: string }} [options]
   */
  constructor(options = {}) {
    const dbName = options.dbName || DATABASE_NAME;
    this.db = new Dexie(dbName);
    this.db.version(1).stores({
      cards: 'id, name, updatedAt',
      saves: '++id, cardId, slotId, gameId, [gameId+slotId], [cardId+gameId+slotId], timestamp',
      avatars: 'id, cardId, name, updatedAt',
      assets: 'key, cardId, avatarId',
      trophies: '[gameId+trophyId], gameId, cardId, unlockedAt',
    });
  }

  /**
   * Fetch a record by primary key from the given store.
   * @param {string} store - Object store name.
   * @param {number|string|Array} key - Primary key.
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
   * Insert or replace a record in the store.
   * @param {string} store - Object store name.
   * @param {Record<string, any>} value - Record payload.
   * @returns {Promise<number|string>}
   */
  dbPut = async (store, value) => {
    return await this.db[store].put({ ...value });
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
   * @param {number|string|Array} id - Primary key.
   * @returns {Promise<void>}
   */
  dbRemove = async (store, id) => {
    return await this.db[store].delete(id);
  };
}
