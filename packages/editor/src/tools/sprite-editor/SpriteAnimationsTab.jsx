import PropTypes from 'prop-types';
import { Button, Input, InputNumber, SelectPicker } from '@pixospritz/ui';
import { getAnimFrames } from './spritePreviewUtils.js';

export function SpriteAnimationsTab({
  spriteData,
  selectedAnimation,
  setSelectedAnimation,
  selectedDirection,
  frameList,
  addAnimation,
  removeAnimation,
  updateAnimation,
  updateAnimationFrames,
  setSelectedFrame,
  setIsPlaying,
}) {
  return (
    <section aria-label="Animations">
      <div className="sprite-editor__row">
        <SelectPicker
          data={[
            { label: 'Directional frames (default)', value: '' },
            ...Object.keys(spriteData.animations || {}).map(name => ({
              label: name,
              value: name,
            })),
          ]}
          value={selectedAnimation}
          cleanable={false}
          onChange={value => {
            setSelectedAnimation(value ?? '');
            setSelectedFrame(0);
            setIsPlaying(false);
          }}
          block
        />
        <Button size="sm" onClick={addAnimation}>
          New animation
        </Button>
      </div>
      {selectedAnimation && spriteData.animations?.[selectedAnimation] ? (
        <div className="sprite-editor__anim-fields">
          <label>
            <span>Frame order</span>
            <Input
              value={getAnimFrames(
                spriteData.animations[selectedAnimation],
                selectedDirection
              ).join(', ')}
              onChange={e => {
                const frames = e.target.value
                  .split(',')
                  .map(item => Number(item.trim()))
                  .filter(Number.isInteger);
                updateAnimationFrames(selectedAnimation, frames);
                setSelectedFrame(0);
              }}
              placeholder="0, 1, 2"
            />
          </label>
          <label>
            <span>Speed (fps)</span>
            <InputNumber
              min={0}
              step={1}
              value={spriteData.animations[selectedAnimation].speed || 5}
              onChange={speed => updateAnimation(selectedAnimation, { speed })}
            />
          </label>
          <label className="sprite-editor__inline-check">
            <input
              type="checkbox"
              checked={spriteData.animations[selectedAnimation].loop !== false}
              onChange={event => updateAnimation(selectedAnimation, { loop: event.target.checked })}
            />
            Loop
          </label>
          <div className="sprite-editor__frame-actions">
            {frameList.map((_, fIdx) => (
              <Button
                key={fIdx}
                size="sm"
                appearance="ghost"
                onClick={() => {
                  const cur = getAnimFrames(
                    spriteData.animations[selectedAnimation],
                    selectedDirection
                  );
                  updateAnimationFrames(selectedAnimation, [...cur, fIdx]);
                }}
              >
                + #{fIdx + 1}
              </Button>
            ))}
            <Button size="sm" appearance="primary" color="red" onClick={removeAnimation}>
              Remove animation
            </Button>
          </div>
          {getAnimFrames(spriteData.animations[selectedAnimation], selectedDirection).length >
            0 && (
            <div className="ps-sprite-editor__chip-list" aria-label="Animation sequence reorder">
              {getAnimFrames(spriteData.animations[selectedAnimation], selectedDirection).map(
                (fIdx, seqIdx, arr) => (
                  <span key={`${seqIdx}-${fIdx}`} className="ps-sprite-editor__chip">
                    <span>#{fIdx + 1}</span>
                    <button
                      type="button"
                      aria-label={`Move step ${seqIdx + 1} left`}
                      disabled={seqIdx === 0}
                      onClick={() => {
                        const next = [...arr];
                        [next[seqIdx - 1], next[seqIdx]] = [next[seqIdx], next[seqIdx - 1]];
                        updateAnimationFrames(selectedAnimation, next);
                      }}
                      className="ps-sprite-editor__chip-btn"
                    >
                      ◀
                    </button>
                    <button
                      type="button"
                      aria-label={`Move step ${seqIdx + 1} right`}
                      disabled={seqIdx === arr.length - 1}
                      onClick={() => {
                        const next = [...arr];
                        [next[seqIdx], next[seqIdx + 1]] = [next[seqIdx + 1], next[seqIdx]];
                        updateAnimationFrames(selectedAnimation, next);
                      }}
                      className="ps-sprite-editor__chip-btn"
                    >
                      ▶
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove step ${seqIdx + 1}`}
                      onClick={() => {
                        const next = arr.filter((_, i) => i !== seqIdx);
                        updateAnimationFrames(selectedAnimation, next);
                      }}
                      className="ps-sprite-editor__chip-btn"
                    >
                      ×
                    </button>
                  </span>
                )
              )}
            </div>
          )}
        </div>
      ) : (
        <p className="sprite-editor__empty">
          Pick an animation or create one from the current direction&apos;s frames.
        </p>
      )}
    </section>
  );
}

SpriteAnimationsTab.propTypes = {
  spriteData: PropTypes.object.isRequired,
  selectedAnimation: PropTypes.string,
  setSelectedAnimation: PropTypes.func.isRequired,
  selectedDirection: PropTypes.string.isRequired,
  frameList: PropTypes.array.isRequired,
  addAnimation: PropTypes.func.isRequired,
  removeAnimation: PropTypes.func.isRequired,
  updateAnimation: PropTypes.func.isRequired,
  updateAnimationFrames: PropTypes.func.isRequired,
  setSelectedFrame: PropTypes.func.isRequired,
  setIsPlaying: PropTypes.func.isRequired,
};
