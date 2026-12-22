/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * FrustumCuller - Performance optimization for 3D rendering.
 * Determines which objects are visible within the camera's view frustum
 * and culls (skips) objects that are outside the visible area.
 */

import { Vector } from '../../utils/math/vector.js';
import { Plane, AABB, BoundingSphere } from '../../utils/math/collision.js';

/**
 * Frustum defined by 6 planes (left, right, top, bottom, near, far)
 */
class Frustum {
  constructor() {
    this.planes = [
      new Plane(), // Left
      new Plane(), // Right
      new Plane(), // Bottom
      new Plane(), // Top
      new Plane(), // Near
      new Plane(), // Far
    ];
  }

  /**
   * Extract frustum planes from a combined view-projection matrix
   * @param {Float32Array} vpMatrix - 4x4 view-projection matrix (column-major)
   */
  setFromMatrix(vpMatrix) {
    const m = vpMatrix;

    // Left plane: row 4 + row 1
    this.planes[0].a = m[3] + m[0];
    this.planes[0].b = m[7] + m[4];
    this.planes[0].c = m[11] + m[8];
    this.planes[0].d = m[15] + m[12];
    this.planes[0].normalize();

    // Right plane: row 4 - row 1
    this.planes[1].a = m[3] - m[0];
    this.planes[1].b = m[7] - m[4];
    this.planes[1].c = m[11] - m[8];
    this.planes[1].d = m[15] - m[12];
    this.planes[1].normalize();

    // Bottom plane: row 4 + row 2
    this.planes[2].a = m[3] + m[1];
    this.planes[2].b = m[7] + m[5];
    this.planes[2].c = m[11] + m[9];
    this.planes[2].d = m[15] + m[13];
    this.planes[2].normalize();

    // Top plane: row 4 - row 2
    this.planes[3].a = m[3] - m[1];
    this.planes[3].b = m[7] - m[5];
    this.planes[3].c = m[11] - m[9];
    this.planes[3].d = m[15] - m[13];
    this.planes[3].normalize();

    // Near plane: row 4 + row 3
    this.planes[4].a = m[3] + m[2];
    this.planes[4].b = m[7] + m[6];
    this.planes[4].c = m[11] + m[10];
    this.planes[4].d = m[15] + m[14];
    this.planes[4].normalize();

    // Far plane: row 4 - row 3
    this.planes[5].a = m[3] - m[2];
    this.planes[5].b = m[7] - m[6];
    this.planes[5].c = m[11] - m[10];
    this.planes[5].d = m[15] - m[14];
    this.planes[5].normalize();
  }

  /**
   * Test if a point is inside the frustum
   * @param {Vector} point
   * @returns {boolean}
   */
  containsPoint(point) {
    for (const plane of this.planes) {
      if (plane.distanceToPoint(point) < 0) {
        return false;
      }
    }
    return true;
  }

  /**
   * Test if a sphere intersects or is inside the frustum
   * @param {BoundingSphere} sphere
   * @returns {'inside'|'intersect'|'outside'}
   */
  testSphere(sphere) {
    let allInside = true;

    for (const plane of this.planes) {
      const distance = plane.distanceToPoint(sphere.center);

      if (distance < -sphere.radius) {
        return 'outside';
      }

      if (distance < sphere.radius) {
        allInside = false;
      }
    }

    return allInside ? 'inside' : 'intersect';
  }

  /**
   * Test if an AABB intersects or is inside the frustum
   * @param {AABB} aabb
   * @returns {'inside'|'intersect'|'outside'}
   */
  testAABB(aabb) {
    let allInside = true;

    for (const plane of this.planes) {
      // Find the positive vertex (furthest in direction of plane normal)
      const px = plane.a >= 0 ? aabb.max.x : aabb.min.x;
      const py = plane.b >= 0 ? aabb.max.y : aabb.min.y;
      const pz = plane.c >= 0 ? aabb.max.z : aabb.min.z;

      // Find the negative vertex (furthest in opposite direction)
      const nx = plane.a >= 0 ? aabb.min.x : aabb.max.x;
      const ny = plane.b >= 0 ? aabb.min.y : aabb.max.y;
      const nz = plane.c >= 0 ? aabb.min.z : aabb.max.z;

      // If positive vertex is behind plane, AABB is outside
      if (plane.a * px + plane.b * py + plane.c * pz + plane.d < 0) {
        return 'outside';
      }

      // If negative vertex is behind plane, AABB is intersecting
      if (plane.a * nx + plane.b * ny + plane.c * nz + plane.d < 0) {
        allInside = false;
      }
    }

    return allInside ? 'inside' : 'intersect';
  }
}

/**
 * FrustumCuller - Main class for frustum culling operations
 */
export default class FrustumCuller {
  /**
   * @param {RenderManager} renderManager - Reference to the render manager
   */
  constructor(renderManager) {
    this.renderManager = renderManager;
    this.frustum = new Frustum();
    this.enabled = true;
    this._vpMatrix = new Float32Array(16);
    this._scratchSphere = new BoundingSphere(new Vector(0, 0, 0), 0);
    this._scratchZoneMin = new Vector(0, 0, 0);
    this._scratchZoneMax = new Vector(0, 0, 0);
    this._scratchZoneAABB = new AABB(this._scratchZoneMin, this._scratchZoneMax);
    this.debug = {
      totalObjects: 0,
      culledObjects: 0,
      visibleObjects: 0,
    };
  }

  /**
   * Update the frustum from the current view-projection matrix
   * @param {Float32Array} projMatrix - Projection matrix
   * @param {Float32Array} viewMatrix - View matrix
   */
  update(projMatrix, viewMatrix) {
    if (!this.enabled) return;

    // Combine view and projection matrices
    const vpMatrix = this._multiplyMatrices(projMatrix, viewMatrix);
    this.frustum.setFromMatrix(vpMatrix);
  }

  /**
   * Cull an array of objects, returning only visible ones
   * @param {Array} objects - Array of objects to cull
   * @param {Function} getBounds - Function to get bounds from object (returns AABB or BoundingSphere)
   * @returns {Array<any>} Visible objects
   */
  cull(objects, getBounds) {
    if (!this.enabled) {
      this.debug.totalObjects = objects.length;
      this.debug.visibleObjects = objects.length;
      this.debug.culledObjects = 0;
      return objects;
    }

    const visible = [];
    this.debug.totalObjects = objects.length;

    for (const obj of objects) {
      const bounds = getBounds(obj);

      if (!bounds) {
        // No bounds = always visible
        visible.push(obj);
        continue;
      }

      let result;
      if (bounds instanceof BoundingSphere) {
        result = this.frustum.testSphere(bounds);
      } else if (bounds instanceof AABB) {
        result = this.frustum.testAABB(bounds);
      } else {
        // Unknown bounds type, assume visible
        visible.push(obj);
        continue;
      }

      if (result !== 'outside') {
        visible.push(obj);
      }
    }

    this.debug.visibleObjects = visible.length;
    this.debug.culledObjects = objects.length - visible.length;

    return visible;
  }

  /**
   * Check if a zone is visible within the frustum.
   * Uses the zone's canonical bounds [minX, minY, maxX, maxY] to test against frustum planes.
   * @param {object} zone - Zone with bounds property [minX, minY, maxX, maxY]
   * @returns {boolean} True if zone is visible or partially visible
   */
  isZoneVisible(zone) {
    if (!this.enabled) return true;
    if (!zone || !zone.bounds) return true;

    const [minX, minY, maxX, maxY] = zone.bounds;
    const minZ = zone.minZ ?? -32;
    const maxZ = zone.maxZ ?? 100;
    this._scratchZoneMin.x = Math.min(minX, maxX);
    this._scratchZoneMin.y = Math.min(minY, maxY);
    this._scratchZoneMin.z = Math.min(minZ, maxZ);
    this._scratchZoneMax.x = Math.max(minX, maxX);
    this._scratchZoneMax.y = Math.max(minY, maxY);
    this._scratchZoneMax.z = Math.max(minZ, maxZ);

    const result = this.frustum.testAABB(this._scratchZoneAABB);
    return result !== 'outside';
  }

  /**
   * Quick visibility check for a single point
   * @param {Vector} point
   * @returns {boolean}
   */
  isPointVisible(point) {
    if (!this.enabled) return true;
    return this.frustum.containsPoint(point);
  }

  /**
   * Quick visibility check for a sphere
   * @param {Vector} center - Sphere center
   * @param {number} radius - Sphere radius
   * @returns {boolean}
   */
  isSphereVisible(center, radius) {
    if (!this.enabled) return true;
    const s = this._scratchSphere;
    s.center.x = center.x ?? center[0] ?? 0;
    s.center.y = center.y ?? center[1] ?? 0;
    s.center.z = center.z ?? center[2] ?? 0;
    s.radius = radius;
    return this.frustum.testSphere(s) !== 'outside';
  }

  /**
   * Quick visibility check for an AABB
   * @param {Vector} min - Min corner
   * @param {Vector} max - Max corner
   * @returns {boolean}
   */
  isAABBVisible(min, max) {
    if (!this.enabled) return true;
    const aabb = this._scratchAABB || (this._scratchAABB = new AABB(min, max));
    aabb.min = min;
    aabb.max = max;
    return this.frustum.testAABB(aabb) !== 'outside';
  }

  /**
   * Enable/disable frustum culling
   * @param {boolean} enabled
   */
  setEnabled(enabled) {
    this.enabled = enabled;
  }

  /**
   * Get culling statistics
   * @returns {{ cullRate: string }}
   */
  getStats() {
    const cullRate =
      this.debug.totalObjects > 0
        ? ((this.debug.culledObjects / this.debug.totalObjects) * 100).toFixed(1)
        : 0;
    return {
      ...this.debug,
      cullRate: `${cullRate}%`,
    };
  }

  /**
   * Multiply two 4x4 matrices (column-major)
   * @private
   * @param {number} a - A.
   * @param {number} b - B.
   * @returns {Float32Array}
   */
  _multiplyMatrices(a, b) {
    const result = this._vpMatrix;

    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        result[j * 4 + i] =
          a[i] * b[j * 4] +
          a[i + 4] * b[j * 4 + 1] +
          a[i + 8] * b[j * 4 + 2] +
          a[i + 12] * b[j * 4 + 3];
      }
    }

    return result;
  }
}

// Export helper classes
export { Plane, AABB, BoundingSphere, Frustum };
