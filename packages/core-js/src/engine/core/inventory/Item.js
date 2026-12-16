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

/**
 * Item - Represents a single item in the inventory system.
 */
export default class Item {
  /**
   * Creates an instance of Item.
   * @param {Object} definition - Item definition from manifest.
   * @param {string} definition.id - Unique item ID.
   * @param {string} definition.name - Display name.
   * @param {string} [definition.description] - Item description.
   * @param {string} [definition.icon] - Icon sprite/texture path.
   * @param {boolean} [definition.stackable] - Whether item can stack (default: false).
   * @param {number} [definition.maxStack] - Maximum stack size (default: 1).
   * @param {string} [definition.category] - Item category (e.g., 'consumable', 'weapon', 'armor').
   * @param {boolean} [definition.usable] - Whether item can be used (default: false).
   * @param {string} [definition.onUse] - Script to run on use.
   * @param {number} [quantity=1] - Initial quantity.
   */
  constructor(definition, quantity = 1) {
    if (!definition || !definition.id) {
      throw new Error('Item definition must have an id');
    }

    /** @type {string} */
    this.id = definition.id;
    /** @type {string} */
    this.name = definition.name || definition.id;
    /** @type {string} */
    this.description = definition.description || '';
    /** @type {string|null} */
    this.icon = definition.icon || null;
    /** @type {boolean} */
    this.stackable = definition.stackable || false;
    /** @type {number} */
    this.maxStack = definition.maxStack || 1;
    /** @type {string} */
    this.category = definition.category || 'misc';
    /** @type {boolean} */
    this.usable = definition.usable || false;
    /** @type {string|null} */
    this.onUse = definition.onUse || null;
    /** @type {Object} */
    this.data = definition.data || {};
    /** @type {number} */
    this.quantity = Math.min(quantity, this.maxStack);

    // Equipment progression & socketed enhancement extensions
    /** @type {'common'|'rare'|'legendary'} */
    this.rarity = definition.rarity || 'common';
    /** @type {number} Upgrade / enhancement level (0..100+) */
    this.level = definition.level ?? 0;
    /** @type {number} Equipment tier / rank */
    this.rank = definition.rank ?? 1;
    /** @type {string|null} Optional weapon or tool subtype */
    this.weaponType = definition.weaponType || null;
    /** @type {number} */
    this.price = definition.price ?? 100;
    /** @type {Object<string, number>} Base stat bonuses */
    this.stats = definition.stats ? { ...definition.stats } : {};
    /** @type {number} Max enhancement socket slots */
    this.socketCapacity =
      definition.socketCapacity ??
      definition.pop ??
      (this.rarity === 'legendary' ? 6 : this.rarity === 'rare' ? 4 : 2);
    /** @type {Array<{name:string, stat:string, value:number}>} Socketed enhancements */
    const rawSockets = Array.isArray(definition.sockets)
      ? definition.sockets
      : Array.isArray(definition.specialists)
        ? definition.specialists
        : [];
    this.sockets = rawSockets.map(s => ({ ...s }));

    // Modular Character / Equipment / Overlay extensions
    /** @type {string|null} Target equipment slot ID (e.g. 'weapon', 'head', 'body', 'accessory') */
    this.equipSlot = definition.equipSlot || null;
    /** @type {object|null} Visual overlay descriptor { slot, src, tint, zIndex, dirZOrder, opacity } */
    this.overlayLayer =
      definition.overlayLayer && typeof definition.overlayLayer === 'object'
        ? { ...definition.overlayLayer }
        : null;
    /** @type {Array<{stat:string, op:'add'|'mul'|'set', value:number}>} */
    this.statModifiers = Array.isArray(definition.statModifiers)
      ? definition.statModifiers.map(m => ({ ...m }))
      : [];
    /** @type {Array<{statusId:string, duration?:number, chance?:number}>} */
    this.statusOnUse = Array.isArray(definition.statusOnUse)
      ? definition.statusOnUse.map(s => ({ ...s }))
      : [];
    /** @type {string[]} */
    this.tags = Array.isArray(definition.tags) ? [...definition.tags] : [];
  }

  /**
   * Computes effective stats including upgrade level scaling, rarity multiplier, and socketed bonuses.
   * @returns {Object<string, number>}
   */
  getEffectiveStats() {
    const rarityMult = this.rarity === 'legendary' ? 1.5 : this.rarity === 'rare' ? 1.25 : 1.0;
    const levelMult = 1 + this.level * 0.05;
    const out = {};
    for (const [k, v] of Object.entries(this.stats)) {
      if (k === 'MV' || k === 'JM') {
        out[k] = v;
      } else {
        out[k] = Math.round(v * rarityMult * levelMult);
      }
    }
    for (const mod of this.sockets) {
      if (mod.stat) {
        out[mod.stat] = (out[mod.stat] || 0) + (mod.value || 0);
      }
    }
    return out;
  }

  /**
   * Creates an item from a serialized object.
   * @param {Object} serialized - Serialized item data.
   * @returns {Item} New item instance.
   */
  static fromSerialized(serialized) {
    const item = new Item(
      {
        id: serialized.id,
        name: serialized.name,
        description: serialized.description,
        icon: serialized.icon,
        stackable: serialized.stackable,
        maxStack: serialized.maxStack,
        category: serialized.category,
        usable: serialized.usable,
        onUse: serialized.onUse,
        data: serialized.data,
        rarity: serialized.rarity,
        level: serialized.level,
        rank: serialized.rank,
        weaponType: serialized.weaponType,
        price: serialized.price,
        stats: serialized.stats,
        socketCapacity: serialized.socketCapacity ?? serialized.pop,
        sockets: serialized.sockets ?? serialized.specialists,
        equipSlot: serialized.equipSlot,
        overlayLayer: serialized.overlayLayer,
        statModifiers: serialized.statModifiers,
        statusOnUse: serialized.statusOnUse,
        tags: serialized.tags,
      },
      serialized.quantity
    );
    return item;
  }

  /**
   * Serializes the item to a plain object.
   * @returns {Record<string, any>} Serialized item data.
   */
  serialize() {
    return {
      id: this.id,
      name: this.name,
      description: this.description,
      icon: this.icon,
      stackable: this.stackable,
      maxStack: this.maxStack,
      category: this.category,
      usable: this.usable,
      onUse: this.onUse,
      data: this.data,
      quantity: this.quantity,
      rarity: this.rarity,
      level: this.level,
      rank: this.rank,
      weaponType: this.weaponType,
      price: this.price,
      stats: this.stats,
      socketCapacity: this.socketCapacity,
      sockets: this.sockets,
      ...(this.equipSlot ? { equipSlot: this.equipSlot } : {}),
      ...(this.overlayLayer ? { overlayLayer: this.overlayLayer } : {}),
      ...(this.statModifiers.length > 0 ? { statModifiers: this.statModifiers } : {}),
      ...(this.statusOnUse.length > 0 ? { statusOnUse: this.statusOnUse } : {}),
      ...(this.tags.length > 0 ? { tags: this.tags } : {}),
    };
  }

  /**
   * Checks if this item can stack with another item.
   * @param {Item} other - Other item to check.
   * @returns {boolean} True if items can stack.
   */
  canStackWith(other) {
    return (
      this.stackable && other.stackable && this.id === other.id && this.quantity < this.maxStack
    );
  }

  /**
   * Adds quantity to this item (if stackable).
   * @param {number} amount - Amount to add.
   * @returns {number} Amount that was actually added.
   */
  addQuantity(amount) {
    if (!this.stackable) return 0;
    const oldQuantity = this.quantity;
    this.quantity = Math.min(this.quantity + amount, this.maxStack);
    return this.quantity - oldQuantity;
  }

  /**
   * Removes quantity from this item.
   * @param {number} amount - Amount to remove.
   * @returns {number} Amount that was actually removed.
   */
  removeQuantity(amount) {
    const removed = Math.min(amount, this.quantity);
    this.quantity -= removed;
    return removed;
  }

  /**
   * Checks if the item is empty (quantity 0).
   * @returns {boolean}
   */
  isEmpty() {
    return this.quantity <= 0;
  }

  /**
   * Creates a copy of this item.
   * @returns {Item} New item instance.
   */
  clone() {
    return Item.fromSerialized(this.serialize());
  }
}
