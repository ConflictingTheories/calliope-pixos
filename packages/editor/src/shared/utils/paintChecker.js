const CHECKER_DARK = '#1b1f2a';
const CHECKER_LIGHT = '#232a38';

/**
 * Draws a transparency checkerboard in canvas pixel coordinates.
 * @param {CanvasRenderingContext2D} ctx - 2D canvas context.
 * @param {number} width - Width in pixels.
 * @param {number} height - Height in pixels.
 * @param {number} [cell=8] - Checker cell size in pixels.
 */
export function paintChecker(ctx, width, height, cell = 8) {
  for (let y = 0; y < height; y += cell) {
    for (let x = 0; x < width; x += cell) {
      ctx.fillStyle = (x / cell + y / cell) % 2 === 0 ? CHECKER_DARK : CHECKER_LIGHT;
      ctx.fillRect(x, y, cell, cell);
    }
  }
}
