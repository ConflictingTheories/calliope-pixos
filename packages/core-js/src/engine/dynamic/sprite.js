/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { ActionLoader } from '@Engine/utils/loaders/ActionLoader.js';
import Sprite from '@Engine/core/scene/Sprite.js';
import PixoScriptInterpreter from '@Engine/scripting/PixoScriptInterpreter.js';
import { debug } from '@Engine/utils/debugLogger.js';
import {
  resolveExtendsFromZip,
  parseSpriteOffsets,
  runZipTriggerScript,
} from '@Engine/utils/extendsMerge.js';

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
    this.json = await resolveExtendsFromZip(this.json, this.zip, file => `sprites/${file}.json`);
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
    // Frames & offsets
    this.frames = this.json.frames;
    const { hotspotOffset, drawOffset } = parseSpriteOffsets(this.json);
    this.drawOffset = drawOffset;
    this.hotspotOffset = hotspotOffset;
    // Should the camera follow the avatar?
    this.bindCamera = this.json.bindCamera;
    this.enableSpeech = this.json.enableSpeech; // speech bubble
    // Modular overlay metadata
    this.rigProfile = this.json.rigProfile || null;
    this.layers = this.json.layers || null;
    this.layerOrder = this.json.layerOrder || null;
  };

  /**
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
        if (!this._scriptSourceCache) this._scriptSourceCache = new Map();
        const scriptPath =
          action.trigger && action.trigger !== ''
            ? 'triggers/' + action.trigger + '.pxs'
            : action.callback && action.callback !== ''
              ? 'callbacks/' + action.callback + '.pxs'
              : null;
        if (scriptPath) {
          if (this._scriptSourceCache.has(scriptPath)) {
            luaCallback = this._scriptSourceCache.get(scriptPath);
          } else {
            const file = this.zip?.file?.(scriptPath);
            if (file) {
              luaCallback = await file.async('string');
              this._scriptSourceCache.set(scriptPath, luaCallback);
            }
          }
        }

        // Reuse interpreter instance instead of rebuilding stdlib on every interaction
        let callback = () => {
          debug('DynamicSprite', 'calling callback');
          if (!this._interpreter) {
            this._interpreter = new PixoScriptInterpreter(this.engine);
            this._interpreter.initLibrary();
          }
          this._interpreter.setScope({
            _this: this,
            zone: sprite.zone,
            subject: sprite,
            finish: finish,
          });
          return this._interpreter.run(luaCallback);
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
    if (!this.selectTrigger) return;
    if (this.selectTrigger === 'interact') {
      return await this.interact(sprite, () => {});
    }
    return await runZipTriggerScript(
      this.engine,
      this.zip,
      this.selectTrigger,
      { _this: this, zone: sprite.zone, subject: sprite },
      'DynamicSprite'
    );
  };

  /**
   * Handles step interaction, with Lua scripting support.
   * @param {Object} _this - The context.
   * @param {Sprite} sprite - The sprite stepping.
   * @returns {Promise<any>}
   */
  onStep = async (_this, sprite) => {
    if (!this.stepTrigger) return;
    return await runZipTriggerScript(
      this.engine,
      this.zip,
      this.stepTrigger,
      { _this: this, zone: sprite.zone, subject: sprite },
      'DynamicSprite'
    );
  };
}
