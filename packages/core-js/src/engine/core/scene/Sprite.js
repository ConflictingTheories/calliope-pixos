/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { Vector } from '@Engine/utils/math/vector.js';
import { AABB } from '../../utils/math/collision.js';
import { Direction } from '@Engine/utils/enums.js';
import ActionQueue from '../queue/index.js';
import { ActionLoader } from '@Engine/utils/loaders/ActionLoader.js';
import Loadable from '@Engine/core/queue/Loadable.js';
import { debug } from '@Engine/utils/debugLogger.js';
import SpriteLayerStack, { parseTintColor } from './SpriteLayerStack.js';
import {
  SPEECH_BUBBLE_TEX_COORDS,
  SPEECH_BUBBLE_VERTICES,
  buildSpeechBubbleVertices,
  drawSpriteFrame,
  getSpriteTexRect,
} from './spriteDraw.js';
import { speakSprite, synthesizeSpriteSpeech } from './spriteDialogue.js';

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
    // and pivot around x = 0, y = 0 across all camera & shadow-pass angles.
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
      if (this.defaultGreeting && typeof this.speech.show === 'function') {
        this.speech.show(this.defaultGreeting, {
          duration: 0,
          style: this.bubbleStyle || 'default',
        });
      } else if (this.speech.clearHud) {
        this.speech.clearHud();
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
   * Falls back on v1 sprites.
   * @param {string} name
   * @param {object} [opts]
   */
  get carriedUnit() {
    return this.carrying;
  }
  /**
   * @param {*} val - Val.
   */
  set carriedUnit(val) {
    this.carrying = val;
  }
  get carrierUnit() {
    return this.carriedBy;
  }
  /**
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
    const [u0, u1, vBot, vTop] = getSpriteTexRect(this);
    return [u0, vTop, u1, vTop, u1, vBot, u0, vTop, u1, vBot, u0, vBot];
  }

  /**
   * Current frame texture rectangle as `[uAtLeft, uAtRight, vBottom, vTop]`.
   * Used by the instanced sprite batcher.
   * @returns {[number, number, number, number]}
   */
  getTexRect() {
    return getSpriteTexRect(this);
  }

  /**
   * Speech Area texture
   * @returns
   */
  getSpeechBubbleTexture() {
    return SPEECH_BUBBLE_TEX_COORDS;
  }

  /**
   * Speech bubble quad vertices positioned cleanly above this sprite's head.
   * @returns {number[]}
   */
  getSpeechBubbleVertices() {
    const topZ = this._quadBounds?.top ?? this._worldSize?.[1] ?? 1.1;
    return buildSpeechBubbleVertices ? buildSpeechBubbleVertices(topZ) : SPEECH_BUBBLE_VERTICES;
  }

  /**
   * Lazily initializes speech bubble canvas, WebGL texture, and quad buffers
   * so any sprite can show floating in-scene bubbles even without `enableSpeech: true`.
   */
  ensureSpeechBubble() {
    this.enableSpeech = true;
    const rm = this.engine?.resourceManager;
    const render = this.engine?.renderManager;
    const gl = this.engine?.gl;
    if ((!this.speech || typeof this.speech.show !== 'function') && rm?.loadSpeech) {
      this.speech = rm.loadSpeech(this.id || `sprite_${this.objId}`, this.engine?.mipmap || null);
    }
    if (!this.speechTexBuf && render?.createBuffer && gl) {
      this.speechTexBuf = render.createBuffer(this.getSpeechBubbleTexture(), gl.DYNAMIC_DRAW, 2);
    }
    if (!this.speechVerBuf && render?.createBuffer && gl) {
      this.speechVerBuf = render.createBuffer(this.getSpeechBubbleVertices(), gl.STATIC_DRAW, 3);
    }
    return this.speech;
  }

  /**
   * Displays an in-world floating speech bubble above this sprite.
   * @param {string} text
   * @param {{ duration?: number, style?: string, speaker?: string|null }} [options={}]
   */
  showBubble(text, options = {}) {
    const clean = String(text ?? '').trim();
    if (!clean) {
      this.hideBubble();
      return;
    }
    const speech = this.ensureSpeechBubble();
    const dur =
      options.duration === 0 || options.duration === Infinity
        ? null
        : Math.max(250, Number(options.duration) || 3200);
    this.speechBubble = {
      text: clean,
      style: options.style || this.bubbleStyle || 'default',
      speaker: options.speaker ?? null,
      expiresAt: dur != null ? Date.now() + dur : null,
    };
    if (speech && typeof speech.show === 'function') {
      speech.show(clean, {
        ...options,
        style: this.speechBubble.style,
        speaker: this.speechBubble.speaker,
      });
    }
  }

  /**
   * Hides this sprite's floating speech bubble.
   */
  hideBubble() {
    this.speechBubble = null;
    if (this.speech && typeof this.speech.hide === 'function') {
      this.speech.hide();
    } else if (this.speech?.clearHud) {
      this.speech.clearHud();
    }
  }

  /**
   * Returns true if this sprite currently has an active, unexpired speech bubble.
   * @param {number} [nowMs=Date.now()]
   * @returns {boolean}
   */
  hasActiveSpeechBubble(nowMs = Date.now()) {
    if (this.speech && typeof this.speech.isActive === 'function') {
      const active = this.speech.isActive(nowMs);
      if (!active && this.speechBubble) this.speechBubble = null;
      return active;
    }
    if (!this.speechBubble?.text) return false;
    if (this.speechBubble.expiresAt != null && nowMs >= this.speechBubble.expiresAt) {
      this.speechBubble = null;
      return false;
    }
    return true;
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
    drawSpriteFrame(this);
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
    speakSprite(this, text, showBubble, dialogue);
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
    synthesizeSpriteSpeech(this, text, voice, lang, rate, volume, pitch);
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
  setGreeting(greeting, options = {}) {
    this.engine?.hud?.setGreeting?.(greeting);
    this.greeting = String(greeting ?? '').trim();
    if (this.greeting) {
      this.showBubble(this.greeting, {
        duration: options.duration ?? 4000,
        style: options.style || 'default',
        speaker: options.speaker ?? null,
      });
    } else {
      this.hideBubble();
    }
    return ActionLoader.load(this.engine, 'greeting', [this.greeting, { autoclose: true }], this);
  }

  /**
   * Release WebGL buffers and texture references owned by this Sprite.
   */
  dispose() {
    const gl = this.engine?.gl;
    if (gl) {
      if (this._vaoCache && typeof gl.deleteVertexArray === 'function') {
        for (const vao of this._vaoCache.values()) {
          if (vao) gl.deleteVertexArray(vao);
        }
      }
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
    this._vaoCache?.clear?.();
    this._vaoCache = null;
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
