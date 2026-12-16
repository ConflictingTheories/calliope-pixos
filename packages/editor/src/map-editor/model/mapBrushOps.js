/*
 * ---------------------------------------------------------------
 *       PixoSpritz – Map Editor – Pure Brush Operations (ED-02)
 * ---------------------------------------------------------------
 * Pure grid / brush / autotile / height-sculpt helpers extracted
 * from `UnifiedMapEditor.jsx` so they are independently testable
 * and reusable across 2D/3D map tools.
 */

/**
 * Bresenham line rasterization returning integer `[x, y]` grid coordinates.
 * @param {number} x0 - X0.
 * @param {number} y0 - Y0.
 * @param {number} x1 - X1.
 * @param {number} y1 - Y1.
 * @returns {Array<any>}
 */
export function lineCells(x0, y0, x1, y1) {
  const out = [];
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0;
  let y = y0;
  for (;;) {
    out.push([x, y]);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
  return out;
}

/**
 * Resolve an autotile edge/corner variant name for `(x, y)` based on
 * matching cardinal neighbours in `grid`.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {*} baseTile - Base tile.
 * @param {string} grid - Grid.
 * @param {Array} tiles - Tiles.
 * @param {*} autotileEnabled - Autotile enabled.
 * @returns {*}
 */
export function resolveAutotileVariant(x, y, baseTile, grid, tiles, autotileEnabled) {
  if (!autotileEnabled || !baseTile || !tiles) return baseTile;
  const stem = String(baseTile).replace(/_(N|S|E|W|NE|NW|SE|SW|EDGE)$/i, '');
  const same = (cx, cy) => {
    const val = grid[cy]?.[cx];
    return typeof val === 'string' && val.startsWith(stem);
  };
  const n = same(x, y - 1);
  const s = same(x, y + 1);
  const e = same(x + 1, y);
  const w = same(x - 1, y);
  const candidates = [];
  if (!n && !w) candidates.push(`${stem}_NW`);
  if (!n && !e) candidates.push(`${stem}_NE`);
  if (!s && !w) candidates.push(`${stem}_SW`);
  if (!s && !e) candidates.push(`${stem}_SE`);
  if (!n) candidates.push(`${stem}_N`);
  if (!s) candidates.push(`${stem}_S`);
  if (!e) candidates.push(`${stem}_E`);
  if (!w) candidates.push(`${stem}_W`);
  if (!n || !s || !e || !w) candidates.push(`${stem}_EDGE`);
  candidates.push(baseTile);
  return candidates.find(k => Object.prototype.hasOwnProperty.call(tiles, k)) || baseTile;
}

/**
 * Recompute autotile variants for the four cardinal neighbours of `(cx, cy)`.
 * Mutates `grid` in place (expected to be a freshly cloned grid).
 * @param {string} grid - Grid.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @param {*} stem - Stem.
 * @param {Array} tiles - Tiles.
 * @param {*} autotileEnabled - Autotile enabled.
 * @returns {PixelGrid}
 */
export function refreshAutotileNeighbors(grid, cx, cy, stem, tiles, autotileEnabled) {
  if (!autotileEnabled || !tiles || !stem) return grid;
  const dirs = [
    [0, -1],
    [0, 1],
    [1, 0],
    [-1, 0],
  ];
  for (const [dx, dy] of dirs) {
    const nx = cx + dx;
    const ny = cy + dy;
    const nVal = grid[ny]?.[nx];
    if (typeof nVal === 'string' && nVal !== 'EMPTY' && nVal.startsWith(stem)) {
      grid[ny][nx] = resolveAutotileVariant(nx, ny, stem, grid, tiles, autotileEnabled);
    }
  }
  return grid;
}

/**
 * Compute the next cell height for the active height brush operation.
 * @param {string} grid - Grid.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {{ op: any, currentHeight: number, inBounds: any }} options - Options object.
 * @returns {number}
 */
export function computeHeightOpAt(grid, x, y, { op, currentHeight, inBounds }) {
  if (!inBounds(x, y)) return grid[y]?.[x] ?? 0;
  const prev = Number(grid[y]?.[x]) || 0;
  if (op === 'raise') return Math.round((prev + 0.5) * 4) / 4;
  if (op === 'lower') return Math.round((prev - 0.5) * 4) / 4;
  if (op === 'smooth') {
    let sum = prev;
    let count = 1;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      if (inBounds(x + dx, y + dy)) {
        sum += Number(grid[y + dy]?.[x + dx]) || 0;
        count += 1;
      }
    }
    return Math.round((sum / count) * 4) / 4;
  }
  return currentHeight;
}
