/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – MapViewport
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * (P3-02) Testable map camera: world<->screen transforms,
 * pointer-to-grid, zoom/pan, DPR handling, and selection state.
 * Extracted from UnifiedMapEditor.jsx; no React, no GL.
 */

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8;

export class MapViewport {
  /**
   * @param {{tileSize?: number, dpr?: number}} [options]
   */
  constructor(options = {}) {
    this.tileSize = options.tileSize ?? 32;
    this.dpr = options.dpr ?? (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    this.cameraX = 0; // world px offset of the viewport origin
    this.cameraY = 0;
    this.zoom = 1;
  }

  /**
   * Sets dpr.
   * @param {*} dpr - Dpr.
   */
  setDpr(dpr) {
    this.dpr = Math.max(1, dpr || 1);
  }

  /**
   * Pan by screen pixels.
   * @param {number} dxPx - Dx px.
   * @param {number} dyPx - Dy px.
   */
  panBy(dxPx, dyPx) {
    this.cameraX += dxPx / this.zoom;
    this.cameraY += dyPx / this.zoom;
  }

  /**
   * Zoom around a screen point (keeps the point under the cursor).
   * @param {*} screenX - Screen x.
   * @param {*} screenY - Screen y.
   * @param {number} factor - Factor.
   */
  zoomAt(screenX, screenY, factor) {
    const before = this.screenToWorld(screenX, screenY);
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, this.zoom * factor));
    const after = this.screenToWorld(screenX, screenY);
    this.cameraX += before.x - after.x;
    this.cameraY += before.y - after.y;
  }

  /**
   * Sets zoom.
   * @param {number} z - Z.
   */
  setZoom(z) {
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
  }

  /**
   * Screen CSS px -> world px.
   * @param {number} sx - Sx.
   * @param {number} sy - Sy.
   * @returns {{ x: any, y: any }}
   */
  screenToWorld(sx, sy) {
    return { x: sx / this.zoom + this.cameraX, y: sy / this.zoom + this.cameraY };
  }

  /**
   * World px -> screen CSS px.
   * @param {number} wx - Wx.
   * @param {number} wy - Wy.
   * @returns {{ x: number, y: number }}
   */
  worldToScreen(wx, wy) {
    return { x: (wx - this.cameraX) * this.zoom, y: (wy - this.cameraY) * this.zoom };
  }

  /**
   * Screen CSS px -> grid cell (P3-05 picking primitive: O(1) inverse transform).
   * @param {number} sx - Sx.
   * @param {number} sy - Sy.
   * @returns {{ x: number, y: number }}
   */
  screenToCell(sx, sy) {
    const w = this.screenToWorld(sx, sy);
    return {
      x: Math.floor(w.x / this.tileSize),
      y: Math.floor(w.y / this.tileSize),
    };
  }

  /**
   * Grid cell -> world px of the cell origin.
   * @param {number} cx - Cx.
   * @param {number} cy - Cy.
   * @returns {{ x: number, y: number }}
   */
  cellToWorld(cx, cy) {
    return { x: cx * this.tileSize, y: cy * this.tileSize };
  }

  /**
   * Canvas backing-store size for a CSS size (DPR aware).
   * @param {number} cssWidth - CSS width.
   * @param {number} cssHeight - CSS height.
   * @returns {{ width: number, height: number }}
   */
  backingSize(cssWidth, cssHeight) {
    return {
      width: Math.round(cssWidth * this.dpr),
      height: Math.round(cssHeight * this.dpr),
    };
  }

  /**
   * Visible world rect for culling (P3-04).
   * @param {number} cssWidth - CSS width.
   * @param {number} cssHeight - CSS height.
   * @returns {{ x0: any, y0: any, x1: any, y1: any }}
   */
  visibleWorldRect(cssWidth, cssHeight) {
    const tl = this.screenToWorld(0, 0);
    const br = this.screenToWorld(cssWidth, cssHeight);
    return { x0: tl.x, y0: tl.y, x1: br.x, y1: br.y };
  }

  /**
   * Handles snapshot.
   * @returns {Record<string, any>}
   */
  snapshot() {
    return {
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      zoom: this.zoom,
      dpr: this.dpr,
      tileSize: this.tileSize,
    };
  }

  /**
   * Handles restore.
   * @param {number} s - S.
   */
  restore(s) {
    this.cameraX = s.cameraX;
    this.cameraY = s.cameraY;
    this.zoom = s.zoom;
    this.dpr = s.dpr;
    this.tileSize = s.tileSize;
  }
}

/** Rectangular cell selection with union/intersection helpers. */
export class MapSelection {
  /**
   * Creates a new MapSelection instance.
   */
  constructor() {
    this.cells = new Set(); // "x,y"
    this.anchor = null;
  }

  /**
   * Handles key.
   * @param {number} x - X.
   * @param {number} y - Y.
   * @returns {string}
   */
  static key(x, y) {
    return `${x},${y}`;
  }

  /**
   * Sets single.
   * @param {number} x - X.
   * @param {number} y - Y.
   */
  setSingle(x, y) {
    this.cells = new Set([MapSelection.key(x, y)]);
    this.anchor = { x, y };
  }

  /**
   * Drag-rectangle from the anchor (or given origin) to (x, y).
   * @param {number} x0 - X0.
   * @param {number} y0 - Y0.
   * @param {number} x1 - X1.
   * @param {number} y1 - Y1.
   */
  setRect(x0, y0, x1, y1) {
    const [ax, bx] = x0 <= x1 ? [x0, x1] : [x1, x0];
    const [ay, by] = y0 <= y1 ? [y0, y1] : [y1, y0];
    this.cells = new Set();
    for (let y = ay; y <= by; y++) {
      for (let x = ax; x <= bx; x++) this.cells.add(MapSelection.key(x, y));
    }
    this.anchor = { x: x0, y: y0 };
  }

  /**
   * Toggles the value.
   * @param {number} x - X.
   * @param {number} y - Y.
   */
  toggle(x, y) {
    const k = MapSelection.key(x, y);
    if (this.cells.has(k)) this.cells.delete(k);
    else this.cells.add(k);
  }

  /**
   * Checks whether the value.
   * @param {number} x - X.
   * @param {number} y - Y.
   * @returns {boolean}
   */
  has(x, y) {
    return this.cells.has(MapSelection.key(x, y));
  }

  /**
   * Clears the current state.
   */
  clear() {
    this.cells.clear();
    this.anchor = null;
  }

  /**
   * Handles size.
   * @returns {*}
   */
  get size() {
    return this.cells.size;
  }

  /** @returns {Array<{x:number,y:number}>} */
  toList() {
    return [...this.cells].map(k => {
      const [x, y] = k.split(',').map(Number);
      return { x, y };
    });
  }

  /**
   * Bounding box or null when empty.
   * @returns {Object|null}
   */
  bounds() {
    if (this.cells.size === 0) return null;
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const { x, y } of this.toList()) {
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
    return { x0, y0, x1, y1 };
  }
}
