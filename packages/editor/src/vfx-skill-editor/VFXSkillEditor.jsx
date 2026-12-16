import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import { Play, Pause, RotateCcw, ExternalLink } from 'lucide-react';
import {
  createPixelFrame,
  blitPixelFrameToCanvas,
} from 'pixospritz-core/engine/core/vfx/PixelVfxBuffer.js';
import {
  createPixelVfx,
  createTransition,
  listPixelVfx,
  listTransitions,
  listPixelVfxCategories,
  getPixelVfxInfo,
} from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';
import {
  BUILTIN_VFX_DEFINITIONS,
  buildVfxArgs,
} from 'pixospritz-core/engine/core/vfx/builtinVfxDefinitions.js';
import { normalizeVfxStepsToTracks } from 'pixospritz-core/engine/core/cutscene/PxcParser.js';
import { Button } from '@pixospritz/ui';
import { keymap } from '../shell/commands/keymap.js';
import { useToolUndoRegistration } from '../shared/hooks/useToolUndoRegistration.js';
import { useUndoHistory } from '../shared/hooks/useUndoHistory.js';
import './VFXSkillEditor.css';

const EMPTY_FILES = [];

const DEFAULT_TRACKS = [
  { id: 't1', timeMs: 0, command: '@camera', args: 'zoom [distance=12] [pitch=24] [duration=350]' },
  { id: 't2', timeMs: 250, command: '@sprite', args: 'hero anim [name=skill]' },
  { id: 't3', timeMs: 500, command: '@vfx', args: 'fire [x=5] [y=5] [z=1] [count=48]' },
  { id: 't4', timeMs: 600, command: '@hitstop', args: '140' },
  { id: 't5', timeMs: 650, command: '@damage', args: '9999 [x=5] [y=5] [kind=crit]' },
];

const VFX_PRESETS = {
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

/**
 * Compiles tracks to PXC.
 * @param {string} skillName - Skill name.
 * @param {*} tracks - Tracks.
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
 * Parses PXC to tracks.
 * @param {string} [pxcSource] - PXC source.
 * @returns {{ skillName: string, tracks: Array<any> }}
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
 * Parses bracket args.
 * @param {string} [argsStr] - Args str.
 * @returns {{ positional: Array<any> }}
 */
function parseBracketArgs(argsStr = '') {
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
 * Formats bracket args.
 * @param {Array} [positional] - Positional.
 * @param {Object} [params] - Params.
 * @returns {string}
 */
function formatBracketArgs(positional = [], params = {}) {
  const parts = positional.filter(Boolean);
  for (const [k, v] of Object.entries(params)) {
    if (v !== '' && v !== undefined && v !== null) {
      parts.push(`[${k}=${v}]`);
    }
  }
  return parts.join(' ');
}

/**
 * Renders VFX preview frame.
 * @param {CanvasRenderingContext2D} ctx - Ctx.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @param {*} tracks - Tracks.
 * @param {number} playheadMs - Playhead ms.
 * @param {Object} [previewOpts] - Preview opts.
 */
function renderVfxPreviewFrame(ctx, width, height, tracks, playheadMs, previewOpts = {}) {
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

const TIMELINE_LANES = [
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
 * Renders the TypedArgsEditor component.
 * @param {{ step: Record<string, any>, onChangeArgs: Function, spriteIds?: Array<any>, audioFiles?: Array<any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
function TypedArgsEditor({
  step,
  onChangeArgs,
  spriteIds = EMPTY_FILES,
  audioFiles = EMPTY_FILES,
  scriptFiles = EMPTY_FILES,
  onOpenAsset = null,
}) {
  const parsed = parseBracketArgs(step.args);
  const inputStyle = {
    background: 'var(--color-bg-elevated)',
    color: 'var(--color-text-primary)',
    border: '1px solid var(--color-border-default)',
    borderRadius: 4,
    padding: '2px 5px',
    fontSize: 11,
    width: 58,
  };

  if (step.command === '@camera') {
    const camMode = parsed.positional[0] || 'zoom';
    const emitCam = (mode, params) => onChangeArgs(formatBracketArgs([mode], params));
    return (
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flex: 1, alignItems: 'center' }}>
        <select
          aria-label="Camera mode"
          value={camMode}
          onChange={e => {
            const next = e.target.value;
            if (next === 'shake') {
              emitCam(next, { intensity: parsed.intensity ?? 6, duration: parsed.duration ?? 260 });
            } else if (next === 'pan' || next === 'focus') {
              emitCam(next, { x: parsed.x ?? 5, y: parsed.y ?? 5, duration: parsed.duration ?? 350 });
            } else if (next === 'pop' || next === 'reset') {
              emitCam(next, { duration: parsed.duration ?? 300 });
            } else {
              emitCam(next, {
                distance: parsed.distance ?? 12,
                pitch: parsed.pitch ?? 24,
                duration: parsed.duration ?? 350,
              });
            }
          }}
          style={{ ...inputStyle, width: 72 }}
        >
          {['zoom', 'shake', 'pan', 'focus', 'pop', 'reset'].map(m => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        {camMode === 'shake' && (
          <label style={{ fontSize: 10 }}>
            Int{' '}
            <input
              type="number"
              step="0.5"
              aria-label="Shake intensity"
              value={Number(parsed.intensity ?? 6)}
              onChange={e =>
                emitCam(camMode, {
                  intensity: e.target.value,
                  duration: parsed.duration ?? 260,
                })
              }
              style={inputStyle}
            />
          </label>
        )}
        {(camMode === 'pan' || camMode === 'focus') && (
          <>
            <label style={{ fontSize: 10 }}>
              X{' '}
              <input
                type="number"
                aria-label="Camera X"
                value={Number(parsed.x ?? 5)}
                onChange={e =>
                  emitCam(camMode, {
                    x: e.target.value,
                    y: parsed.y ?? 5,
                    duration: parsed.duration ?? 350,
                  })
                }
                style={{ ...inputStyle, width: 44 }}
              />
            </label>
            <label style={{ fontSize: 10 }}>
              Y{' '}
              <input
                type="number"
                aria-label="Camera Y"
                value={Number(parsed.y ?? 5)}
                onChange={e =>
                  emitCam(camMode, {
                    x: parsed.x ?? 5,
                    y: e.target.value,
                    duration: parsed.duration ?? 350,
                  })
                }
                style={{ ...inputStyle, width: 44 }}
              />
            </label>
          </>
        )}
        {camMode === 'zoom' && (
          <>
            <label style={{ fontSize: 10 }}>
              Dist{' '}
              <input
                type="number"
                aria-label="Camera distance"
                value={Number(parsed.distance ?? 12)}
                onChange={e =>
                  emitCam(camMode, {
                    distance: e.target.value,
                    pitch: parsed.pitch ?? 24,
                    duration: parsed.duration ?? 350,
                  })
                }
                style={inputStyle}
              />
            </label>
            <label style={{ fontSize: 10 }}>
              Pitch{' '}
              <input
                type="number"
                aria-label="Camera pitch"
                value={Number(parsed.pitch ?? 24)}
                onChange={e =>
                  emitCam(camMode, {
                    distance: parsed.distance ?? 12,
                    pitch: e.target.value,
                    duration: parsed.duration ?? 350,
                  })
                }
                style={inputStyle}
              />
            </label>
          </>
        )}
        <label style={{ fontSize: 10 }}>
          Dur(ms){' '}
          <input
            type="number"
            aria-label="Camera duration"
            value={Number(parsed.duration ?? 350)}
            onChange={e => {
              const params = { duration: e.target.value };
              if (camMode === 'shake') params.intensity = parsed.intensity ?? 6;
              else if (camMode === 'pan' || camMode === 'focus') {
                params.x = parsed.x ?? 5;
                params.y = parsed.y ?? 5;
              } else if (camMode === 'zoom') {
                params.distance = parsed.distance ?? 12;
                params.pitch = parsed.pitch ?? 24;
              }
              emitCam(camMode, params);
            }}
            style={inputStyle}
          />
        </label>
      </div>
    );
  }

  if (step.command === '@vfx') {
    const kind = parsed.positional[0] || 'fire';
    const categories = listPixelVfxCategories();
    const emit = patch => {
      const base = {
        x: parsed.x ?? 5,
        y: parsed.y ?? 5,
        z: parsed.z ?? 1,
        count: parsed.count ?? 48,
      };
      const extra = {};
      for (const key of ['scale', 'intensity', 'duration', 'palette', 'seed']) {
        if (parsed[key] !== undefined) extra[key] = parsed[key];
      }
      if (parsed.loop !== undefined) extra.loop = parsed.loop;
      onChangeArgs(formatBracketArgs([patch.kind ?? kind], { ...base, ...extra, ...patch }));
    };
    const palette = String(parsed.palette || '')
      .split(',')
      .map(c => c.trim())
      .filter(Boolean);
    const info = getPixelVfxInfo(kind);
    return (
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flex: 1, alignItems: 'center' }}>
        <select
          aria-label="VFX effect"
          value={kind}
          onChange={e => emit({ kind: e.target.value })}
          style={{ ...inputStyle, width: 108 }}
        >
          {categories.map(cat => (
            <optgroup key={cat} label={cat}>
              {listPixelVfx()
                .filter(fx => fx.category === cat)
                .map(fx => (
                  <option key={fx.id} value={fx.id}>
                    {fx.label}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <label style={{ fontSize: 10 }}>
          X{' '}
          <input
            type="number"
            aria-label="VFX X"
            value={Number(parsed.x ?? 5)}
            onChange={e => emit({ x: e.target.value })}
            style={{ ...inputStyle, width: 42 }}
          />
        </label>
        <label style={{ fontSize: 10 }}>
          Y{' '}
          <input
            type="number"
            aria-label="VFX Y"
            value={Number(parsed.y ?? 5)}
            onChange={e => emit({ y: e.target.value })}
            style={{ ...inputStyle, width: 42 }}
          />
        </label>
        <label style={{ fontSize: 10 }}>
          Z{' '}
          <input
            type="number"
            step="0.5"
            aria-label="VFX Z"
            value={Number(parsed.z ?? 1)}
            onChange={e => emit({ z: e.target.value })}
            style={{ ...inputStyle, width: 42 }}
          />
        </label>
        <label style={{ fontSize: 10 }}>
          Count{' '}
          <input
            type="number"
            aria-label="VFX particle count"
            value={Number(parsed.count ?? 48)}
            onChange={e => emit({ count: e.target.value })}
            style={inputStyle}
          />
        </label>
        <label style={{ fontSize: 10 }} title="Scale multiplier">
          Scale{' '}
          <input
            type="number"
            step="0.05"
            aria-label="VFX scale"
            value={parsed.scale !== undefined ? Number(parsed.scale) : ''}
            placeholder="1"
            onChange={e => emit({ scale: e.target.value === '' ? undefined : e.target.value })}
            style={{ ...inputStyle, width: 52 }}
          />
        </label>
        <label style={{ fontSize: 10 }} title="Intensity multiplier">
          Int{' '}
          <input
            type="number"
            step="0.05"
            aria-label="VFX intensity"
            value={parsed.intensity !== undefined ? Number(parsed.intensity) : ''}
            placeholder="1"
            onChange={e => emit({ intensity: e.target.value === '' ? undefined : e.target.value })}
            style={{ ...inputStyle, width: 48 }}
          />
        </label>
        <label style={{ fontSize: 10 }} title="Duration in seconds">
          Dur(s){' '}
          <input
            type="number"
            step="0.1"
            aria-label="VFX duration"
            value={parsed.duration !== undefined ? Number(parsed.duration) : ''}
            placeholder="auto"
            onChange={e => emit({ duration: e.target.value === '' ? undefined : e.target.value })}
            style={{ ...inputStyle, width: 48 }}
          />
        </label>
        <label style={{ fontSize: 10 }} title="Deterministic RNG seed">
          Seed{' '}
          <input
            type="number"
            aria-label="VFX seed"
            value={parsed.seed !== undefined ? Number(parsed.seed) : ''}
            placeholder="rnd"
            onChange={e => emit({ seed: e.target.value === '' ? undefined : e.target.value })}
            style={{ ...inputStyle, width: 48 }}
          />
        </label>
        <label style={{ fontSize: 10, display: 'inline-flex', alignItems: 'center', gap: 2 }} title="Loop effect">
          <input
            type="checkbox"
            aria-label="VFX loop"
            checked={parsed.loop === 'true' || parsed.loop === true}
            onChange={e => emit({ loop: e.target.checked ? 'true' : undefined })}
          />
          Loop
        </label>
        <label style={{ fontSize: 10 }} title="Palette colors, comma separated hex">
          Palette
          <input
            type="text"
            aria-label="VFX palette"
            value={parsed.palette || ''}
            placeholder="#fff,#f43f5e"
            onChange={e => emit({ palette: e.target.value || undefined })}
            style={{ ...inputStyle, width: 120 }}
          />
        </label>
        {palette.map((hex, i) => (
          <span
            key={`${hex}-${i}`}
            title={hex}
            style={{
              width: 12,
              height: 12,
              borderRadius: 2,
              background: hex,
              border: '1px solid var(--color-border-default)',
              display: 'inline-block',
            }}
          />
        ))}
        <input
          type="color"
          aria-label="VFX primary color"
          value={palette[1] || palette[0] || '#ffffff'}
          onChange={e => {
            const next = palette.length > 0 ? [...palette] : ['#ffffff'];
            if (next.length > 1) next[1] = e.target.value;
            else next[0] = e.target.value;
            emit({ palette: next.join(',') });
          }}
          style={{ width: 26, height: 22, padding: 0, border: 'none', background: 'none' }}
        />
        {info?.description && (
          <span
            title={info.description}
            style={{ fontSize: 10, color: 'var(--color-text-tertiary)', maxWidth: 200 }}
          >
            {info.description}
          </span>
        )}
      </div>
    );
  }

  if (step.command === '@hitstop') {
    return (
      <label style={{ fontSize: 10, flex: 1 }}>
        Duration (ms){' '}
        <input
          type="number"
          aria-label="Hitstop duration"
          value={Number(parsed.positional[0] ?? 120)}
          onChange={e => onChangeArgs(String(e.target.value))}
          style={inputStyle}
        />
      </label>
    );
  }

  if (step.command === '@damage') {
    return (
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flex: 1 }}>
        <label style={{ fontSize: 10 }}>
          Amount{' '}
          <input
            type="text"
            aria-label="Damage amount"
            value={parsed.positional[0] || '9999'}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([e.target.value], {
                  x: parsed.x ?? 5,
                  y: parsed.y ?? 5,
                  kind: parsed.kind || '',
                })
              )
            }
            style={{ ...inputStyle, width: 64 }}
          />
        </label>
        <select
          aria-label="Damage kind"
          value={parsed.kind || ''}
          onChange={e =>
            onChangeArgs(
              formatBracketArgs([parsed.positional[0] || '9999'], {
                x: parsed.x ?? 5,
                y: parsed.y ?? 5,
                kind: e.target.value,
              })
            )
          }
          style={{ ...inputStyle, width: 72 }}
        >
          <option value="">normal</option>
          <option value="crit">crit</option>
          <option value="heal">heal</option>
        </select>
      </div>
    );
  }

  if (step.command === '@sprite') {
    const spriteName = parsed.positional[0] || 'hero';
    const matchingSpritePath = `sprites/${spriteName}.json`;
    const hasSpriteAsset = spriteIds.includes(spriteName);
    return (
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flex: 1, alignItems: 'center' }}>
        <input
          type="text"
          list="vfx-sprite-ids"
          aria-label="Sprite ID"
          placeholder="sprite"
          value={spriteName}
          onChange={e =>
            onChangeArgs(
              formatBracketArgs([e.target.value, parsed.positional[1] || 'anim'], {
                name: parsed.name ?? 'skill',
              })
            )
          }
          style={{ ...inputStyle, width: 88 }}
        />
        <input
          type="text"
          aria-label="Animation name"
          placeholder="anim"
          value={parsed.name ?? 'skill'}
          onChange={e =>
            onChangeArgs(
              formatBracketArgs([parsed.positional[0] || 'hero', parsed.positional[1] || 'anim'], {
                name: e.target.value,
              })
            )
          }
          style={{ ...inputStyle, width: 72 }}
        />
        {onOpenAsset && hasSpriteAsset && (
          <Button
            size="small"
            variant="ghost"
            onClick={() => onOpenAsset(matchingSpritePath)}
            title={`Open ${matchingSpritePath}`}
          >
            <ExternalLink size={11} /> Sprite
          </Button>
        )}
      </div>
    );
  }

  if (step.command === '@audio') {
    const sub = parsed.positional[0] || 'sfx';
    const target = parsed.positional[1] || '';
    return (
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flex: 1, alignItems: 'center' }}>
        <select
          aria-label="Audio mode"
          value={sub}
          onChange={e => onChangeArgs(formatBracketArgs([e.target.value, target]))}
          style={{ ...inputStyle, width: 68 }}
        >
          <option value="sfx">sfx</option>
          <option value="play">bgm</option>
          <option value="stop">stop</option>
        </select>
        <input
          type="text"
          list="vfx-audio-files"
          aria-label="Audio file"
          placeholder="audio/sfx/impact.ogg"
          value={target}
          onChange={e => onChangeArgs(formatBracketArgs([sub, e.target.value]))}
          style={{ ...inputStyle, flex: 1, minWidth: 120 }}
        />
      </div>
    );
  }

  if (step.command === '@transition') {
    const kind = parsed.positional[0] || 'bayer_fade';
    return (
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flex: 1, alignItems: 'center' }}>
        <select
          aria-label="Transition style"
          value={kind}
          onChange={e =>
            onChangeArgs(
              formatBracketArgs([e.target.value], {
                duration: parsed.duration ?? 600,
                color: parsed.color ?? '#090d1a',
                direction: parsed.direction ?? 'out',
              })
            )
          }
          style={{ ...inputStyle, width: 118 }}
        >
          {listTransitions().map(tr => (
            <option key={tr.id} value={tr.id}>
              {tr.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Transition direction"
          value={parsed.direction || 'out'}
          onChange={e =>
            onChangeArgs(
              formatBracketArgs([kind], {
                duration: parsed.duration ?? 600,
                color: parsed.color ?? '#090d1a',
                direction: e.target.value,
              })
            )
          }
          style={{ ...inputStyle, width: 58 }}
        >
          <option value="out">out</option>
          <option value="in">in</option>
        </select>
        <label style={{ fontSize: 10 }}>
          Dur(ms){' '}
          <input
            type="number"
            aria-label="Transition duration"
            value={Number(parsed.duration ?? 600)}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([kind], {
                  duration: e.target.value,
                  color: parsed.color ?? '#090d1a',
                  direction: parsed.direction ?? 'out',
                })
              )
            }
            style={inputStyle}
          />
        </label>
      </div>
    );
  }

  if (step.command === '@effect') {
    const eff = parsed.positional[0] || 'flash';
    const EFFECT_OPTIONS = [
      'flash',
      'bloom',
      'vignette',
      'chromaticAberration',
      'focalShift',
      'radialBlur',
      'colorGrade',
      'crt',
      'scanlines',
      'pixelate',
      'posterize',
      'grayscale',
      'sepia',
      'thermal',
      'filmGrain',
      'clear',
    ];
    return (
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flex: 1, alignItems: 'center' }}>
        <select
          aria-label="Screen effect"
          value={EFFECT_OPTIONS.includes(eff) ? eff : 'flash'}
          onChange={e =>
            onChangeArgs(formatBracketArgs([e.target.value, parsed.positional[1] || '180']))
          }
          style={{ ...inputStyle, width: 124 }}
        >
          {EFFECT_OPTIONS.map(k => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        <label style={{ fontSize: 10 }}>
          Dur(ms){' '}
          <input
            type="number"
            aria-label="Effect duration"
            value={Number(parsed.positional[1] ?? 180)}
            onChange={e => onChangeArgs(formatBracketArgs([eff, e.target.value]))}
            style={inputStyle}
          />
        </label>
      </div>
    );
  }

  if (step.command === '@timescale') {
    const scaleVal = Number(parsed.positional[0] ?? parsed.scale ?? 0.35);
    const durVal = Number(parsed.duration ?? 400);
    return (
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flex: 1, alignItems: 'center' }}>
        <label style={{ fontSize: 10 }}>
          Scale{' '}
          <input
            type="number"
            step="0.05"
            min="0.05"
            max="4"
            aria-label="Time scale"
            value={scaleVal}
            onChange={e => onChangeArgs(formatBracketArgs([e.target.value], { duration: durVal }))}
            style={inputStyle}
          />
        </label>
        <label style={{ fontSize: 10 }}>
          Dur(ms){' '}
          <input
            type="number"
            aria-label="Time scale duration"
            value={durVal}
            onChange={e =>
              onChangeArgs(formatBracketArgs([String(scaleVal)], { duration: e.target.value }))
            }
            style={inputStyle}
          />
        </label>
      </div>
    );
  }

  if (step.command === '@atmosphere') {
    const preset = parsed.positional[0] || parsed.preset || 'dusk';
    const durVal = Number(parsed.duration ?? 600);
    return (
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flex: 1, alignItems: 'center' }}>
        <select
          aria-label="Atmosphere preset"
          value={preset}
          onChange={e => onChangeArgs(formatBracketArgs([e.target.value], { duration: durVal }))}
          style={{ ...inputStyle, width: 96 }}
        >
          {['day', 'dawn', 'dusk', 'night', 'storm', 'cavern', 'sanctum', 'void'].map(p => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <label style={{ fontSize: 10 }}>
          Dur(ms){' '}
          <input
            type="number"
            aria-label="Atmosphere duration"
            value={durVal}
            onChange={e => onChangeArgs(formatBracketArgs([preset], { duration: e.target.value }))}
            style={inputStyle}
          />
        </label>
      </div>
    );
  }

  if (step.command === '@bloom') {
    return (
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flex: 1, alignItems: 'center' }}>
        <label style={{ fontSize: 10 }}>
          Int{' '}
          <input
            type="number"
            step="0.1"
            aria-label="Bloom intensity"
            value={Number(parsed.intensity ?? 0.8)}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([], {
                  intensity: e.target.value,
                  threshold: parsed.threshold ?? 0.6,
                })
              )
            }
            style={inputStyle}
          />
        </label>
        <label style={{ fontSize: 10 }}>
          Thresh{' '}
          <input
            type="number"
            step="0.05"
            aria-label="Bloom threshold"
            value={Number(parsed.threshold ?? 0.6)}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([], {
                  intensity: parsed.intensity ?? 0.8,
                  threshold: e.target.value,
                })
              )
            }
            style={inputStyle}
          />
        </label>
      </div>
    );
  }

  if (step.command === '@focal') {
    return (
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flex: 1, alignItems: 'center' }}>
        <label style={{ fontSize: 10 }}>
          Dist{' '}
          <input
            type="number"
            aria-label="Focal distance"
            value={Number(parsed.distance ?? 12)}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([], { distance: e.target.value, blur: parsed.blur ?? 2.5 })
              )
            }
            style={inputStyle}
          />
        </label>
        <label style={{ fontSize: 10 }}>
          Blur{' '}
          <input
            type="number"
            step="0.25"
            aria-label="Focal blur"
            value={Number(parsed.blur ?? 2.5)}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([], { distance: parsed.distance ?? 12, blur: e.target.value })
              )
            }
            style={inputStyle}
          />
        </label>
      </div>
    );
  }

  if (step.command === '@light') {
    return (
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flex: 1, alignItems: 'center' }}>
        <label style={{ fontSize: 10 }}>
          Color{' '}
          <input
            type="color"
            aria-label="Light color"
            value={parsed.color || '#fbbf24'}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([], {
                  color: e.target.value,
                  intensity: parsed.intensity ?? 1.2,
                })
              )
            }
            style={{ width: 28, height: 22, padding: 0, border: 'none', background: 'none' }}
          />
        </label>
        <label style={{ fontSize: 10 }}>
          Int{' '}
          <input
            type="number"
            step="0.1"
            aria-label="Light intensity"
            value={Number(parsed.intensity ?? 1.2)}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([], {
                  color: parsed.color || '#fbbf24',
                  intensity: e.target.value,
                })
              )
            }
            style={inputStyle}
          />
        </label>
      </div>
    );
  }

  if (step.command === '@skybox') {
    const sky = parsed.positional[0] || parsed.preset || 'twilight';
    return (
      <input
        type="text"
        aria-label="Skybox preset"
        value={sky}
        onChange={e => onChangeArgs(formatBracketArgs([e.target.value]))}
        style={{ ...inputStyle, width: 120 }}
      />
    );
  }

  if (step.command === '@script') {
    const scriptPath = parsed.positional[0] || '';
    const hookName = parsed.hook ?? parsed.positional[1] ?? '';
    const hasScriptAsset = scriptFiles.includes(scriptPath);
    return (
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flex: 1, alignItems: 'center' }}>
        <input
          type="text"
          list="vfx-script-files"
          aria-label="Script file"
          placeholder="scripts/skill.pxs"
          value={scriptPath}
          onChange={e =>
            onChangeArgs(formatBracketArgs([e.target.value], hookName ? { hook: hookName } : {}))
          }
          style={{ ...inputStyle, flex: 1, minWidth: 130 }}
        />
        <input
          type="text"
          aria-label="Script hook"
          placeholder="hook (optional)"
          value={hookName}
          onChange={e =>
            onChangeArgs(
              formatBracketArgs([scriptPath], e.target.value ? { hook: e.target.value } : {})
            )
          }
          style={{ ...inputStyle, width: 92 }}
        />
        {onOpenAsset && hasScriptAsset && (
          <Button
            size="small"
            variant="ghost"
            onClick={() => onOpenAsset(scriptPath)}
            title={`Open ${scriptPath}`}
          >
            <ExternalLink size={11} /> Script
          </Button>
        )}
      </div>
    );
  }

  return (
    <input
      type="text"
      value={step.args}
      onChange={e => onChangeArgs(e.target.value)}
      style={{
        flex: 1,
        background: 'var(--color-bg-elevated)',
        color: 'var(--color-text-primary)',
        border: '1px solid var(--color-border-default)',
        borderRadius: 4,
        padding: 4,
      }}
    />
  );
}

TypedArgsEditor.propTypes = {
  step: PropTypes.object.isRequired,
  onChangeArgs: PropTypes.func.isRequired,
  spriteIds: PropTypes.arrayOf(PropTypes.string),
  audioFiles: PropTypes.arrayOf(PropTypes.string),
  scriptFiles: PropTypes.arrayOf(PropTypes.string),
  onOpenAsset: PropTypes.func,
};

/**
 * Renders the VFXSkillEditor component.
 * @param {{ documentPath?: string, initialSkillName?: string, initialTracks?: Array<any>, initialPxcContent?: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function VFXSkillEditor({
  documentPath = null,
  initialSkillName = 'Crimson Flame',
  initialTracks = null,
  initialPxcContent = '',
  initialMetadata = null,
  packageFiles = EMPTY_FILES,
  usedBy = EMPTY_FILES,
  onSave,
  onExportPxc,
  onOpenAsset = null,
  onSelectVfxFile = null,
  onRegisterUndoHandler = null,
}) {
  const parsedPxc = useMemo(
    () => (initialPxcContent ? parsePxcToTracks(initialPxcContent) : null),
    [initialPxcContent]
  );
  const initialTracksResolved = useMemo(() => {
    if (Array.isArray(initialTracks) && initialTracks.length > 0) return initialTracks;
    if (Array.isArray(initialMetadata?.tracks) && initialMetadata.tracks.length > 0) {
      return initialMetadata.tracks;
    }
    if (Array.isArray(initialMetadata?.steps) && initialMetadata.steps.length > 0) {
      const normalized = normalizeVfxStepsToTracks(initialMetadata.steps);
      if (normalized.length > 0) return normalized;
    }
    if (parsedPxc?.tracks?.length > 0) return parsedPxc.tracks;
    return DEFAULT_TRACKS;
  }, [initialTracks, initialMetadata, parsedPxc]);

  const initialResolvedName = initialMetadata?.name || parsedPxc?.skillName || initialSkillName;
  const [selectedTrackId, setSelectedTrackId] = useState(null);
  const vfxHistory = useUndoHistory(
    {
      skillName: initialResolvedName,
      tracks: initialTracksResolved,
    },
    { maxHistory: 40, debounceMs: 300 }
  );
  const {
    reset: resetVfxHistory,
    commit: commitVfxHistory,
    undo: undoVfxHistory,
    redo: redoVfxHistory,
  } = vfxHistory;
  const skillName = vfxHistory.current.skillName;
  const tracks = vfxHistory.current.tracks;
  const history = vfxHistory.entries;
  const historyIndex = vfxHistory.index;
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [rawMode, setRawMode] = useState(false);
  const [showDsl, setShowDsl] = useState(true);
  const [showLibrary, setShowLibrary] = useState(false);
  const [libraryCategory, setLibraryCategory] = useState('all');
  const [playheadMs, setPlayheadMs] = useState(500);
  const [isPlaying, setIsPlaying] = useState(false);
  const [previewCaster, setPreviewCaster] = useState('hero');
  const [casterCoord, setCasterCoord] = useState({ x: 2, y: 5 });
  const [targetCoord, setTargetCoord] = useState({ x: 5, y: 5 });
  const canvasRef = useRef(null);
  const rootRef = useRef(null);
  const lastFrameRef = useRef(null);

  // Re-sync editor state when switching VFX files or receiving updated props
  useEffect(() => {
    const nextName = initialMetadata?.name || parsedPxc?.skillName || initialSkillName;
    resetVfxHistory({
      skillName: nextName,
      tracks: JSON.parse(JSON.stringify(initialTracksResolved)),
    });
    setSelectedTrackId(null);
    setDirty(false);
  }, [
    documentPath,
    initialSkillName,
    initialTracksResolved,
    initialMetadata?.name,
    parsedPxc?.skillName,
    resetVfxHistory,
  ]);

  const buildSavePayload = useCallback(() => {
    const baseMeta = initialMetadata && typeof initialMetadata === 'object' ? initialMetadata : {};
    const maxMs = Math.max(600, ...tracks.map(t => (Number(t.timeMs) || 0) + 450));
    return {
      ...baseMeta,
      id: baseMeta.id || skillName || 'vfx',
      name: skillName,
      durationMs: maxMs,
      tracks,
    };
  }, [initialMetadata, skillName, tracks]);

  const commitState = useCallback(
    (nextName, nextTracks, { debounced = false } = {}) => {
      commitVfxHistory(
        {
          skillName: nextName,
          tracks: JSON.parse(JSON.stringify(nextTracks)),
        },
        { debounced }
      );
      setSaveError('');
      setDirty(true);
    },
    [commitVfxHistory]
  );

  const undo = useCallback(() => {
    if (!vfxHistory.canUndo) return;
    undoVfxHistory();
    setDirty(true);
  }, [vfxHistory.canUndo, undoVfxHistory]);

  const redo = useCallback(() => {
    if (!vfxHistory.canRedo) return;
    redoVfxHistory();
    setDirty(true);
  }, [vfxHistory.canRedo, redoVfxHistory]);

  const undoRef = useRef(null);
  const redoRef = useRef(null);
  undoRef.current = undo;
  redoRef.current = redo;

  const undoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, historyIndex) }, (_, i) => ({
        id: `vfx_u_${historyIndex - i}`,
        label: `VFX timeline edit #${historyIndex - i}`,
      })),
    [historyIndex]
  );
  const redoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, history.length - 1 - historyIndex) }, (_, i) => ({
        id: `vfx_r_${historyIndex + 1 + i}`,
        label: `VFX timeline edit #${historyIndex + 1 + i}`,
      })),
    [history.length, historyIndex]
  );

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: 'VFX & Skill Editor',
    canUndo: vfxHistory.canUndo,
    canRedo: vfxHistory.canRedo,
    undoLabel: vfxHistory.canUndo ? 'VFX timeline edit' : null,
    redoLabel: vfxHistory.canRedo ? 'VFX timeline edit' : null,
    undoEntries,
    redoEntries,
    undo,
    redo,
  });

  useEffect(() => {
    if (typeof onRegisterUndoHandler === 'function') return undefined;
    const isActive = () => Boolean(rootRef.current?.offsetParent);
    const offs = [
      keymap.register('vfx.undo', 'ctrl+z', () => undoRef.current?.(), { when: isActive }),
      keymap.register('vfx.redo', 'ctrl+shift+z', () => redoRef.current?.(), { when: isActive }),
      keymap.register('vfx.redo-alt', 'ctrl+y', () => redoRef.current?.(), { when: isActive }),
    ];
    return () => offs.forEach(off => off());
  }, [onRegisterUndoHandler]);

  useEffect(() => {
    if (!documentPath) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', { detail: { path: documentPath, dirty } })
    );
  }, [documentPath, dirty]);

  useEffect(() => {
    const onShellSave = async e => {
      const tabId = e?.detail?.tabId;
      if (tabId && documentPath && tabId !== documentPath) return;
      if (dirty && onSave) {
        try {
          await onSave(buildSavePayload());
          setSaveError('');
          setDirty(false);
        } catch (err) {
          setSaveError(err?.message || 'Failed to save VFX file.');
        }
      }
    };
    document.addEventListener('px:shell-save', onShellSave);
    return () => document.removeEventListener('px:shell-save', onShellSave);
  }, [dirty, documentPath, onSave, buildSavePayload]);

  const vfxFiles = useMemo(
    () => (packageFiles || []).filter(p => p.endsWith('.vfx.json')).sort(),
    [packageFiles]
  );
  const spriteIds = useMemo(
    () =>
      (packageFiles || [])
        .filter(p => /^sprites\/[^/]+\.json$/i.test(p))
        .map(p => p.replace(/^sprites\//, '').replace(/\.json$/i, ''))
        .sort(),
    [packageFiles]
  );
  const audioFiles = useMemo(
    () => (packageFiles || []).filter(p => /\.(ogg|wav|mp3)$/i.test(p)).sort(),
    [packageFiles]
  );
  const scriptFiles = useMemo(
    () => (packageFiles || []).filter(p => p.endsWith('.pxs')).sort(),
    [packageFiles]
  );
  const characterIds = useMemo(
    () =>
      (packageFiles || [])
        .filter(p => /^characters\/[^/]+\.json$/i.test(p))
        .map(p => p.replace(/^characters\//, '').replace(/\.json$/i, ''))
        .sort(),
    [packageFiles]
  );
  const companionPxc = useMemo(() => {
    const slug =
      String(skillName || '')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'skill';
    const byDoc = documentPath?.endsWith('.vfx.json')
      ? documentPath.replace(/\.vfx\.json$/i, '.pxc')
      : null;
    const candidates = [byDoc, `vfx/${slug}.pxc`, `cutscenes/${slug}.pxc`].filter(Boolean);
    return candidates.find(c => (packageFiles || []).includes(c)) || null;
  }, [documentPath, skillName, packageFiles]);
  const hasSkillsDb = (packageFiles || []).includes('data/skills.json');
  const hasItemsDb = (packageFiles || []).includes('data/items.json');

  const pxcSource = useMemo(() => compileTracksToPxc(skillName, tracks), [skillName, tracks]);
  const maxTimeMs = useMemo(
    () => Math.max(1000, ...tracks.map(t => (t.timeMs || 0) + 450)),
    [tracks]
  );

  useEffect(() => {
    if (!isPlaying) {
      lastFrameRef.current = null;
      return undefined;
    }
    let rafId = null;
    const tick = now => {
      if (lastFrameRef.current == null) lastFrameRef.current = now;
      const dt = now - lastFrameRef.current;
      lastFrameRef.current = now;
      setPlayheadMs(prev => {
        const next = prev + dt;
        if (next >= maxTimeMs) return 0;
        return Math.round(next);
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isPlaying, maxTimeMs]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderVfxPreviewFrame(ctx, canvas.width, canvas.height, tracks, playheadMs, {
      casterCoord,
      targetCoord,
      casterLabel: previewCaster || 'hero',
    });
  }, [tracks, playheadMs, casterCoord, targetCoord, previewCaster]);

  const addKeyframe = useCallback(
    command => {
      const DEFAULT_ARGS_BY_CMD = {
        '@hitstop': '120',
        '@timescale': '0.35 [duration=400]',
        '@vfx': 'sparks [x=5] [y=5] [z=1] [count=36]',
        '@camera': 'zoom [distance=12] [pitch=24] [duration=350]',
        '@damage': '999 [x=5] [y=5]',
        '@transition': 'bayer_fade [duration=600] [color=#090d1a] [direction=out]',
        '@audio': `sfx ${audioFiles[0] || 'audio/sfx/impact.ogg'}`,
        '@effect': 'flash 180',
        '@atmosphere': 'dusk [duration=600]',
        '@bloom': '[intensity=0.8] [threshold=0.6]',
        '@focal': '[distance=12] [blur=2.5]',
        '@light': '[color=#fbbf24] [intensity=1.2]',
        '@skybox': 'twilight',
        '@script': `${scriptFiles[0] || 'scripts/skill.pxs'}`,
        '@sprite': 'hero anim [name=skill]',
      };
      const nextTracks = [
        ...tracks,
        {
          id: `t_${Date.now()}_${tracks.length}`,
          timeMs: playheadMs,
          command,
          args: DEFAULT_ARGS_BY_CMD[command] ?? 'hero anim [name=skill]',
        },
      ];
      commitState(skillName, nextTracks);
    },
    [playheadMs, tracks, skillName, commitState, audioFiles, scriptFiles]
  );

  // Insert a library effect (built-in definition or raw effect id) as an @vfx keyframe.
  const insertLibraryEffect = useCallback(
    (effectId, def = null) => {
      const args = def
        ? buildVfxArgs(def.id, { ...(def.overrides || {}), x: 5, y: 5, z: 1 })
        : buildVfxArgs(effectId, { x: 5, y: 5, z: 1, count: 48 });
      const nextTracks = [
        ...tracks,
        { id: `lib_${Date.now()}_${tracks.length}`, timeMs: playheadMs, command: '@vfx', args },
      ];
      commitState(skillName, nextTracks);
    },
    [playheadMs, tracks, skillName, commitState]
  );

  // Clone the selected @vfx keyframe into a new timeline track with a tinted palette.
  const cloneSelectedVfx = useCallback(() => {
    const step =
      tracks.find(t => t.id === selectedTrackId) || tracks.find(t => t.command === '@vfx');
    if (!step) return;
    const parsed = parseBracketArgs(step.args);
    const kind = parsed.positional[0] || 'fire';
    const copy = {
      id: `clone_${Date.now()}`,
      timeMs: (step.timeMs || 0) + 120,
      command: '@vfx',
      args: buildVfxArgs(kind, {
        ...parsed,
        x: parsed.x ?? 5,
        y: parsed.y ?? 5,
        z: parsed.z ?? 1,
        seed: (Number(parsed.seed) || 0) + 17,
      }),
    };
    commitState(skillName, [...tracks, copy]);
    setSelectedTrackId(copy.id);
  }, [tracks, selectedTrackId, skillName, commitState]);

  const libraryEffects = useMemo(() => {
    const defs = BUILTIN_VFX_DEFINITIONS;
    const filtered =
      libraryCategory === 'all' ? defs : defs.filter(d => d.category === libraryCategory);
    return filtered;
  }, [libraryCategory]);

  const libraryCategories = useMemo(
    () => ['all', ...Array.from(new Set(BUILTIN_VFX_DEFINITIONS.map(d => d.category)))],
    []
  );

  return (
    <div ref={rootRef} className="vfx-skill-editor">
      <div className="vfx-skill-editor__topbar">
        <div className="vfx-skill-editor__identity">
          <span className="vfx-skill-editor__title">VFX &amp; Skill Timeline</span>
          {vfxFiles.length > 0 && (
            <select
              aria-label="Switch VFX file"
              value={vfxFiles.includes(documentPath) ? documentPath : ''}
              onChange={e => {
                const next = e.target.value;
                if (next) (onSelectVfxFile || onOpenAsset)?.(next);
              }}
              className="ps-input"
              style={{ width: 155 }}
            >
              <option value="">VFX Files ({vfxFiles.length})</option>
              {vfxFiles.map(vf => (
                <option key={vf} value={vf}>
                  {vf.replace(/^vfx\//, '')}
                </option>
              ))}
            </select>
          )}
          <input
            type="text"
            aria-label="Skill name"
            value={skillName}
            onChange={e => commitState(e.target.value, tracks, { debounced: true })}
            className="ps-input"
            style={{ width: 180 }}
          />
          <select
            aria-label="Load VFX preset"
            value=""
            onChange={e => {
              const presetName = e.target.value;
              const preset = VFX_PRESETS[presetName];
              if (preset) {
                commitState(
                  presetName,
                  preset.map((step, i) => ({ ...step, id: `p_${Date.now()}_${i}` }))
                );
                setPlayheadMs(0);
                setIsPlaying(true);
              }
            }}
            className="ps-input"
            style={{ width: 148 }}
          >
            <option value="">Load preset…</option>
            {Object.keys(VFX_PRESETS).map(name => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div className="vfx-skill-editor__actions">
          <Button size="small" variant="secondary" disabled={!vfxHistory.canUndo} onClick={undo}>
            Undo
          </Button>
          <Button size="small" variant="secondary" disabled={!vfxHistory.canRedo} onClick={redo}>
            Redo
          </Button>
          {onSave && (
            <Button
              size="small"
              variant="primary"
              onClick={async () => {
                try {
                  await onSave(buildSavePayload());
                  setSaveError('');
                  setDirty(false);
                } catch (err) {
                  setSaveError(err?.message || 'Failed to save VFX file.');
                }
              }}
            >
              {dirty ? 'Save .vfx.json*' : 'Save .vfx.json'}
            </Button>
          )}
          <Button
            size="small"
            variant={onSave ? 'secondary' : 'primary'}
            onClick={() => onExportPxc?.(pxcSource, skillName)}
          >
            Export .pxc
          </Button>
          {onSave && (
            <Button
              size="small"
              variant="secondary"
              title="Save this timeline as a new vfx/<name>.vfx.json file"
              onClick={async () => {
                const payload = buildSavePayload();
                const slug =
                  String(payload.name || 'effect')
                    .toLowerCase()
                    .replace(/[^a-z0-9_-]+/g, '_')
                    .replace(/^_+|_+$/g, '') || 'effect';
                try {
                  await onSave({ ...payload, id: `vfx_${slug}`, newPath: `vfx/${slug}.vfx.json` });
                  setSaveError('');
                  setDirty(false);
                } catch (err) {
                  setSaveError(err?.message || 'Failed to save new VFX file.');
                }
              }}
            >
              Save as new…
            </Button>
          )}
          {saveError && (
            <span role="alert" style={{ color: 'var(--color-error)', fontSize: 12 }}>
              {saveError}
            </span>
          )}
        </div>
      </div>

      <div className="vfx-skill-editor__subbar">
        <div className="vfx-skill-editor__keyframes-add">
          <span className="vfx-skill-editor__subbar-label">Add keyframe</span>
          {[
            '@camera',
            '@sprite',
            '@vfx',
            '@transition',
            '@hitstop',
            '@timescale',
            '@damage',
            '@audio',
            '@effect',
            '@atmosphere',
            '@bloom',
            '@focal',
            '@light',
            '@skybox',
            '@script',
          ].map(cmd => (
            <Button key={cmd} size="small" variant="secondary" onClick={() => addKeyframe(cmd)}>
              + {cmd}
            </Button>
          ))}
        </div>
        <div className="vfx-skill-editor__actions">
          <Button
            size="small"
            variant={showLibrary ? 'primary' : 'secondary'}
            aria-pressed={showLibrary}
            onClick={() => setShowLibrary(v => !v)}
          >
            {showLibrary ? 'Hide Library' : 'Effect Library'}
          </Button>
          <Button
            size="small"
            variant="ghost"
            onClick={cloneSelectedVfx}
            title="Clone the selected @vfx keyframe with a new seed"
          >
            Clone VFX
          </Button>
          {onOpenAsset && companionPxc && (
            <Button
              size="small"
              variant="ghost"
              onClick={() => onOpenAsset(companionPxc)}
              title={`Open ${companionPxc}`}
            >
              <ExternalLink size={11} /> Cutaway .pxc
            </Button>
          )}
          {onOpenAsset && hasSkillsDb && (
            <Button
              size="small"
              variant="ghost"
              onClick={() => onOpenAsset('data/skills.json')}
              title="Open Skills Database"
            >
              <ExternalLink size={11} /> Skills DB
            </Button>
          )}
          {onOpenAsset && hasItemsDb && (
            <Button
              size="small"
              variant="ghost"
              onClick={() => onOpenAsset('data/items.json')}
              title="Open Items Database"
            >
              <ExternalLink size={11} /> Items DB
            </Button>
          )}
          <Button
            size="small"
            variant={rawMode ? 'primary' : 'secondary'}
            aria-pressed={rawMode}
            onClick={() => setRawMode(v => !v)}
          >
            {rawMode ? 'Typed' : 'Raw'}
          </Button>
          <Button
            size="small"
            variant="ghost"
            aria-pressed={showDsl}
            onClick={() => setShowDsl(v => !v)}
          >
            {showDsl ? 'Hide .pxc' : 'Show .pxc'}
          </Button>
        </div>
      </div>

      <div className="vfx-skill-editor__body">
        {usedBy && usedBy.length > 0 && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 6,
              padding: '4px 10px',
              fontSize: 11,
              background: 'var(--color-bg-elevated)',
              borderBottom: '1px solid var(--color-border-subtle, #2d3748)',
            }}
          >
            <span style={{ color: 'var(--color-text-secondary)', fontWeight: 600 }}>Used by:</span>
            {usedBy.map(ref => {
              const refPath = typeof ref === 'string' ? ref : ref.path;
              const refLabel = typeof ref === 'string' ? ref : ref.label || ref.path;
              return (
                <Button
                  key={refPath}
                  size="small"
                  variant="ghost"
                  disabled={!onOpenAsset}
                  onClick={() => onOpenAsset?.(refPath)}
                  title={`Open ${refPath}`}
                >
                  <ExternalLink size={11} /> {refLabel}
                </Button>
              );
            })}
          </div>
        )}
        {showLibrary && (
          <div className="vfx-skill-editor__library" aria-label="Effect library">
            <div className="vfx-skill-editor__library-head">
              <span className="vfx-skill-editor__subbar-label">Effect Library</span>
              <select
                aria-label="Library category"
                value={libraryCategory}
                onChange={e => setLibraryCategory(e.target.value)}
                className="ps-input"
                style={{ width: 120 }}
              >
                {libraryCategories.map(cat => (
                  <option key={cat} value={cat}>
                    {cat === 'all' ? 'All categories' : cat}
                  </option>
                ))}
              </select>
            </div>
            <div className="vfx-skill-editor__library-grid">
              {libraryEffects.map(def => (
                <div key={def.id} className="vfx-skill-editor__library-card">
                  <div className="vfx-skill-editor__library-swatches">
                    {(def.overrides?.palette || []).map((hex, i) => (
                      <span
                        key={`${def.id}-sw-${i}`}
                        className="vfx-skill-editor__library-swatch"
                        style={{ background: hex }}
                      />
                    ))}
                  </div>
                  <div className="vfx-skill-editor__library-meta">
                    <strong>{def.label}</strong>
                    <span title={def.description}>{def.description}</span>
                  </div>
                  <Button
                    size="small"
                    variant="secondary"
                    onClick={() => insertLibraryEffect(def.id, def)}
                    title={`Insert @vfx ${def.id} at ${playheadMs}ms`}
                  >
                    + Insert
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="vfx-skill-editor__stage-card">
          <div className="vfx-skill-editor__canvas-wrap">
            <canvas
              ref={canvasRef}
              width={560}
              height={220}
              aria-label="VFX Live Preview"
              style={{ width: '100%', maxWidth: 560, height: 220, display: 'block' }}
            />
          </div>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
              alignItems: 'center',
              padding: '4px 8px',
              fontSize: 11,
              borderBottom: '1px solid var(--color-border-subtle, #2d3748)',
            }}
          >
            <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              Caster:
              <select
                aria-label="Preview caster sprite"
                className="ps-input"
                style={{ width: 120, padding: '2px 4px', fontSize: 11 }}
                value={previewCaster}
                onChange={e => setPreviewCaster(e.target.value)}
              >
                <option value="hero">hero</option>
                {characterIds.length > 0 && (
                  <optgroup label="Characters">
                    {characterIds
                      .filter(id => id !== 'hero')
                      .map(id => (
                        <option key={`char-${id}`} value={id}>
                          {id}
                        </option>
                      ))}
                  </optgroup>
                )}
                {spriteIds.filter(id => id !== 'hero' && !characterIds.includes(id)).length > 0 && (
                  <optgroup label="Sprites">
                    {spriteIds
                      .filter(id => id !== 'hero' && !characterIds.includes(id))
                      .map(id => (
                        <option key={`spr-${id}`} value={id}>
                          {id}
                        </option>
                      ))}
                  </optgroup>
                )}
              </select>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
              Caster XY:
              <input
                type="number"
                min={0}
                max={7}
                aria-label="Preview caster X"
                value={casterCoord.x}
                onChange={e =>
                  setCasterCoord(c => ({
                    ...c,
                    x: Math.max(0, Math.min(7, Number(e.target.value) || 0)),
                  }))
                }
                className="ps-input"
                style={{ width: 42, padding: '2px 4px', fontSize: 11 }}
              />
              <input
                type="number"
                min={0}
                max={7}
                aria-label="Preview caster Y"
                value={casterCoord.y}
                onChange={e =>
                  setCasterCoord(c => ({
                    ...c,
                    y: Math.max(0, Math.min(7, Number(e.target.value) || 0)),
                  }))
                }
                className="ps-input"
                style={{ width: 42, padding: '2px 4px', fontSize: 11 }}
              />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
              Target XY:
              <input
                type="number"
                min={0}
                max={7}
                aria-label="Preview target X"
                value={targetCoord.x}
                onChange={e =>
                  setTargetCoord(c => ({
                    ...c,
                    x: Math.max(0, Math.min(7, Number(e.target.value) || 0)),
                  }))
                }
                className="ps-input"
                style={{ width: 42, padding: '2px 4px', fontSize: 11 }}
              />
              <input
                type="number"
                min={0}
                max={7}
                aria-label="Preview target Y"
                value={targetCoord.y}
                onChange={e =>
                  setTargetCoord(c => ({
                    ...c,
                    y: Math.max(0, Math.min(7, Number(e.target.value) || 0)),
                  }))
                }
                className="ps-input"
                style={{ width: 42, padding: '2px 4px', fontSize: 11 }}
              />
            </label>
          </div>
          <div className="vfx-skill-editor__transport">
            <Button
              size="small"
              variant="primary"
              onClick={() => setIsPlaying(p => !p)}
              aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
            >
              {isPlaying ? <Pause size={12} /> : <Play size={12} />}
              {isPlaying ? 'Pause' : 'Play'}
            </Button>
            <Button
              size="small"
              variant="secondary"
              onClick={() => {
                setIsPlaying(false);
                setPlayheadMs(0);
              }}
              aria-label="Replay preview"
            >
              <RotateCcw size={12} />
              Reset
            </Button>
            <span className="vfx-skill-editor__playhead">Playhead: {playheadMs}ms</span>
            <input
              type="range"
              min={0}
              max={maxTimeMs}
              step={25}
              value={playheadMs}
              onChange={e => {
                setIsPlaying(false);
                setPlayheadMs(Number(e.target.value));
              }}
              style={{ flex: 1 }}
            />
          </div>
          {/* Visual multi-lane keyframe timeline */}
          <div className="vfx-skill-editor__timeline" aria-label="Visual keyframe timeline">
            {TIMELINE_LANES.filter(
              lane =>
                tracks.some(t => t.command === lane.cmd) ||
                ['@camera', '@vfx', '@damage'].includes(lane.cmd)
            ).map(lane => {
              const laneSteps = tracks.filter(t => t.command === lane.cmd);
              const playheadPct = Math.min(100, Math.max(0, (playheadMs / maxTimeMs) * 100));
              return (
                <div key={lane.cmd} className="vfx-skill-editor__timeline-lane">
                  <span className="vfx-skill-editor__lane-label">{lane.label}</span>
                  <div
                    className="vfx-skill-editor__lane-bar"
                    onClick={e => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                      setIsPlaying(false);
                      setPlayheadMs(Math.round((pct * maxTimeMs) / 25) * 25);
                    }}
                  >
                    <div
                      className="vfx-skill-editor__lane-playhead"
                      style={{ left: `${playheadPct}%` }}
                    />
                    {laneSteps.map(step => {
                      const pct = Math.min(98, Math.max(2, ((step.timeMs || 0) / maxTimeMs) * 100));
                      const isSel = selectedTrackId === step.id;
                      return (
                        <button
                          key={step.id}
                          type="button"
                          className={`vfx-skill-editor__kf-pill${isSel ? ' is-selected' : ''}`}
                          style={{ left: `${pct}%`, background: lane.color }}
                          title={`${step.command} @ ${step.timeMs}ms: ${step.args}`}
                          onClick={e => {
                            e.stopPropagation();
                            setIsPlaying(false);
                            setSelectedTrackId(step.id);
                            setPlayheadMs(Number(step.timeMs) || 0);
                          }}
                        >
                          {step.timeMs}ms
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className={`vfx-skill-editor__split${showDsl ? '' : ' is-single'}`}>
          <div className="vfx-skill-editor__tracks">
            {tracks.map((step, idx) => {
              const active =
                selectedTrackId === step.id ||
                (playheadMs >= (step.timeMs || 0) && playheadMs <= (step.timeMs || 0) + 350);
              return (
                <div
                  key={step.id}
                  onClick={() => setSelectedTrackId(step.id)}
                  className={`vfx-skill-editor__track-row${active ? ' is-active' : ''}`}
                >
                  <input
                    type="number"
                    aria-label="Time in ms"
                    value={step.timeMs}
                    onChange={e =>
                      commitState(
                        skillName,
                        tracks.map((t, i) =>
                          i === idx ? { ...t, timeMs: Number(e.target.value) } : t
                        )
                      )
                    }
                    className="ps-input"
                    style={{ width: 72, padding: '3px 6px' }}
                  />
                  <code className="vfx-skill-editor__cmd-badge">{step.command}</code>
                  {rawMode ? (
                    <input
                      type="text"
                      value={step.args}
                      onChange={e =>
                        commitState(
                          skillName,
                          tracks.map((t, i) => (i === idx ? { ...t, args: e.target.value } : t))
                        )
                      }
                      className="ps-input"
                      style={{ flex: 1, padding: '3px 6px' }}
                    />
                  ) : (
                    <TypedArgsEditor
                      step={step}
                      spriteIds={spriteIds}
                      audioFiles={audioFiles}
                      scriptFiles={scriptFiles}
                      onOpenAsset={onOpenAsset}
                      onChangeArgs={nextArgs =>
                        commitState(
                          skillName,
                          tracks.map((t, i) => (i === idx ? { ...t, args: nextArgs } : t))
                        )
                      }
                    />
                  )}
                  <Button
                    size="small"
                    variant="ghost"
                    aria-label="Duplicate keyframe"
                    title="Duplicate keyframe (+100ms)"
                    onClick={() => {
                      const copy = {
                        ...step,
                        id: `t_${Date.now()}_${tracks.length}`,
                        timeMs: (step.timeMs || 0) + 100,
                      };
                      const next = [...tracks];
                      next.splice(idx + 1, 0, copy);
                      commitState(skillName, next);
                    }}
                  >
                    ⧉
                  </Button>
                  <Button
                    size="small"
                    variant="danger"
                    aria-label="Delete keyframe"
                    onClick={() =>
                      commitState(
                        skillName,
                        tracks.filter((_, i) => i !== idx)
                      )
                    }
                  >
                    ×
                  </Button>
                </div>
              );
            })}
          </div>
          {spriteIds.length > 0 && (
            <datalist id="vfx-sprite-ids">
              {spriteIds.map(id => (
                <option key={id} value={id} />
              ))}
            </datalist>
          )}
          {audioFiles.length > 0 && (
            <datalist id="vfx-audio-files">
              {audioFiles.map(af => (
                <option key={af} value={af} />
              ))}
            </datalist>
          )}
          {scriptFiles.length > 0 && (
            <datalist id="vfx-script-files">
              {scriptFiles.map(sf => (
                <option key={sf} value={sf} />
              ))}
            </datalist>
          )}

          {showDsl && <pre className="vfx-skill-editor__pxc">{pxcSource}</pre>}
        </div>
      </div>
    </div>
  );
}

VFXSkillEditor.propTypes = {
  documentPath: PropTypes.string,
  initialSkillName: PropTypes.string,
  initialTracks: PropTypes.array,
  initialPxcContent: PropTypes.string,
  initialMetadata: PropTypes.object,
  packageFiles: PropTypes.arrayOf(PropTypes.string),
  usedBy: PropTypes.array,
  onSave: PropTypes.func,
  onExportPxc: PropTypes.func,
  onOpenAsset: PropTypes.func,
  onSelectVfxFile: PropTypes.func,
  onRegisterUndoHandler: PropTypes.func,
};
