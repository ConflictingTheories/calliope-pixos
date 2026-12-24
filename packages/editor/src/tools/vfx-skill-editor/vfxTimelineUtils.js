import {
  createPixelFrame,
  blitPixelFrameToCanvas,
} from 'pixospritz-core/engine/core/vfx/PixelVfxBuffer.js';
import {
  createPixelVfx,
  createTransition,
} from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';
import {
  VFX_ANCHOR_MODES,
  VFX_AOE_SHAPES,
  VFX_TRIGGER_HOOKS,
  createSeededRng,
  resolveVfxValue,
  resolveAoeCells,
  resolveVfxSpawnPoints,
} from 'pixospritz-core/engine/core/vfx/vfxContext.js';

export { VFX_ANCHOR_MODES, VFX_AOE_SHAPES, VFX_TRIGGER_HOOKS, resolveAoeCells };

export const DEFAULT_TRACKS = [
  { id: 't1', timeMs: 0, command: '@camera', args: 'zoom [distance=12] [pitch=24] [duration=350]' },
  { id: 't2', timeMs: 220, command: '@sprite', args: '$caster anim [name=skill]' },
  {
    id: 't3',
    timeMs: 460,
    command: '@vfx',
    args: 'fire [anchor=target] [aoe=radius] [radius=1] [count=48] [seed=random]',
  },
  { id: 't4', timeMs: 560, command: '@hitstop', args: '140' },
  { id: 't5', timeMs: 620, command: '@damage', args: '$damage [anchor=target] [kind=$kind]' },
];

export const VFX_SKILL_PRESETS = {
  'Crimson Flame (Dynamic)': DEFAULT_TRACKS,
  'Ice Nova (AoE Ring)': [
    {
      id: 'i1',
      timeMs: 0,
      command: '@camera',
      args: 'zoom [distance=11] [pitch=28] [duration=300]',
    },
    {
      id: 'i2',
      timeMs: 200,
      command: '@vfx',
      args: 'ice [anchor=ground_aoe] [aoe=ring] [radius=2] [count=48] [seed=random]',
    },
    { id: 'i3', timeMs: 420, command: '@hitstop', args: '110' },
    {
      id: 'i4',
      timeMs: 460,
      command: '@damage',
      args: '$damage [anchor=all_targets] [kind=$kind]',
    },
  ],
  'Arcane Bolt (Projectile)': [
    { id: 'ab1', timeMs: 0, command: '@sprite', args: '$caster anim [name=cast]' },
    {
      id: 'ab2',
      timeMs: 160,
      command: '@vfx',
      args: 'shadow_bolt [anchor=caster_to_target] [steps=5] [stagger=55] [seed=random]',
    },
    {
      id: 'ab3',
      timeMs: 440,
      command: '@vfx',
      args: 'explosion [anchor=target] [count=42] [seed=random]',
    },
    { id: 'ab4', timeMs: 480, command: '@hitstop', args: '130' },
    { id: 'ab5', timeMs: 520, command: '@damage', args: '$damage [anchor=target] [kind=$kind]' },
  ],
  'Thunder Strike': [
    {
      id: 'th1',
      timeMs: 0,
      command: '@camera',
      args: 'zoom [distance=10] [pitch=22] [duration=250]',
    },
    {
      id: 'th2',
      timeMs: 180,
      command: '@vfx',
      args: 'pick(thunder,lightning,storm_fury) [anchor=target] [count=54] [seed=random]',
    },
    { id: 'th3', timeMs: 260, command: '@hitstop', args: '160' },
    { id: 'th4', timeMs: 320, command: '@damage', args: '$damage [anchor=target] [kind=$kind]' },
  ],
  'Healing Wind': [
    { id: 'h1', timeMs: 0, command: '@sprite', args: '$caster anim [name=cast]' },
    {
      id: 'h2',
      timeMs: 220,
      command: '@vfx',
      args: 'heal [anchor=target] [aoe=cross] [radius=1] [count=42] [seed=random]',
    },
    { id: 'h3', timeMs: 480, command: '@damage', args: '+$heal [anchor=target] [kind=heal]' },
  ],
  'Void Slash': [
    {
      id: 'v1',
      timeMs: 0,
      command: '@camera',
      args: 'zoom [distance=9] [pitch=20] [duration=220]',
    },
    {
      id: 'v2',
      timeMs: 160,
      command: '@vfx',
      args: 'slash [anchor=target] [count=48] [seed=random]',
    },
    {
      id: 'v3',
      timeMs: 260,
      command: '@vfx',
      args: 'void [anchor=target] [aoe=cone] [radius=2] [count=64] [seed=random]',
    },
    { id: 'v4', timeMs: 380, command: '@hitstop', args: '180' },
    {
      id: 'v5',
      timeMs: 440,
      command: '@damage',
      args: '$damage [anchor=all_targets] [kind=$kind]',
    },
  ],
  'Battle Shatter Entry': [
    {
      id: 'b1',
      timeMs: 0,
      command: '@transition',
      args: 'battle_shatter [duration=650] [color=#090d1a] [direction=out]',
    },
    {
      id: 'b2',
      timeMs: 200,
      command: '@vfx',
      args: 'lightning [anchor=target] [count=48] [seed=random]',
    },
  ],
};

/** 5 clean semantic groups replacing the flat 15-button command sprawl. */
export const LANE_GROUPS = [
  {
    id: 'vfx',
    label: 'VFX & Particles',
    color: '#f97316',
    commands: ['@vfx', '@transition'],
  },
  {
    id: 'motion',
    label: 'Motion & Sprites',
    color: '#818cf8',
    commands: ['@sprite'],
  },
  {
    id: 'impact',
    label: 'Combat & Impact',
    color: '#eab308',
    commands: ['@damage', '@hitstop', '@timescale'],
  },
  {
    id: 'camera',
    label: 'Camera & Mood',
    color: '#38bdf8',
    commands: ['@camera', '@effect', '@atmosphere', '@bloom', '@focal', '@light', '@skybox'],
  },
  {
    id: 'audio',
    label: 'Audio & Scripts',
    color: '#22c55e',
    commands: ['@audio', '@script'],
  },
];

export const TIMELINE_LANES = [
  { cmd: '@camera', label: 'Camera', color: '#38bdf8', group: 'camera' },
  { cmd: '@sprite', label: 'Sprite', color: '#818cf8', group: 'motion' },
  { cmd: '@vfx', label: 'Pixel VFX', color: '#f97316', group: 'vfx' },
  { cmd: '@transition', label: 'Transition', color: '#14b8a6', group: 'vfx' },
  { cmd: '@hitstop', label: 'Hitstop', color: '#f43f5e', group: 'impact' },
  { cmd: '@timescale', label: 'Time Scale', color: '#a855f7', group: 'impact' },
  { cmd: '@damage', label: 'Damage', color: '#eab308', group: 'impact' },
  { cmd: '@audio', label: 'Audio', color: '#22c55e', group: 'audio' },
  { cmd: '@effect', label: 'Effect', color: '#c084fc', group: 'camera' },
  { cmd: '@atmosphere', label: 'Atmosphere', color: '#06b6d4', group: 'camera' },
  { cmd: '@bloom', label: 'Bloom', color: '#facc15', group: 'camera' },
  { cmd: '@focal', label: 'Focal', color: '#94a3b8', group: 'camera' },
  { cmd: '@light', label: 'Light', color: '#fde047', group: 'camera' },
  { cmd: '@skybox', label: 'Skybox', color: '#60a5fa', group: 'camera' },
  { cmd: '@script', label: 'Script', color: '#ec4899', group: 'audio' },
];

export function compileTracksToPxc(skillName, tracks) {
  const sorted = [...tracks].sort((a, b) => a.timeMs - b.timeMs);
  const lines = [`# Skill Cutaway: ${skillName}`, '@live3d on'];
  let lastTime = 0;
  for (const step of sorted) {
    const delta = Math.max(0, (step.timeMs || 0) - lastTime);
    if (delta > 0) lines.push(`@wait ${delta}`);
    lines.push(`${step.command} ${step.args}`.trim());
    lastTime = step.timeMs || lastTime;
  }
  lines.push('@live3d off', '@end');
  return lines.join('\n');
}

export function parsePxcToTracks(pxcSource = '') {
  const lines = String(pxcSource || '').split(/\r?\n/);
  let skillName = '';
  const tracks = [];
  let currentTimeMs = 0;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const titleMatch = line.match(/^#\s*Skill Cutaway:\s*(.+)$/i);
    if (titleMatch) {
      skillName = titleMatch[1].trim();
      continue;
    }
    if (line.startsWith('#')) continue;
    const waitMatch = line.match(/^@wait\s+(\d+)/i);
    if (waitMatch) {
      currentTimeMs += Number(waitMatch[1]) || 0;
      continue;
    }
    if (/^@(live3d|end)\b/i.test(line)) continue;
    const cmdMatch = line.match(/^(@\S+)(?:\s+(.*))?$/);
    if (cmdMatch) {
      tracks.push({
        id: `pxc_${tracks.length + 1}`,
        timeMs: currentTimeMs,
        command: cmdMatch[1],
        args: (cmdMatch[2] || '').trim(),
      });
    }
  }
  return { skillName, tracks };
}

export function parseBracketArgs(argsStr = '') {
  const result = { positional: [] };
  const tokens = String(argsStr).trim().split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    const match = tok.match(/^\[([^=\]]+)=([^\]]*)\]$/);
    if (match) {
      result[match[1].toLowerCase()] = match[2];
    } else {
      result.positional.push(tok);
    }
  }
  return result;
}

export function formatBracketArgs(positional = [], params = {}) {
  const parts = positional.filter(Boolean);
  for (const [k, v] of Object.entries(params)) {
    if (v !== '' && v !== undefined && v !== null) {
      parts.push(`[${k}=${v}]`);
    }
  }
  return parts.join(' ');
}

/**
 * Convert canvas pixel coordinates to isometric 8x8 grid coordinates for
 * interactive visual Caster/Target placement on the VFX stage.
 */
export function screenToIsoCell(px, py, width, height) {
  const tileW = 36;
  const tileH = 18;
  const dx = px - width / 2;
  const dy = py - height * 0.56;
  const a = dx / (tileW / 2);
  const b = dy / (tileH / 2);
  const gx = Math.round((a + b) / 2 + 4);
  const gy = Math.round((b - a) / 2 + 4);
  return {
    x: Math.max(0, Math.min(7, gx)),
    y: Math.max(0, Math.min(7, gy)),
  };
}

/**
 * Renders one preview frame of the VFX timeline onto a 2D canvas with live
 * AoE footprint highlighting, caster->target trajectory arcs, multi-target
 * units, and runtime-resolved dynamic expressions (`$damage`, `pick()`, `seed=random`).
 */
export function renderVfxPreviewFrame(ctx, width, height, tracks, playheadMs, previewOpts = {}) {
  const casterCoord = previewOpts.casterCoord || { x: 2, y: 5, z: 0 };
  const targetCoord = previewOpts.targetCoord || { x: 5, y: 5, z: 0 };
  const casterLabel = previewOpts.casterLabel || 'hero';
  const targeting = previewOpts.targeting || {};
  const sim = previewOpts.runtimeContext || {};

  const extraTargets = sim.multiTarget
    ? [
        {
          id: 'target_1',
          x: targetCoord.x,
          y: targetCoord.y,
          z: 0,
          damage: sim.damage ?? 1240,
          isCrit: Boolean(sim.isCrit),
        },
        {
          id: 'target_2',
          x: Math.min(7, targetCoord.x + 1),
          y: Math.max(0, targetCoord.y - 1),
          z: 0,
          damage: Math.round((sim.damage ?? 1240) * 0.85),
          isCrit: false,
        },
        {
          id: 'target_3',
          x: Math.max(0, targetCoord.x - 1),
          y: Math.min(7, targetCoord.y + 1),
          z: 0,
          damage: Math.round((sim.damage ?? 1240) * 0.92),
          isCrit: Boolean(sim.isCrit),
        },
      ]
    : [
        {
          id: 'target_1',
          x: targetCoord.x,
          y: targetCoord.y,
          z: 0,
          damage: sim.damage ?? 1240,
          isCrit: Boolean(sim.isCrit),
        },
      ];

  const runtimeCtx = {
    casterId: casterLabel,
    targetId: 'target_1',
    casterPos: { x: casterCoord.x, y: casterCoord.y, z: 1 },
    targetPos: { x: targetCoord.x, y: targetCoord.y, z: 1 },
    targets: extraTargets,
    damage: sim.damage ?? 1240,
    heal: sim.heal ?? 680,
    isCrit: Boolean(sim.isCrit),
    kind: sim.isCrit ? 'crit' : 'damage',
    element: sim.element || 'fire',
    anchor: targeting.anchor || 'target',
    aoeShape: targeting.aoeShape || 'single',
    aoeRadius: targeting.aoeRadius ?? 1,
  };

  ctx.clearRect(0, 0, width, height);

  let zoom = 1.0;
  let shakeX = 0;
  let shakeY = 0;
  let flashAlpha = 0;

  const sorted = [...tracks].sort((a, b) => (a.timeMs || 0) - (b.timeMs || 0));

  for (const step of sorted) {
    const start = step.timeMs || 0;
    const elapsed = playheadMs - start;
    if (elapsed < 0) continue;
    const parsed = parseBracketArgs(step.args);

    if (step.command === '@camera') {
      const dur = Math.max(50, Number(parsed.duration) || 350);
      const t = Math.min(1, elapsed / dur);
      const targetDist = Number(parsed.distance) || 12;
      const targetZoom = Math.max(0.75, Math.min(1.6, 16 / targetDist));
      zoom = 1 + (targetZoom - 1) * t;
    } else if (step.command === '@hitstop') {
      const dur = Math.max(60, Number(parsed.positional[0]) || 120);
      if (elapsed < dur) {
        const decay = 1 - elapsed / dur;
        shakeX = Math.sin(elapsed * 0.9) * 7 * decay;
        shakeY = Math.cos(elapsed * 1.1) * 5 * decay;
        flashAlpha = Math.max(flashAlpha, 0.38 * decay);
      }
    }
  }

  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#090d1a');
  bg.addColorStop(1, '#111827');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(width / 2 + shakeX, height * 0.56 + shakeY);
  ctx.scale(zoom, zoom);

  const tileW = 36;
  const tileH = 18;
  const iso = (gx, gy, gz = 0) => ({
    x: (gx - gy) * (tileW / 2),
    y: (gx + gy) * (tileH / 2) - gz * 18,
  });

  // Compute live AoE footprint for visual grid highlighting
  const aoeCells = resolveAoeCells({
    shape: targeting.aoeShape || 'single',
    casterPos: casterCoord,
    targetPos: targetCoord,
    targets: extraTargets,
    radius: targeting.aoeRadius ?? 1,
    gridSize: { width: 8, height: 8 },
  });
  const aoeKeySet = new Set(aoeCells.map(c => `${c.x},${c.y}`));

  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const p0 = iso(x - 4, y - 4);
      const p1 = iso(x - 3, y - 4);
      const p2 = iso(x - 3, y - 3);
      const p3 = iso(x - 4, y - 3);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.closePath();
      const isPrimaryTarget = x === targetCoord.x && y === targetCoord.y;
      const isCaster = x === casterCoord.x && y === casterCoord.y;
      const isAoe = aoeKeySet.has(`${x},${y}`);
      ctx.fillStyle = isPrimaryTarget
        ? 'rgba(239, 68, 68, 0.34)'
        : isAoe
          ? 'rgba(245, 158, 11, 0.26)'
          : isCaster
            ? 'rgba(56, 189, 248, 0.22)'
            : (x + y) % 2 === 0
              ? 'rgba(30, 41, 59, 0.85)'
              : 'rgba(15, 23, 42, 0.85)';
      ctx.fill();
      ctx.strokeStyle = isPrimaryTarget
        ? 'rgba(248, 113, 113, 0.85)'
        : isAoe
          ? 'rgba(251, 191, 36, 0.7)'
          : 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = isAoe || isPrimaryTarget ? 1.4 : 1;
      ctx.stroke();
    }
  }

  // Draw Caster -> Target trajectory arc when targeting uses caster_to_target
  const casterPos = iso(casterCoord.x - 4, casterCoord.y - 4);
  const targetPos = iso(targetCoord.x - 4, targetCoord.y - 4);
  if (targeting.anchor === 'caster_to_target') {
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(casterPos.x, casterPos.y - 12);
    ctx.quadraticCurveTo(
      (casterPos.x + targetPos.x) / 2,
      Math.min(casterPos.y, targetPos.y) - 42,
      targetPos.x,
      targetPos.y - 12
    );
    ctx.stroke();
    ctx.restore();
  }

  let casterLift = 0;
  let casterGlow = false;
  for (const step of sorted) {
    if (step.command === '@sprite' && playheadMs >= (step.timeMs || 0)) {
      const elapsed = playheadMs - (step.timeMs || 0);
      if (elapsed < 500) {
        casterLift = Math.sin((elapsed / 500) * Math.PI) * 14;
        casterGlow = true;
      }
    }
  }

  // Draw Caster
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse?.(casterPos.x, casterPos.y + 4, 10, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = casterGlow ? '#38bdf8' : '#60a5fa';
  ctx.fillRect(casterPos.x - 8, casterPos.y - 24 - casterLift, 16, 24);
  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(casterPos.x - 5, casterPos.y - 21 - casterLift, 10, 8);
  ctx.font = '10px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#93c5fd';
  ctx.fillText(casterLabel, casterPos.x, casterPos.y - 28 - casterLift);

  // Draw Target(s)
  for (const tUnit of extraTargets) {
    const tp = iso(tUnit.x - 4, tUnit.y - 4);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse?.(tp.x, tp.y + 4, 10, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = tUnit.id === 'target_1' ? '#f87171' : '#fb923c';
    ctx.fillRect(tp.x - 8, tp.y - 24, 16, 24);
    ctx.fillStyle = '#fecaca';
    ctx.fillText(tUnit.id === 'target_1' ? 'target' : tUnit.id, tp.x, tp.y - 28);
  }

  // Native Dual-Buffer Pixel-Art VFX & Transitions (with dynamic resolution & AoE fan-out)
  const pxW = Math.max(1, Math.floor(width / 2));
  const pxH = Math.max(1, Math.floor(height / 2));
  const pixelFrame = createPixelFrame(pxW, pxH);
  let hasPixelDraws = false;
  const baseRollSeed = Number(sim.seedRoll) || 101;

  for (let idx = 0; idx < sorted.length; idx++) {
    const step = sorted[idx];
    if (step.command === '@vfx') {
      const elapsedMs = playheadMs - (step.timeMs || 0);
      if (elapsedMs < 0) continue;
      const parsed = parseBracketArgs(step.args);
      const stepSeed =
        parsed.seed === 'random' || parsed.seed === 'rnd'
          ? baseRollSeed + idx * 31
          : Number.isFinite(Number(parsed.seed))
            ? Number(parsed.seed)
            : baseRollSeed + idx * 17;
      const rng = createSeededRng(stepSeed);
      const kind = String(
        resolveVfxValue(parsed.positional[0] || 'fire', runtimeCtx, rng) || 'fire'
      );

      const spawnPts = resolveVfxSpawnPoints(
        {
          ...parsed,
          anchor: parsed.anchor || targeting.anchor || 'target',
          aoe: parsed.aoe || targeting.aoeShape || 'single',
          radius: parsed.radius ?? targeting.aoeRadius ?? 1,
          stagger: parsed.stagger ?? targeting.staggerMs ?? 55,
        },
        runtimeCtx,
        rng
      );

      const palette = parsed.palette
        ? String(parsed.palette)
            .split(',')
            .map(c => c.trim())
            .filter(Boolean)
        : undefined;

      for (let pIdx = 0; pIdx < spawnPts.length; pIdx++) {
        const pt = spawnPts[pIdx];
        const localElapsed = elapsedMs - (pt.delayMs || 0);
        if (localElapsed < 0) continue;
        const origin = iso(pt.x - 4, pt.y - 4, pt.z ?? 1);
        const screenX = width / 2 + shakeX + origin.x * zoom;
        const screenY = height * 0.56 + shakeY + origin.y * zoom;
        let scaleVal = parsed.scale !== undefined ? Number(parsed.scale) : undefined;
        if (parsed.scalejitter && Number(parsed.scalejitter) > 0) {
          scaleVal = Math.max(
            0.25,
            (scaleVal ?? 1) + (rng() - 0.5) * 2 * Number(parsed.scalejitter)
          );
        }
        const fx = createPixelVfx(kind, {
          x: screenX / 2,
          y: screenY / 2,
          count: Math.max(
            8,
            Math.round((Number(parsed.count) || 36) / Math.max(1, Math.sqrt(spawnPts.length)))
          ),
          ...(palette ? { palette } : {}),
          ...(scaleVal !== undefined ? { scale: scaleVal } : {}),
          ...(parsed.intensity !== undefined ? { intensity: Number(parsed.intensity) } : {}),
          seed: stepSeed + pIdx * 13,
          ...(parsed.duration !== undefined ? { duration: Number(parsed.duration) } : {}),
          ...(parsed.loop !== undefined
            ? { loop: parsed.loop === 'true' || parsed.loop === true }
            : {}),
        });
        if (localElapsed / 1000 <= (fx.duration || 0.85)) {
          fx.seek(localElapsed / 1000);
          fx.draw(pixelFrame, 'back');
          fx.draw(pixelFrame, 'front');
          hasPixelDraws = true;
        }
      }
    } else if (step.command === '@transition') {
      const elapsedMs = playheadMs - (step.timeMs || 0);
      if (elapsedMs < 0) continue;
      const parsed = parseBracketArgs(step.args);
      const kind = parsed.positional[0] || 'bayer_fade';
      const durSec = Math.max(0.1, (Number(parsed.duration) || 600) / 1000);
      if (elapsedMs / 1000 <= durSec) {
        const tr = createTransition(kind, {
          duration: durSec,
          color: parsed.color || '#090d1a',
          direction: parsed.direction || 'out',
        });
        tr.seek(elapsedMs / 1000);
        tr.draw(pixelFrame, 'front');
        hasPixelDraws = true;
      }
    }
  }

  // Dynamic Damage Popups
  for (let idx = 0; idx < sorted.length; idx++) {
    const step = sorted[idx];
    if (step.command !== '@damage') continue;
    const elapsed = playheadMs - (step.timeMs || 0);
    const lifetime = 700;
    if (elapsed < 0 || elapsed > lifetime) continue;

    const parsed = parseBracketArgs(step.args);
    const rng = createSeededRng(baseRollSeed + idx * 19);
    const rawAmount = parsed.positional[0] || '$damage';
    const resolvedKind = String(
      resolveVfxValue(parsed.kind || '$kind', runtimeCtx, rng) || 'damage'
    );
    const anchor = String(parsed.anchor || 'target').toLowerCase();

    const popupTargets =
      anchor === 'all_targets'
        ? extraTargets
        : anchor === 'caster'
          ? [
              {
                x: casterCoord.x,
                y: casterCoord.y,
                damage: resolveVfxValue(rawAmount, runtimeCtx, rng),
                isCrit: resolvedKind === 'crit',
              },
            ]
          : [
              {
                x: parsed.x !== undefined ? Number(parsed.x) : targetCoord.x,
                y: parsed.y !== undefined ? Number(parsed.y) : targetCoord.y,
                damage: resolveVfxValue(rawAmount, runtimeCtx, rng),
                isCrit: resolvedKind === 'crit',
              },
            ];

    const progress = elapsed / lifetime;
    const yOffset = Math.sin(Math.min(1, progress * 2) * (Math.PI / 2)) * 28;

    for (const pt of popupTargets) {
      const origin = iso(pt.x - 4, pt.y - 4, 1.5);
      const isCrit = pt.isCrit || resolvedKind === 'crit';
      const isHeal = resolvedKind === 'heal' || String(pt.damage).startsWith('+');
      ctx.save();
      ctx.globalAlpha = progress > 0.7 ? (1 - progress) / 0.3 : 1;
      ctx.font = isCrit ? 'bold 18px ui-monospace, monospace' : 'bold 14px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000';
      ctx.fillText(String(pt.damage), origin.x + 1, origin.y - yOffset + 1);
      ctx.fillStyle = isHeal ? '#4ade80' : isCrit ? '#fde047' : '#ffffff';
      ctx.fillText(String(pt.damage), origin.x, origin.y - yOffset);
      ctx.restore();
    }
  }

  ctx.restore();

  if (hasPixelDraws) {
    blitPixelFrameToCanvas(pixelFrame, ctx, 0, 0, width, height);
  }

  if (flashAlpha > 0) {
    ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`;
    ctx.fillRect(0, 0, width, height);
  }
}
