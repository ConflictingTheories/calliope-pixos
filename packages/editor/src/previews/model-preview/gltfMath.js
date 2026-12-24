/*
 * ---------------------------------------------------------------
 *       PixoSpritz – Editor – GLTF 4x4 Matrix & Quaternion Math
 * ---------------------------------------------------------------
 * Thin adapter delegating all matrix, quaternion, and TRS math to
 * the canonical `pixospritz-math` package while preserving GLTF
 * previewer argument order.
 */

import {
  identity,
  multiply,
  perspective,
  lookAt,
  quatFromEulerDeg,
  mat4FromTRS,
  quatSlerp,
} from 'pixospritz-math';

export { quatFromEulerDeg, mat4FromTRS, quatSlerp };

/**
 * Initializes or returns a column-major 4x4 identity matrix.
 * @param {Float32Array} [out] - Optional destination matrix.
 * @returns {Float32Array}
 */
export function mat4Identity(out = new Float32Array(16)) {
  const id = identity();
  out.set(id);
  return out;
}

/**
 * Multiplies two column-major 4x4 matrices (`a * b`) into `out`.
 * Adapts `(a, b, out)` to `pixospritz-math`'s `multiply(out, a, b)`.
 * @param {ArrayLike<number>} a - Left matrix.
 * @param {ArrayLike<number>} b - Right matrix.
 * @param {Float32Array} [out] - Optional destination matrix.
 * @returns {Float32Array}
 */
export function mat4Multiply(a, b, out = new Float32Array(16)) {
  return multiply(out, a, b);
}

/**
 * Builds a perspective projection matrix using `pixospritz-math`.
 * @param {number} fovRad - Vertical field of view in radians.
 * @param {number} aspect - Viewport aspect ratio (`width / height`).
 * @param {number} near - Near clip plane.
 * @param {number} far - Far clip plane.
 * @returns {Float32Array}
 */
export function mat4Perspective(fovRad, aspect, near, far) {
  return perspective(fovRad, Math.max(0.001, aspect), near, far);
}

/**
 * Builds a right-handed look-at view matrix using `pixospritz-math`.
 * @param {ArrayLike<number>} eye - Camera eye position `[x, y, z]`.
 * @param {ArrayLike<number>} target - Target look-at position `[x, y, z]`.
 * @param {ArrayLike<number>} up - World up vector `[x, y, z]`.
 * @returns {Float32Array}
 */
export function mat4LookAt(eye, target, up) {
  return lookAt(eye, target, up);
}
