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
 * StatusManager - Manages buffs, debuffs, timed/turn durations, stacks,
 * stat modifiers, tick resource deltas, and visual sprite overlays/tints.
 */
export default class StatusManager {
  /**
   * @param {object|null} [schema=null]
   * @param {function():void} [onChange=null]
   */
  constructor(schema = null, onChange = null) {
    this.schema = schema;
    this.onChange = onChange;
    /** @type {Map<string, object>} */
    this.active = new Map();
    /** @type {Map<string, object>} */
    this.catalog = new Map();
    if (Array.isArray(schema?.statuses)) {
      for (const st of schema.statuses) {
        if (st && st.id) this.catalog.set(st.id, st);
      }
    }
  }

  /**
   * Registers template.
   * @param {*} def - Def.
   */
  registerTemplate(def) {
    if (def && def.id) this.catalog.set(def.id, def);
  }

  /**
   * Applies or stacks a status effect by ID or definition object.
   * @param {string|object} statusIdOrDef
   * @param {object} [opts]
   * @returns {object|null}
   */
  apply(statusIdOrDef, opts = {}) {
    const def =
      typeof statusIdOrDef === 'string'
        ? this.catalog.get(statusIdOrDef) || { id: statusIdOrDef, name: statusIdOrDef }
        : statusIdOrDef;
    if (!def || !def.id) return null;

    const existing = this.active.get(def.id);
    const maxStacks = Math.max(1, opts.maxStacks ?? def.maxStacks ?? 1);
    const durationType = opts.durationType ?? def.durationType ?? 'turns';
    const duration =
      opts.duration !== undefined
        ? opts.duration
        : def.defaultDuration !== undefined
          ? def.defaultDuration
          : durationType === 'permanent'
            ? Infinity
            : 3;

    if (existing) {
      existing.stacks = Math.min(maxStacks, existing.stacks + (opts.stacks ?? 1));
      if (durationType !== 'permanent') {
        existing.remaining = Math.max(existing.remaining, duration);
      }
      this.onChange?.();
      return existing;
    }

    const entry = {
      id: def.id,
      name: def.name || def.id,
      category: def.category || 'status',
      durationType,
      remaining: durationType === 'permanent' ? Infinity : duration,
      stacks: Math.min(maxStacks, Math.max(1, opts.stacks ?? 1)),
      maxStacks,
      modifiers: Array.isArray(def.modifiers) ? def.modifiers.map(m => ({ ...m })) : [],
      tickEffect: def.tickEffect ? { ...def.tickEffect } : null,
      visualOverlay: def.visualOverlay ? { ...def.visualOverlay } : null,
      source: opts.source || null,
    };

    this.active.set(def.id, entry);
    this.onChange?.();
    return entry;
  }

  /**
   * Removes the value.
   * @param {string} statusId - Status ID.
   * @returns {boolean}
   */
  remove(statusId) {
    const removed = this.active.delete(statusId);
    if (removed) this.onChange?.();
    return removed;
  }

  /**
   * Clears the current state.
   * @param {*} [category] - Category.
   */
  clear(category = null) {
    let changed = false;
    if (!category) {
      changed = this.active.size > 0;
      this.active.clear();
    } else {
      for (const [id, st] of this.active.entries()) {
        if (st.category === category) {
          this.active.delete(id);
          changed = true;
        }
      }
    }
    if (changed) this.onChange?.();
  }

  /**
   * Checks whether the value.
   * @param {string} statusId - Status ID.
   * @returns {boolean}
   */
  has(statusId) {
    return this.active.has(statusId);
  }

  /**
   * Gets the value.
   * @param {string} statusId - Status ID.
   * @returns {*|null}
   */
  get(statusId) {
    return this.active.get(statusId) || null;
  }

  /**
   * Gets all.
   * @returns {Array}
   */
  getAll() {
    return Array.from(this.active.values());
  }

  /**
   * Advances turn-based statuses by 1 turn, applying any `tickEffect` resource
   * deltas and removing expired statuses.
   * @param {function(string, number, object): void} [applyResourceDelta]
   * @returns {{ expired: string[], ticks: Array<object> }}
   */
  tickTurn(applyResourceDelta = null) {
    const expired = [];
    const ticks = [];
    let changed = false;

    for (const [id, st] of this.active.entries()) {
      if (st.tickEffect && st.tickEffect.resource) {
        const baseDelta = Number(st.tickEffect.delta) || 0;
        const delta = st.tickEffect.scaleByStacks ? baseDelta * st.stacks : baseDelta;
        if (delta !== 0) {
          applyResourceDelta?.(st.tickEffect.resource, delta, st);
          ticks.push({ statusId: id, resource: st.tickEffect.resource, delta });
        }
      }
      if (st.durationType === 'turns') {
        st.remaining -= 1;
        changed = true;
        if (st.remaining <= 0) {
          this.active.delete(id);
          expired.push(id);
        }
      }
    }

    if (changed || expired.length > 0) this.onChange?.();
    return { expired, ticks };
  }

  /**
   * Advances real-time (`seconds`) statuses by `dtSec`.
   * @param {number} dtSec
   * @param {function(string, number, object): void} [applyResourceDelta]
   * @returns {{ expired: string[], ticks: Array<object> }}
   */
  tickTime(dtSec, applyResourceDelta = null) {
    const dt = Math.max(0, Number(dtSec) || 0);
    if (dt === 0) return { expired: [], ticks: [] };
    const expired = [];
    const ticks = [];
    let changed = false;

    for (const [id, st] of this.active.entries()) {
      if (st.durationType !== 'seconds') continue;
      if (st.tickEffect && st.tickEffect.resource) {
        const rate = Number(st.tickEffect.delta) || 0;
        const delta = rate * dt * (st.tickEffect.scaleByStacks ? st.stacks : 1);
        if (delta !== 0) {
          applyResourceDelta?.(st.tickEffect.resource, delta, st);
          ticks.push({ statusId: id, resource: st.tickEffect.resource, delta });
        }
      }
      st.remaining -= dt;
      changed = true;
      if (st.remaining <= 0) {
        this.active.delete(id);
        expired.push(id);
      }
    }

    if (changed || expired.length > 0) this.onChange?.();
    return { expired, ticks };
  }

  /**
   * Collects all active stat modifiers scaled by stack count where appropriate.
   * @returns {Array<{ stat: string, op: string, value: number, statusId: string }>}
   */
  getStatModifiers() {
    const out = [];
    for (const st of this.active.values()) {
      for (const mod of st.modifiers) {
        if (!mod || !mod.stat) continue;
        const val =
          mod.op === 'add'
            ? (Number(mod.value) || 0) * st.stacks
            : mod.value !== undefined
              ? Number(mod.value)
              : 1;
        out.push({ stat: mod.stat, op: mod.op || 'add', value: val, statusId: st.id });
      }
    }
    return out;
  }

  /**
   * Returns visual overlay descriptors and tint colors produced by active statuses.
   * @returns {{ overlays: Array<object>, tint: string|null }}
   */
  getVisualOverlays() {
    const overlays = [];
    let tint = null;
    for (const st of this.active.values()) {
      if (!st.visualOverlay) continue;
      if (st.visualOverlay.src) {
        overlays.push({
          slot: st.visualOverlay.slot || 'aura',
          src: st.visualOverlay.src,
          tint: st.visualOverlay.tint || '#ffffff',
          opacity: st.visualOverlay.opacity ?? 1,
          blend: st.visualOverlay.blend || 'normal',
          source: `status:${st.id}`,
        });
      } else if (st.visualOverlay.tint) {
        tint = st.visualOverlay.tint;
      }
    }
    return { overlays, tint };
  }

  /**
   * Executes serialize.
   * @returns {Array}
   */
  serialize() {
    return Array.from(this.active.values()).map(st => ({
      ...st,
      remaining: st.durationType === 'permanent' ? null : st.remaining,
    }));
  }

  /**
   * Executes deserialize.
   * @param {Array} [list] - List.
   */
  deserialize(list = []) {
    this.active.clear();
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (!item || !item.id) continue;
      this.active.set(item.id, {
        ...item,
        remaining:
          item.durationType === 'permanent' || item.remaining === null
            ? Infinity
            : Number(item.remaining) || 1,
      });
    }
    this.onChange?.();
  }
}
