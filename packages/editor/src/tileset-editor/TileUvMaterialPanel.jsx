/*
 * ---------------------------------------------------------------
 *    PixoSpritz – Editor – Tile UV Transform & Material Panel
 * ---------------------------------------------------------------
 * Interactive visual UV transform preview (rotation, flip, offset,
 * scale) and PBR material sliders (roughness, metallic) for a
 * single selected tileset texture.
 */

import { useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import { Button } from '@pixospritz/ui';

const DEFAULT_UV = {
  offset: [0, 0],
  scale: [1, 1],
  rotation: 0,
  flipU: false,
  flipV: false,
};

const DEFAULT_MATERIAL = {
  roughness: 0.85,
  metallic: 0.0,
};

/**
 * Renders the UvSlider component.
 * @param {{ label: string, value: number, min: number, max: number, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
function UvSlider({ label, value, min, max, step = 0.05, onChange }) {
  const num = Number.isFinite(Number(value)) ? Number(value) : min;
  return (
    <label className="ps-uv-slider">
      <div className="ps-uv-slider__head">
        <span>{label}</span>
        <span className="ps-uv-slider__val">{num.toFixed(2)}</span>
      </div>
      <input
        type="range"
        className="ps-uv-slider__input"
        min={min}
        max={max}
        step={step}
        value={num}
        onChange={e => onChange(Number(e.target.value))}
      />
    </label>
  );
}

UvSlider.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.number,
  min: PropTypes.number.isRequired,
  max: PropTypes.number.isRequired,
  step: PropTypes.number,
  onChange: PropTypes.func.isRequired,
};

/**
 * Renders the TileUvMaterialPanel component.
 * @param {{ image: Record<string, any>, tileSize: number, cellPos: Array<any>, cols: number, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function TileUvMaterialPanel({
  image,
  tileSize,
  cellPos,
  cols,
  rows,
  metadata,
  onChangeMetadata,
}) {
  const previewRef = useRef(null);
  const uv = { ...DEFAULT_UV, ...(metadata?.uv || {}) };
  const mat = { ...DEFAULT_MATERIAL, ...(metadata?.material || {}) };

  const updateUv = partial => {
    onChangeMetadata({
      ...(metadata || {}),
      uv: { ...uv, ...partial },
    });
  };

  const updateMat = partial => {
    onChangeMetadata({
      ...(metadata || {}),
      material: { ...mat, ...partial },
    });
  };

  const resetAll = () => {
    onChangeMetadata({
      ...(metadata || {}),
      uv: { ...DEFAULT_UV, offset: [0, 0], scale: [1, 1] },
      material: { ...DEFAULT_MATERIAL },
    });
  };

  // Render live transformed UV tile preview
  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    const size = 84;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    // Checkerboard background
    for (let y = 0; y < size; y += 8) {
      for (let x = 0; x < size; x += 8) {
        ctx.fillStyle = (x / 8 + y / 8) % 2 === 0 ? '#1b1f2a' : '#232a38';
        ctx.fillRect(x, y, 8, 8);
      }
    }

    if (image && Array.isArray(cellPos)) {
      const [c, r] = cellPos;
      if (c >= 0 && r >= 0 && c < cols && r < rows) {
        ctx.save();
        ctx.translate(size / 2, size / 2);
        const rad = ((Number(uv.rotation) || 0) * Math.PI) / 180;
        ctx.rotate(rad);
        const sx = (uv.flipU ? -1 : 1) * (Number(uv.scale?.[0]) || 1);
        const sy = (uv.flipV ? -1 : 1) * (Number(uv.scale?.[1]) || 1);
        ctx.scale(sx, sy);
        const ox = (Number(uv.offset?.[0]) || 0) * size;
        const oy = (Number(uv.offset?.[1]) || 0) * size;
        ctx.drawImage(
          image,
          c * tileSize,
          r * tileSize,
          tileSize,
          tileSize,
          -size / 2 + ox,
          -size / 2 + oy,
          size,
          size
        );
        ctx.restore();
      }
    }

    // Subtle specular sheen indicator driven by roughness/metallic
    const gloss = Math.max(0, 1 - (Number(mat.roughness) || 0.85));
    if (gloss > 0.12 || (Number(mat.metallic) || 0) > 0.1) {
      const grad = ctx.createLinearGradient(0, 0, size, size);
      const alpha = Math.min(0.45, gloss * 0.3 + (Number(mat.metallic) || 0) * 0.2);
      grad.addColorStop(0, `rgba(255,255,255,${alpha.toFixed(2)})`);
      grad.addColorStop(0.45, 'rgba(255,255,255,0)');
      grad.addColorStop(1, `rgba(120,210,255,${(alpha * 0.5).toFixed(2)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }

    // UV origin axis badge
    ctx.strokeStyle = 'rgba(78,205,196,0.7)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, size - 1, size - 1);
  }, [image, tileSize, cellPos, cols, rows, uv, mat]);

  return (
    <div className="ps-uv-panel">
      <div className="ps-uv-panel__head">
        <strong>UV Transform &amp; Material</strong>
        <Button size="small" variant="ghost" onClick={resetAll}>
          Reset
        </Button>
      </div>

      <div className="ps-uv-panel__preview-row">
        <canvas
          ref={previewRef}
          className="ps-uv-panel__canvas"
          aria-label="Live UV transform preview"
        />
        <div className="ps-uv-panel__quick">
          <span className="ps-uv-panel__micro-label">Rotation</span>
          <div className="ps-uv-panel__seg" role="group" aria-label="UV Rotation">
            {[0, 90, 180, 270].map(deg => (
              <button
                key={deg}
                type="button"
                className={`ps-uv-panel__seg-btn${(uv.rotation ?? 0) === deg ? ' is-active' : ''}`}
                onClick={() => updateUv({ rotation: deg })}
              >
                {deg}°
              </button>
            ))}
          </div>
          <div className="ps-uv-panel__flips">
            <label className="ps-uv-panel__check">
              <input
                type="checkbox"
                checked={Boolean(uv.flipU)}
                onChange={e => updateUv({ flipU: e.target.checked })}
              />
              Flip U
            </label>
            <label className="ps-uv-panel__check">
              <input
                type="checkbox"
                checked={Boolean(uv.flipV)}
                onChange={e => updateUv({ flipV: e.target.checked })}
              />
              Flip V
            </label>
          </div>
        </div>
      </div>

      <div className="ps-uv-panel__sliders">
        <UvSlider
          label="Offset U"
          value={uv.offset?.[0] ?? 0}
          min={-0.5}
          max={0.5}
          step={0.05}
          onChange={u => updateUv({ offset: [u, uv.offset?.[1] ?? 0] })}
        />
        <UvSlider
          label="Offset V"
          value={uv.offset?.[1] ?? 0}
          min={-0.5}
          max={0.5}
          step={0.05}
          onChange={v => updateUv({ offset: [uv.offset?.[0] ?? 0, v] })}
        />
        <UvSlider
          label="Scale U"
          value={uv.scale?.[0] ?? 1}
          min={0.25}
          max={2}
          step={0.05}
          onChange={u => updateUv({ scale: [u, uv.scale?.[1] ?? 1] })}
        />
        <UvSlider
          label="Scale V"
          value={uv.scale?.[1] ?? 1}
          min={0.25}
          max={2}
          step={0.05}
          onChange={v => updateUv({ scale: [uv.scale?.[0] ?? 1, v] })}
        />
        <UvSlider
          label="Roughness"
          value={mat.roughness ?? 0.85}
          min={0}
          max={1}
          step={0.05}
          onChange={roughness => updateMat({ roughness })}
        />
        <UvSlider
          label="Metallic"
          value={mat.metallic ?? 0}
          min={0}
          max={1}
          step={0.05}
          onChange={metallic => updateMat({ metallic })}
        />
      </div>
    </div>
  );
}

TileUvMaterialPanel.propTypes = {
  image: PropTypes.object,
  tileSize: PropTypes.number.isRequired,
  cellPos: PropTypes.array,
  cols: PropTypes.number.isRequired,
  rows: PropTypes.number.isRequired,
  metadata: PropTypes.object,
  onChangeMetadata: PropTypes.func.isRequired,
};

export default TileUvMaterialPanel;
