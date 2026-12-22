/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@pixospritz/ui';
import {
  buildTileTriangles,
  makeIsoCamera,
  paintTileTriangles,
  trianglesBounds,
} from './tileGeometry.js';

import { paintChecker } from '../../../shared/utils/paintChecker.js';

export { paintChecker };

/**
 * A crisp atlas-cell swatch; renders a transparency checkerboard when the sheet is absent.
 * @param {{ image: HTMLImageElement | null, tileSize: number, pos: number[], cols: number, rows: number, large?: boolean }} props - Component props.
 * @returns {JSX.Element}
 */
export function CellSwatch({ image, tileSize, pos, cols, rows, large = false }) {
  const ref = useRef(null);
  const col = Array.isArray(pos) ? pos[0] : -1;
  const row = Array.isArray(pos) ? pos[1] : -1;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const size = large ? 96 : 28;
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    paintChecker(ctx, size, size, large ? 12 : 6);
    if (!image || col < 0 || row < 0 || col >= cols || row >= rows) return;
    ctx.drawImage(image, col * tileSize, row * tileSize, tileSize, tileSize, 0, 0, size, size);
  }, [image, tileSize, col, row, cols, rows, large]);

  return <canvas ref={ref} className={large ? 'is-large' : ''} aria-hidden="true" />;
}

/**
 * Faithful Z-up interactive 3D tile preview with memoized triangle/UV extraction.
 * @param {{ image: HTMLImageElement | null, tileset: Record<string, any>, geometry: Record<string, any>, tileDef: Array<any>, layer?: number, size?: number }} props - Component props.
 * @returns {JSX.Element}
 */
export function Tile3DPreview({ image, tileset, geometry, tileDef, layer, size = 168 }) {
  const ref = useRef(null);
  const [camera, setCamera] = useState({ angleY: 0.72, angleX: 0.62, distance: 6 });
  const dragRef = useRef(null);

  // Memoize geometry/UV extraction so pointer-move orbiting never reallocates triangles
  const { all, center } = useMemo(() => {
    const fullDef = Array.isArray(tileDef) ? tileDef : [];
    let tiles = fullDef;
    if (Number.isInteger(layer) && layer >= 0) {
      const start = layer * 3;
      if (start + 2 < fullDef.length) tiles = fullDef.slice(start, start + 3);
    }
    const built = buildTileTriangles(tiles, geometry, tileset, {
      imageSize: image ? [image.naturalWidth, image.naturalHeight] : undefined,
    });
    if (built.length === 0) return { all: built, center: [0.5, 0.5, 0] };
    const b = trianglesBounds(built);
    return {
      all: built,
      center: [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2],
    };
  }, [image, tileset, geometry, tileDef, layer]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    paintChecker(ctx, size, size, 11);

    if (all.length === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('no tile geometry', size / 2, size / 2);
      return;
    }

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
      project: centered,
      cx: size / 2 - midX * scale,
      cy: size / 2 + midY * scale,
      scale,
    });

    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '9px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`Z-up · ${all.length} tri`, 6, size - 6);
  }, [all, center, image, camera, size]);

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
      <div className="ps-row-sm">
        <span className="ps-tileset-editor__3d-hint">Drag to orbit · scroll to zoom</span>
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
