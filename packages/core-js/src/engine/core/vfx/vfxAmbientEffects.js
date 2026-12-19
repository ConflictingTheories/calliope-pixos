/**
 * Registers expanded ambient, elemental, and status pixel VFX.
 */
import {
  bayerTest,
  createRng,
  drawPixelCircle,
  drawPixelLine,
  drawPixelRect,
  drawPixelRing,
  drawPixelSparkle,
  parseHexColor,
  plotPixel,
} from './PixelVfxBuffer.js';
import { makeEffect, makePalette, resolvePalette, scaleAlpha } from './vfxHelpers.js';

/**
 * Registers expanded ambient, elemental, and status pixel VFX.
 * @param {Function} registerPixelVfx
 */
export function registerAmbientVfxEffects(registerPixelVfx) {
  // ============================================================================
  // AMBIENT, ELEMENTAL & STATUS EFFECTS (Expanded Library)
  // ============================================================================

  registerPixelVfx('splash', {
    category: 'elements',
    label: 'Water Splash',
    description: 'Arcing droplet spray with a widening ripple and shimmering foam.',
    defaultDuration: 0.6,
    /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[], seed?: any }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 140, y: opts.y ?? 62 };
      const duration = opts.duration ?? 0.6;
      const [white, foam, deep] = makePalette(
        resolvePalette(['#f0f9ff', '#bae6fd', '#0284c7'], opts.palette)
      );
      const glow = parseHexColor('#7dd3fc', 150);
      const rng = createRng(opts.seed ?? 1717);
      const drops = Array.from({ length: 16 }, () => ({
        a: -Math.PI * 0.15 - rng() * Math.PI * 0.7,
        spd: 22 + rng() * 30,
        size: rng() > 0.6 ? 2 : 1,
      }));
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          const { x, y } = origin;
          if (layer === 'back') {
            drawPixelRing(frame, x, y + 3, 5 + t * 26, (5 + t * 26) * 0.35, foam, glow, 1);
            return;
          }
          for (const d of drops) {
            const vx = Math.cos(d.a) * d.spd;
            const vy = Math.sin(d.a) * d.spd;
            const px = x + vx * t;
            const py = y + vy * t + 60 * t * t;
            if (py > y + 6) continue;
            drawPixelRect(frame, px, py, d.size, d.size, t < 0.5 ? white : foam, glow);
          }
          if (t > 0.4) {
            const st = (t - 0.4) / 0.6;
            drawPixelCircle(frame, x, y + 3, Math.max(0, Math.round((1 - st) * 4)), deep);
          }
        },
      });
    },
  });

  registerPixelVfx('smoke_plume', {
    category: 'environment',
    label: 'Smoke Plume',
    description: 'Billowing dithered smoke column with rising grey puffs.',
    defaultDuration: 1.0,
    /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[], seed?: any }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 140, y: opts.y ?? 62 };
      const duration = opts.duration ?? 1.0;
      const [dark, mid, light] = makePalette(
        resolvePalette(['#334155', '#64748b', '#cbd5e1'], opts.palette)
      );
      const rng = createRng(opts.seed ?? 1818);
      const puffs = Array.from({ length: 18 }, () => ({
        ox: (rng() - 0.5) * 22,
        rise: 20 + rng() * 34,
        delay: rng() * 0.4,
        r: 2 + Math.round(rng() * 3),
      }));
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          const { x, y } = origin;
          for (const p of puffs) {
            const lt = (t - p.delay) / (1 - p.delay);
            if (lt < 0 || lt > 1) continue;
            const px = x + p.ox + Math.sin(lt * 4 + p.ox) * 5;
            const py = y - lt * p.rise;
            const col = lt < 0.4 ? light : lt < 0.75 ? mid : dark;
            drawPixelCircle(frame, px, py, Math.max(0, Math.round(p.r * (1 - lt * 0.5))), col);
          }
        },
      });
    },
  });

  registerPixelVfx('snow', {
    category: 'environment',
    label: 'Drifting Snow',
    description: 'Ambient looping snowfall with gentle sway and sparkling flakes.',
    defaultDuration: 1.4,
    /** Creates the value. @param {{ duration?: number, palette?: Record<string, number>|number[], seed?: any, loop?: boolean }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const duration = opts.duration ?? 1.4;
      const [flake, sparkle] = makePalette(resolvePalette(['#f8fafc', '#bae6fd'], opts.palette));
      const glow = parseHexColor('#e0f2fe', 130);
      const rng = createRng(opts.seed ?? 1919);
      const flakes = Array.from({ length: 30 }, (_, i) => ({
        u: rng(),
        v: rng(),
        fall: 18 + rng() * 26,
        sway: 4 + rng() * 6,
        phase: rng() * Math.PI * 2,
        big: i % 6 === 0,
      }));
      return makeEffect({
        duration,
        loop: opts.loop ?? true,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          for (const f of flakes) {
            const px =
              (((f.u * frame.w + Math.sin(t * 3 + f.phase) * f.sway) % frame.w) + frame.w) %
              frame.w;
            const py = (((f.v * frame.h + t * f.fall) % frame.h) + frame.h) % frame.h;
            if (f.big) drawPixelSparkle(frame, px, py, 1, flake, glow);
            else plotPixel(frame, px, py, f.big ? sparkle : flake, glow);
          }
        },
      });
    },
  });

  registerPixelVfx('firefly', {
    category: 'environment',
    label: 'Fireflies',
    description: 'Wandering golden-green fireflies that blink in and out of existence.',
    defaultDuration: 1.6,
    /** Creates the value. @param {{ duration?: number, palette?: Record<string, number>|number[], seed?: any, loop?: boolean }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const duration = opts.duration ?? 1.6;
      const [gold, green] = makePalette(resolvePalette(['#fde047', '#4ade80'], opts.palette));
      const glow = parseHexColor('#fef08a', 160);
      const rng = createRng(opts.seed ?? 2020);
      const flies = Array.from({ length: 14 }, (_, i) => ({
        u: rng(),
        v: rng(),
        phase: rng() * Math.PI * 2,
        amp: 8 + rng() * 14,
        speed: 0.6 + rng() * 0.9,
        warm: i % 3 !== 0,
      }));
      return makeEffect({
        duration,
        loop: opts.loop ?? true,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          for (const f of flies) {
            const blink = Math.sin(t * 6 + f.phase);
            if (blink < -0.2) continue;
            const px = f.u * frame.w + Math.sin(t * f.speed * 2 + f.phase) * f.amp;
            const py = f.v * frame.h + Math.cos(t * f.speed * 1.5 + f.phase) * f.amp * 0.6;
            plotPixel(frame, px, py, f.warm ? gold : green, scaleAlpha(glow, (blink + 0.2) / 1.2));
          }
        },
      });
    },
  });

  registerPixelVfx('shockwave', {
    category: 'combat',
    label: 'Ground Shockwave',
    description: 'Flat expanding isometric shockwave ring with dust kick-up.',
    defaultDuration: 0.5,
    /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[] }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 140, y: opts.y ?? 62 };
      const duration = opts.duration ?? 0.5;
      const [white, dust] = makePalette(resolvePalette(['#ffffff', '#cbd5e1'], opts.palette));
      const glow = parseHexColor('#f8fafc', 140);
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          const { x, y } = origin;
          const r = 6 + t * 48;
          drawPixelRing(frame, x, y, r, r * 0.4, t < 0.5 ? white : dust, glow, 2);
          if (t < 0.6) {
            for (let i = 0; i < 8; i++) {
              const a = (i / 8) * Math.PI * 2;
              plotPixel(frame, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.4, dust);
            }
          }
        },
      });
    },
  });

  registerPixelVfx('ground_crack', {
    category: 'combat',
    label: 'Ground Crack',
    description: 'Jagged fissures spreading from an impact with rising dust.',
    defaultDuration: 0.7,
    /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[], seed?: any }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 140, y: opts.y ?? 62 };
      const duration = opts.duration ?? 0.7;
      const [hot, crack, dust] = makePalette(
        resolvePalette(['#fde047', '#0f172a', '#94a3b8'], opts.palette)
      );
      const glow = parseHexColor('#fb923c', 150);
      const rng = createRng(opts.seed ?? 2121);
      const cracks = Array.from({ length: 7 }, (_, i) => {
        const a = (i / 7) * Math.PI * 2 + (rng() - 0.5) * 0.4;
        return { a, len: 14 + rng() * 26 };
      });
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          const { x, y } = origin;
          const grow = Math.min(1, t * 2.4);
          for (const c of cracks) {
            const reach = c.len * grow;
            drawPixelLine(
              frame,
              x,
              y,
              x + Math.cos(c.a) * reach,
              y + Math.sin(c.a) * reach * 0.5,
              crack,
              0,
              1
            );
            if (t < 0.5) {
              plotPixel(
                frame,
                x + Math.cos(c.a) * reach,
                y + Math.sin(c.a) * reach * 0.5,
                hot,
                glow
              );
            }
          }
          if (t > 0.3) {
            const st = (t - 0.3) / 0.7;
            for (let i = 0; i < 6; i++) {
              const a = (i / 6) * Math.PI * 2;
              plotPixel(frame, x + Math.cos(a) * 10, y + Math.sin(a) * 5 - st * 12, dust);
            }
          }
        },
      });
    },
  });

  registerPixelVfx('wind_gust', {
    category: 'elements',
    label: 'Wind Gust',
    description: 'Streaking horizontal wind arcs with leaf flecks.',
    defaultDuration: 0.55,
    /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[], seed?: any }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 100, y: opts.y ?? 58 };
      const duration = opts.duration ?? 0.55;
      const [white, air, leaf] = makePalette(
        resolvePalette(['#f0fdfa', '#a7f3d0', '#22c55e'], opts.palette)
      );
      const glow = parseHexColor('#bbf7d0', 120);
      const rng = createRng(opts.seed ?? 2222);
      const streaks = Array.from({ length: 10 }, () => ({
        y: (rng() - 0.5) * 30,
        len: 18 + rng() * 26,
        delay: rng() * 0.3,
      }));
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          const { x, y } = origin;
          for (const s of streaks) {
            const lt = (t - s.delay) / (1 - s.delay);
            if (lt < 0 || lt > 1) continue;
            const sx = x + lt * 60;
            const sy = y + s.y;
            drawPixelLine(frame, sx, sy, sx + s.len, sy, lt < 0.5 ? white : air, glow, 1);
            if (lt > 0.3 && lt < 0.8) plotPixel(frame, sx + s.len * 0.6, sy - 1, leaf);
          }
        },
      });
    },
  });

  registerPixelVfx('earth_spike', {
    category: 'elements',
    label: 'Earth Spikes',
    description: 'Rocky spikes erupting from the ground in a staggered row.',
    defaultDuration: 0.7,
    /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[] }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 140, y: opts.y ?? 64 };
      const duration = opts.duration ?? 0.7;
      const [stone, dark, moss] = makePalette(
        resolvePalette(['#a8a29e', '#57534e', '#65a30d'], opts.palette)
      );
      const offsets = [-20, -10, 0, 10, 20];
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          const { x, y } = origin;
          offsets.forEach((ox, i) => {
            const delay = i * 0.08;
            const lt = (t - delay) / (1 - delay);
            if (lt < 0 || lt > 1) return;
            const h = Math.round(
              Math.sin(Math.min(1, lt * 2) * Math.PI * 0.5) * (16 + (i === 2 ? 8 : 0))
            );
            for (let py = 0; py < h; py++) {
              const half = Math.max(0, Math.round((1 - py / Math.max(1, h)) * 3));
              for (let px = -half; px <= half; px++) {
                plotPixel(frame, x + ox + px, y - py, px === 0 ? stone : dark);
              }
            }
            if (h > 2) plotPixel(frame, x + ox, y - h, moss);
          });
        },
      });
    },
  });

  registerPixelVfx('laser_sweep', {
    category: 'combat',
    label: 'Laser Sweep',
    description: 'Searing horizontal beam sweeping across the target with hot core.',
    defaultDuration: 0.45,
    /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[] }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 140, y: opts.y ?? 54 };
      const duration = opts.duration ?? 0.45;
      const [core, mid, edge] = makePalette(
        resolvePalette(['#ffffff', '#f0abfc', '#a855f7'], opts.palette)
      );
      const glow = parseHexColor('#e879f9', 210);
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          const { x, y } = origin;
          const sweep = Math.min(1, t * 3.2);
          const half = Math.round(sweep * (frame.w * 0.5));
          const thickness = t < 0.3 ? 3 : t < 0.7 ? 2 : 1;
          for (let dx = -half; dx <= half; dx++) {
            drawPixelLine(
              frame,
              x + dx,
              y - thickness,
              x + dx,
              y + thickness,
              dx === 0 ? core : mid,
              glow,
              1
            );
          }
          if (t < 0.5) drawPixelCircle(frame, x, y, 2, edge, glow);
        },
      });
    },
  });

  registerPixelVfx('shield_aura', {
    category: 'feedback',
    label: 'Barrier Shield',
    description: 'Hexagonal pixel barrier shimmering around the target.',
    defaultDuration: 0.9,
    /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[] }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 140, y: opts.y ?? 58 };
      const duration = opts.duration ?? 0.9;
      const [bright, mid, dark] = makePalette(
        resolvePalette(['#e0f2fe', '#38bdf8', '#1d4ed8'], opts.palette)
      );
      const glow = parseHexColor('#7dd3fc', 170);
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          const { x, y } = origin;
          const pulse = 0.6 + Math.sin(t * Math.PI * 2) * 0.4;
          const rx = 20;
          const ry = 26;
          const draw = layer === 'back' ? 0 : 1;
          for (let i = 0; i < 6; i++) {
            const a0 = (i / 6) * Math.PI * 2 + t * 1.5;
            const a1 = ((i + 1) / 6) * Math.PI * 2 + t * 1.5;
            const p0 = [x + Math.cos(a0) * rx, y + Math.sin(a0) * ry];
            const p1 = [x + Math.cos(a1) * rx, y + Math.sin(a1) * ry];
            drawPixelLine(
              frame,
              p0[0],
              p0[1],
              p1[0],
              p1[1],
              draw ? bright : mid,
              scaleAlpha(glow, pulse),
              1
            );
          }
          if (draw) drawPixelRing(frame, x, y, rx, ry, mid, scaleAlpha(dark, pulse), 1);
        },
      });
    },
  });

  registerPixelVfx('portal_ring', {
    category: 'magic',
    label: 'Portal Ring',
    description: 'Swirling dimensional portal with orbiting rune sparks.',
    defaultDuration: 1.1,
    /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[] }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 140, y: opts.y ?? 58 };
      const duration = opts.duration ?? 1.1;
      const [white, violet, deep, cyan] = makePalette(
        resolvePalette(['#ffffff', '#c084fc', '#4c1d95', '#22d3ee'], opts.palette)
      );
      const glow = parseHexColor('#a855f7', 200);
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          const { x, y } = origin;
          const grow = Math.min(1, t * 2.2);
          const rx = 22 * grow;
          const ry = 28 * grow;
          if (layer === 'back') {
            drawPixelRing(frame, x, y, rx, ry, deep, glow, 2);
            return;
          }
          drawPixelRing(frame, x, y, rx, ry, violet, glow, 1);
          drawPixelCircle(frame, x, y, Math.max(1, Math.round(rx * 0.55)), deep);
          for (let i = 0; i < 8; i++) {
            const a = t * 5 + (i / 8) * Math.PI * 2;
            const px = x + Math.cos(a) * rx;
            const py = y + Math.sin(a) * ry;
            plotPixel(frame, px, py, i % 2 === 0 ? white : cyan, glow);
          }
        },
      });
    },
  });

  registerPixelVfx('confetti', {
    category: 'feedback',
    label: 'Confetti Burst',
    description: 'Celebratory pixel confetti in varied colors tumbling outward.',
    defaultDuration: 1.0,
    /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[], seed?: any }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 140, y: opts.y ?? 50 };
      const duration = opts.duration ?? 1.0;
      const palette = makePalette(
        resolvePalette(['#f43f5e', '#fde047', '#38bdf8', '#4ade80', '#c084fc'], opts.palette)
      );
      const rng = createRng(opts.seed ?? 2323);
      const bits = Array.from({ length: 26 }, (_, i) => ({
        a: rng() * Math.PI * 2,
        spd: 20 + rng() * 40,
        col: palette[i % palette.length],
        spin: rng() > 0.5,
      }));
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          const { x, y } = origin;
          for (const b of bits) {
            const px = x + Math.cos(b.a) * b.spd * t;
            const py = y + Math.sin(b.a) * b.spd * t * 0.6 + 40 * t * t;
            if (t > 0.8 && !bayerTest(px, py, 1 - (t - 0.8) / 0.2)) continue;
            drawPixelRect(frame, px, py, b.spin ? 2 : 1, b.spin ? 1 : 2, b.col);
          }
        },
      });
    },
  });

  registerPixelVfx('star_shower', {
    category: 'environment',
    label: 'Star Shower',
    description: 'Falling star streaks that burst into tiny sparkles on landing.',
    defaultDuration: 1.1,
    /** Creates the value. @param {{ duration?: number, palette?: Record<string, number>|number[], seed?: any, x?: number, y?: number }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const duration = opts.duration ?? 1.1;
      const [star, trail] = makePalette(resolvePalette(['#fef9c3', '#7dd3fc'], opts.palette));
      const glow = parseHexColor('#fde047', 170);
      const rng = createRng(opts.seed ?? 2424);
      const stars = Array.from({ length: 9 }, () => ({
        u: 0.1 + rng() * 0.8,
        delay: rng() * 0.5,
        spd: 60 + rng() * 40,
      }));
      return makeEffect({
        duration,
        origin: { x: opts.x ?? 140, y: opts.y ?? 54 },
        render(frame, layer, t) {
          if (layer !== 'front') return;
          for (const s of stars) {
            const lt = (t - s.delay) / (1 - s.delay);
            if (lt < 0 || lt > 1) continue;
            const px = s.u * frame.w;
            const py = -8 + lt * s.spd;
            drawPixelLine(frame, px, py - 6, px, py, trail, glow, 1);
            drawPixelSparkle(frame, px, py, 2, star, glow);
          }
        },
      });
    },
  });

  registerPixelVfx('dark_tendrils', {
    category: 'magic',
    label: 'Dark Tendrils',
    description: 'Writhing shadow tendrils reaching up to grasp the target.',
    defaultDuration: 0.9,
    /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[], seed?: any }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 140, y: opts.y ?? 64 };
      const duration = opts.duration ?? 0.9;
      const [black, , edge] = makePalette(
        resolvePalette(['#0b0614', '#7c3aed', '#c4b5fd'], opts.palette)
      );
      const glow = parseHexColor('#7c3aed', 150);
      const rng = createRng(opts.seed ?? 2525);
      const tendrils = Array.from({ length: 6 }, (_, i) => ({
        ox: (i - 2.5) * 7,
        h: 24 + rng() * 22,
        phase: rng() * Math.PI * 2,
      }));
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          const { x, y } = origin;
          const isBack = layer === 'back';
          for (let i = 0; i < tendrils.length; i++) {
            if ((i % 2 === 0) !== isBack) continue;
            const td = tendrils[i];
            const grow = Math.min(1, t * 2.5);
            const h = td.h * grow;
            for (let py = 0; py < h; py++) {
              const sway = Math.sin(py * 0.25 + t * 6 + td.phase) * 3;
              plotPixel(frame, x + td.ox + sway, y - py, py > h - 3 ? edge : black, glow);
            }
          }
        },
      });
    },
  });

  registerPixelVfx('charge_orb', {
    category: 'magic',
    label: 'Charge Orb',
    description: 'Gathering energy orb that swells with converging motes before release.',
    defaultDuration: 1.0,
    /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[], seed?: any }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 140, y: opts.y ?? 54 };
      const duration = opts.duration ?? 1.0;
      const [white, hot, deep] = makePalette(
        resolvePalette(['#ffffff', '#fbbf24', '#b45309'], opts.palette)
      );
      const glow = parseHexColor('#fbbf24', 200);
      const rng = createRng(opts.seed ?? 2626);
      const motes = Array.from({ length: 12 }, () => ({
        a: rng() * Math.PI * 2,
        r: 24 + rng() * 22,
      }));
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          const { x, y } = origin;
          const swell = t < 0.8 ? t / 0.8 : 1 - (t - 0.8) / 0.2;
          const r = Math.max(1, Math.round(swell * 9));
          if (layer === 'back') {
            drawPixelRing(frame, x, y, r + 5, r + 5, deep, glow, 1);
            return;
          }
          drawPixelCircle(frame, x, y, r, t < 0.5 ? hot : white, glow);
          for (const m of motes) {
            const dist = m.r * (1 - swell);
            plotPixel(frame, x + Math.cos(m.a) * dist, y + Math.sin(m.a) * dist, hot, glow);
          }
        },
      });
    },
  });

  registerPixelVfx('energy_arc', {
    category: 'elements',
    label: 'Energy Arc',
    description: 'Crackling arc of plasma jumping between two points.',
    defaultDuration: 0.4,
    /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[], [key: string]: any }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 110, y: opts.y ?? 55 };
      const duration = opts.duration ?? 0.4;
      const [core, arc] = makePalette(resolvePalette(['#ffffff', '#22d3ee'], opts.palette));
      const glow = parseHexColor('#67e8f9', 200);
      const span = opts.span ?? 56;
      const rng = createRng(opts.seed ?? 2727);
      const points = Array.from({ length: 6 }, (_, i) => ({
        u: i / 5,
        jitter: i === 0 || i === 5 ? 0 : (rng() - 0.5) * 14,
      }));
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          const { x, y } = origin;
          const flicker = Math.floor(t * 30) % 2 === 0;
          const col = flicker ? core : arc;
          for (let i = 0; i < points.length - 1; i++) {
            const p0 = points[i];
            const p1 = points[i + 1];
            drawPixelLine(
              frame,
              x + p0.u * span,
              y + p0.jitter,
              x + p1.u * span,
              y + p1.jitter,
              col,
              glow,
              2
            );
          }
        },
      });
    },
  });
}
