/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

export default {
  /**
   * Initialize Dialogue Object.
   * @param {*} greeting - Greeting.
   * @param {Object} [options] - Options.
   */
  init: function (greeting, options = {}) {
    this.engine = this.sprite.engine;
    this.greeting = greeting;
    this.options = options;
    this.completed = false;
  },
  /**
   * Update & Scroll.
   * @param {number} time - Time.
   * @returns {boolean}
   */
  tick: function (time) {
    if (!this.loaded) return;
    this.sprite.setGreeting(this.text);
    return true;
  },
};
