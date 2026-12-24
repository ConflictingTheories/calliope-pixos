/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Pure terrain cell-bounds and effective-elevation helpers shared by
 * `ViewportMeshBuilder`, `ViewportPicker`, `viewportModels`, and `editorOverlayPass`.
 */

/**
 * True when a cell coordinate lies inside a row-major cells grid.
 * @param {Array<Array<*>>} cells
 * @param {number} x
 * @param {number} y
 * @returns {boolean}
 */
export function inBounds(cells, x, y) {
  return (
    Array.isArray(cells) &&
    y >= 0 &&
    y < cells.length &&
    Array.isArray(cells[y]) &&
    x >= 0 &&
    x < cells[y].length
  );
}

/**
 * Extract the tile key and optional inline elevation from either a string cell
 * ("FLOOR") or a tuple cell ([height, tileKey, geoFlags]).
 * @param {*} cell
 * @returns {{ tileType: string|null, inlineHeight: number|null }}
 */
export function extractCellTile(cell) {
  if (typeof cell === 'string') {
    return { tileType: cell, inlineHeight: null };
  }
  if (Array.isArray(cell)) {
    if (typeof cell[1] === 'string') {
      const h = typeof cell[0] === 'number' && !Number.isNaN(cell[0]) ? cell[0] : null;
      return { tileType: cell[1], inlineHeight: h };
    }
    if (typeof cell[0] === 'string') {
      const h = typeof cell[2] === 'number' && !Number.isNaN(cell[2]) ? cell[2] : null;
      return { tileType: cell[0], inlineHeight: h };
    }
  }
  return { tileType: null, inlineHeight: null };
}

const GEOM_MAX_Z_CACHE = new WeakMap();

/**
 * Returns the maximum vertex Z coordinate in a named tile geometry (memoized per geometry object).
 * @param {Record<string, any>} geometry
 * @param {string} geomName
 * @returns {number}
 */
export function getGeometryMaxZ(geometry, geomName) {
  const geom = geometry?.[geomName];
  if (!geom || !Array.isArray(geom.vertices) || geom.vertices.length === 0) return 0;
  let cache = GEOM_MAX_Z_CACHE.get(geom);
  if (cache && cache.len === geom.vertices.length) {
    return cache.maxZ;
  }
  let maxZ = -Infinity;
  for (let t = 0; t < geom.vertices.length; t++) {
    const tri = geom.vertices[t];
    for (let j = 0; j < 3; j++) {
      const vz = Number(tri[j]?.[2]) || 0;
      if (vz > maxZ) maxZ = vz;
    }
  }
  const resolved = Number.isFinite(maxZ) ? maxZ : 0;
  GEOM_MAX_Z_CACHE.set(geom, { len: geom.vertices.length, maxZ: resolved });
  return resolved;
}

/**
 * Returns the effective top Z elevation of cell (cx, cy) including multi-layer tile geometry.
 * @param {Array<Array<*>>} cells
 * @param {Array<Array<number>>} heights
 * @param {Record<string, any>} tiles
 * @param {Record<string, any>} geometry
 * @param {number} cx
 * @param {number} cy
 * @returns {number}
 */
export function getEffectiveCellTopZ(cells, heights, tiles, geometry, cx, cy) {
  if (cy < 0 || cy >= cells.length || cx < 0 || cx >= (cells[cy]?.length || 0)) return -2.0;
  const { tileType, inlineHeight } = extractCellTile(cells[cy]?.[cx]);
  if (!tileType || tileType === 'EMPTY') return -2.0;
  const rawH = heights?.[cy]?.[cx];
  const h = typeof rawH === 'number' && !Number.isNaN(rawH) ? rawH : (inlineHeight ?? 0);
  const tData = tiles?.[tileType];
  if (!Array.isArray(tData) || tData.length === 0) return h;

  const baseLayerZ = Number(tData[2]) || 0;
  const deltaZ = h !== 0 ? h - baseLayerZ : 0;
  let maxTop = -Infinity;
  for (let i = 0; i < tData.length; i += 3) {
    const layerZ = (Number(tData[i + 2]) || 0) + deltaZ;
    const geomMaxZ = getGeometryMaxZ(geometry, tData[i]);
    const layerTop = layerZ + geomMaxZ;
    if (layerTop > maxTop) maxTop = layerTop;
  }
  return Number.isFinite(maxTop) ? maxTop : h;
}
