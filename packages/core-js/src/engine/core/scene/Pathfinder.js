/*                                                 *\
** ----------------------------------------------- **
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

import BinaryHeap from './BinaryHeap.js';

/**
 * Pathfinder - A* pathfinding implementation with path smoothing.
 * Provides efficient pathfinding with configurable heuristics and diagonal movement.
 */
export default class Pathfinder {
  /**
   * Creates an instance of Pathfinder.
   * @param {import('./zone.js').default} zone - The zone to pathfind in.
   */
  constructor(zone) {
    /** @type {import('./zone.js').default} */
    this.zone = zone;
    /** @type {number} */
    this.maxIterations = 10000;
  }

  /**
   * Finds a path from start to end using A* algorithm.
   * @param {number} startX - Start X coordinate.
   * @param {number} startY - Start Y coordinate.
   * @param {number} endX - End X coordinate.
   * @param {number} endY - End Y coordinate.
   * @param {Object} options - Pathfinding options.
   * @param {boolean} options.allowDiagonal - Allow diagonal movement (default: true).
   * @param {boolean} options.smoothPath - Apply path smoothing (default: true).
   * @param {number} options.maxIterations - Maximum iterations before giving up.
   * @returns {Array<Array<number>>|null} Path as array of [x, y, z] coordinates, or null if no path found.
   */
  findPath(startX, startY, endX, endY, options = {}) {
    const {
      allowDiagonal = true,
      smoothPath = true,
      maxIterations = this.maxIterations,
      jumpUnits = Infinity,
      dropUnits = Infinity,
      flying = false,
      blockedSet = null,
    } = options;

    // Convert world coordinates to grid coordinates
    const startGrid = this.worldToGrid(startX, startY);
    const endGrid = this.worldToGrid(endX, endY);

    if (!startGrid || !endGrid) {
      return null;
    }

    // If start and end are the same, return single point path
    if (startGrid[0] === endGrid[0] && startGrid[1] === endGrid[1]) {
      const z = this.zone.getHeight(startX, startY);
      return [[startX, startY, z]];
    }

    // A* algorithm
    const openSet = new BinaryHeap((a, b) => a.f - b.f);
    const closedSet = new Set();
    const cameFrom = new Map();
    const gScore = new Map();
    const fScore = new Map();

    const startKey = `${startGrid[0]},${startGrid[1]}`;
    const endKey = `${endGrid[0]},${endGrid[1]}`;

    gScore.set(startKey, 0);
    fScore.set(startKey, this.heuristic(startGrid, endGrid, allowDiagonal));

    openSet.push({
      x: startGrid[0],
      y: startGrid[1],
      f: fScore.get(startKey),
    });

    let iterations = 0;

    while (!openSet.isEmpty() && iterations < maxIterations) {
      iterations++;

      const current = openSet.pop();
      const currentKey = `${current.x},${current.y}`;

      if (currentKey === endKey) {
        // Reconstruct path
        const path = this.reconstructPath(cameFrom, currentKey, startKey);
        if (smoothPath) {
          return this.smoothPath(path, allowDiagonal);
        }
        return path;
      }

      closedSet.add(currentKey);

      const neighbors = this.getNeighbors(current.x, current.y, allowDiagonal);
      for (const neighbor of neighbors) {
        const neighborKey = `${neighbor[0]},${neighbor[1]}`;

        if (closedSet.has(neighborKey)) continue;

        if (!this.isWalkable(neighbor[0], neighbor[1])) continue;
        if (!flying && blockedSet && blockedSet.has(neighborKey) && neighborKey !== endKey)
          continue;
        if (
          !flying &&
          !this.canTraverseZ(current.x, current.y, neighbor[0], neighbor[1], jumpUnits, dropUnits)
        ) {
          continue;
        }

        const tentativeG =
          (gScore.get(currentKey) || Infinity) + this.getCost(current, neighbor, allowDiagonal);

        if (!gScore.has(neighborKey) || tentativeG < gScore.get(neighborKey)) {
          cameFrom.set(neighborKey, currentKey);
          gScore.set(neighborKey, tentativeG);
          const f = tentativeG + this.heuristic(neighbor, endGrid, allowDiagonal);
          fScore.set(neighborKey, f);

          // Check if neighbor is already in open set
          const existing = openSet.heap.find(n => `${n.x},${n.y}` === neighborKey);
          if (existing) {
            existing.f = f;
            // Re-heapify (simplified - would need proper update in production)
            openSet.remove(existing);
            openSet.push({ x: neighbor[0], y: neighbor[1], f });
          } else {
            openSet.push({ x: neighbor[0], y: neighbor[1], f });
          }
        }
      }
    }

    // No path found
    return null;
  }

  /**
   * Calculates heuristic cost (estimated distance to goal).
   * Uses octile distance for 8-directional movement.
   * @param {Array<number>} a - Start point [x, y].
   * @param {Array<number>} b - End point [x, y].
   * @param {boolean} allowDiagonal - Whether diagonal movement is allowed.
   * @returns {number} Heuristic cost.
   */
  heuristic(a, b, allowDiagonal) {
    const dx = Math.abs(a[0] - b[0]);
    const dy = Math.abs(a[1] - b[1]);

    if (allowDiagonal) {
      // Octile distance for 8-directional movement
      return Math.max(dx, dy) + 0.414 * Math.min(dx, dy);
    } else {
      // Manhattan distance for 4-directional movement
      return dx + dy;
    }
  }

  /**
   * Gets movement cost between two nodes.
   * @param {Object} from - From node {x, y}.
   * @param {Array<number>} to - To node [x, y].
   * @param {boolean} allowDiagonal - Whether diagonal movement is allowed.
   * @returns {number} Movement cost.
   */
  getCost(from, to, allowDiagonal) {
    const dx = Math.abs(from.x - to[0]);
    const dy = Math.abs(from.y - to[1]);

    if (dx === 1 && dy === 1 && allowDiagonal) {
      // Diagonal movement costs more
      return Math.SQRT2;
    }
    return 1;
  }

  /**
   * Gets walkable neighbors of a grid cell.
   * @param {number} x - Grid X coordinate.
   * @param {number} y - Grid Y coordinate.
   * @param {boolean} allowDiagonal - Whether to include diagonal neighbors.
   * @returns {Array<Array<number>>} Array of [x, y] neighbor coordinates.
   */
  getNeighbors(x, y, allowDiagonal) {
    const neighbors = [
      [x, y - 1], // North
      [x + 1, y], // East
      [x, y + 1], // South
      [x - 1, y], // West
    ];

    if (allowDiagonal) {
      neighbors.push(
        [x + 1, y - 1], // Northeast
        [x + 1, y + 1], // Southeast
        [x - 1, y + 1], // Southwest
        [x - 1, y - 1] // Northwest
      );
    }

    return neighbors;
  }

  /**
   * Checks if a grid cell is walkable.
   * @param {number} x - Grid X coordinate.
   * @param {number} y - Grid Y coordinate.
   * @returns {boolean} True if walkable.
   */
  isWalkable(x, y) {
    if (!this.zone || !this.zone.walkability) return false;

    const width = this.zone.size[0];
    const height = this.zone.size[1];

    if (x < 0 || x >= width || y < 0 || y >= height) {
      return false;
    }

    const index = y * width + x;
    const walkability = this.zone.walkability[index];

    // Check if any direction is walkable (walkability is a bitmask)
    return walkability !== undefined && walkability !== 0;
  }

  /**
   * Returns cell elevation Z at grid (x, y).
   * @param {number} gridX
   * @param {number} gridY
   * @returns {number}
   */
  getCellZ(gridX, gridY) {
    if (!this.zone || !this.zone.bounds) return 0;
    const wx = this.zone.bounds[0] + gridX + 0.5;
    const wy = this.zone.bounds[1] + gridY + 0.5;
    return this.zone.getHeight ? this.zone.getHeight(wx, wy) : 0;
  }

  /**
   * Checks whether a unit can step from (fromX, fromY) to (toX, toY) given Jump/Drop limits.
   * @param {number} fromX
   * @param {number} fromY
   * @param {number} toX
   * @param {number} toY
   * @param {number} [jumpUnits=Infinity]
   * @param {number} [dropUnits=Infinity]
   * @returns {boolean}
   */
  canTraverseZ(fromX, fromY, toX, toY, jumpUnits = Infinity, dropUnits = Infinity) {
    if (jumpUnits === Infinity && dropUnits === Infinity) return true;
    const zA = this.getCellZ(fromX, fromY);
    const zB = this.getCellZ(toX, toY);
    const deltaUp = zB - zA;
    const deltaDown = zA - zB;
    return deltaUp <= jumpUnits + 0.001 && deltaDown <= dropUnits + 0.001;
  }

  /**
   * Computes all tiles reachable within movePoints & jumpUnits (Disgaea 4-way grid movement).
   * Supports ally pass-through (cannot stop on occupied tile) and enemy blocking unless flying/ninjaPass.
   * @param {number} originX - World or grid X
   * @param {number} originY - World or grid Y
   * @param {number} movePoints - MV stat
   * @param {number} [jumpUnits=2.0] - JM in Z-units (e.g. Disgaea JM 24 = 2.0 Z-units)
   * @param {object} [opts]
   * @param {string} [opts.unitTeam='player']
   * @param {Map<string, object>} [opts.unitMap] - Map of "gx,gy" -> { team }
   * @param {boolean} [opts.flying=false]
   * @param {boolean} [opts.ninjaPass=false]
   * @param {number} [opts.dropUnits]
   * @returns {Array<{x:number, y:number, z:number, cost:number}>}
   */
  getReachableTiles(originX, originY, movePoints, jumpUnits = 2.0, opts = {}) {
    const startGrid = this.worldToGrid(originX, originY);
    if (!startGrid) return [];
    const {
      unitTeam = 'player',
      unitMap = null,
      flying = false,
      ninjaPass = false,
      dmPerUnitZ = 12,
      jumpDm = null,
      dropUnits: rawDropUnits,
    } = opts;
    const effectiveJump =
      jumpDm !== null && jumpDm !== undefined
        ? Number(jumpDm) / Math.max(1, dmPerUnitZ)
        : jumpUnits;
    const dropUnits = rawDropUnits !== undefined ? rawDropUnits : effectiveJump * 1.5;

    const sx = startGrid[0];
    const sy = startGrid[1];
    const startKey = `${sx},${sy}`;
    const bestCost = new Map([[startKey, 0]]);
    const queue = [{ x: sx, y: sy, cost: 0 }];
    const reachable = [];

    while (queue.length > 0) {
      queue.sort((a, b) => a.cost - b.cost);
      const cur = queue.shift();
      const curKey = `${cur.x},${cur.y}`;
      if (cur.cost > (bestCost.get(curKey) ?? Infinity)) continue;

      const occ = unitMap ? unitMap.get(curKey) : null;
      const canStop = curKey === startKey || !occ;
      if (canStop) {
        reachable.push({
          x: this.zone.bounds[0] + cur.x,
          y: this.zone.bounds[1] + cur.y,
          z: this.getCellZ(cur.x, cur.y),
          cost: cur.cost,
        });
      }

      if (cur.cost >= movePoints) continue;

      const neighbors = this.getNeighbors(cur.x, cur.y, false);
      for (const [nx, ny] of neighbors) {
        if (!this.isWalkable(nx, ny)) continue;
        if (this.zone?.geoSystem?.getActiveEffectsAt) {
          const wx = this.zone.bounds[0] + nx;
          const wy = this.zone.bounds[1] + ny;
          const effects = this.zone.geoSystem.getActiveEffectsAt(wx, wy) || [];
          const hasNoEntry = effects.some(e => String(e?.effect || e).toLowerCase() === 'no_entry');
          if (hasNoEntry) continue;
        }
        if (!flying && !this.canTraverseZ(cur.x, cur.y, nx, ny, effectiveJump, dropUnits)) continue;

        const nKey = `${nx},${ny}`;
        const nOcc = unitMap ? unitMap.get(nKey) : null;
        if (nOcc && nOcc.team !== unitTeam && !flying && !ninjaPass) continue;

        const nextCost = cur.cost + 1;
        if (nextCost <= movePoints && nextCost < (bestCost.get(nKey) ?? Infinity)) {
          bestCost.set(nKey, nextCost);
          queue.push({ x: nx, y: ny, cost: nextCost });
        }
      }
    }

    return reachable;
  }

  /**
   * Converts world coordinates to grid coordinates.
   * @param {number} worldX - World X coordinate.
   * @param {number} worldY - World Y coordinate.
   * @returns {Array<number>|null} Grid coordinates [x, y] or null if out of bounds.
   */
  worldToGrid(worldX, worldY) {
    if (!this.zone || !this.zone.bounds) return null;

    const gridX = Math.floor(worldX - this.zone.bounds[0]);
    const gridY = Math.floor(worldY - this.zone.bounds[1]);

    return [gridX, gridY];
  }

  /**
   * Converts grid coordinates to world coordinates.
   * @param {number} gridX - Grid X coordinate.
   * @param {number} gridY - Grid Y coordinate.
   * @returns {Array<number>|null} World coordinates [x, y, z] or null if out of bounds.
   */
  gridToWorld(gridX, gridY) {
    if (!this.zone || !this.zone.bounds) return null;

    const worldX = this.zone.bounds[0] + gridX + 0.5;
    const worldY = this.zone.bounds[1] + gridY + 0.5;
    const worldZ = this.zone.getHeight(worldX, worldY);

    return [worldX, worldY, worldZ];
  }

  /**
   * Reconstructs the path from the cameFrom map.
   * @param {Map} cameFrom - Map of node -> previous node.
   * @param {string} currentKey - Current node key.
   * @param {string} startKey - Start node key.
   * @returns {Array<Array<number>>} Path as array of [x, y, z] world coordinates.
   */
  reconstructPath(cameFrom, currentKey, startKey) {
    const path = [];
    let current = currentKey;

    while (current) {
      const [gridX, gridY] = current.split(',').map(Number);
      const worldPos = this.gridToWorld(gridX, gridY);
      if (worldPos) {
        path.unshift(worldPos);
      }

      if (current === startKey) break;
      current = cameFrom.get(current);
    }

    return path;
  }

  /**
   * Smooths a path by removing unnecessary waypoints.
   * Uses simple line-of-sight checks to remove intermediate points.
   * @param {Array<Array<number>>} path - Original path.
   * @param {boolean} allowDiagonal - Whether diagonal movement is allowed.
   * @returns {Array<Array<number>>} Smoothed path.
   */
  smoothPath(path, allowDiagonal) {
    if (path.length <= 2) return path;

    const smoothed = [path[0]];
    let currentIndex = 0;

    while (currentIndex < path.length - 1) {
      let farthestVisible = currentIndex + 1;

      // Try to find the farthest point we can see from current
      for (let i = path.length - 1; i > currentIndex; i--) {
        if (this.hasLineOfSight(path[currentIndex], path[i], allowDiagonal)) {
          farthestVisible = i;
          break;
        }
      }

      smoothed.push(path[farthestVisible]);
      currentIndex = farthestVisible;
    }

    return smoothed;
  }

  /**
   * Checks if there's a clear line of sight between two points.
   * @param {Array<number>} from - Start point [x, y, z].
   * @param {Array<number>} to - End point [x, y, z].
   * @param {boolean} allowDiagonal - Whether diagonal movement is allowed.
   * @returns {boolean} True if line of sight is clear.
   */
  hasLineOfSight(from, to, allowDiagonal) {
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const steps = Math.max(Math.abs(dx), Math.abs(dy));

    if (steps === 0) return true;

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = Math.floor(from[0] + dx * t);
      const y = Math.floor(from[1] + dy * t);

      if (!this.isWalkable(x, y)) {
        return false;
      }
    }

    return true;
  }

  /**
   * Computes tactical AoE target tiles respecting pattern and height tolerance.
   * @param {{x:number, y:number}} origin
   * @param {{x:number, y:number}} target
   * @param {string|object} [pattern='single']
   * @param {number} [heightTol=Infinity]
   * @returns {Array<{x:number, y:number, z:number}>}
   */
  getAoETiles(origin, target, pattern = 'single', heightTol = Infinity) {
    if (typeof this.zone?.getAoETiles === 'function') {
      return this.zone.getAoETiles(origin.x, origin.y, target.x, target.y, pattern, heightTol);
    }
    const def = typeof pattern === 'string' ? { shape: pattern } : pattern || {};
    const shape = def.shape || 'single';
    const radius = def.radius ?? 1;
    const tx = Math.floor(target.x);
    const ty = Math.floor(target.y);
    const ox = Math.floor(origin.x);
    const oy = Math.floor(origin.y);
    const candidates = [];
    if (shape === 'single') {
      candidates.push([tx, ty]);
    } else if (shape === 'cross') {
      candidates.push([tx, ty]);
      for (let r = 1; r <= radius; r++) {
        candidates.push([tx + r, ty], [tx - r, ty], [tx, ty + r], [tx, ty - r]);
      }
    } else if (shape === '3x3') {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) candidates.push([tx + dx, ty + dy]);
      }
    } else if (shape === 'line') {
      const dx = Math.sign(tx - ox) || 1;
      const dy = dx === 0 ? Math.sign(ty - oy) : 0;
      const len = def.length ?? 3;
      for (let i = 0; i < len; i++) candidates.push([tx + dx * i, ty + dy * i]);
    } else if (shape === 'diamond') {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.abs(dx) + Math.abs(dy) <= radius) candidates.push([tx + dx, ty + dy]);
        }
      }
    }
    const w = this.zone?.size?.[0] || 0;
    const h = this.zone?.size?.[1] || 0;
    const bx = this.zone?.bounds?.[0] || 0;
    const by = this.zone?.bounds?.[1] || 0;
    const baseG = this.worldToGrid(tx, ty);
    const baseZ = baseG ? this.getCellZ(baseG[0], baseG[1]) : 0;
    const out = [];
    for (const [wx, wy] of candidates) {
      const gx = wx - bx;
      const gy = wy - by;
      if (gx < 0 || gy < 0 || gx >= w || gy >= h) continue;
      const z = this.getCellZ(gx, gy);
      if (Math.abs(z - baseZ) <= heightTol) {
        out.push({ x: wx, y: wy, z });
      }
    }
    return out;
  }
}
