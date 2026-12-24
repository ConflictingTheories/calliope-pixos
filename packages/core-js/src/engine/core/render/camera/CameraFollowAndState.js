/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import {
  MIN_PITCH_DEG,
  MAX_PITCH_DEG,
  DEFAULT_PITCH_DEG,
  MIN_DISTANCE,
  MAX_DISTANCE,
  DEFAULT_DISTANCE,
  MIN_FOV,
  MAX_FOV,
  clampCameraNum as clamp,
  finiteOr,
} from './CameraRigController.js';

function getWorld(cam) {
  return cam.renderingManager?.engine?.world || cam.renderingManager?.engine?.spritz?.world;
}

/**
 * Resolves the active follow target's world position (if bound or sane-default avatar).
 * @param {object} cam - Camera instance.
 * @returns {{ x: number, y: number, z: number }|null}
 */
export function resolveCameraFollowPosition(cam) {
  const world = getWorld(cam);

  // 1. Direct entity reference (ignore stale/removed sprites from inactive zones)
  if (cam.followTarget && typeof cam.followTarget === 'object') {
    const staleZone =
      cam.followTarget.zone && world?.currentZone && cam.followTarget.zone !== world.currentZone;
    if (cam.followTarget.removed || cam.followTarget.zone?._active === false || staleZone) {
      cam.followTarget = null;
    } else {
      const p = cam.followTarget.pos || cam.followTarget.position;
      if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
        return { x: p.x, y: p.y, z: (Number.isFinite(p.z) ? p.z : 0) - 1 };
      }
    }
  }

  // 2. Explicit bound target ID (prefer active zone sprite)
  const explicitId = cam.boundTargetId || world?._cameraTarget || null;
  if (explicitId && world) {
    const sprite =
      world.currentZone?.getSpriteById?.(explicitId) ||
      (world.spriteDict?.[explicitId]?.zone?._active !== false
        ? world.spriteDict?.[explicitId]
        : null);
    if (
      sprite &&
      !sprite.removed &&
      sprite.pos &&
      Number.isFinite(sprite.pos.x) &&
      Number.isFinite(sprite.pos.y)
    ) {
      return {
        x: sprite.pos.x,
        y: sprite.pos.y,
        z: (Number.isFinite(sprite.pos.z) ? sprite.pos.z : 0) - 1,
      };
    }
  }

  // 3. Sane default: auto-follow active zone's bindCamera sprite or 'avatar'
  if (
    !cam._explicitlyUnbound &&
    cam.mode !== 'free' &&
    cam.mode !== 'scripted' &&
    world?.currentZone
  ) {
    const boundSprite = world.currentZone.spriteList?.find?.(s => s && !s.removed && s.bindCamera);
    const avatar = boundSprite || world.currentZone.getSpriteById?.('avatar');
    if (
      avatar &&
      !avatar.removed &&
      avatar.pos &&
      Number.isFinite(avatar.pos.x) &&
      Number.isFinite(avatar.pos.y)
    ) {
      return {
        x: avatar.pos.x,
        y: avatar.pos.y,
        z: (Number.isFinite(avatar.pos.z) ? avatar.pos.z : 0) - 1,
      };
    }
  }

  return null;
}

/**
 * Advances smooth target follow if active and not overridden by a cutaway/tween/freecam.
 * @param {object} cam - Camera instance.
 * @param {number} [dtSec=1/60]
 */
export function stepCameraFollow(cam, dtSec = 1 / 60) {
  if (cam.renderingManager?.engine?._freecamActive) return;
  if (cam.mode === 'free' || cam.mode === 'scripted') return;
  if (cam._railActive) return;
  if (cam._cutawayStack && cam._cutawayStack.length > 0) return;
  if (cam._rigTween) return;

  const targetPos = cam._resolveFollowPosition();
  if (!targetPos) return;

  const dist = Math.hypot(targetPos.x - cam.cameraPosition.x, targetPos.y - cam.cameraPosition.y);
  if (cam._snapNextFollow || dist > 12) {
    cam._setFocusPoint(targetPos.x, targetPos.y, targetPos.z);
    cam._snapNextFollow = false;
  } else {
    const lerp = 1 - Math.exp(-10.5 * Math.max(0, Math.min(dtSec, 0.1)));
    cam._setFocusPoint(
      cam.cameraPosition.x + (targetPos.x - cam.cameraPosition.x) * lerp,
      cam.cameraPosition.y + (targetPos.y - cam.cameraPosition.y) * lerp,
      cam.cameraPosition.z + (targetPos.z - cam.cameraPosition.z) * lerp
    );
  }
}

/**
 * Binds the camera to smoothly follow a sprite ID or entity object.
 */
export function bindCameraTarget(cam, target, opts = {}) {
  if (!target) {
    cam.unbindTarget();
    return;
  }
  const world = getWorld(cam);
  cam._explicitlyUnbound = false;
  if (typeof target === 'string') {
    cam.boundTargetId = target;
    cam.followTarget = null;
    if (world) world._cameraTarget = target;
  } else if (typeof target === 'object') {
    cam.boundTargetId = target.id || null;
    cam.followTarget = target;
    if (world && target.id) world._cameraTarget = target.id;
  }
  cam.mode = 'follow';
  if (opts.snap) {
    cam._snapNextFollow = true;
    cam._stepFollow();
    cam._rebuildViewMatrix();
  }
}

/**
 * Unbinds the camera from any follow target and switches to stationary 'fixed' mode.
 */
export function unbindCameraTarget(cam) {
  const world = getWorld(cam);
  cam.boundTargetId = null;
  cam.followTarget = null;
  cam._explicitlyUnbound = true;
  if (world) world._cameraTarget = null;
  if (cam.mode === 'follow') cam.mode = 'fixed';
}

/**
 * Explicitly focuses the camera on a sprite ID or world coordinates.
 */
export function applyCameraFocusOn(cam, target, opts = {}) {
  let coords = null;
  if (typeof target === 'string') {
    const world = getWorld(cam);
    const spr = world?.currentZone?.getSpriteById?.(target) || world?.spriteDict?.[target];
    if (spr?.pos) {
      coords = [spr.pos.x ?? 0, spr.pos.y ?? 0, (spr.pos.z ?? 0) - 1];
    }
  } else if (Array.isArray(target)) {
    coords = [finiteOr(target[0], 0), finiteOr(target[1], 0), finiteOr(target[2], 0)];
  } else if (target && typeof target === 'object') {
    coords = [finiteOr(target.x, 0), finiteOr(target.y, 0), finiteOr(target.z, 0)];
  }
  if (!coords) return false;

  if (!opts.keepBinding) {
    cam.unbindTarget();
  }
  const dur = opts.instant ? 0 : finiteOr(opts.durationMs ?? opts.duration, 320);
  if (dur <= 0) {
    cam._rigTween = null;
    cam._yawTargetDeg = undefined;
    cam._pitchTargetDeg = undefined;
    cam._setFocusPoint(coords[0], coords[1], coords[2]);
    cam._setOrientationDeg(opts.yaw, opts.pitch, opts.distance, opts.fov);
    cam._rebuildViewMatrix();
    return true;
  }
  cam._startRigTween({
    targetPos: coords,
    targetYawDeg: opts.yaw,
    targetPitchDeg: opts.pitch,
    targetDistance: opts.distance,
    targetFov: opts.fov,
    durationMs: dur,
  });
  return true;
}

/**
 * Explicitly sets camera yaw (deg), pitch (deg, clamped [5..82]), and/or distance ([3..60]).
 */
export function setCameraAngles(cam, yawDeg, pitchDeg, distance, durationMs = 0) {
  const clampedPitch =
    pitchDeg !== undefined
      ? clamp(pitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG, DEFAULT_PITCH_DEG)
      : undefined;
  const clampedDist =
    distance !== undefined
      ? clamp(distance, MIN_DISTANCE, MAX_DISTANCE, DEFAULT_DISTANCE)
      : undefined;
  const dur = Math.max(0, finiteOr(durationMs, 0));
  if (dur <= 0) {
    cam._rigTween = null;
    cam._yawTargetDeg = undefined;
    cam._pitchTargetDeg = undefined;
    cam._setOrientationDeg(yawDeg, clampedPitch, clampedDist);
    cam._rebuildViewMatrix();
    return;
  }
  cam._startRigTween({
    targetYawDeg: yawDeg,
    targetPitchDeg: clampedPitch,
    targetDistance: clampedDist,
    durationMs: dur,
  });
}

/**
 * Captures a full, restorable snapshot of the camera state (including bound target).
 */
export function snapshotCamera(cam) {
  const base = cam._cutawayStack && cam._cutawayStack.length > 0 ? cam._cutawayStack[0] : null;
  if (base) {
    return {
      target: [...base.target],
      yawDeg: base.yawDeg,
      pitchDeg: base.pitchDeg,
      distance: base.distance,
      fov: base.fov,
      mode: base.mode ?? cam.mode,
      boundTargetId: base.boundTargetId ?? cam.getBoundTarget(),
      explicitlyUnbound: Boolean(base.explicitlyUnbound),
      rigManaged: Boolean(base.rigManaged),
      hd2dActive: Boolean(cam._hd2dActive),
    };
  }
  return {
    target: [cam.cameraPosition.x, cam.cameraPosition.y, cam.cameraPosition.z],
    yawDeg: cam._yawTargetDeg ?? cam.getYawDeg(),
    pitchDeg: clamp(
      cam._pitchTargetDeg ?? cam.getPitchDeg(),
      MIN_PITCH_DEG,
      MAX_PITCH_DEG,
      DEFAULT_PITCH_DEG
    ),
    distance: cam.cameraDistance,
    fov: cam.fov,
    mode: cam.mode,
    boundTargetId: cam.getBoundTarget(),
    explicitlyUnbound: Boolean(cam._explicitlyUnbound),
    rigManaged: Boolean(cam._rigManaged),
    hd2dActive: Boolean(cam._hd2dActive),
  };
}

/**
 * Restores a previously captured camera snapshot, unwinding any cutaways,
 * orbit mode, tweens, and optional camera effects.
 */
export function restoreCamera(cam, snap, opts = {}) {
  if (!snap || typeof snap !== 'object') return;
  const durationMs = Math.max(0, finiteOr(opts.durationMs, 280));
  const clearEffects = opts.clearEffects !== false;

  cam._cutawayStack = [];
  cam._railActive = false;
  cam._orbitMode = null;
  cam._rigTween = null;
  cam._yawTargetDeg = undefined;
  cam._pitchTargetDeg = undefined;

  if (clearEffects) {
    cam.renderingManager?.cameraEffects?.stopShake?.();
    cam.renderingManager?.cameraEffects?.resetZoom?.();
  }

  const world = getWorld(cam);
  if (!opts.preserveBinding) {
    cam._explicitlyUnbound = Boolean(snap.explicitlyUnbound);
    cam.boundTargetId = snap.boundTargetId || null;
    if (world) world._cameraTarget = cam.boundTargetId;
    cam.mode = snap.mode || (cam.boundTargetId ? 'follow' : 'fixed');
  }
  cam._hd2dActive = Boolean(snap.hd2dActive);

  let destTarget = Array.isArray(snap.target) ? [...snap.target] : [8, 8, -1];
  if (cam.getBoundTarget()) {
    const livePos = cam._resolveFollowPosition();
    if (livePos) destTarget = [livePos.x, livePos.y, livePos.z];
  }

  const destYaw = finiteOr(snap.yawDeg, 0);
  const destPitch = clamp(snap.pitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG, DEFAULT_PITCH_DEG);
  const destDist = clamp(snap.distance, MIN_DISTANCE, MAX_DISTANCE, DEFAULT_DISTANCE);
  const destFov = clamp(snap.fov, MIN_FOV, MAX_FOV, cam._hd2dActive ? 34 : 45);

  if (durationMs <= 0) {
    cam._rigManaged = Boolean(snap.rigManaged);
    cam._setFocusPoint(destTarget[0], destTarget[1], destTarget[2]);
    cam._setOrientationDeg(destYaw, destPitch, destDist, destFov);
    cam._rebuildViewMatrix();
    return;
  }

  cam._startRigTween({
    targetPos: destTarget,
    targetYawDeg: destYaw,
    targetPitchDeg: destPitch,
    targetDistance: destDist,
    targetFov: destFov,
    durationMs,
    onDone: () => {
      cam._rigManaged = Boolean(snap.rigManaged);
    },
  });
}

/**
 * Resets the camera to clean default (or 2.5HD) angles and re-centers on the bound target.
 */
export function resetCamera(cam, optsOrDuration = 280) {
  const opts =
    typeof optsOrDuration === 'number' ? { durationMs: optsOrDuration } : optsOrDuration || {};
  const durationMs = Math.max(0, finiteOr(opts.durationMs, 280));
  cam._cutawayStack = [];
  cam._railActive = false;
  cam._orbitMode = null;
  cam._rigTween = null;
  cam._yawTargetDeg = undefined;
  cam._pitchTargetDeg = undefined;
  cam._rigManaged = false;
  cam.renderingManager?.cameraEffects?.stopShake?.();
  cam.renderingManager?.cameraEffects?.resetZoom?.();

  const livePos = cam._resolveFollowPosition();
  const destTarget = livePos
    ? [livePos.x, livePos.y, livePos.z]
    : [cam.cameraPosition.x, cam.cameraPosition.y, cam.cameraPosition.z];
  const destFov = cam._hd2dActive ? 34 : 45;

  if (durationMs <= 0) {
    cam._setFocusPoint(destTarget[0], destTarget[1], destTarget[2]);
    cam._setOrientationDeg(0, DEFAULT_PITCH_DEG, DEFAULT_DISTANCE, destFov);
    cam._rebuildViewMatrix();
    return;
  }

  cam._startRigTween({
    targetPos: destTarget,
    targetYawDeg: 0,
    targetPitchDeg: DEFAULT_PITCH_DEG,
    targetDistance: DEFAULT_DISTANCE,
    targetFov: destFov,
    durationMs,
    onDone: () => {
      cam._rigManaged = false;
    },
  });
}

/**
 * Handle free-mode camera input (WASD/arrows move, QE yaw, RF pitch, +/- zoom).
 */
export function handleCameraFreeInput(cam) {
  const engine = cam.renderingManager?.engine;
  if (engine?.isGameplayLocked?.()) return;
  const kb = engine?.inputManager?.keyboard || engine?.keyboard;
  if (!kb || !kb.activeCodes) return;

  const codes = kb.activeCodes.map(c => (c || '').toString().toLowerCase());
  const has = (...keys) => keys.some(k => codes.includes(k));
  let moved = false;

  if (has('w', 'arrowup')) {
    cam.translateCam('UP');
    moved = true;
  }
  if (has('s', 'arrowdown')) {
    cam.translateCam('DOWN');
    moved = true;
  }
  if (has('a', 'arrowleft')) {
    cam.translateCam('LEFT');
    moved = true;
  }
  if (has('d', 'arrowright')) {
    cam.translateCam('RIGHT');
    moved = true;
  }

  if (has('q')) {
    cam._setOrientationDeg(cam.getYawDeg() - 1.8);
    moved = true;
  }
  if (has('e')) {
    cam._setOrientationDeg(cam.getYawDeg() + 1.8);
    moved = true;
  }

  if (has('r')) {
    cam._setOrientationDeg(undefined, cam.getPitchDeg() - 1.5);
    moved = true;
  }
  if (has('f')) {
    cam._setOrientationDeg(undefined, cam.getPitchDeg() + 1.5);
    moved = true;
  }

  if (has('=', '+')) {
    cam._setOrientationDeg(undefined, undefined, cam.cameraDistance - 0.5);
    moved = true;
  }
  if (has('-', '_')) {
    cam._setOrientationDeg(undefined, undefined, cam.cameraDistance + 0.5);
    moved = true;
  }

  if (moved) {
    cam._rebuildViewMatrix();
  }
}
