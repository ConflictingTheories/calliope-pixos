/*
 * ---------------------------------------------------------------
 *        Pixospritz – Editor – Ellipse Tool
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Draws filled or outline ellipses/circles.
 */

import BaseTool from './BaseTool.js';

export default class EllipseTool extends BaseTool {
  constructor(options = {}) {
    super({
      name: 'ellipse',
      icon: '🟢',
      cursor: 'crosshair',
      shortcut: 'o',
      size: 1,
      ...options,
    });
  }

  onStart(x, y, imageData, options) {
    super.onStart(x, y, imageData, options);
    this.lastX = x;
    this.lastY = y;
    return [];
  }

  onMove(x, y, imageData, options) {
    if (!this.stateMachine.matches('drawing')) return [];

    const { color, width, height } = options;
    const cx = Math.round((this.lastX + x) / 2);
    const cy = Math.round((this.lastY + y) / 2);
    const rx = Math.abs(x - this.lastX) / 2;
    const ry = Math.abs(y - this.lastY) / 2;

    return this.getEllipsePixels(cx, cy, rx, ry, width, height).map(p => ({
      x: p.x,
      y: p.y,
      ...color,
    }));
  }

  onEnd(x, y, imageData, options) {
    this.stateMachine.send({ type: 'DEACTIVATE' });
    this.lastX = -1;
    this.lastY = -1;
    return [];
  }

  getPreview(x, y, options) {
    if (this.lastX === -1 || this.lastY === -1) return [];

    const { color, width, height } = options;
    const cx = Math.round((this.lastX + x) / 2);
    const cy = Math.round((this.lastY + y) / 2);
    const rx = Math.abs(x - this.lastX) / 2;
    const ry = Math.abs(y - this.lastY) / 2;

    return this.getEllipsePixels(cx, cy, rx, ry, width, height).map(p => ({
      x: p.x,
      y: p.y,
      ...color,
      preview: true,
    }));
  }

  /**
   * Generate ellipse pixels using the midpoint ellipse algorithm.
   * @protected
   */
  getEllipsePixels(cx, cy, rx, ry, width, height) {
    const pixels = [];
    const setPixel = (px, py) => {
      if (px >= 0 && px < width && py >= 0 && py < height) {
        pixels.push({ x: px, y: py });
      }
    };

    rx = Math.max(rx, 0.5);
    ry = Math.max(ry, 0.5);

    const dx = Math.round(rx);
    const dy = Math.round(ry);

    // Midpoint ellipse algorithm
    let x = 0;
    let y = dy;
    let dx2 = 1;
    let dy2 = 1;
    let dxStop = dx * dx;
    let dyStop = dy * dy;
    let err = dxStop - dxStop * dy + dyStop / 4;

    while (dxStop * x < dyStop * y) {
      setPixel(cx + x, cy + y);
      setPixel(cx - x, cy + y);
      setPixel(cx + x, cy - y);
      setPixel(cx - x, cy - y);
      if (err < 0) {
        x++;
        dx2 += 2 * dxStop;
        err += dx2;
      } else {
        x++;
        y--;
        dx2 += 2 * dxStop;
        dy2 -= 2 * dyStop;
        err += dx2 - dy2;
      }
    }

    err = dyStop - dyStop * dx + dxStop / 4;
    x = dx;
    y = 0;
    while (dyStop * y < dxStop * x) {
      setPixel(cx + x, cy + y);
      setPixel(cx - x, cy + y);
      setPixel(cx + x, cy - y);
      setPixel(cx - x, cy - y);
      if (err < 0) {
        y++;
        dy2 += 2 * dyStop;
        err += dy2;
      } else {
        x--;
        y++;
        dy2 += 2 * dyStop;
        dx2 -= 2 * dxStop;
        err += dy2 - dx2;
      }
    }

    return pixels;
  }
}
