/*
 * ---------------------------------------------------------------
 *       PixoSpritz – Editor – Tileset Animation Inspector
 * ---------------------------------------------------------------
 */
import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { CellSwatch } from './TilesetPreviews.jsx';

/**
 * Plays an animated sequence of tileset frames at the configured FPS.
 * @param {{ frames?: Array<any>, fps?: number, textures?: Record<string, any>, image: Record<string, any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function AnimatedCellPreview({
  frames = [],
  fps = 4,
  textures = {},
  image,
  tileSize,
  cols,
  rows,
}) {
  const [frameIdx, setFrameIdx] = useState(0);
  useEffect(() => {
    if (frames.length <= 1) {
      setFrameIdx(0);
      return undefined;
    }
    const ms = Math.max(40, Math.round(1000 / Math.max(1, Number(fps) || 4)));
    const timer = setInterval(() => {
      setFrameIdx(i => (i + 1) % frames.length);
    }, ms);
    return () => clearInterval(timer);
  }, [frames.length, fps]);
  const activeName = frames[frameIdx % Math.max(1, frames.length)] || frames[0];
  const pos = activeName ? textures[activeName] : null;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <CellSwatch image={image} tileSize={tileSize} pos={pos} cols={cols} rows={rows} large />
      <div style={{ fontSize: 10, color: 'var(--color-text-secondary)' }}>
        <div style={{ fontWeight: 600, color: 'var(--color-text-primary)' }}>
          Live Preview ({frames.length}f @ {fps} fps)
        </div>
        <div>
          Frame {frames.length ? (frameIdx % frames.length) + 1 : 0}: {activeName || '—'}
        </div>
      </div>
    </div>
  );
}

AnimatedCellPreview.propTypes = {
  frames: PropTypes.arrayOf(PropTypes.string),
  fps: PropTypes.number,
  textures: PropTypes.object,
  image: PropTypes.object,
  tileSize: PropTypes.number,
  cols: PropTypes.number,
  rows: PropTypes.number,
};

/**
 * Visual frame-strip and UV-scroll inspector for an animated tileset texture.
 * @param {{ selectedTexture: string, animation: Record<string, any>, textures: Record<string, any>, textureNames: Array<any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function TilesetAnimationPanel({
  selectedTexture,
  animation,
  textures,
  textureNames,
  image,
  tileSize,
  cols,
  rows,
  onToggleAnimation,
  onChangeAnimation,
}) {
  const frames = Array.isArray(animation?.frames) ? animation.frames : [];
  const updateFrames = nextFrames => onChangeAnimation({ ...animation, frames: nextFrames });

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        marginTop: 8,
        fontSize: 11,
      }}
    >
      <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <input
          type="checkbox"
          checked={Boolean(animation)}
          onChange={e => onToggleAnimation(e.target.checked, selectedTexture)}
        />
        <span>Animated Tile Texture</span>
      </label>
      {animation && (
        <>
          <AnimatedCellPreview
            frames={frames}
            fps={animation.fps ?? 4}
            textures={textures}
            image={image}
            tileSize={tileSize}
            cols={cols}
            rows={rows}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span>Frames ({frames.length})</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {frames.map((frameName, fi) => (
                <div
                  key={`${frameName}-${fi}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '2px 5px',
                    borderRadius: 4,
                    border: '1px solid var(--color-border-subtle)',
                    background: 'var(--color-bg-elevated)',
                  }}
                >
                  <CellSwatch
                    image={image}
                    tileSize={tileSize}
                    pos={textures[frameName]}
                    cols={cols}
                    rows={rows}
                  />
                  <span>{frameName}</span>
                  <button
                    type="button"
                    aria-label={`Move frame ${fi + 1} left`}
                    disabled={fi === 0}
                    onClick={() => {
                      const next = [...frames];
                      [next[fi - 1], next[fi]] = [next[fi], next[fi - 1]];
                      updateFrames(next);
                    }}
                    style={{
                      background: 'none',
                      border: 0,
                      cursor: 'pointer',
                      color: 'inherit',
                      padding: '0 2px',
                    }}
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove frame ${fi + 1}`}
                    onClick={() => updateFrames(frames.filter((_, i) => i !== fi))}
                    style={{
                      background: 'none',
                      border: 0,
                      cursor: 'pointer',
                      color: 'var(--color-error-text)',
                      padding: '0 2px',
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <select
              aria-label="Add animation frame texture"
              className="ps-input"
              value=""
              onChange={e => {
                if (e.target.value) updateFrames([...frames, e.target.value]);
              }}
            >
              <option value="">+ Add frame from atlas…</option>
              {textureNames.map(t => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4 }}>
            <label>
              <span>FPS</span>
              <input
                type="number"
                className="ps-input"
                min={1}
                max={60}
                value={animation.fps ?? 4}
                onChange={e =>
                  onChangeAnimation({ ...animation, fps: Number(e.target.value) || 4 })
                }
              />
            </label>
            <label>
              <span>Scroll U</span>
              <input
                type="number"
                className="ps-input"
                step={0.05}
                value={animation.scroll?.[0] ?? 0}
                onChange={e => {
                  const prevScroll = animation.scroll || [0, 0];
                  onChangeAnimation({
                    ...animation,
                    scroll: [Number(e.target.value) || 0, prevScroll[1] ?? 0],
                  });
                }}
              />
            </label>
            <label>
              <span>Scroll V</span>
              <input
                type="number"
                className="ps-input"
                step={0.05}
                value={animation.scroll?.[1] ?? 0}
                onChange={e => {
                  const prevScroll = animation.scroll || [0, 0];
                  onChangeAnimation({
                    ...animation,
                    scroll: [prevScroll[0] ?? 0, Number(e.target.value) || 0],
                  });
                }}
              />
            </label>
          </div>
        </>
      )}
    </div>
  );
}

TilesetAnimationPanel.propTypes = {
  selectedTexture: PropTypes.string,
  animation: PropTypes.object,
  textures: PropTypes.object,
  textureNames: PropTypes.arrayOf(PropTypes.string),
  image: PropTypes.object,
  tileSize: PropTypes.number,
  cols: PropTypes.number,
  rows: PropTypes.number,
  onToggleAnimation: PropTypes.func.isRequired,
  onChangeAnimation: PropTypes.func.isRequired,
};
