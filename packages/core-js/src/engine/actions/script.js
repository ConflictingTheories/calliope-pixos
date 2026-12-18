/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { debug } from '@Engine/utils/debugLogger.js';

export default {
  /**
   * Initializes the instance.
   * @param {string} triggerId - Trigger ID.
   * @param {Zone} zone - Zone.
   * @param {Function} [onCompleted] - On completed.
   */
  init: function (triggerId, zone, onCompleted = null) {
    this.zone = zone;
    this.world = zone.world;
    this.lastKey = 0;
    this.completed = false;
    this.onCompleted = () => debug('Script', 'script finished');
    if (onCompleted) this.onCompleted = onCompleted;
    // Determine Tile
    this.triggerId = triggerId;
    // Trigger
    this.triggerScript();
  },
  /**
   * Trigger interactions in sprites.
   */
  triggerScript: function () {
    if (!this.triggerId) this.completed = true;
    Promise.all(
      this.zone.scripts
        .filter(x => x.id === this.triggerId)
        .map(async x => await x.trigger.call(this.zone))
    ).then(() => {
      this.completed = true;
    });
  },
  /**
   * check input and completion.
   * @param {number} time - Time.
   */
  tick: function (time) {
    if (!this.loaded) return;
    if (this.completed) this.onCompleted();
    return this.completed; // loop
  },
};
