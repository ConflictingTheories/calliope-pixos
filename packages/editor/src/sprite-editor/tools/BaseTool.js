/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Base Tool (State Machine)
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025 Kyle Derby MacInnis
 *
 * Base class for sprite editor tools.  Replaces the implicit
 * `isDrawing` / `lastX` / `lastY` boolean state with an explicit
 * `createBooleanMachine`-based state machine:
 *
 *   idle  --(onStart)-->  drawing  --(onEnd)-->  idle
 *
 * Subclasses implement onStart/onMove/onEnd/getPreview and can
 * read `this.stateMachine.state` ('idle' | 'drawing') and
 * `this.stateMachine.context` for extended data.
 */

import { createBooleanMachine } from '../shared/state-machine.js';

export default class BaseTool {
  constructor(options = {}) {
    this.name = options.name || 'tool';
    this.icon = options.icon || '?';
    this.cursor = options.cursor || 'default';
    this.shortcut = options.shortcut || null;
    this.size = options.size || 1;
    this.isDrawing = false; // kept for backward compatibility with subclasses
    this.lastX = -1;
    this.lastY = -1;

    // Explicit state machine: idle <-> drawing
    this.stateMachine = createBooleanMachine({
      idleState: 'idle',
      activeState: 'drawing',
    });

    // Keep the boolean in sync with the machine for subclasses
    // that still read this.isDrawing directly.
    this.stateMachine.on(notification => {
      this.isDrawing = notification.state === 'drawing';
    });
  }

  /**
   * Called when the user begins a stroke at (x, y).
   * @param {number} x
   * @param {number} y
   * @param {*} imageData
   * @param {Object} options
   * @returns {Array} pixel changes to apply
   */
  onStart(x, y, imageData, options) {
    // Default: enter drawing state, record start point
    this.stateMachine.send({ type: 'ACTIVATE' });
    this.lastX = x;
    this.lastY = y;
    return [];
  }

  /**
   * Called when the user moves the cursor during a stroke.
   * @param {number} x
   * @param {number} y
   * @param {*} imageData
   * @param {Object} options
   * @returns {Array} pixel changes to apply
   */
  onMove(x, y, imageData, options) {
    if (!this.stateMachine.matches('drawing')) return [];
    return [];
  }

  /**
   * Called when the user ends a stroke at (x, y).
   * @param {number} x
   * @param {number} y
   * @param {*} imageData
   * @param {Object} options
   * @returns {Array} pixel changes to apply
   */
  onEnd(x, y, imageData, options) {
    this.stateMachine.send({ type: 'DEACTIVATE' });
    this.lastX = -1;
    this.lastY = -1;
    return [];
  }

  /**
   * Get preview pixels for the cursor at (x, y) without committing.
   * @param {number} x
   * @param {number} y
   * @param {Object} options
   * @returns {Array} preview pixel changes
   */
  getPreview(x, y, options) {
    return [];
  }

  /**
   * Build a line of pixels from (x0, y0) to (x1, y1) using Bresenham.
   * @protected
   */
  getLinePixels(x0, y0, x1, y1, width, height) {
    const pixels = [];
    let dx = Math.abs(x1 - x0);
    let dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    let x = x0;
    let y = y0;
    while (true) {
      pixels.push({ x, y });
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
    return pixels;
  }

  /**
   * Build brush pixels around (x, y).
   * @protected
   */
  getBrushPixels(x, y, width, height) {
    const pixels = [];
    const radius = Math.max(1, Math.floor(this.size / 2));
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy <= radius * radius) {
          pixels.push({ x: x + dx, y: y + dy });
        }
      }
    }
    return pixels;
  }

  /**
   * Read a pixel color from image data.
   * @protected
   */
  getPixelColor(imageData, x, y) {
    if (!imageData) return { r: 0, g: 0, b: 0, a: 0 };
    const idx = (y * imageData.width + x) * 4;
    if (idx < 0 || idx + 3 >= imageData.data.length) {
      return { r: 0, g: 0, b: 0, a: 0 };
    }
    return {
      r: imageData.data[idx],
      g: imageData.data[idx + 1],
      b: imageData.data[idx + 2],
      a: imageData.data[idx + 3],
    };
  }
}
