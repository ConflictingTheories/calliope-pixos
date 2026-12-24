/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { create, rotate, translate } from '../../../utils/math/matrix4.js';
import { Vector, degToRad } from '../../../utils/math/vector.js';
import { projectScreenToTile, buildLookAtViewMatrix } from './CameraProjection.js';

const AXIS_X = [1, 0, 0];
const AXIS_Y = [0, 1, 0];
const AXIS_Z = [0, 0, 1];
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
  snapCameraYaw,
  cycleCameraPitchPreset,
  pushCameraCutaway,
  popCameraCutaway,
  clearCameraCutaways,
  startCameraRigTween,
  applyCameraHD2DPreset,
  enableCameraOrbitMode,
  stepCameraRig,
} from './CameraRigController.js';
import {
  resolveCameraFollowPosition,
  stepCameraFollow,
  bindCameraTarget,
  unbindCameraTarget,
  applyCameraFocusOn,
  setCameraAngles,
  snapshotCamera,
  restoreCamera,
  resetCamera,
  handleCameraFreeInput,
} from './CameraFollowAndState.js';

/**
 * Camera - Manages camera position, orientation, binding/follow, cutaways, and view matrix
 * for 3D rendering using a single unified Z-up right-handed projection convention.
 */
export class Camera {
  /**
   * Creates an instance of Camera.
   * @param {RenderManager} renderingManager - The rendering manager instance.
   */
  constructor(renderingManager) {
    /** @type {RenderManager} */
    this.renderingManager = renderingManager;
    /** @type {Float32Array} */
    this.uViewMat = create();
    /** @type {number} */
    this.fov = 45;
    /** @type {number} */
    this.zNear = 0.1;
    /** @type {number} */
    this.zFar = 160.0;
    /** @type {number[]} */
    this._scratchTrans = [0, 0, 0];
    /** @type {number[]} */
    this._scratchNegOffset = [0, 0, 0];
    /** @type {number|null} */
    this._lastCamStepTime = null;
    /** @type {Vector} */
    this.thetaLimits = new Vector(...[1.5 * Math.PI, 1.8 * Math.PI, 0]);
    /** @type {number} */
    this.cameraAngle = 45;
    /** @type {Vector} */
    this.cameraVector = new Vector(...[1, 0, 0]);
    /** @type {string} */
    this.cameraDir = 'N';

    // Focus/look-at point (cameraPosition & cameraTarget stay synchronized)
    /** @type {Vector} */
    this.cameraPosition = new Vector(8, 8, -1);
    /** @type {Vector} */
    this.cameraTarget = new Vector(8, 8, -1);
    /** @type {Vector} */
    this.cameraOffset = new Vector(0, 0, 0);
    /** @type {Vector} Computed world-space eye position */
    this.eyePosition = new Vector(8, 19, 11);

    // Canonical degree orientation & distance (radian yaw/pitch accessors delegate to these)
    /** @type {number} Positive camera distance from target */
    this.cameraDistance = DEFAULT_DISTANCE;

    this._yawDeg = 0;
    this._yawTargetDeg = undefined;
    this._pitchDeg = DEFAULT_PITCH_DEG;
    this._pitchTargetDeg = undefined;

    // Rig / cutaway / orbit / rail state
    this._rigManaged = false;
    this._railActive = false;
    this._orbitMode = null;
    this._rigTween = null;
    this._cutawayStack = [];
    this._snapNextFollow = false;

    /**
     * Camera mode: 'fixed' | 'free' | 'follow' | 'scripted'
     * Defaults to 'fixed' so gameplay keys (WASD/QE/RF) are never hijacked unless
     * free-cam mode is explicitly enabled.
     * @type {string}
     */
    this.mode = 'fixed';
    /** @type {string|null} Bound sprite ID for follow mode */
    this.boundTargetId = null;
    /** @type {object|null} Follow target entity for 'follow' mode */
    this.followTarget = null;
    /** @type {boolean} True when a script explicitly called unbindTarget() */
    this._explicitlyUnbound = false;
    /** @type {boolean} True when 2.5HD preset is active */
    this._hd2dActive = false;
    /** @type {Function|null} Script function for 'scripted' mode */
    this.scriptFn = null;
  }

  /**
   * Yaw in radians around world Z (backed by `_yawDeg`).
   * @returns {number}
   */
  get yaw() {
    return degToRad(this._yawDeg);
  }
  set yaw(rad) {
    this._yawDeg = finiteOr((rad * 180) / Math.PI, this._yawDeg);
  }

  /**
   * Pitch in radians from top-down (backed by `_pitchDeg`, clamped to [5°, 82°]).
   * @returns {number}
   */
  get pitch() {
    return degToRad(this._pitchDeg);
  }
  set pitch(rad) {
    this._pitchDeg = clamp((rad * 180) / Math.PI, MIN_PITCH_DEG, MAX_PITCH_DEG, DEFAULT_PITCH_DEG);
  }

  /**
   * Returns current yaw in degrees.
   * @returns {number}
   */
  getYawDeg = () => finiteOr(this._yawDeg, 0);

  /**
   * Returns current pitch in degrees (clamped to safe bounds [5, 82]).
   * @returns {number}
   */
  getPitchDeg = () => clamp(this._pitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG, DEFAULT_PITCH_DEG);

  /**
   * Returns the computed world-space eye position of the camera.
   * @returns {Vector}
   */
  getEyePosition = () => {
    return new Vector(this.eyePosition.x, this.eyePosition.y, this.eyePosition.z);
  };

  /**
   * Synchronizes cameraTarget and cameraPosition so all readers stay consistent.
   * @private
   */
  _setFocusPoint = (x, y, z) => {
    const fx = finiteOr(x, this.cameraTarget?.x ?? 8);
    const fy = finiteOr(y, this.cameraTarget?.y ?? 8);
    const fz = finiteOr(z, this.cameraTarget?.z ?? -1);
    this.cameraPosition.x = fx;
    this.cameraPosition.y = fy;
    this.cameraPosition.z = fz;
    this.cameraTarget.x = fx;
    this.cameraTarget.y = fy;
    this.cameraTarget.z = fz;
  };

  /**
   * Synchronizes radian and degree orientation fields.
   * @private
   */
  _setOrientationDeg = (yawDeg, pitchDeg, distance, fov) => {
    if (yawDeg !== undefined) {
      this._yawDeg = finiteOr(yawDeg, this.getYawDeg());
    }
    if (pitchDeg !== undefined) {
      this._pitchDeg = clamp(pitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG, DEFAULT_PITCH_DEG);
    }
    if (distance !== undefined) {
      const d = clamp(distance, MIN_DISTANCE, MAX_DISTANCE, DEFAULT_DISTANCE);
      this.cameraDistance = d;
    }
    if (fov !== undefined) {
      this.fov = clamp(fov, MIN_FOV, MAX_FOV, 45);
    }
  };

  /**
   * Rebuilds `uViewMat` using the single canonical Z-up right-handed projection convention
   * (consistent with `RenderManager.initProjection`'s clip-Y flip). Guaranteed never to
   * mirror, invert, flip upside down, or produce NaNs.
   * @private
   */
  _rebuildViewMatrix = () => {
    const pitchDeg = clamp(
      typeof this._pitchDeg === 'number'
        ? this._pitchDeg
        : this.cameraAngle * (this.cameraVector?.x || 1),
      MIN_PITCH_DEG,
      MAX_PITCH_DEG,
      DEFAULT_PITCH_DEG
    );
    const yawDeg = finiteOr(
      typeof this._yawDeg === 'number'
        ? this._yawDeg
        : this.cameraAngle * (this.cameraVector?.z || 0),
      0
    );
    const rollDeg = finiteOr(this.cameraAngle * (this.cameraVector?.y || 0), 0);

    this._pitchDeg = pitchDeg;
    this._yawDeg = yawDeg;

    const baseDist = clamp(
      Number.isFinite(this.cameraDistance) ? this.cameraDistance : DEFAULT_DISTANCE,
      MIN_DISTANCE,
      MAX_DISTANCE,
      DEFAULT_DISTANCE
    );
    this.cameraDistance = baseDist;
    this.fov = clamp(this.fov, MIN_FOV, MAX_FOV, 45);

    // Non-destructive camera effects (shake, punch, zoom multiplier)
    const ce = this.renderingManager?.cameraEffects;
    const fxOffset = ce?.getTotalOffset?.();
    const sx = finiteOr(fxOffset?.x, 0);
    const sy = finiteOr(fxOffset?.y, 0);
    const sz = finiteOr(fxOffset?.z, 0);
    const zoomScale = clamp(ce?.getZoomScale?.() ?? 1.0, 0.25, 4.0, 1.0);
    const effectiveDist = clamp(baseDist / zoomScale, MIN_DISTANCE, MAX_DISTANCE, baseDist);

    // Sync target & position
    const tx = finiteOr(this.cameraPosition?.x ?? this.cameraTarget?.x, 8);
    const ty = finiteOr(this.cameraPosition?.y ?? this.cameraTarget?.y, 8);
    const tz = finiteOr(this.cameraPosition?.z ?? this.cameraTarget?.z, -1);
    this._setFocusPoint(tx, ty, tz);

    const m = this.uViewMat;
    m[0] = 1;
    m[1] = 0;
    m[2] = 0;
    m[3] = 0;
    m[4] = 0;
    m[5] = 1;
    m[6] = 0;
    m[7] = 0;
    m[8] = 0;
    m[9] = 0;
    m[10] = 1;
    m[11] = 0;
    m[12] = 0;
    m[13] = 0;
    m[14] = 0;
    m[15] = 1;
    const t = this._scratchTrans;
    t[0] = sx;
    t[1] = sy;
    t[2] = -effectiveDist + sz;
    translate(m, m, t);
    rotate(m, m, degToRad(pitchDeg), AXIS_X);
    if (Math.abs(rollDeg) > 1e-4) {
      rotate(m, m, degToRad(rollDeg), AXIS_Y);
    }
    rotate(m, m, degToRad(yawDeg), AXIS_Z);
    this.cameraOffset.x = -this.cameraPosition.x;
    this.cameraOffset.y = -this.cameraPosition.y;
    this.cameraOffset.z = -this.cameraPosition.z;
    const neg = this._scratchNegOffset;
    neg[0] = this.cameraOffset.x;
    neg[1] = this.cameraOffset.y;
    neg[2] = this.cameraOffset.z;
    translate(m, m, neg);

    // Compute world-space eye position from view-matrix back axis
    this.eyePosition.x = tx + this.uViewMat[2] * effectiveDist;
    this.eyePosition.y = ty + this.uViewMat[6] * effectiveDist;
    this.eyePosition.z = tz + this.uViewMat[10] * effectiveDist;

    // Update cameraDir consistently with Direction.adjustCameraDirection
    this.cameraDir = this.getCameraDirFromYaw(yawDeg);
    const normYaw = ((yawDeg % 360) + 360) % 360;
    this.cameraVector.z = Math.round(normYaw / 45) % 8;
  };

  /**
   * Resolves the active follow target's world position (if bound or sane-default avatar).
   * @private
   * @returns {{ x: number, y: number, z: number }|null}
   */
  _resolveFollowPosition = () => resolveCameraFollowPosition(this);

  /**
   * Advances smooth target follow if active and not overridden by a cutaway/tween/freecam.
   * @private
   */
  _stepFollow = (dtSec = 1 / 60) => stepCameraFollow(this, dtSec);

  /**
   * Binds the camera to smoothly follow a sprite ID or entity object.
   * Pass `null` to unbind.
   * @param {string|object|null} target - Sprite ID or entity with `.id` / `.pos`.
   * @param {object} [opts] - { snap?: boolean }
   */
  bindTarget = (target, opts = {}) => bindCameraTarget(this, target, opts);

  /**
   * Unbinds the camera from any follow target and switches to stationary 'fixed' mode.
   */
  unbindTarget = () => unbindCameraTarget(this);

  /**
   * Returns the currently bound target ID (or null).
   * @returns {string|null}
   */
  getBoundTarget = () => {
    const world =
      this.renderingManager?.engine?.world || this.renderingManager?.engine?.spritz?.world;
    return this.boundTargetId || world?._cameraTarget || this.followTarget?.id || null;
  };

  /**
   * Explicitly focuses the camera on a sprite ID or world coordinates.
   * @param {string|number[]|{x:number,y:number,z?:number}} target
   * @param {object} [opts] - { distance, yaw, pitch, fov, durationMs, instant, keepBinding }
   */
  focusOn = (target, opts = {}) => applyCameraFocusOn(this, target, opts);

  /**
   * Explicitly sets camera yaw (deg), pitch (deg, clamped [5..82]), and/or distance ([3..60]).
   * @param {number} [yawDeg]
   * @param {number} [pitchDeg]
   * @param {number} [distance]
   * @param {number} [durationMs=0]
   */
  setAngles = (yawDeg, pitchDeg, distance, durationMs = 0) =>
    setCameraAngles(this, yawDeg, pitchDeg, distance, durationMs);

  /**
   * Captures a full, restorable snapshot of the camera state (including bound target).
   * @returns {object}
   */
  snapshot = () => snapshotCamera(this);

  /**
   * Restores a previously captured camera snapshot, unwinding any cutaways,
   * orbit mode, tweens, and optional camera effects, and returning focus to the
   * bound character or original world coordinates.
   * @param {object} snap
   * @param {object} [opts] - { durationMs?: number, clearEffects?: boolean }
   */
  restore = (snap, opts = {}) => restoreCamera(this, snap, opts);

  /**
   * Resets the camera to clean default (or 2.5HD) angles and re-centers on the bound target.
   * Clears cutaways, orbit mode, tweens, and camera shake/zoom effects.
   * @param {number|object} [optsOrDuration=280]
   */
  reset = (optsOrDuration = 280) => resetCamera(this, optsOrDuration);

  /**
   * Set the camera mode.
   * @param {string} mode - 'fixed', 'free', 'follow', or 'scripted'
   * @param {object} [options] - Mode-specific options
   * @param {object} [options.target] - Target entity or sprite ID for 'follow' mode
   * @param {Function} [options.script] - Script function for 'scripted' mode
   */
  setMode = (mode, options = {}) => {
    const validModes = ['fixed', 'free', 'follow', 'scripted'];
    if (!validModes.includes(mode)) {
      throw new Error(`Invalid camera mode: ${mode}. Must be one of ${validModes.join(', ')}`);
    }
    this.mode = mode;
    if (options.target) {
      if (typeof options.target === 'string') {
        this.boundTargetId = options.target;
        this.followTarget = null;
      } else {
        this.followTarget = options.target;
        if (options.target.id) this.boundTargetId = options.target.id;
      }
      this._explicitlyUnbound = false;
    }
    if (options.script) this.scriptFn = options.script;
  };

  /**
   * Update camera based on current mode. Called each frame.
   */
  updateByMode = () => {
    switch (this.mode) {
      case 'fixed':
        break;
      case 'free':
        this.handleFreeInput();
        break;
      case 'follow':
        this._stepFollow();
        this._rebuildViewMatrix();
        break;
      case 'scripted':
        if (this.scriptFn && typeof this.scriptFn === 'function') {
          this.scriptFn(this);
        }
        break;
    }
  };

  /**
   * Handle free-mode camera input (WASD/arrows move, QE yaw, RF pitch, +/- zoom).
   * Only active when mode is explicitly set to 'free'.
   */
  handleFreeInput = () => handleCameraFreeInput(this);

  /**
   * Sets the camera focus target and updates the view.
   * @param {Vector|number[]|{x:number,y:number,z?:number}} target The new camera target.
   */
  setTarget = target => {
    if (Array.isArray(target)) {
      this._setFocusPoint(target[0] ?? 0, target[1] ?? 0, target[2] ?? 0);
    } else if (target && typeof target === 'object') {
      this._setFocusPoint(target.x ?? 0, target.y ?? 0, target.z ?? 0);
    }
    this._rebuildViewMatrix();
  };

  /**
   * Maps an effective camera yaw angle in degrees (matching Direction.adjustCameraDirection)
   * to one of the 8 cardinal/intercardinal camera directions.
   * @param {number} yawDeg
   * @returns {string}
   */
  getCameraDirFromYaw = yawDeg => {
    const normYaw = (((Number(yawDeg) || 0) % 360) + 360) % 360;
    const dirs = ['N', 'NW', 'W', 'SW', 'S', 'SE', 'E', 'NE'];
    return dirs[Math.round(normYaw / 45) % 8];
  };

  /**
   * Resets transient rig/cutaway/orbit state on zone transitions so the new zone's
   * camera never remains stuck in a previous cutscene or flies across empty void.
   */
  resetForZoneTransition = () => {
    this._rigManaged = false;
    this._railActive = false;
    this._orbitMode = null;
    this._rigTween = null;
    this._cutawayStack = [];
    this.followTarget = null;
    this._explicitlyUnbound = false;
    this._snapNextFollow = true;
    this.renderingManager?.cameraEffects?.stopShake?.();
    this.renderingManager?.cameraEffects?.resetZoom?.();
  };

  /**
   * Updates follow tracking, smooth angle interpolation, and rebuilds the view matrix.
   */
  setCamera = dtSec => {
    let dt = 1 / 60;
    if (typeof dtSec === 'number' && Number.isFinite(dtSec) && dtSec > 0) {
      dt = Math.min(dtSec, 0.1);
    } else {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (this._lastCamStepTime !== null) {
        const elapsed = (now - this._lastCamStepTime) * 0.001;
        // Treat sub-4ms gaps (e.g. tight sync loops / tests) as one nominal 60Hz frame
        if (elapsed >= 0.004 && elapsed <= 0.1) dt = elapsed;
      }
      this._lastCamStepTime = now;
    }

    this._stepFollow(dt);

    const angleLerp = 1 - Math.exp(-11.9 * dt);
    // Smoothly tween yaw/pitch targets when snapYaw / cyclePitchPreset are invoked
    if (typeof this._yawTargetDeg === 'number') {
      const curr = this.getYawDeg();
      const next = curr + (this._yawTargetDeg - curr) * angleLerp;
      this._setOrientationDeg(next);
      if (Math.abs(this._yawTargetDeg - next) < 0.05) {
        this._setOrientationDeg(this._yawTargetDeg);
      }
    }
    if (typeof this._pitchTargetDeg === 'number') {
      const targetP = clamp(this._pitchTargetDeg, MIN_PITCH_DEG, MAX_PITCH_DEG, DEFAULT_PITCH_DEG);
      const curr = this.getPitchDeg();
      const next = curr + (targetP - curr) * angleLerp;
      this._setOrientationDeg(undefined, next);
      if (Math.abs(targetP - next) < 0.05) {
        this._setOrientationDeg(undefined, targetP);
      }
    }

    this._rebuildViewMatrix();
  };

  /**
   * Returns active camera yaw in degrees for billboard alignment across all modes.
   * @returns {number}
   */
  getEffectiveYawDeg = () => {
    if (this.uViewMat) {
      const m0 = this.uViewMat[0];
      const m4 = this.uViewMat[4];
      if (Math.hypot(m0, m4) > 1e-4) {
        return (-Math.atan2(m4, m0) * 180) / Math.PI;
      }
    }
    return this.getYawDeg();
  };

  /**
   * Smoothly orbits camera yaw and/or pitch (supports mouse drag & scripts).
   * Strictly clamped so pitch can never invert or mirror the scene.
   */
  orbitBy = (dYawDeg = 0, dPitchDeg = 0) => {
    const baseYaw = this._yawTargetDeg ?? this.getYawDeg();
    const basePitch = this._pitchTargetDeg ?? this.getPitchDeg();
    const nextYaw = baseYaw + finiteOr(dYawDeg, 0);
    const nextPitch = clamp(
      basePitch + finiteOr(dPitchDeg, 0),
      MIN_PITCH_DEG + 7,
      MAX_PITCH_DEG - 4,
      DEFAULT_PITCH_DEG
    );
    this._yawTargetDeg = nextYaw;
    this._pitchTargetDeg = nextPitch;
    this._setOrientationDeg(nextYaw, nextPitch);
    this._rebuildViewMatrix();
  };

  /**
   * Pans camera target along the camera-relative horizontal XY ground plane.
   */
  panBy = (dx = 0, dy = 0) => {
    const yawRad = degToRad(this.getEffectiveYawDeg());
    const c = Math.cos(yawRad);
    const s = Math.sin(yawRad);
    const wx = c * finiteOr(dx, 0) + s * finiteOr(dy, 0);
    const wy = -s * finiteOr(dx, 0) + c * finiteOr(dy, 0);
    this._setFocusPoint(
      this.cameraPosition.x + wx,
      this.cameraPosition.y + wy,
      this.cameraPosition.z
    );
    this._rebuildViewMatrix();
  };

  /**
   * Analytical 3D raycast from screen coordinates onto the closest elevated tile top surface.
   * @param {number} clientX
   * @param {number} clientY
   * @param {HTMLCanvasElement} canvas
   * @param {object} zone
   * @returns {{x:number, y:number, z:number, worldX:number, worldY:number}|null}
   */
  screenToTile = (clientX, clientY, canvas, zone) => {
    return projectScreenToTile(
      this.renderingManager?.uProjMat,
      this.uViewMat,
      clientX,
      clientY,
      canvas,
      zone
    );
  };

  /**
   * Changes the camera angle.
   * @param {number} dTheta - The angle delta.
   */
  changeAngle = dTheta => {
    this.orbitBy(dTheta, 0);
  };

  /**
   * Manually positions the camera and makes it look at a target.
   * @param {Vector|number[]} pos - The camera eye position.
   * @param {Vector|number[]} target - The target position.
   * @param {Vector|number[]} [up] - The up vector (defaults to world Z-up `[0, 0, 1]`).
   */
  lookAt = (pos, target, up) => {
    this.uViewMat = buildLookAtViewMatrix(pos, target, up, this.uViewMat);
  };

  /**
   * Initializes camera orientation from an existing view matrix.
   * @param {Float32Array} viewMat - The view matrix.
   */
  setFromViewMatrix = viewMat => {
    if (!viewMat) return;
    try {
      const yawDeg = (-Math.atan2(viewMat[4], viewMat[0]) * 180) / Math.PI;
      const pitchDeg = clamp(
        (Math.acos(clamp(viewMat[10], -1, 1, 0.743)) * 180) / Math.PI,
        MIN_PITCH_DEG,
        MAX_PITCH_DEG,
        DEFAULT_PITCH_DEG
      );
      this._setOrientationDeg(yawDeg, pitchDeg);
      this._rebuildViewMatrix();
    } catch {
      // keep defaults
    }
  };

  /**
   * Updates the view matrix from the unified camera angles, target, and distance.
   */
  updateViewFromAngles = () => {
    // Sync from direct mutations of cameraTarget / yaw / pitch / cameraDistance by external callers
    if (
      this.cameraTarget &&
      (this.cameraTarget.x !== this.cameraPosition.x ||
        this.cameraTarget.y !== this.cameraPosition.y ||
        this.cameraTarget.z !== this.cameraPosition.z)
    ) {
      this._setFocusPoint(this.cameraTarget.x, this.cameraTarget.y, this.cameraTarget.z);
    }
    this._pitchDeg = clamp(this._pitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG, DEFAULT_PITCH_DEG);
    if (Number.isFinite(this.cameraDistance)) {
      this.cameraDistance = clamp(
        this.cameraDistance,
        MIN_DISTANCE,
        MAX_DISTANCE,
        DEFAULT_DISTANCE
      );
    }
    this._rebuildViewMatrix();
  };

  /**
   * Translates the camera target in the specified camera-relative direction.
   * @param {string} direction - 'UP', 'LEFT', 'RIGHT', 'DOWN'.
   */
  translateCam = direction => {
    const speed = 0.5;
    switch (direction) {
      case 'UP':
        this.panBy(0, -speed);
        break;
      case 'DOWN':
        this.panBy(0, speed);
        break;
      case 'LEFT':
        this.panBy(-speed, 0);
        break;
      case 'RIGHT':
        this.panBy(speed, 0);
        break;
    }
  };

  /**
   * Rotates the camera in the specified direction with safe pitch clamping.
   * @param {string} direction - 'LEFT', 'RIGHT', 'UP', 'DOWN'.
   */
  rotateCam = direction => {
    const stepDeg = 3.0;
    switch (direction) {
      case 'LEFT':
        this.orbitBy(-stepDeg, 0);
        break;
      case 'RIGHT':
        this.orbitBy(stepDeg, 0);
        break;
      case 'UP':
        this.orbitBy(0, -stepDeg);
        break;
      case 'DOWN':
        this.orbitBy(0, stepDeg);
        break;
    }
  };

  /**
   * Zooms the camera in/out across all modes.
   * @param {number} delta - Positive zooms out (increases distance), negative zooms in.
   */
  zoom = delta => {
    const nextDist = clamp(
      this.cameraDistance + finiteOr(delta, 0),
      MIN_DISTANCE,
      MAX_DISTANCE,
      DEFAULT_DISTANCE
    );
    this._setOrientationDeg(undefined, undefined, nextDist);
    this._rebuildViewMatrix();
  };

  /**
   * Pans (orbits) the camera yaw clockwise.
   * @param {number} [radians=Math.PI/4]
   */
  panCW = (radians = Math.PI / 4) => {
    this.orbitBy((-finiteOr(radians, Math.PI / 4) * 180) / Math.PI, 0);
  };

  /**
   * Pans (orbits) the camera yaw counter-clockwise.
   * @param {number} [radians=Math.PI/4]
   */
  panCCW = (radians = Math.PI / 4) => {
    this.orbitBy((finiteOr(radians, Math.PI / 4) * 180) / Math.PI, 0);
  };

  /**
   * Pitches the camera clockwise (clamped to safe bounds).
   * @param {number} [radians=Math.PI/4]
   */
  pitchCW = (radians = Math.PI / 4) => {
    this.orbitBy(0, (-finiteOr(radians, Math.PI / 4) * 180) / Math.PI);
  };

  /**
   * Pitches the camera counter-clockwise (clamped to safe bounds).
   * @param {number} [radians=Math.PI/4]
   */
  pitchCCW = (radians = Math.PI / 4) => {
    this.orbitBy(0, (finiteOr(radians, Math.PI / 4) * 180) / Math.PI);
  };

  /**
   * Tilts the camera clockwise (clamped to safe bounds).
   * @param {number} [radians=Math.PI/4]
   */
  tiltCW = (radians = Math.PI / 4) => {
    this.orbitBy(0, (-finiteOr(radians, Math.PI / 4) * 18) / Math.PI);
  };

  /**
   * Tilts the camera counter-clockwise (clamped to safe bounds).
   * @param {number} [radians=Math.PI/4]
   */
  tiltCCW = (radians = Math.PI / 4) => {
    this.orbitBy(0, (finiteOr(radians, Math.PI / 4) * 18) / Math.PI);
  };

  snapYaw = (deltaDeg = 90, durationMs = 220) => snapCameraYaw(this, deltaDeg, durationMs);

  cyclePitchPreset = (durationMs = 220) => cycleCameraPitchPreset(this, durationMs);

  pushCutaway = (opts = {}) => pushCameraCutaway(this, opts);

  popCutaway = (durationMs = 280) => popCameraCutaway(this, durationMs);

  clearCutaways = (durationMs = 280) => clearCameraCutaways(this, durationMs);

  _startRigTween = opts => startCameraRigTween(this, opts);

  applyHD2DPreset = () => applyCameraHD2DPreset(this);

  enableOrbitMode = (opts = {}) => enableCameraOrbitMode(this, opts);

  disableOrbitMode = () => {
    this._orbitMode = null;
  };

  updateRig = deltaTime => stepCameraRig(this, deltaTime);
}

/**
 * CameraManager - Singleton factory for managing the camera instance.
 */
export default class CameraManager {
  /**
   * Creates an instance of CameraManager.
   * @param {RenderManager} renderingManager - The rendering manager instance.
   * @returns {CameraManager} The camera manager instance.
   */
  constructor(renderingManager) {
    if (
      !CameraManager.instance ||
      (renderingManager && CameraManager.instance.camera?.renderingManager !== renderingManager)
    ) {
      /** @type {Camera} */
      this.camera = new Camera(renderingManager);
      CameraManager.instance = this;
      return this;
    }
    return CameraManager.instance;
  }

  /**
   * Releases singleton reference so subsequent engine instances bind.
   */
  dispose() {
    if (CameraManager.instance === this) {
      CameraManager.instance = null;
    }
    this.camera = null;
  }
}
