/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Canonical VFX Runtime Context, Expression, Variation & AoE Targeting Resolver.
 * Shared between `core-js` runtime (`PxcPlayer`) and Studio `VFXSkillEditor`
 * so dynamic damage counters (`$damage`), random variations (`rand()`, `pick()`,
 * `seed=random`), and spatial targeting (`caster`, `target`, `caster_to_target`,
 * `radius`, `cone`, `line`, `ring`, `cross`) execute with 100% parity.
 */

export const VFX_ANCHOR_MODES = [
  { id: 'target', label: 'Target' },
  { id: 'caster', label: 'Caster' },
  { id: 'caster_to_target', label: 'Caster → Target' },
  { id: 'ground_aoe', label: 'Ground AoE' },
  { id: 'screen', label: 'Screen Space' },
];

export const VFX_AOE_SHAPES = [
  { id: 'single', label: 'Single Tile' },
  { id: 'radius', label: 'Radius (Diamond/Circle)' },
  { id: 'cone', label: 'Directional Cone' },
  { id: 'line', label: 'Piercing Line' },
  { id: 'ring', label: 'Ring / Nova' },
  { id: 'cross', label: 'Cross (+)' },
  { id: 'all_targets', label: 'All Targets' },
];

export const VFX_TRIGGER_HOOKS = [
  'onSkillCast',
  'onSkillHit',
  'onCritHit',
  'onStatusApply',
  'onStatusTick',
  'onItemUse',
  'onZoneTrigger',
  'onInteract',
];

/**
 * Simple deterministic PRNG (Mulberry32) so variations can be either
 * reproducible (with explicit seed) or randomized per cast (`seed=random`).
 * @param {number} seed
 * @returns {() => number}
 */
export function createSeededRng(seed) {
  let a = Number(seed) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Resolve a single dynamic token or expression against runtime VFX context.
 * Supports:
 * - `$damage`, `$heal`, `$isCrit`, `$kind`, `$element`, `$caster`, `$target`
 * - `$vars.<key>` or `$<key>`
 * - `rand(min,max)` -> float/int in [min, max]
 * - `pick(a,b,c)` -> randomly selected option
 *
 * @param {any} rawValue
 * @param {Record<string, any>} [context={}]
 * @param {() => number} [rng=Math.random]
 * @returns {any}
 */
export function resolveVfxValue(rawValue, context = {}, rng = Math.random) {
  if (typeof rawValue !== 'string') return rawValue;
  const trimmed = rawValue.trim();
  if (!trimmed) return rawValue;

  // rand(min, max)
  const randMatch = trimmed.match(/^rand\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)$/i);
  if (randMatch) {
    const min = Number(randMatch[1]);
    const max = Number(randMatch[2]);
    const isInt = !randMatch[1].includes('.') && !randMatch[2].includes('.');
    const val = min + rng() * (max - min);
    return isInt ? Math.round(val) : Math.round(val * 100) / 100;
  }

  // pick(a, b, c)
  const pickMatch = trimmed.match(/^pick\(([^)]+)\)$/i);
  if (pickMatch) {
    const choices = pickMatch[1]
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    if (choices.length > 0) {
      return choices[Math.floor(rng() * choices.length) % choices.length];
    }
  }

  // Dynamic $tokens
  if (trimmed.startsWith('$') || trimmed.startsWith('+$') || trimmed.startsWith('-$')) {
    const prefix = trimmed.startsWith('+') ? '+' : trimmed.startsWith('-') ? '-' : '';
    const token = (prefix ? trimmed.slice(2) : trimmed.slice(1)).toLowerCase();
    const vars = context.vars || context;
    if (token === 'damage') {
      const d = context.damage ?? vars.damage ?? 0;
      return prefix ? `${prefix}${Math.abs(Number(d) || 0)}` : d;
    }
    if (token === 'heal') {
      const h = context.heal ?? context.damage ?? vars.heal ?? 0;
      return prefix ? `${prefix}${Math.abs(Number(h) || 0)}` : `+${Math.abs(Number(h) || 0)}`;
    }
    if (token === 'kind') {
      if (context.kind) return context.kind;
      return context.isCrit ? 'crit' : 'damage';
    }
    if (token === 'iscrit') return Boolean(context.isCrit);
    if (token === 'element') return context.element || 'fire';
    if (token === 'caster') return context.casterId || context.caster?.id || 'hero';
    if (token === 'target') return context.targetId || context.target?.id || 'target';
    if (token === 'caster.x') return context.casterPos?.x ?? context.caster?.x ?? 2;
    if (token === 'caster.y') return context.casterPos?.y ?? context.caster?.y ?? 5;
    if (token === 'target.x') return context.targetPos?.x ?? context.target?.x ?? 5;
    if (token === 'target.y') return context.targetPos?.y ?? context.target?.y ?? 5;
    if (token.startsWith('vars.')) {
      const k = trimmed.slice(prefix ? 7 : 6);
      if (vars && k in vars) return vars[k];
    }
    if (vars && token in vars) return vars[token];
  }

  return rawValue;
}

/**
 * Compute grid cells covered by an AoE shape centered on `targetPos` (oriented from `casterPos`).
 *
 * @param {{
 *   shape?: string,
 *   casterPos?: { x: number, y: number, z?: number },
 *   targetPos?: { x: number, y: number, z?: number },
 *   targets?: Array<{ id?: string, x: number, y: number, z?: number }>,
 *   radius?: number,
 *   gridSize?: { width: number, height: number } | null
 * }} opts
 * @returns {Array<{ x: number, y: number, z: number, targetId?: string, order: number }>}
 */
export function resolveAoeCells({
  shape = 'single',
  casterPos = { x: 2, y: 5, z: 0 },
  targetPos = { x: 5, y: 5, z: 0 },
  targets = [],
  radius = 1,
  gridSize = null,
} = {}) {
  const s = String(shape || 'single').toLowerCase();
  const r = Math.max(0, Math.min(6, Math.round(Number(radius) || 0)));
  const cx = Math.round(Number(casterPos?.x) || 0);
  const cy = Math.round(Number(casterPos?.y) || 0);
  const tx = Math.round(Number(targetPos?.x) || 0);
  const ty = Math.round(Number(targetPos?.y) || 0);
  const tz = Number(targetPos?.z) || 0;

  const inBounds = (x, y) => {
    if (!gridSize) return true;
    return x >= 0 && y >= 0 && x < gridSize.width && y < gridSize.height;
  };

  if (s === 'all_targets' && Array.isArray(targets) && targets.length > 0) {
    return targets.map((t, idx) => ({
      x: Number(t.x) || tx,
      y: Number(t.y) || ty,
      z: Number(t.z) || tz,
      targetId: t.id,
      order: idx,
    }));
  }

  if (s === 'single' || r === 0) {
    return [{ x: tx, y: ty, z: tz, order: 0 }];
  }

  const cells = [];
  const push = (x, y, order = 0) => {
    if (!inBounds(x, y)) return;
    if (cells.some(c => c.x === x && c.y === y)) return;
    cells.push({ x, y, z: tz, order });
  };

  if (s === 'radius') {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const dist = Math.abs(dx) + Math.abs(dy);
        if (dist <= r) push(tx + dx, ty + dy, dist);
      }
    }
  } else if (s === 'ring') {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const dist = Math.abs(dx) + Math.abs(dy);
        if (dist === r) push(tx + dx, ty + dy, dist);
      }
    }
  } else if (s === 'cross') {
    push(tx, ty, 0);
    for (let d = 1; d <= r; d++) {
      push(tx + d, ty, d);
      push(tx - d, ty, d);
      push(tx, ty + d, d);
      push(tx, ty - d, d);
    }
  } else if (s === 'line') {
    const dx = tx - cx;
    const dy = ty - cy;
    const len = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / len;
    const uy = dy / len;
    for (let step = 0; step <= r; step++) {
      push(Math.round(tx + ux * step), Math.round(ty + uy * step), step);
    }
  } else if (s === 'cone') {
    const dx = tx - cx;
    const dy = ty - cy;
    const len = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / len;
    const uy = dy / len;
    const px = -uy;
    const py = ux;
    for (let depth = 0; depth <= r; depth++) {
      for (let spread = -depth; spread <= depth; spread++) {
        const gx = Math.round(tx + ux * depth + px * spread);
        const gy = Math.round(ty + uy * depth + py * spread);
        push(gx, gy, depth);
      }
    }
  } else {
    push(tx, ty, 0);
  }

  return cells.length > 0 ? cells : [{ x: tx, y: ty, z: tz, order: 0 }];
}

/**
 * Resolve concrete spawn points for a `@vfx` event given anchor, AoE shape,
 * spread jitter, and runtime context.
 *
 * @param {object} eventArgs
 * @param {Record<string, any>} [context={}]
 * @param {() => number} [rng=Math.random]
 * @returns {Array<{ x: number, y: number, z: number, delayMs: number, progress?: number }>}
 */
export function resolveVfxSpawnPoints(eventArgs = {}, context = {}, rng = Math.random) {
  const anchor = String(eventArgs.anchor || context.anchor || 'target').toLowerCase();
  const aoe = String(
    eventArgs.aoe || eventArgs.aoeShape || context.aoeShape || 'single'
  ).toLowerCase();
  const radius = Number(eventArgs.radius ?? context.aoeRadius ?? 1);
  const staggerMs = Math.max(0, Number(eventArgs.stagger ?? eventArgs.staggerMs ?? 55));
  const spread = Math.max(0, Number(eventArgs.spread ?? 0));

  const casterPos = context.casterPos || { x: 2, y: 5, z: 1 };
  const fallbackTarget = {
    x: Number.isFinite(Number(eventArgs.x)) ? Number(eventArgs.x) : (context.targetPos?.x ?? 5),
    y: Number.isFinite(Number(eventArgs.y)) ? Number(eventArgs.y) : (context.targetPos?.y ?? 5),
    z: Number.isFinite(Number(eventArgs.z)) ? Number(eventArgs.z) : (context.targetPos?.z ?? 1),
  };

  const jitter = pt => {
    if (spread <= 0) return pt;
    return {
      ...pt,
      x: pt.x + (rng() - 0.5) * 2 * spread,
      y: pt.y + (rng() - 0.5) * 2 * spread,
    };
  };

  if (anchor === 'caster') {
    return [jitter({ x: casterPos.x, y: casterPos.y, z: casterPos.z ?? 1, delayMs: 0 })];
  }

  if (anchor === 'caster_to_target') {
    const steps = Math.max(2, Math.min(8, Number(eventArgs.steps) || 4));
    const pts = [];
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      pts.push(
        jitter({
          x: casterPos.x + (fallbackTarget.x - casterPos.x) * t,
          y: casterPos.y + (fallbackTarget.y - casterPos.y) * t,
          z:
            (casterPos.z ?? 1) +
            ((fallbackTarget.z ?? 1) - (casterPos.z ?? 1)) * t +
            Math.sin(t * Math.PI) * 0.6,
          delayMs: Math.round(t * staggerMs * (steps - 1)),
          progress: t,
        })
      );
    }
    return pts;
  }

  if (anchor === 'ground_aoe' || aoe !== 'single') {
    const cells = resolveAoeCells({
      shape: aoe === 'single' ? 'radius' : aoe,
      casterPos,
      targetPos: fallbackTarget,
      targets: context.targets || [],
      radius,
    });
    return cells.map(c =>
      jitter({
        x: c.x,
        y: c.y,
        z: fallbackTarget.z ?? c.z ?? 1,
        delayMs: c.order * staggerMs,
      })
    );
  }

  return [
    jitter({ x: fallbackTarget.x, y: fallbackTarget.y, z: fallbackTarget.z ?? 1, delayMs: 0 }),
  ];
}

export default {
  VFX_ANCHOR_MODES,
  VFX_AOE_SHAPES,
  VFX_TRIGGER_HOOKS,
  createSeededRng,
  resolveVfxValue,
  resolveAoeCells,
  resolveVfxSpawnPoints,
};
