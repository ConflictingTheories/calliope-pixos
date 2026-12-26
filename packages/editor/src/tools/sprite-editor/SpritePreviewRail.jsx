import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { Button, ShellInspectorPortal, Slider } from '@pixospritz/ui';
import { DIRECTION_LABEL, getAnimFrames } from './spritePreviewUtils.js';
import { FrameThumb } from './FrameThumb.jsx';

/**
 * Sticky right-hand live preview rail for SpriteEditor (preview canvas,
 * 4-direction turntable, transport controls, onion skinning, FPS slider,
 * and frame scrub dots). Docks into the Shell Right Inspector via
 * ShellInspectorPortal when mounted inside EditorShell, and renders inline
 * as a standalone fallback otherwise.
 */
export default function SpritePreviewRail({
  previewCanvasRef,
  imageRef,
  spriteData,
  spriteImage,
  selectedDirection,
  setSelectedDirection,
  selectedAnimation,
  selectedFrame,
  setSelectedFrame,
  animOrder,
  currentFrame,
  tile,
  isPlaying,
  setIsPlaying,
  togglePlay,
  loop,
  setLoop,
  onionSkin,
  setOnionSkin,
  animationSpeed,
  setAnimationSpeed,
  updateAnimation,
}) {
  return (
    <ShellInspectorPortal title="Sprite Preview">
      <aside className="sprite-editor__preview" aria-label="Preview">
        <div className="sprite-editor__preview-stage">
          <canvas
            ref={previewCanvasRef}
            width={192}
            height={192}
            data-logical-size="192"
            className="sprite-editor__preview-canvas"
            aria-label="Frame preview"
          />
        </div>
        {/* 4-Direction Turntable (N / S / E / W) — aspect-preserving FrameThumb */}
        <div
          className="sprite-editor__turntable ps-sprite-editor__dir-grid"
          aria-label="4-direction turntable"
        >
          {['N', 'E', 'S', 'W'].map(dirKey => {
            const dirFrames = spriteData?.directions?.[dirKey] || spriteData?.frames?.[dirKey];
            const anim = selectedAnimation ? spriteData?.animations?.[selectedAnimation] : null;
            const dirOrder = getAnimFrames(anim, dirKey);
            const activeSeqIdx =
              dirOrder.length > 0 ? dirOrder[selectedFrame % dirOrder.length] : selectedFrame;
            const mapped =
              Array.isArray(dirFrames) && dirFrames.length > 0
                ? dirFrames[activeSeqIdx % dirFrames.length]
                : null;
            const isCurrent = selectedDirection === dirKey;
            return (
              <button
                key={dirKey}
                type="button"
                onClick={() => setSelectedDirection(dirKey)}
                className={`ps-sprite-editor__dir-btn${isCurrent ? ' is-current' : ''}`}
                title={`Inspect ${DIRECTION_LABEL[dirKey] || dirKey} direction`}
              >
                <div className="ps-sprite-editor__dir-name">{dirKey}</div>
                {spriteImage && mapped && imageRef.current ? (
                  <FrameThumb image={imageRef.current} frame={mapped} tile={tile} size={28} />
                ) : (
                  <div className="ps-sprite-editor__dir-meta">
                    {mapped ? `[${mapped[0]},${mapped[1]}]` : '—'}
                  </div>
                )}
              </button>
            );
          })}
        </div>
        <div className="sprite-editor__preview-meta">
          <span>
            <strong>{DIRECTION_LABEL[selectedDirection]}</strong> frame{' '}
            {selectedAnimation ? `${selectedAnimation} · ` : ''}
            {(selectedFrame % Math.max(1, animOrder.length)) + 1}/{animOrder.length || 1}
          </span>
          <span>
            [{currentFrame[0]}, {currentFrame[1]}] · {tile[0]}×{tile[1]}
          </span>
        </div>
        <div className="sprite-editor__transport">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setIsPlaying(false);
              setSelectedFrame(
                f => (f - 1 + Math.max(1, animOrder.length)) % Math.max(1, animOrder.length)
              );
            }}
            aria-label="Previous frame"
          >
            <ChevronLeft size={13} aria-hidden="true" />
          </Button>
          <Button size="sm" variant={isPlaying ? 'primary' : 'secondary'} onClick={togglePlay}>
            {isPlaying ? (
              <>
                <Pause size={12} aria-hidden="true" /> Pause
              </>
            ) : (
              <>
                <Play size={12} aria-hidden="true" /> Play
              </>
            )}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setIsPlaying(false);
              setSelectedFrame(f => (f + 1) % Math.max(1, animOrder.length));
            }}
            aria-label="Next frame"
          >
            <ChevronRight size={13} aria-hidden="true" />
          </Button>
        </div>
        <div className="sprite-editor__transport">
          <label className="sprite-editor__inline-check">
            <input
              type="checkbox"
              checked={
                selectedAnimation && spriteData?.animations?.[selectedAnimation]?.loop !== undefined
                  ? spriteData.animations[selectedAnimation].loop !== false
                  : loop
              }
              onChange={e => {
                const nextLoop = e.target.checked;
                setLoop(nextLoop);
                if (selectedAnimation) {
                  updateAnimation(selectedAnimation, { loop: nextLoop });
                }
              }}
            />
            Loop
          </label>
          <label className="sprite-editor__inline-check">
            <input
              type="checkbox"
              checked={onionSkin}
              onChange={e => setOnionSkin(e.target.checked)}
            />
            Onion skin
          </label>
        </div>
        <div className="sprite-editor__speed">
          <Slider
            label="Playback Speed"
            min={1}
            max={30}
            step={1}
            defaultValue={8}
            value={Math.max(1, Math.min(30, Math.round(1000 / Math.max(1, animationSpeed))))}
            formatValue={fps => `${fps} fps (${Math.round(1000 / fps)}ms)`}
            ariaLabel="Animation speed in frames per second"
            onChange={nextFps => {
              const fps = Math.max(1, Math.min(30, Math.round(nextFps)));
              const ms = Math.max(33, Math.round(1000 / fps));
              setAnimationSpeed(ms);
              if (selectedAnimation) {
                updateAnimation(selectedAnimation, { speed: fps });
              }
            }}
          />
        </div>
        <div className="sprite-editor__scrub">
          {animOrder.map((frameIdx, index) => (
            <button
              key={index}
              type="button"
              className={`sprite-editor__scrub-dot${index === selectedFrame ? ' is-active' : ''}`}
              onClick={() => {
                setIsPlaying(false);
                setSelectedFrame(index);
              }}
              title={`Go to frame ${index + 1} (sheet frame ${frameIdx + 1})`}
              aria-label={`Frame ${index + 1}`}
            />
          ))}
        </div>
      </aside>
    </ShellInspectorPortal>
  );
}
