import { useState, useMemo } from 'react';
import PropTypes from 'prop-types';

const DEFAULT_TRACKS = [
  { id: 't1', timeMs: 0, command: '@camera', args: 'zoom [distance=12] [pitch=24] [duration=350]' },
  { id: 't2', timeMs: 250, command: '@sprite', args: 'adell anim [name=skill]' },
  { id: 't3', timeMs: 500, command: '@vfx', args: 'fire [x=5] [y=5] [z=1] [count=48]' },
  { id: 't4', timeMs: 600, command: '@hitstop', args: '140' },
  { id: 't5', timeMs: 650, command: '@damage', args: '9999 [x=5] [y=5] [kind=crit]' },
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

export default function VFXSkillEditor({ initialSkillName = 'Crimson Flame', onExportPxc }) {
  const [skillName, setSkillName] = useState(initialSkillName);
  const [tracks, setTracks] = useState(DEFAULT_TRACKS);
  const [playheadMs, setPlayheadMs] = useState(0);

  const pxcSource = useMemo(() => compileTracksToPxc(skillName, tracks), [skillName, tracks]);
  const maxTimeMs = useMemo(
    () => Math.max(1000, ...tracks.map(t => (t.timeMs || 0) + 250)),
    [tracks]
  );

  const addKeyframe = command => {
    setTracks(prev => [
      ...prev,
      {
        id: `t_${Date.now()}_${prev.length}`,
        timeMs: playheadMs,
        command,
        args: command === '@hitstop' ? '120' : command === '@vfx' ? 'sparks [x=5] [y=5] [z=1]' : '',
      },
    ]);
  };

  return (
    <div
      className="vfx-skill-editor"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        padding: 12,
        gap: 12,
        color: '#e5e7eb',
        background: '#0f172a',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid #334155',
          paddingBottom: 8,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <strong>VFX & Skill Timeline Editor</strong>
          <input
            type="text"
            value={skillName}
            onChange={e => setSkillName(e.target.value)}
            style={{
              background: '#1e293b',
              color: '#fff',
              border: '1px solid #475569',
              borderRadius: 4,
              padding: '4px 8px',
            }}
          />
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {['@camera', '@sprite', '@vfx', '@hitstop', '@damage'].map(cmd => (
            <button
              key={cmd}
              type="button"
              onClick={() => addKeyframe(cmd)}
              style={{
                padding: '4px 8px',
                background: '#334155',
                color: '#fff',
                border: 'none',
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
            onClick={() => onExportPxc?.(pxcSource)}
            style={{
              padding: '4px 10px',
              background: '#4f46e5',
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

      {/* Dummy 3D/Iso Battlefield Preview + Scrubber */}
      <div
        style={{
          display: 'flex',
          gap: 12,
          alignItems: 'center',
          background: '#1e293b',
          padding: 10,
          borderRadius: 6,
        }}
      >
        <span style={{ fontSize: 12, minWidth: 90 }}>Playhead: {playheadMs}ms</span>
        <input
          type="range"
          min={0}
          max={maxTimeMs}
          step={50}
          value={playheadMs}
          onChange={e => setPlayheadMs(Number(e.target.value))}
          style={{ flex: 1 }}
        />
      </div>

      <div
        style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, flex: 1, minHeight: 0 }}
      >
        <div
          style={{ overflowY: 'auto', border: '1px solid #334155', borderRadius: 6, padding: 8 }}
        >
          {tracks.map((step, idx) => (
            <div
              key={step.id}
              style={{ display: 'flex', gap: 6, marginBottom: 6, alignItems: 'center' }}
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
                  background: '#1e293b',
                  color: '#fff',
                  border: '1px solid #475569',
                  borderRadius: 4,
                  padding: 4,
                }}
              />
              <code style={{ minWidth: 80, color: '#93c5fd' }}>{step.command}</code>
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
                  background: '#1e293b',
                  color: '#fff',
                  border: '1px solid #475569',
                  borderRadius: 4,
                  padding: 4,
                }}
              />
              <button
                type="button"
                onClick={() => setTracks(prev => prev.filter((_, i) => i !== idx))}
                style={{
                  background: '#7f1d1d',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 4,
                  padding: '4px 8px',
                  cursor: 'pointer',
                }}
              >
                ×
              </button>
            </div>
          ))}
        </div>

        <pre
          style={{
            margin: 0,
            padding: 10,
            background: '#020617',
            border: '1px solid #334155',
            borderRadius: 6,
            overflow: 'auto',
            fontSize: 12,
            color: '#a7f3d0',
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
