/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { debug, debugWarn, debugError } from '../debugLogger.js';
import DynamicAvatar from '@Engine/dynamic/avatar.js';
import DynamicSprite from '@Engine/dynamic/sprite.js';
import DynamicAnimatedSprite from '@Engine/dynamic/animatedSprite.js';
import DynamicAnimatedTile from '@Engine/dynamic/animatedTile.js';
import RemotePackage from '../RemotePackage.js';

/**
 * SpriteLoader - Loads dynamic sprite, animated sprite, animated tile, and avatar instances
 * from either a remote package or an in-memory ZIP archive.
 */
export class SpriteLoader {
  /**
   * @param {import('../../core/index.js').default} engine
   */
  constructor(engine) {
    this.engine = engine;
    this.definitions = [];
    this.instances = {};
  }

  /**
   * Instantiates the appropriate Dynamic* class for a parsed sprite JSON descriptor.
   * @private
   */
  _instantiate(json, source) {
    switch (json?.type) {
      case 'animated-sprite':
        return new DynamicAnimatedSprite(this.engine, json, source);
      case 'animated-tile':
        return new DynamicAnimatedTile(this.engine, json, source);
      case 'avatar':
        return new DynamicAvatar(this.engine, json, source);
      default:
        return new DynamicSprite(this.engine, json, source);
    }
  }

  /**
   * Loads a sprite definition from the active RemotePackage.
   * @param {string} type
   * @param {string} _spritzName
   * @param {Function} [afterLoad]
   * @param {Function} [runConfigure]
   * @returns {Promise<object>}
   */
  async load(type, _spritzName, afterLoad, runConfigure) {
    debug('Loader', 'loading sprite from package: ' + type);
    const response = await RemotePackage.file(`sprites/${type}.json`).async('string');
    const json = JSON.parse(response);
    if (!this.instances[type]) this.instances[type] = [];
    const instance = this._instantiate(json, RemotePackage);
    await instance.loadJson();
    instance.templateLoaded = true;
    if (runConfigure) await runConfigure(instance);
    if (afterLoad) await afterLoad(instance);
    this.instances[type].push(instance);
    return instance;
  }

  /**
   * Loads a sprite definition from a JSZip-compatible archive.
   * @param {object} zip
   * @param {string} type
   * @param {string} spritzName
   * @param {Function} [afterLoad]
   * @param {Function} [runConfigure]
   * @returns {Promise<object|null>}
   */
  async loadFromZip(zip, type, spritzName, afterLoad, runConfigure) {
    debug('Loader', 'loading sprite from zip: ' + type + ' for ' + spritzName);
    if (!this.instances[type]) this.instances[type] = [];
    let json = null;
    try {
      const spriteFile = zip.file(`sprites/${type}.json`);
      if (!spriteFile) {
        debugWarn(
          'SpriteLoader',
          `[SpriteLoader] Missing sprite definition in archive: sprites/${type}.json`
        );
        return null;
      }
      json = JSON.parse(await spriteFile.async('string'));
    } catch (e) {
      debugError('SpriteLoader', `[SpriteLoader] Failed to parse sprites/${type}.json:`, e);
      return null;
    }
    const instance = this._instantiate(json, zip);
    await instance.loadJson();
    instance.templateLoaded = true;
    if (runConfigure) await runConfigure(instance);
    if (afterLoad) await afterLoad(instance);
    this.instances[type].push(instance);
    return instance;
  }
}
