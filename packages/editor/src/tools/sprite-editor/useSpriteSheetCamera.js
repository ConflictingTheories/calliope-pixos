/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Manages spritesheet viewport pan, zoom, resize-to-fit, and cell picking for
 * `SpriteEditor`.
 *
 * @param {{
 *   canvasRef: import('react').MutableRefObject<HTMLCanvasElement | null>,
 *   wrapperRef: import('react').MutableRefObject<HTMLElement | null>,
 *   sheet: [number, number],
 *   tile: [number, number],
 *   spriteImage: string | null,
 *   selectedFrame: number,
 *   setFramePosition: (animIndex: number, rawX: number, rawY: number) => void,
 *   openContextMenu: Function,
 * }} params
 * @returns {object}
 */
export function useSpriteSheetCamera({
  canvasRef,
  wrapperRef,
  sheet,
  tile,
  spriteImage,
  selectedFrame,
  setFramePosition,
  openContextMenu,
}) {
  const [camera, setCamera] = useState({ x: 12, y: 12, zoom: 2 });
  const [panning, setPanning] = useState(false);
  const [hover, setHover] = useState(null);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const dragRef = useRef(null);
  const didPan = useRef(false);

  const cellFromEvent = event => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = event.clientX - rect.left;
    const sy = event.clientY - rect.top;
    const cam = cameraRef.current;
    const x = (sx - cam.x) / cam.zoom;
    const y = (sy - cam.y) / cam.zoom;
    if (x < 0 || y < 0 || x >= sheet[0] || y >= sheet[1]) return null;
    return {
      x: Math.floor(x / tile[0]) * tile[0],
      y: Math.floor(y / tile[1]) * tile[1],
      rawX: Math.floor(x / tile[0]) * tile[0],
      rawY: Math.floor(y / tile[1]) * tile[1],
    };
  };

  const handlePointerDown = event => {
    if (event.button === 2) return;
    didPan.current = false;
    dragRef.current = {
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
    };
    setPanning(true);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handlePointerMove = event => {
    const cell = cellFromEvent(event);
    setHover(cell);
    const drag = dragRef.current;
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 3) {
      didPan.current = true;
    }
    if (didPan.current) setCamera(prev => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
  };

  const cancelPan = useCallback(event => {
    dragRef.current = null;
    didPan.current = false;
    setPanning(false);
    if (event?.currentTarget?.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }, []);

  useEffect(() => {
    const onBlur = () => cancelPan();
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, [cancelPan]);

  const handlePointerUp = event => {
    const drag = dragRef.current;
    dragRef.current = null;
    setPanning(false);
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (drag && !didPan.current) {
      const cell = cellFromEvent(event);
      if (cell) setFramePosition(selectedFrame, cell.rawX, cell.rawY);
    }
  };

  const fitCamera = useCallback(() => {
    const wrap = wrapperRef.current;
    if (!wrap) return;
    const w = Math.max(1, wrap.clientWidth);
    const h = Math.max(1, wrap.clientHeight);
    const availW = Math.max(1, w - 24);
    const availH = Math.max(1, h - 24);
    const zoom = Math.max(0.5, Math.min(12, Math.min(availW / sheet[0], availH / sheet[1]) * 0.92));
    const x = (w - sheet[0] * zoom) / 2;
    const y = (h - sheet[1] * zoom) / 2;
    setCamera({ x, y, zoom });
  }, [sheet, wrapperRef]);

  useEffect(() => {
    fitCamera();
    const wrap = wrapperRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => fitCamera());
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [fitCamera, spriteImage, wrapperRef]);

  // Attach wheel zoom with { passive: false } so preventDefault stops page scroll cleanly.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const onWheel = event => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;
      const step = event.deltaY < 0 ? 1.25 : 0.8;
      setCamera(prev => {
        const zoom = Math.max(0.5, Math.min(12, prev.zoom * step));
        const k = zoom / prev.zoom;
        return { zoom, x: sx - (sx - prev.x) * k, y: sy - (sy - prev.y) * k };
      });
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [canvasRef, spriteImage]);

  const handleContextMenu = event => {
    const cell = cellFromEvent(event);
    openContextMenu(event, { kind: 'sheet', cell });
  };

  return {
    camera,
    setCamera,
    panning,
    hover,
    setHover,
    fitCamera,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    cancelPan,
    handleContextMenu,
  };
}
