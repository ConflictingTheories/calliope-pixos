/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */
/**
 * Loadable - Base class for objects that can be loaded asynchronously, with support for queuing actions until loaded.
 */
export default class Loadable {
  /**
   * Runs an action immediately if loaded, otherwise adds it to the onLoadActions queue.
   * @param {Function} action - The action to run or queue.
   */
  runWhenLoaded(action) {
    if (this.loaded) action();
    else this.onLoadActions.add(action);
  }

  /**
   * Updates the object by assigning new properties.
   * @param {*} data - The data object to merge into this instance.
   */
  update(data) {
    Object.assign(this, data);
  }
}
