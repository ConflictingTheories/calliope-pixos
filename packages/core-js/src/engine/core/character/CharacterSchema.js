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

import { CANONICAL_LAYER_SLOTS, CHARACTER_SCHEMA_PRESETS } from 'pixospritz-specs';

/**
 * Normalizes a project character schema (`data/character-schema.json`) or preset name
 * into a complete schema object with layerSlots, equipmentSlots, stats, resources, statuses.
 * @param {string|object} [schemaOrPreset='classic-rpg']
 * @returns {object}
 */
export function resolveCharacterSchema(schemaOrPreset = 'classic-rpg') {
  if (typeof schemaOrPreset === 'string') {
    const preset =
      CHARACTER_SCHEMA_PRESETS[schemaOrPreset] || CHARACTER_SCHEMA_PRESETS['classic-rpg'];
    return JSON.parse(JSON.stringify(preset));
  }
  const base =
    CHARACTER_SCHEMA_PRESETS[schemaOrPreset?.preset] || CHARACTER_SCHEMA_PRESETS['classic-rpg'];
  return {
    preset: schemaOrPreset?.preset || base.preset,
    label: schemaOrPreset?.label || base.label,
    layerSlots: Array.isArray(schemaOrPreset?.layerSlots)
      ? schemaOrPreset.layerSlots.map(s => ({ ...s }))
      : CANONICAL_LAYER_SLOTS.map(s => ({ ...s })),
    equipmentSlots: Array.isArray(schemaOrPreset?.equipmentSlots)
      ? schemaOrPreset.equipmentSlots.map(s => ({ ...s }))
      : base.equipmentSlots.map(s => ({ ...s })),
    stats: Array.isArray(schemaOrPreset?.stats)
      ? schemaOrPreset.stats.map(s => ({ ...s }))
      : base.stats.map(s => ({ ...s })),
    resources: Array.isArray(schemaOrPreset?.resources)
      ? schemaOrPreset.resources.map(r => ({ ...r }))
      : base.resources.map(r => ({ ...r })),
    statuses: Array.isArray(schemaOrPreset?.statuses)
      ? schemaOrPreset.statuses.map(st => ({ ...st }))
      : base.statuses.map(st => ({ ...st })),
  };
}

/**
 * Gets layer slot def.
 * @param {Record<string, any>} schema - Schema.
 * @param {string} slotId - Slot ID.
 * @returns {*|null}
 */
export function getLayerSlotDef(schema, slotId) {
  return (schema?.layerSlots || []).find(s => s.id === slotId) || null;
}

/**
 * Gets equip slot def.
 * @param {Record<string, any>} schema - Schema.
 * @param {string} slotId - Slot ID.
 * @returns {*|null}
 */
export function getEquipSlotDef(schema, slotId) {
  return (schema?.equipmentSlots || []).find(s => s.id === slotId) || null;
}

/**
 * Gets status template.
 * @param {Record<string, any>} schema - Schema.
 * @param {string} statusId - Status ID.
 * @returns {*|null}
 */
export function getStatusTemplate(schema, statusId) {
  return (schema?.statuses || []).find(s => s.id === statusId) || null;
}

/**
 * Checks whether item allowed in equip slot.
 * @param {*} slotDef - Slot def.
 * @param {{ equipSlot?: any, category?: any, weaponType?: string }} item - Item.
 * @returns {boolean}
 */
export function isItemAllowedInEquipSlot(slotDef, item) {
  if (!slotDef || !item) return false;
  if (item.equipSlot && item.equipSlot === slotDef.id) return true;
  const allowed = slotDef.categories;
  if (!Array.isArray(allowed) || allowed.length === 0) return true;
  if (item.category && allowed.includes(item.category)) return true;
  if (item.weaponType && allowed.includes('weapon') && slotDef.id === 'weapon') return true;
  return false;
}
