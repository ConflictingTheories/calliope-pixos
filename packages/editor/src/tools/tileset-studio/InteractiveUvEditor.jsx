/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useEffect, useRef, useState } from 'react';
import { Button } from '@pixospritz/ui';

const SNAP_OPTIONS = [
  { label: 'Free', step: 0 },
  { label: '1/4', step: 0.25 },
  { label: '1/8', step: 0.125 },
  { label: '1/16', step: 0.0625 },
];

const clamp01 = v => Math.max(0, Math.min(1, v));
const snapVal = (v, step) => {
  const c = clamp01(v);
  if (!step) return Math.round(c * 1000) / 1000;
  return Math.round(Math.round(c / step) * step * 10000) / 10000;
};

/**
 * Interactive 2D Graphical UV Editor.
 * Draws the actual selected atlas cell behind the 0..1 UV grid and lets creators
 * drag triangle UV vertices directly with optional grid snapping.
 * @param {{
 *   surfaces: Array<Array<[number, number]>>,
 *   highlightedTriangle: number,
 *   atlasImage: HTMLImageElement | null,
 *   tilesetData: Record<string, any> | null,
 *   previewTexture: string,
 *   onChangeSurfaces: (nextSurfaces: Array<Array<[number, number]>>) => void,
 *   onProject: (mode: 'box' | 'planarTop' | 'rot90' | 'flipU' | 'fullCell') => void,
 * }} props
 * @returns {JSX.Element}
 */
export function InteractiveUvEditor({
  surfaces = [],
  highlightedTriangle = 0,
  atlasImage = null,
  tilesetData = null,
  previewTexture = '',
  onChangeSurfaces,
  onProject,
}) {
  const canvasRef = useRef(null);
  const draftRef = useRef(null);
  const draftDirtyRef = useRef(false);
  const [snapStep, setSnapStep] = useState(0.125);
  const [dragHandle, setDragHandle] = useState(null); // { triIdx, vertIdx }
  const [draftSurfaces, setDraftSurfaces] = useState(null);
  const activeSurfaces = draftSurfaces || surfaces;
  const size = 224;
  const pad = 16;
  const span = size - pad * 2;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;

    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0c101c';
    ctx.fillRect(0, 0, size, size);

    // Draw underlying atlas cell texture if available
    const texCoord = previewTexture ? tilesetData?.textures?.[previewTexture] : null;
    const tileSize = Math.max(1, Math.trunc(Number(tilesetData?.tileSize)) || 16);
    if (atlasImage && Array.isArray(texCoord)) {
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.drawImage(
        atlasImage,
        texCoord[0] * tileSize,
        texCoord[1] * tileSize,
        tileSize,
        tileSize,
        pad,
        pad,
        span,
        span
      );
      ctx.restore();
    }

    // Draw snap grid
    const div = snapStep > 0 ? Math.round(1 / snapStep) : 4;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= div; i++) {
      const p = Math.round(pad + (span * i) / div) + 0.5;
      ctx.beginPath();
      ctx.moveTo(p, pad);
      ctx.lineTo(p, pad + span);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(pad, p);
      ctx.lineTo(pad + span, p);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(54, 206, 240, 0.5)';
    ctx.strokeRect(pad + 0.5, pad + 0.5, span, span);

    // Draw all UV triangles
    activeSurfaces.forEach((tri, idx) => {
      if (!Array.isArray(tri) || tri.length < 3) return;
      const isHi = idx === highlightedTriangle;
      ctx.beginPath();
      tri.slice(0, 3).forEach(([u, v], vi) => {
        const sx = pad + clamp01(Number(u) || 0) * span;
        const sy = pad + clamp01(Number(v) || 0) * span;
        if (vi === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.closePath();
      ctx.fillStyle = isHi ? 'rgba(255, 184, 46, 0.28)' : 'rgba(54, 206, 240, 0.14)';
      ctx.strokeStyle = isHi ? '#ffb82e' : 'rgba(124, 198, 255, 0.7)';
      ctx.lineWidth = isHi ? 2 : 1;
      ctx.fill();
      ctx.stroke();

      // Draw draggable vertex handles on highlighted triangle
      if (isHi) {
        tri.slice(0, 3).forEach(([u, v], vi) => {
          const sx = pad + clamp01(Number(u) || 0) * span;
          const sy = pad + clamp01(Number(v) || 0) * span;
          const isDragging = dragHandle?.triIdx === idx && dragHandle?.vertIdx === vi;
          ctx.beginPath();
          ctx.arc(sx, sy, isDragging ? 6 : 5, 0, Math.PI * 2);
          ctx.fillStyle = isDragging ? '#36cef0' : '#ffb82e';
          ctx.fill();
          ctx.strokeStyle = '#0c101c';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        });
      }
    });
  }, [
    activeSurfaces,
    highlightedTriangle,
    atlasImage,
    tilesetData,
    previewTexture,
    snapStep,
    dragHandle,
  ]);

  const uvFromEvent = e => {
    const canvas = canvasRef.current;
    if (!canvas) return [0, 0];
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * size) / rect.width;
    const y = ((e.clientY - rect.top) * size) / rect.height;
    return [snapVal((x - pad) / span, snapStep), snapVal((y - pad) / span, snapStep)];
  };

  const handlePointerDown = e => {
    const tri = surfaces[highlightedTriangle];
    if (!Array.isArray(tri)) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = ((e.clientX - rect.left) * size) / rect.width;
    const py = ((e.clientY - rect.top) * size) / rect.height;

    let bestIdx = -1;
    let bestDist = 14;
    tri.slice(0, 3).forEach(([u, v], vi) => {
      const sx = pad + clamp01(Number(u) || 0) * span;
      const sy = pad + clamp01(Number(v) || 0) * span;
      const d = Math.hypot(px - sx, py - sy);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = vi;
      }
    });
    if (bestIdx >= 0) {
      const cloned = structuredClone(surfaces);
      draftRef.current = cloned;
      draftDirtyRef.current = false;
      setDraftSurfaces(cloned);
      setDragHandle({ triIdx: highlightedTriangle, vertIdx: bestIdx });
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }
  };

  const handlePointerMove = e => {
    if (!dragHandle || !draftRef.current) return;
    const [u, v] = uvFromEvent(e);
    const next = draftRef.current.map((tri, ti) =>
      ti === dragHandle.triIdx
        ? tri.map((pt, vi) => (vi === dragHandle.vertIdx ? [u, v] : pt))
        : tri
    );
    draftRef.current = next;
    draftDirtyRef.current = true;
    setDraftSurfaces(next);
  };

  const handlePointerUp = e => {
    if (!dragHandle) return;
    const committed = draftRef.current;
    const wasDirty = draftDirtyRef.current;
    draftRef.current = null;
    draftDirtyRef.current = false;
    setDraftSurfaces(null);
    setDragHandle(null);
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (wasDirty && committed && onChangeSurfaces) {
      onChangeSurfaces(committed);
    }
  };

  return (
    <div className="px-ts-uv-editor">
      <div className="px-ts-row px-ts-row--between">
        <span className="px-ts-studio__subtitle">Drag yellow corners to map face UV</span>
        <div className="px-ts-row" role="group" aria-label="UV snap grid">
          {SNAP_OPTIONS.map(opt => (
            <Button
              key={opt.label}
              size="small"
              variant={snapStep === opt.step ? 'primary' : 'ghost'}
              onClick={() => setSnapStep(opt.step)}
            >
              {opt.label}
            </Button>
          ))}
        </div>
      </div>

      <canvas
        ref={canvasRef}
        width={size}
        height={size}
        className="px-ts-uv-canvas"
        aria-label="Interactive graphical UV editor"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />

      <div className="px-ts-row">
        <Button size="small" variant="secondary" onClick={() => onProject('box')}>
          Auto Box
        </Button>
        <Button size="small" variant="ghost" onClick={() => onProject('planarTop')}>
          Planar Top
        </Button>
        <Button size="small" variant="ghost" onClick={() => onProject('rot90')}>
          Rot 90°
        </Button>
        <Button size="small" variant="ghost" onClick={() => onProject('flipU')}>
          Flip U
        </Button>
      </div>
    </div>
  );
}
