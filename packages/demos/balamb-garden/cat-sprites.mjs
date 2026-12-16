/**
 * High-Detail Cute Pixel-Art Feline Spritesheet & Portrait Generator
 * Pure Node / Zero Native Dependencies
 *
 * Variants:
 *  - 'tuxedo'       : Female Tuxedo Cat (midnight coat, snowy mask/bib/socks, emerald eyes, rose-pink bow & gold bell)
 *  - 'orange_tabby' : Male Orange Tabby Cat (sunlit marmalade coat, cinnamon mackerel stripes & forehead "M", amber eyes, teal bandana & bell)
 *
 * Sheet layout: 288 x 576 (6 columns x 12 rows of 48 x 48 pixel-art cells):
 *  Row  0 : walk South
 *  Row  1 : walk West
 *  Row  2 : walk East
 *  Row  3 : walk North
 *  Row  4 : idle (sitting, breathing, ear flick, slow blink)
 *  Row  5 : sleep (curled croissant, crescent eyes, floating z Z)
 *  Row  6 : groom (sitting, paw lick + behind-ear wash)
 *  Row  7 : stretch (big stretch bow, arched back, yawn)
 *  Row  8 : pounce (wiggle crouch -> mid-air leap -> soft landing)
 *  Row  9 : happy (joyful purr hop, ^ ^ eyes, floating pink hearts)
 *  Row 10 : meow (chin up, open mouth, floating golden music note)
 *  Row 11 : belly_roll (upside-down tummy & wiggling pink toe-bean paws)
 */

import { encodePng } from './art-renderer.mjs';

const CELL = 48;
const COLS = 6;
const ROWS = 12;

const PALETTES = {
  tuxedo: {
    id: 'tuxedo_cat',
    title: 'Midnight Tuxedo Kitty',
    outline: [23, 17, 36, 255],
    coatDark: [22, 21, 35, 255],
    coatMid: [37, 37, 58, 255],
    coatLight: [57, 59, 89, 255],
    coatHi: [84, 88, 126, 255],
    stripeDark: [15, 14, 24, 255],
    whiteShadow: [198, 206, 228, 255],
    whiteMid: [236, 241, 252, 255],
    whiteHi: [255, 255, 255, 255],
    earPinkDark: [212, 128, 152, 255],
    earPink: [246, 170, 194, 255],
    nose: [244, 134, 162, 255],
    mouth: [164, 82, 108, 255],
    blush: [248, 154, 184, 200],
    toeBean: [246, 148, 176, 255],
    eyeDark: [11, 78, 58, 255],
    eyeMid: [34, 188, 134, 255],
    eyeHi: [142, 248, 206, 255],
    collarDark: [188, 58, 104, 255],
    collarMain: [236, 94, 142, 255],
    collarHi: [255, 162, 196, 255],
    bellDark: [194, 136, 26, 255],
    bellGold: [255, 218, 92, 255],
    bellHi: [255, 248, 196, 255],
    isTuxedo: true,
    isFeminine: true,
  },
  orange_tabby: {
    id: 'orange_tabby_cat',
    title: 'Marmalade Tabby Kitty',
    outline: [49, 22, 10, 255],
    coatDark: [152, 62, 18, 255],
    coatMid: [204, 98, 28, 255],
    coatLight: [238, 138, 46, 255],
    coatHi: [252, 182, 84, 255],
    stripeDark: [122, 44, 10, 255],
    whiteShadow: [216, 188, 154, 255],
    whiteMid: [248, 232, 204, 255],
    whiteHi: [255, 248, 232, 255],
    earPinkDark: [218, 126, 124, 255],
    earPink: [248, 168, 162, 255],
    nose: [236, 120, 126, 255],
    mouth: [152, 68, 52, 255],
    blush: [252, 136, 128, 195],
    toeBean: [246, 144, 156, 255],
    eyeDark: [108, 54, 6, 255],
    eyeMid: [216, 138, 22, 255],
    eyeHi: [255, 228, 104, 255],
    collarDark: [24, 86, 114, 255],
    collarMain: [48, 152, 188, 255],
    collarHi: [122, 212, 236, 255],
    bellDark: [184, 126, 24, 255],
    bellGold: [255, 214, 82, 255],
    bellHi: [255, 246, 186, 255],
    isTuxedo: false,
    isFeminine: false,
  },
};

// ---------------------------------------------------------------------------
// Pixel Buffer Helpers
// ---------------------------------------------------------------------------
/**
 * Creates buf.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @returns {{ width: any, height: any, data: Uint8ClampedArray }}
 */
function createBuf(width, height) {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

/**
 * Sets px.
 * @param {Uint8Array|ArrayBuffer} buf - Buf.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {number} c - C.
 */
function setPx(buf, x, y, c) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || ix >= buf.width || iy < 0 || iy >= buf.height || !c || (c[3] ?? 255) <= 0) return;
  const idx = (iy * buf.width + ix) * 4;
  const a = (c[3] ?? 255) / 255;
  if (a >= 0.99 || buf.data[idx + 3] === 0) {
    buf.data[idx] = c[0];
    buf.data[idx + 1] = c[1];
    buf.data[idx + 2] = c[2];
    buf.data[idx + 3] = c[3] ?? 255;
    return;
  }
  const inv = 1 - a;
  buf.data[idx] = Math.round(buf.data[idx] * inv + c[0] * a);
  buf.data[idx + 1] = Math.round(buf.data[idx + 1] * inv + c[1] * a);
  buf.data[idx + 2] = Math.round(buf.data[idx + 2] * inv + c[2] * a);
  buf.data[idx + 3] = Math.min(255, Math.round(buf.data[idx + 3] + (c[3] ?? 255) * (1 - buf.data[idx + 3] / 255)));
}

/**
 * Gets alpha.
 * @param {Uint8Array|ArrayBuffer} buf - Buf.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @returns {number}
 */
function getAlpha(buf, x, y) {
  if (x < 0 || x >= buf.width || y < 0 || y >= buf.height) return 0;
  return buf.data[(y * buf.width + x) * 4 + 3];
}

/**
 * Handles fill ellipse fn.
 * @param {Uint8Array|ArrayBuffer} buf - Buf.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @param {number} rx - Rx.
 * @param {number} ry - Ry.
 * @param {Function} colorFn - Color fn.
 */
function fillEllipseFn(buf, cx, cy, rx, ry, colorFn) {
  const minX = Math.floor(cx - rx - 1);
  const maxX = Math.ceil(cx + rx + 1);
  const minY = Math.floor(cy - ry - 1);
  const maxY = Math.ceil(cy + ry + 1);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      const d = dx * dx + dy * dy;
      if (d <= 1.0) {
        const col = typeof colorFn === 'function' ? colorFn(x, y, dx, dy, d) : colorFn;
        if (col) setPx(buf, x, y, col);
      }
    }
  }
}

/**
 * Draws rounded rect.
 * @param {Uint8Array|ArrayBuffer} buf - Buf.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {number} w - W.
 * @param {number} h - H.
 * @param {string} color - Color.
 */
function drawRoundedRect(buf, x, y, w, h, color) {
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const corner =
        (px === 0 && py === 0) ||
        (px === w - 1 && py === 0) ||
        (px === 0 && py === h - 1) ||
        (px === w - 1 && py === h - 1);
      if (w >= 4 && h >= 4 && corner) continue;
      setPx(buf, x + px, y + py, color);
    }
  }
}

/**
 * Draws thick curve.
 * @param {Uint8Array|ArrayBuffer} buf - Buf.
 * @param {Array} points - Points.
 * @param {number} radius - Radius.
 * @param {Function} colorFn - Color fn.
 */
function drawThickCurve(buf, points, radius, colorFn) {
  const steps = Math.max(12, points.length * 10);
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    let px = 0;
    let py = 0;
    if (points.length === 3) {
      const u = 1 - t;
      px = u * u * points[0][0] + 2 * u * t * points[1][0] + t * t * points[2][0];
      py = u * u * points[0][1] + 2 * u * t * points[1][1] + t * t * points[2][1];
    } else {
      const seg = Math.min(points.length - 2, Math.floor(t * (points.length - 1)));
      const lt = t * (points.length - 1) - seg;
      px = points[seg][0] + (points[seg + 1][0] - points[seg][0]) * lt;
      py = points[seg][1] + (points[seg + 1][1] - points[seg][1]) * lt;
    }
    const r = typeof radius === 'function' ? radius(t) : radius;
    const minX = Math.floor(px - r);
    const maxX = Math.ceil(px + r);
    const minY = Math.floor(py - r);
    const maxY = Math.ceil(py + r);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if ((x - px) ** 2 + (y - py) ** 2 <= r * r) {
          const c = typeof colorFn === 'function' ? colorFn(t, x - px, y - py) : colorFn;
          setPx(buf, x, y, c);
        }
      }
    }
  }
}

/**
 * Draws triangle ear.
 * @param {Uint8Array|ArrayBuffer} buf - Buf.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @param {string} dir - Dir.
 * @param {number} height - Height.
 * @param {number} halfW - Half w.
 * @param {Function} outerColorFn - Outer color fn.
 * @param {Function} innerColorFn - Inner color fn.
 */
function drawTriangleEar(buf, cx, cy, dir, height, halfW, outerColorFn, innerColorFn) {
  for (let row = 0; row < height; row++) {
    const t = row / Math.max(1, height - 1);
    const span = Math.max(1, Math.round(halfW * (0.22 + 0.78 * t)));
    const y = cy + row;
    const skew = Math.round((1 - t) * dir * 1.4);
    for (let dx = -span; dx <= span; dx++) {
      const x = cx + skew + dx;
      const inInner = row >= 2 && row <= height - 2 && Math.abs(dx) <= Math.max(0, span - 2);
      const col = inInner && innerColorFn ? innerColorFn(row, dx) : outerColorFn(row, dx);
      setPx(buf, x, y, col);
    }
  }
}

/**
 * Applies pixel outline.
 * @param {Uint8Array|ArrayBuffer} buf - Buf.
 * @param {string} outlineColor - Outline color.
 */
function applyPixelOutline(buf, outlineColor) {
  const { width, height, data } = buf;
  const copy = new Uint8ClampedArray(data);
  const alphaAt = (x, y) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return 0;
    return copy[(y * width + x) * 4 + 3];
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (alphaAt(x, y) > 0) continue;
      if (
        alphaAt(x - 1, y) > 128 ||
        alphaAt(x + 1, y) > 128 ||
        alphaAt(x, y - 1) > 128 ||
        alphaAt(x, y + 1) > 128
      ) {
        setPx(buf, x, y, outlineColor);
      }
    }
  }
}

/**
 * Handles blit shadow.
 * @param {*} dst - Dst.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @param {number} rx - Rx.
 * @param {number} ry - Ry.
 * @param {number} [alpha] - Alpha.
 */
function blitShadow(dst, cx, cy, rx, ry, alpha = 78) {
  const { width, height } = dst;
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      if (x < 0 || x >= width || y < 0 || y >= height) continue;
      const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      if (d <= 1 && getAlpha(dst, x, y) === 0) {
        setPx(dst, x, y, [14, 16, 28, Math.round(alpha * (1 - d * 0.6))]);
      }
    }
  }
}

/**
 * Handles blit cell.
 * @param {*} sheet - Sheet.
 * @param {number} cellX - Cell x.
 * @param {number} cellY - Cell y.
 * @param {*} cellBuf - Cell buf.
 */
function blitCell(sheet, cellX, cellY, cellBuf) {
  const ox = cellX * CELL;
  const oy = cellY * CELL;
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      const idx = (y * CELL + x) * 4;
      const a = cellBuf.data[idx + 3];
      if (a > 0) {
        setPx(sheet, ox + x, oy + y, [
          cellBuf.data[idx],
          cellBuf.data[idx + 1],
          cellBuf.data[idx + 2],
          a,
        ]);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Feline Fur & Marking Shading Functions
// ---------------------------------------------------------------------------
/**
 * Handles shade fur.
 * @param {Record<string, number>|number[]} pal - Pal.
 * @param {number} dx - Dx.
 * @param {number} dy - Dy.
 * @param {boolean} [isTabbyStripe] - Is tabby stripe.
 * @returns {*}
 */
function shadeFur(pal, dx, dy, isTabbyStripe = false) {
  if (isTabbyStripe) return pal.stripeDark;
  const light = -dx * 0.45 - dy * 0.55;
  if (light > 0.35) return pal.coatHi;
  if (light > 0.05) return pal.coatLight;
  if (light > -0.3) return pal.coatMid;
  return pal.coatDark;
}

/**
 * Handles shade white.
 * @param {Record<string, number>|number[]} pal - Pal.
 * @param {number} dx - Dx.
 * @param {number} dy - Dy.
 * @returns {*}
 */
function shadeWhite(pal, dx, dy) {
  const light = -dx * 0.35 - dy * 0.55;
  if (light > 0.18) return pal.whiteHi;
  if (light > -0.3) return pal.whiteMid;
  return pal.whiteShadow;
}

/**
 * Draws tail curve.
 * @param {Uint8Array|ArrayBuffer} buf - Buf.
 * @param {Record<string, number>|number[]} pal - Pal.
 * @param {Array} points - Points.
 * @param {number} [rBase] - R base.
 */
function drawTailCurve(buf, pal, points, rBase = 2.4) {
  drawThickCurve(
    buf,
    points,
    t => rBase * (0.95 - 0.18 * t),
    t => {
      if (pal.isTuxedo) {
        return t > 0.72 ? pal.whiteHi : t > 0.35 ? pal.coatMid : pal.coatDark;
      }
      const band = Math.floor(t * 7) % 2 === 1;
      return band ? pal.stripeDark : pal.coatLight;
    }
  );
}

// ---------------------------------------------------------------------------
// Expressive Cat Face & Head Builder (reused cleanly across animations)
// ---------------------------------------------------------------------------
/**
 * Draws cat head.
 * @param {Uint8Array|ArrayBuffer} buf - Buf.
 * @param {Record<string, number>|number[]} pal - Pal.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @param {{ eyeMode?: string, mouthMode?: string, earTwitch?: number, facing?: string, tilt?: number }} [options] - Options object.
 */
function drawCatHead(
  buf,
  pal,
  cx,
  cy,
  {
    eyeMode = 'open', // 'open' | 'half' | 'closed' | 'happy' | 'wink' | 'lookUp'
    mouthMode = 'smile', // 'smile' | 'meow' | 'yawn'
    earTwitch = 0, // -1..1 offset on right ear
    facing = 'S', // 'S' | 'W' | 'E' | 'N'
    tilt = 0, // vertical head shift
  } = {}
) {
  const hy = cy + tilt;

  // Side view heads ('W' / 'E')
  if (facing === 'W' || facing === 'E') {
    const dir = facing === 'W' ? -1 : 1;
    // Back ear
    drawTriangleEar(
      buf,
      cx - dir * 1,
      hy - 12,
      dir,
      7,
      3.5,
      row => (row < 3 ? pal.coatLight : pal.coatMid),
      () => pal.earPinkDark
    );
    // Cranium + chubby cheek
    fillEllipseFn(buf, cx, hy, 8.2, 6.8, (x, y, dx, dy) => {
      if (!pal.isTuxedo && ((dx > -0.4 && dx < 0.2 && dy < -0.25) || (Math.abs(dy + 0.15) < 0.14 && dx * dir < 0.1))) {
        return pal.stripeDark;
      }
      const inMuzzle = dx * dir > 0.18 && dy > -0.1;
      if (inMuzzle) return shadeWhite(pal, dx, dy);
      return shadeFur(pal, dx, dy);
    });
    // Snout bump
    fillEllipseFn(buf, cx + dir * 6, hy + 2, 3.2, 2.5, (x, y, dx, dy) => shadeWhite(pal, dx, dy));
    // Front ear
    drawTriangleEar(
      buf,
      cx - dir * 3,
      hy - 11 + earTwitch,
      dir,
      7,
      3.6,
      row => (row < 3 ? pal.coatHi : pal.coatMid),
      row => (row < 5 ? pal.earPink : pal.earPinkDark)
    );
    // Cute side eye
    const ex = cx + dir * 3;
    const ey = hy - 1;
    if (eyeMode === 'closed' || eyeMode === 'happy') {
      setPx(buf, ex - 1, ey, pal.outline);
      setPx(buf, ex, ey, pal.outline);
    } else {
      setPx(buf, ex, ey - 1, pal.eyeDark);
      setPx(buf, ex + dir, ey - 1, pal.eyeDark);
      setPx(buf, ex, ey, pal.eyeMid);
      setPx(buf, ex + dir, ey, pal.eyeHi);
      setPx(buf, ex, ey - 1, pal.whiteHi);
    }
    // Nose + blush
    setPx(buf, cx + dir * 8, hy + 1, pal.nose);
    setPx(buf, cx + dir * 3, hy + 2, pal.blush);
    setPx(buf, cx + dir * 4, hy + 2, pal.blush);
    return;
  }

  // Ears
  drawTriangleEar(
    buf,
    cx - 6,
    hy - 12,
    -1,
    7,
    3.6,
    (row, dx) => (row < 2 || dx < -1 ? pal.coatHi : pal.coatMid),
    facing === 'N' ? null : row => (row < 4 ? pal.earPink : pal.earPinkDark)
  );
  drawTriangleEar(
    buf,
    cx + 6,
    hy - 12 + earTwitch,
    1,
    7,
    3.6,
    (row, dx) => (row < 2 || dx < 0 ? pal.coatHi : pal.coatMid),
    facing === 'N' ? null : row => (row < 4 ? pal.earPink : pal.earPinkDark)
  );

  // Head oval
  fillEllipseFn(buf, cx, hy, 9.5, 7.4, (x, y, dx, dy) => {
    const lx = x - cx;
    const ly = y - hy;
    if (facing === 'N') {
      if (!pal.isTuxedo && ((Math.abs(lx) <= 1 && ly <= 0) || (Math.abs(ly + 1) <= 1 && Math.abs(lx) >= 4))) {
        return pal.stripeDark;
      }
      return shadeFur(pal, dx, dy);
    }
    if (pal.isTuxedo) {
      // Classic inverted-V snowy tuxedo mask over lower cheeks & muzzle!
      const inSnowMask = ly > -1 && Math.abs(lx) <= Math.min(8, (ly + 2) * 1.45);
      if (inSnowMask) return shadeWhite(pal, dx, dy);
      return shadeFur(pal, dx, dy);
    }
    // Orange tabby M forehead marking + cheek stripes + cream muzzle!
    const inForeheadM =
      ly >= -5 &&
      ly <= -2 &&
      (Math.abs(lx) === 0 || Math.abs(lx) === 3 || (ly === -4 && Math.abs(lx) <= 3));
    const inCheekStripe = (ly === 0 || ly === 2) && Math.abs(lx) >= 6;
    const inCreamMuzzle = ly >= 1 && Math.abs(lx) <= 4.5 && dx * dx * 0.4 + (dy - 0.35) ** 2 < 0.45;
    if (inCreamMuzzle) return shadeWhite(pal, dx, dy);
    return shadeFur(pal, dx, dy, inForeheadM || inCheekStripe);
  });

  if (facing === 'N') return;

  // Big Sparkling Anime Pixel Eyes (S / front)
  const ey = eyeMode === 'lookUp' ? hy - 2 : hy - 1;
  const drawEye = (ex, side, mode) => {
    if (mode === 'happy') {
      setPx(buf, ex - 1, ey, pal.outline);
      setPx(buf, ex, ey - 1, pal.outline);
      setPx(buf, ex + 1, ey, pal.outline);
      return;
    }
    if (mode === 'closed') {
      setPx(buf, ex - 1, ey + 1, pal.outline);
      setPx(buf, ex, ey + 1, pal.outline);
      setPx(buf, ex + 1, ey + 1, pal.outline);
      return;
    }
    if (mode === 'half') {
      setPx(buf, ex - 1, ey, pal.outline);
      setPx(buf, ex, ey, pal.outline);
      setPx(buf, ex + 1, ey, pal.outline);
      setPx(buf, ex - 1, ey + 1, pal.eyeMid);
      setPx(buf, ex, ey + 1, pal.eyeHi);
      setPx(buf, ex + 1, ey + 1, pal.eyeMid);
      return;
    }
    // Full 3x3 expressive glowing iris + catchlights
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const col = dy === -1 ? pal.eyeDark : dy === 1 ? pal.eyeHi : pal.eyeMid;
        setPx(buf, ex + dx, ey + dy, col);
      }
    }
    // Crisp specular sparkles
    setPx(buf, ex - 1, ey - 1, pal.whiteHi);
    setPx(buf, ex + 1, ey + 1, pal.whiteHi);
    // Feminine curved upper eyelash wing for tuxedo cat
    if (pal.isFeminine) {
      setPx(buf, ex + side * 2, ey - 1, pal.outline);
      setPx(buf, ex + side * 2, ey - 2, pal.coatLight);
    }
  };

  drawEye(cx - 4, -1, eyeMode);
  drawEye(cx + 4, 1, eyeMode === 'wink' ? 'happy' : eyeMode);

  // Rosy cheek blush
  setPx(buf, cx - 6, ey + 2, pal.blush);
  setPx(buf, cx - 7, ey + 2, pal.blush);
  setPx(buf, cx + 6, ey + 2, pal.blush);
  setPx(buf, cx + 7, ey + 2, pal.blush);

  // Tiny pink nose + expressive :3 / meow mouth
  setPx(buf, cx - 1, ey + 2, pal.nose);
  setPx(buf, cx, ey + 2, pal.nose);
  setPx(buf, cx + 1, ey + 2, pal.nose);

  if (mouthMode === 'meow' || mouthMode === 'yawn') {
    const mh = mouthMode === 'yawn' ? 3 : 2;
    for (let my = 0; my < mh; my++) {
      setPx(buf, cx - 1, ey + 3 + my, pal.earPinkDark);
      setPx(buf, cx, ey + 3 + my, pal.nose);
      setPx(buf, cx + 1, ey + 3 + my, pal.earPinkDark);
    }
  } else {
    setPx(buf, cx - 1, ey + 3, pal.mouth);
    setPx(buf, cx + 1, ey + 3, pal.mouth);
    setPx(buf, cx - 2, ey + 2, pal.mouth);
    setPx(buf, cx + 2, ey + 2, pal.mouth);
  }
}

/**
 * Collar + Bow / Bandana + Bell.
 * @param {Uint8Array|ArrayBuffer} buf - Buf.
 * @param {Record<string, number>|number[]} pal - Pal.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @param {number} [bellOffsetX] - Bell offset x.
 * @param {string} [facing] - Facing.
 */
function drawCollar(buf, pal, cx, cy, bellOffsetX = 0, facing = 'S') {
  if (facing === 'N') {
    drawRoundedRect(buf, cx - 5, cy, 10, 2, pal.collarMain);
    return;
  }
  if (facing === 'W' || facing === 'E') {
    const dir = facing === 'W' ? -1 : 1;
    drawRoundedRect(buf, cx - 4, cy, 8, 2, pal.collarMain);
    setPx(buf, cx + dir * 3 + bellOffsetX, cy + 2, pal.bellGold);
    setPx(buf, cx + dir * 3 + bellOffsetX, cy + 3, pal.bellDark);
    return;
  }
  for (let x = -5; x <= 5; x++) {
    setPx(buf, cx + x, cy, x % 3 === 0 ? pal.collarHi : pal.collarMain);
    setPx(buf, cx + x, cy + 1, pal.collarDark);
  }
  if (pal.isFeminine) {
    // Cute rose-pink side bow!
    setPx(buf, cx + 4, cy - 1, pal.collarHi);
    setPx(buf, cx + 5, cy - 1, pal.collarMain);
    setPx(buf, cx + 5, cy + 1, pal.collarDark);
    setPx(buf, cx + 6, cy, pal.collarMain);
  } else {
    // Cozy triangular bandana knot
    setPx(buf, cx - 1, cy + 2, pal.collarMain);
    setPx(buf, cx, cy + 2, pal.collarHi);
    setPx(buf, cx + 1, cy + 2, pal.collarMain);
    setPx(buf, cx, cy + 3, pal.collarDark);
  }
  // Golden bell
  setPx(buf, cx + bellOffsetX, cy + 2, pal.bellHi);
  setPx(buf, cx + bellOffsetX + 1, cy + 2, pal.bellGold);
  setPx(buf, cx + bellOffsetX, cy + 3, pal.bellGold);
  setPx(buf, cx + bellOffsetX + 1, cy + 3, pal.bellDark);
}

// ---------------------------------------------------------------------------
// Floating Cute Pixel VFX Overlays (drawn cleanly AFTER body outline)
// ---------------------------------------------------------------------------
/**
 * Draws heart.
 * @param {Uint8Array|ArrayBuffer} buf - Buf.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @param {number} [scale] - Scale.
 */
function drawHeart(buf, cx, cy, scale = 1) {
  const cOuter = [232, 62, 118, 255];
  const cHi = [255, 174, 204, 255];
  const shape = [
    '.##.##.',
    '#######',
    '#######',
    '.#####.',
    '..###..',
    '...#...',
  ];
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (shape[r][c] === '#') {
        const col = r <= 1 && c <= 2 ? cHi : cOuter;
        setPx(buf, cx + (c - 3) * scale, cy + (r - 3) * scale, col);
      }
    }
  }
}

/**
 * Draws music note.
 * @param {Uint8Array|ArrayBuffer} buf - Buf.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 */
function drawMusicNote(buf, cx, cy) {
  const gold = [255, 224, 92, 255];
  const edge = [164, 96, 16, 255];
  const pts = [
    [2, 0], [3, 0], [4, 0],
    [2, 1], [4, 1],
    [2, 2],
    [2, 3],
    [0, 3], [1, 3], [2, 3],
    [0, 4], [1, 4],
  ];
  for (const [dx, dy] of pts) {
    setPx(buf, cx + dx - 1, cy + dy + 1, edge);
    setPx(buf, cx + dx, cy + dy, gold);
  }
}

/**
 * Draws sleep z.
 * @param {Uint8Array|ArrayBuffer} buf - Buf.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @param {boolean} [big] - Big.
 */
function drawSleepZ(buf, cx, cy, big = false) {
  const col = [245, 240, 255, 255];
  const rim = [42, 56, 108, 255];
  const rows = big
    ? ['####', '..#.', '.#..', '####']
    : ['###', '.#.', '###'];
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r].length; c++) {
      if (rows[r][c] === '#') {
        setPx(buf, cx + c + 1, cy + r + 1, rim);
        setPx(buf, cx + c, cy + r, col);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 12 Distinct Choreographed Cell Renderers
// ---------------------------------------------------------------------------
/**
 * Renders walk cell.
 * @param {Record<string, number>|number[]} pal - Pal.
 * @param {string} dir - Dir.
 * @param {number} frame - Frame.
 * @returns {*}
 */
function renderWalkCell(pal, dir, frame) {
  const buf = createBuf(CELL, CELL);
  const cx = 24;
  const phase = (frame / 6) * Math.PI * 2;
  const bob = Math.round(Math.sin(phase * 2) * 1.1);
  const legA = Math.round(Math.sin(phase) * 2.5);
  const legB = -legA;
  const tailSway = Math.sin(phase) * 3.5;

  if (dir === 'S' || dir === 'N') {
    if (dir === 'N') {
      // Back torso first, upright waving tail overlay
      fillEllipseFn(buf, cx, 31 + bob, 8.2, 8.2, (x, y, dx, dy) => {
        if (y > 36 + bob) return shadeWhite(pal, dx, dy);
        return shadeFur(pal, dx, dy, !pal.isTuxedo && Math.abs(y - (30 + bob)) <= 1);
      });
      // Paws stepping
      drawRoundedRect(buf, cx - 5, 36 + Math.max(0, legA), 4, 4, pal.whiteMid);
      drawRoundedRect(buf, cx + 1, 36 + Math.max(0, legB), 4, 4, pal.whiteMid);
      drawCatHead(buf, pal, cx, 20 + bob, { facing: 'N' });
      drawCollar(buf, pal, cx, 26 + bob, 0, 'N');
      drawTailCurve(buf, pal, [
        [cx, 35 + bob],
        [cx + tailSway, 27 + bob],
        [cx + tailSway * 1.3, 18 + bob],
      ]);
    } else {
      // South view: swaying tail behind rump, torso, snowy chest, stepping paws, adorable head
      drawTailCurve(buf, pal, [
        [cx + 3, 35 + bob],
        [cx + 11 + tailSway * 0.6, 30 + bob],
        [cx + 13 + tailSway, 22 + bob],
      ]);
      // Hind legs peek
      drawRoundedRect(buf, cx - 7, 35 + Math.min(0, legB), 4, 5, pal.whiteShadow);
      drawRoundedRect(buf, cx + 3, 35 + Math.min(0, legA), 4, 5, pal.whiteShadow);
      // Plump torso + fluffy white bib
      fillEllipseFn(buf, cx, 31 + bob, 7.8, 7.6, (x, y, dx, dy) => {
        const lx = x - cx;
        const inBib = Math.abs(lx) <= 4.2 && y <= 36 + bob;
        if (inBib) return shadeWhite(pal, dx, dy);
        return shadeFur(pal, dx, dy, !pal.isTuxedo && Math.abs(lx) >= 5 && (y % 3 === 0));
      });
      // Cute front mittens alternating stride
      drawRoundedRect(buf, cx - 5, 35 + Math.max(-1, Math.round(legA * 0.7)), 4, 5, pal.whiteHi);
      drawRoundedRect(buf, cx + 1, 35 + Math.max(-1, Math.round(legB * 0.7)), 4, 5, pal.whiteHi);
      drawCatHead(buf, pal, cx, 19 + bob, { facing: 'S', earTwitch: frame === 2 ? -1 : 0 });
      drawCollar(buf, pal, cx, 25 + bob, Math.round(Math.sin(phase)), 'S');
    }
  } else {
    // Side trot ('W' or 'E')
    const flip = dir === 'W' ? -1 : 1;
    // Far legs first
    drawRoundedRect(buf, cx + flip * 5 + legB, 34, 4, 7, pal.whiteShadow);
    drawRoundedRect(buf, cx - flip * 7 + legA, 34, 4, 7, pal.whiteShadow);
    // Undulating curved tail
    drawTailCurve(buf, pal, [
      [cx - flip * 8, 30 + bob],
      [cx - flip * 14, 24 + bob + tailSway * 0.5],
      [cx - flip * 13 + tailSway * 0.4, 17 + bob],
    ]);
    // Body ellipse
    fillEllipseFn(buf, cx - flip * 1, 30 + bob, 9.6, 5.8, (x, y, dx, dy) => {
      const lx = x - cx;
      const inBelly = y >= 32 + bob || (lx * flip > 3 && y >= 28 + bob);
      if (inBelly) return shadeWhite(pal, dx, dy);
      const stripe = !pal.isTuxedo && (Math.abs(lx + flip * 2) % 4 === 0) && y < 32 + bob;
      return shadeFur(pal, dx, dy, stripe);
    });
    // Near legs
    drawRoundedRect(buf, cx + flip * 4 + legA, 34, 4, 7, pal.whiteHi);
    drawRoundedRect(buf, cx - flip * 6 + legB, 34, 4, 7, pal.whiteHi);
    drawCatHead(buf, pal, cx + flip * 7, 20 + bob, { facing: dir });
    drawCollar(buf, pal, cx + flip * 5, 26 + bob, Math.round(Math.sin(phase)), dir);
  }

  applyPixelOutline(buf, pal.outline);
  blitShadow(buf, cx, 41, 10, 3);
  return buf;
}

/**
 * Renders idle cell.
 * @param {Record<string, number>|number[]} pal - Pal.
 * @param {number} frame - Frame.
 * @returns {*}
 */
function renderIdleCell(pal, frame) {
  const buf = createBuf(CELL, CELL);
  const cx = 24;
  const breathe = frame === 2 || frame === 3 ? 1 : 0;
  const tailTipX = cx + 12 + Math.round(Math.sin((frame / 6) * Math.PI * 2) * 2.5);
  const tailTipY = 27 + (frame % 2);

  // Coiled tail wrapping politely beside hip
  drawTailCurve(buf, pal, [
    [cx + 5, 37],
    [cx + 13, 35],
    [tailTipX, tailTipY],
  ]);
  // Cute sitting haunches
  fillEllipseFn(buf, cx, 33, 8.6, 7.2, (x, y, dx, dy) => {
    const lx = x - cx;
    const inBib = Math.abs(lx) <= 4.3;
    if (inBib) return shadeWhite(pal, dx, dy);
    return shadeFur(pal, dx, dy, !pal.isTuxedo && Math.abs(lx) >= 5 && y % 3 === 0);
  });
  // Neat sitting paws together
  drawRoundedRect(buf, cx - 5, 37, 4, 4, pal.whiteHi);
  drawRoundedRect(buf, cx + 1, 37, 4, 4, pal.whiteHi);

  const eyeMode = frame === 4 ? 'half' : frame === 5 ? 'closed' : 'open';
  drawCatHead(buf, pal, cx, 20 + breathe, {
    facing: 'S',
    eyeMode,
    earTwitch: frame === 2 ? -1 : 0,
  });
  drawCollar(buf, pal, cx, 26 + breathe, 0, 'S');
  applyPixelOutline(buf, pal.outline);
  blitShadow(buf, cx, 41, 10.5, 3);
  return buf;
}

/**
 * Renders sleep cell.
 * @param {Record<string, number>|number[]} pal - Pal.
 * @param {number} frame - Frame.
 * @returns {*}
 */
function renderSleepCell(pal, frame) {
  const buf = createBuf(CELL, CELL);
  const cx = 24;
  const breath = frame >= 2 && frame <= 4 ? -1 : 0;

  // Curled croissant kitty body
  fillEllipseFn(buf, cx + 1, 34 + breath * 0.4, 11.5, 6.8 - breath * 0.3, (x, y, dx, dy) => {
    const stripe = !pal.isTuxedo && Math.abs(x - (cx + 1)) % 4 === 0 && dy < 0.25;
    if (dy > 0.45 && Math.abs(dx) < 0.5) return shadeWhite(pal, dx, dy);
    return shadeFur(pal, dx, dy, stripe);
  });
  // Wrapped tail tucked snugly over front paws
  drawTailCurve(
    buf,
    pal,
    [
      [cx + 11, 35],
      [cx + 7, 40],
      [cx - 3, 39],
    ],
    2.6
  );
  // Tucked paws
  drawRoundedRect(buf, cx - 9, 37, 4, 3, pal.whiteHi);

  drawCatHead(buf, pal, cx - 6, 29 + breath, {
    facing: 'S',
    eyeMode: 'closed',
  });
  applyPixelOutline(buf, pal.outline);
  blitShadow(buf, cx, 41, 13, 3.2);

  // Floating pixel 'z' / 'Z' dream sparkles
  const floatY = Math.round(frame * 1.4);
  if (frame % 2 === 0) drawSleepZ(buf, cx + 3, 18 - (floatY % 5), false);
  if (frame >= 2 && frame <= 5) drawSleepZ(buf, cx + 8, 12 - (frame - 2), true);
  return buf;
}

/**
 * Renders groom cell.
 * @param {Record<string, number>|number[]} pal - Pal.
 * @param {number} frame - Frame.
 * @returns {*}
 */
function renderGroomCell(pal, frame) {
  const buf = createBuf(CELL, CELL);
  const cx = 24;
  // Tail curl
  drawTailCurve(buf, pal, [
    [cx + 5, 37],
    [cx + 13, 35],
    [cx + 12, 26],
  ]);
  fillEllipseFn(buf, cx, 33, 8.5, 7.2, (x, y, dx, dy) =>
    Math.abs(x - cx) <= 4.2 ? shadeWhite(pal, dx, dy) : shadeFur(pal, dx, dy)
  );
  // Resting foot
  drawRoundedRect(buf, cx + 1, 37, 4, 4, pal.whiteHi);

  const isEarWash = frame >= 3;
  drawCatHead(buf, pal, cx + (isEarWash ? 1 : 0), 20 + (frame % 2), {
    facing: 'S',
    eyeMode: isEarWash ? 'happy' : 'closed',
    mouthMode: isEarWash ? 'smile' : 'meow',
  });
  drawCollar(buf, pal, cx, 26 + (frame % 2), 0, 'S');

  // Raised grooming paw!
  const pawX = isEarWash ? cx - 9 : cx - 4;
  const pawY = isEarWash ? 19 - (frame % 2) * 2 : 24 + (frame % 2);
  drawRoundedRect(buf, pawX, pawY, 4, 5, pal.whiteHi);
  setPx(buf, pawX + 1, pawY + 1, pal.toeBean);

  applyPixelOutline(buf, pal.outline);
  blitShadow(buf, cx, 41, 10, 3);
  return buf;
}

/**
 * Renders stretch cell.
 * @param {Record<string, number>|number[]} pal - Pal.
 * @param {number} frame - Frame.
 * @returns {*}
 */
function renderStretchCell(pal, frame) {
  const buf = createBuf(CELL, CELL);
  const cx = 24;
  // Progressive big-stretch curve (dip low at front, high arch rear!)
  const arch = frame === 0 ? 1 : frame >= 4 ? 1 : 3;
  // Question-mark tail high in the air
  drawTailCurve(buf, pal, [
    [cx + 9, 30 - arch],
    [cx + 12, 20 - arch],
    [cx + 8 + (frame % 2), 14 - arch],
  ]);
  // Rear legs tall & sturdy
  drawRoundedRect(buf, cx + 6, 33 - arch, 4, 8 + arch, pal.whiteHi);
  drawRoundedRect(buf, cx + 3, 34 - arch, 4, 7 + arch, pal.whiteShadow);
  // Arched stretched back torso
  drawThickCurve(
    buf,
    [
      [cx - 8, 36],
      [cx, 28 - arch],
      [cx + 9, 30 - arch],
    ],
    4.6,
    (t, _dx, dy) => {
      if (dy > 1.5 || t < 0.25) return pal.whiteMid;
      return pal.isTuxedo ? pal.coatMid : t * 10 % 2 > 1 ? pal.stripeDark : pal.coatLight;
    }
  );
  // Long extended front paws stretched forward!
  drawRoundedRect(buf, cx - 15, 38, 8, 3, pal.whiteHi);
  drawRoundedRect(buf, cx - 13, 39, 6, 2, pal.whiteShadow);

  drawCatHead(buf, pal, cx - 10, 29, {
    facing: 'W',
    eyeMode: frame >= 2 && frame <= 4 ? 'closed' : 'open',
    mouthMode: frame >= 2 && frame <= 4 ? 'yawn' : 'smile',
  });
  drawCollar(buf, pal, cx - 8, 34, 0, 'W');

  applyPixelOutline(buf, pal.outline);
  blitShadow(buf, cx - 2, 41, 14, 3);
  return buf;
}

/**
 * Renders pounce cell.
 * @param {Record<string, number>|number[]} pal - Pal.
 * @param {number} frame - Frame.
 * @returns {*}
 */
function renderPounceCell(pal, frame) {
  const buf = createBuf(CELL, CELL);
  const cx = 24;
  // 0-1: cute butt wiggle crouch; 2-4: mid-air joyful pounce arc; 5: soft landing
  const liftY = frame === 2 ? -5 : frame === 3 ? -9 : frame === 4 ? -4 : frame === 5 ? 1 : 2;
  const wiggleX = frame === 0 ? -1 : frame === 1 ? 1 : 0;
  const inAir = frame >= 2 && frame <= 4;

  drawTailCurve(buf, pal, [
    [cx + 6 + wiggleX, 34 + liftY],
    [cx + 13, 28 + liftY - (inAir ? 2 : 0)],
    [cx + 15 - wiggleX * 2, 22 + liftY],
  ]);

  fillEllipseFn(buf, cx, 32 + liftY, 8.2, inAir ? 6.5 : 6.2, (x, y, dx, dy) =>
    Math.abs(x - cx) <= 4 ? shadeWhite(pal, dx, dy) : shadeFur(pal, dx, dy)
  );

  if (inAir) {
    // Outstretched happy pouncing paws + cute pink toe beans!
    drawRoundedRect(buf, cx - 7, 29 + liftY, 4, 5, pal.whiteHi);
    drawRoundedRect(buf, cx + 3, 29 + liftY, 4, 5, pal.whiteHi);
    setPx(buf, cx - 6, 30 + liftY, pal.toeBean);
    setPx(buf, cx - 5, 30 + liftY, pal.toeBean);
    setPx(buf, cx + 4, 30 + liftY, pal.toeBean);
    setPx(buf, cx + 5, 30 + liftY, pal.toeBean);
    drawRoundedRect(buf, cx - 5, 37 + liftY, 4, 4, pal.whiteShadow);
    drawRoundedRect(buf, cx + 1, 37 + liftY, 4, 4, pal.whiteShadow);
  } else {
    drawRoundedRect(buf, cx - 6, 37, 4, 4, pal.whiteHi);
    drawRoundedRect(buf, cx + 2, 37, 4, 4, pal.whiteHi);
  }

  drawCatHead(buf, pal, cx, 20 + liftY + (frame <= 1 ? 2 : 0), {
    facing: 'S',
    eyeMode: inAir ? 'happy' : 'open',
    mouthMode: inAir ? 'meow' : 'smile',
  });
  drawCollar(buf, pal, cx, 26 + liftY + (frame <= 1 ? 2 : 0), 0, 'S');
  applyPixelOutline(buf, pal.outline);
  blitShadow(buf, cx, 41, inAir ? 7 : 11, inAir ? 2 : 3);

  // Little soft landing dust puffs on frame 5
  if (frame === 5) {
    fillEllipseFn(buf, cx - 10, 39, 2.2, 1.5, [238, 242, 250, 200]);
    fillEllipseFn(buf, cx + 10, 39, 2.2, 1.5, [238, 242, 250, 200]);
  }
  return buf;
}

/**
 * Renders happy cell.
 * @param {Record<string, number>|number[]} pal - Pal.
 * @param {number} frame - Frame.
 * @returns {*}
 */
function renderHappyCell(pal, frame) {
  const buf = createBuf(CELL, CELL);
  const cx = 24;
  const hop = frame === 1 || frame === 2 || frame === 4 ? -3 : 0;
  const sway = frame % 2 === 0 ? -1 : 1;

  drawTailCurve(buf, pal, [
    [cx + 4, 36 + hop],
    [cx + 11, 28 + hop],
    [cx + 12 + sway * 2, 19 + hop],
  ]);
  fillEllipseFn(buf, cx, 32 + hop, 8.2, 7.2, (x, y, dx, dy) =>
    Math.abs(x - cx) <= 4.2 ? shadeWhite(pal, dx, dy) : shadeFur(pal, dx, dy)
  );
  drawRoundedRect(buf, cx - 5, 36 + hop, 4, 4, pal.whiteHi);
  drawRoundedRect(buf, cx + 1, 36 + hop, 4, 4, pal.whiteHi);

  drawCatHead(buf, pal, cx, 19 + hop, {
    facing: 'S',
    eyeMode: 'happy',
    mouthMode: 'smile',
    earTwitch: frame % 2 === 0 ? -1 : 0,
  });
  drawCollar(buf, pal, cx, 25 + hop, sway, 'S');
  applyPixelOutline(buf, pal.outline);
  blitShadow(buf, cx, 41, hop < 0 ? 8 : 10, 3);

  // Floating pixel pink hearts!
  const hY = 9 - (frame % 3) * 2;
  drawHeart(buf, cx + 11, hY, 1);
  if (frame >= 2) drawHeart(buf, cx - 12, 13 - (frame % 2) * 2, 1);
  return buf;
}

/**
 * Renders meow cell.
 * @param {Record<string, number>|number[]} pal - Pal.
 * @param {number} frame - Frame.
 * @returns {*}
 */
function renderMeowCell(pal, frame) {
  const buf = createBuf(CELL, CELL);
  const cx = 24;
  const headLift = frame >= 1 && frame <= 4 ? -2 : 0;

  drawTailCurve(buf, pal, [
    [cx + 5, 37],
    [cx + 13, 33],
    [cx + 13, 24 - frame % 2],
  ]);
  fillEllipseFn(buf, cx, 33, 8.4, 7.2, (x, y, dx, dy) =>
    Math.abs(x - cx) <= 4.2 ? shadeWhite(pal, dx, dy) : shadeFur(pal, dx, dy)
  );
  drawRoundedRect(buf, cx - 5, 37, 4, 4, pal.whiteHi);
  drawRoundedRect(buf, cx + 1, 37, 4, 4, pal.whiteHi);

  const openMouth = frame >= 1 && frame <= 4;
  drawCatHead(buf, pal, cx, 20 + headLift, {
    facing: 'S',
    eyeMode: openMouth ? 'lookUp' : 'open',
    mouthMode: openMouth ? 'meow' : 'smile',
  });
  drawCollar(buf, pal, cx, 26 + headLift, 0, 'S');
  applyPixelOutline(buf, pal.outline);
  blitShadow(buf, cx, 41, 10, 3);

  if (openMouth) {
    drawMusicNote(buf, cx + 14, 6 - (frame % 3));
  }
  return buf;
}

/**
 * Renders belly roll cell.
 * @param {Record<string, number>|number[]} pal - Pal.
 * @param {number} frame - Frame.
 * @returns {*}
 */
function renderBellyRollCell(pal, frame) {
  const buf = createBuf(CELL, CELL);
  const cx = 24;
  const wiggle = frame % 2 === 0 ? -1 : 1;

  // Tail curling playfully off bottom
  drawTailCurve(buf, pal, [
    [cx + 9, 34],
    [cx + 15, 32 + wiggle],
    [cx + 16, 26 + wiggle * 2],
  ]);
  // Fluffy tummy-up torso
  fillEllipseFn(buf, cx + 2, 31, 10.5, 6.4, (x, y, dx, dy) => {
    if (Math.abs(dy) < 0.65 && Math.abs(dx) < 0.72) return shadeWhite(pal, dx, dy);
    return shadeFur(pal, dx, dy, !pal.isTuxedo && Math.abs(x - cx) % 4 === 0);
  });
  // Four adorable paws up in the air with PINK TOE BEANS visible!!
  const pawOffsets = [
    [cx - 3, 22 + wiggle],
    [cx + 6, 22 - wiggle],
    [cx + 2, 35 + wiggle],
    [cx + 9, 34 - wiggle],
  ];
  for (const [px, py] of pawOffsets) {
    drawRoundedRect(buf, px, py, 4, 4, pal.whiteHi);
    setPx(buf, px + 1, py + 1, pal.toeBean);
    setPx(buf, px + 2, py + 2, pal.toeBean);
  }
  // Cute upside/sideways tilted face
  drawCatHead(buf, pal, cx - 8, 28, {
    facing: 'S',
    eyeMode: frame >= 2 && frame <= 4 ? 'happy' : 'wink',
    mouthMode: 'smile',
  });
  applyPixelOutline(buf, pal.outline);
  blitShadow(buf, cx, 41, 13, 3);
  if (frame === 2 || frame === 3 || frame === 4) {
    drawHeart(buf, cx + 2, 13 - (frame % 2) * 2, 1);
  }
  return buf;
}

// ---------------------------------------------------------------------------
// High-Detail 64x64 -> 128x128 Pixel Art Portrait Generator
// ---------------------------------------------------------------------------
/**
 * Renders cat portrait buf.
 * @param {Record<string, number>|number[]} pal - Pal.
 * @returns {*}
 */
function renderCatPortraitBuf(pal) {
  const W = 64;
  const buf = createBuf(W, W);

  // Soft warm vignette backdrop matching Balamb Garden ornate UI
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (x - 32) / 36;
      const dy = (y - 32) / 36;
      const r = Math.min(1, Math.sqrt(dx * dx + dy * dy));
      const base = pal.isTuxedo ? [28, 36, 58] : [36, 30, 48];
      const glow = pal.isTuxedo ? [56, 78, 122] : [96, 62, 42];
      setPx(buf, x, y, [
        Math.round(glow[0] * (1 - r) + base[0] * r),
        Math.round(glow[1] * (1 - r) + base[1] * r),
        Math.round(glow[2] * (1 - r) + base[2] * r),
        255,
      ]);
    }
  }

  // Soft golden sparkle stars in background
  for (const [sx, sy] of [
    [10, 12],
    [53, 14],
    [8, 42],
    [55, 39],
  ]) {
    setPx(buf, sx, sy, pal.bellHi);
    setPx(buf, sx - 1, sy, pal.bellGold);
    setPx(buf, sx + 1, sy, pal.bellGold);
    setPx(buf, sx, sy - 1, pal.bellGold);
    setPx(buf, sx, sy + 1, pal.bellGold);
  }

  const fg = createBuf(W, W);
  const cx = 32;
  const cy = 32;

  // Shoulders & fluffy chest bib
  fillEllipseFn(fg, cx, 55, 19, 14, (x, y, dx, dy) => {
    const inBib = Math.abs(x - cx) <= 9.5;
    if (inBib) return shadeWhite(pal, dx, dy);
    return shadeFur(pal, dx, dy, !pal.isTuxedo && Math.abs(x - cx) >= 10 && y % 4 === 0);
  });

  // Big detailed triangular ears
  drawTriangleEar(
    fg,
    cx - 12,
    8,
    -1,
    13,
    6.8,
    (row, dx) => (row < 3 || dx < -2 ? pal.coatHi : pal.coatMid),
    row => (row < 8 ? pal.earPink : pal.earPinkDark)
  );
  drawTriangleEar(
    fg,
    cx + 12,
    8,
    1,
    13,
    6.8,
    (row, dx) => (row < 3 || dx < 0 ? pal.coatHi : pal.coatMid),
    row => (row < 8 ? pal.earPink : pal.earPinkDark)
  );

  // Plump close-up face
  fillEllipseFn(fg, cx, cy, 17.5, 13.8, (x, y, dx, dy) => {
    const lx = x - cx;
    const ly = y - cy;
    if (pal.isTuxedo) {
      const inMask = ly > -2 && Math.abs(lx) <= Math.min(14, (ly + 3.5) * 1.42);
      if (inMask) return shadeWhite(pal, dx, dy);
      return shadeFur(pal, dx, dy);
    }
    const inM =
      ly >= -10 &&
      ly <= -4 &&
      (Math.abs(lx) <= 1 || Math.abs(lx) === 6 || (ly <= -7 && Math.abs(lx) <= 6 && Math.abs(lx) >= 2));
    const inStripe = (ly === -1 || ly === 3) && Math.abs(lx) >= 11;
    const inMuzzle = ly >= 2 && Math.abs(lx) <= 9 && (lx / 9.5) ** 2 + ((ly - 6) / 6.5) ** 2 <= 1;
    if (inMuzzle) return shadeWhite(pal, dx, dy);
    return shadeFur(pal, dx, dy, inM || inStripe);
  });

  // Big shining expressive 6x6 pixel eyes
  for (const [ex, side] of [
    [cx - 7, -1],
    [cx + 7, 1],
  ]) {
    fillEllipseFn(fg, ex, cy - 1, 3.3, 3.6, (_x, _y, _dx, dy) =>
      dy < -0.35 ? pal.eyeDark : dy > 0.35 ? pal.eyeHi : pal.eyeMid
    );
    // Pupil slit/highlight
    drawRoundedRect(fg, ex - 1, cy - 2, 2, 3, pal.outline);
    setPx(fg, ex - 2, cy - 3, pal.whiteHi);
    setPx(fg, ex - 1, cy - 3, pal.whiteHi);
    setPx(fg, ex - 2, cy - 2, pal.whiteHi);
    setPx(fg, ex + 1, cy + 1, pal.whiteHi);
    if (pal.isFeminine) {
      setPx(fg, ex + side * 3, cy - 3, pal.outline);
      setPx(fg, ex + side * 4, cy - 4, pal.coatLight);
    }
  }

  // Blush, whiskers, pink nose & cute :3 mouth
  fillEllipseFn(fg, cx - 12, cy + 4, 2.2, 1.3, pal.blush);
  fillEllipseFn(fg, cx + 12, cy + 4, 2.2, 1.3, pal.blush);
  drawRoundedRect(fg, cx - 2, cy + 3, 4, 2, pal.nose);
  setPx(fg, cx - 2, cy + 6, pal.mouth);
  setPx(fg, cx - 1, cy + 6, pal.mouth);
  setPx(fg, cx + 1, cy + 6, pal.mouth);
  setPx(fg, cx + 2, cy + 6, pal.mouth);
  setPx(fg, cx, cy + 5, pal.mouth);
  setPx(fg, cx - 3, cy + 5, pal.mouth);
  setPx(fg, cx + 3, cy + 5, pal.mouth);

  // Cute pixel whiskers
  for (const wSide of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      setPx(fg, cx + wSide * (14 + i), cy + 2, pal.whiteShadow);
      setPx(fg, cx + wSide * (14 + i), cy + 5, pal.whiteShadow);
    }
  }

  // Collar + bow / bandana + golden bell
  drawRoundedRect(fg, cx - 11, 45, 22, 4, pal.collarMain);
  drawRoundedRect(fg, cx - 11, 48, 22, 1, pal.collarDark);
  if (pal.isFeminine) {
    drawRoundedRect(fg, cx + 7, 43, 4, 4, pal.collarHi);
    drawRoundedRect(fg, cx + 11, 43, 4, 4, pal.collarMain);
  } else {
    drawRoundedRect(fg, cx - 5, 49, 10, 3, pal.collarMain);
    drawRoundedRect(fg, cx - 3, 52, 6, 2, pal.collarDark);
    drawRoundedRect(fg, cx - 1, 54, 2, 1, pal.collarDark);
  }
  fillEllipseFn(fg, cx, 50, 2.8, 2.8, (_x, _y, dx, dy) =>
    dx + dy < -0.2 ? pal.bellHi : dy > 0.35 ? pal.bellDark : pal.bellGold
  );

  applyPixelOutline(fg, pal.outline);

  // Composite foreground onto backdrop, then nearest-neighbor 2x to 128x128!
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (fg.data[i + 3] > 0) {
        setPx(buf, x, y, [fg.data[i], fg.data[i + 1], fg.data[i + 2], fg.data[i + 3]]);
      }
    }
  }

  const out = createBuf(128, 128);
  for (let y = 0; y < 128; y++) {
    const sy = y >> 1;
    for (let x = 0; x < 128; x++) {
      const sx = x >> 1;
      const i = (sy * W + sx) * 4;
      setPx(out, x, y, [buf.data[i], buf.data[i + 1], buf.data[i + 2], buf.data[i + 3]]);
    }
  }
  return encodePng(128, 128, out.data);
}

// ---------------------------------------------------------------------------
// Public Sheet, Portrait & Sprite v2 Config Builders
// ---------------------------------------------------------------------------
/**
 * Handles generate cat sprite sheet.
 * @param {string} [variant] - Variant.
 * @returns {*}
 */
export function generateCatSpriteSheet(variant = 'tuxedo') {
  const pal = PALETTES[variant] || PALETTES.tuxedo;
  const sheet = createBuf(CELL * COLS, CELL * ROWS);

  for (let f = 0; f < COLS; f++) {
    blitCell(sheet, f, 0, renderWalkCell(pal, 'S', f));
    blitCell(sheet, f, 1, renderWalkCell(pal, 'W', f));
    blitCell(sheet, f, 2, renderWalkCell(pal, 'E', f));
    blitCell(sheet, f, 3, renderWalkCell(pal, 'N', f));
    blitCell(sheet, f, 4, renderIdleCell(pal, f));
    blitCell(sheet, f, 5, renderSleepCell(pal, f));
    blitCell(sheet, f, 6, renderGroomCell(pal, f));
    blitCell(sheet, f, 7, renderStretchCell(pal, f));
    blitCell(sheet, f, 8, renderPounceCell(pal, f));
    blitCell(sheet, f, 9, renderHappyCell(pal, f));
    blitCell(sheet, f, 10, renderMeowCell(pal, f));
    blitCell(sheet, f, 11, renderBellyRollCell(pal, f));
  }

  return encodePng(CELL * COLS, CELL * ROWS, sheet.data);
}

/**
 * Handles generate cat portrait.
 * @param {string} [variant] - Variant.
 * @returns {*}
 */
export function generateCatPortrait(variant = 'tuxedo') {
  const pal = PALETTES[variant] || PALETTES.tuxedo;
  return renderCatPortraitBuf(pal);
}

/**
 * Builds cat sprite config.
 * @param {string} [variant] - Variant.
 * @returns {Record<string, any>}
 */
export function buildCatSpriteConfig(variant = 'tuxedo') {
  const pal = PALETTES[variant] || PALETTES.tuxedo;
  const row = r =>
    Array.from({ length: COLS }, (_, c) => [c * CELL, r * CELL]);

  const walkFrames = {
    S: row(0),
    W: row(1),
    E: row(2),
    N: row(3),
    SE: row(0),
    SW: row(0),
    NE: row(3),
    NW: row(3),
  };

  return {
    type: 'npc',
    name: pal.title,
    src: `sprites/${pal.id}.png`,
    portraitSrc: `portraits/${pal.id}.png`,
    sheetSize: [CELL * COLS, CELL * ROWS],
    tileSize: [CELL, CELL],
    worldSize: [0.85, 0.85],
    defaultAnimation: 'idle',
    billboard: true,
    blocking: false,
    anchor: [0.5, 0.92],
    hotspotOffset: [0.5, 0.5, 0],
    drawOffset: {
      S: [-0.04, -0.04, 0],
      W: [-0.04, -0.04, 0],
      E: [-0.04, -0.04, 0],
      N: [-0.04, -0.04, 0],
    },
    directions: {
      S: row(0),
      W: row(1),
      E: row(2),
      N: row(3),
    },
    frames: walkFrames,
    animations: {
      idle: { frames: row(4), speed: 4, loop: true },
      walk: { frames: walkFrames, speed: 9, loop: true },
      run: { frames: walkFrames, speed: 14, loop: true },
      sleep: { frames: row(5), speed: 2.5, loop: true },
      groom: { frames: row(6), speed: 5, loop: true },
      stretch: { frames: row(7), speed: 5, loop: false },
      pounce: { frames: row(8), speed: 9, loop: false, events: { '2': 'cat_hop' } },
      happy: { frames: row(9), speed: 7, loop: true, events: { '1': 'cat_purr' } },
      meow: { frames: row(10), speed: 6, loop: false, events: { '2': 'cat_meow' } },
      belly_roll: { frames: row(11), speed: 5, loop: true },
    },
  };
}
