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

import Inventory from '../inventory/Inventory.js';
import Item from '../inventory/Item.js';
import StatusManager from './StatusManager.js';
import {
  getEquipSlotDef,
  isItemAllowedInEquipSlot,
  resolveCharacterSchema,
} from './CharacterSchema.js';

/**
 * CharacterSheet - Unified runtime character model combining appearance layers,
 * equipment slots, inventory, derived stats, resources, and status effects.
 */
export default class CharacterSheet {
  /**
   * @param {object} [spec={}]
   * @param {object|null} [schema=null]
   * @param {Map<string, object>|object|null} [itemCatalog=null]
   * @param {function(CharacterSheet): void} [onChange=null]
   */
  constructor(spec = {}, schema = null, itemCatalog = null, onChange = null) {
    this.schema = resolveCharacterSchema(schema || 'classic-rpg');
    this.itemCatalog =
      itemCatalog instanceof Map ? itemCatalog : new Map(Object.entries(itemCatalog || {}));
    this._onChange = onChange;

    this.id = spec.id || `char_${Date.now()}`;
    this.name = spec.name || 'Hero';
    this.title = spec.title || '';
    this.description = spec.description || '';
    this.classId = spec.classId || '';
    this.level = Math.max(1, Number(spec.level) || 1);
    this.exp = Math.max(0, Number(spec.exp) || 0);
    this.levelScaling =
      spec.levelScaling !== undefined
        ? Number(spec.levelScaling)
        : this.schema.levelScaling !== undefined
          ? Number(this.schema.levelScaling)
          : 0.1;
    this.statMultipliers = spec.statMultipliers ? { ...spec.statMultipliers } : {};
    this.statModifiers = Array.isArray(spec.statModifiers)
      ? spec.statModifiers.map(m => ({ ...m }))
      : [];
    this.sprite = spec.sprite || null;
    this.portraitSrc = spec.portraitSrc || null;
    this.rigProfile = spec.rigProfile ? { ...spec.rigProfile } : null;
    this.role = spec.role || null;
    this.playability = spec.playability ? { ...spec.playability } : null;
    this.customization = spec.customization ? { ...spec.customization } : null;
    this.skills = Array.isArray(spec.skills) ? [...spec.skills] : [];
    this.tags = Array.isArray(spec.tags) ? [...spec.tags] : [];
    this.data = spec.data ? { ...spec.data } : {};

    // Appearance & modular visual layers
    const app = spec.appearance || {};
    this.appearance = {
      bodyType: app.bodyType || 'default',
      skinTint: app.skinTint || '#ffffff',
      hairStyle: app.hairStyle || '',
      hairTint: app.hairTint || '#ffffff',
      eyeStyle: app.eyeStyle || '',
      eyeTint: app.eyeTint || '#ffffff',
      layers: Array.isArray(app.layers) ? app.layers.map(l => ({ ...l })) : [],
    };

    // Base stats initialized from schema defaults + spec overrides
    this.baseStats = {};
    for (const st of this.schema.stats || []) {
      this.baseStats[st.id] = st.default ?? 10;
    }
    if (spec.stats && typeof spec.stats === 'object') {
      for (const [k, v] of Object.entries(spec.stats)) {
        this.baseStats[k] = Number(v) || 0;
      }
    }

    // Inventory
    this.inventory = new Inventory(spec.maxInventorySlots ?? 30);
    for (const [itemId, def] of this.itemCatalog.entries()) {
      this.inventory.registerItem({ id: itemId, ...def });
    }
    if (Array.isArray(spec.inventory)) {
      for (const entry of spec.inventory) {
        if (!entry) continue;
        if (typeof entry === 'string') {
          this.giveItem(entry, 1);
        } else if (entry.id && !entry.name && this.itemCatalog.has(entry.id)) {
          this.giveItem(entry.id, entry.quantity ?? 1);
        } else if (entry.id) {
          this.giveItem(entry, entry.quantity ?? 1);
        }
      }
    }

    // Equipment slots keyed by schema.equipmentSlots[].id
    this.equipment = {};
    for (const slotDef of this.schema.equipmentSlots || []) {
      this.equipment[slotDef.id] = null;
    }
    if (spec.equipment && typeof spec.equipment === 'object') {
      for (const [slotId, itemSpec] of Object.entries(spec.equipment)) {
        if (!itemSpec) continue;
        const resolved = this._resolveItemInstance(itemSpec);
        if (resolved) {
          this.equipment[slotId] = resolved;
        }
      }
    }

    // Status manager
    this.statuses = new StatusManager(this.schema, () => this._notifyChange());
    if (Array.isArray(spec.statuses)) {
      for (const st of spec.statuses) {
        this.statuses.apply(st);
      }
    }

    // Current resources (HP / MP / Stamina) clamped to derived maximums
    const derived = this.getDerivedStats();
    this.resources = {};
    for (const res of this.schema.resources || []) {
      const maxVal = derived[res.maxStat] ?? 100;
      const initial = spec.resources?.[res.id];
      this.resources[res.id] =
        initial !== undefined ? Math.max(0, Math.min(maxVal, Number(initial))) : maxVal;
    }
  }

  /**
   * Executes notify change.
   */
  _notifyChange() {
    this._onChange?.(this);
  }

  /**
   * Resolves item instance.
   * @param {string} itemOrId - Item or ID.
   * @returns {Item|null}
   */
  _resolveItemInstance(itemOrId) {
    if (!itemOrId) return null;
    if (itemOrId instanceof Item) return itemOrId;
    if (typeof itemOrId === 'string') {
      const def = this.itemCatalog.get(itemOrId) || this.inventory.getItemDefinition(itemOrId);
      return def ? new Item({ id: itemOrId, ...def }, 1) : null;
    }
    if (typeof itemOrId === 'object' && itemOrId.id) {
      const baseDef = this.itemCatalog.get(itemOrId.id);
      return new Item(baseDef ? { ...baseDef, ...itemOrId } : itemOrId, itemOrId.quantity ?? 1);
    }
    return null;
  }

  /**
   * Updates character appearance metadata or a specific visual layer slot.
   * @param {object} patch
   */
  setAppearance(patch = {}) {
    if (!patch || typeof patch !== 'object') return;
    for (const k of ['bodyType', 'skinTint', 'hairStyle', 'hairTint', 'eyeStyle', 'eyeTint']) {
      if (patch[k] !== undefined) this.appearance[k] = patch[k];
    }
    if (Array.isArray(patch.layers)) {
      this.appearance.layers = patch.layers.map(l => ({ ...l }));
    }
    if (
      patch.slot &&
      (patch.src !== undefined || patch.tint !== undefined || patch.visible !== undefined)
    ) {
      const idx = this.appearance.layers.findIndex(l => l.slot === patch.slot);
      const next = {
        ...(idx >= 0 ? this.appearance.layers[idx] : { slot: patch.slot, visible: true }),
        ...patch,
      };
      if (idx >= 0) this.appearance.layers[idx] = next;
      else this.appearance.layers.push(next);
    }
    this._notifyChange();
  }

  /**
   * Adds an item to the character's inventory.
   * @param {string} itemIdOrDef - Item ID or def.
   * @param {number} [quantity] - Quantity.
   * @returns {boolean}
   */
  giveItem(itemIdOrDef, quantity = 1) {
    const def =
      typeof itemIdOrDef === 'string'
        ? this.itemCatalog.get(itemIdOrDef) || this.inventory.getItemDefinition(itemIdOrDef)
        : itemIdOrDef;
    if (!def) return false;
    const ok = this.inventory.addItem(def, quantity);
    if (ok) this._notifyChange();
    return ok;
  }

  /**
   * Removes item.
   * @param {string} itemId - Item ID.
   * @param {number} [quantity] - Quantity.
   * @returns {*}
   */
  removeItem(itemId, quantity = 1) {
    const ok = this.inventory.removeItem(itemId, quantity);
    if (ok) this._notifyChange();
    return ok;
  }

  /**
   * Checks whether item.
   * @param {string} itemId - Item ID.
   * @param {number} [quantity] - Quantity.
   * @returns {*}
   */
  hasItem(itemId, quantity = 1) {
    return this.inventory.hasItem(itemId, quantity);
  }

  /**
   * Equips an item into `slotId` (validating slot compatibility, swapping any
   * previously equipped item back to inventory, and removing the equipped item
   * from inventory if `fromInventory` is true).
   * @param {string} slotId
   * @param {string|Item|object} itemOrId
   * @param {{ fromInventory?: boolean, validateSlot?: boolean }} [opts]
   * @returns {{ ok: boolean, previous?: Item|null, error?: string }}
   */
  equip(slotId, itemOrId, opts = {}) {
    const slotDef = getEquipSlotDef(this.schema, slotId);
    if (!slotDef && opts.validateSlot !== false) {
      return { ok: false, error: `Unknown equipment slot: ${slotId}` };
    }

    const item = this._resolveItemInstance(itemOrId);
    if (!item) {
      return { ok: false, error: 'Item definition not found' };
    }

    if (slotDef && opts.validateSlot !== false && !isItemAllowedInEquipSlot(slotDef, item)) {
      return {
        ok: false,
        error: `Item "${item.name}" (${item.category}) cannot be equipped in slot "${slotId}"`,
      };
    }

    if (opts.fromInventory !== false && this.inventory.hasItem(item.id, 1)) {
      this.inventory.removeItem(item.id, 1);
    }

    const previous = this.equipment[slotId] || null;
    if (previous) {
      this.inventory.addItem(previous.serialize(), 1);
    }

    this.equipment[slotId] = item;
    this.clampResources();
    this._notifyChange();
    return { ok: true, previous };
  }

  /**
   * Unequips `slotId` and returns the item to inventory.
   * @param {string} slotId
   * @returns {{ ok: boolean, item?: Item|null }}
   */
  unequip(slotId) {
    const current = this.equipment[slotId];
    if (!current) return { ok: false, item: null };
    this.equipment[slotId] = null;
    this.inventory.addItem(current.serialize(), 1);
    this.clampResources();
    this._notifyChange();
    return { ok: true, item: current };
  }

  /**
   * Uses a consumable item by ID or slot index, applying resource deltas and `statusOnUse`.
   * @param {string|number} itemIdOrSlot
   * @param {object} [context={}]
   * @returns {Promise<boolean>}
   */
  async useItem(itemIdOrSlot, context = {}) {
    let slotIndex = -1;
    if (typeof itemIdOrSlot === 'number') {
      slotIndex = itemIdOrSlot;
    } else {
      slotIndex = this.inventory.slots.findIndex(s => s && s.id === itemIdOrSlot);
    }
    if (slotIndex < 0) return false;
    const item = this.inventory.getItemAt(slotIndex);
    if (!item || !item.usable) return false;

    const itemSnapshot = item.clone();
    const ok = await this.inventory.useItem(slotIndex, context);
    if (!ok) return false;

    // Apply declarative resource heals / restores from item.stats or item.data.restore
    const restore = itemSnapshot.data?.restore || itemSnapshot.stats || {};
    for (const res of this.schema.resources || []) {
      const delta = restore[res.id] ?? restore[res.id.toUpperCase()];
      if (typeof delta === 'number' && delta !== 0) {
        this.modifyResource(res.id, delta);
      }
    }

    // Apply statusOnUse effects
    if (Array.isArray(itemSnapshot.statusOnUse)) {
      for (const st of itemSnapshot.statusOnUse) {
        if (!st || !st.statusId) continue;
        const chance = st.chance ?? 1;
        if (chance >= 1 || Math.random() <= chance) {
          this.statuses.apply(st.statusId, { duration: st.duration, source: itemSnapshot.id });
        }
      }
    }

    this._notifyChange();
    return true;
  }

  /**
   * Applies status.
   * @param {*} statusIdOrDef - Status ID or def.
   * @param {Object} [opts] - Opts.
   * @returns {*}
   */
  applyStatus(statusIdOrDef, opts = {}) {
    return this.statuses.apply(statusIdOrDef, opts);
  }

  /**
   * Removes status.
   * @param {string} statusId - Status ID.
   * @returns {*}
   */
  removeStatus(statusId) {
    return this.statuses.remove(statusId);
  }

  /**
   * Checks whether status.
   * @param {string} statusId - Status ID.
   * @returns {boolean}
   */
  hasStatus(statusId) {
    return this.statuses.has(statusId);
  }

  /**
   * Executes modify resource.
   * @param {string} resourceId - Resource ID.
   * @param {number} delta - Delta.
   * @returns {number}
   */
  modifyResource(resourceId, delta) {
    const derived = this.getDerivedStats();
    const resDef = (this.schema.resources || []).find(r => r.id === resourceId);
    const maxVal = resDef ? (derived[resDef.maxStat] ?? 9999) : 9999;
    const cur = this.resources[resourceId] ?? maxVal;
    const next = Math.max(0, Math.min(maxVal, cur + Number(delta || 0)));
    this.resources[resourceId] = next;
    return next;
  }

  /**
   * Clamps resources.
   */
  clampResources() {
    const derived = this.getDerivedStats();
    for (const res of this.schema.resources || []) {
      const maxVal = derived[res.maxStat] ?? 9999;
      if (this.resources[res.id] === undefined) {
        this.resources[res.id] = maxVal;
      } else {
        this.resources[res.id] = Math.max(0, Math.min(maxVal, this.resources[res.id]));
      }
    }
  }

  /**
   * Executes tick turn.
   * @returns {Record<string, any>}
   */
  tickTurn() {
    const res = this.statuses.tickTurn((resourceId, delta) => {
      this.modifyResource(resourceId, delta);
    });
    return res;
  }

  /**
   * Executes tick time.
   * @param {*} dtSec - Dt sec.
   * @returns {*}
   */
  tickTime(dtSec) {
    return this.statuses.tickTime(dtSec, (resourceId, delta) => {
      this.modifyResource(resourceId, delta);
    });
  }

  /**
   * Adds a persistent stat modifier (e.g. passive trait, global buff, equipment set bonus).
   * @param {{ stat: string, op?: 'add'|'mul'|'set', value: number, source?: string }} mod
   */
  addModifier(mod) {
    if (!mod || !mod.stat) return;
    this.statModifiers.push({ op: 'add', ...mod });
    this.clampResources();
    this._notifyChange();
  }

  /**
   * Removes all persistent stat modifiers matching a `source` tag.
   * @param {string} source
   */
  removeModifiersBySource(source) {
    const before = this.statModifiers.length;
    this.statModifiers = this.statModifiers.filter(m => m.source !== source);
    if (this.statModifiers.length !== before) {
      this.clampResources();
      this._notifyChange();
    }
  }

  /**
   * Clears modifiers.
   */
  clearModifiers() {
    if (this.statModifiers.length > 0) {
      this.statModifiers = [];
      this.clampResources();
      this._notifyChange();
    }
  }

  /**
   * Executes exp for next level.
   * @param {number} [level] - Level.
   * @returns {number}
   */
  expForNextLevel(level = this.level) {
    return Math.round(25 * Math.pow(Math.max(1, level), 1.35));
  }

  /**
   * Grants EXP and handles multi-level-ups, refilling schema resources on level-up.
   * @param {number} expGain
   * @param {{ maxLevel?: number, bonusPercent?: number, expCurve?: (lv: number) => number }} [opts]
   * @returns {{ levelsGained: number, newLevel: number }}
   */
  grantExp(expGain, opts = {}) {
    const maxLevel = opts.maxLevel ?? 9999;
    const bonusMult = 1 + Math.min(300, Math.max(0, opts.bonusPercent ?? 0)) * 0.01;
    const curve =
      typeof opts.expCurve === 'function' ? opts.expCurve : lv => this.expForNextLevel(lv);
    this.exp += Math.round(Math.max(0, Number(expGain) || 0) * bonusMult);

    let levelsGained = 0;
    while (this.level < maxLevel) {
      const needed = Math.max(1, curve(this.level));
      if (this.exp >= needed) {
        this.exp -= needed;
        this.level++;
        levelsGained++;
      } else {
        break;
      }
    }
    if (levelsGained > 0) {
      const derived = this.getDerivedStats();
      for (const res of this.schema.resources || []) {
        if (derived[res.maxStat] !== undefined) {
          this.resources[res.id] = derived[res.maxStat];
        }
      }
      this._notifyChange();
    }
    return { levelsGained, newLevel: this.level };
  }

  /**
   * Computes derived stats: base stats (scaled by `levelScaling`) + equipped item stats
   * + percentage `statMultipliers` + sheet/item/status `statModifiers` (add -> mul -> set),
   * clamped against `schema.stats` min/max.
   * @returns {object}
   */
  getDerivedStats() {
    const totals = {};
    const lvScale = 1 + (this.level - 1) * this.levelScaling;
    const isFlatStat = id => id === 'mv' || id === 'jm' || id === 'MV' || id === 'JM';

    for (const st of this.schema.stats || []) {
      const base = this.baseStats[st.id] ?? st.default ?? 0;
      totals[st.id] = isFlatStat(st.id) ? base : Math.round(base * lvScale);
    }
    for (const [k, v] of Object.entries(this.baseStats)) {
      if (totals[k] === undefined) {
        totals[k] = isFlatStat(k) ? v : Math.round(v * lvScale);
      }
    }

    const modifiers = [...this.statModifiers];

    // Equipment contributions
    for (const eq of Object.values(this.equipment)) {
      if (!eq) continue;
      const eff =
        typeof eq.getEffectiveStats === 'function' ? eq.getEffectiveStats() : eq.stats || {};
      for (const [k, v] of Object.entries(eff)) {
        const key =
          totals[k] !== undefined ? k : totals[k.toLowerCase()] !== undefined ? k.toLowerCase() : k;
        totals[key] = (totals[key] || 0) + (Number(v) || 0);
      }
      if (Array.isArray(eq.statModifiers)) {
        for (const mod of eq.statModifiers) {
          modifiers.push(mod);
        }
      }
    }

    // Percentage stat multipliers (e.g. class aptitudes: 130 -> 1.3x)
    for (const [k, pct] of Object.entries(this.statMultipliers || {})) {
      if (isFlatStat(k)) continue;
      const key =
        totals[k] !== undefined ? k : totals[k.toLowerCase()] !== undefined ? k.toLowerCase() : k;
      if (totals[key] !== undefined && pct !== 100) {
        totals[key] = Math.round(totals[key] * (Number(pct) / 100));
      }
    }

    // Status modifiers
    for (const mod of this.statuses.getStatModifiers()) {
      modifiers.push(mod);
    }

    // Apply 'add' first, then 'mul', then 'set'
    const resolveKey = stat =>
      totals[stat] !== undefined
        ? stat
        : totals[stat.toLowerCase()] !== undefined
          ? stat.toLowerCase()
          : stat.toLowerCase();

    for (const mod of modifiers) {
      if (!mod || !mod.stat) continue;
      const key = resolveKey(mod.stat);
      if (mod.op === 'add' || !mod.op) {
        totals[key] = (totals[key] || 0) + (Number(mod.value) || 0);
      }
    }
    for (const mod of modifiers) {
      if (!mod || !mod.stat || mod.op !== 'mul') continue;
      const key = resolveKey(mod.stat);
      const factor = mod.value !== undefined ? Number(mod.value) : 1;
      totals[key] = Math.round((totals[key] || 0) * factor);
    }
    for (const mod of modifiers) {
      if (!mod || !mod.stat || mod.op !== 'set') continue;
      const key = resolveKey(mod.stat);
      totals[key] = Number(mod.value) || 0;
    }

    // Clamp against schema minimums/maximums
    for (const st of this.schema.stats || []) {
      if (st.min !== undefined && totals[st.id] < st.min) totals[st.id] = st.min;
      if (st.max !== undefined && totals[st.id] > st.max) totals[st.id] = st.max;
    }

    return totals;
  }

  /**
   * Resolves the composite ordered visual layer list by merging:
   * 1. Appearance base layers (body, eyes, hair, outfit, etc. + skin/hair/eye tints)
   * 2. Equipped item visual overlays (replacing/augmenting matching visual slots)
   * 3. Active status visual aura overlays + status composite tint
   * @returns {{ layers: Array<object>, tint: string|null }}
   */
  resolveSpriteLayers() {
    const bySlot = new Map();

    // 1. Base appearance layers
    for (const layer of this.appearance.layers || []) {
      if (!layer || !layer.slot) continue;
      let tint = layer.tint || '#ffffff';
      if (layer.slot === 'body' && (!layer.tint || layer.tint === '#ffffff')) {
        tint = this.appearance.skinTint || '#ffffff';
      } else if (layer.slot === 'hair' && (!layer.tint || layer.tint === '#ffffff')) {
        tint = this.appearance.hairTint || '#ffffff';
      } else if (layer.slot === 'eyes' && (!layer.tint || layer.tint === '#ffffff')) {
        tint = this.appearance.eyeTint || '#ffffff';
      }
      bySlot.set(layer.slot, {
        ...layer,
        tint,
        visible: layer.visible !== false,
        source: 'appearance',
      });
    }

    // 2. Equipped items override/provide their visual slot
    for (const [equipSlotId, item] of Object.entries(this.equipment)) {
      if (!item || !item.overlayLayer || !item.overlayLayer.src) continue;
      const slotDef = getEquipSlotDef(this.schema, equipSlotId);
      const visualSlot = item.overlayLayer.slot || slotDef?.visualSlot || equipSlotId;
      bySlot.set(visualSlot, {
        ...item.overlayLayer,
        slot: visualSlot,
        visible: true,
        itemId: item.id,
        source: `equipment:${equipSlotId}`,
      });
    }

    // 3. Active status overlays & composite tint
    const { overlays, tint } = this.statuses.getVisualOverlays();
    for (const ov of overlays) {
      bySlot.set(ov.slot, ov);
    }

    return {
      layers: Array.from(bySlot.values()),
      tint,
    };
  }

  /**
   * Pushes resolved appearance + equipment + status overlays onto a live Sprite.
   * @param {import('../scene/Sprite.js').default} sprite
   * @param {object|null} [zipOverride=null]
   * @returns {Promise<void>}
   */
  async syncToSprite(sprite, zipOverride = null) {
    if (!sprite) return;
    if (this.name && typeof sprite === 'object') {
      sprite.displayName = this.name;
    }
    const { layers, tint } = this.resolveSpriteLayers();
    if (typeof sprite.setStatusTint === 'function') {
      sprite.setStatusTint(tint);
    }
    if (typeof sprite.applyAppearance === 'function') {
      await sprite.applyAppearance(layers, zipOverride);
    } else if (sprite.layerStack) {
      sprite.layerStack.clearLayers();
      for (const layer of layers) {
        sprite.layerStack.setLayerSync(layer.slot, layer);
      }
    }
  }

  /**
   * Executes serialize.
   * @returns {Record<string, any>}
   */
  serialize() {
    const serializedEquip = {};
    for (const [slotId, item] of Object.entries(this.equipment)) {
      serializedEquip[slotId] = item ? item.serialize() : null;
    }
    return {
      id: this.id,
      name: this.name,
      title: this.title,
      description: this.description,
      classId: this.classId,
      level: this.level,
      exp: this.exp,
      levelScaling: this.levelScaling,
      statMultipliers: { ...this.statMultipliers },
      statModifiers: this.statModifiers.map(m => ({ ...m })),
      sprite: this.sprite,
      portraitSrc: this.portraitSrc,
      rigProfile: this.rigProfile,
      appearance: JSON.parse(JSON.stringify(this.appearance)),
      stats: { ...this.baseStats },
      resources: { ...this.resources },
      equipment: serializedEquip,
      inventory: this.inventory.serialize(),
      statuses: this.statuses.serialize(),
      skills: [...this.skills],
      ...(this.role ? { role: this.role } : {}),
      ...(this.playability ? { playability: { ...this.playability } } : {}),
      ...(this.customization ? { customization: { ...this.customization } } : {}),
      tags: [...this.tags],
      data: { ...this.data },
    };
  }

  /**
   * Executes deserialize.
   * @param {{ inventory?: Inventory, statuses?: any }} data - Data.
   * @param {Record<string, any>} [schema] - Schema.
   * @param {*} [itemCatalog] - Item catalog.
   * @param {Function} [onChange] - On change.
   * @returns {CharacterSheet}
   */
  static deserialize(data, schema = null, itemCatalog = null, onChange = null) {
    const sheet = new CharacterSheet(
      {
        ...data,
        inventory: [],
        statuses: [],
      },
      schema,
      itemCatalog,
      onChange
    );
    if (data.inventory && data.inventory.slots) {
      sheet.inventory.deserialize(data.inventory, sheet.itemCatalog);
    }
    if (Array.isArray(data.statuses)) {
      sheet.statuses.deserialize(data.statuses);
    }
    sheet.clampResources();
    return sheet;
  }
}
