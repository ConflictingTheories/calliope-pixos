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

const ACTION_LOADERS = {
  animate: () => import('@Engine/actions/animate.js'),
  changezone: () => import('@Engine/actions/changezone.js'),
  dialogue: () => import('@Engine/actions/dialogue.js'),
  face: () => import('@Engine/actions/face.js'),
  greeting: () => import('@Engine/actions/greeting.js'),
  interact: () => import('@Engine/actions/interact.js'),
  move: () => import('@Engine/actions/move.js'),
  patrol: () => import('@Engine/actions/patrol.js'),
  prompt: () => import('@Engine/actions/prompt.js'),
  script: () => import('@Engine/actions/script.js'),
};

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

    const loader = Object.prototype.hasOwnProperty.call(ACTION_LOADERS, type)
      ? ACTION_LOADERS[type]
      : null;
    if (!loader) {
      debug('Loader', 'No built-in action module for: ' + type);
      return null;
    }

    const mod = await loader();
    const actionDef = mod?.default ?? mod;
    const time = Date.now();
    const id = `${sprite.id}-${type}-${time}`;
    const instance = new Action(type, sprite, callback);

    Object.assign(instance, actionDef);
    instance.templateLoaded = true;
    instance.configure(type, sprite, id, time, args);
    await instance.onLoad(args);

    debug('Loader', 'Ending load Action: ' + type);
    return instance;
  }
}
