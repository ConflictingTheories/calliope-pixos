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
import { Direction } from '@Engine/utils/enums.js';

export default {
  /**
   * Initializes the instance.
   * @param {*} from - From.
   * @param {*} facing - Facing.
   * @param {World} world - World.
   * @returns {Promise<void>}
   */
  init: async function (from, facing, world) {
    this.world = world;
    this.from = new Vector(...from);
    this.facing = facing;
    this.offset = Direction.toOffset(facing);
    this.lastKey = 0;
    this.completed = false;
    // Determine Tile
    this.to = [from[0] + this.offset[0], from[1] + this.offset[1]];
    // Check for Sprites at that point
    this.zone = world.zoneContaining(...this.to);
    if (!this.zone) {
      this.completed = true;
      return;
    }
    // Trigger interaction on Sprite
    this.spriteList = this.zone.spriteList.filter(
      sprite => sprite.pos.x === this.to[0] && sprite.pos.y === this.to[1]
    );
    this.objectList = this.zone.objectList.filter(
      object => object.pos.x === this.to[0] && object.pos.y === this.to[1]
    );
    // -- pass through reference to "finish()" callback
    this.finish = this.finish.bind(this);
    // Trigger
    this.interact();
  },
  /**
   * Trigger interactions in sprites.
   * @returns {Promise<void>}
   */
  interact: async function () {
    if (this.spriteList.length === 0 && this.objectList.length === 0) {
      this.completed = true;
      return;
    }
    try {
      // objects
      await Promise.all(
        this.objectList.map(async object => {
          let faceChange = object.faceDir(Direction.reverse(this.facing));
          if (faceChange) {
            object.addAction(faceChange); // face towards avatar
          }
          return object.interact
            ? await this.zone.objectDict[object.id].interact(this.sprite, this.finish)
            : null;
        })
      );
      // sprite
      await Promise.all(
        this.spriteList.map(async sprite => {
          let faceChange = sprite.faceDir(Direction.reverse(this.facing));
          if (faceChange) {
            sprite.addAction(faceChange); // face towards avatar
          }
          return sprite.interact
            ? await this.zone.spriteDict[sprite.id].interact(this.sprite, this.finish)
            : null;
        })
      );
    } finally {
      this.completed = true;
    }
  },
  /**
   * Callback to clear interaction.
   * @param {Object} result - Result.
   */
  finish: function (result) {
    if (result) this.completed = true;
  },
  /**
   * check input and completion.
   * @param {number} time - Time.
   * @returns {*}
   */
  tick: function (time) {
    if (!this.loaded) return;
    this.checkInput(time);
    return this.completed; // loop
  },
  /**
   * Handle Keyboard.
   * @param {number} time - Time.
   * @returns {*|null}
   */
  checkInput: function (time) {
    if (time > this.lastKey + Math.max(Number(this.length) || 0, 200)) {
      switch (this.sprite.engine.inputManager.keyboard.lastPressed('q')) {
        // close dialogue on q key press
        case 'q':
          // Needs to Cancel the Interaction on the Affected Sprite as well
          this.completed = true; // toggle
          break;
        default:
          this.lastKey = performance.now();
          return null;
      }
    }
    // gamepad
    if (this.sprite.engine.inputManager.gamepad.keyPressed('a')) {
      this.completed = true;
    }
  },
};
