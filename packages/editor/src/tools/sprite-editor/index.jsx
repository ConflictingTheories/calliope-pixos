/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – Sprite Editor (canvas view)
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Spritesheet-frame editor for PixoSpritz sprites:
 *  - Viewport-sized canvas with clean pan/zoom/cell-picking (no double-offsetting)
 *  - 8-way direction pill bar (S, SW, W, NW, N, NE, E, SE)
 *  - Quick Slice Row & Auto-Fill 8 Directions generators
 *  - Onion-skinning & step controls in sticky Preview rail
 *  - Package image picker for Source sheet
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  GitBranch,
  Pause,
  Play,
  Settings,
} from 'lucide-react';
import { Button, Input, InputNumber, SelectPicker, Tabs } from '@pixospritz/ui';
import { keymap } from '../../shell/commands/keymap.js';
import './sprite-editor.css';

const DIRECTIONS = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'];
/**
 * Gets anim frames.
 * @param {*} anim - Anim.
 * @param {string} dir - Dir.
 * @returns {Array<any>}
 */
const getAnimFrames = (anim, dir) => {
  if (!anim || !anim.frames) return [];
  if (Array.isArray(anim.frames)) return anim.frames;
  if (dir && Array.isArray(anim.frames[dir])) return anim.frames[dir];
  const firstArr = Object.values(anim.frames).find(Array.isArray);
  return firstArr || [];
};

const DIRECTION_LABEL = {
  S: 'South',
  SW: 'South-West',
  W: 'West',
  NW: 'North-West',
  N: 'North',
  NE: 'North-East',
  E: 'East',
  SE: 'South-East',
};

/**
 * Clamps int.
 * @param {*} value - Value.
 * @param {number} min - Min.
 * @param {number} max - Max.
 * @returns {number}
 */
const clampInt = (value, min, max) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.trunc(n)));
};

/**
 * Paints checker.
 * @param {CanvasRenderingContext2D} ctx - Ctx.
 * @param {number} w - W.
 * @param {number} h - H.
 * @param {number} [cell] - Cell.
 */
function paintChecker(ctx, w, h, cell = 8) {
  for (let y = 0; y < h; y += cell) {
    for (let x = 0; x < w; x += cell) {
      ctx.fillStyle = (x / cell + y / cell) % 2 === 0 ? '#1b1f2a' : '#232a38';
      ctx.fillRect(x, y, cell, cell);
    }
  }
}

/**
 * Draw a single cropped frame (and optional onion-skin previous frame) into a canvas.
 * @param {HTMLCanvasElement} canvas - Canvas.
 * @param {*} image - Image.
 * @param {number} frame - Frame.
 * @param {*} tile - Tile.
 * @param {number} boxScale - Box scale.
 * @param {*} anchor - Anchor.
 * @param {*} [onionFrame] - Onion frame.
 */
function drawFramePreview(canvas, image, frame, tile, boxScale, anchor, onionFrame = null) {
  if (!canvas) return;
  const size = canvas.width;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, size, size);
  paintChecker(ctx, size, size, 10);
  if (!image || !frame || !tile) return;
  const [tw, th] = tile;

  const available = size * 0.82 * (boxScale || 1);
  const fit = Math.min(available / tw, available / th);
  const dw = tw * fit;
  const dh = th * fit;
  const maxShiftX = (size - dw) / 2;
  const maxShiftY = (size - dh) / 2;
  const shiftX = Math.max(-maxShiftX, Math.min(maxShiftX, (anchor?.[0] || 0) * fit));
  const shiftY = Math.max(-maxShiftY, Math.min(maxShiftY, (anchor?.[1] || 0) * fit));
  const ox = (size - dw) / 2 + shiftX;
  const oy = (size - dh) / 2 + shiftY;

  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.moveTo(size * 0.12, size * 0.86);
  ctx.lineTo(size * 0.88, size * 0.86);
  ctx.stroke();

  const paintOne = (f, alpha) => {
    const fx = Array.isArray(f) ? f[0] : f?.x;
    const fy = Array.isArray(f) ? f[1] : f?.y;
    if (!Number.isFinite(fx) || !Number.isFinite(fy)) return;
    const srcX = Math.max(0, Math.min(image.naturalWidth - 1, Math.floor(fx)));
    const srcY = Math.max(0, Math.min(image.naturalHeight - 1, Math.floor(fy)));
    const srcW = Math.max(1, Math.min(tw, image.naturalWidth - srcX));
    const srcH = Math.max(1, Math.min(th, image.naturalHeight - srcY));
    const aspect = srcW / srcH;
    const drawW = aspect >= dw / dh ? dw : dh * aspect;
    const drawH = aspect >= dw / dh ? dw / aspect : dh;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(
      image,
      srcX,
      srcY,
      srcW,
      srcH,
      ox + (dw - drawW) / 2,
      oy + (dh - drawH) / 2,
      drawW,
      drawH
    );
    ctx.restore();
  };

  if (onionFrame) paintOne(onionFrame, 0.28);
  paintOne(frame, 1);
}

/**
 * Renders the SpriteEditor component.
 * @param {{ content: string, onSave: Function, resolveSpriteImage: Function, listPackageImages: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function SpriteEditor({
  content,
  onSave,
  resolveSpriteImage,
  listPackageImages,
  tabId,
  documentPath,
}) {
  const effectiveTabId = tabId || documentPath;
  const [spriteData, setSpriteData] = useState(null);
  const [spriteImage, setSpriteImage] = useState(null);
  const [packageImages, setPackageImages] = useState([]);
  const [imageError, setImageError] = useState(null);
  const [error, setError] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState('frames');
  const [selectedDirection, setSelectedDirection] = useState('S');
  const [selectedFrame, setSelectedFrame] = useState(0);
  const [selectedAnimation, setSelectedAnimation] = useState('');
  const [selectedStateIndex, setSelectedStateIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [animationSpeed, setAnimationSpeed] = useState(200);
  const [loop, setLoop] = useState(true);
  const [onionSkin, setOnionSkin] = useState(false);
  const [camera, setCamera] = useState({ x: 12, y: 12, zoom: 2 });
  const [panning, setPanning] = useState(false);
  const [hover, setHover] = useState(null);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const dragRef = useRef(null);
  const didPan = useRef(false);
  const canvasRef = useRef(null);
  const previewCanvasRef = useRef(null);
  const imageRef = useRef(null);
  const animationFrameRef = useRef(null);
  const playIndexRef = useRef(0);
  const wrapperRef = useRef(null);
  const rootRef = useRef(null);
  const spriteDataRef = useRef(null);
  spriteDataRef.current = spriteData;
  const historyRef = useRef([]);
  const historyIndexRef = useRef(-1);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [historyLength, setHistoryLength] = useState(0);
  const [, setImageTick] = useState(0);

  // Discover package images if helper is available
  useEffect(() => {
    if (!listPackageImages) return;
    let cancelled = false;
    Promise.resolve(listPackageImages())
      .then(list => {
        if (!cancelled && Array.isArray(list)) setPackageImages(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [listPackageImages]);

  // Load image whenever src changes
  const loadSheetImage = useCallback(
    (srcPath, isCancelled) => {
      if (!srcPath) {
        imageRef.current = null;
        setSpriteImage(null);
        setImageError(null);
        return;
      }
      if (!resolveSpriteImage) {
        setImageError('This editor needs a package-backed resolver to load the sheet image.');
        return;
      }
      resolveSpriteImage(srcPath)
        .then(uri => {
          if (isCancelled?.()) return;
          const img = new Image();
          img.onload = () => {
            if (isCancelled?.()) return;
            imageRef.current = img;
            setSpriteImage(uri);
            setImageError(null);
            setImageTick(t => t + 1);
          };
          img.onerror = () => !isCancelled?.() && setImageError(`Could not decode ${srcPath}`);
          img.src = uri;
        })
        .catch(e => !isCancelled?.() && setImageError(e.message));
    },
    [resolveSpriteImage]
  );

  // ---- load document -------------------------------------------------
  useEffect(() => {
    if (!content) return;
    let cancelled = false;
    try {
      const parsed = JSON.parse(content);
      const data = { ...parsed };
      data.frames ||= {};
      const normalizeFrame = frame => {
        if (Array.isArray(frame)) return [Number(frame[0]) || 0, Number(frame[1]) || 0];
        if (frame && typeof frame === 'object') return [Number(frame.x) || 0, Number(frame.y) || 0];
        return [0, 0];
      };
      DIRECTIONS.forEach(dir => {
        if (!Array.isArray(data.frames[dir])) data.frames[dir] = [];
        else data.frames[dir] = data.frames[dir].map(normalizeFrame);
      });
      spriteDataRef.current = data;
      setSpriteData(data);
      historyRef.current = [JSON.parse(JSON.stringify(data))];
      historyIndexRef.current = 0;
      setHistoryIndex(0);
      setHistoryLength(1);
      setError(null);
      setDirty(false);
      setSelectedFrame(0);
      setSelectedDirection(prev => (data.frames[prev] ? prev : DIRECTIONS[0]));
      setSelectedAnimation(Object.keys(data.animations || {})[0] || '');
      setSelectedStateIndex(0);
      loadSheetImage(data.src, () => cancelled);
    } catch (e) {
      setError('Failed to parse sprite data: ' + e.message);
    }
    return () => {
      cancelled = true;
    };
  }, [content, loadSheetImage]);

  const tile = useMemo(() => {
    const t = spriteData?.tileSize;
    if (Array.isArray(t) && t.length >= 2) return [Math.max(1, t[0]), Math.max(1, t[1])];
    if (Array.isArray(t) && t.length === 1) return [t[0], t[0]];
    return [16, 16];
  }, [spriteData?.tileSize]);

  const sheet = useMemo(() => {
    const s = spriteData?.sheetSize;
    const img = imageRef.current;
    return [
      Math.max(1, Number(s?.[0]) || img?.naturalWidth || tile[0] * 8),
      Math.max(1, Number(s?.[1]) || img?.naturalHeight || tile[1] * 8),
    ];
  }, [spriteData?.sheetSize, spriteImage, tile]);

  const frameList = spriteData?.frames?.[selectedDirection] || [];

  const animOrder = useMemo(() => {
    const anim = selectedAnimation ? spriteData?.animations?.[selectedAnimation] : null;
    const frames = getAnimFrames(anim, selectedDirection);
    if (frames.length) return frames;
    return frameList.map((_, index) => index);
  }, [selectedAnimation, spriteData?.animations, frameList.length, selectedDirection]);

  const mut = useCallback(updater => {
    const current = spriteDataRef.current;
    if (!current) return;
    const next = updater(current);
    if (!next) return;
    const trimmed = historyRef.current.slice(0, historyIndexRef.current + 1);
    trimmed.push(JSON.parse(JSON.stringify(next)));
    if (trimmed.length > 100) trimmed.shift();
    historyRef.current = trimmed;
    historyIndexRef.current = trimmed.length - 1;
    setHistoryIndex(historyIndexRef.current);
    setHistoryLength(trimmed.length);
    spriteDataRef.current = next;
    setSpriteData(next);
    setDirty(true);
  }, []);

  const undo = useCallback(() => {
    if (historyIndexRef.current <= 0) return false;
    historyIndexRef.current -= 1;
    const snap = JSON.parse(JSON.stringify(historyRef.current[historyIndexRef.current]));
    spriteDataRef.current = snap;
    setSpriteData(snap);
    setHistoryIndex(historyIndexRef.current);
    setDirty(true);
    return true;
  }, []);

  const redo = useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return false;
    historyIndexRef.current += 1;
    const snap = JSON.parse(JSON.stringify(historyRef.current[historyIndexRef.current]));
    spriteDataRef.current = snap;
    setSpriteData(snap);
    setHistoryIndex(historyIndexRef.current);
    setDirty(true);
    return true;
  }, []);

  const undoRef = useRef(undo);
  undoRef.current = undo;
  const redoRef = useRef(redo);
  redoRef.current = redo;

  useEffect(() => {
    const isSpriteActive = () => {
      const el = rootRef.current;
      if (!el) return false;
      const panel = el.closest('[role="tabpanel"]');
      if (panel && panel.hidden) return false;
      return el.offsetParent !== null;
    };
    const unsubs = [
      keymap.register('sprite.undo', 'ctrl+z', () => undoRef.current?.(), {
        when: isSpriteActive,
        priority: 10,
      }),
      keymap.register('sprite.redo', 'ctrl+shift+z', () => redoRef.current?.(), {
        when: isSpriteActive,
        priority: 10,
      }),
      keymap.register('sprite.redo-alt', 'ctrl+y', () => redoRef.current?.(), {
        when: isSpriteActive,
        priority: 10,
      }),
    ];
    return () => unsubs.forEach(off => off());
  }, []);

  // ---- sheet rendering (viewport-sized canvas) ----------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapperRef.current;
    if (!canvas || !spriteData) return;

    const w = Math.max(1, wrap?.clientWidth || canvas.clientWidth || 400);
    const h = Math.max(1, wrap?.clientHeight || canvas.clientHeight || 240);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;

    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);

    ctx.save();
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.zoom, camera.zoom);

    // Sheet backdrop & border
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(0, 0, sheet[0], sheet[1]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1 / camera.zoom;
    ctx.strokeRect(0, 0, sheet[0], sheet[1]);

    const img = imageRef.current;
    if (img) ctx.drawImage(img, 0, 0);

    // Cell grid
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1 / camera.zoom;
    for (let x = 0; x <= sheet[0]; x += tile[0]) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, sheet[1]);
      ctx.stroke();
    }
    for (let y = 0; y <= sheet[1]; y += tile[1]) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(sheet[0], y);
      ctx.stroke();
    }

    // Origin marker
    ctx.strokeStyle = 'rgba(78,205,196,0.9)';
    ctx.lineWidth = 2 / camera.zoom;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(tile[0] * 0.6, 0);
    ctx.moveTo(0, 0);
    ctx.lineTo(0, tile[1] * 0.6);
    ctx.stroke();

    // Frame rectangles for the current direction
    const currentIndex = animOrder[selectedFrame];
    frameList.forEach((frame, index) => {
      if (!Array.isArray(frame) || frame.length < 2) return;
      const [x, y] = frame;
      const selected = index === currentIndex || (frameList.length === 1 && selectedFrame === 0);
      ctx.strokeStyle = selected ? '#4ecdc4' : 'rgba(80,220,180,0.85)';
      ctx.lineWidth = (selected ? 2.5 : 1) / camera.zoom;
      ctx.strokeRect(x, y, tile[0], tile[1]);
      ctx.fillStyle = selected ? '#4ecdc4' : 'rgba(209,250,229,0.9)';
      ctx.font = `${Math.max(8, 10 / camera.zoom)}px system-ui, sans-serif`;
      ctx.fillText(String(index + 1), x + 2 / camera.zoom, y + 10 / camera.zoom);
    });

    if (hover) {
      ctx.strokeStyle = 'rgba(95,211,243,0.95)';
      ctx.lineWidth = 1.5 / camera.zoom;
      ctx.strokeRect(hover.x, hover.y, tile[0], tile[1]);
    }
    ctx.restore();
  }, [
    spriteData,
    spriteImage,
    camera,
    selectedDirection,
    selectedFrame,
    animOrder,
    sheet,
    tile,
    hover,
    frameList,
  ]);

  // ---- preview rendering --------------------------------------------
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const img = imageRef.current;
    const index = animOrder[selectedFrame] ?? selectedFrame;
    const frame = frameList[index];
    const prevIdx =
      onionSkin && animOrder.length > 1
        ? animOrder[(selectedFrame - 1 + animOrder.length) % animOrder.length]
        : null;
    const onionFrame = prevIdx != null ? frameList[prevIdx] : null;
    const dirOffset = spriteData?.drawOffset?.[selectedDirection];
    const anchor = Array.isArray(dirOffset)
      ? [Number(dirOffset[0]) || 0, -(Number(dirOffset[2]) || 0)]
      : null;
    drawFramePreview(canvas, img, frame, tile, 1, anchor, onionFrame);
  }, [
    spriteData,
    spriteImage,
    selectedDirection,
    selectedFrame,
    animOrder,
    tile,
    frameList,
    onionSkin,
  ]);

  // ---- playback ------------------------------------------------------
  useEffect(() => {
    if (!isPlaying || !frameList.length) {
      if (animationFrameRef.current) clearTimeout(animationFrameRef.current);
      return undefined;
    }
    const configured = selectedAnimation
      ? spriteData?.animations?.[selectedAnimation]?.speed
      : null;
    const delay = configured > 0 ? 1000 / configured : animationSpeed;
    const shouldLoop =
      (selectedAnimation && spriteData?.animations?.[selectedAnimation]?.loop) ?? loop;
    const count = Math.max(1, animOrder.length);

    const step = () => {
      playIndexRef.current = (playIndexRef.current + 1) % count;
      if (!shouldLoop && playIndexRef.current === 0) {
        setIsPlaying(false);
        setSelectedFrame(count - 1);
        return;
      }
      setSelectedFrame(playIndexRef.current);
      animationFrameRef.current = setTimeout(step, delay);
    };
    animationFrameRef.current = setTimeout(step, delay);
    return () => {
      if (animationFrameRef.current) clearTimeout(animationFrameRef.current);
    };
  }, [
    isPlaying,
    animationSpeed,
    spriteData,
    selectedAnimation,
    loop,
    animOrder.length,
    frameList.length,
  ]);

  const togglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    playIndexRef.current = selectedFrame >= animOrder.length - 1 ? 0 : selectedFrame;
    setIsPlaying(true);
  };

  // ---- canvas interaction (pan / zoom / pick) -----------------------
  const cellFromEvent = event => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = (event.clientX - rect.left) * (canvas.width / Math.max(1, rect.width));
    const sy = (event.clientY - rect.top) * (canvas.height / Math.max(1, rect.height));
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
  }, [sheet]);

  useEffect(() => {
    fitCamera();
    const wrap = wrapperRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => fitCamera());
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [fitCamera, spriteImage]);

  const handleWheel = event => {
    event.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = (event.clientX - rect.left) * (canvas.width / Math.max(1, rect.width));
    const sy = (event.clientY - rect.top) * (canvas.height / Math.max(1, rect.height));
    const step = event.deltaY < 0 ? 1.25 : 0.8;
    setCamera(prev => {
      const zoom = Math.max(0.5, Math.min(12, prev.zoom * step));
      const k = zoom / prev.zoom;
      return { zoom, x: sx - (sx - prev.x) * k, y: sy - (sy - prev.y) * k };
    });
  };

  const handleContextMenu = event => {
    event.preventDefault();
    const cell = cellFromEvent(event);
    if (cell) setFramePosition(selectedFrame, cell.rawX, cell.rawY);
  };

  // ---- frame helpers ------------------------------------------------
  const setFramePosition = (animIndex, rawX, rawY) => {
    const dirIndex = animOrder[animIndex] ?? animIndex;
    mut(current => {
      const frames = { ...current.frames };
      const list = [...(frames[selectedDirection] || [])];
      list[dirIndex] = [Math.max(0, rawX), Math.max(0, rawY)];
      frames[selectedDirection] = list;
      return { ...current, frames };
    });
  };

  const updateFrameCoordinate = (frameIndex, axis, value) => {
    const dirIndex = animOrder[frameIndex] ?? frameIndex;
    mut(current => {
      const frames = { ...current.frames };
      const list = [...(frames[selectedDirection] || [])];
      const next = [...(list[dirIndex] || [0, 0])];
      next[axis] = clampInt(value, 0, (axis === 0 ? sheet[0] : sheet[1]) - 1);
      list[dirIndex] = next;
      frames[selectedDirection] = list;
      return { ...current, frames };
    });
  };

  const addFrame = () => {
    mut(current => {
      const frames = { ...current.frames };
      const list = [...(frames[selectedDirection] || []), [0, 0]];
      frames[selectedDirection] = list;
      return { ...current, frames };
    });
    setSelectedFrame(frameList.length);
  };

  const removeFrame = () => {
    if (frameList.length <= 1) return;
    const dirIndex = animOrder[selectedFrame] ?? selectedFrame;
    mut(current => {
      const frames = { ...current.frames };
      frames[selectedDirection] = (frames[selectedDirection] || []).filter(
        (_, i) => i !== dirIndex
      );
      return { ...current, frames };
    });
    setSelectedFrame(Math.max(0, selectedFrame - 1));
  };

  const duplicateFrame = () => {
    const dirIndex = animOrder[selectedFrame] ?? selectedFrame;
    const source = frameList[dirIndex] || [0, 0];
    mut(current => {
      const frames = { ...current.frames };
      const list = [...(frames[selectedDirection] || [])];
      list.splice(dirIndex + 1, 0, [...source]);
      frames[selectedDirection] = list;
      return { ...current, frames };
    });
    setSelectedFrame(selectedFrame + 1);
  };

  // Auto-slice current row across all columns
  const sliceCurrentRow = () => {
    const currentIndex = animOrder[selectedFrame] ?? selectedFrame;
    const rowY = frameList[currentIndex]?.[1] ?? 0;
    const cols = Math.max(1, Math.floor(sheet[0] / tile[0]));
    const sliced = Array.from({ length: cols }, (_, c) => [c * tile[0], rowY]);
    mut(current => ({
      ...current,
      frames: { ...current.frames, [selectedDirection]: sliced },
    }));
    setSelectedFrame(0);
  };

  // Auto-fill all 8 directions from sheet rows 0..7
  const autoFill8Directions = () => {
    const cols = Math.max(1, Math.floor(sheet[0] / tile[0]));
    const rows = Math.max(1, Math.floor(sheet[1] / tile[1]));
    mut(current => {
      const frames = { ...current.frames };
      DIRECTIONS.forEach((dir, rIdx) => {
        const row = Math.min(rIdx, rows - 1);
        frames[dir] = Array.from({ length: cols }, (_, c) => [c * tile[0], row * tile[1]]);
      });
      return { ...current, frames };
    });
    setSelectedFrame(0);
  };

  const updateSpriteProperty = (property, value) => {
    mut(current => ({ ...current, [property]: value }));
    if (property === 'src') {
      loadSheetImage(value, () => false);
    }
  };

  // ---- animation helpers -------------------------------------------
  const updateAnimation = (name, patch) =>
    mut(current => ({
      ...current,
      animations: {
        ...(current.animations || {}),
        [name]: { ...(current.animations?.[name] || {}), ...patch },
      },
    }));

  const updateAnimationFrames = (name, nextFrames) => {
    const curAnim = spriteDataRef.current?.animations?.[name];
    if (curAnim && curAnim.frames && !Array.isArray(curAnim.frames)) {
      updateAnimation(name, {
        frames: { ...curAnim.frames, [selectedDirection]: nextFrames },
      });
    } else {
      updateAnimation(name, { frames: nextFrames });
    }
  };

  const addAnimation = () => {
    const base = `animation-${Object.keys(spriteData.animations || {}).length + 1}`;
    let name = base;
    let i = 1;
    while (spriteData.animations?.[name]) name = `${base}_${++i}`;
    mut(current => ({
      ...current,
      animations: {
        ...(current.animations || {}),
        [name]: { frames: frameList.map((_, index) => index), speed: 5, loop: true },
      },
    }));
    setSelectedAnimation(name);
    setSelectedFrame(0);
  };

  const removeAnimation = () => {
    if (!selectedAnimation) return;
    mut(current => {
      const animations = { ...(current.animations || {}) };
      delete animations[selectedAnimation];
      return { ...current, animations };
    });
    setSelectedAnimation('');
    setSelectedFrame(0);
  };

  // ---- save ---------------------------------------------------------
  const handleSave = useCallback(async () => {
    if (onSave && spriteData) {
      try {
        await onSave(spriteData);
        setDirty(false);
        setError(null);
      } catch (err) {
        setError(err?.message || 'Failed to save sprite.');
      }
    }
  }, [onSave, spriteData]);

  useEffect(() => {
    if (!effectiveTabId) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', { detail: { path: effectiveTabId, dirty } })
    );
  }, [effectiveTabId, dirty]);

  useEffect(() => {
    const onShellSave = e => {
      const targetTabId = e?.detail?.tabId;
      if (targetTabId !== undefined && effectiveTabId && targetTabId !== effectiveTabId) return;
      if (dirty) handleSave();
    };
    document.addEventListener('px:shell-save', onShellSave);
    return () => document.removeEventListener('px:shell-save', onShellSave);
  }, [dirty, effectiveTabId, handleSave]);

  if (!spriteData) {
    return (
      <div className="sprite-editor sprite-editor--loading" role="status">
        Loading sprite data…
      </div>
    );
  }

  const currentFrameIndex = animOrder[selectedFrame] ?? selectedFrame;
  const currentFrame = frameList[currentFrameIndex] || [0, 0];
  const framesOutOfRange = frameList.filter(
    f =>
      !Array.isArray(f) ||
      f[0] < 0 ||
      f[1] < 0 ||
      f[0] + tile[0] > sheet[0] ||
      f[1] + tile[1] > sheet[1]
  ).length;

  const tabItems = [
    {
      key: 'frames',
      label: 'Frames',
      icon: <Film size={13} aria-hidden="true" />,
      badge: frameList.length,
    },
    {
      key: 'animations',
      label: 'Animations',
      icon: <Clock size={13} aria-hidden="true" />,
      badge: Object.keys(spriteData.animations || {}).length,
    },
    {
      key: 'states',
      label: 'States',
      icon: <GitBranch size={13} aria-hidden="true" />,
      badge: (spriteData.states || []).length,
    },
    { key: 'sprite', label: 'Sprite', icon: <Settings size={13} aria-hidden="true" /> },
  ];

  return (
    <div className="sprite-editor" ref={rootRef}>
      <header className="sprite-editor__header">
        <div className="sprite-editor__title">
          <h2>{spriteData.type ? `Sprite · ${spriteData.type}` : 'Sprite'}</h2>
          <p>
            {sheet[0]}×{sheet[1]}px sheet · {tile[0]}×{tile[1]}px cells
            {error || imageError ? ' · sheet issue' : ''}
          </p>
        </div>
        <div className="sprite-editor__header-actions">
          <Button
            size="sm"
            appearance="ghost"
            onClick={undo}
            disabled={historyIndex <= 0}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
          >
            Undo
          </Button>
          <Button
            size="sm"
            appearance="ghost"
            onClick={redo}
            disabled={historyIndex >= historyLength - 1}
            aria-label="Redo"
            title="Redo (Ctrl+Shift+Z)"
          >
            Redo
          </Button>
          <span className={`sprite-editor__dirty${dirty ? ' is-dirty' : ''}`} role="status">
            {dirty ? '● Unsaved' : '✓ Saved'}
          </span>
          <Button appearance="primary" size="sm" onClick={handleSave} disabled={!dirty}>
            Save sprite
          </Button>
        </div>
      </header>

      <div
        style={{
          padding: '6px 12px',
          borderBottom: '1px solid var(--color-border-subtle)',
          color: 'var(--color-text-tertiary)',
          fontSize: 12,
        }}
      >
        Slice and animate imported sheets here. Draw or edit pixels in Aseprite (or any pixel
        editor), then import the sheet.
      </div>

      {(error || imageError) && (
        <div className="sprite-editor__alert" role="alert">
          {error || `Spritesheet: ${imageError}`}
        </div>
      )}

      <div className="sprite-editor__body">
        {/* ---------- Left: sheet + tabs ---------- */}
        <div className="sprite-editor__left">
          <section className="sprite-editor__sheet-panel" aria-label="Spritesheet">
            <div className="sprite-editor__sheet-toolbar">
              <div className="sprite-editor__dirs" role="group" aria-label="Directions">
                {DIRECTIONS.map(dir => {
                  const count = spriteData.frames?.[dir]?.length || 0;
                  const active = selectedDirection === dir;
                  return (
                    <button
                      key={dir}
                      type="button"
                      className={`sprite-editor__dir-btn${active ? ' is-active' : ''}`}
                      onClick={() => {
                        setSelectedDirection(dir);
                        setSelectedFrame(0);
                        setIsPlaying(false);
                      }}
                      title={`${DIRECTION_LABEL[dir]} (${count} frames)`}
                      aria-pressed={active}
                    >
                      <span>{dir}</span>
                      <span className="sprite-editor__dir-count">{count}</span>
                    </button>
                  );
                })}
              </div>

              <div className="sprite-editor__zoom" role="group" aria-label="Zoom">
                <Button
                  size="sm"
                  appearance="ghost"
                  onClick={() => setCamera(c => ({ ...c, zoom: Math.max(0.5, c.zoom - 0.5) }))}
                  aria-label="Zoom out"
                >
                  −
                </Button>
                <span className="sprite-editor__zoom-level">{camera.zoom.toFixed(1)}×</span>
                <Button
                  size="sm"
                  appearance="ghost"
                  onClick={() => setCamera(c => ({ ...c, zoom: Math.min(12, c.zoom + 0.5) }))}
                  aria-label="Zoom in"
                >
                  +
                </Button>
                <Button size="sm" appearance="ghost" onClick={fitCamera}>
                  Fit
                </Button>
              </div>
              <span className="sprite-editor__hover">
                {hover
                  ? `cell (${Math.floor(hover.rawX / tile[0])}, ${Math.floor(hover.rawY / tile[1])})`
                  : 'Click cell to set frame · Drag to pan · Wheel to zoom'}
              </span>
            </div>
            <div className="sprite-editor__canvas-wrap" ref={wrapperRef}>
              <canvas
                ref={canvasRef}
                className={`sprite-editor__canvas${panning ? ' is-panning' : ''}`}
                aria-label="Spritesheet. Click a cell to set the selected frame, drag to pan, scroll to zoom."
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onPointerMove={handlePointerMove}
                onPointerLeave={() => setHover(null)}
                onWheel={handleWheel}
                onContextMenu={handleContextMenu}
              />
            </div>
          </section>

          <div className="sprite-editor__tabs">
            <Tabs tabs={tabItems} activeKey={tab} onChange={setTab} ariaLabel="Sprite sections" />
          </div>

          <div className="sprite-editor__tab-body">
            {tab === 'frames' && (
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
                        title={`Frame ${index + 1} — [${frame?.[0] ?? '?'}, ${frame?.[1] ?? '?'}]`}
                      >
                        <span className="sprite-editor__thumb-num">{index + 1}</span>
                        <FrameThumb image={imageRef.current} frame={frame} tile={tile} />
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
                      <Button
                        size="sm"
                        onClick={sliceCurrentRow}
                        title="Slice all columns on this row"
                      >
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
                        appearance="primary"
                        color="red"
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
                    {framesOutOfRange} frame
                    {spriteData.frames[selectedDirection].length === 1 ? '' : 's'} fall outside the
                    sheet bounds.
                  </p>
                )}
              </section>
            )}

            {tab === 'animations' && (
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
                        onChange={event =>
                          updateAnimation(selectedAnimation, { loop: event.target.checked })
                        }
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
                    {getAnimFrames(spriteData.animations[selectedAnimation], selectedDirection)
                      .length > 0 && (
                      <div
                        style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6 }}
                        aria-label="Animation sequence reorder"
                      >
                        {getAnimFrames(
                          spriteData.animations[selectedAnimation],
                          selectedDirection
                        ).map((fIdx, seqIdx, arr) => (
                          <span
                            key={`${seqIdx}-${fIdx}`}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 2,
                              padding: '2px 6px',
                              borderRadius: 4,
                              background: 'var(--color-bg-elevated)',
                              border: '1px solid var(--color-border-subtle)',
                              fontSize: 11,
                            }}
                          >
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
                              style={{
                                background: 'none',
                                border: 'none',
                                color: 'inherit',
                                cursor: 'pointer',
                              }}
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
                              style={{
                                background: 'none',
                                border: 'none',
                                color: 'inherit',
                                cursor: 'pointer',
                              }}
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
                              style={{
                                background: 'none',
                                border: 'none',
                                color: 'inherit',
                                cursor: 'pointer',
                              }}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="sprite-editor__empty">
                    Pick an animation or create one from the current direction&apos;s frames.
                  </p>
                )}
              </section>
            )}

            {tab === 'states' && (
              <section aria-label="Interaction states">
                {(spriteData.states || []).length === 0 ? (
                  <p className="sprite-editor__empty">This sprite has no interaction states.</p>
                ) : (
                  <>
                    <SelectPicker
                      aria-label="Choose interaction state"
                      data={(spriteData.states || []).map((state, index) => ({
                        label: state.name || `State ${index + 1}`,
                        value: index,
                      }))}
                      value={selectedStateIndex}
                      cleanable={false}
                      onChange={setSelectedStateIndex}
                      block
                    />
                    {spriteData.states[selectedStateIndex] && (
                      <div className="sprite-editor__state-fields">
                        <label>
                          <span>Name</span>
                          <Input
                            value={spriteData.states[selectedStateIndex].name || ''}
                            onChange={e => {
                              const states = [...spriteData.states];
                              states[selectedStateIndex] = {
                                ...states[selectedStateIndex],
                                name: e.target.value,
                              };
                              mut(current => ({ ...current, states }));
                            }}
                          />
                        </label>
                        <label>
                          <span>Next state</span>
                          <Input
                            value={spriteData.states[selectedStateIndex].next || ''}
                            onChange={e => {
                              const states = [...spriteData.states];
                              states[selectedStateIndex] = {
                                ...states[selectedStateIndex],
                                next: e.target.value,
                              };
                              mut(current => ({ ...current, states }));
                            }}
                          />
                        </label>
                        <div className="sprite-editor__row">
                          <Button
                            size="sm"
                            onClick={() => {
                              const states = [...spriteData.states];
                              states[selectedStateIndex] = {
                                ...states[selectedStateIndex],
                                actions: [
                                  ...(states[selectedStateIndex].actions || []),
                                  { type: 'dialogue', dialogue: '' },
                                ],
                              };
                              mut(current => ({ ...current, states }));
                            }}
                          >
                            + Dialogue
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => {
                              const states = [...spriteData.states];
                              states[selectedStateIndex] = {
                                ...states[selectedStateIndex],
                                actions: [
                                  ...(states[selectedStateIndex].actions || []),
                                  { type: 'animate', animate: [] },
                                ],
                              };
                              mut(current => ({ ...current, states }));
                            }}
                          >
                            + Animation
                          </Button>
                          <Button
                            size="sm"
                            appearance="primary"
                            color="red"
                            onClick={() => {
                              const states = spriteData.states.filter(
                                (_, i) => i !== selectedStateIndex
                              );
                              mut(current => ({ ...current, states }));
                              setSelectedStateIndex(Math.max(0, selectedStateIndex - 1));
                            }}
                          >
                            Remove state
                          </Button>
                        </div>
                        {(spriteData.states[selectedStateIndex].actions || []).map(
                          (action, actionIndex) => (
                            <div className="sprite-editor__action" key={actionIndex}>
                              <SelectPicker
                                data={[
                                  { label: 'Dialogue', value: 'dialogue' },
                                  { label: 'Animation', value: 'animate' },
                                  ...(action.type && !['dialogue', 'animate'].includes(action.type)
                                    ? [{ label: `${action.type} (custom)`, value: action.type }]
                                    : []),
                                ]}
                                value={action.type || ''}
                                cleanable={false}
                                onChange={value => {
                                  const states = [...spriteData.states];
                                  const actions = [...(states[selectedStateIndex].actions || [])];
                                  actions[actionIndex] = { ...actions[actionIndex], type: value };
                                  states[selectedStateIndex] = {
                                    ...states[selectedStateIndex],
                                    actions,
                                  };
                                  mut(current => ({ ...current, states }));
                                }}
                                block
                              />
                              {Object.entries(action)
                                .filter(([key]) => key !== 'type')
                                .map(([key, value]) => (
                                  <label key={key}>
                                    <span>{key}</span>
                                    <Input
                                      value={
                                        typeof value === 'string' ? value : JSON.stringify(value)
                                      }
                                      onChange={e => {
                                        const next = e.target.value;
                                        let parsed = next;
                                        if (typeof value !== 'string') {
                                          try {
                                            parsed = JSON.parse(next);
                                          } catch {
                                            parsed = next;
                                          }
                                        }
                                        const states = [...spriteData.states];
                                        const actions = [
                                          ...(states[selectedStateIndex].actions || []),
                                        ];
                                        actions[actionIndex] = {
                                          ...actions[actionIndex],
                                          [key]: parsed,
                                        };
                                        states[selectedStateIndex] = {
                                          ...states[selectedStateIndex],
                                          actions,
                                        };
                                        mut(current => ({ ...current, states }));
                                      }}
                                    />
                                  </label>
                                ))}
                              <Button
                                size="sm"
                                appearance="ghost"
                                onClick={() => {
                                  const states = [...spriteData.states];
                                  states[selectedStateIndex] = {
                                    ...states[selectedStateIndex],
                                    actions: states[selectedStateIndex].actions.filter(
                                      (_, i) => i !== actionIndex
                                    ),
                                  };
                                  mut(current => ({ ...current, states }));
                                }}
                              >
                                Remove action
                              </Button>
                            </div>
                          )
                        )}
                      </div>
                    )}
                  </>
                )}
                <Button
                  size="sm"
                  onClick={() => {
                    const states = [
                      ...(spriteData.states || []),
                      { name: 'new-state', next: '', actions: [] },
                    ];
                    mut(current => ({ ...current, states }));
                    setSelectedStateIndex(states.length - 1);
                  }}
                >
                  Add state
                </Button>
              </section>
            )}

            {tab === 'sprite' && (
              <section aria-label="Sprite properties" className="sprite-editor__props">
                <div className="sprite-editor__props-grid">
                  <label>
                    <span>Type</span>
                    <Input
                      value={spriteData.type || ''}
                      onChange={e => updateSpriteProperty('type', e.target.value)}
                    />
                  </label>
                  <label>
                    <span>Source sheet</span>
                    <Input
                      value={spriteData.src || ''}
                      onChange={e => updateSpriteProperty('src', e.target.value)}
                    />
                  </label>
                  {packageImages.length > 0 && (
                    <label>
                      <span>Pick sheet image</span>
                      <select
                        className="ps-input"
                        value={spriteData.src || ''}
                        onChange={e => updateSpriteProperty('src', e.target.value)}
                      >
                        <option value="">— Choose image —</option>
                        {packageImages.map(imgPath => (
                          <option key={imgPath} value={imgPath}>
                            {imgPath}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    <span>State</span>
                    <Input
                      value={spriteData.state || ''}
                      onChange={e => updateSpriteProperty('state', e.target.value)}
                    />
                  </label>
                  <label>
                    <span>Gender</span>
                    <Input
                      value={spriteData.gender || ''}
                      onChange={e => updateSpriteProperty('gender', e.target.value)}
                    />
                  </label>
                  <label>
                    <span>Sheet width (px)</span>
                    <InputNumber
                      value={sheet[0]}
                      onChange={value =>
                        updateSpriteProperty('sheetSize', [
                          value,
                          spriteData.sheetSize?.[1] || sheet[1],
                        ])
                      }
                    />
                  </label>
                  <label>
                    <span>Sheet height (px)</span>
                    <InputNumber
                      value={sheet[1]}
                      onChange={value =>
                        updateSpriteProperty('sheetSize', [
                          spriteData.sheetSize?.[0] || sheet[0],
                          value,
                        ])
                      }
                    />
                  </label>
                  <label>
                    <span>Cell width (px)</span>
                    <InputNumber
                      min={1}
                      value={tile[0]}
                      onChange={value =>
                        updateSpriteProperty('tileSize', [
                          value,
                          spriteData.tileSize?.[1] || tile[1],
                        ])
                      }
                    />
                  </label>
                  <label>
                    <span>Cell height (px)</span>
                    <InputNumber
                      min={1}
                      value={tile[1]}
                      onChange={value =>
                        updateSpriteProperty('tileSize', [
                          spriteData.tileSize?.[0] || tile[0],
                          value,
                        ])
                      }
                    />
                  </label>
                </div>

                <div
                  className="sprite-editor__row"
                  style={{ marginTop: 8, flexWrap: 'wrap', gap: 6 }}
                  aria-label="2.5HD Sprite Size Presets"
                >
                  <span style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>
                    2.5HD Presets:
                  </span>
                  {[
                    [48, 64, '48×64 Compact'],
                    [64, 96, '64×96 Compact 2.5HD'],
                    [96, 128, '96×128 2.5HD'],
                    [128, 160, '128×160 Boss HD'],
                  ].map(([pw, ph, label]) => (
                    <Button
                      key={label}
                      size="xs"
                      appearance={tile[0] === pw && tile[1] === ph ? 'primary' : 'ghost'}
                      onClick={() => updateSpriteProperty('tileSize', [pw, ph])}
                    >
                      {label}
                    </Button>
                  ))}
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      marginLeft: 6,
                      fontSize: 11,
                    }}
                  >
                    <span>World scale</span>
                    <InputNumber
                      min={0.1}
                      max={4}
                      step={0.1}
                      value={spriteData.worldScale ?? 1}
                      onChange={value => updateSpriteProperty('worldScale', Number(value) || 1)}
                    />
                  </label>
                </div>

                <h4 className="sprite-editor__section-title">
                  Draw offset · {selectedDirection} (X, Y, Z-up)
                </h4>
                <div className="sprite-editor__offsets">
                  {['X', 'Y', 'Z'].map((axis, index) => (
                    <label key={`draw-${axis}`}>
                      <span>{axis}</span>
                      <InputNumber
                        step={0.05}
                        value={spriteData.drawOffset?.[selectedDirection]?.[index] || 0}
                        onChange={value => {
                          const offsets = { ...(spriteData.drawOffset || {}) };
                          const current = [...(offsets[selectedDirection] || [0, 0, 0])];
                          current[index] = value;
                          offsets[selectedDirection] = current;
                          updateSpriteProperty('drawOffset', offsets);
                        }}
                      />
                    </label>
                  ))}
                </div>

                <h4 className="sprite-editor__section-title">Hotspot offset (X, Y, Z-up)</h4>
                <div className="sprite-editor__offsets">
                  {['X', 'Y', 'Z'].map((axis, index) => (
                    <label key={`hot-${axis}`}>
                      <span>{axis}</span>
                      <InputNumber
                        step={0.05}
                        value={spriteData.hotspotOffset?.[index] || 0}
                        onChange={value => {
                          const offset = [...(spriteData.hotspotOffset || [0, 0, 0])];
                          offset[index] = value;
                          updateSpriteProperty('hotspotOffset', offset);
                        }}
                      />
                    </label>
                  ))}
                </div>

                <h4 className="sprite-editor__section-title">Rendering &amp; Interaction</h4>
                <div className="sprite-editor__props-grid">
                  <label>
                    <span>Portrait source</span>
                    <Input
                      value={spriteData.portraitSrc || ''}
                      onChange={e =>
                        updateSpriteProperty('portraitSrc', e.target.value || undefined)
                      }
                      placeholder="e.g. portraits/hero.png"
                    />
                  </label>
                  {packageImages.length > 0 && (
                    <label>
                      <span>Pick portrait image</span>
                      <select
                        className="ps-input"
                        value={spriteData.portraitSrc || ''}
                        onChange={e =>
                          updateSpriteProperty('portraitSrc', e.target.value || undefined)
                        }
                      >
                        <option value="">— None —</option>
                        {packageImages.map(imgPath => (
                          <option key={imgPath} value={imgPath}>
                            {imgPath}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    <span>Layer order</span>
                    <InputNumber
                      step={1}
                      value={spriteData.layerOrder ?? 0}
                      onChange={value => updateSpriteProperty('layerOrder', Number(value) || 0)}
                    />
                  </label>
                  <label>
                    <span>Normal map (2.5D HD)</span>
                    <Input
                      value={spriteData.normalMapSrc || ''}
                      onChange={e =>
                        updateSpriteProperty('normalMapSrc', e.target.value || undefined)
                      }
                      placeholder="e.g. sprites/hero_n.png"
                    />
                  </label>
                  <label>
                    <span>Normal strength</span>
                    <InputNumber
                      min={0}
                      max={2}
                      step={0.1}
                      value={spriteData.normalStrength ?? 1}
                      onChange={value => updateSpriteProperty('normalStrength', Number(value) || 0)}
                    />
                  </label>
                  <label>
                    <span>Emissive map (glow)</span>
                    <Input
                      value={spriteData.emissiveMapSrc || ''}
                      onChange={e =>
                        updateSpriteProperty('emissiveMapSrc', e.target.value || undefined)
                      }
                      placeholder="e.g. sprites/hero_e.png"
                    />
                  </label>
                  <label>
                    <span>Emissive strength</span>
                    <InputNumber
                      min={0}
                      max={4}
                      step={0.1}
                      value={spriteData.emissiveStrength ?? 1}
                      onChange={value =>
                        updateSpriteProperty('emissiveStrength', Number(value) || 0)
                      }
                    />
                  </label>
                  <label>
                    <span>GPU wind sway weight</span>
                    <InputNumber
                      min={0}
                      max={2}
                      step={0.05}
                      value={spriteData.swayWeight ?? 0}
                      onChange={value => updateSpriteProperty('swayWeight', Number(value) || 0)}
                    />
                  </label>
                </div>
                <div
                  className="sprite-editor__row"
                  style={{ marginTop: 8, flexWrap: 'wrap', gap: 12 }}
                >
                  {[
                    ['castShadow', 'Cast shadow', true],
                    ['receiveShadow', 'Receive shadow', true],
                    ['billboard', 'Billboard', true],
                    ['blocking', 'Blocking', false],
                    ['walkable', 'Walkable', false],
                    ['interactable', 'Interactable', true],
                    ['enableSpeech', 'Speech bubble', false],
                  ].map(([key, label, def]) => (
                    <label key={key} className="sprite-editor__inline-check">
                      <input
                        type="checkbox"
                        checked={spriteData[key] !== undefined ? Boolean(spriteData[key]) : def}
                        onChange={e => updateSpriteProperty(key, e.target.checked)}
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>

        {/* ---------- Right: sticky preview ---------- */}
        <aside className="sprite-editor__preview" aria-label="Preview">
          <div className="sprite-editor__preview-stage">
            <canvas
              ref={previewCanvasRef}
              width={192}
              height={192}
              className="sprite-editor__preview-canvas"
              aria-label="Frame preview"
            />
          </div>
          {/* 4-Direction Turntable (N / S / E / W) */}
          <div
            className="sprite-editor__turntable"
            aria-label="4-direction turntable"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              gap: 6,
              marginTop: 8,
            }}
          >
            {['N', 'E', 'S', 'W'].map(dirKey => {
              const dirFrames = spriteData?.directions?.[dirKey] || spriteData?.frames?.[dirKey];
              const anim = selectedAnimation ? spriteData?.animations?.[selectedAnimation] : null;
              const dirOrder = getAnimFrames(anim, dirKey);
              const activeSeqIdx =
                dirOrder.length > 0 ? dirOrder[selectedFrame % dirOrder.length] : selectedFrame;
              const mapped =
                Array.isArray(dirFrames) && dirFrames.length > 0
                  ? dirFrames[activeSeqIdx % dirFrames.length]
                  : null;
              const isCurrent = selectedDirection === dirKey;
              return (
                <button
                  key={dirKey}
                  type="button"
                  onClick={() => setSelectedDirection(dirKey)}
                  style={{
                    border: isCurrent
                      ? '1px solid var(--color-brand-primary)'
                      : '1px solid var(--color-border-subtle)',
                    background: isCurrent
                      ? 'var(--color-brand-primary-muted)'
                      : 'var(--color-bg-elevated)',
                    borderRadius: 6,
                    padding: '4px 6px',
                    fontSize: 11,
                    color: 'var(--color-text-primary)',
                    cursor: 'pointer',
                    textAlign: 'center',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 3,
                  }}
                  title={`Inspect ${DIRECTION_LABEL[dirKey] || dirKey} direction`}
                >
                  <div style={{ fontWeight: 700 }}>{dirKey}</div>
                  {spriteImage && mapped && imageRef.current ? (
                    <div
                      style={{
                        width: 28,
                        height: 28,
                        imageRendering: 'pixelated',
                        backgroundImage: `url(${spriteImage})`,
                        backgroundRepeat: 'no-repeat',
                        backgroundSize: `${
                          ((imageRef.current.naturalWidth || 1) / Math.max(1, tile[0])) * 28
                        }px ${
                          ((imageRef.current.naturalHeight || 1) / Math.max(1, tile[1])) * 28
                        }px`,
                        backgroundPosition: `-${(mapped[0] / Math.max(1, tile[0])) * 28}px -${
                          (mapped[1] / Math.max(1, tile[1])) * 28
                        }px`,
                      }}
                    />
                  ) : (
                    <div style={{ fontSize: 10, color: 'var(--color-text-secondary)' }}>
                      {mapped ? `[${mapped[0]},${mapped[1]}]` : '—'}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
          <div className="sprite-editor__preview-meta">
            <span>
              <strong>{DIRECTION_LABEL[selectedDirection]}</strong> frame{' '}
              {selectedAnimation ? `${selectedAnimation} · ` : ''}
              {(selectedFrame % Math.max(1, animOrder.length)) + 1}/{animOrder.length || 1}
            </span>
            <span>
              [{currentFrame[0]}, {currentFrame[1]}] · {tile[0]}×{tile[1]}
            </span>
          </div>
          <div className="sprite-editor__transport">
            <Button
              size="sm"
              appearance="ghost"
              onClick={() => {
                setIsPlaying(false);
                setSelectedFrame(
                  f => (f - 1 + Math.max(1, animOrder.length)) % Math.max(1, animOrder.length)
                );
              }}
              aria-label="Previous frame"
            >
              <ChevronLeft size={13} aria-hidden="true" />
            </Button>
            <Button size="sm" appearance={isPlaying ? 'primary' : 'default'} onClick={togglePlay}>
              {isPlaying ? (
                <>
                  <Pause size={12} aria-hidden="true" /> Pause
                </>
              ) : (
                <>
                  <Play size={12} aria-hidden="true" /> Play
                </>
              )}
            </Button>
            <Button
              size="sm"
              appearance="ghost"
              onClick={() => {
                setIsPlaying(false);
                setSelectedFrame(f => (f + 1) % Math.max(1, animOrder.length));
              }}
              aria-label="Next frame"
            >
              <ChevronRight size={13} aria-hidden="true" />
            </Button>
          </div>
          <div className="sprite-editor__transport">
            <label className="sprite-editor__inline-check">
              <input
                type="checkbox"
                checked={
                  selectedAnimation &&
                  spriteData?.animations?.[selectedAnimation]?.loop !== undefined
                    ? spriteData.animations[selectedAnimation].loop !== false
                    : loop
                }
                onChange={e => {
                  const nextLoop = e.target.checked;
                  setLoop(nextLoop);
                  if (selectedAnimation) {
                    updateAnimation(selectedAnimation, { loop: nextLoop });
                  }
                }}
              />
              Loop
            </label>
            <label className="sprite-editor__inline-check">
              <input
                type="checkbox"
                checked={onionSkin}
                onChange={e => setOnionSkin(e.target.checked)}
              />
              Onion skin
            </label>
          </div>
          <label className="sprite-editor__speed">
            <span>
              Speed · {animationSpeed}ms ({Math.max(1, Math.round(1000 / animationSpeed))} fps)
            </span>
            <input
              type="range"
              min={50}
              max={1000}
              step={50}
              value={animationSpeed}
              onChange={e => {
                const ms = Number(e.target.value);
                setAnimationSpeed(ms);
                if (selectedAnimation) {
                  updateAnimation(selectedAnimation, {
                    speed: Math.max(1, Math.round(1000 / ms)),
                  });
                }
              }}
            />
          </label>
          <div className="sprite-editor__scrub">
            {animOrder.map((frameIdx, index) => (
              <button
                key={index}
                type="button"
                className={`sprite-editor__scrub-dot${index === selectedFrame ? ' is-active' : ''}`}
                onClick={() => {
                  setIsPlaying(false);
                  setSelectedFrame(index);
                }}
                title={`Go to frame ${index + 1} (sheet frame ${frameIdx + 1})`}
                aria-label={`Frame ${index + 1}`}
              />
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

/**
 * A tiny cropped thumbnail of a frame for the frame strip.
 * @param {{ image: Record<string, any>, frame: any, tile: any }} props - Component props.
 * @returns {JSX.Element}
 */
function FrameThumb({ image, frame, tile }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const size = 40;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, size, size);
    paintChecker(ctx, size, size, 6);
    if (!image || !frame || !tile) return;
    const [tw, th] = tile;
    const rawX = Array.isArray(frame) ? frame[0] : frame?.x;
    const rawY = Array.isArray(frame) ? frame[1] : frame?.y;
    if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return;
    const fit = Math.min(size / tw, size / th);
    const dw = tw * fit;
    const dh = th * fit;
    const srcX = Math.max(0, Math.min(image.naturalWidth - 1, Math.floor(rawX)));
    const srcY = Math.max(0, Math.min(image.naturalHeight - 1, Math.floor(rawY)));
    const srcW = Math.max(1, Math.min(tw, image.naturalWidth - srcX));
    const srcH = Math.max(1, Math.min(th, image.naturalHeight - srcY));
    ctx.drawImage(image, srcX, srcY, srcW, srcH, (size - dw) / 2, (size - dh) / 2, dw, dh);
  }, [image, frame, tile]);
  return <canvas ref={ref} width={40} height={40} aria-hidden="true" />;
}

SpriteEditor.propTypes = {
  content: PropTypes.string,
  onSave: PropTypes.func,
  resolveSpriteImage: PropTypes.func,
  listPackageImages: PropTypes.func,
  tabId: PropTypes.string,
  documentPath: PropTypes.string,
};

FrameThumb.propTypes = {
  image: PropTypes.shape({
    naturalWidth: PropTypes.number,
    naturalHeight: PropTypes.number,
  }),
  frame: PropTypes.oneOfType([
    PropTypes.arrayOf(PropTypes.number),
    PropTypes.shape({
      x: PropTypes.number,
      y: PropTypes.number,
    }),
  ]),
  tile: PropTypes.oneOfType([PropTypes.number, PropTypes.arrayOf(PropTypes.number)]),
};
