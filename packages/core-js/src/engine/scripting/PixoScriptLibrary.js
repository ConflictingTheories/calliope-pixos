/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { debug, debugWarn } from '../utils/debugLogger.js';
import CallbackManager from '@Engine/scripting/CallbackManager.js';
import { createCharacterBindings } from '@Engine/scripting/bindings/characterBindings.js';
import { createHudBindings } from '@Engine/scripting/bindings/hudBindings.js';
import { createRenderBindings } from '@Engine/scripting/bindings/cameraVfxBindings.js';
import { createStateSaveBindings } from '@Engine/scripting/bindings/stateSaveBindings.js';
import { createAudioBindings } from '@Engine/scripting/bindings/audioBindings.js';
import { createCutsceneBindings } from '@Engine/scripting/bindings/cutsceneBindings.js';
import { createDialogueBindings } from '@Engine/scripting/bindings/dialogueBindings.js';
import { createZoneBindings } from '@Engine/scripting/bindings/zoneBindings.js';
import { getSpriteFootSampleCoords } from '@Engine/core/scene/SpriteMotion.js';

const getWorld = engine => engine?.spritz?.world || engine?.world || null;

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
  f: ['secondary'],
  c: ['fixed_camera', 'select_btn'],
  escape: ['cancel', 'clear_speech', 'start', 'menu'],
  esc: ['cancel', 'clear_speech', 'start', 'menu'],
  m: ['menu'],
  tab: ['select_btn'],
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
 * PixoScriptLibrary class.
 */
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
      get_zone: () => envScope.map || envScope.zone,
      get_world: () => engine.spritz.world,

      // Frame timing (clamped, time-scaled delta time for 30Hz/60Hz/120Hz parity)
      get_dt_ms: () => {
        const dtMs = Number(engine.timer?.dtMs ?? engine.timer?.deltaTime);
        if (Number.isFinite(dtMs) && dtMs > 0) return Math.min(dtMs, 100);
        return 1000 / 60;
      },
      get_dt: () => {
        const dtSec = Number(engine.timer?.dtSec);
        if (Number.isFinite(dtSec) && dtSec > 0) return Math.min(dtSec, 0.1);
        const dtMs = Number(engine.timer?.deltaTime);
        if (Number.isFinite(dtMs) && dtMs > 0) return Math.min(dtMs / 1000, 0.1);
        return 1 / 60;
      },
      get_time_scale: () => (Number.isFinite(engine.timeScale) ? engine.timeScale : 1.0),
      get_sim_time: () => Number(engine.simTime) || 0,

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
          const world = getWorld(engine);
          if (!world) return undefined;
          const sprite =
            world.spriteDict?.[spriteId] || world.currentZone?.getSpriteById?.(spriteId);
          if (!sprite || !sprite.pos) return undefined;
          const p = sprite.pos;
          const arr = Array.isArray(p) ? p : [p.x, p.y, p.z];
          return new this.pixoscript.Table(arr);
        } catch (e) {
          debugWarn('PixoScriptLibrary', 'get_sprite_pos failed', e);
          return undefined;
        }
      },
      set_sprite_pos: (spriteId, x, y, z) => {
        try {
          const world = getWorld(engine);
          if (!world) return;
          const zone = world.currentZone || envScope.zone || envScope.map;
          const sprite = zone?.getSpriteById?.(spriteId) || world.spriteDict?.[spriteId];
          if (!sprite || !sprite.pos) return;
          let tz = z;
          if ((tz === undefined || tz === null) && zone && typeof zone.getHeight === 'function') {
            const prevZ = Array.isArray(sprite.pos) ? sprite.pos[2] : sprite.pos?.z;
            const [hx, hy] = getSpriteFootSampleCoords(sprite, x, y, zone);
            tz = zone.getHeight(hx, hy, typeof prevZ === 'number' ? prevZ : null);
          }
          const p = sprite.pos;
          if (sprite._tileStep) sprite._tileStep = null;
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
          debugWarn('PixoScriptLibrary', 'set_sprite_pos failed', e);
        }
      },
      move_sprite: (spriteId, location, running) => {
        if (typeof location === 'number' && typeof running === 'number') {
          try {
            const world = getWorld(engine);
            if (engine.isGameplayLocked?.() || world?.isPaused) return false;
            const zone = world?.currentZone || envScope.zone;
            const sprite = zone?.getSpriteById?.(spriteId) || world?.spriteDict?.[spriteId];
            if (!sprite || !sprite.pos) return false;
            const dx = location;
            const dy = running;
            const prevX = sprite.pos.x;
            const prevY = sprite.pos.y;
            const prevZ = typeof sprite.pos.z === 'number' ? sprite.pos.z : null;

            const manifestMove = engine.spritz?.manifest?.settings?.movement || null;
            const zoneMove = zone?.movement || null;
            const hasMovementCfg = Boolean(zoneMove || manifestMove);
            const moveMode =
              (zoneMove?.mode ?? manifestMove?.mode) === 'free-roam' ? 'free-roam' : 'snap-to-tile';
            const allowDiagonals = (zoneMove?.diagonals ?? manifestMove?.diagonals) !== false;
            const isPlayerSprite =
              spriteId === 'avatar' ||
              sprite === zone?.avatar ||
              sprite === world?.avatar ||
              Boolean(sprite.bindCamera);

            // SNAP-TO-TILE MODE: discrete tile-to-tile grid stepping with smooth interpolation
            if (hasMovementCfg && moveMode === 'snap-to-tile' && isPlayerSprite) {
              const nowMs =
                typeof performance !== 'undefined' ? performance.now() : (engine.time ?? 0);
              if (sprite._tileStep) {
                sprite._lastMoveTime = nowMs;
                return true;
              }
              if (Math.abs(dx) <= 1e-4 && Math.abs(dy) <= 1e-4) return false;

              const ax = Math.abs(dx);
              const ay = Math.abs(dy);
              let stepX = 0;
              let stepY = 0;
              if (allowDiagonals) {
                stepX = ax > ay * 0.4142 ? Math.sign(dx) : 0;
                stepY = ay > ax * 0.4142 ? Math.sign(dy) : 0;
              } else if (ax >= ay) {
                stepX = Math.sign(dx);
              } else {
                stepY = Math.sign(dy);
              }
              if (!stepX && !stepY) return false;

              const ns = stepY !== 0 ? (stepY > 0 ? 'S' : 'N') : '';
              const ew = stepX !== 0 ? (stepX > 0 ? 'E' : 'W') : '';
              if (ns || ew) sprite.setFacing?.(ns + ew);

              const baseX = Math.round(prevX);
              const baseY = Math.round(prevY);
              const clampToBounds = (tx, ty) => {
                if (!zone?.bounds || zone.bounds.length < 4) return [tx, ty];
                const minX = zone.bounds[0];
                const minY = zone.bounds[1];
                const maxX = zone.bounds[2] - 1;
                const maxY = zone.bounds[3] - 1;
                return [Math.max(minX, Math.min(maxX, tx)), Math.max(minY, Math.min(maxY, ty))];
              };
              const canStep = (tx, ty) =>
                !zone ||
                typeof zone.isWalkable !== 'function' ||
                Boolean(zone.isWalkable(tx, ty, undefined, spriteId));

              let [toX, toY] = clampToBounds(baseX + stepX, baseY + stepY);
              let walkable = (toX !== baseX || toY !== baseY) && canStep(toX, toY);

              // Prevent diagonal corner clipping through two adjacent solid walls
              // (unless the sprite is currently stuck on a non-walkable tile and escaping)
              const currentlyBlocked = !canStep(baseX, baseY);
              if (walkable && !currentlyBlocked && stepX !== 0 && stepY !== 0) {
                if (!canStep(baseX + stepX, baseY) && !canStep(baseX, baseY + stepY)) {
                  walkable = false;
                }
              }
              // Diagonal wall-slide fallback onto an open adjacent cardinal tile
              if (!walkable && stepX !== 0 && stepY !== 0) {
                const [cx, cy] = clampToBounds(baseX + stepX, baseY);
                const [dx2, dy2] = clampToBounds(baseX, baseY + stepY);
                if ((cx !== baseX || cy !== baseY) && canStep(cx, cy)) {
                  toX = cx;
                  toY = cy;
                  walkable = true;
                } else if ((dx2 !== baseX || dy2 !== baseY) && canStep(dx2, dy2)) {
                  toX = dx2;
                  toY = dy2;
                  walkable = true;
                }
              }
              // Emergency unstick: if sprite is trapped on a non-walkable tile, allow stepping to any open neighbor
              if (!walkable && currentlyBlocked) {
                const candidates = [
                  [baseX + stepX, baseY],
                  [baseX, baseY + stepY],
                  [baseX + 1, baseY],
                  [baseX - 1, baseY],
                  [baseX, baseY + 1],
                  [baseX, baseY - 1],
                ];
                for (const [ex, ey] of candidates) {
                  const [clx, cly] = clampToBounds(ex, ey);
                  if ((clx !== baseX || cly !== baseY) && canStep(clx, cly)) {
                    toX = clx;
                    toY = cly;
                    walkable = true;
                    break;
                  }
                }
              }
              if (!walkable) return false;

              const cfgSpeed = Number(zoneMove?.speed ?? manifestMove?.speed);
              const speedTilesPerSec =
                Number.isFinite(cfgSpeed) && cfgSpeed > 0
                  ? Math.max(0.5, Math.min(20, cfgSpeed))
                  : 3.5;
              const isSprinting = Boolean(
                engine.inputManager?.isActionActive?.('sprint') ||
                engine.inputManager?.isActionActive?.('run') ||
                engine.inputManager?.keyboard?.shift
              );
              const effSpeed = speedTilesPerSec * (isSprinting ? 1.55 : 1.0);
              const stepDist = Math.hypot(toX - prevX, toY - prevY) || 1;
              const durationMs = Math.max(80, Math.round((stepDist / effSpeed) * 1000));

              sprite._tileStep = {
                fromX: prevX,
                fromY: prevY,
                toX,
                toY,
                elapsed: 0,
                durationMs,
                zone,
                spriteId,
              };
              const initialDt = Math.min(33, Math.max(8, Number(engine.timer?.deltaTime) || 16.67));
              if (typeof sprite.advanceTileStep === 'function') {
                sprite.advanceTileStep(initialDt, nowMs);
              } else {
                sprite.pos.x = toX;
                sprite.pos.y = toY;
                sprite._tileStep = null;
              }
              sprite._lastMoveTime = nowMs;
              sprite.playAnimation?.('walk');
              return true;
            }

            // FREE-ROAM MODE: continuous sub-tile movement with automatic wall-sliding & corner unstick
            const checkFreeWalk = (tx, ty) =>
              !zone ||
              typeof zone.isWalkable !== 'function' ||
              Boolean(zone.isWalkable(tx, ty, undefined, spriteId));

            let destX = prevX + dx;
            let destY = prevY + dy;
            let moved = false;
            if (checkFreeWalk(destX, destY)) {
              moved = true;
            } else if (Math.abs(dx) > 1e-5 && checkFreeWalk(destX, prevY)) {
              destY = prevY;
              moved = true;
            } else if (Math.abs(dy) > 1e-5 && checkFreeWalk(prevX, destY)) {
              destX = prevX;
              moved = true;
            } else if (!checkFreeWalk(prevX, prevY)) {
              const bx = Math.floor(prevX);
              const by = Math.floor(prevY);
              const offsets = [
                [0, -1],
                [0, 1],
                [-1, 0],
                [1, 0],
                [-1, -1],
                [1, -1],
                [-1, 1],
                [1, 1],
              ];
              for (const [ox, oy] of offsets) {
                const cx = bx + ox + 0.5;
                const cy = by + oy + 0.5;
                if (checkFreeWalk(cx, cy)) {
                  const mag = Math.hypot(cx - prevX, cy - prevY) || 1;
                  const step = Math.min(mag, Math.max(0.18, Math.hypot(dx, dy)));
                  destX = prevX + ((cx - prevX) / mag) * step;
                  destY = prevY + ((cy - prevY) / mag) * step;
                  moved = true;
                  break;
                }
              }
            }

            if (moved) {
              sprite.pos.x = destX;
              sprite.pos.y = destY;
              if (zone && typeof zone.getHeight === 'function') {
                const [prevHx, prevHy] = getSpriteFootSampleCoords(sprite, prevX, prevY, zone);
                const [hx, hy] = getSpriteFootSampleCoords(sprite, destX, destY, zone);
                let refZ = prevZ;
                if (typeof zone.getCellAttribute === 'function' && zone.bounds) {
                  const prevCellX = Math.floor(prevHx);
                  const prevCellY = Math.floor(prevHy);
                  const nextCellX = Math.floor(hx);
                  const nextCellY = Math.floor(hy);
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
                const h = zone.getHeight(hx, hy, refZ);
                if (typeof h === 'number' && !Number.isNaN(h)) sprite.pos.z = h;
              }
            }
            if (Math.abs(dx) > 1e-4 || Math.abs(dy) > 1e-4) {
              if (allowDiagonals) {
                const ax = Math.abs(dx);
                const ay = Math.abs(dy);
                const ns = ay > ax * 0.4142 ? (dy > 0 ? 'S' : 'N') : '';
                const ew = ax > ay * 0.4142 ? (dx > 0 ? 'E' : 'W') : '';
                if (ns || ew) sprite.setFacing?.(ns + ew);
              } else if (Math.abs(dx) >= Math.abs(dy) && dx !== 0) {
                sprite.setFacing?.(dx > 0 ? 'E' : 'W');
              } else if (dy !== 0) {
                sprite.setFacing?.(dy > 0 ? 'S' : 'N');
              }
            }
            if (dx !== 0 || dy !== 0) {
              sprite._lastMoveTime =
                typeof performance !== 'undefined' ? performance.now() : (engine.time ?? 0);
              sprite.playAnimation?.('walk');
            }
            return moved;
          } catch (e) {
            debugWarn('PixoScriptLibrary', 'move_sprite step failed', e);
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
      look_at: (pos, trgt, up) => {
        const position = this.pixoscript.utils.ensureArray(pos.toObject());
        const target = this.pixoscript.utils.ensureArray(trgt.toObject());
        const upDir = this.pixoscript.utils.ensureArray(up.toObject());
        engine.renderManager.camera.lookAt(position, target, upDir);
      },
      bind_camera: (target, opts) => {
        try {
          const camera = engine.renderManager?.camera;
          const world = getWorld(engine);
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
          debugWarn('PixoScriptLibrary', 'bind_camera failed', e);
        }
      },
      unbind_camera: () => {
        try {
          const camera = engine.renderManager?.camera;
          const world = getWorld(engine);
          if (world) world._cameraTarget = null;
          if (camera && typeof camera.unbindTarget === 'function') {
            camera.unbindTarget();
            return;
          }
        } catch (e) {
          debugWarn('PixoScriptLibrary', 'unbind_camera failed', e);
        }
      },
      get_camera_target: () => {
        try {
          const camera = engine.renderManager?.camera;
          if (camera && typeof camera.getBoundTarget === 'function') {
            return camera.getBoundTarget();
          }
          const world = getWorld(engine);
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

      // Mode API
      set_mode: (name, params) => {
        try {
          debug('PixoScript', 'pixos.set_mode called ->', name, params);
          const world = getWorld(engine);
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
          debugWarn('PixoScriptLibrary', 'set_mode failed', e);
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
      set_mode_mappings: (name, params) => {
        try {
          debug('PixoScript', 'pixos.set_mode_mappings called ->', name, params);
          if (engine?.inputManager) {
            engine.inputManager.setModeMappings(name, toPlainVal(params));
          }
        } catch (e) {
          debugWarn('PixoScriptLibrary', 'set_mode_mappings failed', e);
        }
      },
      register_mode: (name, handlers) => {
        try {
          if (!name) {
            debugWarn('PixoScriptLibrary', 'pixos.register_mode called with undefined name');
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
          debugWarn('PixoScriptLibrary', 'register_mode failed', e);
        }
      },

      // Event system
      on: (eventName, callback, opts = {}) => {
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
              debugWarn('PixoScriptLibrary', 'pixos.on callback failed', e);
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
          debugWarn('PixoScriptLibrary', 'on failed', e);
          return null;
        }
      },
      off: (eventNameOrId, maybeCallback) => {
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
          debugWarn('PixoScriptLibrary', 'off failed', e);
          return false;
        }
      },
      emit: (eventName, data) => {
        try {
          if (!engine._callbackManager) {
            engine._callbackManager = new CallbackManager(engine);
          }
          const jsData = toPlainVal(data) || {};
          return engine._callbackManager.emit(eventName, jsData);
        } catch (e) {
          debugWarn('PixoScriptLibrary', 'emit failed', e);
          return null;
        }
      },
      show_hud: hudId => {
        try {
          const world = getWorld(engine);
          if (!world) return;
          world._activeHud = hudId;
        } catch (e) {
          debugWarn('PixoScriptLibrary', 'show_hud failed', e);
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

    // Sprite & script helpers
    lib.get_avatar = () => {
      const zone = envScope.map || envScope.zone || engine.spritz?.world?.currentZone;
      return zone?.avatar || zone?.spriteList?.find(s => s.id === 'avatar' || s.bindCamera) || null;
    };
    lib.get_sprite = id => {
      const zone = envScope.map || envScope.zone || engine.spritz?.world?.currentZone;
      return zone?.spriteList?.find(s => s.id === id) || null;
    };
    lib.wait = ms => new Promise(resolve => setTimeout(resolve, Number(ms) || 0));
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
      const world = getWorld(engine);
      const zone = world?.currentZone || envScope.zone || envScope.map;
      if (zone && typeof zone.moveSprite === 'function') {
        return zone.moveSprite(spriteId, [Number(x) || 0, Number(y) || 0], Boolean(o.running));
      }
      lib.set_sprite_pos(spriteId, Number(x) || 0, Number(y) || 0, o.z);
      return Promise.resolve(true);
    };
    lib.once = (eventName, callback) => lib.on(eventName, callback, { once: true });
    lib.is_input_locked = () => Boolean(engine.isGameplayLocked?.());
    lib.hide_hud = () => engine.hud?.clearHud?.();
    lib.set_sprite_facing = (spriteId, facing) => {
      const world = getWorld(engine);
      const zone = world?.currentZone || envScope.zone || envScope.map;
      const spr = zone?.getSpriteById?.(spriteId) || world?.spriteDict?.[spriteId];
      spr?.setFacing?.(facing);
    };
    lib.destroy_sprite = spriteOrId => {
      const world = getWorld(engine);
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
    lib.hide_sprite = spriteOrId => {
      const world = getWorld(engine);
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
      const world = getWorld(engine);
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
    lib.hide_object = objOrId => {
      const world = getWorld(engine);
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
      const world = getWorld(engine);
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
      const world = getWorld(engine);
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
          debugWarn('PixoScriptLibrary', 'pixos.run_trigger failed:', triggerPath, e);
          return null;
        }
      );
    };

    Object.assign(lib, createCharacterBindings({ engine, lib, toPlainVal, toLuaVal }));

    return new this.pixoscript.Table(lib);
  };
}
