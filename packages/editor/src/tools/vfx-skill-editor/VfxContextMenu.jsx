import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Code,
  Copy,
  Crosshair,
  Dices,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ContextMenu, copyTextToClipboard } from '../../shared/components/ContextMenu.jsx';

/**
 * Context menu overlay for VFXSkillEditor beats, timeline lanes, and interactive stage.
 */
export default function VfxContextMenu({
  ctxMenu,
  skillName,
  tracks,
  targeting,
  playheadMs,
  isPlaying,
  casterCoord,
  targetCoord,
  stageDragMode,
  showLibrary,
  showDsl,
  toast,
  commitState,
  setIsPlaying,
  setSelectedTrackId,
  setPlayheadMs,
  addKeyframe,
  rollRandomSimulation,
  setStageDragMode,
  setShowLibrary,
  setShowDsl,
  closeContextMenu,
}) {
  if (!ctxMenu?.data) return null;
  const data = ctxMenu.data;

  if (data.kind === 'step') {
    const { step, idx } = data;
    const nudgeStep = delta => {
      const nextMs = Math.max(0, (Number(step.timeMs) || 0) + delta);
      commitState(
        skillName,
        tracks.map(t => (t.id === step.id ? { ...t, timeMs: nextMs } : t))
      );
      setPlayheadMs(nextMs);
    };
    return (
      <ContextMenu
        x={ctxMenu.x}
        y={ctxMenu.y}
        ariaLabel={`Beat actions for ${step.command}`}
        header={{
          title: step.command,
          subtitle: `Beat #${idx + 1}`,
          badge: `${step.timeMs}ms`,
          icon: <Sparkles size={13} />,
        }}
        info={[
          { label: 'Args', value: step.args || '—' },
          { label: 'Anchor', value: targeting.anchor || 'target' },
        ]}
        items={[
          {
            id: 'select-beat',
            label: 'Select & Scrub Here',
            icon: <Crosshair size={13} />,
            onClick: () => {
              setIsPlaying(false);
              setSelectedTrackId(step.id);
              setPlayheadMs(Number(step.timeMs) || 0);
            },
          },
          {
            id: 'dup-beat',
            label: 'Duplicate Beat (+100ms)',
            icon: <Copy size={13} />,
            shortcut: 'Ctrl+D',
            onClick: () => {
              const copy = {
                ...step,
                id: `t_${Date.now()}_${tracks.length}`,
                timeMs: (step.timeMs || 0) + 100,
              };
              const next = [...tracks];
              next.splice(idx + 1, 0, copy);
              commitState(skillName, next);
              setSelectedTrackId(copy.id);
            },
          },
          { type: 'separator' },
          {
            id: 'nudge-back',
            label: 'Nudge Earlier (−50ms)',
            icon: <ArrowLeft size={13} />,
            disabled: (step.timeMs || 0) <= 0,
            onClick: () => nudgeStep(-50),
          },
          {
            id: 'nudge-fwd',
            label: 'Nudge Later (+50ms)',
            icon: <ArrowRight size={13} />,
            onClick: () => nudgeStep(50),
          },
          {
            id: 'snap-playhead',
            label: `Snap to Playhead (${playheadMs}ms)`,
            icon: <Clock size={13} />,
            onClick: () =>
              commitState(
                skillName,
                tracks.map(t => (t.id === step.id ? { ...t, timeMs: playheadMs } : t))
              ),
          },
          { type: 'separator' },
          {
            id: 'copy-cmd',
            label: 'Copy Beat Directive',
            icon: <Copy size={13} />,
            onClick: () =>
              copyTextToClipboard(
                `${step.command} ${step.args}`.trim(),
                toast,
                'Copied beat directive'
              ),
          },
          { type: 'separator' },
          {
            id: 'del-beat',
            label: 'Delete Beat',
            icon: <Trash2 size={13} />,
            shortcut: 'Del',
            danger: true,
            onClick: () =>
              commitState(
                skillName,
                tracks.filter(t => t.id !== step.id)
              ),
          },
        ]}
        onClose={closeContextMenu}
      />
    );
  }

  if (data.kind === 'lane') {
    const { lane, clickedMs, count } = data;
    return (
      <ContextMenu
        x={ctxMenu.x}
        y={ctxMenu.y}
        ariaLabel={`${lane.label} lane actions`}
        header={{
          title: `${lane.label} Lane`,
          subtitle: lane.cmd,
          badge: `${count} beats`,
          icon: <Sparkles size={13} />,
        }}
        info={[{ label: 'Cursor Time', value: `${clickedMs}ms` }]}
        items={[
          {
            id: 'add-here',
            label: `Add ${lane.cmd} at ${clickedMs}ms`,
            icon: <Plus size={13} />,
            onClick: () => {
              setPlayheadMs(clickedMs);
              addKeyframe(lane.cmd, clickedMs);
            },
          },
          {
            id: 'seek-here',
            label: `Seek Playhead to ${clickedMs}ms`,
            icon: <Clock size={13} />,
            onClick: () => {
              setIsPlaying(false);
              setPlayheadMs(clickedMs);
            },
          },
          { type: 'separator' },
          {
            id: 'play-pause',
            label: isPlaying ? 'Pause Preview' : 'Play Preview',
            icon: isPlaying ? <Pause size={13} /> : <Play size={13} />,
            shortcut: 'Space',
            onClick: () => setIsPlaying(p => !p),
          },
          {
            id: 'reset-playhead',
            label: 'Reset Playhead (0ms)',
            icon: <RotateCcw size={13} />,
            onClick: () => {
              setIsPlaying(false);
              setPlayheadMs(0);
            },
          },
        ]}
        onClose={closeContextMenu}
      />
    );
  }

  if (data.kind === 'stage') {
    return (
      <ContextMenu
        x={ctxMenu.x}
        y={ctxMenu.y}
        ariaLabel="VFX Stage actions"
        header={{
          title: skillName || 'VFX Stage',
          subtitle: `Caster (${casterCoord.x},${casterCoord.y}) → Target (${targetCoord.x},${targetCoord.y})`,
          badge: `${playheadMs}ms`,
          icon: <Sparkles size={13} />,
        }}
        info={[
          { label: 'AoE', value: targeting.aoeShape || 'single' },
          { label: 'Beats', value: `${tracks.length}` },
        ]}
        items={[
          {
            id: 'stage-play',
            label: isPlaying ? 'Pause Preview' : 'Play Preview',
            icon: isPlaying ? <Pause size={13} /> : <Play size={13} />,
            shortcut: 'Space',
            onClick: () => setIsPlaying(p => !p),
          },
          {
            id: 'stage-reset',
            label: 'Reset Playhead',
            icon: <RotateCcw size={13} />,
            onClick: () => {
              setIsPlaying(false);
              setPlayheadMs(0);
            },
          },
          {
            id: 'stage-roll',
            label: 'Roll Random Simulation',
            icon: <Dices size={13} />,
            onClick: rollRandomSimulation,
          },
          { type: 'separator' },
          {
            id: 'drag-target',
            label: 'Drag Mode: Target',
            icon: <Crosshair size={13} />,
            active: stageDragMode === 'target',
            onClick: () => setStageDragMode('target'),
          },
          {
            id: 'drag-caster',
            label: 'Drag Mode: Caster',
            icon: <Crosshair size={13} />,
            active: stageDragMode === 'caster',
            onClick: () => setStageDragMode('caster'),
          },
          { type: 'separator' },
          {
            id: 'toggle-lib',
            label: showLibrary ? 'Hide Effect Library' : 'Open Effect Library',
            icon: <Sparkles size={13} />,
            onClick: () => setShowLibrary(v => !v),
          },
          {
            id: 'toggle-pxc',
            label: showDsl ? 'Hide .pxc Output' : 'Show .pxc Output',
            icon: <Code size={13} />,
            onClick: () => setShowDsl(v => !v),
          },
        ]}
        onClose={closeContextMenu}
      />
    );
  }

  return null;
}
