/**
 * PixoScript bindings for modular sprite layers, characters, inventory,
 * status effects, StateRegistry, and BYOC (.pxa) avatar projection.
 */
export function createCharacterBindings({ engine, lib, toPlainVal, toLuaVal }) {
  const getCharMgr = () => {
    const world = engine.world || engine.spritz?.world;
    return world?.characters || null;
  };

  return {
    set_sprite_layer: (spriteId, slot, defOrSrc, tint) => {
      const sprite = typeof spriteId === 'string' ? lib.get_sprite(spriteId) : spriteId;
      if (!sprite || typeof sprite.setLayer !== 'function') return false;
      const plain = toPlainVal(defOrSrc);
      const def =
        typeof plain === 'string'
          ? { src: plain, ...(tint ? { tint } : {}) }
          : { ...(plain || {}), ...(tint ? { tint } : {}) };
      return sprite.setLayer(slot, def);
    },

    remove_sprite_layer: (spriteId, slot) => {
      const sprite = typeof spriteId === 'string' ? lib.get_sprite(spriteId) : spriteId;
      return sprite && typeof sprite.removeLayer === 'function' ? sprite.removeLayer(slot) : false;
    },

    set_sprite_tint: (spriteId, slotOrTint, maybeTint) => {
      const sprite = typeof spriteId === 'string' ? lib.get_sprite(spriteId) : spriteId;
      if (!sprite) return false;
      if (maybeTint !== undefined && typeof sprite.setLayerTint === 'function') {
        return sprite.setLayerTint(slotOrTint, maybeTint);
      }
      if (typeof sprite.setStatusTint === 'function') {
        sprite.setStatusTint(slotOrTint);
        return true;
      }
      return false;
    },

    set_sprite_layer_visible: (spriteId, slot, visible) => {
      const sprite = typeof spriteId === 'string' ? lib.get_sprite(spriteId) : spriteId;
      return sprite && typeof sprite.setLayerVisible === 'function'
        ? sprite.setLayerVisible(slot, Boolean(visible))
        : false;
    },

    create_character: spec => {
      const mgr = getCharMgr();
      if (!mgr) return null;
      return mgr.createCharacter(toPlainVal(spec) || {});
    },

    get_character: charId => {
      const mgr = getCharMgr();
      return mgr ? mgr.getCharacter(charId) : null;
    },

    bind_character_sprite: (charId, spriteId) => {
      const mgr = getCharMgr();
      const sprite = typeof spriteId === 'string' ? lib.get_sprite(spriteId) : spriteId;
      return mgr && sprite ? mgr.bindSprite(charId, sprite) : false;
    },

    set_appearance: (charId, patch) => {
      const sheet = lib.get_character(charId);
      if (!sheet) return false;
      sheet.setAppearance(toPlainVal(patch) || {});
      return true;
    },

    get_character_stats: charId => {
      const sheet = lib.get_character(charId);
      return sheet ? toLuaVal(sheet.getDerivedStats()) : null;
    },

    give_item: (charId, itemOrId, qty = 1) => {
      const sheet = lib.get_character(charId);
      return sheet ? sheet.giveItem(toPlainVal(itemOrId), Number(qty) || 1) : false;
    },

    remove_item: (charId, itemId, qty = 1) => {
      const sheet = lib.get_character(charId);
      return sheet ? sheet.removeItem(itemId, Number(qty) || 1) : false;
    },

    has_item: (charId, itemId, qty = 1) => {
      const sheet = lib.get_character(charId);
      return sheet ? sheet.hasItem(itemId, Number(qty) || 1) : false;
    },

    equip_item: (charId, slotId, itemOrId) => {
      const sheet = lib.get_character(charId);
      return toLuaVal(sheet ? sheet.equip(slotId, toPlainVal(itemOrId)) : { ok: false });
    },

    unequip_item: (charId, slotId) => {
      const sheet = lib.get_character(charId);
      return toLuaVal(sheet ? sheet.unequip(slotId) : { ok: false });
    },

    use_item: (charId, itemId) => {
      const sheet = lib.get_character(charId);
      return sheet ? sheet.useItem(itemId, { engine }) : false;
    },

    apply_status: (charId, statusOrId, opts) => {
      const sheet = lib.get_character(charId);
      return sheet ? sheet.applyStatus(toPlainVal(statusOrId), toPlainVal(opts) || {}) : null;
    },

    remove_status: (charId, statusId) => {
      const sheet = lib.get_character(charId);
      return sheet ? sheet.removeStatus(statusId) : false;
    },

    has_status: (charId, statusId) => {
      const sheet = lib.get_character(charId);
      return sheet ? sheet.hasStatus(statusId) : false;
    },

    tick_statuses: charId => {
      const mgr = getCharMgr();
      if (!mgr) return null;
      if (charId) {
        const sheet = mgr.getCharacter(charId);
        return sheet ? sheet.tickTurn() : null;
      }
      return mgr.tickTurnAll();
    },

    // ---- Universal State Database (`StateRegistry`) Bindings ----
    get_object_def: id => {
      const def = engine.stateRegistry?.getObjectDef?.(String(id || ''));
      return def ? toLuaVal(def) : null;
    },
    get_object_state: id => {
      const st = engine.stateRegistry?.getObjectState?.(String(id || ''));
      return st ? toLuaVal(st) : null;
    },
    set_object_state: (id, patch) => {
      const next = engine.stateRegistry?.setObjectState?.(String(id || ''), toPlainVal(patch));
      return next ? toLuaVal(next) : null;
    },
    get_flag_def: id => {
      const def = engine.stateRegistry?.getFlagDef?.(String(id || ''));
      return def ? toLuaVal(def) : null;
    },
    get_item_def: id => {
      const def = engine.stateRegistry?.getItemDef?.(String(id || ''));
      return def ? toLuaVal(def) : null;
    },

    // ---- Universal Avatar (.pxa) & BYOC Progression Bindings ----
    get_byoc_avatar: () => {
      const proj = engine.avatarBundleManager?.activeProjection;
      return proj ? toLuaVal(proj) : null;
    },
    commit_byoc_save: (saveStateTbl, ctxTbl) => {
      if (!engine.avatarBundleManager?.avatarDoc) return false;
      const manifest = engine.spritz?.manifest || {};
      const state = toPlainVal(saveStateTbl) || {};
      const ctx = toPlainVal(ctxTbl) || {};
      engine.avatarBundleManager.commitSave(manifest, state, ctx);
      return true;
    },
  };
}
