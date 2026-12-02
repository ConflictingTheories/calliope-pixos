/*
 * ---------------------------------------------------------------
 *        Pixospritz – Editor – Eraser Tool
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Erases pixels to transparent. Behaves like a brush with alpha=0.
 */

import BaseTool from './BaseTool.js';

export default class EraserTool extends BaseTool {
  constructor(options = {}) {
    super({
      name: 'eraser',
      icon: '🧹',
      cursor: 'crosshair',
      shortcut: 'e',
      size: 3,
      ...options,
    });
  }

  onStart(x, y, imageData, options) {
    super.onStart(x, y, imageData, options);
    const { width, height } = options;
    const brushPixels = this.getBrushPixels(x, y, width, height);
    return brushPixels.map(p => ({ x: p.x, y: p.y, r: 0, g: 0, b: 0, a: 0 }));
  }

  onMove(x, y, imageData, options) {
    if (!this.stateMachine.matches('drawing')) return [];

    const { width, height } = options;

    if (this.lastX !== -1 && this.lastY !== -1) {
      const linePixels = this.getLinePixels(this.lastX, this.lastY, x, y, width, height);
      this.lastX = x;
      this.lastY = y;
      const pixels = [];
      for (const p of linePixels) {
        const brushPixels = this.getBrushPixels(p.x, p.y, width, height);
        for (const bp of brushPixels) {
          pixels.push({ x: bp.x, y: bp.y, r: 0, g: 0, b: 0, a: 0 });
        }
      }
      return pixels;
    }

    this.lastX = x;
    this.lastY = y;
    const brushPixels = this.getBrushPixels(x, y, width, height);
    return brushPixels.map(p => ({ x: p.x, y: p.y, r: 0, g: 0, b: 0, a: 0 }));
  }

  getPreview(x, y, options) {
    const { width, height } = options;
    const brushPixels = this.getBrushPixels(x, y, width, height);
    return brushPixels.map(p => ({ x: p.x, y: p.y, r: 0, g: 0, b: 0, a: 0, preview: true }));
  }
}
