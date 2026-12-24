/**
 * Menu system for PixoSpritz engine.
 *
 * Menus are UI overlays: main menu, pause menu, inventory, dialog boxes.
 * Defined as data (JSON), rendered by the player's UI layer.
 * @param {string} item - Item.
 * @param {number} index - Index.
 * @returns {{ id: string, label: any, action: Action, enabled: boolean }|{ id: string, label: string, action: string, enabled: boolean }|{ id: string, label: string, enabled: boolean }}
 */

import { dispatchEngineEvent } from '../utils/eventTarget.js';
import { openWorldZone } from '../scene/worldZoneStack.js';
import { debugWarn } from '../../utils/debugLogger.js';

function normalizeMenuItem(item, index) {
  if (typeof item === 'string') {
    const label = item;
    const lower = label.toLowerCase();
    let action = 'custom';
    if (lower === 'resume' || lower === 'close' || lower === 'back') action = 'resume';
    else if (lower.includes('control')) action = 'open_controls';
    else if (lower.includes('setting')) action = 'open_settings';
    else if (lower.includes('save')) action = 'save_game';
    else if (lower.includes('load') || lower.includes('continue')) action = 'load_game';
    else if (lower.includes('troph') || lower.includes('achieve')) action = 'open_trophies';
    else if (lower.includes('start') || lower.includes('new')) action = 'new_game';
    return {
      id: `item_${index}`,
      label,
      action,
      enabled: true,
    };
  }
  if (!item || typeof item !== 'object') {
    return { id: `item_${index}`, label: `Option ${index + 1}`, action: 'custom', enabled: true };
  }
  return {
    ...item,
    id: item.id || `item_${index}`,
    label: item.label || item.title || item.id || `Option ${index + 1}`,
    enabled: item.enabled !== false,
  };
}

/**
 * MenuManager class.
 */
export class MenuManager {
  /**
   * @param {GLEngine} engine - Engine.
   */
  constructor(engine) {
    this.engine = engine;
    this.menus = new Map(); // id -> menu definition
    this.activeMenu = null;
    this.selection = 0;
  }

  /**
   * Gets world.
   * @returns {*|null}
   */
  _getWorld() {
    return this.engine?.getWorld?.() || this.engine?.spritz?.world || this.engine?.world || null;
  }

  /**
   * Register a menu definition.
   * @param {object} menu - { id, title, items: [{ id, label, action }] }
   */
  register(menu) {
    if (!menu?.id) throw new Error('Menu must have an id');
    const items = Array.isArray(menu.items)
      ? menu.items.map((item, idx) => normalizeMenuItem(item, idx))
      : [];
    this.menus.set(menu.id, { ...menu, items });
  }

  /**
   * Register all menus declared in `manifest.menus` (e.g. `start`, `pause`, custom IDs).
   * @param {Record<string, object>|null|undefined} menus
   */
  registerManifestMenus(menus) {
    if (!menus || typeof menus !== 'object') return;
    for (const [id, def] of Object.entries(menus)) {
      if (!def || typeof def !== 'object') continue;
      this.register({
        id,
        title: def.title || id.toUpperCase(),
        items: Array.isArray(def.items) ? def.items : [],
      });
    }
  }

  /**
   * Show a menu.
   * @param {string} id - Menu ID
   */
  show(id) {
    const menu = this.menus.get(id);
    if (!menu) {
      debugWarn('MenuManager', `Menu not found: ${id}`);
      return;
    }
    const wasActive = Boolean(this.activeMenu);
    this.activeMenu = menu;
    this.selection = 0;
    const world = this._getWorld();
    if (world) {
      if (!wasActive) {
        this._wasPausedBeforeMenu = Boolean(world.isPaused);
      }
      world._activeMenu = menu;
      world.isPaused = true;
    }
    this.engine?.uiFocus?.push?.('menu-manager', {
      blocksGameplay: true,
      blocksPicker: true,
    });
  }

  /**
   * Hide the active menu.
   */
  hide() {
    const wasActive = Boolean(this.activeMenu);
    const wasPausedBefore = Boolean(this._wasPausedBeforeMenu);
    this.activeMenu = null;
    this.selection = 0;
    this._wasPausedBeforeMenu = false;
    const world = this._getWorld();
    if (world) {
      world._activeMenu = null;
      if (wasActive && !wasPausedBefore) {
        world.isPaused = false;
      }
    }
    this.engine?.uiFocus?.pop?.('menu-manager');
  }

  /**
   * Move selection up/down.
   * @param {number} dir - -1 for up, 1 for down
   */
  moveSelection(dir) {
    if (!this.activeMenu || !Array.isArray(this.activeMenu.items)) return;
    const count = this.activeMenu.items.length;
    if (count <= 0) return;
    this.selection = (((this.selection + dir) % count) + count) % count;
  }

  /**
   * Handle a keyboard key while a menu is active.
   * @param {string} key
   * @returns {boolean} True if handled
   */
  handleKeyDown(key) {
    if (!this.activeMenu) return false;
    if (key === 'ArrowUp' || key === 'w' || key === 'W') {
      this.moveSelection(-1);
      return true;
    }
    if (key === 'ArrowDown' || key === 's' || key === 'S') {
      this.moveSelection(1);
      return true;
    }
    if (key === 'Enter' || key === ' ') {
      this.select();
      return true;
    }
    if (key === 'Escape') {
      this.hide();
      return true;
    }
    return false;
  }

  /**
   * Handle gamepad edge presses while a MenuManager menu is active.
   * @param {import('../input/Gamepad.js').default} gamepad
   * @returns {boolean} True if handled
   */
  handleGamepadInput(gamepad) {
    if (!this.activeMenu || !gamepad?.wasButtonPressed) return false;
    if (gamepad.wasButtonPressed('move_up')) {
      this.moveSelection(-1);
      return true;
    }
    if (gamepad.wasButtonPressed('move_down')) {
      this.moveSelection(1);
      return true;
    }
    if (gamepad.wasButtonPressed('a')) {
      this.select();
      return true;
    }
    if (gamepad.wasButtonPressed('b') || gamepad.wasButtonPressed('start')) {
      this.hide();
      return true;
    }
    return false;
  }

  /**
   * Activate the selected item and dispatch built-in or host menu actions.
   * @returns {*|null}
   */
  select() {
    if (!this.activeMenu || !Array.isArray(this.activeMenu.items)) return null;
    const item = this.activeMenu.items[this.selection];
    if (!item || item.enabled === false) return null;
    return this.executeItem(item, this.activeMenu.id);
  }

  /**
   * Execute a single normalized menu item through canonical engine subsystems.
   * Shared by both `select()` and host console overlays (e.g. `PlayingView`).
   * @param {object} item
   * @param {string|null} [menuId]
   * @returns {*|null}
   */
  executeItem(item, menuId = this.activeMenu?.id || null) {
    if (!item || item.enabled === false) return null;

    if (typeof item.onSelect === 'function') {
      item.onSelect(item, this);
    }

    const action = typeof item.action === 'string' ? item.action : '';
    const world = this._getWorld();

    if (action === 'resume' || action === 'close' || action === 'back') {
      this.hide();
    } else if (action === 'open_menu' && item.target) {
      this.show(item.target);
    } else if (action.startsWith('open_menu:')) {
      this.show(action.slice('open_menu:'.length));
    } else if (action === 'load_map' || action.startsWith('load_map:') || item.map) {
      const mapId =
        item.map ||
        (action.startsWith('load_map:') ? action.slice('load_map:'.length) : item.target);
      if (mapId && world) {
        const loadPromise = openWorldZone(world, mapId, { remotely: true });
        if (loadPromise) {
          Promise.resolve(loadPromise).catch(err =>
            debugWarn('MenuManager', 'Menu load_map failed:', err)
          );
        }
      }
      this.hide();
    } else if (action.startsWith('script:') || item.script) {
      const scriptPath = item.script || action.slice('script:'.length);
      if (scriptPath) {
        const runPromise =
          typeof this.engine?.runScript === 'function'
            ? this.engine.runScript(scriptPath)
            : world?.runScript?.(scriptPath);
        if (runPromise) {
          Promise.resolve(runPromise).catch(err =>
            debugWarn('MenuManager', 'Menu script failed:', err)
          );
        }
      }
      this.hide();
    } else if (action.startsWith('cutscene:') || item.cutscene) {
      const cutscenePath = item.cutscene || action.slice('cutscene:'.length);
      if (cutscenePath) {
        const runPromise = this.engine?.cutsceneManager?.playPxcFile?.(cutscenePath);
        if (runPromise) {
          Promise.resolve(runPromise).catch(err =>
            debugWarn('MenuManager', 'Menu cutscene failed:', err)
          );
        }
      }
      this.hide();
    } else {
      dispatchEngineEvent(this.engine, 'pixos:menu-action', {
        menuId,
        item,
        action: action || null,
      });
      if (
        action === 'open_controls' ||
        action === 'open_settings' ||
        action === 'save_game' ||
        action === 'load_game' ||
        action === 'open_trophies'
      ) {
        this.hide();
      }
    }

    return item.action ?? item;
  }

  /**
   * Get the active menu (for UI rendering).
   * @returns {Object|null}
   */
  getActive() {
    if (!this.activeMenu) return null;
    return {
      ...this.activeMenu,
      selection: this.selection,
    };
  }
}

export default MenuManager;
