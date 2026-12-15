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
import {
  EventLoader,
  SpriteLoader,
  TilesetLoader,
  ObjectLoader,
} from '@Engine/utils/loaders/index.js';
import { loadMap, dynamicCells } from '@Engine/dynamic/map.js';
import Loadable from '@Engine/core/queue/loadable.js';
import { debug } from '@Engine/utils/debug-logger.js';
import PixoScriptInterpreter from '@Engine/scripting/PixoScriptInterpreter.js';
import RemotePackage from '@Engine/utils/RemotePackage.js';
import { buildZoneChunks, TileOverlayBuffer } from './ZoneMeshBuilder.js';
import GeoGridSystem from './GeoGridSystem.js';
import {
  isInZone,
  getCellAttribute,
  getObjectContactBounds,
  getGroundHeight,
  getElevationLayers,
  canTraverseElevation,
  getHeight,
  isWalkable,
  getAoETiles,
} from './zone/ZoneData.js';
import {
  applyAtmosphere,
  triggerVfxHook,
  spawnZoneEmitters,
  drawRow,
  drawCell,
  drawZone,
} from './zone/ZoneRenderer.js';
import {
  loadObject,
  loadObjectFromZip,
  loadSprite,
  loadSpriteFromZip,
  addSprite,
  removeSprite,
  removeObject,
  removeAllSprites,
  removeAllObjects,
  addPortal,
  onSelectTile,
  moveSprite,
  spriteDialogue,
  runZoneActions,
} from './zone/ZoneEntityManager.js';
import { activateZone, deactivateZone } from './zone/ZoneLifecycle.js';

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
  applyAtmosphere = (atmOverride = null) => applyAtmosphere(this, atmOverride);

  triggerVfxHook = (entity, hookName, fallbackPos = null) =>
    triggerVfxHook(this, entity, hookName, fallbackPos);

  spawnZoneEmitters = () => spawnZoneEmitters(this);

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

      // Audio (support canonical `audioSrc` as well as `music` & `ambientSound` from map.schema.json)
      const bgmSrc = zoneJson.audioSrc || zoneJson.music || null;
      if (bgmSrc) {
        try {
          if (
            this.engine?.audioSystem &&
            typeof this.engine.audioSystem.decodeFromArrayBuffer === 'function' &&
            zip?.file
          ) {
            const cleanAudio = bgmSrc.replace(/^\/+/, '');
            const audioEntry =
              zip.file(bgmSrc) || zip.file(cleanAudio) || zip.file(`audio/${cleanAudio}`);
            if (audioEntry) {
              const buf = await audioEntry.async('arraybuffer');
              await this.engine.audioSystem.decodeFromArrayBuffer(bgmSrc, buf);
              await this.engine.audioSystem.playMusic(bgmSrc, {
                fadeIn: 0.5,
                loop: true,
              });
            }
          } else {
            this.audio = await this.engine.resourceManager.audioLoader.loadFromZip(
              zip,
              bgmSrc,
              true
            );
          }
        } catch (e) {
          console.error('audio load', e);
        }
      }

      if (zoneJson.ambientSound && this.engine?.audioSystem?.play) {
        try {
          const ambSrc = zoneJson.ambientSound;
          const cleanAmb = ambSrc.replace(/^\/+/, '');
          const ambEntry =
            zip?.file?.(ambSrc) || zip?.file?.(cleanAmb) || zip?.file?.(`audio/${cleanAmb}`);
          if (ambEntry && typeof this.engine.audioSystem.decodeFromArrayBuffer === 'function') {
            const buf = await ambEntry.async('arraybuffer');
            await this.engine.audioSystem.decodeFromArrayBuffer(ambSrc, buf);
          }
          this._ambientSourceId = await this.engine.audioSystem.play(ambSrc, {
            channel: 'ambient',
            loop: true,
            volume: 0.6,
          });
        } catch (e) {
          console.warn('ambient audio load failed', e);
        }
      }

      // Optional map-level onLoad script trigger(s) declared in map.schema.json
      if (zoneJson.onLoad) {
        const onLoadList = Array.isArray(zoneJson.onLoad) ? zoneJson.onLoad : [zoneJson.onLoad];
        for (const trigName of onLoadList) {
          if (typeof trigName !== 'string' || !trigName.trim()) continue;
          const fn = await this.loadTriggerFromZip(trigName.trim(), zip);
          this.onLoadActions.add(() => fn(this, this));
        }
      }

      // Lights
      try {
        this.lights = zoneJson.lights ?? [];
        const lm = this.engine.renderManager.lightManager;
        for (const l of this.lights) {
          const rawColor = Array.isArray(l.color) ? l.color : [1, 1, 1];
          const color = rawColor.some(v => v > 1) ? rawColor.map(v => v / 255) : rawColor;
          let attenuation = l.attenuation;
          if (!attenuation && typeof l.radius === 'number' && l.radius > 0) {
            const r = Math.max(0.5, l.radius);
            attenuation = [1.0, 2.0 / r, 1.0 / (r * r)];
          }
          const density = l.density ?? l.intensity;
          lm.addLight(
            l.id,
            l.pos,
            color,
            attenuation,
            l.direction,
            density,
            l.scatteringCoefficients,
            l.enabled,
            l.flicker || null
          );
        }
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

  deactivate = () => deactivateZone(this);

  activate = () => activateZone(this);

  /**
   * Release WebGL chunk VBOs, tile overlay texture, and child sprite/object GPU resources.
   */
  dispose = () => {
    const gl = this.engine?.gl;
    const rm = this.engine?.renderManager;
    if (this._ambientSourceId && this.engine?.audioSystem?.stop) {
      this.engine.audioSystem.stop(this._ambientSourceId);
      this._ambientSourceId = null;
    }
    rm?.particleManager?.removeByPrefix?.(`zone:${this.id}:`);
    rm?.lightManager?.removeByPrefix?.(`tile:${this.id}:`);
    if (Array.isArray(this.lights) && rm?.lightManager?.removeLight) {
      for (const l of this.lights) {
        if (l?.id !== undefined) rm.lightManager.removeLight(l.id);
      }
    }
    this.loaded = false;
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
  ) => getAoETiles(this, originX, originY, targetX, targetY, patternDef, maxHeightDiff);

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
  loadObject = data => loadObject(this, data);

  loadObjectFromZip = (data, zip) => loadObjectFromZip(this, data, zip);

  loadSprite = data => loadSprite(this, data);

  loadSpriteFromZip = (data, zip, skipCache = false) =>
    loadSpriteFromZip(this, data, zip, skipCache);

  addSprite = sprite => addSprite(this, sprite);

  removeSprite = id => removeSprite(this, id);

  removeObject = id => removeObject(this, id);

  removeAllSprites = () => removeAllSprites(this);

  removeAllObjects = () => removeAllObjects(this);

  getSpriteById = id => this.spriteDict[id];

  getObjectById = id => this.objectDict[id];

  addPortal = (sprites, x, y) => addPortal(this, sprites, x, y);

  getCellAttribute = (localX, localY) => getCellAttribute(this, localX, localY);

  _getObjectContactBounds = o => getObjectContactBounds(o);

  getElevationLayers = (x, y) => getElevationLayers(this, x, y);

  canTraverseElevation = (fromX, fromY, fromZ, toX, toY, maxStepHeight = 0.85) =>
    canTraverseElevation(this, fromX, fromY, fromZ, toX, toY, maxStepHeight);

  getHeight = (x, y, currentZ = null) => getHeight(this, x, y, currentZ);

  _getGroundHeight = (x, y) => getGroundHeight(this, x, y);

  drawRow = (row, selectedSet, highlight, rm, shaderProgram, pickerProgram, gl) =>
    drawRow(this, row, selectedSet, highlight, rm, shaderProgram, pickerProgram, gl);

  drawCell = (row, cell) => drawCell(this, row, cell);

  draw = () => drawZone(this);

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
    this.lastKey = time;
  };

  /**
   * Checks if a position is in the zone.
   * @param {number} x - The x position.
   * @param {number} y - The y position.
   * @returns {boolean} Whether in zone.
   */
  isInZone = (x, y) => isInZone(this, x, y);

  onSelect = (row, cell) => onSelectTile(this, row, cell);

  isWalkable = (x, y, direction = Direction.All, ignoreSpriteId = null) =>
    isWalkable(this, x, y, direction, ignoreSpriteId);

  canWalk = (x, y, directionOrIgnore = Direction.All, ignoreSpriteId = 'avatar') => {
    const dir = typeof directionOrIgnore === 'number' ? directionOrIgnore : Direction.All;
    const ignoreId = typeof directionOrIgnore === 'string' ? directionOrIgnore : ignoreSpriteId;
    return Boolean(this.isWalkable(x, y, dir, ignoreId));
  };

  within = (x, a, b, include = false) => (include ? x >= a && x <= b : x > a && x < b);

  triggerScript = id => {
    for (const x of this.scripts) if (x.id === id) this.runWhenLoaded(x.trigger.bind(this));
  };

  moveSprite = (id, location, running = false) => moveSprite(this, id, location, running);

  spriteDialogue = (id, dialogue, options = { autoclose: true }) =>
    spriteDialogue(this, id, dialogue, options);

  runActions = actions => runZoneActions(this, actions);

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
