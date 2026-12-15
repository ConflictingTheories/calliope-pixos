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

/**
 * @fileoverview Column-major 4x4 and 3x3 matrix math utilities for WebGL
 * projections, view transforms, and normal matrices.
 */

/** @typedef {Float32Array|number[]} Mat4Like */
/** @typedef {Float32Array|number[]} Mat3Like */

/** Numerical tolerance below which vectors/determinants are treated as zero. */
const EPSILON = 0.000001;

/** Number of elements in a 4x4 matrix. */
const MAT4_LENGTH = 16;

/** Number of elements in a 3x3 matrix. */
const MAT3_LENGTH = 9;

/**
 * Creates a `Float32Array` Matrix4 copied from an array of 16 numbers.
 * @param {Mat4Like} mat - Source 16-element matrix.
 * @returns {Float32Array} New 4x4 matrix.
 */
export const from = mat => {
  const dest = new Float32Array(MAT4_LENGTH);
  for (let i = 0; i < MAT4_LENGTH; i++) dest[i] = mat[i];
  return dest;
};

/**
 * Creates a new 4x4 identity matrix (`Float32Array`).
 * @returns {Float32Array} 16-element identity matrix.
 */
export const create = () => {
  const matrix = new Float32Array(MAT4_LENGTH);
  matrix[0] = 1;
  matrix[5] = 1;
  matrix[10] = 1;
  matrix[15] = 1;
  return matrix;
};

/**
 * Creates a new 3x3 identity matrix (`Float32Array`).
 * @returns {Float32Array} 9-element identity matrix.
 */
export const create3 = () => {
  const matrix = new Float32Array(MAT3_LENGTH);
  matrix[0] = 1;
  matrix[4] = 1;
  matrix[8] = 1;
  return matrix;
};

/**
 * Creates a perspective projection Matrix4.
 * @param {number} fovy - Vertical field of view in radians.
 * @param {number} aspect - Viewport aspect ratio (`width / height`).
 * @param {number} near - Near clipping plane distance.
 * @param {number|null} [far] - Far clipping plane distance (infinite if omitted or `Infinity`).
 * @returns {Float32Array} Perspective projection matrix.
 */
export const perspective = (fovy, aspect, near, far) => {
  const matrix = new Float32Array(MAT4_LENGTH);
  const f = 1.0 / Math.tan(fovy / 2);
  matrix[0] = f / aspect;
  matrix[5] = f;
  matrix[10] = -1;
  matrix[11] = -1;
  matrix[14] = -2 * near;
  if (far != null && far !== Infinity && far !== near) {
    const nf = 1 / (near - far);
    matrix[10] = (far + near) * nf;
    matrix[14] = 2 * far * near * nf;
  }
  return matrix;
};

/**
 * Creates a frustum projection Matrix4.
 * @param {number} left - Left clipping plane.
 * @param {number} right - Right clipping plane.
 * @param {number} bottom - Bottom clipping plane.
 * @param {number} top - Top clipping plane.
 * @param {number} near - Near clipping plane.
 * @param {number} far - Far clipping plane.
 * @returns {Float32Array} Frustum projection matrix.
 */
export const frustum = (left, right, bottom, top, near, far) => {
  const m = new Float32Array(MAT4_LENGTH);
  const rl = 1 / (right - left);
  const tb = 1 / (top - bottom);
  const nf = 1 / (near - far);
  m[0] = 2 * near * rl;
  m[5] = 2 * near * tb;
  m[8] = (right + left) * rl;
  m[9] = (top + bottom) * tb;
  m[10] = (far + near) * nf;
  m[11] = -1;
  m[14] = 2 * far * near * nf;
  return m;
};

/**
 * Translates Matrix4 `m2` by vector `v` and stores the result in `m1`.
 * @param {Mat4Like} m1 - Destination matrix.
 * @param {Mat4Like} m2 - Source matrix.
 * @param {[number, number, number]} v - Translation vector `[x, y, z]`.
 * @returns {Mat4Like} Destination matrix `m1`.
 */
export const translate = (m1, m2, v) => {
  const [x, y, z] = v;
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23] = m2;
  if (m1 !== m2) {
    m1[0] = a00;
    m1[1] = a01;
    m1[2] = a02;
    m1[3] = a03;
    m1[4] = a10;
    m1[5] = a11;
    m1[6] = a12;
    m1[7] = a13;
    m1[8] = a20;
    m1[9] = a21;
    m1[10] = a22;
    m1[11] = a23;
  }
  m1[12] = a00 * x + a10 * y + a20 * z + m2[12];
  m1[13] = a01 * x + a11 * y + a21 * z + m2[13];
  m1[14] = a02 * x + a12 * y + a22 * z + m2[14];
  m1[15] = a03 * x + a13 * y + a23 * z + m2[15];
  return m1;
};

/**
 * Rotates Matrix4 `m2` around `axis` by `rad` radians and stores the result in `m1`.
 * @param {Mat4Like} m1 - Destination matrix.
 * @param {Mat4Like} m2 - Source matrix.
 * @param {number} rad - Rotation angle in radians.
 * @param {[number, number, number]} axis - Non-zero rotation axis `[x, y, z]`.
 * @returns {Mat4Like} Destination matrix `m1`.
 */
export const rotate = (m1, m2, rad, axis) => {
  let [x, y, z] = axis;
  let len = Math.hypot(x, y, z);

  if (len < EPSILON) {
    throw new Error('Matrix4*4 rotate has wrong axis');
  }

  len = 1 / len;
  x *= len;
  y *= len;
  z *= len;

  const s = Math.sin(rad);
  const c = Math.cos(rad);
  const t = 1 - c;

  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23] = m2;

  const b00 = x * x * t + c;
  const b01 = y * x * t + z * s;
  const b02 = z * x * t - y * s;
  const b10 = x * y * t - z * s;
  const b11 = y * y * t + c;
  const b12 = z * y * t + x * s;
  const b20 = x * z * t + y * s;
  const b21 = y * z * t - x * s;
  const b22 = z * z * t + c;

  m1[0] = a00 * b00 + a10 * b01 + a20 * b02;
  m1[1] = a01 * b00 + a11 * b01 + a21 * b02;
  m1[2] = a02 * b00 + a12 * b01 + a22 * b02;
  m1[3] = a03 * b00 + a13 * b01 + a23 * b02;
  m1[4] = a00 * b10 + a10 * b11 + a20 * b12;
  m1[5] = a01 * b10 + a11 * b11 + a21 * b12;
  m1[6] = a02 * b10 + a12 * b11 + a22 * b12;
  m1[7] = a03 * b10 + a13 * b11 + a23 * b12;
  m1[8] = a00 * b20 + a10 * b21 + a20 * b22;
  m1[9] = a01 * b20 + a11 * b21 + a21 * b22;
  m1[10] = a02 * b20 + a12 * b21 + a22 * b22;
  m1[11] = a03 * b20 + a13 * b21 + a23 * b22;

  if (m2 !== m1) {
    m1[12] = m2[12];
    m1[13] = m2[13];
    m1[14] = m2[14];
    m1[15] = m2[15];
  }
  return m1;
};

/**
 * Subtracts two 3D vectors (`a - b`).
 * @param {[number, number, number]} a - Minuend vector.
 * @param {[number, number, number]} b - Subtrahend vector.
 * @returns {[number, number, number]} Difference vector.
 */
export const subtractVectors = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/**
 * Normalizes a 3D vector to unit length, falling back to `[0, 0, 1]` for zero-length inputs.
 * @param {[number, number, number]} v - Input vector.
 * @returns {[number, number, number]} Normalized vector.
 */
export const normalize = v => {
  const len = Math.hypot(...v);
  if (!len || Math.abs(len) < EPSILON) return [0, 0, 1];
  return [v[0] / len, v[1] / len, v[2] / len];
};

/**
 * Calculates a 3x3 inverse-transpose normal matrix from a 4x4 matrix.
 * @param {Mat3Like} out - Destination 3x3 matrix.
 * @param {Mat4Like} a - Source 4x4 matrix.
 * @returns {Mat3Like|null} Destination matrix `out`, or `null` if singular.
 */
export function normalFromMat4(out, a) {
  const a00 = a[0];
  const a01 = a[1];
  const a02 = a[2];
  const a03 = a[3];
  const a10 = a[4];
  const a11 = a[5];
  const a12 = a[6];
  const a13 = a[7];
  const a20 = a[8];
  const a21 = a[9];
  const a22 = a[10];
  const a23 = a[11];
  const a30 = a[12];
  const a31 = a[13];
  const a32 = a[14];
  const a33 = a[15];

  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;

  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return null;
  det = 1.0 / det;

  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[2] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[3] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[4] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[5] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[6] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[7] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[8] = (a30 * b04 - a31 * b02 + a33 * b00) * det;

  return out;
}

/**
 * Copies a 4x4 matrix from `mat` into `dest`.
 * @param {Mat4Like} mat - Source matrix.
 * @param {Mat4Like} dest - Destination matrix.
 * @returns {Mat4Like} Destination matrix `dest`.
 */
export function set(mat, dest) {
  for (let i = 0; i < MAT4_LENGTH; i++) dest[i] = mat[i];
  return dest;
}

/**
 * Checks whether an integer value satisfies the bitwise power-of-2 test (`(value & (value - 1)) === 0`).
 * Note: Returns `true` for `0` per legacy WebGL math contract (`matrix4.spec.js`).
 * @param {number} value - Integer to test.
 * @returns {boolean}
 */
export function isPowerOf2(value) {
  return (value & (value - 1)) === 0;
}

/**
 * Creates a right-handed look-at view matrix.
 * @param {[number, number, number]} eye - Camera position.
 * @param {[number, number, number]} center - Target point to look at.
 * @param {[number, number, number]} up - World up direction.
 * @returns {Float32Array} View matrix.
 */
export function lookAt(eye, center, up) {
  const out = new Float32Array(MAT4_LENGTH);

  const [eyex, eyey, eyez] = eye;
  const [upx, upy, upz] = up;
  const [centerx, centery, centerz] = center;

  if (
    Math.abs(eyex - centerx) < EPSILON &&
    Math.abs(eyey - centery) < EPSILON &&
    Math.abs(eyez - centerz) < EPSILON
  ) {
    return create();
  }

  let z0 = eyex - centerx;
  let z1 = eyey - centery;
  let z2 = eyez - centerz;
  let len = 1 / Math.hypot(z0, z1, z2);
  z0 *= len;
  z1 *= len;
  z2 *= len;

  let x0 = upy * z2 - upz * z1;
  let x1 = upz * z0 - upx * z2;
  let x2 = upx * z1 - upy * z0;
  len = Math.hypot(x0, x1, x2);
  if (!len) {
    x0 = 0;
    x1 = 0;
    x2 = 0;
  } else {
    len = 1 / len;
    x0 *= len;
    x1 *= len;
    x2 *= len;
  }

  let y0 = z1 * x2 - z2 * x1;
  let y1 = z2 * x0 - z0 * x2;
  let y2 = z0 * x1 - z1 * x0;
  len = Math.hypot(y0, y1, y2);
  if (!len) {
    y0 = 0;
    y1 = 0;
    y2 = 0;
  } else {
    len = 1 / len;
    y0 *= len;
    y1 *= len;
    y2 *= len;
  }

  out[0] = x0;
  out[1] = y0;
  out[2] = z0;
  out[3] = 0;
  out[4] = x1;
  out[5] = y1;
  out[6] = z1;
  out[7] = 0;
  out[8] = x2;
  out[9] = y2;
  out[10] = z2;
  out[11] = 0;
  out[12] = -(x0 * eyex + x1 * eyey + x2 * eyez);
  out[13] = -(y0 * eyex + y1 * eyey + y2 * eyez);
  out[14] = -(z0 * eyex + z1 * eyey + z2 * eyez);
  out[15] = 1;

  return out;
}

/**
 * Multiplies two 4x4 matrices (`a * b`) and writes the result into `out`.
 * @param {Mat4Like} out - Destination matrix.
 * @param {Mat4Like} a - Left operand matrix.
 * @param {Mat4Like} b - Right operand matrix.
 * @returns {Mat4Like} Destination matrix `out`.
 */
export function multiply(out, a, b) {
  const a00 = a[0];
  const a01 = a[1];
  const a02 = a[2];
  const a03 = a[3];
  const a10 = a[4];
  const a11 = a[5];
  const a12 = a[6];
  const a13 = a[7];
  const a20 = a[8];
  const a21 = a[9];
  const a22 = a[10];
  const a23 = a[11];
  const a30 = a[12];
  const a31 = a[13];
  const a32 = a[14];
  const a33 = a[15];

  let b0 = b[0];
  let b1 = b[1];
  let b2 = b[2];
  let b3 = b[3];
  out[0] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
  out[1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
  out[2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
  out[3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

  b0 = b[4];
  b1 = b[5];
  b2 = b[6];
  b3 = b[7];
  out[4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
  out[5] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
  out[6] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
  out[7] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

  b0 = b[8];
  b1 = b[9];
  b2 = b[10];
  b3 = b[11];
  out[8] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
  out[9] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
  out[10] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
  out[11] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

  b0 = b[12];
  b1 = b[13];
  b2 = b[14];
  b3 = b[15];
  out[12] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
  out[13] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
  out[14] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
  out[15] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

  return out;
}

/**
 * Scales a 4x4 matrix `a` by vector `v` and stores the result in `out`.
 * @param {Mat4Like} out - Destination matrix.
 * @param {Mat4Like} a - Source matrix.
 * @param {[number, number, number]} v - Scale factors `[x, y, z]`.
 * @returns {Mat4Like} Destination matrix `out`.
 */
export function scale(out, a, v) {
  const [x, y, z] = v;
  out[0] = a[0] * x;
  out[1] = a[1] * x;
  out[2] = a[2] * x;
  out[3] = a[3] * x;
  out[4] = a[4] * y;
  out[5] = a[5] * y;
  out[6] = a[6] * y;
  out[7] = a[7] * y;
  out[8] = a[8] * z;
  out[9] = a[9] * z;
  out[10] = a[10] * z;
  out[11] = a[11] * z;
  out[12] = a[12];
  out[13] = a[13];
  out[14] = a[14];
  out[15] = a[15];
  return out;
}

/**
 * Returns a new 4x4 identity matrix as a `Float32Array`.
 * @returns {Float32Array} 16-element identity matrix.
 */
export function identity() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

/**
 * Multiplies two 4x4 matrices and returns a new plain array.
 * Unlike `multiply()`, this allocates and returns a new array instead of mutating `out`.
 * @param {Mat4Like} a - First matrix.
 * @param {Mat4Like} b - Second matrix.
 * @returns {number[]} Result of `a * b`.
 */
export function mul(a, b) {
  const out = new Array(MAT4_LENGTH);
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4 + 0];
    const b1 = b[c * 4 + 1];
    const b2 = b[c * 4 + 2];
    const b3 = b[c * 4 + 3];
    out[c * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

/**
 * Inverts a 4x4 matrix.
 * @param {Mat4Like} m - Matrix to invert.
 * @returns {number[]} Inverted matrix, or an identity matrix if singular.
 */
export function invert(m) {
  const out = new Array(MAT4_LENGTH);
  const b00 = m[0] * m[5] - m[1] * m[4];
  const b01 = m[0] * m[6] - m[2] * m[4];
  const b02 = m[0] * m[7] - m[3] * m[4];
  const b03 = m[1] * m[6] - m[2] * m[5];
  const b04 = m[1] * m[7] - m[3] * m[5];
  const b05 = m[2] * m[7] - m[3] * m[6];
  const b06 = m[8] * m[13] - m[9] * m[12];
  const b07 = m[8] * m[14] - m[10] * m[12];
  const b08 = m[8] * m[15] - m[11] * m[12];
  const b09 = m[9] * m[14] - m[10] * m[13];
  const b10 = m[9] * m[15] - m[11] * m[13];
  const b11 = m[10] * m[15] - m[11] * m[14];
  const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return identity();
  const invDet = 1 / det;
  out[0] = (m[5] * b11 - m[6] * b10 + m[7] * b09) * invDet;
  out[1] = (-m[1] * b11 + m[2] * b10 - m[3] * b09) * invDet;
  out[2] = (m[13] * b05 - m[14] * b04 + m[15] * b03) * invDet;
  out[3] = (-m[9] * b05 + m[10] * b04 - m[11] * b03) * invDet;
  out[4] = (-m[4] * b11 + m[6] * b08 - m[7] * b07) * invDet;
  out[5] = (m[0] * b11 - m[2] * b08 + m[3] * b07) * invDet;
  out[6] = (-m[12] * b05 + m[14] * b02 - m[15] * b01) * invDet;
  out[7] = (m[8] * b05 - m[10] * b02 + m[11] * b01) * invDet;
  out[8] = (m[4] * b10 - m[5] * b08 + m[7] * b06) * invDet;
  out[9] = (-m[0] * b10 + m[1] * b08 - m[3] * b06) * invDet;
  out[10] = (m[12] * b04 - m[13] * b02 + m[15] * b00) * invDet;
  out[11] = (-m[8] * b04 + m[9] * b02 - m[11] * b00) * invDet;
  out[12] = (-m[4] * b09 + m[5] * b07 - m[6] * b06) * invDet;
  out[13] = (m[0] * b09 - m[1] * b07 + m[2] * b06) * invDet;
  out[14] = (-m[12] * b03 + m[13] * b01 - m[14] * b00) * invDet;
  out[15] = (m[8] * b03 - m[9] * b01 + m[10] * b00) * invDet;
  return out;
}

/**
 * Transposes a 4x4 matrix.
 * @param {Mat4Like} out - Destination matrix.
 * @param {Mat4Like} a - Source matrix.
 * @returns {Mat4Like} Destination matrix `out`.
 */
export function transpose(out, a) {
  if (out === a) {
    const a01 = a[1];
    const a02 = a[2];
    const a03 = a[3];
    const a12 = a[6];
    const a13 = a[7];
    const a23 = a[11];
    out[1] = a[4];
    out[2] = a[8];
    out[3] = a[12];
    out[4] = a01;
    out[6] = a[9];
    out[7] = a[13];
    out[8] = a02;
    out[9] = a12;
    out[11] = a[14];
    out[12] = a03;
    out[13] = a13;
    out[14] = a23;
  } else {
    out[0] = a[0];
    out[1] = a[4];
    out[2] = a[8];
    out[3] = a[12];
    out[4] = a[1];
    out[5] = a[5];
    out[6] = a[9];
    out[7] = a[13];
    out[8] = a[2];
    out[9] = a[6];
    out[10] = a[10];
    out[11] = a[14];
    out[12] = a[3];
    out[13] = a[7];
    out[14] = a[11];
    out[15] = a[15];
  }
  return out;
}

/**
 * Rotates a 4x4 matrix `a` around the X axis by `rad` radians and stores the result in `out`.
 * @param {Mat4Like} out - Destination matrix.
 * @param {Mat4Like} a - Source matrix.
 * @param {number} rad - Rotation angle in radians.
 * @returns {Mat4Like} Destination matrix `out`.
 */
export function rotateX(out, a, rad) {
  const s = Math.sin(rad);
  const c = Math.cos(rad);
  const a10 = a[4];
  const a11 = a[5];
  const a12 = a[6];
  const a13 = a[7];
  const a20 = a[8];
  const a21 = a[9];
  const a22 = a[10];
  const a23 = a[11];

  if (a !== out) {
    out[0] = a[0];
    out[1] = a[1];
    out[2] = a[2];
    out[3] = a[3];
    out[12] = a[12];
    out[13] = a[13];
    out[14] = a[14];
    out[15] = a[15];
  }

  out[4] = a10 * c + a20 * s;
  out[5] = a11 * c + a21 * s;
  out[6] = a12 * c + a22 * s;
  out[7] = a13 * c + a23 * s;
  out[8] = a20 * c - a10 * s;
  out[9] = a21 * c - a11 * s;
  out[10] = a22 * c - a12 * s;
  out[11] = a23 * c - a13 * s;
  return out;
}

/**
 * Rotates a 4x4 matrix `a` around the Y axis by `rad` radians and stores the result in `out`.
 * @param {Mat4Like} out - Destination matrix.
 * @param {Mat4Like} a - Source matrix.
 * @param {number} rad - Rotation angle in radians.
 * @returns {Mat4Like} Destination matrix `out`.
 */
export function rotateY(out, a, rad) {
  const s = Math.sin(rad);
  const c = Math.cos(rad);
  const a00 = a[0];
  const a01 = a[1];
  const a02 = a[2];
  const a03 = a[3];
  const a20 = a[8];
  const a21 = a[9];
  const a22 = a[10];
  const a23 = a[11];

  if (a !== out) {
    out[4] = a[4];
    out[5] = a[5];
    out[6] = a[6];
    out[7] = a[7];
    out[12] = a[12];
    out[13] = a[13];
    out[14] = a[14];
    out[15] = a[15];
  }

  out[0] = a00 * c - a20 * s;
  out[1] = a01 * c - a21 * s;
  out[2] = a02 * c - a22 * s;
  out[3] = a03 * c - a23 * s;
  out[8] = a00 * s + a20 * c;
  out[9] = a01 * s + a21 * c;
  out[10] = a02 * s + a22 * c;
  out[11] = a03 * s + a23 * c;
  return out;
}

/**
 * Rotates a 4x4 matrix `a` around the Z axis by `rad` radians and stores the result in `out`.
 * @param {Mat4Like} out - Destination matrix.
 * @param {Mat4Like} a - Source matrix.
 * @param {number} rad - Rotation angle in radians.
 * @returns {Mat4Like} Destination matrix `out`.
 */
export function rotateZ(out, a, rad) {
  const s = Math.sin(rad);
  const c = Math.cos(rad);
  const a00 = a[0];
  const a01 = a[1];
  const a02 = a[2];
  const a03 = a[3];
  const a10 = a[4];
  const a11 = a[5];
  const a12 = a[6];
  const a13 = a[7];

  if (a !== out) {
    out[8] = a[8];
    out[9] = a[9];
    out[10] = a[10];
    out[11] = a[11];
    out[12] = a[12];
    out[13] = a[13];
    out[14] = a[14];
    out[15] = a[15];
  }

  out[0] = a00 * c + a10 * s;
  out[1] = a01 * c + a11 * s;
  out[2] = a02 * c + a12 * s;
  out[3] = a03 * c + a13 * s;
  out[4] = a10 * c - a00 * s;
  out[5] = a11 * c - a01 * s;
  out[6] = a12 * c - a02 * s;
  out[7] = a13 * c - a03 * s;
  return out;
}

/**
 * Creates a right-handed orthographic projection matrix (column-major).
 * @param {number} left - Left clipping plane.
 * @param {number} right - Right clipping plane.
 * @param {number} bottom - Bottom clipping plane.
 * @param {number} top - Top clipping plane.
 * @param {number} near - Near clipping plane.
 * @param {number} far - Far clipping plane.
 * @param {Mat4Like} [out] - Optional destination matrix.
 * @returns {Mat4Like} Orthographic projection matrix.
 */
export function orthographic(left, right, bottom, top, near, far, out) {
  const dest = out || new Float32Array(MAT4_LENGTH);
  const lr = 1 / (left - right);
  const bt = 1 / (bottom - top);
  const nf = 1 / (near - far);
  dest[0] = -2 * lr;
  dest[1] = 0;
  dest[2] = 0;
  dest[3] = 0;
  dest[4] = 0;
  dest[5] = -2 * bt;
  dest[6] = 0;
  dest[7] = 0;
  dest[8] = 0;
  dest[9] = 0;
  dest[10] = 2 * nf;
  dest[11] = 0;
  dest[12] = (left + right) * lr;
  dest[13] = (top + bottom) * bt;
  dest[14] = (far + near) * nf;
  dest[15] = 1;
  return dest;
}

export const ortho = orthographic;
