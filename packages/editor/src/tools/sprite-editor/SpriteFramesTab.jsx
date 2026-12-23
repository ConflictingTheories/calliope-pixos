import { Button, InputNumber } from '@pixospritz/ui';
import { FrameThumb } from './FrameThumb.jsx';

export function SpriteFramesTab({
  frameList,
  selectedFrame,
  setSelectedFrame,
  setIsPlaying,
  openContextMenu,
  image,
  tile,
  sheet,
  currentFrameIndex,
  currentFrame,
  addFrame,
  updateFrameCoordinate,
  duplicateFrame,
  sliceCurrentRow,
  autoFill8Directions,
  removeFrame,
  framesOutOfRange,
  directionFrameCount,
}) {
  return (
    <section aria-label="Frames">
      <div className="sprite-editor__strip">
        {frameList.map((frame, index) => {
          const selected = selectedFrame === index;
          return (
            <button
              key={index}
              type="button"
              className={`sprite-editor__thumb${selected ? ' is-selected' : ''}`}
              onClick={() => {
                setSelectedFrame(index);
                setIsPlaying(false);
              }}
              onContextMenu={e => openContextMenu(e, { kind: 'frame', index, frame })}
              title={`Frame ${index + 1} — [${frame?.[0] ?? '?'}, ${frame?.[1] ?? '?'}]`}
            >
              <span className="sprite-editor__thumb-num">{index + 1}</span>
              <FrameThumb image={image} frame={frame} tile={tile} />
            </button>
          );
        })}
        <button
          type="button"
          className="sprite-editor__thumb sprite-editor__thumb--add"
          onClick={addFrame}
          title="Add frame"
          aria-label="Add frame"
        >
          +
        </button>
      </div>

      {frameList[currentFrameIndex] ? (
        <div className="sprite-editor__frame-fields">
          <label>
            <span>Column X (px)</span>
            <InputNumber
              min={0}
              max={sheet[0] - tile[0]}
              value={currentFrame[0]}
              onChange={value => updateFrameCoordinate(selectedFrame, 0, value)}
              aria-label="Frame X in pixels"
            />
          </label>
          <label>
            <span>Row Y (px)</span>
            <InputNumber
              min={0}
              max={sheet[1] - tile[1]}
              value={currentFrame[1]}
              onChange={value => updateFrameCoordinate(selectedFrame, 1, value)}
              aria-label="Frame Y in pixels"
            />
          </label>
          <label>
            <span>Cell col</span>
            <InputNumber
              value={Math.floor((currentFrame[0] || 0) / tile[0])}
              onChange={value => updateFrameCoordinate(selectedFrame, 0, value * tile[0])}
            />
          </label>
          <label>
            <span>Cell row</span>
            <InputNumber
              value={Math.floor((currentFrame[1] || 0) / tile[1])}
              onChange={value => updateFrameCoordinate(selectedFrame, 1, value * tile[1])}
            />
          </label>
          <div className="sprite-editor__frame-actions">
            <Button size="sm" onClick={duplicateFrame}>
              Duplicate
            </Button>
            <Button size="sm" onClick={sliceCurrentRow} title="Slice all columns on this row">
              Slice Row
            </Button>
            <Button
              size="sm"
              onClick={autoFill8Directions}
              title="Auto-populate S..SE from sheet rows"
            >
              Auto-Fill 8 Dirs
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={removeFrame}
              disabled={frameList.length <= 1}
            >
              Remove
            </Button>
          </div>
        </div>
      ) : (
        <div className="sprite-editor__row">
          <p className="sprite-editor__empty">
            This direction has no frames yet — press <strong>+</strong> or auto-slice.
          </p>
          <Button size="sm" onClick={sliceCurrentRow}>
            Slice Row
          </Button>
          <Button size="sm" onClick={autoFill8Directions}>
            Auto-Fill 8 Dirs
          </Button>
        </div>
      )}
      {framesOutOfRange > 0 && (
        <p className="sprite-editor__warn">
          {framesOutOfRange} frame{directionFrameCount === 1 ? '' : 's'} fall outside the sheet
          bounds.
        </p>
      )}
    </section>
  );
}
