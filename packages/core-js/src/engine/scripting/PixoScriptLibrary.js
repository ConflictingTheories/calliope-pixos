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
import PxcPlayer from '@Engine/core/cutscene/PxcPlayer.js';
import { debug } from '@Engine/utils/debug-logger.js';
import Pathfinder from '@Engine/core/scene/Pathfinder.js';
import CallbackManager from '@Engine/scripting/CallbackManager.js';
import DeclarativeHudManager from '@Engine/core/ui/DeclarativeHudManager.js';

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
   */
  constructor(pixoscript) {
    this.pixoscript = pixoscript;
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
      if (val == null || typeof val !== 'object') return val;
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
      get_caller: () => {
        return envScope._this;
      },
      get_subject: () => {
        return envScope.subject;
      },
      get_map: () => {
        return envScope.map || envScope.zone;
      },
      get_zone: () => {
        return envScope.map || envScope.zone;
      },
      get_world: () => {
        return engine.spritz.world;
      },
      // network functions
      send_action: (payload, asAction = false) => {
        const { networkManager } = engine;
        const plain =
          payload && typeof payload.toObject === 'function' ? payload.toObject() : payload;
        if (networkManager && networkManager.ws && plain) {
          const sent = networkManager.sendAction(plain);
          if (asAction) return () => Promise.resolve(sent);
          return sent;
        }
        if (asAction) return () => Promise.resolve(false);
        return false;
      },
      // flag functions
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
      set_flag: (key, value, action = false) => {
        debug('PixoScript', 'setting flag via lua', key, action);
        const flagValue = value && typeof value.toObject === 'function' ? value.toObject() : value;
        const flag = engine.store.set(key, flagValue);
        if (action) return () => Promise.resolve(flag);
        return flag;
      },
      add_flag: (key, value, action = false) => {
        debug('PixoScript', 'adding flag via lua', key, action);
        const flagValue = value && typeof value.toObject === 'function' ? value.toObject() : value;
        engine.store.add(key, flagValue);
        if (action) return () => Promise.resolve(true);
        return true;
      },
      get_flag: (key, action = false) => {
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
      },
      // world functions
      close_menu: () => {
        const world = engine.spritz?.world;
        const menuEvent = world?.eventList?.find(
          event => event.type === 'menu' && !event.completed
        );
        if (menuEvent) {
          menuEvent.completed = true;
          menuEvent.unhookListener?.();
        }
        engine.hud?.clearTextboxCache?.();
        if (world) world.isPaused = false;
      },
      remove_all_zones: () => {
        debug('PixoScript', 'removing all zones via lua');
        return engine.spritz.world.removeAllZones();
      },
      load_zone_from_zip: (z, zip) => {
        debug('PixoScript', 'loading zone from zip via lua', {
          world: engine.spritz.world,
          z,
          zip,
        });
        // When loading zones via Lua we allow the world to manage screen
        // transitions. Passing `undefined` (or omitting the parameter) causes
        // World.loadZoneFromZip() to use its default transition settings
        // (typically a fade in/out). This keeps portal transitions consistent
        // with other zone loads while still avoiding duplicate fades when the
        // engine is already transitioning. The world implementation guards
        // against overlapping transitions via the renderManager.isTransitioning
        // flag and skips transitions if the zone is already cached.
        return engine.spritz.world.loadZoneFromZip(z, zip, false);
      },
      load_zone: zone => {
        const requested = zone && typeof zone.toObject === 'function' ? zone.toObject() : zone;
        const zoneId = Array.isArray(requested) ? requested[0] : requested;
        if (typeof zoneId !== 'string' || !zoneId) {
          throw new TypeError('pixos.load_zone expects a zone ID or a non-empty list of zone IDs');
        }
        return engine.spritz.world.loadZoneFromZip(zoneId, engine.spritz.zip, false);
      },
      travel_portal: async portalIdOrUri => {
        const world = engine.world || engine.spritz?.world;
        if (!world) return null;
        const raw = toPlainVal(portalIdOrUri);
        let portal = null;
        if (typeof raw === 'string') {
          const trimmed = raw.trim();
          if (/^pxz:\/\//i.test(trimmed)) {
            portal = { id: 'script_portal', targetUri: trimmed };
          } else {
            const currentZoneId = world.currentZoneId || world.currentZone?.id;
            portal =
              world.portalManager?.findPortal?.(currentZoneId, trimmed) ||
              world.currentZone?.portals?.find?.(p => p.id === trimmed) ||
              null;
          }
        } else if (raw && typeof raw === 'object') {
          portal = raw;
        }
        if (!portal) {
          console.warn('[PixoScript] travel_portal: portal not found:', raw);
          return null;
        }
        if (world.avatarManager?.travelViaPortal) {
          return world.avatarManager.travelViaPortal(portal);
        }
        const dest = world.portalManager?.resolveDestination?.(portal);
        if (!dest) return null;
        if (dest.federated) {
          let avatarBytes = null;
          const bundleMgr = engine.avatarBundleManager;
          if (bundleMgr?.avatarDoc && typeof bundleMgr.exportToBytes === 'function') {
            try {
              avatarBytes = await bundleMgr.exportToBytes();
            } catch {
              avatarBytes = null;
            }
          }
          const payload = {
            ...dest,
            sourceMap: world.currentZoneId || null,
            sourcePortalId: portal.id || null,
            avatarBytes,
          };
          engine._callbackManager?.emit?.('portal:federated', payload);
          if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
            window.dispatchEvent(new CustomEvent('pixos:federated-portal', { detail: payload }));
          }
          return payload;
        }
        if (dest.targetMap) {
          const zip = world.spritz?.zip || engine.spritz?.zip || world.spritz?.bundleZip;
          if (zip && world.loadZoneFromZip) {
            await world.loadZoneFromZip(dest.targetMap, zip, false, dest.transition);
          } else if (world.loadZone) {
            await world.loadZone(dest.targetMap);
          }
        }
        return dest;
      },

      /**
       * Register a cutscene definition from Lua. The `steps` parameter
       * should be a Lua table (array-like) whose entries are tables with
       * step definitions (type, effect, direction, duration, zone, etc.).
       * These tables are converted to plain JS objects and stored under
       * the provided name. Once registered, call pixos.start_cutscene(name)
       * to play it. If a cutscene with the same name already exists it
       * will be replaced.
       *
       * Example Lua:
       *   pixos.register_cutscene("intro", {
       *     { type = 'transition', effect = 'fade', direction = 'out', duration = 500 },
       *     { type = 'load_zone', zone = 'village', effect = 'fade', duration = 500 },
       *     { type = 'transition', effect = 'fade', direction = 'in', duration = 500 },
       *   })
       * @param {string} name
       * @param {table} steps
       */
      register_cutscene: (name, steps) => {
        try {
          // Convert Lua table to JS array of step objects
          const arr = this.pixoscript.utils.ensureArray(steps.toObject());
          const jsSteps = arr.map(item => {
            // `item` may be a Lua Table; convert to JS object
            return item && typeof item.toObject === 'function' ? item.toObject() : item;
          });
          engine.cutsceneManager.register(name, jsSteps);
        } catch (e) {
          console.warn('Failed to register cutscene from Lua', e);
        }
      },

      /**
       * Start a pre-registered cutscene by name. Returns immediately. The
       * cutscene will run asynchronously. Use pixos.skip_cutscene() to
       * cancel the currently playing cutscene.
       * @param {string} name
       */
      start_cutscene: name => {
        try {
          engine.cutsceneManager.start(name);
        } catch (e) {
          console.warn('Failed to start cutscene', name, e);
        }
      },

      /**
       * Skip the currently active cutscene, if any. Clears the cutscene
       * queue immediately. Safe to call even if no cutscene is running.
       */
      skip_cutscene: () => {
        try {
          engine.cutsceneManager.skip();
        } catch (e) {
          console.warn('Failed to skip cutscene', e);
        }
      },

      /**
       * Set the backdrop for the current cutscene.
       * @param {string} backdrop - The backdrop label to set.
       */
      set_backdrop: backdrop => {
        try {
          engine.cutsceneManager.setBackdrop({ backdrop });
        } catch (e) {
          console.warn('Failed to set backdrop', e);
        }
      },

      /**
       * Show a cutout in the current cutscene.
       * @param {string} sprite - The sprite ID.
       * @param {string} cutout - The cutout label.
       * @param {string} [position='left'] - The position ('left' or 'right').
       */
      show_cutout: (sprite, cutout, position = 'left') => {
        try {
          engine.cutsceneManager.showCutout({ sprite, cutout, position });
        } catch (e) {
          console.warn('Failed to show cutout', e);
        }
      },

      /**
       * Play a cutscene by name. Supports both:
       * 1. Pre-registered cutscene names (registered via register_cutscene)
       * 2. File paths to .pxc cutscene files
       *
       * Returns a function that can be yielded in a Lua script.
       *
       * Example Lua:
       *   pixos.sync({ pixos.play_cutscene('intro') })
       *   pixos.sync({ pixos.play_cutscene('cutscenes/opening.pxc') })
       *
       * @param {string} cutscene - Cutscene name or file path
       * @returns {function} Async function that resolves when cutscene completes
       */
      play_pixel_vfx: (kind, opts) => {
        try {
          const o = toPlainVal(opts) || {};
          if (typeof engine.playPixelVfx === 'function') {
            return engine.playPixelVfx(String(kind || 'fire'), o);
          }
          if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('pixos:pixel-vfx', {
                detail: { kind: String(kind || 'fire'), options: o },
              })
            );
          }
          return true;
        } catch (e) {
          console.warn('[play_pixel_vfx] failed:', e);
          return false;
        }
      },

      play_transition: async (kind = 'bayer_fade', opts) => {
        try {
          const o = toPlainVal(opts) || {};
          const duration = Number(o.duration ?? 600);
          const direction = o.direction || 'out';
          if (typeof engine.playPixelTransition === 'function') {
            await engine.playPixelTransition(String(kind), { ...o, duration, direction });
            return true;
          }
          if (engine.renderManager?.startTransition) {
            await engine.renderManager.startTransition({
              effect: String(kind),
              direction,
              duration,
            });
            return true;
          }
          return false;
        } catch (e) {
          console.warn('[play_transition] failed:', e);
          return false;
        }
      },

      play_vfx: async vfxPathOrDef => {
        try {
          const raw = toPlainVal(vfxPathOrDef);
          const player = new PxcPlayer(engine);
          if (typeof raw === 'string') {
            const text = await loadPackageText(raw);
            if (text) {
              if (raw.toLowerCase().endsWith('.vfx.json')) {
                await player.playVfxTimeline(JSON.parse(text));
              } else {
                await player.playCutscene(text);
              }
              return true;
            }
            console.warn('[play_vfx] Failed to load VFX file:', raw);
            return false;
          }
          if (raw && typeof raw === 'object') {
            await player.playVfxTimeline(raw);
            return true;
          }
          return false;
        } catch (e) {
          console.error('[play_vfx] Error playing VFX:', e);
          return false;
        }
      },

      play_cutscene: async cutscene => {
        try {
          if (
            typeof cutscene === 'string' &&
            (cutscene.endsWith('.pxc') || cutscene.endsWith('.vfx.json'))
          ) {
            const scriptText = await loadPackageText(cutscene);
            if (scriptText) {
              await new Promise(resolve => {
                const player = new PxcPlayer(engine, {
                  onEnd: () => resolve(),
                });
                const run = cutscene.endsWith('.vfx.json')
                  ? player.playVfxTimeline(JSON.parse(scriptText))
                  : player.playCutscene(scriptText);
                run.catch(() => resolve());
              });
            } else {
              console.warn('[play_cutscene] Failed to load cutscene file:', cutscene);
            }
          } else if (engine.cutsceneManager && engine.cutsceneManager.isRegistered?.(cutscene)) {
            engine.cutsceneManager.start(cutscene);
            await new Promise(resolve => {
              const poll = () => {
                if (!engine.cutsceneManager.isRunning()) {
                  resolve();
                } else {
                  setTimeout(poll, 30);
                }
              };
              poll();
            });
          } else if (envScope.zone?.playCutscene) {
            await envScope.zone.playCutscene(cutscene);
          } else {
            console.warn('[play_cutscene] Cutscene not found:', cutscene);
          }
        } catch (e) {
          console.error('[play_cutscene] Error playing cutscene:', e);
        }
      },

      /**
       * TODO - This is working well - but I need to fix up older cutscene methods,
       * and consolidate everything together. Zones, etc, should all work using the
       * same system.
       *
       * Run an ad-hoc cutscene defined by a Lua table of steps. Returns a
       * function that can be yielded in a Lua script and executed via
       * pixos.sync. The returned function resolves when the cutscene
       * completes. Steps are converted to plain JS objects. A unique
       * temporary name is generated for each call to avoid collisions.
       *
       * Example Lua:
       *   local steps = {
       *     { type = 'transition', effect = 'cross', direction = 'out', duration = 500 },
       *     { type = 'load_zone', zone = 'cave', effect = 'cross', duration = 500 },
       *     { type = 'transition', effect = 'cross', direction = 'in', duration = 500 },
       *   }
       *   pixos.sync({ pixos.run_cutscene(steps) })
       */
      run_cutscene: steps => {
        // Return an async function that the Lua runtime will call
        return () =>
          new Promise(resolve => {
            try {
              const arr = this.pixoscript.utils.ensureArray(steps.toObject());
              const jsSteps = arr.map(item => {
                return item && typeof item.toObject === 'function' ? item.toObject() : item;
              });
              // Generate a unique name for this temporary cutscene
              const name = '__lua_cutscene_' + Date.now() + '_' + Math.floor(Math.random() * 10000);
              engine.cutsceneManager.register(name, jsSteps);
              engine.cutsceneManager.start(name);
              // Poll until cutscene finishes, then clean up temporary registration
              const poll = () => {
                if (!engine.cutsceneManager.isRunning()) {
                  if (typeof engine.cutsceneManager.unregister === 'function') {
                    engine.cutsceneManager.unregister(name);
                  } else if (engine.cutsceneManager.cutscenes) {
                    delete engine.cutsceneManager.cutscenes[name];
                  }
                  resolve();
                } else {
                  setTimeout(poll, 30);
                }
              };
              poll();
            } catch (e) {
              console.warn('Failed to run cutscene', e);
              resolve();
            }
          });
      },
      run_transition: (effect = 'fade', direction = 'out', duration = 500) => {
        return () => {
          return new Promise(resolve => {
            const rm = engine.renderManager;
            if (!rm) {
              resolve();
              return;
            }
            rm.startTransition({ effect, direction, duration }).then(() => resolve());
          });
        };
      },
      sprite_dialogue: (spriteId, dialogue, options = {}) => {
        return () =>
          new Promise(resolve => {
            debug('PixoScript', 'playing dialogue via lua', {
              zone: envScope.zone,
              spriteId,
              dialogue,
            });
            options.onClose = () => resolve();
            return envScope.zone.spriteDialogue(spriteId, dialogue, options).then(() => {
              debug('PixoScript', 'played dialogue via lua', {
                zone: envScope.zone,
                spriteId,
                dialogue,
              });
            });
          });
      },
      get_sprite_pos: spriteId => {
        try {
          const world = engine.world || engine.spritz?.world;
          if (!world) return undefined;
          const sprite =
            world.spriteDict?.[spriteId] || world.currentZone?.getSpriteById?.(spriteId);
          if (!sprite || !sprite.pos) return undefined;
          const p = sprite.pos;
          // pos can be array [x,y,z] or object {x,y,z}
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
            tz = zone.getHeight(x, y);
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
        // Support relative (dx, dy) step calls from mode update loops
        if (typeof location === 'number' && typeof running === 'number') {
          try {
            const world = engine.world || engine.spritz?.world;
            const zone = world?.currentZone || envScope.zone;
            const sprite = zone?.getSpriteById?.(spriteId) || world?.spriteDict?.[spriteId];
            if (!sprite || !sprite.pos) return false;
            const dx = location;
            const dy = running;
            const nx = sprite.pos.x + dx;
            const ny = sprite.pos.y + dy;
            if (
              !zone ||
              typeof zone.isWalkable !== 'function' ||
              zone.isWalkable(nx, ny, undefined, spriteId)
            ) {
              sprite.pos.x = nx;
              sprite.pos.y = ny;
              if (zone && typeof zone.getHeight === 'function') {
                const h = zone.getHeight(nx, ny);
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
      load_scripts: scripts => {
        debug('PixoScript', 'loading scripts via lua', { scripts, envScope });
        return envScope.zone.loadScripts(scripts);
      },
      reload_scripts: () => {
        debug('PixoScript', 'reloading zone scripts via lua');
        if (envScope.zone && typeof envScope.zone.loadScripts === 'function') {
          return envScope.zone.loadScripts(true);
        }
      },

      /**
       * Play a .pxc cutscene file
       * Returns a function that resolves when cutscene completes
       *
       * Example:
       *   pixos.sync({ pixos.play_pxc_cutscene('cutscenes/intro.pxc') })
       */
      play_pxc_cutscene: async (filePath, options = {}) => {
        const optsObj =
          options && typeof options.toObject === 'function' ? options.toObject() : options || {};
        try {
          const scriptText = await loadPackageText(filePath);
          if (!scriptText) {
            console.error('[PixoScript] Failed to load cutscene:', filePath);
            return;
          }
          await new Promise(resolve => {
            const callbacks = {
              onDialogueShow:
                optsObj.onDialogueShow ||
                (data => {
                  debug('PxcPlayer', 'Dialogue:', data.actor, data.text);
                }),
              onBackdropChange:
                optsObj.onBackdropChange ||
                (url => {
                  debug('PxcPlayer', 'Backdrop:', url);
                }),
              onEnd: () => {
                debug('PxcPlayer', 'Cutscene ended');
                if (optsObj.onEnd) optsObj.onEnd();
                resolve();
              },
            };
            const player = new PxcPlayer(engine, callbacks);
            player.playCutscene(scriptText).catch(e => {
              console.error('[PixoScript] Error playing .pxc cutscene:', e);
              resolve();
            });
          });
        } catch (e) {
          console.error('[PixoScript] Error playing .pxc cutscene:', e);
        }
      },

      /**
       * Play inline .pxc cutscene script
       * Returns a function that resolves when cutscene completes
       *
       * Example:
       *   local script = [[
       *     @backdrop textures/room.gif
       *     HERO: [expression=smile] Hello!
       *     waitInput
       *     @end
       *   ]]
       *   pixos.sync({ pixos.play_pxc_script(script) })
       */
      play_pxc_script: (scriptText, options = {}) => {
        return () =>
          new Promise(resolve => {
            try {
              debug('PixoScript', 'Playing inline .pxc script');

              const callbacks = {
                onDialogueShow:
                  options.onDialogueShow ||
                  (data => {
                    debug('PxcPlayer', 'Dialogue:', data.actor, data.text);
                  }),
                onBackdropChange:
                  options.onBackdropChange ||
                  ((url, opts) => {
                    debug('PxcPlayer', 'Backdrop:', url);
                  }),
                onEnd: () => {
                  debug('PxcPlayer', 'Cutscene ended');
                  if (options.onEnd) options.onEnd();
                  resolve();
                },
              };

              const player = new PxcPlayer(engine, callbacks);
              player.playCutscene(scriptText).catch(e => {
                console.error('[PixoScript] Error playing inline .pxc script:', e);
                resolve();
              });
            } catch (e) {
              console.error('[PixoScript] Error playing inline .pxc script:', e);
              resolve();
            }
          });
      },

      // camera functions
      // ...
      set_camera: () => {
        engine.renderManager.camera.setCamera();
      },
      get_camera_vector: () => {
        return engine.renderManager.camera.cameraTarget;
      },
      look_at: (pos, trgt, up) => {
        let position = this.pixoscript.utils.ensureArray(pos.toObject());
        let target = this.pixoscript.utils.ensureArray(trgt.toObject());
        let upDir = this.pixoscript.utils.ensureArray(up.toObject());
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
                [
                  'pan',
                  {
                    from: from,
                    to: to,
                    duration: duration,
                  },
                ],
                engine.spritz.world,
                async () => {
                  resolve();
                }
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

      /**
       * Focus camera on a target position with support for different camera modes.
       * Returns a function that can be yielded in a Lua script.
       *
       * Example Lua:
       *   pixos.sync({ pixos.focus_camera({ x = 10, y = 10, z = 0 }, { mode = 'isometric', duration = 1.0 }) })
       *   pixos.focus_camera({ x = 5, y = 5, z = 0 }, { mode = 'top-down', instant = true })
       *
       * @param {table} target - Target position { x, y, z }
       * @param {table} options - Options: mode ('orbital', 'top-down', 'isometric', 'fps'), duration, distance, yaw, pitch, bind, instant
       * @returns {function} Async function that resolves when focus completes
       */
      focus_camera: (target, options = {}) => {
        const targetObj =
          target && typeof target.toObject === 'function'
            ? target.toObject()
            : target || { x: 0, y: 0, z: 0 };
        const opts =
          options && typeof options.toObject === 'function' ? options.toObject() : options || {};

        // If instant, apply immediately
        if (opts.instant) {
          const camera = engine.renderManager.camera;
          const Vector = engine.utils.Vector;
          camera.cameraTarget = new Vector(targetObj.x || 0, targetObj.y || 0, targetObj.z || 0);
          if (opts.distance !== undefined) camera.cameraDistance = opts.distance;
          if (opts.yaw !== undefined) camera.yaw = opts.yaw;
          if (opts.pitch !== undefined) camera.pitch = opts.pitch;

          // Handle mode presets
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

        // Animated transition via camera event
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
                async () => {
                  resolve();
                }
              )
            );
          });
      },

      /**
       * Zoom camera in or out.
       *
       * Example Lua:
       *   pixos.zoom_camera(5.0) -- zoom to distance 5
       *   pixos.zoom_camera(-2.0, true) -- zoom delta (closer by 2)
       *
       * @param {number} value - Zoom value (distance or delta)
       * @param {boolean} isDelta - If true, value is delta; if false, absolute distance
       */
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

      /**
       * Get current camera state for debugging or state management.
       *
       * @returns {table} Camera state: { target, position, yaw, pitch, distance, direction }
       */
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

      // input functions
      bind_action: (action, inputType, inputValue) => {
        try {
          if (engine.inputManager) {
            engine.inputManager.bindAction(action, inputType, inputValue);
          }
        } catch (e) {
          console.warn('bind_action failed', e);
        }
      },
      unbind_action: (action, inputType) => {
        try {
          if (engine.inputManager) {
            engine.inputManager.unbindAction(action, inputType);
          }
        } catch (e) {
          console.warn('unbind_action failed', e);
        }
      },
      register_action_hook: (action, hook) => {
        try {
          if (engine.inputManager) {
            engine.inputManager.registerActionHook(action, hook);
          }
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

      // audio functions
      play_sound: (src, loop = false) => {
        try {
          debug('PixoScript', `play_sound: ${src}, loop: ${loop}`);
          if (engine.audioSystem && typeof engine.audioSystem.play === 'function') {
            return engine.audioSystem.play(src, { channel: 'sfx', loop: Boolean(loop) });
          }
          const loader = engine.resourceManager?.audioLoader || engine.audioLoader;
          if (loader) {
            const instance = loader.load(src, loop);
            instance.playAudio();
          }
        } catch (e) {
          console.warn('pixos.play_sound failed', e);
        }
      },
      play_music: (src, opts) => {
        try {
          const o = opts && typeof opts.toObject === 'function' ? opts.toObject() : opts || {};
          debug('PixoScript', `play_music: ${src}`);
          // Prefer AudioSystem (WebAudio-based) over legacy AudioLoader
          if (engine.audioSystem && typeof engine.audioSystem.playMusic === 'function') {
            return engine.audioSystem.playMusic(src, o);
          }
          const loader = engine.resourceManager?.audioLoader || engine.audioLoader;
          if (loader) {
            const instance = loader.load(src, true);
            instance.playAudio();
          }
        } catch (e) {
          console.warn('pixos.play_music failed', e);
        }
        return null;
      },
      stop_music: (fadeOut = 1.5) => {
        try {
          // Prefer AudioSystem over legacy AudioLoader
          if (engine.audioSystem && typeof engine.audioSystem.stopMusic === 'function') {
            return engine.audioSystem.stopMusic(fadeOut);
          }
          const loader = engine.resourceManager?.audioLoader || engine.audioLoader;
          if (loader && loader.instances) {
            Object.values(loader.instances).forEach(track => {
              track.pauseAudio();
            });
          }
        } catch (e) {
          console.warn('pixos.stop_music failed', e);
        }
        return null;
      },
      stop_audio: src => {
        try {
          if (engine.audioSystem) {
            if (typeof engine.audioSystem.stop === 'function' && src) {
              engine.audioSystem.stop(src);
            } else if (typeof engine.audioSystem.stopChannel === 'function') {
              engine.audioSystem.stopChannel('sfx');
            }
          }
          const loader = engine.resourceManager?.audioLoader || engine.audioLoader;
          if (loader && loader.instances && loader.instances[src]) {
            loader.instances[src].pauseAudio();
          }
        } catch (e) {
          console.warn('pixos.stop_audio failed', e);
        }
      },
      set_volume: volume => {
        try {
          const v = Math.max(0, Math.min(1, Number(volume) || 0));
          if (engine.audioSystem && typeof engine.audioSystem.setMasterVolume === 'function') {
            engine.audioSystem.setMasterVolume(v);
          } else {
            debug('PixoScript', 'set_volume: AudioSystem not available', v);
          }
        } catch (e) {
          console.warn('pixos.set_volume failed', e);
        }
      },

      // Effect functions
      set_effect: (name, active, params) => {
        try {
          const em = engine.renderManager && engine.renderManager.effectManager;
          if (em && typeof em.enableEffect === 'function') {
            if (active) {
              const pObj =
                params && typeof params.toObject === 'function' ? params.toObject() : params;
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

      // sprite functions
      // ...

      // math functions
      vector: tbl => {
        const plain = toPlainVal(tbl);
        const arr = this.pixoscript.utils.ensureArray(plain || []);
        const [x = 0, y = 0, z = 0] = Array.isArray(arr)
          ? arr
          : [plain?.x ?? 0, plain?.y ?? 0, plain?.z ?? 0];
        return new engine.utils.Vector(x, y, z);
      },
      vec_sub: (a, b) => {
        return a.sub(b);
      },

      // misc utils & functions
      sync: async p => {
        const items = p && typeof p.toObject === 'function' ? p.toObject() : p;
        const list = Array.isArray(items) ? items : Object.values(items || {});
        for (const a of list) {
          if (typeof a === 'function') await a();
          else if (a && typeof a.then === 'function') await a;
        }
      },
      as_obj: tbl => {
        return toPlainVal(tbl);
      },
      as_array: tbl => {
        if (tbl == null) return [];
        return this.pixoscript.utils.ensureArray(toPlainVal(tbl));
      },
      as_table: obj => {
        return toLuaVal(obj) || new this.pixoscript.Table();
      },
      log: msg => {
        debug('PixoScript', msg);
      },
      to: (obj, tbl) => {
        if (!obj || typeof obj !== 'object' || tbl == null) return;
        const plain = toPlainVal(tbl);
        if (!plain || typeof plain !== 'object') return;
        for (const [key, value] of Object.entries(plain)) {
          obj[key] = value;
        }
      },
      /** Mode API - allow Lua scripts to change or query current mode (uses canonical engine.modeManager) */
      set_mode: (name, params) => {
        try {
          debug('PixoScript', 'pixos.set_mode called ->', name, params);
          const world = engine.world || engine.spritz?.world;
          const mm = engine.modeManager || world?.modeManager;
          if (!mm) return;
          const p = params && typeof params.toObject === 'function' ? params.toObject() : params;
          const applyMode = () => {
            const zone = engine.spritz?.world?.currentZone || envScope.zone;
            if (!mm.registered?.[name] && zone && typeof zone.loadMode === 'function') {
              return zone.loadMode(name);
            }
            return mm.set(name, p);
          };
          if (world?._pendingZoneLoad && typeof world._pendingZoneLoad.then === 'function') {
            world._pendingZoneLoad.then(applyMode);
          } else {
            applyMode();
          }
        } catch (e) {
          console.warn('set_mode failed', e);
        }
      },
      get_mode: () => {
        try {
          const mm = engine.modeManager || engine.spritz?.world?.modeManager;
          return mm ? mm.getMode() : null;
        } catch (e) {
          return null;
        }
      },
      set_mode_mappings: (name, params) => {
        try {
          debug('PixoScript', 'pixos.set_mode_mappings called ->', name, params);
          if (engine && engine.inputManager) {
            const p = params && typeof params.toObject === 'function' ? params.toObject() : params;
            engine.inputManager.setModeMappings(name, p);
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
          const asObj =
            handlers && typeof handlers.toObject === 'function'
              ? handlers.toObject()
              : handlers || {};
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
      from: (obj, key) => {
        if (obj == null) return undefined;
        let val;
        if (typeof obj.get === 'function') {
          val = obj.get(key);
        } else if (typeof obj.toObject === 'function') {
          val = obj.toObject()?.[key];
        } else {
          val = obj[key];
        }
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
        if (envScope.finish) {
          envScope.finish(success > 0);
        }
      },
      // Save/Load API
      save: async (slotId, name, action = false) => {
        try {
          const slot = typeof slotId === 'number' ? slotId : parseInt(slotId) || 1;
          const saveName = name || `Slot ${slot}`;
          const result = await engine.saveManager.saveGame(slot, saveName);
          if (action) {
            return () => Promise.resolve(result);
          }
          return result;
        } catch (e) {
          console.warn('pixos.save failed', e);
          if (action) {
            return () => Promise.resolve(false);
          }
          return false;
        }
      },
      load: async (slotId, action = false) => {
        try {
          const slot = typeof slotId === 'number' ? slotId : parseInt(slotId) || 1;
          const result = await engine.saveManager.loadGame(slot);
          if (action) {
            return () => Promise.resolve(result);
          }
          return result;
        } catch (e) {
          console.warn('pixos.load failed', e);
          if (action) {
            return () => Promise.resolve(false);
          }
          return false;
        }
      },
      delete_save: async (slotId, action = false) => {
        try {
          const slot = typeof slotId === 'number' ? slotId : parseInt(slotId) || 1;
          const result = await engine.saveManager.deleteSave(slot);
          if (action) {
            return () => Promise.resolve(result);
          }
          return result;
        } catch (e) {
          console.warn('pixos.delete_save failed', e);
          if (action) {
            return () => Promise.resolve(false);
          }
          return false;
        }
      },
      has_save: async (slotId, action = false) => {
        try {
          const slot = typeof slotId === 'number' ? slotId : parseInt(slotId) || 1;
          const result = await engine.saveManager.hasSave(slot);
          if (action) {
            return () => Promise.resolve(result);
          }
          return result;
        } catch (e) {
          console.warn('pixos.has_save failed', e);
          if (action) {
            return () => Promise.resolve(false);
          }
          return false;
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
          return new this.pixoscript.Table();
        }
      },
      quick_save: async (action = false) => {
        try {
          const result = await engine.saveManager.quickSave();
          if (action) {
            return () => Promise.resolve(result);
          }
          return result;
        } catch (e) {
          console.warn('pixos.quick_save failed', e);
          if (action) {
            return () => Promise.resolve(false);
          }
          return false;
        }
      },
      // skybox shader switching
      set_skybox_shader: async shaderName => {
        if (engine.renderManager?.skyboxManager?.setSkyboxShader) {
          await engine.renderManager.skyboxManager.setSkyboxShader(shaderName);
        }
      },
      // particle system
      emit_particles: (posTbl, cfgTbl) => {
        try {
          const pos =
            posTbl && typeof posTbl.toObject === 'function'
              ? posTbl.toObject()
              : posTbl || [0, 0, 0];
          const cfg =
            cfgTbl && typeof cfgTbl.toObject === 'function' ? cfgTbl.toObject() : cfgTbl || {};
          if (engine.renderManager && engine.renderManager.particleManager) {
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
          const pos =
            posTbl && typeof posTbl.toObject === 'function'
              ? posTbl.toObject()
              : posTbl || [0, 0, 0];
          const preset = presetName || null;
          if (engine.renderManager && engine.renderManager.particleManager) {
            const cfg = preset ? engine.renderManager.particleManager.preset(preset) : {};
            engine.renderManager.particleManager.emit(pos, cfg || {});
          }
        } catch (e) {
          console.warn('create_particles failed', e);
        }
      },
      clear_particles: () => {
        try {
          if (engine.renderManager && engine.renderManager.particleManager) {
            engine.renderManager.particleManager.particles = [];
          }
        } catch (e) {
          console.warn('clear_particles failed', e);
        }
      },
      get_particle_count: () => {
        try {
          if (engine.renderManager && engine.renderManager.particleManager) {
            return engine.renderManager.particleManager.particles.length;
          }
          return 0;
        } catch (e) {
          console.warn('get_particle_count failed', e);
          return 0;
        }
      },
      // Battle UI helpers (for tactical demos)
      highlight_units: (units, style) => {
        try {
          const world = engine.world || engine.spritz?.world;
          if (!world) return;
          const zone = world.getZoneById(world.currentZoneId);
          if (!zone) return;
          // Store highlighted unit IDs for renderer
          zone._highlightedUnits = units;
          zone._highlightStyle = style || 'targetable';
        } catch (e) {
          console.warn('highlight_units failed', e);
        }
      },
      highlight_tiles: (tiles, style) => {
        try {
          const world = engine.world || engine.spritz?.world;
          if (!world) return;
          const zone = world.getZoneById(world.currentZoneId);
          if (!zone) return;
          const arr = tiles && typeof tiles.toObject === 'function' ? tiles.toObject() : tiles;
          const list = Array.isArray(arr) ? arr : Object.values(arr || {});
          zone._highlightedTiles = list;
          zone._highlightStyle = style || 'move';
          const colors = {
            move: [0.3, 0.8, 0.3, 0.5],
            targetable: [0.8, 0.3, 0.3, 0.5],
            targeted: [1.0, 0.2, 0.2, 0.7],
          };
          zone._highlight = colors[style] || colors.move;
          if (typeof zone.setTileOverlay === 'function') {
            const layer = style === 'targetable' || style === 'targeted' ? 2 : 1;
            const val = style === 'targeted' ? 240 : 180;
            zone.setTileOverlay(layer, list, val);
          }
        } catch (e) {
          console.warn('highlight_tiles failed', e);
        }
      },
      clear_highlight: () => {
        try {
          const world = engine.world || engine.spritz?.world;
          if (!world) return;
          const zone = world.getZoneById(world.currentZoneId);
          if (!zone) return;
          zone._highlightedUnits = null;
          zone._highlightedTiles = null;
          zone.clearTileOverlay?.(1);
          zone.clearTileOverlay?.(2);
        } catch (e) {
          console.warn('clear_highlight failed', e);
        }
      },
      // Pathfinding: expose engine A* to scripts
      // Returns array of {x, y} grid coordinates, or empty array if no path
      find_path: (startX, startY, endX, endY) => {
        try {
          const world = engine.world || engine.spritz?.world;
          const empty = () => new this.pixoscript.Table([]);
          if (!world) return empty();
          const zone = world.getZoneById(world.currentZoneId);
          if (!zone) return empty();
          // Create pathfinder for this zone (lightweight, no caching needed)
          const pathfinder = new Pathfinder(zone);
          // Pathfinder uses world coords; convert grid to world
          // For grid-based games, assume 1:1 mapping (tile size = 1 unit)
          const path = pathfinder.findPath(startX, startY, endX, endY, {
            allowDiagonal: false, // Tactical RPGs typically use 4-directional
            smoothPath: false, // Keep grid-aligned for turn-based
          });
          if (!path) return empty();
          // Convert back to grid coords as {x, y} tables.
          // Must be pixoscript Tables: Lua #/ipairs cannot read native JS arrays.
          // Pathfinder returns cell-center world coords (+0.5); floor() inverts
          // worldToGrid's floor(), while round() would shift cells by one.
          return new this.pixoscript.Table(
            path.map(p => new this.pixoscript.Table({ x: Math.floor(p[0]), y: Math.floor(p[1]) }))
          );
        } catch (e) {
          console.warn('find_path failed', e);
          return new this.pixoscript.Table([]);
        }
      },
      // Event system: expose CallbackManager to scripts
      // on_event(eventName, callback) - callback receives event data table
      // emit_event(eventName, data) - data is a Lua table (optional)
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
          const jsData = data && data.toObject ? data.toObject() : data || {};
          return engine._callbackManager.emit(eventName, jsData);
        } catch (e) {
          console.warn('emit_event failed', e);
          return null;
        }
      },
      // Demo-required APIs
      load_map: mapId => {
        // Fire-and-forget: start the async load, don't block the script.
        // PixoScript (Lua) can't await Promises, so we initiate the load
        // and return immediately. The zone's mode auto-activates on load.
        try {
          const requested =
            mapId && typeof mapId.toObject === 'function' ? mapId.toObject() : mapId;
          const zoneId = Array.isArray(requested) ? requested[0] : requested;
          if (typeof zoneId !== 'string' || !zoneId) {
            console.warn('load_map: invalid mapId', mapId);
            return;
          }
          const world = engine.world || engine.spritz?.world;
          if (!world) {
            console.warn('load_map: no world');
            return;
          }
          const zip = world.spritz?.zip || engine.spritz?.zip || world.spritz?.bundleZip;
          if (zip && world.loadZoneFromZip) {
            // Pass null transitionParams: transitions await the render loop,
            // which deadlocks when load_map is called from a script update
            // handler (which runs inside that same loop).
            const p = world
              .loadZoneFromZip(zoneId, zip, false, null)
              .catch(e => console.warn('load_map failed', e))
              .finally(() => {
                if (world._pendingZoneLoad === p) world._pendingZoneLoad = null;
              });
            world._pendingZoneLoad = p;
          } else if (world.loadZone) {
            const p = world
              .loadZone(zoneId)
              .catch(e => console.warn('load_map failed', e))
              .finally(() => {
                if (world._pendingZoneLoad === p) world._pendingZoneLoad = null;
              });
            world._pendingZoneLoad = p;
          } else {
            console.warn('load_map: no zone loader available');
          }
        } catch (e) {
          console.warn('load_map failed', e);
        }
      },
      show_hud: hudId => {
        try {
          const world = engine.world || engine.spritz?.world;
          if (!world) return;
          world._activeHud = hudId;
          // HUD rendering is handled by the player's UI layer
        } catch (e) {
          console.warn('show_hud failed', e);
        }
      },
      show_message: (msg, meta) => {
        return new Promise(resolve => {
          try {
            const world = engine.world || engine.spritz?.world;
            if (typeof window !== 'undefined' && world) {
              window.__pixosWorld = world;
            }
            if (!world) {
              debug('Message', msg);
              resolve();
              return;
            }
            const rawMeta = meta && typeof meta.toObject === 'function' ? meta.toObject() : meta;
            const info = rawMeta && typeof rawMeta === 'object' ? rawMeta : {};
            world._pendingMessage = {
              text: String(msg ?? ''),
              speaker: info.speaker || null,
              portrait: info.portrait || null,
              resolve: () => {
                world._pendingMessage = null;
                resolve();
              },
            };
            if (!world._dialogUIActive) {
              world._pendingMessage = null;
              resolve();
            }
          } catch (e) {
            console.warn('show_message failed', e);
            resolve();
          }
        });
      },
      switch_mode: modeName => {
        try {
          const world = engine.world || engine.spritz?.world;
          const mm = engine.modeManager || world?.modeManager;
          if (!mm) return;
          if (world?._pendingZoneLoad && typeof world._pendingZoneLoad.then === 'function') {
            world._pendingZoneLoad.then(() => mm.set(modeName));
          } else {
            mm.set(modeName);
          }
        } catch (e) {
          console.warn('switch_mode failed', e);
        }
      },
      input_pressed: key => {
        try {
          // Pressed-this-frame semantics: true only on the frame the key
          // went down, not while held. Check keyboard first, then gamepad.
          const kb = engine.inputManager?.keyboard;
          if (kb) {
            if (kb.wasKeyPressed(key)) return true;
            if (kb.wasCodePressed(normalizeKeyName(key))) return true;
          }
          const gp = engine.inputManager?.gamepad;
          if (gp) {
            return gp.keyPressed(key);
          }
          return false;
        } catch (e) {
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
          if (gp) {
            return gp.keyDown(key);
          }
          return false;
        } catch (e) {
          return false;
        }
      },
      bind_camera: target => {
        try {
          const world = engine.world || engine.spritz?.world;
          if (!world) return;
          // target can be a sprite object or sprite ID
          const targetId = typeof target === 'string' ? target : target?.id;
          if (targetId) {
            world._cameraTarget = targetId;
            const camera = engine.renderManager?.camera;
            if (camera) camera.setMode('fixed');
          }
        } catch (e) {
          console.warn('bind_camera failed', e);
        }
      },
      show_choice: (prompt, options) => {
        return new Promise(resolve => {
          try {
            const world = engine.world || engine.spritz?.world;
            // Expose world globally for dialog UI polling
            if (typeof window !== 'undefined' && world) {
              window.__pixosWorld = world;
            }
            if (!world) {
              debug('Choice', prompt, options);
              resolve(0);
              return;
            }
            const rawOptions =
              options && typeof options.toObject === 'function' ? options.toObject() : options;
            const plainOptions = Array.isArray(rawOptions)
              ? rawOptions.map(o =>
                  o && typeof o.toObject === 'function' ? o.toObject() : String(o ?? '')
                )
              : Object.values(rawOptions || {}).map(o =>
                  o && typeof o.toObject === 'function' ? o.toObject() : String(o ?? '')
                );
            // Store choice with resolver for UI layer
            world._pendingChoice = {
              prompt: String(prompt ?? ''),
              options: plainOptions,
              resolve: index => {
                world._pendingChoice = null;
                resolve(index);
              },
            };
            debug('Choice', prompt, plainOptions);
            // If no UI layer, resolve with first option
            if (!world._dialogUIActive) {
              world._pendingChoice = null;
              resolve(0);
            }
          } catch (e) {
            console.warn('show_choice failed', e);
            resolve(0);
          }
        });
      },
    };

    // Aliases and compatibility helpers used by demo scripts
    lib.play_bgm = src => lib.play_music(src);
    lib.stop_bgm = () => lib.stop_music();
    lib.play_sfx = (src, loop = false) => lib.play_sound(src, loop);
    lib.get_current_zone = () => lib.get_zone();
    lib.get_avatar = () => {
      const zone = envScope.map || envScope.zone || engine.spritz?.world?.currentZone;
      return zone?.avatar || zone?.spriteList?.find(s => s.id === 'avatar' || s.bindCamera) || null;
    };
    lib.get_sprite = id => {
      const zone = envScope.map || envScope.zone || engine.spritz?.world?.currentZone;
      return zone?.spriteList?.find(s => s.id === id) || null;
    };
    lib.highlight_tile = (x, y, color) => lib.highlight_tiles([{ x, y }], color);
    lib.clear_tile_highlights = () => lib.clear_highlight();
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
    lib.transition_zone = (zoneId, effect = 'fade', duration = 450, targetPos = null) => {
      const world = engine.world || engine.spritz?.world;
      if (!world || !zoneId) return;
      const rm = engine.renderManager;
      const dur = Math.max(0, Number(duration) || 450);
      const run = async () => {
        try {
          if (rm?.startTransition && effect && effect !== 'none') {
            await rm.startTransition({ effect, direction: 'out', duration: Math.round(dur / 2) });
          }
          const zip = world.spritz?.zip || engine.spritz?.zip || world.spritz?.bundleZip;
          if (zip && world.loadZoneFromZip) {
            await world.loadZoneFromZip(zoneId, zip, false, null);
          } else if (world.loadZone) {
            await world.loadZone(zoneId);
          }
          const pos =
            targetPos && typeof targetPos.toObject === 'function'
              ? targetPos.toObject()
              : targetPos;
          if (pos && (pos.x !== undefined || Array.isArray(pos))) {
            const tx = Array.isArray(pos) ? pos[0] : pos.x;
            const ty = Array.isArray(pos) ? pos[1] : pos.y;
            const tz = Array.isArray(pos) ? pos[2] : pos.z;
            lib.set_sprite_pos('avatar', tx, ty, tz);
          }
          if (rm?.startTransition && effect && effect !== 'none') {
            await rm.startTransition({ effect, direction: 'in', duration: Math.round(dur / 2) });
          }
        } catch (e) {
          console.warn('pixos.transition_zone failed:', zoneId, e);
        }
      };
      return run();
    };
    lib.move_to = (spriteId, x, y, opts = {}) => {
      const o = opts && typeof opts.toObject === 'function' ? opts.toObject() : opts || {};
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
    lib.get_state = key => lib.get_flag(key);
    lib.set_state = (key, val) => {
      if (key && typeof key === 'object') {
        key.state = val;
        return val;
      }
      return lib.set_flag(key, val);
    };
    lib.set = (key, val) => lib.set_flag(key, val);
    lib.add_inventory = item => {
      const world = engine.world || engine.spritz?.world;
      if (world?.inventory?.add) return world.inventory.add(item);
      if (engine.store) {
        const cur = lib.get_flag('inventory') || [];
        return lib.set_flag('inventory', [...(Array.isArray(cur) ? cur : []), item]);
      }
      return true;
    };
    lib.add_to_inventory = item => lib.add_inventory(item);
    lib.open_menu = menuId => {
      const zone = envScope.map || envScope.zone || engine.spritz?.world?.currentZone;
      if (zone?.openMenu) zone.openMenu(menuId);
    };
    lib.show_dialogue = (textOrSpeaker, optsOrText, maybeOpts) => {
      const opts =
        maybeOpts && typeof maybeOpts === 'object'
          ? typeof maybeOpts.toObject === 'function'
            ? maybeOpts.toObject()
            : maybeOpts
          : optsOrText && typeof optsOrText === 'object'
            ? typeof optsOrText.toObject === 'function'
              ? optsOrText.toObject()
              : optsOrText
            : null;
      if (typeof optsOrText === 'string') {
        return lib.show_message(optsOrText, {
          speaker: String(textOrSpeaker || ''),
          portrait: opts?.portrait || null,
        });
      }
      if (opts && (opts.speaker || opts.portrait)) {
        return lib.show_message(String(textOrSpeaker || ''), {
          speaker: opts.speaker || null,
          portrait: opts.portrait || null,
        });
      }
      return lib.show_message(String(textOrSpeaker || ''));
    };
    lib.hide_dialogue = () => {
      const world = engine.world || engine.spritz?.world;
      if (world) {
        world._pendingDialogue = null;
        world._pendingMessage = null;
      }
    };
    lib.hide_hud = () => engine.hud?.clearHud?.();
    lib.show_notification = msg => lib.show_message(String(msg || ''));
    const emitHudEvent = (type, payload) => {
      const world = engine.world || engine.spritz?.world;
      if (world) {
        if (typeof window !== 'undefined') window.__pixosWorld = world;
        world._tacticalHudState = world._tacticalHudState || {};
        world._tacticalHudState[type] = payload;
      }
      if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
        window.dispatchEvent(new CustomEvent('pixos:tactical-hud', { detail: { type, payload } }));
      }
    };

    lib.show_interaction_prompt = (msg, label) => {
      const text =
        msg && typeof msg === 'object'
          ? `${label || 'Interact'}: ${msg.name || msg.id || 'Object'}`
          : String(msg || '');
      emitHudEvent('interactionPrompt', { visible: true, text });
    };
    lib.hide_interaction_prompt = () => emitHudEvent('interactionPrompt', { visible: false });
    lib.reset_hud = () => emitHudEvent('reset', {});
    lib.set_hud_theme = themeOrPreset => {
      if (typeof themeOrPreset === 'string') {
        emitHudEvent('theme', { theme: { preset: themeOrPreset } });
        return;
      }
      const themeObj =
        themeOrPreset && typeof themeOrPreset.toObject === 'function'
          ? themeOrPreset.toObject()
          : themeOrPreset;
      emitHudEvent('theme', { theme: themeObj && typeof themeObj === 'object' ? themeObj : null });
    };
    lib.reset_hud_theme = () => emitHudEvent('themeReset', {});
    lib.set_hud_timer = (label, seconds) => {
      emitHudEvent('timer', {
        visible: true,
        label: String(label || 'TIME'),
        seconds: Math.max(0, Number(seconds) || 0),
      });
    };
    lib.clear_hud_timer = () => emitHudEvent('timer', { visible: false });
    lib.show_action_menu = options => {
      const opts = options && typeof options.toObject === 'function' ? options.toObject() : options;
      emitHudEvent('actionMenu', { visible: true, options: opts });
    };
    lib.hide_action_menu = () => emitHudEvent('actionMenu', { visible: false });
    lib.consume_menu_action = () => {
      const world = engine.world || engine.spritz?.world;
      const action =
        world?._selectedMenuAction ||
        (typeof window !== 'undefined' ? window.__pixosSelectedMenuAction : null) ||
        null;
      if (world) world._selectedMenuAction = null;
      if (typeof window !== 'undefined') window.__pixosSelectedMenuAction = null;
      return action;
    };
    lib.show_damage_number = (x, y, dmg, opts) => {
      const o = opts && typeof opts.toObject === 'function' ? opts.toObject() : opts || {};
      engine.hud?.damagePopups?.spawn(Number(x) || 0, Number(y) || 0, dmg, o);
    };
    lib.show_combo = (count, title) => {
      engine.hud?.damagePopups?.showCombo(Number(count) || 1, title || 'COMBO');
    };
    lib.show_banner = (text, color, durationMs) => {
      engine.hud?.damagePopups?.showBanner(
        String(text || ''),
        color || '#3b82f6',
        durationMs ?? 1400
      );
    };
    lib.show_battle_results = results => {
      const r = results && typeof results.toObject === 'function' ? results.toObject() : results;
      emitHudEvent('battleResults', { visible: true, results: r });
    };
    lib.update_health_bar = (unitId, hp, maxHp) => {
      emitHudEvent('unitHealth', { unitId, hp, maxHp });
    };
    lib.update_mp_bar = (unitId, sp, maxSp) => {
      emitHudEvent('unitSp', { unitId, sp, maxSp });
    };
    lib.update_stamina_bar = (unitId, val, maxVal) => {
      emitHudEvent('unitStamina', { unitId, val, maxVal });
    };
    lib.update_turn_order = list => {
      const l = list && typeof list.toObject === 'function' ? list.toObject() : list;
      emitHudEvent('turnOrder', l);
    };
    lib.screen_shake = (intensity = 0.25, duration = 220) => {
      const ce = engine.renderManager?.cameraEffects;
      if (ce && typeof ce.startShake === 'function') {
        ce.startShake({
          intensity: Number(intensity) || 0.25,
          duration: (Number(duration) || 220) / 1000,
        });
      }
    };
    lib.hit_stop = (ms = 80) => engine.hitStop?.(ms);
    lib.set_time_scale = (scale = 1.0, durationMs = 0) => engine.setTimeScale?.(scale, durationMs);
    lib.camera_snap_yaw = (deltaDeg = 90) => engine.renderManager?.camera?.snapYaw?.(deltaDeg);
    lib.camera_cycle_pitch = () => engine.renderManager?.camera?.cyclePitchPreset?.();
    lib.camera_push_cutaway = opts => {
      const o = opts && typeof opts.toObject === 'function' ? opts.toObject() : opts || {};
      engine.renderManager?.camera?.pushCutaway?.(o);
    };
    lib.camera_pop_cutaway = (durationMs = 280) =>
      engine.renderManager?.camera?.popCutaway?.(durationMs);
    lib.set_zone = mapId => lib.load_map(mapId);
    lib.camera_hd2d_preset = () => engine.renderManager?.camera?.applyHD2DPreset?.();
    lib.can_walk = (x, y, ignoreSpriteId = 'avatar') => {
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope.zone || envScope.map;
      if (!zone) return false;
      if (typeof zone.canWalk === 'function') return zone.canWalk(x, y, ignoreSpriteId);
      if (typeof zone.isWalkable === 'function') {
        return Boolean(zone.isWalkable(x, y, undefined, ignoreSpriteId));
      }
      return true;
    };
    lib.get_cell_height = (x, y) => {
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope.zone || envScope.map;
      if (!zone || typeof zone.getHeight !== 'function') return 0;
      const h = zone.getHeight(Number(x) + 0.5, Number(y) + 0.5);
      return typeof h === 'number' && !Number.isNaN(h) ? h : 0;
    };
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
      spr?.destroy?.();
    };
    lib.play_sprite_anim = (spriteId, animName, opts) => {
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope.zone || envScope.map;
      const spr = zone?.getSpriteById?.(spriteId) || world?.spriteDict?.[spriteId];
      if (!spr) return;
      const o = opts && typeof opts.toObject === 'function' ? opts.toObject() : opts || {};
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
      const o = opts && typeof opts.toObject === 'function' ? opts.toObject() : opts || {};
      carried.arcMoveTo?.({ x: Number(tx), y: Number(ty) }, o);
      return true;
    };
    lib.set_tile_overlay = (layer, tiles, value = 255) => {
      const zone = engine.spritz?.world?.currentZone;
      if (!zone?.setTileOverlay) return;
      const arr = tiles && typeof tiles.toObject === 'function' ? tiles.toObject() : tiles;
      const list = Array.isArray(arr) ? arr : Object.values(arr || {});
      const ch = layer === undefined || layer === null ? 1 : Number(layer);
      zone.setTileOverlay(ch, list, value);
    };
    lib.clear_tile_overlay = layer => {
      const ch = layer === undefined || layer === null ? 1 : Number(layer);
      engine.spritz?.world?.currentZone?.clearTileOverlay?.(ch);
    };
    lib.camera_orbit = (dYaw = 0, dPitch = 0) => {
      engine.renderManager?.camera?.orbitBy?.(Number(dYaw) || 0, Number(dPitch) || 0);
    };
    lib.camera_pan = (dx = 0, dy = 0) => {
      engine.renderManager?.camera?.panBy?.(Number(dx) || 0, Number(dy) || 0);
    };
    lib.camera_zoom = (delta = 0) => {
      engine.renderManager?.camera?.zoom?.(Number(delta) || 0);
    };
    lib.get_camera_yaw = () => {
      return engine.renderManager?.camera?.getEffectiveYawDeg?.() ?? 0;
    };
    lib.camera_move_relative = (dx = 0, dy = 0) => {
      const yawDeg = engine.renderManager?.camera?.getEffectiveYawDeg?.() ?? 0;
      const rad = (yawDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      // Transform camera-screen (dx = right, dy = down) into world XY step
      const wx = cos * dx - sin * dy;
      const wy = sin * dx + cos * dy;
      return toLuaVal({ x: Math.round(wx), y: Math.round(wy), fx: wx, fy: wy });
    };
    lib.get_hovered_tile = () => {
      return toLuaVal(engine.inputManager?.mouse?.hoveredTile || null);
    };
    lib.get_clicked_tile = () => {
      return toLuaVal(engine.inputManager?.mouse?.clickedTile || null);
    };
    lib.consume_clicked_tile = () => {
      const mouse = engine.inputManager?.mouse;
      const t = mouse?.clickedTile || null;
      if (mouse) mouse.clickedTile = null;
      return toLuaVal(t);
    };
    lib.set_atmosphere = cfgTbl => {
      const cfg =
        cfgTbl && typeof cfgTbl.toObject === 'function' ? cfgTbl.toObject() : cfgTbl || {};
      const zone = engine.spritz?.world?.currentZone;
      if (zone?.applyAtmosphere) {
        zone.atmosphere = cfg;
        zone.applyAtmosphere(cfg);
      }
    };
    lib.set_fog = fogTbl => {
      const fog =
        fogTbl && typeof fogTbl.toObject === 'function' ? fogTbl.toObject() : fogTbl || {};
      const rm = engine.renderManager;
      if (!rm) return;
      rm.fogEnabled = fog.enabled !== undefined ? Boolean(fog.enabled) : true;
      if (fog.color) rm.fogColor = Array.isArray(fog.color) ? fog.color : Object.values(fog.color);
      if (fog.near !== undefined) rm.fogNear = Number(fog.near);
      if (fog.far !== undefined) rm.fogFar = Number(fog.far);
      rm.fogConfig = {
        enabled: rm.fogEnabled,
        color: rm.fogColor,
        near: rm.fogNear,
        far: rm.fogFar,
      };
    };
    lib.add_emitter = (id, cfgTbl) => {
      const cfg =
        cfgTbl && typeof cfgTbl.toObject === 'function' ? cfgTbl.toObject() : cfgTbl || {};
      return engine.renderManager?.particleManager?.addEmitter?.(String(id), cfg);
    };
    lib.remove_emitter = id => {
      engine.renderManager?.particleManager?.removeEmitter?.(String(id));
    };
    lib.add_light = (id, cfgTbl) => {
      const lm = engine.renderManager?.lightManager;
      if (!lm) return false;
      const cfg = toPlainVal(cfgTbl) || {};
      const pos = Array.isArray(cfg.pos) ? cfg.pos : cfg.position || [0, 0, 2];
      const color = Array.isArray(cfg.color) ? cfg.color : [1, 1, 1];
      lm.addLight(
        String(id),
        pos,
        color,
        cfg.attenuation || [1, 0.14, 0.03],
        cfg.direction || [0, 0, -1],
        cfg.density ?? cfg.intensity ?? 1,
        cfg.scatteringCoefficients || [0.1, 0.1, 0.1],
        cfg.enabled !== false,
        cfg.flicker || null
      );
      return true;
    };
    lib.update_light = (id, patchTbl) => {
      const lm = engine.renderManager?.lightManager;
      if (!lm) return false;
      const patch = toPlainVal(patchTbl) || {};
      if (typeof lm.updateLight === 'function') {
        return lm.updateLight(String(id), patch);
      }
      const light = lm.lights?.[String(id)];
      if (!light) return false;
      Object.assign(light, patch);
      return true;
    };
    lib.remove_light = id => {
      const lm = engine.renderManager?.lightManager;
      if (!lm) return false;
      if (typeof lm.removeLight === 'function') {
        lm.removeLight(String(id));
        return true;
      }
      if (lm.lights && String(id) in lm.lights) {
        delete lm.lights[String(id)];
        return true;
      }
      return false;
    };
    lib.set_post_effect = (name, paramsTbl) => {
      const em = engine.renderManager?.effectManager;
      if (!em || typeof em.applyEffect !== 'function') return false;
      em.applyEffect(String(name), toPlainVal(paramsTbl) || {});
      return true;
    };
    lib.clear_post_effects = () => {
      const em = engine.renderManager?.effectManager;
      if (!em || typeof em.clearEffects !== 'function') return false;
      em.clearEffects();
      return true;
    };
    lib.resolve_geo_chain = (symbolId, x, y, label = 'CHAIN') => {
      const zone = engine.spritz?.world?.currentZone;
      if (!zone?.geoSystem) return null;
      const res = zone.geoSystem.resolveGeoChain(symbolId, x, y);
      if (res.comboCount > 0) {
        engine.hud?.damagePopups?.showCombo(res.comboCount, label || 'CHAIN');
      }
      return toLuaVal(res);
    };
    lib.get_geo_effects_at = (x, y) => {
      const zone = engine.spritz?.world?.currentZone;
      return toLuaVal(zone?.geoSystem ? zone.geoSystem.getActiveEffectsAt(x, y) : []);
    };
    lib.build_procedural_zone = (zoneId, specTable) => {
      const spec =
        specTable && typeof specTable.toObject === 'function' ? specTable.toObject() : specTable;
      const world = engine.spritz?.world;
      const baseZone = world?.currentZone;
      if (!world || !spec || !baseZone) return false;
      if (typeof baseZone.disposeChunks === 'function') {
        baseZone.disposeChunks();
      } else if (Array.isArray(baseZone.chunks)) {
        const gl = engine.gl;
        if (gl) {
          for (const ch of baseZone.chunks) {
            if (ch?.vPos?.buffer) gl.deleteBuffer(ch.vPos.buffer);
            if (ch?.vTex?.buffer) gl.deleteBuffer(ch.vTex.buffer);
            if (ch?.vNorm?.buffer) gl.deleteBuffer(ch.vNorm.buffer);
            if (ch?.vAO?.buffer) gl.deleteBuffer(ch.vAO.buffer);
            if (ch?.vEmissive?.buffer) gl.deleteBuffer(ch.vEmissive.buffer);
          }
        }
        baseZone.chunks = [];
      }
      baseZone.id = zoneId || baseZone.id;
      if (Array.isArray(spec.cells)) baseZone.cells = spec.cells;
      if (Array.isArray(spec.heights)) baseZone.heights = spec.heights;
      if (spec.bounds) baseZone.bounds = spec.bounds;
      baseZone.size = [
        baseZone.bounds[2] - baseZone.bounds[0],
        baseZone.bounds[3] - baseZone.bounds[1],
      ];
      baseZone.onTilesetDefinitionLoaded?.();
      if (spec.attributes && baseZone.geoSystem) {
        baseZone.geoSystem.loadFromAttributes(spec.attributes);
      }
      return true;
    };
    lib.crossfade_music = (src, opts) => {
      const o = opts && typeof opts.toObject === 'function' ? opts.toObject() : opts || {};
      if (engine.audioSystem && typeof engine.audioSystem.playMusic === 'function') {
        return engine.audioSystem.playMusic(src, { fadeIn: 1.5, fadeOut: 1.5, ...o });
      }
      debug('PixoScript', 'crossfade_music: AudioSystem not available', src);
      return null;
    };
    lib.run_scene = sceneActions => {
      const raw =
        sceneActions && typeof sceneActions.toObject === 'function'
          ? sceneActions.toObject()
          : sceneActions;
      const list = Array.isArray(raw) ? raw : Object.values(raw || {});
      for (const act of list) {
        const a = act && typeof act.toObject === 'function' ? act.toObject() : act;
        if (!a) continue;
        if (a.action === 'dialogue' && Array.isArray(a.args)) {
          const lines = a.args[0];
          const text = Array.isArray(lines)
            ? lines.join('\n')
            : Object.values(lines || {}).join('\n');
          if (text) lib.show_message(text);
        }
      }
    };
    const executePackageScript = async (pathCandidates, paramsArg) => {
      const params =
        paramsArg && typeof paramsArg.toObject === 'function'
          ? paramsArg.toObject()
          : paramsArg || {};
      let scriptText = null;
      for (const candidate of pathCandidates) {
        scriptText = await loadPackageText(candidate);
        if (scriptText) break;
      }
      if (!scriptText) {
        debug('PixoScript', 'Script not found for candidates:', pathCandidates);
        return null;
      }
      const { default: PixoScriptInterpreter } =
        await import('@Engine/scripting/PixoScriptInterpreter.js');
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope.zone || envScope.map;
      const interpreter = new PixoScriptInterpreter(engine);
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

    // ---- Modular Sprite Overlay & Character / Inventory / Status Bindings ----
    const toPlain = val => (val && typeof val.toObject === 'function' ? val.toObject() : val);
    const getCharMgr = () => {
      const world = engine.world || engine.spritz?.world;
      return world?.characters || null;
    };

    lib.set_sprite_layer = (spriteId, slot, defOrSrc, tint) => {
      const sprite = typeof spriteId === 'string' ? lib.get_sprite(spriteId) : spriteId;
      if (!sprite || typeof sprite.setLayer !== 'function') return false;
      const plain = toPlain(defOrSrc);
      const def =
        typeof plain === 'string'
          ? { src: plain, ...(tint ? { tint } : {}) }
          : { ...(plain || {}), ...(tint ? { tint } : {}) };
      return sprite.setLayer(slot, def);
    };

    lib.remove_sprite_layer = (spriteId, slot) => {
      const sprite = typeof spriteId === 'string' ? lib.get_sprite(spriteId) : spriteId;
      return sprite && typeof sprite.removeLayer === 'function' ? sprite.removeLayer(slot) : false;
    };

    lib.set_sprite_tint = (spriteId, slotOrTint, maybeTint) => {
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
    };

    lib.set_sprite_layer_visible = (spriteId, slot, visible) => {
      const sprite = typeof spriteId === 'string' ? lib.get_sprite(spriteId) : spriteId;
      return sprite && typeof sprite.setLayerVisible === 'function'
        ? sprite.setLayerVisible(slot, Boolean(visible))
        : false;
    };

    lib.create_character = spec => {
      const mgr = getCharMgr();
      if (!mgr) return null;
      return mgr.createCharacter(toPlain(spec) || {});
    };

    lib.get_character = charId => {
      const mgr = getCharMgr();
      return mgr ? mgr.getCharacter(charId) : null;
    };

    lib.bind_character_sprite = (charId, spriteId) => {
      const mgr = getCharMgr();
      const sprite = typeof spriteId === 'string' ? lib.get_sprite(spriteId) : spriteId;
      return mgr && sprite ? mgr.bindSprite(charId, sprite) : false;
    };

    lib.set_appearance = (charId, patch) => {
      const sheet = lib.get_character(charId);
      if (!sheet) return false;
      sheet.setAppearance(toPlain(patch) || {});
      return true;
    };

    lib.get_character_stats = charId => {
      const sheet = lib.get_character(charId);
      return sheet ? toLuaVal(sheet.getDerivedStats()) : null;
    };

    lib.give_item = (charId, itemOrId, qty = 1) => {
      const sheet = lib.get_character(charId);
      return sheet ? sheet.giveItem(toPlain(itemOrId), Number(qty) || 1) : false;
    };

    lib.remove_item = (charId, itemId, qty = 1) => {
      const sheet = lib.get_character(charId);
      return sheet ? sheet.removeItem(itemId, Number(qty) || 1) : false;
    };

    lib.has_item = (charId, itemId, qty = 1) => {
      const sheet = lib.get_character(charId);
      return sheet ? sheet.hasItem(itemId, Number(qty) || 1) : false;
    };

    lib.equip_item = (charId, slotId, itemOrId) => {
      const sheet = lib.get_character(charId);
      return toLuaVal(sheet ? sheet.equip(slotId, toPlain(itemOrId)) : { ok: false });
    };

    lib.unequip_item = (charId, slotId) => {
      const sheet = lib.get_character(charId);
      return toLuaVal(sheet ? sheet.unequip(slotId) : { ok: false });
    };

    lib.use_item = (charId, itemId) => {
      const sheet = lib.get_character(charId);
      return sheet ? sheet.useItem(itemId, { engine }) : false;
    };

    lib.apply_status = (charId, statusOrId, opts) => {
      const sheet = lib.get_character(charId);
      return sheet ? sheet.applyStatus(toPlain(statusOrId), toPlain(opts) || {}) : null;
    };

    lib.remove_status = (charId, statusId) => {
      const sheet = lib.get_character(charId);
      return sheet ? sheet.removeStatus(statusId) : false;
    };

    lib.has_status = (charId, statusId) => {
      const sheet = lib.get_character(charId);
      return sheet ? sheet.hasStatus(statusId) : false;
    };

    lib.tick_statuses = charId => {
      const mgr = getCharMgr();
      if (!mgr) return null;
      if (charId) {
        const sheet = mgr.getCharacter(charId);
        return sheet ? sheet.tickTurn() : null;
      }
      return mgr.tickTurnAll();
    };

    // ---- Declarative Genre-Agnostic HUD API (`pixos.ui`) ----
    const getUiMgr = () => {
      if (!engine.uiManager) {
        engine.uiManager = new DeclarativeHudManager(engine);
      }
      return engine.uiManager;
    };
    lib.ui = new this.pixoscript.Table({
      meter: (id, spec) => getUiMgr().setMeter(id, toPlain(spec) || {}),
      counter: (id, spec) => getUiMgr().setCounter(id, toPlain(spec) || {}),
      panel: (id, spec) => getUiMgr().setPanel(id, toPlain(spec) || {}),
      menu: (id, spec) => getUiMgr().showMenu(id, toPlain(spec) || {}),
      select_menu: (id, indexOrValue) => getUiMgr().selectMenuItem(id, indexOrValue),
      hide_menu: id => getUiMgr().hideMenu(id),
      toast: (msg, opts) => getUiMgr().toast(msg, toPlain(opts) || {}),
      dismiss_toast: id => getUiMgr().dismissToast(id),
      set_visible: (id, visible) => getUiMgr().setVisible(id, visible),
      remove: id => getUiMgr().remove(id),
      clear: () => getUiMgr().clear(),
      snapshot: () => new this.pixoscript.Table(getUiMgr().getSnapshot()),
    });

    // ---- 2.5D Scriptable Trigger Volumes ----
    lib.add_trigger_volume = spec => {
      if (!engine.physicsManager?.addTriggerVolume) return null;
      const s = toPlain(spec) || {};
      return engine.physicsManager.addTriggerVolume(s);
    };
    lib.remove_trigger_volume = id => {
      return engine.physicsManager?.removeTriggerVolume?.(id) ?? false;
    };

    // ---- Audio Loop Points, Layered Stems & Localization (`locales/<lang>.json`) ----
    lib.register_track_meta = (url, meta) => {
      engine.audioSystem?.registerTrackMetadata?.(url, toPlain(meta) || {});
    };
    lib.play_stems = (groupId, stems, opts) => {
      return engine.audioSystem?.playStems?.(groupId, toPlain(stems) || {}, toPlain(opts) || {});
    };
    lib.set_stem_weight = (groupId, stemName, weight, fadeSec = 0.5) => {
      return engine.audioSystem?.setStemWeight?.(groupId, stemName, weight, fadeSec) ?? false;
    };
    lib.stop_stems = (groupId, fadeOut = 1.0) => {
      engine.audioSystem?.stopStems?.(groupId, fadeOut);
    };
    lib.t = (key, params) => {
      return engine.localization?.t?.(key, toPlain(params) || {}) ?? String(key ?? '');
    };
    lib.set_locale = lang => engine.localization?.setLocale?.(lang) ?? lang;
    lib.get_locale = () => engine.localization?.getLocale?.() ?? 'en';
    lib.load_locale = async lang => {
      const zip = engine.spritz?.zip || engine.world?.spritz?.zip;
      if (!engine.localization || !zip) return false;
      return engine.localization.loadFromZip(zip, lang);
    };

    // ---- Universal State Database (`StateRegistry`) Bindings ----
    lib.get_object_def = id => {
      const def = engine.stateRegistry?.getObjectDef?.(String(id || ''));
      return def ? toLuaVal(def) : null;
    };
    lib.get_object_state = id => {
      const st = engine.stateRegistry?.getObjectState?.(String(id || ''));
      return st ? toLuaVal(st) : null;
    };
    lib.set_object_state = (id, patch) => {
      const next = engine.stateRegistry?.setObjectState?.(String(id || ''), toPlain(patch));
      return next ? toLuaVal(next) : null;
    };
    lib.get_flag_def = id => {
      const def = engine.stateRegistry?.getFlagDef?.(String(id || ''));
      return def ? toLuaVal(def) : null;
    };
    lib.get_item_def = id => {
      const def = engine.stateRegistry?.getItemDef?.(String(id || ''));
      return def ? toLuaVal(def) : null;
    };

    // ---- Universal Avatar (.pxa) & BYOC Progression Bindings ----
    lib.get_byoc_avatar = () => {
      const proj = engine.avatarBundleManager?.activeProjection;
      return proj ? toLuaVal(proj) : null;
    };
    lib.commit_byoc_save = (saveStateTbl, ctxTbl) => {
      if (!engine.avatarBundleManager?.avatarDoc) return false;
      const manifest = engine.spritz?.manifest || {};
      const state = toPlain(saveStateTbl) || {};
      const ctx = toPlain(ctxTbl) || {};
      engine.avatarBundleManager.commitSave(manifest, state, ctx);
      return true;
    };

    return new this.pixoscript.Table(lib);
  };
}
