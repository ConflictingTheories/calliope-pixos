/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * @fileoverview World class for Pixos game engine.
 * Manages zones, sprites, and game state.
 */

import Zone from './Zone.js';
import { SceneLifecycle } from './SceneLifecycle.js';
import { debug, debugWarn, debugError } from '../../utils/debugLogger.js';
import ActionQueue from '../queue/index.js';
import { Direction } from '@Engine/utils/enums.js';
import { EventLoader } from '@Engine/utils/loaders/index.js';
import Avatar from './Avatar.js';
import NetworkAvatarManager from './NetworkAvatarManager.js';
import PortalManager from './PortalManager.js';
import AvatarManager from './AvatarManager.js';
import BehaviorManager from './BehaviorManager.js';
import { Vector } from '@Engine/utils/math/vector.js';
import Pathfinder from './Pathfinder.js';
import { CharacterManager } from '../character/index.js';
import { dispatchEngineEvent } from '../utils/eventTarget.js';
import {
  clearWorldPendingChoice,
  clearWorldPendingInput,
  clearWorldPendingMessage,
  emitWorldDialogUpdate,
  openWorldZone,
  popWorldZone,
  pushWorldZone,
  setWorldPendingChoice,
  setWorldPendingInput,
  setWorldPendingMessage,
} from './worldZoneStack.js';
import {
  openWorldChat,
  closeWorldChat,
  sendWorldChatMessage,
  getWorldChatHistory,
  processWorldBehaviorHooks,
  runWorldScript,
} from './worldChatAndBehaviors.js';
export { openWorldZone };
/**
 * @typedef {object} MenuConfig
 * @property {object} start - Start menu configuration.
 */

/**
 * World - Manages the game world including zones, sprites, and events.
 */
export default class World {
  /**
   * Creates an instance of World.
   * @param {object} spritz - The spritz instance.
   * @param {string} id - The world ID.
   */
  constructor(spritz, id) {
    /** @type {string} */
    this.id = id;
    /** @type {object} */
    this.spritz = spritz;
    /** @type {import('../index.js').default} */
    this.engine = spritz.engine;
    /** @type {number} */
    this.objId = this.engine?.allocateObjId ? this.engine.allocateObjId('object') : 1;
    /** @type {Object.<string, Zone>} */
    this.zoneDict = {};
    /** @type {Zone[]} */
    this.zoneList = [];
    /** @type {NetworkAvatarManager} */
    this.networkAvatars = new NetworkAvatarManager(this);
    /** @type {Object.<string, object>} */
    this.spriteDict = {};
    /** @type {object[]} */
    this.spriteList = [];
    /** @type {Object.<string, object>} */
    this.objectDict = {};
    /** @type {object[]} */
    this.objectList = [];
    /** @type {Object.<string, object>} */
    this.tilesetDict = {};
    /** @type {object[]} */
    this.tilesetList = [];
    /** @type {object[]} */
    this.eventList = [];
    /** @type {Object.<string, object>} */
    this.eventDict = {};
    /** @type {number} */
    this.lastKey = 0;
    /** @type {number} */
    this.lastZoneTransitionTime = 0;
    /** @type {boolean} */
    this.isPaused = true;
    this._dialogUIActive = Boolean(this.engine?.getContext?.()?.dialogUIMounted);
    dispatchEngineEvent(this.engine, 'pixos:world-ready', { world: this });
    /** @type {PortalManager} */
    this.portalManager = new PortalManager(this);
    /** @type {AvatarManager} */
    this.avatarManager = new AvatarManager(this);
    /** @type {BehaviorManager} */
    this.behaviorManager = new BehaviorManager(this);
    /** @type {CharacterManager} */
    this.characters = new CharacterManager(this);
    this.engine?.unitDatabase?.attachCharacterManager?.(this.characters);
    /** @type {ActionQueue} */
    this.afterTickActions = new ActionQueue();
    /** @type {MenuConfig} */
    this.menuConfig = {
      start: {
        // onOpen: (menu) => {
        //   menu.completed = true;
        // },
      },
    };
    /** @type {string|null} */
    this.currentZoneId = null;
    /** @type {Array<object>} */
    this._zoneStack = [];
    /** @type {Promise<void>} Serializes pushZone/popZone transitions so they never race */
    this._zoneTransitionQueue = Promise.resolve();
    /** @type {import('./SceneLifecycle.js').SceneLifecycle} */
    this.lifecycle = new SceneLifecycle(); // P4-04: canonical load/start/pause/unload + handle collection
  }

  /**
   * Canonical active Zone reference resolved from currentZoneId.
   * @returns {import('./Zone.js').default|null}
   */
  get currentZone() {
    return this.currentZoneId ? this.getZoneById(this.currentZoneId) : null;
  }

  /**
   * The canonical ModeManager lives on GLEngine. This getter is intentional:
   * writing to `world.modeManager` used to create a second, split-brain
   * manager that never received render ticks.
   * @returns {import('../mode/ModeManager.js').default}
   */
  get modeManager() {
    return this.engine.modeManager;
  }

  /**
   * Adds remote avatar.
   * @param {string} clientId - Client ID.
   * @param {*} avatarData - Avatar data.
   */
  addRemoteAvatar(clientId, avatarData) {
    return this.networkAvatars.addRemoteAvatar(clientId, avatarData);
  }

  /**
   * Removes remote avatar.
   * @param {string} clientId - Client ID.
   */
  removeRemoteAvatar(clientId) {
    return this.networkAvatars.removeRemoteAvatar(clientId);
  }

  /**
   * Updates remote avatar.
   * @param {string} clientId - Client ID.
   * @param {*} avatarData - Avatar data.
   */
  updateRemoteAvatar(clientId, avatarData) {
    return this.networkAvatars.updateRemoteAvatar(clientId, avatarData);
  }

  /**
   * Applies remote action.
   * @param {string} clientId - Client ID.
   * @param {string} action - Action.
   * @param {Object} params - Params.
   * @param {string} spriteId - Sprite ID.
   */
  applyRemoteAction(clientId, action, params, spriteId) {
    return this.networkAvatars.applyRemoteAction(clientId, action, params, spriteId);
  }

  get remoteAvatars() {
    return this.networkAvatars.remoteAvatars;
  }

  /**
   * Creates an avatar in the world.
   * @param {object} avatarData - The avatar data.
   * @returns {Avatar|null} The created avatar or null.
   */
  createAvatar = avatarData => {
    const zone = this.zoneContaining(avatarData.x, avatarData.y);
    if (zone) {
      const avatar = new Avatar(this.engine);
      // leave z undefined so Avatar.onLoad will compute using hotspotOffset
      avatar.onLoad({
        zone: zone,
        id: avatarData.id,
        pos: new Vector(avatarData.x, avatarData.y),
        ...avatarData,
      });
      zone.addSprite(avatar);
      return avatar;
    }
    return null;
  };

  /**
   * Removes an avatar from the world.
   * @param {Avatar} avatar - The avatar to remove.
   */
  removeAvatar = avatar => {
    if (!avatar) return;
    const id = typeof avatar === 'string' ? avatar : avatar.id;
    const zone = avatar.zone || this.currentZone;
    if (zone && id) {
      zone.removeSprite(id);
    } else if (id) {
      this.spriteList = this.spriteList.filter(s => s.id !== id);
      delete this.spriteDict[id];
    }
  };

  /**
   * Gets the avatar sprite.
   * @returns {object|null} The avatar sprite.
   */
  getAvatar = () => {
    return this.spriteDict['avatar'];
  };

  /**
   * Pushes an action to run after the current tick.
   * @param {function(): void} action - The action to run.
   */
  runAfterTick = action => {
    this.afterTickActions.add(action);
  };

  /**
   * Sorts zones for correct render order.
   */
  sortZones = () => {
    this.zoneList.sort((a, b) => a.bounds[1] - b.bounds[1]);
  };

  /**
   * Deactivates all zones except `activeZoneId`, tearing down their lights,
   * emitters, trigger volumes, and physics bodies so old zones never linger
   * or compete with the newly active zone.
   */
  _deactivateOtherZones = activeZoneId => {
    for (const prev of this.zoneList) {
      if (!prev || prev.id === activeZoneId) continue;
      if (typeof prev.deactivate === 'function') {
        prev.deactivate();
      } else {
        prev._active = false;
        if (prev.audio) prev.audio.pauseAudio?.();
      }
    }
  };

  _deactivateOverlappingZones = activeZoneId => {
    this._deactivateOtherZones(activeZoneId);
  };

  /**
   * Rebuilds world-level sprite/object dictionaries & lists from the active zone
   * so lookups like `world.spriteDict['avatar']` always resolve the active zone's entities.
   */
  _syncActiveZoneEntities = zone => {
    if (!zone) return;
    const sprites = (zone.spriteList || []).filter(s => s && !s.removed);
    const objects = (zone.objectList || []).filter(o => o && !o.removed);
    this.spriteList = [...sprites];
    this.spriteDict = {};
    for (const s of sprites) {
      if (s.id) this.spriteDict[s.id] = s;
    }
    this.objectList = [...objects];
    this.objectDict = {};
    for (const o of objects) {
      if (o.id) this.objectDict[o.id] = o;
    }
  };

  /**
   * Ensures the camera snaps to the newly active zone's hero sprite (`bindCamera: true`,
   * current boundTargetId, or `'avatar'`) so zone transitions never leave the camera
   * stranded on an old zone's coordinates.
   */
  _bindCameraForZone = zone => {
    const cam = this.engine?.renderManager?.camera;
    if (!cam || !zone) return;
    const preferredId = this._cameraTarget || cam.boundTargetId || null;
    const target =
      (preferredId ? zone.getSpriteById?.(preferredId) : null) ||
      zone.spriteList?.find?.(s => s && !s.removed && s.bindCamera) ||
      zone.getSpriteById?.('avatar') ||
      null;
    if (target && !target.removed) {
      cam.bindTarget?.(target.id || target, { snap: true });
    }
  };

  /**
   * Apply any manifest.hud.zoneThemes override configured for the incoming zone.
   * Leaves runtime themes untouched when `zoneThemes` is not configured.
   */
  _applyZoneHudTheme = zoneId => {
    const zoneThemes = this.spritz?.manifest?.hud?.zoneThemes;
    if (!zoneThemes || typeof zoneThemes !== 'object' || Object.keys(zoneThemes).length === 0) {
      return;
    }
    const override = zoneThemes[zoneId];
    const type = override ? 'theme' : 'themeReset';
    const payload = override
      ? { theme: typeof override === 'string' ? { preset: override } : override }
      : {};
    this._tacticalHudState = this._tacticalHudState || {};
    this._tacticalHudState[type] = payload;
    dispatchEngineEvent(this.engine, 'pixos:tactical-hud', { type, payload });
  };

  /**
   * Loads a zone from a zip archive.
   * @param {string} zoneId - The zone ID.
   * @param {object} zip - The zip archive.
   * @param {boolean} [skipCache=false] - Whether to skip cache.
   * @param {object} [transitionParams={ effect: 'cross', duration: 500 }] - Transition parameters.
   * @returns {Promise<Zone>} The loaded zone.
   */
  _cleanupZoneTransients = () => {
    const engine = this.engine;
    const rm = engine?.renderManager;
    if (rm?.particleManager) {
      rm.particleManager.particles = [];
    }
    if (Array.isArray(engine?._activePixelEffects)) {
      engine._activePixelEffects = engine._activePixelEffects.filter(e => e.type === 'transition');
    }
    engine?.hud?.damagePopups?.clear?.();
    if (this._tacticalHudState) {
      this._tacticalHudState.interactionPrompt = null;
      dispatchEngineEvent(this.engine, 'pixos:tactical-hud', {
        type: 'interactionPrompt',
        payload: { text: '' },
      });
    }
    rm?.camera?.resetForZoneTransition?.();
  };

  /**
   * Canonical entry point for opening/loading a zone by ID.
   * Routes zip-backed cartridges to `loadZoneFromZip` and remote/local worlds to `loadZone`.
   * @param {string} zoneId - Zone ID.
   * @param {{ zip?: object|null, skipCache?: boolean, transition?: object|null, remotely?: boolean }} [opts={}]
   * @returns {Promise<Zone>}
   */
  openZone = async (zoneId, opts = {}) => {
    const zip =
      opts.zip || this.spritz?.zip || this.engine?.spritz?.zip || this.spritz?.bundleZip || null;
    const transition =
      opts.transition !== undefined ? opts.transition : { effect: 'cross', duration: 500 };
    if (zip) {
      return this.loadZoneFromZip(zoneId, zip, Boolean(opts.skipCache), transition);
    }
    return this.loadZone(zoneId, Boolean(opts.remotely), Boolean(opts.skipCache), transition);
  };

  _activateCachedZone = async (zoneId, { applyHudTheme = false, emitEvent = false } = {}) => {
    const cached = this.zoneDict[zoneId];
    const previousZoneId = this.currentZoneId;
    this.currentZoneId = zoneId;
    if (applyHudTheme) this._applyZoneHudTheme(zoneId);
    if (typeof cached.activate === 'function') {
      cached.activate();
    } else {
      cached._active = true;
      if (cached.atmosphere && typeof cached.applyAtmosphere === 'function') {
        cached.applyAtmosphere(cached.atmosphere);
      }
      if (cached.audio) cached.audio.playAudio?.();
    }
    this._syncActiveZoneEntities(cached);
    this._bindCameraForZone(cached);
    if (emitEvent) {
      this.engine?._callbackManager?.emit?.('zone:enter', { zoneId, previousZoneId });
    }
    if (cached.mode) {
      try {
        await cached.loadMode(cached.mode);
      } catch (e) {
        debugWarn('World', 'cached zone mode load failed', e);
      }
    }
    return cached;
  };

  _finalizeLoadedZone = async (
    zoneId,
    z,
    resolvedZoneJson,
    { emitEvent = false, loadMode = false } = {}
  ) => {
    z._active = true;
    this._deactivateOtherZones(zoneId);
    if (z.audio) {
      z.audio.playAudio();
    }
    const previousZoneId = this.currentZoneId;
    const existingZone = this.zoneDict[zoneId];
    if (existingZone && existingZone !== z) {
      existingZone.dispose?.();
      const prevIdx = this.zoneList.indexOf(existingZone);
      if (prevIdx !== -1) this.zoneList.splice(prevIdx, 1);
    }
    this.zoneDict[zoneId] = z;
    if (!this.zoneList.includes(z)) this.zoneList.push(z);
    this.currentZoneId = zoneId;
    this._syncActiveZoneEntities(z);
    this._bindCameraForZone(z);
    if (emitEvent) {
      this.engine?._callbackManager?.emit?.('zone:enter', { zoneId, previousZoneId });
    }
    if (loadMode && z.mode) {
      try {
        await z.loadMode(z.mode);
      } catch (e) {
        debugWarn('World', 'zone mode load failed', e);
      }
    }
    try {
      const portals = resolvedZoneJson?.portals || z.portals;
      if (portals) {
        this.portalManager.registerPortals(zoneId, portals);
      }
      if (this.avatarManager.avatar && !z.spriteDict['avatar']) {
        this.avatarManager.placeInMap(zoneId);
      }
      const allObjects = [...(z.spriteList || []), ...(z.objectList || [])];
      const idIssues = this.behaviorManager.validateIds(allObjects);
      if (idIssues.length > 0) {
        debugWarn('World', `World: ${idIssues.length} ID issues in ${zoneId}`, idIssues);
      }
      for (const obj of allObjects) {
        const def = obj._definition || obj;
        if (def.behaviors || def.scripts) {
          this.behaviorManager.attachBehaviors(obj, def);
        }
      }
    } catch (e) {
      debugWarn('World', 'World: manager wiring failed for', zoneId, e);
    }
    z.runWhenLoaded(this.sortZones);
    return z;
  };

  loadZoneFromZip = async (
    zoneId,
    zip,
    skipCache = false,
    transitionParams = { effect: 'cross', duration: 500 }
  ) => {
    return this._withTransition(transitionParams, async () => {
      this._cleanupZoneTransients();
      this._deactivateOtherZones(zoneId);
      if (!skipCache && this.zoneDict[zoneId]) {
        return this._activateCachedZone(zoneId, { applyHudTheme: true, emitEvent: true });
      }
      debug('World', 'Loading Zone from Zip:', zoneId);
      this._applyZoneHudTheme(zoneId);
      const zoneJson = JSON.parse(await zip.file('maps/' + zoneId + '/map.json').async('string'));
      const cellJson = JSON.parse(await zip.file('maps/' + zoneId + '/cells.json').async('string'));
      const z = new Zone(zoneId, this);
      await z.loadZoneFromZip(zoneJson, cellJson, zip, skipCache, { deferMode: true });
      return this._finalizeLoadedZone(zoneId, z, z.zoneJson || zoneJson || {}, {
        emitEvent: true,
        loadMode: true,
      });
    });
  };

  /**
   * Pushes a temporary sub-zone (e.g. battle arena, puzzle room, minigame, interior)
   * onto the zone stack while preserving the parent zone's cached entities, avatar
   * position/facing, and active mode for lossless restoration via `popZone()`.
   * @param {string} zoneId - The sub-zone ID to load.
   * @param {object} [opts={}] - Optional `{ mode, transition, zip, payload }`.
   * @returns {Promise<Zone|null>}
   */
  pushZone = (zoneId, opts = {}) => pushWorldZone(this, zoneId, opts);

  /**
   * Pops the current sub-zone, restores the parent zone and exact avatar state
   * from cache, optionally removes consumed/defeated parent sprites, and disposes
   * the temporary sub-zone to prevent GPU/memory leaks.
   * @param {object} [opts={}] - Optional `{ mode, transition, removeSpriteIds, disposeSubZone }`.
   * @returns {Promise<Zone|null>}
   */
  popZone = (opts = {}) => popWorldZone(this, opts);

  /**
   * Loads a zone.
   * @param {string} zoneId - The zone ID.
   * @param {boolean} [remotely=false] - Whether to load remotely.
   * @param {boolean} [skipCache=false] - Whether to skip cache.
   * @param {object} [transitionParams={ effect: 'cross', duration: 500 }] - Transition parameters.
   * @returns {Promise<Zone>} The loaded zone.
   */
  loadZone = async (
    zoneId,
    remotely = false,
    skipCache = false,
    transitionParams = { effect: 'cross', duration: 500 }
  ) => {
    return this._withTransition(transitionParams, async () => {
      this._cleanupZoneTransients();
      this._deactivateOtherZones(zoneId);
      if (!skipCache && this.zoneDict[zoneId]) {
        return this._activateCachedZone(zoneId);
      }
      const z = new Zone(zoneId, this);
      if (remotely) await z.loadRemote();
      else await z.load();
      return this._finalizeLoadedZone(zoneId, z, z.zoneJson || {});
    });
  };

  /**
   * Helper to wrap a function with a screen transition.
   * @private
   */
  _withTransition = async (transitionParams, fn) => {
    const engine = this.engine;
    let useTransition = false;
    const isEngineRunning = !engine?.lifecycle || engine.lifecycle.matches('running');
    const isSpritzLoaded = this.spritz?.loaded !== false;
    if (transitionParams && engine?.renderManager && isEngineRunning && isSpritzLoaded) {
      const rm = engine.renderManager;
      const tm = rm.transitionManager || rm;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const start = Number(tm.transitionStartTime) || 0;
      const dur = Number(tm.transitionDuration) || 0;
      const timeSinceLast = start === 0 ? Infinity : now - (start + dur);
      if (!tm.isTransitioning && timeSinceLast > 100) {
        useTransition = true;
      }
    }

    if (useTransition && engine.renderManager?.startTransition) {
      const { effect = 'cross', duration = 500 } = transitionParams;
      await engine.renderManager.startTransition({ effect, direction: 'out', duration });
    }

    const result = await fn();

    if (useTransition && engine.renderManager?.startTransition) {
      const { effect = 'cross', duration = 500 } = transitionParams;
      await engine.renderManager.startTransition({ effect, direction: 'in', duration });
    }

    return result;
  };

  /**
   * Removes a zone.
   * @param {string} zoneId - The zone ID to remove.
   */
  removeZone = zoneId => {
    this.zoneList = this.zoneList.filter(zone => {
      if (zone.id !== zoneId) {
        return true;
      } else {
        if (zone.audio) {
          zone.audio.pauseAudio();
        }
        zone.removeAllSprites();
        zone.runWhenDeleted();
      }
    });
    delete this.zoneDict[zoneId];
  };

  /**
   * Removes all zones.
   */
  removeAllZones = () => {
    this.zoneList.map(z => {
      if (z.audio) {
        z.audio.pauseAudio();
      }
      z.removeAllSprites();
      z.runWhenDeleted();
    });
    this.zoneList = [];
    this.zoneDict = {};
  };

  /**
   * Updates the world.
   * @param {number} time - The current time.
   */
  tick = time => {
    for (let z in this.zoneDict) {
      const zone = this.zoneDict[z];
      if (!zone || zone._active === false) continue;
      zone.tick(time, this.isPaused);
    }
    this.afterTickActions.run(time);
    // Process behavior hooks (interaction, triggers, updates)
    this.processBehaviorHooks(time);
  };

  /**
   * Emits an immediate dialog/choice state event so UI overlays update in 0ms
   * without waiting for a polling interval.
   */
  _emitDialogUpdate = () => emitWorldDialogUpdate(this);

  setPendingMessage = entry => setWorldPendingMessage(this, entry);

  clearPendingMessage = () => clearWorldPendingMessage(this);

  setPendingChoice = entry => setWorldPendingChoice(this, entry);

  clearPendingChoice = (index = 0) => clearWorldPendingChoice(this, index);

  setPendingInput = entry => setWorldPendingInput(this, entry);

  clearPendingInput = (value = null) => clearWorldPendingInput(this, value);

  openChat = (options = {}) => openWorldChat(this, options);

  closeChat = () => closeWorldChat(this);

  sendChatMessage = (text, options = {}) => sendWorldChatMessage(this, text, options);

  getChatHistory = (limit = 50) => getWorldChatHistory(this, limit);

  processBehaviorHooks = time => processWorldBehaviorHooks(this, time);

  /**
   * Checks input at the world level.
   * @param {number} time - The current time.
   */
  checkInput = time => {
    if (time > this.lastKey + 200) {
      this.lastKey = time;

      if (this.modeManager && this.modeManager.handleInput) {
        try {
          if (this.modeManager.handleInput(time)) return;
        } catch (e) {
          debugWarn('World', 'mode input handler error', e);
        }
      }
      const gp = this.engine?.inputManager?.gamepad;
      if (!gp) return;
      let touchmap =
        gp._lastPollTime === time
          ? gp.touchmap || {}
          : ((gp._lastPollTime = time), gp.checkInput());
      if (gp.keyPressed('start')) {
        touchmap['start'] = 0;
      }
      if (gp.keyPressed('select')) {
        touchmap['select'] = 0;
        this.engine.toggleFullscreen();
      }
    }
  };

  /**
   * Opens the start menu.
   * @param {object} menuConfig - The menu configuration.
   * @param {string[]} [defaultMenus=['start']] - Default menus.
   */
  startMenu = (menuConfig, defaultMenus = ['start']) => {
    return EventLoader.load(
      this.engine,
      'menu',
      [
        menuConfig ?? this.menuConfig,
        defaultMenus,
        false,
        { autoclose: false, closeOnEnter: true },
      ],
      this
    )
      .then(event => this.addEvent(event))
      .catch(error => {
        debugError('World', 'World: failed to load menu event', error);
        if (this.engine?.triggerError) this.engine.triggerError(error);
      });
  };

  /**
   * Adds an event to the queue.
   * @param {object} event - The event to add.
   */
  addEvent = async event => {
    event = await Promise.resolve(event);
    if (!event) return;
    if (this.eventDict[event.id]) this.removeAction(event.id);
    this.eventDict[event.id] = event;
    this.eventList.push(event);
  };

  /**
   * Removes an action.
   * @param {string} id - The action ID.
   */
  removeAction = id => {
    this.eventList = this.eventList.filter(event => event.id !== id);
    delete this.eventDict[id];
  };

  /**
   * Removes all actions.
   */
  removeAllActions = () => {
    this.eventList = [];
    this.eventDict = {};
  };

  /**
   * @param {number} time - The current time.
   */
  tickOuter = time => {
    this.checkInput(time);
    const events = this.eventList;
    if (events.length > 0) {
      if (events.length > 1) {
        events.sort((a, b) => {
          const dt = a.startTime - b.startTime;
          if (dt !== 0) return dt;
          return a.id > b.id ? 1 : -1;
        });
      }
      let toRemove = null;
      for (let i = 0; i < events.length; i++) {
        const event = events[i];
        if (!event.loaded || event.startTime > time || (event.pausable && this.isPaused)) continue;
        if (event.tick(time)) {
          if (!toRemove) toRemove = [];
          toRemove.push(event);
          event.onComplete();
        }
      }
      if (toRemove) {
        for (let i = 0; i < toRemove.length; i++) this.removeAction(toRemove[i].id);
      }
    }
    if (this.tick && !this.isPaused) this.tick(time);
  };

  /**
   * Draws each zone.
   */
  draw = () => {
    const rm = this.engine.renderManager;
    const culler = rm && rm.frustumCuller;
    const isShadowPass = Boolean(rm?.isShadowPass);

    const frameCount = this.engine?.frameCount ?? -1;
    // Update camera based on mode (fixed/free/follow/scripted) and refresh view matrix
    // before frustum culling, zone rendering, and world-space particle rendering.
    if (!isShadowPass && rm && rm.camera) {
      if (rm._cameraUpdatedFrame !== frameCount) {
        if (typeof rm.camera.updateByMode === 'function') {
          rm.camera.updateByMode();
        }
        if (
          !this.engine._freecamActive &&
          !rm.camera._rigManaged &&
          rm.camera.mode !== 'follow' &&
          typeof rm.camera.setCamera === 'function'
        ) {
          rm.camera.setCamera();
        }
        rm._cameraUpdatedFrame = frameCount;
      }
    }

    // Update frustum from current camera matrices for culling (skip in shadow pass so
    // off-screen cliffs, buildings, and tall sprites still cast shadows into view)
    if (!isShadowPass && culler && rm.uProjMat && rm.camera && rm.camera.uViewMat) {
      culler.update(rm.uProjMat, rm.camera.uViewMat);
      rm._frustumUpdatedFrame = frameCount;
    }

    for (let z in this.zoneDict) {
      const zone = this.zoneDict[z];
      if (!zone || !zone.loaded || zone._active === false) continue;

      // Frustum cull zones outside the camera view for performance (main pass only)
      if (!isShadowPass && culler && typeof culler.isZoneVisible === 'function') {
        if (!culler.isZoneVisible(zone)) continue;
      }

      zone.draw(this.engine);
    }
  };

  /**
   * Finds the zone containing the given coordinates.
   * @param {number} x - The x coordinate.
   * @param {number} y - The y coordinate.
   * @returns {Zone|null} The zone containing the point.
   */
  zoneContaining = (x, y) => {
    for (let z in this.zoneDict) {
      let zone = this.zoneDict[z];
      if (zone.loaded && zone.isInZone(x, y)) return zone;
    }
    return null;
  };

  /**
   * Finds a path between two points using A* pathfinding.
   * @param {Array<number>} from - The starting point [x, y] or [x, y, z].
   * @param {Array<number>} to - The ending point [x, y] or [x, y, z].
   * @param {Object} options - Pathfinding options.
   * @param {boolean} options.allowDiagonal - Allow diagonal movement (default: true).
   * @param {boolean} options.smoothPath - Apply path smoothing (default: true).
   * @returns {Array<Array<number>>|null} The path as array of [x, y, z] coordinates, or null if no path found.
   */
  pathFind = (from, to, options = {}) => {
    const { allowDiagonal = true, smoothPath = true } = options;

    // Find the zone containing the start point
    const zone = this.zoneContaining(from[0], from[1]);
    if (!zone || !zone.loaded) {
      debug('World', 'pathFind: No zone found for start point', from);
      return null;
    }

    // Create pathfinder for this zone
    const pathfinder = new Pathfinder(zone);

    // Find path using A*
    const path = pathfinder.findPath(from[0], from[1], to[0], to[1], {
      allowDiagonal,
      smoothPath,
    });

    if (!path || path.length === 0) {
      return null;
    }

    // Ensure path includes timing information for compatibility with action system
    // Format: [x, y, z, time]
    return path.map(point => {
      if (point.length === 3) {
        return [...point, 600]; // Add default timing
      }
      return point;
    });
  };

  /**
   * Gets a zone by ID.
   * @param {string} id - The zone ID.
   * @returns {Zone|null} The zone.
   */
  getZoneById = id => {
    return this.zoneDict[id];
  };

  /**
   * Gets adjacent cells.
   * @param {number} x - The x coordinate.
   * @param {number} y - The y coordinate.
   * @returns {Array<Array<number>>} The neighbors.
   */
  getNeighbours = (x, y) => {
    let top = [x, y + 1, Direction.Up],
      bottom = [x, y - 1, Direction.Down],
      left = [x - 1, y, Direction.Left],
      right = [x + 1, y, Direction.Right];
    return [top, left, right, bottom];
  };

  runScript = (scriptPath, params = {}) => runWorldScript(this, scriptPath, params);

  /**
   * Checks if a cell can be walked on.
   * @param {Array<number>} neighbour - The neighbor cell.
   * @param {string} jsonNeighbour - The JSON string of the neighbor.
   * @param {Array<string>} visited - Visited cells.
   * @returns {boolean} Whether it can be walked.
   */
  canWalk = (neighbour, jsonNeighbour, visited) => {
    let zone = this.zoneContaining(...neighbour);
    if (
      !zone ||
      visited.indexOf(jsonNeighbour) >= 0 ||
      !zone.isWalkable(...neighbour) ||
      !zone.isWalkable(neighbour[0], neighbour[1], Direction.reverse(neighbour[2]))
    ) {
      return false;
    }
    return true;
  };
}
