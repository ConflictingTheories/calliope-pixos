/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

// Vector exports
export {
  V3,
  Coord,
  Vector,
  Vector4,
  vec3,
  set,
  negate,
  lerp,
  lerpScalar,
  normalize3,
  clamp,
  degToRad,
  radToDeg,
  lineRectCollide,
  rectRectCollide,
  pushQuad,
} from './vector.js';

// Matrix4 exports
export {
  from,
  create,
  create3,
  perspective,
  frustum,
  translate,
  rotate,
  subtractVectors,
  normalize,
  normalFromMat4,
  set as setMatrix,
  isPowerOf2,
  lookAt,
  multiply,
  scale,
  identity,
  mul,
  invert,
  transpose,
  rotateX,
  rotateY,
  rotateZ,
  orthographic,
  ortho,
} from './matrix4.js';

// Quaternion & TRS exports
export { quatFromEulerDeg, mat4FromTRS, quatSlerp } from './quaternion.js';

// Canonical vector contract
export { VECTOR_CONTRACT } from './contract.js';

// Deterministic PRNG exports
export { mulberry32 } from './rng.js';
