/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { AABB } from '../../utils/math/collision.js';
import { Vector } from '../../utils/math/vector.js';
import SpatialHash from './SpatialHash.js';
import CollisionMask from './CollisionMask.js';
import PhysicsBody from './PhysicsBody.js';
import FixedStepper from './FixedStep.js';
import {
  getCylinderBounds,
  bodiesOverlap,
  sweptAABBTOI,
  intersectRayAABB,
  resolveAABBCollision,
} from './physicsGeometry.js';
import {
  updateMovingPlatforms,
  getTriggerCandidates,
  updateTriggerVolumes,
} from './physicsTriggers.js';

export { PhysicsBody, CollisionMask, SpatialHash, FixedStepper };

/**
 * PhysicsManager - Elevation-aware 2.5D physics & collision simulation.
 * Supports AABB & cylinder colliders, one-way ledges, moving platforms,
 * and scriptable trigger volumes (`onEnter`, `onStay`, `onExit`).
 */
export default class PhysicsManager {
  /**
   * @param {GLEngine} engine - Engine.
   */
  constructor(engine, opts = {}) {
    this.engine = engine;
    this.bodies = [];
    this.staticBodies = [];
    /** @type {Array<object>} */
    this.movingPlatforms = [];
    /** @type {Map<string, object>} */
    this.triggerVolumes = new Map();
    /** @type {Map<string, Set<object>>} */
    this._triggerOccupancy = new Map();
    /** @type {Map<string, Set<object>>} */
    this._triggerNextOccupancy = new Map();
    const cellSize = opts.cellSize ?? 4;
    /** @type {SpatialHash} Persistent hash for static geometry (never rebuilt per tick) */
    this.staticSpatialHash = new SpatialHash(cellSize);
    /** @type {SpatialHash} Per-tick hash for dynamic bodies */
    this.dynamicSpatialHash = new SpatialHash(cellSize);
    // Dynamic spatial hash is rebuilt only when dynamic bodies move
    /** @type {Map<Object, Set<Object>>} */
    this.currentCollisions = new Map(); // Track ongoing collisions for events
    /** @type {Map<Object, Set<Object>>} */
    this._nextCollisions = new Map();
    /** @type {Array<Set<Object>>} */
    this._collisionSetPool = [];
    /** @type {Set<Object>} Shared read-only empty set */
    this._emptySet = new Set();
    /** @type {Set<Object>} */
    this._sweptCandidates = new Set();
    /** @type {Set<Object>} */
    this._detectCandidates = new Set();
    /** @type {Set<Object>} */
    this._raycastCandidates = new Set();
    /** @type {Array<Object>} */
    this._triggerCandidates = [];
    /** @type {Set<Object>} */
    this._triggerSeen = new Set();
    /** @type {Array<Object>} */
    this._ccdHits = [];
    /** @type {Array<number>} */
    this._bodyPrevMinZ = [];
    /** @type {Array<number>} */
    this._bodyPrevMinY = [];
    /** @type {Array<Object|null>} */
    this._bodyCcdHit = [];
    /** @type {{ prevMinZ: number, prevMinY: number }} */
    this._prevInfo = { prevMinZ: 0, prevMinY: 0 };
    /** @type {Vector} */
    this._sweptMin = new Vector(0, 0, 0);
    /** @type {Vector} */
    this._sweptMax = new Vector(0, 0, 0);
    /** @type {AABB} */
    this._sweptBox = new AABB(this._sweptMin, this._sweptMax);
    /** @type {FixedStepper} */
    this.stepper = new FixedStepper();
  }

  /**
   * Acquires a cleared Set from the internal collision pool.
   * @private
   * @returns {Set<Object>}
   */
  _acquireCollisionSet() {
    const set = this._collisionSetPool.length > 0 ? this._collisionSetPool.pop() : new Set();
    set.clear();
    return set;
  }

  /**
   * Returns a Set to the internal collision pool.
   * @private
   * @param {Set<Object>|undefined} set
   */
  _releaseCollisionSet(set) {
    if (!set || set === this._emptySet) return;
    set.clear();
    if (this._collisionSetPool.length < 256) {
      this._collisionSetPool.push(set);
    }
  }

  /**
   * Advances physics deterministically using the fixed-timestep accumulator.
   * @param {number} frameDt - Frame delta time in seconds.
   * @returns {{ steps: number, alpha: number, tick: number }}
   */
  stepFixed(frameDt) {
    return this.stepper.update(frameDt, fixedDt => this.update(fixedDt));
  }

  /**
   * Adds a dynamic body to the physics simulation.
   * @param {PhysicsBody} body - Body.
   * @param {number} [width] - Width.
   * @param {number} [height] - Height.
   * @param {number} [layer] - Layer.
   * @param {*} [mask] - Mask.
   */
  addBody(
    body,
    width = null,
    height = null,
    layer = CollisionMask.Layers.DEFAULT,
    mask = CollisionMask.Layers.ALL
  ) {
    if (!this.bodies.includes(body)) {
      this.bodies.push(body);
      if (body.collisionLayer === undefined) body.collisionLayer = layer;
      if (body.collisionMask === undefined) body.collisionMask = mask;
      body.isTrigger = body.isTrigger || false;
      this.dynamicSpatialHash.insert(body);
    }
  }

  /**
   * Removes a dynamic body.
   * @param {PhysicsBody} body - Body.
   */
  removeBody(body) {
    const idx = this.bodies.indexOf(body);
    if (idx !== -1) this.bodies.splice(idx, 1);
    this.dynamicSpatialHash.remove(body);
    const prev = this.currentCollisions.get(body);
    if (prev) {
      this._releaseCollisionSet(prev);
      this.currentCollisions.delete(body);
    }
    for (const occupants of this._triggerOccupancy.values()) {
      occupants.delete(body);
    }
  }

  /**
   * Adds a static body (e.g., wall, floor, one-way ledge).
   * @param {PhysicsBody} body - Body.
   * @param {number} [layer] - Layer.
   * @param {*} [mask] - Mask.
   */
  addStaticBody(body, layer = CollisionMask.Layers.WALL, mask = CollisionMask.Layers.ALL) {
    if (!this.staticBodies.includes(body)) {
      this.staticBodies.push(body);
      body.collisionLayer = layer;
      body.collisionMask = mask;
      body.isTrigger = body.isTrigger || false;
      this.staticSpatialHash.insert(body);
    }
  }

  /**
   * Removes a static body (e.g., when a 3D object is picked up, destroyed, or its zone deactivates).
   * @param {PhysicsBody} body - Body.
   */
  removeStaticBody(body) {
    const idx = this.staticBodies.indexOf(body);
    if (idx !== -1) this.staticBodies.splice(idx, 1);
    this.staticSpatialHash.remove(body);
    const prev = this.currentCollisions.get(body);
    if (prev) {
      this._releaseCollisionSet(prev);
      this.currentCollisions.delete(body);
    }
  }

  /**
   * Rebuilds the static spatial hash (call only if static bodies mutated externally).
   */
  rebuildStaticHash() {
    this.staticSpatialHash.clear();
    for (let i = 0; i < this.staticBodies.length; i++) {
      this.staticSpatialHash.insert(this.staticBodies[i]);
    }
  }

  /**
   * Registers a moving platform that patrols waypoints and carries standing bodies.
   * @param {object} platform - `{ id, position|pos, waypoints: [Vector|number[]], speed, loop?, isOneWay?, getAABB() }`
   * @returns {*|null}
   */
  addMovingPlatform(platform) {
    if (!platform) return null;
    platform.isPlatform = true;
    platform.speed = Number(platform.speed) || 2;
    platform.loop = platform.loop || 'pingpong';
    platform._waypointIndex = platform._waypointIndex ?? 1;
    platform._waypointDir = platform._waypointDir ?? 1;
    if (!this.movingPlatforms.includes(platform)) {
      this.movingPlatforms.push(platform);
    }
    this.addStaticBody(
      platform,
      platform.collisionLayer ?? CollisionMask.Layers.WALL,
      platform.collisionMask ?? CollisionMask.Layers.ALL
    );
    return platform;
  }

  /**
   * Removes moving platform.
   * @param {*} platform - Platform.
   */
  removeMovingPlatform(platform) {
    const pIdx = this.movingPlatforms.indexOf(platform);
    if (pIdx !== -1) this.movingPlatforms.splice(pIdx, 1);
    const sIdx = this.staticBodies.indexOf(platform);
    if (sIdx !== -1) this.staticBodies.splice(sIdx, 1);
    this.staticSpatialHash.remove(platform);
  }

  /**
   * Registers a scriptable 2.5D trigger volume (`onEnter`, `onStay`, `onExit`).
   * @param {object} spec
   * @returns {Record<string, any>}
   */
  addTriggerVolume(spec = {}) {
    const id = String(spec.id || `trigger_${Date.now()}_${this.triggerVolumes.size + 1}`);
    const shape = spec.shape === 'cylinder' ? 'cylinder' : 'aabb';
    const toVec = v =>
      v instanceof Vector
        ? v
        : Array.isArray(v)
          ? new Vector(Number(v[0]) || 0, Number(v[1]) || 0, Number(v[2]) || 0)
          : new Vector(Number(v?.x) || 0, Number(v?.y) || 0, Number(v?.z) || 0);

    let getAABB;
    let getCylinder = null;
    if (shape === 'cylinder') {
      const center = toVec(spec.center || spec.position || spec.pos || [0, 0, 0]);
      const radius = Math.max(0.01, Number(spec.radius) || 1);
      const zMin = spec.zMin !== undefined ? Number(spec.zMin) : center.z;
      const zMax =
        spec.zMax !== undefined
          ? Number(spec.zMax)
          : zMin + (Number(spec.depth ?? spec.height) || 2);
      getCylinder = () => ({ x: center.x, y: center.y, zMin, zMax, radius });
      getAABB = () =>
        new AABB(
          new Vector(center.x - radius, center.y - radius, zMin),
          new Vector(center.x + radius, center.y + radius, zMax)
        );
    } else {
      let minV;
      let maxV;
      if (!spec.min && !spec.max && spec.pos && Array.isArray(spec.size)) {
        const p = toVec(spec.pos);
        const sx = Number(spec.size[0]) || 1;
        const sy = Number(spec.size[1]) || 1;
        const sz = Number(spec.size[2] ?? spec.height) || 2;
        minV = new Vector(p.x - sx * 0.5, p.y - sy * 0.5, p.z);
        maxV = new Vector(p.x + sx * 0.5, p.y + sy * 0.5, p.z + sz);
      } else {
        minV = toVec(spec.min || [0, 0, 0]);
        maxV = toVec(spec.max || [minV.x + 1, minV.y + 1, minV.z + 1]);
      }
      getAABB = () => new AABB(minV, maxV);
    }

    const trigger = {
      id,
      shape,
      isTrigger: true,
      collisionLayer: spec.layer ?? CollisionMask.Layers.TRIGGER ?? CollisionMask.Layers.DEFAULT,
      collisionMask: spec.mask ?? CollisionMask.Layers.ALL,
      onEnter: typeof spec.onEnter === 'function' ? spec.onEnter : null,
      onStay: typeof spec.onStay === 'function' ? spec.onStay : null,
      onExit: typeof spec.onExit === 'function' ? spec.onExit : null,
      filter: typeof spec.filter === 'function' ? spec.filter : null,
      data: spec.data || {},
      getAABB,
      ...(getCylinder ? { getCylinder } : {}),
    };

    this.triggerVolumes.set(id, trigger);
    this._triggerOccupancy.set(id, new Set());
    this._triggerNextOccupancy.set(id, new Set());
    return trigger;
  }

  /**
   * Removes trigger volume.
   * @param {string} id - ID.
   * @returns {boolean}
   */
  removeTriggerVolume(id) {
    const key = String(id);
    this._triggerOccupancy.delete(key);
    this._triggerNextOccupancy.delete(key);
    return this.triggerVolumes.delete(key);
  }

  /**
   * Removes trigger volumes by prefix.
   * @param {string} prefix - Prefix.
   * @returns {number}
   */
  removeTriggerVolumesByPrefix(prefix) {
    const p = String(prefix || '');
    if (!p) return 0;
    let removed = 0;
    for (const id of Array.from(this.triggerVolumes.keys())) {
      if (id.startsWith(p)) {
        this.removeTriggerVolume(id);
        removed += 1;
      }
    }
    return removed;
  }

  /**
   * Clears all bodies, platforms, and trigger volumes.
   */
  clear() {
    this.bodies.length = 0;
    this.staticBodies.length = 0;
    this.movingPlatforms.length = 0;
    this.triggerVolumes.clear();
    this._triggerOccupancy.clear();
    this._triggerNextOccupancy.clear();
    this.staticSpatialHash.clear();
    this.dynamicSpatialHash.clear();
    for (const set of this.currentCollisions.values()) this._releaseCollisionSet(set);
    this.currentCollisions.clear();
    for (const set of this._nextCollisions.values()) this._releaseCollisionSet(set);
    this._nextCollisions.clear();
  }

  _updateMovingPlatforms(deltaTime) {
    updateMovingPlatforms(this, deltaTime);
  }

  _getTriggerCandidates() {
    return getTriggerCandidates(this);
  }

  _updateTriggerVolumes() {
    updateTriggerVolumes(this);
  }

  _bodiesOverlap(bodyA, bodyB) {
    return bodiesOverlap(bodyA, bodyB);
  }

  _sweptAABBTOI(aabb, dx, dy, dz, otherAABB) {
    return sweptAABBTOI(aabb, dx, dy, dz, otherAABB);
  }

  update(deltaTime) {
    // 1. Advance moving platforms & carry standing bodies
    this._updateMovingPlatforms(deltaTime);

    // 2. Rebuild dynamic spatial hash at pre-step positions for swept CCD queries
    this.dynamicSpatialHash.clear();
    for (let i = 0; i < this.bodies.length; i++) {
      this.dynamicSpatialHash.insert(this.bodies[i]);
    }

    // Track collisions for event system using double-buffered Map + pooled Sets
    const newCollisions = this._nextCollisions;
    newCollisions.clear();
    const prevInfo = this._prevInfo;
    const sweptCandidates = this._sweptCandidates;
    const sweptMin = this._sweptMin;
    const sweptMax = this._sweptMax;
    const sweptBox = this._sweptBox;
    const prevMinZs = this._bodyPrevMinZ;
    const prevMinYs = this._bodyPrevMinY;
    const ccdHitsPerBody = this._bodyCcdHit;
    prevMinZs.length = this.bodies.length;
    prevMinYs.length = this.bodies.length;
    ccdHitsPerBody.length = this.bodies.length;

    // Pass 1: integrate velocities + swept CCD using pre-step spatial hash
    for (let bIdx = 0; bIdx < this.bodies.length; bIdx++) {
      const body = this.bodies[bIdx];
      ccdHitsPerBody[bIdx] = null;
      const position = body.position || body.pos;
      if (!position) continue;

      // Capture previous bottom coordinates for one-way ledge checks
      const prevAABB = body.getAABB?.();
      prevMinZs[bIdx] = prevAABB ? prevAABB.min.z : position.z;
      prevMinYs[bIdx] = prevAABB ? prevAABB.min.y : position.y;

      // Apply gravity if enabled
      if (body.useGravity && body.velocity) {
        if (body.gravityAxis === 'z') {
          body.velocity.z -= 9.8 * deltaTime;
        } else {
          body.velocity.y -= 9.8 * deltaTime;
        }
      }

      // Integration with Swept AABB Continuous Collision Detection (CCD) for fast bodies
      if (body.velocity) {
        const dx = body.velocity.x * deltaTime;
        const dy = body.velocity.y * deltaTime;
        const dz = body.velocity.z * deltaTime;
        const disp = Math.hypot(dx, dy, dz);
        const minExtent = prevAABB
          ? Math.max(
              0.05,
              Math.min(
                prevAABB.max.x - prevAABB.min.x,
                prevAABB.max.y - prevAABB.min.y,
                Math.max(0.05, prevAABB.max.z - prevAABB.min.z)
              )
            )
          : 1;
        const useCcd = Boolean(prevAABB && disp > 1e-6 && (body.ccd || disp > minExtent * 0.5));

        if (useCcd && !body.isTrigger && body.blocking !== false && body.contactMode !== 'none') {
          sweptMin.x = Math.min(prevAABB.min.x, prevAABB.min.x + dx);
          sweptMin.y = Math.min(prevAABB.min.y, prevAABB.min.y + dy);
          sweptMin.z = Math.min(prevAABB.min.z, prevAABB.min.z + dz);
          sweptMax.x = Math.max(prevAABB.max.x, prevAABB.max.x + dx);
          sweptMax.y = Math.max(prevAABB.max.y, prevAABB.max.y + dy);
          sweptMax.z = Math.max(prevAABB.max.z, prevAABB.max.z + dz);

          sweptCandidates.clear();
          this.staticSpatialHash.queryAABB(sweptBox, sweptCandidates, body);
          this.dynamicSpatialHash.queryAABB(sweptBox, sweptCandidates, body);

          const layerA = body.collisionLayer ?? CollisionMask.Layers.DEFAULT;
          const maskA = body.collisionMask ?? CollisionMask.Layers.ALL;
          let earliest = null;
          let earliestOther = null;

          for (const other of sweptCandidates) {
            if (
              !other.getAABB ||
              other.isTrigger ||
              other.blocking === false ||
              other.contactMode === 'none'
            ) {
              continue;
            }
            const layerB = other.collisionLayer ?? CollisionMask.Layers.DEFAULT;
            const maskB = other.collisionMask ?? CollisionMask.Layers.ALL;
            if (!CollisionMask.shouldCollide(layerA, maskA, layerB, maskB)) continue;
            const otherAABB = other.getAABB();
            if (!otherAABB) continue;
            if (other.isOneWay) {
              const axis = other.oneWayAxis || 'z';
              const velAxis = body.velocity[axis];
              const prevBottom = axis === 'y' ? prevMinYs[bIdx] : prevMinZs[bIdx];
              const ledgeTop = axis === 'y' ? otherAABB.max.y : otherAABB.max.z;
              if (velAxis > 0 || prevBottom < ledgeTop - 0.05) continue;
            }
            const hit = this._sweptAABBTOI(prevAABB, dx, dy, dz, otherAABB);
            if (hit && (!earliest || hit.toi < earliest.toi)) {
              earliest = hit;
              earliestOther = other;
            }
          }

          if (earliest) {
            const safeToi = Math.max(0, earliest.toi - 1e-4);
            position.x += dx * safeToi;
            position.y += dy * safeToi;
            position.z += dz * safeToi;
            if (earliest.axis === 0) body.velocity.x = 0;
            else if (earliest.axis === 1) body.velocity.y = 0;
            else if (earliest.axis === 2) body.velocity.z = 0;
            if (earliestOther) ccdHitsPerBody[bIdx] = earliestOther;
          } else {
            position.x += dx;
            position.y += dy;
            position.z += dz;
          }
        } else {
          position.x += dx;
          position.y += dy;
          position.z += dz;
        }
      }
    }

    // 3. Pass 2: rebuild dynamic spatial hash post-integration so neighbor queries are current
    this.dynamicSpatialHash.clear();
    for (let i = 0; i < this.bodies.length; i++) {
      this.dynamicSpatialHash.insert(this.bodies[i]);
    }

    for (let bIdx = 0; bIdx < this.bodies.length; bIdx++) {
      const body = this.bodies[bIdx];
      const position = body.position || body.pos;
      if (!position) continue;

      const collisions = this._detectCollisions(body);
      const ccdOther = ccdHitsPerBody[bIdx];
      if (ccdOther) collisions.add(ccdOther);
      newCollisions.set(body, collisions);

      prevInfo.prevMinZ = prevMinZs[bIdx];
      prevInfo.prevMinY = prevMinYs[bIdx];
      this._resolveCollisions(body, collisions, prevInfo);
    }

    // Symmetrize dynamic-dynamic collision entries (so CCD hits & post-resolution match both ways)
    for (const [body, collisions] of newCollisions.entries()) {
      for (const other of collisions) {
        const otherSet = newCollisions.get(other);
        if (otherSet && other !== body) {
          otherSet.add(body);
        }
      }
    }

    // Emit deduplicated collision events
    this._emitCollisionEvents(newCollisions);

    // Evaluate scriptable trigger volumes
    this._updateTriggerVolumes();
  }

  /**
   * Detects collisions for a body using both persistent static and dynamic spatial hashes.
   * @private
   * @param {PhysicsBody} body - Body.
   * @returns {Set}
   */
  _detectCollisions(body) {
    const collisions = this._acquireCollisionSet();
    if (!body.getAABB) return collisions;

    const aabb = body.getAABB();
    if (!aabb) return collisions;

    const candidates = this._detectCandidates;
    candidates.clear();
    this.staticSpatialHash.queryAABB(aabb, candidates, body);
    this.dynamicSpatialHash.queryAABB(aabb, candidates, body);

    for (const other of candidates) {
      if (!other.getAABB) continue;

      const layerA = body.collisionLayer ?? CollisionMask.Layers.DEFAULT;
      const maskA = body.collisionMask ?? CollisionMask.Layers.ALL;
      const layerB = other.collisionLayer ?? CollisionMask.Layers.DEFAULT;
      const maskB = other.collisionMask ?? CollisionMask.Layers.ALL;

      if (!CollisionMask.shouldCollide(layerA, maskA, layerB, maskB)) {
        continue;
      }

      if (this._bodiesOverlap(body, other)) {
        collisions.add(other);
      }
    }

    return collisions;
  }

  /**
   * @private
   * @param {PhysicsBody} body - Body.
   * @param {*} collisions - Collisions.
   * @param {Object} [prevInfo] - Prev info.
   */
  _resolveCollisions(body, collisions, prevInfo = {}) {
    if (!body.getAABB || !collisions) return;

    for (const other of collisions) {
      if (!other.getAABB) continue;

      // Skip resolution for triggers, non-blocking entities, and stationary NPCs
      if (
        body.isTrigger ||
        other.isTrigger ||
        body.blocking === false ||
        other.blocking === false ||
        body.contactMode === 'none' ||
        other.contactMode === 'none' ||
        body._immovableNPC
      ) {
        continue;
      }

      const aabb = body.getAABB();
      const otherAABB = other.getAABB();
      if (!aabb || !otherAABB) continue;

      // One-way ledge resolution: only block when descending from above the ledge top
      if (other.isOneWay) {
        const axis = other.oneWayAxis || 'z';
        const velAxis = body.velocity ? body.velocity[axis] : 0;
        const prevBottom = axis === 'y' ? prevInfo.prevMinY : prevInfo.prevMinZ;
        const ledgeTop = axis === 'y' ? otherAABB.max.y : otherAABB.max.z;
        const position = body.position || body.pos;
        if (velAxis <= 0 && prevBottom >= ledgeTop - 0.05 && position) {
          const push = ledgeTop - (axis === 'y' ? aabb.min.y : aabb.min.z);
          if (push > 0) {
            position[axis] += push;
          }
          if (body.velocity && body.velocity[axis] < 0) {
            body.velocity[axis] = 0;
          }
        }
        continue;
      }

      // Cylinder vs Cylinder horizontal push-out
      if (body.shape === 'cylinder' && other.shape === 'cylinder') {
        const cA = getCylinderBounds(body);
        const cB = getCylinderBounds(other);
        const position = body.position || body.pos;
        if (cA && cB && position) {
          const dx = cA.x - cB.x;
          const dy = cA.y - cB.y;
          const dist = Math.hypot(dx, dy);
          const overlap = cA.radius + cB.radius - dist;
          if (overlap > 0) {
            const nx = dist > 1e-6 ? dx / dist : 1;
            const ny = dist > 1e-6 ? dy / dist : 0;
            position.x += nx * overlap;
            position.y += ny * overlap;
          }
        }
        continue;
      }

      this._resolveAABBCollision(body, aabb, other, otherAABB);
    }
  }

  _resolveAABBCollision(body, aabb, other, otherAABB) {
    resolveAABBCollision(body, aabb, other, otherAABB);
  }

  /**
   * Raycast against all bodies.
   * @param {*} origin - Origin.
   * @param {*} direction - Direction.
   * @returns {*|null}
   */
  raycast(origin, direction, maxDistance = Infinity) {
    let closestHit = null;
    let minDistance = Number.isFinite(maxDistance) ? maxDistance : Infinity;

    // Broad-phase DDA traversal over persistent static + dynamic spatial hashes
    const candidates = this._raycastCandidates;
    candidates.clear();
    this.staticSpatialHash.queryRay(origin, direction, minDistance, candidates);
    this.dynamicSpatialHash.queryRay(origin, direction, minDistance, candidates);

    for (const body of candidates) {
      if (!body.getAABB) continue;
      const aabb = body.getAABB();
      if (!aabb) continue;
      const distance = this._intersectRayAABB(origin, direction, aabb);

      if (distance !== null && distance < minDistance) {
        minDistance = distance;
        closestHit = {
          body,
          distance,
          point: origin.add(direction.mul(distance)),
        };
      }
    }

    return closestHit;
  }

  _intersectRayAABB(origin, direction, aabb) {
    return intersectRayAABB(origin, direction, aabb);
  }

  /**
   * Emits collision events (onCollisionEnter, onCollisionStay, onCollisionExit).
   * @private
   * @param {*} newCollisions - New collisions.
   */
  _emitCollisionEvents(newCollisions) {
    const prevMap = this.currentCollisions;
    for (const [body, collisions] of newCollisions.entries()) {
      const previousCollisions = prevMap.get(body) || this._emptySet;

      for (const other of collisions) {
        const otherIsDynamic = newCollisions.has(other);
        if (!previousCollisions.has(other)) {
          if (typeof body.onCollisionEnter === 'function') body.onCollisionEnter(other);
          if (!otherIsDynamic && typeof other.onCollisionEnter === 'function') {
            other.onCollisionEnter(body);
          }
        } else {
          if (typeof body.onCollisionStay === 'function') body.onCollisionStay(other);
          if (!otherIsDynamic && typeof other.onCollisionStay === 'function') {
            other.onCollisionStay(body);
          }
        }
      }

      for (const other of previousCollisions) {
        if (!collisions.has(other)) {
          if (typeof body.onCollisionExit === 'function') body.onCollisionExit(other);
          if (
            !newCollisions.has(other) &&
            !prevMap.has(other) &&
            typeof other.onCollisionExit === 'function'
          ) {
            other.onCollisionExit(body);
          }
        }
      }
    }

    // Recycle previous frame's collision Sets and swap double-buffered maps
    for (const set of prevMap.values()) {
      this._releaseCollisionSet(set);
    }
    prevMap.clear();
    this.currentCollisions = newCollisions;
    this._nextCollisions = prevMap;
  }
}
