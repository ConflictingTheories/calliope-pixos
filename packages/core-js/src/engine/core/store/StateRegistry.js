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

/**
 * StateRegistry — Universal game/spritz state database runtime.
 *
 * Loads `data/flags.json`, `data/objects.json`, `data/items.json`, and
 * `data/state-schema.json` from a `.pxz` spritz package, seeds default flags
 * into `engine.store`, tracks live object/entity states by ID, and binds
 * cleanly to `SaveManager` for deterministic save/load persistence.
 */
export default class StateRegistry {
  /**
   * Creates a new StateRegistry instance.
   * @param {GLEngine} [engine] - Engine.
   */
  constructor(engine = null) {
    this.engine = engine;
    this.flags = new Map(); // id -> flag definition
    this.objects = new Map(); // id -> object definition
    this.items = new Map(); // id -> item/collectible definition
    this.saveBindings = []; // entries from data/state-schema.json
    this.objectStates = new Map(); // id -> mutable runtime state object
  }

  /**
   * Clears the current state.
   */
  clear() {
    this.flags.clear();
    this.objects.clear();
    this.items.clear();
    this.saveBindings = [];
    this.objectStates.clear();
  }

  /**
   * Load registry tables from plain arrays/objects (useful in tests and direct boot).
   * @param {{ flags?: Array, objects?: Array, items?: Array, saveBindings?: Array }} [options] - Options object.
   * @returns {StateRegistry}
   */
  loadTables({ flags = [], objects = [], items = [], saveBindings = [] } = {}) {
    this.clear();

    for (const def of Array.isArray(flags) ? flags : []) {
      if (!def?.id) continue;
      this.flags.set(def.id, def);
      // Seed default value into engine.store if not already set
      if (this.engine?.store?.set && !this.engine.store.has?.(def.id)) {
        if (def.defaultValue !== undefined) {
          this.engine.store.set(def.id, def.defaultValue);
        }
      }
    }

    for (const def of Array.isArray(objects) ? objects : []) {
      if (!def?.id) continue;
      this.objects.set(def.id, def);
      const initial =
        def.defaultState && typeof def.defaultState === 'object'
          ? JSON.parse(JSON.stringify(def.defaultState))
          : { active: true };
      this.objectStates.set(def.id, initial);
    }

    for (const def of Array.isArray(items) ? items : []) {
      if (!def?.id) continue;
      this.items.set(def.id, def);
    }

    this.saveBindings = Array.isArray(saveBindings) ? [...saveBindings] : [];
    return this;
  }

  /**
   * Load registry JSON files from a JSZip-like package archive (`zip.file(path)`).
   * @param {JSZip} zip - ZIP.
   * @returns {Promise<StateRegistry>}
   */
  async loadFromZip(zip) {
    if (!zip || typeof zip.file !== 'function') return this;
    const readJson = async path => {
      try {
        const entry = zip.file(path);
        if (!entry || typeof entry.async !== 'function') return [];
        const parsed = JSON.parse(await entry.async('string'));
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    };
    const [flags, objects, items, saveBindings] = await Promise.all([
      readJson('data/flags.json'),
      readJson('data/objects.json'),
      readJson('data/items.json'),
      readJson('data/state-schema.json'),
    ]);
    return this.loadTables({ flags, objects, items, saveBindings });
  }

  /**
   * Gets flag def.
   * @param {string} id - ID.
   * @returns {*|null}
   */
  getFlagDef(id) {
    return this.flags.get(id) || null;
  }

  /**
   * Gets object def.
   * @param {string} id - ID.
   * @returns {*|null}
   */
  getObjectDef(id) {
    return this.objects.get(id) || null;
  }

  /**
   * Gets item def.
   * @param {string} id - ID.
   * @returns {*|null}
   */
  getItemDef(id) {
    return this.items.get(id) || null;
  }

  /**
   * Gets save bindings.
   * @returns {Array<any>}
   */
  getSaveBindings() {
    return [...this.saveBindings];
  }

  /**
   * Gets object state.
   * @param {string} id - ID.
   * @returns {*|null}
   */
  getObjectState(id) {
    return this.objectStates.get(id) || null;
  }

  /**
   * Sets object state.
   * @param {string} id - ID.
   * @param {*} patch - Patch.
   * @returns {*|null}
   */
  setObjectState(id, patch) {
    if (!id) return null;
    const cur = this.objectStates.get(id) || {};
    const next =
      patch && typeof patch === 'object' ? { ...cur, ...patch } : { ...cur, value: patch };
    this.objectStates.set(id, next);
    return next;
  }

  /**
   * Produces a deterministic, save-ready snapshot of persisted object states
   * and bound flags/counters according to `data/state-schema.json` and per-entry
   * `persistInSave` flags.
   * @returns {{ flags: Record<string, any>, objects: Record<string, any>, bindingCount: number }}
   */
  serializeForSave() {
    const persistedObjects = {};
    for (const [id, state] of this.objectStates.entries()) {
      const def = this.objects.get(id);
      if (def && def.persistInSave === false) continue;
      persistedObjects[id] = JSON.parse(JSON.stringify(state));
    }

    const persistedFlags = {};
    const storeAll = this.engine?.store?.all ? this.engine.store.all() : {};
    for (const [k, v] of Object.entries(storeAll || {})) {
      const def = this.flags.get(k);
      if (def && (def.persistInSave === false || def.scope === 'session')) continue;
      persistedFlags[k] = v;
    }

    return {
      flags: persistedFlags,
      objects: persistedObjects,
      bindingCount: this.saveBindings.length,
    };
  }

  /**
   * Restores object states and persisted flags from a saved snapshot.
   * @param {Object} [snapshot] - Snapshot.
   */
  restoreFromSave(snapshot = {}) {
    if (!snapshot || typeof snapshot !== 'object') return;
    if (snapshot.objects && typeof snapshot.objects === 'object') {
      for (const [id, state] of Object.entries(snapshot.objects)) {
        this.objectStates.set(id, JSON.parse(JSON.stringify(state)));
      }
    }
    if (snapshot.flags && typeof snapshot.flags === 'object' && this.engine?.store?.set) {
      for (const [k, v] of Object.entries(snapshot.flags)) {
        this.engine.store.set(k, v);
      }
    }
  }
}
