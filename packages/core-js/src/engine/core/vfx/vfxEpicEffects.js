/**
 * Registers epic summon and special attack pixel VFX.
 */
import {
  bayerTest,
  createRng,
  drawPixelCircle,
  drawPixelLine,
  drawPixelRing,
  drawPixelSparkle,
  parseHexColor,
  plotPixel,
} from './PixelVfxBuffer.js';
import { makeEffect, makePalette } from './vfxHelpers.js';

/**
 * Registers epic summon and special attack pixel VFX.
 * @param {Function} registerPixelVfx
 */
export function registerEpicVfxEffects(registerPixelVfx) {
  // ============================================================================
  // EPIC SUMMON & SPECIAL ATTACK EFFECTS (FFIV/V/VI & Disgaea 2 Intensity)
  // ============================================================================

  registerPixelVfx('sparkle', {
    category: 'feedback',
    label: 'Pixel Sparkle Burst',
    description: 'Crisp glittering stars and golden motes for pickups and enchantments.',
    defaultDuration: 0.55,
    /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[], seed?: any }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 140, y: opts.y ?? 58 };
      const duration = opts.duration ?? 0.55;
      const [white, gold, cyan] = makePalette(opts.palette || ['#ffffff', '#fde047', '#7dd3fc']);
      const glow = parseHexColor(opts.palette?.[1] || '#fde047', 175);
      const rng = createRng(opts.seed ?? 909);
      const stars = Array.from({ length: 14 }, (_, i) => ({
        a: rng() * Math.PI * 2,
        dist: 6 + rng() * 22,
        delay: rng() * 0.25,
        kind: i % 3,
      }));
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          const { x, y } = origin;
          for (const s of stars) {
            const lt = (t - s.delay) / (1 - s.delay);
            if (lt < 0 || lt > 1) continue;
            const px = x + Math.cos(s.a) * s.dist * (0.35 + lt * 0.65);
            const py = y + Math.sin(s.a) * s.dist * 0.65 - lt * 10;
            const col = s.kind === 0 ? white : s.kind === 1 ? gold : cyan;
            const sz = lt < 0.45 ? 3 : lt < 0.8 ? 2 : 1;
            drawPixelSparkle(frame, px, py, sz, col, glow);
          }
        },
      });
    },
  });

  registerPixelVfx('summon_circle', {
    category: 'magic',
    label: 'Astral Summon Circle',
    description:
      'Ornate concentric pixel rune sigil expanding beneath the caster with rising light pillars.',
    defaultDuration: 1.15,
    /** Creates the value. @param {{ x?: number, y?: number, radius?: number, duration?: number, palette?: Record<string, number>|number[] }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 140, y: opts.y ?? 66 };
      const radius = opts.radius ?? 34;
      const duration = opts.duration ?? 1.15;
      const [white, gold, cyan, deep] = makePalette(
        opts.palette || ['#ffffff', '#fde047', '#38bdf8', '#4f46e5']
      );
      const glow = parseHexColor(opts.palette?.[2] || '#38bdf8', 195);
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          const { x, y } = origin;
          const grow = Math.min(1, t * 2.4);
          const fade = t > 0.78 ? 1 - (t - 0.78) / 0.22 : 1;
          const rx = radius * grow;
          const ry = rx * 0.42;
          if (layer === 'back') {
            drawPixelRing(frame, x, y, rx, ry, t < 0.25 ? white : cyan, glow, 2);
            drawPixelRing(frame, x, y, rx * 0.72, ry * 0.72, gold, glow, 1);
            // Rotating arcane star vertices
            const pts = 6;
            const rot = t * 3.2;
            for (let i = 0; i < pts; i++) {
              const a1 = rot + (i / pts) * Math.PI * 2;
              const a2 = rot + (((i + 2) % pts) / pts) * Math.PI * 2;
              drawPixelLine(
                frame,
                x + Math.cos(a1) * rx * 0.92,
                y + Math.sin(a1) * ry * 0.92,
                x + Math.cos(a2) * rx * 0.92,
                y + Math.sin(a2) * ry * 0.92,
                i % 2 === 0 ? gold : deep,
                glow
              );
            }
            return;
          }
          // Rising pillars of summon energy
          for (let i = 0; i < 8; i++) {
            const a = t * 4.5 + (i / 8) * Math.PI * 2;
            const px = x + Math.cos(a) * rx * 0.85;
            const py = y + Math.sin(a) * ry * 0.85;
            const h = Math.round((12 + Math.sin(t * Math.PI) * 32) * fade);
            if (h > 1) {
              drawPixelLine(frame, px, py, px, py - h, i % 2 === 0 ? white : cyan, glow, 1);
              drawPixelSparkle(frame, px, py - h, 2, gold, glow);
            }
          }
        },
      });
    },
  });

  registerPixelVfx('holy_beam', {
    category: 'magic',
    label: 'Celestial Holy Beam',
    description:
      'Colossal orbital pillar of golden-white light with rotating halo rings and starlight.',
    defaultDuration: 1.0,
    /** Creates the value. @param {{ x?: number, y?: number, width?: number, duration?: number, palette?: Record<string, number>|number[] }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 140, y: opts.y ?? 64 };
      const width = opts.width ?? 20;
      const duration = opts.duration ?? 1.0;
      const [white, gold, sky, violet] = makePalette(
        opts.palette || ['#ffffff', '#fef08a', '#7dd3fc', '#a855f7']
      );
      const glow = parseHexColor('#fef08a', 220);
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          const { x, y } = origin;
          const pulse = Math.sin(Math.min(1, t * 1.15) * Math.PI);
          const halfW = Math.max(1, Math.round(width * 0.5 * pulse));
          if (layer === 'back') {
            drawPixelRing(frame, x, y + 2, 10 + t * 38, (10 + t * 38) * 0.42, gold, glow, 2);
            drawPixelRing(frame, x, y + 2, 6 + t * 24, (6 + t * 24) * 0.42, sky, glow, 1);
            return;
          }
          // Descending beam column from top of frame to origin.y
          const beamBottom = Math.min(frame.h - 1, Math.round(y + 4));
          const beamTop = 0;
          for (let py = beamTop; py <= beamBottom; py++) {
            for (let dx = -halfW; dx <= halfW; dx++) {
              const distRatio = Math.abs(dx) / Math.max(1, halfW);
              if (t > 0.72 && !bayerTest(x + dx, py, 1 - (t - 0.72) / 0.28)) continue;
              const col =
                distRatio < 0.35 ? white : distRatio < 0.72 ? gold : distRatio < 0.9 ? sky : violet;
              plotPixel(frame, x + dx, py, col, distRatio < 0.75 ? glow : 0);
            }
          }
          // Orbiting celestial rings descending the pillar
          for (let r = 0; r < 3; r++) {
            const ryPos = ((t * 140 + r * 28) % Math.max(24, beamBottom)) + 4;
            drawPixelRing(frame, x, ryPos, halfW + 7, 4, r === 0 ? white : gold, glow, 1);
          }
        },
      });
    },
  });

  registerPixelVfx('dimension_slash', {
    category: 'combat',
    label: 'Dimension Sever Slash',
    description: 'Disgaea-style multi-angle screen-splitting anime slashes with chromatic tear.',
    defaultDuration: 0.75,
    /** Creates the value. @param {{ x?: number, y?: number, count?: number, duration?: number, [key: string]: any }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 140, y: opts.y ?? 54 };
      const count = Math.min(9, Math.max(3, opts.count ?? 5));
      const duration = opts.duration ?? 0.75;
      const [white, crimson, cyan, dark] = makePalette(
        opts.palette || ['#ffffff', '#f43f5e', '#22d3ee', '#1e1b4b']
      );
      const glow = parseHexColor(opts.palette?.[1] || '#f43f5e', 215);
      const rng = createRng(opts.seed ?? 1212);
      const cuts = Array.from({ length: count }, (_, i) => {
        const angle = (i / count) * Math.PI + (rng() - 0.5) * 0.45;
        const len = 46 + rng() * 34;
        return {
          angle,
          len,
          ox: (rng() - 0.5) * 28,
          oy: (rng() - 0.5) * 20,
          startT: (i / count) * 0.45,
        };
      });
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          if (layer !== 'front') return;
          const { x, y } = origin;
          for (const c of cuts) {
            const lt = (t - c.startT) / Math.max(0.18, 0.55 - c.startT * 0.3);
            if (lt < 0 || lt > 1) continue;
            const reach = Math.min(1, lt * 2.8);
            const cx = x + c.ox;
            const cy = y + c.oy;
            const dx = Math.cos(c.angle) * c.len * reach;
            const dy = Math.sin(c.angle) * c.len * reach;
            const thickness = lt < 0.35 ? 3 : lt < 0.7 ? 2 : 1;
            // Chromatic split outer lines + blazing white core
            drawPixelLine(frame, cx - dx - 2, cy - dy - 1, cx + dx - 2, cy + dy - 1, cyan, glow, 1);
            drawPixelLine(
              frame,
              cx - dx + 2,
              cy - dy + 1,
              cx + dx + 2,
              cy + dy + 1,
              crimson,
              glow,
              1
            );
            drawPixelLine(
              frame,
              cx - dx,
              cy - dy,
              cx + dx,
              cy + dy,
              lt < 0.5 ? white : dark,
              glow,
              thickness
            );
          }
          if (t > 0.52 && t < 0.88) {
            const st = (t - 0.52) / 0.36;
            drawPixelRing(frame, x, y, 6 + st * 48, 6 + st * 48, white, glow, 2);
            drawPixelSparkle(frame, x, y, Math.round((1 - st) * 14), crimson, glow);
          }
        },
      });
    },
  });

  registerPixelVfx('meteor_rain', {
    category: 'elements',
    label: 'Cataclysm Meteor Rain',
    description:
      'Volley of blazing pixel meteors slamming down with fiery trails and crater shockwaves.',
    defaultDuration: 1.2,
    /** Creates the value. @param {{ x?: number, y?: number, count?: number, duration?: number, [key: string]: any }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 140, y: opts.y ?? 62 };
      const count = Math.min(12, Math.max(3, opts.count ?? 6));
      const duration = opts.duration ?? 1.2;
      const [white, yellow, orange, crimson, rock] = makePalette(
        opts.palette || ['#fffbeb', '#fde047', '#f97316', '#dc2626', '#475569']
      );
      const glow = parseHexColor('#f97316', 210);
      const rng = createRng(opts.seed ?? 1313);
      const meteors = Array.from({ length: count }, (_, i) => ({
        tx: (rng() - 0.5) * 70,
        ty: (rng() - 0.5) * 20,
        delay: (i / count) * 0.5,
        r: 3 + (i % 3),
      }));
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          const { x, y } = origin;
          for (const m of meteors) {
            const lt = (t - m.delay) / 0.5;
            if (lt < 0 || lt > 1) continue;
            const ix = x + m.tx;
            const iy = y + m.ty;
            if (lt < 0.55) {
              if (layer !== 'front') continue;
              const fall = lt / 0.55;
              const mx = ix - (1 - fall) * 44;
              const my = iy - (1 - fall) * 74;
              drawPixelLine(frame, mx, my, mx - 14, my - 22, orange, glow, 2);
              drawPixelLine(frame, mx, my, mx - 8, my - 13, yellow, glow, 1);
              drawPixelCircle(frame, mx, my, m.r, rock);
              drawPixelCircle(frame, mx + 1, my + 1, Math.max(1, m.r - 1), white, glow);
            } else {
              const bt = (lt - 0.55) / 0.45;
              if (layer === 'back') {
                drawPixelRing(frame, ix, iy, 4 + bt * 24, (4 + bt * 24) * 0.45, crimson, glow, 2);
              } else {
                const r = Math.max(0, Math.round(Math.sin(bt * Math.PI) * 11));
                if (r > 0) {
                  drawPixelCircle(
                    frame,
                    ix,
                    iy - bt * 5,
                    r,
                    bt < 0.35 ? white : bt < 0.7 ? yellow : orange,
                    glow
                  );
                }
              }
            }
          }
        },
      });
    },
  });

  registerPixelVfx('supernova', {
    category: 'magic',
    label: 'Cosmic Supernova',
    description: 'FFVI/Disgaea-scale cosmic implosion followed by multi-ring starlight detonation.',
    defaultDuration: 1.35,
    /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[], seed?: any }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 140, y: opts.y ?? 54 };
      const duration = opts.duration ?? 1.35;
      const [white, gold, cyan, magenta, indigo] = makePalette(
        opts.palette || ['#ffffff', '#fde047', '#38bdf8', '#e879f9', '#312e81']
      );
      const glow = parseHexColor('#e879f9', 230);
      const rng = createRng(opts.seed ?? 1414);
      const rays = Array.from({ length: 24 }, (_, i) => ({
        a: (i / 24) * Math.PI * 2 + rng() * 0.12,
        spd: 42 + rng() * 52,
      }));
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          const { x, y } = origin;
          if (t < 0.42) {
            // Phase 1: Implosion gathering starlight into a dense core
            const it = t / 0.42;
            if (layer === 'back') {
              drawPixelRing(
                frame,
                x,
                y,
                (1 - it) * 44 + 4,
                ((1 - it) * 44 + 4) * 0.6,
                indigo,
                glow,
                2
              );
              return;
            }
            for (const r of rays) {
              const d = (1 - it) * 52 + 3;
              plotPixel(frame, x + Math.cos(r.a) * d, y + Math.sin(r.a) * d * 0.75, cyan, glow);
            }
            drawPixelCircle(
              frame,
              x,
              y,
              Math.max(2, Math.round(3 + it * 7)),
              it > 0.7 ? white : magenta,
              glow
            );
          } else {
            // Phase 2: Cataclysmic supernova expansion
            const et = (t - 0.42) / 0.58;
            if (layer === 'back') {
              drawPixelRing(frame, x, y, 8 + et * 72, (8 + et * 72) * 0.55, magenta, glow, 2);
              drawPixelRing(frame, x, y, 4 + et * 56, (4 + et * 56) * 0.55, cyan, glow, 1);
              return;
            }
            const coreR = Math.max(0, Math.round(Math.sin(Math.min(1, et * 1.15) * Math.PI) * 26));
            if (coreR > 0) {
              drawPixelCircle(
                frame,
                x,
                y,
                coreR,
                et < 0.35 ? white : et < 0.65 ? gold : magenta,
                glow
              );
            }
            for (const r of rays) {
              const d0 = et * r.spd * 0.45;
              const d1 = et * r.spd;
              drawPixelLine(
                frame,
                x + Math.cos(r.a) * d0,
                y + Math.sin(r.a) * d0 * 0.75,
                x + Math.cos(r.a) * d1,
                y + Math.sin(r.a) * d1 * 0.75,
                et < 0.4 ? white : gold,
                glow
              );
            }
            if (et < 0.55) {
              drawPixelSparkle(frame, x, y, Math.round((1 - et / 0.55) * 22), white, glow);
            }
          }
        },
      });
    },
  });

  registerPixelVfx('spirit_storm', {
    category: 'magic',
    label: 'Astral Spirit Storm',
    description: 'Swirling twin vortex of glowing arcane orbs and energy ribbons.',
    defaultDuration: 1.05,
    /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[] }} [opts] - Opts. @returns {unknown} */
    create(opts = {}) {
      const origin = { x: opts.x ?? 140, y: opts.y ?? 62 };
      const duration = opts.duration ?? 1.05;
      const [white, cyan, violet, gold] = makePalette(
        opts.palette || ['#ffffff', '#38bdf8', '#c084fc', '#fde047']
      );
      const glow = parseHexColor('#38bdf8', 195);
      return makeEffect({
        duration,
        origin,
        render(frame, layer, t) {
          const { x, y } = origin;
          const isBack = layer === 'back';
          for (let i = 0; i < 16; i++) {
            const phase = (i / 16) * Math.PI * 2 + t * 9.0;
            const behind = Math.sin(phase) < 0;
            if (behind !== isBack) continue;
            const heightProg = (t + (i % 4) * 0.14) % 1;
            const rx = 10 + heightProg * 24;
            const px = x + Math.cos(phase) * rx;
            const py = y - heightProg * 46 + Math.sin(phase) * 5;
            const col = i % 4 === 0 ? white : i % 3 === 0 ? gold : i % 2 === 0 ? cyan : violet;
            drawPixelCircle(frame, px, py, i % 3 === 0 ? 2 : 1, col, glow);
          }
        },
      });
    },
  });
}
