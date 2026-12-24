/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Quaternion and TRS (Translation-Rotation-Scale) matrix utilities following
 * the column-major GLTF 2.0 / WebGL convention.
 */

/**
 * Converts Euler angles in degrees `[rx, ry, rz]` into a quaternion `[x, y, z, w]`.
 * @param {number[]} [deg=[0, 0, 0]] - Euler angles in degrees.
 * @returns {[number, number, number, number]}
 */
export function quatFromEulerDeg(deg = [0, 0, 0]) {
  const rx = ((Number(deg[0]) || 0) * Math.PI) / 360;
  const ry = ((Number(deg[1]) || 0) * Math.PI) / 360;
  const rz = ((Number(deg[2]) || 0) * Math.PI) / 360;
  const sx = Math.sin(rx);
  const cx = Math.cos(rx);
  const sy = Math.sin(ry);
  const cy = Math.cos(ry);
  const sz = Math.sin(rz);
  const cz = Math.cos(rz);
  return [
    sx * cy * cz - cx * sy * sz,
    cx * sy * cz + sx * cy * sz,
    cx * cy * sz - sx * sy * cz,
    cx * cy * cz + sx * sy * sz,
  ];
}

/**
 * Builds a column-major 4x4 matrix from translation `t`, quaternion `q`, and scale `s`.
 * @param {ArrayLike<number>} t - Translation `[x, y, z]`.
 * @param {ArrayLike<number>} q - Unit quaternion `[x, y, z, w]`.
 * @param {ArrayLike<number>} s - Scale `[sx, sy, sz]`.
 * @param {Float32Array} [out] - Destination 16-element matrix.
 * @returns {Float32Array}
 */
export function mat4FromTRS(t, q, s, out = new Float32Array(16)) {
  const x = q[0];
  const y = q[1];
  const z = q[2];
  const w = q[3];
  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const xx = x * x2;
  const xy = x * y2;
  const xz = x * z2;
  const yy = y * y2;
  const yz = y * z2;
  const zz = z * z2;
  const wx = w * x2;
  const wy = w * y2;
  const wz = w * z2;
  const sx = s[0];
  const sy = s[1];
  const sz = s[2];

  out[0] = (1 - (yy + zz)) * sx;
  out[1] = (xy + wz) * sx;
  out[2] = (xz - wy) * sx;
  out[3] = 0;

  out[4] = (xy - wz) * sy;
  out[5] = (1 - (xx + zz)) * sy;
  out[6] = (yz + wx) * sy;
  out[7] = 0;

  out[8] = (xz + wy) * sz;
  out[9] = (yz - wx) * sz;
  out[10] = (1 - (xx + yy)) * sz;
  out[11] = 0;

  out[12] = t[0];
  out[13] = t[1];
  out[14] = t[2];
  out[15] = 1;
  return out;
}

/**
 * Spherical linear interpolation (SLERP) between two unit quaternions.
 * @param {ArrayLike<number>} a - Start quaternion `[x, y, z, w]`.
 * @param {ArrayLike<number>} b - End quaternion `[x, y, z, w]`.
 * @param {number} t - Interpolation factor in `[0, 1]`.
 * @returns {[number, number, number, number]}
 */
export function quatSlerp(a, b, t) {
  const ax = a[0];
  const ay = a[1];
  const az = a[2];
  const aw = a[3];
  let bx = b[0];
  let by = b[1];
  let bz = b[2];
  let bw = b[3];

  let cosom = ax * bx + ay * by + az * bz + aw * bw;
  if (cosom < 0) {
    cosom = -cosom;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }

  let scale0;
  let scale1;
  if (1.0 - cosom > 1e-6) {
    const omega = Math.acos(Math.min(1, Math.max(-1, cosom)));
    const sinom = Math.sin(omega);
    scale0 = Math.sin((1.0 - t) * omega) / sinom;
    scale1 = Math.sin(t * omega) / sinom;
  } else {
    scale0 = 1.0 - t;
    scale1 = t;
  }

  const rx = scale0 * ax + scale1 * bx;
  const ry = scale0 * ay + scale1 * by;
  const rz = scale0 * az + scale1 * bz;
  const rw = scale0 * aw + scale1 * bw;
  const len = Math.hypot(rx, ry, rz, rw) || 1;
  return [rx / len, ry / len, rz / len, rw / len];
}
