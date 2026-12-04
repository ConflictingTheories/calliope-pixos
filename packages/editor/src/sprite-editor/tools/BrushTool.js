/*
 * ---------------------------------------------------------------
 *        Pixospritz – Editor – Brush Tool
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Continuous brush drawing tool with interpolation between strokes.
 */

import BaseTool from './BaseTool.js';

export default class BrushTool extends BaseTool {
  constructor(options = {}) {
    super({
      name: 'brush',
      icon: '🖌️',
      cursor: 'crosshair',
      shortcut: 'b',
      size: 3,
      ...options,
    });
  }

  onStart(x, y, imageData, options) {
    super.onStart(x, y, imageData, options);
    const { color, width, height } = options;
    const brushPixels = this.getBrushPixels(x, y, width, height);
    return brushPixels.map(p => ({ x: p.x, y: p.y, ...color }));
  }

  onMove(x, y, imageData, options) {
    if (!this.stateMachine.matches('drawing')) return [];

    const { color, width, height } = options;

    // Interpolate from last position
    if (this.lastX !== -1 && this.lastY !== -1) {
      const linePixels = this.getLinePixels(this.lastX, this.lastY, x, y, width, height);
      this.lastX = x;
      this.lastY = y;
      const pixels = [];
      for (const p of linePixels) {
        const brushPixels = this.getBrushPixels(p.x, p.y, width, height);
        for (const bp of brushPixels) {
          pixels.push({ x: bp.x, y: bp.y, ...color });
        }
      }
      return pixels;
    }

    this.lastX = x;
    this.lastY = y;
    const brushPixels = this.getBrushPixels(x, y, width, height);
    return brushPixels.map(p => ({ x: p.x, y: p.y, ...color }));
  }

  getPreview(x, y, options) {
    const { color, width, height } = options;
    const brushPixels = this.getBrushPixels(x, y, width, height);
    return brushPixels.map(p => ({ x: p.x, y: p.y, ...color, preview: true }));
  }
}
