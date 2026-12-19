import { useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { Button } from '@pixospritz/ui';
import { buildTileTriangles, paintTileTriangles } from '../tileset-editor/tileGeometry.js';
import { CAMERA_PRESETS, pointInTriangle2D } from './geometryPresets.js';

/**
 * @param {{ shape: Record<string, any>, highlightedTriangle?: number, onSelectTriangle?: Function, tilesetData?: Record<string, any>, atlasImage?: Record<string, any> }} props - Component props.
 * @returns {JSX.Element}
 */
export function GeometryPreview({
  shape,
  highlightedTriangle = null,
  onSelectTriangle = null,
  tilesetData = null,
  atlasImage = null,
}) {
  const canvasRef = useRef(null);
  const [angleY, setAngleY] = useState(0.72);
  const [angleX, setAngleX] = useState(0.55);
  const [zoom, setZoom] = useState(1);
  const textureNames = useMemo(() => Object.keys(tilesetData?.textures || {}), [tilesetData]);
  const [previewTexture, setPreviewTexture] = useState(() => textureNames[0] || '');
  const [showTextured, setShowTextured] = useState(true);
  const [showWalkPoly, setShowWalkPoly] = useState(true);
  const dragRef = useRef(null);
  const projectedTrisRef = useRef([]);

  useEffect(() => {
    if (textureNames.length > 0 && !textureNames.includes(previewTexture)) {
      setPreviewTexture(textureNames[0]);
    }
  }, [textureNames, previewTexture]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const { width, height } = canvas;
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= width; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y <= height; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    const scale = 115 * zoom;
    const cx = width / 2;
    const cy = height * 0.58;
    const cosY = Math.cos(angleY);
    const sinY = Math.sin(angleY);
    const sinX = Math.sin(angleX);
    const cosX = Math.cos(angleX);

    const project = ([x, y, z]) => {
      const px = x - 0.5;
      const py = y - 0.5;
      const pz = z - 0.35;
      const rx = px * cosY - py * sinY;
      const ry = px * sinY + py * cosY;
      const rz = pz * cosX - ry * sinX;
      const depth = pz * sinX + ry * cosX;
      return [cx + rx * scale, cy - rz * scale, depth];
    };

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ].forEach((pt, idx) => {
      const [sx, sy] = project(pt);
      if (idx === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    ctx.stroke();

    const projectedTris = (shape?.vertices || [])
      .map((tri, index) => {
        if (!Array.isArray(tri) || tri.length < 3) return null;
        const projected = tri.slice(0, 3).map(project);
        const depth = (projected[0][2] + projected[1][2] + projected[2][2]) / 3;
        return { projected, depth, index };
      })
      .filter(Boolean)
      .sort((a, b) => a.depth - b.depth);
    projectedTrisRef.current = projectedTris;

    const canRenderTextured =
      showTextured && atlasImage && tilesetData && previewTexture && shape?.vertices?.length > 0;

    if (canRenderTextured) {
      const tempGeo = { __preview: shape };
      const texturedTris = buildTileTriangles(
        ['__preview', previewTexture, 0],
        tempGeo,
        tilesetData,
        {
          imageSize: [atlasImage.naturalWidth, atlasImage.naturalHeight],
        }
      );
      paintTileTriangles(ctx, texturedTris, {
        image: atlasImage,
        project: p => {
          const [sx, sy, d] = project(p);
          return [(sx - cx) / scale, -(sy - cy) / scale, d];
        },
        cx,
        cy,
        scale,
      });
      if (highlightedTriangle !== null && shape?.vertices?.[highlightedTriangle]) {
        const tri = shape.vertices[highlightedTriangle];
        if (Array.isArray(tri) && tri.length >= 3) {
          const pts = tri.slice(0, 3).map(project);
          ctx.beginPath();
          pts.forEach(([sx, sy], vi) => {
            if (vi === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          });
          ctx.closePath();
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
      }
    } else {
      for (const { projected, index } of projectedTris) {
        const isHighlighted = highlightedTriangle === index;
        ctx.beginPath();
        projected.forEach(([sx, sy], vi) => {
          if (vi === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.closePath();
        ctx.fillStyle = isHighlighted
          ? 'rgba(78, 205, 196, 0.55)'
          : `hsla(${(index * 47 + 190) % 360}, 65%, 56%, 0.34)`;
        ctx.strokeStyle = isHighlighted ? '#fde047' : '#60a5fa';
        ctx.lineWidth = isHighlighted ? 2.5 : 1.4;
        ctx.fill();
        ctx.stroke();
      }
    }

    // Optional walkPoly overlay (emerald dashed triangles)
    if (showWalkPoly && Array.isArray(shape?.walkPoly) && shape.walkPoly.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#22c55e';
      ctx.fillStyle = 'rgba(34, 197, 94, 0.22)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      for (const tri of shape.walkPoly) {
        if (!Array.isArray(tri) || tri.length < 3) continue;
        const pts = tri.slice(0, 3).map(project);
        ctx.beginPath();
        pts.forEach(([sx, sy], vi) => {
          if (vi === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    const [ox, oy] = project([0, 0, 0]);
    const axes = [
      { pt: [0.35, 0, 0], color: '#f87171', label: 'X' },
      { pt: [0, 0.35, 0], color: '#4ade80', label: 'Y' },
      { pt: [0, 0, 0.35], color: '#60a5fa', label: 'Z' },
    ];
    for (const ax of axes) {
      const [ex, ey] = project(ax.pt);
      ctx.strokeStyle = ax.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.fillStyle = ax.color;
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.fillText(ax.label, ex + 3, ey);
    }

    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '10px system-ui, sans-serif';
    ctx.fillText(
      canRenderTextured
        ? `Textured (${previewTexture}) · Click face to select · Drag to orbit`
        : 'Click face to select · Drag to orbit · Scroll to zoom',
      10,
      height - 10
    );
  }, [
    shape,
    angleX,
    angleY,
    zoom,
    highlightedTriangle,
    atlasImage,
    tilesetData,
    previewTexture,
    showTextured,
    showWalkPoly,
  ]);

  return (
    <div className="geo-editor__preview-card">
      <canvas
        ref={canvasRef}
        width={460}
        height={300}
        className="geo-editor__canvas"
        aria-label="Projected geometry preview"
        onPointerDown={e => {
          dragRef.current = {
            x: e.clientX,
            y: e.clientY,
            startX: e.clientX,
            startY: e.clientY,
          };
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={e => {
          if (!dragRef.current) return;
          const dx = e.clientX - dragRef.current.x;
          const dy = e.clientY - dragRef.current.y;
          dragRef.current = {
            ...dragRef.current,
            x: e.clientX,
            y: e.clientY,
          };
          setAngleY(a => a - dx * 0.01);
          setAngleX(a => Math.max(-1.4, Math.min(1.4, a + dy * 0.01)));
        }}
        onPointerUp={e => {
          const drag = dragRef.current;
          dragRef.current = null;
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          if (
            drag &&
            onSelectTriangle &&
            Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 4
          ) {
            const canvas = canvasRef.current;
            if (canvas) {
              const rect = canvas.getBoundingClientRect();
              const px = ((e.clientX - rect.left) * canvas.width) / rect.width;
              const py = ((e.clientY - rect.top) * canvas.height) / rect.height;
              const tris = projectedTrisRef.current;
              for (let i = tris.length - 1; i >= 0; i--) {
                const { projected, index } = tris[i];
                if (pointInTriangle2D(px, py, projected[0], projected[1], projected[2])) {
                  onSelectTriangle(index);
                  break;
                }
              }
            }
          }
        }}
        onWheel={e => {
          e.preventDefault();
          setZoom(z => Math.max(0.5, Math.min(2.4, z * (e.deltaY > 0 ? 0.9 : 1.1))));
        }}
      />
      <div className="geo-editor__cam-bar">
        <span className="geo-editor__bar-label">Camera</span>
        {CAMERA_PRESETS.map(cam => (
          <Button
            key={cam.id}
            size="xs"
            appearance="ghost"
            onClick={() => {
              setAngleY(cam.angleY);
              setAngleX(cam.angleX);
              setZoom(cam.zoom);
            }}
          >
            {cam.label}
          </Button>
        ))}
        <Button
          size="xs"
          appearance="subtle"
          onClick={() => {
            setAngleY(0.72);
            setAngleX(0.55);
            setZoom(1);
          }}
        >
          Reset view
        </Button>
        {Array.isArray(shape?.walkPoly) && shape.walkPoly.length > 0 && (
          <Button
            size="xs"
            appearance={showWalkPoly ? 'primary' : 'ghost'}
            onClick={() => setShowWalkPoly(v => !v)}
            title="Toggle walkable height polygon (walkPoly) overlay"
          >
            WalkPoly ({shape.walkPoly.length})
          </Button>
        )}
        {atlasImage && textureNames.length > 0 && (
          <>
            <select
              aria-label="Preview atlas texture"
              className="ps-input geo-editor__texture-select"
              value={previewTexture}
              onChange={e => {
                setPreviewTexture(e.target.value);
                setShowTextured(true);
              }}
            >
              {textureNames.map(t => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <Button
              size="xs"
              appearance={showTextured ? 'primary' : 'ghost'}
              onClick={() => setShowTextured(v => !v)}
            >
              {showTextured ? 'Textured' : 'Wireframe'}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Live 2D wireframe preview of the shape's 0..1 surface UV layout.
 * @param {{ surfaces?: Array<any>, highlightedTriangle?: number }} props - Component props.
 * @returns {JSX.Element}
 */
export function UvMapPreview({ surfaces = [], highlightedTriangle = null }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const size = canvas.width;
    const pad = 12;
    const span = size - pad * 2;
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, size, size);

    // 4x4 UV grid inside 0..1 unit square
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const pos = Math.round(pad + (span * i) / 4) + 0.5;
      ctx.beginPath();
      ctx.moveTo(pos, pad);
      ctx.lineTo(pos, pad + span);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(pad, pos);
      ctx.lineTo(pad + span, pos);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.strokeRect(pad + 0.5, pad + 0.5, span, span);

    surfaces.forEach((tri, idx) => {
      if (!Array.isArray(tri) || tri.length < 3) return;
      const isHi = highlightedTriangle === idx;
      ctx.beginPath();
      tri.slice(0, 3).forEach(([u, v], vi) => {
        const sx = pad + (Number(u) || 0) * span;
        const sy = pad + (Number(v) || 0) * span;
        if (vi === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.closePath();
      ctx.fillStyle = isHi ? 'rgba(253, 224, 71, 0.28)' : 'rgba(96, 165, 250, 0.16)';
      ctx.strokeStyle = isHi ? '#fde047' : '#60a5fa';
      ctx.lineWidth = isHi ? 2 : 1;
      ctx.fill();
      ctx.stroke();
    });
  }, [surfaces, highlightedTriangle]);

  return (
    <canvas
      ref={canvasRef}
      width={128}
      height={128}
      className="geo-editor__uv-canvas"
      aria-label="Surface UV wireframe preview"
    />
  );
}

GeometryPreview.propTypes = {
  shape: PropTypes.object,
  highlightedTriangle: PropTypes.number,
  onSelectTriangle: PropTypes.func,
  tilesetData: PropTypes.object,
  atlasImage: PropTypes.object,
};

UvMapPreview.propTypes = {
  surfaces: PropTypes.array,
  highlightedTriangle: PropTypes.number,
};
