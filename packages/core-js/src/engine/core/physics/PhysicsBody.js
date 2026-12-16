/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import { Vector } from '../../utils/math/vector.js';
import { AABB } from '../../utils/math/collision.js';

/**
 * PhysicsBody - Physics component attached to entities.
 * Represents a rigid body with position, velocity, and collision properties.
 */
export default class PhysicsBody {
  /**
   * Creates a physics body.
   * @param {Object} entity - The entity this body belongs to
   * @param {number} width - Body width in pixels
   * @param {number} height - Body height in pixels
   * @param {{ depth?: any, shape?: any, radius?: number, mass?: any, [key: string]: any }} options - Configuration options
   * @param {number} options.mass - Mass (default: 1)
   * @param {number} options.layer - Collision layer (default: 1)
   * @param {number} options.mask - Collision mask (default: 0xFFFF)
   * @param {boolean} options.isDynamic - Is dynamic body (default: true)
   * @param {boolean} options.isTrigger - Is trigger/sensor (default: false)
   * @param {number} options.friction - Friction coefficient (default: 0)
   * @param {number} options.restitution - Bounciness (default: 0)
   * @param {boolean} options.useGravity - Apply gravity (default: false)
   * @param {Vector} options.offset - Position offset from entity (default: {0,0,0})
   */
  constructor(entity, width, height, options = {}) {
    this.entity = entity;
    this.width = width;
    this.height = height;
    this.depth = options.depth ?? 1;
    this.shape = options.shape === 'cylinder' ? 'cylinder' : 'aabb';
    this.radius = options.radius ?? Math.max(width, height) / 2;

    // Physics properties
    this.mass = options.mass ?? 1;
    this.inverseMass = this.mass > 0 ? 1 / this.mass : 0;
    this.friction = options.friction ?? 0;
    this.restitution = options.restitution ?? 0;
    this.useGravity = options.useGravity ?? false;

    // Collision properties
    this.collisionLayer = options.layer ?? 1;
    this.collisionMask = options.mask ?? 0xffff;
    this.isDynamic = options.isDynamic ?? true;
    this.isTrigger = options.isTrigger ?? false;
    this.isOneWay = options.isOneWay ?? false;
    this.oneWayAxis = options.oneWayAxis ?? 'z';
    this.isPlatform = options.isPlatform ?? false;

    // Offset from entity position
    this.offset = options.offset ?? new Vector(0, 0, 0);

    // Velocity and acceleration
    this.velocity = new Vector(0, 0, 0);
    this.acceleration = new Vector(0, 0, 0);

    // State
    this.isAsleep = false;
    this.sleepThreshold = 0.01;
    // Platforming game-feel: grounded state & coyote time grace window
    this.grounded = false;
    this.coyoteTimeMs = Math.max(0, Number(options.coyoteTimeMs ?? 120));
    this._coyoteTimerMs = 0;

    // Collision events
    this.onCollisionEnter = null;
    this.onCollisionStay = null;
    this.onCollisionExit = null;

    // Constraints
    this.constraints = {
      freezeX: false,
      freezeY: false,
      freezeZ: false,
      freezeRotationX: false,
      freezeRotationY: false,
      freezeRotationZ: false,
    };
  }

  /**
   * Gets the AABB (bounding box) for this body.
   * @returns {AABB} Bounding box in world space
   */
  getAABB() {
    const pos = this.entity.position || this.entity.pos || new Vector(0, 0, 0);
    const x = pos.x + this.offset.x;
    const y = pos.y + this.offset.y;
    const z = pos.z + this.offset.z;
    const hw = this.shape === 'cylinder' ? this.radius : this.width / 2;
    const hh = this.shape === 'cylinder' ? this.radius : this.height / 2;

    return new AABB(new Vector(x - hw, y - hh, z), new Vector(x + hw, y + hh, z + this.depth));
  }

  /**
   * Gets elevation-aware cylinder bounds in world space.
   * @returns {{ x: number, y: number, zMin: number, zMax: number, radius: number }}
   */
  getCylinder() {
    const pos = this.entity.position || this.entity.pos || new Vector(0, 0, 0);
    const x = pos.x + this.offset.x;
    const y = pos.y + this.offset.y;
    const z = pos.z + this.offset.z;
    return { x, y, zMin: z, zMax: z + this.depth, radius: this.radius };
  }

  /**
   * Applies a force to this body.
   * @param {Vector} force - Force to apply
   * @param {number} deltaTime - Time delta
   */
  applyForce(force, deltaTime = 1) {
    if (this.mass <= 0 || !this.isDynamic) return;

    const accel = force.mul(this.inverseMass);
    this.acceleration = this.acceleration.add(accel);
  }

  /**
   * Applies an impulse (instant velocity change).
   * @param {Vector} impulse - Impulse vector
   */
  applyImpulse(impulse) {
    if (this.mass <= 0 || !this.isDynamic) return;

    this.velocity = this.velocity.add(impulse.mul(this.inverseMass));
  }

  /**
   * Sets velocity on specific axes.
   * @param {number|null} x - X velocity (null to keep)
   * @param {number|null} y - Y velocity (null to keep)
   * @param {number|null} z - Z velocity (null to keep)
   */
  setVelocity(x, y, z) {
    if (!this.isDynamic) return;
    if (x !== null && !this.constraints.freezeX) this.velocity.x = x;
    if (y !== null && !this.constraints.freezeY) this.velocity.y = y;
    if (z !== null && !this.constraints.freezeZ) this.velocity.z = z;
  }

  /**
   * Gets current velocity.
   * @returns {Vector} Velocity vector
   */
  getVelocity() {
    return this.velocity.clone();
  }

  /**
   * Gets current speed (magnitude of velocity).
   * @returns {number} Speed
   */
  getSpeed() {
    return this.velocity.length();
  }

  /**
   * Freezes/unfreezes movement on an axis.
   * @param {string} axis - 'x', 'y', or 'z'
   * @param {boolean} frozen - Is frozen
   */
  setFrozen(axis, frozen) {
    const key = `freeze${axis.toUpperCase()}`;
    if (Object.prototype.hasOwnProperty.call(this.constraints, key)) {
      this.constraints[key] = frozen;
    }
  }

  /**
   * Updates the body (called by physics manager).
   * @param {number} deltaTime - Time since last update in seconds
   * @param {Vector} gravity - Global gravity vector
   */
  update(deltaTime, gravity = new Vector(0, 0, 0)) {
    if (!this.isDynamic || this.isAsleep) return;

    // Apply gravity
    if (this.useGravity) {
      this.acceleration = this.acceleration.add(gravity);
    }

    // Update velocity
    if (!this.constraints.freezeX) {
      this.velocity.x += this.acceleration.x * deltaTime;
    }
    if (!this.constraints.freezeY) {
      this.velocity.y += this.acceleration.y * deltaTime;
    }
    if (!this.constraints.freezeZ) {
      this.velocity.z += this.acceleration.z * deltaTime;
    }

    // Apply friction
    if (this.friction > 0) {
      this.velocity = this.velocity.mul(1 - this.friction * deltaTime);
    }

    // Update position
    const pos = this.entity.position || this.entity.pos;
    if (pos) {
      if (!this.constraints.freezeX) pos.x += this.velocity.x * deltaTime;
      if (!this.constraints.freezeY) pos.y += this.velocity.y * deltaTime;
      if (!this.constraints.freezeZ) pos.z += this.velocity.z * deltaTime;
    }

    // Reset acceleration
    this.acceleration = new Vector(0, 0, 0);

    // Sleep detection
    if (this.getSpeed() < this.sleepThreshold) {
      this.isAsleep = true;
      this.velocity = new Vector(0, 0, 0);
    }
  }

  /**
   * Wakes up a sleeping body.
   */
  wake() {
    this.isAsleep = false;
  }

  /**
   * Updates grounded status and refreshes the coyote-time grace window while grounded.
   * @param {boolean} isGrounded
   */
  setGrounded(isGrounded) {
    this.grounded = Boolean(isGrounded);
    if (this.grounded) {
      this._coyoteTimerMs = this.coyoteTimeMs;
    }
  }

  /**
   * Advances the coyote-time timer while airborne.
   * @param {number} dtMs - Elapsed frame time in milliseconds.
   */
  updateCoyoteTimer(dtMs) {
    if (!this.grounded && this._coyoteTimerMs > 0) {
      this._coyoteTimerMs = Math.max(0, this._coyoteTimerMs - Math.max(0, Number(dtMs) || 0));
    }
  }

  /**
   * Returns true if the body is grounded or still within its coyote-time grace window.
   * @returns {boolean}
   */
  canCoyoteJump() {
    return this.grounded || this._coyoteTimerMs > 0;
  }

  /**
   * Consumes the coyote jump window so a single ledge departure cannot double-jump.
   * @returns {boolean} True if a jump was permitted and consumed.
   */
  consumeCoyoteJump() {
    if (!this.canCoyoteJump()) return false;
    this.grounded = false;
    this._coyoteTimerMs = 0;
    return true;
  }

  /**
   * Clones this body (for entity cloning).
   * @returns {PhysicsBody} New body
   * @param {*} newEntity - New entity.
   */
  clone(newEntity) {
    const clone = new PhysicsBody(newEntity, this.width, this.height, {
      mass: this.mass,
      layer: this.collisionLayer,
      mask: this.collisionMask,
      isDynamic: this.isDynamic,
      isTrigger: this.isTrigger,
      friction: this.friction,
      restitution: this.restitution,
      useGravity: this.useGravity,
      offset: new Vector(this.offset.x, this.offset.y, this.offset.z),
    });
    clone.velocity = new Vector(this.velocity.x, this.velocity.y, this.velocity.z);
    return clone;
  }
}
