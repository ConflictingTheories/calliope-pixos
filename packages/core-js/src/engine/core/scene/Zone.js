/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * @fileoverview Zone class for Pixos game engine.
 * Manages map zones, sprites, objects, and rendering.
 */

import { Direction } from '@Engine/utils/enums.js';
import Resources from '@Engine/utils/resources.js';
import ActionQueue from '@Engine/core/queue/index.js';
import {
  EventLoader,
  SpriteLoader,
  TilesetLoader,
  ObjectLoader,
} from '@Engine/utils/loaders/index.js';
import Loadable from '@Engine/core/queue/Loadable.js';
import { debugError, debugWarn } from '../../utils/debugLogger.js';
import RemotePackage from '@Engine/utils/RemotePackage.js';
import { applyZoneSkybox } from '@Engine/core/render/SkyboxManager.js';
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
import {
  resolveZoneExtensions,
  preloadScriptsIntoInterpreter,
  loadTriggerFromZip as loadZoneTriggerFromZip,
  loadModeFromZip as loadZoneModeFromZip,
  loadZoneFromZip as loadZoneDataFromZip,
} from './zone/ZoneZipLoader.js';

export { resolveZoneExtensions };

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
   * @param {import('./World.js').default} world - The world instance.
   */
  constructor(zoneId, world) {
    super();
    /** @type {string} */
    this.spritzName = world.id;
    /** @type {string} */
    this.id = zoneId;
    /** @type {import('./World.js').default} */
    this.world = world;
    /** @type {number} */
    // Tile picking encodes the zone id in a single red channel byte.
    this.objId = world?.engine?.allocateZoneObjId ? world.engine.allocateZoneObjId() : 1;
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
    /** @type {Record<string, boolean>} Named entity/prop layer visibility toggles */
    this.layerVisibility = Object.create(null);
    /** @type {number} Optional terrain chunk streaming/culling radius in tiles (Infinity = render all) */
    this.chunkStreamRadius = Infinity;
    /**
     * Toggles visibility of a named biome/state layer (sprites and 3D objects tagged with `layer` or `biomeLayer`).
     * @param {string} layerName
     * @param {boolean} visible
     */
    this.setLayerVisible = (layerName, visible = true) => {
      if (!layerName) return;
      this.layerVisibility[String(layerName)] = Boolean(visible);
    };
    /**
     * Returns whether a named layer is currently visible (defaults to true unless explicitly hidden).
     * @param {string|null|undefined} layerName
     * @returns {boolean}
     */
    this.isLayerVisible = layerName => {
      if (!layerName) return true;
      return this.layerVisibility[String(layerName)] !== false;
    };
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

  _applyZoneSkybox = zoneData =>
    applyZoneSkybox(this.engine?.renderManager?.skyboxManager, zoneData);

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
      debugError('Zone', 'Error parsing zone ' + this.id, e);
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
      // Background audio via AudioSystem
      if (
        this.audioSrc &&
        this.engine?.audioSystem &&
        typeof this.engine.audioSystem.playMusic === 'function'
      ) {
        this.engine.audioSystem
          .playMusic(this.audioSrc, { fadeIn: 0.5, loop: true })
          .catch(() => {});
      }

      // Load in tileset assets
      this.size = [this.bounds[2] - this.bounds[0], this.bounds[3] - this.bounds[1]];
      this.tileset = await this.tsLoader.load(this.tileset, this.spritzName);
      this.attachTilesetListeners();

      // Dynamically generate sprites/objects if declared as generator functions
      if (typeof this.sprites === 'function') this.sprites = this.sprites(this.bounds, this);
      if (typeof this.objects === 'function') this.objects = this.objects(this.bounds, this);
      this.sprites = this.sprites || [];
      this.objects = this.objects || [];

      // populate
      await Promise.all([
        Promise.all(this.sprites.map(this.loadSprite)),
        Promise.all(this.objects.map(this.loadObject)),
      ]);

      await this._applyZoneSkybox(data);

      await this.finalize();
      // If zone specifies a default mode name on the map data, attempt to load it from spritz package
      try {
        if (data.mode) await this.loadMode(data.mode);
      } catch (e) {
        debugWarn('Zone', 'zone mode load failed', e);
      }

      try {
        this.engine.networkManager.joinZone(this.id);
      } catch (e) {
        debugWarn('Zone', 'Network Error :: could not send zone command to server');
      }
    } catch (e) {
      debugError('Zone', 'Error parsing zone ' + this.id, e);
    }
  };

  /**
   * Preloads shared PixoScript modules (scripts/ and triggers/) into an interpreter for require().
   * @param {object} zip - The zip archive or adapter.
   * @param {PixoScriptInterpreter} interpreter - Interpreter instance to populate.
   */
  _preloadScriptsIntoInterpreter = async (zip, interpreter) =>
    preloadScriptsIntoInterpreter(zip, interpreter);

  /**
   * Loads a trigger from a zip archive.
   * @param {string} trigger - The trigger name.
   * @param {object} zip - The zip archive.
   * @returns {function(): void} The trigger function.
   */
  loadTriggerFromZip = async (trigger, zip) => loadZoneTriggerFromZip(this, trigger, zip);

  /**
   * Loads a mode from a zip archive.
   * @param {string} modeName - The mode name.
   * @param {object} zip - The zip archive.
   */
  loadModeFromZip = async (modeName, zip) => loadZoneModeFromZip(this, modeName, zip);

  /**
   * Loads a mode.
   * @param {string} modeName - The mode name.
   */
  loadMode = async modeName => {
    try {
      const world = this.world;
      await this.loadModeFromZip(modeName, world.spritz.zip);
    } catch (e) {
      debugWarn('Zone', 'loadMode failed', modeName, e);
    }
  };

  /**
   * Loads a zone from a zip archive.
   * @param {object} zoneJson - The zone JSON.
   * @param {object} cellJson - The cell JSON.
   * @param {object} zip - The zip archive.
   * @param {boolean} [skipCache=false] - Whether to skip cache.
   */
  loadZoneFromZip = async (zoneJson, cellJson, zip, skipCache = false, options = {}) =>
    loadZoneDataFromZip(this, zoneJson, cellJson, zip, skipCache, options);

  deactivate = () => deactivateZone(this);

  activate = () => activateZone(this);

  _disposeChunks = gl => {
    if (!gl || !Array.isArray(this.chunks)) return;
    for (const chunk of this.chunks) {
      if (chunk?.vao && typeof gl.deleteVertexArray === 'function') {
        gl.deleteVertexArray(chunk.vao);
      }
      if (chunk?._vaoCache) {
        if (typeof gl.deleteVertexArray === 'function') {
          for (const vao of chunk._vaoCache.values()) {
            if (vao) gl.deleteVertexArray(vao);
          }
        }
        chunk._vaoCache.clear();
      }
      if (chunk?.vPos) gl.deleteBuffer(chunk.vPos);
      if (chunk?.vTex) gl.deleteBuffer(chunk.vTex);
      if (chunk?.vNorm) gl.deleteBuffer(chunk.vNorm);
      if (chunk?.vAO) gl.deleteBuffer(chunk.vAO);
      if (chunk?.vEmissive) gl.deleteBuffer(chunk.vEmissive);
    }
  };

  /**
   * Rebuilds all chunked terrain meshes and marks overlay textures dirty
   * (called after WebGL context loss/restore or live geometry edits).
   */
  rebuildMeshes = () => {
    this._disposeChunks(this.engine?.gl);
    this.cellVertexPosBuf = null;
    this.cellVertexTexBuf = null;
    if (this.tileOverlay) {
      this.tileOverlay.dirty = true;
    }
    this.chunks = buildZoneChunks(this);
  };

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
    rm?.decalManager?.removeByPrefix?.(`zone:${this.id}:`);
    if (Array.isArray(this.lights) && rm?.lightManager?.removeLight) {
      for (const l of this.lights) {
        if (l?.id !== undefined) rm.lightManager.removeLight(l.id);
      }
    }
    this.loaded = false;
    this.engine?.physicsManager?.removeTriggerVolumesByPrefix?.(`zone:${this.id}:`);
    if (gl) {
      this._disposeChunks(gl);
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

    // Guard: Check if cells are loaded
    if (!this.cells || this.cells.length === 0) {
      debugError(
        'Zone',
        '[Zone.onTilesetDefinitionLoaded] No cells data - tileset may be missing tiles definition'
      );
      return;
    }

    this.cellVertexPosBuf = null;
    this.cellVertexTexBuf = null;
    this.cellPickingId = Array.from({ length: height }, () => new Array(width));
    this.walkability = new Uint16Array(width * height);

    // Precompute lightweight walkability + picking IDs only; per-cell VBOs are built
    // lazily on demand via ensureZoneCellBuffers() if legacy GPU picker fallback runs.
    let k = 0;
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++, k++) {
        const cell = this.cells[k];
        this.cellPickingId[j][i] = [
          (i & 0xff) / 255,
          (j & 0xff) / 255,
          (this.objId & 0x3f) / 255,
          1.0,
        ];
        if (!cell || !Array.isArray(cell)) {
          debugWarn('Zone', `[Zone] Cell [${j},${i}] is undefined - missing tile in tileset`);
          this.walkability[k] = 0;
          continue;
        }
        const layers = Math.floor(cell.length / 3);
        let walk = Direction.All;
        for (let l = 0; l < layers; l++) {
          walk &= this.tileset.getWalkability(cell[3 * l]);
        }
        if (cell.length === 3 * layers + 1) walk = cell[3 * layers];
        this.walkability[k] = walk;
      }
    }

    // Build 16x16 chunked meshes with auto-skirt cliff extrusion for fast rendering
    this.chunks = buildZoneChunks(this);
    this.tileOverlay = new TileOverlayBuffer(width, height);
    const hasGeoData = Boolean(
      this.geoGrid ||
      (this.attributes &&
        (this.attributes.geoPanels?.length ||
          this.attributes.geoSymbols?.length ||
          this.attributes.basePanel))
    );
    if (hasGeoData) {
      this.geoSystem = new GeoGridSystem(this);
      if (this.attributes) this.geoSystem.loadFromAttributes(this.attributes);
      else this.syncGeoOverlay();
    } else {
      this.geoSystem = null;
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
          debugError('Zone', `[Zone.loadScripts] Error calling trigger "${x.id}":`, e);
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
   * Throttled zone input tick hook.
   * @param {number} time - The current frame timestamp.
   */
  checkInput = time => {
    const throttleMs = this.inputThrottleMs ?? 16;
    if (time <= this.lastKey + throttleMs) return;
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

  isWalkable = (x, y, direction = Direction.All, ignoreSpriteId = null, opts = null) =>
    isWalkable(this, x, y, direction, ignoreSpriteId, opts);

  canWalk = (x, y, directionOrIgnore = Direction.All, ignoreSpriteId = 'avatar', opts = null) => {
    const dir = typeof directionOrIgnore === 'number' ? directionOrIgnore : Direction.All;
    const ignoreId = typeof directionOrIgnore === 'string' ? directionOrIgnore : ignoreSpriteId;
    const walkOpts =
      directionOrIgnore && typeof directionOrIgnore === 'object' ? directionOrIgnore : opts;
    return Boolean(this.isWalkable(x, y, dir, ignoreId, walkOpts));
  };

  canJumpTo = (x, y, z = 0, ignoreSpriteId = 'avatar', opts = null) =>
    Boolean(
      this.isWalkable(x, y, Direction.All, ignoreSpriteId, { ...(opts || {}), z, airborne: true })
    );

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
        debugError('Zone', e);
      }
    }
  };

  playCutscene = this.playCutScene;
}
