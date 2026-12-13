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

/**
 * @fileoverview Zone class for Pixos game engine.
 * Manages map zones, sprites, objects, and rendering.
 */

import { Direction, mergeDeep } from '@Engine/utils/enums.js';
import Resources from '@Engine/utils/resources.js';
import ActionQueue from '@Engine/core/queue/index.js';
import { Vector } from '@Engine/utils/math/vector.js';
import {
  EventLoader,
  SpriteLoader,
  TilesetLoader,
  ActionLoader,
  ObjectLoader,
} from '@Engine/utils/loaders/index.js';
import { loadMap, dynamicCells } from '@Engine/dynamic/map.js';
import Loadable from '@Engine/core/queue/loadable.js';
import { debug } from '@Engine/utils/debug-logger.js';
import PixoScriptInterpreter from '@Engine/scripting/PixoScriptInterpreter.js';
import RemotePackage from '@Engine/utils/RemotePackage.js';
import {
  buildZoneChunks,
  getCellTopZ,
  TileOverlayBuffer,
  updateAnimatedChunks,
} from './ZoneMeshBuilder.js';
import GeoGridSystem from './GeoGridSystem.js';

/**
 * Computes barycentric (u, v) coordinates of point (dp0, dp1) within triangle `t`.
 * @param {number[][]} t Triangle vertices `[[x0,y0,z0], [x1,y1,z1], [x2,y2,z2]]`.
 * @param {number} dp0 Local X offset within the tile.
 * @param {number} dp1 Local Y offset within the tile.
 * @returns {[number, number]}
 */
function computeTriangleBarycentricUV(t, dp0, dp1) {
  const ux = t[1][0] - t[0][0];
  const uy = t[1][1] - t[0][1];
  const vx = t[2][0] - t[0][0];
  const vy = t[2][1] - t[0][1];
  const d = 1 / (ux * vy - uy * vx);
  const t0 = d * vy;
  const t1 = -d * vx;
  const t2 = -d * uy;
  const t3 = d * ux;
  const px = dp0 - t[0][0];
  const py = dp1 - t[0][1];
  return [px * t0 + py * t1, px * t2 + py * t3];
}

/**
 * Ensures an actor array is sorted ascending by `pos.y` (fast O(n) no-op when already sorted).
 * @param {Array<{ pos: { y: number } }>} arr
 */
function ensureSortedByY(arr) {
  for (let i = 1; i < arr.length; i++) {
    if (arr[i - 1].pos.y > arr[i].pos.y) {
      arr.sort((a, b) => a.pos.y - b.pos.y);
      break;
    }
  }
}

/**
 * Merges `extends` inheritance chains on zone `map.json` and `cells.json` definitions.
 * @param {object} zoneJson
 * @param {object} cellJson
 * @param {object} zip
 * @returns {Promise<{ zoneJson: object, cellJson: object|Array }>}
 */
export async function resolveZoneExtensions(zoneJson, cellJson, zip) {
  if (zoneJson.extends?.length) {
    const extensions = await Promise.all(
      zoneJson.extends.map(async file => {
        const str = await zip.file(`maps/${file}/map.json`).async('string');
        return JSON.parse(str);
      })
    );
    const extension = extensions.reduce((result, source) => mergeDeep(result, source), {});
    zoneJson = Object.assign(extension, { ...zoneJson, extends: null });
  }

  if (cellJson.extends?.length) {
    const extensions = await Promise.all(
      cellJson.extends.map(async file => {
        const str = await zip.file(`maps/${file}/cells.json`).async('string');
        return JSON.parse(str);
      })
    );
    const cells = extensions.flatMap(parsed => (parsed.cells ? parsed.cells : parsed));
    cellJson = cells.concat(cellJson.cells || []);
  }

  return { zoneJson, cellJson };
}

/**
 * @typedef {object} ZoneData
 * @property {string} id - Zone ID.
 * @property {number} objId - Object ID.
 * @property {object[]} scripts - Scripts.
 * @property {object} data - Zone data.
 * @property {string[]} objects - Object IDs.
 * @property {string[]} sprites - Sprite IDs.
 * @property {Array<number[]>} selectedTiles - Selected tiles.
 */

/**
 * Zone - Represents a map zone with tiles, sprites, and objects.
 */
export default class Zone extends Loadable {
  /**
   * Creates an instance of Zone.
   * @param {string} zoneId - The zone ID.
   * @param {import('./world.js').default} world - The world instance.
   */
  constructor(zoneId, world) {
    super();
    /** @type {string} */
    this.spritzName = world.id;
    /** @type {string} */
    this.id = zoneId;
    /** @type {import('./world.js').default} */
    this.world = world;
    /** @type {number} */
    // Tile picking encodes the zone id in a single red channel byte.
    this.objId = world?.engine?.allocateZoneObjId
      ? world.engine.allocateZoneObjId()
      : (world?.engine?.nextObjectId?.() ?? 1);
    /** @type {object} */
    this.data = {};
    /** @type {Object.<string, object>} */
    this.spriteDict = Object.create(null);
    /** @type {object[]} */
    this.spriteList = [];
    /** @type {Object.<string, object>} */
    this.objectDict = Object.create(null);
    /** @type {object[]} */
    this.objectList = [];
    /** @type {Array<number[]>} */
    this.selectedTiles = [];
    /** @type {object[]} */
    this.lights = [];
    /** @type {object[]} */
    this.spritz = [];
    /** @type {object[]} */
    this.scripts = this.scripts || [];
    /** @type {number} */
    this.lastKey = 0;
    /** @type {import('../index.js').default} */
    this.engine = world.engine;
    /** @type {ActionQueue} */
    this.onLoadActions = new ActionQueue();
    /** @type {SpriteLoader} */
    this.spriteLoader = new SpriteLoader(world.engine);
    /** @type {ObjectLoader} */
    this.objectLoader = new ObjectLoader(world.engine);
    /** @type {typeof EventLoader} */
    this.EventLoader = EventLoader;
    /** @type {TilesetLoader} */
    this.tsLoader = new TilesetLoader(world.engine);
    /** @type {object|null} */
    this.audio = null;
    /** @type {Set<string>|null} */
    this._selectedSet = null;
    /** @type {number[]|null} */
    this._highlight = null;
  }

  /**
   * Gets the zone data.
   * @returns {ZoneData} The zone data.
   */
  getZoneData = () => {
    return {
      id: this.id,
      objId: this.objId,
      scripts: this.scripts,
      data: this.data,
      objects: Object.keys(this.objectDict),
      sprites: Object.keys(this.spriteDict),
      selectedTiles: this.selectedTiles,
    };
  };

  /**
   * Called after tileset and actors are loaded.
   */
  afterTilesetAndActorsLoaded = () => {
    if (
      this.loaded ||
      !this.tileset?.loaded ||
      !this.spriteList.every(s => s.loaded) ||
      !this.objectList.every(o => o.loaded)
    )
      return;

    this.applyAtmosphere();
    this.spawnZoneEmitters();
    this.loaded = true;
    this.loadScripts(true);
    this.onLoadActions.run();
  };

  /**
   * Applies map-declared atmosphere (sun, sky/ground ambient, fog, rim lighting)
   * to RenderManager, resetting defaults when a zone omits atmosphere settings.
   */
  applyAtmosphere = (atmOverride = null) => {
    const rm = this.engine?.renderManager;
    if (!rm) return;
    const atm = atmOverride || this.atmosphere || {};
    rm.atmosphere = {
      sunDirection: atm.sunDirection || [0.45, -0.55, 0.72],
      sunColor: atm.sunColor || [1.0, 0.96, 0.88],
      sunIntensity: atm.sunIntensity ?? 0.45,
      skyAmbient: atm.skyAmbient || [0.68, 0.74, 0.86],
      groundAmbient: atm.groundAmbient || [0.36, 0.34, 0.42],
      rimLightStrength: atm.rimLightStrength ?? 0.24,
      rimLightColor: atm.rimLightColor || [0.85, 0.9, 1.0],
      fogHeightFalloff: atm.fogHeightFalloff ?? 0.0,
    };
    rm.ambientColor = rm.atmosphere.skyAmbient;
    const fog = atm.fog || {};
    const flatDensity = typeof atm.fogDensity === 'number' ? atm.fogDensity : 0;
    rm.fogEnabled = fog.enabled !== undefined ? Boolean(fog.enabled) : flatDensity > 0.001;
    rm.fogColor = fog.color || atm.fogColor || [0.08, 0.06, 0.14];
    rm.fogNear = fog.near ?? (flatDensity > 0 ? Math.max(8.0, 28.0 - flatDensity * 28.0) : 22.0);
    rm.fogFar = fog.far ?? (flatDensity > 0 ? Math.max(30.0, 105.0 - flatDensity * 95.0) : 85.0);
    rm.fogConfig = {
      enabled: rm.fogEnabled,
      color: rm.fogColor,
      near: rm.fogNear,
      far: rm.fogFar,
    };

    // Apply post-processing stack (zone override takes precedence over manifest defaults)
    const em = rm.effectManager;
    const pp = this.postProcessing || this.world?.spritz?.manifest?.postProcessing || null;
    if (em && typeof em.clearEffects === 'function' && typeof em.applyEffect === 'function') {
      em.clearEffects();
      if (pp && typeof pp === 'object') {
        if (pp.bloom?.enabled) {
          em.applyEffect('bloom', {
            uThreshold: pp.bloom.threshold ?? 0.78,
            uIntensity: pp.bloom.intensity ?? 0.55,
            uRadius: pp.bloom.radius ?? 1.8,
          });
        }
        if (pp.focalShift?.enabled) {
          em.applyEffect('focalShift', {
            uFocusY: pp.focalShift.focusY ?? 0.5,
            uFocusRange: pp.focalShift.focusRange ?? 0.22,
            uBlurAmount: pp.focalShift.blurAmount ?? 1.6,
            uBokehBoost: pp.focalShift.bokehBoost ?? 0.45,
            uTiltAngle: pp.focalShift.tiltAngle ?? 0.0,
          });
        }
        if (pp.colorGrade?.enabled) {
          em.applyEffect('colorGrade', {
            uTint: Array.isArray(pp.colorGrade.tint) ? pp.colorGrade.tint : [1.0, 1.0, 1.0],
            uExposure: pp.colorGrade.exposure ?? 1.0,
            uContrast: pp.colorGrade.contrast ?? 1.0,
            uSaturation: pp.colorGrade.saturation ?? 1.0,
            uFlash: pp.colorGrade.flash ?? 0.0,
          });
        }
        if (pp.vignette?.enabled) {
          em.applyEffect('vignette', {
            uIntensity: pp.vignette.intensity ?? 0.35,
            uSoftness: pp.vignette.softness ?? pp.vignette.radius ?? 0.65,
          });
        }
        if (pp.chromaticAberration?.enabled) {
          em.applyEffect('chromaticAberration', {
            uAmount: pp.chromaticAberration.amount ?? pp.chromaticAberration.intensity ?? 0.004,
          });
        }
        if (pp.filmGrain?.enabled) {
          em.applyEffect('filmGrain', {
            uIntensity: pp.filmGrain.intensity ?? 0.25,
          });
        }
        if (pp.crt?.enabled) {
          em.applyEffect('crt', {
            uCurvature: pp.crt.curvature ?? 0.12,
            uScanlines: pp.crt.scanlines ?? pp.crt.scanlineIntensity ?? 0.35,
            uVignette: pp.crt.vignette ?? 0.25,
          });
        }
      }
    }
  };

  /**
   * Triggers a declarative VFX hook (`vfxHooks[hookName]`) on a zone, sprite, object, or trigger volume.
   */
  triggerVfxHook = (entity, hookName, fallbackPos = null) => {
    const ref = entity?.vfxHooks?.[hookName];
    if (!ref || typeof ref !== 'string') return;
    const pm = this.engine?.renderManager?.particleManager;
    if (!pm) return;
    const rawPos = fallbackPos || entity?.pos || entity?.position;
    const position = Array.isArray(rawPos)
      ? rawPos
      : rawPos && typeof rawPos === 'object'
        ? [rawPos.x ?? 0, rawPos.y ?? 0, (rawPos.z ?? 0) + 0.5]
        : [this.bounds?.[0] ?? 0, this.bounds?.[1] ?? 0, 1];
    const preset = ref.replace(/^vfx\//, '').replace(/\.vfx\.json$/i, '');
    if (typeof pm.emitBurst === 'function') {
      pm.emitBurst({ preset, position, count: 24 });
    } else if (typeof pm.addEmitter === 'function') {
      pm.addEmitter(`zone:${this.id}:hook_${hookName}_${Date.now()}`, {
        preset,
        position,
        rate: 8,
        duration: 0.75,
      });
    }
  };

  /**
   * Spawns persistent map emitters, declarative ambient VFX hooks, and tileset tile-attached lights/emitters.
   */
  spawnZoneEmitters = () => {
    const rm = this.engine?.renderManager;
    const pm = rm?.particleManager;
    const lm = rm?.lightManager;
    if (pm?.removeByPrefix) pm.removeByPrefix(`zone:${this.id}:`);
    if (lm?.removeByPrefix) lm.removeByPrefix(`tile:${this.id}:`);

    if (pm?.addEmitter && Array.isArray(this.emitters)) {
      this.emitters.forEach((em, idx) => {
        if (!em || typeof em !== 'object') return;
        const id = em.id ? `zone:${this.id}:${em.id}` : `zone:${this.id}:em_${idx}`;
        pm.addEmitter(id, em);
      });
    }

    if (pm?.addEmitter) {
      if (this.vfxHooks?.ambient) {
        const cx = (this.bounds?.[0] || 0) + (this.size?.[0] || 10) / 2;
        const cy = (this.bounds?.[1] || 0) + (this.size?.[1] || 10) / 2;
        pm.addEmitter(`zone:${this.id}:ambient_hook`, {
          preset: String(this.vfxHooks.ambient)
            .replace(/^vfx\//, '')
            .replace(/\.vfx\.json$/i, ''),
          position: [cx, cy, 2],
          rate: 4,
          radius: 6,
        });
      }
      for (const entity of [...(this.spriteList || []), ...(this.objectList || [])]) {
        if (!entity?.vfxHooks?.ambient) continue;
        const p = entity.pos;
        const position = Array.isArray(p)
          ? p
          : p && typeof p === 'object'
            ? [p.x ?? 0, p.y ?? 0, (p.z ?? 0) + 0.5]
            : [0, 0, 1];
        pm.addEmitter(`zone:${this.id}:ent_${entity.id || 'ambient'}`, {
          preset: String(entity.vfxHooks.ambient)
            .replace(/^vfx\//, '')
            .replace(/\.vfx\.json$/i, ''),
          position,
          rate: 4,
          radius: 1.5,
        });
      }
    }
    if (this.vfxHooks?.onEnter) {
      this.triggerVfxHook(this, 'onEnter');
    }

    const tileLights = this.tileset?.tileLights;
    const tileEmitters = this.tileset?.tileEmitters;
    if ((!tileLights && !tileEmitters) || !this.cells || !this.size) return;

    const width = this.size[0];
    const height = this.size[1];
    const bx = this.bounds?.[0] || 0;
    const by = this.bounds?.[1] || 0;

    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        const cell = this.cells[j * width + i];
        if (!Array.isArray(cell)) continue;
        const zTop = getCellTopZ(this, i, j);
        const layers = Math.floor(cell.length / 3);
        for (let l = 0; l < layers; l++) {
          const variant = cell[3 * l + 1];
          const lightSpec = tileLights?.[variant];
          if (lightSpec && lm?.addLight) {
            const ox = lightSpec.offset?.[0] ?? 0.5;
            const oy = lightSpec.offset?.[1] ?? 0.5;
            const oz = lightSpec.offset?.[2] ?? 0.85;
            lm.addLight(
              `tile:${this.id}:${i}_${j}_${l}`,
              [bx + i + ox, by + j + oy, zTop + oz],
              lightSpec.color || [1.0, 0.78, 0.42],
              lightSpec.attenuation || [0.15, 0.28, 0.16],
              lightSpec.direction || [0, 0, -1],
              lightSpec.density ?? 0.35,
              lightSpec.scatteringCoefficients || [0.35, 0.28, 0.18],
              lightSpec.enabled ?? true,
              lightSpec.flicker || null
            );
          }
          const emitterSpec = tileEmitters?.[variant];
          if (emitterSpec && pm?.addEmitter) {
            const ox = emitterSpec.offset?.[0] ?? 0.5;
            const oy = emitterSpec.offset?.[1] ?? 0.5;
            const oz = emitterSpec.offset?.[2] ?? 0.55;
            pm.addEmitter(`zone:${this.id}:tile_${i}_${j}_${l}`, {
              ...emitterSpec,
              position: [bx + i + ox, by + j + oy, zTop + oz],
            });
          }
        }
      }
    }
  };

  /**
   * Attaches tileset listeners.
   */
  attachTilesetListeners = () => {
    this.tileset.runWhenDefinitionLoaded(this.onTilesetDefinitionLoaded);
    this.tileset.runWhenLoaded(this.afterTilesetAndActorsLoaded);
  };

  /**
   * Finalizes the zone loading.
   */
  finalize = async () => {
    for (const s of this.spriteList) s.runWhenLoaded(this.afterTilesetAndActorsLoaded);
    for (const o of this.objectList) o.runWhenLoaded(this.afterTilesetAndActorsLoaded);
    this.engine.networkManager.loadZone(this.id, this);
  };

  /**
   * Loads the zone remotely.
   */
  loadRemote = async () => {
    const res = await fetch(Resources.zoneRequestUrl(this.id));
    if (!res.ok) {
      throw new Error(`Failed to load zone "${this.id}": ${res.status}`);
    }
    const cellRes = await fetch(Resources.cellsRequestUrl(this.id));
    if (!cellRes.ok) {
      throw new Error(`Failed to load cells for zone "${this.id}": ${cellRes.status}`);
    }

    try {
      const data = await res.json();
      const cellData = await cellRes.json();
      await this.loadZoneFromZip(data, cellData, RemotePackage);
    } catch (e) {
      console.error('Error parsing zone ' + this.id, e);
    }
  };

  /**
   * Loads the zone.
   */
  load = async () => {
    try {
      // Dynamic map loading for game runtime (not used in editor).
      // Constructed via array join to avoid static analysis by bundlers.
      const pathParts = ['../../../../spritz', this.spritzName, 'maps', this.id, 'map.js'];
      const mapPath = pathParts.join('/');
      const mapModule = await import(/* @vite-ignore */ mapPath);
      const data = mapModule.default;
      Object.assign(this, data);

      // dynamic cells (such as randomly generated)
      if (typeof this.cells === 'function') this.cells = this.cells(this.bounds, this);
      // Background audio (prefer WebAudio AudioSystem)
      if (this.audioSrc) {
        if (this.engine?.audioSystem && typeof this.engine.audioSystem.playMusic === 'function') {
          this.engine.audioSystem
            .playMusic(this.audioSrc, { fadeIn: 0.5, loop: true })
            .catch(() => {});
        } else {
          this.audio = this.engine.resourceManager.audioLoader.load(this.audioSrc, true);
        }
      }

      // Load in tileset assets
      this.size = [this.bounds[2] - this.bounds[0], this.bounds[3] - this.bounds[1]];
      this.tileset = await this.tsLoader.load(this.tileset, this.spritzName);
      this.attachTilesetListeners();

      // dynamically add sprites (if appl.) - todo - possibly same thing for objects?
      if (typeof this.sprites === 'function') this.sprites = this.sprites(this.bounds, this);
      this.sprites = this.sprites || [];
      this.objects = this.objects || [];

      // populate
      await Promise.all([
        Promise.all(this.sprites.map(this.loadSprite)),
        Promise.all(this.objects.map(this.loadObject)),
      ]);

      // If zone specifies a skyboxShader, set it
      if (data.skyboxShader && this.engine.renderManager?.skyboxManager?.setSkyboxShader) {
        await this.engine.renderManager.skyboxManager.setSkyboxShader(data.skyboxShader);
      }

      await this.finalize();
      // If zone specifies a default mode name on the map data, attempt to load it from spritz package
      try {
        if (data.mode) await this.loadMode(data.mode);
      } catch (e) {
        console.warn('zone mode load failed', e);
      }

      try {
        this.engine.networkManager.joinZone(this.id);
      } catch (e) {
        console.warn('Network Error :: could not send zone command to server');
      }
    } catch (e) {
      console.error('Error parsing zone ' + this.id, e);
    }
  };

  /**
   * Preloads shared PixoScript modules (scripts/ and triggers/) into an interpreter for require().
   * @param {object} zip - The zip archive or adapter.
   * @param {PixoScriptInterpreter} interpreter - Interpreter instance to populate.
   */
  _preloadScriptsIntoInterpreter = async (zip, interpreter) => {
    if (!zip || !interpreter || typeof zip.file !== 'function') return;
    try {
      if (!zip._pxsModuleCache) {
        const scriptFiles = zip.file(/^(?:scripts|triggers)\/.*\.pxs$/) || [];
        const entries = [];
        for (const sf of scriptFiles) {
          if (!sf || typeof sf.async !== 'function') continue;
          const content = await sf.async('string');
          const fullPath = sf.name;
          const noExt = fullPath.replace(/\.pxs$/, '');
          const baseName = noExt.replace(/^(?:scripts|triggers)\//, '');
          entries.push({ fullPath, noExt, baseName, content });
        }
        zip._pxsModuleCache = entries;
      }
      for (const { fullPath, noExt, baseName, content } of zip._pxsModuleCache) {
        interpreter.registerScript(fullPath, content);
        interpreter.registerScript(noExt, content);
        interpreter.registerScript(baseName, content);
        if (fullPath.startsWith('scripts/')) {
          interpreter.registerScript(`scripts/${baseName}`, content);
        } else if (fullPath.startsWith('triggers/')) {
          interpreter.registerScript(`triggers/${baseName}`, content);
        }
      }
    } catch (e) {
      console.warn('Script module preloading failed', e);
    }
  };

  /**
   * Loads a trigger from a zip archive.
   * @param {string} trigger - The trigger name.
   * @param {object} zip - The zip archive.
   * @returns {function(): void} The trigger function.
   */
  loadTriggerFromZip = async (trigger, zip) => {
    // Try Lua / PixoScript (.pxs)
    try {
      const file =
        zip.file(`triggers/${trigger}.pxs`) ||
        zip.file(`scripts/${trigger}.pxs`) ||
        zip.file(`${trigger}.pxs`);
      if (file) {
        const luaScript = await file.async('string');
        return async (_this, subject) => {
          const interpreter = new PixoScriptInterpreter(_this.engine);
          interpreter.setScope({ _this, zone: this, subject });
          interpreter.initLibrary();
          await this._preloadScriptsIntoInterpreter(zip, interpreter);
          return interpreter.run(luaScript);
        };
      }
    } catch (e) {
      if (this.engine?.debug) console.warn('Lua trigger load failed', e);
    }

    // SANDBOX-BY-DEFAULT: No JS fallback. Only sandboxed interpreters (Lua, PixoScript)
    // are allowed. Host-realm JS execution via new Function is blocked.
    // If a .js trigger is present, it is rejected.
    const jsTriggerPath = `triggers/${trigger}.js`;
    const hasJsTrigger =
      typeof zip.has === 'function'
        ? await zip.has(jsTriggerPath)
        : Boolean(await zip.file(jsTriggerPath));
    if (hasJsTrigger) {
      throw new Error(
        `Blocked trigger '${trigger}': .js triggers are not allowed (sandbox-by-default). ` +
          `Use .lua or .pxs (sandboxed interpreters) instead.`
      );
    }

    return () => {};
  };

  /**
   * Loads a mode from a zip archive.
   * @param {string} modeName - The mode name.
   * @param {object} zip - The zip archive.
   */
  loadModeFromZip = async (modeName, zip) => {
    try {
      debug('Zone', 'Loading Game Mode From Zip');

      const getOptionalFile = async path => {
        if (typeof zip.has === 'function' && !(await zip.has(path))) return null;
        return zip.file(path);
      };
      const modeJsonFile = await getOptionalFile(`modes/${modeName}/mode.json`);
      if (modeJsonFile) {
        try {
          const modeJson = JSON.parse(await modeJsonFile.async('string'));
          if (modeJson?.mappings && this.engine?.inputManager?.setModeMappings) {
            this.engine.inputManager.setModeMappings(modeName, modeJson.mappings);
          }
        } catch (e) {
          console.warn('Failed to parse mode.json for', modeName, e);
        }
      }
      const setupFile = await getOptionalFile(`modes/${modeName}/setup.pxs`);
      const updateFile = await getOptionalFile(`modes/${modeName}/update.pxs`);
      const teardownFile = await getOptionalFile(`modes/${modeName}/teardown.pxs`);
      const world = this.world;

      const interpreter = new PixoScriptInterpreter(this.engine);
      interpreter.setScope({ zone: this, map: this, _this: this });
      interpreter.initLibrary();

      // Auto-register shared script and trigger modules for require()
      await this._preloadScriptsIntoInterpreter(zip, interpreter);

      const handlers = {};
      if (setupFile) {
        const script = await setupFile.async('string');
        // run the setup registration (it likely calls pixos.register_mode)
        debug('Zone', 'loadModeFromZip: running setup.pxs for mode', modeName);
        await interpreter.run(script);
      }
      // If update file exists, load it as a function and register as handler.
      // The update chunk is executed ONCE in the mode's interpreter; the
      // returned function is cached and invoked each frame. _G persists in
      // the interpreter's env across setup/update/teardown, so mode scripts
      // can keep state (e.g. _G.battle) between frames.
      if (updateFile) {
        const updateScript = await updateFile.async('string');
        let updateFn = null;
        try {
          const res = await interpreter.run(updateScript);
          if (typeof res === 'function') updateFn = res;
        } catch (e) {
          console.warn('mode update chunk failed for mode', modeName, e);
        }
        if (updateFn) {
          handlers.update = async (time, params) => {
            try {
              await updateFn(time, params);
            } catch (e) {
              console.warn('mode update exec failed', e);
            }
          };
        } else {
          // Chunk did not return a function: re-run it each frame in the
          // SAME interpreter so _G state still persists.
          handlers.update = async (time, params) => {
            try {
              await interpreter.run(updateScript);
            } catch (e) {
              console.warn('mode update exec failed', e);
            }
          };
        }
      }
      if (teardownFile) {
        const tdScript = await teardownFile.async('string');
        handlers.teardown = async params => {
          try {
            // Reuse the mode's interpreter so teardown sees the mode's _G.
            const res = await interpreter.run(tdScript);
            // if there is a returned callback, we can run it
            if (typeof res === 'function') res(params);
          } catch (e) {
            console.warn('mode teardown failed', e);
          }
        };
      }

      // If the setup script used pixos.register_mode, the ModeManager will
      // already have the registration. But ensure we add handlers if not.
      // Use engine.modeManager (not world.modeManager) because the engine's
      // game loop calls engine.modeManager.update() each frame.
      const mm = this.engine?.modeManager || world?.modeManager;
      if (mm) {
        // Always (re-)register: a zone reload must get fresh handlers with a
        // fresh _G. Reusing stale handlers would resurrect old mode state
        // (e.g. hub's _G.enteringBattle staying true after battle→hub).
        mm.register(modeName, { ...(mm.registered?.[modeName] || {}), ...handlers });
        // Activate the mode so its update handler runs each frame
        await mm.set(modeName, {});
      }
    } catch (e) {
      console.warn('loadModeFromZip failed', modeName, e);
    }
  };

  /**
   * Loads a mode.
   * @param {string} modeName - The mode name.
   */
  loadMode = async modeName => {
    try {
      const world = this.world;
      await this.loadModeFromZip(modeName, world.spritz.zip);
    } catch (e) {
      console.warn('loadMode failed', modeName, e);
    }
  };

  /**
   * Loads a zone from a zip archive.
   * @param {object} zoneJson - The zone JSON.
   * @param {object} cellJson - The cell JSON.
   * @param {object} zip - The zip archive.
   * @param {boolean} [skipCache=false] - Whether to skip cache.
   */
  loadZoneFromZip = async (zoneJson, cellJson, zip, skipCache = false, options = {}) => {
    try {
      ({ zoneJson, cellJson } = await resolveZoneExtensions(zoneJson, cellJson, zip));

      // Load heights.json if it exists
      let heightsJson = null;
      try {
        const heightsPath = 'maps/' + this.id + '/heights.json';
        const heightsExists =
          typeof zip.has === 'function' ? await zip.has(heightsPath) : zip.file(heightsPath);
        const heightsFile = heightsExists ? zip.file(heightsPath) : null;
        if (heightsFile) {
          const heightsStr = await heightsFile.async('string');
          heightsJson = JSON.parse(heightsStr);
          debug('Zone', `Loaded heights.json for ${this.id}:`, heightsJson?.length, 'rows');
          debug('Zone', `First row heights:`, heightsJson?.[0]);
          debug('Zone', `Heights data sample:`, JSON.stringify(heightsJson?.slice(0, 3)));
        } else {
          debug('Zone', `No heights.json found for ${this.id}, using default geometry heights`);
        }
      } catch (e) {
        console.warn(`[Zone] Failed to load heights.json for ${this.id}:`, e.message);
      }

      // Menus
      if (zoneJson.menu) {
        const menus = {};
        await Promise.all(
          Object.keys(zoneJson.menu).map(async id => {
            const menu = { ...zoneJson.menu[id], id };
            if (menu.onOpen)
              menu.onOpen = (await this.loadTriggerFromZip(menu.onOpen, zip)).bind(this, this);
            if (menu.trigger)
              menu.trigger = (await this.loadTriggerFromZip(menu.trigger, zip)).bind(this, this);
            menus[id] = menu;
          })
        );
        this.menus = menus;
        this.world.startMenu(this.menus);
      } else if (
        this.world &&
        !this.world.eventList?.some(e => e.type === 'menu' && !e.completed)
      ) {
        // Zones without an interactive start menu should begin unpaused so sprites & modes tick.
        this.world.isPaused = false;
      }

      // Tileset / map / cells
      const tileset = await this.tsLoader.loadFromZip(zip, zoneJson.tileset, this.spritzName);
      const cells = dynamicCells(cellJson, tileset.tiles);
      // Load attributes.json (Geo Panels, Geo Symbols, Spawn Zones) if it exists
      try {
        const attrPath = 'maps/' + this.id + '/attributes.json';
        const attrExists =
          typeof zip.has === 'function' ? await zip.has(attrPath) : zip.file(attrPath);
        const attrFile = attrExists ? zip.file(attrPath) : null;
        if (attrFile) {
          const attrStr = await attrFile.async('string');
          this.attributes = JSON.parse(attrStr);
        }
      } catch (e) {
        console.warn(`[Zone] Failed to load attributes.json for ${this.id}:`, e.message);
      }

      const map = await loadMap.call(this, zoneJson, cells, zip, heightsJson);
      Object.assign(this, map);

      // Cells generator: SANDBOX-BY-DEFAULT - string generators are not allowed.
      // Cells must be data (arrays), not code strings.
      if (typeof this.cells === 'string') {
        try {
          throw new Error(
            'Blocked cells generator: string code generators are not allowed (sandbox-by-default). ' +
              'Cells must be provided as data arrays, not code strings.'
          );
        } catch (e) {
          console.error('error loading cell function', e);
        }
      }

      // Skybox shader (if specified on map.json)
      const skyboxId = zoneJson.skyboxShader || zoneJson.skybox;
      if (skyboxId && this.engine?.renderManager?.skyboxManager?.setSkyboxShader) {
        try {
          await this.engine.renderManager.skyboxManager.setSkyboxShader(skyboxId);
          if (zoneJson.skyboxParams && this.engine.renderManager.skyboxManager.setSkyboxParams) {
            this.engine.renderManager.skyboxManager.setSkyboxParams(zoneJson.skyboxParams);
          }
        } catch (e) {
          console.warn('zone skyboxShader load failed', e);
        }
      }

      // Audio
      if (zoneJson.mode) {
        try {
          this.mode = zoneJson.mode;
        } catch (e) {
          console.error('audio load', e);
        }
      }

      // Audio (prefer WebAudio AudioSystem decoded from zip, fallback to AudioLoader)
      if (zoneJson.audioSrc) {
        try {
          if (
            this.engine?.audioSystem &&
            typeof this.engine.audioSystem.decodeFromArrayBuffer === 'function' &&
            zip?.file
          ) {
            const cleanAudio = zoneJson.audioSrc.replace(/^\/+/, '');
            const audioEntry =
              zip.file(zoneJson.audioSrc) ||
              zip.file(cleanAudio) ||
              zip.file(`audio/${cleanAudio}`);
            if (audioEntry) {
              const buf = await audioEntry.async('arraybuffer');
              await this.engine.audioSystem.decodeFromArrayBuffer(zoneJson.audioSrc, buf);
              await this.engine.audioSystem.playMusic(zoneJson.audioSrc, {
                fadeIn: 0.5,
                loop: true,
              });
            }
          } else {
            this.audio = await this.engine.resourceManager.audioLoader.loadFromZip(
              zip,
              zoneJson.audioSrc,
              true
            );
          }
        } catch (e) {
          console.error('audio load', e);
        }
      }

      // Lights
      try {
        this.lights = zoneJson.lights ?? [];
        const lm = this.engine.renderManager.lightManager;
        for (const l of this.lights)
          lm.addLight(
            l.id,
            l.pos,
            l.color,
            l.attenuation,
            l.direction,
            l.density,
            l.scatteringCoefficients,
            l.enabled,
            l.flicker || null
          );
      } catch (e) {
        console.error('lights', e);
      }

      // Tileset + size
      this.tileset = tileset;
      this.size = [this.bounds[2] - this.bounds[0], this.bounds[3] - this.bounds[1]];

      // Sprite generators: SANDBOX-BY-DEFAULT - string generators are not allowed.
      // Sprites must be data, not code strings.
      if (typeof this.sprites === 'string') {
        try {
          throw new Error(
            'Blocked sprites generator: string code generators are not allowed (sandbox-by-default). ' +
              'Sprites must be provided as data, not code strings.'
          );
        } catch (e) {
          console.error('sprite fn', e);
        }
      }
      this.sprites = this.sprites || [];
      this.objects = this.objects || [];

      await Promise.all([
        Promise.all(this.sprites.map(s => this.loadSpriteFromZip(s, zip, skipCache))),
        Promise.all(this.objects.map(o => this.loadObjectFromZip(o, zip))),
      ]);

      // Contact zones / trigger volumes declared on map.json
      const triggerSpecs = [
        ...(Array.isArray(zoneJson.triggerVolumes) ? zoneJson.triggerVolumes : []),
        ...(Array.isArray(zoneJson.contactZones) ? zoneJson.contactZones : []),
      ];
      if (triggerSpecs.length > 0 && this.engine?.physicsManager?.addTriggerVolume) {
        this.engine.physicsManager.removeTriggerVolumesByPrefix?.(`zone:${this.id}:`);
        for (let idx = 0; idx < triggerSpecs.length; idx++) {
          const tv = triggerSpecs[idx];
          if (!tv || typeof tv !== 'object') continue;
          const volId = `zone:${this.id}:${tv.id || `trigger_${idx}`}`;
          const enterName =
            typeof tv.trigger === 'string'
              ? tv.trigger
              : typeof tv.onEnter === 'string'
                ? tv.onEnter
                : null;
          const exitName = typeof tv.onExit === 'string' ? tv.onExit : null;
          const enterFn = enterName ? await this.loadTriggerFromZip(enterName, zip) : null;
          const exitFn = exitName ? await this.loadTriggerFromZip(exitName, zip) : null;
          const onlyAvatar = tv.onlyAvatar !== false;
          this.engine.physicsManager.addTriggerVolume({
            ...tv,
            id: volId,
            onEnter:
              enterFn || tv.vfxHooks?.onEnter
                ? body => {
                    const sprite = body?.sprite || body;
                    if (onlyAvatar && sprite?.id !== 'avatar') return;
                    if (tv.vfxHooks?.onEnter) this.triggerVfxHook(tv, 'onEnter', sprite?.pos);
                    if (enterFn) enterFn(this, sprite);
                  }
                : typeof tv.onEnter === 'function'
                  ? tv.onEnter
                  : null,
            onExit:
              exitFn || tv.vfxHooks?.onExit
                ? body => {
                    const sprite = body?.sprite || body;
                    if (onlyAvatar && sprite?.id !== 'avatar') return;
                    if (tv.vfxHooks?.onExit) this.triggerVfxHook(tv, 'onExit', sprite?.pos);
                    if (exitFn) exitFn(this, sprite);
                  }
                : typeof tv.onExit === 'function'
                  ? tv.onExit
                  : null,
          });
        }
      }

      this.attachTilesetListeners();

      // Initial mode is owned by World (manifest.modes / world.initialMode); a zone's
      // optional `mode` field acts as an explicit zone-level override unless deferred.
      if (!options?.deferMode) {
        const targetMode = this.mode || this.world?.initialMode || null;
        if (targetMode) {
          try {
            await this.loadMode(targetMode);
          } catch (e) {
            console.warn('zone mode load failed', e);
          }
        }
      }

      await this.finalize();
    } catch (e) {
      console.error('Error parsing json zone ' + this.id, e);
    }
  };

  /**
   * Release WebGL chunk VBOs, tile overlay texture, and child sprite/object GPU resources.
   */
  dispose = () => {
    const gl = this.engine?.gl;
    const rm = this.engine?.renderManager;
    rm?.particleManager?.removeByPrefix?.(`zone:${this.id}:`);
    rm?.lightManager?.removeByPrefix?.(`tile:${this.id}:`);
    this.engine?.physicsManager?.removeTriggerVolumesByPrefix?.(`zone:${this.id}:`);
    if (gl) {
      if (Array.isArray(this.chunks)) {
        for (const chunk of this.chunks) {
          if (chunk?.vPos) gl.deleteBuffer(chunk.vPos);
          if (chunk?.vTex) gl.deleteBuffer(chunk.vTex);
          if (chunk?.vNorm) gl.deleteBuffer(chunk.vNorm);
          if (chunk?.vAO) gl.deleteBuffer(chunk.vAO);
          if (chunk?.vEmissive) gl.deleteBuffer(chunk.vEmissive);
        }
      }
      if (Array.isArray(this.cellVertexPosBuf)) {
        for (const row of this.cellVertexPosBuf) {
          if (!Array.isArray(row)) continue;
          for (const buf of row) if (buf) gl.deleteBuffer(buf);
        }
      }
      if (Array.isArray(this.cellVertexTexBuf)) {
        for (const row of this.cellVertexTexBuf) {
          if (!Array.isArray(row)) continue;
          for (const buf of row) if (buf) gl.deleteBuffer(buf);
        }
      }
      this.tileOverlay?.dispose?.(gl);
    }
    this.chunks = [];
    this.cellVertexPosBuf = [];
    this.cellVertexTexBuf = [];
    if (Array.isArray(this.spriteList)) {
      for (const s of this.spriteList) s?.dispose?.();
    }
    if (Array.isArray(this.objectList)) {
      for (const o of this.objectList) o?.dispose?.();
    }
  };

  /**
   * Runs when the zone is deleted.
   */
  runWhenDeleted = () => {
    for (const l of this.lights) this.engine.renderManager.lightManager.removeLight(l.id);
    this.dispose();
  };

  /**
   * Called when tileset definition is loaded.
   */
  onTilesetDefinitionLoaded = () => {
    const width = this.size[0];
    const height = this.size[1];
    const rm = this.engine.renderManager;
    const gl = this.engine.gl;

    // Guard: Check if cells are properly loaded
    if (!this.cells || this.cells.length === 0) {
      console.error(
        '[Zone.onTilesetDefinitionLoaded] No cells data - tileset may be missing tiles definition'
      );
      return;
    }

    this.cellVertexPosBuf = Array.from({ length: height }, () => new Array(width));
    this.cellVertexTexBuf = Array.from({ length: height }, () => new Array(width));
    this.cellPickingId = Array.from({ length: height }, () => new Array(width));
    this.walkability = new Uint16Array(width * height);

    // Precompute
    let k = 0;
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++, k++) {
        const cell = this.cells[k];

        // Guard: Skip if cell is undefined (tile lookup failed)
        if (!cell || !Array.isArray(cell)) {
          console.warn(`[Zone] Cell [${j},${i}] is undefined - missing tile in tileset`);
          // Create empty buffers
          this.cellVertexPosBuf[j][i] = rm.createBuffer(new Float32Array([]), gl.STATIC_DRAW, 3);
          this.cellVertexTexBuf[j][i] = rm.createBuffer(new Float32Array([]), gl.STATIC_DRAW, 2);
          this.cellPickingId[j][i] = [
            (i & 0xff) / 255,
            (j & 0xff) / 255,
            (this.objId & 0x3f) / 255,
            1.0,
          ];
          this.walkability[k] = 0;
          continue;
        }

        const layers = Math.floor(cell.length / 3);

        let cellVertices = [];
        let cellTex = [];
        let walk = Direction.All;

        // Get height override for this cell if heights data exists
        const heightOverride =
          this.heights && this.heights[j] && typeof this.heights[j][i] === 'number'
            ? this.heights[j][i]
            : null;

        // Log first few cells only in debug mode
        if (this.engine?.debug && k < 5) {
          debug('Zone.finalize', `Cell [${j},${i}] heightOverride:`, heightOverride);
        }

        for (let l = 0; l < layers; l++) {
          const tileId = cell[3 * l];
          const tileVariant = cell[3 * l + 1];
          let z = cell[3 * l + 2];
          if (typeof z !== 'number') z = 0;
          const tilePos = [this.bounds[0] + i, this.bounds[1] + j, z];
          walk &= this.tileset.getWalkability(tileId);

          // Pass height override to getTileVertices
          cellVertices = cellVertices.concat(
            this.tileset.getTileVertices(tileId, tilePos, heightOverride)
          );
          cellTex = cellTex.concat(this.tileset.getTileTexCoords(tileId, tileVariant));
        }

        // override walkability if provided
        if (cell.length === 3 * layers + 1) walk = cell[3 * layers];
        this.walkability[k] = walk;

        // GPU buffers
        const vPos = rm.createBuffer(new Float32Array(cellVertices), gl.STATIC_DRAW, 3);
        const vTex = rm.createBuffer(new Float32Array(cellTex), gl.STATIC_DRAW, 2);
        this.cellVertexPosBuf[j][i] = vPos;
        this.cellVertexTexBuf[j][i] = vTex;

        // Picking ID packed as [col, row, zoneId&0x3f, 1.0] so bits 22..23 stay 00 ('tile')
        this.cellPickingId[j][i] = [
          (i & 0xff) / 255,
          (j & 0xff) / 255,
          (this.objId & 0x3f) / 255,
          1.0,
        ];
      }
    }

    // Build 16x16 chunked meshes with auto-skirt cliff extrusion for fast rendering
    this.chunks = buildZoneChunks(this);
    this.tileOverlay = new TileOverlayBuffer(width, height);
    this.geoSystem = new GeoGridSystem(this);
    if (this.attributes) {
      this.geoSystem.loadFromAttributes(this.attributes);
    } else if (this.geoGrid) {
      this.syncGeoOverlay();
    }
  };

  /**
   * Computes grid AoE tiles around (targetX, targetY) from (originX, originY).
   * @param {number} originX
   * @param {number} originY
   * @param {number} targetX
   * @param {number} targetY
   * @param {string|object} patternDef - 'single' | 'cross' | '3x3' | 'line' | 'diamond' | 'cone' | { shape, radius, length, mask }
   * @param {number} [maxHeightDiff=Infinity]
   * @returns {Array<{x:number, y:number, z:number}>}
   */
  getAoETiles = (
    originX,
    originY,
    targetX,
    targetY,
    patternDef = 'single',
    maxHeightDiff = Infinity
  ) => {
    const def = typeof patternDef === 'string' ? { shape: patternDef } : patternDef || {};
    const shape = def.shape || 'single';
    const radius = def.radius ?? 1;
    const length = def.length ?? 3;
    const tx = Math.floor(targetX);
    const ty = Math.floor(targetY);
    const ox = Math.floor(originX);
    const oy = Math.floor(originY);
    const baseZ = this.isInZone(tx + 0.5, ty + 0.5) ? this.getHeight(tx + 0.5, ty + 0.5) : 0;

    const candidates = [];
    if (shape === 'single') {
      candidates.push([tx, ty]);
    } else if (shape === 'cross') {
      candidates.push([tx, ty]);
      for (let r = 1; r <= radius; r++) {
        candidates.push([tx + r, ty], [tx - r, ty], [tx, ty + r], [tx, ty - r]);
      }
    } else if (shape === '3x3') {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          candidates.push([tx + dx, ty + dy]);
        }
      }
    } else if (shape === 'diamond') {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.abs(dx) + Math.abs(dy) <= radius) {
            candidates.push([tx + dx, ty + dy]);
          }
        }
      }
    } else if (shape === 'line') {
      const dx = Math.sign(tx - ox);
      const dy = Math.sign(ty - oy);
      const stepX = Math.abs(tx - ox) >= Math.abs(ty - oy) ? dx || 1 : 0;
      const stepY = stepX === 0 ? dy || 1 : 0;
      for (let i = 0; i < length; i++) {
        candidates.push([tx + stepX * i, ty + stepY * i]);
      }
    } else if (shape === 'cone') {
      const dx = Math.sign(tx - ox);
      const dy = Math.sign(ty - oy);
      const stepX = Math.abs(tx - ox) >= Math.abs(ty - oy) ? dx || 1 : 0;
      const stepY = stepX === 0 ? dy || 1 : 0;
      for (let d = 0; d < length; d++) {
        for (let w = -d; w <= d; w++) {
          candidates.push([
            tx + stepX * d + (stepX === 0 ? w : 0),
            ty + stepY * d + (stepY === 0 ? w : 0),
          ]);
        }
      }
    } else if (shape === 'custom_mask' && Array.isArray(def.mask)) {
      for (const [dx, dy] of def.mask) {
        candidates.push([tx + dx, ty + dy]);
      }
    } else {
      candidates.push([tx, ty]);
    }

    const result = [];
    const seen = new Set();
    for (const [cx, cy] of candidates) {
      const key = `${cx},${cy}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (!this.isInZone(cx + 0.5, cy + 0.5)) continue;
      const z = this.getHeight(cx + 0.5, cy + 0.5);
      if (Math.abs(z - baseZ) <= maxHeightDiff + 0.001) {
        result.push({ x: cx, y: cy, z });
      }
    }
    return result;
  };

  /**
   * Syncs zone.geoGrid (Uint8Array of color IDs) into Layer 0 of the tile overlay texture.
   */
  syncGeoOverlay = () => {
    if (!this.tileOverlay || !this.geoGrid) return;
    const width = this.size[0];
    const height = this.size[1];
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        this.tileOverlay.setCell(i, j, 0, this.geoGrid[j * width + i] || 0);
      }
    }
  };

  /**
   * Sets a tactical overlay layer (1=Move, 2=Attack/AoE, 3=Cursor) for a list of {x, y} or [x, y] tiles.
   * @param {number} layer - 0=Geo, 1=Move, 2=Attack, 3=Cursor
   * @param {Array<{x:number,y:number}|number[]>} tiles
   * @param {number} [value=255]
   */
  setTileOverlay = (layer, tiles, value = 255) => {
    if (!this.tileOverlay) return;
    this.tileOverlay.clearLayer(layer);
    if (!tiles) return;
    for (const t of tiles) {
      const x = t.x !== undefined ? t.x : t[0];
      const y = t.y !== undefined ? t.y : t[1];
      this.tileOverlay.setCell(x - this.bounds[0], y - this.bounds[1], layer, value);
    }
  };

  /**
   * Clears a tactical overlay layer.
   * @param {number} layer
   */
  clearTileOverlay = layer => {
    if (this.tileOverlay) this.tileOverlay.clearLayer(layer);
  };

  /**
   * Loads scripts.
   * @param {boolean} [refresh=false] - Whether to refresh.
   */
  loadScripts = (refresh = false) => {
    if (!refresh || !Array.isArray(this.scripts)) return;
    const zone = this;
    for (const x of this.scripts) {
      if (!x || typeof x.trigger !== 'function') continue;
      if (x.id === 'load-spritz' || !this.world?.isPaused) {
        try {
          x.trigger.call(zone);
        } catch (e) {
          console.error(`[Zone.loadScripts] Error calling trigger "${x.id}":`, e);
        }
      }
    }
  };

  /**
   * Loads an object.
   * @param {object} data - The object data.
   */
  loadObject = async data => {
    data.zone = this;
    if (!this.objectDict[data.id]) {
      const obj = await this.objectLoader.load(data, o => o.onLoad(o));
      if (!obj) return;
      this.objectDict[data.id] = obj;
      this.world.objectDict[data.id] = obj;
      this.objectList.push(obj);
      this.world.objectList.push(obj);
    }
  };

  /**
   * Loads an object from a zip archive.
   * @param {object} data - The object data.
   * @param {object} zip - The zip archive.
   */
  loadObjectFromZip = async (data, zip) => {
    debug('Zone', `Loading object ${data.id} from zip`);
    data.zone = this;
    if (!this.objectDict[data.id]) {
      const obj = await this.objectLoader.loadFromZip(zip, data, async o =>
        o.onLoadFromZip(o, zip)
      );
      if (!obj) return;
      debug('Zone', `Object ${data.id} loaded successfully, loaded=${obj.loaded}`);
      this.objectDict[data.id] = obj;
      this.world.objectDict[data.id] = obj;
      this.objectList.push(obj);
      this.world.objectList.push(obj);
    }
  };

  /**
   * Loads a sprite.
   * @param {object} data - The sprite data.
   */
  loadSprite = async data => {
    data.zone = this;
    if (!this.spriteDict[data.id]) {
      const spr = await this.spriteLoader.load(data.type, this.spritzName, s => s.onLoad(data));
      this.spriteDict[data.id] = spr;
      this.world.spriteDict[data.id] = spr;
      this.spriteList.push(spr);
      this.world.spriteList.push(spr);
    }
  };

  /**
   * Loads a sprite from a zip archive.
   * @param {object} data - The sprite data.
   * @param {object} zip - The zip archive.
   */
  loadSpriteFromZip = async (data, zip) => {
    data.zone = this;
    if (!this.spriteDict[data.id]) {
      const spr = await this.spriteLoader.loadFromZip(zip, data.type, this.spritzName, async s =>
        s.onLoadFromZip(data, zip)
      );
      this.spriteDict[data.id] = spr;
      this.world.spriteDict[data.id] = spr;
      this.spriteList.push(spr);
      this.world.spriteList.push(spr);
    }
  };

  /**
   * Adds a sprite.
   * @param {object} sprite - The sprite.
   */
  addSprite = sprite => {
    sprite.zone = this;
    this.spriteDict[sprite.id] = sprite;
    this.world.spriteDict[sprite.id] = sprite;
    this.spriteList.push(sprite);
    this.world.spriteList.push(sprite);
  };

  /**
   * Removes a sprite.
   * @param {string} id - The sprite ID.
   */
  removeSprite = id => {
    const keep = s => {
      if (s.id !== id) return true;
      s.removeAllActions();
      return false;
    };
    this.spriteList = this.spriteList.filter(keep);
    this.world.spriteList = this.world.spriteList.filter(keep);
    delete this.spriteDict[id];
    delete this.world.spriteDict[id];
  };

  /**
   * Removes all sprites.
   */
  removeAllSprites = () => {
    for (const s of this.spriteList) this.removeSprite(s.id);
  };

  /**
   * Gets a sprite by ID.
   * @param {string} id - The sprite ID.
   * @returns {object|null} The sprite.
   */
  getSpriteById = id => this.spriteDict[id];

  /**
   * Adds a portal.
   * @param {object[]} sprites - The sprites.
   * @param {number} x - The x position.
   * @param {number} y - The y position.
   * @returns {object[]} The sprites.
   */
  addPortal = (sprites, x, y) => {
    if (!this.portals?.length) return sprites;
    const h = this.getHeight(x, y);
    if (h !== 0) return sprites;

    const make = portal => {
      portal.pos = new Vector(x, y, h);
      sprites.push(portal);
    };
    if (this.portals.length > 0) {
      if ((x * y) % 3 === 0) make(this.portals.shift());
      else make(this.portals.pop());
    }
    return sprites;
  };

  /**
   * Returns all walkable elevation surfaces at tile (x, y), supporting
   * multi-level structures (ground, stairs, ladders, overpasses, and bridges).
   * @param {number} x
   * @param {number} y
   * @returns {Array<{ z: number, type: string, walkable: boolean, stairsDir?: string }>}
   */
  /**
   * Safely reads cell attribute object for local grid coordinates (localX, localY),
   * supporting both legacy 2D array `attributes[y][x]` and `{ geoPanels, geoSymbols, cells }`.
   */
  getCellAttribute = (localX, localY) => {
    if (!this.attributes) return null;
    if (Array.isArray(this.attributes)) {
      return this.attributes[localY]?.[localX] || null;
    }
    if (Array.isArray(this.attributes.cells)) {
      return this.attributes.cells[localY]?.[localX] || null;
    }
    return null;
  };

  _getObjectContactBounds = o => {
    const px = Array.isArray(o?.pos) ? (o.pos[0] ?? 0) : (o?.pos?.x ?? 0);
    const py = Array.isArray(o?.pos) ? (o.pos[1] ?? 0) : (o?.pos?.y ?? 0);
    const pz = Array.isArray(o?.pos) ? (o.pos[2] ?? 0) : (o?.pos?.z ?? 0);
    // Match ModelObject.draw() which centers models at (pos.x + drawOffset.x, pos.y + drawOffset.y)
    const ox = Array.isArray(o?.drawOffset)
      ? (o.drawOffset[0] ?? 0.5)
      : typeof o?.drawOffset?.x === 'number'
        ? o.drawOffset.x
        : 0.5;
    const oy = Array.isArray(o?.drawOffset)
      ? (o.drawOffset[1] ?? 0.5)
      : typeof o?.drawOffset?.y === 'number'
        ? o.drawOffset.y
        : 0.5;
    const cx = px + ox;
    const cy = py + oy;
    const sx = Array.isArray(o?.scale)
      ? (o.scale[0] ?? 1)
      : typeof o?.scale === 'number'
        ? o.scale
        : (o?.scale?.x ?? 1);
    const sy = Array.isArray(o?.scale)
      ? (o.scale[1] ?? 1)
      : typeof o?.scale === 'number'
        ? o.scale
        : (o?.scale?.y ?? 1);
    const sz = Array.isArray(o?.scale)
      ? (o.scale[2] ?? 1)
      : typeof o?.scale === 'number'
        ? o.scale
        : (o?.scale?.z ?? 1);
    const fp = o?.contactFootprint;
    // When contactFootprint is explicitly specified in tiles, scale by logical userScale (not raw model norm)
    const ux = Array.isArray(o?.userScale) ? (o.userScale[0] ?? 1) : sx;
    const uy = Array.isArray(o?.userScale) ? (o.userScale[1] ?? 1) : sy;
    const halfX = Array.isArray(fp)
      ? Math.max(0.25, ((fp[0] ?? 1) * ux) / 2)
      : Math.max(0.25, (sx * (o?.size?.x ?? 1)) / 2);
    const halfY = Array.isArray(fp)
      ? Math.max(0.25, ((fp[1] ?? 1) * uy) / 2)
      : Math.max(0.25, (sy * (o?.size?.y ?? 1)) / 2);
    const bz = Array.isArray(fp) && fp[2] != null ? fp[2] : (o?.size?.z ?? 1);
    const contactMode =
      o?.contactMode ||
      (o?.walkableSurface ? 'walkable_top' : o?.blocking === false ? 'none' : 'solid');
    const modelTopZ = pz + Math.max(0.1, sz * bz);
    const topZ = typeof o?.surfaceOffsetZ === 'number' ? modelTopZ + o.surfaceOffsetZ : modelTopZ;
    return {
      minX: cx - halfX,
      maxX: cx + halfX,
      minY: cy - halfY,
      maxY: cy + halfY,
      baseZ: pz,
      topZ,
      contactMode,
      underpassWalkable: o?.underpassWalkable !== false,
    };
  };

  getElevationLayers = (x, y) => {
    if (!this.isInZone(x, y)) return [];
    const gx = Math.floor(x);
    const gy = Math.floor(y);
    const localX = gx - this.bounds[0];
    const localY = gy - this.bounds[1];
    const groundZ = this._getGroundHeight(x, y);
    const attr = this.getCellAttribute(localX, localY);
    const type = attr?.elevationType || 'ground';
    const tileWalkable =
      this.walkability && this.size
        ? (this.walkability[localY * this.size[0] + localX] ?? 0) !== 0
        : true;
    const groundWalkable =
      tileWalkable &&
      attr?.walkable !== false &&
      (type === 'overpass' || type === 'bridge' ? attr?.underpassWalkable !== false : true);
    const layers = [
      {
        z: groundZ,
        type: type === 'overpass' || type === 'bridge' ? 'ground' : type,
        walkable: groundWalkable,
        ...(attr?.stairsDir ? { stairsDir: attr.stairsDir } : {}),
      },
    ];
    if ((type === 'overpass' || type === 'bridge') && typeof attr?.upperZ === 'number') {
      layers.push({
        z: attr.upperZ,
        type,
        walkable: true,
        ...(attr.invisible ? { invisible: true } : {}),
      });
    }
    if (type === 'ladder' && typeof attr?.upperZ === 'number' && attr.upperZ > groundZ) {
      layers.push({
        z: attr.upperZ,
        type: 'ladder',
        walkable: true,
      });
    }
    // 3D object walkable surface physics (bridges, platforms, decks)
    const objs = this.objectList?.length ? this.objectList : Object.values(this.objectDict || {});
    for (const o of objs) {
      if (!o) continue;
      const bounds = this._getObjectContactBounds(o);
      if (bounds.contactMode !== 'walkable_top') continue;
      if (x >= bounds.minX && x < bounds.maxX && y >= bounds.minY && y < bounds.maxY) {
        layers.push({
          z: bounds.topZ,
          type: 'object_surface',
          walkable: true,
          objectId: o.id,
        });
        if (!bounds.underpassWalkable && layers[0] && layers[0].z < bounds.topZ - 0.05) {
          layers[0].walkable = false;
        }
      }
    }
    return layers;
  };

  /**
   * Determines whether an actor at (fromX, fromY, fromZ) can move to (toX, toY),
   * accounting for stairs, ladders, overpasses, and maximum step height.
   * @param {number} fromX
   * @param {number} fromY
   * @param {number} fromZ
   * @param {number} toX
   * @param {number} toY
   * @param {number} [maxStepHeight=0.85]
   * @returns {{ allowed: boolean, targetZ: number, layerType: string }}
   */
  canTraverseElevation = (fromX, fromY, fromZ, toX, toY, maxStepHeight = 0.85) => {
    const fromLayers = this.getElevationLayers(fromX, fromY);
    const toLayers = this.getElevationLayers(toX, toY);
    if (toLayers.length === 0) return { allowed: false, targetZ: fromZ, layerType: 'none' };

    const onClimber = fromLayers.some(l => l.type === 'ladder' || l.type === 'stairs');
    let best = null;
    for (const layer of toLayers) {
      if (!layer.walkable) continue;
      const dz = Math.abs(layer.z - fromZ);
      const isLadder = layer.type === 'ladder' || onClimber;
      const isStairs = layer.type === 'stairs';
      const limit = isLadder ? Infinity : isStairs ? Math.max(maxStepHeight, 1.55) : maxStepHeight;
      if (dz <= limit && (!best || dz < Math.abs(best.z - fromZ))) {
        best = layer;
      }
    }
    if (!best) return { allowed: false, targetZ: fromZ, layerType: 'blocked' };
    return { allowed: true, targetZ: best.z, layerType: best.type };
  };

  /**
   * Gets the height at a position.
   * @param {number} x - The x position.
   * @param {number} y - The y position.
   * @param {number|null} [currentZ=null] - Optional actor Z for multi-level disambiguation.
   * @returns {number} The height.
   */
  getHeight = (x, y, currentZ = null) => {
    if (!this.isInZone(x, y)) {
      if (this.engine?.debug) console.error(`Height out of bounds [${x}, ${y}]`);
      return 0;
    }
    const groundZ = this._getGroundHeight(x, y);
    const gx = Math.floor(x);
    const gy = Math.floor(y);
    const localX = gx - this.bounds[0];
    const localY = gy - this.bounds[1];
    const attr = this.getCellAttribute(localX, localY);
    const type = attr?.elevationType || 'ground';

    // Smooth ramp/stair/ladder interpolation between groundZ and upperZ
    // World axes: +Y = North, -Y = South, +X = East, -X = West (matches editor preview & ZoneMeshBuilder)
    if ((type === 'stairs' || type === 'ladder') && typeof attr?.upperZ === 'number') {
      const dir = String(attr.stairsDir || 'N').toUpperCase();
      const fx = Math.max(0, Math.min(1, x - gx));
      const fy = Math.max(0, Math.min(1, y - gy));
      let t = 0.5;
      if (dir === 'N') t = fy;
      else if (dir === 'S') t = 1 - fy;
      else if (dir === 'E') t = fx;
      else if (dir === 'W') t = 1 - fx;
      return groundZ + (attr.upperZ - groundZ) * t;
    }

    // Multi-level overpass / bridge / invisible walkway or walkable_top 3D object
    const layers = this.getElevationLayers(x, y);
    const elevated = layers.filter(
      l =>
        l.walkable && (l.type === 'overpass' || l.type === 'bridge' || l.type === 'object_surface')
    );
    if (elevated.length > 0) {
      const groundLayer = layers[0];
      if (!groundLayer?.walkable) {
        // Ground below is water/blocked -> actor must be on the elevated walkway/bridge
        return elevated[elevated.length - 1].z;
      }
      if (typeof currentZ === 'number') {
        // Keep actors on an elevated deck when they are clearly above ground (e.g. stepping off
        // stairs or a raised ledge), while still letting ground-level actors walk underneath.
        let bestElevated = null;
        let bestElevatedDist = Infinity;
        for (const el of elevated) {
          const span = el.z - groundLayer.z;
          const threshold = span > 0 ? groundLayer.z + Math.min(0.65, span * 0.35) : el.z;
          if (currentZ >= threshold) {
            const d = Math.abs(el.z - currentZ);
            if (d < bestElevatedDist) {
              bestElevatedDist = d;
              bestElevated = el;
            }
          }
        }
        if (bestElevated) return bestElevated.z;
        return groundLayer.z;
      }
    }
    return groundZ;
  };

  /**
   * Ground-only tile polygon height lookup.
   */
  _getGroundHeight = (x, y) => {
    if (!this.isInZone(x, y)) {
      if (this.engine?.debug) console.error(`Height out of bounds [${x}, ${y}]`);
      return 0;
    }

    const i = Math.floor(x),
      j = Math.floor(y);
    const dp0 = x - i,
      dp1 = y - j;

    // Get height override from heights.json if it exists for this cell
    const heightOverride =
      this.heights &&
      this.heights[j - this.bounds[1]] &&
      typeof this.heights[j - this.bounds[1]][i - this.bounds[0]] === 'number'
        ? this.heights[j - this.bounds[1]][i - this.bounds[0]]
        : null;

    // index into cells
    const idx = (j - this.bounds[1]) * this.size[0] + (i - this.bounds[0]);
    const cell = Array.isArray(this.cells) ? this.cells[idx] : null;
    if (!Array.isArray(cell)) {
      return heightOverride ?? 0;
    }
    const n = Math.floor(cell.length / 3);

    for (let l = 0; l < n; l++) {
      const poly = this.tileset.getTileWalkPoly(cell[3 * l]);
      if (!poly) continue;
      const baseZ = typeof cell[3 * l + 2] === 'number' ? cell[3 * l + 2] : 0;
      // Consistent with ZoneMeshBuilder.getCellTopZ & Tileset.getTileVertices: heights.json overrides baseZ
      const effectiveBaseZ = heightOverride !== null ? heightOverride : baseZ;

      for (let p = 0; p < poly.length; p++) {
        const uv = computeTriangleBarycentricUV(poly[p], dp0, dp1);
        const w = uv[0] + uv[1];
        if (uv[0] >= 0 && uv[1] >= 0 && w <= 1) {
          const t = poly[p];
          const computed = effectiveBaseZ + (1 - w) * t[0][2] + uv[0] * t[1][2] + uv[1] * t[2][2];
          if (this.engine?.debug) {
            this.__getHeightLogCount = (this.__getHeightLogCount || 0) + 1;
            if (this.__getHeightLogCount < 4)
              debug(
                'Zone.getHeight',
                `sample (x=${x},y=${y}) -> i=${i}, j=${j}, effectiveBaseZ=${effectiveBaseZ}, uv=[${uv[0].toFixed(2)},${uv[1].toFixed(2)}], w=${w.toFixed(2)}, computed=${computed.toFixed(2)}`
              );
          }
          return computed;
        }
      }
    }

    // No polygon matches - fallback to first walkPoly triangle
    if (n > 0) {
      const poly = this.tileset.getTileWalkPoly(cell[0]);
      if (poly && poly.length > 0) {
        const baseZ = typeof cell[2] === 'number' ? cell[2] : 0;
        const effectiveBaseZ = heightOverride !== null ? heightOverride : baseZ;
        const t = poly[0];
        const avgZ = effectiveBaseZ + (t[0][2] + t[1][2] + t[2][2]) / 3;
        if (this.engine?.debug)
          debug(
            'Zone.getHeight',
            `walkPoly fallback for (${x},${y}), using avg of first tri = ${avgZ.toFixed(2)}`
          );
        return avgZ;
      }
    }

    // Final fallback: add heightOffset to cell base z
    const baseZ = typeof cell[2] === 'number' ? cell[2] : 0;
    const heightOffset = heightOverride !== null ? heightOverride : 0;
    return baseZ + heightOffset;
  };

  /**
   * Draws a row.
   * @param {number} row - The row.
   * @param {Set<string>} selectedSet - The selected set.
   * @param {number[]} highlight - The highlight.
   * @param {object} rm - The render manager.
   * @param {object} shaderProgram - The shader program.
   * @param {object} pickerProgram - The picker program.
   * @param {WebGLRenderingContext} gl - The WebGL context.
   */
  drawRow = (row, selectedSet, highlight, rm, shaderProgram, pickerProgram, gl) => {
    // Guard: Check if row data exists
    if (!this.cellVertexPosBuf || !this.cellVertexPosBuf[row]) {
      return; // Skip row if not initialized
    }

    // Attach tileset once per row (sprites may switch textures between rows)
    this.tileset.texture.attach();
    const vPosRow = this.cellVertexPosBuf[row];
    const vTexRow = this.cellVertexTexBuf[row];
    const width = this.size[0];

    // If we have cached picking IDs, use them without checks in the loop
    const pickingRow = this.cellPickingId[row];

    for (let cell = 0; cell < width; cell++) {
      const vPos = vPosRow[cell];
      const vTex = vTexRow[cell];

      // Guard: Skip cells with no vertices (empty or failed tile lookup)
      if (!vPos || !vTex || vPos.numItems === 0) {
        continue;
      }

      const posAttr =
        rm.isPickerPass && pickerProgram?.aVertexPosition >= 0
          ? pickerProgram.aVertexPosition
          : shaderProgram.aVertexPosition;
      const texAttr =
        rm.isPickerPass && pickerProgram?.aTextureCoord >= 0
          ? pickerProgram.aTextureCoord
          : shaderProgram.aTextureCoord;
      rm.bindBuffer(vPos, posAttr);
      rm.bindBuffer(vTex, texAttr);

      const id = pickingRow[cell];

      if (rm.isPickerPass) {
        pickerProgram.setMatrixUniforms({ id });
      } else {
        // Check if this cell is highlighted by script (highlight_tiles API)
        const isHighlighted = this._highlightedTileSet
          ? this._highlightedTileSet.has(`${row},${cell}`)
          : false;
        // Use script highlight color for highlighted cells, default otherwise
        const cellColor = isHighlighted && this._highlight ? this._highlight : highlight;
        shaderProgram.setMatrixUniforms({
          id,
          isSelected: selectedSet ? selectedSet.has(`${row},${cell}`) : false,
          sampler: 1.0,
          colorMultiplier: cellColor,
        });
      }
      gl.drawArrays(gl.TRIANGLES, 0, vPos.numItems);
      if (rm.debug) rm.debug.tilesDrawn++;
    }
  };

  /**
   * Draws a cell.
   * @param {number} row - The row.
   * @param {number} cell - The cell.
   */
  drawCell = (row, cell) => {
    const rm = this.engine.renderManager;
    const gl = this.engine.gl;
    const shader = rm.shaderProgram;
    const picker = rm.effectPrograms['picker'];
    const isPickerPass = rm.isPickerPass;

    const vPos = this.cellVertexPosBuf[row][cell];
    const vTex = this.cellVertexTexBuf[row][cell];
    const posAttr =
      isPickerPass && picker?.aVertexPosition >= 0
        ? picker.aVertexPosition
        : shader.aVertexPosition;
    const texAttr =
      isPickerPass && picker?.aTextureCoord >= 0 ? picker.aTextureCoord : shader.aTextureCoord;
    rm.bindBuffer(vPos, posAttr);
    rm.bindBuffer(vTex, texAttr);

    const id = this.cellPickingId[row][cell];

    if (isPickerPass) {
      // During picker pass, only set picker shader uniforms
      picker.setMatrixUniforms({ id });
    } else {
      // During normal render, set main shader uniforms
      shader.setMatrixUniforms({
        id,
        isSelected: !!this._selectedSet?.has(`${row},${cell}`),
        sampler: 1.0,
        colorMultiplier: this._highlight || [1, 1, 0, 1],
      });
    }
    gl.drawArrays(gl.TRIANGLES, 0, vPos.numItems);
  };

  /**
   * Draws the zone.
   */
  draw = () => {
    if (!this.loaded) return;

    const rm = this.engine.renderManager;
    const gl = this.engine.gl;
    const shaderProgram = rm.shaderProgram;
    const pickerProgram = rm.effectPrograms['picker'];

    // Build selected set once per frame
    const sel = this.selectedTiles;
    this.selectedSet = sel && sel.length ? new Set(sel.map(t => `${t[0]},${t[1]}`)) : null;
    // Build highlight set from script API (highlight_tiles)
    // Script sets zone._highlightedTiles as array of {x, y} or [x, y]
    // and zone._highlight as [r, g, b, a] color
    const hlTiles = this._highlightedTiles;
    this._highlightedTileSet = null;
    if (hlTiles && hlTiles.length) {
      this._highlightedTileSet = new Set(
        hlTiles.map(t => {
          const x = t.x !== undefined ? t.x : t[0];
          const y = t.y !== undefined ? t.y : t[1];
          // Note: drawRow uses (row, cell) where row=y, cell=x
          return `${y},${x}`;
        })
      );
    }
    // Only use the flashing default highlight if script hasn't set one
    if (!this._highlightedTileSet) {
      this.highlight = this.engine.frameCount & 0x8 ? [1, 0, 0, 1] : [1, 1, 0, 1];
    }

    ensureSortedByY(this.spriteList);
    ensureSortedByY(this.objectList);

    rm.mvPushMatrix();
    // Do not reinitialize the camera when FreeCam or TacticalCameraRig is active
    if (!this.engine._freecamActive && !rm.camera._rigManaged) rm.camera.setCamera();

    // Fast chunked rendering for normal passes; per-cell rendering for 1x1 picker pass
    if (!rm.isPickerPass && this.chunks && this.chunks.length > 0) {
      this.tileset.texture.attach();

      // Bind multi-layer tactical tile overlay texture on TEXTURE1
      if (this.tileOverlay && shaderProgram.uUseTileOverlay) {
        const ovTex = this.tileOverlay.syncToGL(gl);
        if (ovTex) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, ovTex);
          if (shaderProgram.uTileOverlayMap) gl.uniform1i(shaderProgram.uTileOverlayMap, 1);
          gl.uniform1f(shaderProgram.uUseTileOverlay, 1.0);
          if (shaderProgram.uZoneSize)
            gl.uniform2f(shaderProgram.uZoneSize, this.size[0], this.size[1]);
          if (shaderProgram.uZoneBounds)
            gl.uniform2f(shaderProgram.uZoneBounds, this.bounds[0], this.bounds[1]);
          gl.activeTexture(gl.TEXTURE0);
        }
      }

      const timeSec =
        typeof performance !== 'undefined'
          ? performance.now() * 0.001
          : (this.engine.time || 0) * 0.001;
      updateAnimatedChunks(this.chunks, this.tileset, timeSec, gl);

      for (const chunk of this.chunks) {
        rm.bindBuffer(chunk.vPos, shaderProgram.aVertexPosition);
        rm.bindBuffer(chunk.vTex, shaderProgram.aTextureCoord);
        if (
          chunk.vNorm &&
          shaderProgram.aVertexNormal !== -1 &&
          shaderProgram.aVertexNormal !== undefined
        ) {
          rm.bindBuffer(chunk.vNorm, shaderProgram.aVertexNormal);
        }
        if (chunk.vAO && shaderProgram.aVertexAO !== -1 && shaderProgram.aVertexAO !== undefined) {
          rm.bindBuffer(chunk.vAO, shaderProgram.aVertexAO);
        }
        if (
          chunk.vEmissive &&
          shaderProgram.aVertexEmissive !== -1 &&
          shaderProgram.aVertexEmissive !== undefined
        ) {
          rm.bindBuffer(chunk.vEmissive, shaderProgram.aVertexEmissive);
        }
        shaderProgram.setMatrixUniforms({
          id: [0, 0, 0, 1],
          isSelected: false,
          sampler: 1.0,
          colorMultiplier: [1, 1, 1, 1],
        });
        // Re-assert tile overlay uniform after setMatrixUniforms resets defaults
        if (this.tileOverlay && shaderProgram.uUseTileOverlay) {
          gl.uniform1f(shaderProgram.uUseTileOverlay, 1.0);
        }
        gl.drawArrays(gl.TRIANGLES, 0, chunk.numItems);
        if (rm.debug) rm.debug.tilesDrawn += chunk.numItems / 6;
      }

      // Restore clean default vertex attributes so sprites & models never read stale chunk arrays
      if (shaderProgram.aVertexNormal !== -1 && shaderProgram.aVertexNormal !== undefined) {
        gl.disableVertexAttribArray(shaderProgram.aVertexNormal);
        gl.vertexAttrib3f(shaderProgram.aVertexNormal, 0, 0, 1);
      }
      if (shaderProgram.aVertexAO !== -1 && shaderProgram.aVertexAO !== undefined) {
        gl.disableVertexAttribArray(shaderProgram.aVertexAO);
        gl.vertexAttrib1f(shaderProgram.aVertexAO, 1.0);
      }
      if (shaderProgram.aVertexEmissive !== -1 && shaderProgram.aVertexEmissive !== undefined) {
        gl.disableVertexAttribArray(shaderProgram.aVertexEmissive);
        gl.vertexAttrib1f(shaderProgram.aVertexEmissive, 0.0);
      }

      if (shaderProgram.uUseTileOverlay) {
        gl.uniform1f(shaderProgram.uUseTileOverlay, 0.0);
      }

      // Draw objects and sprites (hardware gl.LEQUAL depth testing handles 360° occlusion)
      for (let i = 0; i < this.objectList.length; i++) {
        this.objectList[i].draw();
      }
      for (let i = 0; i < this.spriteList.length; i++) {
        this.spriteList[i].draw(this.engine);
      }

      rm.mvPopMatrix();
      return;
    }

    let si = 0; // sprite index
    let oi = 0; // object index

    // Need to update to handle the different directions (there are some issues with clipping on other angles)
    const drawForward =
      this.engine.renderManager.camera.cameraDir === 'N' ||
      this.engine.renderManager.camera.cameraDir === 'NE' ||
      this.engine.renderManager.camera.cameraDir === 'NW' ||
      this.engine.renderManager.camera.cameraDir === 'E';

    if (drawForward) {
      for (let j = 0; j < this.size[1]; j++) {
        this.drawRow(j, this.selectedSet, this.highlight, rm, shaderProgram, pickerProgram, gl);
        while (oi < this.objectList.length && this.objectList[oi].pos.y - this.bounds[1] <= j)
          this.objectList[oi++].draw();
        while (si < this.spriteList.length && this.spriteList[si].pos.y - this.bounds[1] <= j)
          this.spriteList[si++].draw(this.engine);
      }
    } else {
      for (let j = this.size[1] - 1; j >= 0; j--) {
        this.drawRow(j, this.selectedSet, this.highlight, rm, shaderProgram, pickerProgram, gl);
        while (oi < this.objectList.length && this.bounds[1] - this.objectList[oi].pos.y <= j)
          this.objectList[oi++].draw();
        while (si < this.spriteList.length && this.bounds[1] - this.spriteList[si].pos.y <= j)
          this.spriteList[si++].draw(this.engine);
      }
    }

    while (oi < this.objectList.length) this.objectList[oi++].draw();
    while (si < this.spriteList.length) this.spriteList[si++].draw(this.engine);

    rm.mvPopMatrix();
  };

  /**
   * Ticks the zone.
   * @param {number} time - The time.
   * @param {boolean} isPaused - Whether paused.
   */
  tick = (time, isPaused) => {
    if (!this.loaded || isPaused) return;
    this.checkInput(time);
    for (const s of this.spriteList) s.tickOuter(time);
    for (const o of this.objectList) o.tickOuter(time);
  };

  /**
   * Polls gamepad and active-mode input hooks with configurable throttle.
   * @param {number} time - The current frame timestamp.
   */
  checkInput = async time => {
    const throttleMs = this.inputThrottleMs ?? 16;
    if (time <= this.lastKey + throttleMs) return;
    const gp = this.engine.inputManager?.gamepad;
    if (gp && gp._lastPollTime !== time) {
      gp._lastPollTime = time;
      gp.checkInput?.();
    }
    this.engine.inputManager?.handleInput?.(time);
    this.lastKey = time;
  };

  /**
   * Checks if a position is in the zone.
   * @param {number} x - The x position.
   * @param {number} y - The y position.
   * @returns {boolean} Whether in zone.
   */
  isInZone = (x, y) =>
    x >= this.bounds[0] && y >= this.bounds[1] && x < this.bounds[2] && y < this.bounds[3];

  /**
   * Handles selection.
   * @param {number} row - The row.
   * @param {number} cell - The cell.
   */
  onSelect = async (row, cell) => {
    // allow active mode to intercept selection
    try {
      if (this.world?.modeManager && this.world.modeManager.handleSelect) {
        debug('Zone', 'Running Custom Select Handler');
        const handled = await this.world.modeManager.handleSelect(this, row, cell, 'tile');
        if (handled) return; // mode consumed selection
      }
    } catch (e) {
      console.warn('mode selection handler error', e);
    }
    // toggle select
    let removed = false;
    this.selectedTiles = this.selectedTiles.filter(t => {
      const keep = !(t[0] === row && t[1] === cell);
      if (!keep) removed = true;
      return keep;
    });
    if (removed) return;

    this.selectedTiles.push([row, cell]);
    if (!this.selectTrigger) return;

    // Lua trigger from spritz zip
    try {
      const file = this.engine.spritz.zip.file(`triggers/${this.selectTrigger}.pxs`);
      if (!file) throw new Error('No Lua Script Found');
      const luaScript = await file.async('string');
      const interpreter = new PixoScriptInterpreter(this.engine);
      interpreter.setScope({
        _this: this,
        zone: this,
        subject: new interpreter.pixoscript.Table([row, cell]),
      });
      interpreter.initLibrary();
      return await interpreter.run(luaScript);
    } catch (e) {
      if (this.engine?.debug) console.warn('select trigger missing', e);
    }
  };

  /**
   * Checks if walkable.
   * @param {number} x - The x position.
   * @param {number} y - The y position.
   * @param {number} direction - The direction.
   * @param {string|null} [ignoreSpriteId=null] - Optional sprite ID to ignore (e.g. moving avatar).
   * @returns {boolean|null} Whether walkable.
   */
  isWalkable = (x, y, direction = Direction.All, ignoreSpriteId = null) => {
    if (!this.isInZone(x, y)) return null;

    const gx = Math.floor(x);
    const gy = Math.floor(y);

    // sprites (values, not keys)
    for (const sId in this.spriteDict) {
      const s = this.spriteDict[sId];
      if (ignoreSpriteId && (sId === ignoreSpriteId || s.id === ignoreSpriteId)) continue;
      if (Math.floor(s.pos.x) !== gx || Math.floor(s.pos.y) !== gy) continue;
      if (!s.walkable && !s.blocking && s.override) return true; // bypass/override
      if (!s.walkable && s.blocking) return false; // blocking
    }

    // objects (AABB + walkable surface contact physics)
    for (const oId in this.objectDict) {
      const o = this.objectDict[oId];
      const bounds = this._getObjectContactBounds(o);
      const xHit = x >= bounds.minX && x < bounds.maxX;
      const yHit = y >= bounds.minY && y < bounds.maxY;

      if (bounds.contactMode === 'none') continue;
      if (bounds.contactMode === 'walkable_top' && xHit && yHit) {
        // Walkable 3D surface (e.g. bridge over water) makes the footprint traversable
        return true;
      }

      if (!o.walkable && xHit && yHit && !o.blocking && o.override) return true;
      if (!o.walkable && ((o.pos?.x === x && o.pos?.y === y) || (xHit && yHit)) && o.blocking)
        return false;
    }

    // Elevated overpass / bridge / stairs / ladder (including invisible walkways over water)
    const localX = gx - this.bounds[0];
    const localY = gy - this.bounds[1];
    const cellAttr = this.getCellAttribute(localX, localY);
    if (
      cellAttr &&
      (cellAttr.elevationType === 'overpass' ||
        cellAttr.elevationType === 'bridge' ||
        cellAttr.elevationType === 'stairs' ||
        cellAttr.elevationType === 'ladder') &&
      typeof cellAttr.upperZ === 'number'
    ) {
      return true;
    }
    if (cellAttr && cellAttr.walkable === false) {
      return false;
    }

    // tile walkability
    return (this.walkability[localY * this.size[0] + localX] & direction) !== 0;
  };

  /**
   * Script-friendly walkability check (ignores the moving avatar by default).
   * @param {number} x
   * @param {number} y
   * @param {number|string} [directionOrIgnore=Direction.All]
   * @param {string|null} [ignoreSpriteId='avatar']
   * @returns {boolean}
   */
  canWalk = (x, y, directionOrIgnore = Direction.All, ignoreSpriteId = 'avatar') => {
    const dir = typeof directionOrIgnore === 'number' ? directionOrIgnore : Direction.All;
    const ignoreId = typeof directionOrIgnore === 'string' ? directionOrIgnore : ignoreSpriteId;
    return Boolean(this.isWalkable(x, y, dir, ignoreId));
  };

  /**
   * Checks if within range.
   * @param {number} x - The value.
   * @param {number} a - The min.
   * @param {number} b - The max.
   * @param {boolean} [include=false] - Whether inclusive.
   * @returns {boolean} Whether within.
   */
  within = (x, a, b, include = false) => (include ? x >= a && x <= b : x > a && x < b);

  /**
   * Triggers a script.
   * @param {string} id - The script ID.
   */
  triggerScript = id => {
    for (const x of this.scripts) if (x.id === id) this.runWhenLoaded(x.trigger.bind(this));
  };

  /**
   * Moves a sprite.
   * @param {string} id - The sprite ID.
   * @param {number[]} location - The location.
   * @param {boolean} [running=false] - Whether running.
   * @returns {Promise} The promise.
   */
  moveSprite = async (id, location, running = false) => {
    const sprite = this.getSpriteById(id);
    return new Promise((resolve, reject) => {
      sprite
        .addAction(
          new ActionLoader(
            this.engine,
            'patrol',
            [sprite.pos.toArray(), location, running ? 200 : 600, this],
            sprite,
            resolve
          )
        )
        .catch(reject);
    });
  };

  /**
   * Shows sprite dialogue.
   * @param {string} id - The sprite ID.
   * @param {string} dialogue - The dialogue.
   * @param {object} [options={ autoclose: true }] - The options.
   * @returns {Promise} The promise.
   */
  spriteDialogue = async (id, dialogue, options = { autoclose: true }) => {
    const sprite = this.getSpriteById(id);
    return new Promise((resolve, reject) => {
      sprite
        .addAction(
          new ActionLoader(this.engine, 'dialogue', [dialogue, false, options], sprite, resolve)
        )
        .catch(reject);
    });
  };

  /**
   * Runs actions.
   * @param {object[]} actions - The actions.
   * @returns {Promise} The promise.
   */
  runActions = async actions => {
    const scope = this;
    let p = Promise.resolve();
    for (const action of actions) {
      p = p.then(async () => {
        if (!action) return;
        try {
          action.scope = action.scope || scope;
          if (action.sprite) {
            const sprite = action.scope.getSpriteById(action.sprite);
            if (sprite && action.action) {
              const args = [...action.args];
              const options = args.pop();
              await sprite.addAction(
                new ActionLoader(
                  scope.engine,
                  action.action,
                  [...args, { ...options }],
                  sprite,
                  () => {}
                )
              );
            }
          }
          if (action.trigger) {
            const avatar = action.scope.getSpriteById('avatar');
            if (avatar)
              await avatar.addAction(
                new ActionLoader(
                  scope.engine,
                  'script',
                  [action.trigger, action.scope, () => {}],
                  avatar
                )
              );
          }
        } catch (e) {
          console.warn('runActions error', e?.message || e);
        }
      });
    }
    return p.catch(err => {
      if (this.engine?.debug) console.warn('runActions chain', err);
    });
  };

  /**
   * Plays a cutscene.
   * @param {string} id - The cutscene ID.
   * @param {object} [spritz=null] - The spritz.
   * @returns {Promise} The promise.
   */
  playCutScene = async (id, spritz = null) => {
    const seq = spritz || this.spritz;
    for (const x of seq) {
      try {
        x.currentStep = x.currentStep || 0;
        if (x.currentStep > seq.length) continue;
        if (x.id === id) await this.runActions(x.actions);
      } catch (e) {
        console.error(e);
      }
    }
  };

  playCutscene = this.playCutScene;
}
