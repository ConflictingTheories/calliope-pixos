/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { Direction } from '@Engine/utils/enums.js';

const HORIZONTAL_MIRROR = {
  SW: 'SE',
  SE: 'SW',
  NW: 'NE',
  NE: 'NW',
  W: 'E',
  E: 'W',
};

const CARDINAL_FALLBACK = {
  SE: 'S',
  SW: 'S',
  NE: 'N',
  NW: 'N',
};

/**
 * Emits a named animation frame event if defined on the active animation clip.
 * @param {import('../Sprite.js').default} sprite
 * @param {number} frameIdx
 */
export function emitSpriteFrameEvent(sprite, frameIdx) {
  if (sprite._lastEventFrame === frameIdx) return;
  sprite._lastEventFrame = frameIdx;
  const anim = sprite.animations?.[sprite.currentAnimation];
  const eventName = anim?.events?.[String(frameIdx)];
  if (!eventName) return;
  if (sprite._animEventCallback) sprite._animEventCallback(eventName, frameIdx, sprite);
  if (typeof sprite.onFrameEvent === 'function') sprite.onFrameEvent(eventName, frameIdx, sprite);
  sprite.engine?.eventSystem?.emit?.('sprite:frame_event', {
    spriteId: sprite.id,
    animation: sprite.currentAnimation,
    frame: frameIdx,
    event: eventName,
  });
}

/**
 * Plays a named animation pose (Sprite Schema v2) with optional completion/event callbacks.
 * @param {import('../Sprite.js').default} sprite
 * @param {string} name
 * @param {Record<string, any>} [opts={}]
 */
export function playSpriteAnimation(sprite, name, opts = {}) {
  const resolved =
    sprite.animations && sprite.animations[name]
      ? name
      : sprite.animations && sprite.animations[sprite.defaultAnimation]
        ? sprite.defaultAnimation
        : name;
  if (sprite.currentAnimation === resolved && !opts.force) {
    if (typeof opts.onComplete === 'function') sprite._animCallback = opts.onComplete;
    if (typeof opts.onEvent === 'function') sprite._animEventCallback = opts.onEvent;
    return;
  }
  sprite.currentAnimation = resolved;
  sprite.animFrame = 0;
  sprite._animElapsed = 0;
  sprite._lastEventFrame = -1;
  sprite._animCallback = typeof opts.onComplete === 'function' ? opts.onComplete : null;
  sprite._animEventCallback = typeof opts.onEvent === 'function' ? opts.onEvent : null;
  sprite._animLoopOverride = opts.loop !== undefined ? Boolean(opts.loop) : null;
  emitSpriteFrameEvent(sprite, 0);
  if (sprite.vertexTexBuf && sprite.engine?.renderManager) {
    sprite.engine.renderManager.updateBuffer(sprite.vertexTexBuf, sprite.getTexCoords());
  }
}

/**
 * Resolves active animation frames and horizontal mirroring for a sprite's facing + cameraDir.
 * @param {import('../Sprite.js').default} sprite
 * @returns {{ frames: Array<any>, mirrorX: boolean, anim: Record<string, any>|null }}
 */
export function resolveSpriteAnimationFrames(sprite) {
  const sequence = Direction.spriteSequence(
    sprite.facing,
    sprite.engine?.renderManager?.camera?.cameraDir || 'N'
  );

  const resolveDirectionalSheet = dirMap => {
    if (!dirMap || typeof dirMap !== 'object') return null;
    const mirrorFlag = sprite.mirrorDiagonals ?? sprite.json?.mirrorDiagonals;
    let frames = dirMap[sequence];
    let mirrorX = false;

    if (!frames) {
      const mirrorDir = HORIZONTAL_MIRROR[sequence];
      if (mirrorDir && dirMap[mirrorDir]) {
        frames = dirMap[mirrorDir];
        mirrorX = true;
      } else if (mirrorFlag && sequence === 'S' && dirMap['SE']) {
        frames = dirMap['SE'];
      } else if (mirrorFlag && sequence === 'N' && dirMap['NE']) {
        frames = dirMap['NE'];
      }
    }

    if (!frames) {
      const cardinal = CARDINAL_FALLBACK[sequence];
      if (cardinal && dirMap[cardinal]) {
        frames = dirMap[cardinal];
      } else {
        const firstKey = Object.keys(dirMap)[0];
        frames = dirMap['SE'] || dirMap['S'] || dirMap['N'] || dirMap[firstKey];
      }
    }
    return Array.isArray(frames) ? { frames, mirrorX } : null;
  };

  const anim =
    sprite.animations?.[sprite.currentAnimation] ||
    sprite.animations?.[sprite.defaultAnimation] ||
    null;

  if (anim && anim.frames) {
    if (Array.isArray(anim.frames)) {
      const base = resolveDirectionalSheet(sprite.frames) ||
        resolveDirectionalSheet(sprite.directions) || { frames: [[0, 0]], mirrorX: false };
      const mapped = anim.frames
        .map(idx => (Array.isArray(idx) ? idx : base.frames[idx % Math.max(1, base.frames.length)]))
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

  const defaultSheet = resolveDirectionalSheet(sprite.frames) ||
    resolveDirectionalSheet(sprite.directions) || { frames: [[0, 0]], mirrorX: false };
  return { frames: defaultSheet.frames, mirrorX: defaultSheet.mirrorX, anim: null };
}
