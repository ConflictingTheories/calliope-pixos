import {
  createPixelFrame,
  blitPixelFrameToCanvas,
} from 'pixospritz-core/engine/core/vfx/PixelVfxBuffer.js';
import {
  createPixelVfx,
  createTransition,
} from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';

export const DEFAULT_TRACKS = [
  { id: 't1', timeMs: 0, command: '@camera', args: 'zoom [distance=12] [pitch=24] [duration=350]' },
  { id: 't2', timeMs: 250, command: '@sprite', args: 'hero anim [name=skill]' },
  { id: 't3', timeMs: 500, command: '@vfx', args: 'fire [x=5] [y=5] [z=1] [count=48]' },
  { id: 't4', timeMs: 600, command: '@hitstop', args: '140' },
  { id: 't5', timeMs: 650, command: '@damage', args: '9999 [x=5] [y=5] [kind=crit]' },
];

export const VFX_PRESETS = {
  'Crimson Flame': DEFAULT_TRACKS,
  'Ice Nova': [
    {
      id: 'i1',
      timeMs: 0,
      command: '@camera',
      args: 'zoom [distance=11] [pitch=28] [duration=300]',
    },
    { id: 'i2', timeMs: 200, command: '@vfx', args: 'ice [x=5] [y=5] [z=1] [count=64]' },
    { id: 'i3', timeMs: 420, command: '@hitstop', args: '110' },
    { id: 'i4', timeMs: 460, command: '@damage', args: '4200 [x=5] [y=5] [kind=crit]' },
  ],
  'Thunder Strike': [
    {
      id: 'th1',
      timeMs: 0,
      command: '@camera',
      args: 'zoom [distance=10] [pitch=22] [duration=250]',
    },
    { id: 'th2', timeMs: 180, command: '@vfx', args: 'thunder [x=5] [y=5] [z=2] [count=54]' },
    { id: 'th3', timeMs: 260, command: '@hitstop', args: '160' },
    { id: 'th4', timeMs: 320, command: '@damage', args: '7777 [x=5] [y=5] [kind=crit]' },
  ],
  'Healing Wind': [
    { id: 'h1', timeMs: 0, command: '@sprite', args: 'cleric anim [name=cast]' },
    { id: 'h2', timeMs: 220, command: '@vfx', args: 'heal [x=5] [y=5] [z=0] [count=42]' },
    { id: 'h3', timeMs: 480, command: '@damage', args: '+1800 [x=5] [y=5]' },
  ],
  'Void Slash': [
    {
      id: 'v1',
      timeMs: 0,
      command: '@camera',
      args: 'zoom [distance=9] [pitch=20] [duration=220]',
    },
    { id: 'v2', timeMs: 160, command: '@vfx', args: 'slash [x=5] [y=5] [z=1] [count=48]' },
    { id: 'v3', timeMs: 260, command: '@vfx', args: 'void [x=5] [y=5] [z=1] [count=72]' },
    { id: 'v4', timeMs: 380, command: '@hitstop', args: '180' },
    { id: 'v5', timeMs: 440, command: '@damage', args: '12500 [x=5] [y=5] [kind=crit]' },
  ],
  'Pixel Explosion': [
    {
      id: 'e1',
      timeMs: 0,
      command: '@camera',
      args: 'zoom [distance=11] [pitch=24] [duration=250]',
    },
    { id: 'e2', timeMs: 180, command: '@vfx', args: 'explosion [x=5] [y=5] [z=1] [count=64]' },
    { id: 'e3', timeMs: 280, command: '@hitstop', args: '150' },
    { id: 'e4', timeMs: 340, command: '@damage', args: '8400 [x=5] [y=5] [kind=crit]' },
  ],
  'Battle Shatter Entry': [
    {
      id: 'b1',
      timeMs: 0,
      command: '@transition',
      args: 'battle_shatter [duration=650] [color=#090d1a] [direction=out]',
    },
    { id: 'b2', timeMs: 200, command: '@vfx', args: 'lightning [x=5] [y=5] [z=1] [count=48]' },
  ],
};

export const TIMELINE_LANES = [
  { cmd: '@camera', label: 'Camera', color: '#38bdf8' },
  { cmd: '@sprite', label: 'Sprite', color: '#818cf8' },
  { cmd: '@vfx', label: 'Pixel VFX', color: '#f97316' },
  { cmd: '@transition', label: 'Transition', color: '#14b8a6' },
  { cmd: '@hitstop', label: 'Hitstop', color: '#f43f5e' },
  { cmd: '@timescale', label: 'Time Scale', color: '#a855f7' },
  { cmd: '@damage', label: 'Damage', color: '#eab308' },
  { cmd: '@audio', label: 'Audio', color: '#22c55e' },
  { cmd: '@effect', label: 'Effect', color: '#c084fc' },
  { cmd: '@atmosphere', label: 'Atmosphere', color: '#06b6d4' },
  { cmd: '@bloom', label: 'Bloom', color: '#facc15' },
  { cmd: '@focal', label: 'Focal', color: '#94a3b8' },
  { cmd: '@light', label: 'Light', color: '#fde047' },
  { cmd: '@skybox', label: 'Skybox', color: '#60a5fa' },
  { cmd: '@script', label: 'Script', color: '#ec4899' },
];

/**
 * Compiles timeline tracks into a SpritzCut `.pxc` cutaway script.
 * @param {string} skillName - Skill name.
 * @param {Array<object>} tracks - Timeline keyframe tracks.
 * @returns {string}
 */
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

/**
 * Parses a SpritzCut `.pxc` cutaway script back into timeline tracks.
 * @param {string} [pxcSource=''] - Raw `.pxc` source text.
 * @returns {{ skillName: string, tracks: Array<object> }}
 */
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

/**
 * Parses positional tokens and `[key=value]` bracket arguments from a PXC command line.
 * @param {string} [argsStr='']
 * @returns {{ positional: string[], [key: string]: any }}
 */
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

/**
 * Formats positional tokens and a parameter map into PXC bracket-arg syntax.
 * @param {string[]} [positional=[]]
 * @param {Record<string, any>} [params={}]
 * @returns {string}
 */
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
 * Renders one preview frame of the VFX timeline onto a 2D canvas.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} width
 * @param {number} height
 * @param {Array<object>} tracks
 * @param {number} playheadMs
 * @param {object} [previewOpts={}]
 */
export function renderVfxPreviewFrame(ctx, width, height, tracks, playheadMs, previewOpts = {}) {
  const casterCoord = previewOpts.casterCoord || { x: 2, y: 5 };
  const targetCoord = previewOpts.targetCoord || { x: 5, y: 5 };
  const casterLabel = previewOpts.casterLabel || 'hero';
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
      const isTarget = x === targetCoord.x && y === targetCoord.y;
      ctx.fillStyle = isTarget
        ? 'rgba(239, 68, 68, 0.22)'
        : (x + y) % 2 === 0
          ? 'rgba(30, 41, 59, 0.85)'
          : 'rgba(15, 23, 42, 0.85)';
      ctx.fill();
      ctx.strokeStyle = isTarget ? 'rgba(248, 113, 113, 0.7)' : 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  const casterPos = iso(casterCoord.x - 4, casterCoord.y - 4);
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

  const targetPos = iso(targetCoord.x - 4, targetCoord.y - 4);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse?.(targetPos.x, targetPos.y + 4, 10, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f87171';
  ctx.fillRect(targetPos.x - 8, targetPos.y - 24, 16, 24);
  ctx.fillStyle = '#fca5a5';
  ctx.fillText('target', targetPos.x, targetPos.y - 28);

  // Native Dual-Buffer Pixel-Art VFX & Transitions (rendered at 2x crisp integer pixel scale)
  const pxW = Math.max(1, Math.floor(width / 2));
  const pxH = Math.max(1, Math.floor(height / 2));
  const pixelFrame = createPixelFrame(pxW, pxH);
  let hasPixelDraws = false;

  for (const step of sorted) {
    if (step.command === '@vfx') {
      const elapsedMs = playheadMs - (step.timeMs || 0);
      if (elapsedMs < 0) continue;
      const parsed = parseBracketArgs(step.args);
      const kind = parsed.positional[0] || 'fire';
      const gx = Number(parsed.x ?? 5) - 4;
      const gy = Number(parsed.y ?? 5) - 4;
      const gz = Number(parsed.z ?? 1);
      const origin = iso(gx, gy, gz);
      const screenX = width / 2 + shakeX + origin.x * zoom;
      const screenY = height * 0.56 + shakeY + origin.y * zoom;
      const palette = parsed.palette
        ? String(parsed.palette)
            .split(',')
            .map(c => c.trim())
            .filter(Boolean)
        : undefined;
      const fx = createPixelVfx(kind, {
        x: screenX / 2,
        y: screenY / 2,
        count: Number(parsed.count) || 36,
        ...(palette ? { palette } : {}),
        ...(parsed.scale !== undefined ? { scale: Number(parsed.scale) } : {}),
        ...(parsed.intensity !== undefined ? { intensity: Number(parsed.intensity) } : {}),
        ...(parsed.seed !== undefined ? { seed: Number(parsed.seed) } : {}),
        ...(parsed.duration !== undefined ? { duration: Number(parsed.duration) } : {}),
        ...(parsed.loop !== undefined
          ? { loop: parsed.loop === 'true' || parsed.loop === true }
          : {}),
      });
      if (elapsedMs / 1000 <= (fx.duration || 0.85)) {
        fx.seek(elapsedMs / 1000);
        fx.draw(pixelFrame, 'back');
        fx.draw(pixelFrame, 'front');
        hasPixelDraws = true;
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

  for (const step of sorted) {
    if (step.command !== '@damage') continue;
    const elapsed = playheadMs - (step.timeMs || 0);
    const lifetime = 700;
    if (elapsed < 0 || elapsed > lifetime) continue;

    const parsed = parseBracketArgs(step.args);
    const amount = parsed.positional[0] || '999';
    const isCrit = parsed.kind === 'crit';
    const gx = Number(parsed.x ?? 5) - 4;
    const gy = Number(parsed.y ?? 5) - 4;
    const origin = iso(gx, gy, 1.5);
    const progress = elapsed / lifetime;
    const yOffset = Math.sin(Math.min(1, progress * 2) * (Math.PI / 2)) * 28;

    ctx.save();
    ctx.globalAlpha = progress > 0.7 ? (1 - progress) / 0.3 : 1;
    ctx.font = isCrit ? 'bold 18px ui-monospace, monospace' : 'bold 14px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#000';
    ctx.fillText(amount, origin.x + 1, origin.y - yOffset + 1);
    ctx.fillStyle = isCrit ? '#fde047' : '#ffffff';
    ctx.fillText(amount, origin.x, origin.y - yOffset);
    ctx.restore();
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
