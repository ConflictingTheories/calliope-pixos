/**
 * Extensible Pixel-Art VFX & Screen Transition Library for PixoSpritz.
 *
 * Every effect exposes a uniform, deterministic, composable contract:
 *   const fx = createPixelVfx('slash', { x: 140, y: 60, palette: [...] });
 *   fx.update(1 / 60);        // or fx.seek(elapsedSec) for timeline scrubbing
 *   fx.draw(frame, 'back');   // behind actor
 *   fx.draw(frame, 'front');  // in front of actor
 *   fx.done();                // true when complete
 *
 * Transitions share the exact same dual-buffer pixel architecture:
 *   const tr = createTransition('bayer_fade', { duration: 0.6, color: '#090d1a', direction: 'out' });
 *   tr.draw(frame, 'front');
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
import { BUILTIN_VFX_DEFINITIONS } from './builtinVfxDefinitions.js';
const VFX_REGISTRY = new Map();
const TRANSITION_REGISTRY = new Map();
/** Registers pixel VFX. @param {string} id - ID. @param {{ category?: any, label?: string, description?: any, defaultDuration?: number, create?: any }} entry - Entry. */
export function registerPixelVfx(id, entry) {
  if (!id || typeof entry?.create !== 'function') {
    throw new Error('registerPixelVfx requires an id and a create(options) function');
  }
  VFX_REGISTRY.set(String(id).toLowerCase(), {
    id: String(id).toLowerCase(),
    category: entry.category || 'custom',
    label: entry.label || id,
    description: entry.description || '',
    defaultDuration: entry.defaultDuration ?? 0.65,
    create: entry.create,
  });
}
/** Registers transition. @param {string} id - ID. @param {{ label?: string, description?: any, defaultDuration?: number, create?: any }} entry - Entry. */
export function registerTransition(id, entry) {
  if (!id || typeof entry?.create !== 'function') {
    throw new Error('registerTransition requires an id and a create(options) function');
  }
  TRANSITION_REGISTRY.set(String(id).toLowerCase(), {
    id: String(id).toLowerCase(),
    label: entry.label || id,
    description: entry.description || '',
    defaultDuration: entry.defaultDuration ?? 0.6,
    create: entry.create,
  });
}

/** Lists pixel VFX. @returns {Array} */
export function listPixelVfx() {
  return Array.from(VFX_REGISTRY.values()).map(
    ({ id, category, label, description, defaultDuration }) => ({
      id,
      category,
      label,
      description,
      defaultDuration,
    })
  );
}

/** Lists transitions. @returns {Array} */
export function listTransitions() {
  return Array.from(TRANSITION_REGISTRY.values()).map(
    ({ id, label, description, defaultDuration }) => ({
      id,
      label,
      description,
      defaultDuration,
    })
  );
}

/** Helper to create a seekable/updatable pixel effect from a pure draw(frame, layer, progress, state) fn. @param {{ duration?: number, loop?: boolean, origin?: any, initState?: Function, render: any }} options - Options object. @returns {{ duration: any, origin: any }} */
function makeEffect({
  duration = 0.65,
  loop = false,
  origin = null,
  initState = () => ({}),
  render,
}) {
  let elapsed = 0;
  const state = initState();
  return {
    duration,
    origin,
    setPosition(nx, ny) {
      if (!origin) return;
      if (Number.isFinite(nx)) origin.x = nx;
      if (Number.isFinite(ny)) origin.y = ny;
    },
    update(dt = 1 / 60) {
      elapsed += Math.max(0, dt);
      if (loop && duration > 0) elapsed = elapsed % duration;
    },
    seek(timeSec) {
      elapsed = Math.max(0, Number(timeSec) || 0);
      if (loop && duration > 0) elapsed = elapsed % duration;
    },
    draw(frame, layer = 'front') {
      if (!loop && elapsed > duration) return;
      const t = duration > 0 ? Math.min(1, Math.max(0, elapsed / duration)) : 1;
      render(frame, layer, t, state, elapsed);
    },
    done() {
      return !loop && elapsed >= duration;
    },
  };
}

/** Creates palette. @param {*} colors - Colors. @param {number} [alpha] - Alpha. @returns {Array} */
function makePalette(colors, alpha = 255) {
  return colors.map(c => parseHexColor(c, alpha));
}

/** Resolves a user palette override merged over an effect's default palette. `opts.palette` may be a full replacement array or an object of `{ primary, secondary, accent, dark, light }` role hints. Either form lets authors re-skin a built-in effect without rewriting it. @param {string[]} defaults @param {string[]|Record<string,string>|null|undefined} override @returns {string[]} */
function resolvePalette(defaults, override) {
  if (!override) return defaults;
  if (Array.isArray(override) && override.length > 0) return override;
  if (typeof override === 'object') {
    const roles = ['light', 'primary', 'secondary', 'accent', 'dark'];
    const mapped = defaults.map(
      (fallback, idx) => override[roles[idx]] || override[idx] || fallback
    );
    for (const role of roles) {
      if (override[role] && !mapped.includes(override[role])) mapped.push(override[role]);
    }
    return mapped;
  }
  return defaults;
}

/** Applies an alpha multiplier (0-1) to a packed ABGR color, returning 0 when fully transparent so it can be used as an optional `lightAbgr` argument. @param {number} colorAbgr - Color abgr. @param {*} multiplier - Multiplier. @returns {number} */
function scaleAlpha(colorAbgr, multiplier) {
  if (!colorAbgr) return 0;
  const a = Math.round(((colorAbgr >>> 24) & 0xff) * Math.max(0, Math.min(1, multiplier)));
  if (a <= 0) return 0;
  return ((colorAbgr & 0x00ffffff) | (a << 24)) >>> 0;
}

// ============================================================================
// COMBAT EFFECTS
// ============================================================================

registerPixelVfx('slash', {
  category: 'combat',
  label: 'Blade Slash',
  description: 'White-hot crescent blade cut with echo trail and sparks.',
  defaultDuration: 0.42,
  /** Creates the value. @param {{ x?: number, y?: number, radius?: number, tilt?: any, [key: string]: any }} [opts] - Opts. @returns {unknown} */
  create(opts = {}) {
    const origin = { x: opts.x ?? 140, y: opts.y ?? 55 };
    const radius = opts.radius ?? 26;
    const tilt = opts.tilt ?? -0.35;
    const flip = opts.flip ? -1 : 1;
    const duration = opts.duration ?? 0.42;
    const [core, mid, tail] = makePalette(opts.palette || ['#ffffff', '#7dd3fc', '#2563eb']);
    const glow = parseHexColor(opts.palette?.[1] || '#7dd3fc', 160);
    const rng = createRng(opts.seed ?? 101);
    const sparks = Array.from({ length: 14 }, () => ({
      a: (rng() - 0.5) * 1.8,
      r: radius * (0.75 + rng() * 0.45),
      vx: (rng() - 0.5) * 28,
      vy: (rng() - 0.5) * 24,
    }));
    return makeEffect({
      duration,
      origin,
      render(frame, layer, t) {
        if (layer !== 'front') return;
        const { x, y } = origin;
        const head = -1.35 + Math.min(1, t * 1.45) * 2.7;
        const tailEnd = -1.35 + Math.max(0, (t - 0.18) / 0.82) * 2.7;
        const steps = 42;
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const a = tailEnd + (head - tailEnd) * u;
          if (a < tailEnd || a > head) continue;
          const thickness = Math.max(1, Math.round(Math.sin(u * Math.PI) * 5 * (1 - t * 0.5)));
          const px = x + Math.cos(a * flip + tilt) * radius;
          const py = y + Math.sin(a * flip + tilt) * (radius * 0.65);
          const col = u > 0.72 ? core : u > 0.35 ? mid : tail;
          drawPixelCircle(frame, px, py, Math.max(0, thickness - 1), col, u > 0.5 ? glow : 0);
        }
        if (t > 0.15) {
          const st = (t - 0.15) / 0.85;
          for (const s of sparks) {
            const sx = x + Math.cos(s.a) * s.r + s.vx * st;
            const sy = y + Math.sin(s.a) * s.r * 0.65 + s.vy * st;
            if (st < 0.85) plotPixel(frame, sx, sy, st < 0.4 ? core : mid, glow);
          }
        }
      },
    });
  },
});

registerPixelVfx('explosion', {
  category: 'combat',
  label: 'Pixel Explosion',
  description: 'Multi-stage blast: shockwave, fireball, flying chunks, and smoke.',
  defaultDuration: 0.7,
  /** Creates the value. @param {{ x?: number, y?: number, scale?: number, duration?: number, [key: string]: any }} [opts] - Opts. @returns {unknown} */
  create(opts = {}) {
    const origin = { x: opts.x ?? 140, y: opts.y ?? 58 };
    const scale = opts.scale ?? 1;
    const duration = opts.duration ?? 0.7;
    const [white, yellow, orange, red, smoke] = makePalette(
      opts.palette || ['#fffbeb', '#fde047', '#f97316', '#dc2626', '#475569']
    );
    const glow = parseHexColor('#fb923c', 180);
    const rng = createRng(opts.seed ?? 202);
    const chunks = Array.from({ length: 18 }, () => {
      const a = rng() * Math.PI * 2;
      const spd = (18 + rng() * 34) * scale;
      return {
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd * 0.6 - (18 + rng() * 24) * scale,
        size: rng() > 0.6 ? 2 : 1,
      };
    });
    return makeEffect({
      duration,
      origin,
      render(frame, layer, t) {
        const { x, y } = origin;
        if (layer === 'back') {
          const ringR = (6 + t * 34) * scale;
          if (t < 0.75) {
            drawPixelRing(frame, x, y + 4, ringR, ringR * 0.45, t < 0.3 ? yellow : orange, glow);
          }
          return;
        }
        // Core fireball expanding then dissolving via Bayer dither
        const coreR = Math.max(0, Math.sin(Math.min(1, t * 1.25) * Math.PI) * 18 * scale);
        if (coreR > 0.5) {
          const ri = Math.ceil(coreR);
          for (let dy = -ri; dy <= ri; dy++) {
            for (let dx = -ri; dx <= ri; dx++) {
              const d = Math.hypot(dx, dy);
              if (d > coreR) continue;
              const ratio = d / coreR;
              if (t > 0.55 && !bayerTest(x + dx, y + dy, 1 - (t - 0.55) / 0.45)) continue;
              const col =
                t < 0.22 && ratio < 0.55
                  ? white
                  : ratio < 0.45
                    ? yellow
                    : ratio < 0.75
                      ? orange
                      : t > 0.5
                        ? smoke
                        : red;
              plotPixel(frame, x + dx, y + dy - t * 6, col, ratio < 0.6 && t < 0.5 ? glow : 0);
            }
          }
        }
        // Flying chunks
        for (const c of chunks) {
          const cx = x + c.vx * t;
          const cy = y + c.vy * t + 44 * t * t;
          if (t < 0.9) {
            drawPixelRect(
              frame,
              cx,
              cy,
              c.size,
              c.size,
              t < 0.35 ? yellow : smoke,
              t < 0.35 ? glow : 0
            );
          }
        }
      },
    });
  },
});

registerPixelVfx('impact', {
  category: 'combat',
  label: 'Hit Impact & Sparks',
  description: 'Crisp impact star burst with directional ricochet shards.',
  defaultDuration: 0.38,
  /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[], seed?: any }} [opts] - Opts. @returns {unknown} */
  create(opts = {}) {
    const origin = { x: opts.x ?? 140, y: opts.y ?? 55 };
    const duration = opts.duration ?? 0.38;
    const [core, spark, dust] = makePalette(opts.palette || ['#ffffff', '#fde047', '#cbd5e1']);
    const glow = parseHexColor('#fef08a', 190);
    const rng = createRng(opts.seed ?? 303);
    const rays = Array.from({ length: 12 }, () => {
      const a = rng() * Math.PI * 2;
      return { a, len: 10 + rng() * 20 };
    });
    return makeEffect({
      duration,
      origin,
      render(frame, layer, t) {
        if (layer !== 'front') return;
        const { x, y } = origin;
        if (t < 0.4) {
          drawPixelSparkle(frame, x, y, Math.round((1 - t / 0.4) * 9), core, glow);
        }
        drawPixelRing(frame, x, y, 4 + t * 18, (4 + t * 18) * 0.6, t < 0.5 ? spark : dust);
        for (const r of rays) {
          const d0 = t * r.len * 0.65;
          const d1 = Math.min(r.len, d0 + 4 * (1 - t));
          if (d1 > d0) {
            drawPixelLine(
              frame,
              x + Math.cos(r.a) * d0,
              y + Math.sin(r.a) * d0,
              x + Math.cos(r.a) * d1,
              y + Math.sin(r.a) * d1,
              t < 0.5 ? core : spark,
              glow
            );
          }
        }
      },
    });
  },
});

registerPixelVfx('dash_blink', {
  category: 'combat',
  label: 'Dash & Blink Afterimages',
  description: 'Speed silhouettes trailing an actor with pixel dust puffs.',
  defaultDuration: 0.48,
  /** Creates the value. @param {{ x?: number, y?: number, dx?: any, duration?: number, palette?: Record<string, number>|number[] }} [opts] - Opts. @returns {unknown} */
  create(opts = {}) {
    const origin = { x: opts.x ?? 110, y: opts.y ?? 58 };
    const dx = opts.dx ?? 48;
    const duration = opts.duration ?? 0.48;
    const [ghostA, ghostB, dust] = makePalette(opts.palette || ['#38bdf8', '#818cf8', '#cbd5e1']);
    const glow = parseHexColor('#38bdf8', 130);
    return makeEffect({
      duration,
      origin,
      render(frame, layer, t) {
        if (layer !== 'back') return;
        const { x, y } = origin;
        for (let i = 0; i < 4; i++) {
          const gt = Math.max(0, t - i * 0.09);
          if (gt <= 0 || gt > 0.7) continue;
          const fade = 1 - gt / 0.7;
          const gx = x + dx * (i / 4);
          const col = i % 2 === 0 ? ghostA : ghostB;
          for (let py = -14; py <= 0; py++) {
            for (let px = -5; px <= 5; px++) {
              if (bayerTest(gx + px, y + py, fade * 0.85)) {
                plotPixel(frame, gx + px, y + py, col, glow);
              }
            }
          }
        }
        // Dust streaks at takeoff
        if (t < 0.65) {
          for (let i = 0; i < 6; i++) {
            const px = x - 3 - t * (10 + i * 3);
            const py = y - (i % 3) * 2;
            plotPixel(frame, px, py, dust);
          }
        }
      },
    });
  },
});

// ============================================================================
// ELEMENTS
// ============================================================================

registerPixelVfx('fire', {
  category: 'elements',
  label: 'Pixel Fire & Flames',
  description: 'Layered licking flames and rising embers wrapping back and front.',
  defaultDuration: 0.8,
  /** Creates the value. @param {{ x?: number, y?: number, count?: number, duration?: number, [key: string]: any }} [opts] - Opts. @returns {unknown} */
  create(opts = {}) {
    const origin = { x: opts.x ?? 140, y: opts.y ?? 62 };
    const count = Math.min(64, Math.max(12, opts.count ?? 28));
    const duration = opts.duration ?? 0.8;
    const [white, yellow, orange, red] = makePalette(
      opts.palette || ['#fef3c7', '#fde047', '#f97316', '#dc2626']
    );
    const glow = parseHexColor('#fb923c', 165);
    const rng = createRng(opts.seed ?? 404);
    const tongues = Array.from({ length: count }, (_, i) => ({
      ox: (rng() - 0.5) * 26,
      oy: (rng() - 0.5) * 8,
      rise: 16 + rng() * 24,
      phase: rng() * Math.PI * 2,
      delay: rng() * 0.35,
      back: i % 3 === 0,
    }));
    return makeEffect({
      duration,
      origin,
      render(frame, layer, t) {
        const { x, y } = origin;
        const isBack = layer === 'back';
        for (const f of tongues) {
          if (f.back !== isBack) continue;
          const lt = (t - f.delay) / (1 - f.delay);
          if (lt < 0 || lt > 1) continue;
          const fx = x + f.ox + Math.sin(lt * 10 + f.phase) * 3;
          const fy = y + f.oy - lt * f.rise;
          const r = Math.max(0, Math.round((1 - lt) * 3.2));
          const col = lt < 0.2 ? white : lt < 0.45 ? yellow : lt < 0.75 ? orange : red;
          drawPixelCircle(frame, fx, fy, r, col, lt < 0.65 ? glow : 0);
        }
      },
    });
  },
});

registerPixelVfx('lightning', {
  category: 'elements',
  label: 'Forked Lightning',
  description: 'Jagged bolt slamming from the sky with chain forks and ground sparks.',
  defaultDuration: 0.5,
  /** Creates the value. @param {{ x?: number, y?: number, height?: number, duration?: number, [key: string]: any }} [opts] - Opts. @returns {unknown} */
  create(opts = {}) {
    const origin = { x: opts.x ?? 140, y: opts.y ?? 62 };
    const height = opts.height ?? 68;
    const duration = opts.duration ?? 0.5;
    const [core, arc, outer] = makePalette(opts.palette || ['#ffffff', '#fef08a', '#38bdf8']);
    const glow = parseHexColor('#7dd3fc', 210);
    const rng = createRng(opts.seed ?? 505);
    const segments = 9;
    const relPts = [];
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const jitter = i === 0 || i === segments ? 0 : (rng() - 0.5) * 18;
      relPts.push({ dx: jitter, dy: -height + u * height });
    }
    const forks = [2, 5].map(idx => ({
      from: relPts[idx],
      to: { dx: relPts[idx].dx + (idx === 2 ? -14 : 15), dy: relPts[idx].dy + 14 },
    }));
    return makeEffect({
      duration,
      origin,
      render(frame, layer, t) {
        if (layer !== 'front') return;
        const { x, y } = origin;
        const flicker = Math.floor(t * 24) % 2 === 0;
        const col = t < 0.35 || flicker ? core : arc;
        const w = t < 0.3 ? 2 : 1;
        for (let i = 0; i < relPts.length - 1; i++) {
          drawPixelLine(
            frame,
            x + relPts[i].dx,
            y + relPts[i].dy,
            x + relPts[i + 1].dx,
            y + relPts[i + 1].dy,
            col,
            glow,
            w
          );
        }
        if (t < 0.65) {
          for (const fk of forks) {
            drawPixelLine(
              frame,
              x + fk.from.dx,
              y + fk.from.dy,
              x + fk.to.dx,
              y + fk.to.dy,
              outer,
              glow,
              1
            );
          }
        }
        // Ground impact ring
        drawPixelRing(frame, x, y, 4 + t * 20, (4 + t * 20) * 0.45, arc, glow);
      },
    });
  },
});

registerPixelVfx('ice_nova', {
  category: 'elements',
  label: 'Frost Nova & Ice Spikes',
  description: 'Crystalline frost ring, rising ice spikes, and glittering shards.',
  defaultDuration: 0.72,
  /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[] }} [opts] - Opts. @returns {unknown} */
  create(opts = {}) {
    const origin = { x: opts.x ?? 140, y: opts.y ?? 62 };
    const duration = opts.duration ?? 0.72;
    const [white, cyan, deep] = makePalette(opts.palette || ['#f0f9ff', '#7dd3fc', '#0284c7']);
    const glow = parseHexColor('#38bdf8', 165);
    const spikes = [-18, -9, 0, 9, 18].map((ox, i) => ({
      ox,
      h: 14 + (i === 2 ? 10 : i % 2 === 0 ? 3 : 6),
    }));
    return makeEffect({
      duration,
      origin,
      render(frame, layer, t) {
        const { x, y } = origin;
        if (layer === 'back') {
          drawPixelRing(frame, x, y, 6 + t * 30, (6 + t * 30) * 0.45, cyan, glow);
          return;
        }
        const grow = Math.min(1, t * 2.6);
        const fade = t > 0.65 ? 1 - (t - 0.65) / 0.35 : 1;
        for (const sp of spikes) {
          const curH = Math.round(sp.h * grow);
          for (let py = 0; py < curH; py++) {
            const halfW = Math.max(0, Math.round((1 - py / Math.max(1, curH)) * 3));
            for (let px = -halfW; px <= halfW; px++) {
              if (!bayerTest(x + sp.ox + px, y - py, fade)) continue;
              const col = px === 0 ? white : px < 0 ? cyan : deep;
              plotPixel(frame, x + sp.ox + px, y - py, col, glow);
            }
          }
        }
        if (t > 0.2 && t < 0.85) {
          drawPixelSparkle(frame, x - 12, y - 16 - t * 8, 3, white, glow);
          drawPixelSparkle(frame, x + 14, y - 12 - t * 10, 2, white, glow);
        }
      },
    });
  },
});

// ============================================================================
// MAGIC & FEEDBACK
// ============================================================================

registerPixelVfx('heal_aura', {
  category: 'feedback',
  label: 'Heal & Mana Aura',
  description: 'Rising pixel crosses and soft emerald motes wrapping around a character.',
  defaultDuration: 0.85,
  /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[], seed?: any }} [opts] - Opts. @returns {unknown} */
  create(opts = {}) {
    const origin = { x: opts.x ?? 140, y: opts.y ?? 62 };
    const duration = opts.duration ?? 0.85;
    const [white, bright, green] = makePalette(opts.palette || ['#f0fdf4', '#4ade80', '#16a34a']);
    const glow = parseHexColor('#4ade80', 150);
    const rng = createRng(opts.seed ?? 606);
    const crosses = Array.from({ length: 12 }, (_, i) => ({
      ox: (rng() - 0.5) * 26,
      delay: rng() * 0.35,
      rise: 22 + rng() * 18,
      back: i % 2 === 0,
    }));
    return makeEffect({
      duration,
      origin,
      render(frame, layer, t) {
        const { x, y } = origin;
        const isBack = layer === 'back';
        if (isBack) {
          drawPixelRing(frame, x, y + 2, 12 + Math.sin(t * Math.PI) * 8, 6, bright, glow);
        }
        for (const c of crosses) {
          if (c.back !== isBack) continue;
          const lt = (t - c.delay) / (1 - c.delay);
          if (lt < 0 || lt > 1) continue;
          const cx = x + c.ox;
          const cy = y - lt * c.rise;
          const col = lt < 0.35 ? white : lt < 0.75 ? bright : green;
          drawPixelSparkle(frame, cx, cy, lt < 0.6 ? 2 : 1, col, glow);
        }
      },
    });
  },
});

registerPixelVfx('void', {
  category: 'magic',
  label: 'Void Singularity',
  description: 'Imploding dark core with violet lensed accretion arcs.',
  defaultDuration: 0.75,
  /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[] }} [opts] - Opts. @returns {unknown} */
  create(opts = {}) {
    const origin = { x: opts.x ?? 140, y: opts.y ?? 54 };
    const duration = opts.duration ?? 0.75;
    const [black, bright, violet, deep] = makePalette(
      opts.palette || ['#090414', '#f3e8ff', '#c084fc', '#6b21a8']
    );
    const glow = parseHexColor('#a855f7', 180);
    return makeEffect({
      duration,
      origin,
      render(frame, layer, t) {
        const { x, y } = origin;
        const pulse = Math.sin(t * Math.PI);
        if (layer === 'back') {
          drawPixelRing(frame, x, y, 10 + pulse * 18, 5 + pulse * 8, deep, glow, 2);
          return;
        }
        drawPixelRing(frame, x, y, 7 + pulse * 11, 7 + pulse * 11, violet, glow, 1);
        drawPixelCircle(frame, x, y, Math.max(1, Math.round(pulse * 8)), black);
        // Inward streaking particles
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + t * 5;
          const dist = (1 - t) * 28 + 4;
          plotPixel(frame, x + Math.cos(a) * dist, y + Math.sin(a) * dist * 0.7, bright, glow);
        }
      },
    });
  },
});

registerPixelVfx('power_up', {
  category: 'feedback',
  label: 'Power-Up Aura',
  description: 'Rising speed streaks and glowing aura gripping the character.',
  defaultDuration: 0.75,
  /** Creates the value. @param {{ x?: number, y?: number, duration?: number, palette?: Record<string, number>|number[] }} [opts] - Opts. @returns {unknown} */
  create(opts = {}) {
    const origin = { x: opts.x ?? 140, y: opts.y ?? 64 };
    const duration = opts.duration ?? 0.75;
    const [core, aura] = makePalette(opts.palette || ['#fef9c3', '#38bdf8']);
    const glow = parseHexColor(opts.palette?.[1] || '#38bdf8', 175);
    return makeEffect({
      duration,
      origin,
      render(frame, layer, t) {
        const { x, y } = origin;
        if (layer === 'back') {
          drawPixelRing(frame, x, y, 8 + t * 26, (8 + t * 26) * 0.4, aura, glow);
        }
        for (let i = 0; i < 10; i++) {
          const isBack = i % 2 === 0;
          if ((layer === 'back') !== isBack) continue;
          const ox = ((i - 4.5) / 4.5) * 14;
          const sy = y - ((t * 48 + i * 7) % 34);
          drawPixelLine(frame, x + ox, sy, x + ox, sy - 6, i % 3 === 0 ? core : aura, glow);
        }
      },
    });
  },
});

registerPixelVfx('rain', {
  category: 'environment',
  label: 'Slanted Pixel Rain',
  description: 'Ambient slanted rain streaks with ground splash ripples.',
  defaultDuration: 1.0,
  /** Creates the value. @param {{ duration?: number, palette?: Record<string, number>|number[], seed?: any, loop?: boolean }} [opts] - Opts. @returns {unknown} */
  create(opts = {}) {
    const duration = opts.duration ?? 1.0;
    const [drop, splash] = makePalette(opts.palette || ['#bae6fd', '#e0f2fe']);
    const rng = createRng(opts.seed ?? 707);
    const drops = Array.from({ length: 36 }, () => ({
      u: rng(),
      v: rng(),
      speed: 75 + rng() * 55,
    }));
    return makeEffect({
      duration,
      loop: opts.loop ?? true,
      render(frame, layer, t) {
        if (layer !== 'front') return;
        for (const d of drops) {
          const px = (((d.u * frame.w - t * 26) % frame.w) + frame.w) % frame.w;
          const py = (((d.v * frame.h + t * d.speed) % frame.h) + frame.h) % frame.h;
          drawPixelLine(frame, px, py, px - 2, py + 5, drop);
          if (py > frame.h - 16) {
            plotPixel(frame, px - 2, py + 5, splash);
            plotPixel(frame, px, py + 5, splash);
          }
        }
      },
    });
  },
});

registerPixelVfx('embers', {
  category: 'environment',
  label: 'Floating Embers',
  description: 'Warm glowing cinders and ash drifting upward on a breeze.',
  defaultDuration: 1.2,
  /** Creates the value. @param {{ duration?: number, palette?: Record<string, number>|number[], seed?: any, loop?: boolean }} [opts] - Opts. @returns {unknown} */
  create(opts = {}) {
    const duration = opts.duration ?? 1.2;
    const [hot, warm, ash] = makePalette(opts.palette || ['#fef08a', '#fb923c', '#94a3b8']);
    const glow = parseHexColor('#f97316', 140);
    const rng = createRng(opts.seed ?? 808);
    const motes = Array.from({ length: 32 }, (_, i) => ({
      u: rng(),
      v: rng(),
      rise: 18 + rng() * 28,
      drift: (rng() - 0.3) * 20,
      phase: rng() * Math.PI * 2,
      kind: i % 3,
    }));
    return makeEffect({
      duration,
      loop: opts.loop ?? true,
      render(frame, layer, t) {
        if (layer !== 'front') return;
        for (const m of motes) {
          const px =
            (((m.u * frame.w + t * m.drift + Math.sin(t * 6 + m.phase) * 4) % frame.w) + frame.w) %
            frame.w;
          const py = (((m.v * frame.h - t * m.rise) % frame.h) + frame.h) % frame.h;
          const col = m.kind === 0 ? hot : m.kind === 1 ? warm : ash;
          plotPixel(frame, px, py, col, m.kind < 2 ? glow : 0);
        }
      },
    });
  },
});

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
            (((f.u * frame.w + Math.sin(t * 3 + f.phase) * f.sway) % frame.w) + frame.w) % frame.w;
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
            plotPixel(frame, x + Math.cos(c.a) * reach, y + Math.sin(c.a) * reach * 0.5, hot, glow);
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

// Aliases so existing @vfx names (thunder, ice, heal, sparks, etc.) map to presets
const VFX_ALIASES = {
  thunder: 'lightning',
  volt: 'lightning',
  zap: 'lightning',
  ice: 'ice_nova',
  frost: 'ice_nova',
  freeze: 'ice_nova',
  heal: 'heal_aura',
  cure: 'heal_aura',
  sparks: 'impact',
  hit: 'impact',
  dash: 'dash_blink',
  blink: 'dash_blink',
  dark: 'void',
  shadow: 'void',
  meteor: 'meteor_rain',
  meteors: 'meteor_rain',
  holy: 'holy_beam',
  beam: 'holy_beam',
  summon: 'summon_circle',
  sigil: 'summon_circle',
  nova: 'supernova',
  omni_slash: 'dimension_slash',
  cross_slash: 'dimension_slash',
  storm: 'spirit_storm',
  water: 'splash',
  wave: 'shockwave',
  quake: 'ground_crack',
  rock: 'earth_spike',
  barrier: 'shield_aura',
  shield: 'shield_aura',
  portal: 'portal_ring',
  laser: 'laser_sweep',
  plasma: 'energy_arc',
  sparks_burst: 'sparkle',
  dust: 'smoke_plume',
  snowflake: 'snow',
};

/** Option keys an effect understands. Shared so editors and tooling can present the same palette / intensity / scale controls for every built-in effect. */
export const PIXEL_VFX_COMMON_OPTIONS = [
  { key: 'x', type: 'number', label: 'X' },
  { key: 'y', type: 'number', label: 'Y' },
  { key: 'z', type: 'number', label: 'Z' },
  { key: 'count', type: 'number', label: 'Particles', min: 4, max: 96 },
  { key: 'scale', type: 'number', label: 'Scale', min: 0.25, max: 4, step: 0.05 },
  { key: 'duration', type: 'number', label: 'Duration (s)', min: 0.1, max: 5, step: 0.05 },
  { key: 'intensity', type: 'number', label: 'Intensity', min: 0, max: 2, step: 0.05 },
  { key: 'loop', type: 'boolean', label: 'Loop' },
  { key: 'palette', type: 'palette', label: 'Palette' },
  { key: 'seed', type: 'number', label: 'Seed' },
];

/** Register a VFX definition object or instance-factory as a first-class effect. Accepts either: - an effect factory entry: `{ label, category, create(options) }` - a `.vfx.json`-style descriptor: `{ id, label, preset, overrides, ... }` which is compiled into a wrapped effect that forwards overrides to the underlying preset, enabling clone/customize workflows from data files. @param {string|object} idOrDef @param {object} [entry] @returns {string} The normalized effect id */
export function registerVfxDefinition(idOrDef, entry = null) {
  let id = typeof idOrDef === 'string' ? idOrDef : idOrDef?.id;
  let def = typeof idOrDef === 'string' ? entry : idOrDef;
  if (!id || !def) throw new Error('registerVfxDefinition requires an id and a definition');
  if (!def.create && (def.preset || def.base || def.extends)) {
    const baseId = String(def.preset || def.base || def.extends).toLowerCase();
    const overrides = def.overrides || def.options || {};
    const baseDuration =
      VFX_REGISTRY.get(VFX_ALIASES[baseId] || baseId)?.defaultDuration ?? def.defaultDuration;
    def = {
      label: def.label || def.name || id,
      description: def.description || '',
      category: def.category || 'custom',
      defaultDuration: baseDuration ?? 0.7,
      create(opts = {}) {
        const merged = { ...overrides, ...(opts || {}) };
        if (opts?.palette && overrides.palette && Array.isArray(overrides.palette)) {
          merged.palette = overrides.palette;
        }
        const fx = createPixelVfx(baseId, merged);
        // Preserve the instance contract while tagging its source definition.
        fx.definitionId = String(id).toLowerCase();
        fx.baseKind = baseId;
        return fx;
      },
    };
  }
  registerPixelVfx(id, def);
  return String(id).toLowerCase();
}

/** Registers every `.vfx.json`-style descriptor in an array/object map. Invalid entries are skipped so a single bad file never breaks the whole library. @param {Array<object>|Record<string,object>} definitions @returns {string[]} ids that were registered */
export function registerVfxDefinitions(definitions) {
  const list = Array.isArray(definitions)
    ? definitions
    : Object.entries(definitions || {}).map(([key, value]) => ({ id: value?.id || key, ...value }));
  const ids = [];
  for (const def of list) {
    if (!def || typeof def !== 'object') continue;
    try {
      ids.push(registerVfxDefinition(def));
    } catch (err) {
      console.warn('[PixelVfxLibrary] Skipped invalid VFX definition:', def?.id, err?.message);
    }
  }
  return ids;
}

/** Returns the full descriptor (without the internal factory) for a given effect. @param {string} kind @returns {object|null} */
export function getPixelVfxInfo(kind) {
  const key = String(kind || '').toLowerCase();
  const resolved = VFX_ALIASES[key] || key;
  const entry = VFX_REGISTRY.get(resolved);
  if (!entry) return null;
  const info = { ...entry };
  delete info.create;
  return { ...info, resolvedId: resolved };
}

/** Lists effects filtered by category (or all when omitted) with full metadata, used by the editor's effect library browser and palette pickers. @param {*} [category] - Category. @returns {Array} */
export function listPixelVfxByCategory(category = null) {
  const all = listPixelVfx();
  if (!category || category === 'all') return all;
  return all.filter(fx => fx.category === category);
}

/** Lists pixel VFX categories. @returns {unknown} */
export function listPixelVfxCategories() {
  return Array.from(new Set(listPixelVfx().map(fx => fx.category))).sort();
}

/** Resolves pixel VFX ID. @param {string} kind - Kind. @returns {string} */
export function resolvePixelVfxId(kind) {
  const key = String(kind || 'fire').toLowerCase();
  return VFX_ALIASES[key] || key;
}

/** Checks whether pixel VFX. @param {string} kind - Kind. @returns {boolean} */
export function hasPixelVfx(kind) {
  return VFX_REGISTRY.has(resolvePixelVfxId(kind));
}

/** Creates pixel VFX. @param {string} kind - Kind. @param {Object} [options] - Options. @returns {unknown} */
export function createPixelVfx(kind, options = {}) {
  const resolved = resolvePixelVfxId(kind);
  const entry =
    VFX_REGISTRY.get(resolved) ||
    VFX_REGISTRY.get(VFX_ALIASES[resolved]) ||
    VFX_REGISTRY.get('fire');
  return entry.create(options);
}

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
export function listTransitionCategories() {
  return ['fade', 'wipe', 'dither', 'flash', 'shatter', 'glitch'];
}

/** Checks whether transition. @param {string} kind - Kind. @returns {boolean} */
export function hasTransition(kind) {
  const key = String(kind || '').toLowerCase();
  return TRANSITION_REGISTRY.has(key);
}

/** Creates transition. @param {string} kind - Kind. @param {Object} [options] - Options. @returns {unknown} */
export function createTransition(kind, options = {}) {
  const key = String(kind || 'bayer_fade').toLowerCase();
  const entry = TRANSITION_REGISTRY.get(key) || TRANSITION_REGISTRY.get('bayer_fade');
  return entry.create(options);
}

// Register the shipped "designed variant" definitions last so they can delegate
// to every procedural base effect that was registered above.
registerVfxDefinitions(BUILTIN_VFX_DEFINITIONS);
