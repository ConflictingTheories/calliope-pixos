/**
 * Registers pixel-art screen transition effects.
 */
import {
  bayerTest,
  createRng,
  drawPixelLine,
  drawPixelRect,
  drawPixelRing,
  parseHexColor,
  plotPixel,
} from './PixelVfxBuffer.js';
import { makeEffect } from './vfxHelpers.js';

/**
 * Registers pixel-art screen transition effects.
 * @param {Function} registerTransition
 */
export function registerVfxTransitions(registerTransition) {
  // ============================================================================
  // PIXEL-ART SCREEN TRANSITIONS (Cutscenes, Map Portals, Battle Entry)
  // ============================================================================

  registerTransition('bayer_fade', {
    label: 'Bayer Dither Fade',
    description: 'Crisp 4x4 ordered Bayer matrix pixel dissolve.',
    defaultDuration: 0.6,
    /** Creates the value. @param {{ duration?: number, color?: string, direction?: any }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const duration = opts.duration ?? 0.6;
      const col = parseHexColor(opts.color || '#090d1a', 255);
      const dir = opts.direction === 'in' ? 'in' : 'out';
      return makeEffect({
        duration,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          const threshold = dir === 'out' ? t : 1 - t;
          for (let y = 0; y < frame.h; y++) {
            for (let x = 0; x < frame.w; x++) {
              if (bayerTest(x, y, threshold)) plotPixel(frame, x, y, col);
            }
          }
        },
      });
    },
  });

  registerTransition('iris_wipe', {
    label: 'Pixel Iris Wipe',
    description: 'Retro circular pixel iris closing or opening around a focus point.',
    defaultDuration: 0.65,
    /** Creates the value. @param {{ duration?: number, color?: string, direction?: any, x?: number, y?: number }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const duration = opts.duration ?? 0.65;
      const col = parseHexColor(opts.color || '#090d1a', 255);
      const dir = opts.direction === 'in' ? 'in' : 'out';
      return makeEffect({
        duration,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          const cx = opts.x ?? frame.w / 2;
          const cy = opts.y ?? frame.h / 2;
          const maxR = Math.hypot(frame.w, frame.h) * 0.6;
          const radius = dir === 'out' ? maxR * (1 - t) : maxR * t;
          const r2 = radius * radius;
          for (let y = 0; y < frame.h; y++) {
            const dy = y - cy;
            for (let x = 0; x < frame.w; x++) {
              const dx = x - cx;
              if (dx * dx + dy * dy > r2) plotPixel(frame, x, y, col);
            }
          }
        },
      });
    },
  });

  registerTransition('scanline_wipe', {
    label: 'Scanline Venetian Wipe',
    description: 'Alternating horizontal pixel bars sweeping across the viewport.',
    defaultDuration: 0.55,
    /** Creates the value. @param {{ duration?: number, color?: string, bandHeight?: number, direction?: any }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const duration = opts.duration ?? 0.55;
      const col = parseHexColor(opts.color || '#090d1a', 255);
      const band = Math.max(2, opts.bandHeight ?? 6);
      const dir = opts.direction === 'in' ? 'in' : 'out';
      return makeEffect({
        duration,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          const p = dir === 'out' ? t : 1 - t;
          const reach = Math.round(frame.w * p);
          for (let y = 0; y < frame.h; y++) {
            const even = Math.floor(y / band) % 2 === 0;
            for (let x = 0; x < frame.w; x++) {
              if (even ? x < reach : x >= frame.w - reach) {
                plotPixel(frame, x, y, col);
              }
            }
          }
        },
      });
    },
  });

  registerTransition('battle_shatter', {
    label: 'JRPG Battle Shatter',
    description: 'Encounter flash followed by diagonal pixel slice sweep.',
    defaultDuration: 0.7,
    /** Creates the value. @param {{ duration?: number, color?: string }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const duration = opts.duration ?? 0.7;
      const flash = parseHexColor('#ffffff', 220);
      const dark = parseHexColor(opts.color || '#090d1a', 255);
      const glow = parseHexColor('#7dd3fc', 180);
      return makeEffect({
        duration,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          if (t < 0.25) {
            const ft = 1 - t / 0.25;
            for (let y = 0; y < frame.h; y++) {
              for (let x = 0; x < frame.w; x++) {
                if (bayerTest(x, y, ft * 0.9)) plotPixel(frame, x, y, flash, glow);
              }
            }
            return;
          }
          const st = (t - 0.25) / 0.75;
          const diagMax = frame.w + frame.h;
          for (let y = 0; y < frame.h; y++) {
            for (let x = 0; x < frame.w; x++) {
              const band = ((x + y) % 24) / 24;
              if (band < st || (x + y) / diagMax < st * 0.85) {
                plotPixel(frame, x, y, dark);
              }
            }
          }
        },
      });
    },
  });

  registerTransition('pixelate_dissolve', {
    label: 'Mosaic Block Dissolve',
    description: 'Chunky 4x4 pixel blocks snapping in from the edges.',
    defaultDuration: 0.6,
    /** Creates the value. @param {{ duration?: number, color?: string, blockSize?: number, direction?: any }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const duration = opts.duration ?? 0.6;
      const col = parseHexColor(opts.color || '#090d1a', 255);
      const block = Math.max(2, opts.blockSize ?? 6);
      const dir = opts.direction === 'in' ? 'in' : 'out';
      return makeEffect({
        duration,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          const p = dir === 'out' ? t : 1 - t;
          for (let by = 0; by < frame.h; by += block) {
            for (let bx = 0; bx < frame.w; bx += block) {
              const hash = Math.sin(bx * 12.9898 + by * 78.233) * 43758.5453;
              const thresh = hash - Math.floor(hash);
              if (p > thresh) {
                drawPixelRect(frame, bx, by, block, block, col);
              }
            }
          }
        },
      });
    },
  });

  registerTransition('radial_flash', {
    label: 'Radial Cutaway Flash',
    description: 'Concentric shockwave rings and white-hot pulse for skill cutaways.',
    defaultDuration: 0.5,
    /** Creates the value. @param {{ duration?: number, color?: string }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const duration = opts.duration ?? 0.5;
      const white = parseHexColor('#ffffff', 255);
      const tint = parseHexColor(opts.color || '#38bdf8', 220);
      const glow = parseHexColor(opts.color || '#38bdf8', 200);
      return makeEffect({
        duration,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          const cx = frame.w / 2;
          const cy = frame.h / 2;
          const r = t * Math.hypot(cx, cy) * 1.1;
          drawPixelRing(frame, cx, cy, r, r, white, glow, 2);
          if (r > 10) drawPixelRing(frame, cx, cy, r - 8, r - 8, tint, glow, 1);
        },
      });
    },
  });

  registerTransition('dimension_crack', {
    label: 'Dimension Crack Shatter',
    description:
      'Jagged luminous fissures fracturing across the viewport before shattering into darkness.',
    defaultDuration: 0.8,
    /** Creates the value. @param {{ duration?: number, color?: string }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const duration = opts.duration ?? 0.8;
      const white = parseHexColor('#ffffff', 255);
      const rift = parseHexColor(opts.color || '#38bdf8', 240);
      const dark = parseHexColor('#050712', 255);
      const glow = parseHexColor('#a855f7', 210);
      return makeEffect({
        duration,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          const cx = frame.w / 2;
          const cy = frame.h / 2;
          if (t < 0.45) {
            const ct = t / 0.45;
            const reach = ct * Math.hypot(cx, cy);
            for (let i = 0; i < 6; i++) {
              const a = (i / 6) * Math.PI * 2 + 0.25;
              const mx = cx + Math.cos(a) * reach * 0.5 + Math.sin(i * 3.1) * 6;
              const my = cy + Math.sin(a) * reach * 0.5 + Math.cos(i * 2.7) * 5;
              const ex = cx + Math.cos(a) * reach;
              const ey = cy + Math.sin(a) * reach;
              drawPixelLine(frame, cx, cy, mx, my, white, glow, 2);
              drawPixelLine(frame, mx, my, ex, ey, rift, glow, 1);
            }
            return;
          }
          const st = (t - 0.45) / 0.55;
          for (let y = 0; y < frame.h; y++) {
            for (let x = 0; x < frame.w; x++) {
              const shard = (((x * 3 + y * 5) ^ (x - y)) & 31) / 31;
              if (st > shard * 0.85) plotPixel(frame, x, y, dark);
            }
          }
        },
      });
    },
  });

  registerTransition('white_out', {
    label: 'Celestial White-Out',
    description: 'Blinding summon flash dissolving the screen to pure white light.',
    defaultDuration: 0.65,
    /** Creates the value. @param {{ duration?: number, color?: string, direction?: any }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const duration = opts.duration ?? 0.65;
      const col = parseHexColor(opts.color || '#ffffff', 255);
      const glow = parseHexColor('#fef08a', 200);
      const dir = opts.direction === 'in' ? 'in' : 'out';
      return makeEffect({
        duration,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          const threshold = dir === 'out' ? t : 1 - t;
          for (let y = 0; y < frame.h; y++) {
            for (let x = 0; x < frame.w; x++) {
              if (bayerTest(x, y, threshold)) plotPixel(frame, x, y, col, glow);
            }
          }
        },
      });
    },
  });

  registerTransition('clock_wipe', {
    label: 'Clock Wiper',
    description: 'Angular sweep like a clock hand wiping the screen away.',
    defaultDuration: 0.6,
    /** Creates the value. @param {{ duration?: number, color?: string, direction?: any, x?: number, y?: number }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const duration = opts.duration ?? 0.6;
      const col = parseHexColor(opts.color || '#090d1a', 255);
      const dir = opts.direction === 'in' ? 'in' : 'out';
      return makeEffect({
        duration,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          const p = dir === 'out' ? t : 1 - t;
          const ox = opts.x ?? frame.w / 2;
          const oy = opts.y ?? frame.h / 2;
          const sweep = p * Math.PI * 2;
          for (let y = 0; y < frame.h; y++) {
            for (let x = 0; x < frame.w; x++) {
              let a = Math.atan2(y - oy, x - ox);
              if (a < 0) a += Math.PI * 2;
              if (a <= sweep) plotPixel(frame, x, y, col);
            }
          }
        },
      });
    },
  });

  registerTransition('vortex_swirl', {
    label: 'Vortex Swirl',
    description: 'Spiral pixel vortex sucking the frame into a spinning point.',
    defaultDuration: 0.75,
    /** Creates the value. @param {{ duration?: number, color?: string, accent?: any, direction?: any, [key: string]: any }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const duration = opts.duration ?? 0.75;
      const col = parseHexColor(opts.color || '#090d1a', 255);
      const accent = parseHexColor(opts.accent || '#38bdf8', 200);
      const dir = opts.direction === 'in' ? 'in' : 'out';
      return makeEffect({
        duration,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          const p = dir === 'out' ? t : 1 - t;
          const cx = opts.x ?? frame.w / 2;
          const cy = opts.y ?? frame.h / 2;
          const maxR = Math.hypot(frame.w, frame.h) * 0.6;
          for (let y = 0; y < frame.h; y++) {
            for (let x = 0; x < frame.w; x++) {
              const dx = x - cx;
              const dy = y - cy;
              const dist = Math.hypot(dx, dy);
              const ang = Math.atan2(dy, dx);
              const spiral = (ang / (Math.PI * 2) + dist / maxR) % 1;
              if (spiral < p * 1.1) {
                plotPixel(frame, x, y, spiral > p * 0.9 ? accent : col);
              }
            }
          }
        },
      });
    },
  });

  registerTransition('glitch_tear', {
    label: 'Glitch Tear',
    description: 'Horizontal scanline bands tear and shear apart with chromatic offset.',
    defaultDuration: 0.65,
    /** Creates the value. @param {{ duration?: number, color?: string, accent?: any, seed?: any }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const duration = opts.duration ?? 0.65;
      const col = parseHexColor(opts.color || '#090d1a', 255);
      const accent = parseHexColor(opts.accent || '#f43f5e', 190);
      const rng = createRng(opts.seed ?? 9090);
      const bands = Array.from({ length: 14 }, () => ({
        y: Math.floor(rng() * 180),
        h: 2 + Math.floor(rng() * 6),
        shift: Math.round((rng() - 0.5) * 30),
        delay: rng() * 0.6,
      }));
      return makeEffect({
        duration,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          for (const b of bands) {
            const lt = (t - b.delay) / (1 - b.delay);
            if (lt < 0) continue;
            const y0 = ((b.y % frame.h) + frame.h) % frame.h;
            for (let y = y0; y < Math.min(frame.h, y0 + b.h); y++) {
              for (let x = 0; x < frame.w; x++) {
                if (lt > 0.3) plotPixel(frame, x, y, col);
                if (lt > 0.6 && (x + b.shift) % 9 === 0) plotPixel(frame, x, y, accent);
              }
            }
          }
        },
      });
    },
  });

  /** Returns the available transition category list for editor pickers. @returns {string[]} */
}
