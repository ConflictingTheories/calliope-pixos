/*
 * ---------------------------------------------------------------
 *        Pixospritz – Editor – Eyedropper Tool
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Samples a pixel color from the image and sets it as the active
 * drawing color.
 */

import BaseTool from './BaseTool.js';

export default class EyedropperTool extends BaseTool {
  constructor(options = {}) {
    super({
      name: 'eyedropper',
      icon: '👁️',
      cursor: 'crosshair',
      shortcut: 'i',
      size: 1,
      ...options,
    });
  }

  onStart(x, y, imageData, options) {
    super.onStart(x, y, imageData, options);
    const { onColorPick } = options;
    const color = imageData ? this.getPixelColor(imageData, x, y) : { r: 0, g: 0, b: 0, a: 255 };
    if (onColorPick) {
      onColorPick(color);
    }
    return [];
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
