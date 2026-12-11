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
import { Direction } from '../../utils/enums.js';
import { subtractVectors } from '../../utils/math/matrix4.js';

/**
 * Camera - Manages camera position, orientation, and view matrix for 3D rendering.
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
    // Position and orientation (use yaw/pitch/distance/target for intuitive controls)
    /** @type {Vector} */
    this.cameraPosition = new Vector(8, 8, -1);
    /** @type {number} */
    this.yaw = 0; // radians
    /** @type {number} */
    this.pitch = 0; // radians
    /** @type {number} */
    this.cameraDistance = 15.0; // distance from target
    /** @type {Vector} */
    this.cameraTarget = new Vector(8, 8, -1);
    /** @type {Vector} */
    this.cameraOffset = new Vector(0, 0, 0);

    /**
     * Camera mode: 'fixed' | 'free' | 'follow' | 'scripted'
     * - fixed: Camera stays at set position, no user control
     * - free: User can orbit/pan/zoom freely
     * - follow: Camera follows a target entity
     * - scripted: Camera position controlled by script/cutscene
     * @type {string}
     */
    this.mode = 'free';
    /** @type {object|null} Follow target for 'follow' mode */
    this.followTarget = null;
    /** @type {Function|null} Script function for 'scripted' mode */
    this.scriptFn = null;
  }

  /**
   * Set the camera mode.
   * @param {string} mode - 'fixed', 'free', 'follow', or 'scripted'
   * @param {object} [options] - Mode-specific options
   * @param {object} [options.target] - Target entity for 'follow' mode
   * @param {Function} [options.script] - Script function for 'scripted' mode
   */
  setMode = (mode, options = {}) => {
    const validModes = ['fixed', 'free', 'follow', 'scripted'];
    if (!validModes.includes(mode)) {
      throw new Error(`Invalid camera mode: ${mode}. Must be one of ${validModes.join(', ')}`);
    }
    this.mode = mode;
    if (options.target) this.followTarget = options.target;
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
        if (this.followTarget && this.followTarget.position) {
          this.setTarget(this.followTarget.position);
        }
        break;
      case 'scripted':
        if (this.scriptFn && typeof this.scriptFn === 'function') {
          this.scriptFn(this);
        }
        break;
    }
  };

  /**
   * Handle free-mode camera input (WASD/arrows move, QE yaw, RF pitch, drag orbit).
   * Only active when mode is 'free'. Games can override or disable by setting mode.
   */
  handleFreeInput = () => {
    const engine = this.renderingManager?.engine;
    if (engine?.isGameplayLocked?.()) return;
    const kb = engine?.inputManager?.keyboard || engine?.keyboard;
    if (!kb || !kb.activeCodes) return;

    const codes = kb.activeCodes.map(c => (c || '').toString().toLowerCase());
    const has = (...keys) => keys.some(k => codes.includes(k));
    let moved = false;

    // WASD/arrows: pan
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

    // QE: yaw
    if (has('q')) {
      this.yaw -= 0.03;
      moved = true;
    }
    if (has('e')) {
      this.yaw += 0.03;
      moved = true;
    }

    // RF: pitch
    if (has('r')) {
      this.pitch = Math.max(-Math.PI / 2 + 0.01, this.pitch - 0.03);
      moved = true;
    }
    if (has('f')) {
      this.pitch = Math.min(Math.PI / 2 - 0.01, this.pitch + 0.03);
      moved = true;
    }

    // +/-: zoom
    if (has('=', '+')) {
      this.cameraDistance = Math.max(1, this.cameraDistance - 0.5);
      moved = true;
    }
    if (has('-', '_')) {
      this.cameraDistance = Math.min(100, this.cameraDistance + 0.5);
      moved = true;
    }

    if (moved && typeof this.updateViewFromAngles === 'function') {
      this.updateViewFromAngles();
    }
  };

  /**
   * Sets the camera target and updates the view.
   * @param {Vector|number[]} target The new camera target.
   */
  setTarget = target => {
    if (Array.isArray(target)) {
      this.cameraTarget = new Vector(target[0] ?? 0, target[1] ?? 0, target[2] ?? 0);
    } else if (target && typeof target === 'object') {
      this.cameraTarget =
        target instanceof Vector ? target : new Vector(target.x ?? 0, target.y ?? 0, target.z ?? 0);
    }
    this.updateViewFromAngles();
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
    this._snapNextFollow = true;
  };

  /**
   * Sets the camera position and angle to default values.
   */
  setCamera = () => {
    // Smoothly follow bound sprite target (pixos.bind_camera) if set
    const world =
      this.renderingManager?.engine?.world || this.renderingManager?.engine?.spritz?.world;
    const targetId = world?._cameraTarget;
    if (targetId) {
      const sprite = world.currentZone?.getSpriteById?.(targetId) || world.spriteDict?.[targetId];
      if (sprite?.pos) {
        const tx = sprite.pos.x ?? 8;
        const ty = sprite.pos.y ?? 8;
        const tz = (sprite.pos.z ?? 0) - 1;
        const dist = Math.hypot(tx - this.cameraPosition.x, ty - this.cameraPosition.y);
        if (this._snapNextFollow || dist > 12) {
          this.cameraPosition.x = tx;
          this.cameraPosition.y = ty;
          this.cameraPosition.z = tz;
          this._snapNextFollow = false;
        } else {
          this.cameraPosition.x += (tx - this.cameraPosition.x) * 0.14;
          this.cameraPosition.y += (ty - this.cameraPosition.y) * 0.14;
          this.cameraPosition.z += (tz - this.cameraPosition.z) * 0.14;
        }
      }
    }

    // Smoothly tween legacy yaw/pitch offsets when snapYaw / cyclePitchPreset are invoked
    if (typeof this._legacyYawTarget === 'number') {
      this._legacyYawDeg =
        (this._legacyYawDeg ?? 0) + (this._legacyYawTarget - (this._legacyYawDeg ?? 0)) * 0.18;
    }
    if (typeof this._legacyPitchTarget === 'number') {
      this._legacyPitchDeg =
        (this._legacyPitchDeg ?? this.cameraAngle * this.cameraVector.x) +
        (this._legacyPitchTarget -
          (this._legacyPitchDeg ?? this.cameraAngle * this.cameraVector.x)) *
          0.18;
    }
    const pitchDeg =
      typeof this._legacyPitchDeg === 'number'
        ? this._legacyPitchDeg
        : this.cameraAngle * this.cameraVector.x;
    const yawDeg =
      typeof this._legacyYawDeg === 'number'
        ? this._legacyYawDeg
        : this.cameraAngle * this.cameraVector.z;
    const zoomDist = this._legacyZoomDist ?? -15.0;
    const fxOffset = this.renderingManager?.cameraEffects?.getTotalOffset?.();
    const sx = fxOffset?.x || 0;
    const sy = fxOffset?.y || 0;
    const sz = fxOffset?.z || 0;

    set(create(), this.uViewMat);
    translate(this.uViewMat, this.uViewMat, [sx, sy, zoomDist + sz]);
    rotate(this.uViewMat, this.uViewMat, degToRad(pitchDeg), [1, 0, 0]);
    rotate(
      this.uViewMat,
      this.uViewMat,
      degToRad(this.cameraAngle * this.cameraVector.y),
      [0, 1, 0]
    );
    rotate(this.uViewMat, this.uViewMat, degToRad(yawDeg), [0, 0, 1]);
    negate(this.cameraPosition, this.cameraOffset);
    translate(this.uViewMat, this.uViewMat, this.cameraOffset.toArray());

    // Update cameraDir consistently with Direction.adjustCameraDirection
    this.cameraDir =
      this._legacyYawTarget !== undefined || this._legacyYawDeg !== undefined
        ? this.getCameraDirFromYaw(yawDeg)
        : Direction.adjustCameraDirection(this.cameraVector);
  };

  /**
   * Returns active camera yaw in degrees for billboard alignment across both legacy and rig modes.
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
    if (typeof this._legacyYawDeg === 'number') return this._legacyYawDeg;
    return this.cameraAngle * (this.cameraVector?.z || 0);
  };

  /**
   * Smoothly orbits camera yaw and/or pitch (supports mouse drag & scripts).
   * Works cleanly in both legacy explore mode and rig-managed tactical mode.
   */
  orbitBy = (dYawDeg = 0, dPitchDeg = 0) => {
    if (this._rigManaged) {
      this.yaw += degToRad(dYawDeg);
      this.pitch = Math.max(degToRad(14), Math.min(degToRad(75), this.pitch + degToRad(dPitchDeg)));
      this.updateViewFromAngles();
      return;
    }
    const baseYaw =
      this._legacyYawTarget ?? this._legacyYawDeg ?? this.cameraAngle * this.cameraVector.z;
    const basePitch =
      this._legacyPitchTarget ?? this._legacyPitchDeg ?? this.cameraAngle * this.cameraVector.x;
    const nextYaw = baseYaw + dYawDeg;
    const nextPitch = Math.max(15, Math.min(78, basePitch + dPitchDeg));
    this._legacyYawTarget = nextYaw;
    this._legacyYawDeg = nextYaw;
    this._legacyPitchTarget = nextPitch;
    this._legacyPitchDeg = nextPitch;
  };

  /**
   * Pans camera target along the camera-relative horizontal XY ground plane.
   */
  panBy = (dx = 0, dy = 0) => {
    const yawRad = degToRad(this.getEffectiveYawDeg());
    const c = Math.cos(yawRad);
    const s = Math.sin(yawRad);
    const wx = c * dx + s * dy;
    const wy = -s * dx + c * dy;
    if (this._rigManaged) {
      this.cameraTarget.x += wx;
      this.cameraTarget.y += wy;
      this.updateViewFromAngles();
    } else {
      this.cameraPosition.x += wx;
      this.cameraPosition.y += wy;
    }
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
    this.lookAt(this.cameraPosition.toArray(), this.cameraOffset.toArray(), dTheta);
  };

  /**
   * Manually positions the camera and makes it look at a target.
   * @param {Vector|number[]} pos - The camera position.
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

    // Compute forward (z) axis from pos -> target. If degenerate (pos==target)
    // fall back to a safe forward vector to avoid NaNs in the view matrix.
    let forwardArr = normalize(subtractVectors(posArr, targetArr));
    if (
      !Number.isFinite(forwardArr[0]) ||
      !Number.isFinite(forwardArr[1]) ||
      !Number.isFinite(forwardArr[2])
    ) {
      forwardArr = [0, 0, 1];
    }
    let zAxis = new Vector(...forwardArr);
    // If forward is near-zero length, pick a default forward
    if (zAxis.length() === 0) zAxis = new Vector(0, 0, 1);
    let xAxis = upVec.cross(zAxis).normal();
    // If up is parallel to forward, cross product may be zero; choose another up
    if (xAxis.length() === 0) {
      xAxis = new Vector(1, 0, 0);
    }
    const yAxis = zAxis.cross(xAxis).normal();
    // World-to-view inverse rotation + translation (-dot(axis, eye))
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
   * Initializes camera position and angles from an existing view matrix.
   * @param {Float32Array} viewMat - The view matrix.
   */
  setFromViewMatrix = viewMat => {
    if (!viewMat) return;
    // position stored at indices 12,13,14 in our matrix layout
    try {
      this.cameraPosition = new Vector(viewMat[12], viewMat[13], viewMat[14]);
      // zAxis stored at indices 8,9,10 --- note zAxis = normalize(pos - target)
      const zx = viewMat[8];
      const zy = viewMat[9];
      const zz = viewMat[10];
      // forward vector is -zAxis
      const fx = -zx;
      const fy = -zy;
      const fz = -zz;
      // compute yaw and pitch from forward vector
      // For Z-up coordinate system we treat X/Y as horizontal plane and Z as up.
      // yaw is angle in XY plane, pitch is elevation around horizontal plane.
      this.yaw = Math.atan2(fy, fx);
      this.pitch = Math.asin(fz / Math.max(1e-6, Math.hypot(fx, fy, fz)));
      // attempt to compute distance and target: assume target is along forward from position
      const forwardLen = Math.hypot(fx, fy, fz);
      const approxForward = new Vector(
        fx / (forwardLen || 1),
        fy / (forwardLen || 1),
        fz / (forwardLen || 1)
      );
      // pick a reasonable distance if not set
      this.cameraDistance = this.cameraDistance || 15.0;
      this.cameraTarget = this.cameraPosition.add(approxForward.mul(this.cameraDistance * -1));
    } catch (err) {
      // fallback: leave defaults
    }
  };

  /**
   * Updates the view matrix from camera position, yaw, and pitch.
   */
  updateViewFromAngles = () => {
    // Ensure camera parameters are finite and sane
    if (!Number.isFinite(this.yaw)) this.yaw = 0;
    if (!Number.isFinite(this.pitch)) this.pitch = 0;
    if (!Number.isFinite(this.cameraDistance) || this.cameraDistance <= 0)
      this.cameraDistance = Math.max(0.1, Math.abs(this.cameraDistance) || 15.0);
    // Compute camera world-space position (eye) from target + spherical coords
    // Z is up. yaw is angle around Z axis in XY plane. pitch is elevation.
    const ex =
      this.cameraTarget.x + this.cameraDistance * Math.cos(this.pitch) * Math.cos(this.yaw);
    const ey =
      this.cameraTarget.y + this.cameraDistance * Math.cos(this.pitch) * Math.sin(this.yaw);
    const ez = this.cameraTarget.z + this.cameraDistance * Math.sin(this.pitch);
    const fxOffset = this.renderingManager?.cameraEffects?.getTotalOffset?.();
    const pos = new Vector(
      ex + (fxOffset?.x || 0),
      ey + (fxOffset?.y || 0),
      ez + (fxOffset?.z || 0)
    );
    // update stored cameraPosition
    this.cameraPosition = new Vector(pos.x, pos.y, pos.z);
    const target = new Vector(this.cameraTarget.x, this.cameraTarget.y, this.cameraTarget.z);
    // world up (Z-up coordinate system)
    const up = new Vector(0, 0, 1);
    this.lookAt(pos, target, up);

    // Update cameraDir consistently from the live view matrix's effective yaw
    const effYawDeg = this.getEffectiveYawDeg();
    const normYaw = ((effYawDeg % 360) + 360) % 360;
    const octant = Math.round(normYaw / 45) % 8;
    this.cameraDir = this.getCameraDirFromYaw(effYawDeg);
    this.cameraVector.z = octant;
  };

  /**
   * Translates the camera in the specified direction.
   * @param {string} direction - The direction: 'UP', 'LEFT', 'RIGHT', 'DOWN'.
   */
  translateCam = direction => {
    const speed = 0.5; // units per tick
    // Move the camera target in local camera plane (so camera orbits remain consistent)
    // forward points in the direction camera is facing (may have Z component)
    const forward = new Vector(
      Math.cos(this.pitch) * Math.cos(this.yaw),
      Math.cos(this.pitch) * Math.sin(this.yaw),
      Math.sin(this.pitch)
    ).normal();
    // right vector is perpendicular in XY plane (no Z component) for strafing
    const right = new Vector(-Math.sin(this.yaw), Math.cos(this.yaw), 0).normal();
    switch (direction) {
      case 'UP': // forward
        this.cameraTarget = this.cameraTarget.add(forward.mul(speed));
        break;
      case 'DOWN': // backward
        this.cameraTarget = this.cameraTarget.add(forward.mul(-speed));
        break;
      case 'LEFT': // strafe left
        this.cameraTarget = this.cameraTarget.add(right.mul(-speed));
        break;
      case 'RIGHT': // strafe right
        this.cameraTarget = this.cameraTarget.add(right.mul(speed));
        break;
    }
    this.updateViewFromAngles();
  };

  /**
   * Rotates the camera in the specified direction.
   * @param {string} direction - The direction: 'LEFT', 'RIGHT', 'UP', 'DOWN'.
   */
  rotateCam = direction => {
    const speed = 0.05; // radians
    switch (direction) {
      case 'LEFT':
        this.yaw -= speed;
        break;
      case 'RIGHT':
        this.yaw += speed;
        break;
      case 'UP':
        this.pitch = Math.max(-Math.PI / 2 + 0.01, this.pitch - speed);
        break;
      case 'DOWN':
        this.pitch = Math.min(Math.PI / 2 - 0.01, this.pitch + speed);
        break;
    }
    this.updateViewFromAngles();
  };

  /**
   * Zooms the camera in/out across both rig-managed and legacy camera modes.
   * @param {number} delta - The zoom delta.
   */
  zoom = delta => {
    this.cameraDistance = Math.max(4, Math.min(48, this.cameraDistance + delta));
    const currentLegacy = this._legacyZoomDist ?? -16.5;
    this._legacyZoomDist = Math.max(-42, Math.min(-5.5, currentLegacy - delta));
    if (this._rigManaged) this.updateViewFromAngles();
  };

  /**
   * Pans the camera clockwise.
   * @param {number} [radians=Math.PI/4] - The radians to pan.
   */
  panCW = (radians = Math.PI / 4) => {
    this.yaw -= radians;
    this.updateViewFromAngles();
  };

  /**
   * Pans the camera counter-clockwise.
   * @param {number} [radians=Math.PI/4] - The radians to pan.
   */
  panCCW = (radians = Math.PI / 4) => {
    this.yaw += radians;
    this.updateViewFromAngles();
  };

  /**
   * Pitches the camera clockwise.
   * @param {number} [radians=Math.PI/4] - The radians to pitch.
   */
  pitchCW = (radians = Math.PI / 4) => {
    this.pitch -= radians;
    this.updateViewFromAngles();
  };

  /**
   * Pitches the camera counter-clockwise.
   * @param {number} [radians=Math.PI/4] - The radians to pitch.
   */
  pitchCCW = (radians = Math.PI / 4) => {
    this.pitch += radians;
    this.updateViewFromAngles();
  };

  /**
   * Tilts the camera clockwise.
   * @param {number} [radians=Math.PI/4] - The radians to tilt.
   */
  tiltCW = (radians = Math.PI / 4) => {
    // tilt around forward axis — modify pitch slightly
    this.pitch -= radians * 0.1;
    this.updateViewFromAngles();
  };

  /**
   * Tilts the camera counter-clockwise.
   * @param {number} [radians=Math.PI/4] - The radians to tilt.
   */
  tiltCCW = (radians = Math.PI / 4) => {
    this.pitch += radians * 0.1;
    this.updateViewFromAngles();
  };

  /**
   * Smoothly snaps tactical yaw by deltaDeg (e.g. +90 or -90) between the 4 canonical
   * isometric angles (45°, 135°, 225°, 315°) using easeOutCubic over 220ms.
   * @param {number} deltaDeg
   * @param {number} [durationMs=220]
   */
  snapYaw = (deltaDeg = 90, durationMs = 220) => {
    if (!this._rigManaged) {
      const base = this._legacyYawTarget ?? 0;
      this._legacyYawTarget = Math.round((base + deltaDeg) / 90) * 90;
      return;
    }
    const currentDeg = (this.yaw * 180) / Math.PI;
    // Snap target to nearest 45 + 90*k
    const base = this._rigTween ? this._rigTween.targetYawDeg : currentDeg;
    const snapped = Math.round((base + deltaDeg - 45) / 90) * 90 + 45;
    this._startRigTween({
      targetYawDeg: snapped,
      durationMs,
    });
  };

  /**
   * Cycles pitch between Standard Tactical (30°), High Overview (65°), and Dramatic Low (15°).
   */
  cyclePitchPreset = (durationMs = 220) => {
    if (!this._rigManaged) {
      const legacyPresets = [45, 65, 25];
      this._legacyPitchIdx = ((this._legacyPitchIdx ?? 0) + 1) % legacyPresets.length;
      this._legacyPitchTarget = legacyPresets[this._legacyPitchIdx];
      return;
    }
    this._rigManaged = true;
    const presets = [30, 65, 15];
    this._pitchPresetIdx = ((this._pitchPresetIdx ?? 0) + 1) % presets.length;
    this._startRigTween({
      targetPitchDeg: presets[this._pitchPresetIdx],
      durationMs,
    });
  };

  /**
   * Pushes a dramatic cutaway camera state onto the stack (e.g. for skill animations).
   * @param {object} opts - { target, yaw, pitch, distance, fov, durationMs }
   */
  pushCutaway = (opts = {}) => {
    this._cutawayStack = this._cutawayStack || [];
    this._cutawayStack.push({
      target: this.cameraTarget
        ? [this.cameraTarget.x, this.cameraTarget.y, this.cameraTarget.z]
        : [0, 0, 0],
      yaw: this.yaw,
      pitch: this.pitch,
      distance: this.cameraDistance,
      fov: this.fov,
      rigManaged: !!this._rigManaged,
    });
    this._rigManaged = true;
    this._startRigTween({
      targetPos: opts.target || null,
      targetYawDeg: opts.yaw !== undefined ? opts.yaw : undefined,
      targetPitchDeg: opts.pitch !== undefined ? opts.pitch : undefined,
      targetDistance: opts.distance !== undefined ? opts.distance : undefined,
      targetFov: opts.fov !== undefined ? opts.fov : undefined,
      durationMs: opts.durationMs ?? 280,
    });
  };

  /**
   * Pops the most recent cutaway camera state and tweens back to the player's tactical angle.
   * @param {number} [durationMs=280]
   */
  popCutaway = (durationMs = 280) => {
    if (!this._cutawayStack || this._cutawayStack.length === 0) return;
    const prev = this._cutawayStack.pop();
    this._startRigTween({
      targetPos: prev.target,
      targetYawDeg: (prev.yaw * 180) / Math.PI,
      targetPitchDeg: (prev.pitch * 180) / Math.PI,
      targetDistance: prev.distance,
      targetFov: prev.fov,
      durationMs,
      onDone: () => {
        this._rigManaged = prev.rigManaged;
      },
    });
  };

  _startRigTween = opts => {
    const startYawDeg = (this.yaw * 180) / Math.PI;
    const startPitchDeg = (this.pitch * 180) / Math.PI;
    const startTarget = this.cameraTarget
      ? [this.cameraTarget.x, this.cameraTarget.y, this.cameraTarget.z]
      : [0, 0, 0];
    this._rigTween = {
      elapsed: 0,
      duration: Math.max(0.01, (opts.durationMs ?? 220) / 1000),
      startYawDeg,
      targetYawDeg: opts.targetYawDeg !== undefined ? opts.targetYawDeg : startYawDeg,
      startPitchDeg,
      targetPitchDeg: opts.targetPitchDeg !== undefined ? opts.targetPitchDeg : startPitchDeg,
      startDistance: this.cameraDistance,
      targetDistance: opts.targetDistance !== undefined ? opts.targetDistance : this.cameraDistance,
      startFov: this.fov,
      targetFov: opts.targetFov !== undefined ? opts.targetFov : this.fov,
      startTarget,
      targetPos: opts.targetPos || startTarget,
      onDone: opts.onDone || null,
    };
  };

  /**
   * Applies HD-2D diorama projection defaults (26° FOV, 26-unit camera distance, 1..160 Z range).
   */
  applyHD2DPreset = () => {
    this._rigManaged = false;
    this._orbitMode = null;
    this._rigTween = null;
    this.fov = 34;
    this._legacyPitchTarget = 42;
    this._legacyZoomDist = -16.5;
    this.zNear = 1.0;
    this.zFar = 160.0;
  };

  /**
   * Enables continuous orbital camera mode for Live 3D Stage cutscenes.
   * @param {object} [opts]
   */
  enableOrbitMode = (opts = {}) => {
    this._rigManaged = true;
    this._orbitMode = {
      autoRotate: opts.autoRotate !== false,
      speed: Number(opts.speed ?? 0.3),
      minPitch: Number(opts.minPitch ?? 20),
      maxPitch: Number(opts.maxPitch ?? 70),
    };
    if (opts.distance !== undefined) this.cameraDistance = Number(opts.distance);
    this.updateViewFromAngles?.();
  };

  /**
   * Disables continuous orbital camera mode.
   */
  disableOrbitMode = () => {
    this._orbitMode = null;
  };

  /**
   * Updates active TacticalCameraRig tweens each frame.
   * @param {number} deltaTime - Seconds since last frame.
   */
  updateRig = deltaTime => {
    if (this._orbitMode?.autoRotate && !this._rigTween) {
      this.yaw += this._orbitMode.speed * deltaTime;
      this.updateViewFromAngles?.();
    }
    if (!this._rigTween) return;
    const tw = this._rigTween;
    tw.elapsed += deltaTime;
    const rawT = Math.min(1, tw.elapsed / tw.duration);
    // easeOutCubic
    const t = 1 - Math.pow(1 - rawT, 3);

    const yawDeg = tw.startYawDeg + (tw.targetYawDeg - tw.startYawDeg) * t;
    const pitchDeg = tw.startPitchDeg + (tw.targetPitchDeg - tw.startPitchDeg) * t;
    this.yaw = degToRad(yawDeg);
    this.pitch = degToRad(pitchDeg);
    this.cameraDistance = tw.startDistance + (tw.targetDistance - tw.startDistance) * t;
    this.fov = tw.startFov + (tw.targetFov - tw.startFov) * t;
    this.cameraTarget = new Vector(
      tw.startTarget[0] + (tw.targetPos[0] - tw.startTarget[0]) * t,
      tw.startTarget[1] + (tw.targetPos[1] - tw.startTarget[1]) * t,
      tw.startTarget[2] + (tw.targetPos[2] - tw.startTarget[2]) * t
    );
    this.updateViewFromAngles?.();

    if (rawT >= 1) {
      const cb = tw.onDone;
      this._rigTween = null;
      if (cb) cb();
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
   * @returns {CameraManager} The singleton instance.
   */
  constructor(renderingManager) {
    if (!CameraManager.instance) {
      /** @type {Camera} */
      this.camera = new Camera(renderingManager);
      CameraManager.instance = this;
    }
    return CameraManager.instance;
  }
}
