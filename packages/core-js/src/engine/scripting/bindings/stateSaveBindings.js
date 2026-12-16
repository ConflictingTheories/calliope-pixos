import { debug } from '@Engine/utils/debug-logger.js';

/**
 * PixoScript bindings for flags, state store, inventory shortcuts, and Save/Load slots.
 * @param {{ engine: GLEngine, pixoscript: any, toPlainVal: any, toLuaVal: any }} options - Options object.
 * @returns {Record<string, any>}
 */
export function createStateSaveBindings({ engine, pixoscript, toPlainVal, toLuaVal }) {
  const get_flag = (key, action = false) => {
    debug('PixoScript', 'getting flag via lua', key, action);
    let flag;
    if (engine.store?.has) {
      flag = engine.store.has(key) ? engine.store.get(key) : undefined;
    } else if (engine.store?.get) {
      try {
        flag = engine.store.get(key);
      } catch {
        flag = undefined;
      }
    }
    if (action) return () => Promise.resolve(flag);
    return flag;
  };

  const set_flag = (key, value, action = false) => {
    debug('PixoScript', 'setting flag via lua', key, action);
    const flagValue = toPlainVal(value);
    const flag = engine.store.set(key, flagValue);
    if (action) return () => Promise.resolve(flag);
    return flag;
  };

  const add_inventory = item => {
    const world = engine.world || engine.spritz?.world;
    if (world?.inventory?.add) return world.inventory.add(item);
    if (engine.store) {
      const cur = get_flag('inventory') || [];
      return set_flag('inventory', [...(Array.isArray(cur) ? cur : []), item]);
    }
    return true;
  };

  return {
    all_flags: (action = false) => {
      const flags = engine.store.all();
      if (action) return () => Promise.resolve(flags);
      return flags;
    },
    has_flag: (key, action = false) => {
      debug('PixoScript', 'checking flag via lua', key, action);
      let hasFlag = false;
      if (engine.store?.has) {
        hasFlag = engine.store.has(key) ? Boolean(engine.store.get(key)) : false;
      } else if (engine.store?.store) {
        hasFlag = Boolean(engine.store.store[key]);
      } else if (engine.store?.get) {
        try {
          hasFlag = Boolean(engine.store.get(key));
        } catch {
          hasFlag = false;
        }
      }
      if (action) return () => Promise.resolve(hasFlag);
      return hasFlag;
    },
    set_flag,
    add_flag: (key, value, action = false) => {
      debug('PixoScript', 'adding flag via lua', key, action);
      const flagValue = toPlainVal(value);
      engine.store.add(key, flagValue);
      if (action) return () => Promise.resolve(true);
      return true;
    },
    add_gold: (amount, action = false) => {
      debug('PixoScript', 'adding gold via lua', amount);
      const current = engine.store?.has('gold') ? Number(engine.store.get('gold') || 0) : 0;
      const delta = Number(amount || 0);
      const next = current + delta;
      engine.store.set('gold', next);
      if (action) return () => Promise.resolve(next);
      return next;
    },
    add_item: (itemId, action = false) => {
      debug('PixoScript', 'adding item via lua', itemId);
      const id = String(itemId);
      let inv = [];
      if (engine.store?.has('inventory')) {
        const cur = engine.store.get('inventory');
        inv = Array.isArray(cur) ? [...cur] : [];
      }
      if (!inv.includes(id)) inv.push(id);
      engine.store.set('inventory', inv);
      if (action) return () => Promise.resolve(inv);
      return inv;
    },
    get_flag,
    get_state: key => get_flag(key),
    set_state: (key, val) => {
      if (key && typeof key === 'object') {
        key.state = val;
        return val;
      }
      return set_flag(key, val);
    },
    set: (key, val) => set_flag(key, val),
    add_inventory,
    add_to_inventory: item => add_inventory(item),
    save: async (slotId, name, action = false) => {
      try {
        const slot =
          typeof slotId === 'number'
            ? slotId
            : /^\d+$/.test(String(slotId ?? ''))
              ? parseInt(slotId, 10)
              : String(slotId || 1);
        const saveName = name || `Slot ${slot}`;
        const result = await engine.saveManager.saveGame(slot, saveName);
        if (action) return () => Promise.resolve(result);
        return result;
      } catch (e) {
        console.warn('pixos.save failed', e);
        if (action) return () => Promise.resolve(false);
        return false;
      }
    },
    load: async (slotId, action = false) => {
      try {
        const slot =
          typeof slotId === 'number'
            ? slotId
            : /^\d+$/.test(String(slotId ?? ''))
              ? parseInt(slotId, 10)
              : String(slotId || 1);
        const result = await engine.saveManager.loadGame(slot);
        if (action) return () => Promise.resolve(result);
        return result;
      } catch (e) {
        console.warn('pixos.load failed', e);
        if (action) return () => Promise.resolve(false);
        return false;
      }
    },
    delete_save: async (slotId, action = false) => {
      try {
        const slot =
          typeof slotId === 'number'
            ? slotId
            : /^\d+$/.test(String(slotId ?? ''))
              ? parseInt(slotId, 10)
              : String(slotId || 1);
        const result = await engine.saveManager.deleteSave(slot);
        if (action) return () => Promise.resolve(result);
        return result;
      } catch (e) {
        console.warn('pixos.delete_save failed', e);
        if (action) return () => Promise.resolve(false);
        return false;
      }
    },
    has_save: async (slotId, action = false) => {
      try {
        const slot =
          typeof slotId === 'number'
            ? slotId
            : /^\d+$/.test(String(slotId ?? ''))
              ? parseInt(slotId, 10)
              : String(slotId || 1);
        const result = await engine.saveManager.hasSave(slot);
        if (action) return () => Promise.resolve(result);
        return result;
      } catch (e) {
        console.warn('pixos.has_save failed', e);
        if (action) return () => Promise.resolve(false);
        return false;
      }
    },
    fork_save: async (slotId, branchName = 'branch', name = null) => {
      try {
        if (typeof engine.saveManager?.forkSave !== 'function') return null;
        return await engine.saveManager.forkSave(slotId, String(branchName || 'branch'), name);
      } catch (e) {
        console.warn('pixos.fork_save failed', e);
        return null;
      }
    },
    get_save_tree: () => {
      try {
        const tree = engine.saveManager?.getTree?.() || [];
        return toLuaVal ? toLuaVal(tree) : tree;
      } catch (e) {
        console.warn('pixos.get_save_tree failed', e);
        return new pixoscript.Table();
      }
    },
    get_save_slots: () => {
      try {
        const slots = engine.saveManager.getSlots();
        return toLuaVal(
          slots.map(slot => ({
            id: slot.id,
            name: slot.name,
            timestamp: slot.timestamp,
            zone: slot.zone,
            gameId: slot.gameId,
            version: slot.version,
          }))
        );
      } catch (e) {
        console.warn('pixos.get_save_slots failed', e);
        return new pixoscript.Table();
      }
    },
    quick_save: async (action = false) => {
      try {
        const result = await engine.saveManager.quickSave();
        if (action) return () => Promise.resolve(result);
        return result;
      } catch (e) {
        console.warn('pixos.quick_save failed', e);
        if (action) return () => Promise.resolve(false);
        return false;
      }
    },
    unlock_trophy: (trophyId, title) => {
      const id = String(trophyId || '').trim();
      if (!id) return false;
      const tm = engine.trophyManager;
      if (tm && typeof tm.unlock === 'function' && tm.definitions?.has?.(id)) {
        const res = tm.unlock(id);
        engine.store?.set?.(id, true);
        engine.store?.set?.(`trophy_${id}`, true);
        if (res?.ok && !res.alreadyUnlocked) {
          const payload = {
            id,
            title: res.trophy?.def?.title || title || id,
            points: res.trophy?.def?.points || 0,
          };
          engine._callbackManager?.emit?.('trophy:unlocked', payload);
          if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
            window.dispatchEvent(new CustomEvent('pixos:trophy-unlocked', { detail: payload }));
          }
        }
        return Boolean(res?.ok);
      }
      const already = Boolean(
        engine.store?.has?.(id) ? engine.store.get(id) : engine.store?.has?.(`trophy_${id}`)
      );
      engine.store?.set?.(id, true);
      engine.store?.set?.(`trophy_${id}`, true);
      const manifestTrophies = engine.spritz?.manifest?.trophies || [];
      const found = Array.isArray(manifestTrophies)
        ? manifestTrophies.find(t => t && t.id === id)
        : null;
      const resolvedTitle = title || found?.title || id;
      if (!already) {
        const payload = { id, title: resolvedTitle, points: found?.points || 0 };
        engine._callbackManager?.emit?.('trophy:unlocked', payload);
        if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
          window.dispatchEvent(new CustomEvent('pixos:trophy-unlocked', { detail: payload }));
        }
      }
      return true;
    },
    has_trophy: trophyId => {
      const id = String(trophyId || '').trim();
      if (!id) return false;
      if (engine.trophyManager?.isUnlocked?.(id)) return true;
      return Boolean(engine.store?.has?.(`trophy_${id}`) && engine.store.get(`trophy_${id}`));
    },
    list_trophies: () => {
      const list = engine.trophyManager?.list?.() || [];
      return toLuaVal ? toLuaVal(list) : list;
    },
  };
}
