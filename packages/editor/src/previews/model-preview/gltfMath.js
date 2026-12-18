/*
 * ---------------------------------------------------------------
 *       PixoSpritz – Editor – GLTF 4x4 Matrix & Quaternion Math
 * ---------------------------------------------------------------
 * Column-major 4x4 matrix and quaternion utilities following the
 * GLTF 2.0 / WebGL convention.
 */

/**
 * Executes quat from euler deg.
 * @param {Array} [deg] - Deg.
 * @returns {number[]}
 */
export function quatFromEulerDeg(deg = [0, 0, 0]) {
  const rx = ((Number(deg[0]) || 0) * Math.PI) / 360;
  const ry = ((Number(deg[1]) || 0) * Math.PI) / 360;
  const rz = ((Number(deg[2]) || 0) * Math.PI) / 360;
  const sx = Math.sin(rx),
    cx = Math.cos(rx);
  const sy = Math.sin(ry),
    cy = Math.cos(ry);
  const sz = Math.sin(rz),
    cz = Math.cos(rz);
  return [
    sx * cy * cz - cx * sy * sz,
    cx * sy * cz + sx * cy * sz,
    cx * cy * sz - sx * sy * cz,
    cx * cy * cz + sx * sy * sz,
  ];
}

/**
 * Executes mat4 identity.
 * @param {Float32Array} [out] - Out.
 * @returns {*}
 */
export function mat4Identity(out = new Float32Array(16)) {
  out.fill(0);
  out[0] = 1;
  out[5] = 1;
  out[10] = 1;
  out[15] = 1;
  return out;
}

/**
 * Executes mat4 multiply.
 * @param {number} a - A.
 * @param {number} b - B.
 * @param {Float32Array} [out] - Out.
 * @returns {*}
 */
export function mat4Multiply(a, b, out = new Float32Array(16)) {
  const a00 = a[0],
    a01 = a[1],
    a02 = a[2],
    a03 = a[3];
  const a10 = a[4],
    a11 = a[5],
    a12 = a[6],
    a13 = a[7];
  const a20 = a[8],
    a21 = a[9],
    a22 = a[10],
    a23 = a[11];
  const a30 = a[12],
    a31 = a[13],
    a32 = a[14],
    a33 = a[15];

  for (let col = 0; col < 4; col++) {
    const o = col * 4;
    const b0 = b[o],
      b1 = b[o + 1],
      b2 = b[o + 2],
      b3 = b[o + 3];
    out[o] = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
    out[o + 1] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
    out[o + 2] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
    out[o + 3] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;
  }
  return out;
}

/**
 * Executes mat4 from trs.
 * @param {number} t - T.
 * @param {*} q - Q.
 * @param {number} s - S.
 * @param {Float32Array} [out] - Out.
 * @returns {*}
 */
export function mat4FromTRS(t, q, s, out = new Float32Array(16)) {
  const x = q[0],
    y = q[1],
    z = q[2],
    w = q[3];
  const x2 = x + x,
    y2 = y + y,
    z2 = z + z;
  const xx = x * x2,
    xy = x * y2,
    xz = x * z2;
  const yy = y * y2,
    yz = y * z2,
    zz = z * z2;
  const wx = w * x2,
    wy = w * y2,
    wz = w * z2;
  const sx = s[0],
    sy = s[1],
    sz = s[2];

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
 * Executes mat4 perspective.
 * @param {number} fovRad - Fov rad.
 * @param {number} aspect - Aspect.
 * @param {number} near - Near.
 * @param {number} far - Far.
 * @returns {Float32Array}
 */
export function mat4Perspective(fovRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovRad / 2);
  const nf = 1 / (near - far);
  const out = new Float32Array(16);
  out[0] = f / Math.max(0.001, aspect);
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

/**
 * Executes mat4 look at.
 * @param {*} eye - Eye.
 * @param {*} target - Target.
 * @param {*} up - Up.
 * @returns {Float32Array}
 */
export function mat4LookAt(eye, target, up) {
  let zx = eye[0] - target[0],
    zy = eye[1] - target[1],
    zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len;
  zy /= len;
  zz /= len;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len;
  xy /= len;
  xz /= len;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  const out = new Float32Array(16);
  out[0] = xx;
  out[1] = yx;
  out[2] = zx;
  out[3] = 0;
  out[4] = xy;
  out[5] = yy;
  out[6] = zy;
  out[7] = 0;
  out[8] = xz;
  out[9] = yz;
  out[10] = zz;
  out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

/**
 * Executes quat slerp.
 * @param {number} a - A.
 * @param {number} b - B.
 * @param {number} t - T.
 * @returns {number[]}
 */
export function quatSlerp(a, b, t) {
  let ax = a[0],
    ay = a[1],
    az = a[2],
    aw = a[3];
  let bx = b[0],
    by = b[1],
    bz = b[2],
    bw = b[3];

  let cosom = ax * bx + ay * by + az * bz + aw * bw;
  if (cosom < 0) {
    cosom = -cosom;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }

  let scale0, scale1;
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
