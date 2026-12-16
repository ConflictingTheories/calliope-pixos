/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine   	       **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import { EventLoader } from '@Engine/utils/loaders/index.js';
import { debug } from '@Engine/utils/debug-logger.js';
import CallbackManager from '@Engine/scripting/CallbackManager.js';
import { createCharacterBindings } from '@Engine/scripting/bindings/characterBindings.js';
import { createHudBindings } from '@Engine/scripting/bindings/hudBindings.js';
import { createRenderBindings } from '@Engine/scripting/bindings/cameraVfxBindings.js';
import { createStateSaveBindings } from '@Engine/scripting/bindings/stateSaveBindings.js';
import { createAudioBindings } from '@Engine/scripting/bindings/audioBindings.js';
import { createCutsceneBindings } from '@Engine/scripting/bindings/cutsceneBindings.js';
import { createDialogueBindings } from '@Engine/scripting/bindings/dialogueBindings.js';
import { createZoneBindings } from '@Engine/scripting/bindings/zoneBindings.js';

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
 * @returns {*}
 */
function normalizeKeyName(key) {
  if (!key || typeof key !== 'string') return key;
  const lower = key.toLowerCase();
  return KEY_NAME_ALIASES[lower] || key;
}

export default class PixoScriptLibrary {
  /**
   * Constructor
   * @param {pixoscript} pixoscript - PixoScript Library
   * @constructor
   * @param {string} [InterpreterClass] - Interpreter class.
   */
  constructor(pixoscript, InterpreterClass = null) {
    this.pixoscript = pixoscript;
    this.InterpreterClass = InterpreterClass;
  }

  /**
   * Create Script Environment
   */
  getLibrary = (engine, envScope) => {
    debug('PixoScriptLibrary', 'creating library', { envScope });

    const loadPackageText = async filePath => {
      try {
        if (engine.assetLoader && typeof engine.assetLoader.load === 'function') {
          const loaded = await engine.assetLoader.load(filePath);
          if (loaded != null) return loaded;
        }
      } catch {
        // Fallback to zip or HTTP below
      }
      const zip = engine.spritz?.zip || engine.world?.spritz?.zip || engine.spritz?.bundleZip;
      if (zip && typeof zip.file === 'function') {
        try {
          const entry = zip.file(filePath);
          if (entry && typeof entry.async === 'function') {
            return await entry.async('string');
          }
        } catch {
          // Fallback to remote manifest below
        }
      }
      if (engine.manifestUrl && typeof fetch === 'function') {
        try {
          const base = engine.manifestUrl.replace(/[^/]+$/, '');
          const res = await fetch(`${base}${filePath}`);
          if (res.ok) return res.text();
        } catch {
          return null;
        }
      }
      return null;
    };

    const toPlainVal = val => (val && typeof val.toObject === 'function' ? val.toObject() : val);
    const toLuaVal = val => {
      if (val == null) return undefined;
      if (typeof val !== 'object') return val;
      if (val instanceof this.pixoscript.Table) return val;
      if (Array.isArray(val)) {
        return new this.pixoscript.Table(val.map(item => toLuaVal(item)));
      }
      const tbl = new this.pixoscript.Table();
      for (const [k, v] of Object.entries(val)) {
        tbl.rawset(k, toLuaVal(v));
      }
      return tbl;
    };

    const lib = {
      // passed in scope
      ...envScope,
      // core functions
      get_caller: () => envScope._this,
      get_subject: () => envScope.subject,
      get_map: () => envScope.map || envScope.zone,
      get_zone: () => envScope.map || envScope.zone,
      get_world: () => engine.spritz.world,

      // network functions
      send_action: (payload, asAction = false) => {
        const { networkManager } = engine;
        const plain = toPlainVal(payload);
        if (networkManager && networkManager.ws && plain) {
          const sent = networkManager.sendAction(plain);
          if (asAction) return () => Promise.resolve(sent);
          return sent;
        }
        if (asAction) return () => Promise.resolve(false);
        return false;
      },

      // sprite movement & positioning
      get_sprite_pos: spriteId => {
        try {
          const world = engine.world || engine.spritz?.world;
          if (!world) return undefined;
          const sprite =
            world.spriteDict?.[spriteId] || world.currentZone?.getSpriteById?.(spriteId);
          if (!sprite || !sprite.pos) return undefined;
          const p = sprite.pos;
          const arr = Array.isArray(p) ? p : [p.x, p.y, p.z];
          return new this.pixoscript.Table(arr);
        } catch (e) {
          console.warn('get_sprite_pos failed', e);
          return undefined;
        }
      },
      set_sprite_pos: (spriteId, x, y, z) => {
        try {
          const world = engine.world || engine.spritz?.world;
          if (!world) return;
          const zone = world.currentZone || envScope.zone || envScope.map;
          const sprite = zone?.getSpriteById?.(spriteId) || world.spriteDict?.[spriteId];
          if (!sprite || !sprite.pos) return;
          let tz = z;
          if ((tz === undefined || tz === null) && zone && typeof zone.getHeight === 'function') {
            const prevZ = Array.isArray(sprite.pos) ? sprite.pos[2] : sprite.pos?.z;
            tz = zone.getHeight(x, y, typeof prevZ === 'number' ? prevZ : null);
          }
          const p = sprite.pos;
          if (Array.isArray(p)) {
            p[0] = x;
            p[1] = y;
            if (typeof tz === 'number' && !Number.isNaN(tz)) p[2] = tz;
          } else {
            p.x = x;
            p.y = y;
            if (typeof tz === 'number' && !Number.isNaN(tz)) p.z = tz;
          }
        } catch (e) {
          console.warn('set_sprite_pos failed', e);
        }
      },
      move_sprite: (spriteId, location, running) => {
        if (typeof location === 'number' && typeof running === 'number') {
          try {
            const world = engine.world || engine.spritz?.world;
            const zone = world?.currentZone || envScope.zone;
            const sprite = zone?.getSpriteById?.(spriteId) || world?.spriteDict?.[spriteId];
            if (!sprite || !sprite.pos) return false;
            const dx = location;
            const dy = running;
            const prevX = sprite.pos.x;
            const prevY = sprite.pos.y;
            const prevZ = typeof sprite.pos.z === 'number' ? sprite.pos.z : null;
            const nx = prevX + dx;
            const ny = prevY + dy;
            if (
              !zone ||
              typeof zone.isWalkable !== 'function' ||
              zone.isWalkable(nx, ny, undefined, spriteId)
            ) {
              sprite.pos.x = nx;
              sprite.pos.y = ny;
              if (zone && typeof zone.getHeight === 'function') {
                let refZ = prevZ;
                if (typeof zone.getCellAttribute === 'function' && zone.bounds) {
                  const prevCellX = Math.floor(prevX);
                  const prevCellY = Math.floor(prevY);
                  const nextCellX = Math.floor(nx);
                  const nextCellY = Math.floor(ny);
                  if (prevCellX !== nextCellX || prevCellY !== nextCellY) {
                    const fromAttr = zone.getCellAttribute(
                      prevCellX - zone.bounds[0],
                      prevCellY - zone.bounds[1]
                    );
                    if (
                      (fromAttr?.elevationType === 'stairs' ||
                        fromAttr?.elevationType === 'ladder') &&
                      typeof fromAttr.upperZ === 'number'
                    ) {
                      const sDir = String(fromAttr.stairsDir || 'N').toUpperCase();
                      const exitingTop =
                        (sDir === 'N' && dy > 0) ||
                        (sDir === 'S' && dy < 0) ||
                        (sDir === 'E' && dx > 0) ||
                        (sDir === 'W' && dx < 0);
                      if (exitingTop) {
                        refZ = Math.max(refZ ?? 0, fromAttr.upperZ);
                      }
                    }
                  }
                }
                const h = zone.getHeight(nx, ny, refZ);
                if (typeof h === 'number' && !Number.isNaN(h)) sprite.pos.z = h;
              }
            }
            if (Math.abs(dx) >= Math.abs(dy) && dx !== 0) {
              sprite.setFacing?.(dx > 0 ? 'E' : 'W');
            } else if (dy !== 0) {
              sprite.setFacing?.(dy > 0 ? 'S' : 'N');
            }
            if (dx !== 0 || dy !== 0) {
              sprite._lastMoveTime =
                typeof performance !== 'undefined' ? performance.now() : (engine.time ?? 0);
              sprite.playAnimation?.('walk');
            }
            return true;
          } catch (e) {
            console.warn('move_sprite step failed', e);
            return false;
          }
        }
        return () =>
          new Promise(resolve => {
            debug('PixoScript', 'moving sprite via lua', {
              zone: envScope.zone,
              spriteId,
              location,
              running,
            });
            return envScope.zone
              .moveSprite(spriteId, this.pixoscript.utils.ensureArray(location.toObject()), running)
              .then(() => {
                debug('PixoScript', 'moved sprite via lua', {
                  zone: envScope.zone,
                  spriteId,
                  location,
                  running,
                });
                resolve();
              });
          });
      },

      // camera functions
      set_camera: () => {
        engine.renderManager.camera.setCamera();
      },
      get_camera_vector: () => engine.renderManager.camera.cameraTarget,
      look_at: (pos, trgt, up) => {
        const position = this.pixoscript.utils.ensureArray(pos.toObject());
        const target = this.pixoscript.utils.ensureArray(trgt.toObject());
        const upDir = this.pixoscript.utils.ensureArray(up.toObject());
        engine.renderManager.camera.lookAt(position, target, upDir);
      },
      pan_camera: (from, to, duration) => {
        debug('PixoScript', 'panning camera via lua', { from, to, duration });
        return () =>
          new Promise(resolve => {
            engine.spritz.world.addEvent(
              new EventLoader(
                engine,
                'camera',
                ['pan', { from, to, duration }],
                engine.spritz.world,
                async () => resolve()
              )
            );
          });
      },
      _pan: (direction, radians = Math.PI / 4) => {
        if (direction === 'CCW') {
          engine.renderManager.camera.panCCW(this.pixoscript.utils.coerceToNumber(radians));
        } else {
          engine.renderManager.camera.panCW(this.pixoscript.utils.coerceToNumber(radians));
        }
      },
      pitch: (direction, radians = Math.PI / 4) => {
        if (direction === 'CCW') {
          engine.renderManager.camera.pitchCCW(this.pixoscript.utils.coerceToNumber(radians));
        } else {
          engine.renderManager.camera.pitchCW(this.pixoscript.utils.coerceToNumber(radians));
        }
      },
      tilt: (direction, radians = Math.PI / 4) => {
        if (direction === 'CCW') {
          engine.renderManager.camera.tiltCCW(this.pixoscript.utils.coerceToNumber(radians));
        } else {
          engine.renderManager.camera.tiltCW(this.pixoscript.utils.coerceToNumber(radians));
        }
      },
      focus_camera: (target, options = {}) => {
        const targetObj = toPlainVal(target) || { x: 0, y: 0, z: 0 };
        const opts = toPlainVal(options) || {};
        if (opts.instant) {
          const camera = engine.renderManager.camera;
          const Vector = engine.utils.Vector;
          camera.cameraTarget = new Vector(targetObj.x || 0, targetObj.y || 0, targetObj.z || 0);
          if (opts.distance !== undefined) camera.cameraDistance = opts.distance;
          if (opts.yaw !== undefined) camera.yaw = opts.yaw;
          if (opts.pitch !== undefined) camera.pitch = opts.pitch;
          if (opts.mode === 'top-down') {
            camera.pitch = Math.PI / 2 - 0.01;
          } else if (opts.mode === 'isometric') {
            camera.yaw = opts.yaw !== undefined ? opts.yaw : Math.PI / 4;
            camera.pitch = opts.pitch !== undefined ? opts.pitch : Math.PI / 6;
          } else if (opts.mode === 'fps') {
            camera.cameraDistance = 0.1;
          }
          camera.updateViewFromAngles();
          return () => Promise.resolve();
        }
        return () =>
          new Promise(resolve => {
            debug('PixoScript', 'focusing camera via lua', { target: targetObj, options: opts });
            engine.spritz.world.addEvent(
              new EventLoader(
                engine,
                'camera',
                [
                  'focus',
                  {
                    target: targetObj,
                    mode: opts.mode || 'orbital',
                    distance: opts.distance,
                    yaw: opts.yaw,
                    pitch: opts.pitch,
                    bind: opts.bind,
                    instant: opts.instant,
                    duration: opts.duration || 1.0,
                  },
                ],
                engine.spritz.world,
                async () => resolve()
              )
            );
          });
      },
      zoom_camera: (value, isDelta = false) => {
        const camera = engine.renderManager.camera;
        const numValue = this.pixoscript.utils.coerceToNumber(value);
        if (isDelta) {
          camera.zoom(numValue);
        } else {
          camera.cameraDistance = Math.max(0.1, numValue);
          camera.updateViewFromAngles();
        }
      },
      get_camera_state: () => {
        const camera = engine.renderManager.camera;
        return new this.pixoscript.Table({
          target: { x: camera.cameraTarget.x, y: camera.cameraTarget.y, z: camera.cameraTarget.z },
          position: {
            x: camera.cameraPosition.x,
            y: camera.cameraPosition.y,
            z: camera.cameraPosition.z,
          },
          yaw: camera.yaw,
          pitch: camera.pitch,
          distance: camera.cameraDistance,
          direction: camera.cameraDir,
        });
      },
      bind_camera: (target, opts) => {
        try {
          const camera = engine.renderManager?.camera;
          const world = engine.world || engine.spritz?.world;
          const plainOpts = toPlainVal(opts) || {};
          const targetId = typeof target === 'string' ? target : target?.id || null;
          if (world && targetId) world._cameraTarget = targetId;
          if (camera && typeof camera.bindTarget === 'function') {
            camera.bindTarget(target, plainOpts);
            return;
          }
          if (world && targetId && camera) {
            camera.setMode('follow');
          }
        } catch (e) {
          console.warn('bind_camera failed', e);
        }
      },
      unbind_camera: () => {
        try {
          const camera = engine.renderManager?.camera;
          const world = engine.world || engine.spritz?.world;
          if (world) world._cameraTarget = null;
          if (camera && typeof camera.unbindTarget === 'function') {
            camera.unbindTarget();
            return;
          }
        } catch (e) {
          console.warn('unbind_camera failed', e);
        }
      },
      get_camera_target: () => {
        try {
          const camera = engine.renderManager?.camera;
          if (camera && typeof camera.getBoundTarget === 'function') {
            return camera.getBoundTarget();
          }
          const world = engine.world || engine.spritz?.world;
          return world?._cameraTarget || null;
        } catch {
          return null;
        }
      },

      // input functions
      bind_action: (action, inputType, inputValue) => {
        try {
          engine.inputManager?.bindAction(action, inputType, inputValue);
        } catch (e) {
          console.warn('bind_action failed', e);
        }
      },
      unbind_action: (action, inputType) => {
        try {
          engine.inputManager?.unbindAction(action, inputType);
        } catch (e) {
          console.warn('unbind_action failed', e);
        }
      },
      register_action_hook: (action, hook) => {
        try {
          engine.inputManager?.registerActionHook(action, hook);
        } catch (e) {
          console.warn('register_action_hook failed', e);
        }
      },
      is_action_active: action => {
        try {
          return engine.inputManager ? engine.inputManager.isActionActive(action) : false;
        } catch (e) {
          console.warn('is_action_active failed', e);
          return false;
        }
      },
      is_action_held: action => {
        try {
          return engine.inputManager ? engine.inputManager.isActionActive(action) : false;
        } catch (e) {
          console.warn('is_action_held failed', e);
          return false;
        }
      },
      is_action_pressed: action => {
        try {
          return engine.inputManager ? engine.inputManager.isActionPressed(action) : false;
        } catch (e) {
          console.warn('is_action_pressed failed', e);
          return false;
        }
      },
      get_action_input: action => {
        try {
          return engine.inputManager ? engine.inputManager.getActionInput(action) : null;
        } catch (e) {
          console.warn('get_action_input failed', e);
          return null;
        }
      },
      input_pressed: key => {
        try {
          const kb = engine.inputManager?.keyboard;
          if (kb) {
            if (kb.wasKeyPressed(key)) return true;
            if (kb.wasCodePressed(normalizeKeyName(key))) return true;
          }
          const gp = engine.inputManager?.gamepad;
          if (gp) return gp.keyPressed(key);
          return false;
        } catch {
          return false;
        }
      },
      input_down: key => {
        try {
          const kb = engine.inputManager?.keyboard;
          if (kb) {
            if (kb.isKeyPressed(key)) return true;
            if (kb.isCodePressed(normalizeKeyName(key))) return true;
          }
          const gp = engine.inputManager?.gamepad;
          if (gp) return gp.keyDown(key);
          return false;
        } catch {
          return false;
        }
      },

      // effect & particle functions
      set_effect: (name, active, params) => {
        try {
          const em = engine.renderManager && engine.renderManager.effectManager;
          if (em && typeof em.enableEffect === 'function') {
            if (active) {
              const pObj = toPlainVal(params);
              if (pObj && typeof em.setEffectParams === 'function') {
                em.setEffectParams(name, pObj);
              }
              em.enableEffect(name);
            } else if (typeof em.disableEffect === 'function') {
              em.disableEffect(name);
            }
          } else {
            debug('PixoScript', 'set_effect: EffectManager not available', name, active);
          }
        } catch (e) {
          console.warn('pixos.set_effect failed', e);
        }
      },
      set_skybox_shader: async shaderName => {
        if (engine.renderManager?.skyboxManager?.setSkyboxShader) {
          await engine.renderManager.skyboxManager.setSkyboxShader(shaderName);
        }
      },
      emit_particles: (posTbl, cfgTbl) => {
        try {
          const pos = this.pixoscript.utils.ensureArray(toPlainVal(posTbl) || [0, 0, 0]);
          const cfg = { ...(toPlainVal(cfgTbl) || {}) };
          for (const vecKey of ['color', 'gravity', 'velocity', 'area']) {
            if (cfg[vecKey] != null) {
              cfg[vecKey] = this.pixoscript.utils.ensureArray(toPlainVal(cfg[vecKey]));
            }
          }
          if (engine.renderManager?.particleManager) {
            const presetCfg = cfg.preset
              ? engine.renderManager.particleManager.preset(cfg.preset) || {}
              : {};
            engine.renderManager.particleManager.emit(pos, { ...presetCfg, ...cfg });
          }
        } catch (e) {
          console.warn('emit_particles failed', e);
        }
      },
      create_particles: (posTbl, presetName) => {
        try {
          const pos = this.pixoscript.utils.ensureArray(toPlainVal(posTbl) || [0, 0, 0]);
          const preset = presetName || null;
          if (engine.renderManager?.particleManager) {
            const cfg = preset ? engine.renderManager.particleManager.preset(preset) : {};
            engine.renderManager.particleManager.emit(pos, cfg || {});
          }
        } catch (e) {
          console.warn('create_particles failed', e);
        }
      },
      clear_particles: () => {
        try {
          if (engine.renderManager?.particleManager) {
            engine.renderManager.particleManager.particles = [];
          }
        } catch (e) {
          console.warn('clear_particles failed', e);
        }
      },
      get_particle_count: () => {
        try {
          return engine.renderManager?.particleManager?.particles?.length ?? 0;
        } catch (e) {
          console.warn('get_particle_count failed', e);
          return 0;
        }
      },

      // math & table utilities
      vector: tbl => {
        const plain = toPlainVal(tbl);
        const arr = this.pixoscript.utils.ensureArray(plain || []);
        const [x = 0, y = 0, z = 0] = Array.isArray(arr)
          ? arr
          : [plain?.x ?? 0, plain?.y ?? 0, plain?.z ?? 0];
        return new engine.utils.Vector(x, y, z);
      },
      vec_sub: (a, b) => a.sub(b),
      sync: async p => {
        const items = toPlainVal(p);
        const list = Array.isArray(items) ? items : Object.values(items || {});
        for (const a of list) {
          if (typeof a === 'function') await a();
          else if (a && typeof a.then === 'function') await a;
        }
      },
      as_obj: tbl => toPlainVal(tbl),
      as_array: tbl => (tbl == null ? [] : this.pixoscript.utils.ensureArray(toPlainVal(tbl))),
      as_table: obj => toLuaVal(obj) || new this.pixoscript.Table(),
      log: msg => debug('PixoScript', msg),
      to: (obj, tbl) => {
        if (!obj || typeof obj !== 'object' || tbl == null) return;
        const plain = toPlainVal(tbl);
        if (!plain || typeof plain !== 'object') return;
        for (const [key, value] of Object.entries(plain)) {
          obj[key] = value;
        }
      },
      from: (obj, key) => {
        if (obj == null) return undefined;
        let val;
        if (typeof obj.get === 'function') val = obj.get(key);
        else if (typeof obj.toObject === 'function') val = obj.toObject()?.[key];
        else val = obj[key];
        if (val === null) return undefined;
        return Array.isArray(val) ? new this.pixoscript.Table(val) : val;
      },
      length: tbl => {
        if (!tbl) return 0;
        if (typeof tbl.length === 'number') return tbl.length;
        if (typeof tbl.toObject === 'function') {
          const obj = tbl.toObject();
          return Array.isArray(obj) ? obj.length : Object.keys(obj || {}).length;
        }
        return typeof tbl === 'object' ? Object.keys(tbl).length : 0;
      },
      callback_finish: success => {
        debug('PixoScript', 'callback finish', { success });
        if (envScope.finish) envScope.finish(success > 0);
      },

      // Mode API
      set_mode: (name, params) => {
        try {
          debug('PixoScript', 'pixos.set_mode called ->', name, params);
          const world = engine.world || engine.spritz?.world;
          const mm = engine.modeManager || world?.modeManager;
          if (!mm) return;
          const p = toPlainVal(params);
          const applyMode = (fromPendingZone = false) => {
            if (fromPendingZone && mm.getMode?.() === name && p === undefined) return;
            const zone = engine.spritz?.world?.currentZone || envScope.zone;
            if (!mm.registered?.[name] && zone && typeof zone.loadMode === 'function') {
              return zone.loadMode(name);
            }
            return mm.set(name, p);
          };
          if (world?._pendingZoneLoad && typeof world._pendingZoneLoad.then === 'function') {
            world._pendingZoneLoad.then(() => applyMode(true));
          } else {
            applyMode(false);
          }
        } catch (e) {
          console.warn('set_mode failed', e);
        }
      },
      get_mode: () => {
        try {
          const mm = engine.modeManager || engine.spritz?.world?.modeManager;
          return mm ? mm.getMode() : null;
        } catch {
          return null;
        }
      },
      switch_mode: modeName => {
        try {
          const world = engine.world || engine.spritz?.world;
          const mm = engine.modeManager || world?.modeManager;
          if (!mm) return;
          if (world?._pendingZoneLoad && typeof world._pendingZoneLoad.then === 'function') {
            world._pendingZoneLoad.then(() => {
              if (mm.getMode?.() !== modeName) mm.set(modeName);
            });
          } else {
            mm.set(modeName);
          }
        } catch (e) {
          console.warn('switch_mode failed', e);
        }
      },
      set_mode_mappings: (name, params) => {
        try {
          debug('PixoScript', 'pixos.set_mode_mappings called ->', name, params);
          if (engine?.inputManager) {
            engine.inputManager.setModeMappings(name, toPlainVal(params));
          }
        } catch (e) {
          console.warn('set_mode_mappings failed', e);
        }
      },
      register_mode: (name, handlers) => {
        try {
          if (!name) {
            console.warn('pixos.register_mode called with undefined name');
            return;
          }
          debug('PixoScript', 'pixos.register_mode called ->', name);
          const mm = engine.modeManager || engine.spritz?.world?.modeManager;
          if (!mm) return;
          const h = {};
          const asObj = toPlainVal(handlers) || {};
          if (asObj.setup) h.setup = asObj.setup;
          if (asObj.update) h.update = asObj.update;
          if (asObj.teardown) h.teardown = asObj.teardown;
          if (asObj.checkInput || asObj.check_input)
            h.checkInput = asObj.checkInput || asObj.check_input;
          if (asObj.onSelect || asObj.on_select) h.onSelect = asObj.onSelect || asObj.on_select;
          if (asObj.picker !== undefined) h.picker = asObj.picker;
          mm.register(name, h);
        } catch (e) {
          console.warn('register_mode failed', e);
        }
      },

      // Event system
      on_event: (eventName, callback, opts = {}) => {
        try {
          if (!engine._callbackManager) {
            engine._callbackManager = new CallbackManager(engine);
          }
          if (!engine._scriptEventListeners) {
            engine._scriptEventListeners = new Map();
          }
          const wrappedCallback = event => {
            try {
              const payload =
                event?.data && typeof event.data === 'object'
                  ? new this.pixoscript.Table(event.data)
                  : event?.data;
              if (callback && typeof callback === 'function') {
                callback(payload);
              } else if (callback && callback.call) {
                callback.call(payload);
              }
            } catch (e) {
              console.warn('pixos.on callback failed', e);
            }
          };
          const id = engine._callbackManager.on(eventName, wrappedCallback, opts);
          const key = `${eventName}`;
          if (!engine._scriptEventListeners.has(key)) {
            engine._scriptEventListeners.set(key, new Map());
          }
          engine._scriptEventListeners.get(key).set(callback, id);
          return id;
        } catch (e) {
          console.warn('on_event failed', e);
          return null;
        }
      },
      off_event: (eventNameOrId, maybeCallback) => {
        try {
          if (!engine._callbackManager) return false;
          if (maybeCallback !== undefined) {
            const byEvent = engine._scriptEventListeners?.get(`${eventNameOrId}`);
            const id = byEvent?.get(maybeCallback);
            if (id) {
              byEvent.delete(maybeCallback);
              return engine._callbackManager.off(id);
            }
            return false;
          }
          return engine._callbackManager.off(eventNameOrId);
        } catch (e) {
          console.warn('off_event failed', e);
          return false;
        }
      },
      emit_event: (eventName, data) => {
        try {
          if (!engine._callbackManager) {
            engine._callbackManager = new CallbackManager(engine);
          }
          const jsData = toPlainVal(data) || {};
          return engine._callbackManager.emit(eventName, jsData);
        } catch (e) {
          console.warn('emit_event failed', e);
          return null;
        }
      },
      show_hud: hudId => {
        try {
          const world = engine.world || engine.spritz?.world;
          if (!world) return;
          world._activeHud = hudId;
        } catch (e) {
          console.warn('show_hud failed', e);
        }
      },
    };

    // Compose domain binding modules (CJ-03)
    Object.assign(
      lib,
      createStateSaveBindings({ engine, pixoscript: this.pixoscript, toPlainVal, toLuaVal }),
      createAudioBindings({ engine, toPlainVal }),
      createCutsceneBindings({
        engine,
        envScope,
        pixoscript: this.pixoscript,
        toPlainVal,
        loadPackageText,
      }),
      createDialogueBindings({ engine, envScope, toPlainVal }),
      createZoneBindings({
        engine,
        envScope,
        pixoscript: this.pixoscript,
        toPlainVal,
        toLuaVal,
        lib,
      }),
      createHudBindings({ engine, pixoscript: this.pixoscript, toPlainVal }),
      createRenderBindings({ engine, toPlainVal, toLuaVal })
    );

    // Aliases and sprite/script helpers
    lib.get_current_zone = () => lib.get_zone();
    lib.get_avatar = () => {
      const zone = envScope.map || envScope.zone || engine.spritz?.world?.currentZone;
      return zone?.avatar || zone?.spriteList?.find(s => s.id === 'avatar' || s.bindCamera) || null;
    };
    lib.get_sprite = id => {
      const zone = envScope.map || envScope.zone || engine.spritz?.world?.currentZone;
      return zone?.spriteList?.find(s => s.id === id) || null;
    };
    lib.wait = ms => new Promise(resolve => setTimeout(resolve, Number(ms) || 0));
    lib.delay = ms => lib.wait(ms);
    lib.set_interval = (fn, ms) => {
      const id = setInterval(fn, Number(ms) || 1000);
      engine._scriptIntervals = engine._scriptIntervals || [];
      engine._scriptIntervals.push(id);
      return id;
    };
    lib.clear_interval = id => {
      clearInterval(id);
      if (Array.isArray(engine._scriptIntervals)) {
        engine._scriptIntervals = engine._scriptIntervals.filter(t => t !== id);
      }
    };
    lib.move_to = (spriteId, x, y, opts = {}) => {
      const o = toPlainVal(opts) || {};
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope.zone || envScope.map;
      if (zone && typeof zone.moveSprite === 'function') {
        return zone.moveSprite(spriteId, [Number(x) || 0, Number(y) || 0], Boolean(o.running));
      }
      lib.set_sprite_pos(spriteId, Number(x) || 0, Number(y) || 0, o.z);
      return Promise.resolve(true);
    };
    lib.on = (eventName, callback, opts) => lib.on_event(eventName, callback, opts);
    lib.once = (eventName, callback) => lib.on_event(eventName, callback, { once: true });
    lib.off = (eventNameOrId, maybeCallback) => lib.off_event(eventNameOrId, maybeCallback);
    lib.emit = (eventName, data) => lib.emit_event(eventName, data);
    lib.is_input_locked = () => Boolean(engine.isGameplayLocked?.());
    lib.hide_hud = () => engine.hud?.clearHud?.();
    lib.set_sprite_facing = (spriteId, facing) => {
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope.zone || envScope.map;
      const spr = zone?.getSpriteById?.(spriteId) || world?.spriteDict?.[spriteId];
      spr?.setFacing?.(facing);
    };
    lib.destroy_sprite = spriteOrId => {
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope.zone || envScope.map;
      const spr =
        typeof spriteOrId === 'string'
          ? zone?.getSpriteById?.(spriteOrId) || world?.spriteDict?.[spriteOrId]
          : spriteOrId;
      if (spr) {
        if (typeof spr.destroy === 'function') spr.destroy();
        else if (zone?.removeSprite && spr.id) zone.removeSprite(spr.id);
      }
    };
    lib.remove_sprite = spriteOrId => lib.destroy_sprite(spriteOrId);
    lib.hide_sprite = spriteOrId => {
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope.zone || envScope.map;
      const spr =
        typeof spriteOrId === 'string'
          ? zone?.getSpriteById?.(spriteOrId) || world?.spriteDict?.[spriteOrId]
          : spriteOrId;
      if (spr) {
        spr.visible = false;
        spr.blocking = false;
        engine.physicsManager?.removeBody?.(spr);
      }
    };
    lib.destroy_object = objOrId => {
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope.zone || envScope.map;
      const obj =
        typeof objOrId === 'string'
          ? zone?.getObjectById?.(objOrId) || world?.objectDict?.[objOrId]
          : objOrId;
      if (obj) {
        if (typeof obj.destroy === 'function') obj.destroy();
        else if (zone?.removeObject && obj.id) zone.removeObject(obj.id);
      } else if (typeof objOrId === 'string' && zone?.removeObject) {
        zone.removeObject(objOrId);
      }
    };
    lib.remove_object = objOrId => lib.destroy_object(objOrId);
    lib.hide_object = objOrId => {
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope.zone || envScope.map;
      const obj =
        typeof objOrId === 'string'
          ? zone?.getObjectById?.(objOrId) || world?.objectDict?.[objOrId]
          : objOrId;
      if (obj) {
        obj.visible = false;
        obj.blocking = false;
        engine.physicsManager?.removeStaticBody?.(obj);
      }
    };
    lib.play_sprite_anim = (spriteId, animName, opts) => {
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope.zone || envScope.map;
      const spr = zone?.getSpriteById?.(spriteId) || world?.spriteDict?.[spriteId];
      if (!spr) return;
      const o = toPlainVal(opts) || {};
      if (spr.animations && spr.animations[animName] && spr.playAnimation) {
        spr.playAnimation(animName, o);
      } else if (spr.setAnimation) {
        spr.setAnimation(animName, o);
      } else if (spr.playAnimation) {
        spr.playAnimation(animName, o);
      }
    };
    lib.sprite_anim = (spriteId, animName, opts) => lib.play_sprite_anim(spriteId, animName, opts);
    lib.lift_unit = (carrierId, targetId) => {
      const zone = engine.spritz?.world?.currentZone;
      const carrier = zone?.getSpriteById?.(carrierId);
      const target = zone?.getSpriteById?.(targetId);
      return carrier && target ? Boolean(carrier.liftUnit?.(target)) : false;
    };
    lib.throw_unit = (carrierId, tx, ty, opts) => {
      const zone = engine.spritz?.world?.currentZone;
      const carrier = zone?.getSpriteById?.(carrierId);
      const carried = carrier?.releaseCarriedUnit?.();
      if (!carried) return false;
      const o = toPlainVal(opts) || {};
      carried.arcMoveTo?.({ x: Number(tx), y: Number(ty) }, o);
      return true;
    };

    const executePackageScript = async (pathCandidates, paramsArg) => {
      const params = toPlainVal(paramsArg) || {};
      let scriptText = null;
      for (const candidate of pathCandidates) {
        scriptText = await loadPackageText(candidate);
        if (scriptText) break;
      }
      if (!scriptText) {
        debug('PixoScript', 'Script not found for candidates:', pathCandidates);
        return null;
      }
      const InterpreterCtor = this.InterpreterClass;
      if (!InterpreterCtor) {
        debug('PixoScript', 'No interpreter constructor available for:', pathCandidates);
        return null;
      }
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope.zone || envScope.map;
      const interpreter = new InterpreterCtor(engine);
      interpreter.setScope({
        _this: params.target || envScope._this || zone,
        subject: params.subject || lib.get_avatar(),
        zone,
        map: zone,
        params,
      });
      interpreter.initLibrary();
      return interpreter.run(scriptText);
    };
    lib.run_trigger = (triggerPath, paramsArg) => {
      if (!triggerPath || typeof triggerPath !== 'string') return null;
      const normalized = triggerPath.replace(/^triggers\//, '').replace(/\.pxs$/, '');
      return executePackageScript([`triggers/${normalized}.pxs`, triggerPath], paramsArg).catch(
        e => {
          console.warn('pixos.run_trigger failed:', triggerPath, e);
          return null;
        }
      );
    };
    lib.run_callback = (cbName, paramsArg) => {
      if (!cbName || typeof cbName !== 'string') return null;
      const normalized = cbName.replace(/^callbacks\//, '').replace(/\.pxs$/, '');
      return executePackageScript([`callbacks/${normalized}.pxs`, cbName], paramsArg).catch(e => {
        console.warn('pixos.run_callback failed:', cbName, e);
        return null;
      });
    };

    Object.assign(lib, createCharacterBindings({ engine, lib, toPlainVal, toLuaVal }));

    return new this.pixoscript.Table(lib);
  };
}
