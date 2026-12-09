/**
 * Compatible Modular Character Overlay PNG Generator (`96x128` · 4x4 grid = `384x512`)
 *
 * Generates transparent RGBA sprite sheets aligned to the exact cell dimensions,
 * directions (`S`, `W`, `E`, `N`), and 4-frame walk/idle bob offsets of
 * `emberfall-haven` characters (`soraia.json` / `rig_96x128_4dir`), so every
 * overlay passes `checkOverlayCompatibility` and composites cleanly in
 * CharacterBuilderTool and the WebGL2 SpriteLayerStack runtime.
 */
import zlib from 'node:zlib';

const CELL_W = 96;
const CELL_H = 128;
const COLS = 4;
const ROWS = 4;
const SHEET_W = CELL_W * COLS; // 384
const SHEET_H = CELL_H * ROWS; // 512

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createCanvas() {
  const buf = Buffer.alloc(SHEET_W * SHEET_H * 4, 0);
  const setPx = (x, y, r, g, b, a = 255) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= SHEET_W || iy >= SHEET_H) return;
    const off = (iy * SHEET_W + ix) * 4;
    buf[off] = r;
    buf[off + 1] = g;
    buf[off + 2] = b;
    buf[off + 3] = a;
  };
  const rect = (x0, y0, w, h, color) => {
    const [r, g, b, a = 255] = color;
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        setPx(x0 + dx, y0 + dy, r, g, b, a);
      }
    }
  };
  const ellipse = (cx, cy, rx, ry, color) => {
    const [r, g, b, a = 255] = color;
    for (let dy = -ry; dy <= ry; dy++) {
      for (let dx = -rx; dx <= rx; dx++) {
        if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1.0) {
          setPx(cx + dx, cy + dy, r, g, b, a);
        }
      }
    }
  };
  return { buf, rect, ellipse };
}

/**
 * Generates a 384x512 RGBA PNG overlay sheet for a given modular slot + style.
 * @param {string} slot - canonical layer slot id ('hair'|'eyes'|'outfit'|'hat'|'back'|'weapon'|'aura')
 * @param {string} style - style identifier
 * @param {object} palette - { main: [r,g,b], accent: [r,g,b], outline?: [r,g,b] }
 */
export function generateOverlaySheet(slot, style, palette = {}) {
  const { buf, rect, ellipse } = createCanvas();
  const main = palette.main || [235, 235, 240, 255];
  const accent = palette.accent || [255, 210, 96, 255];
  const outline = palette.outline || [28, 24, 38, 230];
  const dirs = ['S', 'W', 'E', 'N'];

  for (let row = 0; row < ROWS; row++) {
    const dir = dirs[row];
    for (let col = 0; col < COLS; col++) {
      const ox = col * CELL_W;
      const oy = row * CELL_H;
      const bob = col % 2 === 1 ? -2 : 0;
      const sway = col === 1 ? -2 : col === 3 ? 2 : 0;
      const cx = ox + 48;
      const headY = oy + 36 + bob;
      const torsoY = oy + 62 + bob;

      if (slot === 'hair') {
        if (style === 'crest') {
          ellipse(cx, headY - 8, 18, 12, outline);
          ellipse(cx, headY - 8, 16, 10, main);
          rect(cx - 4, headY - 24, 8, 10, accent);
          if (dir !== 'N') {
            rect(cx - 16, headY - 4, 5, 14, main);
            rect(cx + 11, headY - 4, 5, 14, main);
          } else {
            rect(cx - 15, headY - 4, 30, 18, main);
          }
        } else if (style === 'flowing') {
          ellipse(cx, headY - 6, 19, 13, outline);
          ellipse(cx, headY - 6, 17, 11, main);
          rect(cx - 17 + sway * 0.5, headY, 8, 28, main);
          rect(cx + 9 + sway * 0.5, headY, 8, 28, main);
          if (dir === 'N') rect(cx - 15, headY, 30, 30, main);
        } else {
          ellipse(cx, headY - 7, 18, 11, outline);
          ellipse(cx, headY - 7, 16, 9, main);
          rect(cx - 16, headY - 2, 6, 16, main);
          rect(cx + 10, headY - 2, 6, 16, main);
        }
      } else if (slot === 'eyes' && dir !== 'N') {
        const shift = dir === 'W' ? -5 : dir === 'E' ? 5 : 0;
        rect(cx - 9 + shift, headY + 2, 5, 5, outline);
        rect(cx - 8 + shift, headY + 3, 3, 3, main);
        rect(cx + 4 + shift, headY + 2, 5, 5, outline);
        rect(cx + 5 + shift, headY + 3, 3, 3, main);
      } else if (slot === 'outfit') {
        rect(cx - 16, torsoY, 32, 34, outline);
        rect(cx - 14, torsoY + 2, 28, 30, main);
        rect(cx - 14, torsoY + 14, 28, 5, accent);
        if (style === 'paladin') {
          rect(cx - 20, torsoY, 8, 10, accent);
          rect(cx + 12, torsoY, 8, 10, accent);
        } else if (style === 'scholar') {
          rect(cx - 4, torsoY + 2, 8, 28, accent);
        }
      } else if (slot === 'hat') {
        if (style === 'circlet') {
          rect(cx - 16, headY - 12, 32, 5, outline);
          rect(cx - 14, headY - 11, 28, 3, main);
          ellipse(cx, headY - 12, 4, 4, accent);
        } else {
          ellipse(cx, headY - 10, 21, 14, outline);
          ellipse(cx, headY - 10, 19, 12, main);
          rect(cx - 18, headY - 4, 36, 5, accent);
        }
      } else if (slot === 'back') {
        if (style === 'wings') {
          ellipse(cx - 22, torsoY + 6 + bob, 12, 18, main);
          ellipse(cx + 22, torsoY + 6 + bob, 12, 18, main);
          ellipse(cx - 20, torsoY + 6 + bob, 7, 12, accent);
          ellipse(cx + 20, torsoY + 6 + bob, 7, 12, accent);
        } else {
          rect(cx - 19 + sway, torsoY + 2, 38, 40, outline);
          rect(cx - 17 + sway, torsoY + 4, 34, 36, main);
          rect(cx - 17 + sway, torsoY + 34, 34, 5, accent);
        }
      } else if (slot === 'weapon') {
        const wx = dir === 'W' ? cx - 24 : cx + 20;
        if (style === 'lantern') {
          rect(wx - 2, torsoY - 4, 4, 26, outline);
          rect(wx - 6, torsoY + 14, 12, 14, outline);
          rect(wx - 4, torsoY + 16, 8, 10, accent);
        } else {
          rect(wx - 2, torsoY - 18, 5, 36, outline);
          rect(wx - 1, torsoY - 16, 3, 32, main);
          rect(wx - 6, torsoY + 10, 13, 4, accent);
        }
      } else if (slot === 'aura') {
        const pulse = col % 2 === 0 ? 34 : 38;
        for (let a = 0; a < 24; a++) {
          const ang = (a / 24) * Math.PI * 2 + col * 0.25;
          const ax = cx + Math.cos(ang) * pulse;
          const ay = torsoY + 14 + Math.sin(ang) * (pulse * 0.55);
          ellipse(ax, ay, 3, 3, [main[0], main[1], main[2], 145]);
        }
      }
    }
  }

  return encodeRgbaPng(SHEET_W, SHEET_H, buf);
}
