import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import { Play, Pause, RotateCcw } from 'lucide-react';
import { keymap } from '../shell/commands/keymap.js';

const DEFAULT_TRACKS = [
  { id: 't1', timeMs: 0, command: '@camera', args: 'zoom [distance=12] [pitch=24] [duration=350]' },
  { id: 't2', timeMs: 250, command: '@sprite', args: 'adell anim [name=skill]' },
  { id: 't3', timeMs: 500, command: '@vfx', args: 'fire [x=5] [y=5] [z=1] [count=48]' },
  { id: 't4', timeMs: 600, command: '@hitstop', args: '140' },
  { id: 't5', timeMs: 650, command: '@damage', args: '9999 [x=5] [y=5] [kind=crit]' },
];

const VFX_PRESETS = {
  'Crimson Flame': DEFAULT_TRACKS,
  'Ice Nova': [
    { id: 'i1', timeMs: 0, command: '@camera', args: 'zoom [distance=11] [pitch=28] [duration=300]' },
    { id: 'i2', timeMs: 200, command: '@vfx', args: 'ice [x=5] [y=5] [z=1] [count=64]' },
    { id: 'i3', timeMs: 420, command: '@hitstop', args: '110' },
    { id: 'i4', timeMs: 460, command: '@damage', args: '4200 [x=5] [y=5] [kind=crit]' },
  ],
  'Thunder Strike': [
    { id: 'th1', timeMs: 0, command: '@camera', args: 'zoom [distance=10] [pitch=22] [duration=250]' },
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
    { id: 'v1', timeMs: 0, command: '@camera', args: 'zoom [distance=9] [pitch=20] [duration=220]' },
    { id: 'v2', timeMs: 200, command: '@vfx', args: 'void [x=5] [y=5] [z=1] [count=72]' },
    { id: 'v3', timeMs: 380, command: '@hitstop', args: '180' },
    { id: 'v4', timeMs: 440, command: '@damage', args: '12500 [x=5] [y=5] [kind=crit]' },
  ],
};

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

function formatBracketArgs(positional = [], params = {}) {
  const parts = positional.filter(Boolean);
  for (const [k, v] of Object.entries(params)) {
    if (v !== '' && v !== undefined && v !== null) {
      parts.push(`[${k}=${v}]`);
    }
  }
  return parts.join(' ');
}

function getVfxPalette(kind = 'fire') {
  const k = String(kind).toLowerCase();
  if (k.includes('ice') || k.includes('water') || k.includes('frost')) {
    return ['#e0f2fe', '#7dd3fc', '#0284c7'];
  }
  if (k.includes('volt') || k.includes('thunder') || k.includes('lightning') || k.includes('spark')) {
    return ['#fef9c3', '#fde047', '#eab308'];
  }
  if (k.includes('heal') || k.includes('wind') || k.includes('nature')) {
    return ['#dcfce7', '#4ade80', '#16a34a'];
  }
  if (k.includes('dark') || k.includes('void') || k.includes('shadow')) {
    return ['#f3e8ff', '#c084fc', '#7e22ce'];
  }
  return ['#fef3c7', '#fb923c', '#ef4444'];
}

function seededRand(seed) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function renderVfxPreviewFrame(ctx, width, height, tracks, playheadMs) {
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
      const isTarget = x === 5 && y === 5;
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

  const casterPos = iso(2 - 4, 5 - 4);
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

  const targetPos = iso(5 - 4, 5 - 4);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse?.(targetPos.x, targetPos.y + 4, 10, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f87171';
  ctx.fillRect(targetPos.x - 8, targetPos.y - 24, 16, 24);

  for (const step of sorted) {
    if (step.command !== '@vfx') continue;
    const elapsed = playheadMs - (step.timeMs || 0);
    const lifetime = 650;
    if (elapsed < 0 || elapsed > lifetime) continue;

    const parsed = parseBracketArgs(step.args);
    const gx = Number(parsed.x ?? 5) - 4;
    const gy = Number(parsed.y ?? 5) - 4;
    const gz = Number(parsed.z ?? 1);
    const count = Math.min(120, Math.max(8, Number(parsed.count) || 36));
    const origin = iso(gx, gy, gz);
    const palette = getVfxPalette(parsed.positional[0] || 'fire');
    const progress = elapsed / lifetime;

    ctx.beginPath();
    ctx.ellipse?.(
      origin.x,
      origin.y + gz * 12,
      12 + progress * 48,
      (12 + progress * 48) * 0.5,
      0,
      0,
      Math.PI * 2
    );
    ctx.strokeStyle = palette[1];
    ctx.globalAlpha = (1 - progress) * 0.8;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    for (let i = 0; i < count; i++) {
      const angle = seededRand(i * 3 + 1) * Math.PI * 2;
      const speed = 24 + seededRand(i * 7 + 2) * 58;
      const rise = 20 + seededRand(i * 11 + 3) * 55;
      const px = origin.x + Math.cos(angle) * speed * progress;
      const py =
        origin.y + Math.sin(angle) * speed * 0.55 * progress - rise * progress + 28 * progress * progress;
      const radius = Math.max(1.2, (1 - progress) * (3 + seededRand(i * 5) * 4));
      ctx.globalAlpha = Math.max(0, 1 - progress);
      ctx.fillStyle = palette[i % palette.length];
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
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

  if (flashAlpha > 0) {
    ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`;
    ctx.fillRect(0, 0, width, height);
  }
}

function TypedArgsEditor({ step, onChangeArgs }) {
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
    return (
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flex: 1 }}>
        <label style={{ fontSize: 10 }}>
          Dist{' '}
          <input
            type="number"
            aria-label="Camera distance"
            value={Number(parsed.distance ?? 12)}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([parsed.positional[0] || 'zoom'], {
                  distance: e.target.value,
                  pitch: parsed.pitch ?? 24,
                  duration: parsed.duration ?? 350,
                })
              )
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
              onChangeArgs(
                formatBracketArgs([parsed.positional[0] || 'zoom'], {
                  distance: parsed.distance ?? 12,
                  pitch: e.target.value,
                  duration: parsed.duration ?? 350,
                })
              )
            }
            style={inputStyle}
          />
        </label>
        <label style={{ fontSize: 10 }}>
          Dur(ms){' '}
          <input
            type="number"
            aria-label="Camera duration"
            value={Number(parsed.duration ?? 350)}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([parsed.positional[0] || 'zoom'], {
                  distance: parsed.distance ?? 12,
                  pitch: parsed.pitch ?? 24,
                  duration: e.target.value,
                })
              )
            }
            style={inputStyle}
          />
        </label>
      </div>
    );
  }

  if (step.command === '@vfx') {
    const kind = parsed.positional[0] || 'fire';
    return (
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flex: 1 }}>
        <select
          aria-label="VFX effect"
          value={kind}
          onChange={e =>
            onChangeArgs(
              formatBracketArgs([e.target.value], {
                x: parsed.x ?? 5,
                y: parsed.y ?? 5,
                z: parsed.z ?? 1,
                count: parsed.count ?? 48,
              })
            )
          }
          style={{ ...inputStyle, width: 82 }}
        >
          {['fire', 'ice', 'thunder', 'heal', 'void', 'sparks'].map(k => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        <label style={{ fontSize: 10 }}>
          X{' '}
          <input
            type="number"
            aria-label="VFX X"
            value={Number(parsed.x ?? 5)}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([kind], {
                  x: e.target.value,
                  y: parsed.y ?? 5,
                  z: parsed.z ?? 1,
                  count: parsed.count ?? 48,
                })
              )
            }
            style={{ ...inputStyle, width: 42 }}
          />
        </label>
        <label style={{ fontSize: 10 }}>
          Y{' '}
          <input
            type="number"
            aria-label="VFX Y"
            value={Number(parsed.y ?? 5)}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([kind], {
                  x: parsed.x ?? 5,
                  y: e.target.value,
                  z: parsed.z ?? 1,
                  count: parsed.count ?? 48,
                })
              )
            }
            style={{ ...inputStyle, width: 42 }}
          />
        </label>
        <label style={{ fontSize: 10 }}>
          Count{' '}
          <input
            type="number"
            aria-label="VFX particle count"
            value={Number(parsed.count ?? 48)}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([kind], {
                  x: parsed.x ?? 5,
                  y: parsed.y ?? 5,
                  z: parsed.z ?? 1,
                  count: e.target.value,
                })
              )
            }
            style={inputStyle}
          />
        </label>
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
    return (
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flex: 1 }}>
        <input
          type="text"
          aria-label="Sprite ID"
          placeholder="sprite"
          value={parsed.positional[0] || 'adell'}
          onChange={e =>
            onChangeArgs(
              formatBracketArgs([e.target.value, parsed.positional[1] || 'anim'], {
                name: parsed.name ?? 'skill',
              })
            )
          }
          style={{ ...inputStyle, width: 72 }}
        />
        <input
          type="text"
          aria-label="Animation name"
          placeholder="anim"
          value={parsed.name ?? 'skill'}
          onChange={e =>
            onChangeArgs(
              formatBracketArgs(
                [parsed.positional[0] || 'adell', parsed.positional[1] || 'anim'],
                { name: e.target.value }
              )
            )
          }
          style={{ ...inputStyle, width: 72 }}
        />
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

export default function VFXSkillEditor({
  documentPath = null,
  initialSkillName = 'Crimson Flame',
  initialTracks = null,
  initialPxcContent = '',
  onSave,
  onExportPxc,
}) {
  const parsedPxc = useMemo(
    () => (initialPxcContent ? parsePxcToTracks(initialPxcContent) : null),
    [initialPxcContent]
  );
  const initialTracksResolved = useMemo(() => {
    if (Array.isArray(initialTracks) && initialTracks.length > 0) return initialTracks;
    if (parsedPxc?.tracks?.length > 0) return parsedPxc.tracks;
    return DEFAULT_TRACKS;
  }, [initialTracks, parsedPxc]);

  const [skillName, setSkillName] = useState(() => parsedPxc?.skillName || initialSkillName);
  const [tracks, setTracks] = useState(initialTracksResolved);
  const [history, setHistory] = useState(() => [
    {
      skillName: parsedPxc?.skillName || initialSkillName,
      tracks: JSON.parse(JSON.stringify(initialTracksResolved)),
    },
  ]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [rawMode, setRawMode] = useState(false);
  const [playheadMs, setPlayheadMs] = useState(500);
  const [isPlaying, setIsPlaying] = useState(false);
  const canvasRef = useRef(null);
  const rootRef = useRef(null);
  const lastFrameRef = useRef(null);

  const commitState = useCallback(
    (nextName, nextTracks) => {
      const snap = {
        skillName: nextName,
        tracks: JSON.parse(JSON.stringify(nextTracks)),
      };
      setSkillName(nextName);
      setTracks(nextTracks);
      setHistory(prev => {
        const trimmed = prev.slice(0, historyIndex + 1);
        const updated = [...trimmed, snap].slice(-40);
        setHistoryIndex(updated.length - 1);
        return updated;
      });
      setDirty(true);
    },
    [historyIndex]
  );

  const undo = useCallback(() => {
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    const snap = history[nextIdx];
    setSkillName(snap.skillName);
    setTracks(JSON.parse(JSON.stringify(snap.tracks)));
    setHistoryIndex(nextIdx);
    setDirty(true);
  }, [history, historyIndex]);

  const redo = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    const snap = history[nextIdx];
    setSkillName(snap.skillName);
    setTracks(JSON.parse(JSON.stringify(snap.tracks)));
    setHistoryIndex(nextIdx);
    setDirty(true);
  }, [history, historyIndex]);

  const undoRef = useRef(null);
  const redoRef = useRef(null);
  undoRef.current = undo;
  redoRef.current = redo;

  useEffect(() => {
    const isActive = () => Boolean(rootRef.current?.offsetParent);
    const offs = [
      keymap.register('vfx.undo', 'ctrl+z', () => undoRef.current?.(), { when: isActive }),
      keymap.register('vfx.redo', 'ctrl+shift+z', () => redoRef.current?.(), { when: isActive }),
      keymap.register('vfx.redo-alt', 'ctrl+y', () => redoRef.current?.(), { when: isActive }),
    ];
    return () => offs.forEach(off => off());
  }, []);

  useEffect(() => {
    if (!documentPath) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', { detail: { path: documentPath, dirty } })
    );
  }, [documentPath, dirty]);

  useEffect(() => {
    const onShellSave = e => {
      const tabId = e?.detail?.tabId;
      if (tabId && documentPath && tabId !== documentPath) return;
      if (dirty && onSave) {
        onSave({ id: skillName, tracks });
        setDirty(false);
      }
    };
    document.addEventListener('px:shell-save', onShellSave);
    return () => document.removeEventListener('px:shell-save', onShellSave);
  }, [dirty, documentPath, onSave, skillName, tracks]);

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
    renderVfxPreviewFrame(ctx, canvas.width, canvas.height, tracks, playheadMs);
  }, [tracks, playheadMs]);

  const addKeyframe = useCallback(
    command => {
      const nextTracks = [
        ...tracks,
        {
          id: `t_${Date.now()}_${tracks.length}`,
          timeMs: playheadMs,
          command,
          args:
            command === '@hitstop'
              ? '120'
              : command === '@vfx'
                ? 'sparks [x=5] [y=5] [z=1] [count=36]'
                : command === '@camera'
                  ? 'zoom [distance=12] [pitch=24] [duration=350]'
                  : command === '@damage'
                    ? '999 [x=5] [y=5]'
                    : 'adell anim [name=skill]',
        },
      ];
      commitState(skillName, nextTracks);
    },
    [playheadMs, tracks, skillName, commitState]
  );

  return (
    <div
      ref={rootRef}
      className="vfx-skill-editor"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        padding: 12,
        gap: 10,
        color: 'var(--color-text-primary)',
        background: 'var(--color-bg-base)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid var(--color-border-default)',
          paddingBottom: 8,
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <strong>VFX &amp; Skill Timeline Editor</strong>
          <input
            type="text"
            aria-label="Skill name"
            value={skillName}
            onChange={e => commitState(e.target.value, tracks)}
            style={{
              background: 'var(--color-bg-surface)',
              color: 'var(--color-text-primary)',
              border: '1px solid var(--color-border-default)',
              borderRadius: 4,
              padding: '4px 8px',
            }}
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
            style={{
              background: 'var(--color-bg-surface)',
              color: 'var(--color-text-secondary)',
              border: '1px solid var(--color-border-default)',
              borderRadius: 4,
              padding: '4px 8px',
              fontSize: 12,
            }}
          >
            <option value="">Load preset…</option>
            {Object.keys(VFX_PRESETS).map(name => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {['@camera', '@sprite', '@vfx', '@hitstop', '@damage'].map(cmd => (
            <button
              key={cmd}
              type="button"
              onClick={() => addKeyframe(cmd)}
              style={{
                padding: '4px 8px',
                background: 'var(--color-bg-elevated)',
                color: 'var(--color-text-primary)',
                border: '1px solid var(--color-border-default)',
                borderRadius: 4,
                cursor: 'pointer',
                fontSize: 12,
              }}
            >
              + {cmd}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setRawMode(v => !v)}
            aria-pressed={rawMode}
            style={{
              padding: '4px 8px',
              background: rawMode ? 'var(--color-brand-secondary-muted)' : 'var(--color-bg-elevated)',
              color: 'var(--color-text-primary)',
              border: '1px solid var(--color-border-default)',
              borderRadius: 4,
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            {rawMode ? 'Typed' : 'Raw'}
          </button>
          <button
            type="button"
            disabled={historyIndex <= 0}
            onClick={undo}
            style={{
              padding: '4px 8px',
              background: 'var(--color-bg-elevated)',
              color: 'var(--color-text-primary)',
              border: '1px solid var(--color-border-default)',
              borderRadius: 4,
              cursor: historyIndex <= 0 ? 'default' : 'pointer',
              opacity: historyIndex <= 0 ? 0.5 : 1,
              fontSize: 12,
            }}
          >
            Undo
          </button>
          <button
            type="button"
            disabled={historyIndex >= history.length - 1}
            onClick={redo}
            style={{
              padding: '4px 8px',
              background: 'var(--color-bg-elevated)',
              color: 'var(--color-text-primary)',
              border: '1px solid var(--color-border-default)',
              borderRadius: 4,
              cursor: historyIndex >= history.length - 1 ? 'default' : 'pointer',
              opacity: historyIndex >= history.length - 1 ? 0.5 : 1,
              fontSize: 12,
            }}
          >
            Redo
          </button>
          {onSave && (
            <button
              type="button"
              onClick={() => {
                onSave({ id: skillName, tracks });
                setDirty(false);
              }}
              style={{
                padding: '4px 10px',
                background: 'var(--color-success, #059669)',
                color: '#fff',
                border: 'none',
                borderRadius: 4,
                cursor: 'pointer',
                fontSize: 12,
              }}
            >
              {dirty ? 'Save .vfx.json*' : 'Save .vfx.json'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onExportPxc?.(pxcSource)}
            style={{
              padding: '4px 10px',
              background: 'var(--color-brand-primary, #4f46e5)',
              color: '#fff',
              border: 'none',
              borderRadius: 4,
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            Export .pxc
          </button>
        </div>
      </div>

      {/* Live Battlefield Preview + Transport Controls */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          background: 'var(--color-bg-surface)',
          padding: 10,
          borderRadius: 6,
          border: '1px solid var(--color-border-default)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'center', background: '#090d1a', borderRadius: 4 }}>
          <canvas
            ref={canvasRef}
            width={560}
            height={220}
            aria-label="VFX Live Preview"
            style={{ width: '100%', maxWidth: 560, height: 220, display: 'block', borderRadius: 4 }}
          />
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setIsPlaying(p => !p)}
            aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '4px 10px',
              background: isPlaying ? 'var(--color-warning, #b45309)' : 'var(--color-success, #059669)',
              color: '#fff',
              border: 'none',
              borderRadius: 4,
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            {isPlaying ? <Pause size={12} /> : <Play size={12} />}
            {isPlaying ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setPlayheadMs(0);
            }}
            aria-label="Replay preview"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '4px 8px',
              background: 'var(--color-bg-elevated)',
              color: 'var(--color-text-primary)',
              border: '1px solid var(--color-border-default)',
              borderRadius: 4,
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            <RotateCcw size={12} />
            Reset
          </button>
          <span style={{ fontSize: 12, minWidth: 105, fontVariantNumeric: 'tabular-nums' }}>
            Playhead: {playheadMs}ms
          </span>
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
      </div>

      <div
        style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, flex: 1, minHeight: 0 }}
      >
        <div
          style={{
            overflowY: 'auto',
            background: 'var(--color-bg-surface)',
            border: '1px solid var(--color-border-default)',
            borderRadius: 6,
            padding: 8,
          }}
        >
          {tracks.map((step, idx) => {
            const active = playheadMs >= (step.timeMs || 0) && playheadMs <= (step.timeMs || 0) + 350;
            return (
              <div
                key={step.id}
                style={{
                  display: 'flex',
                  gap: 6,
                  marginBottom: 6,
                  alignItems: 'center',
                  padding: '4px 6px',
                  borderRadius: 4,
                  background: active
                    ? 'var(--color-brand-secondary-muted, rgba(56, 189, 248, 0.14))'
                    : 'transparent',
                }}
              >
                <input
                  type="number"
                  aria-label="Time in ms"
                  value={step.timeMs}
                  onChange={e =>
                    commitState(
                      skillName,
                      tracks.map((t, i) => (i === idx ? { ...t, timeMs: Number(e.target.value) } : t))
                    )
                  }
                  style={{
                    width: 68,
                    background: 'var(--color-bg-elevated)',
                    color: 'var(--color-text-primary)',
                    border: '1px solid var(--color-border-default)',
                    borderRadius: 4,
                    padding: 4,
                  }}
                />
                <code style={{ minWidth: 74, color: 'var(--color-brand-secondary, #93c5fd)' }}>
                  {step.command}
                </code>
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
                    style={{
                      flex: 1,
                      background: 'var(--color-bg-elevated)',
                      color: 'var(--color-text-primary)',
                      border: '1px solid var(--color-border-default)',
                      borderRadius: 4,
                      padding: 4,
                    }}
                  />
                ) : (
                  <TypedArgsEditor
                    step={step}
                    onChangeArgs={nextArgs =>
                      commitState(
                        skillName,
                        tracks.map((t, i) => (i === idx ? { ...t, args: nextArgs } : t))
                      )
                    }
                  />
                )}
                <button
                  type="button"
                  aria-label="Delete keyframe"
                  onClick={() =>
                    commitState(
                      skillName,
                      tracks.filter((_, i) => i !== idx)
                    )
                  }
                  style={{
                    background: 'var(--color-error-quiet, #7f1d1d)',
                    color: 'var(--color-error, #fca5a5)',
                    border: '1px solid var(--color-error, #ef4444)',
                    borderRadius: 4,
                    padding: '4px 8px',
                    cursor: 'pointer',
                  }}
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>

        <pre
          style={{
            margin: 0,
            padding: 10,
            background: 'var(--color-bg-elevated)',
            border: '1px solid var(--color-border-default)',
            borderRadius: 6,
            overflow: 'auto',
            fontSize: 12,
            color: 'var(--color-success, #a7f3d0)',
          }}
        >
          {pxcSource}
        </pre>
      </div>
    </div>
  );
}

VFXSkillEditor.propTypes = {
  documentPath: PropTypes.string,
  initialSkillName: PropTypes.string,
  initialTracks: PropTypes.array,
  initialPxcContent: PropTypes.string,
  onSave: PropTypes.func,
  onExportPxc: PropTypes.func,
};
