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
 * DeclarativeHudManager — Genre-agnostic, data-driven HUD primitive layer (`pixos.ui`).
 * Supports meters, counters, radial/grid/list menus, toast banners, and custom panels
 * driven directly from `.pxs` scripts inside `.pxz` packages rather than engine React code.
 */
export default class DeclarativeHudManager {
  /**
   * @param {import('../index.js').default|null} [engine=null]
   */
  constructor(engine = null) {
    this.engine = engine;
    /** @type {Map<string, object>} */
    this.widgets = new Map();
    /** @type {Array<object>} */
    this.toasts = [];
    /** @type {Map<string, { resolve: Function, onSelect?: Function }>} */
    this._menuResolvers = new Map();
    /** @type {Map<string, any>} Last menu selection per menu ID for non-blocking polling */
    this._lastMenuSelections = new Map();
    /** @type {Set<Function>} */
    this._listeners = new Set();
    /** @type {Map<string, any>} */
    this._toastTimers = new Map();
    this._toastSeq = 1;
  }

  /**
   * Subscribe to declarative UI state snapshots.
   * @param {(snapshot: object) => void} fn
   * @returns {() => void} unsubscribe
   */
  subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  /**
   * Emits an event.
   */
  _emit() {
    const snapshot = this.getSnapshot();
    const world = this.engine?.world || this.engine?.spritz?.world;
    if (world) {
      world._declarativeUiState = snapshot;
    }
    for (const fn of this._listeners) {
      try {
        fn(snapshot);
      } catch (e) {
        console.warn('[DeclarativeHudManager] subscriber error:', e);
      }
    }
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pixos:ui-update', { detail: snapshot }));
    }
  }

  /**
   * Returns a plain serializable snapshot of all active widgets and toasts.
   * @returns {Record<string, any>}
   */
  getSnapshot() {
    const meters = [];
    const counters = [];
    const menus = [];
    const panels = [];

    for (const w of this.widgets.values()) {
      if (w.visible === false) continue;
      if (w.type === 'meter') meters.push({ ...w });
      else if (w.type === 'counter') counters.push({ ...w });
      else if (w.type === 'menu') menus.push({ ...w, items: [...(w.items || [])] });
      else if (w.type === 'panel') panels.push({ ...w, lines: [...(w.lines || [])] });
    }

    return {
      meters,
      counters,
      menus,
      panels,
      toasts: this.toasts.map(t => ({ ...t })),
    };
  }

  /**
   * Creates or updates a meter bar (HP, stamina, oxygen, day clock, boss bar, etc.).
   * @param {string} id
   * @param {object} spec
   * @returns {*|null}
   */
  setMeter(id, spec = {}) {
    if (!id) return null;
    const prev = this.widgets.get(id) || {};
    const max = Math.max(1, Number(spec.max ?? prev.max ?? 100));
    const value = Math.max(0, Math.min(max, Number(spec.value ?? prev.value ?? max)));
    const widget = {
      id: String(id),
      type: 'meter',
      label: spec.label ?? prev.label ?? String(id),
      value,
      max,
      color: spec.color ?? prev.color ?? '#38bdf8',
      anchor: spec.anchor ?? prev.anchor ?? 'top-left',
      icon: spec.icon ?? prev.icon ?? null,
      showValue: spec.showValue ?? prev.showValue ?? true,
      visible: spec.visible ?? prev.visible ?? true,
    };
    this.widgets.set(widget.id, widget);
    this._emit();
    return widget;
  }

  /**
   * Creates or updates a numeric/text counter (coins, score, wood, ammo, combo, etc.).
   * @param {string} id
   * @param {object} spec
   * @returns {*|null}
   */
  setCounter(id, spec = {}) {
    if (!id) return null;
    const prev = this.widgets.get(id) || {};
    const widget = {
      id: String(id),
      type: 'counter',
      label: spec.label ?? prev.label ?? String(id),
      value: spec.value ?? prev.value ?? 0,
      icon: spec.icon ?? prev.icon ?? null,
      prefix: spec.prefix ?? prev.prefix ?? '',
      suffix: spec.suffix ?? prev.suffix ?? '',
      color: spec.color ?? prev.color ?? null,
      anchor: spec.anchor ?? prev.anchor ?? 'top-right',
      visible: spec.visible ?? prev.visible ?? true,
    };
    this.widgets.set(widget.id, widget);
    this._emit();
    return widget;
  }

  /**
   * Creates or updates a custom declarative panel (quest tracker, minimap card, status box).
   * @param {string} id
   * @param {object} spec
   * @returns {*|null}
   */
  setPanel(id, spec = {}) {
    if (!id) return null;
    const prev = this.widgets.get(id) || {};
    const rawLines = spec.lines ?? prev.lines ?? [];
    const lines = Array.isArray(rawLines)
      ? rawLines.map(String)
      : Object.values(rawLines || {}).map(String);
    const widget = {
      id: String(id),
      type: 'panel',
      title: spec.title ?? prev.title ?? '',
      body: spec.body ?? prev.body ?? '',
      lines,
      anchor: spec.anchor ?? prev.anchor ?? 'top-right',
      width: spec.width ?? prev.width ?? null,
      visible: spec.visible ?? prev.visible ?? true,
    };
    this.widgets.set(widget.id, widget);
    this._emit();
    return widget;
  }

  /**
   * Returns true if at least one visible declarative menu is currently open.
   * @returns {boolean}
   */
  hasOpenMenu() {
    for (const w of this.widgets.values()) {
      if (w.type === 'menu' && w.visible !== false) return true;
    }
    return false;
  }

  /**
   * Returns and clears the most recent selection made in a declarative menu.
   * Allows non-blocking Lua update loops to poll menu results without awaiting JS Promises.
   * @param {string} id
   * @returns {any|null}
   */
  consumeMenuSelection(id) {
    const key = String(id || 'default_menu');
    if (!this._lastMenuSelections.has(key)) return null;
    const val = this._lastMenuSelections.get(key);
    this._lastMenuSelections.delete(key);
    return val;
  }

  /**
   * Displays a declarative radial, grid, or list menu.
   * Returns a Promise that resolves with the selected item's value/label (or null on cancel).
   * @param {string} id
   * @param {object} spec
   * @returns {Promise<any>}
   */
  showMenu(id, spec = {}) {
    const menuId = String(id || 'default_menu');
    const prevEntry = this._menuResolvers.get(menuId);
    if (prevEntry) {
      this._menuResolvers.delete(menuId);
      try {
        prevEntry.resolve(null);
      } catch {
        // Ignore stale resolver errors
      }
    }
    this._lastMenuSelections.delete(menuId);

    const rawItems = Array.isArray(spec.items) ? spec.items : Object.values(spec.items || {});
    const items = rawItems.map((item, idx) => {
      if (typeof item === 'string' || typeof item === 'number') {
        return { id: String(item), label: String(item), value: item, index: idx };
      }
      return {
        id: String(item?.id ?? item?.value ?? item?.label ?? idx),
        label: String(item?.label ?? item?.id ?? idx),
        value: item?.value ?? item?.id ?? item?.label ?? idx,
        icon: item?.icon ?? null,
        disabled: Boolean(item?.disabled),
        index: idx,
      };
    });

    const widget = {
      id: menuId,
      type: 'menu',
      layout: ['radial', 'grid', 'list'].includes(spec.layout) ? spec.layout : 'list',
      title: spec.title ?? '',
      columns: Math.max(1, Number(spec.columns) || 2),
      anchor: spec.anchor ?? 'center',
      selectedIndex: Math.max(0, Number(spec.selectedIndex) || 0),
      items,
      visible: true,
    };
    this.widgets.set(menuId, widget);
    this.engine?.uiFocus?.push(`menu:declarative:${menuId}`, {
      blocksGameplay: true,
      blocksPicker: true,
    });
    this._emit();

    return new Promise(resolve => {
      this._menuResolvers.set(menuId, {
        resolve,
        onSelect: typeof spec.onSelect === 'function' ? spec.onSelect : null,
      });
    });
  }

  /**
   * Selects an item from an open declarative menu (by index, id, or value) and closes it.
   * @param {string} id
   * @param {number|string|null} indexOrValue
   * @returns {*|null}
   */
  selectMenuItem(id, indexOrValue) {
    const menuId = String(id);
    const widget = this.widgets.get(menuId);
    let chosen = null;
    if (widget && widget.type === 'menu' && indexOrValue !== null && indexOrValue !== undefined) {
      if (typeof indexOrValue === 'number') {
        chosen = widget.items[indexOrValue] ?? null;
      } else {
        chosen =
          widget.items.find(
            it =>
              it.id === String(indexOrValue) ||
              it.value === indexOrValue ||
              it.label === String(indexOrValue)
          ) ?? null;
      }
    }
    const result = chosen ? chosen.value : null;
    if (chosen) {
      this._lastMenuSelections.set(menuId, result);
    }
    this.widgets.delete(menuId);
    this.engine?.uiFocus?.pop(`menu:declarative:${menuId}`);
    const entry = this._menuResolvers.get(menuId);
    this._menuResolvers.delete(menuId);
    this._emit();

    if (entry) {
      try {
        entry.onSelect?.(result, chosen);
      } catch (e) {
        console.warn('[DeclarativeHudManager] menu onSelect error:', e);
      }
      entry.resolve(result);
    }
    return result;
  }

  /**
   * Closes an open menu without selecting an item (resolves its Promise with `null`).
   * @param {string} id
   * @returns {*}
   */
  hideMenu(id) {
    return this.selectMenuItem(id, null);
  }

  /**
   * Shows a transient toast banner.
   * @param {string} message
   * @param {{ title?: string, kind?: 'info'|'success'|'warn'|'error', durationMs?: number, icon?: string }} [opts]
   * @returns {string}
   */
  toast(message, opts = {}) {
    const id = `toast_${this._toastSeq++}`;
    const durationMs = Math.max(0, Number(opts.durationMs ?? 2600));
    const entry = {
      id,
      message: String(message ?? ''),
      title: opts.title ? String(opts.title) : null,
      kind: ['info', 'success', 'warn', 'error'].includes(opts.kind) ? opts.kind : 'info',
      icon: opts.icon ?? null,
      createdAt: Date.now(),
      durationMs,
    };
    this.toasts.push(entry);
    if (this.toasts.length > 5) {
      const dropped = this.toasts.shift();
      if (dropped && this._toastTimers.has(dropped.id)) {
        clearTimeout(this._toastTimers.get(dropped.id));
        this._toastTimers.delete(dropped.id);
      }
    }
    if (durationMs > 0) {
      const timer = setTimeout(() => {
        this.dismissToast(id);
      }, durationMs);
      this._toastTimers.set(id, timer);
    }
    this._emit();
    return id;
  }

  /**
   * Executes dismiss toast.
   * @param {string} id - ID.
   */
  dismissToast(id) {
    const before = this.toasts.length;
    this.toasts = this.toasts.filter(t => t.id !== id);
    if (this._toastTimers.has(id)) {
      clearTimeout(this._toastTimers.get(id));
      this._toastTimers.delete(id);
    }
    if (this.toasts.length !== before) {
      this._emit();
    }
  }

  /**
   * Sets visible.
   * @param {string} id - ID.
   * @param {boolean} visible - Visible.
   * @returns {boolean}
   */
  setVisible(id, visible) {
    const w = this.widgets.get(String(id));
    if (!w) return false;
    w.visible = Boolean(visible);
    if (w.type === 'menu') {
      const focusId = `menu:declarative:${w.id}`;
      if (w.visible) {
        this.engine?.uiFocus?.push(focusId, { blocksGameplay: true, blocksPicker: true });
      } else {
        this.engine?.uiFocus?.pop(focusId);
      }
    }
    this._emit();
    return true;
  }

  /**
   * Removes the value.
   * @param {string} id - ID.
   * @returns {boolean}
   */
  remove(id) {
    const key = String(id);
    const widget = this.widgets.get(key);
    const existed = this.widgets.delete(key);
    this._lastMenuSelections.delete(key);
    if (widget?.type === 'menu') {
      this.engine?.uiFocus?.pop(`menu:declarative:${key}`);
    }
    if (this._menuResolvers.has(key)) {
      const entry = this._menuResolvers.get(key);
      this._menuResolvers.delete(key);
      entry.resolve(null);
    }
    if (existed) this._emit();
    return existed;
  }

  /**
   * Clears the current state.
   */
  clear() {
    for (const timer of this._toastTimers.values()) {
      clearTimeout(timer);
    }
    this._toastTimers.clear();
    for (const w of this.widgets.values()) {
      if (w.type === 'menu') {
        this.engine?.uiFocus?.pop(`menu:declarative:${w.id}`);
      }
    }
    for (const entry of this._menuResolvers.values()) {
      entry.resolve(null);
    }
    this._menuResolvers.clear();
    this._lastMenuSelections.clear();
    this.widgets.clear();
    this.toasts = [];
    this._emit();
  }
}
