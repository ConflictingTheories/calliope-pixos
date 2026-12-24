import { Play, Pause, RotateCcw, Dices, Crosshair } from 'lucide-react';
import { Button, SegmentedControl } from '@pixospritz/ui';

/**
 * Interactive isometric VFX preview stage and playback transport controls.
 *
 * @param {object} props
 * @returns {JSX.Element}
 */
export default function VfxStagePreviewCard({
  canvasRef,
  stageDragMode,
  setStageDragMode,
  casterCoord,
  targetCoord,
  isDraggingStage,
  setIsDraggingStage,
  applyStagePointer,
  openContextMenu,
  rollRandomSimulation,
  isPlaying,
  setIsPlaying,
  playheadMs,
  setPlayheadMs,
  maxTimeMs,
}) {
  return (
    <section className="vfx-skill-editor__stage-card">
      <div className="vfx-skill-editor__stage-head">
        <div className="ps-row-xs">
          <SegmentedControl
            ariaLabel="Stage drag mode"
            value={stageDragMode}
            onChange={setStageDragMode}
            options={[
              {
                value: 'target',
                label: `Target (${targetCoord.x},${targetCoord.y})`,
                icon: <Crosshair size={11} />,
              },
              {
                value: 'caster',
                label: `Caster (${casterCoord.x},${casterCoord.y})`,
                icon: <Crosshair size={11} />,
              },
            ]}
          />
        </div>
        <div className="ps-row-xs">
          <Button
            size="small"
            variant="secondary"
            onClick={rollRandomSimulation}
            title="Roll fresh random damage & RNG variation seed and replay"
          >
            <Dices size={12} /> Roll Random
          </Button>
        </div>
      </div>

      <div className="vfx-skill-editor__canvas-wrap">
        <canvas
          ref={canvasRef}
          width={640}
          height={260}
          aria-label="VFX Live Preview — click or drag to position target or caster"
          className="vfx-skill-editor__canvas vfx-skill-editor__canvas--interactive"
          onPointerDown={e => {
            setIsDraggingStage(true);
            applyStagePointer(e);
          }}
          onPointerMove={e => {
            if (isDraggingStage) applyStagePointer(e);
          }}
          onPointerUp={() => setIsDraggingStage(false)}
          onPointerLeave={() => setIsDraggingStage(false)}
          onContextMenu={e => openContextMenu(e, { kind: 'stage' })}
        />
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
          <RotateCcw size={12} /> Reset
        </Button>
        <span className="vfx-skill-editor__playhead">
          {playheadMs}ms / {maxTimeMs}ms
        </span>
        <input
          type="range"
          aria-label="Playhead position"
          min={0}
          max={maxTimeMs}
          step={25}
          value={playheadMs}
          onChange={e => {
            setIsPlaying(false);
            setPlayheadMs(Number(e.target.value));
          }}
          className="ps-flex-1"
        />
      </div>
    </section>
  );
}
