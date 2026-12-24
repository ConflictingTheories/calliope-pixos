/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { debugWarn } from '../../utils/debugLogger.js';

/**
 * Maps friendly key names used by game scripts to KeyboardEvent.key values.
 * Scripts say 'left'; the browser reports 'ArrowLeft'.
 */
const KEY_NAME_ALIASES = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  up: 'ArrowUp',
  down: 'ArrowDown',
  enter: 'Enter',
  return: 'Enter',
  tab: 'Tab',
  escape: 'Escape',
  esc: 'Escape',
  space: ' ',
  backspace: 'Backspace',
  delete: 'Delete',
  shift: 'Shift',
  ctrl: 'Control',
  control: 'Control',
  alt: 'Alt',
};

/**
 * Normalizes key name.
 * @param {string} key - Key.
 */
const KEY_TO_ACTION_ALIASES_DOWN = {
  up: ['move_up'],
  w: ['move_up'],
  arrowup: ['move_up'],
  down: ['move_down'],
  s: ['move_down'],
  arrowdown: ['move_down'],
  left: ['move_left'],
  a: ['move_left'],
  arrowleft: ['move_left'],
  right: ['move_right'],
  d: ['move_right'],
  arrowright: ['move_right'],
  ' ': ['interact', 'jump'],
  space: ['interact', 'jump'],
  enter: ['interact', 'confirm'],
  k: ['interact'],
  j: ['attack'],
  x: ['attack'],
  q: ['cam_left'],
  e: ['cam_right'],
  r: ['run'],
  shift: ['run', 'sprint'],
  f: ['secondary', 'attack_thrust'],
  c: ['fixed_camera', 'select_btn', 'case_board'],
  h: ['heal', 'help'],
  l: ['parry'],
  n: ['noir_vision'],
  z: ['undo', 'camera_rotate_left'],
  escape: ['cancel', 'clear_speech', 'start', 'menu'],
  esc: ['cancel', 'clear_speech', 'start', 'menu'],
  m: ['menu'],
  tab: ['select_btn', 'switch_unit'],
};

const KEY_TO_ACTION_ALIASES_PRESSED = {
  ...KEY_TO_ACTION_ALIASES_DOWN,
  e: ['interact', 'confirm'],
};

/**
 * Normalizes key name.
 * @param {string} key - Key.
 */
function normalizeKeyName(key) {
  if (!key || typeof key !== 'string') return key;
  const lower = key.toLowerCase();
  return KEY_NAME_ALIASES[lower] || key;
}

/**
 * Creates input, action-buffer, and particle PixoScript bindings.
 */
export function createInputAndCoreBindings({ engine, getWorld, pixoscript, toPlainVal }) {
  return {
    // input functions
    bind_action: (action, inputType, inputValue) => {
      try {
        engine.inputManager?.bindAction(action, inputType, inputValue);
      } catch (e) {
        debugWarn('PixoScriptLibrary', 'bind_action failed', e);
      }
    },
    unbind_action: (action, inputType) => {
      try {
        engine.inputManager?.unbindAction(action, inputType);
      } catch (e) {
        debugWarn('PixoScriptLibrary', 'unbind_action failed', e);
      }
    },
    register_action_hook: (action, hook) => {
      try {
        engine.inputManager?.registerActionHook(action, hook);
      } catch (e) {
        debugWarn('PixoScriptLibrary', 'register_action_hook failed', e);
      }
    },
    is_action_active: action => {
      try {
        if (engine.isGameplayLocked?.() || getWorld(engine)?.isPaused) return false;
        return engine.inputManager ? engine.inputManager.isActionActive(action) : false;
      } catch (e) {
        debugWarn('PixoScriptLibrary', 'is_action_active failed', e);
        return false;
      }
    },
    is_action_held: action => {
      try {
        if (engine.isGameplayLocked?.() || getWorld(engine)?.isPaused) return false;
        return engine.inputManager ? engine.inputManager.isActionActive(action) : false;
      } catch (e) {
        debugWarn('PixoScriptLibrary', 'is_action_held failed', e);
        return false;
      }
    },
    is_action_pressed: action => {
      try {
        if (engine.isGameplayLocked?.() || getWorld(engine)?.isPaused) return false;
        return engine.inputManager ? engine.inputManager.isActionPressed(action) : false;
      } catch (e) {
        debugWarn('PixoScriptLibrary', 'is_action_pressed failed', e);
        return false;
      }
    },
    is_action_buffered: (action, windowMs = 150) => {
      try {
        if (engine.isGameplayLocked?.() || getWorld(engine)?.isPaused) return false;
        return typeof engine.inputManager?.isActionBuffered === 'function'
          ? engine.inputManager.isActionBuffered(action, Number(windowMs) || 150)
          : false;
      } catch (e) {
        debugWarn('PixoScriptLibrary', 'is_action_buffered failed', e);
        return false;
      }
    },
    consume_buffered_action: (action, windowMs = 150) => {
      try {
        if (engine.isGameplayLocked?.() || getWorld(engine)?.isPaused) return false;
        return typeof engine.inputManager?.consumeBufferedAction === 'function'
          ? engine.inputManager.consumeBufferedAction(action, Number(windowMs) || 150)
          : false;
      } catch (e) {
        debugWarn('PixoScriptLibrary', 'consume_buffered_action failed', e);
        return false;
      }
    },
    get_action_input: action => {
      try {
        if (engine.isGameplayLocked?.() || getWorld(engine)?.isPaused) return null;
        return engine.inputManager ? engine.inputManager.getActionInput(action) : null;
      } catch (e) {
        debugWarn('PixoScriptLibrary', 'get_action_input failed', e);
        return null;
      }
    },
    input_pressed: key => {
      try {
        if (engine.isGameplayLocked?.() || getWorld(engine)?.isPaused) return false;
        const im = engine.inputManager;
        if (im && typeof key === 'string' && im.isActionPressed?.(key)) {
          return true;
        }
        const kb = im?.keyboard;
        if (kb) {
          if (kb.wasKeyPressed(key)) return true;
          if (kb.wasCodePressed(normalizeKeyName(key))) return true;
        }
        if (im && typeof key === 'string') {
          const actions = KEY_TO_ACTION_ALIASES_PRESSED[key.toLowerCase()];
          if (actions) {
            for (let i = 0; i < actions.length; i++) {
              if (im.isActionPressed?.(actions[i])) return true;
            }
          }
        }
        return false;
      } catch {
        return false;
      }
    },
    input_down: key => {
      try {
        if (engine.isGameplayLocked?.() || getWorld(engine)?.isPaused) return false;
        const im = engine.inputManager;
        if (
          im &&
          typeof key === 'string' &&
          (im.isActionActive?.(key) || im.virtualActions?.[key])
        ) {
          return true;
        }
        const kb = im?.keyboard;
        if (kb) {
          if (kb.isKeyPressed(key)) return true;
          if (kb.isCodePressed(normalizeKeyName(key))) return true;
        }
        if (im && typeof key === 'string') {
          const actions = KEY_TO_ACTION_ALIASES_DOWN[key.toLowerCase()];
          if (actions) {
            for (let i = 0; i < actions.length; i++) {
              const act = actions[i];
              if (im.isActionActive?.(act) || im.virtualActions?.[act]) return true;
            }
          }
        }
        return false;
      } catch {
        return false;
      }
    },

    // particle functions
    emit_particles: (posTbl, cfgTbl) => {
      try {
        const pos = pixoscript.utils.ensureArray(toPlainVal(posTbl) || [0, 0, 0]);
        const cfg = { ...(toPlainVal(cfgTbl) || {}) };
        for (const vecKey of ['color', 'gravity', 'velocity', 'area']) {
          if (cfg[vecKey] != null) {
            cfg[vecKey] = pixoscript.utils.ensureArray(toPlainVal(cfg[vecKey]));
          }
        }
        if (engine.renderManager?.particleManager) {
          const presetCfg = cfg.preset
            ? engine.renderManager.particleManager.preset(cfg.preset) || {}
            : {};
          engine.renderManager.particleManager.emit(pos, { ...presetCfg, ...cfg });
        }
      } catch (e) {
        debugWarn('PixoScriptLibrary', 'emit_particles failed', e);
      }
    },
    clear_particles: () => {
      try {
        if (engine.renderManager?.particleManager) {
          engine.renderManager.particleManager.particles = [];
        }
      } catch (e) {
        debugWarn('PixoScriptLibrary', 'clear_particles failed', e);
      }
    },
    get_particle_count: () => {
      try {
        return engine.renderManager?.particleManager?.particles?.length ?? 0;
      } catch (e) {
        debugWarn('PixoScriptLibrary', 'get_particle_count failed', e);
        return 0;
      }
    },
  };
}
