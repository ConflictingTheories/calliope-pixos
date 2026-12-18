/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Brush Tools Controller Hook
 * ---------------------------------------------------------------
 * Owns tile painting, erasing, flood-fill, rectangle, line, height
 * sculpting, eyedropper, copy/paste cell, resize, and clear map
 * operations for UnifiedMapEditor.
 */

import { useState, useCallback } from 'react';
import { inBounds } from '../model/mapDocument.js';
import {
  lineCells,
  resolveAutotileVariant as resolveAutotileVariantOp,
  refreshAutotileNeighbors as refreshAutotileNeighborsOp,
  computeHeightOpAt,
} from '../model/mapBrushOps.js';

/**
 * React hook that manages map brush tools.
 * @param {{ map: any, setMap: any, cells: any, setCells: any, [key: string]: any }} options - Options object.
 * @returns {Record<string, any>}
 */
export function useMapBrushTools({
  map,
  setMap,
  cells,
  setCells,
  heights,
  setHeights,
  attributes,
  setAttributes,
  tiles,
  selectedTile,
  setSelectedTile,
  autotileEnabled,
  preserveHeight,
  heightBrushOp,
  structureBrush = { dir: 'N', underpassWalkable: true },
  currentHeight,
  setCurrentHeight,
  selectedCell,
  setSelectedCell,
  hoveredCell,
  pushHistory,
  toast,
}) {
  const [copiedCell, setCopiedCell] = useState(null);

  const resolveAutotileVariant = useCallback(
    (x, y, baseTile, grid) =>
      resolveAutotileVariantOp(x, y, baseTile, grid, tiles, autotileEnabled),
    [tiles, autotileEnabled]
  );

  const refreshAutotileNeighbors = useCallback(
    (grid, cx, cy, stem) => refreshAutotileNeighborsOp(grid, cx, cy, stem, tiles, autotileEnabled),
    [tiles, autotileEnabled]
  );

  /**
   * Paints cell.
   * @param {number} x - X.
   * @param {number} y - Y.
   * @param {Object} [options] - Options.
   */
  function paintCell(x, y, options = {}) {
    const newCells = cells.map(row => [...row]);
    if (inBounds(newCells, x, y)) {
      const targetTile = resolveAutotileVariant(x, y, selectedTile, newCells);
      newCells[y][x] = targetTile;
      const stem = String(selectedTile || '').replace(/_(N|S|E|W|NE|NW|SE|SW|EDGE)$/i, '');
      refreshAutotileNeighbors(newCells, x, y, stem);
    }
    const newHeights = preserveHeight
      ? heights
      : heights.map((row, rowIdx) =>
          row.map((h, colIdx) => (rowIdx === y && colIdx === x ? currentHeight : h))
        );
    setCells(newCells);
    if (!preserveHeight) setHeights(newHeights);
    pushHistory(newCells, newHeights, attributes, {}, options);
  }

  const isStructureOp =
    heightBrushOp === 'overpass' ||
    heightBrushOp === 'invisible_overpass' ||
    heightBrushOp === 'bridge' ||
    heightBrushOp === 'stairs' ||
    heightBrushOp === 'ladder' ||
    heightBrushOp === 'clear_structure';

  /**
   * Builds next structure attr.
   * @param {*} prevAttr - Prev attr.
   * @param {*} groundZ - Ground z.
   * @param {number} cellX - Cell x.
   * @param {number} cellY - Cell y.
   * @param {string} [attrGrid] - Attr grid.
   * @returns {Record<string, any>}
   */
  function buildNextStructureAttr(prevAttr, groundZ, cellX, cellY, attrGrid = attributes) {
    const base = { ...(prevAttr || {}) };
    if (heightBrushOp === 'clear_structure') {
      delete base.elevationType;
      delete base.upperZ;
      delete base.upperTile;
      delete base.stairsDir;
      delete base.underpassWalkable;
      delete base.invisible;
      return base;
    }
    const isInvisibleOverpass = heightBrushOp === 'invisible_overpass';
    let defaultUpperZ = groundZ + (isInvisibleOverpass ? 1.5 : 2);
    // When painting stairs/ladders, auto-match adjacent overpass/bridge upperZ or raised terrain
    if (
      (heightBrushOp === 'stairs' || heightBrushOp === 'ladder') &&
      typeof cellX === 'number' &&
      typeof cellY === 'number'
    ) {
      let matchedZ = null;
      const neighbors = [
        [cellX, cellY - 1],
        [cellX, cellY + 1],
        [cellX + 1, cellY],
        [cellX - 1, cellY],
      ];
      for (const [nx, ny] of neighbors) {
        if (!inBounds(cells, nx, ny)) continue;
        const nAttr = attrGrid?.[ny]?.[nx];
        if (
          (nAttr?.elevationType === 'overpass' || nAttr?.elevationType === 'bridge') &&
          typeof nAttr.upperZ === 'number' &&
          nAttr.upperZ > groundZ
        ) {
          matchedZ = nAttr.upperZ;
          break;
        }
        const nHeight = heights?.[ny]?.[nx] ?? 0;
        if (nHeight > groundZ && (matchedZ === null || nHeight > matchedZ)) {
          matchedZ = nHeight;
        }
      }
      if (matchedZ !== null) defaultUpperZ = matchedZ;
    }
    const upperZ = currentHeight > groundZ ? currentHeight : defaultUpperZ;
    base.elevationType = isInvisibleOverpass ? 'overpass' : heightBrushOp;
    base.upperZ = upperZ;
    if (isInvisibleOverpass) {
      base.invisible = true;
      delete base.upperTile;
    } else {
      delete base.invisible;
      if (selectedTile && selectedTile !== 'EMPTY') base.upperTile = selectedTile;
    }
    if (isInvisibleOverpass || heightBrushOp === 'overpass' || heightBrushOp === 'bridge') {
      base.underpassWalkable = structureBrush?.underpassWalkable !== false;
      delete base.stairsDir;
    } else {
      base.stairsDir = structureBrush?.dir || 'N';
      delete base.underpassWalkable;
    }
    return base;
  }

  /**
   * Applies height op at.
   * @param {string} grid - Grid.
   * @param {number} x - X.
   * @param {number} y - Y.
   * @returns {*}
   */
  function applyHeightOpAt(grid, x, y) {
    return computeHeightOpAt(grid, x, y, {
      op: heightBrushOp,
      currentHeight,
      inBounds: (cx, cy) => inBounds(cells, cx, cy),
    });
  }

  /**
   * Paints height cell.
   * @param {number} x - X.
   * @param {number} y - Y.
   * @param {Object} [options] - Options.
   */
  function paintHeightCell(x, y, options = {}) {
    if (!inBounds(cells, x, y)) return;
    if (isStructureOp) {
      const groundZ = heights[y]?.[x] ?? 0;
      const newAttrs = attributes.map((row, ry) =>
        ry === y
          ? row.map((attr, cx) =>
              cx === x ? buildNextStructureAttr(attr, groundZ, x, y, attributes) : attr
            )
          : row
      );
      setAttributes(newAttrs);
      pushHistory(cells, heights, newAttrs, {}, options);
      return;
    }
    const nextVal = applyHeightOpAt(heights, x, y);
    const newHeights = heights.map((row, rowIdx) =>
      row.map((h, colIdx) => (rowIdx === y && colIdx === x ? nextVal : h))
    );
    setHeights(newHeights);
    pushHistory(cells, newHeights, attributes, {}, options);
  }

  /**
   * Paints height line.
   * @param {number} x0 - X0.
   * @param {number} y0 - Y0.
   * @param {number} x1 - X1.
   * @param {number} y1 - Y1.
   * @param {Object} [options] - Options.
   */
  function paintHeightLine(x0, y0, x1, y1, options = {}) {
    if (isStructureOp) {
      const newAttrs = attributes.map(row => [...row]);
      lineCells(x0, y0, x1, y1).forEach(([cx, cy]) => {
        if (inBounds(cells, cx, cy)) {
          const groundZ = heights[cy]?.[cx] ?? 0;
          newAttrs[cy][cx] = buildNextStructureAttr(newAttrs[cy]?.[cx], groundZ, cx, cy, newAttrs);
        }
      });
      setAttributes(newAttrs);
      pushHistory(cells, heights, newAttrs, {}, options);
      return;
    }
    const newHeights = heights.map(row => [...row]);
    lineCells(x0, y0, x1, y1).forEach(([cx, cy]) => {
      if (inBounds(cells, cx, cy)) newHeights[cy][cx] = applyHeightOpAt(heights, cx, cy);
    });
    setHeights(newHeights);
    pushHistory(cells, newHeights, attributes, {}, options);
  }

  /**
   * Paints line.
   * @param {number} x0 - X0.
   * @param {number} y0 - Y0.
   * @param {number} x1 - X1.
   * @param {number} y1 - Y1.
   * @param {Object} [options] - Options.
   */
  function paintLine(x0, y0, x1, y1, options = {}) {
    const newCells = cells.map(row => [...row]);
    const newHeights = preserveHeight ? heights : heights.map(row => [...row]);
    const stem = String(selectedTile || '').replace(/_(N|S|E|W|NE|NW|SE|SW|EDGE)$/i, '');
    const pts = lineCells(x0, y0, x1, y1);
    pts.forEach(([cx, cy]) => {
      if (cy >= 0 && cy < newCells.length && cx >= 0 && cx < newCells[0].length) {
        newCells[cy][cx] = resolveAutotileVariant(cx, cy, selectedTile, newCells);
        if (!preserveHeight) newHeights[cy][cx] = currentHeight;
      }
    });
    if (autotileEnabled) {
      pts.forEach(([cx, cy]) => refreshAutotileNeighbors(newCells, cx, cy, stem));
    }
    setCells(newCells);
    if (!preserveHeight) setHeights(newHeights);
    pushHistory(newCells, newHeights, attributes, {}, options);
  }

  /**
   * Executes erase line.
   * @param {number} x0 - X0.
   * @param {number} y0 - Y0.
   * @param {number} x1 - X1.
   * @param {number} y1 - Y1.
   * @param {Object} [options] - Options.
   */
  function eraseLine(x0, y0, x1, y1, options = {}) {
    const newCells = cells.map(row => [...row]);
    const newHeights = heights.map(row => [...row]);
    for (const [cx, cy] of lineCells(x0, y0, x1, y1)) {
      if (inBounds(newCells, cx, cy)) {
        newCells[cy][cx] = 'EMPTY';
        newHeights[cy][cx] = 0;
      }
    }
    setCells(newCells);
    setHeights(newHeights);
    pushHistory(newCells, newHeights, attributes, {}, options);
  }

  /**
   * Executes erase cell.
   * @param {number} x - X.
   * @param {number} y - Y.
   * @param {Object} [options] - Options.
   */
  function eraseCell(x, y, options = {}) {
    const prevTile = cells[y]?.[x];
    const newCells = cells.map((row, rowIdx) =>
      row.map((cell, colIdx) => (rowIdx === y && colIdx === x ? 'EMPTY' : cell))
    );
    if (autotileEnabled && typeof prevTile === 'string' && prevTile !== 'EMPTY') {
      const stem = prevTile.replace(/_(N|S|E|W|NE|NW|SE|SW|EDGE)$/i, '');
      refreshAutotileNeighbors(newCells, x, y, stem);
    }
    const newHeights = heights.map((row, rowIdx) =>
      row.map((h, colIdx) => (rowIdx === y && colIdx === x ? 0 : h))
    );
    setCells(newCells);
    setHeights(newHeights);
    pushHistory(newCells, newHeights, attributes, {}, options);
  }

  /**
   * Executes fill cell.
   * @param {*} startX - Start x.
   * @param {*} startY - Start y.
   */
  function fillCell(startX, startY) {
    if (!inBounds(cells, startX, startY)) return;
    const targetTile = cells[startY][startX];
    const targetHeight = heights[startY]?.[startX] ?? 0;
    if (targetTile === selectedTile && (preserveHeight || targetHeight === currentHeight)) return;
    const newCells = cells.map(row => [...row]);
    const newHeights = preserveHeight ? heights : heights.map(row => [...row]);
    const visited = new Set();
    const filled = [];
    const queue = [[startX, startY]];
    while (queue.length > 0) {
      const [cx, cy] = queue.shift();
      const key = `${cx},${cy}`;
      if (visited.has(key) || !inBounds(newCells, cx, cy)) continue;
      if (newCells[cy][cx] !== targetTile) continue;
      visited.add(key);
      newCells[cy][cx] = selectedTile;
      if (!preserveHeight) newHeights[cy][cx] = currentHeight;
      filled.push([cx, cy]);
      queue.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
    }
    if (autotileEnabled) {
      const stem = String(selectedTile || '').replace(/_(N|S|E|W|NE|NW|SE|SW|EDGE)$/i, '');
      for (const [fx, fy] of filled) {
        newCells[fy][fx] = resolveAutotileVariant(fx, fy, selectedTile, newCells);
        refreshAutotileNeighbors(newCells, fx, fy, stem);
      }
    }
    setCells(newCells);
    if (!preserveHeight) setHeights(newHeights);
    pushHistory(newCells, newHeights, attributes);
  }

  /**
   * Paints rect.
   * @param {number} x0 - X0.
   * @param {number} y0 - Y0.
   * @param {number} x1 - X1.
   * @param {number} y1 - Y1.
   */
  function paintRect(x0, y0, x1, y1) {
    const minX = Math.max(0, Math.min(x0, x1));
    const maxX = Math.min((cells[0]?.length || 1) - 1, Math.max(x0, x1));
    const minY = Math.max(0, Math.min(y0, y1));
    const maxY = Math.min(cells.length - 1, Math.max(y0, y1));
    const newCells = cells.map((row, ry) =>
      ry >= minY && ry <= maxY
        ? row.map((c, cx) => (cx >= minX && cx <= maxX ? selectedTile : c))
        : [...row]
    );
    if (autotileEnabled) {
      const stem = String(selectedTile || '').replace(/_(N|S|E|W|NE|NW|SE|SW|EDGE)$/i, '');
      for (let ry = minY; ry <= maxY; ry++) {
        for (let cx = minX; cx <= maxX; cx++) {
          newCells[ry][cx] = resolveAutotileVariant(cx, ry, selectedTile, newCells);
          refreshAutotileNeighbors(newCells, cx, ry, stem);
        }
      }
    }
    const newHeights = preserveHeight
      ? heights
      : heights.map((row, ry) =>
          ry >= minY && ry <= maxY
            ? row.map((h, cx) => (cx >= minX && cx <= maxX ? currentHeight : h))
            : [...row]
        );
    setCells(newCells);
    if (!preserveHeight) setHeights(newHeights);
    pushHistory(newCells, newHeights, attributes);
  }

  /**
   * Executes pick cell.
   * @param {number} x - X.
   * @param {number} y - Y.
   */
  function pickCell(x, y) {
    const pickedTile = cells[y]?.[x];
    if (pickedTile && pickedTile !== 'EMPTY') {
      setSelectedTile(pickedTile);
      setCurrentHeight(heights[y]?.[x] || 0);
      setSelectedCell({ x, y });
    }
  }

  /**
   * Executes resize map.
   * @param {number} width - Width.
   * @param {number} height - Height.
   */
  function resizeMap(width, height) {
    const newCells = [];
    const newHeights = [];
    const newAttributes = [];

    for (let y = 0; y < height; y++) {
      const row = [];
      const heightRow = [];
      const attrRow = [];
      for (let x = 0; x < width; x++) {
        if (y < cells.length && x < (cells[0]?.length || 0)) {
          row.push(cells[y][x]);
          heightRow.push(heights[y]?.[x] || 0);
          attrRow.push(attributes[y]?.[x] || {});
        } else {
          row.push('EMPTY');
          heightRow.push(0);
          attrRow.push({});
        }
      }
      newCells.push(row);
      newHeights.push(heightRow);
      newAttributes.push(attrRow);
    }

    setCells(newCells);
    setHeights(newHeights);
    setAttributes(newAttributes);
    pushHistory(newCells, newHeights, newAttributes);

    if (map) {
      setMap({ ...map, bounds: [0, 0, width, height] });
    }
  }

  /**
   * Clears map.
   */
  function clearMap() {
    const newCells = cells.map(row => row.map(() => 'EMPTY'));
    const newHeights = heights.map(row => row.map(() => 0));
    const newAttributes = attributes.map(row => row.map(() => ({})));
    setCells(newCells);
    setHeights(newHeights);
    setAttributes(newAttributes);
    setCurrentHeight(0);
    pushHistory(newCells, newHeights, newAttributes);
  }

  /**
   * Copies cell.
   */
  function copyCell() {
    const target = selectedCell || hoveredCell;
    if (!target || !inBounds(cells, target.x, target.y)) return;
    setCopiedCell({
      tile: cells[target.y][target.x],
      height: heights[target.y]?.[target.x] ?? 0,
      attr: attributes[target.y]?.[target.x] ? { ...attributes[target.y][target.x] } : {},
    });
    toast.info(`Copied cell (${target.x}, ${target.y})`);
  }

  /**
   * Executes paste cell.
   */
  function pasteCell() {
    if (!copiedCell) return;
    const target = hoveredCell || selectedCell;
    if (!target || !inBounds(cells, target.x, target.y)) return;
    const newCells = cells.map((row, ry) =>
      ry === target.y ? row.map((c, cx) => (cx === target.x ? copiedCell.tile : c)) : row
    );
    const newHeights = heights.map((row, ry) =>
      ry === target.y ? row.map((h, cx) => (cx === target.x ? copiedCell.height : h)) : row
    );
    const newAttrs = attributes.map((row, ry) =>
      ry === target.y ? row.map((a, cx) => (cx === target.x ? { ...copiedCell.attr } : a)) : row
    );
    setCells(newCells);
    setHeights(newHeights);
    setAttributes(newAttrs);
    pushHistory(newCells, newHeights, newAttrs);
    toast.info(`Pasted cell at (${target.x}, ${target.y})`);
  }

  return {
    copiedCell,
    paintCell,
    paintHeightCell,
    paintHeightLine,
    paintLine,
    eraseLine,
    eraseCell,
    fillCell,
    paintRect,
    pickCell,
    resizeMap,
    clearMap,
    copyCell,
    pasteCell,
  };
}
