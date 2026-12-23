/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { Vector } from '../../utils/math/vector.js';

/**
 * Gets cylinder bounds for a physics body.
 * @param {object} body
 * @returns {object|null}
 */
export function getCylinderBounds(body) {
  if (typeof body.getCylinder === 'function') return body.getCylinder();
  const aabb = body.getAABB?.();
  if (!aabb) return null;
  const cx = (aabb.min.x + aabb.max.x) / 2;
  const cy = (aabb.min.y + aabb.max.y) / 2;
  const radius = body.radius ?? Math.max(aabb.max.x - aabb.min.x, aabb.max.y - aabb.min.y) / 2;
  return { x: cx, y: cy, zMin: aabb.min.z, zMax: aabb.max.z, radius };
}

/**
 * @param {object} cA
 * @param {object} cB
 * @returns {boolean}
 */
export function cylindersIntersect(cA, cB) {
  if (cA.zMax <= cB.zMin || cA.zMin >= cB.zMax) return false;
  const dx = cA.x - cB.x;
  const dy = cA.y - cB.y;
  const rSum = cA.radius + cB.radius;
  return dx * dx + dy * dy < rSum * rSum;
}

/**
 * @param {object} cyl
 * @param {import('../../utils/math/collision.js').AABB} aabb
 * @returns {boolean}
 */
export function cylinderIntersectsAABB(cyl, aabb) {
  if (cyl.zMax <= aabb.min.z || cyl.zMin >= aabb.max.z) return false;
  const closestX = Math.max(aabb.min.x, Math.min(cyl.x, aabb.max.x));
  const closestY = Math.max(aabb.min.y, Math.min(cyl.y, aabb.max.y));
  const dx = cyl.x - closestX;
  const dy = cyl.y - closestY;
  return dx * dx + dy * dy < cyl.radius * cyl.radius;
}

/**
 * Shape-aware overlap check supporting AABB and elevation-aware Cylinder colliders.
 * @param {object} bodyA
 * @param {object} bodyB
 * @returns {boolean}
 */
export function bodiesOverlap(bodyA, bodyB) {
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
 * Swept AABB Time-Of-Impact test (slab method) preventing fast bodies from tunneling.
 * Returns `{ toi, axis, sign }` with `toi` in `[0, 1]` or `null` if no swept hit occurs.
 */
export function sweptAABBTOI(aabb, dx, dy, dz, otherAABB) {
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

/**
 * Unrolled ray-AABB intersection test for zero allocations.
 */
export function intersectRayAABB(origin, direction, aabb) {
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
 * Resolves minimum-penetration AABB vs AABB separation for a dynamic body.
 */
export function resolveAABBCollision(body, aabb, other, otherAABB) {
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
