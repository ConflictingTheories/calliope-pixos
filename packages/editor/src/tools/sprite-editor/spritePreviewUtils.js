export const DIRECTIONS = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'];
/**
 * Gets anim frames.
 * @param {*} anim - Anim.
 * @param {string} dir - Dir.
 * @returns {Array<any>}
 */
export const getAnimFrames = (anim, dir) => {
  if (!anim || !anim.frames) return [];
  if (Array.isArray(anim.frames)) return anim.frames;
  if (dir && Array.isArray(anim.frames[dir])) return anim.frames[dir];
  const firstArr = Object.values(anim.frames).find(Array.isArray);
  return firstArr || [];
};

export const DIRECTION_LABEL = {
  S: 'South',
  SW: 'South-West',
  W: 'West',
  NW: 'North-West',
  N: 'North',
  NE: 'North-East',
  E: 'East',
  SE: 'South-East',
};

/**
 * Clamps int.
 * @param {*} value - Value.
 * @param {number} min - Min.
 * @param {number} max - Max.
 * @returns {number}
 */
export const clampInt = (value, min, max) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.trunc(n)));
};

/**
 * Paints checker.
 * @param {CanvasRenderingContext2D} ctx - Ctx.
 * @param {number} w - W.
 * @param {number} h - H.
 * @param {number} [cell] - Cell.
 */
export function paintChecker(ctx, w, h, cell = 8) {
  for (let y = 0; y < h; y += cell) {
    for (let x = 0; x < w; x += cell) {
      ctx.fillStyle = (x / cell + y / cell) % 2 === 0 ? '#1b1f2a' : '#232a38';
      ctx.fillRect(x, y, cell, cell);
    }
  }
}

/**
 * Draw a single cropped frame (and optional onion-skin previous frame) into a canvas.
 * @param {HTMLCanvasElement} canvas - Canvas.
 * @param {*} image - Image.
 * @param {number} frame - Frame.
 * @param {*} tile - Tile.
 * @param {number} boxScale - Box scale.
 * @param {*} anchor - Anchor.
 * @param {*} [onionFrame] - Onion frame.
 */
export function drawFramePreview(canvas, image, frame, tile, boxScale, anchor, onionFrame = null) {
  if (!canvas) return;
  const size = canvas.width;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, size, size);
  paintChecker(ctx, size, size, 10);
  if (!image || !frame || !tile) return;
  const [tw, th] = tile;

  const available = size * 0.82 * (boxScale || 1);
  const fit = Math.min(available / tw, available / th);
  const dw = tw * fit;
  const dh = th * fit;
  const maxShiftX = (size - dw) / 2;
  const maxShiftY = (size - dh) / 2;
  const shiftX = Math.max(-maxShiftX, Math.min(maxShiftX, (anchor?.[0] || 0) * fit));
  const shiftY = Math.max(-maxShiftY, Math.min(maxShiftY, (anchor?.[1] || 0) * fit));
  const ox = (size - dw) / 2 + shiftX;
  const oy = (size - dh) / 2 + shiftY;

  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.moveTo(size * 0.12, size * 0.86);
  ctx.lineTo(size * 0.88, size * 0.86);
  ctx.stroke();

  const paintOne = (f, alpha) => {
    const fx = Array.isArray(f) ? f[0] : f?.x;
    const fy = Array.isArray(f) ? f[1] : f?.y;
    if (!Number.isFinite(fx) || !Number.isFinite(fy)) return;
    const srcX = Math.max(0, Math.min(image.naturalWidth - 1, Math.floor(fx)));
    const srcY = Math.max(0, Math.min(image.naturalHeight - 1, Math.floor(fy)));
    const srcW = Math.max(1, Math.min(tw, image.naturalWidth - srcX));
    const srcH = Math.max(1, Math.min(th, image.naturalHeight - srcY));
    const aspect = srcW / srcH;
    const drawW = aspect >= dw / dh ? dw : dh * aspect;
    const drawH = aspect >= dw / dh ? dw / aspect : dh;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(
      image,
      srcX,
      srcY,
      srcW,
      srcH,
      ox + (dw - drawW) / 2,
      oy + (dh - drawH) / 2,
      drawW,
      drawH
    );
    ctx.restore();
  };

  if (onionFrame) paintOne(onionFrame, 0.28);
  paintOne(frame, 1);
}
