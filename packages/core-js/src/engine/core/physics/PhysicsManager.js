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

export { PhysicsBody, CollisionMask, SpatialHash, FixedStepper };

/**
 * Gets cylinder bounds.
 * @param {PhysicsBody} body - Body.
 * @returns {Object|null}
 */
function getCylinderBounds(body) {
  if (typeof body.getCylinder === 'function') return body.getCylinder();
  const aabb = body.getAABB?.();
  if (!aabb) return null;
  const cx = (aabb.min.x + aabb.max.x) / 2;
  const cy = (aabb.min.y + aabb.max.y) / 2;
  const radius = body.radius ?? Math.max(aabb.max.x - aabb.min.x, aabb.max.y - aabb.min.y) / 2;
  return { x: cx, y: cy, zMin: aabb.min.z, zMax: aabb.max.z, radius };
}

/**
 * @param {*} cA - C a.
 * @param {Function} cB - C b.
 * @returns {boolean}
 */
function cylindersIntersect(cA, cB) {
  if (cA.zMax <= cB.zMin || cA.zMin >= cB.zMax) return false;
  const dx = cA.x - cB.x;
  const dy = cA.y - cB.y;
  const rSum = cA.radius + cB.radius;
  return dx * dx + dy * dy < rSum * rSum;
}

/**
 * @param {*} cyl - Cyl.
 * @param {AABB} aabb - AABB.
 * @returns {boolean}
 */
function cylinderIntersectsAABB(cyl, aabb) {
  if (cyl.zMax <= aabb.min.z || cyl.zMin >= aabb.max.z) return false;
  const closestX = Math.max(aabb.min.x, Math.min(cyl.x, aabb.max.x));
  const closestY = Math.max(aabb.min.y, Math.min(cyl.y, aabb.max.y));
  const dx = cyl.x - closestX;
  const dy = cyl.y - closestY;
  return dx * dx + dy * dy < cyl.radius * cyl.radius;
}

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
      const center = toVec(spec.center || spec.position || [0, 0, 0]);
      const radius = Math.max(0.01, Number(spec.radius) || 1);
      const zMin = spec.zMin !== undefined ? Number(spec.zMin) : center.z;
      const zMax = spec.zMax !== undefined ? Number(spec.zMax) : zMin + (Number(spec.depth) || 2);
      getCylinder = () => ({ x: center.x, y: center.y, zMin, zMax, radius });
      getAABB = () =>
        new AABB(
          new Vector(center.x - radius, center.y - radius, zMin),
          new Vector(center.x + radius, center.y + radius, zMax)
        );
    } else {
      const minV = toVec(spec.min || [0, 0, 0]);
      const maxV = toVec(spec.max || [minV.x + 1, minV.y + 1, minV.z + 1]);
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

  /**
   * Updates moving platforms and carries any bodies standing on top of them.
   * @private
   * @param {number} deltaTime - Delta time.
   */
  _updateMovingPlatforms(deltaTime) {
    if (this.movingPlatforms.length === 0 || deltaTime <= 0) return;

    for (const plat of this.movingPlatforms) {
      const waypoints = plat.waypoints;
      const pos = plat.position || plat.pos;
      if (!pos || !Array.isArray(waypoints) || waypoints.length < 2) continue;

      const prevAABB = plat.getAABB?.();
      const targetRaw = waypoints[plat._waypointIndex];
      const tx = Array.isArray(targetRaw) ? targetRaw[0] : targetRaw.x;
      const ty = Array.isArray(targetRaw) ? targetRaw[1] : targetRaw.y;
      const tz = Array.isArray(targetRaw) ? (targetRaw[2] ?? pos.z) : (targetRaw.z ?? pos.z);

      const dx = tx - pos.x;
      const dy = ty - pos.y;
      const dz = tz - pos.z;
      const dist = Math.hypot(dx, dy, dz);
      const maxStep = plat.speed * deltaTime;

      let moveX = 0;
      let moveY = 0;
      let moveZ = 0;

      if (dist <= maxStep || dist < 1e-6) {
        moveX = dx;
        moveY = dy;
        moveZ = dz;
        pos.x = tx;
        pos.y = ty;
        pos.z = tz;
        // Advance waypoint index
        if (plat.loop === 'cycle') {
          plat._waypointIndex = (plat._waypointIndex + 1) % waypoints.length;
        } else {
          // pingpong
          let nextIdx = plat._waypointIndex + plat._waypointDir;
          if (nextIdx >= waypoints.length || nextIdx < 0) {
            plat._waypointDir *= -1;
            nextIdx = plat._waypointIndex + plat._waypointDir;
          }
          plat._waypointIndex = Math.max(0, Math.min(waypoints.length - 1, nextIdx));
        }
      } else {
        const ratio = maxStep / dist;
        moveX = dx * ratio;
        moveY = dy * ratio;
        moveZ = dz * ratio;
        pos.x += moveX;
        pos.y += moveY;
        pos.z += moveZ;
      }

      if (!prevAABB || (moveX === 0 && moveY === 0 && moveZ === 0)) continue;

      // Incrementally update only this moved platform in the persistent static hash
      this.staticSpatialHash.insert(plat);

      // Carry dynamic bodies standing on top of this platform
      const axis = plat.oneWayAxis || 'z';
      for (const body of this.bodies) {
        const bPos = body.position || body.pos;
        const bAABB = body.getAABB?.();
        if (!bPos || !bAABB || body.isTrigger) continue;

        let standing = false;
        if (axis === 'y') {
          const onTopY = Math.abs(bAABB.min.y - prevAABB.max.y) <= 0.15;
          const overlapXZ =
            bAABB.max.x > prevAABB.min.x &&
            bAABB.min.x < prevAABB.max.x &&
            bAABB.max.z >= prevAABB.min.z &&
            bAABB.min.z <= prevAABB.max.z;
          standing = onTopY && overlapXZ;
        } else {
          const onTopZ = Math.abs(bAABB.min.z - prevAABB.max.z) <= 0.15;
          const overlapXY =
            bAABB.max.x > prevAABB.min.x &&
            bAABB.min.x < prevAABB.max.x &&
            bAABB.max.y > prevAABB.min.y &&
            bAABB.min.y < prevAABB.max.y;
          standing = onTopZ && overlapXY;
        }

        if (standing) {
          bPos.x += moveX;
          bPos.y += moveY;
          bPos.z += moveZ;
        }
      }
    }
  }

  /**
   * Collects dynamic physics bodies plus active zone sprites (so contact zones
   * and trigger volumes fire reliably for avatars/NPCs without manual addBody).
   * @private
   */
  _getTriggerCandidates() {
    const candidates = this._triggerCandidates;
    const seen = this._triggerSeen;
    candidates.length = 0;
    seen.clear();

    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i];
      if (b && !b.removed && b.visible !== false) {
        candidates.push(b);
        seen.add(b);
      }
    }

    const zoneSprites = this.engine?.spritz?.world?.currentZone?.spriteList;
    if (Array.isArray(zoneSprites)) {
      for (let i = 0; i < zoneSprites.length; i++) {
        const sprite = zoneSprites[i];
        if (
          !sprite ||
          sprite.removed ||
          sprite.visible === false ||
          seen.has(sprite) ||
          !sprite.pos
        )
          continue;
        seen.add(sprite);
        if (typeof sprite.getAABB === 'function') {
          candidates.push(sprite);
        } else {
          if (!sprite._contactAABBProxy) {
            const halfW = Number(sprite.contactRadius) || 0.35;
            const height = Number(sprite.contactHeight) || 1.0;
            const minV = new Vector(0, 0, 0);
            const maxV = new Vector(0, 0, 0);
            const box = new AABB(minV, maxV);
            sprite._contactAABBProxy = {
              id: sprite.id,
              entity: sprite,
              collisionLayer:
                sprite.collisionLayer ??
                CollisionMask.Layers.PLAYER ??
                CollisionMask.Layers.DEFAULT,
              collisionMask: sprite.collisionMask ?? CollisionMask.Layers.ALL,
              getAABB: () => {
                const p = sprite.pos;
                const px = Array.isArray(p) ? Number(p[0]) || 0 : Number(p?.x) || 0;
                const py = Array.isArray(p) ? Number(p[1]) || 0 : Number(p?.y) || 0;
                const pz = Array.isArray(p) ? Number(p[2]) || 0 : Number(p?.z) || 0;
                minV.x = px - halfW;
                minV.y = py - halfW;
                minV.z = pz;
                maxV.x = px + halfW;
                maxV.y = py + halfW;
                maxV.z = pz + height;
                return box;
              },
            };
          }
          candidates.push(sprite._contactAABBProxy);
        }
      }
    }
    return candidates;
  }

  /**
   * Evaluates all scriptable trigger volumes against dynamic bodies and zone sprites.
   * @private
   */
  _updateTriggerVolumes() {
    if (this.triggerVolumes.size === 0) return;
    const candidates = this._getTriggerCandidates();

    for (const [id, trigger] of this.triggerVolumes.entries()) {
      let prevSet = this._triggerOccupancy.get(id);
      if (!prevSet) {
        prevSet = new Set();
        this._triggerOccupancy.set(id, prevSet);
      }
      let nextSet = this._triggerNextOccupancy.get(id);
      if (!nextSet) {
        nextSet = new Set();
        this._triggerNextOccupancy.set(id, nextSet);
      }
      nextSet.clear();
      const triggerBox =
        trigger.shape !== 'cylinder' && typeof trigger.getAABB === 'function'
          ? trigger.getAABB()
          : null;

      for (let i = 0; i < candidates.length; i++) {
        const body = candidates[i];
        if (!body.getAABB) continue;
        if (trigger.filter && !trigger.filter(body)) continue;

        const layerA = body.collisionLayer ?? CollisionMask.Layers.DEFAULT;
        const maskA = body.collisionMask ?? CollisionMask.Layers.ALL;
        const layerB = trigger.collisionLayer ?? CollisionMask.Layers.DEFAULT;
        const maskB = trigger.collisionMask ?? CollisionMask.Layers.ALL;
        if (!CollisionMask.shouldCollide(layerA, maskA, layerB, maskB)) continue;

        if (triggerBox && body.shape !== 'cylinder') {
          const bodyBox = body.getAABB();
          if (
            !bodyBox ||
            bodyBox.max.x <= triggerBox.min.x ||
            bodyBox.min.x >= triggerBox.max.x ||
            bodyBox.max.y <= triggerBox.min.y ||
            bodyBox.min.y >= triggerBox.max.y ||
            bodyBox.max.z <= triggerBox.min.z ||
            bodyBox.min.z >= triggerBox.max.z
          ) {
            continue;
          }
        }

        if (this._bodiesOverlap(body, trigger)) {
          nextSet.add(body);
          if (!prevSet.has(body)) {
            trigger.onEnter?.(body, trigger);
            this.engine?._callbackManager?.emit?.('trigger:enter', {
              triggerId: id,
              bodyId: body.id || body.entity?.id || null,
              data: trigger.data,
            });
          } else {
            trigger.onStay?.(body, trigger);
            this.engine?._callbackManager?.emit?.('trigger:stay', {
              triggerId: id,
              bodyId: body.id || body.entity?.id || null,
              data: trigger.data,
            });
          }
        }
      }

      for (const body of prevSet) {
        if (!nextSet.has(body)) {
          trigger.onExit?.(body, trigger);
          this.engine?._callbackManager?.emit?.('trigger:exit', {
            triggerId: id,
            bodyId: body.id || body.entity?.id || null,
            data: trigger.data,
          });
        }
      }

      prevSet.clear();
      this._triggerOccupancy.set(id, nextSet);
      this._triggerNextOccupancy.set(id, prevSet);
    }
  }

  /**
   * Shape-aware overlap check supporting AABB and elevation-aware Cylinder colliders.
   * @private
   * @param {*} bodyA - Body a.
   * @param {*} bodyB - Body b.
   * @returns {boolean}
   */
  _bodiesOverlap(bodyA, bodyB) {
    const aIsCyl = bodyA.shape === 'cylinder';
    const bIsCyl = bodyB.shape === 'cylinder';

    if (aIsCyl && bIsCyl) {
      const cA = getCylinderBounds(bodyA);
      const cB = getCylinderBounds(bodyB);
      return Boolean(cA && cB && cylindersIntersect(cA, cB));
    }
    if (aIsCyl) {
      const cA = getCylinderBounds(bodyA);
      const boxB = bodyB.getAABB?.();
      return Boolean(cA && boxB && cylinderIntersectsAABB(cA, boxB));
    }
    if (bIsCyl) {
      const boxA = bodyA.getAABB?.();
      const cB = getCylinderBounds(bodyB);
      return Boolean(boxA && cB && cylinderIntersectsAABB(cB, boxA));
    }

    const aabbA = bodyA.getAABB?.();
    const aabbB = bodyB.getAABB?.();
    return Boolean(aabbA && aabbB && aabbA.intersects(aabbB));
  }

  /**
   * Updates the physics simulation.
   * @param {number} deltaTime - Time since last update in seconds.
   */
  /**
   * Swept AABB Time-Of-Impact test (slab method) preventing fast bodies from tunneling.
   * Returns `{ toi, axis, sign }` with `toi` in `[0, 1]` or `null` if no swept hit occurs.
   * @private
   */
  _sweptAABBTOI(aabb, dx, dy, dz, otherAABB) {
    const EPS = 1e-9;
    let tEnter = 0;
    let tExit = 1;
    let hitAxis = -1;
    let hitSign = 0;

    // X axis
    if (Math.abs(dx) < EPS) {
      if (aabb.max.x <= otherAABB.min.x || aabb.min.x >= otherAABB.max.x) return null;
    } else {
      let t1 = (otherAABB.min.x - aabb.max.x) / dx;
      let t2 = (otherAABB.max.x - aabb.min.x) / dx;
      let sign = -1;
      if (dx < 0) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        sign = 1;
      }
      if (t1 > tEnter) {
        tEnter = t1;
        hitAxis = 0;
        hitSign = sign;
      }
      if (t2 < tExit) tExit = t2;
      if (tEnter > tExit || tExit < 0 || tEnter > 1) return null;
    }

    // Y axis
    if (Math.abs(dy) < EPS) {
      if (aabb.max.y <= otherAABB.min.y || aabb.min.y >= otherAABB.max.y) return null;
    } else {
      let t1 = (otherAABB.min.y - aabb.max.y) / dy;
      let t2 = (otherAABB.max.y - aabb.min.y) / dy;
      let sign = -1;
      if (dy < 0) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        sign = 1;
      }
      if (t1 > tEnter) {
        tEnter = t1;
        hitAxis = 1;
        hitSign = sign;
      }
      if (t2 < tExit) tExit = t2;
      if (tEnter > tExit || tExit < 0 || tEnter > 1) return null;
    }

    // Z axis
    if (Math.abs(dz) < EPS) {
      if (aabb.max.z <= otherAABB.min.z || aabb.min.z >= otherAABB.max.z) return null;
    } else {
      let t1 = (otherAABB.min.z - aabb.max.z) / dz;
      let t2 = (otherAABB.max.z - aabb.min.z) / dz;
      let sign = -1;
      if (dz < 0) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        sign = 1;
      }
      if (t1 > tEnter) {
        tEnter = t1;
        hitAxis = 2;
        hitSign = sign;
      }
      if (t2 < tExit) tExit = t2;
      if (tEnter > tExit || tExit < 0 || tEnter > 1) return null;
    }

    if (hitAxis === -1 || tEnter < 0 || tEnter > 1) return null;
    return { toi: tEnter, axis: hitAxis, sign: hitSign };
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

  /**
   * @private
   * @param {PhysicsBody} body - Body.
   * @param {AABB} aabb - AABB.
   * @param {*} other - Other.
   * @param {*} otherAABB - Other AABB.
   */
  _resolveAABBCollision(body, aabb, other, otherAABB) {
    if (
      !aabb ||
      !aabb.min ||
      !aabb.max ||
      !otherAABB ||
      !otherAABB.min ||
      !otherAABB.max ||
      !(aabb.min instanceof Vector) ||
      !(aabb.max instanceof Vector) ||
      !(otherAABB.min instanceof Vector) ||
      !(otherAABB.max instanceof Vector) ||
      typeof aabb.min.x !== 'number' ||
      typeof aabb.min.y !== 'number' ||
      typeof aabb.min.z !== 'number' ||
      typeof aabb.max.x !== 'number' ||
      typeof aabb.max.y !== 'number' ||
      typeof aabb.max.z !== 'number' ||
      typeof otherAABB.min.x !== 'number' ||
      typeof otherAABB.min.y !== 'number' ||
      typeof otherAABB.min.z !== 'number' ||
      typeof otherAABB.max.x !== 'number' ||
      typeof otherAABB.max.y !== 'number' ||
      typeof otherAABB.max.z !== 'number'
    ) {
      return;
    }

    if (
      !aabb.getCenter ||
      typeof aabb.getCenter !== 'function' ||
      !otherAABB.getCenter ||
      typeof otherAABB.getCenter !== 'function'
    ) {
      return;
    }

    const center = aabb.getCenter();
    const otherCenter = otherAABB.getCenter();
    if (
      !center ||
      typeof center.x !== 'number' ||
      typeof center.y !== 'number' ||
      typeof center.z !== 'number' ||
      !otherCenter ||
      typeof otherCenter.x !== 'number' ||
      typeof otherCenter.y !== 'number' ||
      typeof otherCenter.z !== 'number'
    ) {
      return;
    }

    const position = body.position || body.pos;
    if (
      !body ||
      !position ||
      typeof position.x !== 'number' ||
      typeof position.y !== 'number' ||
      typeof position.z !== 'number'
    ) {
      return;
    }

    const overlapX = Math.min(aabb.max.x, otherAABB.max.x) - Math.max(aabb.min.x, otherAABB.min.x);
    const overlapY = Math.min(aabb.max.y, otherAABB.max.y) - Math.max(aabb.min.y, otherAABB.min.y);
    const overlapZ = Math.min(aabb.max.z, otherAABB.max.z) - Math.max(aabb.min.z, otherAABB.min.z);

    // Skip if a prior collision resolution in this frame already separated the two AABBs
    if (overlapX <= 0 || overlapY <= 0 || overlapZ <= 0) {
      return;
    }

    if (overlapX < overlapY && overlapX < overlapZ) {
      const dir = center.x < otherCenter.x ? -1 : 1;
      position.x += overlapX * dir;
      if (body.velocity && typeof body.velocity.x === 'number') body.velocity.x = 0;
    } else if (overlapY < overlapX && overlapY < overlapZ) {
      const dir = center.y < otherCenter.y ? -1 : 1;
      position.y += overlapY * dir;
      if (body.velocity && typeof body.velocity.y === 'number') body.velocity.y = 0;
    } else {
      const dir = center.z < otherCenter.z ? -1 : 1;
      position.z += overlapZ * dir;
      if (body.velocity && typeof body.velocity.z === 'number') body.velocity.z = 0;
    }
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

  /**
   * Internal ray-AABB intersection test (unrolled X/Y/Z for zero allocations).
   * @private
   * @param {*} origin - Origin.
   * @param {*} direction - Direction.
   * @param {AABB} aabb - AABB.
   * @returns {*|null}
   */
  _intersectRayAABB(origin, direction, aabb) {
    const EPS = 1e-12;
    let tmin = -Infinity;
    let tmax = Infinity;

    // X
    if (Math.abs(direction.x) < EPS) {
      if (origin.x < aabb.min.x || origin.x > aabb.max.x) return null;
    } else {
      let t1 = (aabb.min.x - origin.x) / direction.x;
      let t2 = (aabb.max.x - origin.x) / direction.x;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }

    // Y
    if (Math.abs(direction.y) < EPS) {
      if (origin.y < aabb.min.y || origin.y > aabb.max.y) return null;
    } else {
      let t1 = (aabb.min.y - origin.y) / direction.y;
      let t2 = (aabb.max.y - origin.y) / direction.y;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }

    // Z
    if (Math.abs(direction.z) < EPS) {
      if (origin.z < aabb.min.z || origin.z > aabb.max.z) return null;
    } else {
      let t1 = (aabb.min.z - origin.z) / direction.z;
      let t2 = (aabb.max.z - origin.z) / direction.z;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }

    if (tmax < 0) return null;
    return tmin >= 0 ? tmin : 0;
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
