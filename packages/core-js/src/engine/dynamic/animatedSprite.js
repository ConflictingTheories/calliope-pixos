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

import DynamicSprite from '@Engine/dynamic/sprite.js';
import { Direction } from '@Engine/utils/enums.js';

/**
 * DynamicAnimatedSprite - A dynamic sprite with animation capabilities.
 */
export default class DynamicAnimatedSprite extends DynamicSprite {
  /**
   * Creates an instance of DynamicAnimatedSprite.
   * @param {GLEngine} engine - The game engine instance.
   * @param {Object} json - The JSON configuration.
   * @param {Object} zip - The zip file data.
   */
  constructor(engine, json, zip) {
    // Initialize Sprite
    super(engine, json, zip);
  }

  /**
   * Initializes the animated sprite, setting up framerate.
   */
  init = () => {
    // Initialize timing variables for animation loop
    this.lastTime = 0;
    this.accumTime = 0;
    // frameTime = milliseconds per frame. Default: 120ms
    this.frameTime = this.json.frameTime ?? 120;
    this._isV2 = Boolean(this.json.formatVersion >= 2 || this.json.animations || this.animations);
    if (this.json.defaultAnimation) {
      this.defaultAnimation = this.json.defaultAnimation;
      this.currentAnimation = this.json.defaultAnimation;
    }
    if (this._isV2) {
      // V2 multi-pose sprites play continuously without artificial 1-4s idle stalls
      this.triggerTime = this.json.triggerTime ?? 0;
    } else if (this.json.randomJitter) {
      this.triggerTime = this.json.triggerTime + Math.floor(Math.random() * this.json.randomJitter);
    } else {
      this.triggerTime = this.json.triggerTime ?? 1000;
    }
  };

  /**
   * Animates the sprite on ticks.
   * @param {number} time - The current time.
   */
  tick = time => {
    // Sprite.tickOuter already advances v2 animation timelines; skip duplicate ticking here.
    if (this._isV2) return;
    if (this.lastTime === 0) {
      this.lastTime = time;
      return;
    }
    const { frames, anim } = this._resolveAnimationFrames
      ? this._resolveAnimationFrames()
      : {
          frames:
            this.frames[
              Direction.spriteSequence(this.facing, this.engine.renderManager.camera.cameraDir)
            ] ?? this.frames['N'],
          anim: null,
        };

    const effectiveFrameTime = anim?.frameTime ?? this.frameTime;
    const isLooping =
      this._animLoopOverride !== null
        ? this._animLoopOverride
        : anim?.loop !== undefined
          ? anim.loop
          : true;

    this.accumTime += time - this.lastTime;
    const waitTrigger = !this._isV2 && this.animFrame === 0 && this.accumTime < this.triggerTime;
    if (this.accumTime < effectiveFrameTime || waitTrigger) {
      this.lastTime = time;
      return;
    }

    const maxFrame = Math.max(0, (frames?.length || 1) - 1);

    if (this.animFrame >= maxFrame) {
      if (isLooping) {
        this.setFrame(0);
        if (!this._isV2) {
          this.triggerTime = 1000 + Math.floor(Math.random() * 4000);
        }
      } else {
        const cb = this._animCallback;
        this._animCallback = null;
        this._animLoopOverride = null;
        this.playAnimation(this.defaultAnimation || 'idle');
        if (cb) cb(this);
      }
    } else {
      const nextFrame = this.animFrame + 1;
      this.setFrame(nextFrame);
      const evt = anim?.events?.[String(nextFrame)];
      if (evt && typeof this.onAnimationEvent === 'function') {
        this.onAnimationEvent(evt, nextFrame);
      }
    }
    this.accumTime = 0;
    this.lastTime = time;
  };
}
