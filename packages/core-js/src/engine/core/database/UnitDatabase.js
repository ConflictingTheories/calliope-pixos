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

import Item from '../inventory/Item.js';
import CharacterSheet from '../character/CharacterSheet.js';
import { resolveCharacterSchema } from '../character/CharacterSchema.js';

const LEGACY_STAT_KEYS = ['HP', 'SP', 'ATK', 'DEF', 'INT', 'RES', 'HIT', 'SPD'];
const LEGACY_EQUIP_SLOTS = ['weapon', 'armor_1', 'armor_2', 'armor_3'];

/**
 * Creates default unit schema.
 * @returns {Record<string, any>}
 */
function createDefaultUnitSchema() {
  const base = resolveCharacterSchema('classic-rpg');
  return {
    ...base,
    preset: 'tactical-unit',
    label: 'Tactical Unit',
    levelScaling: 0.45,
    equipmentSlots: LEGACY_EQUIP_SLOTS.map(id => ({ id, label: id, categories: [] })),
    stats: [
      { id: 'HP', label: 'HP', default: 28, min: 1 },
      { id: 'SP', label: 'SP', default: 14, min: 1 },
      { id: 'ATK', label: 'ATK', default: 16, min: 1 },
      { id: 'DEF', label: 'DEF', default: 12, min: 1 },
      { id: 'INT', label: 'INT', default: 10, min: 1 },
      { id: 'RES', label: 'RES', default: 10, min: 1 },
      { id: 'HIT', label: 'HIT', default: 14, min: 1 },
      { id: 'SPD', label: 'SPD', default: 13, min: 1 },
      { id: 'MV', label: 'MV', default: 4, min: 1 },
      { id: 'JM', label: 'JM', default: 24, min: 0 },
    ],
    resources: [
      { id: 'HP', label: 'HP', maxStat: 'HP' },
      { id: 'SP', label: 'SP', maxStat: 'SP' },
    ],
  };
}

/**
 * UnitDatabase - Schema-driven party roster facade backed by `CharacterSheet`.
 * All entity stat derivation, multipliers, equipment, statuses, and serialization
 * flow through the unified `CharacterSheet` / `CharacterSchema` pipeline.
 */
export default class UnitDatabase {
  /**
   * @param {object|string|null} [schema=null] - Optional project character schema (`data/character-schema.json`)
   * @param {import('../character/CharacterManager.js').default|null} [characterManager=null]
   */
  constructor(schema = null, characterManager = null) {
    this.schema = schema ? resolveCharacterSchema(schema) : createDefaultUnitSchema();
    /** @type {import('../character/CharacterManager.js').default|null} */
    this.characterManager = characterManager;
    /** @type {Map<string, object>} */
    this.classes = new Map();
    /** @type {Map<string, CharacterSheet>} */
    this.sheets = new Map();
    /** @type {Array<object>} */
    this.party = [];
    /** @type {number} General-purpose game currency balance */
    this.currency = 10000;
    /** @type {object} Game-defined global modifiers and progression flags */
    this.modifiers = {};
  }

  /**
   * Updates the character schema used by all newly created and existing roster sheets.
   * @param {object|string} schemaOrPreset
   */
  setSchema(schemaOrPreset) {
    this.schema = resolveCharacterSchema(schemaOrPreset);
    for (const sheet of this.sheets.values()) {
      sheet.schema = this.schema;
    }
  }

  /**
   * Attaches a `CharacterManager` so roster units stay synchronized with world character sheets.
   * @param {import('../character/CharacterManager.js').default|null} manager
   */
  attachCharacterManager(manager) {
    this.characterManager = manager;
    if (manager) {
      for (const [uid, sheet] of this.sheets.entries()) {
        if (!manager.characters.has(uid)) {
          manager.characters.set(uid, sheet);
        }
      }
    }
  }

  /**
   * Registers class templates (e.g., from data/classes.json).
   * @param {Array<object>|object} classDefs
   */
  registerClasses(classDefs) {
    const list = Array.isArray(classDefs) ? classDefs : Object.values(classDefs || {});
    for (const c of list) {
      if (c && c.id) this.classes.set(c.id, c);
    }
  }

  /**
   * Synchronizes mutable legacy unit fields into its backing `CharacterSheet`.
   * @param {object} unit
   * @returns {CharacterSheet}
   */
  _syncUnitToSheet(unit) {
    let sheet = unit.sheet || this.sheets.get(unit.uid);
    if (!sheet) {
      sheet = new CharacterSheet(
        {
          id: unit.uid,
          name: unit.name,
          classId: unit.classId,
          level: unit.level,
          exp: unit.exp,
          levelScaling: unit.levelScaling ?? this.schema.levelScaling ?? 0.45,
          sprite: unit.sprite,
          stats: { ...unit.baseStats, MV: unit.mv ?? 4, JM: unit.jm ?? 24 },
          statMultipliers: { ...(unit.statMultipliers || {}) },
          skills: unit.learnedSkills || [],
        },
        this.schema
      );
      unit.sheet = sheet;
      this.sheets.set(unit.uid, sheet);
    }

    sheet.name = unit.name;
    sheet.classId = unit.classId;
    sheet.level = unit.level;
    sheet.exp = unit.exp;
    sheet.sprite = unit.sprite;
    sheet.baseStats = {
      ...sheet.baseStats,
      ...(unit.baseStats || {}),
      MV: unit.mv ?? sheet.baseStats.MV ?? 4,
      JM: unit.jm ?? sheet.baseStats.JM ?? 24,
    };
    sheet.statMultipliers = { ...(unit.statMultipliers || {}) };
    sheet.skills = Array.isArray(unit.learnedSkills) ? [...unit.learnedSkills] : [];

    // Sync legacy 4-slot equipped array into named schema equipment slots
    for (let i = 0; i < LEGACY_EQUIP_SLOTS.length; i++) {
      const slotId = LEGACY_EQUIP_SLOTS[i];
      const eq = Array.isArray(unit.equipped) ? unit.equipped[i] : null;
      sheet.equipment[slotId] = eq ? (eq instanceof Item ? eq : Item.fromSerialized(eq)) : null;
    }

    return sheet;
  }

  /**
   * Creates or recruits a unit into the party roster, backed by a unified `CharacterSheet`.
   * @param {object} spec
   * @returns {object}
   */
  addUnit(spec) {
    const cls = this.classes.get(spec.classId) || {};
    const level = Math.max(1, Math.min(9999, spec.level ?? 1));
    const uid = spec.uid || spec.id || `unit_${Date.now()}_${this.party.length + 1}`;

    const baseStats = {
      HP: 28,
      SP: 14,
      ATK: 16,
      DEF: 12,
      INT: 10,
      RES: 10,
      HIT: 14,
      SPD: 13,
      ...(cls.baseStats || {}),
      ...(spec.baseStats || spec.stats || {}),
    };

    const statMultipliers = {
      HP: 100,
      SP: 100,
      ATK: 100,
      DEF: 100,
      INT: 100,
      RES: 100,
      HIT: 100,
      SPD: 100,
      ...(cls.statMultipliers || cls.aptitudes || {}),
      ...(spec.statMultipliers || spec.aptitudes || {}),
    };

    const equipped = [null, null, null, null];
    if (Array.isArray(spec.equipped)) {
      for (let i = 0; i < 4; i++) {
        equipped[i] = spec.equipped[i] ? Item.fromSerialized(spec.equipped[i]) : null;
      }
    }

    const mv = spec.mv ?? cls.mv ?? 4;
    const jm = spec.jm ?? cls.jm ?? 24;
    const learnedSkills = Array.isArray(spec.learnedSkills)
      ? [...spec.learnedSkills]
      : Array.isArray(cls.startingSkills)
        ? [...cls.startingSkills]
        : ['normal_attack'];

    const sheet =
      spec.sheet instanceof CharacterSheet
        ? spec.sheet
        : spec.sheetData
          ? CharacterSheet.deserialize(spec.sheetData, this.schema)
          : new CharacterSheet(
              {
                id: uid,
                name: spec.name || cls.name || spec.classId || 'Recruit',
                classId: spec.classId || 'fighter',
                level,
                exp: spec.exp ?? 0,
                levelScaling: spec.levelScaling ?? this.schema.levelScaling ?? 0.45,
                sprite: spec.sprite || cls.sprite || 'hero',
                stats: { ...baseStats, MV: mv, JM: jm },
                statMultipliers,
                statModifiers: spec.statModifiers || [],
                skills: learnedSkills,
                statuses: spec.statuses || [],
                appearance: spec.appearance,
                rigProfile: spec.rigProfile,
              },
              this.schema
            );

    const unit = {
      uid,
      name: sheet.name,
      classId: spec.classId || 'fighter',
      sprite: sheet.sprite || 'hero',
      level,
      exp: spec.exp ?? 0,
      levelScaling: sheet.levelScaling,
      resourcePoints: spec.resourcePoints ?? spec.mana ?? 50,
      prestigeCount: spec.prestigeCount ?? 0,
      storedLevels: spec.storedLevels ?? 0,
      expBonusPercent: spec.expBonusPercent ?? 0,
      mv,
      jm,
      counter: spec.counter ?? cls.counter ?? 1,
      throwRange: spec.throwRange ?? cls.throwRange ?? 4,
      baseStats,
      statMultipliers,
      weaponMastery: {
        sword: 'C',
        fist: 'C',
        spear: 'C',
        bow: 'C',
        gun: 'C',
        axe: 'C',
        staff: 'C',
        ...(cls.weaponMastery || {}),
        ...(spec.weaponMastery || {}),
      },
      equipped,
      learnedSkills,
      sheet,
    };

    this.sheets.set(uid, sheet);
    this._syncUnitToSheet(unit);

    if (this.characterManager) {
      this.characterManager.characters.set(uid, sheet);
    }

    const derived = this.computeStats(unit);
    unit.currentHP = spec.currentHP ?? derived.HP;
    unit.currentSP = spec.currentSP ?? derived.SP;
    sheet.resources.HP = unit.currentHP;
    sheet.resources.SP = unit.currentSP;

    this.party.push(unit);
    return unit;
  }

  /**
   * Gets unit.
   * @param {string} uid - Uid.
   * @returns {null}
   */
  getUnit(uid) {
    return this.party.find(u => u.uid === uid) || null;
  }

  /**
   * Gets sheet.
   * @param {string} uid - Uid.
   * @returns {null}
   */
  getSheet(uid) {
    return this.sheets.get(uid) || null;
  }

  /**
   * Computes derived stats via the unified `CharacterSheet.getDerivedStats()` pipeline.
   * @param {object} unit
   * @returns {object}
   */
  computeStats(unit) {
    const sheet = this._syncUnitToSheet(unit);
    const derived = sheet.getDerivedStats();
    for (const key of LEGACY_STAT_KEYS) {
      if (derived[key] !== undefined) {
        derived[key] = Math.max(1, derived[key]);
      }
    }
    return derived;
  }

  /**
   * Grants EXP and optional resource points to a unit, delegating level progression to `CharacterSheet`.
   * @param {string} uid
   * @param {number} expGain
   * @param {number} [resourceGain=0]
   * @returns {{ levelsGained: number, newLevel: number }}
   */
  grantExp(uid, expGain, resourceGain = 0) {
    const unit = this.getUnit(uid);
    if (!unit) return { levelsGained: 0, newLevel: 1 };
    const sheet = this._syncUnitToSheet(unit);
    unit.resourcePoints += resourceGain;

    const result = sheet.grantExp(expGain, {
      bonusPercent: unit.expBonusPercent || 0,
      expCurve: lv => this.expForNextLevel(lv),
    });

    unit.level = sheet.level;
    unit.exp = sheet.exp;
    if (result.levelsGained > 0) {
      const derived = this.computeStats(unit);
      unit.currentHP = derived.HP;
      unit.currentSP = derived.SP;
    }
    return result;
  }

  /**
   * Handles exp for next level.
   * @param {number} level - Level.
   * @returns {number}
   */
  expForNextLevel(level) {
    return Math.round(25 * Math.pow(level, 1.35));
  }

  /**
   * Resets a unit to Lv.1 (prestige/class-change), banking storedLevels and boosting baseStats.
   * @param {string} uid - Uid.
   * @param {string} [newClassId] - New class ID.
   * @param {number} [bonusPoints] - Bonus points.
   * @returns {boolean}
   */
  prestigeReset(uid, newClassId = null, bonusPoints = 10) {
    const unit = this.getUnit(uid);
    if (!unit) return false;
    unit.storedLevels += unit.level;
    unit.prestigeCount += 1;
    unit.level = 1;
    unit.exp = 0;
    if (newClassId && this.classes.has(newClassId)) {
      const cls = this.classes.get(newClassId);
      unit.classId = newClassId;
      unit.sprite = cls.sprite || unit.sprite;
      unit.statMultipliers = {
        ...unit.statMultipliers,
        ...(cls.statMultipliers || cls.aptitudes || {}),
      };
    }
    const perStat = Math.max(1, Math.floor(bonusPoints / 4));
    unit.baseStats.ATK += perStat;
    unit.baseStats.INT += perStat;
    unit.baseStats.DEF += perStat;
    unit.baseStats.SPD += perStat;
    const derived = this.computeStats(unit);
    unit.currentHP = derived.HP;
    unit.currentSP = derived.SP;
    return true;
  }

  /**
   * Handles serialize.
   * @returns {{ schema: Record<string, any>, currency: any, modifiers: Record<string, any>, party: any }}
   */
  serialize() {
    return {
      schema: this.schema,
      currency: this.currency,
      modifiers: { ...this.modifiers },
      party: this.party.map(u => {
        const sheet = this._syncUnitToSheet(u);
        const legacyFields = { ...u };
        delete legacyFields.sheet;
        return {
          ...legacyFields,
          equipped: u.equipped.map(eq =>
            eq && typeof eq.serialize === 'function' ? eq.serialize() : eq
          ),
          sheetData: sheet.serialize(),
        };
      }),
    };
  }

  /**
   * Handles deserialize.
   * @param {{ schema?: Record<string, any>, currency?: any, modifiers?: any, party?: any }} data - Data.
   */
  deserialize(data) {
    if (!data) return;
    if (data.schema) this.setSchema(data.schema);
    if (typeof data.currency === 'number') this.currency = data.currency;
    if (data.modifiers && typeof data.modifiers === 'object') {
      this.modifiers = { ...this.modifiers, ...data.modifiers };
    }
    if (Array.isArray(data.party)) {
      this.party = [];
      this.sheets.clear();
      for (const u of data.party) this.addUnit(u);
    }
  }
}
