import { Copy, Trash2 } from 'lucide-react';
import { Button } from '@pixospritz/ui';
import { LANE_GROUPS, TIMELINE_LANES } from './vfxTimelineUtils.js';

export default function VfxTimelinePanel({
  skillName,
  tracks,
  activeStep,
  playheadMs,
  maxTimeMs,
  showDsl,
  pxcSource,
  setIsPlaying,
  setPlayheadMs,
  setSelectedTrackId,
  addKeyframe,
  commitState,
  openContextMenu,
}) {
  return (
    <>
      {/* Multi-Lane Visual Keyframe Timeline + Integrated Add Beat Bar */}
      <section className="vfx-skill-editor__timeline-card">
        <div className="vfx-skill-editor__timeline-head">
          <span className="vfx-skill-editor__subbar-label">Timeline · {tracks.length} beats</span>
          <div className="vfx-skill-editor__keyframes-add">
            {LANE_GROUPS.map(group => (
              <select
                key={group.id}
                aria-label={`Add ${group.label} beat`}
                value=""
                onChange={e => {
                  if (e.target.value) addKeyframe(e.target.value);
                }}
                className={`ps-input vfx-group-select vfx-group-select--${group.id}`}
              >
                <option value="">+ {group.label}…</option>
                {group.commands.map(cmd => (
                  <option key={cmd} value={cmd}>
                    {cmd}
                  </option>
                ))}
              </select>
            ))}
          </div>
        </div>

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
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.currentTarget.click();
                    }
                  }}
                  className="vfx-skill-editor__lane-bar"
                  onClick={e => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    setIsPlaying(false);
                    setPlayheadMs(Math.round((pct * maxTimeMs) / 25) * 25);
                  }}
                  onContextMenu={e => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    const clickedMs = Math.round((pct * maxTimeMs) / 25) * 25;
                    openContextMenu(e, {
                      kind: 'lane',
                      lane,
                      clickedMs,
                      count: laneSteps.length,
                    });
                  }}
                >
                  <div
                    className="vfx-skill-editor__lane-playhead"
                    style={{ left: `${playheadPct}%` }}
                  />
                  {laneSteps.map(step => {
                    const pct = Math.min(98, Math.max(2, ((step.timeMs || 0) / maxTimeMs) * 100));
                    const isSel = activeStep?.id === step.id;
                    return (
                      <button
                        key={step.id}
                        type="button"
                        className={`vfx-skill-editor__kf-pill vfx-kf-pill--${lane.group || 'vfx'}${isSel ? ' is-selected' : ''}`}
                        style={{ left: `${pct}%` }}
                        title={`${step.command} @ ${step.timeMs}ms (drag to retime): ${step.args}`}
                        onPointerDown={e => {
                          e.stopPropagation();
                          const bar = e.currentTarget.parentElement;
                          if (!bar) return;
                          const rect = bar.getBoundingClientRect();
                          setIsPlaying(false);
                          setSelectedTrackId(step.id);
                          const onMove = mv => {
                            const nextPct = Math.max(
                              0,
                              Math.min(1, (mv.clientX - rect.left) / rect.width)
                            );
                            const snappedMs = Math.round((nextPct * maxTimeMs) / 25) * 25;
                            setPlayheadMs(snappedMs);
                            commitState(
                              skillName,
                              tracks.map(t => (t.id === step.id ? { ...t, timeMs: snappedMs } : t)),
                              { debounced: true }
                            );
                          };
                          const onUp = () => {
                            window.removeEventListener('pointermove', onMove);
                            window.removeEventListener('pointerup', onUp);
                          };
                          window.addEventListener('pointermove', onMove);
                          window.addEventListener('pointerup', onUp);
                        }}
                        onClick={e => {
                          e.stopPropagation();
                          setIsPlaying(false);
                          setSelectedTrackId(step.id);
                          setPlayheadMs(Number(step.timeMs) || 0);
                        }}
                        onContextMenu={e => {
                          const idx = tracks.findIndex(t => t.id === step.id);
                          openContextMenu(e, { kind: 'step', step, idx });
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
      </section>

      {/* Compact Scannable Cue List + Optional Live .pxc Output */}
      <div className={`vfx-skill-editor__split${showDsl ? '' : ' is-single'}`}>
        <div className="vfx-skill-editor__tracks" aria-label="Keyframe cue list">
          {tracks.map((step, idx) => {
            const isSelected = activeStep?.id === step.id;
            const isPlayingAtPlayhead =
              playheadMs >= (step.timeMs || 0) && playheadMs <= (step.timeMs || 0) + 350;
            return (
              <div
                role="button"
                tabIndex={0}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedTrackId(step.id);
                    setPlayheadMs(Number(step.timeMs) || 0);
                  }
                }}
                key={step.id}
                onClick={() => {
                  setSelectedTrackId(step.id);
                  setPlayheadMs(Number(step.timeMs) || 0);
                }}
                onContextMenu={e => openContextMenu(e, { kind: 'step', step, idx })}
                className={`vfx-skill-editor__cue-row${isSelected ? ' is-selected' : ''}${isPlayingAtPlayhead ? ' is-live' : ''}`}
              >
                <span className="vfx-skill-editor__cue-time">{step.timeMs}ms</span>
                <code className="vfx-skill-editor__cmd-badge">{step.command}</code>
                <span className="vfx-skill-editor__cue-summary" title={step.args}>
                  {step.args || '—'}
                </span>
                <div className="vfx-skill-editor__cue-actions">
                  <Button
                    size="small"
                    variant="ghost"
                    aria-label="Duplicate keyframe"
                    title="Duplicate keyframe (+100ms)"
                    onClick={e => {
                      e.stopPropagation();
                      const copy = {
                        ...step,
                        id: `t_${Date.now()}_${tracks.length}`,
                        timeMs: (step.timeMs || 0) + 100,
                      };
                      const next = [...tracks];
                      next.splice(idx + 1, 0, copy);
                      commitState(skillName, next);
                      setSelectedTrackId(copy.id);
                    }}
                  >
                    <Copy size={11} />
                  </Button>
                  <Button
                    size="small"
                    variant="ghost"
                    aria-label="Delete keyframe"
                    onClick={e => {
                      e.stopPropagation();
                      commitState(
                        skillName,
                        tracks.filter((_, i) => i !== idx)
                      );
                    }}
                  >
                    <Trash2 size={11} />
                  </Button>
                </div>
              </div>
            );
          })}
          {tracks.length === 0 && (
            <div className="vfx-skill-editor__empty">
              No beats yet. Use the + Add Beat menus above or open the Effect Library.
            </div>
          )}
        </div>

        {showDsl && <pre className="vfx-skill-editor__pxc">{pxcSource}</pre>}
      </div>
    </>
  );
}
