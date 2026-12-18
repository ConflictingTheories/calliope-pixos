/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – CommandRegistry
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * (P2-09) Named UI commands for the command palette.  Tools
 * register { id, title, shortcut, when, run, undoHint } — the
 * palette renders them, the keymap executes them.
 */

import { keymap, parseShortcut } from './keymap.js';

export class CommandRegistry {
  /**
   * Creates a new CommandRegistry instance.
   */
  constructor() {
    /** @type {Map<string, Array<{def: Object, offKey: Function|null}>>} */
    this.commands = new Map();
  }

  /**
   * @param {{id:string, title:string, shortcut?:string, when?:Function,
   *          run:(ctx:any)=>any, undoHint?:string, group?:string}} def
   * @param {{allowMultiple?: boolean}} [options]
   * @returns {Function}
   */
  register(def, options = {}) {
    if (!def || typeof def.id !== 'string' || typeof def.run !== 'function') {
      throw new Error('CommandRegistry: command needs {id, run}');
    }
    const existing = this.commands.get(def.id) || [];
    if (existing.length > 0 && !options.allowMultiple) {
      throw new Error(`CommandRegistry: duplicate command id "${def.id}"`);
    }
    const entryDef = { group: 'general', ...def };
    let offKey = null;
    if (entryDef.shortcut) {
      offKey = keymap.register(`cmd:${entryDef.id}`, entryDef.shortcut, event => {
        if (entryDef.when && !entryDef.when(event)) return false;
        entryDef.run({ event, via: 'shortcut' });
        return true;
      });
    }
    const record = { def: entryDef, offKey };
    this.commands.set(def.id, [...existing, record]);
    return () => this._unregisterRecord(def.id, record);
  }

  /**
   * Unregisters record.
   * @param {string} id - ID.
   * @param {Object} record - Record.
   */
  _unregisterRecord(id, record) {
    const list = this.commands.get(id);
    if (!list) return;
    const idx = list.indexOf(record);
    if (idx >= 0) {
      list.splice(idx, 1);
      record.offKey?.();
    }
    if (list.length === 0) this.commands.delete(id);
  }

  /**
   * Unregisters the value.
   * @param {string} id - ID.
   */
  unregister(id) {
    const list = this.commands.get(id);
    if (!list) return;
    for (const record of list) {
      record.offKey?.();
    }
    this.commands.delete(id);
  }

  /**
   * Gets the value.
   * @param {string} id - ID.
   * @returns {*|null}
   */
  get(id) {
    const list = this.commands.get(id);
    if (!list || list.length === 0) return null;
    return list[list.length - 1].def;
  }

  /**
   * @returns {boolean} true when the command ran
   * @param {string} id - ID.
   * @param {CanvasRenderingContext2D} [ctx] - Ctx.
   */
  execute(id, ctx = {}) {
    const list = this.commands.get(id);
    if (!list || list.length === 0) return false;
    for (let i = list.length - 1; i >= 0; i--) {
      const def = list[i].def;
      if (def.when && !def.when(ctx)) continue;
      def.run({ ...ctx, via: ctx.via || 'palette' });
      return true;
    }
    return false;
  }

  /**
   * Palette listing, optionally filtered.
   * @param {string} [filter] - Filter.
   * @returns {*}
   */
  list(filter = '') {
    const q = filter.trim().toLowerCase();
    const all = [];
    for (const list of this.commands.values()) {
      if (!list || list.length === 0) continue;
      const d = list[list.length - 1].def;
      all.push({
        id: d.id,
        title: d.title,
        group: d.group,
        shortcut: d.shortcut ? parseShortcut(d.shortcut) : null,
        undoHint: d.undoHint || null,
        enabled: list.some(r => !r.def.when || r.def.when({})),
      });
    }
    if (!q) return all.sort((a, b) => a.title.localeCompare(b.title));
    return all
      .filter(c => c.title.toLowerCase().includes(q) || c.id.toLowerCase().includes(q))
      .sort((a, b) => a.title.localeCompare(b.title));
  }
}

/** Shared singleton for the editor shell. */
export const commands = new CommandRegistry();
