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

/**
 * CameraEffects - Visual effects system for the camera.
 * Includes screen shake, smooth follow, and other camera-based effects.
 */

import { Vector } from '../../utils/math/vector.js';

/**
 * Easing functions for smooth animations
 */
const Easing = {
  /**
   * Handles linear.
   * @param {number} t - T.
   * @returns {*}
   */
  linear: t => t,
  /**
   * Handles ease in quad.
   * @param {number} t - T.
   * @returns {number}
   */
  easeInQuad: t => t * t,
  /**
   * Handles ease out quad.
   * @param {number} t - T.
   * @returns {number}
   */
  easeOutQuad: t => t * (2 - t),
  /**
   * Handles ease in out quad.
   * @param {number} t - T.
   * @returns {number}
   */
  easeInOutQuad: t => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  /**
   * Handles ease in cubic.
   * @param {number} t - T.
   * @returns {number}
   */
  easeInCubic: t => t * t * t,
  /**
   * Handles ease out cubic.
   * @param {number} t - T.
   * @returns {number}
   */
  easeOutCubic: t => --t * t * t + 1,
  /**
   * Handles ease in out cubic.
   * @param {number} t - T.
   * @returns {number}
   */
  easeInOutCubic: t => (t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1),
  /**
   * Handles ease out elastic.
   * @param {number} t - T.
   * @returns {number}
   */
  easeOutElastic: t => {
    const p = 0.3;
    return Math.pow(2, -10 * t) * Math.sin(((t - p / 4) * (2 * Math.PI)) / p) + 1;
  },
  /**
   * Handles ease out bounce.
   * @param {number} t - T.
   * @returns {number}
   */
  easeOutBounce: t => {
    if (t < 1 / 2.75) return 7.5625 * t * t;
    if (t < 2 / 2.75) return 7.5625 * (t -= 1.5 / 2.75) * t + 0.75;
    if (t < 2.5 / 2.75) return 7.5625 * (t -= 2.25 / 2.75) * t + 0.9375;
    return 7.5625 * (t -= 2.625 / 2.75) * t + 0.984375;
  },
};

/**
 * CameraEffects - Manages camera visual effects
 */
export default class CameraEffects {
  /**
   * @param {Camera} camera - Reference to the Camera instance
   */
  constructor(camera) {
    this.camera = camera;

    // Screen shake state
    this._shakeState = {
      active: false,
      intensity: 0,
      decay: 0.9,
      duration: 0,
      elapsed: 0,
      offset: new Vector(0, 0, 0),
      type: 'random', // 'random', 'horizontal', 'vertical', 'rotational'
      frequency: 1,
    };

    // Smooth follow state
    this._followState = {
      active: false,
      target: null,
      offset: new Vector(0, 0, 0),
      smoothness: 0.1, // 0-1, lower = smoother
      deadzone: new Vector(0, 0, 0),
      bounds: null, // { min: Vector, max: Vector }
    };

    // Zoom effect state
    this._zoomState = {
      active: false,
      targetZoom: 1,
      currentZoom: 1,
      speed: 0.1,
    };

    // Flash effect state
    this._flashState = {
      active: false,
      color: [1, 1, 1, 1],
      duration: 0,
      elapsed: 0,
    };

    // Fade effect state
    this._fadeState = {
      active: false,
      color: [0, 0, 0, 1],
      targetAlpha: 0,
      currentAlpha: 0,
      duration: 0,
      elapsed: 0,
      easing: 'easeInOutQuad',
      onComplete: null,
    };

    // Punch effect (quick offset then return)
    this._punchState = {
      active: false,
      direction: new Vector(0, 0, 0),
      intensity: 0,
      duration: 0,
      elapsed: 0,
    };
  }

  /**
   * Update all active effects (call once per frame)
   * @param {number} deltaTime - Time since last frame in seconds
   */
  update(deltaTime) {
    this._updateShake(deltaTime);
    this._updateFollow(deltaTime);
    this._updateZoom(deltaTime);
    this._updateFlash(deltaTime);
    this._updateFade(deltaTime);
    this._updatePunch(deltaTime);
  }

  // ===================== SCREEN SHAKE =====================

  /**
   * Start a screen shake effect
   * @param {{ intensity?: any, duration?: number, decay?: any, type?: string, frequency?: any }} options - Shake configuration
   * @param {number} options.intensity - Shake intensity (pixels/units)
   * @param {number} options.duration - Duration in seconds
   * @param {number} [options.decay=0.9] - Decay rate per frame (0-1)
   * @param {string} [options.type='random'] - Shake type
   * @param {number} [options.frequency=1] - Shake frequency multiplier
   */
  startShake(options) {
    this._shakeState.active = true;
    this._shakeState.intensity = options.intensity || 1;
    this._shakeState.duration = options.duration || 0.5;
    this._shakeState.elapsed = 0;
    this._shakeState.decay = options.decay ?? 0.9;
    this._shakeState.type = options.type || 'random';
    this._shakeState.frequency = options.frequency || 1;
  }

  /**
   * Stop the current screen shake
   */
  stopShake() {
    this._shakeState.active = false;
    this._shakeState.offset = new Vector(0, 0, 0);
  }

  /**
   * Returns true if screen shake is currently active.
   * @returns {boolean}
   */
  isShaking() {
    return Boolean(this._shakeState.active);
  }

  /**
   * Get current shake offset (apply to camera position)
   * @returns {Vector}
   */
  getShakeOffset() {
    return this._shakeState.offset;
  }

  /**
   * Updates shake.
   * @param {number} deltaTime - Delta time.
   */
  _updateShake(deltaTime) {
    if (!this._shakeState.active) return;

    this._shakeState.elapsed += deltaTime;

    if (this._shakeState.elapsed >= this._shakeState.duration) {
      this.stopShake();
      return;
    }

    // Calculate current intensity with decay
    const progress = this._shakeState.elapsed / this._shakeState.duration;
    const currentIntensity = this._shakeState.intensity * (1 - progress) * this._shakeState.decay;

    // Generate shake offset based on type
    const time = this._shakeState.elapsed * this._shakeState.frequency * 10;

    switch (this._shakeState.type) {
      case 'horizontal':
        this._shakeState.offset = new Vector((Math.sin(time) * 2 - 1) * currentIntensity, 0, 0);
        break;
      case 'vertical':
        this._shakeState.offset = new Vector(0, (Math.sin(time) * 2 - 1) * currentIntensity, 0);
        break;
      case 'rotational':
        // Apply rotation shake (stored as z offset for now)
        this._shakeState.offset = new Vector(
          0,
          0,
          (Math.sin(time) * 2 - 1) * currentIntensity * 0.1
        );
        break;
      case 'random':
      default:
        this._shakeState.offset = new Vector(
          (Math.random() * 2 - 1) * currentIntensity,
          (Math.random() * 2 - 1) * currentIntensity,
          0
        );
        break;
    }
  }

  // ===================== SMOOTH FOLLOW =====================

  /**
   * Start smooth camera follow
   * @param {Object} target - Object to follow (must have position property)
   * @param {{ offset?: any, smoothness?: any, deadzone?: any, bounds?: AABB }} options - Follow configuration
   * @param {Vector} [options.offset] - Offset from target
   * @param {number} [options.smoothness=0.1] - Follow smoothness (0-1)
   * @param {Vector} [options.deadzone] - Deadzone before camera moves
   * @param {{min: Vector, max: Vector}} [options.bounds] - Camera bounds
   */
  startFollow(target, options = {}) {
    this._followState.active = true;
    this._followState.target = target;
    this._followState.offset = options.offset || new Vector(0, 0, 0);
    this._followState.smoothness = options.smoothness ?? 0.1;
    this._followState.deadzone = options.deadzone || new Vector(0, 0, 0);
    this._followState.bounds = options.bounds || null;
  }

  /**
   * Stop following
   */
  stopFollow() {
    this._followState.active = false;
    this._followState.target = null;
  }

  /**
   * Get the target position for smooth follow
   * @returns {Vector|null}
   */
  getFollowTarget() {
    if (!this._followState.active || !this._followState.target) return null;

    const targetPos = this._followState.target.position || this._followState.target;
    return targetPos.add
      ? targetPos.add(this._followState.offset)
      : new Vector(
          targetPos.x + this._followState.offset.x,
          targetPos.y + this._followState.offset.y,
          targetPos.z + this._followState.offset.z
        );
  }

  /**
   * Updates follow.
   * @param {number} deltaTime - Delta time.
   */
  _updateFollow(deltaTime) {
    if (!this._followState.active || !this._followState.target) return;

    const targetPos = this.getFollowTarget();
    if (!targetPos) return;

    const currentPos = this.camera.cameraTarget || this.camera.cameraPosition;

    // Calculate difference
    let dx = targetPos.x - currentPos.x;
    let dy = targetPos.y - currentPos.y;
    let dz = targetPos.z - currentPos.z;

    // Apply deadzone
    if (Math.abs(dx) < this._followState.deadzone.x) dx = 0;
    if (Math.abs(dy) < this._followState.deadzone.y) dy = 0;
    if (Math.abs(dz) < this._followState.deadzone.z) dz = 0;

    // Smooth interpolation
    const smoothFactor = 1 - Math.pow(1 - this._followState.smoothness, deltaTime * 60);

    let newX = currentPos.x + dx * smoothFactor;
    let newY = currentPos.y + dy * smoothFactor;
    let newZ = currentPos.z + dz * smoothFactor;

    // Apply bounds
    if (this._followState.bounds) {
      newX = Math.max(
        this._followState.bounds.min.x,
        Math.min(this._followState.bounds.max.x, newX)
      );
      newY = Math.max(
        this._followState.bounds.min.y,
        Math.min(this._followState.bounds.max.y, newY)
      );
      newZ = Math.max(
        this._followState.bounds.min.z,
        Math.min(this._followState.bounds.max.z, newZ)
      );
    }

    // Update camera target
    if (this.camera.setTarget) {
      this.camera.setTarget(new Vector(newX, newY, newZ));
    } else {
      this.camera.cameraTarget = new Vector(newX, newY, newZ);
    }
  }

  // ===================== ZOOM EFFECT =====================

  /**
   * Smoothly zoom to a target multiplier (non-destructive; applied by Camera._rebuildViewMatrix).
   * @param {number} targetZoom - Target zoom multiplier (1.0 = default, >1 = zoomed in, <1 = zoomed out)
   * @param {number} [speed=0.1] - Zoom speed
   */
  zoomTo(targetZoom, speed = 0.1) {
    const safeZoom = Math.max(0.25, Math.min(4.0, Number(targetZoom) || 1.0));
    this._zoomState.active = true;
    this._zoomState.targetZoom = safeZoom;
    this._zoomState.speed = speed;
  }

  /**
   * Resets non-destructive zoom multiplier back to 1.0 immediately.
   */
  resetZoom() {
    this._zoomState.active = false;
    this._zoomState.targetZoom = 1.0;
    this._zoomState.currentZoom = 1.0;
  }

  /**
   * Returns current non-destructive zoom multiplier (1.0 = neutral).
   * @returns {number}
   */
  getZoomScale() {
    const z = Number(this._zoomState.currentZoom);
    return Number.isFinite(z) && z > 0 ? Math.max(0.25, Math.min(4.0, z)) : 1.0;
  }

  /**
   * Updates zoom.
   * @param {number} deltaTime - Delta time.
   */
  _updateZoom(deltaTime) {
    if (!this._zoomState.active) return;

    const diff = this._zoomState.targetZoom - this._zoomState.currentZoom;
    if (Math.abs(diff) < 0.001) {
      this._zoomState.currentZoom = this._zoomState.targetZoom;
      this._zoomState.active = false;
      return;
    }

    this._zoomState.currentZoom += diff * this._zoomState.speed * deltaTime * 60;
  }

  // ===================== FLASH EFFECT =====================

  /**
   * Flash the screen with a color
   * @param {{ color?: string, duration?: number }} options - Flash configuration
   * @param {number[]} [options.color=[1,1,1,1]] - RGBA color
   * @param {number} [options.duration=0.1] - Duration in seconds
   */
  flash(options = {}) {
    this._flashState.active = true;
    this._flashState.color = options.color || [1, 1, 1, 1];
    this._flashState.duration = options.duration || 0.1;
    this._flashState.elapsed = 0;
  }

  /**
   * Get flash overlay color (apply as post-process)
   * @returns {number[]|null} RGBA color or null if not flashing
   */
  getFlashColor() {
    if (!this._flashState.active) return null;

    const progress = this._flashState.elapsed / this._flashState.duration;
    const alpha = this._flashState.color[3] * (1 - progress);
    return [this._flashState.color[0], this._flashState.color[1], this._flashState.color[2], alpha];
  }

  /**
   * Updates flash.
   * @param {number} deltaTime - Delta time.
   */
  _updateFlash(deltaTime) {
    if (!this._flashState.active) return;

    this._flashState.elapsed += deltaTime;
    if (this._flashState.elapsed >= this._flashState.duration) {
      this._flashState.active = false;
    }
  }

  // ===================== FADE EFFECT =====================

  /**
   * Fade the screen to/from a color
   * @param {{ targetAlpha?: number, duration?: number, color?: string, easing?: any, onComplete?: Function }} options - Fade configuration
   * @param {number} options.targetAlpha - Target alpha (0 = transparent, 1 = opaque)
   * @param {number} [options.duration=1] - Duration in seconds
   * @param {number[]} [options.color=[0,0,0,1]] - RGB color
   * @param {string} [options.easing='easeInOutQuad'] - Easing function
   * @param {Function} [options.onComplete] - Callback when complete
   */
  fadeTo(options) {
    this._fadeState.active = true;
    this._fadeState.targetAlpha = options.targetAlpha;
    this._fadeState.duration = options.duration || 1;
    this._fadeState.elapsed = 0;
    this._fadeState.color = options.color || [0, 0, 0, 1];
    this._fadeState.easing = options.easing || 'easeInOutQuad';
    this._fadeState.onComplete = options.onComplete || null;
    this._fadeState.startAlpha = this._fadeState.currentAlpha;
  }

  /**
   * Convenience method for fade to black
   * @param {number} [duration] - Duration.
   * @param {Function} [onComplete] - On complete.
   */
  fadeToBlack(duration = 1, onComplete = null) {
    this.fadeTo({ targetAlpha: 1, duration, color: [0, 0, 0, 1], onComplete });
  }

  /**
   * Convenience method for fade from black
   * @param {number} [duration] - Duration.
   * @param {Function} [onComplete] - On complete.
   */
  fadeFromBlack(duration = 1, onComplete = null) {
    this._fadeState.currentAlpha = 1;
    this.fadeTo({ targetAlpha: 0, duration, color: [0, 0, 0, 1], onComplete });
  }

  /**
   * Get fade overlay color
   * @returns {number[]|null}
   */
  getFadeColor() {
    if (this._fadeState.currentAlpha <= 0) return null;
    return [
      this._fadeState.color[0],
      this._fadeState.color[1],
      this._fadeState.color[2],
      this._fadeState.currentAlpha,
    ];
  }

  /**
   * Updates fade.
   * @param {number} deltaTime - Delta time.
   */
  _updateFade(deltaTime) {
    if (!this._fadeState.active) return;

    this._fadeState.elapsed += deltaTime;

    if (this._fadeState.elapsed >= this._fadeState.duration) {
      this._fadeState.currentAlpha = this._fadeState.targetAlpha;
      this._fadeState.active = false;
      if (this._fadeState.onComplete) {
        this._fadeState.onComplete();
      }
      return;
    }

    const progress = this._fadeState.elapsed / this._fadeState.duration;
    const easingFn = Easing[this._fadeState.easing] || Easing.linear;
    const easedProgress = easingFn(progress);

    const startAlpha = this._fadeState.startAlpha ?? 0;
    this._fadeState.currentAlpha =
      startAlpha + (this._fadeState.targetAlpha - startAlpha) * easedProgress;
  }

  // ===================== PUNCH EFFECT =====================

  /**
   * Quick punch effect (offset then return)
   * @param {Vector} direction - Punch direction
   * @param {number} intensity - Punch intensity
   * @param {number} duration - Duration in seconds
   */
  punch(direction, intensity = 1, duration = 0.2) {
    this._punchState.active = true;
    this._punchState.direction = direction.normal ? direction.normal() : direction;
    this._punchState.intensity = intensity;
    this._punchState.duration = duration;
    this._punchState.elapsed = 0;
  }

  /**
   * Get punch offset (apply to camera position)
   * @returns {Vector}
   */
  getPunchOffset() {
    if (!this._punchState.active) return new Vector(0, 0, 0);

    const progress = this._punchState.elapsed / this._punchState.duration;
    const easedProgress = Easing.easeOutElastic(progress);
    const currentIntensity = this._punchState.intensity * (1 - easedProgress);

    return new Vector(
      this._punchState.direction.x * currentIntensity,
      this._punchState.direction.y * currentIntensity,
      this._punchState.direction.z * currentIntensity
    );
  }

  /**
   * Updates punch.
   * @param {number} deltaTime - Delta time.
   */
  _updatePunch(deltaTime) {
    if (!this._punchState.active) return;

    this._punchState.elapsed += deltaTime;
    if (this._punchState.elapsed >= this._punchState.duration) {
      this._punchState.active = false;
    }
  }

  // ===================== COMBINED OFFSET =====================

  /**
   * Get combined camera offset from all effects
   * @returns {Vector}
   */
  getTotalOffset() {
    const shake = this.getShakeOffset();
    const punch = this.getPunchOffset();

    return new Vector(shake.x + punch.x, shake.y + punch.y, shake.z + punch.z);
  }
}

export { Easing };
