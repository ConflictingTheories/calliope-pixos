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

import Event from '@Engine/core/queue/Event.js';

const EVENT_LOADERS = {
  camera: () => import('@Engine/events/camera.js'),
  menu: () => import('@Engine/events/menu.js'),
};

/**
 * Loads and configures built-in Event instances.
 */
export class EventLoader {
  /**
   * Loads and configures a new Event instance.
   * @param {import('@Engine/core/index.js').default} engine - Engine.
   * @param {string} type - Event type name.
   * @param {Array} args - Event arguments.
   * @param {import('@Engine/core/scene/World.js').default} world - World instance.
   * @param {Function} [callback] - Completion callback.
   * @returns {Promise<Event>}
   */
  static async load(engine, type, args, world, callback) {
    const loader = Object.prototype.hasOwnProperty.call(EVENT_LOADERS, type)
      ? EVENT_LOADERS[type]
      : null;
    if (!loader) {
      throw new Error(`No built-in event module for: ${type}`);
    }

    const mod = await loader();
    const eventDef = mod?.default ?? mod;
    const time = Date.now();
    const id = `${world.id}-${type}-${time}`;
    const instance = new Event(type, world, callback);
    Object.assign(instance, eventDef);
    instance.templateLoaded = true;
    instance.configure(type, world, id, time, args);
    await instance.onLoad(args);
    return instance;
  }
}
