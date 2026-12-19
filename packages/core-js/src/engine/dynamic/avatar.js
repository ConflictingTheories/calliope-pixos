/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import Avatar from '@Engine/core/scene/Avatar.js';
import {
  resolveExtendsFromZip,
  parseSpriteOffsets,
  runZipTriggerScript,
} from '@Engine/utils/extendsMerge.js';

/**
 * DynamicAvatar - A dynamic avatar with JSON loading and Lua scripting support.
 */
export default class DynamicAvatar extends Avatar {
  /**
   * Creates an instance of DynamicAvatar.
   * @param {GLEngine} engine - The game engine instance.
   * @param {Object} json - The JSON configuration.
   * @param {JSZip} zip - The zip file data.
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
    this.json = await resolveExtendsFromZip(this.json, this.zip, file => `sprites/${file}.json`);
    // core properties
    this.update(this.json);
    this.src = this.json.src;
    this.portraitSrc = this.json.portraitSrc;
    this.sheetSize = this.json.sheetSize;
    this.tileSize = this.json.tileSize;
    this.state = this.json.state ?? 'intro';
    // Frames & offsets
    this.frames = this.json.frames;
    const { hotspotOffset, drawOffset } = parseSpriteOffsets(this.json);
    this.hotspotOffset = hotspotOffset;
    this.drawOffset = drawOffset;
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
    if (!this.selectTrigger) return;
    if (this.selectTrigger === 'interact') {
      return await this.interact(this);
    }
    return await runZipTriggerScript(
      this.engine,
      this.zip,
      this.selectTrigger,
      { _this, zone: sprite.zone, subject: sprite },
      'DynamicAvatar'
    );
  };
}
