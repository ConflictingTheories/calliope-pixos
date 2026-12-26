/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * CameraRigController — Cutaway stack, cubic-ease rig tweens, 2.5HD diorama preset,
 * continuous orbital mode, pitch presets, and yaw snapping for `Camera`.
 */

export const MIN_PITCH_DEG = 5;
export const MAX_PITCH_DEG = 82;
export const DEFAULT_PITCH_DEG = 42;
export const MIN_DISTANCE = 3.0;
export const MAX_DISTANCE = 60.0;
export const DEFAULT_DISTANCE = 16.5;
export const MIN_FOV = 15;
export const MAX_FOV = 90;

/**
 * Clamps a numeric value to `[min, max]`, returning `fallback` when non-finite.
 * @param {*} val
 * @param {number} min
 * @param {number} max
 * @param {number} fallback
 * @returns {number}
 */
export function clampCameraNum(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * Returns `Number(val)` when finite, else `fallback`.
 * @param {*} val
 * @param {number} fallback
 * @returns {number}
 */
export function finiteOr(val, fallback) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Smoothly snaps yaw by deltaDeg (e.g. +90 or -90) without losing follow binding.
 * @param {import('./CameraManager.js').Camera} cam
 * @param {number} [deltaDeg=90]
 * @param {number} [durationMs=220]
 */
export function snapCameraYaw(cam, deltaDeg = 90, durationMs = 220) {
  const base = cam._rigTween ? cam._rigTween.targetYawDeg : (cam._yawTargetDeg ?? cam.getYawDeg());
  const snapped = Math.round((base + finiteOr(deltaDeg, 90)) / 90) * 90;
  cam._yawTargetDeg = snapped;
  if (cam._rigManaged || cam._hd2dActive) {
    startCameraRigTween(cam, {
      targetYawDeg: snapped,
      durationMs,
    });
  }
}

/**
 * Cycles pitch between Standard (42°), Low Dramatic (64°), and High Overview (22°)
 * without losing follow binding.
 * @param {import('./CameraManager.js').Camera} cam
 * @param {number} [durationMs=220]
 */
export function cycleCameraPitchPreset(cam, durationMs = 220) {
  const presets = [42, 64, 22];
  cam._pitchPresetIdx = ((cam._pitchPresetIdx ?? 0) + 1) % presets.length;
  const nextPitch = presets[cam._pitchPresetIdx];
  cam._pitchTargetDeg = nextPitch;
  if (cam._rigManaged || cam._hd2dActive) {
    startCameraRigTween(cam, {
      targetPitchDeg: nextPitch,
      durationMs,
    });
  }
}

/**
 * Starts a cubic-ease camera rig tween for position, yaw, pitch, distance, and FOV.
 * @param {import('./CameraManager.js').Camera} cam
 * @param {object} opts
 */
export function startCameraRigTween(cam, opts) {
  const startYawDeg = cam.getYawDeg();
  const startPitchDeg = cam.getPitchDeg();
  const startTarget = [cam.cameraPosition.x, cam.cameraPosition.y, cam.cameraPosition.z];
  const targetYawDeg =
    opts.targetYawDeg !== undefined ? finiteOr(opts.targetYawDeg, startYawDeg) : startYawDeg;
  const targetPitchDeg =
    opts.targetPitchDeg !== undefined
      ? clampCameraNum(opts.targetPitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG, startPitchDeg)
      : startPitchDeg;
  const targetDistance =
    opts.targetDistance !== undefined
      ? clampCameraNum(opts.targetDistance, MIN_DISTANCE, MAX_DISTANCE, cam.cameraDistance)
      : cam.cameraDistance;
  const targetFov =
    opts.targetFov !== undefined
      ? clampCameraNum(opts.targetFov, MIN_FOV, MAX_FOV, cam.fov)
      : cam.fov;
  const targetPos = opts.targetPos || startTarget;
  const durMs = finiteOr(opts.durationMs, 220);

  if (durMs <= 0) {
    cam._rigTween = null;
    cam._setFocusPoint(targetPos[0], targetPos[1], targetPos[2]);
    cam._setOrientationDeg(targetYawDeg, targetPitchDeg, targetDistance, targetFov);
    cam._rebuildViewMatrix();
    opts.onDone?.();
    return;
  }

  cam._rigTween = {
    elapsed: 0,
    duration: Math.max(0.01, durMs / 1000),
    startYawDeg,
    targetYawDeg,
    startPitchDeg,
    targetPitchDeg,
    startDistance: cam.cameraDistance,
    targetDistance,
    startFov: cam.fov,
    targetFov,
    startTarget,
    targetPos,
    onDone: opts.onDone || null,
  };
}

/**
 * Pushes a dramatic cutaway camera state onto the stack and tweens to `opts`.
 * @param {import('./CameraManager.js').Camera} cam
 * @param {object} [opts={}]
 */
export function pushCameraCutaway(cam, opts = {}) {
  cam._cutawayStack = cam._cutawayStack || [];
  cam._cutawayStack.push({
    target: [cam.cameraPosition.x, cam.cameraPosition.y, cam.cameraPosition.z],
    yawDeg: cam._yawTargetDeg ?? cam.getYawDeg(),
    pitchDeg: clampCameraNum(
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
  });
  cam._rigManaged = true;
  cam._yawTargetDeg = undefined;
  cam._pitchTargetDeg = undefined;
  startCameraRigTween(cam, {
    targetPos: opts.target || null,
    targetYawDeg: opts.yaw !== undefined ? finiteOr(opts.yaw, cam.getYawDeg()) : undefined,
    targetPitchDeg:
      opts.pitch !== undefined
        ? clampCameraNum(opts.pitch, MIN_PITCH_DEG, MAX_PITCH_DEG, DEFAULT_PITCH_DEG)
        : undefined,
    targetDistance:
      opts.distance !== undefined
        ? clampCameraNum(opts.distance, MIN_DISTANCE, MAX_DISTANCE, DEFAULT_DISTANCE)
        : undefined,
    targetFov:
      opts.fov !== undefined ? clampCameraNum(opts.fov, MIN_FOV, MAX_FOV, cam.fov) : undefined,
    durationMs: opts.durationMs ?? 280,
  });
}

/**
 * Pops the most recent cutaway camera state and tweens smoothly back.
 * @param {import('./CameraManager.js').Camera} cam
 * @param {number} [durationMs=280]
 */
export function popCameraCutaway(cam, durationMs = 280) {
  if (!cam._cutawayStack || cam._cutawayStack.length === 0) return;
  const prev = cam._cutawayStack.pop();
  const isStackEmpty = cam._cutawayStack.length === 0;
  let destTarget = prev.target;
  if (isStackEmpty && (prev.boundTargetId || cam.getBoundTarget())) {
    const livePos = cam._resolveFollowPosition();
    if (livePos) destTarget = [livePos.x, livePos.y, livePos.z];
  }
  startCameraRigTween(cam, {
    targetPos: destTarget,
    targetYawDeg: prev.yawDeg,
    targetPitchDeg: clampCameraNum(prev.pitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG, DEFAULT_PITCH_DEG),
    targetDistance: clampCameraNum(prev.distance, MIN_DISTANCE, MAX_DISTANCE, DEFAULT_DISTANCE),
    targetFov: clampCameraNum(prev.fov, MIN_FOV, MAX_FOV, cam.fov),
    durationMs,
    onDone: () => {
      cam._rigManaged = Boolean(prev.rigManaged);
      cam._yawTargetDeg = undefined;
      cam._pitchTargetDeg = undefined;
    },
  });
}

/**
 * Unwinds the entire cutaway stack back to the original pre-cutaway state.
 * @param {import('./CameraManager.js').Camera} cam
 * @param {number} [durationMs=280]
 */
export function clearCameraCutaways(cam, durationMs = 280) {
  if (!cam._cutawayStack || cam._cutawayStack.length === 0) return;
  const base = cam._cutawayStack[0];
  cam._cutawayStack = [base];
  popCameraCutaway(cam, durationMs);
}

/**
 * Applies 2.5HD diorama projection defaults (34° FOV, 42° pitch, 16.5-unit distance, 1..160 Z range).
 * @param {import('./CameraManager.js').Camera} cam
 */
export function applyCameraHD2DPreset(cam) {
  cam._rigManaged = false;
  cam._railActive = false;
  cam._orbitMode = null;
  cam._rigTween = null;
  cam._cutawayStack = [];
  cam._hd2dActive = true;
  cam._yawTargetDeg = undefined;
  cam._pitchTargetDeg = DEFAULT_PITCH_DEG;
  cam._setOrientationDeg(undefined, DEFAULT_PITCH_DEG, DEFAULT_DISTANCE, 34);
  cam.zNear = 1.0;
  cam.zFar = 160.0;
  cam._rebuildViewMatrix();
}

/**
 * Enables continuous orbital camera mode for Live 3D Stage cutscenes.
 * @param {import('./CameraManager.js').Camera} cam
 * @param {object} [opts={}]
 */
export function enableCameraOrbitMode(cam, opts = {}) {
  cam._rigManaged = true;
  cam._orbitMode = {
    autoRotate: opts.autoRotate !== false,
    speed: finiteOr(opts.speed, 0.3), // radians/sec
    minPitch: clampCameraNum(opts.minPitch, MIN_PITCH_DEG, MAX_PITCH_DEG, 20),
    maxPitch: clampCameraNum(opts.maxPitch, MIN_PITCH_DEG, MAX_PITCH_DEG, 70),
  };
  if (opts.distance !== undefined) {
    cam._setOrientationDeg(undefined, undefined, opts.distance);
  }
  cam._rebuildViewMatrix();
}

/**
 * Updates active camera tweens, orbit rotation, follow tracking, and view matrix each frame.
 * @param {import('./CameraManager.js').Camera} cam
 * @param {number} deltaTime - Seconds since last frame.
 */
export function stepCameraRig(cam, deltaTime) {
  if (cam._railActive) return;
  const dt = Math.max(0, Math.min(finiteOr(deltaTime, 0), 0.1));

  if (cam._orbitMode?.autoRotate && !cam._rigTween) {
    const dYawDeg = (cam._orbitMode.speed * dt * 180) / Math.PI;
    cam._setOrientationDeg(cam.getYawDeg() + dYawDeg);
    cam._rebuildViewMatrix();
    return;
  }

  if (cam._rigTween) {
    const tw = cam._rigTween;
    tw.elapsed += dt;
    const rawT = Math.min(1, tw.elapsed / tw.duration);
    // easeOutCubic
    const t = 1 - Math.pow(1 - rawT, 3);

    const yawDeg = tw.startYawDeg + (tw.targetYawDeg - tw.startYawDeg) * t;
    const pitchDeg = tw.startPitchDeg + (tw.targetPitchDeg - tw.startPitchDeg) * t;
    const dist = tw.startDistance + (tw.targetDistance - tw.startDistance) * t;
    const fov = tw.startFov + (tw.targetFov - tw.startFov) * t;

    cam._setFocusPoint(
      tw.startTarget[0] + (tw.targetPos[0] - tw.startTarget[0]) * t,
      tw.startTarget[1] + (tw.targetPos[1] - tw.startTarget[1]) * t,
      tw.startTarget[2] + (tw.targetPos[2] - tw.startTarget[2]) * t
    );
    cam._setOrientationDeg(yawDeg, pitchDeg, dist, fov);
    cam._rebuildViewMatrix();

    if (rawT >= 1) {
      const cb = tw.onDone;
      cam._rigTween = null;
      if (cb) cb();
    }
    return;
  }

  // When not tweening or in a cutaway, keep follow and matrix up to date
  if (cam._rigManaged && (!cam._cutawayStack || cam._cutawayStack.length === 0)) {
    cam._stepFollow();
    cam._rebuildViewMatrix();
  }
}
