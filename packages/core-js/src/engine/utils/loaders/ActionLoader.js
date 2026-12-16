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

import { debug } from '../debugLogger.js';
import Action from '@Engine/core/queue/Action.js';

/**
 * Loads and configures built-in Action instances.
 */
export class ActionLoader {
  /**
   * Loads and configures a new Action instance.
   * @param {import('@Engine/core/index.js').default} engine - Engine.
   * @param {string} type - Action type name.
   * @param {Array} args - Action arguments.
   * @param {import('@Engine/core/scene/Sprite.js').default} sprite - Target sprite.
   * @param {Function} [callback] - Completion callback.
   * @returns {Promise<Action|null>}
   */
  static async load(engine, type, args, sprite, callback) {
    debug('Loader', 'Loading Action: ' + type);

    const time = Date.now();
    const id = `${sprite.id}-${type}-${time}`;
    const instance = new Action(type, sprite, callback);

    let actionModule;
    try {
      actionModule = await import('../../actions/' + type + '.js');
    } catch (_err) {
      debug('Loader', 'No built-in action module for: ' + type);
      return null;
    }

    Object.assign(instance, actionModule.default);
    instance.templateLoaded = true;
    instance.configure(type, sprite, id, time, args);
    await instance.onLoad(args);

    debug('Loader', 'Ending load Action: ' + type);
    return instance;
  }
}
