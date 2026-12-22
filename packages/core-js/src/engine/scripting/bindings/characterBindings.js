/**
 * PixoScript bindings for modular sprite layers, characters, inventory,
 * status effects, StateRegistry, and BYOC (.pxa) avatar projection.
 * @param {{ engine: GLEngine, lib: any, toPlainVal: any, toLuaVal: any }} options - Options object.
 * @returns {Record<string, any>}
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

    // ---- Player, Party & Avatar Binding ----
    set_player_character: (charId, opts) => {
      const world = engine.world || engine.spritz?.world;
      const mgr = world?.avatarManager;
      return mgr ? mgr.setActiveCharacter(String(charId || ''), toPlainVal(opts) || {}) : false;
    },
    get_player_character: () => {
      const world = engine.world || engine.spritz?.world;
      return world?.avatarManager?.getActiveCharacterId?.() || null;
    },
    set_party: charIds => {
      const world = engine.world || engine.spritz?.world;
      const mgr = world?.avatarManager;
      return mgr ? toLuaVal(mgr.setParty(toPlainVal(charIds) || [])) : null;
    },
    get_party: () => {
      const world = engine.world || engine.spritz?.world;
      return toLuaVal(world?.avatarManager?.party || []);
    },
    add_party_member: charId => {
      const world = engine.world || engine.spritz?.world;
      return world?.avatarManager?.addPartyMember?.(String(charId || '')) ?? false;
    },
    remove_party_member: charId => {
      const world = engine.world || engine.spritz?.world;
      return world?.avatarManager?.removePartyMember?.(String(charId || '')) ?? false;
    },
    swap_party_leader: charIdOrIndex => {
      const world = engine.world || engine.spritz?.world;
      return world?.avatarManager?.swapLeader?.(toPlainVal(charIdOrIndex)) ?? false;
    },
    get_party_leader: () => {
      const world = engine.world || engine.spritz?.world;
      return world?.avatarManager?.getLeaderId?.() || null;
    },

    // ---- Universal Avatar (.pxa) & BYOC Progression Bindings ----
    get_byoc_avatar: () => {
      const proj = engine.avatarBundleManager?.activeProjection;
      return proj ? toLuaVal(proj) : null;
    },
    is_byoc_active: () => {
      const world = engine.world || engine.spritz?.world;
      return Boolean(
        world?.avatarManager?.byocApplied || engine.avatarBundleManager?.activeProjection
      );
    },
    apply_byoc_avatar: () => {
      const world = engine.world || engine.spritz?.world;
      const proj = engine.avatarBundleManager?.activeProjection;
      if (!proj || !world?.avatarManager) return false;
      return world.avatarManager.applyByocAvatar(proj);
    },
    clear_byoc_avatar: () => {
      const world = engine.world || engine.spritz?.world;
      return world?.avatarManager?.clearByocAvatar?.() ?? false;
    },
    commit_byoc_save: (saveStateTbl, ctxTbl) => {
      const mgr = engine.avatarBundleManager;
      if (!mgr) return false;
      const manifest = engine.spritz?.manifest || {};
      const state = toPlainVal(saveStateTbl) || {};
      const ctx = toPlainVal(ctxTbl) || {};

      // Bootstrap a canonical specVersion 1.0.0 .pxa document if none was pre-loaded
      // so players can earn and export shareable rewards in any session.
      if (!mgr.avatarDoc) {
        const world = engine.world || engine.spritz?.world;
        const activeId = world?.avatarManager?.getActiveCharacterId?.() || 'avatar';
        const sheet = world?.characters?.getCharacter?.(activeId) || null;
        mgr.avatarDoc = {
          specVersion: '1.0.0',
          id: String(sheet?.id || activeId || 'player-avatar').replace(/[^a-zA-Z0-9._-]/g, '-'),
          name: String(sheet?.name || manifest.title || activeId || ''),
          persona: sheet?.title || '',
          rigProfile: manifest?.avatar?.rigProfile || { id: 'standard', cellSize: [96, 128] },
          ...(sheet?.portraitSrc
            ? { portrait: `assets/${String(sheet.portraitSrc).replace(/^textures\//, '')}` }
            : {}),
          progression: {
            level: Number(state.level) || Number(sheet?.level) || 1,
            exp: 0,
            titles: [],
            worldsVisited: [],
          },
          appearance: {
            bodyType: 'standard',
            layers: [{ slot: 'body', src: 'assets/layers/body.png', visible: true, opacity: 1 }],
          },
          wardrobe: [],
          items: [],
          skills: [],
          saves: {},
        };
      }

      // Automatically harvest referenced earned PNG assets from the running .pxz zip if available
      const zip = engine.spritz?.zip;
      if (zip && typeof zip.file === 'function') {
        const assetPaths = new Set();
        for (const w of state.earnedWardrobe || []) {
          if (w?.src) assetPaths.add(w.src);
        }
        for (const it of state.earnedItems || []) {
          if (it?.visualLayer?.src) assetPaths.add(it.visualLayer.src);
        }
        if (mgr.avatarDoc?.portrait && !mgr.assets.has(mgr.avatarDoc.portrait)) {
          assetPaths.add(mgr.avatarDoc.portrait);
        }
        for (const layer of mgr.avatarDoc?.appearance?.layers || []) {
          if (layer?.src && !mgr.assets.has(layer.src)) assetPaths.add(layer.src);
        }
        const pendingReads = [];
        for (const relPath of assetPaths) {
          const clean = String(relPath || '').replace(/^\/+/, '');
          const spriteFallback =
            clean === 'assets/layers/body.png' && manifest?.avatar?.defaultBodyTexture
              ? zip.file(manifest.avatar.defaultBodyTexture)
              : null;
          const entry =
            zip.file(clean) ||
            zip.file(`textures/${clean}`) ||
            zip.file(clean.replace(/^assets\//, 'textures/')) ||
            spriteFallback;
          if (entry) {
            pendingReads.push(
              entry.async('uint8array').then(bytes => {
                mgr.assets.set(relPath, bytes);
              })
            );
          }
        }
        if (pendingReads.length > 0) {
          Promise.all(pendingReads).catch(() => {});
        }
      }

      mgr.commitSave(manifest, state, ctx);
      return true;
    },
    export_byoc_avatar: filename => {
      if (!engine.spritz || typeof engine.spritz.exportAvatar !== 'function') return false;
      const safeName =
        typeof filename === 'string' && filename.trim()
          ? filename.trim().endsWith('.pxa')
            ? filename.trim()
            : `${filename.trim()}.pxa`
          : 'avatar.pxa';
      engine.spritz.exportAvatar(safeName).catch(() => {});
      return true;
    },
  };
}
