/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

/**
 * Geo Color IDs:
 * 0 = None / Nullified
 * 1 = Red
 * 2 = Blue
 * 3 = Green
 * 4 = Yellow
 * 5 = Purple
 * 6 = Aqua
 */
export const GEO_COLORS = {
  NONE: 0,
  RED: 1,
  BLUE: 2,
  GREEN: 3,
  YELLOW: 4,
  PURPLE: 5,
  AQUA: 6,
};

/**
 * GeoGridSystem - Manages color-grouped tile effect regions and chain reactions on a Zone.
 */
export default class GeoGridSystem {
  /**
   * @param {import('./zone.js').default} zone
   */
  constructor(zone) {
    this.zone = zone;
    const w = zone?.size?.[0] || 1;
    const h = zone?.size?.[1] || 1;
    /** @type {Uint8Array} */
    this.grid = new Uint8Array(w * h);
    /** @type {Map<string, object>} */
    this.symbols = new Map();
  }

  /**
   * Loads geoGrid and optional symbols from attributes.json data.
   * @param {object} attributesData
   */
  loadFromAttributes(attributesData) {
    if (!attributesData) return;
    const w = this.zone?.size?.[0] || 1;
    const h = this.zone?.size?.[1] || 1;
    if (this.grid.length !== w * h) {
      this.grid = new Uint8Array(w * h);
    }

    // Support 2D per-cell attribute arrays emitted by UnifiedMapEditor
    if (Array.isArray(attributesData)) {
      const colorNameToId = {
        none: 0,
        red: GEO_COLORS.RED,
        blue: GEO_COLORS.BLUE,
        green: GEO_COLORS.GREEN,
        yellow: GEO_COLORS.YELLOW,
        purple: GEO_COLORS.PURPLE,
        aqua: GEO_COLORS.AQUA,
        null: 0,
      };
      for (let j = 0; j < Math.min(h, attributesData.length); j++) {
        const row = attributesData[j];
        if (!Array.isArray(row)) continue;
        for (let i = 0; i < Math.min(w, row.length); i++) {
          const cell = row[i];
          if (!cell || typeof cell !== 'object') continue;
          const colorId =
            typeof cell.geoColor === 'number'
              ? cell.geoColor
              : (colorNameToId[String(cell.geoColor || '').toLowerCase()] ?? 0);
          this.grid[j * w + i] = colorId;
          if (cell.geoSymbol && cell.geoSymbol !== 'none') {
            this.addSymbol({
              id: `geo_sym_${i}_${j}`,
              x: (this.zone?.bounds?.[0] || 0) + i,
              y: (this.zone?.bounds?.[1] || 0) + j,
              colorId,
              effect: cell.geoSymbol,
              isNull: cell.geoSymbol === 'null',
            });
          }
          if (cell.basePanel && this.zone) {
            this.zone.basePanel = [
              (this.zone?.bounds?.[0] || 0) + i,
              (this.zone?.bounds?.[1] || 0) + j,
            ];
          }
        }
      }
      if (this.zone) {
        this.zone.geoGrid = this.grid;
        this.zone.syncGeoOverlay?.();
      }
      return;
    }

    if (Array.isArray(attributesData.geoPanels)) {
      for (let j = 0; j < Math.min(h, attributesData.geoPanels.length); j++) {
        const row = attributesData.geoPanels[j];
        if (!Array.isArray(row)) continue;
        for (let i = 0; i < Math.min(w, row.length); i++) {
          this.grid[j * w + i] = Number(row[i]) || 0;
        }
      }
    } else if (Array.isArray(attributesData.geoGrid)) {
      for (let idx = 0; idx < Math.min(this.grid.length, attributesData.geoGrid.length); idx++) {
        this.grid[idx] = Number(attributesData.geoGrid[idx]) || 0;
      }
    }

    if (Array.isArray(attributesData.geoSymbols)) {
      for (const sym of attributesData.geoSymbols) {
        this.addSymbol(sym);
      }
    }

    if (Array.isArray(attributesData.basePanel) && this.zone) {
      this.zone.basePanel = attributesData.basePanel;
    }

    if (this.zone) {
      this.zone.geoGrid = this.grid;
      this.zone.syncGeoOverlay?.();
    }
  }

  /**
   * Registers a Geo Symbol on the board.
   * @param {object} symbol - { id, x, y, colorId, effect, value, isNull }
   */
  addSymbol(symbol) {
    if (!symbol || !symbol.id) return;
    this.symbols.set(symbol.id, {
      id: symbol.id,
      x: symbol.x,
      y: symbol.y,
      colorId: Number(symbol.colorId) || 0,
      effect: symbol.effect || 'none',
      value: symbol.value ?? 50,
      isNull: Boolean(symbol.isNull || symbol.effect === 'null'),
      hp: symbol.hp ?? 1,
    });
  }

  /**
   * Removes a Geo Symbol by ID.
   * @param {string} symbolId
   */
  removeSymbol(symbolId) {
    this.symbols.delete(symbolId);
  }

  /**
   * Returns the Geo Panel color ID at world/grid (x, y).
   * @param {number} x
   * @param {number} y
   * @returns {number}
   */
  getColorAt(x, y) {
    const bx = this.zone?.bounds?.[0] || 0;
    const by = this.zone?.bounds?.[1] || 0;
    const w = this.zone?.size?.[0] || 0;
    const h = this.zone?.size?.[1] || 0;
    const gx = Math.floor(x - bx);
    const gy = Math.floor(y - by);
    if (gx < 0 || gy < 0 || gx >= w || gy >= h) return 0;
    return this.grid[gy * w + gx] || 0;
  }

  /**
   * Returns all active Geo Symbol effects applying to the panel color at (x, y).
   * @param {number} x
   * @param {number} y
   * @returns {Array<{id:string, effect:string, value:number, colorId:number}>}
   */
  getActiveEffectsAt(x, y) {
    const tileColor = this.getColorAt(x, y);
    if (tileColor === 0) return [];
    const active = [];
    for (const sym of this.symbols.values()) {
      if (sym.isNull) continue;
      const symTileColor = this.getColorAt(sym.x, sym.y);
      if (symTileColor === tileColor) {
        active.push({
          id: sym.id,
          effect: sym.effect,
          value: sym.value,
          colorId: tileColor,
        });
      }
    }
    return active;
  }

  /**
   * Resolves a cascading tile-region chain triggered when `symbolId` is triggered on `(tileX, tileY)`.
   * Performs BFS flood-fill across connected matching-color tiles, mutating them to `sym.colorId`
   * (or 0 if Null symbol), and chaining onto any other Geo Symbols standing on those panels!
   * @param {string} symbolId
   * @param {number} [tileX]
   * @param {number} [tileY]
   * @returns {{ comboCount: number, totalTiles: number, bonusGaugeDelta: number, events: Array<object> }}
   */
  resolveGeoChain(symbolId, tileX, tileY) {
    const startSym = this.symbols.get(symbolId);
    if (!startSym) {
      return { comboCount: 0, totalTiles: 0, bonusGaugeDelta: 0, events: [] };
    }

    const bx = this.zone?.bounds?.[0] || 0;
    const by = this.zone?.bounds?.[1] || 0;
    const w = this.zone?.size?.[0] || 0;
    const h = this.zone?.size?.[1] || 0;

    const events = [];
    const queue = [
      {
        symbol: startSym,
        x: tileX !== undefined ? tileX : startSym.x,
        y: tileY !== undefined ? tileY : startSym.y,
      },
    ];
    this.symbols.delete(symbolId);

    let comboCount = 0;
    let totalTiles = 0;

    while (queue.length > 0) {
      const current = queue.shift();
      const targetColor = this.getColorAt(current.x, current.y);
      if (targetColor === 0) continue;

      const newColor = current.symbol.isNull ? 0 : current.symbol.colorId;
      // If a non-null symbol is destroyed on the same color as itself, it still triggers once & clears or skips redundant loop
      if (newColor === targetColor && !current.symbol.isNull) continue;

      comboCount++;
      const gx0 = Math.floor(current.x - bx);
      const gy0 = Math.floor(current.y - by);
      const floodVisited = new Set([`${gx0},${gy0}`]);
      const floodQueue = [[gx0, gy0]];
      const changedTiles = [];

      while (floodQueue.length > 0) {
        const [cx, cy] = floodQueue.shift();
        const idx = cy * w + cx;
        if (this.grid[idx] !== targetColor) continue;

        this.grid[idx] = newColor;
        const wx = bx + cx;
        const wy = by + cy;
        changedTiles.push({ x: wx, y: wy, fromColor: targetColor, toColor: newColor });

        // Check if another Geo Symbol sits on this tile
        for (const [otherId, otherSym] of this.symbols.entries()) {
          if (Math.floor(otherSym.x) === wx && Math.floor(otherSym.y) === wy) {
            this.symbols.delete(otherId);
            queue.push({ symbol: otherSym, x: wx, y: wy });
          }
        }

        const dirs = [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ];
        for (const [nx, ny] of dirs) {
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const nKey = `${nx},${ny}`;
          if (floodVisited.has(nKey)) continue;
          if (this.grid[ny * w + nx] === targetColor) {
            floodVisited.add(nKey);
            floodQueue.push([nx, ny]);
          }
        }
      }

      totalTiles += changedTiles.length;
      events.push({
        step: comboCount,
        type: newColor === 0 ? 'geo_nullify' : 'geo_transform',
        symbolId: current.symbol.id,
        fromColor: targetColor,
        toColor: newColor,
        tiles: changedTiles,
        comboCount,
        panelDamage: comboCount * 10,
        bonusGaugeDelta: Math.max(1, Math.floor(changedTiles.length / 4)),
      });
    }

    if (this.zone) {
      this.zone.geoGrid = this.grid;
      this.zone.syncGeoOverlay?.();
    }

    let remainingColored = 0;
    if (this.grid) {
      for (let i = 0; i < this.grid.length; i++) {
        if (this.grid[i] > 0) remainingColored++;
      }
    }
    const isAllClear = comboCount > 0 && remainingColored === 0;
    const bonusGaugeDelta =
      events.reduce((acc, ev) => acc + ev.bonusGaugeDelta, 0) + (isAllClear ? 3 : 0);
    return { comboCount, totalTiles, bonusGaugeDelta, isAllClear, events };
  }
}
