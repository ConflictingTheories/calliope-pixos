/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

const CELL_BIAS = 0x200000;
const CELL_STRIDE = 0x400000;
const MAX_POOL_SIZE = 512;

/**
 * Packs 2D integer cell coordinates into a single exact IEEE-754 integer key,
 * avoiding per-lookup template string allocations in hot physics/raycast loops.
 * @param {number} cx
 * @param {number} cy
 * @returns {number}
 */
function packCellKey(cx, cy) {
  return (cx + CELL_BIAS) * CELL_STRIDE + (cy + CELL_BIAS);
}

/**
 * SpatialHash - Broad-phase collision detection using spatial hashing.
 * Divides space into cells to quickly find potential collision pairs.
 * Reduces collision checks from O(n²) to O(n) for most cases.
 */
export default class SpatialHash {
  /**
   * Creates an instance of SpatialHash.
   * @param {number} [cellSize=4] - Size of each cell in world tile units (default: 4).
   */
  constructor(cellSize = 4) {
    /** @type {number} */
    this.cellSize = Math.max(0.25, Number(cellSize) || 4);
    /** @type {Map<number, Set<Object>>} */
    this.cells = new Map();
    /** @type {Map<Object, Array<number>>} Reverse index for O(k) removal */
    this._bodyCells = new Map();
    /** @type {Array<Set<Object>>} */
    this._bucketPool = [];
    /** @type {Array<Array<number>>} */
    this._keyListPool = [];
    /** @type {Array<Object>} */
    this._cellScratch = [];
    /** @type {{ min: { x: number, y: number, z: number }, max: { x: number, y: number, z: number } }} */
    this._aabbScratch = {
      min: { x: 0, y: 0, z: 0 },
      max: { x: 0, y: 0, z: 0 },
    };
    /** @type {number} */
    this._minCellX = Infinity;
    /** @type {number} */
    this._maxCellX = -Infinity;
    /** @type {number} */
    this._minCellY = Infinity;
    /** @type {number} */
    this._maxCellY = -Infinity;
  }

  /**
   * Gets the string cell key for a given position.
   * @param {number} x - X coordinate.
   * @param {number} y - Y coordinate.
   * @returns {string} Cell key.
   */
  getCellKey(x, y) {
    const cellX = Math.floor(x / this.cellSize);
    const cellY = Math.floor(y / this.cellSize);
    return `${cellX},${cellY}`;
  }

  /**
   * Gets cell keys that an AABB overlaps.
   * @param {AABB} aabb - AABB with min/max vectors.
   * @returns {Array<string>} Array of cell keys.
   */
  getCellKeysForAABB(aabb) {
    if (!aabb || !aabb.min || !aabb.max) return [];

    const minX = Math.floor(aabb.min.x / this.cellSize);
    const maxX = Math.floor(aabb.max.x / this.cellSize);
    const minY = Math.floor(aabb.min.y / this.cellSize);
    const maxY = Math.floor(aabb.max.y / this.cellSize);

    const keys = [];
    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        keys.push(`${x},${y}`);
      }
    }
    return keys;
  }

  /**
   * Inserts a body into the spatial hash.
   * @param {PhysicsBody} body - Physics body with getAABB() method.
   */
  insert(body) {
    if (!body || !body.getAABB) return;

    const aabb = body.getAABB(this._aabbScratch);
    if (!aabb || !aabb.min || !aabb.max) return;

    if (this._bodyCells.has(body)) {
      this.remove(body);
    }

    const invCell = 1 / this.cellSize;
    const minX = Math.floor(aabb.min.x * invCell);
    const maxX = Math.floor(aabb.max.x * invCell);
    const minY = Math.floor(aabb.min.y * invCell);
    const maxY = Math.floor(aabb.max.y * invCell);

    if (minX < this._minCellX) this._minCellX = minX;
    if (maxX > this._maxCellX) this._maxCellX = maxX;
    if (minY < this._minCellY) this._minCellY = minY;
    if (maxY > this._maxCellY) this._maxCellY = maxY;

    const keys = this._keyListPool.length > 0 ? this._keyListPool.pop() : [];
    keys.length = 0;

    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        const key = packCellKey(x, y);
        let bucket = this.cells.get(key);
        if (!bucket) {
          bucket = this._bucketPool.length > 0 ? this._bucketPool.pop() : new Set();
          this.cells.set(key, bucket);
        }
        bucket.add(body);
        keys.push(key);
      }
    }
    this._bodyCells.set(body, keys);
  }

  /**
   * Removes a body from the spatial hash in O(k) time.
   * @param {PhysicsBody} body - Physics body to remove.
   */
  remove(body) {
    const keys = this._bodyCells.get(body);
    if (keys) {
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        const cell = this.cells.get(key);
        if (cell) {
          cell.delete(body);
          if (cell.size === 0) {
            this.cells.delete(key);
            if (this._bucketPool.length < MAX_POOL_SIZE) {
              this._bucketPool.push(cell);
            }
          }
        }
      }
      keys.length = 0;
      if (this._keyListPool.length < MAX_POOL_SIZE) {
        this._keyListPool.push(keys);
      }
      this._bodyCells.delete(body);
      return;
    }
    for (const [key, cell] of this.cells.entries()) {
      cell.delete(body);
      if (cell.size === 0) {
        this.cells.delete(key);
        if (this._bucketPool.length < MAX_POOL_SIZE) {
          this._bucketPool.push(cell);
        }
      }
    }
  }

  /**
   * Clears all bodies from the spatial hash while pooling buckets and key arrays.
   */
  clear() {
    for (const bucket of this.cells.values()) {
      bucket.clear();
      if (this._bucketPool.length < MAX_POOL_SIZE) {
        this._bucketPool.push(bucket);
      }
    }
    for (const keys of this._bodyCells.values()) {
      keys.length = 0;
      if (this._keyListPool.length < MAX_POOL_SIZE) {
        this._keyListPool.push(keys);
      }
    }
    this.cells.clear();
    this._bodyCells.clear();
    this._minCellX = Infinity;
    this._maxCellX = -Infinity;
    this._minCellY = Infinity;
    this._maxCellY = -Infinity;
  }

  /**
   * Queries all bodies whose cells overlap the given AABB.
   * @param {AABB} aabb
   * @param {Set<Object>} [out]
   * @param {Object|null} [exclude]
   * @returns {Set<Object>}
   */
  queryAABB(aabb, out = new Set(), exclude = null) {
    if (!aabb || !aabb.min || !aabb.max || this.cells.size === 0) return out;
    const invCell = 1 / this.cellSize;
    const minX = Math.floor(aabb.min.x * invCell);
    const maxX = Math.floor(aabb.max.x * invCell);
    const minY = Math.floor(aabb.min.y * invCell);
    const maxY = Math.floor(aabb.max.y * invCell);

    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        const cell = this.cells.get(packCellKey(x, y));
        if (!cell) continue;
        for (const other of cell) {
          if (other !== exclude) out.add(other);
        }
      }
    }
    return out;
  }

  /**
   * Traverses occupied grid cells along a 2D/3D ray (Amanatides-Woo DDA) to collect
   * raycast candidates without scanning unrelated map regions.
   * @param {{ x: number, y: number, z?: number }} origin
   * @param {{ x: number, y: number, z?: number }} direction
   * @param {number} [maxDistance=Infinity]
   * @param {Set<Object>} [out]
   * @returns {Set<Object>}
   */
  queryRay(origin, direction, maxDistance = Infinity, out = new Set()) {
    if (this.cells.size === 0 || !origin || !direction) return out;

    const cs = this.cellSize;
    const ox = Number(origin.x) || 0;
    const oy = Number(origin.y) || 0;
    const dx = Number(direction.x) || 0;
    const dy = Number(direction.y) || 0;

    if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) {
      const cell = this.cells.get(packCellKey(Math.floor(ox / cs), Math.floor(oy / cs)));
      if (cell) {
        for (const b of cell) out.add(b);
      }
      return out;
    }

    const gridMinX = this._minCellX * cs;
    const gridMaxX = (this._maxCellX + 1) * cs;
    const gridMinY = this._minCellY * cs;
    const gridMaxY = (this._maxCellY + 1) * cs;

    let tStart = 0;
    let tEnd = Number.isFinite(maxDistance) ? Math.max(0, maxDistance) : Infinity;

    if (Math.abs(dx) < 1e-9) {
      if (ox < gridMinX || ox > gridMaxX) return out;
    } else {
      let tx1 = (gridMinX - ox) / dx;
      let tx2 = (gridMaxX - ox) / dx;
      if (tx1 > tx2) {
        const tmp = tx1;
        tx1 = tx2;
        tx2 = tmp;
      }
      tStart = Math.max(tStart, tx1);
      tEnd = Math.min(tEnd, tx2);
    }

    if (Math.abs(dy) < 1e-9) {
      if (oy < gridMinY || oy > gridMaxY) return out;
    } else {
      let ty1 = (gridMinY - oy) / dy;
      let ty2 = (gridMaxY - oy) / dy;
      if (ty1 > ty2) {
        const tmp = ty1;
        ty1 = ty2;
        ty2 = tmp;
      }
      tStart = Math.max(tStart, ty1);
      tEnd = Math.min(tEnd, ty2);
    }

    if (tStart > tEnd || tEnd < 0) return out;

    const startX = ox + dx * tStart;
    const startY = oy + dy * tStart;
    let cx = Math.floor(startX / cs);
    let cy = Math.floor(startY / cs);
    const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
    const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;

    const tDeltaX = stepX !== 0 ? Math.abs(cs / dx) : Infinity;
    const tDeltaY = stepY !== 0 ? Math.abs(cs / dy) : Infinity;

    const nextGridX = stepX > 0 ? (cx + 1) * cs : cx * cs;
    const nextGridY = stepY > 0 ? (cy + 1) * cs : cy * cs;
    let tMaxX = stepX !== 0 ? tStart + (nextGridX - startX) / dx : Infinity;
    let tMaxY = stepY !== 0 ? tStart + (nextGridY - startY) / dy : Infinity;

    const maxSteps =
      Math.max(1, this._maxCellX - this._minCellX + 2) +
      Math.max(1, this._maxCellY - this._minCellY + 2) +
      4;

    for (let step = 0; step < maxSteps; step++) {
      const cell = this.cells.get(packCellKey(cx, cy));
      if (cell) {
        for (const b of cell) out.add(b);
      }
      if (tMaxX < tMaxY) {
        if (tMaxX > tEnd) break;
        cx += stepX;
        tMaxX += tDeltaX;
      } else {
        if (tMaxY > tEnd) break;
        cy += stepY;
        tMaxY += tDeltaY;
      }
    }

    return out;
  }

  /**
   * Gets potential collision pairs for a given body.
   * @param {PhysicsBody} body - Physics body to check.
   * @param {Set<Object>} [out] - Optional reusable output Set.
   * @returns {Set<Object>} Set of potential collision bodies.
   */
  getPotentialCollisions(body, out = new Set()) {
    if (!body || !body.getAABB) return out;

    const aabb = body.getAABB(this._aabbScratch);
    if (!aabb) return out;

    return this.queryAABB(aabb, out, body);
  }

  /**
   * Gets all potential collision pairs in the hash.
   * @returns {Array<Array<Object>>} Array of [body1, body2] pairs.
   */
  getAllPotentialCollisions() {
    const pairs = [];
    const processed = new Set();
    const scratch = this._cellScratch;

    for (const cell of this.cells.values()) {
      scratch.length = 0;
      for (const b of cell) scratch.push(b);
      for (let i = 0; i < scratch.length; i++) {
        for (let j = i + 1; j < scratch.length; j++) {
          const body1 = scratch[i];
          const body2 = scratch[j];
          const pairKey = `${body1.id || body1}-${body2.id || body2}`;

          if (!processed.has(pairKey)) {
            processed.add(pairKey);
            pairs.push([body1, body2]);
          }
        }
      }
    }
    scratch.length = 0;

    return pairs;
  }
}
