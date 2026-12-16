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

export default class Database {
  /**
   * Database
   */
  constructor() {
    this.db = new Dexie('hyperspace');
    this.db.version(1).stores({
      saves: '++id, slotId, gameId, [gameId+slotId], timestamp',
    });
    this.db.version(2).stores({
      tileset: null,
      inventory: null,
      spirits: null,
      abilities: null,
      models: null,
      accounts: null,
      dht: null,
      msg: null,
      tmp: null,
      saves: '++id, slotId, gameId, [gameId+slotId], timestamp',
    });
  }

  /**
   * fetch value
   * @param {*} store
   * @param {*} key
   * @returns
   */
  dbGet = async (store, key) => {
    return await this.db[store].get(key);
  };

  /**
   * add key to db store and returns id
   * @param {*} store
   * @param {*} value
   * @returns
   */
  dbAdd = async (store, value) => {
    return await this.db[store].add({ ...value });
  };

  /**
   * update key to db store returns number of rows
   * @param {*} store
   * @param {*} id
   * @param {*} changes
   * @returns
   */
  dbUpdate = async (store, id, changes) => {
    return await this.db[store].update(id, { ...changes });
  };

  /**
   * update key to db store returns number of rows
   * @param {*} store
   * @param {*} id
   * @returns
   */
  dbRemove = async (store, id) => {
    return await this.db[store].delete(id);
  };
}
