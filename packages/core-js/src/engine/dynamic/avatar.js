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

import { Vector } from '@Engine/utils/math/vector.js';
import Avatar from '@Engine/core/scene/avatar.js';
import PixoScriptInterpreter from '@Engine/scripting/PixoScriptInterpreter.js';
import { debug } from '@Engine/utils/debug-logger.js';

/**
 * DynamicAvatar - A dynamic avatar with JSON loading and Lua scripting support.
 */
export default class DynamicAvatar extends Avatar {
  /**
   * Creates an instance of DynamicAvatar.
   * @param {GLEngine} engine - The game engine instance.
   * @param {Object} json - The JSON configuration.
   * @param {Object} zip - The zip file data.
   */
  constructor(engine, json, zip) {
    // Initialize Sprite
    super(engine);
    /** @type {Object} */
    this.json = json;
    /** @type {Object} */
    this.zip = zip;
  }

  /**
   * Loads JSON properties into the object.
   * @returns {Promise<void>}
   */
  loadJson = async () => {
    // extended properties (child overrides parent)
    if (this.json.extends) {
      const mergeChildOverParent = (target, src) => {
        if (!src || typeof src !== 'object' || Array.isArray(src)) return target;
        const out = { ...target };
        for (const key of Object.keys(src)) {
          const val = src[key];
          if (
            val &&
            typeof val === 'object' &&
            !Array.isArray(val) &&
            out[key] &&
            typeof out[key] === 'object' &&
            !Array.isArray(out[key])
          ) {
            out[key] = mergeChildOverParent(out[key], val);
          } else {
            out[key] = val;
          }
        }
        return out;
      };
      const parents = await Promise.all(
        this.json.extends.map(async file => {
          return JSON.parse(await this.zip.file('sprites/' + file + '.json').async('string'));
        })
      );
      let base = {};
      for (const p of parents) base = mergeChildOverParent(base, p);
      this.json = mergeChildOverParent(base, this.json);
      this.json.extends = null;
    }
    // core properties
    this.update(this.json);
    this.src = this.json.src;
    this.portraitSrc = this.json.portraitSrc;
    this.sheetSize = this.json.sheetSize;
    this.tileSize = this.json.tileSize;
    this.state = this.json.state ?? 'intro';
    // Frames
    this.frames = this.json.frames;
    // Offsets (defensively default when omitted in v2/minimal sprite JSON)
    this.hotspotOffset = Array.isArray(this.json.hotspotOffset)
      ? new Vector(...this.json.hotspotOffset)
      : new Vector(0.5, 0.5, 0);
    this.drawOffset = {};
    if (Array.isArray(this.json.drawOffset)) {
      this.drawOffset = new Vector(...this.json.drawOffset);
    } else if (this.json.drawOffset && typeof this.json.drawOffset === 'object') {
      Object.keys(this.json.drawOffset).forEach(offset => {
        const val = this.json.drawOffset[offset];
        this.drawOffset[offset] = Array.isArray(val) ? new Vector(...val) : new Vector(0, 0, 0);
      });
    }
    // Should the camera follow the avatar?
    this.bindCamera = this.json.bindCamera;
    this.enableSpeech = this.json.enableSpeech; // speech bubble
  };

  /**
   * Handles selection interaction, with Lua scripting support.
   * @param {Object} _this - The context.
   * @param {Sprite} sprite - The sprite being selected.
   * @returns {Promise<any>}
   */
  onSelect = async (_this, sprite) => {
    if (!this.selectTrigger) {
      return;
    }

    // pass-through interaction
    if (this.selectTrigger === 'interact') {
      return await this.interact(this);
    }

    // lua scripting
    try {
      debug('DynamicAvatar', 'onSelect trigger', this.selectTrigger);
      let file = this.zip.file(`triggers/${this.selectTrigger}.pxs`);
      if (!file) file = this.zip.file(`scripts/${this.selectTrigger}.pxs`);
      if (!file) throw new Error('No Lua Script Found');

      let luaScript = await file.async('string');
      debug('DynamicAvatar', 'trigger lua statement', luaScript);

      let interpreter = new PixoScriptInterpreter(this.engine);
      interpreter.setScope({ _this: _this, zone: sprite.zone, subject: sprite });
      interpreter.initLibrary();
      interpreter.run('print("hello world lua")');

      return await interpreter.run(luaScript);
    } catch (e) {
      debug('DynamicAvatar', 'no lua script found', e.message);
    }
  };
}
