/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – Tileset Editor
 * ---------------------------------------------------------------
 * Copyright (c) 2020-2026 Kyle Derby MacInnis
 *
 * Maps texture names to cells in an atlas. The sheet is drawn at its
 * natural resolution with a pixel-snapped grid. The same Y axis (row-down)
 * is used everywhere here, matching the engine's atlas lookup.
 *
 * Layout:
 *   • Atlas  — unified master-detail view: searchable texture palette,
 *              interactive atlas sheet (Select / Assign modes, multi-cell
 *              selection, right-click context menu), 3D preview & tabbed
 *              inspector (Mapping / 3D Faces / Lighting & VFX / Animation).
 *   • Setup  — tileset identity, atlas source, cell metrics, image picker.
 *   • Issues — inline diagnostics for duplicate or out-of-range mappings.
 */
import { useShellSave } from '../../shared/hooks/useShellSave.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import {
  AlertTriangle,
  Film,
  Flame,
  Lightbulb,
  Map as MapIcon,
  Search,
  Settings,
  Sparkles,
} from 'lucide-react';
import { Button, Input, Tabs, ToolInspectorLayout } from '@pixospritz/ui';
import TilesetSiblingSwitcher from '../../shared/components/TilesetSiblingSwitcher.jsx';
import { keymap } from '../../shell/commands/keymap.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { useToast } from '../../shared/components/Toast.jsx';
import { useUndoHistory } from '../../shared/hooks/useUndoHistory.js';
import { TilesetTextureInspector } from './TilesetTextureInspector.jsx';
import { TilesetSetupTab } from './TilesetSetupTab.jsx';
import { TilesetIssuesTab } from './TilesetIssuesTab.jsx';
import { CellSwatch, paintChecker } from './TilesetPreviews.jsx';
import './tileset-editor.css';
import './tileset-editor-extras.css';

import { clamp, renameTextureInTileset } from './tilesetModel.js';

export { renameTextureInTileset };

/**
 * @param {{ content: string, documentPath?: string, images?: Array<any>, onSave: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function TilesetEditor({
  content,
  documentPath = null,
  images = [],
  onSave,
  onRenameTexture = null,
  onCreateTileForTexture = null,
  tiles = null,
  geometry = null,
  textureUsage = null,
  siblingLinks = null,
  onOpenSibling = null,
  onRegisterUndoHandler = null,
}) {
  const toast = useToast();
  const [localTiles, setLocalTiles] = useState(tiles);
  useEffect(() => {
    setLocalTiles(tiles);
  }, [tiles]);

  const {
    current: data,
    index: historyIndex,
    entries: historyEntries,
    canUndo,
    canRedo,
    commit: commitHistory,
    reset: resetHistory,
    undo: historyUndo,
    redo: historyRedo,
  } = useUndoHistory(null, { maxHistory: 60 });

  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [selectedTexture, setSelectedTexture] = useState('');
  const [selectedTextures, setSelectedTextures] = useState([]);
  const [renameDraft, setRenameDraft] = useState('');
  const [tab, setTab] = useState('atlas');
  const [inspectorTab, setInspectorTab] = useState('mapping');
  const [atlasMode, setAtlasMode] = useState('select'); // 'select' | 'assign'
  const [zoom, setZoom] = useState(2);
  const [hoverCell, setHoverCell] = useState(null);
  const [activeEmptyCell, setActiveEmptyCell] = useState(null);
  const [dragRect, setDragRect] = useState(null); // {c0,r0,c1,r1}
  const [contextMenu, setContextMenu] = useState(null); // {x, y, cell, textureName}
  const [filter, setFilter] = useState('');
  const [naturalSize, setNaturalSize] = useState(null);
  const [showLabels, setShowLabels] = useState(true);
  const [pip, setPip] = useState(false);
  const [tileSelection, setTileSelection] = useState('');
  const [layerSelection, setLayerSelection] = useState('');
  const [imageVersion, setImageVersion] = useState(0);

  const canvasRef = useRef(null);
  const imageRef = useRef(null);
  const dragRef = useRef(null);
  const wrapRef = useRef(null);
  const rootRef = useRef(null);

  // Sync renameDraft and clear manual tile preview pick when selection changes
  useEffect(() => {
    setTileSelection('');
    setRenameDraft(selectedTexture || '');
  }, [selectedTexture]);

  // Dismiss context menu on outside click or Escape
  useEffect(() => {
    if (!contextMenu) return undefined;
    const close = () => setContextMenu(null);
    const onKey = e => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  // Parse the document
  useEffect(() => {
    try {
      const parsed = JSON.parse(content || '{}');
      parsed.textures = parsed.textures ? { ...parsed.textures } : {};
      resetHistory(parsed);
      const first = Object.keys(parsed.textures)[0] || '';
      setSelectedTexture(first);
      setSelectedTextures(first ? [first] : []);
      setRenameDraft(first);
      setActiveEmptyCell(null);
      setLayerSelection('');
      setError('');
      setSaveError('');
      setDirty(false);
    } catch (cause) {
      resetHistory(null);
      setError(`Invalid tileset JSON: ${cause.message}`);
    }
  }, [content, resetHistory]);

  const commitData = useCallback(
    updater => {
      commitHistory(current => {
        if (!current) return current;
        const next = typeof updater === 'function' ? updater(current) : updater;
        return next || current;
      });
      setDirty(true);
    },
    [commitHistory]
  );

  const undo = useCallback(() => {
    if (!canUndo) return;
    historyUndo();
    setDirty(true);
  }, [canUndo, historyUndo]);

  const redo = useCallback(() => {
    if (!canRedo) return;
    historyRedo();
    setDirty(true);
  }, [canRedo, historyRedo]);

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
      Array.from({ length: Math.max(0, historyEntries.length - 1 - historyIndex) }, (_, i) => ({
        id: `tileset_r_${historyIndex + 1 + i}`,
        label: `Tileset edit #${historyIndex + 1 + i}`,
      })),
    [historyEntries.length, historyIndex]
  );

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: 'Tileset Editor',
    canUndo,
    canRedo,
    undoLabel: canUndo ? 'Tileset edit' : null,
    redoLabel: canRedo ? 'Tileset edit' : null,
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
      setImageVersion(v => v + 1);
    };
    img.onerror = () => {
      if (!cancelled) {
        setSaveError(`Atlas image could not be decoded: ${imageAsset.path || data?.src}`);
      }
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

  const textures = useMemo(() => data?.textures || {}, [data?.textures]);
  const textureNames = useMemo(() => Object.keys(textures), [textures]);

  const cellToTextureMap = useMemo(() => {
    const map = new Map();
    for (const [name, pos] of Object.entries(textures)) {
      if (Array.isArray(pos) && pos.length >= 2) {
        map.set(`${pos[0]},${pos[1]}`, name);
      }
    }
    return map;
  }, [textures]);

  const tilesUsingTexture = useMemo(() => {
    if (!localTiles || !selectedTexture) return [];
    return Object.keys(localTiles).filter(name => {
      const def = localTiles[name];
      if (!Array.isArray(def)) return false;
      for (let i = 1; i < def.length; i += 3) if (def[i] === selectedTexture) return true;
      return false;
    });
  }, [localTiles, selectedTexture]);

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

  const selectedSet = useMemo(() => new Set(selectedTextures), [selectedTextures]);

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

    const size = tileSize * zoom;
    for (const [name, pos] of Object.entries(textures)) {
      if (!Array.isArray(pos)) continue;
      const [c, r] = pos;
      const x = Number(c) * size;
      const y = Number(r) * size;
      const isPrimary = name === selectedTexture;
      const isMulti = selectedSet.has(name);
      if (isMulti) {
        ctx.fillStyle = isPrimary ? 'rgba(78,205,196,0.24)' : 'rgba(99,179,237,0.2)';
        ctx.fillRect(x + 1, y + 1, size - 2, size - 2);
      }
      if (diagnostics.duplicate.has(name)) ctx.strokeStyle = '#fbbf24';
      else if (diagnostics.invalid.has(name) || diagnostics.malformed.has(name))
        ctx.strokeStyle = '#f87171';
      else if (isPrimary) ctx.strokeStyle = '#4ecdc4';
      else if (isMulti) ctx.strokeStyle = '#63b3ed';
      else ctx.strokeStyle = 'rgba(80,220,180,0.75)';
      ctx.lineWidth = isPrimary || isMulti ? 2 : 1;
      ctx.strokeRect(x + 1, y + 1, size - 2, size - 2);
      if (showLabels && size >= 22) {
        ctx.fillStyle = isPrimary ? '#4ecdc4' : 'rgba(209,250,229,0.92)';
        ctx.font = `${Math.max(9, Math.min(12, size / 3))}px system-ui, sans-serif`;
        ctx.fillText(name, x + 3, y + Math.min(size - 3, 12));
      }
    }

    // Active unmapped cell highlight
    if (activeEmptyCell) {
      const [ec, er] = activeEmptyCell;
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 2]);
      ctx.strokeRect(ec * size + 1, er * size + 1, size - 2, size - 2);
      ctx.setLineDash([]);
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
      ctx.fillStyle = atlasMode === 'assign' ? 'rgba(78,205,196,0.28)' : 'rgba(99,179,237,0.18)';
      ctx.strokeStyle = atlasMode === 'assign' ? '#4ecdc4' : '#63b3ed';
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
    selectedSet,
    activeEmptyCell,
    hoverCell,
    dragRect,
    textures,
    diagnostics,
    showLabels,
    atlasMode,
    imageVersion,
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

  const assignToCells = useCallback(
    (c0, r0, c1, r1, targetName = selectedTexture) => {
      if (!targetName) return;
      const minC = Math.max(0, Math.min(c0, c1));
      const maxC = Math.min(cols - 1, Math.max(c0, c1));
      const minR = Math.max(0, Math.min(r0, r1));
      const maxR = Math.min(rows - 1, Math.max(r0, r1));
      if (minC > maxC || minR > maxR) return;
      commitData(current => {
        if (!current) return current;
        const next = { ...current.textures };
        if (minC === maxC && minR === maxR) {
          next[targetName] = [minC, minR];
        } else {
          for (let r = minR; r <= maxR; r++) {
            for (let c = minC; c <= maxC; c++) {
              const base = `${targetName}_${c}_${r}`;
              let name = base;
              let index = 1;
              while (name in next) name = `${base}_${++index}`;
              next[name] = [c, r];
            }
          }
        }
        return { ...current, textures: next };
      });
      setActiveEmptyCell(null);
      setAtlasMode('select');
    },
    [selectedTexture, cols, rows, commitData]
  );

  const createTextureAtCell = useCallback(
    (c, r) => {
      const base = `TILE_${c}_${r}`;
      const name = uniqueName(base, textures);
      commitData(current => {
        if (!current) return current;
        return {
          ...current,
          textures: { ...current.textures, [name]: [c, r] },
        };
      });
      setSelectedTexture(name);
      setSelectedTextures([name]);
      setActiveEmptyCell(null);
    },
    [textures, uniqueName, commitData]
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

  const commitRename = useCallback(
    (from, raw) => {
      const clean = String(raw || '').trim();
      if (!clean || clean === from) {
        setRenameDraft(from || '');
        setSaveError('');
        return;
      }
      if (data?.textures && clean in data.textures) {
        setSaveError(`Texture "${clean}" already exists.`);
        return;
      }
      setSaveError('');
      commitData(current => renameTextureInTileset(current, from, clean));
      setSelectedTexture(clean);
      setSelectedTextures(prev => prev.map(n => (n === from ? clean : n)));
      setRenameDraft(clean);
      onRenameTexture?.(from, clean);
    },
    [data?.textures, commitData, onRenameTexture]
  );

  const removeTexture = useCallback(
    name => {
      commitData(current => {
        if (!current?.textures?.[name]) return current;
        const nextTextures = { ...current.textures };
        delete nextTextures[name];
        const prune = obj => {
          if (!obj || !(name in obj)) return obj;
          const copy = { ...obj };
          delete copy[name];
          return copy;
        };
        return {
          ...current,
          textures: nextTextures,
          ...(current.animations ? { animations: prune(current.animations) } : {}),
          ...(current.sideTextures ? { sideTextures: prune(current.sideTextures) } : {}),
          ...(current.tileMetadata ? { tileMetadata: prune(current.tileMetadata) } : {}),
          ...(current.emissive ? { emissive: prune(current.emissive) } : {}),
          ...(current.tileLights ? { tileLights: prune(current.tileLights) } : {}),
          ...(current.tileEmitters ? { tileEmitters: prune(current.tileEmitters) } : {}),
        };
      });
      setSelectedTexture(prev => (prev === name ? '' : prev));
      setSelectedTextures(prev => prev.filter(n => n !== name));
    },
    [commitData]
  );

  const duplicateTexture = useCallback(
    name => {
      const pos = textures[name];
      if (!pos) return;
      const nextName = uniqueName(`${name}_COPY`, textures);
      const nextCol = Math.min(cols - 1, (pos[0] ?? 0) + 1);
      commitData(current => {
        if (!current) return current;
        return {
          ...current,
          textures: { ...current.textures, [nextName]: [nextCol, pos[1] ?? 0] },
          ...(current.sideTextures?.[name]
            ? { sideTextures: { ...current.sideTextures, [nextName]: current.sideTextures[name] } }
            : {}),
          ...(current.tileMetadata?.[name]
            ? {
                tileMetadata: {
                  ...current.tileMetadata,
                  [nextName]: JSON.parse(JSON.stringify(current.tileMetadata[name])),
                },
              }
            : {}),
          ...(current.emissive?.[name]
            ? { emissive: { ...current.emissive, [nextName]: current.emissive[name] } }
            : {}),
          ...(current.tileLights?.[name]
            ? {
                tileLights: {
                  ...current.tileLights,
                  [nextName]: JSON.parse(JSON.stringify(current.tileLights[name])),
                },
              }
            : {}),
          ...(current.tileEmitters?.[name]
            ? {
                tileEmitters: {
                  ...current.tileEmitters,
                  [nextName]: JSON.parse(JSON.stringify(current.tileEmitters[name])),
                },
              }
            : {}),
        };
      });
      setSelectedTexture(nextName);
      setSelectedTextures([nextName]);
    },
    [textures, cols, uniqueName, commitData]
  );

  const addTexture = () => {
    const targetCell = activeEmptyCell || [0, 0];
    const name = uniqueName('TEXTURE', textures);
    patch({ textures: { ...textures, [name]: targetCell } });
    setSelectedTexture(name);
    setSelectedTextures([name]);
    setActiveEmptyCell(null);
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

  // Bulk editing helpers for multi-selection
  const bulkSetFlag = (flag, checked) => {
    commitData(cur => {
      const tileMetadata = { ...(cur.tileMetadata || {}) };
      for (const name of selectedTextures) {
        const entry = { ...(tileMetadata[name] || {}) };
        entry.flags = { ...(entry.flags || {}), [flag]: checked };
        tileMetadata[name] = entry;
      }
      return { ...cur, tileMetadata };
    });
  };

  const bulkSetEmissive = checked => {
    commitData(cur => {
      const emissive = { ...(cur.emissive || {}) };
      for (const name of selectedTextures) {
        if (checked) emissive[name] = 1.0;
        else delete emissive[name];
      }
      return { ...cur, emissive };
    });
  };

  const bulkSetEmitter = preset => {
    commitData(cur => {
      const tileEmitters = { ...(cur.tileEmitters || {}) };
      for (const name of selectedTextures) {
        if (preset) tileEmitters[name] = { preset, rate: tileEmitters[name]?.rate ?? 4 };
        else delete tileEmitters[name];
      }
      return { ...cur, tileEmitters };
    });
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
    setContextMenu(null);
    if (event.button === 2) return;
    const cell = cellFromEvent(event);
    if (!cell) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      c0: cell[0],
      r0: cell[1],
      c1: cell[0],
      r1: cell[1],
      shiftKey: event.shiftKey || event.metaKey || event.ctrlKey,
    };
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
    if (!drag) return;

    if (atlasMode === 'assign') {
      assignToCells(drag.c0, drag.r0, drag.c1, drag.r1);
      return;
    }

    // Select mode: single click selects mapped texture (or highlights empty cell);
    // drag rectangle selects all mapped textures inside the rectangle.
    const minC = Math.min(drag.c0, drag.c1);
    const maxC = Math.max(drag.c0, drag.c1);
    const minR = Math.min(drag.r0, drag.r1);
    const maxR = Math.max(drag.r0, drag.r1);

    if (minC === maxC && minR === maxR) {
      const hitName = cellToTextureMap.get(`${minC},${minR}`);
      if (hitName) {
        setActiveEmptyCell(null);
        setSelectedTexture(hitName);
        if (drag.shiftKey) {
          setSelectedTextures(prev =>
            prev.includes(hitName) ? prev.filter(n => n !== hitName) : [...prev, hitName]
          );
        } else {
          setSelectedTextures([hitName]);
        }
      } else {
        setActiveEmptyCell([minC, minR]);
      }
    } else {
      const hits = [];
      for (const [name, pos] of Object.entries(textures)) {
        if (
          Array.isArray(pos) &&
          pos[0] >= minC &&
          pos[0] <= maxC &&
          pos[1] >= minR &&
          pos[1] <= maxR
        ) {
          hits.push(name);
        }
      }
      if (hits.length > 0) {
        setActiveEmptyCell(null);
        setSelectedTexture(hits[0]);
        setSelectedTextures(hits);
      } else {
        setActiveEmptyCell([minC, minR]);
      }
    }
  };

  const onContextMenu = event => {
    event.preventDefault();
    const cell = cellFromEvent(event);
    if (!cell) return;
    const hitName = cellToTextureMap.get(`${cell[0]},${cell[1]}`) || null;
    setContextMenu({
      x: event.clientX,
      y: event.clientY,
      cell,
      textureName: hitName,
    });
  };

  const onWheel = event => {
    if (!event.ctrlKey && !event.metaKey) return;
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
      toast.success(documentPath ? `Saved ${documentPath}` : 'Saved tileset');
    } catch (cause) {
      setSaveError(cause?.message || 'Save failed');
    }
  }, [data, onSave, documentPath, toast]);

  useEffect(() => {
    if (!documentPath) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', { detail: { path: documentPath, dirty } })
    );
  }, [documentPath, dirty]);

  useShellSave(documentPath, () => (dirty ? handleSave() : undefined));

  if (!data) {
    return (
      <div role="alert" className="ps-tileset-editor__fatal">
        {error || 'Loading tileset…'}
      </div>
    );
  }

  const coordinate = textures[selectedTexture] || [0, 0];
  const isMultiSelect = selectedTextures.length > 1;

  const previewTileName =
    tileSelection && tilesUsingTexture.includes(tileSelection)
      ? tileSelection
      : tilesUsingTexture[0] || textureUsage?.[selectedTexture] || null;
  const activeTileName = previewTileName;
  const activeTileDef = activeTileName && localTiles ? localTiles[activeTileName] : null;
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
    {
      key: 'atlas',
      label: `Atlas (${textureNames.length})`,
      icon: <MapIcon size={13} aria-hidden="true" />,
    },
    { key: 'setup', label: 'Setup', icon: <Settings size={13} aria-hidden="true" /> },
  ];
  if (issueCount > 0) {
    tabItems.push({
      key: 'issues',
      label: `Issues (${issueCount})`,
      icon: <AlertTriangle size={13} aria-hidden="true" />,
    });
  }

  const inspectorTabItems = [
    { key: 'mapping', label: 'Mapping' },
    { key: 'faces', label: '3D Faces' },
    { key: 'lighting', label: 'Light & VFX' },
    { key: 'animation', label: 'Anim' },
  ];

  const header = (
    <header className="ps-tileset-editor__header">
      <div className="ps-tileset-editor__title">
        <h2>{data.name || 'Tileset'}</h2>
        <p>
          {textureNames.length} texture{textureNames.length === 1 ? '' : 's'} · {cols}×{rows} cells
          · {tileSize}px
          {imageAsset ? '' : ' · atlas missing'}
        </p>
      </div>
      <div className="ps-tileset-editor__header-actions">
        <TilesetSiblingSwitcher
          active="tileset"
          siblingLinks={siblingLinks}
          onOpenSibling={onOpenSibling}
        />
        <Button size="small" variant="ghost" disabled={!canUndo} onClick={undo}>
          Undo
        </Button>
        <Button size="small" variant="ghost" disabled={!canRedo} onClick={redo}>
          Redo
        </Button>
        <span
          className={`ps-tileset-editor__dirty${dirty ? ' is-dirty' : ''}`}
          role="status"
          aria-live="polite"
        >
          {dirty ? '● Unsaved changes' : '✓ Saved'}
        </span>
        <Button variant="primary" size="small" disabled={!dirty} onClick={handleSave}>
          Save tileset
        </Button>
      </div>
    </header>
  );

  return (
    <main className="ps-tileset-editor" aria-label="Tileset editor" ref={rootRef}>
      <ToolInspectorLayout
        header={header}
        stage={
          <>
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

            <div className="ps-tileset-editor__tab-row">
              <Tabs
                items={tabItems}
                activeKey={tab}
                onChange={setTab}
                ariaLabel="Tileset sections"
              />
              <label className="ps-tileset-editor__label-toggle">
                <input
                  type="checkbox"
                  checked={showLabels}
                  onChange={() => setShowLabels(v => !v)}
                />
                Labels
              </label>
            </div>

            {tab === 'atlas' && (
              <section className="ps-tileset-editor__sheet-studio" aria-label="Atlas workspace">
                {/* Left Dock: Live Texture Palette */}
                <aside className="ps-tileset-editor__sheet-palette">
                  <div className="ps-tileset-editor__texture-toolbar">
                    <Input
                      placeholder="Filter textures…"
                      value={filter}
                      onChange={e => setFilter(e.target.value)}
                      aria-label="Quick filter textures"
                    />
                    <Button size="small" variant="primary" onClick={addTexture}>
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
                      const isSelected = selectedSet.has(name) || name === selectedTexture;
                      return (
                        <button
                          key={name}
                          type="button"
                          className={`${isSelected ? 'is-selected' : ''}${flagged ? ' is-invalid' : ''}`}
                          onClick={e => {
                            setActiveEmptyCell(null);
                            setSelectedTexture(name);
                            if (e.shiftKey || e.metaKey || e.ctrlKey) {
                              setSelectedTextures(prev =>
                                prev.includes(name) ? prev.filter(n => n !== name) : [...prev, name]
                              );
                            } else {
                              setSelectedTextures([name]);
                            }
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
                                title="This cell is shared with another texture"
                              >
                                shared
                              </span>
                            )}
                            <span className="ps-tileset-editor__texture-icons" aria-hidden="true">
                              {data.animations?.[name] ? (
                                <span title="Animated">
                                  <Film size={11} aria-hidden="true" />
                                </span>
                              ) : null}
                              {data.emissive?.[name] ? (
                                <span title="Emissive glow">
                                  <Sparkles size={11} aria-hidden="true" />
                                </span>
                              ) : null}
                              {data.tileLights?.[name] ? (
                                <span title="Attached point light">
                                  <Lightbulb size={11} aria-hidden="true" />
                                </span>
                              ) : null}
                              {data.tileEmitters?.[name] ? (
                                <span title="Attached particle emitter">
                                  <Flame size={11} aria-hidden="true" />
                                </span>
                              ) : null}
                            </span>
                          </span>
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

                {/* Center: Interactive Atlas Sheet Canvas */}
                <div className="ps-tileset-editor__sheet-panel">
                  <div className="ps-tileset-editor__sheet-toolbar">
                    <div className="ps-row-sm">
                      <Button
                        size="small"
                        variant={atlasMode === 'select' ? 'primary' : 'ghost'}
                        onClick={() => setAtlasMode('select')}
                        aria-pressed={atlasMode === 'select'}
                      >
                        Select
                      </Button>
                      <Button
                        size="small"
                        variant={atlasMode === 'assign' ? 'primary' : 'ghost'}
                        disabled={!selectedTexture}
                        onClick={() => setAtlasMode(m => (m === 'assign' ? 'select' : 'assign'))}
                        aria-pressed={atlasMode === 'assign'}
                        title="Click or drag a cell on the atlas to assign the selected texture"
                      >
                        Assign / Pick Cell
                      </Button>
                      <span className="ps-tileset-editor__sheet-info">
                        {cols}×{rows} · {tileSize}px
                        {hoverCell ? ` · cell ${hoverCell[0]}, ${hoverCell[1]}` : ''}
                      </span>
                    </div>
                    <div className="ps-tileset-editor__zoom" role="group" aria-label="Zoom">
                      <Button
                        size="small"
                        variant="ghost"
                        onClick={() => setZoom(z => clamp(z - 1, 1, 12))}
                        aria-label="Zoom out"
                      >
                        −
                      </Button>
                      <span className="ps-tileset-editor__zoom-level">{zoom}×</span>
                      <Button
                        size="small"
                        variant="ghost"
                        onClick={() => setZoom(z => clamp(z + 1, 1, 12))}
                        aria-label="Zoom in"
                      >
                        +
                      </Button>
                      <Button
                        size="small"
                        variant="ghost"
                        onClick={fitToView}
                        title="Fit sheet to view"
                      >
                        Fit
                      </Button>
                      <Button
                        size="small"
                        variant={pip ? 'primary' : 'ghost'}
                        onClick={() => setPip(v => !v)}
                        title="Toggle magnifier"
                        aria-label="Toggle magnifier"
                        aria-pressed={pip}
                      >
                        <Search size={13} aria-hidden="true" />
                      </Button>
                      <Button
                        size="small"
                        variant="ghost"
                        onClick={autoSliceRow}
                        title="Auto-map unmapped cells on hovered/active row"
                      >
                        Auto-slice row
                      </Button>
                    </div>
                  </div>

                  {!imageAsset && (
                    <div className="ps-tileset-editor__notice" role="status">
                      No atlas image resolved for <code>{data.src || '(no src)'}</code>. Pick the
                      atlas from <strong>Setup</strong> so swatches and the preview appear.
                    </div>
                  )}

                  <div className="ps-tileset-editor__sheet-wrap ps-rel" ref={wrapRef}>
                    <div className="ps-tileset-editor__canvas-stack">
                      <canvas
                        ref={canvasRef}
                        className={`ps-tileset-editor__sheet-canvas${atlasMode === 'assign' ? ' is-placing' : ''}`}
                        aria-label="Tileset sheet. Select mode picks cells or drags multi-cell selections; Assign mode maps cells; right-click for actions."
                        onPointerDown={onPointerDown}
                        onPointerMove={onPointerMove}
                        onPointerLeave={() => setHoverCell(null)}
                        onPointerUp={onPointerUp}
                        onPointerCancel={onPointerUp}
                        onDoubleClick={event => {
                          const cell = cellFromEvent(event);
                          if (!cell) return;
                          if (!cellToTextureMap.has(`${cell[0]},${cell[1]}`)) {
                            createTextureAtCell(cell[0], cell[1]);
                          }
                        }}
                        onWheel={onWheel}
                        onContextMenu={onContextMenu}
                      />
                    </div>
                    {pip && hoverCell && (
                      <div className="ps-tileset-editor__pip">
                        <CellSwatch
                          image={imageRef.current}
                          tileSize={tileSize}
                          pos={hoverCell}
                          cols={cols}
                          rows={rows}
                          large
                        />
                        <div className="ps-tileset-editor__pip-meta">
                          <div className="ps-tileset-editor__pip-title">
                            Cell {hoverCell[0]}, {hoverCell[1]}
                          </div>
                          <div>
                            {cellToTextureMap.get(`${hoverCell[0]},${hoverCell[1]}`) || 'Unmapped'}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="ps-tileset-editor__hint-row">
                    <p className="ps-tileset-editor__hint">
                      {atlasMode === 'assign' ? (
                        <>
                          Assigning <strong>{selectedTexture}</strong> — click a cell to map it (or
                          drag a strip).{' '}
                          <button
                            type="button"
                            className="ps-link"
                            onClick={() => setAtlasMode('select')}
                          >
                            Done
                          </button>
                        </>
                      ) : activeEmptyCell ? (
                        <>
                          Unmapped cell ({activeEmptyCell[0]}, {activeEmptyCell[1]}).{' '}
                          <button
                            type="button"
                            className="ps-link"
                            onClick={() =>
                              createTextureAtCell(activeEmptyCell[0], activeEmptyCell[1])
                            }
                          >
                            + Create Tile Here
                          </button>
                          {selectedTexture && (
                            <>
                              {' · '}
                              <button
                                type="button"
                                className="ps-link"
                                onClick={() =>
                                  assignToCells(
                                    activeEmptyCell[0],
                                    activeEmptyCell[1],
                                    activeEmptyCell[0],
                                    activeEmptyCell[1]
                                  )
                                }
                              >
                                Move {selectedTexture} here
                              </button>
                            </>
                          )}
                        </>
                      ) : (
                        'Select mode: click a cell to inspect, drag to multi-select, right-click for actions. ⌘/Ctrl + wheel zooms.'
                      )}
                    </p>
                    {selectedIssue && (
                      <span className="ps-tileset-editor__badge ps-tileset-editor__badge--warn">
                        ⚠ {selectedIssue}
                      </span>
                    )}
                  </div>
                </div>

                <TilesetTextureInspector
                  data={data}
                  isMultiSelect={isMultiSelect}
                  selectedTexture={selectedTexture}
                  selectedTextures={selectedTextures}
                  setSelectedTextures={setSelectedTextures}
                  textureNames={textureNames}
                  inspectorTab={inspectorTab}
                  setInspectorTab={setInspectorTab}
                  inspectorTabItems={inspectorTabItems}
                  renameDraft={renameDraft}
                  setRenameDraft={setRenameDraft}
                  commitRename={commitRename}
                  duplicateTexture={duplicateTexture}
                  removeTexture={removeTexture}
                  setTextureCoordinate={setTextureCoordinate}
                  setAtlasMode={setAtlasMode}
                  bulkSetFlag={bulkSetFlag}
                  bulkSetEmissive={bulkSetEmissive}
                  bulkSetEmitter={bulkSetEmitter}
                  tilesUsingTexture={tilesUsingTexture}
                  activeTileName={activeTileName}
                  activeTileDef={activeTileDef}
                  tileLayerNames={tileLayerNames}
                  activeLayer={activeLayer}
                  layerSelection={layerSelection}
                  setLayerSelection={setLayerSelection}
                  matchingLayerIndex={matchingLayerIndex}
                  previewTileName={previewTileName}
                  localTiles={localTiles}
                  setLocalTiles={setLocalTiles}
                  setTileSelection={setTileSelection}
                  onCreateTileForTexture={onCreateTileForTexture}
                  commitData={commitData}
                  imageRef={imageRef}
                  tileSize={tileSize}
                  geometry={geometry}
                  onOpenSibling={onOpenSibling}
                  siblingLinks={siblingLinks}
                  cols={cols}
                  rows={rows}
                  coordinate={coordinate}
                  textures={textures}
                />
              </section>
            )}

            {tab === 'setup' && (
              <TilesetSetupTab
                data={data}
                images={images}
                patch={patch}
                commitData={commitData}
                setTab={setTab}
                tileSize={tileSize}
                naturalSize={naturalSize}
                sheetW={sheetW}
                sheetH={sheetH}
                imageAsset={imageAsset}
                cols={cols}
                rows={rows}
                textures={textures}
              />
            )}

            {tab === 'issues' && (
              <TilesetIssuesTab
                data={data}
                diagnostics={diagnostics}
                issueCount={issueCount}
                commitData={commitData}
                setSelectedTexture={setSelectedTexture}
                setSelectedTextures={setSelectedTextures}
                setTab={setTab}
                textureNames={textureNames}
                textures={textures}
                rows={rows}
                cols={cols}
              />
            )}

            {contextMenu && (
              <div
                role="menu"
                className="ps-tileset-editor__context-menu"
                style={{ top: contextMenu.y, left: contextMenu.x }}
                onClick={e => e.stopPropagation()}
              >
                <div className="ps-tileset-editor__context-header">
                  Cell ({contextMenu.cell[0]}, {contextMenu.cell[1]})
                  {contextMenu.textureName ? ` · ${contextMenu.textureName}` : ' · Unmapped'}
                </div>
                {contextMenu.textureName ? (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      className="ps-btn ps-btn-ghost ps-btn-small ps-tileset-editor__context-item"
                      onClick={() => {
                        setSelectedTexture(contextMenu.textureName);
                        setSelectedTextures([contextMenu.textureName]);
                        setContextMenu(null);
                      }}
                    >
                      Select {contextMenu.textureName}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="ps-btn ps-btn-ghost ps-btn-small ps-tileset-editor__context-item"
                      onClick={() => {
                        duplicateTexture(contextMenu.textureName);
                        setContextMenu(null);
                      }}
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="ps-btn ps-btn-ghost ps-btn-small ps-tileset-editor__context-item--danger"
                      onClick={() => {
                        removeTexture(contextMenu.textureName);
                        setContextMenu(null);
                      }}
                    >
                      Clear Cell / Delete
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    className="ps-btn ps-btn-ghost ps-btn-small ps-tileset-editor__context-item"
                    onClick={() => {
                      createTextureAtCell(contextMenu.cell[0], contextMenu.cell[1]);
                      setContextMenu(null);
                    }}
                  >
                    Create Tile Here
                  </button>
                )}
                {selectedTexture && (
                  <button
                    type="button"
                    role="menuitem"
                    className="ps-btn ps-btn-ghost ps-btn-small ps-tileset-editor__context-item"
                    onClick={() => {
                      assignToCells(
                        contextMenu.cell[0],
                        contextMenu.cell[1],
                        contextMenu.cell[0],
                        contextMenu.cell[1]
                      );
                      setContextMenu(null);
                    }}
                  >
                    Assign {selectedTexture} Here
                  </button>
                )}
              </div>
            )}
          </>
        }
      />
    </main>
  );
}

TilesetEditor.propTypes = {
  content: PropTypes.string,
  documentPath: PropTypes.string,
  images: PropTypes.arrayOf(PropTypes.object),
  onSave: PropTypes.func,
  onRenameTexture: PropTypes.func,
  onCreateTileForTexture: PropTypes.func,
  tiles: PropTypes.object,
  geometry: PropTypes.object,
  textureUsage: PropTypes.object,
  siblingLinks: PropTypes.array,
  onOpenSibling: PropTypes.func,
  onRegisterUndoHandler: PropTypes.func,
};
