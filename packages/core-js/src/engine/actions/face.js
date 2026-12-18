/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

export default {
  /**
   * Initializes the instance.
   * @param {*} facing - Facing.
   */
  init: function (facing) {
    this.facing = facing;
  },
  /**
   * Advances by one tick.
   * @param {number} time - Time.
   * @returns {boolean}
   */
  tick: function (time) {
    if (this.facing && this.facing !== this.sprite.facing) this.sprite.setFacing(this.facing);
    return true;
  },
};
