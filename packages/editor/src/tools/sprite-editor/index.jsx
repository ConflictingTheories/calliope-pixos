/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – Sprite Editor (canvas view)
 * Spritesheet-frame editor for PixoSpritz sprites:
 * - Viewport-sized canvas with clean pan/zoom/cell-picking (no double-offsetting)
 * - 8-way direction pill bar (S, SW, W, NW, N, NE, E, SE)
 * - Quick Slice Row & Auto-Fill 8 Directions generators
 * - Onion-skinning & step controls in sticky Preview rail
 * - Package image picker for Source sheet
 */

import { useShellSave } from '../../shared/hooks/useShellSave.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Crosshair,
  Eye,
  Film,
  GitBranch,
  Grid,
  Layers,
  Maximize2,
  Pause,
  Play,
  Plus,
  Scissors,
  Settings,
  Trash2,
} from 'lucide-react';
import { Button, InputNumber, Slider, Tabs } from '@pixospritz/ui';
import { keymap } from '../../shell/commands/keymap.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { useToast } from '../../shared/components/Toast.jsx';
import {
  ContextMenu,
  copyTextToClipboard,
  useContextMenu,
} from '../../shared/components/ContextMenu.jsx';
import './sprite-editor.css';

import {
  DIRECTIONS,
  DIRECTION_LABEL,
  clampInt,
  drawFramePreview,
  getAnimFrames,
} from './spritePreviewUtils.js';
import { FrameThumb } from './FrameThumb.jsx';
import { SpriteAnimationsTab } from './SpriteAnimationsTab.jsx';
import { SpriteStatesTab } from './SpriteStatesTab.jsx';
import { SpriteSettingsTab } from './SpriteSettingsTab.jsx';

/**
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
  onRegisterUndoHandler = null,
}) {
  const effectiveTabId = tabId || documentPath;
  const toast = useToast();
  const { menu: ctxMenu, openContextMenu, closeContextMenu } = useContextMenu();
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
  const [imageTick, setImageTick] = useState(0);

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
      historyRef.current = [structuredClone(data)];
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
    trimmed.push(structuredClone(next));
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
    const snap = structuredClone(historyRef.current[historyIndexRef.current]);
    spriteDataRef.current = snap;
    setSpriteData(snap);
    setHistoryIndex(historyIndexRef.current);
    setDirty(true);
    return true;
  }, []);

  const redo = useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return false;
    historyIndexRef.current += 1;
    const snap = structuredClone(historyRef.current[historyIndexRef.current]);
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

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: spriteData?.type ? `Sprite: ${spriteData.type}` : 'Sprite Editor',
    canUndo: historyIndex > 0,
    canRedo: historyIndex >= 0 && historyIndex < historyLength - 1,
    undoLabel: historyIndex > 0 ? 'Sprite edit' : null,
    redoLabel: historyIndex >= 0 && historyIndex < historyLength - 1 ? 'Sprite edit' : null,
    undo: () => undoRef.current?.(),
    redo: () => redoRef.current?.(),
  });

  useEffect(() => {
    if (typeof onRegisterUndoHandler === 'function') return undefined;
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
  }, [onRegisterUndoHandler]);

  // ---- sheet rendering (DPR-aware viewport-sized canvas) ------------
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapperRef.current;
    if (!canvas || !spriteData) return;

    const w = Math.max(1, wrap?.clientWidth || canvas.clientWidth || 400);
    const h = Math.max(1, wrap?.clientHeight || canvas.clientHeight || 240);
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const backingW = Math.round(w * dpr);
    const backingH = Math.round(h * dpr);
    if (canvas.width !== backingW) canvas.width = backingW;
    if (canvas.height !== backingH) canvas.height = backingH;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    ctx.save();
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.zoom, camera.zoom);

    // Sheet backdrop & border
    ctx.fillStyle = 'rgba(12, 16, 28, 0.45)';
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
    ctx.strokeStyle = 'rgba(54,206,240,0.9)';
    ctx.lineWidth = 2 / camera.zoom;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(tile[0] * 0.6, 0);
    ctx.moveTo(0, 0);
    ctx.lineTo(0, tile[1] * 0.6);
    ctx.stroke();

    // Frame rectangles: draw unselected first, selected last so active frame is never occluded
    const currentIndex = animOrder[selectedFrame];
    const drawFrameBox = (frame, index, selected) => {
      if (!Array.isArray(frame) || frame.length < 2) return;
      const [x, y] = frame;
      const outOfBounds = x < 0 || y < 0 || x + tile[0] > sheet[0] || y + tile[1] > sheet[1];
      if (selected) {
        ctx.fillStyle = outOfBounds ? 'rgba(239, 68, 68, 0.18)' : 'rgba(54, 206, 240, 0.16)';
        ctx.fillRect(x, y, tile[0], tile[1]);
      }
      ctx.strokeStyle = outOfBounds ? '#ef4444' : selected ? '#36cef0' : 'rgba(82, 214, 141, 0.85)';
      ctx.lineWidth = (selected ? 2.5 : 1) / camera.zoom;
      ctx.strokeRect(x, y, tile[0], tile[1]);
    };

    frameList.forEach((frame, index) => {
      const selected = index === currentIndex || (frameList.length === 1 && selectedFrame === 0);
      if (!selected) drawFrameBox(frame, index, false);
    });
    frameList.forEach((frame, index) => {
      const selected = index === currentIndex || (frameList.length === 1 && selectedFrame === 0);
      if (selected) drawFrameBox(frame, index, true);
    });

    if (hover) {
      ctx.strokeStyle = 'rgba(124,198,255,0.95)';
      ctx.lineWidth = 1.5 / camera.zoom;
      ctx.strokeRect(hover.x, hover.y, tile[0], tile[1]);
    }
    ctx.restore();

    // Draw crisp fixed-size screen-space frame number badges so zoom never balloons labels
    ctx.font = '600 10px Inter, system-ui, sans-serif';
    ctx.textBaseline = 'top';
    frameList.forEach((frame, index) => {
      if (!Array.isArray(frame) || frame.length < 2) return;
      const [x, y] = frame;
      const selected = index === currentIndex || (frameList.length === 1 && selectedFrame === 0);
      const sx = camera.x + x * camera.zoom + 3;
      const sy = camera.y + y * camera.zoom + 3;
      if (sx < -24 || sy < -16 || sx > w + 4 || sy > h + 4) return;
      const label = String(index + 1);
      const twPx = Math.max(12, ctx.measureText(label).width + 6);
      ctx.fillStyle = selected ? '#0c101c' : 'rgba(12, 16, 28, 0.78)';
      ctx.fillRect(sx - 2, sy - 1, twPx, 13);
      ctx.fillStyle = selected ? '#36cef0' : '#f2f5fc';
      ctx.fillText(label, sx + 1, sy + 1);
    });
  }, [
    spriteData,
    spriteImage,
    imageTick,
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
    imageTick,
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
  }, [sheet]);

  useEffect(() => {
    fitCamera();
    const wrap = wrapperRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => fitCamera());
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [fitCamera, spriteImage]);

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
  }, [spriteImage]);

  const handleContextMenu = event => {
    const cell = cellFromEvent(event);
    openContextMenu(event, { kind: 'sheet', cell });
  };

  const moveFrameInDirection = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= frameList.length) return;
    mut(current => {
      const frames = { ...current.frames };
      const list = [...(frames[selectedDirection] || [])];
      const [item] = list.splice(index, 1);
      list.splice(target, 0, item);
      frames[selectedDirection] = list;
      return { ...current, frames };
    });
    setSelectedFrame(target);
  };

  const appendCellAsFrame = cell => {
    if (!cell) return;
    mut(current => {
      const frames = { ...current.frames };
      const list = [...(frames[selectedDirection] || []), [cell.rawX, cell.rawY]];
      frames[selectedDirection] = list;
      return { ...current, frames };
    });
    setSelectedFrame(frameList.length);
  };

  const sliceRowAtY = (rowY, dir = selectedDirection) => {
    const cols = Math.max(1, Math.floor(sheet[0] / tile[0]));
    const sliced = Array.from({ length: cols }, (_, c) => [c * tile[0], rowY]);
    mut(current => ({
      ...current,
      frames: { ...current.frames, [dir]: sliced },
    }));
    setSelectedDirection(dir);
    setSelectedFrame(0);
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
        toast.success(`Saved ${spriteData.type || 'sprite'}`);
      } catch (err) {
        const msg = err?.message || 'Failed to save sprite.';
        setError(msg);
        toast.error(msg);
      }
    }
  }, [onSave, spriteData, toast]);

  useEffect(() => {
    if (!effectiveTabId) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', { detail: { path: effectiveTabId, dirty } })
    );
  }, [effectiveTabId, dirty]);

  useShellSave(effectiveTabId, () => (dirty ? handleSave() : undefined));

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
            variant="ghost"
            onClick={undo}
            disabled={historyIndex <= 0}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
          >
            Undo
          </Button>
          <Button
            size="sm"
            variant="ghost"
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
          <Button variant="primary" size="sm" onClick={handleSave} disabled={!dirty}>
            Save sprite
          </Button>
        </div>
      </header>

      <div className="ps-sprite-editor__status-strip">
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
                      onContextMenu={e => openContextMenu(e, { kind: 'direction', dir, count })}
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
                  variant="ghost"
                  onClick={() => setCamera(c => ({ ...c, zoom: Math.max(0.5, c.zoom - 0.5) }))}
                  aria-label="Zoom out"
                >
                  −
                </Button>
                <span className="sprite-editor__zoom-level">{camera.zoom.toFixed(1)}×</span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setCamera(c => ({ ...c, zoom: Math.min(12, c.zoom + 0.5) }))}
                  aria-label="Zoom in"
                >
                  +
                </Button>
                <Button size="sm" variant="ghost" onClick={fitCamera}>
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
                onPointerCancel={cancelPan}
                onPointerMove={handlePointerMove}
                onPointerLeave={() => setHover(null)}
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
                        onContextMenu={e => openContextMenu(e, { kind: 'frame', index, frame })}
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
                    {framesOutOfRange} frame
                    {spriteData.frames[selectedDirection].length === 1 ? '' : 's'} fall outside the
                    sheet bounds.
                  </p>
                )}
              </section>
            )}

            {tab === 'animations' && (
              <SpriteAnimationsTab
                spriteData={spriteData}
                selectedAnimation={selectedAnimation}
                setSelectedAnimation={setSelectedAnimation}
                selectedDirection={selectedDirection}
                frameList={frameList}
                addAnimation={addAnimation}
                removeAnimation={removeAnimation}
                updateAnimation={updateAnimation}
                updateAnimationFrames={updateAnimationFrames}
                setSelectedFrame={setSelectedFrame}
                setIsPlaying={setIsPlaying}
              />
            )}

            {tab === 'states' && (
              <SpriteStatesTab
                spriteData={spriteData}
                selectedStateIndex={selectedStateIndex}
                setSelectedStateIndex={setSelectedStateIndex}
                mut={mut}
              />
            )}

            {tab === 'sprite' && (
              <SpriteSettingsTab
                spriteData={spriteData}
                packageImages={packageImages}
                sheet={sheet}
                selectedDirection={selectedDirection}
                tile={tile}
                updateSpriteProperty={updateSpriteProperty}
              />
            )}
          </div>
        </div>

        {/* ---------- Right: always-visible sticky preview rail ---------- */}
        <aside className="sprite-editor__preview" aria-label="Preview">
          <div className="sprite-editor__preview-stage">
            <canvas
              ref={previewCanvasRef}
              width={192}
              height={192}
              data-logical-size="192"
              className="sprite-editor__preview-canvas"
              aria-label="Frame preview"
            />
          </div>
          {/* 4-Direction Turntable (N / S / E / W) — aspect-preserving FrameThumb */}
          <div
            className="sprite-editor__turntable ps-sprite-editor__dir-grid"
            aria-label="4-direction turntable"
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
                  className={`ps-sprite-editor__dir-btn${isCurrent ? ' is-current' : ''}`}
                  title={`Inspect ${DIRECTION_LABEL[dirKey] || dirKey} direction`}
                >
                  <div className="ps-sprite-editor__dir-name">{dirKey}</div>
                  {spriteImage && mapped && imageRef.current ? (
                    <FrameThumb image={imageRef.current} frame={mapped} tile={tile} size={28} />
                  ) : (
                    <div className="ps-sprite-editor__dir-meta">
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
              variant="ghost"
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
            <Button size="sm" variant={isPlaying ? 'primary' : 'secondary'} onClick={togglePlay}>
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
              variant="ghost"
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
          <div className="sprite-editor__speed">
            <Slider
              label="Playback Speed"
              min={1}
              max={30}
              step={1}
              defaultValue={8}
              value={Math.max(1, Math.min(30, Math.round(1000 / Math.max(1, animationSpeed))))}
              formatValue={fps => `${fps} fps (${Math.round(1000 / fps)}ms)`}
              ariaLabel="Animation speed in frames per second"
              onChange={nextFps => {
                const fps = Math.max(1, Math.min(30, Math.round(nextFps)));
                const ms = Math.max(33, Math.round(1000 / fps));
                setAnimationSpeed(ms);
                if (selectedAnimation) {
                  updateAnimation(selectedAnimation, { speed: fps });
                }
              }}
            />
          </div>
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

      {ctxMenu?.data &&
        (() => {
          const data = ctxMenu.data;
          if (data.kind === 'sheet') {
            const { cell } = data;
            const col = cell ? Math.floor(cell.rawX / tile[0]) : null;
            const row = cell ? Math.floor(cell.rawY / tile[1]) : null;
            return (
              <ContextMenu
                x={ctxMenu.x}
                y={ctxMenu.y}
                ariaLabel="Spritesheet actions"
                header={{
                  title: cell ? `Cell (${col}, ${row})` : 'Spritesheet',
                  subtitle: cell ? `[${cell.rawX}, ${cell.rawY}] px` : `${sheet[0]}×${sheet[1]} px`,
                  badge: selectedDirection,
                  icon: <Grid size={13} />,
                }}
                info={[
                  {
                    label: 'Active Frame',
                    value: `#${selectedFrame + 1} of ${frameList.length || 1}`,
                  },
                  { label: 'Tile Size', value: `${tile[0]}×${tile[1]}px` },
                  { label: 'Zoom', value: `${camera.zoom.toFixed(1)}×` },
                ]}
                items={[
                  {
                    id: 'set-frame',
                    label: `Set Frame #${selectedFrame + 1} Here`,
                    icon: <Crosshair size={13} />,
                    hidden: !cell,
                    onClick: () => setFramePosition(selectedFrame, cell.rawX, cell.rawY),
                  },
                  {
                    id: 'append-frame',
                    label: 'Append Cell as New Frame',
                    icon: <Plus size={13} />,
                    hidden: !cell,
                    onClick: () => appendCellAsFrame(cell),
                  },
                  {
                    id: 'slice-row',
                    label: cell ? `Slice Entire Row ${row}` : 'Slice Current Row',
                    icon: <Scissors size={13} />,
                    onClick: () => (cell ? sliceRowAtY(cell.rawY) : sliceCurrentRow()),
                  },
                  {
                    id: 'autofill-8',
                    label: 'Auto-Fill All 8 Directions',
                    icon: <Layers size={13} />,
                    onClick: autoFill8Directions,
                  },
                  { type: 'separator' },
                  {
                    id: 'copy-cell',
                    label: cell ? `Copy Coords [${cell.rawX}, ${cell.rawY}]` : 'Copy Sheet Size',
                    icon: <Copy size={13} />,
                    onClick: () =>
                      copyTextToClipboard(
                        cell ? `[${cell.rawX}, ${cell.rawY}]` : `${sheet[0]}x${sheet[1]}`,
                        toast,
                        'Copied coordinates'
                      ),
                  },
                  { type: 'separator' },
                  {
                    id: 'toggle-play',
                    label: isPlaying ? 'Pause Preview' : 'Play Preview',
                    icon: isPlaying ? <Pause size={13} /> : <Play size={13} />,
                    shortcut: 'Space',
                    onClick: togglePlay,
                  },
                  {
                    id: 'toggle-onion',
                    label: 'Onion Skinning',
                    icon: <Eye size={13} />,
                    active: onionSkin,
                    onClick: () => setOnionSkin(v => !v),
                  },
                  {
                    id: 'fit-camera',
                    label: 'Fit Sheet to View',
                    icon: <Maximize2 size={13} />,
                    onClick: fitCamera,
                  },
                ]}
                onClose={closeContextMenu}
              />
            );
          }
          if (data.kind === 'frame') {
            const { index, frame } = data;
            const coords = Array.isArray(frame) ? `[${frame[0]}, ${frame[1]}]` : '[0, 0]';
            const outOfBounds =
              !Array.isArray(frame) ||
              frame[0] < 0 ||
              frame[1] < 0 ||
              frame[0] + tile[0] > sheet[0] ||
              frame[1] + tile[1] > sheet[1];
            return (
              <ContextMenu
                x={ctxMenu.x}
                y={ctxMenu.y}
                ariaLabel={`Frame ${index + 1} actions`}
                header={{
                  title: `Frame #${index + 1}`,
                  subtitle: coords,
                  badge: outOfBounds ? 'Out of bounds' : selectedDirection,
                  icon: <Film size={13} />,
                }}
                info={[
                  {
                    label: 'Direction',
                    value: DIRECTION_LABEL[selectedDirection] || selectedDirection,
                  },
                  {
                    label: 'Cell',
                    value: `(${Math.floor((frame?.[0] || 0) / tile[0])}, ${Math.floor((frame?.[1] || 0) / tile[1])})`,
                  },
                ]}
                items={[
                  {
                    id: 'select-frame',
                    label: 'Select Frame',
                    icon: <Crosshair size={13} />,
                    onClick: () => {
                      setSelectedFrame(index);
                      setIsPlaying(false);
                    },
                  },
                  {
                    id: 'dup-frame',
                    label: 'Duplicate Frame',
                    icon: <Copy size={13} />,
                    onClick: () => {
                      setSelectedFrame(index);
                      mut(current => {
                        const frames = { ...current.frames };
                        const list = [...(frames[selectedDirection] || [])];
                        list.splice(index + 1, 0, [...(list[index] || [0, 0])]);
                        frames[selectedDirection] = list;
                        return { ...current, frames };
                      });
                      setSelectedFrame(index + 1);
                    },
                  },
                  {
                    id: 'move-left',
                    label: 'Move Frame Left',
                    icon: <ArrowLeft size={13} />,
                    disabled: index <= 0,
                    onClick: () => moveFrameInDirection(index, -1),
                  },
                  {
                    id: 'move-right',
                    label: 'Move Frame Right',
                    icon: <ArrowRight size={13} />,
                    disabled: index >= frameList.length - 1,
                    onClick: () => moveFrameInDirection(index, 1),
                  },
                  { type: 'separator' },
                  {
                    id: 'copy-coords',
                    label: `Copy Coords ${coords}`,
                    icon: <Copy size={13} />,
                    onClick: () => copyTextToClipboard(coords, toast, `Copied ${coords}`),
                  },
                  { type: 'separator' },
                  {
                    id: 'remove-frame',
                    label: 'Remove Frame',
                    icon: <Trash2 size={13} />,
                    shortcut: 'Del',
                    danger: true,
                    disabled: frameList.length <= 1,
                    onClick: () => {
                      mut(current => {
                        const frames = { ...current.frames };
                        frames[selectedDirection] = (frames[selectedDirection] || []).filter(
                          (_, i) => i !== index
                        );
                        return { ...current, frames };
                      });
                      setSelectedFrame(Math.max(0, Math.min(selectedFrame, frameList.length - 2)));
                    },
                  },
                ]}
                onClose={closeContextMenu}
              />
            );
          }
          if (data.kind === 'direction') {
            const { dir, count } = data;
            return (
              <ContextMenu
                x={ctxMenu.x}
                y={ctxMenu.y}
                ariaLabel={`${dir} direction actions`}
                header={{
                  title: `${DIRECTION_LABEL[dir] || dir} (${dir})`,
                  badge: `${count} frames`,
                  icon: <Layers size={13} />,
                }}
                items={[
                  {
                    id: 'select-dir',
                    label: `Inspect ${DIRECTION_LABEL[dir] || dir}`,
                    icon: <Eye size={13} />,
                    onClick: () => {
                      setSelectedDirection(dir);
                      setSelectedFrame(0);
                      setIsPlaying(false);
                    },
                  },
                  {
                    id: 'slice-dir',
                    label: `Slice Row for ${dir}`,
                    icon: <Scissors size={13} />,
                    onClick: () => {
                      const rIdx = Math.max(0, DIRECTIONS.indexOf(dir));
                      sliceRowAtY(rIdx * tile[1], dir);
                    },
                  },
                  {
                    id: 'autofill-all',
                    label: 'Auto-Fill All 8 Directions',
                    icon: <Layers size={13} />,
                    onClick: autoFill8Directions,
                  },
                  { type: 'separator' },
                  {
                    id: 'clear-dir',
                    label: `Clear ${dir} Frames`,
                    icon: <Trash2 size={13} />,
                    danger: true,
                    disabled: count === 0,
                    onClick: () => {
                      mut(current => ({
                        ...current,
                        frames: { ...current.frames, [dir]: [] },
                      }));
                      if (selectedDirection === dir) setSelectedFrame(0);
                    },
                  },
                ]}
                onClose={closeContextMenu}
              />
            );
          }
          return null;
        })()}
    </div>
  );
}
