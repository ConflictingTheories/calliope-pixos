/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { Direction } from '@Engine/utils/enums.js';
import { debugError } from '../../utils/debugLogger.js';

/**
 * Returns the world-space `[hx, hy]` ground sample coordinates matching the sprite's
 * canonical rendered foot anchor (`Sprite.getGroundAnchorWorldPos()`), clamped to
 * `zone.bounds` when available so edge offsets never sample out of bounds.
 * @param {import('./Sprite.js').default} sprite
 * @param {number} x
 * @param {number} y
 * @param {object|null} [zone]
 * @returns {[number, number]}
 */
export function getSpriteFootSampleCoords(sprite, x, y, zone = null) {
  let hx;
  let hy;
  if (sprite && typeof sprite.getDrawOffsetArray === 'function') {
    const [ox, oy] = sprite.getDrawOffsetArray();
    hx = x + 0.5 + ox;
    hy = y + 0.5 + oy;
  } else {
    const ox = typeof sprite?.hotspotOffset?.x === 'number' ? sprite.hotspotOffset.x : 0.5;
    const oy = typeof sprite?.hotspotOffset?.y === 'number' ? sprite.hotspotOffset.y : 0.5;
    hx = x + ox;
    hy = y + oy;
  }
  const bounds = zone?.bounds;
  if (Array.isArray(bounds) && bounds.length >= 4) {
    const eps = 1e-4;
    if (bounds[2] > bounds[0]) {
      hx = Math.max(bounds[0], Math.min(bounds[2] - eps, hx));
    }
    if (bounds[3] > bounds[1]) {
      hy = Math.max(bounds[1], Math.min(bounds[3] - eps, hy));
    }
  }
  return [hx, hy];
}

/**
 * Moves a sprite directly to (x, y[, z]) and updates facing, walk cycle & ground height.
 * @param {import('./Sprite.js').default} sprite
 * @param {number} x
 * @param {number} y
 * @param {number|object} [zOrOpts]
 */
export function moveSpriteTo(sprite, x, y, zOrOpts) {
  const opts = zOrOpts && typeof zOrOpts === 'object' ? zOrOpts : null;
  const zVal = typeof zOrOpts === 'number' ? zOrOpts : opts?.z;
  const dx = x - sprite.pos.x;
  const dy = y - sprite.pos.y;
  if (Math.abs(dx) > 1e-4 || Math.abs(dy) > 1e-4) {
    const moveCfg =
      sprite.zone?.movement || sprite.engine?.spritz?.manifest?.settings?.movement || null;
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
    sprite.facing = nextDir;
    sprite._lastMoveTime =
      typeof performance !== 'undefined' ? performance.now() : (sprite.engine?.time ?? 0);
    if (sprite.currentAnimation === 'idle' || !sprite.currentAnimation) {
      sprite.setAnimation('walk');
    } else if (sprite.vertexTexBuf && sprite.engine?.renderManager) {
      sprite.setFrame(sprite.animFrame);
    }
  }
  sprite.pos.x = x;
  sprite.pos.y = y;
  if (typeof zVal === 'number') {
    sprite.pos.z = zVal;
  } else if (sprite.zone && typeof sprite.zone.getHeight === 'function') {
    try {
      const [hx, hy] = getSpriteFootSampleCoords(sprite, x, y, sprite.zone);
      const h = sprite.zone.getHeight(hx, hy, sprite.pos.z);
      if (typeof h === 'number' && !Number.isNaN(h)) sprite.pos.z = h;
    } catch {
      // Keep existing z if out of bounds
    }
  }
  if (opts && typeof opts.onComplete === 'function') {
    opts.onComplete(sprite);
  }
}

/**
 * Advances an active snap-to-tile grid step by `dtMs` milliseconds, interpolating
 * smoothly across the tile and snapping to exact integer tile coordinates on arrival.
 * @param {import('./Sprite.js').default} sprite
 * @param {number} dtMs
 * @param {number} [nowMs]
 * @returns {boolean}
 */
export function advanceSpriteTileStep(
  sprite,
  dtMs,
  nowMs = typeof performance !== 'undefined' ? performance.now() : 0
) {
  const step = sprite._tileStep;
  if (!step) return false;
  const prevX = sprite.pos.x;
  const prevY = sprite.pos.y;
  const prevZ = typeof sprite.pos.z === 'number' ? sprite.pos.z : null;
  step.elapsed += Math.max(0, Number(dtMs) || 0);
  const t = Math.min(1, step.elapsed / Math.max(16, step.durationMs || 220));
  const nx = t >= 1 ? step.toX : step.fromX + (step.toX - step.fromX) * t;
  const ny = t >= 1 ? step.toY : step.fromY + (step.toY - step.fromY) * t;
  sprite.pos.x = nx;
  sprite.pos.y = ny;
  const zone = step.zone || sprite.zone;
  if (zone && typeof zone.getHeight === 'function') {
    const [prevHx, prevHy] = getSpriteFootSampleCoords(sprite, prevX, prevY, zone);
    const [hx, hy] = getSpriteFootSampleCoords(sprite, nx, ny, zone);
    let refZ = prevZ;
    if (typeof zone.getCellAttribute === 'function' && zone.bounds) {
      const prevCellX = Math.floor(prevHx);
      const prevCellY = Math.floor(prevHy);
      const nextCellX = Math.floor(hx);
      const nextCellY = Math.floor(hy);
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
    const h = zone.getHeight(hx, hy, refZ);
    if (typeof h === 'number' && !Number.isNaN(h)) sprite.pos.z = h;
  }
  sprite._lastMoveTime = nowMs;
  if (t >= 1) {
    sprite._tileStep = null;
  }
  return true;
}

/**
 * Runs a logical sprite tick: tile stepping, animation advancement, carry sway,
 * parabolic arc movement, and queued actions.
 * @param {import('./Sprite.js').default} sprite
 * @param {number} time
 */
export function tickSpriteOuter(sprite, time) {
  if (!sprite.loaded) return;

  const nowMs = typeof performance !== 'undefined' ? performance.now() : time;

  // Advance active snap-to-tile grid interpolation so the sprite always lands on exact tile coordinates
  if (sprite._tileStep) {
    const dt = sprite.engine?.timer?.dtMs ?? sprite.engine?.timer?.deltaTime ?? 16.67;
    sprite.advanceTileStep(dt, nowMs);
  }

  // Auto-return to idle when no scripted/manual movement occurred recently
  if (
    sprite.currentAnimation === 'walk' &&
    !sprite._arcMove &&
    !sprite._tileStep &&
    sprite._lastMoveTime &&
    nowMs - sprite._lastMoveTime > 180
  ) {
    sprite._lastMoveTime = 0;
    sprite.setAnimation(sprite.defaultAnimation || 'idle');
  }

  // Advance Sprite v2 named animation & fire frame events
  const { frames, anim } = sprite._resolveAnimationFrames();
  if (anim && frames.length > 0) {
    const frameTime =
      anim.frameTime || (anim.speed && anim.speed > 0 ? Math.round(1000 / anim.speed) : 140);
    const loop = sprite._animLoopOverride !== null ? sprite._animLoopOverride : anim.loop !== false;
    const dt = sprite.engine?.timer?.dtMs ?? sprite.engine?.timer?.deltaTime ?? 16.67;
    sprite._animElapsed += dt;
    if (sprite._animElapsed >= frameTime) {
      const steps = Math.floor(sprite._animElapsed / frameTime);
      sprite._animElapsed %= frameTime;
      let nextFrame = sprite.animFrame + steps;
      if (nextFrame >= frames.length) {
        if (loop) {
          nextFrame %= frames.length;
          sprite._lastEventFrame = -1;
        } else {
          nextFrame = frames.length - 1;
          if (sprite._animCallback) {
            const cb = sprite._animCallback;
            sprite._animCallback = null;
            cb(sprite);
          }
        }
      }
      if (nextFrame !== sprite.animFrame) {
        sprite.animFrame = nextFrame;
        sprite._emitFrameEvent(nextFrame);
        if (sprite.vertexTexBuf && sprite.engine?.renderManager) {
          sprite.engine.renderManager.updateBuffer(sprite.vertexTexBuf, sprite.getTexCoords());
        }
      }
    }
  } else if (!anim && sprite.currentAnimation === 'walk' && frames.length > 1) {
    const dt = sprite.engine?.timer?.dtMs ?? sprite.engine?.timer?.deltaTime ?? 16.67;
    sprite._animElapsed += dt;
    if (sprite._animElapsed >= 140) {
      sprite._animElapsed %= 140;
      sprite.animFrame = (sprite.animFrame + 1) % frames.length;
      if (sprite.vertexTexBuf && sprite.engine?.renderManager) {
        sprite.engine.renderManager.updateBuffer(sprite.vertexTexBuf, sprite.getTexCoords());
      }
    }
  }

  // Update carried tower stack position with subtle sway
  if (sprite.carriedBy) {
    const sway = Math.sin(time * 0.005) * 0.03;
    sprite.pos.x = sprite.carriedBy.pos.x + sway;
    sprite.pos.y = sprite.carriedBy.pos.y;
    sprite.pos.z = sprite.carriedBy.pos.z + (sprite.carriedBy.carryHeight ?? 0.85);
  }

  // Update parabolic throw/jump arc interpolation
  if (sprite._arcMove) {
    const arc = sprite._arcMove;
    const dt = sprite.engine?.timer?.dtMs ?? sprite.engine?.timer?.deltaTime ?? 16.67;
    arc.elapsed += dt;
    const p = Math.min(1, arc.elapsed / arc.duration);
    const parabola = 4 * p * (1 - p) * arc.arcHeight;
    sprite.pos.x = arc.start[0] + (arc.end[0] - arc.start[0]) * p;
    sprite.pos.y = arc.start[1] + (arc.end[1] - arc.start[1]) * p;
    sprite.pos.z = arc.start[2] + (arc.end[2] - arc.start[2]) * p + parabola;
    if (p >= 1) {
      const cb = arc.onComplete;
      sprite._arcMove = null;
      sprite.playAnimation('idle');
      if (cb) cb(sprite);
    }
  }

  // Sort activities by increasing startTime, then by id (skip when <= 1 action)
  if (sprite.actionList.length > 1) {
    sprite.actionList.sort((a, b) => {
      const dt = a.startTime - b.startTime;
      if (dt !== 0) return dt;
      return a.id > b.id ? 1 : -1;
    });
  }
  // Run & Queue for Removal when complete
  const toRemove = [];
  sprite.actionList.forEach(action => {
    if (!action.loaded || action.startTime > time) return;
    try {
      if (action.tick(time)) {
        toRemove.push(action); // remove from backlog
        action.onComplete(); // call completion handler
      }
    } catch (e) {
      debugError('Sprite', e);
      toRemove.push(action);
    }
  });
  // clear completed activities
  toRemove.forEach(action => sprite.removeAction(action.id));
  // tick
  if (sprite.tick) sprite.tick(time);
}
