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

import {
  create,
  normalize,
  rotate,
  translate,
  set,
  mul,
  invert,
} from '../../utils/math/matrix4.js';
import { Vector, negate, degToRad } from '../../utils/math/vector.js';
import { subtractVectors } from '../../utils/math/matrix4.js';

const MIN_PITCH_DEG = 5;
const MAX_PITCH_DEG = 82;
const DEFAULT_PITCH_DEG = 42;
const MIN_DISTANCE = 3.0;
const MAX_DISTANCE = 60.0;
const DEFAULT_DISTANCE = 16.5;
const MIN_FOV = 15;
const MAX_FOV = 90;

/**
 * Clamps the value.
 * @param {*} val - Val.
 * @param {number} min - Min.
 * @param {number} max - Max.
 * @param {string} fallback - Fallback.
 * @returns {number}
 */
function clamp(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * Handles finite or.
 * @param {*} val - Val.
 * @param {string} fallback - Fallback.
 * @returns {number}
 */
function finiteOr(val, fallback) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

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

    // Unified orientation & distance (radians mirror degrees cleanly)
    /** @type {number} Yaw in radians around world Z */
    this.yaw = 0;
    /** @type {number} Pitch in radians from top-down (clamped to [5°, 82°]) */
    this.pitch = degToRad(DEFAULT_PITCH_DEG);
    /** @type {number} Positive camera distance from target */
    this.cameraDistance = DEFAULT_DISTANCE;

    // Legacy degree mirrors kept in sync for smooth tweening & backward compatibility
    this._legacyYawDeg = 0;
    this._legacyYawTarget = undefined;
    this._legacyPitchDeg = DEFAULT_PITCH_DEG;
    this._legacyPitchTarget = undefined;
    this._legacyZoomDist = -DEFAULT_DISTANCE;

    // Rig / cutaway / orbit state
    this._rigManaged = false;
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
   * Returns current yaw in degrees.
   * @returns {number}
   */
  getYawDeg = () => {
    if (Number.isFinite(this._legacyYawDeg)) return this._legacyYawDeg;
    return finiteOr((this.yaw * 180) / Math.PI, 0);
  };

  /**
   * Returns current pitch in degrees (clamped to safe bounds [5, 82]).
   * @returns {number}
   */
  getPitchDeg = () => {
    if (Number.isFinite(this._legacyPitchDeg)) {
      return clamp(this._legacyPitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG, DEFAULT_PITCH_DEG);
    }
    return clamp((this.pitch * 180) / Math.PI, MIN_PITCH_DEG, MAX_PITCH_DEG, DEFAULT_PITCH_DEG);
  };

  /**
   * Returns the computed world-space eye position of the camera.
   * @returns {Vector}
   */
  getEyePosition = () => {
    return new Vector(this.eyePosition.x, this.eyePosition.y, this.eyePosition.z);
  };

  /**
   * Synchronizes cameraTarget and cameraPosition so legacy and rig readers never diverge.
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
   * Synchronizes radian & legacy degree orientation fields safely.
   * @private
   */
  _setOrientationDeg = (yawDeg, pitchDeg, distance, fov) => {
    if (yawDeg !== undefined) {
      const y = finiteOr(yawDeg, this.getYawDeg());
      this._legacyYawDeg = y;
      this.yaw = degToRad(y);
    }
    if (pitchDeg !== undefined) {
      const p = clamp(pitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG, DEFAULT_PITCH_DEG);
      this._legacyPitchDeg = p;
      this.pitch = degToRad(p);
    }
    if (distance !== undefined) {
      const d = clamp(distance, MIN_DISTANCE, MAX_DISTANCE, DEFAULT_DISTANCE);
      this.cameraDistance = d;
      this._legacyZoomDist = -d;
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
      typeof this._legacyPitchDeg === 'number'
        ? this._legacyPitchDeg
        : finiteOr((this.pitch * 180) / Math.PI, this.cameraAngle * (this.cameraVector?.x || 1)),
      MIN_PITCH_DEG,
      MAX_PITCH_DEG,
      DEFAULT_PITCH_DEG
    );
    const yawDeg = finiteOr(
      typeof this._legacyYawDeg === 'number'
        ? this._legacyYawDeg
        : finiteOr((this.yaw * 180) / Math.PI, this.cameraAngle * (this.cameraVector?.z || 0)),
      0
    );
    const rollDeg = finiteOr(this.cameraAngle * (this.cameraVector?.y || 0), 0);

    // Keep radian/degree/distance mirrors coherent
    this._legacyPitchDeg = pitchDeg;
    this.pitch = degToRad(pitchDeg);
    this._legacyYawDeg = yawDeg;
    this.yaw = degToRad(yawDeg);

    const baseDist = clamp(
      Number.isFinite(this.cameraDistance)
        ? this.cameraDistance
        : Number.isFinite(this._legacyZoomDist)
          ? Math.abs(this._legacyZoomDist)
          : DEFAULT_DISTANCE,
      MIN_DISTANCE,
      MAX_DISTANCE,
      DEFAULT_DISTANCE
    );
    this.cameraDistance = baseDist;
    this._legacyZoomDist = -baseDist;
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

    set(create(), this.uViewMat);
    translate(this.uViewMat, this.uViewMat, [sx, sy, -effectiveDist + sz]);
    rotate(this.uViewMat, this.uViewMat, degToRad(pitchDeg), [1, 0, 0]);
    if (Math.abs(rollDeg) > 1e-4) {
      rotate(this.uViewMat, this.uViewMat, degToRad(rollDeg), [0, 1, 0]);
    }
    rotate(this.uViewMat, this.uViewMat, degToRad(yawDeg), [0, 0, 1]);
    negate(this.cameraPosition, this.cameraOffset);
    translate(this.uViewMat, this.uViewMat, this.cameraOffset.toArray());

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
  _resolveFollowPosition = () => {
    const world =
      this.renderingManager?.engine?.world || this.renderingManager?.engine?.spritz?.world;

    // 1. Direct entity reference (ignore stale/removed sprites from inactive zones)
    if (this.followTarget && typeof this.followTarget === 'object') {
      const staleZone =
        this.followTarget.zone &&
        world?.currentZone &&
        this.followTarget.zone !== world.currentZone;
      if (this.followTarget.removed || this.followTarget.zone?._active === false || staleZone) {
        this.followTarget = null;
      } else {
        const p = this.followTarget.pos || this.followTarget.position;
        if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
          return { x: p.x, y: p.y, z: (Number.isFinite(p.z) ? p.z : 0) - 1 };
        }
      }
    }

    // 2. Explicit bound target ID (prefer active zone sprite)
    const explicitId = this.boundTargetId || world?._cameraTarget || null;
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
      !this._explicitlyUnbound &&
      this.mode !== 'free' &&
      this.mode !== 'scripted' &&
      world?.currentZone
    ) {
      const boundSprite = world.currentZone.spriteList?.find?.(
        s => s && !s.removed && s.bindCamera
      );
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
  };

  /**
   * Advances smooth target follow if active and not overridden by a cutaway/tween/freecam.
   * @private
   */
  _stepFollow = () => {
    if (this.renderingManager?.engine?._freecamActive) return;
    if (this.mode === 'free' || this.mode === 'scripted') return;
    if (this._cutawayStack && this._cutawayStack.length > 0) return;
    if (this._rigTween) return;

    const targetPos = this._resolveFollowPosition();
    if (!targetPos) return;

    const dist = Math.hypot(
      targetPos.x - this.cameraPosition.x,
      targetPos.y - this.cameraPosition.y
    );
    if (this._snapNextFollow || dist > 12) {
      this._setFocusPoint(targetPos.x, targetPos.y, targetPos.z);
      this._snapNextFollow = false;
    } else {
      const lerp = 0.16;
      this._setFocusPoint(
        this.cameraPosition.x + (targetPos.x - this.cameraPosition.x) * lerp,
        this.cameraPosition.y + (targetPos.y - this.cameraPosition.y) * lerp,
        this.cameraPosition.z + (targetPos.z - this.cameraPosition.z) * lerp
      );
    }
  };

  /**
   * Binds the camera to smoothly follow a sprite ID or entity object.
   * Pass `null` to unbind.
   * @param {string|object|null} target - Sprite ID or entity with `.id` / `.pos`.
   * @param {object} [opts] - { snap?: boolean }
   */
  bindTarget = (target, opts = {}) => {
    if (!target) {
      this.unbindTarget();
      return;
    }
    const world =
      this.renderingManager?.engine?.world || this.renderingManager?.engine?.spritz?.world;
    this._explicitlyUnbound = false;
    if (typeof target === 'string') {
      this.boundTargetId = target;
      this.followTarget = null;
      if (world) world._cameraTarget = target;
    } else if (typeof target === 'object') {
      this.boundTargetId = target.id || null;
      this.followTarget = target;
      if (world && target.id) world._cameraTarget = target.id;
    }
    this.mode = 'follow';
    if (opts.snap) {
      this._snapNextFollow = true;
      this._stepFollow();
      this._rebuildViewMatrix();
    }
  };

  /**
   * Unbinds the camera from any follow target and switches to stationary 'fixed' mode.
   */
  unbindTarget = () => {
    const world =
      this.renderingManager?.engine?.world || this.renderingManager?.engine?.spritz?.world;
    this.boundTargetId = null;
    this.followTarget = null;
    this._explicitlyUnbound = true;
    if (world) world._cameraTarget = null;
    if (this.mode === 'follow') this.mode = 'fixed';
  };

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
  focusOn = (target, opts = {}) => {
    let coords = null;
    if (typeof target === 'string') {
      const world =
        this.renderingManager?.engine?.world || this.renderingManager?.engine?.spritz?.world;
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
      this.unbindTarget();
    }
    const dur = opts.instant ? 0 : finiteOr(opts.durationMs ?? opts.duration, 320);
    if (dur <= 0) {
      this._rigTween = null;
      this._legacyYawTarget = undefined;
      this._legacyPitchTarget = undefined;
      this._setFocusPoint(coords[0], coords[1], coords[2]);
      this._setOrientationDeg(opts.yaw, opts.pitch, opts.distance, opts.fov);
      this._rebuildViewMatrix();
      return true;
    }
    this._startRigTween({
      targetPos: coords,
      targetYawDeg: opts.yaw,
      targetPitchDeg: opts.pitch,
      targetDistance: opts.distance,
      targetFov: opts.fov,
      durationMs: dur,
    });
    return true;
  };

  /**
   * Explicitly sets camera yaw (deg), pitch (deg, clamped [5..82]), and/or distance ([3..60]).
   * @param {number} [yawDeg]
   * @param {number} [pitchDeg]
   * @param {number} [distance]
   * @param {number} [durationMs=0]
   */
  setAngles = (yawDeg, pitchDeg, distance, durationMs = 0) => {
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
      this._rigTween = null;
      this._legacyYawTarget = undefined;
      this._legacyPitchTarget = undefined;
      this._setOrientationDeg(yawDeg, clampedPitch, clampedDist);
      this._rebuildViewMatrix();
      return;
    }
    this._startRigTween({
      targetYawDeg: yawDeg,
      targetPitchDeg: clampedPitch,
      targetDistance: clampedDist,
      durationMs: dur,
    });
  };

  /**
   * Captures a full, restorable snapshot of the camera state (including bound target).
   * @returns {object}
   */
  snapshot = () => {
    const base = this._cutawayStack && this._cutawayStack.length > 0 ? this._cutawayStack[0] : null;
    if (base) {
      return {
        target: [...base.target],
        yawDeg: base.yawDeg,
        pitchDeg: base.pitchDeg,
        distance: base.distance,
        fov: base.fov,
        mode: base.mode ?? this.mode,
        boundTargetId: base.boundTargetId ?? this.getBoundTarget(),
        explicitlyUnbound: Boolean(base.explicitlyUnbound),
        rigManaged: Boolean(base.rigManaged),
        hd2dActive: Boolean(this._hd2dActive),
      };
    }
    return {
      target: [this.cameraPosition.x, this.cameraPosition.y, this.cameraPosition.z],
      yawDeg: this._legacyYawTarget ?? this.getYawDeg(),
      pitchDeg: clamp(
        this._legacyPitchTarget ?? this.getPitchDeg(),
        MIN_PITCH_DEG,
        MAX_PITCH_DEG,
        DEFAULT_PITCH_DEG
      ),
      distance: this.cameraDistance,
      fov: this.fov,
      mode: this.mode,
      boundTargetId: this.getBoundTarget(),
      explicitlyUnbound: Boolean(this._explicitlyUnbound),
      rigManaged: Boolean(this._rigManaged),
      hd2dActive: Boolean(this._hd2dActive),
    };
  };

  /**
   * Restores a previously captured camera snapshot cleanly, unwinding any cutaways,
   * orbit mode, tweens, and optional camera effects, and returning focus to the
   * bound character or original world coordinates.
   * @param {object} snap
   * @param {object} [opts] - { durationMs?: number, clearEffects?: boolean }
   */
  restore = (snap, opts = {}) => {
    if (!snap || typeof snap !== 'object') return;
    const durationMs = Math.max(0, finiteOr(opts.durationMs, 280));
    const clearEffects = opts.clearEffects !== false;

    this._cutawayStack = [];
    this._orbitMode = null;
    this._rigTween = null;
    this._legacyYawTarget = undefined;
    this._legacyPitchTarget = undefined;

    if (clearEffects) {
      this.renderingManager?.cameraEffects?.stopShake?.();
      this.renderingManager?.cameraEffects?.resetZoom?.();
    }

    // Restore binding first (unless preserveBinding was requested, e.g. cutscene explicitly rebound camera)
    const world =
      this.renderingManager?.engine?.world || this.renderingManager?.engine?.spritz?.world;
    if (!opts.preserveBinding) {
      this._explicitlyUnbound = Boolean(snap.explicitlyUnbound);
      this.boundTargetId = snap.boundTargetId || null;
      if (world) world._cameraTarget = this.boundTargetId;
      this.mode = snap.mode || (this.boundTargetId ? 'follow' : 'fixed');
    }
    this._hd2dActive = Boolean(snap.hd2dActive);

    // If bound to a live character, return to their current position rather than stale coords
    let destTarget = Array.isArray(snap.target) ? [...snap.target] : [8, 8, -1];
    if (this.getBoundTarget()) {
      const livePos = this._resolveFollowPosition();
      if (livePos) destTarget = [livePos.x, livePos.y, livePos.z];
    }

    const destYaw = finiteOr(snap.yawDeg, 0);
    const destPitch = clamp(snap.pitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG, DEFAULT_PITCH_DEG);
    const destDist = clamp(snap.distance, MIN_DISTANCE, MAX_DISTANCE, DEFAULT_DISTANCE);
    const destFov = clamp(snap.fov, MIN_FOV, MAX_FOV, this._hd2dActive ? 34 : 45);

    if (durationMs <= 0) {
      this._rigManaged = Boolean(snap.rigManaged);
      this._setFocusPoint(destTarget[0], destTarget[1], destTarget[2]);
      this._setOrientationDeg(destYaw, destPitch, destDist, destFov);
      this._rebuildViewMatrix();
      return;
    }

    this._startRigTween({
      targetPos: destTarget,
      targetYawDeg: destYaw,
      targetPitchDeg: destPitch,
      targetDistance: destDist,
      targetFov: destFov,
      durationMs,
      onDone: () => {
        this._rigManaged = Boolean(snap.rigManaged);
      },
    });
  };

  /**
   * Resets the camera to clean default (or 2.5HD) angles and re-centers on the bound target.
   * Clears cutaways, orbit mode, tweens, and camera shake/zoom effects.
   * @param {number|object} [optsOrDuration=280]
   */
  reset = (optsOrDuration = 280) => {
    const opts =
      typeof optsOrDuration === 'number' ? { durationMs: optsOrDuration } : optsOrDuration || {};
    const durationMs = Math.max(0, finiteOr(opts.durationMs, 280));
    this._cutawayStack = [];
    this._orbitMode = null;
    this._rigTween = null;
    this._legacyYawTarget = undefined;
    this._legacyPitchTarget = undefined;
    this._rigManaged = false;
    this.renderingManager?.cameraEffects?.stopShake?.();
    this.renderingManager?.cameraEffects?.resetZoom?.();

    const livePos = this._resolveFollowPosition();
    const destTarget = livePos
      ? [livePos.x, livePos.y, livePos.z]
      : [this.cameraPosition.x, this.cameraPosition.y, this.cameraPosition.z];
    const destFov = this._hd2dActive ? 34 : 45;

    if (durationMs <= 0) {
      this._setFocusPoint(destTarget[0], destTarget[1], destTarget[2]);
      this._setOrientationDeg(0, DEFAULT_PITCH_DEG, DEFAULT_DISTANCE, destFov);
      this._rebuildViewMatrix();
      return;
    }

    this._startRigTween({
      targetPos: destTarget,
      targetYawDeg: 0,
      targetPitchDeg: DEFAULT_PITCH_DEG,
      targetDistance: DEFAULT_DISTANCE,
      targetFov: destFov,
      durationMs,
      onDone: () => {
        this._rigManaged = false;
      },
    });
  };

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
  handleFreeInput = () => {
    const engine = this.renderingManager?.engine;
    if (engine?.isGameplayLocked?.()) return;
    const kb = engine?.inputManager?.keyboard || engine?.keyboard;
    if (!kb || !kb.activeCodes) return;

    const codes = kb.activeCodes.map(c => (c || '').toString().toLowerCase());
    const has = (...keys) => keys.some(k => codes.includes(k));
    let moved = false;

    if (has('w', 'arrowup')) {
      this.translateCam('UP');
      moved = true;
    }
    if (has('s', 'arrowdown')) {
      this.translateCam('DOWN');
      moved = true;
    }
    if (has('a', 'arrowleft')) {
      this.translateCam('LEFT');
      moved = true;
    }
    if (has('d', 'arrowright')) {
      this.translateCam('RIGHT');
      moved = true;
    }

    if (has('q')) {
      this._setOrientationDeg(this.getYawDeg() - 1.8);
      moved = true;
    }
    if (has('e')) {
      this._setOrientationDeg(this.getYawDeg() + 1.8);
      moved = true;
    }

    if (has('r')) {
      this._setOrientationDeg(undefined, this.getPitchDeg() - 1.5);
      moved = true;
    }
    if (has('f')) {
      this._setOrientationDeg(undefined, this.getPitchDeg() + 1.5);
      moved = true;
    }

    if (has('=', '+')) {
      this._setOrientationDeg(undefined, undefined, this.cameraDistance - 0.5);
      moved = true;
    }
    if (has('-', '_')) {
      this._setOrientationDeg(undefined, undefined, this.cameraDistance + 0.5);
      moved = true;
    }

    if (moved) {
      this._rebuildViewMatrix();
    }
  };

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
  setCamera = () => {
    this._stepFollow();

    // Smoothly tween legacy yaw/pitch targets when snapYaw / cyclePitchPreset are invoked
    if (typeof this._legacyYawTarget === 'number') {
      const curr = this.getYawDeg();
      const next = curr + (this._legacyYawTarget - curr) * 0.18;
      this._setOrientationDeg(next);
      if (Math.abs(this._legacyYawTarget - next) < 0.05) {
        this._setOrientationDeg(this._legacyYawTarget);
      }
    }
    if (typeof this._legacyPitchTarget === 'number') {
      const targetP = clamp(
        this._legacyPitchTarget,
        MIN_PITCH_DEG,
        MAX_PITCH_DEG,
        DEFAULT_PITCH_DEG
      );
      const curr = this.getPitchDeg();
      const next = curr + (targetP - curr) * 0.18;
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
    const baseYaw = this._legacyYawTarget ?? this.getYawDeg();
    const basePitch = this._legacyPitchTarget ?? this.getPitchDeg();
    const nextYaw = baseYaw + finiteOr(dYawDeg, 0);
    const nextPitch = clamp(
      basePitch + finiteOr(dPitchDeg, 0),
      MIN_PITCH_DEG + 7,
      MAX_PITCH_DEG - 4,
      DEFAULT_PITCH_DEG
    );
    this._legacyYawTarget = nextYaw;
    this._legacyPitchTarget = nextPitch;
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
    if (!canvas || !zone || !this.renderingManager?.uProjMat || !this.uViewMat) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;

    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
    const invVP = invert(mul(this.renderingManager.uProjMat, this.uViewMat));
    if (!invVP) return null;

    const unproject = ndcZ => {
      const x = ndcX * invVP[0] + ndcY * invVP[4] + ndcZ * invVP[8] + invVP[12];
      const y = ndcX * invVP[1] + ndcY * invVP[5] + ndcZ * invVP[9] + invVP[13];
      const z = ndcX * invVP[2] + ndcY * invVP[6] + ndcZ * invVP[10] + invVP[14];
      const w = ndcX * invVP[3] + ndcY * invVP[7] + ndcZ * invVP[11] + invVP[15];
      return Math.abs(w) > 1e-6 ? [x / w, y / w, z / w] : [x, y, z];
    };

    const nearPt = unproject(-1);
    const farPt = unproject(1);
    const dx = farPt[0] - nearPt[0];
    const dy = farPt[1] - nearPt[1];
    const dz = farPt[2] - nearPt[2];

    const width = zone.size?.[0] || 0;
    const height = zone.size?.[1] || 0;
    const bx = zone.bounds?.[0] || 0;
    const by = zone.bounds?.[1] || 0;

    let bestHit = null;
    let bestT = Infinity;

    if (Math.abs(dz) > 1e-6) {
      for (let j = 0; j < height; j++) {
        for (let i = 0; i < width; i++) {
          const zTop =
            typeof zone.getHeight === 'function' ? zone.getHeight(bx + i + 0.5, by + j + 0.5) : 0;
          const t = (zTop - nearPt[2]) / dz;
          if (t < 0 || t >= bestT) continue;
          const hx = nearPt[0] + dx * t;
          const hy = nearPt[1] + dy * t;
          if (hx >= bx + i && hx <= bx + i + 1 && hy >= by + j && hy <= by + j + 1) {
            bestT = t;
            bestHit = { x: bx + i, y: by + j, z: zTop, worldX: hx, worldY: hy };
          }
        }
      }
    }

    if (bestHit) return bestHit;

    // Fallback: z = 0 ground plane inside zone bounds
    if (Math.abs(dz) > 1e-6) {
      const t0 = -nearPt[2] / dz;
      if (t0 > 0) {
        const hx = nearPt[0] + dx * t0;
        const hy = nearPt[1] + dy * t0;
        const tx = Math.floor(hx);
        const ty = Math.floor(hy);
        if (tx >= bx && ty >= by && tx < bx + width && ty < by + height) {
          const zTop =
            typeof zone.getHeight === 'function' ? zone.getHeight(tx + 0.5, ty + 0.5) : 0;
          return { x: tx, y: ty, z: zTop, worldX: hx, worldY: hy };
        }
      }
    }
    return null;
  };

  /**
   * Changes the camera angle.
   * @param {number} dTheta - The angle delta.
   */
  changeAngle = dTheta => {
    this.lookAt(this.eyePosition.toArray(), this.cameraTarget.toArray(), dTheta);
  };

  /**
   * Manually positions the camera and makes it look at a target.
   * Note: because RenderManager.initProjection() inverts clip-Y (`uProjMat[5] *= -1`),
   * callers using standard Z-up `[0, 0, 1]` are projected upright by negating view-Y.
   * @param {Vector|number[]} pos - The camera eye position.
   * @param {Vector|number[]} target - The target position.
   * @param {Vector|number[]} [up] - The up vector (defaults to world Z-up `[0, 0, 1]`).
   */
  lookAt = (pos, target, up) => {
    const posArr = Array.isArray(pos) ? pos : [pos?.x ?? 0, pos?.y ?? 0, pos?.z ?? 0];
    const targetArr = Array.isArray(target)
      ? target
      : [target?.x ?? 0, target?.y ?? 0, target?.z ?? 0];
    const upVec =
      up && typeof up.cross === 'function'
        ? up
        : Array.isArray(up)
          ? new Vector(up[0] ?? 0, up[1] ?? 0, up[2] ?? 1)
          : new Vector(0, 0, 1);

    let forwardArr = normalize(subtractVectors(posArr, targetArr));
    if (
      !Number.isFinite(forwardArr[0]) ||
      !Number.isFinite(forwardArr[1]) ||
      !Number.isFinite(forwardArr[2])
    ) {
      forwardArr = [0, 0, 1];
    }
    let zAxis = new Vector(...forwardArr);
    if (zAxis.length() === 0) zAxis = new Vector(0, 0, 1);
    // Right-handed basis matching RenderManager's clip-Y flip (uProjMat[5] *= -1):
    // +X projects right, +Z projects up (view -Y), +Y projects down (view +Y).
    let xAxis = zAxis.cross(upVec).normal();
    if (xAxis.length() === 0) {
      xAxis = new Vector(1, 0, 0);
    }
    const yAxis = zAxis.cross(xAxis).normal();

    const viewMatrix = [
      xAxis.x,
      yAxis.x,
      zAxis.x,
      0,
      xAxis.y,
      yAxis.y,
      zAxis.y,
      0,
      xAxis.z,
      yAxis.z,
      zAxis.z,
      0,
      -(xAxis.x * posArr[0] + xAxis.y * posArr[1] + xAxis.z * posArr[2]),
      -(yAxis.x * posArr[0] + yAxis.y * posArr[1] + yAxis.z * posArr[2]),
      -(zAxis.x * posArr[0] + zAxis.y * posArr[1] + zAxis.z * posArr[2]),
      1,
    ];
    this.uViewMat = set(viewMatrix, this.uViewMat);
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
    if (Number.isFinite(this.yaw)) {
      this._legacyYawDeg = (this.yaw * 180) / Math.PI;
    }
    if (Number.isFinite(this.pitch)) {
      const pitchDeg = clamp(
        (this.pitch * 180) / Math.PI,
        MIN_PITCH_DEG,
        MAX_PITCH_DEG,
        DEFAULT_PITCH_DEG
      );
      this._legacyPitchDeg = pitchDeg;
      this.pitch = degToRad(pitchDeg);
    }
    if (Number.isFinite(this.cameraDistance)) {
      const dist = clamp(this.cameraDistance, MIN_DISTANCE, MAX_DISTANCE, DEFAULT_DISTANCE);
      this.cameraDistance = dist;
      this._legacyZoomDist = -dist;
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
   * Zooms the camera in/out safely across all modes.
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

  /**
   * Smoothly snaps yaw by deltaDeg (e.g. +90 or -90) without losing follow binding.
   * @param {number} [deltaDeg=90]
   * @param {number} [durationMs=220]
   */
  snapYaw = (deltaDeg = 90, durationMs = 220) => {
    const base = this._rigTween
      ? this._rigTween.targetYawDeg
      : (this._legacyYawTarget ?? this.getYawDeg());
    const snapped = Math.round((base + finiteOr(deltaDeg, 90)) / 90) * 90;
    this._legacyYawTarget = snapped;
    if (this._rigManaged) {
      this._startRigTween({
        targetYawDeg: snapped,
        durationMs,
      });
    }
  };

  /**
   * Cycles pitch between Standard (42°), Low Dramatic (64°), and High Overview (22°)
   * without losing follow binding.
   */
  cyclePitchPreset = (durationMs = 220) => {
    const presets = [42, 64, 22];
    this._pitchPresetIdx = ((this._pitchPresetIdx ?? 0) + 1) % presets.length;
    const nextPitch = presets[this._pitchPresetIdx];
    this._legacyPitchTarget = nextPitch;
    if (this._rigManaged) {
      this._startRigTween({
        targetPitchDeg: nextPitch,
        durationMs,
      });
    }
  };

  /**
   * Pushes a dramatic cutaway camera state onto the stack (e.g. for skill animations or cutscenes).
   * Snapshots the true active camera state so `popCutaway()` always returns cleanly.
   * @param {object} opts - { target, yaw, pitch, distance, fov, durationMs }
   */
  pushCutaway = (opts = {}) => {
    this._cutawayStack = this._cutawayStack || [];
    this._cutawayStack.push({
      target: [this.cameraPosition.x, this.cameraPosition.y, this.cameraPosition.z],
      yawDeg: this._legacyYawTarget ?? this.getYawDeg(),
      pitchDeg: clamp(
        this._legacyPitchTarget ?? this.getPitchDeg(),
        MIN_PITCH_DEG,
        MAX_PITCH_DEG,
        DEFAULT_PITCH_DEG
      ),
      distance: this.cameraDistance,
      fov: this.fov,
      mode: this.mode,
      boundTargetId: this.getBoundTarget(),
      explicitlyUnbound: Boolean(this._explicitlyUnbound),
      rigManaged: Boolean(this._rigManaged),
    });
    this._rigManaged = true;
    this._legacyYawTarget = undefined;
    this._legacyPitchTarget = undefined;
    this._startRigTween({
      targetPos: opts.target || null,
      targetYawDeg: opts.yaw !== undefined ? finiteOr(opts.yaw, this.getYawDeg()) : undefined,
      targetPitchDeg:
        opts.pitch !== undefined
          ? clamp(opts.pitch, MIN_PITCH_DEG, MAX_PITCH_DEG, DEFAULT_PITCH_DEG)
          : undefined,
      targetDistance:
        opts.distance !== undefined
          ? clamp(opts.distance, MIN_DISTANCE, MAX_DISTANCE, DEFAULT_DISTANCE)
          : undefined,
      targetFov: opts.fov !== undefined ? clamp(opts.fov, MIN_FOV, MAX_FOV, this.fov) : undefined,
      durationMs: opts.durationMs ?? 280,
    });
  };

  /**
   * Pops the most recent cutaway camera state and tweens smoothly back to the player's
   * previous angle (and live bound character position when the stack becomes empty).
   * @param {number} [durationMs=280]
   */
  popCutaway = (durationMs = 280) => {
    if (!this._cutawayStack || this._cutawayStack.length === 0) return;
    const prev = this._cutawayStack.pop();
    const isStackEmpty = this._cutawayStack.length === 0;
    let destTarget = prev.target;
    if (isStackEmpty && (prev.boundTargetId || this.getBoundTarget())) {
      const livePos = this._resolveFollowPosition();
      if (livePos) destTarget = [livePos.x, livePos.y, livePos.z];
    }
    this._startRigTween({
      targetPos: destTarget,
      targetYawDeg: prev.yawDeg,
      targetPitchDeg: clamp(prev.pitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG, DEFAULT_PITCH_DEG),
      targetDistance: clamp(prev.distance, MIN_DISTANCE, MAX_DISTANCE, DEFAULT_DISTANCE),
      targetFov: clamp(prev.fov, MIN_FOV, MAX_FOV, this.fov),
      durationMs,
      onDone: () => {
        this._rigManaged = Boolean(prev.rigManaged);
        this._legacyYawTarget = undefined;
        this._legacyPitchTarget = undefined;
      },
    });
  };

  /**
   * Unwinds the entire cutaway stack back to the original pre-cutaway state.
   * @param {number} [durationMs=280]
   */
  clearCutaways = (durationMs = 280) => {
    if (!this._cutawayStack || this._cutawayStack.length === 0) return;
    const base = this._cutawayStack[0];
    this._cutawayStack = [base];
    this.popCutaway(durationMs);
  };

  _startRigTween = opts => {
    const startYawDeg = this.getYawDeg();
    const startPitchDeg = this.getPitchDeg();
    const startTarget = [this.cameraPosition.x, this.cameraPosition.y, this.cameraPosition.z];
    this._rigTween = {
      elapsed: 0,
      duration: Math.max(0.01, finiteOr(opts.durationMs, 220) / 1000),
      startYawDeg,
      targetYawDeg:
        opts.targetYawDeg !== undefined ? finiteOr(opts.targetYawDeg, startYawDeg) : startYawDeg,
      startPitchDeg,
      targetPitchDeg:
        opts.targetPitchDeg !== undefined
          ? clamp(opts.targetPitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG, startPitchDeg)
          : startPitchDeg,
      startDistance: this.cameraDistance,
      targetDistance:
        opts.targetDistance !== undefined
          ? clamp(opts.targetDistance, MIN_DISTANCE, MAX_DISTANCE, this.cameraDistance)
          : this.cameraDistance,
      startFov: this.fov,
      targetFov:
        opts.targetFov !== undefined ? clamp(opts.targetFov, MIN_FOV, MAX_FOV, this.fov) : this.fov,
      startTarget,
      targetPos: opts.targetPos || startTarget,
      onDone: opts.onDone || null,
    };
  };

  /**
   * Applies 2.5HD diorama projection defaults (34° FOV, 42° pitch, 16.5-unit distance, 1..160 Z range)
   * without breaking or discarding the active follow binding.
   */
  applyHD2DPreset = () => {
    this._rigManaged = false;
    this._orbitMode = null;
    this._rigTween = null;
    this._cutawayStack = [];
    this._hd2dActive = true;
    this._legacyYawTarget = undefined;
    this._legacyPitchTarget = DEFAULT_PITCH_DEG;
    this._setOrientationDeg(undefined, DEFAULT_PITCH_DEG, DEFAULT_DISTANCE, 34);
    this.zNear = 1.0;
    this.zFar = 160.0;
    this._rebuildViewMatrix();
  };

  /**
   * Enables continuous orbital camera mode for Live 3D Stage cutscenes.
   * @param {object} [opts]
   */
  enableOrbitMode = (opts = {}) => {
    this._rigManaged = true;
    this._orbitMode = {
      autoRotate: opts.autoRotate !== false,
      speed: finiteOr(opts.speed, 0.3), // radians/sec
      minPitch: clamp(opts.minPitch, MIN_PITCH_DEG, MAX_PITCH_DEG, 20),
      maxPitch: clamp(opts.maxPitch, MIN_PITCH_DEG, MAX_PITCH_DEG, 70),
    };
    if (opts.distance !== undefined) {
      this._setOrientationDeg(undefined, undefined, opts.distance);
    }
    this._rebuildViewMatrix();
  };

  /**
   * Disables continuous orbital camera mode.
   */
  disableOrbitMode = () => {
    this._orbitMode = null;
  };

  /**
   * Updates active camera tweens, orbit rotation, follow tracking, and view matrix each frame.
   * @param {number} deltaTime - Seconds since last frame.
   */
  updateRig = deltaTime => {
    const dt = Math.max(0, Math.min(finiteOr(deltaTime, 0), 0.1));

    if (this._orbitMode?.autoRotate && !this._rigTween) {
      const dYawDeg = (this._orbitMode.speed * dt * 180) / Math.PI;
      this._setOrientationDeg(this.getYawDeg() + dYawDeg);
      this._rebuildViewMatrix();
      return;
    }

    if (this._rigTween) {
      const tw = this._rigTween;
      tw.elapsed += dt;
      const rawT = Math.min(1, tw.elapsed / tw.duration);
      // easeOutCubic
      const t = 1 - Math.pow(1 - rawT, 3);

      const yawDeg = tw.startYawDeg + (tw.targetYawDeg - tw.startYawDeg) * t;
      const pitchDeg = tw.startPitchDeg + (tw.targetPitchDeg - tw.startPitchDeg) * t;
      const dist = tw.startDistance + (tw.targetDistance - tw.startDistance) * t;
      const fov = tw.startFov + (tw.targetFov - tw.startFov) * t;

      this._setFocusPoint(
        tw.startTarget[0] + (tw.targetPos[0] - tw.startTarget[0]) * t,
        tw.startTarget[1] + (tw.targetPos[1] - tw.startTarget[1]) * t,
        tw.startTarget[2] + (tw.targetPos[2] - tw.startTarget[2]) * t
      );
      this._setOrientationDeg(yawDeg, pitchDeg, dist, fov);
      this._rebuildViewMatrix();

      if (rawT >= 1) {
        const cb = tw.onDone;
        this._rigTween = null;
        if (cb) cb();
      }
      return;
    }

    // When not tweening or in a cutaway, keep follow and matrix up to date
    if (this._rigManaged && (!this._cutawayStack || this._cutawayStack.length === 0)) {
      this._stepFollow();
      this._rebuildViewMatrix();
    }
  };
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
   * Releases singleton reference so subsequent engine instances bind cleanly.
   */
  dispose() {
    if (CameraManager.instance === this) {
      CameraManager.instance = null;
    }
    this.camera = null;
  }
}
