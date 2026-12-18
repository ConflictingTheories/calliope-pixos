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
 * Canonical read-only content tables authored in Studio's RPG Database Editor
 * and packaged inside `.pxz` cartridges (or layered `.pxpack` mod overlays).
 */
export const CONTENT_TABLE_PATHS = Object.freeze({
  flags: 'data/flags.json',
  stateSchema: 'data/state-schema.json',
  objects: 'data/objects.json',
  stages: 'data/stages.json',
  items: 'data/items.json',
  outfits: 'data/outfits.json',
  classes: 'data/classes.json',
  skills: 'data/skills.json',
  statuses: 'data/statuses.json',
  factions: 'data/factions.json',
});

/**
 * ContentDatabase — Single read-only catalog for all authored game data tables
 * (`data/*.json`, `data/character-schema.json`, and `characters/*.json`).
 *
 * Parses each table once at cartridge boot, supports layered `.pxpack` mod/remix
 * overlays by entry ID, and hydrates `StateRegistry`, `CharacterManager`, and
 * `UnitDatabase` without duplicate JSON parsing.
 */
export default class ContentDatabase {
  constructor() {
    /** @type {Record<string, Map<string, object>>} */
    this.tables = {};
    for (const key of Object.keys(CONTENT_TABLE_PATHS)) {
      this.tables[key] = new Map();
    }
    /** @type {object|string|null} */
    this.characterSchema = null;
    /** @type {Map<string, object>} */
    this.characters = new Map();
    /** @type {string[]} */
    this.appliedOverlays = [];
  }

  /**
   * Resets all loaded content tables and overlays.
   */
  clear() {
    for (const map of Object.values(this.tables)) {
      map.clear();
    }
    this.characterSchema = null;
    this.characters.clear();
    this.appliedOverlays = [];
  }

  /**
   * Normalizes a parsed JSON table (array or keyed object) into an array of records.
   * @param {any} raw
   * @param {string} tableKey
   * @returns {object[]}
   */
  _normalizeRows(raw, tableKey) {
    if (Array.isArray(raw)) return raw;
    if (raw && typeof raw === 'object') {
      if (Array.isArray(raw[tableKey])) return raw[tableKey];
      return Object.values(raw).filter(v => v && typeof v === 'object');
    }
    return [];
  }

  /**
   * Loads base tables from plain JS objects/arrays (replaces existing content).
   * @param {Record<string, any>} [bundle]
   * @returns {ContentDatabase}
   */
  loadTables(bundle = {}) {
    this.clear();
    return this.applyOverlay(bundle, 'base');
  }

  /**
   * Applies a layered mod/episode/remix overlay on top of existing tables.
   * Matching IDs are merged/overridden; new IDs are added.
   * @param {Record<string, any>} [bundle]
   * @param {string} [overlayId]
   * @returns {ContentDatabase}
   */
  applyOverlay(bundle = {}, overlayId = 'overlay') {
    if (!bundle || typeof bundle !== 'object') return this;
    for (const key of Object.keys(CONTENT_TABLE_PATHS)) {
      if (bundle[key] === undefined) continue;
      const rows = this._normalizeRows(bundle[key], key);
      const map = this.tables[key];
      for (const row of rows) {
        if (!row || typeof row !== 'object' || !row.id) continue;
        const prev = map.get(row.id);
        map.set(row.id, prev ? { ...prev, ...row } : { ...row });
      }
    }
    if (bundle.characterSchema) {
      this.characterSchema = bundle.characterSchema;
    }
    if (bundle.characters) {
      const charList = Array.isArray(bundle.characters)
        ? bundle.characters
        : Object.values(bundle.characters);
      for (const doc of charList) {
        if (!doc || typeof doc !== 'object' || !doc.id) continue;
        const prev = this.characters.get(doc.id);
        this.characters.set(doc.id, prev ? { ...prev, ...doc } : { ...doc });
      }
    }
    if (overlayId && !this.appliedOverlays.includes(overlayId)) {
      this.appliedOverlays.push(overlayId);
    }
    return this;
  }

  /**
   * Reads all 10 `data/*.json` tables, `data/character-schema.json`, and
   * `characters/*.json` from a JSZip-compatible archive.
   * @param {object} zip
   * @param {{ overlay?: boolean, overlayId?: string }} [options]
   * @returns {Promise<ContentDatabase>}
   */
  async loadFromZip(zip, { overlay = false, overlayId = 'base' } = {}) {
    if (!zip || typeof zip.file !== 'function') return this;

    const readJson = async filePath => {
      try {
        const entry = zip.file(filePath);
        if (!entry || typeof entry.async !== 'function') return null;
        return JSON.parse(await entry.async('string'));
      } catch {
        return null;
      }
    };

    const keys = Object.keys(CONTENT_TABLE_PATHS);
    const results = await Promise.all([
      ...keys.map(k => readJson(CONTENT_TABLE_PATHS[k])),
      readJson('data/character-schema.json'),
    ]);

    const bundle = {};
    keys.forEach((k, idx) => {
      if (results[idx] !== null) bundle[k] = results[idx];
    });
    const schemaJson = results[keys.length];
    if (schemaJson) bundle.characterSchema = schemaJson;

    const charDocs = [];
    if (zip.files && typeof zip.files === 'object') {
      const charPaths = Object.keys(zip.files)
        .filter(p => /^characters\/[^/]+\.json$/i.test(p) && !zip.files[p]?.dir)
        .sort();
      const loadedChars = await Promise.all(charPaths.map(p => readJson(p)));
      for (const doc of loadedChars) {
        if (doc && doc.id) charDocs.push(doc);
      }
    } else {
      const entries = zip.file(/^characters\/[^/]+\.json$/i);
      if (Array.isArray(entries)) {
        for (const entry of entries) {
          try {
            const doc = JSON.parse(await entry.async('string'));
            if (doc && doc.id) charDocs.push(doc);
          } catch {
            // Skip malformed character JSON
          }
        }
      }
    }
    if (charDocs.length > 0) bundle.characters = charDocs;

    if (overlay) {
      return this.applyOverlay(bundle, overlayId);
    }
    return this.loadTables(bundle);
  }

  /**
   * Convenience wrapper to layer a `.pxpack` mod/expansion zip over base content.
   * @param {object} zip
   * @param {string} [overlayId]
   * @returns {Promise<ContentDatabase>}
   */
  async loadOverlayFromZip(zip, overlayId = 'mod') {
    return this.loadFromZip(zip, { overlay: true, overlayId });
  }

  /**
   * Hydrates `StateRegistry`, `CharacterManager`, and `UnitDatabase` from the
   * parsed content tables in one pass (eliminating duplicate file reads).
   * @param {object} engine
   * @param {object} [world]
   */
  hydrateEngine(engine, world = null) {
    const targetWorld = world || engine?.spritz?.world || null;

    if (engine?.stateRegistry?.loadTables) {
      engine.stateRegistry.loadTables({
        flags: this.listEntries('flags'),
        objects: this.listEntries('objects'),
        items: this.listEntries('items'),
        saveBindings: this.listEntries('stateSchema'),
      });
    }

    const charMgr = targetWorld?.characters || null;
    if (charMgr) {
      if (this.characterSchema) charMgr.setSchema?.(this.characterSchema);
      const items = this.listEntries('items');
      if (items.length > 0) charMgr.registerItems?.(items);
      const statuses = this.listEntries('statuses');
      if (statuses.length > 0) charMgr.registerStatuses?.(statuses);
      for (const doc of this.characters.values()) {
        charMgr.createCharacter?.(doc);
      }
    }

    const unitDb = engine?.unitDatabase || null;
    if (unitDb) {
      if (this.characterSchema) unitDb.setSchema?.(this.characterSchema);
      const classes = this.listEntries('classes');
      if (classes.length > 0) unitDb.registerClasses?.(classes);
      if (charMgr) unitDb.attachCharacterManager?.(charMgr);
    }
  }

  /**
   * Returns the Map for a named content table.
   * @param {string} tableName
   * @returns {Map<string, object>}
   */
  getTable(tableName) {
    return this.tables[tableName] || new Map();
  }

  /**
   * Returns a single entry by ID from the given table.
   * @param {string} tableName
   * @param {string} id
   * @returns {object|null}
   */
  getEntry(tableName, id) {
    return this.tables[tableName]?.get(id) || null;
  }

  /**
   * Returns all entries in a table as an array.
   * @param {string} tableName
   * @returns {object[]}
   */
  listEntries(tableName) {
    const map = this.tables[tableName];
    return map ? Array.from(map.values()) : [];
  }
}
