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

import CharacterSheet from './CharacterSheet.js';
import { resolveCharacterSchema } from './CharacterSchema.js';

/**
 * CharacterManager - Registry and lifecycle coordinator for game characters,
 * item/status catalogs, and live sprite layer synchronization.
 */
export default class CharacterManager {
  /**
   * @param {object|null} [world=null]
   * @param {string|object} [schema='classic-rpg']
   */
  constructor(world = null, schema = 'classic-rpg') {
    this.world = world;
    this.schema = resolveCharacterSchema(schema);
    /** @type {Map<string, object>} */
    this.itemCatalog = new Map();
    /** @type {Map<string, object>} */
    this.statusCatalog = new Map();
    /** @type {Map<string, CharacterSheet>} */
    this.characters = new Map();
    /** @type {Map<string, object>} */
    this.spriteBindings = new Map();

    for (const st of this.schema.statuses || []) {
      if (st && st.id) this.statusCatalog.set(st.id, st);
    }
  }

  /**
   * Sets schema.
   * @param {*} schemaOrPreset - Schema or preset.
   */
  setSchema(schemaOrPreset) {
    this.schema = resolveCharacterSchema(schemaOrPreset);
    for (const st of this.schema.statuses || []) {
      if (st && st.id) this.statusCatalog.set(st.id, st);
    }
    for (const sheet of this.characters.values()) {
      sheet.schema = this.schema;
      for (const st of this.schema.statuses || []) {
        sheet.statuses.registerTemplate(st);
      }
    }
  }

  /**
   * Registers items.
   * @param {Array} [items] - Items.
   */
  registerItems(items = []) {
    const list = Array.isArray(items) ? items : Object.values(items || {});
    for (const item of list) {
      if (!item || !item.id) continue;
      this.itemCatalog.set(item.id, item);
      for (const sheet of this.characters.values()) {
        sheet.itemCatalog.set(item.id, item);
        sheet.inventory.registerItem(item);
      }
    }
  }

  /**
   * Registers statuses.
   * @param {Array} [statuses] - Statuses.
   */
  registerStatuses(statuses = []) {
    const list = Array.isArray(statuses) ? statuses : Object.values(statuses || {});
    for (const st of list) {
      if (!st || !st.id) continue;
      this.statusCatalog.set(st.id, st);
      for (const sheet of this.characters.values()) {
        sheet.statuses.registerTemplate(st);
      }
    }
  }

  /**
   * Creates or replaces a character sheet in the manager.
   * @param {object} spec
   * @returns {CharacterSheet}
   */
  createCharacter(spec = {}) {
    const sheet = new CharacterSheet(spec, this.schema, this.itemCatalog, changedSheet => {
      const boundSprite = this.spriteBindings.get(changedSheet.id);
      if (boundSprite) {
        changedSheet.syncToSprite(boundSprite);
      }
    });
    for (const st of this.statusCatalog.values()) {
      sheet.statuses.registerTemplate(st);
    }
    this.characters.set(sheet.id, sheet);
    return sheet;
  }

  /**
   * Gets character.
   * @param {string} charId - Char ID.
   * @returns {*|null}
   */
  getCharacter(charId) {
    return this.characters.get(charId) || null;
  }

  /**
   * Removes character.
   * @param {string} charId - Char ID.
   * @returns {boolean}
   */
  removeCharacter(charId) {
    this.spriteBindings.delete(charId);
    return this.characters.delete(charId);
  }

  /**
   * Binds a CharacterSheet to a live Sprite so every equipment, appearance,
   * or status mutation automatically updates the sprite's visual overlay stack.
   * @param {string} charId
   * @param {import('../scene/Sprite.js').default} sprite
   * @returns {Promise<boolean>}
   */
  async bindSprite(charId, sprite) {
    const sheet = this.characters.get(charId);
    if (!sheet || !sprite) return false;
    this.spriteBindings.set(charId, sprite);
    await sheet.syncToSprite(sprite);
    return true;
  }

  /**
   * Loads `data/character-schema.json`, `data/items.json`, `data/statuses.json`,
   * and any `characters/*.json` from an active zip/loader.
   * @param {object} zipOrLoader
   */
  /**
   * Loads from ZIP.
   * @param {*} zipOrLoader - ZIP or loader.
   * @returns {Promise<void>}
   */
  async loadFromZip(zipOrLoader) {
    if (!zipOrLoader || typeof zipOrLoader.file !== 'function') return;
    const readJson = async path => {
      try {
        const entry = zipOrLoader.file(path);
        if (!entry || typeof entry.async !== 'function') return null;
        return JSON.parse(await entry.async('string'));
      } catch {
        return null;
      }
    };

    const schemaJson = await readJson('data/character-schema.json');
    if (schemaJson) this.setSchema(schemaJson);

    const itemsJson = await readJson('data/items.json');
    if (itemsJson) this.registerItems(itemsJson);

    const statusesJson = await readJson('data/statuses.json');
    if (statusesJson) this.registerStatuses(statusesJson);

    if (zipOrLoader.files && typeof zipOrLoader.files === 'object') {
      const charPaths = Object.keys(zipOrLoader.files).filter(
        p => p.startsWith('characters/') && p.endsWith('.json')
      );
      for (const p of charPaths) {
        const doc = await readJson(p);
        if (doc && doc.id) {
          this.createCharacter(doc);
        }
      }
    }
  }

  /**
   * Executes tick turn all.
   * @returns {Record<string, any>}
   */
  tickTurnAll() {
    const results = {};
    for (const [id, sheet] of this.characters.entries()) {
      results[id] = sheet.tickTurn();
    }
    return results;
  }

  /**
   * Executes tick time all.
   * @param {*} dtSec - Dt sec.
   */
  tickTimeAll(dtSec) {
    for (const sheet of this.characters.values()) {
      sheet.tickTime(dtSec);
    }
  }

  /**
   * Executes serialize.
   * @returns {{ schema: Record<string, any>, characters: Record<string, any> }}
   */
  serialize() {
    const chars = {};
    for (const [id, sheet] of this.characters.entries()) {
      chars[id] = sheet.serialize();
    }
    return {
      schema: this.schema,
      characters: chars,
    };
  }

  /**
   * Executes deserialize.
   * @param {{ schema?: Record<string, any>, characters?: any }} [data] - Data.
   */
  deserialize(data = {}) {
    if (data.schema) this.setSchema(data.schema);
    this.characters.clear();
    if (data.characters && typeof data.characters === 'object') {
      for (const [id, charData] of Object.entries(data.characters)) {
        const sheet = CharacterSheet.deserialize(
          charData,
          this.schema,
          this.itemCatalog,
          changedSheet => {
            const bound = this.spriteBindings.get(changedSheet.id);
            if (bound) changedSheet.syncToSprite(bound);
          }
        );
        this.characters.set(id, sheet);
      }
    }
  }
}
