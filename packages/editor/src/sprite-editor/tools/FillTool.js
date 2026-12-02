/*
 * ---------------------------------------------------------------
 *        Pixospritz – Editor – Fill Tool
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Flood-fill tool that replaces all connected pixels matching the
 * clicked color with the selected color.
 */

import BaseTool from './BaseTool.js';

export default class FillTool extends BaseTool {
  constructor(options = {}) {
    super({
      name: 'fill',
      icon: '🪣',
      cursor: 'crosshair',
      shortcut: 'f',
      size: 1,
      ...options,
    });
  }

  onStart(x, y, imageData, options) {
    super.onStart(x, y, imageData, options);
    const { color, width, height } = options;
    if (!imageData) return [];

    const target = this.getPixelColor(imageData, x, y);
    const replacement = { ...color, a: color.a !== undefined ? color.a : 255 };

    // No-op if target already matches replacement
    if (
      target.r === replacement.r &&
      target.g === replacement.g &&
      target.b === replacement.b &&
      target.a === replacement.a
    ) {
      return [];
    }

    const pixels = [];
    const visited = new Set();
    const stack = [{ x, y }];

    while (stack.length > 0) {
      const cur = stack.pop();
      const cx = cur.x;
      const cy = cur.y;
      const key = `${cx},${cy}`;
      if (visited.has(key)) continue;
      visited.add(key);

      if (cx < 0 || cx >= width || cy < 0 || cy >= height) continue;

      const c = this.getPixelColor(imageData, cx, cy);
      if (c.r === target.r && c.g === target.g && c.b === target.b && c.a === target.a) {
        pixels.push({ x: cx, y: cy, ...replacement });
        stack.push({ x: cx + 1, y: cy });
        stack.push({ x: cx - 1, y: cy });
        stack.push({ x: cx, y: cy + 1 });
        stack.push({ x: cx, y: cy - 1 });
      }
    }

    return pixels;
  }

  onMove() {
    return [];
  }

  onEnd() {
    return [];
  }

  getPreview() {
    return [];
  }
}
