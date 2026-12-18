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

import { debug } from '../debugLogger.js';
import DynamicAvatar from '@Engine/dynamic/avatar.js';
import DynamicSprite from '@Engine/dynamic/sprite.js';
import DynamicAnimatedSprite from '@Engine/dynamic/animatedSprite.js';
import DynamicAnimatedTile from '@Engine/dynamic/animatedTile.js';
import RemotePackage from '../RemotePackage.js';

// Helps Loads New Sprite Instance
/**
 * SpriteLoader class.
 */
export class SpriteLoader {
  /**
   * Creates a new SpriteLoader instance.
   * @param {GLEngine} engine - Engine.
   */
  constructor(engine) {
    this.engine = engine;
    this.definitions = [];
    this.instances = {};
  }

  /**
   * Loads the resource.
   * @param {string} type - Type.
   * @param {string} _spritzName - Spritz name.
   * @param {Function} afterLoad - After load.
   * @param {Function} runConfigure - Run configure.
   * @returns {Promise<*>}
   */
  async load(type, _spritzName, afterLoad, runConfigure) {
    debug('Loader', 'loading sprite from package: ' + type);
    const response = await RemotePackage.file(`sprites/${type}.json`).async('string');
    const json = JSON.parse(response);
    if (!this.instances[type]) {
      this.instances[type] = [];
    }
    const instances = this.instances[type];

    let instance;
    switch (json.type) {
      case 'animated-sprite':
        instance = new DynamicAnimatedSprite(this.engine, json, RemotePackage);
        break;
      case 'animated-tile':
        instance = new DynamicAnimatedTile(this.engine, json, RemotePackage);
        break;
      case 'avatar':
        instance = new DynamicAvatar(this.engine, json, RemotePackage);
        break;
      default:
        instance = new DynamicSprite(this.engine, json, RemotePackage);
        break;
    }

    await instance.loadJson();
    instance.templateLoaded = true;
    if (runConfigure) await runConfigure(instance);
    if (afterLoad) await afterLoad(instance);
    instances.push(instance);
    return instance;
  }

  /**
   * Load Sprite.
   * @param {JSZip} zip - ZIP.
   * @param {string} type - Type.
   * @param {string} spritzName - Spritz name.
   * @returns {Promise<Record<string, any>>}
   */
  async loadFromZip(zip, type, spritzName) {
    debug('Loader', 'loading sprite from zip: ' + type + ' for ' + spritzName);
    let afterLoad = arguments[3];
    let runConfigure = arguments[4];
    if (!this.instances[type]) {
      this.instances[type] = [];
    }
    // New Instance
    let json = null;
    try {
      const spriteFile = zip.file(`sprites/${type}.json`);
      if (!spriteFile) {
        console.warn(`[SpriteLoader] Missing sprite definition in archive: sprites/${type}.json`);
        return null;
      }
      json = JSON.parse(await spriteFile.async('string'));
    } catch (e) {
      console.error(`[SpriteLoader] Failed to parse sprites/${type}.json:`, e);
      return null;
    }
    let instance = {};
    switch (json.type) {
      case 'animated-sprite':
        instance = new DynamicAnimatedSprite(this.engine, json, zip);
        await instance.loadJson();
        break;
      case 'animated-tile':
        instance = new DynamicAnimatedTile(this.engine, json, zip);
        await instance.loadJson();
        break;
      case 'avatar':
        instance = new DynamicAvatar(this.engine, json, zip);
        await instance.loadJson();
        break;
      default:
        instance = new DynamicSprite(this.engine, json, zip);
        await instance.loadJson();
        break;
    }
    instance.templateLoaded = true;
    // Update Existing
    this.instances[type].forEach(async function (instance) {
      if (instance.afterLoad) await instance.afterLoad(instance.instance);
    });
    // Configure if needed
    if (runConfigure) await runConfigure(instance);
    // once loaded
    if (afterLoad) {
      if (instance.templateLoaded) await afterLoad(instance);
      else this.instances[type].push({ instance, afterLoad });
    }

    return instance;
  }
}
