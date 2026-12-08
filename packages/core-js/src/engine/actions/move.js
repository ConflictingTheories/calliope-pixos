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

import { Vector, set, lerp } from '@Engine/utils/math/vector.js';
import { Direction } from '@Engine/utils/enums.js';

export default {
  init: function (from, to, length, zone) {
    this.zone = zone;
    this.from = new Vector(...from);
    this.to = new Vector(...to);
    this.facing = Direction.fromOffset([
      Math.round(this.to.x - this.from.x),
      Math.round(this.to.y - this.from.y),
    ]);
    this.length = length;
    this.spriteList = this.zone.spriteList.filter(
      sprite => sprite.pos.x === this.to.x && sprite.pos.y === this.to.y
    );
  },
  // move
  tick: function (time) {
    if (!this.loaded) return;
    // Set facing & ensure walk animation is active
    if (this.facing && this.facing != this.sprite.facing) this.sprite.setFacing(this.facing);
    if (this.sprite.currentAnimation !== 'walk' && this.sprite.animations?.walk) {
      this.sprite.setAnimation?.('walk');
    }
    this.sprite._lastMoveTime = time;
    // Transition & Move
    let endTime = this.startTime + this.length;
    let frac = (time - this.startTime) / this.length;
    if (time >= endTime) {
      this.sprite.pos.x = this.to.x;
      this.sprite.pos.y = this.to.y;
      let hx = this.sprite.pos.x + this.sprite.hotspotOffset.x;
      let hy = this.sprite.pos.y + this.sprite.hotspotOffset.y;
      this.sprite.pos.z = this.sprite.zone.getHeight(hx, hy);
      this.onStep();
      this.sprite.setAnimation?.(this.sprite.defaultAnimation || 'idle');
      return true;
    } else {
      this.sprite.pos.x = this.from.x + frac * (this.to.x - this.from.x);
      this.sprite.pos.y = this.from.y + frac * (this.to.y - this.from.y);
      let hx = this.sprite.pos.x + this.sprite.hotspotOffset.x;
      let hy = this.sprite.pos.y + this.sprite.hotspotOffset.y;
      this.sprite.pos.z = this.sprite.zone.getHeight(hx, hy);
      if (!this.sprite.animations?.walk) {
        let newFrame = Math.floor(frac * 4);
        if (newFrame != this.sprite.animFrame) this.sprite.setFrame(newFrame);
      }
    }
    return false;
  },
  // Trigger interactions in sprite when finished moving
  onStep: async function () {
    if (this.spriteList.length === 0) this.completed = true;
    await Promise.all(
      this.spriteList.map(async sprite => {
        return sprite.onStep ? await sprite.onStep(sprite, this.sprite) : null;
      })
    );
  },
};
