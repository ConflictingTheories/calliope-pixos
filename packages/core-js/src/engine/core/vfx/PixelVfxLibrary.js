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

const VFX_REGISTRY = new Map();
const TRANSITION_REGISTRY = new Map();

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

/**
 * Helper to create a seekable/updatable pixel effect from a pure draw(frame, layer, progress, state) fn.
 */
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

function makePalette(colors, alpha = 255) {
  return colors.map(c => parseHexColor(c, alpha));
}

// ============================================================================
// COMBAT EFFECTS
// ============================================================================

registerPixelVfx('slash', {
  category: 'combat',
  label: 'Blade Slash',
  description: 'White-hot crescent blade cut with echo trail and sparks.',
  defaultDuration: 0.42,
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

// Aliases so existing @vfx names (thunder, ice, heal, sparks) map seamlessly
const VFX_ALIASES = {
  thunder: 'lightning',
  volt: 'lightning',
  ice: 'ice_nova',
  frost: 'ice_nova',
  heal: 'heal_aura',
  sparks: 'impact',
  dash: 'dash_blink',
  blink: 'dash_blink',
  dark: 'void',
  shadow: 'void',
};

export function createPixelVfx(kind, options = {}) {
  const key = String(kind || 'fire').toLowerCase();
  const resolved = VFX_ALIASES[key] || key;
  const entry = VFX_REGISTRY.get(resolved) || VFX_REGISTRY.get('fire');
  return entry.create(options);
}

// ============================================================================
// PIXEL-ART SCREEN TRANSITIONS (Cutscenes, Map Portals, Battle Entry)
// ============================================================================

registerTransition('bayer_fade', {
  label: 'Bayer Dither Fade',
  description: 'Crisp 4x4 ordered Bayer matrix pixel dissolve.',
  defaultDuration: 0.6,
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

export function createTransition(kind, options = {}) {
  const key = String(kind || 'bayer_fade').toLowerCase();
  const entry = TRANSITION_REGISTRY.get(key) || TRANSITION_REGISTRY.get('bayer_fade');
  return entry.create(options);
}
