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

import * as JSZip from 'jszip';

import fs from '@Engine/shaders/fs.js';
import vs from '@Engine/shaders/vs.js';
import World from '@Engine/core/scene/World.js';
import { debug } from '@Engine/utils/debugLogger.js';
import { migrateManifest } from 'pixospritz-specs/migrations';
import { validateManifest } from 'pixospritz-specs/validator';
import { createAvatarDoc } from 'pixospritz-specs/byoc';

const START_MENU_WIDTH = 150;
const START_MENU_HEIGHT = 75;
const START_MENU_OFFSET_Y = 50;
const START_MENU_COLOURS = Object.freeze({
  top: '#333',
  bottom: '#777',
  background: '#999',
});

/**
 * Represents a runnable PixoSpritz game instance managing its shaders,
 * world, manifest lifecycle, avatar I/O, and input forwarding.
 */
export default class Spritz {
  /**
   * Spritz represent an individual PixoSpritz
   * @returns
   */
  constructor() {
    this.shaders = {
      fs: fs(),
      vs: vs(),
    };
    // Optional custom effect shaders registered on RenderManager.init();
    // runtime post-processing effects are managed via RenderManager.effectManager.
    this.effects = {};
    this.effectPrograms = {};
    this.engine = null;
    this.world = null;
    this.zip = null;
    this.loaded = false;
  }

  /**
   * Init Spritz
   * @param {*} engine
   */
  init = async engine => {
    this.engine = engine;
    const world = new World(this, 'spritz');
    this.world = world;
    world.zoneList.forEach(z => z.runWhenLoaded(() => debug('Spritz', 'loading...done')));

    const { width, height } = engine.screenSize();
    world.startMenu({
      start: {
        text: 'Start Game',
        prompt: 'Please press the button to start...',
        x: width / 2 - START_MENU_WIDTH / 2,
        y: height / 2 - START_MENU_OFFSET_Y,
        w: START_MENU_WIDTH,
        h: START_MENU_HEIGHT,
        quittable: false,
        colours: START_MENU_COLOURS,
        onOpen: () => {
          this.isPaused = true;
        },
        trigger: menu => {
          // Unpause Gameplay
          menu.world.isPaused = false;
          // Exit Menu
          menu.completed = true;
        },
      },
    });
  };

  /**
   * Load a spritz manifest from a remote URL.
   * Validates and migrates the manifest via pixospritz-specs (v1.2.0),
   * then loads canonical `initialZones` (or `maps` entries).
   * @param {string} src - URL to the manifest JSON
   * @returns {Promise<object>} The validated & migrated manifest
   */
  loadSpritzManifest = async src => {
    const world = this.world;
    if (!world) {
      throw new Error('loadSpritzManifest: world not initialized. Call init() first.');
    }

    const response = await fetch(src);
    if (!response.ok) {
      throw new Error(`loadSpritzManifest: failed to fetch ${src} (${response.status})`);
    }

    const rawManifest = await response.json();

    const { manifest } = migrateManifest(rawManifest);
    const validation = validateManifest(manifest);
    const errors = validation.issues.filter(i => i.severity === 'error');
    if (errors.length > 0) {
      throw new Error(
        `loadSpritzManifest: invalid spritz manifest (${errors.map(e => e.message).join('; ')})`
      );
    }

    this.manifest = manifest;
    this.engine?.menuManager?.registerManifestMenus?.(manifest.menus);

    const initialZones =
      Array.isArray(manifest.initialZones) && manifest.initialZones.length > 0
        ? manifest.initialZones
        : Object.keys(manifest.maps || {});

    for (const zoneId of initialZones) {
      if (zoneId) {
        await world.loadZone(zoneId, true);
      }
    }

    return manifest;
  };

  /**
   * Load an avatar from a remote URL and add it to a zone.
   * @param {string} src - URL to the avatar JSON
   * @param {string} zoneId - ID of the zone to add the avatar to
   * @returns {Promise<object>} The created avatar
   */
  loadAvatar = async (src, zoneId) => {
    const world = this.world;
    if (!world) {
      throw new Error('loadAvatar: world not initialized. Call init() first.');
    }

    const response = await fetch(src);
    if (!response.ok) {
      throw new Error(`loadAvatar: failed to fetch ${src} (${response.status})`);
    }

    const avatarData = await response.json();

    // Ensure the target zone is loaded
    if (zoneId && !world.zoneDict[zoneId]) {
      await world.loadZone(zoneId, true);
    }

    const avatar = world.createAvatar(avatarData);
    if (!avatar) {
      throw new Error('loadAvatar: failed to create avatar from data');
    }

    return avatar;
  };

  /**
   * Export the current player avatar as a canonical `.pxa` Universal Avatar bundle
   * via `engine.avatarBundleManager` (CJ-02).
   * @returns {Promise<Uint8Array>} The exported `.pxa` archive bytes
   */
  exportAvatar = async (filename = 'avatar.pxa') => {
    const world = this.world;
    if (!world) {
      throw new Error('exportAvatar: world not initialized. Call init() first.');
    }

    let bytes = null;
    const bundleMgr = this.engine?.avatarBundleManager;
    if (bundleMgr && bundleMgr.avatarDoc && typeof bundleMgr.exportToBytes === 'function') {
      bytes = await bundleMgr.exportToBytes();
    } else {
      const avatar =
        world.avatarManager && world.avatarManager.getAvatar
          ? world.avatarManager.getAvatar()
          : world.playerAvatar || null;

      if (!avatar) {
        throw new Error('exportAvatar: no avatar to export');
      }

      const avatarData =
        typeof avatar.serialize === 'function'
          ? avatar.serialize()
          : {
              id: avatar.id || 'avatar',
              name: avatar.name || avatar.id || 'Avatar',
              sprite: avatar.spriteId || avatar.sprite || 'sprites/avatar.json',
            };
      const doc = createAvatarDoc({
        id: avatarData.id || 'avatar',
        name: avatarData.name || 'Avatar',
        sprite: avatarData.sprite,
        stats: avatarData.stats,
      });
      const zip = new JSZip();
      zip.file('avatar.json', JSON.stringify(doc, null, 2));
      bytes = await zip.generateAsync({ type: 'uint8array' });
    }

    if (typeof document !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL) {
      const blob = new Blob([bytes], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || 'avatar.pxa';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    return bytes;
  };

  /**
   * Logic Update Loop (events)
   * @param {number} now
   */
  update = now => {
    // Build
    this.world?.tickOuter(now);
  };

  /**
   * Render Loop
   * @param {*} engine
   * @param {number} now
   */
  render = (engine, now) => {
    // Draw Frame
    this.world?.draw(engine);
  };

  /**
   * Keyboard event handler for Spritz
   * @param {*} e
   */
  onKeyEvent = e => {
    const kb = this.engine?.inputManager?.keyboard;
    if (!kb) return;
    if (e.type === 'keydown') {
      kb.onKeyDown(e);
    } else kb.onKeyUp(e);
  };

  /**
   * Mobile Touch event handler for Spritz
   * @param {*} e
   */
  onTouchEvent = e => {
    const gp = this.engine?.inputManager?.gamepad;
    if (gp && typeof gp.listen === 'function') {
      try {
        gp.listen(e);
      } catch (err) {
        console.warn('touchHandler error', err);
      }
    }
  };
}
