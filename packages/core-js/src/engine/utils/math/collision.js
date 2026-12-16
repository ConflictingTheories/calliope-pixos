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

import { Vector } from './vector.js';

/**
 * Represents a plane in 3D space (ax + by + cz + d = 0)
 */
export class Plane {
  /**
   * Creates a new Plane instance.
   * @param {number} [a] - A.
   * @param {number} [b] - B.
   * @param {number} [c] - C.
   * @param {number} [d] - D.
   */
  constructor(a = 0, b = 0, c = 0, d = 0) {
    this.a = a;
    this.b = b;
    this.c = c;
    this.d = d;
  }

  /**
   * Normalize the plane equation
   * @returns {Plane}
   */
  normalize() {
    const length = Math.sqrt(this.a * this.a + this.b * this.b + this.c * this.c);
    if (length > 0) {
      this.a /= length;
      this.b /= length;
      this.c /= length;
      this.d /= length;
    }
    return this;
  }

  /**
   * Calculate signed distance from point to plane
   * @param {Vector} point - Point to test
   * @returns {number} Signed distance (positive = in front, negative = behind)
   */
  distanceToPoint(point) {
    return this.a * point.x + this.b * point.y + this.c * point.z + this.d;
  }
}

/**
 * Axis-Aligned Bounding Box
 */
export class AABB {
  /**
   * Creates a new AABB instance.
   * @param {Vector} [min] - Min.
   * @param {Vector} [max] - Max.
   */
  constructor(min = new Vector(0, 0, 0), max = new Vector(0, 0, 0)) {
    this.min = min;
    this.max = max;
  }

  /**
   * Get the center of the bounding box
   * @returns {Vector}
   */
  getCenter() {
    return new Vector(
      (this.min.x + this.max.x) / 2,
      (this.min.y + this.max.y) / 2,
      (this.min.z + this.max.z) / 2
    );
  }

  /**
   * Get the half-extents (size from center to edge)
   * @returns {Vector}
   */
  getHalfExtents() {
    return new Vector(
      (this.max.x - this.min.x) / 2,
      (this.max.y - this.min.y) / 2,
      (this.max.z - this.min.z) / 2
    );
  }

  /**
   * Check if this AABB intersects with another
   * @param {AABB} other
   * @returns {boolean}
   */
  intersects(other) {
    return (
      this.min.x <= other.max.x &&
      this.max.x >= other.min.x &&
      this.min.y <= other.max.y &&
      this.max.y >= other.min.y &&
      this.min.z <= other.max.z &&
      this.max.z >= other.min.z
    );
  }

  /**
   * Check if a point is inside this AABB
   * @param {Vector} point
   * @returns {boolean}
   */
  containsPoint(point) {
    return (
      point.x >= this.min.x &&
      point.x <= this.max.x &&
      point.y >= this.min.y &&
      point.y <= this.max.y &&
      point.z >= this.min.z &&
      point.z <= this.max.z
    );
  }

  /**
   * Create AABB from center and size
   * @param {*} center - Center.
   * @param {string} size - Size.
   * @returns {AABB}
   */
  static fromCenterSize(center, size) {
    const halfSize = new Vector(size.x / 2, size.y / 2, size.z / 2);
    return new AABB(
      new Vector(center.x - halfSize.x, center.y - halfSize.y, center.z - halfSize.z),
      new Vector(center.x + halfSize.x, center.y + halfSize.y, center.z + halfSize.z)
    );
  }
}

/**
 * Bounding Sphere
 */
export class BoundingSphere {
  /**
   * Creates a new BoundingSphere instance.
   * @param {Vector} [center] - Center.
   * @param {number} [radius] - Radius.
   */
  constructor(center = new Vector(0, 0, 0), radius = 0) {
    this.center = center;
    this.radius = radius;
  }

  /**
   * Check if this sphere intersects with another
   * @param {*} other - Other.
   * @returns {boolean}
   */
  intersects(other) {
    const dx = this.center.x - other.center.x;
    const dy = this.center.y - other.center.y;
    const dz = this.center.z - other.center.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    const radiusSum = this.radius + other.radius;
    return distSq <= radiusSum * radiusSum;
  }

  /**
   * Create bounding sphere from AABB
   * @param {AABB} aabb - AABB.
   * @returns {BoundingSphere}
   */
  static fromAABB(aabb) {
    const center = aabb.getCenter();
    const halfExtents = aabb.getHalfExtents();
    const radius = Math.sqrt(
      halfExtents.x * halfExtents.x + halfExtents.y * halfExtents.y + halfExtents.z * halfExtents.z
    );
    return new BoundingSphere(center, radius);
  }
}
