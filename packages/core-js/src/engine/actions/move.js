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
   * @param {*} to - To.
   * @param {number} length - Length.
   * @param {Object} zone - Zone.
   */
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
  /**
   * move.
   * @param {number} time - Time.
   * @returns {boolean}
   */
  tick: function (time) {
    if (!this.loaded) return;
    // Set facing & ensure walk animation is active
    if (this.facing && this.facing !== this.sprite.facing) this.sprite.setFacing(this.facing);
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
      let refZ = this.sprite.pos.z;
      if (this.sprite.zone?.getCellAttribute) {
        const fromLocalX = Math.floor(this.from.x) - (this.sprite.zone.bounds?.[0] ?? 0);
        const fromLocalY = Math.floor(this.from.y) - (this.sprite.zone.bounds?.[1] ?? 0);
        const fromAttr = this.sprite.zone.getCellAttribute(fromLocalX, fromLocalY);
        if (
          (fromAttr?.elevationType === 'stairs' || fromAttr?.elevationType === 'ladder') &&
          typeof fromAttr.upperZ === 'number'
        ) {
          const stepDx = Math.round(this.to.x - this.from.x);
          const stepDy = Math.round(this.to.y - this.from.y);
          const dir = String(fromAttr.stairsDir || 'N').toUpperCase();
          const climbedOut =
            (dir === 'N' && stepDy > 0) ||
            (dir === 'S' && stepDy < 0) ||
            (dir === 'E' && stepDx > 0) ||
            (dir === 'W' && stepDx < 0);
          if (climbedOut) {
            refZ = Math.max(refZ, fromAttr.upperZ);
          }
        }
      }
      this.sprite.pos.z = this.sprite.zone.getHeight(hx, hy, refZ);
      this.onStep();
      this.sprite.setAnimation?.(this.sprite.defaultAnimation || 'idle');
      return true;
    } else {
      this.sprite.pos.x = this.from.x + frac * (this.to.x - this.from.x);
      this.sprite.pos.y = this.from.y + frac * (this.to.y - this.from.y);
      let hx = this.sprite.pos.x + this.sprite.hotspotOffset.x;
      let hy = this.sprite.pos.y + this.sprite.hotspotOffset.y;
      this.sprite.pos.z = this.sprite.zone.getHeight(hx, hy, this.sprite.pos.z);
      if (!this.sprite.animations?.walk) {
        let newFrame = Math.floor(frac * 4);
        if (newFrame !== this.sprite.animFrame) this.sprite.setFrame(newFrame);
      }
    }
    return false;
  },
  /**
   * Trigger interactions in sprite when finished moving.
   * @returns {Promise<void>}
   */
  onStep: async function () {
    if (this.spriteList.length === 0) this.completed = true;
    await Promise.all(
      this.spriteList.map(async sprite => {
        return sprite.onStep ? await sprite.onStep(sprite, this.sprite) : null;
      })
    );
  },
};
