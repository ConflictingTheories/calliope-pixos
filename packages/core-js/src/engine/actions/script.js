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

import { debug } from '@Engine/utils/debug-logger.js';

export default {
  /**
   * Initializes the instance.
   * @param {string} triggerId - Trigger ID.
   * @param {Object} zone - Zone.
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
   * @returns {*}
   */
  tick: function (time) {
    if (!this.loaded) return;
    if (this.completed) this.onCompleted();
    return this.completed; // loop
  },
};
