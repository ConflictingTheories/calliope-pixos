/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import Item from '../inventory/Item.js';

const STAT_KEYS = ['HP', 'SP', 'ATK', 'DEF', 'INT', 'RES', 'HIT', 'SPD'];

/**
 * UnitDatabase - Manages Tactical RPG Party Roster, Classes, Equipment,
 * Aptitudes, Reincarnation, Mana, Prestige/Felonies, and derived combat stats.
 */
export default class UnitDatabase {
  constructor() {
    /** @type {Map<string, object>} */
    this.classes = new Map();
    /** @type {Array<object>} */
    this.party = [];
    /** @type {number} */
    this.hl = 10000; // Hell (currency)
    /** @type {number} */
    this.hospitalHealedTotal = 0;
    /** @type {number} */
    this.customerRank = 1;
    /** @type {object} */
    this.assemblyBills = {
      strongerEnemies: 0,
      shopRank: 1,
      tripleExpNext: false,
      bonusGaugeStart: 0,
    };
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
   * Creates or recruits a unit into the party roster.
   * @param {object} spec
   * @returns {object}
   */
  addUnit(spec) {
    const cls = this.classes.get(spec.classId) || {};
    const level = Math.max(1, Math.min(9999, spec.level ?? 1));
    const unit = {
      uid: spec.uid || `unit_${Date.now()}_${this.party.length + 1}`,
      name: spec.name || cls.name || spec.classId || 'Recruit',
      classId: spec.classId || 'fighter',
      sprite: spec.sprite || cls.sprite || 'hero',
      level,
      exp: spec.exp ?? 0,
      mana: spec.mana ?? 50,
      reincarnations: spec.reincarnations ?? 0,
      storedLevels: spec.storedLevels ?? 0,
      felonies: spec.felonies ?? 0,
      mv: spec.mv ?? cls.mv ?? 4,
      jm: spec.jm ?? cls.jm ?? 24, // 24 dm = 2.0 Z-units
      counter: spec.counter ?? cls.counter ?? 1,
      throwRange: spec.throwRange ?? cls.throwRange ?? 4,
      baseStats: {
        HP: 28,
        SP: 14,
        ATK: 16,
        DEF: 12,
        INT: 10,
        RES: 10,
        HIT: 14,
        SPD: 13,
        ...(cls.baseStats || {}),
        ...(spec.baseStats || {}),
      },
      aptitudes: {
        HP: 100,
        SP: 100,
        ATK: 100,
        DEF: 100,
        INT: 100,
        RES: 100,
        HIT: 100,
        SPD: 100,
        ...(cls.aptitudes || {}),
        ...(spec.aptitudes || {}),
      },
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
      equipped: [null, null, null, null], // [Weapon, Armor1, Armor2, Armor3]
      learnedSkills: Array.isArray(spec.learnedSkills)
        ? [...spec.learnedSkills]
        : Array.isArray(cls.startingSkills)
          ? [...cls.startingSkills]
          : ['normal_attack'],
    };

    if (Array.isArray(spec.equipped)) {
      for (let i = 0; i < 4; i++) {
        unit.equipped[i] = spec.equipped[i] ? Item.fromSerialized(spec.equipped[i]) : null;
      }
    }

    const derived = this.computeStats(unit);
    unit.currentHP = spec.currentHP ?? derived.HP;
    unit.currentSP = spec.currentSP ?? derived.SP;

    this.party.push(unit);
    return unit;
  }

  getUnit(uid) {
    return this.party.find(u => u.uid === uid) || null;
  }

  /**
   * Computes full Disgaea derived stats (Base * LevelGrowth * Aptitude + Equipment * Aptitude).
   * @param {object} unit
   * @returns {object}
   */
  computeStats(unit) {
    const lvFactor = 1 + (unit.level - 1) * 0.45;
    const equipTotals = {
      HP: 0,
      SP: 0,
      ATK: 0,
      DEF: 0,
      INT: 0,
      RES: 0,
      HIT: 0,
      SPD: 0,
      MV: 0,
      JM: 0,
    };

    for (const eq of unit.equipped || []) {
      if (!eq) continue;
      const eff =
        typeof eq.getEffectiveStats === 'function' ? eq.getEffectiveStats() : eq.stats || {};
      for (const [k, v] of Object.entries(eff)) {
        equipTotals[k] = (equipTotals[k] || 0) + (Number(v) || 0);
      }
    }

    const stats = {};
    for (const key of STAT_KEYS) {
      const base = unit.baseStats?.[key] ?? 10;
      const apt = (unit.aptitudes?.[key] ?? 100) / 100;
      const raw = Math.round(base * lvFactor * apt + (equipTotals[key] || 0) * apt);
      stats[key] = Math.max(1, raw);
    }
    stats.MV = (unit.mv ?? 4) + (equipTotals.MV || 0);
    stats.JM = (unit.jm ?? 24) + (equipTotals.JM || 0);
    return stats;
  }

  /**
   * Grants EXP & Mana to a unit, handling multi-level-ups up to 9999.
   * @param {string} uid
   * @param {number} expGain
   * @param {number} [manaGain=0]
   * @returns {{ levelsGained: number, newLevel: number }}
   */
  grantExp(uid, expGain, manaGain = 0) {
    const unit = this.getUnit(uid);
    if (!unit) return { levelsGained: 0, newLevel: 1 };
    const felonyMult = 1 + Math.min(300, unit.felonies || 0) * 0.01;
    unit.exp += Math.round(expGain * felonyMult);
    unit.mana += manaGain;

    let levelsGained = 0;
    while (unit.level < 9999) {
      const needed = this.expForNextLevel(unit.level);
      if (unit.exp >= needed) {
        unit.exp -= needed;
        unit.level++;
        levelsGained++;
      } else {
        break;
      }
    }
    if (levelsGained > 0) {
      const derived = this.computeStats(unit);
      unit.currentHP = derived.HP;
      unit.currentSP = derived.SP;
    }
    return { levelsGained, newLevel: unit.level };
  }

  expForNextLevel(level) {
    return Math.round(25 * Math.pow(level, 1.35));
  }

  /**
   * Reincarnates a unit back to Lv.1, banking storedLevels and boosting baseStats!
   */
  reincarnate(uid, newClassId = null, bonusPoints = 10) {
    const unit = this.getUnit(uid);
    if (!unit) return false;
    unit.storedLevels += unit.level;
    unit.reincarnations += 1;
    unit.level = 1;
    unit.exp = 0;
    if (newClassId && this.classes.has(newClassId)) {
      const cls = this.classes.get(newClassId);
      unit.classId = newClassId;
      unit.sprite = cls.sprite || unit.sprite;
      unit.aptitudes = { ...unit.aptitudes, ...(cls.aptitudes || {}) };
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

  serialize() {
    return {
      hl: this.hl,
      hospitalHealedTotal: this.hospitalHealedTotal,
      customerRank: this.customerRank,
      assemblyBills: { ...this.assemblyBills },
      party: this.party.map(u => ({
        ...u,
        equipped: u.equipped.map(eq =>
          eq && typeof eq.serialize === 'function' ? eq.serialize() : eq
        ),
      })),
    };
  }

  deserialize(data) {
    if (!data) return;
    if (typeof data.hl === 'number') this.hl = data.hl;
    if (typeof data.hospitalHealedTotal === 'number')
      this.hospitalHealedTotal = data.hospitalHealedTotal;
    if (typeof data.customerRank === 'number') this.customerRank = data.customerRank;
    if (data.assemblyBills) this.assemblyBills = { ...this.assemblyBills, ...data.assemblyBills };
    if (Array.isArray(data.party)) {
      this.party = [];
      for (const u of data.party) this.addUnit(u);
    }
  }
}
