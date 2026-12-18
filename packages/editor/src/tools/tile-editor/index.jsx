/*
 * ---------------------------------------------------------------
 *                PixoSpritz – Editor – Tile Editor
 * ---------------------------------------------------------------
 * Copyright (c) 2022‑2025  Kyle Derby MacInnis
 *
 * The TileEditor allows composition of tiles from multiple geometry
 * pieces. Tiles are defined in tiles.json as named entries, where each
 * tile is an array of triplets: [geometry, texture, zOffset, ...]
 *
 * Example format:
 *   "FLOOR": ["FLAT_ALL", "FLOOR", 0],
 *   "N_WALL": ["WALL_T", "WALL", 2, "FLAT_ALL", "EMPTY_B", 2]
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import PropTypes from 'prop-types';
import {
  Copy,
  Film,
  Flame,
  Footprints,
  Lightbulb,
  Puzzle,
  Redo2,
  Save,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import {
  InputNumber,
  Button,
  Message,
  SelectPicker,
  Input,
  ToolInspectorLayout,
} from '@pixospritz/ui';
import TilesetSiblingSwitcher from '../../shared/components/TilesetSiblingSwitcher.jsx';
import { keymap } from '../../shell/commands/keymap.js';
import { useConfirm } from '../../shared/hooks/useConfirm.jsx';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { CommandHistory } from '../../core/commands/history.js';
import { TILE_BINDING_PRIORITY, isTileEditorFocused } from './undoPrecedence.js';
import {
  TilePreview,
  AtlasTextureThumb,
  GeometryShapeThumb,
  TileRowThumb,
  parseTileComponents,
  componentsToArray,
  LAYER_FLAG_PRESETS,
} from './TileEditorPreviews.jsx';
import './TileEditor.css';

const FOOTSTEP_SURFACE_OPTIONS = [
  { value: '', label: 'Default (auto)' },
  { value: 'stone', label: 'Stone' },
  { value: 'grass', label: 'Grass' },
  { value: 'wood', label: 'Wood' },
  { value: 'water', label: 'Water' },
  { value: 'metal', label: 'Metal' },
  { value: 'sand', label: 'Sand' },
  { value: 'snow', label: 'Snow' },
  { value: 'carpet', label: 'Carpet' },
];

/**
 * Remap a multi-selection across a tile rename. Pure helper so the
 * selection never keeps the stale (deleted) old name after renaming.
 * @param {*} names - Names.
 * @param {string} oldName - Old name.
 * @param {string} newName - New name.
 * @returns {Array}
 */
export function remapSelectionAfterRename(names, oldName, newName) {
  return names.map(n => (n === oldName ? newName : n));
}

/**
 * Coalesce rapid successive edits of the same tile field into a single
 * undo step: undo restores the value from before the first keystroke,
 * redo applies the latest value.
 * @param {*} prev - Prev.
 * @param {Record<string, any>} next - Next.
 * @returns {Record<string, any>}
 */
export function coalesceTileEdit(prev, next) {
  return {
    label: next.label,
    coalesceKey: next.coalesceKey,
    coalesce: prev.coalesce,
    undo: prev.undo,
    redo: next.redo,
    bytes: (prev.bytes || 0) + (next.bytes || 0),
  };
}

/**
 * Renders the TileEditor component.
 * @param {{ content: string, onSave: Function, geometryContent: string, textureList?: Array<any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
function TileEditor({
  content,
  onSave,
  geometryContent,
  textureList = [],
  tilesetData = null,
  atlasSrc = null,
  siblingLinks = null,
  onOpenSibling = null,
  onRegisterUndoHandler = null,
  tabId = null,
  documentPath = null,
}) {
  const effectiveTabId = tabId || documentPath;
  const [dirty, setDirty] = useState(false);
  const [atlasImage, setAtlasImage] = useState(null);
  useEffect(() => {
    if (!atlasSrc) {
      setAtlasImage(null);
      return undefined;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setAtlasImage(img);
    };
    img.src = atlasSrc;
    return () => {
      cancelled = true;
    };
  }, [atlasSrc]);
  // tiles: Object with named keys (array entries), plus preserved non-array metadata (e.g. extends)
  const [tiles, setTiles] = useState({});
  const [tileMeta, setTileMeta] = useState({});
  const [tileNames, setTileNames] = useState([]);
  const [selectedTileName, setSelectedTileName] = useState(null);
  const [selectedTileNames, setSelectedTileNames] = useState([]);
  const [lastSelectedIndex, setLastSelectedIndex] = useState(-1);
  const [isolatedLayerIdx, setIsolatedLayerIdx] = useState(null);
  const [geometryNames, setGeometryNames] = useState([]);
  const [geometryData, setGeometryData] = useState(null);
  const [error, setError] = useState(null);
  const [newTileName, setNewTileName] = useState('');
  const [renamingTile, setRenamingTile] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [searchFilter, setSearchFilter] = useState('');
  const [showJson, setShowJson] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState(null);

  const { confirm, ConfirmDialog } = useConfirm();

  // Root DOM node, used by the undo/redo precedence guard so the tile
  // editor only claims Ctrl+Z while focus is inside its own subtree.
  const rootRef = useRef(null);

  // Undo/redo for tile operations. Each entry carries its own
  // operation-specific inverse (the P2-05 command pattern from
  // core/commands/history.js); the stack is byte-capped by CommandHistory.
  const historyRef = useRef(null);
  if (!historyRef.current) historyRef.current = new CommandHistory();
  const [, bumpHistory] = useState(0);
  useEffect(() => historyRef.current.onChange(() => bumpHistory(t => t + 1)), []);

  const pushHistory = useCallback((label, undoFn, redoFn, extra = {}) => {
    historyRef.current.push({ label, undo: undoFn, redo: redoFn, ...extra }, { apply: false });
    setDirty(true);
  }, []);
  const undo = useCallback(() => {
    // Return the boolean: an empty tile history yields false so the
    // keymap falls through to shell-level undo instead of swallowing it.
    return historyRef.current.undo();
  }, []);
  const redo = useCallback(() => {
    return historyRef.current.redo();
  }, []);
  const canUndo = historyRef.current.canUndo;
  const canRedo = historyRef.current.canRedo;
  const undoLabel = historyRef.current.undoLabel || null;
  const redoLabel = historyRef.current.redoLabel || null;

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: 'Tile Editor',
    canUndo,
    canRedo,
    undoLabel,
    redoLabel,
    undo,
    redo,
  });

  // Selection snapshot helpers. Selection lives outside `tiles`, so every
  // history entry captures and restores it explicitly.
  const captureSelection = useCallback(
    () => ({ name: selectedTileName, names: [...selectedTileNames] }),
    [selectedTileName, selectedTileNames]
  );
  const applySelection = useCallback(sel => {
    setSelectedTileName(sel.name);
    setSelectedTileNames(sel.names);
  }, []);

  // Parse incoming tile content (separating array tile definitions from metadata keys like "extends")
  useEffect(() => {
    if (content) {
      try {
        const obj = JSON.parse(content);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
          const parsedTiles = {};
          const parsedMeta = {};
          for (const [k, v] of Object.entries(obj)) {
            if (Array.isArray(v)) parsedTiles[k] = v;
            else parsedMeta[k] = v;
          }
          setTiles(parsedTiles);
          setTileMeta(parsedMeta);
          const names = Object.keys(parsedTiles);
          setTileNames(names);
          if (names.length > 0 && !selectedTileName) {
            setSelectedTileName(names[0]);
            setSelectedTileNames([names[0]]);
          }
          setIsolatedLayerIdx(null);
          // A newly loaded document starts with a fresh undo history.
          historyRef.current.clear();
          setDirty(false);
        }
        setError(null);
      } catch (err) {
        console.warn('Failed to parse tiles JSON', err);
        setError('Invalid tiles.json format');
      }
    }
  }, [content]);

  // Parse geometry content to get geometry names and data
  useEffect(() => {
    if (geometryContent) {
      try {
        const obj = JSON.parse(geometryContent);
        if (obj && typeof obj === 'object') {
          setGeometryNames(Object.keys(obj));
          setGeometryData(obj);
        }
      } catch (err) {
        console.warn('Failed to parse geometry JSON', err);
      }
    }
  }, [geometryContent]);

  // Get current tile's components and per-tile surface/material metadata
  const selectedTileArray = selectedTileName ? tiles[selectedTileName] : null;
  const components = selectedTileArray ? parseTileComponents(selectedTileArray) : [];
  const selectedTileProps = selectedTileName
    ? tileMeta?.tileProperties?.[selectedTileName] || {}
    : {};

  const updateTileProperty = useCallback(
    (field, value) => {
      if (!selectedTileName) return;
      const beforeMeta = tileMeta;
      const existingProps = { ...(beforeMeta.tileProperties || {}) };
      const currentEntry = { ...(existingProps[selectedTileName] || {}) };
      const normalized = typeof value === 'string' ? value.trim() : value;
      if (!normalized) {
        delete currentEntry[field];
      } else {
        currentEntry[field] = normalized;
      }
      if (Object.keys(currentEntry).length === 0) {
        delete existingProps[selectedTileName];
      } else {
        existingProps[selectedTileName] = currentEntry;
      }
      const afterMeta = { ...beforeMeta };
      if (Object.keys(existingProps).length === 0) {
        delete afterMeta.tileProperties;
      } else {
        afterMeta.tileProperties = existingProps;
      }
      setTileMeta(afterMeta);
      pushHistory(
        `Edit ${selectedTileName} ${field}`,
        () => setTileMeta(beforeMeta),
        () => setTileMeta(afterMeta),
        {
          coalesceKey: `tile:${selectedTileName}:prop:${field}`,
          coalesce: coalesceTileEdit,
        }
      );
    },
    [selectedTileName, tileMeta, pushHistory]
  );

  // Update a component (layer edit). Undoable; rapid edits of the same
  // field coalesce into one undo step via coalesceTileEdit.
  const updateComponent = useCallback(
    (compIdx, field, value) => {
      if (!selectedTileName) return;
      const before = tiles[selectedTileName];
      if (!before) return;

      const newComponents = parseTileComponents(before);
      newComponents[compIdx] = { ...newComponents[compIdx], [field]: value };
      const after = componentsToArray(newComponents);
      const apply = arr =>
        setTiles(prev => ({
          ...prev,
          [selectedTileName]: arr,
        }));

      apply(after);
      pushHistory(
        `Edit ${selectedTileName} layer ${compIdx + 1} ${field}`,
        () => apply(before),
        () => apply(after),
        {
          coalesceKey: `tile:${selectedTileName}:layer:${compIdx}:${field}`,
          coalesce: coalesceTileEdit,
        }
      );
    },
    [selectedTileName, tiles, pushHistory]
  );

  // Add a component (undoable)
  const addComponent = useCallback(() => {
    if (!selectedTileName) return;
    const before = tiles[selectedTileName];
    if (!before) return;

    const newComponents = [
      ...parseTileComponents(before),
      {
        geometry: geometryNames[0] || 'FLAT_ALL',
        texture: textureList[0] || 'FLOOR',
        zOffset: 0,
        flags: null,
      },
    ];
    const after = componentsToArray(newComponents);
    const apply = arr =>
      setTiles(prev => ({
        ...prev,
        [selectedTileName]: arr,
      }));

    apply(after);
    pushHistory(
      `Add layer to ${selectedTileName}`,
      () => apply(before),
      () => apply(after)
    );
  }, [selectedTileName, tiles, geometryNames, textureList, pushHistory]);

  // Remove a component (undoable)
  const removeComponent = useCallback(
    compIdx => {
      if (!selectedTileName) return;
      const before = tiles[selectedTileName];
      if (!before) return;

      const after = componentsToArray(parseTileComponents(before).filter((_, i) => i !== compIdx));
      const apply = arr =>
        setTiles(prev => ({
          ...prev,
          [selectedTileName]: arr,
        }));

      apply(after);
      pushHistory(
        `Remove layer ${compIdx + 1} from ${selectedTileName}`,
        () => apply(before),
        () => apply(after)
      );
    },
    [selectedTileName, tiles, pushHistory]
  );

  // Reorder a component layer up or down (undoable)
  const moveComponent = useCallback(
    (compIdx, delta) => {
      if (!selectedTileName) return;
      const before = tiles[selectedTileName];
      if (!before) return;
      const list = parseTileComponents(before);
      const target = compIdx + delta;
      if (target < 0 || target >= list.length) return;
      const nextList = [...list];
      const [moved] = nextList.splice(compIdx, 1);
      nextList.splice(target, 0, moved);
      const after = componentsToArray(nextList);
      const apply = arr =>
        setTiles(prev => ({
          ...prev,
          [selectedTileName]: arr,
        }));
      apply(after);
      pushHistory(
        `Reorder ${selectedTileName} layer`,
        () => apply(before),
        () => apply(after)
      );
    },
    [selectedTileName, tiles, pushHistory]
  );

  // Duplicate a single layer in-place (undoable)
  const duplicateComponent = useCallback(
    compIdx => {
      if (!selectedTileName) return;
      const before = tiles[selectedTileName];
      if (!before) return;
      const list = parseTileComponents(before);
      const src = list[compIdx];
      if (!src) return;
      const copy = { ...src, zOffset: (src.zOffset ?? 0) + 1 };
      const nextList = [...list];
      nextList.splice(compIdx + 1, 0, copy);
      const after = componentsToArray(nextList);
      const apply = arr => setTiles(prev => ({ ...prev, [selectedTileName]: arr }));
      apply(after);
      pushHistory(
        `Duplicate layer ${compIdx + 1} in ${selectedTileName}`,
        () => apply(before),
        () => apply(after)
      );
    },
    [selectedTileName, tiles, pushHistory]
  );

  // Apply a visual preset stack (undoable)
  const applyPreset = useCallback(
    presetId => {
      if (!selectedTileName) return;
      const before = tiles[selectedTileName];
      if (!before) return;
      const flatGeom = geometryNames.find(g => /flat/i.test(g)) || geometryNames[0] || 'FLAT_ALL';
      const wallGeom =
        geometryNames.find(g => /wall|block|cube/i.test(g)) || geometryNames[1] || flatGeom;
      const floorTex =
        textureList.find(t => /floor|grass|ground/i.test(t)) || textureList[0] || 'FLOOR';
      const wallTex =
        textureList.find(t => /wall|brick|stone/i.test(t)) || textureList[1] || floorTex;

      let nextList;
      if (presetId === 'floor') {
        nextList = [{ geometry: flatGeom, texture: floorTex, zOffset: 0, flags: null }];
      } else if (presetId === 'raised') {
        nextList = [{ geometry: wallGeom, texture: wallTex, zOffset: 1, flags: null }];
      } else if (presetId === 'wall_cap') {
        nextList = [
          { geometry: wallGeom, texture: wallTex, zOffset: 0, flags: null },
          { geometry: flatGeom, texture: floorTex, zOffset: 1, flags: null },
        ];
      } else {
        nextList = [
          { geometry: wallGeom, texture: wallTex, zOffset: 0, flags: null },
          { geometry: wallGeom, texture: wallTex, zOffset: 1, flags: null },
        ];
      }
      const after = componentsToArray(nextList);
      const apply = arr => setTiles(prev => ({ ...prev, [selectedTileName]: arr }));
      apply(after);
      pushHistory(
        `Apply ${presetId} preset to ${selectedTileName}`,
        () => apply(before),
        () => apply(after)
      );
    },
    [selectedTileName, tiles, geometryNames, textureList, pushHistory]
  );

  // Add a new tile (undoable)
  const addTile = useCallback(() => {
    const name = newTileName.trim().toUpperCase().replace(/\s+/g, '_');
    if (!name) return;
    if (tiles[name]) {
      setError(`Tile "${name}" already exists`);
      return;
    }

    const defaultGeom = geometryNames.find(g => /flat/i.test(g)) || geometryNames[0] || 'FLAT_ALL';
    const defaultTex = textureList[0] || 'FLOOR';
    const tileArr = [defaultGeom, defaultTex, 0];
    const selBefore = captureSelection();
    const selAfter = { name, names: [name] };
    const applyAdd = () => {
      setTiles(prev => ({ ...prev, [name]: tileArr }));
      setTileNames(prev => (prev.includes(name) ? prev : [...prev, name]));
      applySelection(selAfter);
    };
    const applyRemove = () => {
      setTiles(prev => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
      setTileNames(prev => prev.filter(n => n !== name));
      applySelection(selBefore);
    };

    applyAdd();
    setNewTileName('');
    setError(null);
    pushHistory(`Add tile "${name}"`, applyRemove, applyAdd);
  }, [
    newTileName,
    tiles,
    geometryNames,
    textureList,
    captureSelection,
    applySelection,
    pushHistory,
  ]);

  // Batch-generate default tiles for all atlas textures that don't yet have a tile (undoable)
  const missingAtlasTextures = textureList.filter(tex => !(tex in tiles));
  const generateTilesFromAtlas = useCallback(() => {
    const missing = textureList.filter(tex => !(tex in tiles));
    if (missing.length === 0) return;
    const defaultGeom = geometryNames.find(g => /flat/i.test(g)) || geometryNames[0] || 'FLAT_ALL';
    const addedEntries = {};
    for (const tex of missing) {
      addedEntries[tex] = [defaultGeom, tex, 0];
    }
    const beforeTiles = tiles;
    const beforeNames = tileNames;
    const selBefore = captureSelection();
    const afterTiles = { ...tiles, ...addedEntries };
    const afterNames = [...tileNames, ...missing];
    const selAfter = { name: missing[0], names: [missing[0]] };

    const applyGen = () => {
      setTiles(afterTiles);
      setTileNames(afterNames);
      applySelection(selAfter);
    };
    const applyUndo = () => {
      setTiles(beforeTiles);
      setTileNames(beforeNames);
      applySelection(selBefore);
    };
    applyGen();
    setError(null);
    pushHistory(
      `Generate ${missing.length} tile${missing.length === 1 ? '' : 's'} from atlas`,
      applyUndo,
      applyGen
    );
  }, [textureList, tiles, tileNames, geometryNames, captureSelection, applySelection, pushHistory]);

  // Delete a tile (confirmed, undoable)
  const deleteTile = useCallback(
    async name => {
      if (!tiles[name]) return;
      const ok = await confirm(`Delete tile "${name}"?`);
      if (!ok) return;

      const deleted = tiles[name];
      const index = tileNames.indexOf(name);
      const selBefore = captureSelection();
      const remainingNames = tileNames.filter(n => n !== name);
      const selAfter =
        selBefore.name === name
          ? { name: remainingNames[0] ?? null, names: remainingNames[0] ? [remainingNames[0]] : [] }
          : selBefore;

      const applyDelete = () => {
        setTiles(prev => {
          const next = { ...prev };
          delete next[name];
          return next;
        });
        setTileNames(prev => prev.filter(n => n !== name));
        applySelection(selAfter);
      };
      const applyRestore = () => {
        setTiles(prev => ({ ...prev, [name]: deleted }));
        setTileNames(prev => {
          const next = prev.filter(n => n !== name);
          next.splice(Math.min(index, next.length), 0, name);
          return next;
        });
        applySelection(selBefore);
      };

      applyDelete();
      pushHistory(`Delete tile "${name}"`, applyRestore, applyDelete);
    },
    [tiles, tileNames, captureSelection, applySelection, confirm, pushHistory]
  );

  // Universal selection: click = single, ctrl/cmd+click = toggle, shift+click = range
  const handleTileClick = useCallback(
    (name, index, event) => {
      const isToggle = event.ctrlKey || event.metaKey;
      const isRange = event.shiftKey;
      if (isRange && lastSelectedIndex >= 0) {
        const start = Math.min(lastSelectedIndex, index);
        const end = Math.max(lastSelectedIndex, index);
        const range = tileNames.slice(start, end + 1);
        setSelectedTileNames(range);
        setSelectedTileName(range[0] || null);
      } else if (isToggle) {
        setSelectedTileNames(prev => {
          const next = prev.includes(name) ? prev.filter(n => n !== name) : [...prev, name];
          setSelectedTileName(next[0] || null);
          return next;
        });
        setLastSelectedIndex(index);
      } else {
        setSelectedTileNames([name]);
        setSelectedTileName(name);
        setLastSelectedIndex(index);
      }
    },
    [tileNames, lastSelectedIndex]
  );

  // Delete all selected tiles (confirmed, undoable)
  const deleteSelected = useCallback(async () => {
    if (selectedTileNames.length === 0) return;
    const names = [...selectedTileNames];
    const ok = await confirm(
      names.length === 1 ? `Delete tile "${names[0]}"?` : `Delete ${names.length} selected tiles?`
    );
    if (!ok) return;

    const deleted = {};
    const indices = {};
    names.forEach(n => {
      deleted[n] = tiles[n];
      indices[n] = tileNames.indexOf(n);
    });
    const selBefore = captureSelection();
    const remaining = tileNames.filter(n => !names.includes(n));
    const selAfter = { name: remaining[0] ?? null, names: remaining[0] ? [remaining[0]] : [] };

    const applyDelete = () => {
      setTiles(prev => {
        const next = { ...prev };
        names.forEach(n => delete next[n]);
        return next;
      });
      setTileNames(prev => prev.filter(n => !names.includes(n)));
      applySelection(selAfter);
    };
    const applyRestore = () => {
      setTiles(prev => ({ ...prev, ...deleted }));
      setTileNames(prev => {
        const next = prev.filter(n => !names.includes(n));
        // Re-insert at the original positions (ascending) so order is preserved.
        names
          .slice()
          .sort((a, b) => indices[a] - indices[b])
          .forEach(n => next.splice(Math.min(indices[n], next.length), 0, n));
        return next;
      });
      applySelection(selBefore);
    };

    applyDelete();
    pushHistory(
      `Delete ${names.length} tile${names.length === 1 ? '' : 's'}`,
      applyRestore,
      applyDelete
    );
  }, [tiles, tileNames, selectedTileNames, captureSelection, applySelection, confirm, pushHistory]);

  // Register keyboard shortcuts with the central keymap
  useEffect(() => {
    const offDelete = keymap.register(
      'tile.delete',
      'Delete',
      () => {
        deleteSelected();
        return true;
      },
      {
        when: e => {
          if (!rootRef.current?.offsetParent) return false;
          if (!isTileEditorFocused(rootRef.current, e.target)) return false;
          const t = e.target;
          return !(
            t instanceof HTMLInputElement ||
            t instanceof HTMLTextAreaElement ||
            t.isContentEditable
          );
        },
      }
    );
    const offBackspace = keymap.register(
      'tile.delete2',
      'Backspace',
      () => {
        deleteSelected();
        return true;
      },
      {
        when: e => {
          if (!rootRef.current?.offsetParent) return false;
          if (!isTileEditorFocused(rootRef.current, e.target)) return false;
          const t = e.target;
          return !(
            t instanceof HTMLInputElement ||
            t instanceof HTMLTextAreaElement ||
            t.isContentEditable
          );
        },
      }
    );
    return () => {
      offDelete();
      offBackspace();
    };
  }, [deleteSelected]);

  // Undo/redo shortcuts. These carry a higher keymap priority than the
  // shell's shell.undo/shell.redo, so the tile editor's local undo wins
  // while keyboard focus is inside this tile editor's DOM subtree. Focus
  // inside text inputs is excluded (native field undo preserved; the
  // keymap's own input guard also backstops this).
  useEffect(() => {
    const focused = e => isTileEditorFocused(rootRef.current, e.target);
    const opts = { when: focused, priority: TILE_BINDING_PRIORITY };
    const offUndo = keymap.register('tile.undo', 'ctrl+z', () => undo(), opts);
    const offRedo = keymap.register('tile.redo', 'ctrl+shift+z', () => redo(), opts);
    const offRedoAlt = keymap.register('tile.redo-alt', 'ctrl+y', () => redo(), opts);
    return () => {
      offUndo();
      offRedo();
      offRedoAlt();
    };
  }, [undo, redo]);

  // Rename a tile (undoable). The multi-selection is remapped to the new
  // name so it never keeps the stale old name (ghost selection).
  const renameTile = useCallback(
    oldName => {
      const newName = renameValue.trim().toUpperCase().replace(/\s+/g, '_');
      if (!newName || newName === oldName) {
        setRenamingTile(null);
        return;
      }
      if (tiles[newName]) {
        setError(`Tile "${newName}" already exists`);
        return;
      }

      const selBefore = captureSelection();
      const selAfter = {
        name: selBefore.name === oldName ? newName : selBefore.name,
        names: remapSelectionAfterRename(selBefore.names, oldName, newName),
      };
      const applyRename = (from, to) => {
        setTiles(prev => {
          const next = { ...prev };
          next[to] = next[from];
          delete next[from];
          return next;
        });
        setTileNames(prev => prev.map(n => (n === from ? to : n)));
      };

      applyRename(oldName, newName);
      applySelection(selAfter);
      setRenamingTile(null);
      setRenameValue('');
      setError(null);
      pushHistory(
        `Rename "${oldName}" to "${newName}"`,
        () => {
          applyRename(newName, oldName);
          applySelection(selBefore);
        },
        () => {
          applyRename(oldName, newName);
          applySelection(selAfter);
        }
      );
    },
    [tiles, renameValue, captureSelection, applySelection, pushHistory]
  );

  // Duplicate a tile (undoable)
  const duplicateTile = useCallback(
    name => {
      let newName = `${name}_COPY`;
      let counter = 1;
      while (tiles[newName]) {
        newName = `${name}_COPY_${counter++}`;
      }

      const copy = [...tiles[name]];
      const selBefore = captureSelection();
      const applyAdd = () => {
        setTiles(prev => ({ ...prev, [newName]: copy }));
        setTileNames(prev => (prev.includes(newName) ? prev : [...prev, newName]));
        setSelectedTileName(newName);
      };
      const applyRemove = () => {
        setTiles(prev => {
          const next = { ...prev };
          delete next[newName];
          return next;
        });
        setTileNames(prev => prev.filter(n => n !== newName));
        applySelection(selBefore);
      };

      applyAdd();
      pushHistory(`Duplicate tile "${name}"`, applyRemove, applyAdd);
    },
    [tiles, captureSelection, applySelection, pushHistory]
  );

  // Save handler (preserving non-array metadata keys like extends)
  const handleSave = useCallback(() => {
    if (onSave) {
      onSave({ ...tileMeta, ...tiles });
      setDirty(false);
    }
  }, [tileMeta, tiles, onSave]);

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

  useEffect(() => {
    const onAdd = () => {
      if (!rootRef.current?.offsetParent) return;
      const base = 'NEW_TILE';
      let idx = 1;
      let candidate = base;
      while (tiles[candidate]) candidate = `${base}_${idx++}`;
      const applyAdd = () => {
        setTiles(prev => ({ ...prev, [candidate]: ['FLAT_ALL', 'FLOOR', 0] }));
        setTileNames(prev => (prev.includes(candidate) ? prev : [...prev, candidate]));
        setSelectedTileName(candidate);
        setSelectedTileNames([candidate]);
      };
      const applyRemove = () => {
        setTiles(prev => {
          const next = { ...prev };
          delete next[candidate];
          return next;
        });
        setTileNames(prev => prev.filter(n => n !== candidate));
      };
      applyAdd();
      pushHistory(`Add tile "${candidate}"`, applyRemove, applyAdd);
    };
    document.addEventListener('px:tile-add', onAdd);
    return () => document.removeEventListener('px:tile-add', onAdd);
  }, [tiles, pushHistory]);

  // Geometry picker options
  const geometryOptions = geometryNames.map(name => ({
    label: name,
    value: name,
  }));

  // Texture options from textureList
  const textureOptions = textureList.map(name => ({
    label: name,
    value: name,
  }));

  return (
    <div ref={rootRef} className="tile-editor">
      <ConfirmDialog />
      <ToolInspectorLayout
        stage={
          <div className="tile-editor__body">
            {/* Left panel - Tile list */}
            <div className="tile-editor__sidebar">
              {/* Header */}
              <div className="tile-editor__sidebar-header">
                <h4 className="tile-editor__sidebar-title">
                  <Puzzle size={14} aria-hidden="true" /> Tiles ({Object.keys(tiles).length})
                </h4>
                {/* Search */}
                <Input
                  size="xs"
                  placeholder="Search tiles..."
                  value={searchFilter}
                  onChange={e => setSearchFilter(e.target.value)}
                  className="tile-editor__search"
                />
                {/* Add new */}
                <div className="tile-editor__add-row">
                  <Input
                    value={newTileName}
                    onChange={e => setNewTileName(e.target.value)}
                    placeholder="NEW_TILE"
                    size="xs"
                    className="ps-flex-1"
                    onKeyDown={e => e.key === 'Enter' && addTile()}
                  />
                  <Button appearance="primary" size="xs" onClick={addTile}>
                    +
                  </Button>
                </div>
                {missingAtlasTextures.length > 0 && (
                  <Button
                    size="xs"
                    appearance="subtle"
                    block
                    onClick={generateTilesFromAtlas}
                    className="tile-editor__gen-btn"
                    title="Create default tiles for every atlas texture not yet in tiles.json"
                  >
                    <Sparkles size={12} aria-hidden="true" /> Generate {missingAtlasTextures.length}{' '}
                    from Atlas
                  </Button>
                )}
              </div>

              {/* Tile list */}
              <div className="tile-editor__list">
                {tileNames
                  .filter(
                    n => !searchFilter || n.toLowerCase().includes(searchFilter.toLowerCase())
                  )
                  .map(name => {
                    const tileArr = tiles[name];
                    const compCount = parseTileComponents(tileArr || []).length;
                    const fullIndex = tileNames.indexOf(name);
                    const isSelected = selectedTileNames.includes(name);

                    return (
                      <div
                        role="button"
                        tabIndex={0}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.currentTarget.click();
                          }
                        }}
                        key={name}
                        onClick={e => handleTileClick(name, fullIndex, e)}
                        className={`tile-editor__row${isSelected ? ' tile-editor__row--selected' : ''}`}
                      >
                        <div className="tile-editor__row-inner">
                          {renamingTile === name ? (
                            <Input
                              value={renameValue}
                              onChange={e => setRenameValue(e.target.value)}
                              size="xs"
                              autoFocus
                              onBlur={() => renameTile(name)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') renameTile(name);
                                if (e.key === 'Escape') setRenamingTile(null);
                              }}
                              onClick={e => e.stopPropagation()}
                              style={{ width: '120px' }}
                            />
                          ) : (
                            <div
                              onDoubleClick={e => {
                                e.stopPropagation();
                                setRenamingTile(name);
                                setRenameValue(name);
                              }}
                              className="tile-editor__row-main"
                            >
                              <TileRowThumb
                                atlasImage={atlasImage}
                                tilesetData={tilesetData}
                                textureName={parseTileComponents(tileArr || [])[0]?.texture}
                              />
                              <div className="tile-editor__row-text">
                                <div className="tile-editor__row-name">{name}</div>
                                <div className="tile-editor__row-meta">
                                  {compCount} layer{compCount !== 1 ? 's' : ''}
                                </div>
                              </div>
                            </div>
                          )}
                          <div className="tile-editor__row-actions">
                            <Button
                              size="xs"
                              onClick={e => {
                                e.stopPropagation();
                                duplicateTile(name);
                              }}
                              title="Duplicate"
                              aria-label={`Duplicate ${name}`}
                            >
                              <Copy size={12} aria-hidden="true" />
                            </Button>
                            <Button
                              size="xs"
                              appearance="primary"
                              color="red"
                              onClick={e => {
                                e.stopPropagation();
                                deleteTile(name);
                              }}
                              title="Delete"
                              aria-label={`Delete ${name}`}
                            >
                              <X size={12} aria-hidden="true" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                {tileNames.length === 0 && (
                  <div className="tile-editor__list-empty">No tiles defined.</div>
                )}
              </div>

              {/* Undo/redo + save */}
              <div className="tile-editor__sidebar-footer">
                <div className="tile-editor__footer-undo">
                  <Button
                    size="xs"
                    onClick={undo}
                    disabled={!canUndo}
                    title="Undo (Ctrl+Z)"
                    className="ps-flex-1"
                  >
                    <Undo2 size={12} aria-hidden="true" /> Undo
                  </Button>
                  <Button
                    size="xs"
                    onClick={redo}
                    disabled={!canRedo}
                    title="Redo (Ctrl+Shift+Z)"
                    className="ps-flex-1"
                  >
                    <Redo2 size={12} aria-hidden="true" /> Redo
                  </Button>
                </div>
                <Button appearance="primary" block onClick={handleSave}>
                  <Save size={13} aria-hidden="true" /> Save Tiles
                </Button>
              </div>
            </div>

            {/* Main panel */}
            <div className="tile-editor__main">
              {error && (
                <div className="tile-editor__error-wrap">
                  <Message
                    type="error"
                    description={error}
                    closable
                    onClose={() => setError(null)}
                  />
                </div>
              )}

              {selectedTileName && selectedTileArray ? (
                <>
                  {/* Header with preview */}
                  <div className="tile-editor__hero">
                    {/* Preview */}
                    <TilePreview
                      components={components}
                      geometryData={geometryData}
                      tilesetData={tilesetData}
                      atlasImage={atlasImage}
                      activeLayerIndex={isolatedLayerIdx}
                    />

                    {/* Info */}
                    <div className="ps-flex-1">
                      <div className="tile-editor__hero-head">
                        <h4 className="tile-editor__hero-title">
                          {selectedTileName}
                          {selectedTileNames.length > 1 && (
                            <span className="tile-editor__hero-more">
                              +{selectedTileNames.length - 1} more
                            </span>
                          )}
                          <Button
                            size="xs"
                            onClick={() => {
                              if (!showJson) {
                                setJsonText(
                                  JSON.stringify(
                                    { [selectedTileName]: tiles[selectedTileName] },
                                    null,
                                    2
                                  )
                                );
                                setJsonError(null);
                              }
                              setShowJson(!showJson);
                            }}
                            className="tile-editor__json-toggle"
                          >
                            {showJson ? 'Visual' : 'JSON'}
                          </Button>
                        </h4>
                        <TilesetSiblingSwitcher
                          active="tiles"
                          siblingLinks={siblingLinks}
                          onOpenSibling={onOpenSibling}
                        />
                      </div>
                      <div className="tile-editor__hero-chips">
                        {components.map((comp, idx) => {
                          const isIso = isolatedLayerIdx === idx;
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setIsolatedLayerIdx(isIso ? null : idx)}
                              title={
                                isIso ? 'Show all layers' : `Isolate Layer ${idx + 1} in 3D preview`
                              }
                              className={`tile-editor__layer-chip${isIso ? ' tile-editor__layer-chip--active' : ''}`}
                            >
                              <strong>L{idx + 1}</strong>
                              <span>{comp.geometry || '—'}</span>
                              <span>·</span>
                              <span>{comp.texture || '—'}</span>
                              <span>Z {comp.zOffset ?? 0}</span>
                            </button>
                          );
                        })}
                        {isolatedLayerIdx !== null && (
                          <button
                            type="button"
                            onClick={() => setIsolatedLayerIdx(null)}
                            className="tile-editor__layer-chip-all"
                          >
                            Show All
                          </button>
                        )}
                      </div>
                      {/* Effective resolved traits inherited from Geometry + Tileset */}
                      {(() => {
                        const badges = [];
                        if (tileMeta?.extends) {
                          badges.push({ label: `extends: ${tileMeta.extends}`, tone: 'muted' });
                        }
                        const baseGeo = geometryData?.[components[0]?.geometry];
                        if (baseGeo) {
                          const t = baseGeo.type ?? 0;
                          const walkLabel =
                            t === 15
                              ? 'Walkable (All)'
                              : t === 0
                                ? 'Blocked (Solid)'
                                : `Walk mask ${t}`;
                          badges.push({ label: walkLabel, tone: t === 0 ? 'warn' : 'ok' });
                          if (Array.isArray(baseGeo.walkPoly) && baseGeo.walkPoly.length > 0) {
                            badges.push({
                              label: `walkPoly (${baseGeo.walkPoly.length} tri)`,
                              tone: 'info',
                            });
                          }
                        }
                        if (selectedTileProps.footstepSurface) {
                          badges.push({
                            label: `Surface: ${selectedTileProps.footstepSurface}`,
                            icon: <Footprints size={10} aria-hidden="true" />,
                            tone: 'ok',
                          });
                        }
                        if (selectedTileProps.normalMapSrc) {
                          badges.push({ label: 'Normal Map', tone: 'info' });
                        }
                        if (selectedTileProps.emissiveMapSrc) {
                          badges.push({
                            label: 'Emissive Map',
                            icon: <Sparkles size={10} aria-hidden="true" />,
                            tone: 'info',
                          });
                        }
                        const seenTex = new Set(components.map(c => c.texture).filter(Boolean));
                        for (const tex of seenTex) {
                          if (tilesetData?.emissive?.[tex])
                            badges.push({
                              label: `Emissive (${tex})`,
                              icon: <Sparkles size={10} aria-hidden="true" />,
                              tone: 'info',
                            });
                          if (tilesetData?.tileLights?.[tex])
                            badges.push({
                              label: `Light (${tex})`,
                              icon: <Lightbulb size={10} aria-hidden="true" />,
                              tone: 'info',
                            });
                          if (tilesetData?.tileEmitters?.[tex])
                            badges.push({
                              label: `Emitter (${tex})`,
                              icon: <Flame size={10} aria-hidden="true" />,
                              tone: 'info',
                            });
                          if (tilesetData?.animations?.[tex])
                            badges.push({
                              label: `Animated (${tex})`,
                              icon: <Film size={10} aria-hidden="true" />,
                              tone: 'info',
                            });
                          if (tilesetData?.sideTextures?.[tex])
                            badges.push({
                              label: `Side: ${tilesetData.sideTextures[tex]}`,
                              tone: 'muted',
                            });
                          const flags = tilesetData?.tileMetadata?.[tex]?.flags || {};
                          for (const [fk, fv] of Object.entries(flags)) {
                            if (fv) badges.push({ label: `flag:${fk}`, tone: 'warn' });
                          }
                        }
                        if (badges.length === 0) return null;
                        return (
                          <div
                            aria-label="Inherited engine properties"
                            className="tile-editor__traits"
                          >
                            {badges.map((b, i) => (
                              <span
                                key={i}
                                className={`tile-editor__trait${b.tone && b.tone !== 'muted' ? ` tile-editor__trait--${b.tone}` : ''}`}
                              >
                                {b.icon}
                                {b.label}
                              </span>
                            ))}
                          </div>
                        );
                      })()}
                      <div className="tile-editor__presets">
                        <Button appearance="primary" size="sm" onClick={addComponent}>
                          + Add Layer
                        </Button>
                        <span className="tile-editor__presets-label">Presets:</span>
                        {[
                          { id: 'floor', label: 'Floor' },
                          { id: 'raised', label: 'Raised (+1)' },
                          { id: 'wall_cap', label: 'Wall + Cap' },
                          { id: 'stack', label: '2-Tier Stack' },
                        ].map(preset => (
                          <Button
                            key={preset.id}
                            size="xs"
                            appearance="subtle"
                            onClick={() => applyPreset(preset.id)}
                            title={`Compose ${preset.label} stack from tileset geometry & textures`}
                          >
                            {preset.label}
                          </Button>
                        ))}
                      </div>
                      {!geometryContent && (
                        <div className="tile-editor__geom-warn">
                          Load geometry.json from same folder for better preview &amp; dropdowns
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Layers section */}
                  <div className="tile-editor__layers-wrap">
                    {showJson ? (
                      <div className="tile-editor__json-wrap">
                        <textarea
                          value={jsonText}
                          onChange={e => {
                            setJsonText(e.target.value);
                            try {
                              JSON.parse(e.target.value);
                              setJsonError(null);
                            } catch (err) {
                              setJsonError('Invalid JSON: ' + err.message);
                            }
                          }}
                          className="tile-editor__json-area"
                          spellCheck={false}
                        />
                        {jsonError && <div className="tile-editor__json-err">{jsonError}</div>}
                        <Button
                          appearance="primary"
                          onClick={() => {
                            if (jsonError) return;
                            try {
                              const obj = JSON.parse(jsonText);
                              if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
                                throw new Error('JSON must be an object of named tiles');
                              }
                              const names = Object.keys(obj);
                              if (names.length === 0) throw new Error('Empty object');
                              for (const key of names) {
                                const val = obj[key];
                                if (!Array.isArray(val) && (!val || typeof val !== 'object')) {
                                  throw new Error(`Tile "${key}" must be an array or object`);
                                }
                              }
                              // Apply ALL pasted tiles, not just the first one. Pasted
                              // keys overwrite existing ones so re-applying the same
                              // JSON is idempotent.
                              const beforeTiles = tiles;
                              const beforeNames = tileNames;
                              const selBefore = captureSelection();
                              const newTiles = { ...tiles, ...obj };
                              // Keep the name list in sync without duplicate entries
                              const seenNames = new Set(tileNames);
                              const afterNames = [
                                ...tileNames,
                                ...names.filter(n => !seenNames.has(n)),
                              ];
                              setTiles(newTiles);
                              setTileNames(afterNames);
                              // Never leave selection pointing at a nonexistent tile:
                              // keep the current selection if it still exists,
                              // otherwise select the first pasted tile.
                              let selAfter = selBefore;
                              if (!selectedTileName || !(selectedTileName in newTiles)) {
                                selAfter = { name: names[0], names: [names[0]] };
                                applySelection(selAfter);
                              }
                              setJsonError(null);
                              setShowJson(false);
                              pushHistory(
                                'Apply JSON paste',
                                () => {
                                  setTiles(beforeTiles);
                                  setTileNames(beforeNames);
                                  applySelection(selBefore);
                                },
                                () => {
                                  setTiles(newTiles);
                                  setTileNames(afterNames);
                                  applySelection(selAfter);
                                }
                              );
                            } catch (err) {
                              setJsonError('Cannot apply: ' + err.message);
                            }
                          }}
                          disabled={!!jsonError}
                        >
                          Apply JSON
                        </Button>
                      </div>
                    ) : (
                      <div className="tile-editor__layers-list">
                        {components.map((comp, compIdx) => (
                          <div key={compIdx} className="tile-editor__layer-card">
                            <div className="tile-editor__layer-head">
                              <span className="tile-editor__layer-title">Layer {compIdx + 1}</span>
                              <div className="tile-editor__row-actions">
                                <Button
                                  size="xs"
                                  appearance="ghost"
                                  disabled={compIdx === 0}
                                  onClick={() => moveComponent(compIdx, -1)}
                                  title="Move layer down"
                                >
                                  ↑
                                </Button>
                                <Button
                                  size="xs"
                                  appearance="ghost"
                                  disabled={compIdx === components.length - 1}
                                  onClick={() => moveComponent(compIdx, 1)}
                                  title="Move layer up"
                                >
                                  ↓
                                </Button>
                                <Button
                                  size="xs"
                                  appearance="ghost"
                                  onClick={() => duplicateComponent(compIdx)}
                                  title="Duplicate layer at Z+1"
                                >
                                  <Copy size={12} aria-hidden="true" />
                                </Button>
                                <Button
                                  size="xs"
                                  appearance="primary"
                                  color="red"
                                  onClick={() => removeComponent(compIdx)}
                                >
                                  Remove
                                </Button>
                              </div>
                            </div>

                            <div className="tile-editor__layer-grid">
                              {/* Geometry selector */}
                              <div>
                                <div className="tile-editor__field-head">
                                  <label className="tile-editor__field-label">Geometry</label>
                                  {onOpenSibling &&
                                    siblingLinks?.find(l => l.id === 'geometry')?.path && (
                                      <Button
                                        size="xs"
                                        appearance="ghost"
                                        onClick={() =>
                                          onOpenSibling(
                                            siblingLinks.find(l => l.id === 'geometry').path
                                          )
                                        }
                                        title={`Edit ${comp.geometry || 'geometry'} in Geometry 3D`}
                                      >
                                        ↗ Geometry
                                      </Button>
                                    )}
                                </div>
                                <div className="tile-editor__geom-row">
                                  <GeometryShapeThumb
                                    geometryData={geometryData}
                                    geometryName={comp.geometry}
                                  />
                                  <div className="ps-flex-1">
                                    {geometryNames.length > 0 ? (
                                      <SelectPicker
                                        data={geometryOptions}
                                        value={comp.geometry}
                                        onChange={e =>
                                          updateComponent(compIdx, 'geometry', e.target.value)
                                        }
                                        size="sm"
                                        block
                                        placeholder="Select geometry..."
                                        cleanable={false}
                                        searchable
                                      />
                                    ) : (
                                      <Input
                                        value={comp.geometry || ''}
                                        onChange={e =>
                                          updateComponent(compIdx, 'geometry', e.target.value)
                                        }
                                        size="sm"
                                        placeholder="FLAT_ALL"
                                      />
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Texture input */}
                              <div>
                                <div className="tile-editor__field-head">
                                  <label className="tile-editor__field-label">Texture</label>
                                  {onOpenSibling &&
                                    siblingLinks?.find(l => l.id === 'tileset')?.path && (
                                      <Button
                                        size="xs"
                                        appearance="ghost"
                                        onClick={() =>
                                          onOpenSibling(
                                            siblingLinks.find(l => l.id === 'tileset').path
                                          )
                                        }
                                        title={`Edit ${comp.texture || 'texture'} in Tileset Atlas`}
                                      >
                                        ↗ Atlas
                                      </Button>
                                    )}
                                </div>
                                {textureList.length > 0 ? (
                                  <SelectPicker
                                    data={textureOptions}
                                    value={comp.texture}
                                    onChange={e =>
                                      updateComponent(compIdx, 'texture', e.target.value)
                                    }
                                    size="sm"
                                    block
                                    placeholder="Select texture..."
                                    searchable
                                  />
                                ) : (
                                  <Input
                                    value={comp.texture || ''}
                                    onChange={e =>
                                      updateComponent(compIdx, 'texture', e.target.value)
                                    }
                                    size="sm"
                                    placeholder="FLOOR"
                                  />
                                )}
                                {atlasImage && tilesetData?.textures && textureList.length > 0 && (
                                  <div className="tile-editor__swatch-grid">
                                    {textureList.map(texName => (
                                      <AtlasTextureThumb
                                        key={texName}
                                        atlasImage={atlasImage}
                                        tilesetData={tilesetData}
                                        textureName={texName}
                                        selected={comp.texture === texName}
                                        onClick={() => updateComponent(compIdx, 'texture', texName)}
                                      />
                                    ))}
                                  </div>
                                )}
                              </div>

                              {/* Z Offset */}
                              <div>
                                <label className="tile-editor__field-label">Z Offset</label>
                                <InputNumber
                                  value={comp.zOffset ?? 0}
                                  onChange={val => updateComponent(compIdx, 'zOffset', val)}
                                  size="sm"
                                  step={0.5}
                                  style={{ width: '100%' }}
                                />
                                <div className="tile-editor__z-row">
                                  {[-1, -0.5, 0.5, 1].map(delta => (
                                    <button
                                      key={delta}
                                      type="button"
                                      onClick={() =>
                                        updateComponent(
                                          compIdx,
                                          'zOffset',
                                          Math.round(((comp.zOffset ?? 0) + delta) * 2) / 2
                                        )
                                      }
                                      className="tile-editor__z-btn"
                                    >
                                      {delta > 0 ? `+${delta}` : delta}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {/* Flags (optional) */}
                              <div>
                                <label className="tile-editor__field-label">
                                  Collision / Layer Flags
                                </label>
                                <div className="tile-editor__flag-row">
                                  <select
                                    aria-label="Layer collision flag preset"
                                    className="ps-input tile-editor__flag-select"
                                    value={
                                      comp.flags === null || comp.flags === undefined
                                        ? ''
                                        : LAYER_FLAG_PRESETS.some(
                                              p => p.value === String(comp.flags)
                                            )
                                          ? String(comp.flags)
                                          : 'custom'
                                    }
                                    onChange={e => {
                                      if (e.target.value === '') {
                                        updateComponent(compIdx, 'flags', null);
                                      } else if (e.target.value !== 'custom') {
                                        updateComponent(compIdx, 'flags', Number(e.target.value));
                                      }
                                    }}
                                  >
                                    {LAYER_FLAG_PRESETS.map(p => (
                                      <option key={p.value || 'none'} value={p.value}>
                                        {p.label}
                                      </option>
                                    ))}
                                    {comp.flags !== null &&
                                      comp.flags !== undefined &&
                                      !LAYER_FLAG_PRESETS.some(
                                        p => p.value === String(comp.flags)
                                      ) && <option value="custom">Custom ({comp.flags})</option>}
                                  </select>
                                  <InputNumber
                                    aria-label="Flags (optional)"
                                    value={comp.flags ?? ''}
                                    onChange={val =>
                                      updateComponent(compIdx, 'flags', val === '' ? null : val)
                                    }
                                    size="sm"
                                    style={{ width: '64px' }}
                                    placeholder="—"
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}

                        {components.length === 0 && (
                          <div className="tile-editor__empty-layers">
                            No layers defined for this tile.
                            <br />
                            Click &quot;+ Add Layer&quot; to add geometry components.
                          </div>
                        )}

                        {/* Per-Tile Surface Acoustics & 2.5D HD Material Overrides */}
                        <div className="tile-editor__layer-card">
                          <div className="tile-editor__surface-head">
                            <Footprints size={13} aria-hidden="true" />
                            <span>Surface Audio &amp; 2.5D HD Material</span>
                          </div>
                          <div className="tile-editor__layer-grid">
                            <div>
                              <label
                                htmlFor="tile-footstep-surface"
                                className="tile-editor__field-label"
                              >
                                Footstep Surface
                              </label>
                              <select
                                id="tile-footstep-surface"
                                className="ps-input tile-editor__surface-select"
                                value={selectedTileProps.footstepSurface || ''}
                                onChange={e =>
                                  updateTileProperty('footstepSurface', e.target.value)
                                }
                              >
                                {FOOTSTEP_SURFACE_OPTIONS.map(opt => (
                                  <option key={opt.value || 'default'} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label
                                htmlFor="tile-normal-map-src"
                                className="tile-editor__field-label"
                              >
                                Normal Map (2.5D HD)
                              </label>
                              <Input
                                id="tile-normal-map-src"
                                size="sm"
                                value={selectedTileProps.normalMapSrc || ''}
                                onChange={e => updateTileProperty('normalMapSrc', e.target.value)}
                                placeholder="tilesets/normal.png"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor="tile-emissive-map-src"
                                className="tile-editor__field-label"
                              >
                                Emissive Map
                              </label>
                              <Input
                                id="tile-emissive-map-src"
                                size="sm"
                                value={selectedTileProps.emissiveMapSrc || ''}
                                onChange={e => updateTileProperty('emissiveMapSrc', e.target.value)}
                                placeholder="tilesets/emissive.png"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="tile-editor__empty">
                  <div>
                    <div className="tile-editor__empty-icon">
                      <Puzzle size={42} aria-hidden="true" />
                    </div>
                    Select a tile from the list
                    <br />
                    or create a new one to begin editing.
                  </div>
                </div>
              )}
            </div>
          </div>
        }
      />
    </div>
  );
}

const tilesetDataPropType = PropTypes.shape({
  tileSize: PropTypes.number,
  textures: PropTypes.objectOf(
    PropTypes.oneOfType([
      PropTypes.arrayOf(PropTypes.number),
      PropTypes.shape({ x: PropTypes.number, y: PropTypes.number }),
    ])
  ),
});

TileEditor.propTypes = {
  content: PropTypes.string,
  onSave: PropTypes.func,
  geometryContent: PropTypes.string,
  textureList: PropTypes.arrayOf(PropTypes.string),
  tilesetData: tilesetDataPropType,
  atlasSrc: PropTypes.string,
  siblingLinks: PropTypes.array,
  onOpenSibling: PropTypes.func,
  onRegisterUndoHandler: PropTypes.func,
  tabId: PropTypes.string,
  documentPath: PropTypes.string,
};

export default TileEditor;
