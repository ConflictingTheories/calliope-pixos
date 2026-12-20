/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useEffect, useRef } from 'react';
import { paintChecker } from './spritePreviewUtils.js';

/**
 * Crisp DPR-aware cropped thumbnail of a sprite frame for the frame strip and turntable.
 * Preserves pixel aspect ratio even for non-square cells and edge-clipped frames.
 * @param {{ image: HTMLImageElement | null, frame: number[] | { x: number, y: number } | null, tile: number[], size?: number }} props - Component props.
 * @returns {JSX.Element}
 */
export function FrameThumb({ image, frame, tile, size = 40 }) {
  const ref = useRef(null);
  const fx = Array.isArray(frame) ? frame[0] : frame?.x;
  const fy = Array.isArray(frame) ? frame[1] : frame?.y;
  const tw = Array.isArray(tile) ? Math.max(1, tile[0] || 16) : 16;
  const th = Array.isArray(tile) ? Math.max(1, tile[1] || 16) : 16;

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
    ctx.clearRect(0, 0, size, size);
    paintChecker(ctx, size, size, Math.max(4, Math.round(size / 7)));
    if (!image || !Number.isFinite(fx) || !Number.isFinite(fy)) return;

    const natW = image.naturalWidth || image.width || 0;
    const natH = image.naturalHeight || image.height || 0;
    if (natW <= 0 || natH <= 0) return;

    const fit = Math.min(size / tw, size / th);
    const fullW = tw * fit;
    const fullH = th * fit;
    const baseOx = (size - fullW) / 2;
    const baseOy = (size - fullH) / 2;

    const srcX = Math.max(0, Math.floor(fx));
    const srcY = Math.max(0, Math.floor(fy));
    const srcEndX = Math.min(natW, Math.floor(fx) + tw);
    const srcEndY = Math.min(natH, Math.floor(fy) + th);
    const srcW = srcEndX - srcX;
    const srcH = srcEndY - srcY;
    if (srcW <= 0 || srcH <= 0) return;

    const offsetX = (srcX - Math.floor(fx)) * fit;
    const offsetY = (srcY - Math.floor(fy)) * fit;
    ctx.drawImage(
      image,
      srcX,
      srcY,
      srcW,
      srcH,
      baseOx + offsetX,
      baseOy + offsetY,
      srcW * fit,
      srcH * fit
    );
  }, [image, fx, fy, tw, th, size]);

  return (
    <canvas
      ref={ref}
      width={size}
      height={size}
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  );
}
