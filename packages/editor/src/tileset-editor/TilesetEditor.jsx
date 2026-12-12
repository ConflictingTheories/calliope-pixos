/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – Tileset Editor
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Maps texture names to cells in an atlas. The sheet is drawn at its
 * natural resolution with a pixel-snapped grid; the user assigns a cell
 * by clicking (with the selected texture), by dragging a rectangle, or
 * by entering column/row. The same Y axis (row-down) is used everywhere
 * here, matching the engine's atlas lookup, so nothing inverts.
 *
 * Layout (tabbed, so nothing is buried under scroll):
 *   • Sheet   — the atlas canvas + zoom + status / validation strip.
 *   • Textures— searchable mapping list + swatch-picker workflow.
 *   • Setup   — tileset identity, atlas source, cell metrics, image picker.
 *
 * UX notes:
 *  - The image is loaded for real; sheet size falls back to the image's
 *    natural size instead of a guessed 512×512.
 *  - A click assigns, a drag paints every cell in the rectangle, and each
 *    mapping can be placed by clicking "Place" then a cell.
 *  - Invalid mappings (outside the sheet, duplicate cells, non-integer
 *    coordinates) are flagged inline with a dedicated Issues tab.
 *  - Changes are tracked, so Save communicates when there is work.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { Button, Input, InputNumber, Tabs } from '../ui';
import TilesetSiblingSwitcher from '../shared/components/TilesetSiblingSwitcher.jsx';
import { keymap } from '../shell/commands/keymap.js';
import { useToolUndoRegistration } from '../shared/hooks/useToolUndoRegistration.js';
import {
  buildTileTriangles,
  trianglesBounds,
  makeIsoCamera,
  paintTileTriangles,
} from './tileGeometry.js';
import './tileset-editor.css';

const clamp = (value, min, max) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.trunc(n)));
};

/** "3 layers · FLOOR, WALL" — a compact summary of a tile's geometry stack. */
function tileLayersLabel(tileDef) {
  if (!Array.isArray(tileDef)) return '';
  const names = [];
  for (let i = 0; i < tileDef.length; i += 3) if (tileDef[i]) names.push(tileDef[i]);
  const n = names.length;
  return `${n} layer${n === 1 ? '' : 's'} \u00b7 ${names.join(', ')}`;
}

const CHECKER_DARK = '#1b1f2a';
const CHECKER_LIGHT = '#232a38';

/** Draw the transparency checkerboard in device pixels. */
function paintChecker(ctx, width, height, cell = 8) {
  for (let y = 0; y < height; y += cell) {
    for (let x = 0; x < width; x += cell) {
      ctx.fillStyle = (x / cell + y / cell) % 2 === 0 ? CHECKER_DARK : CHECKER_LIGHT;
      ctx.fillRect(x, y, cell, cell);
    }
  }
}

export default function TilesetEditor({
  content,
  documentPath = null,
  images = [],
  onSave,
  tiles = null,
  geometry = null,
  textureUsage = null,
  siblingLinks = null,
  onOpenSibling = null,
  onRegisterUndoHandler = null,
}) {
  const [data, setData] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [selectedTexture, setSelectedTexture] = useState('');
  const [tab, setTab] = useState('sheet');
  const [zoom, setZoom] = useState(2);
  const [hoverCell, setHoverCell] = useState(null);
  const [dragRect, setDragRect] = useState(null); // {c0,r0,c1,r1}
  const [filter, setFilter] = useState('');
  const [naturalSize, setNaturalSize] = useState(null);
  const [showLabels, setShowLabels] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [pip, setPip] = useState(false); // zoom-to-cursor magnifier
  // Which tile's real geometry the 3D preview shows (a texture may be used by
  // several tiles); reset per texture selection.
  const [tileSelection, setTileSelection] = useState('');
  const [layerSelection, setLayerSelection] = useState('');

  // A different texture selects a different tile; clear any manual pick.
  useEffect(() => {
    setTileSelection('');
  }, [selectedTexture]);
  const canvasRef = useRef(null);
  const imageRef = useRef(null); // decoded HTMLImageElement
  const dragRef = useRef(null);
  const wrapRef = useRef(null);
  const rootRef = useRef(null);

  // Parse the document
  useEffect(() => {
    try {
      const parsed = JSON.parse(content || '{}');
      parsed.textures &&= { ...parsed.textures };
      parsed.textures ||= {};
      setData(parsed);
      setHistory([JSON.parse(JSON.stringify(parsed))]);
      setHistoryIndex(0);
      setSelectedTexture(Object.keys(parsed.textures)[0] || '');
      setLayerSelection('');
      setError('');
      setSaveError('');
      setDirty(false);
    } catch (cause) {
      setData(null);
      setError(`Invalid tileset JSON: ${cause.message}`);
    }
  }, [content]);

  const commitData = useCallback(
    updater => {
      setData(current => {
        if (!current) return current;
        const next = typeof updater === 'function' ? updater(current) : updater;
        if (!next) return current;
        setHistory(prev => {
          const trimmed = prev.slice(0, historyIndex + 1);
          const updated = [...trimmed, JSON.parse(JSON.stringify(next))].slice(-40);
          setHistoryIndex(updated.length - 1);
          return updated;
        });
        return next;
      });
      setDirty(true);
    },
    [historyIndex]
  );

  const undo = useCallback(() => {
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    setData(JSON.parse(JSON.stringify(history[nextIdx])));
    setHistoryIndex(nextIdx);
    setDirty(true);
  }, [history, historyIndex]);

  const redo = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    setData(JSON.parse(JSON.stringify(history[nextIdx])));
    setHistoryIndex(nextIdx);
    setDirty(true);
  }, [history, historyIndex]);

  const undoRef = useRef(null);
  const redoRef = useRef(null);
  undoRef.current = undo;
  redoRef.current = redo;

  const undoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, historyIndex) }, (_, i) => ({
        id: `tileset_u_${historyIndex - i}`,
        label: `Tileset edit #${historyIndex - i}`,
      })),
    [historyIndex]
  );
  const redoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, history.length - 1 - historyIndex) }, (_, i) => ({
        id: `tileset_r_${historyIndex + 1 + i}`,
        label: `Tileset edit #${historyIndex + 1 + i}`,
      })),
    [history.length, historyIndex]
  );

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: 'Tileset Editor',
    canUndo: historyIndex > 0,
    canRedo: historyIndex < history.length - 1,
    undoLabel: historyIndex > 0 ? 'Tileset edit' : null,
    redoLabel: historyIndex < history.length - 1 ? 'Tileset edit' : null,
    undoEntries,
    redoEntries,
    undo,
    redo,
  });

  useEffect(() => {
    if (typeof onRegisterUndoHandler === 'function') return undefined;
    const isActive = () => Boolean(rootRef.current?.offsetParent);
    const offs = [
      keymap.register('tileset.undo', 'ctrl+z', () => undoRef.current?.(), { when: isActive }),
      keymap.register('tileset.redo', 'ctrl+shift+z', () => redoRef.current?.(), {
        when: isActive,
      }),
      keymap.register('tileset.redo-alt', 'ctrl+y', () => redoRef.current?.(), { when: isActive }),
    ];
    return () => offs.forEach(off => off());
  }, [onRegisterUndoHandler]);

  // Locate the atlas image asset from the package's image list.
  const imageAsset = useMemo(() => {
    if (!data?.src) return null;
    const src = String(data.src);
    const target = src.replace(/^.*\//, '');
    return (
      images.find(asset => asset.path === src) ||
      images.find(asset => asset.name === target) ||
      null
    );
  }, [data?.src, images]);

  useEffect(() => {
    if (!imageAsset?.uri) {
      imageRef.current = null;
      setNaturalSize(null);
      return undefined;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      imageRef.current = img;
      setNaturalSize([img.naturalWidth, img.naturalHeight]);
      // Re-render once the image is ready with the correct natural size.
      setData(current => (current ? { ...current } : current));
    };
    img.onerror = () => {
      if (!cancelled)
        setSaveError(`Atlas image could not be decoded: ${imageAsset.path || data?.src}`);
    };
    img.src = imageAsset.uri;
    return () => {
      cancelled = true;
      imageRef.current = null;
    };
  }, [imageAsset?.uri, imageAsset?.path, data?.src]);

  const tileSize = Math.max(1, Math.trunc(Number(data?.tileSize)) || 16);
  const sheetW = Math.max(1, Number(data?.sheetSize?.[0]) || naturalSize?.[0] || 0 || tileSize);
  const sheetH = Math.max(1, Number(data?.sheetSize?.[1]) || naturalSize?.[1] || 0 || tileSize);
  const cols = Math.max(1, Math.floor(sheetW / tileSize));
  const rows = Math.max(1, Math.floor(sheetH / tileSize));

  const textures = data?.textures || {};
  const textureNames = useMemo(() => Object.keys(textures), [textures]);

  // Which tiles.json entries reference the selected texture (a texture is
  // often shared by many tiles, so the 3D preview offers a picker).
  const tilesUsingTexture = useMemo(() => {
    if (!tiles) return [];
    return Object.keys(tiles).filter(name => {
      const def = tiles[name];
      if (!Array.isArray(def)) return false;
      for (let i = 1; i < def.length; i += 3) if (def[i] === selectedTexture) return true;
      return false;
    });
  }, [tiles, selectedTexture]);

  // Validation computed once per change: duplicates + out-of-range + malformed.
  const diagnostics = useMemo(() => {
    const seen = new Map();
    const duplicate = new Set();
    const invalid = new Set();
    const malformed = new Set();
    for (const [name, pos] of Object.entries(textures)) {
      if (
        !Array.isArray(pos) ||
        pos.length < 2 ||
        !Number.isInteger(pos[0]) ||
        !Number.isInteger(pos[1])
      ) {
        malformed.add(name);
        continue;
      }
      if (pos[0] < 0 || pos[1] < 0 || pos[0] >= cols || pos[1] >= rows) invalid.add(name);
      const key = `${pos[0]},${pos[1]}`;
      if (seen.has(key)) {
        duplicate.add(name);
        duplicate.add(seen.get(key));
      } else {
        seen.set(key, name);
      }
    }
    return { duplicate, invalid, malformed };
  }, [textures, cols, rows]);

  const issueCount =
    diagnostics.duplicate.size + diagnostics.invalid.size + diagnostics.malformed.size;

  // Draw the sheet + grid + mapping overlays.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !data) return;
    const pxW = Math.max(1, Math.round(sheetW * zoom));
    const pxH = Math.max(1, Math.round(sheetH * zoom));
    canvas.width = pxW;
    canvas.height = pxH;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, pxW, pxH);
    paintChecker(ctx, pxW, pxH);

    const img = imageRef.current;
    if (img) ctx.drawImage(img, 0, 0, pxW, pxH);

    // Grid
    if (zoom >= 1) {
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 1;
      for (let c = 0; c <= cols; c++) {
        const x = Math.round(c * tileSize * zoom) + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, pxH);
        ctx.stroke();
      }
      for (let r = 0; r <= rows; r++) {
        const y = Math.round(r * tileSize * zoom) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(pxW, y);
        ctx.stroke();
      }
    }

    // Mappings
    const size = tileSize * zoom;
    for (const [name, pos] of Object.entries(textures)) {
      if (!Array.isArray(pos)) continue;
      const [c, r] = pos;
      const x = Number(c) * size;
      const y = Number(r) * size;
      const selected = name === selectedTexture;
      if (diagnostics.duplicate.has(name)) ctx.strokeStyle = '#fbbf24';
      else if (diagnostics.invalid.has(name) || diagnostics.malformed.has(name))
        ctx.strokeStyle = '#f87171';
      else ctx.strokeStyle = selected ? '#4ecdc4' : 'rgba(80,220,180,0.75)';
      ctx.lineWidth = selected ? 2 : 1;
      ctx.strokeRect(x + 1, y + 1, size - 2, size - 2);
      if (showLabels && size >= 22) {
        ctx.fillStyle = selected ? '#4ecdc4' : 'rgba(209,250,229,0.92)';
        ctx.font = `${Math.max(9, Math.min(12, size / 3))}px system-ui, sans-serif`;
        ctx.fillText(name, x + 3, y + Math.min(size - 3, 12));
      }
    }

    // Hovered / dragged rectangle
    const paintRect = dragRect
      ? {
          c0: Math.min(dragRect.c0, dragRect.c1),
          c1: Math.max(dragRect.c0, dragRect.c1),
          r0: Math.min(dragRect.r0, dragRect.r1),
          r1: Math.max(dragRect.r0, dragRect.r1),
        }
      : hoverCell
        ? { c0: hoverCell[0], c1: hoverCell[0], r0: hoverCell[1], r1: hoverCell[1] }
        : null;
    if (paintRect) {
      ctx.fillStyle = 'rgba(78,205,196,0.22)';
      ctx.strokeStyle = '#4ecdc4';
      ctx.lineWidth = 1;
      const x = paintRect.c0 * size;
      const y = paintRect.r0 * size;
      const w = (paintRect.c1 - paintRect.c0 + 1) * size;
      const h = (paintRect.r1 - paintRect.r0 + 1) * size;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
  }, [
    data,
    zoom,
    sheetW,
    sheetH,
    tileSize,
    cols,
    rows,
    selectedTexture,
    hoverCell,
    dragRect,
    textures,
    diagnostics,
    showLabels,
  ]);

  // ---- mutation helpers --------------------------------------------
  const patch = useCallback(
    partial => {
      commitData(current => (current ? { ...current, ...partial } : current));
    },
    [commitData]
  );

  const uniqueName = useCallback((base, map) => {
    let index = Object.keys(map).length + 1;
    let name = base || `TEXTURE_${index}`;
    while (name in map) name = `${base || 'TEXTURE'}_${++index}`;
    return name;
  }, []);

  const assign = useCallback(
    (c0, r0, c1, r1) => {
      if (!selectedTexture) return;
      const minC = Math.max(0, Math.min(c0, c1));
      const maxC = Math.min(cols - 1, Math.max(c0, c1));
      const minR = Math.max(0, Math.min(r0, r1));
      const maxR = Math.min(rows - 1, Math.max(r0, r1));
      if (minC > maxC || minR > maxR) return;
      commitData(current => {
        if (!current) return current;
        const next = { ...current.textures };
        if (minC === maxC && minR === maxR) {
          next[selectedTexture] = [minC, minR];
        } else {
          // Rectangle: fill with auto-named cells; for a 1×n / n×1 strip keep
          // the prefix obvious so it is easy to recognize later.
          for (let r = minR; r <= maxR; r++) {
            for (let c = minC; c <= maxC; c++) {
              const base = `${selectedTexture}_${c}_${r}`;
              let name = base;
              let index = 1;
              while (name in next) name = `${base}_${++index}`;
              next[name] = [c, r];
            }
          }
        }
        return { ...current, textures: next };
      });
      setPlacing(false);
    },
    [selectedTexture, cols, rows, commitData]
  );

  const setTextureCoordinate = (name, axis, value) => {
    commitData(current => {
      if (!current?.textures?.[name]) return current;
      const pos = [...current.textures[name]];
      pos[axis] = clamp(value, 0, (axis === 0 ? cols : rows) - 1);
      return {
        ...current,
        textures: { ...current.textures, [name]: pos },
      };
    });
  };

  const renameTexture = (from, raw) => {
    const clean = String(raw || '').trim();
    if (!clean || clean === from) return;
    if (data?.textures && clean in data.textures) {
      setSaveError(`Texture "${clean}" already exists.`);
      return;
    }
    setSaveError('');
    commitData(current => {
      if (!current?.textures?.[from] || clean in current.textures) return current;
      const next = { ...current.textures };
      next[clean] = next[from];
      delete next[from];
      const nextAnimations = current.animations
        ? Object.fromEntries(
            Object.entries(current.animations).map(([animKey, animVal]) => {
              if (Array.isArray(animVal)) {
                return [animKey, animVal.map(t => (t === from ? clean : t))];
              }
              return [animKey, animVal];
            })
          )
        : current.animations;
      return {
        ...current,
        textures: next,
        ...(nextAnimations ? { animations: nextAnimations } : {}),
      };
    });
    setSelectedTexture(clean);
  };

  const removeTexture = name => {
    commitData(current => {
      if (!current?.textures?.[name]) return current;
      const next = { ...current.textures };
      delete next[name];
      return { ...current, textures: next };
    });
    setSelectedTexture(prev => (prev === name ? '' : prev));
  };

  const duplicateTexture = name => {
    const pos = textures[name];
    if (!pos) return;
    const nextName = uniqueName(`${name}_COPY`, textures);
    const nextCol = Math.min(cols - 1, (pos[0] ?? 0) + 1);
    patch({ textures: { ...textures, [nextName]: [nextCol, pos[1] ?? 0] } });
    setSelectedTexture(nextName);
  };

  const addTexture = () => {
    const name = uniqueName('TEXTURE', textures);
    patch({ textures: { ...textures, [name]: [0, 0] } });
    setSelectedTexture(name);
  };

  const autoSliceRow = () => {
    const targetRow = hoverCell ? hoverCell[1] : (textures[selectedTexture]?.[1] ?? 0);
    const next = { ...textures };
    const used = new Set(Object.values(next).map(p => (Array.isArray(p) ? `${p[0]},${p[1]}` : '')));
    let added = 0;
    for (let c = 0; c < cols; c++) {
      if (used.has(`${c},${targetRow}`)) continue;
      const name = uniqueName(`TILE_R${targetRow}_${c}`, next);
      next[name] = [c, targetRow];
      added++;
    }
    if (added > 0) patch({ textures: next });
  };

  // ---- pointer interactions ----------------------------------------
  const cellFromEvent = event => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) * canvas.width) / rect.width;
    const y = ((event.clientY - rect.top) * canvas.height) / rect.height;
    const c = Math.floor(x / (tileSize * zoom));
    const r = Math.floor(y / (tileSize * zoom));
    if (c < 0 || r < 0 || c >= cols || r >= rows) return null;
    return [c, r];
  };

  const onPointerDown = event => {
    if (event.button === 2) return; // right-click handled elsewhere
    const cell = cellFromEvent(event);
    if (!cell) return;
    if (placing) {
      assign(cell[0], cell[1], cell[0], cell[1]);
      return;
    }
    if (!selectedTexture) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = { c0: cell[0], r0: cell[1], c1: cell[0], r1: cell[1] };
    setDragRect(dragRef.current);
  };

  const onPointerMove = event => {
    const cell = cellFromEvent(event);
    setHoverCell(cell);
    if (!dragRef.current || !cell) return;
    dragRef.current = { ...dragRef.current, c1: cell[0], r1: cell[1] };
    setDragRect(dragRef.current);
  };

  const onPointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    setDragRect(null);
    if (drag) assign(drag.c0, drag.r0, drag.c1, drag.r1);
  };

  const onWheel = event => {
    if (!event.ctrlKey && !event.metaKey) return; // let the page scroll normally
    event.preventDefault();
    setZoom(z => clamp(z + (event.deltaY < 0 ? 1 : -1), 1, 12));
  };

  const fitToView = () => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const availW = wrap.clientWidth - 24;
    const availH = wrap.clientHeight - 24;
    const next = Math.min(availW / sheetW, availH / sheetH);
    setZoom(Math.max(1, Math.min(12, Math.floor(next * 2) / 2 || 1)));
  };

  const handleSave = useCallback(async () => {
    if (!data) return;
    setSaveError('');
    try {
      await onSave?.(data);
      setDirty(false);
    } catch (cause) {
      setSaveError(cause?.message || 'Save failed');
    }
  }, [data, onSave]);

  useEffect(() => {
    if (!documentPath) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', { detail: { path: documentPath, dirty } })
    );
  }, [documentPath, dirty]);

  useEffect(() => {
    const onShellSave = e => {
      const tabId = e?.detail?.tabId;
      if (tabId && documentPath && tabId !== documentPath) return;
      if (dirty) handleSave();
    };
    document.addEventListener('px:shell-save', onShellSave);
    return () => document.removeEventListener('px:shell-save', onShellSave);
  }, [dirty, documentPath, handleSave]);

  if (!data)
    return (
      <div role="alert" className="ps-tileset-editor__fatal">
        {error || 'Loading tileset…'}
      </div>
    );

  const coordinate = textures[selectedTexture] || [0, 0];

  const previewTileName =
    tileSelection && tilesUsingTexture.includes(tileSelection)
      ? tileSelection
      : tilesUsingTexture[0] || textureUsage?.[selectedTexture] || null;
  const activeTileName = previewTileName;
  const activeTileDef = activeTileName && tiles ? tiles[activeTileName] : null;
  // A tile is a stack of geometry layers ([geom, texture, zOffset, …]). Isolate
  // the layer that carries the selected texture so the 3D preview shows the
  // part this cell actually paints, with the whole stack as the default.
  // (Plain derivation, not hooks: this sits after the error early-return.)
  const tileLayerNames = [];
  let matchingLayerIndex = -1;
  if (Array.isArray(activeTileDef)) {
    for (let i = 0; i < activeTileDef.length; i += 3) {
      if (activeTileDef[i]) tileLayerNames.push(activeTileDef[i]);
      if (matchingLayerIndex < 0 && activeTileDef[i + 1] === selectedTexture) {
        matchingLayerIndex = i / 3;
      }
    }
  }
  const activeLayer = layerSelection === '' ? undefined : Number(layerSelection);

  const filteredNames = textureNames.filter(
    n => !filter || n.toLowerCase().includes(filter.toLowerCase())
  );
  const selectedIssue = selectedTexture
    ? diagnostics.duplicate.has(selectedTexture)
      ? 'This cell is shared with another texture.'
      : diagnostics.invalid.has(selectedTexture) || diagnostics.malformed.has(selectedTexture)
        ? 'This texture points outside the sheet.'
        : ''
    : '';

  const tabItems = [
    { key: 'sheet', label: 'Sheet', icon: '🗺️' },
    { key: 'textures', label: 'Textures', icon: '🎨', badge: textureNames.length },
    { key: 'setup', label: 'Setup', icon: '⚙️' },
  ];
  if (issueCount > 0)
    tabItems.push({ key: 'issues', label: 'Issues', icon: '⚠️', badge: issueCount });

  return (
    <main className="ps-tileset-editor" aria-label="Tileset editor" ref={rootRef}>
      <header className="ps-tileset-editor__header">
        <div className="ps-tileset-editor__title">
          <h2>{data.name || 'Tileset'}</h2>
          <p>
            {textureNames.length} texture{textureNames.length === 1 ? '' : 's'} · {cols}×{rows}{' '}
            cells · {tileSize}px
            {imageAsset ? '' : ' · atlas missing'}
          </p>
        </div>
        <div className="ps-tileset-editor__header-actions">
          <TilesetSiblingSwitcher
            active="tileset"
            siblingLinks={siblingLinks}
            onOpenSibling={onOpenSibling}
          />
          <Button size="sm" appearance="ghost" disabled={historyIndex <= 0} onClick={undo}>
            Undo
          </Button>
          <Button
            size="sm"
            appearance="ghost"
            disabled={historyIndex >= history.length - 1}
            onClick={redo}
          >
            Redo
          </Button>
          <span
            className={`ps-tileset-editor__dirty${dirty ? ' is-dirty' : ''}`}
            role="status"
            aria-live="polite"
          >
            {dirty ? '● Unsaved changes' : '✓ Saved'}
          </span>
          <Button appearance="primary" disabled={!dirty} onClick={handleSave}>
            Save tileset
          </Button>
        </div>
      </header>

      {error && (
        <p role="alert" className="ps-tileset-editor__error">
          {error}
        </p>
      )}
      {saveError && (
        <p role="alert" className="ps-tileset-editor__error">
          {saveError}
        </p>
      )}

      <Tabs tabs={tabItems} activeKey={tab} onChange={setTab} ariaLabel="Tileset sections">
        <label className="ps-tileset-editor__label-toggle">
          <input type="checkbox" checked={showLabels} onChange={() => setShowLabels(v => !v)} />
          Labels
        </label>
      </Tabs>

      {tab === 'sheet' && (
        <section className="ps-tileset-editor__sheet-studio" aria-label="Atlas sheet">
          {/* Left Dock: Live Texture Palette (no tab-hopping needed) */}
          <aside className="ps-tileset-editor__sheet-palette">
            <div className="ps-tileset-editor__texture-toolbar">
              <Input
                size="sm"
                placeholder="Filter…"
                value={filter}
                onChange={setFilter}
                aria-label="Quick filter textures"
              />
              <Button size="sm" appearance="primary" onClick={addTexture}>
                + Add
              </Button>
            </div>
            <div className="ps-tileset-editor__texture-list">
              {filteredNames.map(name => {
                const position = textures[name];
                const flagged =
                  diagnostics.duplicate.has(name) ||
                  diagnostics.invalid.has(name) ||
                  diagnostics.malformed.has(name);
                return (
                  <button
                    key={name}
                    type="button"
                    className={`${name === selectedTexture ? 'is-selected' : ''}${flagged ? ' is-invalid' : ''}`}
                    onClick={() => {
                      setSelectedTexture(name);
                      setPlacing(false);
                    }}
                  >
                    <span className="ps-tileset-editor__swatch" aria-hidden="true">
                      <CellSwatch
                        image={imageRef.current}
                        tileSize={tileSize}
                        pos={position}
                        cols={cols}
                        rows={rows}
                      />
                    </span>
                    <span className="ps-tileset-editor__texture-name">{name}</span>
                    <small>
                      {position?.[0]},{position?.[1]}
                    </small>
                  </button>
                );
              })}
              {filteredNames.length === 0 && (
                <p className="ps-tileset-editor__empty">No textures yet — click + Add.</p>
              )}
            </div>
          </aside>

          {/* Center: Atlas Sheet Canvas */}
          <div className="ps-tileset-editor__sheet-panel">
            <div className="ps-tileset-editor__sheet-toolbar">
              <span className="ps-tileset-editor__sheet-info">
                {cols} × {rows} cells · {tileSize}px · {sheetW}×{sheetH}px
                {hoverCell ? ` · cell ${hoverCell[0]}, ${hoverCell[1]}` : ''}
              </span>
              <div className="ps-tileset-editor__zoom" role="group" aria-label="Zoom">
                <Button
                  size="sm"
                  appearance="ghost"
                  onClick={() => setZoom(z => clamp(z - 1, 1, 12))}
                  aria-label="Zoom out"
                >
                  −
                </Button>
                <span className="ps-tileset-editor__zoom-level">{zoom}×</span>
                <Button
                  size="sm"
                  appearance="ghost"
                  onClick={() => setZoom(z => clamp(z + 1, 1, 12))}
                  aria-label="Zoom in"
                >
                  +
                </Button>
                <Button size="sm" appearance="ghost" onClick={fitToView} title="Fit sheet to view">
                  Fit
                </Button>
                <Button
                  size="sm"
                  appearance={pip ? 'primary' : 'ghost'}
                  onClick={() => setPip(v => !v)}
                  title="Toggle magnifier"
                  aria-pressed={pip}
                >
                  🔍
                </Button>
                <Button
                  size="sm"
                  appearance="ghost"
                  onClick={autoSliceRow}
                  title="Auto-map unmapped cells on hovered/active row"
                >
                  Auto-slice row
                </Button>
              </div>
            </div>

            {!imageAsset && (
              <div className="ps-tileset-editor__notice" role="status">
                No atlas image resolved for <code>{data.src || '(no src)'}</code>. Pick the atlas
                from <strong>Setup</strong> so swatches and the preview appear.
              </div>
            )}

            <div
              className="ps-tileset-editor__sheet-wrap"
              ref={wrapRef}
              style={{ position: 'relative' }}
            >
              <div className="ps-tileset-editor__canvas-stack">
                <canvas
                  ref={canvasRef}
                  className={`ps-tileset-editor__sheet-canvas${placing ? ' is-placing' : ''}`}
                  aria-label="Tileset sheet. Click a cell to assign the selected texture, drag to paint a rectangle."
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerLeave={() => setHoverCell(null)}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                  onWheel={onWheel}
                  onContextMenu={event => event.preventDefault()}
                />
              </div>
              {pip && hoverCell && (
                <div
                  style={{
                    position: 'sticky',
                    bottom: 8,
                    left: 8,
                    alignSelf: 'flex-end',
                    background: 'rgba(13,17,23,0.92)',
                    border: '1px solid var(--color-border-default)',
                    borderRadius: 8,
                    padding: 8,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    pointerEvents: 'none',
                    zIndex: 4,
                  }}
                >
                  <CellSwatch
                    image={imageRef.current}
                    tileSize={tileSize}
                    pos={hoverCell}
                    cols={cols}
                    rows={rows}
                    large
                  />
                  <div style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>
                    <div style={{ fontWeight: 600, color: 'var(--color-text-primary)' }}>
                      Cell {hoverCell[0]}, {hoverCell[1]}
                    </div>
                    <div>
                      {Object.entries(textures).find(
                        ([, p]) =>
                          Array.isArray(p) && p[0] === hoverCell[0] && p[1] === hoverCell[1]
                      )?.[0] || 'Unmapped'}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="ps-tileset-editor__hint-row">
              <p className="ps-tileset-editor__hint">
                {placing ? (
                  <>
                    Click a cell to place <strong>{selectedTexture}</strong>.{' '}
                    <button type="button" className="ps-link" onClick={() => setPlacing(false)}>
                      Cancel
                    </button>
                  </>
                ) : selectedTexture ? (
                  <>
                    Painting <strong>{selectedTexture}</strong> — click cell to assign, drag for a
                    rectangle. ⌘/Ctrl + wheel zooms.
                  </>
                ) : (
                  'Select a texture on the left (or click + Add) to start mapping the atlas.'
                )}
              </p>
              {selectedIssue && (
                <span className="ps-tileset-editor__badge ps-tileset-editor__badge--warn">
                  ⚠ {selectedIssue}
                </span>
              )}
            </div>
          </div>

          {/* Right Inspector: Selected Texture Coords & 3D Preview */}
          {selectedTexture && (
            <aside
              className="ps-tileset-editor__sheet-inspector"
              aria-label="Selected tile geometry in 3D"
            >
              <Tile3DPreview
                image={imageRef.current}
                tileset={data}
                geometry={geometry}
                tileDef={activeTileDef}
                layer={activeLayer}
                size={168}
              />
              <div className="ps-tileset-editor__3d-meta">
                {activeTileDef ? (
                  <>
                    {tilesUsingTexture.length > 1 ? (
                      <select
                        className="ps-tileset-editor__select"
                        value={previewTileName || ''}
                        aria-label="Tile to preview"
                        onChange={event => setTileSelection(event.target.value)}
                      >
                        {tilesUsingTexture.map(name => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <strong>{activeTileName}</strong>
                    )}
                    <span className="ps-tileset-editor__hint">
                      {tileLayersLabel(activeTileDef)}
                    </span>
                  </>
                ) : (
                  <span className="ps-tileset-editor__hint">
                    {tiles ? 'No tile uses this texture yet.' : 'Load tiles.json for 3D preview.'}
                  </span>
                )}
              </div>
              <div className="ps-tileset-editor__coordinate-fields">
                <label style={{ gridColumn: '1 / -1' }}>
                  <span>Name</span>
                  <Input
                    size="sm"
                    value={selectedTexture}
                    onChange={name => renameTexture(selectedTexture, name)}
                  />
                </label>
                <label>
                  <span>Col</span>
                  <InputNumber
                    min={0}
                    max={cols - 1}
                    value={coordinate[0]}
                    onChange={value => setTextureCoordinate(selectedTexture, 0, value)}
                  />
                </label>
                <label>
                  <span>Row</span>
                  <InputNumber
                    min={0}
                    max={rows - 1}
                    value={coordinate[1]}
                    onChange={value => setTextureCoordinate(selectedTexture, 1, value)}
                  />
                </label>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <Button
                  size="sm"
                  appearance="subtle"
                  style={{ flex: 1 }}
                  onClick={() => duplicateTexture(selectedTexture)}
                >
                  Duplicate
                </Button>
                <Button
                  size="sm"
                  appearance="primary"
                  color="red"
                  style={{ flex: 1 }}
                  onClick={() => removeTexture(selectedTexture)}
                >
                  Remove mapping
                </Button>
              </div>

              {/* Engine Extended Material / Side Texture / Emissive / Animation / Tile Light */}
              <div
                style={{
                  borderTop: '1px solid var(--color-border-subtle)',
                  paddingTop: 10,
                  marginTop: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11 }}>
                  <span>Cliff / Side Texture</span>
                  <select
                    className="ps-input"
                    value={data.sideTextures?.[selectedTexture] || ''}
                    onChange={e => {
                      const val = e.target.value;
                      commitData(cur => {
                        const sideTextures = { ...(cur.sideTextures || {}) };
                        if (val) sideTextures[selectedTexture] = val;
                        else delete sideTextures[selectedTexture];
                        return { ...cur, sideTextures };
                      });
                    }}
                  >
                    <option value="">Same as top texture</option>
                    {Object.keys(textures).map(t => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11 }}>
                  <span>Collision &amp; Terrain Flags</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {['solid', 'water', 'hazard', 'stairs', 'noEntry'].map(flag => {
                      const flags = data.tileMetadata?.[selectedTexture]?.flags || {};
                      return (
                        <label
                          key={flag}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(flags[flag])}
                            onChange={e => {
                              const checked = e.target.checked;
                              commitData(cur => {
                                const tileMetadata = { ...(cur.tileMetadata || {}) };
                                const entry = { ...(tileMetadata[selectedTexture] || {}) };
                                entry.flags = { ...(entry.flags || {}), [flag]: checked };
                                tileMetadata[selectedTexture] = entry;
                                return { ...cur, tileMetadata };
                              });
                            }}
                          />
                          {flag}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(data.emissive?.[selectedTexture])}
                    onChange={e => {
                      const checked = e.target.checked;
                      commitData(cur => {
                        const emissive = { ...(cur.emissive || {}) };
                        if (checked) emissive[selectedTexture] = 1.0;
                        else delete emissive[selectedTexture];
                        return { ...cur, emissive };
                      });
                    }}
                  />
                  <span>Self-Illuminated (Emissive Glow)</span>
                </label>

                <div
                  style={{
                    border: '1px solid var(--color-border-subtle)',
                    borderRadius: 6,
                    padding: 6,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    fontSize: 11,
                  }}
                >
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(data.animations?.[selectedTexture])}
                      onChange={e => {
                        const checked = e.target.checked;
                        commitData(cur => {
                          const animations = { ...(cur.animations || {}) };
                          if (checked) {
                            animations[selectedTexture] = {
                              frames: [selectedTexture],
                              fps: 4,
                              scroll: [0, 0],
                            };
                          } else {
                            delete animations[selectedTexture];
                          }
                          return { ...cur, animations };
                        });
                      }}
                    />
                    <span>Animated Tile Texture</span>
                  </label>
                  {data.animations?.[selectedTexture] && (
                    <>
                      <Input
                        size="sm"
                        placeholder="Frames: tex1, tex2, ..."
                        value={(data.animations[selectedTexture].frames || []).join(', ')}
                        onChange={val => {
                          const frames = val
                            .split(',')
                            .map(s => s.trim())
                            .filter(Boolean);
                          commitData(cur => ({
                            ...cur,
                            animations: {
                              ...(cur.animations || {}),
                              [selectedTexture]: {
                                ...(cur.animations?.[selectedTexture] || {}),
                                frames,
                              },
                            },
                          }));
                        }}
                      />
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4 }}>
                        <label>
                          <span>FPS</span>
                          <InputNumber
                            size="sm"
                            min={1}
                            max={60}
                            value={data.animations[selectedTexture].fps ?? 4}
                            onChange={val => {
                              commitData(cur => ({
                                ...cur,
                                animations: {
                                  ...(cur.animations || {}),
                                  [selectedTexture]: {
                                    ...(cur.animations?.[selectedTexture] || {}),
                                    fps: Number(val) || 4,
                                  },
                                },
                              }));
                            }}
                          />
                        </label>
                        <label>
                          <span>Scroll U</span>
                          <InputNumber
                            size="sm"
                            step={0.05}
                            value={data.animations[selectedTexture].scroll?.[0] ?? 0}
                            onChange={val => {
                              const prevScroll = data.animations[selectedTexture].scroll || [0, 0];
                              commitData(cur => ({
                                ...cur,
                                animations: {
                                  ...(cur.animations || {}),
                                  [selectedTexture]: {
                                    ...(cur.animations?.[selectedTexture] || {}),
                                    scroll: [Number(val) || 0, prevScroll[1] ?? 0],
                                  },
                                },
                              }));
                            }}
                          />
                        </label>
                        <label>
                          <span>Scroll V</span>
                          <InputNumber
                            size="sm"
                            step={0.05}
                            value={data.animations[selectedTexture].scroll?.[1] ?? 0}
                            onChange={val => {
                              const prevScroll = data.animations[selectedTexture].scroll || [0, 0];
                              commitData(cur => ({
                                ...cur,
                                animations: {
                                  ...(cur.animations || {}),
                                  [selectedTexture]: {
                                    ...(cur.animations?.[selectedTexture] || {}),
                                    scroll: [prevScroll[0] ?? 0, Number(val) || 0],
                                  },
                                },
                              }));
                            }}
                          />
                        </label>
                      </div>
                    </>
                  )}
                </div>

                <div
                  style={{
                    border: '1px solid var(--color-border-subtle)',
                    borderRadius: 6,
                    padding: 6,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    fontSize: 11,
                  }}
                >
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(data.tileLights?.[selectedTexture])}
                      onChange={e => {
                        const checked = e.target.checked;
                        commitData(cur => {
                          const tileLights = { ...(cur.tileLights || {}) };
                          if (checked) {
                            tileLights[selectedTexture] = {
                              color: [1.0, 0.78, 0.35],
                              radius: 4.5,
                              intensity: 1.2,
                              flicker: { speed: 6, amount: 0.15 },
                            };
                          } else {
                            delete tileLights[selectedTexture];
                          }
                          return { ...cur, tileLights };
                        });
                      }}
                    />
                    <span>Attached Point Light</span>
                  </label>
                  {data.tileLights?.[selectedTexture] && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span>Color</span>
                        <input
                          type="color"
                          aria-label="Tile light color"
                          value={(() => {
                            const c = data.tileLights[selectedTexture].color || [1, 0.78, 0.35];
                            return `#${c
                              .map(v =>
                                Math.round(Math.max(0, Math.min(1, v)) * 255)
                                  .toString(16)
                                  .padStart(2, '0')
                              )
                              .join('')}`;
                          })()}
                          onChange={e => {
                            const hex = e.target.value.replace('#', '');
                            const color = [
                              parseInt(hex.slice(0, 2), 16) / 255,
                              parseInt(hex.slice(2, 4), 16) / 255,
                              parseInt(hex.slice(4, 6), 16) / 255,
                            ];
                            commitData(cur => ({
                              ...cur,
                              tileLights: {
                                ...(cur.tileLights || {}),
                                [selectedTexture]: {
                                  ...(cur.tileLights?.[selectedTexture] || {}),
                                  color,
                                },
                              },
                            }));
                          }}
                        />
                      </label>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                        <label>
                          <span>Radius</span>
                          <InputNumber
                            size="sm"
                            min={0.5}
                            max={20}
                            step={0.5}
                            value={data.tileLights[selectedTexture].radius ?? 4.5}
                            onChange={val => {
                              commitData(cur => ({
                                ...cur,
                                tileLights: {
                                  ...(cur.tileLights || {}),
                                  [selectedTexture]: {
                                    ...(cur.tileLights?.[selectedTexture] || {}),
                                    radius: Number(val) || 4.5,
                                  },
                                },
                              }));
                            }}
                          />
                        </label>
                        <label>
                          <span>Intensity</span>
                          <InputNumber
                            size="sm"
                            min={0.1}
                            max={5}
                            step={0.1}
                            value={data.tileLights[selectedTexture].intensity ?? 1.2}
                            onChange={val => {
                              commitData(cur => ({
                                ...cur,
                                tileLights: {
                                  ...(cur.tileLights || {}),
                                  [selectedTexture]: {
                                    ...(cur.tileLights?.[selectedTexture] || {}),
                                    intensity: Number(val) || 1.2,
                                  },
                                },
                              }));
                            }}
                          />
                        </label>
                        <label>
                          <span>Flicker Hz</span>
                          <InputNumber
                            size="sm"
                            min={0}
                            max={24}
                            step={0.5}
                            value={data.tileLights[selectedTexture].flicker?.speed ?? 0}
                            onChange={val => {
                              const prevFlicker = data.tileLights[selectedTexture].flicker || {
                                speed: 5,
                                amount: 0.12,
                              };
                              commitData(cur => ({
                                ...cur,
                                tileLights: {
                                  ...(cur.tileLights || {}),
                                  [selectedTexture]: {
                                    ...(cur.tileLights?.[selectedTexture] || {}),
                                    flicker: { ...prevFlicker, speed: Number(val) || 0 },
                                  },
                                },
                              }));
                            }}
                          />
                        </label>
                        <label>
                          <span>Flicker Amt</span>
                          <InputNumber
                            size="sm"
                            min={0}
                            max={1}
                            step={0.05}
                            value={data.tileLights[selectedTexture].flicker?.amount ?? 0}
                            onChange={val => {
                              const prevFlicker = data.tileLights[selectedTexture].flicker || {
                                speed: 5,
                                amount: 0.12,
                              };
                              commitData(cur => ({
                                ...cur,
                                tileLights: {
                                  ...(cur.tileLights || {}),
                                  [selectedTexture]: {
                                    ...(cur.tileLights?.[selectedTexture] || {}),
                                    flicker: { ...prevFlicker, amount: Number(val) || 0 },
                                  },
                                },
                              }));
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </div>

                <div
                  style={{
                    border: '1px solid var(--color-border-subtle)',
                    borderRadius: 6,
                    padding: 6,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    fontSize: 11,
                  }}
                >
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(data.tileEmitters?.[selectedTexture])}
                      onChange={e => {
                        const checked = e.target.checked;
                        commitData(cur => {
                          const tileEmitters = { ...(cur.tileEmitters || {}) };
                          if (checked) {
                            tileEmitters[selectedTexture] = {
                              preset: 'embers',
                              rate: 4,
                            };
                          } else {
                            delete tileEmitters[selectedTexture];
                          }
                          return { ...cur, tileEmitters };
                        });
                      }}
                    />
                    <span>Attached Particle Emitter</span>
                  </label>
                  {data.tileEmitters?.[selectedTexture] && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 72px', gap: 4 }}>
                      <label>
                        <span>Preset</span>
                        <select
                          className="ps-input"
                          value={data.tileEmitters[selectedTexture].preset || 'embers'}
                          onChange={e => {
                            const preset = e.target.value;
                            commitData(cur => ({
                              ...cur,
                              tileEmitters: {
                                ...(cur.tileEmitters || {}),
                                [selectedTexture]: {
                                  ...(cur.tileEmitters?.[selectedTexture] || {}),
                                  preset,
                                },
                              },
                            }));
                          }}
                        >
                          {[
                            'fountain',
                            'fireflies',
                            'embers',
                            'petals',
                            'pollen',
                            'sparks',
                            'water',
                          ].map(p => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>Rate</span>
                        <InputNumber
                          size="sm"
                          min={1}
                          max={30}
                          value={data.tileEmitters[selectedTexture].rate ?? 4}
                          onChange={val => {
                            commitData(cur => ({
                              ...cur,
                              tileEmitters: {
                                ...(cur.tileEmitters || {}),
                                [selectedTexture]: {
                                  ...(cur.tileEmitters?.[selectedTexture] || {}),
                                  rate: Number(val) || 4,
                                },
                              },
                            }));
                          }}
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>
            </aside>
          )}
        </section>
      )}

      {tab === 'textures' && (
        <section className="ps-tileset-editor__workspace" aria-label="Texture mappings">
          <aside className="ps-tileset-editor__textures">
            <div className="ps-tileset-editor__texture-toolbar">
              <Input
                size="sm"
                placeholder="Search textures…"
                value={filter}
                onChange={setFilter}
                aria-label="Filter textures"
              />
              <Button size="sm" appearance="primary" onClick={addTexture}>
                Add
              </Button>
            </div>
            <div className="ps-tileset-editor__texture-list">
              {filteredNames.map(name => {
                const position = textures[name];
                const flagged =
                  diagnostics.duplicate.has(name) ||
                  diagnostics.invalid.has(name) ||
                  diagnostics.malformed.has(name);
                return (
                  <button
                    key={name}
                    type="button"
                    className={`${name === selectedTexture ? 'is-selected' : ''}${flagged ? ' is-invalid' : ''}`}
                    onClick={() => {
                      setSelectedTexture(name);
                      setPlacing(false);
                    }}
                  >
                    <span className="ps-tileset-editor__swatch" aria-hidden="true">
                      <CellSwatch
                        image={imageRef.current}
                        tileSize={tileSize}
                        pos={position}
                        cols={cols}
                        rows={rows}
                      />
                    </span>
                    <span className="ps-tileset-editor__texture-name">
                      {name}
                      {diagnostics.duplicate.has(name) && (
                        <span
                          className="ps-tileset-editor__badge"
                          title="This cell is also used by another texture"
                        >
                          shared
                        </span>
                      )}
                      {(diagnostics.invalid.has(name) || diagnostics.malformed.has(name)) && (
                        <span
                          className="ps-tileset-editor__badge ps-tileset-editor__badge--warn"
                          title="Position is outside the sheet"
                        >
                          ! range
                        </span>
                      )}
                    </span>
                    <small>
                      col {position?.[0]}, row {position?.[1]}
                    </small>
                  </button>
                );
              })}
              {filteredNames.length === 0 && (
                <p className="ps-tileset-editor__empty">
                  {textureNames.length === 0
                    ? 'No textures yet — add one to begin.'
                    : 'No textures match the filter.'}
                </p>
              )}
            </div>
          </aside>

          <div className="ps-tileset-editor__detail" aria-label="Selected texture">
            {selectedTexture ? (
              <>
                <div className="ps-tileset-editor__detail-preview">
                  <Tile3DPreview
                    image={imageRef.current}
                    tileset={data}
                    geometry={geometry}
                    tileDef={activeTileDef}
                    layer={activeLayer}
                    size={132}
                  />
                  <div className="ps-tileset-editor__detail-swatch">
                    <CellSwatch
                      image={imageRef.current}
                      tileSize={tileSize}
                      pos={coordinate}
                      cols={cols}
                      rows={rows}
                      large
                    />
                  </div>
                  <div className="ps-tileset-editor__detail-meta">
                    <span className="ps-tileset-editor__detail-name">{selectedTexture}</span>
                    <span className="ps-tileset-editor__hint">
                      Atlas cell {coordinate[0]}, {coordinate[1]}
                      <br />
                      {activeTileName
                        ? `Shown as tile ${activeTileName}`
                        : 'No tile uses this cell yet'}
                    </span>
                  </div>
                </div>
                {selectedIssue && (
                  <p className="ps-tileset-editor__warning-banner" role="status">
                    {selectedIssue}
                  </p>
                )}
                <div className="ps-tileset-editor__coordinate-fields">
                  <label>
                    <span>Texture name</span>
                    <Input
                      value={selectedTexture}
                      onChange={name => renameTexture(selectedTexture, name)}
                    />
                  </label>
                  <label>
                    <span>Column</span>
                    <InputNumber
                      min={0}
                      max={cols - 1}
                      value={coordinate[0]}
                      onChange={value => setTextureCoordinate(selectedTexture, 0, value)}
                    />
                  </label>
                  <label>
                    <span>Row</span>
                    <InputNumber
                      min={0}
                      max={rows - 1}
                      value={coordinate[1]}
                      onChange={value => setTextureCoordinate(selectedTexture, 1, value)}
                    />
                  </label>
                  <label>
                    <span>Sheet Y</span>
                    <InputNumber
                      value={coordinate[1] * tileSize}
                      onChange={value => setTextureCoordinate(selectedTexture, 1, value / tileSize)}
                      aria-label="Sheet Y pixel (derived from row)"
                    />
                  </label>
                </div>
                <div className="ps-tileset-editor__detail-actions">
                  {activeTileDef && tileLayerNames.length > 1 && (
                    <label className="ps-tileset-editor__layer-picker">
                      <span>3D layer</span>
                      <select
                        className="ps-tileset-editor__select"
                        value={layerSelection}
                        aria-label="Geometry layer to preview"
                        onChange={event => setLayerSelection(event.target.value)}
                      >
                        <option value="">Whole tile (all layers)</option>
                        {tileLayerNames.map((name, index) => (
                          <option key={`${name}-${index}`} value={index}>
                            {index + 1}. {name}
                            {index === matchingLayerIndex ? ' — this texture' : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <Button
                    size="sm"
                    appearance={placing ? 'primary' : 'default'}
                    onClick={() => {
                      setPlacing(true);
                      setTab('sheet');
                    }}
                  >
                    {placing ? 'Click a cell on the sheet…' : 'Place on sheet'}
                  </Button>
                  <Button
                    size="sm"
                    appearance="primary"
                    color="red"
                    onClick={() => removeTexture(selectedTexture)}
                  >
                    Remove mapping
                  </Button>
                </div>
              </>
            ) : (
              <p className="ps-tileset-editor__empty">
                Select a texture from the list to edit its name and sheet cell.
              </p>
            )}
          </div>
        </section>
      )}

      {tab === 'setup' && (
        <section className="ps-tileset-editor__setup" aria-label="Tileset setup">
          <div className="ps-tileset-editor__setup-group">
            <h3>Identity</h3>
            <label>
              <span>Name</span>
              <Input
                value={data.name || ''}
                onChange={name => patch({ name })}
                placeholder="tileset"
              />
            </label>
          </div>

          <div className="ps-tileset-editor__setup-group">
            <h3>Atlas source</h3>
            <label>
              <span>Atlas image path</span>
              <Input
                value={data.src || ''}
                onChange={src => patch({ src })}
                placeholder="tilesets/x.png"
              />
            </label>
            {images.length > 0 && (
              <label>
                <span>Pick image from package</span>
                <select
                  className="ps-tileset-editor__select"
                  value={imageAsset?.path || ''}
                  onChange={event => {
                    const asset = images.find(a => a.path === event.target.value);
                    if (asset) patch({ src: asset.path });
                  }}
                >
                  <option value="">— choose an image —</option>
                  {images.map(asset => (
                    <option key={asset.path} value={asset.path}>
                      {asset.path}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className={`ps-tileset-editor__notice${imageAsset ? ' is-ok' : ''}`} role="status">
              {imageAsset ? (
                <>
                  ✓ Loaded <code>{imageAsset.path || data.src}</code>
                  {naturalSize ? ` — ${naturalSize[0]}×${naturalSize[1]}px` : ''}
                </>
              ) : (
                <>
                  Atlas not found. The grid works without it, but swatches and the sheet preview
                  need a valid image.
                </>
              )}
            </div>
          </div>

          <div className="ps-tileset-editor__setup-group">
            <h3>Cell metrics</h3>
            <div className="ps-tileset-editor__setup-grid">
              <label>
                <span>Tile size (px)</span>
                <InputNumber
                  min={1}
                  value={tileSize}
                  onChange={value => patch({ tileSize: Math.max(1, Math.trunc(value)) })}
                  aria-label="Tile size in pixels"
                />
              </label>
              <label>
                <span>Sheet width (px)</span>
                <InputNumber
                  min={1}
                  value={sheetW}
                  onChange={value => patch({ sheetSize: [value, sheetH] })}
                  aria-label="Sheet width in pixels"
                />
              </label>
              <label>
                <span>Sheet height (px)</span>
                <InputNumber
                  min={1}
                  value={sheetH}
                  onChange={value => patch({ sheetSize: [sheetW, value] })}
                  aria-label="Sheet height in pixels"
                />
              </label>
            </div>
            <p className="ps-tileset-editor__hint">
              {cols} columns × {rows} rows. Sheet size defaults to the image's natural pixels —
              override only when the atlas is padded.
            </p>
            {naturalSize && (naturalSize[0] !== sheetW || naturalSize[1] !== sheetH) && (
              <Button
                size="sm"
                appearance="ghost"
                onClick={() => patch({ sheetSize: [naturalSize[0], naturalSize[1]] })}
              >
                Match image ({naturalSize[0]}×{naturalSize[1]})
              </Button>
            )}
          </div>
        </section>
      )}

      {tab === 'issues' && (
        <section className="ps-tileset-editor__issues" aria-label="Tileset issues">
          {issueCount === 0 ? (
            <p className="ps-tileset-editor__empty">
              No issues — every texture maps to a unique, in-range cell.
            </p>
          ) : (
            <ul>
              {textureNames.map(name => {
                const problems = [];
                if (diagnostics.duplicate.has(name))
                  problems.push('shares its cell with another texture');
                if (diagnostics.invalid.has(name)) problems.push('position is outside the sheet');
                if (diagnostics.malformed.has(name)) problems.push('coordinates are not integers');
                if (problems.length === 0) return null;
                return (
                  <li key={name} className="ps-tileset-editor__issue">
                    <button
                      type="button"
                      className="ps-link"
                      onClick={() => {
                        setSelectedTexture(name);
                        setTab('textures');
                      }}
                    >
                      {name}
                    </button>
                    <span>{problems.join(' · ')}</span>
                    <Button
                      size="sm"
                      appearance="ghost"
                      onClick={() => {
                        // Place on the first free cell so the move actually
                        // clears the issue instead of re-colliding at 0,0.
                        const used = new Set(
                          Object.entries(textures)
                            .filter(([key]) => key !== name)
                            .map(([, pos]) => (Array.isArray(pos) ? pos.join(',') : ''))
                        );
                        let target = [0, 0];
                        outer: for (let r = 0; r < rows; r++) {
                          for (let c = 0; c < cols; c++) {
                            if (!used.has(`${c},${r}`)) {
                              target = [c, r];
                              break outer;
                            }
                          }
                        }
                        commitData(current => ({
                          ...current,
                          textures: { ...current.textures, [name]: target },
                        }));
                      }}
                    >
                      Place on free cell
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}

/** A small atlas-cell swatch; renders nothing (checker) when the sheet is absent. */
function CellSwatch({ image, tileSize, pos, cols, rows, large = false }) {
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
 *
 * Tiles are `[geometry, texture, zOffset, …]` stacks in tiles.json; each
 * geometry's triangles carry UVs in cell units (geometry.json `surfaces`).
 * We rebuild the exact triangles the engine draws and project them with the
 * same Z-up orthographic camera scheme as WebGL3DCanvas, sampling the atlas
 * per pixel — so this preview shows the real textured geometry, not a cube.
 *
 * View layers (which entry of tiles.json is shown) is optional: pass `layer`
 * to isolate one geometry component, or omit for the whole stacked tile.
 */
function Tile3DPreview({ image, tileset, geometry, tileDef, layer, size = 168 }) {
  const ref = useRef(null);
  const [camera, setCamera] = useState({ angleY: 0.72, angleX: 0.62, distance: 6 });
  const dragRef = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = 2; // render 2× for crisp texels, CSS scales down
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    paintChecker(ctx, size, size, 11);

    const fullDef = Array.isArray(tileDef) ? tileDef : [];
    // Isolate a single geometry layer when requested ([geom, texture, z, …]
    // triplets). The zOffset is preserved so the layer sits at its true height.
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

    // Bounds → frame the camera on the tile's real extent (stacked height
    // included). Flat tiles (height 0) are still 1 cell wide.
    const b = trianglesBounds(all);
    const center = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2];
    // A low distance keeps the orthographic-style view tight; the hit of a
    // huge distance was that every tile became a dot. 4 units of a 1-unit
    // tile fills the frame.
    const { project } = makeIsoCamera({ ...camera, distance: camera.distance });
    const centered = p => project([p[0] - center[0], p[1] - center[1], p[2] - center[2]]);

    // Fit exactly: project every vertex, then scale so the projected bounds
    // fill the canvas (with margin) and centre it there. No guessing.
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
    const margin = 0.72; // leave room for rotation handles / label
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
            // Drag down raises the camera (matches the 3D map editor orbit).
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
        <span className="ps-tileset-editor__3d-hint">{'Drag to orbit \u00b7 scroll to zoom'}</span>
        <Button
          size="xs"
          appearance="ghost"
          onClick={() => setCamera({ angleY: 0.72, angleX: 0.62, distance: 6 })}
        >
          Reset
        </Button>
      </div>
    </div>
  );
}

TilesetEditor.propTypes = {
  content: PropTypes.string,
  documentPath: PropTypes.string,
  images: PropTypes.arrayOf(PropTypes.object),
  onSave: PropTypes.func,
  tiles: PropTypes.object,
  geometry: PropTypes.object,
  textureUsage: PropTypes.object,
  siblingLinks: PropTypes.object,
  onOpenSibling: PropTypes.func,
  onRegisterUndoHandler: PropTypes.func,
};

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
