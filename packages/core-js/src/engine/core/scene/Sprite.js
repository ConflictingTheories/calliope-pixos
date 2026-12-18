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
import { AABB } from '../../utils/math/collision.js';
import { Direction } from '@Engine/utils/enums.js';
import ActionQueue from '../queue/index.js';
import { ActionLoader } from '@Engine/utils/loaders/ActionLoader.js';
import { rotate, translate } from '@Engine/utils/math/matrix4.js';
import Loadable from '@Engine/core/queue/Loadable.js';
import { degToRad } from '../../utils/math/vector.js';
import { debug } from '@Engine/utils/debugLogger.js';
import SpriteLayerStack, { multiplyColors, parseTintColor } from './SpriteLayerStack.js';

const HIGHLIGHT_STYLE_COLORS = Object.freeze({
  selectable: [0.3, 0.8, 0.3, 0.6],
  targetable: [0.8, 0.3, 0.3, 0.6],
  targeted: [1.0, 0.2, 0.2, 0.8],
  move: [0.3, 0.8, 0.3, 0.5],
});
const IDENTITY_COLOR_MULT = Object.freeze([1, 1, 1, 1]);
const DEFAULT_SILHOUETTE_COLOR = Object.freeze([0.2, 0.6, 1.0, 0.35]);

/**
 * Sprite class.
 */
export default class Sprite extends Loadable {
  /**
   * Sprites are 2D objects
   * @param {GLEngine} engine
   */
  constructor(engine) {
    super();
    this.engine = engine;
    this.objId = engine?.allocateObjId ? engine.allocateObjId('sprite') : 1;
    this.templateLoaded = false;
    this.drawOffset = new Vector(0, 0, 0);
    this.hotspotOffset = new Vector(0, 0, 0);
    this.animFrame = 0;
    this.fixed = false;
    this.pos = new Vector(0, 0, 0);
    this.scale = new Vector(1, 1, 1);
    this.facing = Direction.Right;
    this.actionDict = {};
    this.actionList = [];
    this.gender = null;
    this.speech = {};
    this.portrait = null;
    this.onLoadActions = new ActionQueue();
    // Sprite v2 multi-pose & carry/stack/arc-throw state
    this.currentAnimation = 'idle';
    this.defaultAnimation = 'idle';
    this.animations = null;
    this.mirrorDiagonals = false;
    this._animCallback = null;
    this._animEventCallback = null;
    this._animLoopOverride = null;
    this._animElapsed = 0;
    this._lastEventFrame = -1;
    this.carrying = null;
    this.carriedBy = null;
    this.carryHeight = 0.85;
    this._arcMove = null;
    this._tileStep = null;
    this.inventory = [];
    this.visible = true;
    this.removed = false;
    this.blocking = true; // default - cannot passthrough
    this.override = false;
    this.isLit = false;
    this.lightIndex = null;
    this.lightColor = [1.0, 0.9, 0.7];
    this.density = 1;
    this.voice = null;
    this.isSelected = false;
    // Interchangeable sprite overlay layer stack
    this.layerStack = new SpriteLayerStack(this);
    this.rigProfile = null;
    this.layerOrder = null;
    this._statusTint = null;
    this._zip = null;
    this.sortLayer = 'character';
    this.zBias = 0;
    this.swayWeight = 0;
    this.layer = null;
    this.biomeLayer = null;
    this._squash = null;
  }

  /**
   * Triggers a foot-anchored squash & stretch elastic impulse that eases back to (1, 1).
   * @param {number} [scaleX=1.22] - Initial horizontal scale multiplier.
   * @param {number} [scaleY=0.78] - Initial vertical scale multiplier.
   * @param {number} [durationMs=160] - Recovery duration in milliseconds.
   * @param {number} [nowMs] - Optional timestamp override (ms).
   */
  triggerSquashStretch(scaleX = 1.22, scaleY = 0.78, durationMs = 160, nowMs = performance.now()) {
    this._squash = {
      startX: Math.max(0.25, Math.min(3.0, Number(scaleX) || 1)),
      startY: Math.max(0.25, Math.min(3.0, Number(scaleY) || 1)),
      startMs: nowMs,
      durationMs: Math.max(16, Number(durationMs) || 160),
    };
  }

  /**
   * Evaluates the current squash & stretch scale pair `[scaleX, scaleY]`.
   * @param {number} [nowMs] - Optional timestamp override (ms).
   * @returns {[number, number]}
   */
  getSquashScale(nowMs = performance.now()) {
    const sq = this._squash;
    if (!sq) return [1, 1];
    const t = (nowMs - sq.startMs) / sq.durationMs;
    if (t >= 1) {
      this._squash = null;
      return [1, 1];
    }
    const clamped = Math.max(0, t);
    const decay = (1 - clamped) * (1 - clamped);
    return [1 + (sq.startX - 1) * decay, 1 + (sq.startY - 1) * decay];
  }

  /**
   * Validates required sprite definition fields before loading GPU resources.
   * @returns {boolean}
   * @private
   */
  _hasValidDefinition() {
    if (!this.src || !this.sheetSize || !this.tileSize || (!this.frames && !this.animations)) {
      console.error('Invalid sprite definition');
      return false;
    }
    return true;
  }

  /**
   * Applies per-instance zone placement, lighting, sorting, and hook overrides.
   * Shared between `onLoad` and `onLoadFromZip`.
   * @param {Record<string, any>} instanceData
   * @private
   */
  _applyInstanceData(instanceData) {
    this.zone = instanceData.zone;
    if (instanceData.id) this.id = instanceData.id;
    if (instanceData.pos) {
      this.pos = instanceData.pos;
      if (this.pos && (this.pos.z === null || this.pos.z === undefined)) {
        try {
          const hx = this.pos.x + (this.hotspotOffset?.x ?? 0);
          const hy = this.pos.y + (this.hotspotOffset?.y ?? 0);
          const z = this.zone.getHeight(hx, hy);
          this.pos.z = typeof z === 'number' ? z : 0;
        } catch (err) {
          console.warn('Error computing sprite height from zone', err);
          this.pos.z = 0;
        }
      }
    }
    if (instanceData.isLit) this.isLit = instanceData.isLit;
    if (instanceData.attenuation) this.attenuation = instanceData.attenuation;
    if (instanceData.direction) this.direction = instanceData.direction;
    if (instanceData.lightColor) this.lightColor = instanceData.lightColor;
    if (instanceData.density) this.density = instanceData.density;
    if (instanceData.scatteringCoefficients) {
      this.scatteringCoefficients = instanceData.scatteringCoefficients;
    }
    if (instanceData.rotation) this.rotation = instanceData.rotation;
    if (instanceData.fixed) this.fixed = instanceData.fixed;
    if (instanceData.facing && instanceData.facing !== 0) this.facing = instanceData.facing;
    if (instanceData.zones && instanceData.zones !== null) this.zones = instanceData.zones;
    if (instanceData.blocking !== undefined) this.blocking = Boolean(instanceData.blocking);
    if (instanceData.sortLayer !== undefined) this.sortLayer = instanceData.sortLayer;
    if (instanceData.zBias !== undefined) this.zBias = Number(instanceData.zBias) || 0;
    if (instanceData.swayWeight !== undefined) {
      this.swayWeight = Number(instanceData.swayWeight) || 0;
    }
    if (instanceData.layer !== undefined) this.layer = instanceData.layer;
    if (instanceData.biomeLayer !== undefined) this.biomeLayer = instanceData.biomeLayer;
    if (typeof instanceData.onStep === 'function') {
      const stepParent = this.onStep;
      this.onStep = async () => {
        await instanceData.onStep(this, this);
        await stepParent(this, this);
      };
    }
    if (typeof instanceData.onSelect === 'function') {
      const selectParent = this.onSelect;
      this.onSelect = async () => {
        await instanceData.onSelect(this, this);
        await selectParent(this, this);
      };
    }
  }

  /**
   * Initializes shared texture UV buffer, speech bubble, and point light.
   * @private
   */
  _initSharedBuffersAndLight() {
    this.texture.runWhenLoaded(this.onTilesetOrTextureLoaded);
    this.vertexTexBuf = this.engine.renderManager.createBuffer(
      this.getTexCoords(),
      this.engine.gl.DYNAMIC_DRAW,
      2
    );
    if (this.enableSpeech) {
      this.speech = this.engine.resourceManager.loadSpeech(this.id, this.engine.mipmap);
      this.speech.runWhenLoaded(this.onTilesetOrTextureLoaded);
      this.speechTexBuf = this.engine.renderManager.createBuffer(
        this.getSpeechBubbleTexture(),
        this.engine.gl.DYNAMIC_DRAW,
        2
      );
    }
    if (this.isLit) {
      const [ax, ay, az] = this.getGroundAnchorWorldPos();
      const lightPos = [ax, ay, az + 0.5];
      debug('Sprite', { msg: 'Adding Light Loaded', id: this.id, pos: lightPos });
      this.lightIndex = this.engine.renderManager.lightManager.addLight(
        this.id,
        lightPos,
        this.lightColor,
        this.attenuation ?? [1.0, 0.22, 0.12],
        this.direction,
        this.density,
        this.scatteringCoefficients,
        true
      );
    }
  }

  /**
   * Load Sprite data and configure from remote/URL resources.
   * @param {Record<string, any>} instanceData
   */
  onLoad = instanceData => {
    if (this.loaded || !this._hasValidDefinition()) return;
    this._applyInstanceData(instanceData);

    const rm = this.engine.resourceManager;
    this.texture = rm.loadTexture(this.src);
    this._initSharedBuffersAndLight();

    if (this.portraitSrc) {
      this.portrait = rm.loadTexture(this.portraitSrc);
      this.portrait.runWhenLoaded(this.onTilesetOrTextureLoaded);
    }
    if (this.normalMapSrc) this.normalMap = rm.loadTexture(this.normalMapSrc);
    if (this.emissiveMapSrc) this.emissiveMap = rm.loadTexture(this.emissiveMapSrc);
    if (Array.isArray(this.layers) && this.layers.length > 0 && this.layerStack) {
      this.layerStack.loadLayers(this.layers, null);
    }
    this.zone.tileset.runWhenDefinitionLoaded(this.onTilesetDefinitionLoaded);
  };

  /**
   * Load Sprite data and configure from a `.pxz` zip archive.
   * @param {Record<string, any>} instanceData
   * @param {Object} zip
   */
  onLoadFromZip = async (instanceData, zip) => {
    if (this.loaded || !this._hasValidDefinition()) return;
    debug('Sprite', { msg: 'sprite load from zip', instanceData });
    this.update(instanceData);
    this._applyInstanceData(instanceData);

    this._zip = zip;
    const rm = this.engine.resourceManager;
    this.texture = await rm.loadTextureFromZip(this.src, zip);
    this._initSharedBuffersAndLight();

    if (this.portraitSrc) {
      this.portrait = await rm.loadTextureFromZip(this.portraitSrc, zip);
      this.portrait.runWhenLoaded(this.onTilesetOrTextureLoaded);
    }
    if (this.normalMapSrc) this.normalMap = await rm.loadTextureFromZip(this.normalMapSrc, zip);
    if (this.emissiveMapSrc) {
      this.emissiveMap = await rm.loadTextureFromZip(this.emissiveMapSrc, zip);
    }
    if (Array.isArray(this.layers) && this.layers.length > 0 && this.layerStack) {
      await this.layerStack.loadLayers(this.layers, zip);
    }
    this.zone.tileset.runWhenDefinitionLoaded(this.onTilesetDefinitionLoaded);
  };

  /**
   * Definition Loaded
   */
  onTilesetDefinitionLoaded = () => {
    // size of tiles (1x1 squares are assumed)
    let tileSize = this.zone.tileset.tileSize;

    // normalize - support explicit worldSize / worldScale for hi-res 2.5HD sprites
    let normTile =
      Array.isArray(this.worldSize) && this.worldSize.length >= 2
        ? [Number(this.worldSize[0]) || 1, Number(this.worldSize[1]) || 1]
        : [this.tileSize[0] / tileSize, this.tileSize[1] / tileSize];
    if (typeof this.worldScale === 'number' && this.worldScale > 0) {
      normTile = [normTile[0] * this.worldScale, normTile[1] * this.worldScale];
    }
    this._worldSize = normTile;

    // Honor sprite anchor (default [0.5, 1.0]) so sprites with transparent bottom
    // padding (e.g. anchor: [0.5, 0.92]) rest their visible feet flush at z = 0
    // and pivot cleanly around x = 0, y = 0 across all camera & shadow-pass angles.
    const anchorX =
      Array.isArray(this.anchor) && Number.isFinite(Number(this.anchor[0]))
        ? Number(this.anchor[0])
        : 0.5;
    const anchorY =
      Array.isArray(this.anchor) && Number.isFinite(Number(this.anchor[1]))
        ? Number(this.anchor[1])
        : 1.0;
    const left = -anchorX * normTile[0];
    const right = (1 - anchorX) * normTile[0];
    const bottom = -(1 - anchorY) * normTile[1];
    const top = anchorY * normTile[1];
    this._quadBounds = { left, right, bottom, top };

    let verts = [
      [left, 0, bottom],
      [right, 0, bottom],
      [right, 0, top],
      [left, 0, top],
    ];

    // polys
    let poly = [
      [verts[2], verts[3], verts[0]],
      [verts[2], verts[0], verts[1]],
    ].flat(3);

    // sprite data
    this.vertexPosBuf = this.engine.renderManager.createBuffer(poly, this.engine.gl.STATIC_DRAW, 3);

    // speech bubble data - to account for proper height
    if (this.enableSpeech) {
      this.speechVerBuf = this.engine.renderManager.createBuffer(
        this.getSpeechBubbleVertices(),
        this.engine.gl.STATIC_DRAW,
        3
      );
    }

    this.zone.tileset.runWhenLoaded(this.onTilesetOrTextureLoaded);
  };

  /**
   * After Tileset / Texture Loaded
   * @returns
   */
  onTilesetOrTextureLoaded = () => {
    if (
      !this ||
      this.loaded ||
      !this.zone.tileset.loaded ||
      !this.texture.loaded ||
      (this.enableSpeech && this.speech && !this.speech.loaded) ||
      (this.portrait && !this.portrait.loaded)
    )
      return;

    this.init(); // Hook for sprite implementations
    if (this.enableSpeech && this.speech) {
      if (this.speech.clearHud) {
        this.speech.clearHud();
        this.speech.writeText(this.id);
        this.speech.loadImage();
      }
    }
    this.loaded = true;
    if (this.id && this.id !== 'avatar') {
      this._immovableNPC = true;
    }
    this.engine.physicsManager.addBody(this);
    this.onLoadActions.run();
  };

  /**
   * Plays a named animation pose (Sprite Schema v2) with optional completion callback.
   * Falls back gracefully on v1 sprites.
   * @param {string} name
   * @param {object} [opts]
   * @returns {*}
   */
  get carriedUnit() {
    return this.carrying;
  }
  /**
   * Executes carried unit.
   * @param {*} val - Val.
   */
  set carriedUnit(val) {
    this.carrying = val;
  }
  /**
   * Executes carrier unit.
   * @returns {*}
   */
  get carrierUnit() {
    return this.carriedBy;
  }
  /**
   * Executes carrier unit.
   * @param {*} val - Val.
   */
  set carrierUnit(val) {
    this.carriedBy = val;
  }

  playAnimation(name, opts = {}) {
    const resolved =
      this.animations && this.animations[name]
        ? name
        : this.animations && this.animations[this.defaultAnimation]
          ? this.defaultAnimation
          : name;
    if (this.currentAnimation === resolved && !opts.force) {
      if (typeof opts.onComplete === 'function') this._animCallback = opts.onComplete;
      if (typeof opts.onEvent === 'function') this._animEventCallback = opts.onEvent;
      return;
    }
    this.currentAnimation = resolved;
    this.animFrame = 0;
    this._animElapsed = 0;
    this._lastEventFrame = -1;
    this._animCallback = typeof opts.onComplete === 'function' ? opts.onComplete : null;
    this._animEventCallback = typeof opts.onEvent === 'function' ? opts.onEvent : null;
    this._animLoopOverride = opts.loop !== undefined ? Boolean(opts.loop) : null;
    this._emitFrameEvent(0);
    if (this.vertexTexBuf && this.engine?.renderManager) {
      this.engine.renderManager.updateBuffer(this.vertexTexBuf, this.getTexCoords());
    }
  }

  _emitFrameEvent(frameIdx) {
    if (this._lastEventFrame === frameIdx) return;
    this._lastEventFrame = frameIdx;
    const anim = this.animations?.[this.currentAnimation];
    const eventName = anim?.events?.[String(frameIdx)];
    if (!eventName) return;
    if (this._animEventCallback) this._animEventCallback(eventName, frameIdx, this);
    if (typeof this.onFrameEvent === 'function') this.onFrameEvent(eventName, frameIdx, this);
    this.engine?.eventSystem?.emit?.('sprite:frame_event', {
      spriteId: this.id,
      animation: this.currentAnimation,
      frame: frameIdx,
      event: eventName,
    });
  }

  /**
   * Attaches targetSprite onto this sprite's overhead Lift Tower stack.
   * @param {Sprite} targetSprite
   * @returns {boolean}
   */
  liftUnit(targetSprite) {
    if (!targetSprite || targetSprite === this || targetSprite.carriedBy) return false;
    // Find top of this unit's stack (up to 10 units tall)
    let carrier = this;
    let depth = 0;
    while (carrier.carrying && depth < 10) {
      carrier = carrier.carrying;
      depth++;
    }
    if (depth >= 10) return false;
    carrier.carrying = targetSprite;
    targetSprite.carriedBy = carrier;
    targetSprite.pos = new Vector(
      carrier.pos.x,
      carrier.pos.y,
      carrier.pos.z + (carrier.carryHeight ?? 0.85)
    );
    this.playAnimation('lift');
    return true;
  }

  /**
   * Releases the unit directly carried by this sprite (e.g. for Throw).
   * @returns {Sprite|null}
   */
  releaseCarriedUnit() {
    const carried = this.carrying;
    if (!carried) return null;
    this.carrying = null;
    carried.carriedBy = null;
    if (!this.carriedBy) {
      this.playAnimation('idle');
    }
    return carried;
  }

  /**
   * Smoothly interpolates this sprite along a parabolic 3D arc to targetPos (for Throw/Jump).
   * @param {{x:number,y:number,z?:number}|Vector} targetPos
   * @param {object} [opts]
   */
  arcMoveTo(targetPos, opts = {}) {
    const tx = targetPos.x ?? targetPos[0] ?? this.pos.x;
    const ty = targetPos.y ?? targetPos[1] ?? this.pos.y;
    const tz =
      targetPos.z !== undefined
        ? targetPos.z
        : this.zone
          ? this.zone.getHeight(tx, ty, this.pos.z)
          : this.pos.z;
    this._arcMove = {
      start: [this.pos.x, this.pos.y, this.pos.z],
      end: [tx, ty, tz],
      elapsed: 0,
      duration: Math.max(50, opts.durationMs ?? 420),
      arcHeight: opts.arcHeight ?? 2.2,
      onComplete: typeof opts.onComplete === 'function' ? opts.onComplete : null,
    };
    this.playAnimation('jump');
  }

  /**
   * Resolves active animation frames & horizontal mirroring for current facing + cameraDir.
   * Supports both:
   * - Sprite v2 directional coordinate maps: `anim.frames = { S: [[x,y], ...], N: ... }`
   * - Index-based animation lists: `anim.frames = [0, 1, 2, 3]` referencing `this.frames[dir]` / `this.directions[dir]`
   */
  _resolveAnimationFrames() {
    const sequence = Direction.spriteSequence(
      this.facing,
      this.engine?.renderManager?.camera?.cameraDir || 'N'
    );

    const resolveDirectionalSheet = dirMap => {
      if (!dirMap || typeof dirMap !== 'object') return null;
      const mirrorFlag = this.mirrorDiagonals ?? this.json?.mirrorDiagonals;
      let frames = dirMap[sequence];
      let mirrorX = false;

      if (!frames) {
        const horizontalMirror = {
          SW: 'SE',
          SE: 'SW',
          NW: 'NE',
          NE: 'NW',
          W: 'E',
          E: 'W',
        }[sequence];
        if (horizontalMirror && dirMap[horizontalMirror]) {
          frames = dirMap[horizontalMirror];
          mirrorX = true;
        } else if (mirrorFlag && sequence === 'S' && dirMap['SE']) {
          frames = dirMap['SE'];
        } else if (mirrorFlag && sequence === 'N' && dirMap['NE']) {
          frames = dirMap['NE'];
        }
      }

      if (!frames) {
        const cardinalFallback = {
          SE: 'S',
          SW: 'S',
          NE: 'N',
          NW: 'N',
        }[sequence];
        if (cardinalFallback && dirMap[cardinalFallback]) {
          frames = dirMap[cardinalFallback];
        } else {
          const firstKey = Object.keys(dirMap)[0];
          frames = dirMap['SE'] || dirMap['S'] || dirMap['N'] || dirMap[firstKey];
        }
      }
      return Array.isArray(frames) ? { frames, mirrorX } : null;
    };

    const anim =
      this.animations?.[this.currentAnimation] || this.animations?.[this.defaultAnimation] || null;

    if (anim && anim.frames) {
      if (Array.isArray(anim.frames)) {
        const base = resolveDirectionalSheet(this.frames) ||
          resolveDirectionalSheet(this.directions) || { frames: [[0, 0]], mirrorX: false };
        const mapped = anim.frames
          .map(idx =>
            Array.isArray(idx) ? idx : base.frames[idx % Math.max(1, base.frames.length)]
          )
          .filter(Boolean);
        return {
          frames: mapped.length > 0 ? mapped : base.frames,
          mirrorX: base.mirrorX,
          anim,
        };
      }

      const resolved = resolveDirectionalSheet(anim.frames);
      if (resolved) {
        return { frames: resolved.frames, mirrorX: resolved.mirrorX, anim };
      }
    }

    const v1 = resolveDirectionalSheet(this.frames) ||
      resolveDirectionalSheet(this.directions) || { frames: [[0, 0]], mirrorX: false };
    return { frames: v1.frames, mirrorX: v1.mirrorX, anim: null };
  }

  /**
   * Get Texture Coordinates
   * @returns
   */
  getTexCoords() {
    const { frames, mirrorX } = this._resolveAnimationFrames();
    const length = Math.max(1, frames.length);
    const t = frames[this.animFrame % length];
    const ss = this.sheetSize;
    const ts = this.tileSize;

    const uInset = 0.25 / ss[0];
    const vInset = 0.25 / ss[1];
    const uLeft = t[0] / ss[0] + uInset;
    const uRight = (t[0] + ts[0]) / ss[0] - uInset;
    const vTop = t[1] / ss[1] + vInset;
    const vBot = (t[1] + ts[1]) / ss[1] - vInset;

    // Standard engine sprite quad flips horizontally by default; invert when mirrorX is active
    const u0 = mirrorX ? uLeft : uRight;
    const u1 = mirrorX ? uRight : uLeft;

    return [u0, vTop, u1, vTop, u1, vBot, u0, vTop, u1, vBot, u0, vBot];
  }

  /**
   * Speech Area texture
   * @returns
   */
  getSpeechBubbleTexture() {
    return [
      [1.0, 1.0],
      [0.0, 1.0],
      [0.0, 0.0],
      [1.0, 1.0],
      [0.0, 0.0],
      [1.0, 0.0],
    ].flat(3);
  }

  /**
   * speech bubble position
   * @returns
   */
  getSpeechBubbleVertices() {
    return [
      new Vector(...[2, 0, 4]).toArray(),
      new Vector(...[0, 0, 4]).toArray(),
      new Vector(...[0, 0, 2]).toArray(),
      new Vector(...[2, 0, 4]).toArray(),
      new Vector(...[0, 0, 2]).toArray(),
      new Vector(...[2, 0, 2]).toArray(),
    ].flat(3);
  }

  /**
   * Resolves the sprite's drawOffset as a [x, y, z] numeric tuple, supporting both
   * Vector/Array values and direction-keyed maps ({ N, S, E, W, ... }).
   * @returns {[number, number, number]}
   */
  getDrawOffsetArray() {
    const rm = this.engine?.renderManager;
    const camDir = rm?.camera?.cameraDir || 'N';
    if (this.drawOffset && typeof this.drawOffset === 'object') {
      if (typeof this.drawOffset.toArray === 'function') {
        const arr = this.drawOffset.toArray();
        return [Number(arr[0]) || 0, Number(arr[1]) || 0, Number(arr[2]) || 0];
      }
      if (Array.isArray(this.drawOffset)) {
        return [
          Number(this.drawOffset[0]) || 0,
          Number(this.drawOffset[1]) || 0,
          Number(this.drawOffset[2]) || 0,
        ];
      }
      const vec = this.drawOffset[camDir] ?? this.drawOffset['N'];
      if (vec && typeof vec.toArray === 'function') {
        const arr = vec.toArray();
        return [Number(arr[0]) || 0, Number(arr[1]) || 0, Number(arr[2]) || 0];
      }
      if (Array.isArray(vec)) {
        return [Number(vec[0]) || 0, Number(vec[1]) || 0, Number(vec[2]) || 0];
      }
    }
    return [0, 0, 0];
  }

  /**
   * Returns the canonical world-space ground foot pivot [ax, ay, az] for this sprite.
   * Applying drawOffset in world space before billboard yaw rotation ensures the main
   * camera pass, directional shadow pass, pixel-VFX shadow pass, lights, and VFX all
   * share the exact same ground contact point from every camera angle and sun direction.
   * @returns {[number, number, number]}
   */
  getGroundAnchorWorldPos() {
    const px = Array.isArray(this.pos) ? (this.pos[0] ?? 0) : (this.pos?.x ?? 0);
    const py = Array.isArray(this.pos) ? (this.pos[1] ?? 0) : (this.pos?.y ?? 0);
    const pz = Array.isArray(this.pos) ? (this.pos[2] ?? 0) : (this.pos?.z ?? 0);
    const [ox, oy, oz] = this.getDrawOffsetArray();
    return [px + 0.5 + ox, py + 0.5 + oy, pz + oz];
  }

  /**
   * Computes the world-space visual center of this sprite's billboarded quad,
   * matching the exact transform applied in draw() so VFX & popups align at any camera yaw.
   * @returns {[number, number, number]}
   */
  getVisualCenterWorldPos() {
    const [ax, ay, az] = this.getGroundAnchorWorldPos();
    const h =
      this._worldSize?.[1] ?? (Array.isArray(this.worldSize) ? Number(this.worldSize[1]) || 1 : 1);
    const midZ = this._quadBounds
      ? (this._quadBounds.bottom + this._quadBounds.top) * 0.5
      : h * 0.5;
    return [ax, ay, az + midZ];
  }

  /**
   * Draw Sprite Sprite
   * @returns
   */
  draw() {
    if (!this.loaded || this.visible === false || this.removed) return;

    const rm = this.engine.renderManager;
    const isPickerPass = rm.isPickerPass;
    const isShadowPass = Boolean(rm.isShadowPass);

    if (
      isShadowPass &&
      (this.castShadow === false ||
        rm.shadowManager?.config?.castFromSprites === false ||
        rm.shadowManager?.shouldSpritesCastDepthShadow?.() === false)
    ) {
      return;
    }

    // Increment sprite draw counter for debug metrics (skip shadow pass).
    if (!isShadowPass && rm && rm.debug) {
      rm.debug.spritesDrawn++;
    }

    const groundAnchor = this.getGroundAnchorWorldPos();

    // Update light position at sprite ground anchor (skip redundant update during shadow pass)
    if (!isShadowPass && this.isLit) {
      rm.lightManager.updateLight(this.lightIndex, [
        groundAnchor[0],
        groundAnchor[1],
        groundAnchor[2] + 0.5,
      ]);
    }

    // Render pixel-art VFX ground shadow or grounded contact shadow before drawing the sprite
    if (!isPickerPass && !isShadowPass && this.castShadow !== false) {
      if (rm.shadowManager?.isPixelVfxSpriteShadowActive?.()) {
        rm.shadowManager.drawPixelVfxSpriteShadow(this);
      } else if (rm.shadowManager?.isContactShadowActive?.()) {
        rm.shadowManager.drawSpriteContactShadow(this);
      }
    }

    rm.mvPushMatrix();

    // Refresh UVs automatically if camera yaw/octant changed since last draw
    const camDir = rm.camera?.cameraDir || 'N';
    if (!isShadowPass && this._lastCameraDir !== camDir) {
      this._lastCameraDir = camDir;
      if (this.vertexTexBuf) {
        rm.updateBuffer(this.vertexTexBuf, this.getTexCoords());
      }
    }

    // Translate to the canonical world-space ground anchor BEFORE yaw rotation so
    // billboarding, directional shadow-map passes, pixel-VFX shadows, and VFX hooks
    // all pivot on the exact same foot position from every camera and sun angle.
    translate(rm.uModelMat, rm.uModelMat, groundAnchor);

    const camYawDeg =
      typeof rm.camera?.getEffectiveYawDeg === 'function'
        ? rm.camera.getEffectiveYawDeg()
        : (rm.camera?.cameraAngle || 0) * (rm.camera?.cameraVector?.z || 0);
    const yawDeg =
      isShadowPass && rm.shadowManager ? rm.shadowManager.getLightYawDeg(camYawDeg) : camYawDeg;

    if (!this.fixed) {
      rotate(rm.uModelMat, rm.uModelMat, degToRad(yawDeg), [0, 0, -1]);
    }

    // Local-space billboard normal: uNormalMatrix already applies the yaw rotation,
    // so local (0, -0.944, 0.33) rotates to face the camera with a gentle skyward tilt.
    const gl = this.engine.gl;
    if (
      !isPickerPass &&
      !isShadowPass &&
      rm.shaderProgram?.aVertexNormal !== -1 &&
      rm.shaderProgram?.aVertexNormal !== undefined
    ) {
      gl.disableVertexAttribArray(rm.shaderProgram.aVertexNormal);
      gl.vertexAttrib3f(rm.shaderProgram.aVertexNormal, 0.0, -0.944, 0.33);
    }

    // Bind buffers - resolve attribute locations from the active shader (shadow vs picker vs main)
    const shadowProg = isShadowPass ? rm.effectPrograms?.['shadow'] : null;
    const pickerProg = isPickerPass ? rm.effectPrograms?.['picker'] : null;
    const posAttr =
      shadowProg && shadowProg.aVertexPosition >= 0
        ? shadowProg.aVertexPosition
        : pickerProg && pickerProg.aVertexPosition >= 0
          ? pickerProg.aVertexPosition
          : rm.shaderProgram.aVertexPosition;
    const texAttr =
      shadowProg && shadowProg.aTextureCoord >= 0
        ? shadowProg.aTextureCoord
        : pickerProg && pickerProg.aTextureCoord >= 0
          ? pickerProg.aTextureCoord
          : rm.shaderProgram.aTextureCoord;
    rm.bindBuffer(this.vertexPosBuf, posAttr);
    if (texAttr >= 0) {
      rm.bindBuffer(this.vertexTexBuf, texAttr);
    }

    const hasLayers =
      !isPickerPass && !isShadowPass && this.layerStack && this.layerStack.hasVisibleLayers();

    if (isShadowPass && shadowProg) {
      this.texture.attach();
      shadowProg.setMatrixUniforms({
        sampler: 1.0,
        alphaCutoff: 0.15,
      });
      gl.drawArrays(gl.TRIANGLES, 0, this.vertexPosBuf.numItems);
    } else if (isPickerPass) {
      this.texture.attach();
      // During picker pass, only set picker shader uniforms
      rm.effectPrograms['picker'].setMatrixUniforms({
        sampler: 1.0,
        id: this.getPickingId(),
      });
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.drawArrays(gl.TRIANGLES, 0, this.vertexPosBuf.numItems);
    } else {
      let baseMultiplier = null;
      let isColoredPass = false;
      if (this.isSelected) {
        isColoredPass = true;
        baseMultiplier = this.engine.frameCount & 0x8 ? [1, 0, 0, 1] : [1, 1, 0, 1];
      } else {
        // Check if this sprite is highlighted by script (highlight_units API)
        let highlightColor = null;
        const hlUnits = this.zone?._highlightedUnits;
        if (hlUnits && hlUnits.length && this.id) {
          const isHighlighted = hlUnits.some(u => {
            const uid = typeof u === 'string' ? u : u.id || u.unitId;
            return uid === this.id;
          });
          if (isHighlighted) {
            const style = this.zone._highlightStyle || 'targetable';
            highlightColor = HIGHLIGHT_STYLE_COLORS[style] || HIGHLIGHT_STYLE_COLORS.targetable;
          }
        }
        if (highlightColor) {
          isColoredPass = true;
          baseMultiplier = highlightColor;
        }
      }

      if (this._statusTint) {
        baseMultiplier = baseMultiplier
          ? multiplyColors(baseMultiplier, this._statusTint)
          : [...this._statusTint];
      }

      const spriteRimStrength = this.rimLightStrength ?? 0.25;
      const spriteRimColor = this.rimLightColor || [0.65, 0.8, 1.0];
      const hasNormalMap = Boolean(this.normalMap?.loaded && this.normalMap?.texture);
      const hasEmissiveMap = Boolean(this.emissiveMap?.loaded && this.emissiveMap?.texture);
      const bindSpriteSurfaceMaps = () => {
        if (hasNormalMap && rm.shaderProgram?.uUseNormalMap) {
          gl.activeTexture((gl.TEXTURE0 ?? 33984) + 3);
          gl.bindTexture(gl.TEXTURE_2D, this.normalMap.texture);
          if (rm.shaderProgram.uNormalMap) gl.uniform1i(rm.shaderProgram.uNormalMap, 3);
          gl.uniform1f(rm.shaderProgram.uUseNormalMap, 1.0);
          if (rm.shaderProgram.uNormalStrength) {
            gl.uniform1f(rm.shaderProgram.uNormalStrength, this.normalStrength ?? 1.0);
          }
        }
        if (hasEmissiveMap && rm.shaderProgram?.uUseEmissiveMap) {
          gl.activeTexture((gl.TEXTURE0 ?? 33984) + 4);
          gl.bindTexture(gl.TEXTURE_2D, this.emissiveMap.texture);
          if (rm.shaderProgram.uEmissiveMap) gl.uniform1i(rm.shaderProgram.uEmissiveMap, 4);
          gl.uniform1f(rm.shaderProgram.uUseEmissiveMap, 1.0);
          if (rm.shaderProgram.uEmissiveStrength) {
            gl.uniform1f(rm.shaderProgram.uEmissiveStrength, this.emissiveStrength ?? 1.0);
          }
        }
        if (hasNormalMap || hasEmissiveMap) {
          gl.activeTexture(gl.TEXTURE0 ?? 33984);
        }
      };
      const resetSpriteSurfaceMaps = () => {
        if (hasNormalMap && rm.shaderProgram?.uUseNormalMap) {
          gl.uniform1f(rm.shaderProgram.uUseNormalMap, 0.0);
        }
        if (hasEmissiveMap && rm.shaderProgram?.uUseEmissiveMap) {
          gl.uniform1f(rm.shaderProgram.uUseEmissiveMap, 0.0);
        }
      };

      const [sqX, sqY] = this.getSquashScale();
      const spriteScale = sqX !== 1 || sqY !== 1 ? [sqX, 1.0, sqY] : undefined;
      if (!hasLayers) {
        this.texture.attach();
        rm.shaderProgram.setMatrixUniforms({
          id: this.getPickingId(),
          isSelected: isColoredPass,
          isBillboard: !this.fixed,
          receiveShadow: this.receiveShadow !== false,
          rimLightStrength: spriteRimStrength,
          rimLightColor: spriteRimColor,
          depthBias: this.zBias || 0,
          swayWeight: this.swayWeight || 0,
          ...(spriteScale ? { scale: spriteScale } : {}),
          sampler: 1.0,
          ...(baseMultiplier ? { colorMultiplier: baseMultiplier } : {}),
        });
        bindSpriteSurfaceMaps();
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(true);
        gl.drawArrays(gl.TRIANGLES, 0, this.vertexPosBuf.numItems);
        resetSpriteSurfaceMaps();
      } else {
        const relDir = Direction.spriteSequence(this.facing, rm.camera?.cameraDir || 'N');
        const drawList = this.layerStack.getSortedDrawList(relDir);
        let firstDrawn = false;
        gl.depthFunc(gl.LEQUAL);
        for (const item of drawList) {
          const tex = item.isBase ? this.texture : item.texture;
          if (!tex) continue;
          tex.attach();
          const layerTint = parseTintColor(item.tint, item.opacity ?? 1);
          const combined = baseMultiplier ? multiplyColors(baseMultiplier, layerTint) : layerTint;
          const needsMult =
            isColoredPass ||
            combined[0] < 0.996 ||
            combined[1] < 0.996 ||
            combined[2] < 0.996 ||
            combined[3] < 0.996;
          rm.shaderProgram.setMatrixUniforms({
            id: this.getPickingId(),
            isSelected: isColoredPass,
            isBillboard: !this.fixed,
            receiveShadow: this.receiveShadow !== false,
            rimLightStrength: spriteRimStrength,
            rimLightColor: spriteRimColor,
            depthBias: this.zBias || 0,
            swayWeight: this.swayWeight || 0,
            ...(spriteScale ? { scale: spriteScale } : {}),
            sampler: 1.0,
            ...(needsMult
              ? { colorMultiplier: combined }
              : { colorMultiplier: IDENTITY_COLOR_MULT }),
          });
          gl.depthMask(!firstDrawn);
          gl.drawArrays(gl.TRIANGLES, 0, this.vertexPosBuf.numItems);
          firstDrawn = true;
        }
        gl.depthMask(true);
      }

      // Occluded silhouette pass: if sprite is hidden behind a tall 3D cliff,
      // render a subtle translucent silhouette so the player never loses track of units.
      if (this.showOccludedSilhouette !== false && rm.shaderProgram?.uSilhouettePass) {
        this.texture.attach();
        gl.depthFunc(gl.GREATER);
        gl.depthMask(false);
        gl.uniform1f(rm.shaderProgram.uSilhouettePass, 1.0);
        if (rm.shaderProgram.uSilhouetteColor) {
          const silCol = this.silhouetteColor || DEFAULT_SILHOUETTE_COLOR;
          gl.uniform4fv(rm.shaderProgram.uSilhouetteColor, silCol);
        }
        gl.drawArrays(gl.TRIANGLES, 0, this.vertexPosBuf.numItems);
        gl.uniform1f(rm.shaderProgram.uSilhouettePass, 0.0);
        gl.depthMask(true);
        gl.depthFunc(gl.LEQUAL);
      }
    }

    // Restore default upward normal so subsequent legacy draws never inherit sprite normal
    if (
      !isPickerPass &&
      !isShadowPass &&
      rm.shaderProgram?.aVertexNormal !== -1 &&
      rm.shaderProgram?.aVertexNormal !== undefined
    ) {
      gl.vertexAttrib3f(rm.shaderProgram.aVertexNormal, 0.0, 0.0, 1.0);
    }

    rm.mvPopMatrix();

    // Draw Speech (skip during picker & shadow passes)
    if (this.enableSpeech && !isPickerPass && !isShadowPass) {
      rm.mvPushMatrix();

      // Undo rotation so that speech bubble plane stays anchored over the sprite
      translate(rm.uModelMat, rm.uModelMat, groundAnchor);
      rotate(rm.uModelMat, rm.uModelMat, degToRad(yawDeg), [0, 0, -1]);

      // Bind texture for speech bubble
      rm.bindBuffer(this.speechVerBuf, rm.shaderProgram.aVertexPosition);
      rm.bindBuffer(this.speechTexBuf, rm.shaderProgram.aTextureCoord);
      this.speech.attach();

      // Draw Speech bubble
      rm.shaderProgram.setMatrixUniforms({ id: this.getPickingId() });
      this.engine.gl.depthFunc(this.engine.gl.ALWAYS);
      this.engine.gl.drawArrays(this.engine.gl.TRIANGLES, 0, this.speechVerBuf.numItems);
      this.engine.gl.depthFunc(this.engine.gl.LESS);

      rm.mvPopMatrix();
    }
  }

  /**
   * Return id for picking
   * @returns
   */
  getPickingId() {
    const id = [
      ((this.objId >> 0) & 0xff) / 0xff,
      ((this.objId >> 8) & 0xff) / 0xff,
      ((this.objId >> 16) & 0xff) / 0xff,
      255,
    ];
    return id;
  }

  /**
   * Returns the AABB for this sprite.
   * @returns {AABB}
   */
  getAABB() {
    const px = Array.isArray(this.pos) ? (this.pos[0] ?? 0) : (this.pos?.x ?? 0);
    const py = Array.isArray(this.pos) ? (this.pos[1] ?? 0) : (this.pos?.y ?? 0);
    const pz = Array.isArray(this.pos) ? (this.pos[2] ?? 0) : (this.pos?.z ?? 0);
    const sx = this.scale?.x ?? 1;
    const sy = this.scale?.y ?? 1;
    const sz = this.scale?.z ?? 1;
    const halfX = 0.26 * sx;
    const halfY = 0.26 * sy;
    const heightZ = Math.max(0.8, 1.0 * sz);
    return new AABB(
      new Vector(px + 0.5 - halfX, py + 0.5 - halfY, pz),
      new Vector(px + 0.5 + halfX, py + 0.5 + halfY, pz + heightZ)
    );
  }

  /**
   * Set Frame
   * @param {number} frame
   */
  setFrame(frame) {
    this.animFrame = frame;
    this.engine.renderManager.updateBuffer(this.vertexTexBuf, this.getTexCoords());
  }

  /**
   * Set Facing
   * @param {string} facing
   */
  setFacing(facing) {
    if (facing !== undefined && facing !== null) {
      this.facing = facing;
    }
    if (this.vertexTexBuf && this.engine?.renderManager) {
      this.setFrame(this.animFrame);
    }
  }

  /**
   * Moves this sprite directly to (x, y[, z]) and updates facing, walk cycle & ground height.
   * @param {number} x
   * @param {number} y
   * @param {number|object} [zOrOpts]
   */
  moveTo(x, y, zOrOpts) {
    const opts = zOrOpts && typeof zOrOpts === 'object' ? zOrOpts : null;
    const zVal = typeof zOrOpts === 'number' ? zOrOpts : opts?.z;
    const dx = x - this.pos.x;
    const dy = y - this.pos.y;
    if (Math.abs(dx) > 1e-4 || Math.abs(dy) > 1e-4) {
      const moveCfg =
        this.zone?.movement || this.engine?.spritz?.manifest?.settings?.movement || null;
      const allowDiagonals = moveCfg?.diagonals !== false;
      let nextDir;
      if (allowDiagonals) {
        const ax = Math.abs(dx);
        const ay = Math.abs(dy);
        const sx = ax > ay * 0.4142 ? Math.sign(dx) : 0;
        const sy = ay > ax * 0.4142 ? Math.sign(dy) : 0;
        nextDir = Direction.fromOffset([sx, sy]);
      } else {
        nextDir =
          Math.abs(dx) >= Math.abs(dy)
            ? dx > 0
              ? Direction.Right
              : Direction.Left
            : dy > 0
              ? Direction.Down
              : Direction.Up;
      }
      this.facing = nextDir;
      this._lastMoveTime =
        typeof performance !== 'undefined' ? performance.now() : (this.engine?.time ?? 0);
      if (this.currentAnimation === 'idle' || !this.currentAnimation) {
        this.setAnimation('walk');
      } else if (this.vertexTexBuf && this.engine?.renderManager) {
        this.setFrame(this.animFrame);
      }
    }
    this.pos.x = x;
    this.pos.y = y;
    if (typeof zVal === 'number') {
      this.pos.z = zVal;
    } else if (this.zone && typeof this.zone.getHeight === 'function') {
      try {
        const hx = x + (this.hotspotOffset?.x ?? 0);
        const hy = y + (this.hotspotOffset?.y ?? 0);
        const h = this.zone.getHeight(hx, hy, this.pos.z);
        if (typeof h === 'number' && !Number.isNaN(h)) this.pos.z = h;
      } catch {
        // Keep existing z if out of bounds
      }
    }
    if (opts && typeof opts.onComplete === 'function') {
      opts.onComplete(this);
    }
  }

  /**
   * Sets the active animation name (supports both Sprite v2 and legacy v1 frame sheets).
   * @param {string} name
   * @param {object} [opts]
   */
  setAnimation(name, opts = {}) {
    if (this.animations && this.animations[name]) {
      this.playAnimation(name, opts);
      return;
    }
    this.currentAnimation = name || 'idle';
    if (this.currentAnimation === 'idle') {
      if (this.animFrame !== 0 && this.vertexTexBuf && this.engine?.renderManager) {
        this.setFrame(0);
      } else {
        this.animFrame = 0;
      }
    }
  }

  /**
   * Sets a state string on this sprite (e.g. 'open', 'opened', 'closed').
   * @param {string} state
   */
  setState(state) {
    this.state = state;
  }

  /**
   * Sets or replaces an interchangeable overlay layer on this sprite.
   * @param {string} slot
   * @param {object} def
   */
  setLayer(slot, def) {
    return this.layerStack.setLayer(slot, def, this._zip);
  }

  /**
   * Removes an overlay layer by slot.
   * @param {string} slot
   */
  removeLayer(slot) {
    return this.layerStack.removeLayer(slot);
  }

  /**
   * Updates the tint color of a layer slot (e.g. '#ffaa44').
   * @param {string} slot
   * @param {string|number[]} tint
   */
  setLayerTint(slot, tint) {
    return this.layerStack.setLayerTint(slot, tint);
  }

  /**
   * Toggles visibility of a layer slot.
   * @param {string} slot
   * @param {boolean} visible
   */
  setLayerVisible(slot, visible) {
    return this.layerStack.setLayerVisible(slot, visible);
  }

  /**
   * Sets a transient composite status tint multiplier (e.g. poison green, freeze cyan).
   * @param {string|number[]|null} tint
   */
  setStatusTint(tint) {
    this._statusTint = tint ? parseTintColor(tint) : null;
  }

  /**
   * Replaces the full overlay appearance stack from a layer list.
   * @param {Array<object>} layersList
   * @param {object|null} [zipOverride=null]
   */
  async applyAppearance(layersList, zipOverride = null) {
    this.layerStack.clearLayers();
    if (Array.isArray(layersList)) {
      await this.layerStack.loadLayers(layersList, zipOverride || this._zip);
    }
  }

  /**
   * Removes this sprite from its zone and releases GPU resources.
   */
  destroy() {
    this.removed = true;
    this.visible = false;
    this.blocking = false;
    this.engine?.physicsManager?.removeBody?.(this);
    if (this.isLit && this.lightIndex != null) {
      this.engine?.renderManager?.lightManager?.removeLight?.(this.id);
    }
    if (this.zone && typeof this.zone.removeSprite === 'function' && this.id) {
      this.zone.removeSprite(this.id);
    }
    this.dispose();
  }

  /**
   * Add Action to Queue
   * @param {*} action
   */
  async addAction(action) {
    action = await Promise.resolve(action);
    if (!action) return;
    if (this.actionDict[action.id]) this.removeAction(action.id);
    this.actionDict[action.id] = action;
    this.actionList.push(action);
  }

  /**
   * Remove Action
   * @param {string} id
   */
  removeAction(id) {
    this.actionList = this.actionList.filter(action => action.id !== id);
    delete this.actionDict[id];
  }

  /**
   * Remove all actions
   */
  removeAllActions() {
    this.actionList = [];
    this.actionDict = {};
  }

  /**
   * Advances an active snap-to-tile grid step by `dtMs` milliseconds, interpolating
   * smoothly across the tile and snapping to exact integer tile coordinates on arrival.
   * @param {number} dtMs - Elapsed time in milliseconds.
   * @param {number} [nowMs] - Current timestamp in milliseconds.
   * @returns {boolean} True while a tile step is active or just completed.
   */
  advanceTileStep(dtMs, nowMs = typeof performance !== 'undefined' ? performance.now() : 0) {
    const step = this._tileStep;
    if (!step) return false;
    const prevX = this.pos.x;
    const prevY = this.pos.y;
    const prevZ = typeof this.pos.z === 'number' ? this.pos.z : null;
    step.elapsed += Math.max(0, Number(dtMs) || 0);
    const t = Math.min(1, step.elapsed / Math.max(16, step.durationMs || 220));
    const nx = t >= 1 ? step.toX : step.fromX + (step.toX - step.fromX) * t;
    const ny = t >= 1 ? step.toY : step.fromY + (step.toY - step.fromY) * t;
    this.pos.x = nx;
    this.pos.y = ny;
    const zone = step.zone || this.zone;
    if (zone && typeof zone.getHeight === 'function') {
      let refZ = prevZ;
      if (typeof zone.getCellAttribute === 'function' && zone.bounds) {
        const prevCellX = Math.floor(prevX);
        const prevCellY = Math.floor(prevY);
        const nextCellX = Math.floor(nx);
        const nextCellY = Math.floor(ny);
        if (prevCellX !== nextCellX || prevCellY !== nextCellY) {
          const fromAttr = zone.getCellAttribute(
            prevCellX - zone.bounds[0],
            prevCellY - zone.bounds[1]
          );
          if (
            (fromAttr?.elevationType === 'stairs' || fromAttr?.elevationType === 'ladder') &&
            typeof fromAttr.upperZ === 'number'
          ) {
            const sDir = String(fromAttr.stairsDir || 'N').toUpperCase();
            const dx = step.toX - step.fromX;
            const dy = step.toY - step.fromY;
            const exitingTop =
              (sDir === 'N' && dy > 0) ||
              (sDir === 'S' && dy < 0) ||
              (sDir === 'E' && dx > 0) ||
              (sDir === 'W' && dx < 0);
            if (exitingTop) {
              refZ = Math.max(refZ ?? 0, fromAttr.upperZ);
            }
          }
        }
      }
      const h = zone.getHeight(nx, ny, refZ);
      if (typeof h === 'number' && !Number.isNaN(h)) this.pos.z = h;
    }
    this._lastMoveTime = nowMs;
    if (t >= 1) {
      this._tileStep = null;
    }
    return true;
  }

  /**
   * Tick Outer Wrapper - represents a logical cycle / step - runs the action queue & sprite actions
   * @param {int} time
   * @returns
   */
  tickOuter(time) {
    if (!this.loaded) return;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : time;

    // Advance active snap-to-tile grid interpolation so the sprite always lands on exact tile coordinates
    if (this._tileStep) {
      const dt = this.engine?.timer?.deltaTime ?? 16.67;
      this.advanceTileStep(dt, nowMs);
    }

    // Auto-return to idle when no scripted/manual movement occurred recently
    if (
      this.currentAnimation === 'walk' &&
      !this._arcMove &&
      !this._tileStep &&
      this._lastMoveTime &&
      nowMs - this._lastMoveTime > 180
    ) {
      this._lastMoveTime = 0;
      this.setAnimation(this.defaultAnimation || 'idle');
    }

    // Advance Sprite v2 named animation & fire frame events
    const { frames, anim } = this._resolveAnimationFrames();
    if (anim && frames.length > 0) {
      const frameTime =
        anim.frameTime || (anim.speed && anim.speed > 0 ? Math.round(1000 / anim.speed) : 140);
      const loop = this._animLoopOverride !== null ? this._animLoopOverride : anim.loop !== false;
      const dt = this.engine?.timer?.deltaTime ?? 16.67;
      this._animElapsed += dt;
      if (this._animElapsed >= frameTime) {
        const steps = Math.floor(this._animElapsed / frameTime);
        this._animElapsed %= frameTime;
        let nextFrame = this.animFrame + steps;
        if (nextFrame >= frames.length) {
          if (loop) {
            nextFrame %= frames.length;
            this._lastEventFrame = -1;
          } else {
            nextFrame = frames.length - 1;
            if (this._animCallback) {
              const cb = this._animCallback;
              this._animCallback = null;
              cb(this);
            }
          }
        }
        if (nextFrame !== this.animFrame) {
          this.animFrame = nextFrame;
          this._emitFrameEvent(nextFrame);
          if (this.vertexTexBuf && this.engine?.renderManager) {
            this.engine.renderManager.updateBuffer(this.vertexTexBuf, this.getTexCoords());
          }
        }
      }
    } else if (!anim && this.currentAnimation === 'walk' && frames.length > 1) {
      const dt = this.engine?.timer?.deltaTime ?? 16.67;
      this._animElapsed += dt;
      if (this._animElapsed >= 140) {
        this._animElapsed %= 140;
        this.animFrame = (this.animFrame + 1) % frames.length;
        if (this.vertexTexBuf && this.engine?.renderManager) {
          this.engine.renderManager.updateBuffer(this.vertexTexBuf, this.getTexCoords());
        }
      }
    }

    // Update carried tower stack position with subtle sway
    if (this.carriedBy) {
      const sway = Math.sin(time * 0.005) * 0.03;
      this.pos.x = this.carriedBy.pos.x + sway;
      this.pos.y = this.carriedBy.pos.y;
      this.pos.z = this.carriedBy.pos.z + (this.carriedBy.carryHeight ?? 0.85);
    }

    // Update parabolic throw/jump arc interpolation
    if (this._arcMove) {
      const arc = this._arcMove;
      const dt = this.engine?.timer?.deltaTime ?? 16.67;
      arc.elapsed += dt;
      const p = Math.min(1, arc.elapsed / arc.duration);
      const parabola = 4 * p * (1 - p) * arc.arcHeight;
      this.pos.x = arc.start[0] + (arc.end[0] - arc.start[0]) * p;
      this.pos.y = arc.start[1] + (arc.end[1] - arc.start[1]) * p;
      this.pos.z = arc.start[2] + (arc.end[2] - arc.start[2]) * p + parabola;
      if (p >= 1) {
        const cb = arc.onComplete;
        this._arcMove = null;
        this.playAnimation('idle');
        if (cb) cb(this);
      }
    }

    // Sort activities by increasing startTime, then by id (skip when <= 1 action)
    if (this.actionList.length > 1) {
      this.actionList.sort((a, b) => {
        const dt = a.startTime - b.startTime;
        if (dt !== 0) return dt;
        return a.id > b.id ? 1 : -1;
      });
    }
    // Run & Queue for Removal when complete
    let toRemove = [];
    this.actionList.forEach(action => {
      if (!action.loaded || action.startTime > time) return;
      try {
        if (action.tick(time)) {
          toRemove.push(action); // remove from backlog
          action.onComplete(); // call completion handler
        }
      } catch (e) {
        console.error(e);
        toRemove.push(action);
      }
    });
    // clear completed activities
    toRemove.forEach(action => this.removeAction(action.id));
    // tick
    if (this.tick) this.tick(time);
  }

  /**
   * Hook for sprite implementations
   */
  init = () => {};

  /**
   * load from json specification
   * @param {string} url
   */
  async loadRemote(url) {
    let response = await fetch(url);
    if (!response.ok) {
      throw new Error();
    }
    this.update(await response.json());
  }

  /**
   * Output Dialogue to the HUD
   * @param {string} text
   * @param {boolean} showBubble
   * @param {*} dialogue
   */
  speak(text, showBubble = false, dialogue = {}) {
    if (!text && this.speech.clearHud) this.speech.clearHud();
    else {
      // speech tts output
      if (dialogue.speechOutput) {
        this.speechSynthesis(text);
        dialogue.speechOutput = false;
      }

      // dialogue box
      this.textbox = this.engine.hud.scrollText(this.id + ':> ' + text, true, {
        portrait: this.portrait ?? false,
      });

      // speech bubble?
      if (showBubble && this.speech) {
        this.speech.scrollText(text, false, {
          portrait: this.portrait ?? false,
        });
        this.speech.loadImage();
      }
    }
  }

  /**
   * Text to Speech output
   * @param {string} text
   * @param {SpeechSynthesisVoice} voice
   * @param {string} lang
   * @param {number} rate
   * @param {number} volume
   * @param {number} pitch
   */
  speechSynthesis(text, voice = null, lang = 'en', rate = null, volume = null, pitch = null) {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    if (!this.voice && typeof SpeechSynthesisUtterance !== 'undefined') {
      this.voice = new SpeechSynthesisUtterance();
    }
    const speech = this.voice;
    if (!speech) return;
    const voices = window.speechSynthesis.getVoices?.() ?? [];
    const langPrefix = String(lang || 'en')
      .toLowerCase()
      .split('-')[0];
    const langVoices = voices.filter(v =>
      String(v?.lang || '')
        .toLowerCase()
        .startsWith(langPrefix)
    );
    const pool = langVoices.length > 0 ? langVoices : voices;
    let resolvedVoice = voice;
    if (!resolvedVoice && pool.length > 0) {
      if (this.gender === 'male') {
        resolvedVoice =
          pool.find(v => /\b(male|david|daniel|alex|fred|mark|james)\b/i.test(v.name || '')) ||
          pool[0];
      } else if (this.gender === 'female') {
        resolvedVoice =
          pool.find(v =>
            /\b(female|samantha|victoria|zira|karen|kate|aria)\b/i.test(v.name || '')
          ) || pool[0];
      } else {
        resolvedVoice = pool[0];
      }
    }
    if (resolvedVoice) speech.voice = resolvedVoice;
    if (rate) speech.rate = rate;
    if (volume) speech.volume = volume;
    if (pitch) speech.pitch = pitch;
    speech.text = text;
    speech.lang = lang;
    window.speechSynthesis.speak(speech);
  }

  /**
   * handles interaction -- default (should be overridden in definition)
   * @param {*} sprite sprite which triggered interaction
   * @param {*} finish callback to call on completion
   * @returns
   */
  async interact(sprite, finish) {
    let ret = null;
    // React based on internal state
    switch (this.state) {
      default:
        break;
    }
    // If completion handler passed through - call it when done
    if (finish) finish(true);
    return ret;
  }

  /**
   * Set Facing
   * @param {string} facing
   * @param {boolean} override
   * @returns
   */
  faceDir(facing, override = false) {
    if ((!override && this.facing === facing) || facing === Direction.None) return null;
    return ActionLoader.load(this.engine, 'face', [facing], this);
  }

  /**
   * Sets a greeting text for this sprite and records it in the engine store via hud.setGreeting().
   * @param {string} greeting - The greeting text.
   * @returns {Promise<import('../queue/Action.js').default|null>} A greeting action promise.
   */
  setGreeting(greeting) {
    this.engine.hud.setGreeting(greeting);

    // Original sprite greeting behavior
    if (this.speech.clearHud) {
      this.speech.clearHud();
    }
    this.speech.writeText(greeting);
    this.speech.loadImage();
    return ActionLoader.load(this.engine, 'greeting', [greeting, { autoclose: true }], this);
  }

  /**
   * Release WebGL buffers and texture references owned by this Sprite.
   */
  dispose() {
    const gl = this.engine?.gl;
    if (gl) {
      for (const buf of [
        this.vertexPosBuf,
        this.vertexTexBuf,
        this.speechVerBuf,
        this.speechTexBuf,
      ]) {
        if (buf) gl.deleteBuffer(buf);
      }
      // Do NOT gl.deleteTexture() here: sprite textures and portraits are cached
      // and shared across instances by ResourceManager. Only clear local references.
    }
    this.texture = null;
    this.portrait = null;
    this.normalMap = null;
    this.emissiveMap = null;
    this.vertexPosBuf = null;
    this.vertexTexBuf = null;
    this.speechVerBuf = null;
    this.speechTexBuf = null;
    this.carrying = null;
    this.carriedBy = null;
    this.layerStack?.clearLayers();
    this._zip = null;
  }
}
