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
export const Direction = {
  None: 0, //0000
  Right: 1, //0001
  Up: 2, //0010
  Left: 4, //0100
  Down: 8, //1000
  All: 15, //1111

  /**
   * Normalizes numeric bitmasks or cardinal/relative string names into a canonical Direction bitmask.
   * @param {number|string} dir
   * @returns {number}
   */
  normalize(dir) {
    if (typeof dir === 'number' && Number.isFinite(dir)) return dir;
    if (typeof dir !== 'string') return Direction.Down;
    const key = dir.trim().toLowerCase();
    switch (key) {
      case 'e':
      case 'east':
      case 'right':
      case 'se':
        return Direction.Right;
      case 'w':
      case 'west':
      case 'left':
      case 'nw':
        return Direction.Left;
      case 'n':
      case 'north':
      case 'up':
      case 'ne':
        return Direction.Up;
      case 's':
      case 'south':
      case 'down':
      case 'sw':
        return Direction.Down;
      default:
        return Direction.Down;
    }
  },

  fromOffset(dp) {
    if (dp[0] > 0) return Direction.Right;
    if (dp[0] < 0) return Direction.Left;
    if (dp[1] > 0) return Direction.Down;
    if (dp[1] < 0) return Direction.Up;
    return 0;
  },

  toOffset(dir) {
    switch (dir) {
      case Direction.Right:
        return [1, 0];
      case Direction.Up:
        return [0, -1];
      case Direction.Left:
        return [-1, 0];
      case Direction.Down:
        return [0, 1];
    }
    return [0, 0];
  },

  reverse(dir) {
    switch (dir) {
      case Direction.Right:
        return Direction.Left;
      case Direction.Up:
        return Direction.Down;
      case Direction.Left:
        return Direction.Right;
      case Direction.Down:
        return Direction.Up;
    }
    return Direction.None;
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
    return Direction.None;
  },

  // determine which camera facing applies (seems to be working)
  adjustCameraDirection(vec) {
    switch (vec.z % 8) {
      case 0:
        return 'N';
      case 1:
      case -7:
        return 'NW';
      case 2:
      case -6:
        return 'W';
      case 3:
      case -5:
        return 'SW';
      case 4:
      case -4:
        return 'S';
      case 5:
      case -3:
        return 'SE';
      case 6:
      case -2:
        return 'E';
      case 7:
      case -1:
        return 'NE';
    }
  },

  // Get camera-relative movement direction
  // Maps input directions (forward/backward/left/right) to world directions based on camera facing
  // Forward always moves "into" the screen (away from camera), backward comes toward camera
  // Left/right are perpendicular to the camera view
  getCameraRelativeDirection(inputDir, cameraDir) {
    const mappings = {
      // Camera North: forward moves north (up in world), etc.
      N: {
        forward: Direction.Up,
        backward: Direction.Down,
        left: Direction.Left,
        right: Direction.Right,
      },
      // Camera NE: forward moves up-right, left/right stay orthogonal
      NE: {
        forward: Direction.Up,
        backward: Direction.Down,
        left: Direction.Left,
        right: Direction.Right,
      },
      // Camera East: forward moves right, left moves up
      E: {
        forward: Direction.Right,
        backward: Direction.Left,
        left: Direction.Up,
        right: Direction.Down,
      },
      // Camera SE: forward moves right-down diagonally
      SE: {
        forward: Direction.Right,
        backward: Direction.Left,
        left: Direction.Up,
        right: Direction.Down,
      },
      // Camera South: inverted from North
      S: {
        forward: Direction.Down,
        backward: Direction.Up,
        left: Direction.Right,
        right: Direction.Left,
      },
      // Camera SW: forward moves left-down diagonally
      SW: {
        forward: Direction.Down,
        backward: Direction.Up,
        left: Direction.Right,
        right: Direction.Left,
      },
      // Camera West: forward moves left, right moves up
      W: {
        forward: Direction.Left,
        backward: Direction.Right,
        left: Direction.Down,
        right: Direction.Up,
      },
      // Camera NW: forward moves up-left diagonally
      NW: {
        forward: Direction.Left,
        backward: Direction.Right,
        left: Direction.Down,
        right: Direction.Up,
      },
    };

    const mapping = mappings[cameraDir] || mappings['N'];
    return mapping[inputDir] || Direction.None;
  },

  // Resolve facing sprite sheet key (handles both Direction bitmasks & string names)
  spriteSequence(dir, camera = 'N') {
    const norm = Direction.normalize(dir);
    switch (camera) {
      case 'N':
        switch (norm) {
          case Direction.Up:
            return 'N';
          case Direction.Right:
            return 'E';
          case Direction.Down:
            return 'S';
          case Direction.Left:
            return 'W';
        }
        break;
      case 'E':
        switch (norm) {
          case Direction.Up:
            return 'W';
          case Direction.Right:
            return 'N';
          case Direction.Down:
            return 'E';
          case Direction.Left:
            return 'S';
        }
        break;
      case 'S':
        switch (norm) {
          case Direction.Up:
            return 'S';
          case Direction.Right:
            return 'W';
          case Direction.Down:
            return 'N';
          case Direction.Left:
            return 'E';
        }
        break;
      case 'W':
        switch (norm) {
          case Direction.Up:
            return 'E';
          case Direction.Right:
            return 'S';
          case Direction.Down:
            return 'W';
          case Direction.Left:
            return 'N';
        }
        break;
      case 'NE':
        switch (norm) {
          case Direction.Up:
            return 'NW';
          case Direction.Right:
            return 'SE';
          case Direction.Down:
            return 'NE';
          case Direction.Left:
            return 'SW';
        }
        break;
      case 'SE':
        switch (norm) {
          case Direction.Up:
            return 'SW';
          case Direction.Right:
            return 'NW';
          case Direction.Down:
            return 'SE';
          case Direction.Left:
            return 'NE';
        }
        break;
      case 'SW':
        switch (norm) {
          case Direction.Up:
            return 'NE';
          case Direction.Right:
            return 'SW';
          case Direction.Down:
            return 'NW';
          case Direction.Left:
            return 'SE';
        }
        break;
      case 'NW':
        switch (norm) {
          case Direction.Up:
            return 'SE';
          case Direction.Right:
            return 'NE';
          case Direction.Down:
            return 'SW';
          case Direction.Left:
            return 'NW';
        }
        break;
    }

    return 'S';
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
