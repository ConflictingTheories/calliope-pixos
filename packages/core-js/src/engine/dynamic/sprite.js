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
import { ActionLoader } from '@Engine/utils/loaders/ActionLoader.js';
import Sprite from '@Engine/core/scene/Sprite.js';
import PixoScriptInterpreter from '@Engine/scripting/PixoScriptInterpreter.js';
import { debug } from '@Engine/utils/debugLogger.js';

/**
 * DynamicSprite - A dynamic sprite with JSON loading, state machines, and Lua scripting support.
 */
export default class DynamicSprite extends Sprite {
  /**
   * Creates an instance of DynamicSprite.
   * @param {GLEngine} engine - The game engine instance.
   * @param {Object} json - The JSON configuration.
   * @param {JSZip} zip - The zip file data.
   */
  constructor(engine, json, zip) {
    // Initialize Sprite
    super(engine);
    /** @type {GLEngine} */
    this.engine = engine;
    /** @type {Object} */
    this.json = json;
    /** @type {Object} */
    this.zip = zip;
    // store json config
    this.ActionLoader = ActionLoader;
  }

  /**
   * Loads JSON properties into the object.
   * @returns {Promise<void>}
   */
  loadJson = async () => {
    // extended properties (parent merged first so child fields override parent)
    if (this.json.extends) {
      const mergeChildOverParent = (target, src) => {
        if (!src || typeof src !== 'object' || Array.isArray(src)) return target;
        const out = { ...target };
        for (const key of Object.keys(src)) {
          const val = src[key];
          if (
            val &&
            typeof val === 'object' &&
            !Array.isArray(val) &&
            out[key] &&
            typeof out[key] === 'object' &&
            !Array.isArray(out[key])
          ) {
            out[key] = mergeChildOverParent(out[key], val);
          } else {
            out[key] = val;
          }
        }
        return out;
      };
      const parents = await Promise.all(
        this.json.extends.map(async file => {
          return JSON.parse(await this.zip.file('sprites/' + file + '.json').async('string'));
        })
      );
      let base = {};
      for (const p of parents) {
        base = mergeChildOverParent(base, p);
      }
      debug('DynamicSprite', 'extending', { base, child: this.json });
      this.json = mergeChildOverParent(base, this.json);
      this.json.extends = null;
    }
    // core properties
    this.update(this.json);
    this.src = this.json.src;
    this.portraitSrc = this.json.portraitSrc;
    this.sheetSize = this.json.sheetSize;
    this.tileSize = this.json.tileSize;
    this.isLit = this.json.isLit;
    this.direction = this.json.direction;
    this.attenuation = this.json.attenuation;
    this.density = this.json.density;
    this.lightColor = this.json.lightColor;
    this.state = this.json.state ?? 'intro';
    // Frames
    this.frames = this.json.frames;
    // Offsets (defensively default when omitted in v2/minimal sprite JSON)
    this.drawOffset = {};
    if (Array.isArray(this.json.drawOffset)) {
      this.drawOffset = new Vector(...this.json.drawOffset);
    } else if (this.json.drawOffset && typeof this.json.drawOffset === 'object') {
      Object.keys(this.json.drawOffset).forEach(offset => {
        const val = this.json.drawOffset[offset];
        this.drawOffset[offset] = Array.isArray(val) ? new Vector(...val) : new Vector(0, 0, 0);
      });
    }
    this.hotspotOffset = Array.isArray(this.json.hotspotOffset)
      ? new Vector(...this.json.hotspotOffset)
      : new Vector(0.5, 0.5, 0);
    // Should the camera follow the avatar?
    this.bindCamera = this.json.bindCamera;
    this.enableSpeech = this.json.enableSpeech; // speech bubble
    // Modular overlay metadata
    this.rigProfile = this.json.rigProfile || null;
    this.layers = this.json.layers || null;
    this.layerOrder = this.json.layerOrder || null;
  };

  /**
   * Handles interaction with state machine and Lua callbacks.
   * @param {Sprite} sprite - The interacting sprite.
   * @param {function} [finish=() => {}] - Callback on completion.
   * @returns {Promise<Array>} The interaction results.
   */
  interact = async (sprite, finish = () => {}) => {
    let ret = null;
    let states = this.json.states ?? [];

    // build state machine
    let stateMachine = {};
    await Promise.all(
      states.map(async state => {
        let actions = await this.loadActionDynamically(state, sprite, finish); // load actions dynamically

        for (const action of actions) {
          debug('DynamicSprite', 'loading action', action);
        }
        debug('DynamicSprite', 'switching state', state.name);
        stateMachine[state.name] = { next: state.next, actions };
      })
    );
    debug('DynamicSprite', 'loading stateMachine', stateMachine);

    // run state actions
    ret = [];
    const currentState = stateMachine[this.state];
    if (currentState && Array.isArray(currentState.actions)) {
      for (const action of currentState.actions) {
        ret.push(await action(this, sprite, finish));
      }
      this.state = currentState.next;
    }

    // If completion handler passed through - call it when done
    if (finish) finish(true);

    return ret;
  };

  /**
   * Loads actions dynamically based on state and Lua callbacks.
   * @param {Object} state - The state configuration.
   * @param {Sprite} sprite - The sprite context.
   * @param {function} finish - The finish callback.
   * @returns {Promise<Array>} The loaded actions.
   */
  loadActionDynamically = async (state, sprite, finish) => {
    debug('DynamicSprite', 'loadActionDynamically', { sprite: sprite?.id, state: state?.name });
    return await Promise.all(
      // load actions based on state
      state.actions.map(async action => {
        debug('DynamicSprite', 'preping actions', action);
        let luaCallback = 'print("no callback")';
        if (action.trigger && action.trigger !== '') {
          const trigFile = this.zip?.file?.('triggers/' + action.trigger + '.pxs');
          if (trigFile) luaCallback = await trigFile.async('string');
        } else if (action.callback && action.callback !== '') {
          const cbFile = this.zip?.file?.('callbacks/' + action.callback + '.pxs');
          if (cbFile) luaCallback = await cbFile.async('string');
        }

        // lua script callback is injected via function wrapper
        let callback = () => {
          debug('DynamicSprite', 'calling callback');
          let interpreter = new PixoScriptInterpreter(this.engine);
          interpreter.setScope({ _this: this, zone: sprite.zone, subject: sprite, finish: finish });
          interpreter.initLibrary();
          interpreter.run('print("hello world lua - sprite callback")');
          return interpreter.run(luaCallback);
        };

        // supported action types
        switch (action.type) {
          case 'dialogue':
            debug('DynamicSprite', 'preparing dialogue action');
            return async (_this, sprite, finish) => {
              debug('DynamicSprite', 'executing dialogue');
              let actionToLoad = _this.ActionLoader.load(
                _this.engine,
                'dialogue',
                [
                  JSON.stringify(action.dialogue),
                  false,
                  { autoclose: true, onClose: () => finish(true) },
                ],
                _this,
                callback
              );
              debug('DynamicSprite', 'action to load', actionToLoad);
              _this.addAction(actionToLoad);
            };
          case 'animate':
            debug('DynamicSprite', 'preparing animate action');
            return async (_this, sprite, finish) => {
              debug('DynamicSprite', 'executing animate', { action });
              let actionToLoad = _this.ActionLoader.load(
                _this.engine,
                'animate',
                [...action.animate, () => finish(true)],
                _this,
                callback
              );
              debug('DynamicSprite', 'action to load', actionToLoad);
              _this.addAction(actionToLoad);
            };
          default:
            return async (_this, sprite, _finish) => {
              debug('DynamicSprite', 'no action found for type', action.type);
            };
        }
      })
    );
  };

  /**
   * Handles selection interaction, with Lua scripting support.
   * @param {Object} _this - The context.
   * @param {Sprite} sprite - The sprite being selected.
   * @returns {Promise<any>}
   */
  onSelect = async (_this, sprite) => {
    if (!this.selectTrigger) {
      return;
    }

    // pass-through interaction
    if (this.selectTrigger === 'interact') {
      return await this.interact(sprite, () => {});
    }

    // lua scripting
    try {
      debug('DynamicSprite', 'onSelect trigger', this.selectTrigger);
      let file = this.zip.file(`triggers/${this.selectTrigger}.pxs`);
      if (!file) file = this.zip.file(`scripts/${this.selectTrigger}.pxs`);
      if (!file) throw new Error('No Lua Script Found');

      let luaScript = await file.async('string');
      debug('DynamicSprite', 'trigger lua statement', luaScript);

      let interpreter = new PixoScriptInterpreter(this.engine);
      interpreter.setScope({ _this: this, zone: sprite.zone, subject: sprite });
      interpreter.initLibrary();
      interpreter.run('print("hello world lua")');

      return await interpreter.run(luaScript);
    } catch (e) {
      debug('DynamicSprite', 'no lua script found', e.message);
    }
  };

  /**
   * Handles step interaction, with Lua scripting support.
   * @param {Object} _this - The context.
   * @param {Sprite} sprite - The sprite stepping.
   * @returns {Promise<any>}
   */
  onStep = async (_this, sprite) => {
    if (!this.stepTrigger) {
      return;
    }

    // lua scripting
    try {
      debug('DynamicSprite', 'onStep trigger', this.stepTrigger);
      let file = this.zip.file(`triggers/${this.stepTrigger}.pxs`);
      if (!file) file = this.zip.file(`scripts/${this.stepTrigger}.pxs`);
      if (!file) throw new Error('No Lua Script Found');

      let luaScript = await file.async('string');
      debug('DynamicSprite', 'trigger lua statement', luaScript);

      let interpreter = new PixoScriptInterpreter(this.engine);
      interpreter.setScope({ _this: this, zone: sprite.zone, subject: sprite });
      interpreter.initLibrary();
      interpreter.run('print("hello world lua")');

      return await interpreter.run(luaScript);
    } catch (e) {
      debug('DynamicSprite', 'no lua script found', e.message);
    }
  };
}
