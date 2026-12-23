/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import DynamicSprite from '@Engine/dynamic/sprite.js';

/**
 * DynamicAnimatedSprite - A dynamic sprite with animation capabilities.
 * Animation playback is driven canonically by `Sprite.tickOuter` (Sprite Schema v2).
 */
export default class DynamicAnimatedSprite extends DynamicSprite {
  /**
   * Creates an instance of DynamicAnimatedSprite.
   * @param {GLEngine} engine - The game engine instance.
   * @param {Object} json - The JSON configuration.
   * @param {JSZip} zip - The zip file data.
   */
  constructor(engine, json, zip) {
    super(engine, json, zip);
  }

  /**
   * Initializes the animated sprite, setting up framerate and default animation.
   */
  init = () => {
    this.lastTime = 0;
    this.accumTime = 0;
    this.frameTime = this.json.frameTime ?? 120;
    if (this.json.defaultAnimation) {
      this.defaultAnimation = this.json.defaultAnimation;
      this.currentAnimation = this.json.defaultAnimation;
    }
    this.triggerTime = this.json.triggerTime ?? 0;
  };
}
