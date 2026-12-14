/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – Tileset Editor
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { Button, Input, Tabs } from '@pixospritz/ui';
import TilesetSiblingSwitcher from '../shared/components/TilesetSiblingSwitcher.jsx';
import { keymap } from '../shell/commands/keymap.js';
import { useToolUndoRegistration } from '../shared/hooks/useToolUndoRegistration.js';
import { useUndoHistory } from '../shared/hooks/useUndoHistory.js';
import {
  buildTileTriangles,
  trianglesBounds,
  makeIsoCamera,
  paintTileTriangles,
} from './tileGeometry.js';
import { TileUvMaterialPanel } from './TileUvMaterialPanel.jsx';
import { TilesetImportSection } from './TilesetImportSection.jsx';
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
const TERRAIN_FLAGS = ['solid', 'water', 'hazard', 'stairs', 'noEntry'];
const EMITTER_PRESETS = ['fountain', 'fireflies', 'embers', 'petals', 'pollen', 'sparks', 'water'];

/** Draw the transparency checkerboard in device pixels. */
function paintChecker(ctx, width, height, cell = 8) {
  for (let y = 0; y < height; y += cell) {
    for (let x = 0; x < width; x += cell) {
      ctx.fillStyle = (x / cell + y / cell) % 2 === 0 ? CHECKER_DARK : CHECKER_LIGHT;
      ctx.fillRect(x, y, cell, cell);
    }
  }
}

/**
 * Atomically rename a texture key across all dependent tileset maps
 * (textures, animations, sideTextures, tileMetadata, emissive, tileLights, tileEmitters).
 */
export function renameTextureInTileset(current, from, clean) {
  if (!current?.textures?.[from] || !clean || clean === from || clean in current.textures) {
    return current;
  }

  const nextTextures = {};
  for (const [k, v] of Object.entries(current.textures)) {
    nextTextures[k === from ? clean : k] = v;
  }

  const migrateKeyedMap = map => {
    if (!map || typeof map !== 'object') return map;
    if (!(from in map)) return map;
    const out = {};
    for (const [k, v] of Object.entries(map)) {
      out[k === from ? clean : k] = v;
    }
    return out;
  };

  let nextAnimations = current.animations;
  if (current.animations && typeof current.animations === 'object') {
    nextAnimations = {};
    for (const [animKey, animVal] of Object.entries(current.animations)) {
      const targetKey = animKey === from ? clean : animKey;
      if (Array.isArray(animVal)) {
        nextAnimations[targetKey] = animVal.map(t => (t === from ? clean : t));
      } else if (animVal && typeof animVal === 'object') {
        nextAnimations[targetKey] = {
          ...animVal,
          ...(Array.isArray(animVal.frames)
            ? { frames: animVal.frames.map(t => (t === from ? clean : t)) }
            : {}),
        };
      } else {
        nextAnimations[targetKey] = animVal;
      }
    }
  }

  let nextSideTextures = current.sideTextures;
  if (current.sideTextures && typeof current.sideTextures === 'object') {
    nextSideTextures = {};
    for (const [k, v] of Object.entries(current.sideTextures)) {
      nextSideTextures[k === from ? clean : k] = v === from ? clean : v;
    }
  }

  const nextTileMetadata = migrateKeyedMap(current.tileMetadata);
  const nextEmissive = migrateKeyedMap(current.emissive);
  const nextTileLights = migrateKeyedMap(current.tileLights);
  const nextTileEmitters = migrateKeyedMap(current.tileEmitters);

  return {
    ...current,
    textures: nextTextures,
    ...(nextAnimations !== undefined ? { animations: nextAnimations } : {}),
    ...(nextSideTextures !== undefined ? { sideTextures: nextSideTextures } : {}),
    ...(nextTileMetadata !== undefined ? { tileMetadata: nextTileMetadata } : {}),
    ...(nextEmissive !== undefined ? { emissive: nextEmissive } : {}),
    ...(nextTileLights !== undefined ? { tileLights: nextTileLights } : {}),
    ...(nextTileEmitters !== undefined ? { tileEmitters: nextTileEmitters } : {}),
  };
}

export default function TilesetEditor({
  content,
  documentPath = null,
  images = [],
  onSave,
  onRenameTexture = null,
  tiles = null,
  geometry = null,
  textureUsage = null,
  siblingLinks = null,
  onOpenSibling = null,
  onRegisterUndoHandler = null,
}) {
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
    if (!tiles || !selectedTexture) return [];
    return Object.keys(tiles).filter(name => {
      const def = tiles[name];
      if (!Array.isArray(def)) return false;
      for (let i = 1; i < def.length; i += 3) if (def[i] === selectedTexture) return true;
      return false;
    });
  }, [tiles, selectedTexture]);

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
  const activeTileDef = activeTileName && tiles ? tiles[activeTileName] : null;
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
    { key: 'atlas', label: `Atlas (${textureNames.length})`, icon: '🗺️' },
    { key: 'setup', label: 'Setup', icon: '⚙️' },
  ];
  if (issueCount > 0) {
    tabItems.push({ key: 'issues', label: `Issues (${issueCount})`, icon: '⚠️' });
  }

  const inspectorTabItems = [
    { key: 'mapping', label: 'Mapping' },
    { key: 'faces', label: '3D Faces' },
    { key: 'lighting', label: 'Light & VFX' },
    { key: 'animation', label: 'Anim' },
  ];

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

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <Tabs items={tabItems} activeKey={tab} onChange={setTab} ariaLabel="Tileset sections" />
        <label className="ps-tileset-editor__label-toggle">
          <input type="checkbox" checked={showLabels} onChange={() => setShowLabels(v => !v)} />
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
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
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
                <Button size="small" variant="ghost" onClick={fitToView} title="Fit sheet to view">
                  Fit
                </Button>
                <Button
                  size="small"
                  variant={pip ? 'primary' : 'ghost'}
                  onClick={() => setPip(v => !v)}
                  title="Toggle magnifier"
                  aria-pressed={pip}
                >
                  🔍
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
                  className={`ps-tileset-editor__sheet-canvas${atlasMode === 'assign' ? ' is-placing' : ''}`}
                  aria-label="Tileset sheet. Select mode picks cells or drags multi-cell selections; Assign mode maps cells; right-click for actions."
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerLeave={() => setHoverCell(null)}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                  onWheel={onWheel}
                  onContextMenu={onContextMenu}
                />
              </div>
              {pip && hoverCell && (
                <div
                  style={{
                    position: 'sticky',
                    bottom: 8,
                    left: 8,
                    alignSelf: 'flex-end',
                    background: 'var(--color-bg-elevated)',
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
                    Assigning <strong>{selectedTexture}</strong> — click a cell to map it (or drag a
                    strip).{' '}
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
                      onClick={() => createTextureAtCell(activeEmptyCell[0], activeEmptyCell[1])}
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

          {/* Right Inspector: Bulk Inspector OR Single Texture Tabbed Inspector */}
          {isMultiSelect ? (
            <aside className="ps-tileset-editor__sheet-inspector" aria-label="Bulk tile inspector">
              <div
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <strong>{selectedTextures.length} textures selected</strong>
                <Button
                  size="small"
                  variant="ghost"
                  onClick={() => setSelectedTextures(selectedTexture ? [selectedTexture] : [])}
                >
                  Clear multi
                </Button>
              </div>
              <p className="ps-tileset-editor__hint" style={{ margin: '4px 0 10px' }}>
                {selectedTextures.slice(0, 8).join(', ')}
                {selectedTextures.length > 8 ? ` +${selectedTextures.length - 8} more` : ''}
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 11 }}>
                <div>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>Bulk Terrain Flags</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {TERRAIN_FLAGS.map(flag => {
                      const allOn = selectedTextures.every(
                        n => data.tileMetadata?.[n]?.flags?.[flag]
                      );
                      return (
                        <label
                          key={flag}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          <input
                            type="checkbox"
                            checked={allOn}
                            onChange={e => bulkSetFlag(flag, e.target.checked)}
                          />
                          {flag}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={selectedTextures.every(n => Boolean(data.emissive?.[n]))}
                    onChange={e => bulkSetEmissive(e.target.checked)}
                  />
                  <span>Bulk Self-Illuminated (Emissive)</span>
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span>Bulk Particle Emitter</span>
                  <select
                    className="ps-input"
                    defaultValue=""
                    onChange={e => bulkSetEmitter(e.target.value)}
                  >
                    <option value="">(None / Clear emitter)</option>
                    {EMITTER_PRESETS.map(p => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </aside>
          ) : selectedTexture ? (
            <aside
              className="ps-tileset-editor__sheet-inspector"
              aria-label="Selected texture inspector"
            >
              <Tile3DPreview
                image={imageRef.current}
                tileset={data}
                geometry={geometry}
                tileDef={activeTileDef}
                layer={activeLayer}
                size={156}
              />
              <div className="ps-tileset-editor__3d-meta">
                {activeTileDef ? (
                  <>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%' }}>
                      {tilesUsingTexture.length > 1 ? (
                        <select className="ps-tileset-editor__select" style={{ flex: 1, minWidth: 0 }} value={previewTileName || ''} aria-label="Tile to preview" onChange={event => setTileSelection(event.target.value)}>
                          {tilesUsingTexture.map(name => (
                            <option key={name} value={name}>{name}</option>
                          ))}
                        </select>
                      ) : (
                        <strong style={{ flex: 1, minWidth: 0 }}>{activeTileName}</strong>
                      )}
                      {onOpenSibling && siblingLinks?.find(l => l.id === 'tiles')?.path && (
                        <Button size="small" variant="ghost" onClick={() => onOpenSibling(siblingLinks.find(l => l.id === 'tiles').path)} title={`Edit ${activeTileName} in Tiles editor`}>↗ Tile</Button>
                      )}
                    </div>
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

              <Tabs
                items={inspectorTabItems}
                activeKey={inspectorTab}
                onChange={setInspectorTab}
                ariaLabel="Inspector sections"
              />

              {inspectorTab === 'mapping' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                  <div className="ps-tileset-editor__coordinate-fields">
                    <label style={{ gridColumn: '1 / -1' }}>
                      <span>Name</span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <Input
                          value={renameDraft}
                          onChange={e => setRenameDraft(e.target.value)}
                          onBlur={() => commitRename(selectedTexture, renameDraft)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitRename(selectedTexture, renameDraft);
                            } else if (e.key === 'Escape') {
                              setRenameDraft(selectedTexture);
                            }
                          }}
                          aria-label="Texture name"
                        />
                        <Button
                          size="small"
                          variant="secondary"
                          disabled={!renameDraft.trim() || renameDraft.trim() === selectedTexture}
                          onClick={() => commitRename(selectedTexture, renameDraft)}
                        >
                          Rename
                        </Button>
                      </div>
                    </label>
                    <label>
                      <span>Col</span>
                      <input
                        type="number"
                        className="ps-input"
                        min={0}
                        max={cols - 1}
                        value={coordinate[0]}
                        onChange={e => setTextureCoordinate(selectedTexture, 0, e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Row</span>
                      <input
                        type="number"
                        className="ps-input"
                        min={0}
                        max={rows - 1}
                        value={coordinate[1]}
                        onChange={e => setTextureCoordinate(selectedTexture, 1, e.target.value)}
                      />
                    </label>
                  </div>

                  {activeTileDef && tileLayerNames.length > 1 && (
                    <label
                      style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11 }}
                    >
                      <span>3D Preview Layer</span>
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

                  <div style={{ display: 'flex', gap: 6 }}>
                    <Button
                      size="small"
                      variant="secondary"
                      style={{ flex: 1 }}
                      onClick={() => setAtlasMode('assign')}
                    >
                      Pick Cell
                    </Button>
                    <Button
                      size="small"
                      variant="secondary"
                      style={{ flex: 1 }}
                      onClick={() => duplicateTexture(selectedTexture)}
                    >
                      Duplicate
                    </Button>
                  </div>
                  <Button
                    size="small"
                    variant="danger"
                    onClick={() => removeTexture(selectedTexture)}
                  >
                    Remove mapping
                  </Button>
                </div>
              )}

              {inspectorTab === 'faces' && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                    marginTop: 8,
                    fontSize: 11,
                  }}
                >
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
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
                      {textureNames.map(t => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span>Collision &amp; Terrain Flags</span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {TERRAIN_FLAGS.map(flag => {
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

                  <TileUvMaterialPanel
                    image={imageRef.current}
                    tileSize={tileSize}
                    cellPos={textures[selectedTexture]}
                    cols={cols}
                    rows={rows}
                    metadata={data.tileMetadata?.[selectedTexture]}
                    onChangeMetadata={nextMeta =>
                      commitData(cur => ({
                        ...cur,
                        tileMetadata: {
                          ...(cur.tileMetadata || {}),
                          [selectedTexture]: nextMeta,
                        },
                      }))
                    }
                  />
                </div>
              )}

              {inspectorTab === 'lighting' && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                    marginTop: 8,
                    fontSize: 11,
                  }}
                >
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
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
                            <input
                              type="number"
                              className="ps-input"
                              min={0.5}
                              max={20}
                              step={0.5}
                              value={data.tileLights[selectedTexture].radius ?? 4.5}
                              onChange={e => {
                                const val = Number(e.target.value) || 4.5;
                                commitData(cur => ({
                                  ...cur,
                                  tileLights: {
                                    ...(cur.tileLights || {}),
                                    [selectedTexture]: {
                                      ...(cur.tileLights?.[selectedTexture] || {}),
                                      radius: val,
                                    },
                                  },
                                }));
                              }}
                            />
                          </label>
                          <label>
                            <span>Intensity</span>
                            <input
                              type="number"
                              className="ps-input"
                              min={0.1}
                              max={5}
                              step={0.1}
                              value={data.tileLights[selectedTexture].intensity ?? 1.2}
                              onChange={e => {
                                const val = Number(e.target.value) || 1.2;
                                commitData(cur => ({
                                  ...cur,
                                  tileLights: {
                                    ...(cur.tileLights || {}),
                                    [selectedTexture]: {
                                      ...(cur.tileLights?.[selectedTexture] || {}),
                                      intensity: val,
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
                              tileEmitters[selectedTexture] = { preset: 'embers', rate: 4 };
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
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 68px', gap: 4 }}>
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
                            {EMITTER_PRESETS.map(p => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          <span>Rate</span>
                          <input
                            type="number"
                            className="ps-input"
                            min={1}
                            max={30}
                            value={data.tileEmitters[selectedTexture].rate ?? 4}
                            onChange={e => {
                              const rate = Number(e.target.value) || 4;
                              commitData(cur => ({
                                ...cur,
                                tileEmitters: {
                                  ...(cur.tileEmitters || {}),
                                  [selectedTexture]: {
                                    ...(cur.tileEmitters?.[selectedTexture] || {}),
                                    rate,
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
              )}

              {inspectorTab === 'animation' && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    marginTop: 8,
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
                      <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                        <span>Frame Texture Names (comma-separated)</span>
                        <Input
                          placeholder="tex1, tex2, ..."
                          value={(data.animations[selectedTexture].frames || []).join(', ')}
                          onChange={e => {
                            const frames = e.target.value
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
                      </label>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4 }}>
                        <label>
                          <span>FPS</span>
                          <input
                            type="number"
                            className="ps-input"
                            min={1}
                            max={60}
                            value={data.animations[selectedTexture].fps ?? 4}
                            onChange={e => {
                              const fps = Number(e.target.value) || 4;
                              commitData(cur => ({
                                ...cur,
                                animations: {
                                  ...(cur.animations || {}),
                                  [selectedTexture]: {
                                    ...(cur.animations?.[selectedTexture] || {}),
                                    fps,
                                  },
                                },
                              }));
                            }}
                          />
                        </label>
                        <label>
                          <span>Scroll U</span>
                          <input
                            type="number"
                            className="ps-input"
                            step={0.05}
                            value={data.animations[selectedTexture].scroll?.[0] ?? 0}
                            onChange={e => {
                              const u = Number(e.target.value) || 0;
                              const prevScroll = data.animations[selectedTexture].scroll || [0, 0];
                              commitData(cur => ({
                                ...cur,
                                animations: {
                                  ...(cur.animations || {}),
                                  [selectedTexture]: {
                                    ...(cur.animations?.[selectedTexture] || {}),
                                    scroll: [u, prevScroll[1] ?? 0],
                                  },
                                },
                              }));
                            }}
                          />
                        </label>
                        <label>
                          <span>Scroll V</span>
                          <input
                            type="number"
                            className="ps-input"
                            step={0.05}
                            value={data.animations[selectedTexture].scroll?.[1] ?? 0}
                            onChange={e => {
                              const v = Number(e.target.value) || 0;
                              const prevScroll = data.animations[selectedTexture].scroll || [0, 0];
                              commitData(cur => ({
                                ...cur,
                                animations: {
                                  ...(cur.animations || {}),
                                  [selectedTexture]: {
                                    ...(cur.animations?.[selectedTexture] || {}),
                                    scroll: [prevScroll[0] ?? 0, v],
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
              )}
            </aside>
          ) : (
            <aside className="ps-tileset-editor__sheet-inspector">
              <p className="ps-tileset-editor__empty">
                Select a cell on the atlas or pick a texture from the list to inspect it.
              </p>
            </aside>
          )}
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
                onChange={e => patch({ name: e.target.value })}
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
                onChange={e => patch({ src: e.target.value })}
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
                <input
                  type="number"
                  className="ps-input"
                  min={1}
                  value={tileSize}
                  onChange={e =>
                    patch({ tileSize: Math.max(1, Math.trunc(Number(e.target.value) || 1)) })
                  }
                  aria-label="Tile size in pixels"
                />
              </label>
              <label>
                <span>Sheet width (px)</span>
                <input
                  type="number"
                  className="ps-input"
                  min={1}
                  value={sheetW}
                  onChange={e =>
                    patch({ sheetSize: [Math.max(1, Number(e.target.value) || 1), sheetH] })
                  }
                  aria-label="Sheet width in pixels"
                />
              </label>
              <label>
                <span>Sheet height (px)</span>
                <input
                  type="number"
                  className="ps-input"
                  min={1}
                  value={sheetH}
                  onChange={e =>
                    patch({ sheetSize: [sheetW, Math.max(1, Number(e.target.value) || 1)] })
                  }
                  aria-label="Sheet height in pixels"
                />
              </label>
            </div>
            <p className="ps-tileset-editor__hint">
              {cols} columns × {rows} rows. Sheet size defaults to the image&apos;s natural pixels —
              override only when the atlas is padded.
            </p>
            {naturalSize && (naturalSize[0] !== sheetW || naturalSize[1] !== sheetH) && (
              <Button
                size="small"
                variant="ghost"
                onClick={() => patch({ sheetSize: [naturalSize[0], naturalSize[1]] })}
              >
                Match image ({naturalSize[0]}×{naturalSize[1]})
              </Button>
            )}
          </div>

          <TilesetImportSection
            sheetW={sheetW}
            sheetH={sheetH}
            tileSize={tileSize}
            cols={cols}
            rows={rows}
            textures={textures}
            onApplyAutoSlice={nextTextures => patch({ textures: nextTextures })}
            onApplyImport={imported => {
              commitData(cur => ({
                ...cur,
                ...(imported.name ? { name: imported.name } : {}),
                ...(imported.tileSize ? { tileSize: imported.tileSize } : {}),
                ...(imported.sheetSize ? { sheetSize: imported.sheetSize } : {}),
                textures: { ...(cur.textures || {}), ...imported.textures },
                ...(imported.tileMetadata
                  ? { tileMetadata: { ...(cur.tileMetadata || {}), ...imported.tileMetadata } }
                  : {}),
                ...(imported.animations
                  ? { animations: { ...(cur.animations || {}), ...imported.animations } }
                  : {}),
              }));
              setTab('atlas');
            }}
          />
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
                        setSelectedTextures([name]);
                        setTab('atlas');
                      }}
                    >
                      {name}
                    </button>
                    <span>{problems.join(' · ')}</span>
                    <Button
                      size="small"
                      variant="ghost"
                      onClick={() => {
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

      {contextMenu && (
        <div
          role="menu"
          style={{
            position: 'fixed',
            top: contextMenu.y,
            left: contextMenu.x,
            zIndex: 1000,
            background: 'var(--color-bg-elevated, #181d27)',
            border: '1px solid var(--color-border-default, #334155)',
            borderRadius: 6,
            padding: 4,
            minWidth: 180,
            boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
          onClick={e => e.stopPropagation()}
        >
          <div style={{ fontSize: 10, padding: '4px 8px', opacity: 0.7 }}>
            Cell ({contextMenu.cell[0]}, {contextMenu.cell[1]})
            {contextMenu.textureName ? ` · ${contextMenu.textureName}` : ' · Unmapped'}
          </div>
          {contextMenu.textureName ? (
            <>
              <button
                type="button"
                role="menuitem"
                className="ps-btn ps-btn-ghost ps-btn-small"
                style={{ justifyContent: 'flex-start' }}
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
                className="ps-btn ps-btn-ghost ps-btn-small"
                style={{ justifyContent: 'flex-start' }}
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
                className="ps-btn ps-btn-ghost ps-btn-small"
                style={{ justifyContent: 'flex-start', color: 'var(--color-error-text)' }}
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
              className="ps-btn ps-btn-ghost ps-btn-small"
              style={{ justifyContent: 'flex-start' }}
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
              className="ps-btn ps-btn-ghost ps-btn-small"
              style={{ justifyContent: 'flex-start' }}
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

/** Faithful 3D tile preview. */
function Tile3DPreview({ image, tileset, geometry, tileDef, layer, size = 168 }) {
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
        <span className="ps-tileset-editor__3d-hint">{'Drag to orbit \u00b7 scroll to zoom'}</span>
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

TilesetEditor.propTypes = {
  content: PropTypes.string,
  documentPath: PropTypes.string,
  images: PropTypes.arrayOf(PropTypes.object),
  onSave: PropTypes.func,
  onRenameTexture: PropTypes.func,
  tiles: PropTypes.object,
  geometry: PropTypes.object,
  textureUsage: PropTypes.object,
  siblingLinks: PropTypes.array,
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
