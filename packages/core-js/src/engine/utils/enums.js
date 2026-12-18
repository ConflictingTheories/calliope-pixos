/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine   	       **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */
import { Vector } from '@Engine/utils/math/vector.js';

// Mouse event enumeration
export const Mouse = {
  DOWN: 1,
  UP: 2,
  MOVE: 3,
};

/**
 * Degrees to Radians.
 * @param {number} degrees - Degrees.
 * @returns {number}
 */
function degToRad(degrees) {
  return (degrees * Math.PI) / 180;
}

// Directions enumeration & methods
const OCTANTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export const Direction = {
  None: 0, //0000
  Right: 1, //0001
  Up: 2, //0010
  Left: 4, //0100
  Down: 8, //1000
  UpRight: 3, //0011 (NE)
  UpLeft: 6, //0110 (NW)
  DownRight: 9, //1001 (SE)
  DownLeft: 12, //1100 (SW)
  All: 15, //1111

  /**
   * Normalizes numeric bitmasks or cardinal/intercardinal string names into a canonical Direction bitmask.
   * Preserves all 8 directions (N, NE, E, SE, S, SW, W, NW).
   * @param {number|string} dir
   * @returns {number}
   */
  normalize(dir) {
    if (typeof dir === 'number' && Number.isFinite(dir)) return dir;
    if (typeof dir !== 'string') return Direction.Down;
    const key = dir.trim().toLowerCase();
    switch (key) {
      case 'n':
      case 'north':
      case 'up':
        return Direction.Up;
      case 'ne':
      case 'northeast':
      case 'upright':
        return Direction.Up | Direction.Right;
      case 'e':
      case 'east':
      case 'right':
        return Direction.Right;
      case 'se':
      case 'southeast':
      case 'downright':
        return Direction.Down | Direction.Right;
      case 's':
      case 'south':
      case 'down':
        return Direction.Down;
      case 'sw':
      case 'southwest':
      case 'downleft':
        return Direction.Down | Direction.Left;
      case 'w':
      case 'west':
      case 'left':
        return Direction.Left;
      case 'nw':
      case 'northwest':
      case 'upleft':
        return Direction.Up | Direction.Left;
      default:
        return Direction.Down;
    }
  },

  /**
   * Converts a Direction bitmask into its 8-way compass label ('N'..'NW').
   * @param {number|string} dir
   * @returns {string}
   */
  toCompass(dir) {
    const norm = Direction.normalize(dir);
    switch (norm) {
      case Direction.Up:
        return 'N';
      case Direction.Up | Direction.Right:
        return 'NE';
      case Direction.Right:
        return 'E';
      case Direction.Down | Direction.Right:
        return 'SE';
      case Direction.Down:
        return 'S';
      case Direction.Down | Direction.Left:
        return 'SW';
      case Direction.Left:
        return 'W';
      case Direction.Up | Direction.Left:
        return 'NW';
      default:
        return 'S';
    }
  },

  fromOffset(dp) {
    let dir = 0;
    if (dp[0] > 0) dir |= Direction.Right;
    else if (dp[0] < 0) dir |= Direction.Left;
    if (dp[1] > 0) dir |= Direction.Down;
    else if (dp[1] < 0) dir |= Direction.Up;
    return dir;
  },

  toOffset(dir) {
    const norm = Direction.normalize(dir);
    let dx = 0;
    let dy = 0;
    if (norm & Direction.Right) dx += 1;
    if (norm & Direction.Left) dx -= 1;
    if (norm & Direction.Down) dy += 1;
    if (norm & Direction.Up) dy -= 1;
    return [dx, dy];
  },

  reverse(dir) {
    const norm = Direction.normalize(dir);
    let rev = Direction.None;
    if (norm & Direction.Right) rev |= Direction.Left;
    if (norm & Direction.Left) rev |= Direction.Right;
    if (norm & Direction.Up) rev |= Direction.Down;
    if (norm & Direction.Down) rev |= Direction.Up;
    return rev;
  },

  rotate(dir, ccw = false) {
    switch (dir) {
      case Direction.Right:
        return ccw ? Direction.Up : Direction.Down;
      case Direction.Up:
        return ccw ? Direction.Left : Direction.Right;
      case Direction.Left:
        return ccw ? Direction.Down : Direction.Up;
      case Direction.Down:
        return ccw ? Direction.Right : Direction.Left;
    }
    const idx = OCTANTS.indexOf(Direction.toCompass(dir));
    if (idx < 0) return Direction.None;
    const nextIdx = (idx + (ccw ? -2 : 2) + 8) % 8;
    return Direction.normalize(OCTANTS[nextIdx]);
  },

  // Determine which camera facing octant applies from cameraVector.z
  adjustCameraDirection(vec) {
    const idx = ((Math.round(vec.z) % 8) + 8) % 8;
    const dirs = ['N', 'NW', 'W', 'SW', 'S', 'SE', 'E', 'NE'];
    return dirs[idx];
  },

  /**
   * Quantizes a camera yaw angle (or cameraDir compass string) to the nearest
   * 8-way (45°) or 4-way (90°) tile-aligned basis angle in degrees.
   * @param {number|null} [cameraYawDeg=null]
   * @param {string} [cameraDir='N']
   * @param {boolean} [diagonals=true]
   * @returns {number}
   */
  quantizeCameraYaw(cameraYawDeg = null, cameraDir = 'N', diagonals = true) {
    const CAM_DIR_TO_YAW = { N: 0, NW: 45, W: 90, SW: 135, S: 180, SE: 225, E: 270, NE: 315 };
    const rawYaw =
      typeof cameraYawDeg === 'number' && Number.isFinite(cameraYawDeg)
        ? cameraYawDeg
        : (CAM_DIR_TO_YAW[cameraDir] ?? 0);
    const stepDeg = diagonals ? 45 : 90;
    return Math.round(rawYaw / stepDeg) * stepDeg;
  },

  /**
   * Maps a 2D screen/input vector `(ix, iy)` (+X = Right, +Y = Down) into a world-space
   * movement vector `(wx, wy)` according to `basis`:
   * - `'tile'` (default): Uses the camera's nearest 8-way (45°) or 4-way (90°) locked angle
   *   as the basis so controls rotate intuitively with the camera while strictly locking
   *   movement to the 8 tile directions `[-1|0|1, -1|0|1]`.
   * - `'camera'`: Rotates `(ix, iy)` continuously by the exact camera yaw.
   * @param {number} ix
   * @param {number} iy
   * @param {'tile'|'camera'} [basis='tile']
   * @param {string} [cameraDir='N']
   * @param {number|null} [cameraYawDeg=null]
   * @param {boolean} [diagonals=true]
   * @returns {[number, number]}
   */
  resolveMovementVector(
    ix,
    iy,
    basis = 'tile',
    cameraDir = 'N',
    cameraYawDeg = null,
    diagonals = true
  ) {
    let x = Number(ix) || 0;
    let y = Number(iy) || 0;
    if (!x && !y) return [0, 0];

    if (!diagonals && x !== 0 && y !== 0) {
      if (Math.abs(x) >= Math.abs(y)) y = 0;
      else x = 0;
    }

    const CAM_DIR_TO_YAW = { N: 0, NW: 45, W: 90, SW: 135, S: 180, SE: 225, E: 270, NE: 315 };
    const rawYaw =
      typeof cameraYawDeg === 'number' && Number.isFinite(cameraYawDeg)
        ? cameraYawDeg
        : (CAM_DIR_TO_YAW[cameraDir] ?? 0);

    if (basis === 'camera') {
      const rad = (rawYaw * Math.PI) / 180;
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      return [x * c + y * s, -x * s + y * c];
    }

    // Tile-aligned 8-direction lock basis: snap camera yaw to nearest 45° (or 90° for 4-way),
    // rotate normalized input into world space, then snap to an exact tile direction offset.
    const snappedYaw = Direction.quantizeCameraYaw(rawYaw, cameraDir, diagonals);
    const rad = (snappedYaw * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const len = Math.hypot(x, y);
    const nx = x / len;
    const ny = y / len;
    const rx = nx * c + ny * s;
    const ry = -nx * s + ny * c;

    if (!diagonals) {
      return Math.abs(rx) >= Math.abs(ry) ? [Math.sign(rx) || 0, 0] : [0, Math.sign(ry) || 0];
    }
    // sin(pi / 8) = 0.382683... divides 360° into 8 exact 45° octants
    const OCTANT_THRESHOLD = 0.3827;
    const tileX = Math.abs(rx) > OCTANT_THRESHOLD ? Math.sign(rx) : 0;
    const tileY = Math.abs(ry) > OCTANT_THRESHOLD ? Math.sign(ry) : 0;
    if (!tileX && !tileY) return [0, 0];
    return [tileX, tileY];
  },

  // Get camera-relative movement direction (supports all 8 octants cleanly).
  getCameraRelativeDirection(inputDir, cameraDir = 'N') {
    const baseMap = {
      forward: 'N',
      backward: 'S',
      left: 'W',
      right: 'E',
      forward_right: 'NE',
      forward_left: 'NW',
      backward_right: 'SE',
      backward_left: 'SW',
    };
    const base = baseMap[inputDir];
    if (!base) return Direction.None;
    const baseIdx = OCTANTS.indexOf(base);
    const camIdx = Math.max(0, OCTANTS.indexOf(cameraDir));
    const rotated = OCTANTS[(baseIdx + camIdx) % 8];
    return Direction.normalize(rotated);
  },

  // Resolve facing sprite sheet key (handles all 8 directions & camera octant rotation)
  spriteSequence(dir, camera = 'N') {
    const compass = Direction.toCompass(dir);
    const dirIdx = OCTANTS.indexOf(compass);
    const camIdx = OCTANTS.indexOf(camera);
    if (dirIdx < 0 || camIdx < 0) return compass || 'S';
    return OCTANTS[(dirIdx - camIdx + 8) % 8];
  },

  // Adjust draw offset based on camera facing direction
  drawOffset(vec, camera = 'N') {
    switch (camera) {
      case 'NE':
        return vec.cross(new Vector(Math.sin(degToRad(315)), 2 * Math.cos(degToRad(315)), 0));
      case 'NW':
        return vec.cross(new Vector(-2 * Math.sin(degToRad(315)), -Math.cos(degToRad(315)), 0));
      case 'SE':
        return vec.cross(new Vector(Math.sin(degToRad(225)), Math.cos(degToRad(225)), 0));
      case 'SW':
        return vec.cross(new Vector(Math.sin(degToRad(135)), Math.cos(degToRad(135)), 0));
      case 'E':
        return vec.cross(new Vector(Math.sin(degToRad(270)), Math.cos(degToRad(270)), 0));
      case 'W':
        return vec.cross(new Vector(Math.sin(degToRad(90)), Math.cos(degToRad(90)), 0));
      case 'S':
        return vec.cross(new Vector(Math.sin(degToRad(180)), Math.cos(degToRad(180)), 0));
      case 'N':
        return vec.cross(new Vector(Math.sin(degToRad(0)), Math.cos(degToRad(0)), 0));
      default:
        return vec;
    }
  },

  // Map canonical Direction bitmask or cardinal string to [rx, ry, rz] Euler degrees
  objectSequence(dir) {
    const norm = Direction.normalize(dir);
    switch (norm) {
      case Direction.Right:
        return [0, 90, 0];
      case Direction.Up:
        return [0, 0, 0];
      case Direction.Left:
        return [0, -90, 0];
      case Direction.Down:
        return [0, 180, 0];
    }
    return [0, 0, 0];
  },
};

/**
 * Checks whether object.
 * @param {Object} item - Item.
 * @returns {boolean}
 */
export const isObject = item => {
  return item && typeof item === 'object' && !Array.isArray(item);
};

/**
 * Merges deep.
 * @param {*} target - Target.
 * @param {...*} sources - Sources.
 * @returns {*}
 */
export const mergeDeep = (target, ...sources) => {
  if (!sources.length) return target;
  const source = sources.shift();
  if (isObject(target) && isObject(source)) {
    for (const key in source) {
      if (isObject(source[key])) {
        if (!target[key])
          Object.assign(target, {
            [key]: {},
          });
        mergeDeep(target[key], source[key]);
      } else {
        Object.assign(target, {
          [key]:
            source[key] && Array.isArray(source[key])
              ? [].concat(target[key] ?? [], source[key])
              : source[key],
        });
      }
    }
  }

  return mergeDeep(target, ...sources);
};
