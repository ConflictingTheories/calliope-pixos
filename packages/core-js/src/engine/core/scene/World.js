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
import { debug } from '@Engine/utils/debugLogger.js';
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
import PixoScriptInterpreter from '@Engine/scripting/PixoScriptInterpreter.js';
import { CharacterManager } from '../character/index.js';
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
    if (typeof window !== 'undefined') {
      if (typeof CustomEvent !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('pixos:world-ready', { detail: { world: this } }));
      }
    }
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

  /**
   * Executes remote avatars.
   */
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
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pixos:tactical-hud', { detail: { type, payload } }));
    }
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
      if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('pixos:tactical-hud', {
            detail: { type: 'interactionPrompt', payload: { text: '' } },
          })
        );
      }
    }
    rm?.camera?.resetForZoneTransition?.();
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
        const cached = this.zoneDict[zoneId];
        const previousZoneId = this.currentZoneId;
        this.currentZoneId = zoneId;
        this._applyZoneHudTheme(zoneId);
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
        this.engine?._callbackManager?.emit?.('zone:enter', {
          zoneId,
          previousZoneId,
        });
        if (cached.mode) {
          try {
            await cached.loadMode(cached.mode);
          } catch (e) {
            console.warn('cached zone mode load failed', e);
          }
        }
        return cached;
      }

      debug('World', 'Loading Zone from Zip:', zoneId);

      this._applyZoneHudTheme(zoneId);
      let zoneJson = JSON.parse(await zip.file('maps/' + zoneId + '/map.json').async('string')); // main map file (/zip/maps/{zoneId}/map.json)
      let cellJson = JSON.parse(await zip.file('maps/' + zoneId + '/cells.json').async('string')); // cells (/zip/maps/{zoneId}/cells.json)

      let z = new Zone(zoneId, this);
      await z.loadZoneFromZip(zoneJson, cellJson, zip, skipCache, { deferMode: true });
      z._active = true;

      // Audio + deactivate previous zones
      this._deactivateOtherZones(zoneId);
      if (z.audio) {
        z.audio.playAudio();
      }

      // Register zone and mark active BEFORE mode setup so mode scripts see the new zone
      const previousZoneId = this.currentZoneId;
      this.zoneDict[zoneId] = z;
      if (!this.zoneList.includes(z)) this.zoneList.push(z);
      this.currentZoneId = zoneId;
      this._syncActiveZoneEntities(z);
      this._bindCameraForZone(z);
      this.engine?._callbackManager?.emit?.('zone:enter', {
        zoneId,
        previousZoneId,
      });

      if (z.mode) {
        try {
          await z.loadMode(z.mode);
        } catch (e) {
          console.warn('zone mode load failed', e);
        }
      }

      // Register portals, place avatar, attach behaviors
      try {
        const resolvedZoneJson = z.zoneJson || zoneJson || {};
        const portals = resolvedZoneJson.portals || z.portals;
        if (portals) {
          this.portalManager.registerPortals(zoneId, portals);
        }
        // Avatar: place if not already placed (via portal travel or default)
        if (this.avatarManager.avatar && !z.spriteDict['avatar']) {
          // Avatar exists but not in this zone — place at default
          // (Portal travel handles its own placement)
          this.avatarManager.placeInMap(zoneId);
        }
        // Behaviors: attach to all sprites/objects
        const allObjects = [...(z.spriteList || []), ...(z.objectList || [])];
        const idIssues = this.behaviorManager.validateIds(allObjects);
        if (idIssues.length > 0) {
          console.warn(`World: ${idIssues.length} ID issues in ${zoneId}`, idIssues);
        }
        for (const obj of allObjects) {
          const def = obj._definition || obj;
          if (def.behaviors || def.scripts) {
            this.behaviorManager.attachBehaviors(obj, def);
          }
        }
      } catch (e) {
        console.warn('World: manager wiring failed for', zoneId, e);
      }

      // Sort for correct render order
      z.runWhenLoaded(this.sortZones);

      return z;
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
  pushZone = (zoneId, opts = {}) => {
    const run = async () => {
      if (!zoneId || typeof zoneId !== 'string') return null;
      const parentZone = this.currentZone;
      const parentZoneId = this.currentZoneId;
      const avatar =
        parentZone?.getSpriteById?.('avatar') ||
        this.spriteDict?.avatar ||
        this.avatarManager?.avatar ||
        null;
      const rawPos = avatar?.pos;
      const avatarPos = rawPos
        ? Array.isArray(rawPos)
          ? [Number(rawPos[0]) || 0, Number(rawPos[1]) || 0, Number(rawPos[2]) || 0]
          : [Number(rawPos.x) || 0, Number(rawPos.y) || 0, Number(rawPos.z) || 0]
        : null;
      const activeModeName =
        typeof this.modeManager?.getMode === 'function'
          ? this.modeManager.getMode()
          : typeof this.modeManager?.currentMode === 'string'
            ? this.modeManager.currentMode
            : this.modeManager?.currentMode?.name || parentZone?.mode || null;
      const snapshot = {
        zoneId: parentZoneId,
        mode: activeModeName,
        avatarPos,
        avatarFacing: avatar?.facing || null,
        cameraTarget:
          this._cameraTarget || this.engine?.renderManager?.camera?.boundTargetId || null,
        payload: opts.payload ?? null,
      };
      if (!Array.isArray(this._zoneStack)) this._zoneStack = [];
      this._zoneStack.push(snapshot);

      const transition =
        opts.transition !== undefined ? opts.transition : { effect: 'fade', duration: 360 };
      const zip =
        opts.zip || this.spritz?.zip || this.engine?.spritz?.zip || this.spritz?.bundleZip;
      let subZone = null;
      if (zip && typeof this.loadZoneFromZip === 'function') {
        subZone = await this.loadZoneFromZip(zoneId, zip, true, transition);
      } else if (typeof this.loadZone === 'function') {
        subZone = await this.loadZone(zoneId, false, true, transition);
      }

      if (typeof opts.mode === 'string' && opts.mode && this.modeManager?.set) {
        await this.modeManager.set(opts.mode, opts.modeParams);
      }
      this.engine?.inputManager?.flushTransientInput?.();
      this.engine?._callbackManager?.emit?.('zone:push', {
        zoneId,
        parentZoneId,
        depth: this._zoneStack.length,
      });
      return subZone;
    };
    const next = (this._zoneTransitionQueue || Promise.resolve()).then(run);
    this._zoneTransitionQueue = next.catch(() => {});
    return next;
  };

  /**
   * Pops the current sub-zone, restores the parent zone and exact avatar state
   * from cache, optionally removes consumed/defeated parent sprites, and disposes
   * the temporary sub-zone to prevent GPU/memory leaks.
   * @param {object} [opts={}] - Optional `{ mode, transition, removeSpriteIds, disposeSubZone }`.
   * @returns {Promise<Zone|null>}
   */
  popZone = (opts = {}) => {
    const run = async () => {
      if (!Array.isArray(this._zoneStack) || this._zoneStack.length === 0) return null;
      const snapshot = this._zoneStack.pop();
      const subZoneId = this.currentZoneId;
      this.engine?.uiFocus?.pop?.('hud:battle-results');
      this.engine?.uiFocus?.pop?.('hud:action-menu');
      this.engine?.inputManager?.flushTransientInput?.();
      const transition =
        opts.transition !== undefined ? opts.transition : { effect: 'fade', duration: 360 };
      const zip =
        opts.zip || this.spritz?.zip || this.engine?.spritz?.zip || this.spritz?.bundleZip;

      let parentZone = null;
      if (snapshot.zoneId) {
        if (zip && typeof this.loadZoneFromZip === 'function') {
          parentZone = await this.loadZoneFromZip(snapshot.zoneId, zip, false, transition);
        } else if (typeof this.loadZone === 'function') {
          parentZone = await this.loadZone(snapshot.zoneId, false, false, transition);
        } else if (this.zoneDict[snapshot.zoneId]) {
          parentZone = this.zoneDict[snapshot.zoneId];
          this.currentZoneId = snapshot.zoneId;
          parentZone.activate?.();
          this._syncActiveZoneEntities(parentZone);
        }
      }

      if (parentZone) {
        if (Array.isArray(opts.removeSpriteIds)) {
          for (const sid of opts.removeSpriteIds) {
            if (sid && typeof parentZone.removeSprite === 'function') {
              parentZone.removeSprite(sid);
            }
          }
          this._syncActiveZoneEntities(parentZone);
        }
        const avatar =
          parentZone.getSpriteById?.('avatar') ||
          this.spriteDict?.avatar ||
          this.avatarManager?.avatar ||
          null;
        if (avatar && Array.isArray(snapshot.avatarPos)) {
          const [ax, ay, az] = snapshot.avatarPos;
          if (Array.isArray(avatar.pos)) {
            avatar.pos[0] = ax;
            avatar.pos[1] = ay;
            avatar.pos[2] = az;
          } else if (avatar.pos && typeof avatar.pos === 'object') {
            avatar.pos.x = ax;
            avatar.pos.y = ay;
            avatar.pos.z = az;
          }
          if (snapshot.avatarFacing) {
            if (typeof avatar.setFacing === 'function') avatar.setFacing(snapshot.avatarFacing);
            else avatar.facing = snapshot.avatarFacing;
          }
        }
        if (snapshot.cameraTarget) {
          this._cameraTarget = snapshot.cameraTarget;
        }
        this._bindCameraForZone(parentZone);
      }

      if (subZoneId && subZoneId !== snapshot.zoneId && opts.disposeSubZone !== false) {
        this.removeZone(subZoneId);
      }

      const rawRestoreMode = opts.mode !== undefined ? opts.mode : snapshot.mode;
      const restoreMode =
        typeof rawRestoreMode === 'string' ? rawRestoreMode : rawRestoreMode?.name || null;
      if (restoreMode && this.modeManager?.set) {
        await this.modeManager.set(restoreMode, opts.modeParams);
      }
      this.engine?.inputManager?.flushTransientInput?.();

      this.engine?._callbackManager?.emit?.('zone:pop', {
        zoneId: snapshot.zoneId,
        disposedZoneId: subZoneId,
        depth: this._zoneStack.length,
      });
      return parentZone;
    };
    const next = (this._zoneTransitionQueue || Promise.resolve()).then(run);
    this._zoneTransitionQueue = next.catch(() => {});
    return next;
  };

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
        const cached = this.zoneDict[zoneId];
        this.currentZoneId = zoneId;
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
        if (cached.mode) {
          try {
            await cached.loadMode(cached.mode);
          } catch (e) {
            console.warn('cached zone mode load failed', e);
          }
        }
        return cached;
      }

      // Fetch Zone Remotely (allows for custom maps - with approved sprites / actions)
      let z = new Zone(zoneId, this);
      if (remotely) await z.loadRemote();
      else await z.load();
      z._active = true;

      // Audio + deactivate previous zones
      this._deactivateOtherZones(zoneId);
      if (z.audio) {
        z.audio.playAudio();
      }

      // add zone
      this.zoneDict[zoneId] = z;
      if (!this.zoneList.includes(z)) this.zoneList.push(z);
      this.currentZoneId = zoneId;
      this._syncActiveZoneEntities(z);
      this._bindCameraForZone(z);

      // Register portals, place avatar, attach behaviors
      try {
        const resolvedZoneJson = z.zoneJson || {};
        const portals = resolvedZoneJson.portals || z.portals;
        if (portals) {
          this.portalManager.registerPortals(zoneId, portals);
        }
        if (this.avatarManager.avatar && !z.spriteDict['avatar']) {
          this.avatarManager.placeInMap(zoneId);
        }
        const allObjects = [...(z.spriteList || []), ...(z.objectList || [])];
        const idIssues = this.behaviorManager.validateIds(allObjects);
        if (idIssues.length > 0) {
          console.warn(`World: ${idIssues.length} ID issues in ${zoneId}`, idIssues);
        }
        for (const obj of allObjects) {
          const def = obj._definition || obj;
          if (def.behaviors || def.scripts) {
            this.behaviorManager.attachBehaviors(obj, def);
          }
        }
      } catch (e) {
        console.warn('World: manager wiring failed for', zoneId, e);
      }

      // Sort for correct render order
      z.runWhenLoaded(this.sortZones);

      return z;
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

    if (useTransition) {
      const { effect = 'cross', duration = 500 } = transitionParams;
      await engine.renderManager.startTransition({ effect, direction: 'out', duration });
    }

    const result = await fn();

    if (useTransition) {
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
  _emitDialogUpdate = () => {
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('pixos:dialog-update', {
          detail: {
            message: this._pendingMessage || null,
            choice: this._pendingChoice || null,
          },
        })
      );
    }
  };

  /**
   * Sets a pending modal message safely: resolves any previously active message
   * so no awaiting script coroutine can ever hang, pushes the 'dialogue' focus lock,
   * and emits an immediate UI update.
   */
  setPendingMessage = entry => {
    const prev = this._pendingMessage;
    if (prev && prev !== entry && typeof prev.resolve === 'function') {
      this._pendingMessage = null;
      try {
        prev.resolve();
      } catch {
        // best-effort resolution of superseded message
      }
    }
    if (!entry) {
      this._pendingMessage = null;
      this.engine?.uiFocus?.pop?.('dialogue');
      this._emitDialogUpdate();
      return;
    }
    let resolved = false;
    const rawResolve = entry.resolve;
    const wrapped = {
      ...entry,
      resolve: () => {
        if (resolved) return;
        resolved = true;
        if (this._pendingMessage === wrapped) {
          this._pendingMessage = null;
          this.engine?.uiFocus?.pop?.('dialogue');
          this._emitDialogUpdate();
        }
        if (typeof rawResolve === 'function') rawResolve();
      },
    };
    this._pendingMessage = wrapped;
    this.engine?.uiFocus?.push?.('dialogue');
    this._emitDialogUpdate();
  };

  clearPendingMessage = () => {
    if (this._pendingMessage?.resolve) {
      this._pendingMessage.resolve();
    } else {
      this._pendingMessage = null;
      this.engine?.uiFocus?.pop?.('dialogue');
      this._emitDialogUpdate();
    }
  };

  /**
   * Sets a pending modal choice safely: resolves any previously active choice
   * with 0 so no awaiting script coroutine can ever hang, pushes the 'choice'
   * focus lock, and emits an immediate UI update.
   */
  setPendingChoice = entry => {
    const prev = this._pendingChoice;
    if (prev && prev !== entry && typeof prev.resolve === 'function') {
      this._pendingChoice = null;
      try {
        prev.resolve(0);
      } catch {
        // best-effort resolution of superseded choice
      }
    }
    if (!entry) {
      this._pendingChoice = null;
      this.engine?.uiFocus?.pop?.('choice');
      this._emitDialogUpdate();
      return;
    }
    let resolved = false;
    const rawResolve = entry.resolve;
    const wrapped = {
      ...entry,
      resolve: idx => {
        if (resolved) return;
        resolved = true;
        if (this._pendingChoice === wrapped) {
          this._pendingChoice = null;
          this.engine?.uiFocus?.pop?.('choice');
          this._emitDialogUpdate();
        }
        if (typeof rawResolve === 'function') rawResolve(idx);
      },
    };
    this._pendingChoice = wrapped;
    this.engine?.uiFocus?.push?.('choice');
    this._emitDialogUpdate();
  };

  clearPendingChoice = (index = 0) => {
    if (this._pendingChoice?.resolve) {
      this._pendingChoice.resolve(index);
    } else {
      this._pendingChoice = null;
      this.engine?.uiFocus?.pop?.('choice');
      this._emitDialogUpdate();
    }
  };

  /**
   * Process behavior hooks for all objects in active zones.
   * - onUpdate: every frame for objects with behaviors
   * - onInteract: when player presses interact near object (handled via input)
   * - onEnter/onExit: when avatar moves (tracked via position)
   */
  processBehaviorHooks = time => {
    if (this.engine?.isGameplayLocked?.()) return;
    const avatar = this.avatarManager?.avatar;
    if (!avatar) return;

    const zoneId = avatar.currentMap;
    const zone = this.zoneDict[zoneId];
    if (!zone) return;

    const ax = Math.round(avatar.pos?.[0] ?? avatar.pos?.x ?? 0);
    const ay = Math.round(avatar.pos?.[1] ?? avatar.pos?.y ?? 0);

    // Track avatar position for enter/exit detection
    const prevPos = this._lastAvatarPos || { x: ax, y: ay };
    const moved = prevPos.x !== ax || prevPos.y !== ay;
    this._lastAvatarPos = { x: ax, y: ay };

    const ctx = {
      world: this,
      avatar,
      showMessage: msg =>
        new Promise(resolve => {
          this.setPendingMessage({
            text: String(msg ?? ''),
            resolve,
          });
          if (!this._dialogUIActive) {
            this.clearPendingMessage();
          }
          debug('Behavior', msg);
        }),
      showDialog: opts =>
        new Promise(resolve => {
          const prompt = typeof opts === 'string' ? opts : opts?.prompt || opts?.text || '';
          const options = opts?.options || opts?.choices || ['OK'];
          this.setPendingChoice({
            prompt: String(prompt),
            options,
            resolve,
          });
          if (!this._dialogUIActive) {
            this.clearPendingChoice(0);
          }
          debug('Behavior Dialog', opts);
        }),
      giveItem: item => {
        if (avatar.inventory) avatar.inventory.push(item);
      },
      getPortal: id => this.portalManager.findPortal(zoneId, id),
      travelViaPortal: portal => this.avatarManager.travelViaPortal(portal),
      runScript: async (file, params) => this.runScript(file, params),
    };

    for (const obj of zone.spriteList || []) {
      if (!obj || obj.removed || obj.visible === false) continue;
      if (!obj.behaviors || Object.keys(obj.behaviors).length === 0) continue;
      if (!obj.scripts || Object.keys(obj.scripts).length === 0) {
        // Still process declarative behaviors
      }

      const ox = Math.round(obj.pos?.[0] || obj.pos?.x || 0);
      const oy = Math.round(obj.pos?.[1] || obj.pos?.y || 0);

      // onUpdate: every frame
      this.behaviorManager.triggerHook(obj, 'onUpdate', ctx).catch(e => {
        console.warn(`Behavior onUpdate failed for ${obj.id}:`, e);
      });

      // onEnter/onExit: if avatar moved
      if (moved) {
        const dist = Math.abs(ax - ox) + Math.abs(ay - oy);
        const wasNear = Math.abs(prevPos.x - ox) + Math.abs(prevPos.y - oy) <= 1;
        const isNear = dist <= 1;

        if (isNear && !wasNear) {
          this.behaviorManager.triggerHook(obj, 'onEnter', ctx).catch(e => {
            console.warn(`Behavior onEnter failed for ${obj.id}:`, e);
          });
        } else if (!isNear && wasNear) {
          this.behaviorManager.triggerHook(obj, 'onExit', ctx).catch(e => {
            console.warn(`Behavior onExit failed for ${obj.id}:`, e);
          });
        }
      }
    }

    // Check for portal triggers
    const portal = this.portalManager.getPortalAt(zoneId, ax, ay);
    if (portal && moved) {
      // Avoid re-triggering the portal we just arrived from
      const lastPortal = this._lastPortal;
      if (!lastPortal || lastPortal.id !== portal.id) {
        this._lastPortal = portal;
        this.engine?._callbackManager?.emit?.('portal:use', {
          zoneId,
          portalId: portal.id,
          targetMap: portal.targetMap || portal.targetZone || null,
        });
        this.avatarManager.travelViaPortal(portal).catch(e => {
          console.warn('Portal travel failed:', e);
        });
      }
    } else if (!portal) {
      this._lastPortal = null;
    }

    // Check for interact key (E) — trigger onInteract on nearby objects
    try {
      const gamepad = this.engine?.inputManager?.gamepad;
      if (gamepad && gamepad.keyPressed('interact')) {
        // Find nearest interactable object within 2 tiles
        let nearest = null;
        let nearestDist = 999;
        for (const obj of zone.spriteList || []) {
          if (!obj || obj.removed || obj.visible === false) continue;
          if (!obj.behaviors && !obj.scripts) continue;
          const ox = Math.round(obj.pos?.[0] || obj.pos?.x || 0);
          const oy = Math.round(obj.pos?.[1] || obj.pos?.y || 0);
          const dist = Math.abs(ax - ox) + Math.abs(ay - oy);
          if (dist <= 2 && dist < nearestDist) {
            nearest = obj;
            nearestDist = dist;
          }
        }
        if (nearest) {
          this.engine?._callbackManager?.emit?.('entity:interact', {
            zoneId,
            entityId: nearest.id,
            x: Math.round(nearest.pos?.[0] || nearest.pos?.x || 0),
            y: Math.round(nearest.pos?.[1] || nearest.pos?.y || 0),
          });
          this.behaviorManager.triggerHook(nearest, 'onInteract', ctx).catch(e => {
            console.warn(`Behavior onInteract failed for ${nearest.id}:`, e);
          });
        }
      }
    } catch (e) {
      // Input not available, skip
    }
  };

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
          console.warn('mode input handler error', e);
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
        console.error('World: failed to load menu event', error);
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
   * Executes tick outer.
   * @param {number} time - The current time.
   */
  tickOuter = time => {
    this.checkInput(time);
    this.eventList.sort((a, b) => {
      let dt = a.startTime - b.startTime;
      if (dt !== 0) return dt;
      return a.id > b.id ? 1 : -1;
    });
    let toRemove = [];
    this.eventList.forEach(event => {
      if (!event.loaded || event.startTime > time || (event.pausable && this.isPaused)) return;
      if (event.tick(time)) {
        toRemove.push(event);
        event.onComplete();
      }
    });
    toRemove.forEach(event => this.removeAction(event.id));
    if (this.tick && !this.isPaused) this.tick(time);
  };

  /**
   * Draws each zone.
   */
  draw = () => {
    const rm = this.engine.renderManager;
    const culler = rm && rm.frustumCuller;
    const isShadowPass = Boolean(rm?.isShadowPass);

    // Update camera based on mode (fixed/free/follow/scripted) and refresh view matrix
    // before frustum culling, zone rendering, and world-space particle rendering.
    if (!isShadowPass && rm && rm.camera) {
      if (typeof rm.camera.updateByMode === 'function') {
        rm.camera.updateByMode();
      }
      if (
        !this.engine._freecamActive &&
        !rm.camera._rigManaged &&
        typeof rm.camera.setCamera === 'function'
      ) {
        rm.camera.setCamera();
      }
    }

    // Update frustum from current camera matrices for culling (skip in shadow pass so
    // off-screen cliffs, buildings, and tall sprites still cast shadows into view)
    if (!isShadowPass && culler && rm.uProjMat && rm.camera && rm.camera.uViewMat) {
      culler.update(rm.uProjMat, rm.camera.uViewMat);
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

  /**
   * Executes a PixoScript (.pxs) file by path or name against the active cartridge/zone.
   * Resolves scripts from the active zone or cartridge zip (`scripts/`, `triggers/`, or exact path).
   * @param {string} scriptPath - Script path or name (with or without `.pxs`).
   * @param {object} [params={}] - Optional parameters exposed in script scope.
   * @returns {Promise<any>}
   */
  runScript = async (scriptPath, params = {}) => {
    if (!scriptPath || typeof scriptPath !== 'string') return undefined;
    const zone = this.currentZone;
    const avatar = this.avatarManager?.avatar || this.getAvatar?.() || null;
    const zip = this.spritz?.zip || null;

    let scriptContent = null;
    if (zone && typeof zone.getScript === 'function') {
      scriptContent = zone.getScript(scriptPath);
    }

    if (!scriptContent && zip && typeof zip.file === 'function') {
      const normalized = scriptPath.replace(/^\/+/, '');
      const withExt = normalized.endsWith('.pxs') ? normalized : `${normalized}.pxs`;
      const candidates = [
        normalized,
        withExt,
        `scripts/${normalized}`,
        `scripts/${withExt}`,
        `triggers/${normalized}`,
        `triggers/${withExt}`,
      ];
      for (const candidate of candidates) {
        const entry = zip.file(candidate);
        if (entry && typeof entry.async === 'function') {
          scriptContent = await entry.async('string');
          break;
        }
      }
    }

    if (!scriptContent) {
      console.warn(`[World] Script not found: ${scriptPath}`);
      return undefined;
    }

    const interpreter = new PixoScriptInterpreter(this.engine);
    interpreter.setScope({
      world: this,
      avatar,
      zone,
      _this: zone || this,
      params: params || {},
    });
    interpreter.initLibrary();
    if (zone && typeof zone._preloadScriptsIntoInterpreter === 'function' && zip) {
      await zone._preloadScriptsIntoInterpreter(zip, interpreter);
    }
    return interpreter.run(scriptContent);
  };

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
