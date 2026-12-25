/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import CallbackManager from '@Engine/scripting/CallbackManager.js';

/**
 * Creates `pixos.db`, `pixos.hooks`, `pixos.lib`, and `pixos.pack_params`
 * bindings backed by `ContentDatabase`, `CallbackManager`, and `PackLibraryManager`.
 * @param {{ engine: any, pixoscript: any, toPlainVal: Function, toLuaVal: Function }} opts
 * @returns {Record<string, any>}
 */
export function createPackAndDbBindings({ engine, pixoscript, toPlainVal, toLuaVal }) {
  const ensureCallbacks = () => {
    if (!engine._callbackManager) {
      engine._callbackManager = new CallbackManager(engine);
    }
    return engine._callbackManager;
  };

  const invokeLuaFn = (fn, ...args) => {
    if (typeof fn === 'function') return fn(...args);
    if (fn && typeof fn.call === 'function') return fn.call(...args);
    return undefined;
  };

  const buildDbTable = () => {
    const readEntry = (tableName, id) => {
      const entry = engine.contentDatabase?.getEntry?.(String(tableName || ''), String(id || ''));
      return entry ? toLuaVal(entry) : undefined;
    };
    const readList = tableName => {
      const rows = engine.contentDatabase?.listEntries?.(String(tableName || '')) || [];
      return toLuaVal(rows);
    };
    return new pixoscript.Table({
      get: readEntry,
      list: readList,
      skill: id => readEntry('skills', id),
      item: id => readEntry('items', id),
      class: id => readEntry('classes', id),
      status: id => readEntry('statuses', id),
      outfit: id => readEntry('outfits', id),
      object: id => readEntry('objects', id),
      stage: id => readEntry('stages', id),
      faction: id => readEntry('factions', id),
      flag: id => readEntry('flags', id),
      character: id => {
        const doc = engine.contentDatabase?.characters?.get?.(String(id || '')) || null;
        return doc ? toLuaVal(doc) : undefined;
      },
      skills: () => readList('skills'),
      items: () => readList('items'),
      classes: () => readList('classes'),
      statuses: () => readList('statuses'),
      characters: () => {
        const list = engine.contentDatabase?.characters
          ? Array.from(engine.contentDatabase.characters.values())
          : [];
        return toLuaVal(list);
      },
    });
  };

  const buildHooksTable = () => {
    const subscribe = (hookName, fn, opts) => {
      const cm = ensureCallbacks();
      const plainOpts = toPlainVal(opts) || {};
      return cm.on(
        String(hookName || ''),
        event => {
          const payload =
            event?.data && typeof event.data === 'object' ? toLuaVal(event.data) : event?.data;
          invokeLuaFn(fn, payload);
        },
        plainOpts
      );
    };
    return new pixoscript.Table({
      on: subscribe,
      once: (hookName, fn, opts) =>
        subscribe(hookName, fn, { ...(toPlainVal(opts) || {}), once: true }),
      off: id => {
        const cm = ensureCallbacks();
        return Boolean(cm.off(String(id || '')) || cm.removeFilter?.(String(id || '')));
      },
      emit: (hookName, data) => {
        const cm = ensureCallbacks();
        cm.emit(String(hookName || ''), toPlainVal(data) || {});
        return true;
      },
      filter: (hookName, fn, opts) => {
        const cm = ensureCallbacks();
        const plainOpts = toPlainVal(opts) || {};
        return cm.addFilter(
          String(hookName || ''),
          (val, ctx) => {
            const luaVal = val && typeof val === 'object' ? toLuaVal(val) : val;
            const luaCtx = ctx && typeof ctx === 'object' ? toLuaVal(ctx) : ctx;
            const out = invokeLuaFn(fn, luaVal, luaCtx);
            if (Array.isArray(out) && out.length === 1) return toPlainVal(out[0]);
            return toPlainVal(out);
          },
          plainOpts
        );
      },
      apply_filter: (hookName, initialValue, context) => {
        const cm = ensureCallbacks();
        const result = cm.applyFilter(
          String(hookName || ''),
          toPlainVal(initialValue),
          toPlainVal(context)
        );
        return result && typeof result === 'object' ? toLuaVal(result) : result;
      },
      list: () => {
        const cm = ensureCallbacks();
        const names = new Set([
          ...(cm.getRegisteredEvents?.() || []),
          ...(cm.filters ? Array.from(cm.filters.keys()) : []),
        ]);
        return toLuaVal(Array.from(names));
      },
    });
  };

  const libProxy = new pixoscript.Table();
  const syncLibProxy = () => {
    const pm = engine.packLibraryManager;
    if (!pm) return libProxy;
    for (const [ns, exportsObj] of pm.libraries.entries()) {
      libProxy.rawset(
        ns,
        exportsObj instanceof pixoscript.Table ? exportsObj : toLuaVal(exportsObj)
      );
    }
    return libProxy;
  };
  syncLibProxy();

  // Keep `pixos.lib` live when packs/libs mount or HMR-reload after interpreter init
  const cm = ensureCallbacks();
  if (cm && typeof cm.on === 'function') {
    cm.on('pack:mounted', () => syncLibProxy());
    cm.on('hmr:reloaded', () => syncLibProxy());
  }

  return {
    db: buildDbTable(),
    hooks: buildHooksTable(),
    lib: libProxy,
    pack_params: packIdOrNs => {
      const params = engine.packLibraryManager?.getPackParams?.(String(packIdOrNs || '')) || {};
      return toLuaVal(params);
    },
  };
}
