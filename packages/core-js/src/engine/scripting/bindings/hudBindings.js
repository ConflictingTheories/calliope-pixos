import DeclarativeHudManager from '@Engine/core/ui/DeclarativeHudManager.js';

/**
 * PixoScript bindings for HUD overlays, tactical HUD events,
 * damage popups, banners, and the declarative `pixos.ui` API.
 * @param {{ engine: GLEngine, pixoscript: any, toPlainVal: any }} options - Options object.
 * @returns {Record<string, any>}
 */
export function createHudBindings({ engine, pixoscript, toPlainVal }) {
  const emitHudEvent = (type, payload) => {
    const world = engine.getContext?.()?.world || engine.world || engine.spritz?.world;
    if (world) {
      world._tacticalHudState = world._tacticalHudState || {};
      world._tacticalHudState[type] = payload;
    }
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pixos:tactical-hud', { detail: { type, payload } }));
    }
  };

  const getUiMgr = () => {
    if (!engine.uiManager) {
      engine.uiManager = new DeclarativeHudManager(engine);
    }
    return engine.uiManager;
  };

  return {
    show_interaction_prompt: (msg, label) => {
      const text =
        msg && typeof msg === 'object'
          ? `${label || 'Interact'}: ${msg.name || msg.id || 'Object'}`
          : String(msg || '');
      emitHudEvent('interactionPrompt', { visible: true, text });
    },
    hide_interaction_prompt: () => emitHudEvent('interactionPrompt', { visible: false }),
    reset_hud: () => {
      const world = engine.getContext?.()?.world || engine.world || engine.spritz?.world;
      if (world) {
        world._tacticalHudState = { reset: {} };
        world._selectedMenuAction = null;
      }
      const ctx = engine.getContext?.();
      if (ctx) ctx.selectedMenuAction = null;
      engine.uiFocus?.pop?.('hud:battle-results');
      engine.uiFocus?.pop?.('hud:action-menu');
      if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('pixos:tactical-hud', { detail: { type: 'reset', payload: {} } })
        );
      }
    },
    set_hud_theme: themeOrPreset => {
      if (typeof themeOrPreset === 'string') {
        emitHudEvent('theme', { theme: { preset: themeOrPreset } });
        return;
      }
      const themeObj = toPlainVal(themeOrPreset);
      emitHudEvent('theme', { theme: themeObj && typeof themeObj === 'object' ? themeObj : null });
    },
    reset_hud_theme: () => emitHudEvent('themeReset', {}),
    set_hud_timer: (label, seconds) => {
      emitHudEvent('timer', {
        visible: true,
        label: String(label || 'TIME'),
        seconds: Math.max(0, Number(seconds) || 0),
      });
    },
    clear_hud_timer: () => emitHudEvent('timer', { visible: false }),
    show_action_menu: options => {
      const ctx = engine.getContext?.();
      const world = ctx?.world || engine.world || engine.spritz?.world;
      if (world) world._selectedMenuAction = null;
      if (ctx) ctx.selectedMenuAction = null;
      emitHudEvent('actionMenu', { visible: true, options: toPlainVal(options) });
    },
    hide_action_menu: () => {
      const ctx = engine.getContext?.();
      const world = ctx?.world || engine.world || engine.spritz?.world;
      if (world) world._selectedMenuAction = null;
      if (ctx) ctx.selectedMenuAction = null;
      engine.uiFocus?.pop?.('hud:action-menu');
      emitHudEvent('actionMenu', { visible: false });
    },
    consume_menu_action: () => {
      const ctx = engine.getContext?.();
      const world = ctx?.world || engine.world || engine.spritz?.world;
      const action = world?._selectedMenuAction || ctx?.selectedMenuAction || undefined;
      if (world) world._selectedMenuAction = null;
      if (ctx) ctx.selectedMenuAction = null;
      return action;
    },
    show_damage_number: (x, y, dmg, opts) => {
      engine.hud?.damagePopups?.spawn(Number(x) || 0, Number(y) || 0, dmg, toPlainVal(opts) || {});
    },
    show_combo: (count, title) => {
      engine.hud?.damagePopups?.showCombo(Number(count) || 1, title || 'COMBO');
    },
    show_banner: (text, color, durationMs) => {
      engine.hud?.damagePopups?.showBanner(
        String(text || ''),
        color || '#3b82f6',
        durationMs ?? 1400
      );
    },
    show_battle_results: results => {
      emitHudEvent('battleResults', { visible: true, results: toPlainVal(results) });
    },
    update_health_bar: (unitId, hp, maxHp) => {
      emitHudEvent('unitHealth', { unitId, hp, maxHp });
    },
    update_mp_bar: (unitId, sp, maxSp) => {
      emitHudEvent('unitSp', { unitId, sp, maxSp });
    },
    update_stamina_bar: (unitId, val, maxVal) => {
      emitHudEvent('unitStamina', { unitId, val, maxVal });
    },
    update_turn_order: list => {
      emitHudEvent('turnOrder', toPlainVal(list));
    },
    toast: (msg, opts) => {
      const normalized = typeof opts === 'number' ? { duration: opts } : toPlainVal(opts) || {};
      return getUiMgr().toast(msg, normalized);
    },
    ui: new pixoscript.Table({
      meter: (id, spec) => getUiMgr().setMeter(id, toPlainVal(spec) || {}),
      counter: (id, spec) => getUiMgr().setCounter(id, toPlainVal(spec) || {}),
      panel: (id, spec) => getUiMgr().setPanel(id, toPlainVal(spec) || {}),
      menu: (id, spec) => getUiMgr().showMenu(id, toPlainVal(spec) || {}),
      select_menu: (id, indexOrValue) => getUiMgr().selectMenuItem(id, indexOrValue),
      consume_menu: id => getUiMgr().consumeMenuSelection(id) ?? undefined,
      has_open_menu: () => getUiMgr().hasOpenMenu(),
      hide_menu: id => getUiMgr().hideMenu(id),
      toast: (msg, opts) => getUiMgr().toast(msg, toPlainVal(opts) || {}),
      dismiss_toast: id => getUiMgr().dismissToast(id),
      set_visible: (id, visible) => getUiMgr().setVisible(id, visible),
      remove: id => getUiMgr().remove(id),
      clear: () => getUiMgr().clear(),
      snapshot: () => new pixoscript.Table(getUiMgr().getSnapshot()),
    }),
  };
}
