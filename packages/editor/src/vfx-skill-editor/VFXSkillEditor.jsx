import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import { Play, Pause, RotateCcw } from 'lucide-react';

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

  // Camera state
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

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#090d1a');
  bg.addColorStop(1, '#111827');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(width / 2 + shakeX, height * 0.56 + shakeY);
  ctx.scale(zoom, zoom);

  // Isometric battlefield grid (9x9)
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

  // Caster sprite at (2, 5)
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

  // Caster shadow & body
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(casterPos.x, casterPos.y + 4, 10, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = casterGlow ? '#38bdf8' : '#60a5fa';
  ctx.fillRect(casterPos.x - 8, casterPos.y - 24 - casterLift, 16, 24);
  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(casterPos.x - 5, casterPos.y - 21 - casterLift, 10, 8);

  // Target dummy at (5, 5)
  const targetPos = iso(5 - 4, 5 - 4);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(targetPos.x, targetPos.y + 4, 10, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f87171';
  ctx.fillRect(targetPos.x - 8, targetPos.y - 24, 16, 24);

  // Active @vfx particle bursts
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

    // Expanding shockwave ring
    ctx.beginPath();
    ctx.ellipse(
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

    // Particles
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

  // Active @damage popups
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
  const [skillName, setSkillName] = useState(
    () => parsedPxc?.skillName || initialSkillName
  );
  const [tracks, setTracks] = useState(() => {
    if (Array.isArray(initialTracks) && initialTracks.length > 0) return initialTracks;
    if (parsedPxc?.tracks?.length > 0) return parsedPxc.tracks;
    return DEFAULT_TRACKS;
  });
  const [dirty, setDirty] = useState(false);
  const [playheadMs, setPlayheadMs] = useState(500);
  const [isPlaying, setIsPlaying] = useState(false);
  const canvasRef = useRef(null);
  const lastFrameRef = useRef(null);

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

  // Playback loop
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
        if (next >= maxTimeMs) {
          return 0;
        }
        return Math.round(next);
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isPlaying, maxTimeMs]);

  // Render live canvas frame whenever playhead or tracks change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderVfxPreviewFrame(ctx, canvas.width, canvas.height, tracks, playheadMs);
  }, [tracks, playheadMs]);

  const addKeyframe = useCallback(
    command => {
      setTracks(prev => [
        ...prev,
        {
          id: `t_${Date.now()}_${prev.length}`,
          timeMs: playheadMs,
          command,
          args:
            command === '@hitstop'
              ? '120'
              : command === '@vfx'
                ? 'sparks [x=5] [y=5] [z=1] [count=36]'
                : '',
        },
      ]);
      setDirty(true);
    },
    [playheadMs]
  );

  return (
    <div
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
          <strong>VFX & Skill Timeline Editor</strong>
          <input
            type="text"
            value={skillName}
            onChange={e => setSkillName(e.target.value)}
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
                setSkillName(presetName);
                setTracks(preset.map((step, i) => ({ ...step, id: `p_${Date.now()}_${i}` })));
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
                  padding: '3px 4px',
                  borderRadius: 4,
                  background: active ? 'var(--color-brand-secondary-muted, rgba(56, 189, 248, 0.14))' : 'transparent',
                }}
              >
                <input
                  type="number"
                  value={step.timeMs}
                  onChange={e =>
                    setTracks(prev =>
                      prev.map((t, i) => (i === idx ? { ...t, timeMs: Number(e.target.value) } : t))
                    )
                  }
                  style={{
                    width: 70,
                    background: 'var(--color-bg-elevated)',
                    color: 'var(--color-text-primary)',
                    border: '1px solid var(--color-border-default)',
                    borderRadius: 4,
                    padding: 4,
                  }}
                />
                <code style={{ minWidth: 80, color: 'var(--color-brand-secondary, #93c5fd)' }}>{step.command}</code>
                <input
                  type="text"
                  value={step.args}
                  onChange={e =>
                    setTracks(prev =>
                      prev.map((t, i) => (i === idx ? { ...t, args: e.target.value } : t))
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
                <button
                  type="button"
                  onClick={() => setTracks(prev => prev.filter((_, i) => i !== idx))}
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
  initialSkillName: PropTypes.string,
  onExportPxc: PropTypes.func,
};
