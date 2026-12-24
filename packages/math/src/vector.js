/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * @fileoverview 2D, 3D, and 4D vector math, angle conversions, and simple
 * 2D geometric collision helpers for PixoSpritz.
 */

/** @typedef {[number, number, number]} Vec3Tuple */

/** Radians per degree (`Math.PI / 180`). */
const DEG_TO_RAD = Math.PI / 180;

/** Degrees per radian (`180 / Math.PI`). */
const RAD_TO_DEG = 180 / Math.PI;

/**
 * Lightweight 3D vector utility namespace operating on plain `[x, y, z]` tuples.
 */
export const V3 = {
  /**
   * Adds two 3D vectors.
   * @param {Vec3Tuple} a - First vector.
   * @param {Vec3Tuple} b - Second vector.
   * @returns {Vec3Tuple} Sum `a + b`.
   */
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],

  /**
   * Subtracts vector `b` from vector `a`.
   * @param {Vec3Tuple} a - Minuend vector.
   * @param {Vec3Tuple} b - Subtrahend vector.
   * @returns {Vec3Tuple} Difference `a - b`.
   */
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],

  /**
   * Multiplies a 3D vector by a scalar.
   * @param {Vec3Tuple} a - Input vector.
   * @param {number} s - Scalar factor.
   * @returns {Vec3Tuple} Scaled vector.
   */
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],

  /**
   * Computes the dot product of two 3D vectors.
   * @param {Vec3Tuple} a - First vector.
   * @param {Vec3Tuple} b - Second vector.
   * @returns {number} Dot product.
   */
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],

  /**
   * Computes the cross product `a × b` of two 3D vectors.
   * @param {Vec3Tuple} a - First vector.
   * @param {Vec3Tuple} b - Second vector.
   * @returns {Vec3Tuple} Cross product vector.
   */
  cross: (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],

  /**
   * Computes the Euclidean length (magnitude) of a 3D vector.
   * @param {Vec3Tuple} a - Input vector.
   * @returns {number} Vector magnitude.
   */
  len: a => Math.hypot(a[0], a[1], a[2]),

  /**
   * Normalizes a 3D vector to unit length (returns `[0, 0, 0]` for a zero vector).
   * @param {Vec3Tuple} a - Input vector.
   * @returns {Vec3Tuple} Unit-length vector.
   */
  norm: a => {
    const length = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / length, a[1] / length, a[2] / length];
  },

  /**
   * Computes the Euclidean distance between two 3D vectors.
   * @param {Vec3Tuple} a - First vector.
   * @param {Vec3Tuple} b - Second vector.
   * @returns {number} Distance between `a` and `b`.
   */
  distance: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),

  /**
   * Returns the negated 3D vector `[-x, -y, -z]`.
   * @param {Vec3Tuple} a - Input vector.
   * @returns {Vec3Tuple} Negated vector.
   */
  negate: a => [-a[0], -a[1], -a[2]],

  /**
   * Returns a shallow copy of the 3D vector as a plain array.
   * @param {Vec3Tuple} a - Input vector.
   * @returns {Vec3Tuple} Plain `[x, y, z]` tuple.
   */
  toArray: a => [a[0], a[1], a[2]],

  /**
   * Formats the 3D vector as a human-readable string.
   * @param {Vec3Tuple} a - Input vector.
   * @returns {string} String representation.
   */
  toString: a => `( ${a[0]}, ${a[1]}, ${a[2]} )`,
};

/**
 * 2D coordinate class with basic vector arithmetic.
 */
export class Coord {
  /**
   * Creates a 2D coordinate (optionally carrying extra `z`/`w` metadata).
   * @param {number} x - X component.
   * @param {number} y - Y component.
   * @param {number} [z] - Optional Z component.
   * @param {number} [w] - Optional W component.
   */
  constructor(x, y, z, w) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
  }

  /**
   * Adds another coordinate to this one.
   * @param {{ x: number, y: number }} vec - Coordinate to add.
   * @returns {Coord} New sum coordinate.
   */
  add(vec) {
    return new Coord(this.x + vec.x, this.y + vec.y);
  }

  /**
   * Subtracts another coordinate from this one.
   * @param {{ x: number, y: number }} vec - Coordinate to subtract.
   * @returns {Coord} New difference coordinate.
   */
  sub(vec) {
    return new Coord(this.x - vec.x, this.y - vec.y);
  }

  /**
   * Scales this coordinate by a scalar.
   * @param {number} n - Scale factor.
   * @returns {Coord} New scaled coordinate.
   */
  mul(n) {
    return new Coord(this.x * n, this.y * n);
  }

  /**
   * Computes the 2D Euclidean length of this coordinate.
   * @returns {number} Vector length.
   */
  length() {
    return Math.hypot(this.x, this.y);
  }

  /**
   * Computes the 2D Euclidean distance to another coordinate.
   * @param {{ x: number, y: number }} vec - Target coordinate.
   * @returns {number} Distance between coordinates.
   */
  distance(vec) {
    return Math.hypot(this.x - vec.x, this.y - vec.y);
  }

  /**
   * Returns a unit-length coordinate in the same direction.
   * @returns {Coord} Normalized coordinate (or `(0, 0)` if zero-length).
   */
  normal() {
    if (this.x === 0 && this.y === 0) return new Coord(0, 0);
    const len = this.length();
    return new Coord(this.x / len, this.y / len);
  }

  /**
   * Computes the 2D dot product with another coordinate.
   * @param {{ x: number, y: number }} vec - Other coordinate.
   * @returns {number} Dot product.
   */
  dot(vec) {
    return this.x * vec.x + this.y * vec.y;
  }

  /**
   * Converts this coordinate to a 2-element array.
   * @returns {[number, number]} `[x, y]` tuple.
   */
  toArray() {
    return [this.x, this.y];
  }

  /**
   * Formats this coordinate as a human-readable string.
   * @returns {string} String representation.
   */
  toString() {
    return `( ${this.x}, ${this.y} )`;
  }

  /**
   * Returns the negated coordinate.
   * @returns {Coord} Negated coordinate.
   */
  negate() {
    return new Coord(-this.x, -this.y);
  }
}

/**
 * 3D vector class with arithmetic, normalization, and dot/cross products.
 */
export class Vector {
  /**
   * Creates a 3D vector.
   * @param {number} x - X component.
   * @param {number} y - Y component.
   * @param {number} z - Z component.
   */
  constructor(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
  }

  /**
   * Adds another 3D vector to this one.
   * @param {{ x: number, y: number, z: number }} vec - Vector to add.
   * @returns {Vector} New sum vector.
   */
  add(vec) {
    return new Vector(this.x + vec.x, this.y + vec.y, this.z + vec.z);
  }

  /**
   * Subtracts another 3D vector from this one.
   * @param {{ x: number, y: number, z: number }} vec - Vector to subtract.
   * @returns {Vector} New difference vector.
   */
  sub(vec) {
    return new Vector(this.x - vec.x, this.y - vec.y, this.z - vec.z);
  }

  /**
   * Scales this vector uniformly by a scalar.
   * @param {number} n - Scalar factor.
   * @returns {Vector} New scaled vector.
   */
  mul(n) {
    return new Vector(this.x * n, this.y * n, this.z * n);
  }

  /**
   * Multiplies this vector component-wise by another 3D vector.
   * @param {{ x: number, y: number, z: number }} vec - Per-axis scale vector.
   * @returns {Vector} New component-wise product vector.
   */
  mul3(vec) {
    return new Vector(this.x * vec.x, this.y * vec.y, this.z * vec.z);
  }

  /**
   * Computes the cross product `this × vec`.
   * @param {{ x: number, y: number, z: number }} vec - Other vector.
   * @returns {Vector} Cross product vector.
   */
  cross(vec) {
    return new Vector(
      this.y * vec.z - this.z * vec.y,
      this.z * vec.x - this.x * vec.z,
      this.x * vec.y - this.y * vec.x
    );
  }

  /**
   * Computes the 3D Euclidean length of this vector.
   * @returns {number} Vector length.
   */
  length() {
    return Math.hypot(this.x, this.y, this.z);
  }

  /**
   * Computes the 3D Euclidean distance to another vector.
   * @param {{ x: number, y: number, z: number }} vec - Target vector.
   * @returns {number} Distance between vectors.
   */
  distance(vec) {
    return Math.hypot(this.x - vec.x, this.y - vec.y, this.z - vec.z);
  }

  /**
   * Returns a unit-length vector in the same direction.
   * @returns {Vector} Normalized vector (or `(0, 0, 0)` if zero-length).
   */
  normal() {
    if (this.x === 0 && this.y === 0 && this.z === 0) return new Vector(0, 0, 0);
    const len = this.length();
    return new Vector(this.x / len, this.y / len, this.z / len);
  }

  /**
   * Computes the 3D dot product with another vector.
   * @param {{ x: number, y: number, z: number }} vec - Other vector.
   * @returns {number} Dot product.
   */
  dot(vec) {
    return this.x * vec.x + this.y * vec.y + this.z * vec.z;
  }

  /**
   * Converts this vector to a 3-element array.
   * @returns {Vec3Tuple} `[x, y, z]` tuple.
   */
  toArray() {
    return [this.x, this.y, this.z];
  }

  /**
   * Formats this vector as a human-readable string.
   * @returns {string} String representation.
   */
  toString() {
    return `( ${this.x}, ${this.y}, ${this.z} )`;
  }

  /**
   * Returns the negated vector.
   * @returns {Vector} Negated vector.
   */
  negate() {
    return new Vector(-this.x, -this.y, -this.z);
  }
}

/**
 * 4D vector class with basic vector arithmetic.
 */
export class Vector4 {
  /**
   * Creates a 4D vector.
   * @param {number} x - X component.
   * @param {number} y - Y component.
   * @param {number} z - Z component.
   * @param {number} w - W component.
   */
  constructor(x, y, z, w) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
  }

  /**
   * Adds another 4D vector to this one.
   * @param {{ x: number, y: number, z: number, w: number }} vec - Vector to add.
   * @returns {Vector4} New sum vector.
   */
  add(vec) {
    return new Vector4(this.x + vec.x, this.y + vec.y, this.z + vec.z, this.w + vec.w);
  }

  /**
   * Subtracts another 4D vector from this one.
   * @param {{ x: number, y: number, z: number, w: number }} vec - Vector to subtract.
   * @returns {Vector4} New difference vector.
   */
  sub(vec) {
    return new Vector4(this.x - vec.x, this.y - vec.y, this.z - vec.z, this.w - vec.w);
  }

  /**
   * Scales this vector uniformly by a scalar.
   * @param {number} n - Scalar factor.
   * @returns {Vector4} New scaled vector.
   */
  mul(n) {
    return new Vector4(this.x * n, this.y * n, this.z * n, this.w * n);
  }

  /**
   * Computes the 4D Euclidean length of this vector.
   * @returns {number} Vector length.
   */
  length() {
    return Math.hypot(this.x, this.y, this.z, this.w);
  }

  /**
   * Computes the 4D Euclidean distance to another vector.
   * @param {{ x: number, y: number, z: number, w: number }} vec - Target vector.
   * @returns {number} Distance between vectors.
   */
  distance(vec) {
    return Math.hypot(this.x - vec.x, this.y - vec.y, this.z - vec.z, this.w - vec.w);
  }

  /**
   * Returns a unit-length 4D vector in the same direction.
   * @returns {Vector4} Normalized vector (or `(0, 0, 0, 0)` if zero-length).
   */
  normal() {
    if (this.x === 0 && this.y === 0 && this.z === 0 && this.w === 0) {
      return new Vector4(0, 0, 0, 0);
    }
    const len = this.length();
    return new Vector4(this.x / len, this.y / len, this.z / len, this.w / len);
  }

  /**
   * Computes the 4D dot product with another vector.
   * @param {{ x: number, y: number, z: number, w: number }} vec - Other vector.
   * @returns {number} Dot product.
   */
  dot(vec) {
    return this.x * vec.x + this.y * vec.y + this.z * vec.z + this.w * vec.w;
  }

  /**
   * Converts this vector to a 4-element array.
   * @returns {[number, number, number, number]} `[x, y, z, w]` tuple.
   */
  toArray() {
    return [this.x, this.y, this.z, this.w];
  }

  /**
   * Formats this vector as a human-readable string.
   * @returns {string} String representation.
   */
  toString() {
    return `( ${this.x}, ${this.y}, ${this.z}, ${this.w} )`;
  }

  /**
   * Returns the negated 4D vector.
   * @returns {Vector4} Negated vector.
   */
  negate() {
    return new Vector4(-this.x, -this.y, -this.z, -this.w);
  }
}

/**
 * Functional allocation-friendly 3D vector utilities writing into an optional `out` buffer.
 */
export const vec3 = {
  /**
   * Subtracts `b` from `a` and writes the result into `out`.
   * @param {Vec3Tuple} a - Minuend vector.
   * @param {Vec3Tuple} b - Subtrahend vector.
   * @param {Vec3Tuple} [out=[0, 0, 0]] - Destination array.
   * @returns {Vec3Tuple} `out`.
   */
  sub: (a, b, out = [0, 0, 0]) => {
    out[0] = a[0] - b[0];
    out[1] = a[1] - b[1];
    out[2] = a[2] - b[2];
    return out;
  },

  /**
   * Adds `a` and `b` and writes the result into `out`.
   * @param {Vec3Tuple} a - First vector.
   * @param {Vec3Tuple} b - Second vector.
   * @param {Vec3Tuple} [out=[0, 0, 0]] - Destination array.
   * @returns {Vec3Tuple} `out`.
   */
  add: (a, b, out = [0, 0, 0]) => {
    out[0] = a[0] + b[0];
    out[1] = a[1] + b[1];
    out[2] = a[2] + b[2];
    return out;
  },

  /**
   * Computes `a × b` and writes the result into `out`.
   * @param {Vec3Tuple} a - First vector.
   * @param {Vec3Tuple} b - Second vector.
   * @param {Vec3Tuple} [out=[0, 0, 0]] - Destination array.
   * @returns {Vec3Tuple} `out`.
   */
  cross: (a, b, out = [0, 0, 0]) => {
    const [ax, ay, az] = a;
    const [bx, by, bz] = b;
    out[0] = ay * bz - az * by;
    out[1] = az * bx - ax * bz;
    out[2] = ax * by - ay * bx;
    return out;
  },

  /**
   * Computes the dot product of `a` and `b`.
   * @param {Vec3Tuple} a - First vector.
   * @param {Vec3Tuple} b - Second vector.
   * @returns {number} Dot product.
   */
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],

  /**
   * Computes the Euclidean length of `v`.
   * @param {Vec3Tuple} v - Input vector.
   * @returns {number} Vector length.
   */
  length: v => Math.hypot(v[0], v[1], v[2]),

  /**
   * Normalizes `v` into `out` (leaves `out` unchanged when `v` has zero length).
   * @param {Vec3Tuple} v - Input vector.
   * @param {Vec3Tuple} [out=[0, 0, 0]] - Destination array.
   * @returns {Vec3Tuple} `out`.
   */
  normalize: (v, out = [0, 0, 0]) => {
    const len = vec3.length(v);
    if (len === 0) return out;
    out[0] = v[0] / len;
    out[1] = v[1] / len;
    out[2] = v[2] / len;
    return out;
  },

  /**
   * Scales `v` by scalar `s` and writes into `out`.
   * @param {Vec3Tuple} v - Input vector.
   * @param {number} s - Scalar factor.
   * @param {Vec3Tuple} [out=[0, 0, 0]] - Destination array.
   * @returns {Vec3Tuple} `out`.
   */
  scale: (v, s, out = [0, 0, 0]) => {
    out[0] = v[0] * s;
    out[1] = v[1] * s;
    out[2] = v[2] * s;
    return out;
  },

  /**
   * Copies components of `v` into `out`.
   * @param {Vec3Tuple} v - Source vector.
   * @param {Vec3Tuple} [out=[0, 0, 0]] - Destination array.
   * @returns {Vec3Tuple} `out`.
   */
  copy: (v, out = [0, 0, 0]) => {
    out[0] = v[0];
    out[1] = v[1];
    out[2] = v[2];
    return out;
  },
};

/**
 * Copies the `x`, `y`, `z` components from `source` into `target`.
 * @param {{ x: number, y: number, z: number }} source - Source vector.
 * @param {{ x: number, y: number, z: number }} target - Destination vector mutated in place.
 */
export function set(source, target) {
  target.x = source.x;
  target.y = source.y;
  target.z = source.z;
}

/**
 * Negates `vec`, writing into `dest` if provided or returning a new `Vector`.
 * @param {{ x: number, y: number, z: number }} vec - Input vector.
 * @param {{ x: number, y: number, z: number }} [dest] - Optional destination vector.
 * @returns {Vector|{ x: number, y: number, z: number }} Negated vector.
 */
export function negate(vec, dest) {
  if (!dest) return new Vector(-vec.x, -vec.y, -vec.z);
  dest.x = -vec.x;
  dest.y = -vec.y;
  dest.z = -vec.z;
  return dest;
}

/**
 * Linearly interpolates between `vec` and `vec2` by factor `t`.
 * Mutates `dest` (or `vec` when `dest` is omitted) and returns it.
 * @param {{ x: number, y: number, z: number }} vec - Start vector.
 * @param {{ x: number, y: number, z: number }} vec2 - End vector.
 * @param {number} t - Interpolation factor in `[0, 1]`.
 * @param {{ x: number, y: number, z: number }} [dest] - Optional destination vector.
 * @returns {{ x: number, y: number, z: number }} Interpolated vector.
 */
export function lerp(vec, vec2, t, dest) {
  const target = dest ?? vec;
  target.x = vec.x + t * (vec2.x - vec.x);
  target.y = vec.y + t * (vec2.y - vec.y);
  target.z = vec.z + t * (vec2.z - vec.z);
  return target;
}

/**
 * Linearly interpolates between two scalar numbers `a` and `b` by factor `t`.
 * @param {number} a - Start value.
 * @param {number} b - End value.
 * @param {number} t - Interpolation factor.
 * @returns {number} Interpolated value.
 */
export function lerpScalar(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Normalizes a 3-element tuple, returning `fallback` when the length is near zero or non-finite.
 * @param {Vec3Tuple} v - Input vector.
 * @param {Vec3Tuple} [fallback=[0, 0, 1]] - Fallback unit vector.
 * @returns {Vec3Tuple} Normalized vector or fallback.
 */
export function normalize3(v, fallback = [0, 0, 1]) {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (!Number.isFinite(len) || len < 1e-6) return fallback;
  return [v[0] / len, v[1] / len, v[2] / len];
}

/**
 * Clamps a numeric value to the inclusive range `[min, max]`.
 * @param {number} value - Value to clamp.
 * @param {number} min - Lower bound.
 * @param {number} max - Upper bound.
 * @returns {number} Clamped value.
 */
export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Converts degrees to radians.
 * @param {number} degrees - Angle in degrees.
 * @returns {number} Angle in radians.
 */
export function degToRad(degrees) {
  return degrees * DEG_TO_RAD;
}

/**
 * Converts radians to degrees.
 * @param {number} radians - Angle in radians.
 * @returns {number} Angle in degrees.
 */
export function radToDeg(radians) {
  return radians * RAD_TO_DEG;
}

/**
 * Tests whether a horizontal line segment collides with a square centered at `rect`.
 * @param {{ x1: number, x2: number, y: number }} line - Horizontal line segment.
 * @param {{ x: number, y: number, size: number }} rect - Center-origin square bounds.
 * @returns {boolean} `true` if overlapping.
 */
export function lineRectCollide(line, rect) {
  const halfSize = rect.size / 2;
  return (
    rect.y > line.y - halfSize &&
    rect.y < line.y + halfSize &&
    rect.x > line.x1 - halfSize &&
    rect.x < line.x2 + halfSize
  );
}

/**
 * Tests whether two axis-aligned rectangles overlap (open-interval overlap,
 * including full containment, identical bounds, and cross intersections).
 * @param {{ x1: number, x2: number, y1: number, y2: number }} r1 - First rectangle.
 * @param {{ x1: number, x2: number, y1: number, y2: number }} r2 - Second rectangle.
 * @returns {boolean} `true` if `r1` and `r2` overlap.
 */
export function rectRectCollide(r1, r2) {
  const r1MinX = Math.min(r1.x1, r1.x2);
  const r1MaxX = Math.max(r1.x1, r1.x2);
  const r1MinY = Math.min(r1.y1, r1.y2);
  const r1MaxY = Math.max(r1.y1, r1.y2);
  const r2MinX = Math.min(r2.x1, r2.x2);
  const r2MaxX = Math.max(r2.x1, r2.x2);
  const r2MinY = Math.min(r2.y1, r2.y2);
  const r2MaxY = Math.max(r2.y1, r2.y2);
  return r1MinX < r2MaxX && r1MaxX > r2MinX && r1MinY < r2MaxY && r1MaxY > r2MinY;
}

/**
 * Appends two triangles (6 interleaved 9-float vertices) representing a quad `(p1, p2, p3, p4)` to `v`.
 * @param {number[]} v - Target flat vertex array.
 * @param {number[]} p1 - First corner vertex (9 floats).
 * @param {number[]} p2 - Second corner vertex (9 floats).
 * @param {number[]} p3 - Third corner vertex (9 floats).
 * @param {number[]} p4 - Fourth corner vertex (9 floats).
 */
export function pushQuad(v, p1, p2, p3, p4) {
  v.push(p1[0], p1[1], p1[2], p1[3], p1[4], p1[5], p1[6], p1[7], p1[8]);
  v.push(p2[0], p2[1], p2[2], p2[3], p2[4], p2[5], p2[6], p2[7], p2[8]);
  v.push(p3[0], p3[1], p3[2], p3[3], p3[4], p3[5], p3[6], p3[7], p3[8]);
  v.push(p3[0], p3[1], p3[2], p3[3], p3[4], p3[5], p3[6], p3[7], p3[8]);
  v.push(p4[0], p4[1], p4[2], p4[3], p4[4], p4[5], p4[6], p4[7], p4[8]);
  v.push(p1[0], p1[1], p1[2], p1[3], p1[4], p1[5], p1[6], p1[7], p1[8]);
}
