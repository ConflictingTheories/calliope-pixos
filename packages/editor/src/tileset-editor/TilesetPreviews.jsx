import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { Button } from '@pixospritz/ui';
import {
  buildTileTriangles,
  makeIsoCamera,
  paintTileTriangles,
  trianglesBounds,
} from './tileGeometry.js';

const CHECKER_DARK = '#1b1f2a';
const CHECKER_LIGHT = '#232a38';

/**
 * Draw the transparency checkerboard in device pixels.
 * @param {CanvasRenderingContext2D} ctx - Ctx.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @param {number} [cell] - Cell.
 */
export function paintChecker(ctx, width, height, cell = 8) {
  for (let y = 0; y < height; y += cell) {
    for (let x = 0; x < width; x += cell) {
      ctx.fillStyle = (x / cell + y / cell) % 2 === 0 ? CHECKER_DARK : CHECKER_LIGHT;
      ctx.fillRect(x, y, cell, cell);
    }
  }
}

/**
 * A small atlas-cell swatch; renders nothing (checker) when the sheet is absent.
 * @param {{ image: Record<string, any>, tileSize: number, pos: Array<any>, cols: number, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function CellSwatch({ image, tileSize, pos, cols, rows, large = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const size = large ? 96 : 28;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    paintChecker(ctx, size, size, large ? 12 : 6);
    if (!image || !Array.isArray(pos)) return;
    const [c, r] = pos;
    if (c < 0 || r < 0 || c >= cols || r >= rows) return;
    ctx.drawImage(image, c * tileSize, r * tileSize, tileSize, tileSize, 0, 0, size, size);
  }, [image, tileSize, pos, cols, rows, large]);
  return <canvas ref={ref} className={large ? 'is-large' : ''} aria-hidden="true" />;
}

/**
 * Faithful 3D tile preview.
 * @param {{ image: Record<string, any>, tileset: Record<string, any>, geometry: Record<string, any>, tileDef: Array<any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function Tile3DPreview({ image, tileset, geometry, tileDef, layer, size = 168 }) {
  const ref = useRef(null);
  const [camera, setCamera] = useState({ angleY: 0.72, angleX: 0.62, distance: 6 });
  const dragRef = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = 2;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    paintChecker(ctx, size, size, 11);

    const fullDef = Array.isArray(tileDef) ? tileDef : [];
    let tiles = fullDef;
    if (Number.isInteger(layer) && layer >= 0) {
      const start = layer * 3;
      if (start + 2 < fullDef.length) tiles = fullDef.slice(start, start + 3);
    }
    const all = buildTileTriangles(tiles, geometry, tileset, {
      imageSize: image ? [image.naturalWidth, image.naturalHeight] : undefined,
    });
    if (all.length === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('no tile geometry', size / 2, size / 2);
      return;
    }

    const b = trianglesBounds(all);
    const center = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2];
    const { project } = makeIsoCamera({ ...camera, distance: camera.distance });
    const centered = p => project([p[0] - center[0], p[1] - center[1], p[2] - center[2]]);

    let pMinX = Infinity,
      pMinY = Infinity,
      pMaxX = -Infinity,
      pMaxY = -Infinity;
    for (const { tri } of all) {
      for (const v of tri) {
        const [sx, sy] = centered(v);
        if (sx < pMinX) pMinX = sx;
        if (sx > pMaxX) pMaxX = sx;
        if (sy < pMinY) pMinY = sy;
        if (sy > pMaxY) pMaxY = sy;
      }
    }
    const projW = Math.max(1e-3, pMaxX - pMinX);
    const projH = Math.max(1e-3, pMaxY - pMinY);
    const margin = 0.72;
    const scale = (size * margin) / Math.max(projW, projH);
    const midX = (pMinX + pMaxX) / 2;
    const midY = (pMinY + pMaxY) / 2;

    paintTileTriangles(ctx, all, {
      image,
      project: p => centered(p),
      cx: size / 2 - midX * scale,
      cy: size / 2 + midY * scale,
      scale,
    });

    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '9px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`Z-up | ${all.length} tri`, 6, size - 6);
  }, [image, tileset, geometry, tileDef, layer, camera, size]);

  return (
    <div className="ps-tileset-editor__3d">
      <canvas
        ref={ref}
        style={{ width: size, height: size }}
        aria-label="Selected tile geometry, textured from the atlas, Z-up 3D"
        onPointerDown={event => {
          dragRef.current = { x: event.clientX, y: event.clientY };
          event.currentTarget.setPointerCapture?.(event.pointerId);
        }}
        onPointerMove={event => {
          if (!dragRef.current) return;
          const dx = event.clientX - dragRef.current.x;
          const dy = event.clientY - dragRef.current.y;
          dragRef.current = { x: event.clientX, y: event.clientY };
          setCamera(c => ({
            ...c,
            angleY: c.angleY - dx * 0.01,
            angleX: Math.max(-Math.PI / 2 + 0.1, Math.min(Math.PI / 2 - 0.1, c.angleX + dy * 0.01)),
          }));
        }}
        onPointerUp={event => {
          dragRef.current = null;
          if (event.currentTarget.hasPointerCapture?.(event.pointerId))
            event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onWheel={event => {
          event.preventDefault();
          setCamera(c => ({
            ...c,
            distance: Math.max(1.5, Math.min(14, c.distance * (event.deltaY > 0 ? 1.1 : 0.9))),
          }));
        }}
        onContextMenu={event => event.preventDefault()}
      />
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span className="ps-tileset-editor__3d-hint">{'Drag to orbit · scroll to zoom'}</span>
        <Button
          size="small"
          variant="ghost"
          onClick={() => setCamera({ angleY: 0.72, angleX: 0.62, distance: 6 })}
        >
          Reset
        </Button>
      </div>
    </div>
  );
}

CellSwatch.propTypes = {
  image: PropTypes.shape({
    naturalWidth: PropTypes.number,
    naturalHeight: PropTypes.number,
  }),
  tileSize: PropTypes.number,
  pos: PropTypes.arrayOf(PropTypes.number),
  cols: PropTypes.number,
  rows: PropTypes.number,
  large: PropTypes.bool,
};

Tile3DPreview.propTypes = {
  image: PropTypes.shape({
    naturalWidth: PropTypes.number,
    naturalHeight: PropTypes.number,
  }),
  tileset: PropTypes.object,
  geometry: PropTypes.object,
  tileDef: PropTypes.array,
  layer: PropTypes.number,
  size: PropTypes.number,
};
