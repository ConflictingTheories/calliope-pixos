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
import { InputNumber, Button, Message, SelectPicker, Input } from '@pixospritz/ui';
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

  // Get current tile's components
  const selectedTileArray = selectedTileName ? tiles[selectedTileName] : null;
  const components = selectedTileArray ? parseTileComponents(selectedTileArray) : [];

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
    <div
      ref={rootRef}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        display: 'flex',
        overflow: 'hidden',
        background: 'var(--color-bg-base)',
      }}
    >
      <ConfirmDialog />
      {/* Left panel - Tile list */}
      <div
        style={{
          width: '240px',
          minWidth: '240px',
          borderRight: '1px solid var(--color-border-default)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          background: 'var(--color-bg-secondary)',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '12px',
            borderBottom: '1px solid var(--color-border-subtle)',
          }}
        >
          <h4
            style={{
              margin: '0 0 10px 0',
              color: 'var(--color-text-primary)',
              fontSize: '14px',
              fontWeight: 600,
            }}
          >
            🧩 Tiles ({Object.keys(tiles).length})
          </h4>
          {/* Search */}
          <Input
            size="xs"
            placeholder="🔍 Search tiles..."
            value={searchFilter}
            onChange={e => setSearchFilter(e.target.value)}
            style={{ marginBottom: '8px' }}
          />
          {/* Add new */}
          <div style={{ display: 'flex', gap: '6px' }}>
            <Input
              value={newTileName}
              onChange={e => setNewTileName(e.target.value)}
              placeholder="NEW_TILE"
              size="xs"
              style={{ flex: 1 }}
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
              style={{ marginTop: '6px' }}
              title="Create default tiles for every atlas texture not yet in tiles.json"
            >
              ✨ Generate {missingAtlasTextures.length} from Atlas
            </Button>
          )}
        </div>

        {/* Tile list */}
        <div style={{ flex: 1, overflow: 'auto', padding: '8px' }}>
          {tileNames
            .filter(n => !searchFilter || n.toLowerCase().includes(searchFilter.toLowerCase()))
            .map(name => {
              const tileArr = tiles[name];
              const compCount = parseTileComponents(tileArr || []).length;
              const fullIndex = tileNames.indexOf(name);
              const isSelected = selectedTileNames.includes(name);

              return (
                <div
                  key={name}
                  onClick={e => handleTileClick(name, fullIndex, e)}
                  style={{
                    padding: '10px',
                    marginBottom: '4px',
                    background: isSelected
                      ? 'var(--color-bg-active, var(--color-border-default))'
                      : 'var(--color-bg-elevated, rgba(255,255,255,0.03))',
                    border: `1px solid ${isSelected ? 'var(--color-brand-secondary, rgba(125,211,252,0.5))' : 'transparent'}`,
                    borderRadius: '6px',
                    cursor: 'pointer',
                    transition: 'all 0.15s',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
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
                        style={{
                          flex: 1,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          minWidth: 0,
                        }}
                      >
                        <TileRowThumb
                          atlasImage={atlasImage}
                          tilesetData={tilesetData}
                          textureName={parseTileComponents(tileArr || [])[0]?.texture}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              color: 'var(--color-text-primary)',
                              fontSize: '12px',
                              fontWeight: 500,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {name}
                          </div>
                          <div style={{ color: 'var(--color-text-tertiary)', fontSize: '10px' }}>
                            {compCount} layer{compCount !== 1 ? 's' : ''}
                          </div>
                        </div>
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: '4px' }}>
                      <Button
                        size="xs"
                        onClick={e => {
                          e.stopPropagation();
                          duplicateTile(name);
                        }}
                        title="Duplicate"
                      >
                        ⧉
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
                      >
                        ✕
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}

          {tileNames.length === 0 && (
            <div
              style={{
                textAlign: 'center',
                padding: '20px',
                color: 'var(--color-text-tertiary)',
                fontSize: '12px',
              }}
            >
              No tiles defined.
            </div>
          )}
        </div>

        {/* Undo/redo + save */}
        <div style={{ padding: '12px', borderTop: '1px solid var(--color-border-subtle)' }}>
          <div style={{ display: 'flex', gap: '6px', marginBottom: '8px' }}>
            <Button
              size="xs"
              onClick={undo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
              style={{ flex: 1 }}
            >
              ↩ Undo
            </Button>
            <Button
              size="xs"
              onClick={redo}
              disabled={!canRedo}
              title="Redo (Ctrl+Shift+Z)"
              style={{ flex: 1 }}
            >
              ↪ Redo
            </Button>
          </div>
          <Button appearance="primary" block onClick={handleSave}>
            💾 Save Tiles
          </Button>
        </div>
      </div>

      {/* Main panel */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          minWidth: 0,
        }}
      >
        {error && (
          <div style={{ padding: '8px 12px', flexShrink: 0 }}>
            <Message type="error" description={error} closable onClose={() => setError(null)} />
          </div>
        )}

        {selectedTileName && selectedTileArray ? (
          <>
            {/* Header with preview */}
            <div
              style={{
                padding: '16px',
                borderBottom: '1px solid var(--color-border-subtle)',
                display: 'flex',
                gap: '20px',
                alignItems: 'flex-start',
                flexShrink: 0,
                background: 'var(--color-bg-elevated)',
              }}
            >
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
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    flexWrap: 'wrap',
                    marginBottom: '8px',
                  }}
                >
                  <h4
                    style={{
                      margin: 0,
                      color: 'var(--color-text-primary)',
                      fontSize: '18px',
                    }}
                  >
                    {selectedTileName}
                    {selectedTileNames.length > 1 && (
                      <span
                        style={{
                          fontSize: '12px',
                          color: 'var(--color-text-secondary)',
                          marginLeft: '8px',
                        }}
                      >
                        +{selectedTileNames.length - 1} more
                      </span>
                    )}
                    <Button
                      size="xs"
                      onClick={() => {
                        if (!showJson) {
                          setJsonText(
                            JSON.stringify({ [selectedTileName]: tiles[selectedTileName] }, null, 2)
                          );
                          setJsonError(null);
                        }
                        setShowJson(!showJson);
                      }}
                      style={{ marginLeft: '12px' }}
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
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '6px',
                    marginBottom: '8px',
                  }}
                >
                  {components.map((comp, idx) => {
                    const isIso = isolatedLayerIdx === idx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setIsolatedLayerIdx(isIso ? null : idx)}
                        title={isIso ? 'Show all layers' : `Isolate Layer ${idx + 1} in 3D preview`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '2px 7px',
                          borderRadius: '999px',
                          fontSize: '11px',
                          cursor: 'pointer',
                          background: isIso
                            ? 'var(--color-brand-secondary-muted, rgba(56,189,248,0.18))'
                            : 'var(--color-bg-secondary)',
                          border: isIso
                            ? '1px solid var(--color-brand-secondary, #38bdf8)'
                            : '1px solid var(--color-border-subtle)',
                          color: 'var(--color-text-secondary)',
                        }}
                      >
                        <strong style={{ color: 'var(--color-text-primary)' }}>L{idx + 1}</strong>
                        <span>{comp.geometry || '—'}</span>
                        <span style={{ opacity: 0.5 }}>·</span>
                        <span>{comp.texture || '—'}</span>
                        <span style={{ opacity: 0.65 }}>Z {comp.zOffset ?? 0}</span>
                      </button>
                    );
                  })}
                  {isolatedLayerIdx !== null && (
                    <button
                      type="button"
                      onClick={() => setIsolatedLayerIdx(null)}
                      style={{
                        padding: '2px 7px',
                        borderRadius: '999px',
                        fontSize: '10px',
                        cursor: 'pointer',
                        background: 'transparent',
                        border: '1px dashed var(--color-border-strong)',
                        color: 'var(--color-text-secondary)',
                      }}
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
                      t === 15 ? 'Walkable (All)' : t === 0 ? 'Blocked (Solid)' : `Walk mask ${t}`;
                    badges.push({ label: walkLabel, tone: t === 0 ? 'warn' : 'ok' });
                    if (Array.isArray(baseGeo.walkPoly) && baseGeo.walkPoly.length > 0) {
                      badges.push({
                        label: `walkPoly (${baseGeo.walkPoly.length} tri)`,
                        tone: 'info',
                      });
                    }
                  }
                  const seenTex = new Set(components.map(c => c.texture).filter(Boolean));
                  for (const tex of seenTex) {
                    if (tilesetData?.emissive?.[tex])
                      badges.push({ label: `✨ Emissive (${tex})`, tone: 'info' });
                    if (tilesetData?.tileLights?.[tex])
                      badges.push({ label: `💡 Light (${tex})`, tone: 'info' });
                    if (tilesetData?.tileEmitters?.[tex])
                      badges.push({ label: `🔥 Emitter (${tex})`, tone: 'info' });
                    if (tilesetData?.animations?.[tex])
                      badges.push({ label: `🎞️ Animated (${tex})`, tone: 'info' });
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
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '5px',
                        marginBottom: '10px',
                      }}
                    >
                      {badges.map((b, i) => (
                        <span
                          key={i}
                          style={{
                            fontSize: '10px',
                            padding: '1px 6px',
                            borderRadius: '4px',
                            background:
                              b.tone === 'ok'
                                ? 'rgba(34,197,94,0.14)'
                                : b.tone === 'warn'
                                  ? 'rgba(245,158,11,0.14)'
                                  : b.tone === 'info'
                                    ? 'rgba(56,189,248,0.14)'
                                    : 'rgba(148,163,184,0.14)',
                            color:
                              b.tone === 'ok'
                                ? '#4ade80'
                                : b.tone === 'warn'
                                  ? '#fbbf24'
                                  : b.tone === 'info'
                                    ? '#7dd3fc'
                                    : 'var(--color-text-secondary)',
                          }}
                        >
                          {b.label}
                        </span>
                      ))}
                    </div>
                  );
                })()}
                <div
                  style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}
                >
                  <Button appearance="primary" size="sm" onClick={addComponent}>
                    + Add Layer
                  </Button>
                  <span
                    style={{ fontSize: '11px', color: 'var(--color-text-tertiary)', marginLeft: 4 }}
                  >
                    Presets:
                  </span>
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
                  <div
                    style={{ color: 'var(--color-warning)', fontSize: '10px', marginTop: '10px' }}
                  >
                    ⚠ Load geometry.json from same folder for better preview & dropdowns
                  </div>
                )}
              </div>
            </div>

            {/* Layers section */}
            <div style={{ flex: 1, overflow: 'auto', padding: '16px', minHeight: 0 }}>
              {showJson ? (
                <div
                  style={{ display: 'flex', flexDirection: 'column', gap: '8px', height: '100%' }}
                >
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
                    style={{
                      flex: 1,
                      minHeight: '300px',
                      background: 'var(--color-bg-base)',
                      color: 'var(--color-text-primary)',
                      border: '1px solid var(--color-border-default)',
                      borderRadius: '6px',
                      padding: '12px',
                      fontFamily: 'monospace',
                      fontSize: '12px',
                      resize: 'vertical',
                    }}
                    spellCheck={false}
                  />
                  {jsonError && (
                    <div style={{ color: 'var(--color-error)', fontSize: '12px' }}>{jsonError}</div>
                  )}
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
                        const afterNames = [...tileNames, ...names.filter(n => !seenNames.has(n))];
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
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {components.map((comp, compIdx) => (
                    <div
                      key={compIdx}
                      style={{
                        background: 'var(--color-bg-secondary)',
                        border: '1px solid var(--color-border-subtle)',
                        borderRadius: '8px',
                        padding: '14px',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: '12px',
                        }}
                      >
                        <span
                          style={{
                            color: 'var(--color-text-secondary)',
                            fontSize: '12px',
                            fontWeight: 600,
                          }}
                        >
                          Layer {compIdx + 1}
                        </span>
                        <div style={{ display: 'flex', gap: '4px' }}>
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
                            ⧉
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

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
                          gap: '12px',
                        }}
                      >
                        {/* Geometry selector */}
                        <div>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              marginBottom: '4px',
                            }}
                          >
                            <label
                              style={{
                                color: 'var(--color-text-secondary)',
                                fontSize: '11px',
                                fontWeight: 500,
                              }}
                            >
                              Geometry
                            </label>
                            {onOpenSibling &&
                              siblingLinks?.find(l => l.id === 'geometry')?.path && (
                                <Button
                                  size="xs"
                                  appearance="ghost"
                                  onClick={() =>
                                    onOpenSibling(siblingLinks.find(l => l.id === 'geometry').path)
                                  }
                                  title={`Edit ${comp.geometry || 'geometry'} in Geometry 3D`}
                                >
                                  ↗ Geometry
                                </Button>
                              )}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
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
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              marginBottom: '4px',
                            }}
                          >
                            <label
                              style={{
                                color: 'var(--color-text-secondary)',
                                fontSize: '11px',
                                fontWeight: 500,
                              }}
                            >
                              Texture
                            </label>
                            {onOpenSibling && siblingLinks?.find(l => l.id === 'tileset')?.path && (
                              <Button
                                size="xs"
                                appearance="ghost"
                                onClick={() =>
                                  onOpenSibling(siblingLinks.find(l => l.id === 'tileset').path)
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
                              onChange={e => updateComponent(compIdx, 'texture', e.target.value)}
                              size="sm"
                              block
                              placeholder="Select texture..."
                              searchable
                            />
                          ) : (
                            <Input
                              value={comp.texture || ''}
                              onChange={e => updateComponent(compIdx, 'texture', e.target.value)}
                              size="sm"
                              placeholder="FLOOR"
                            />
                          )}
                          {atlasImage && tilesetData?.textures && textureList.length > 0 && (
                            <div
                              style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                gap: '4px',
                                marginTop: '6px',
                                maxHeight: '76px',
                                overflowY: 'auto',
                              }}
                            >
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
                          <label
                            style={{
                              display: 'block',
                              color: 'var(--color-text-secondary)',
                              fontSize: '11px',
                              marginBottom: '4px',
                              fontWeight: 500,
                            }}
                          >
                            Z Offset
                          </label>
                          <InputNumber
                            value={comp.zOffset ?? 0}
                            onChange={val => updateComponent(compIdx, 'zOffset', val)}
                            size="sm"
                            step={0.5}
                            style={{ width: '100%' }}
                          />
                          <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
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
                                style={{
                                  flex: 1,
                                  padding: '2px 4px',
                                  fontSize: '10px',
                                  borderRadius: '4px',
                                  border: '1px solid var(--color-border-default)',
                                  background: 'var(--color-bg-elevated)',
                                  color: 'var(--color-text-secondary)',
                                  cursor: 'pointer',
                                }}
                              >
                                {delta > 0 ? `+${delta}` : delta}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Flags (optional) */}
                        <div>
                          <label
                            style={{
                              display: 'block',
                              color: 'var(--color-text-secondary)',
                              fontSize: '11px',
                              marginBottom: '4px',
                              fontWeight: 500,
                            }}
                          >
                            Collision / Layer Flags
                          </label>
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <select
                              aria-label="Layer collision flag preset"
                              className="ps-input"
                              style={{ flex: 1, fontSize: '12px', padding: '4px 6px' }}
                              value={
                                comp.flags === null || comp.flags === undefined
                                  ? ''
                                  : LAYER_FLAG_PRESETS.some(p => p.value === String(comp.flags))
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
                                !LAYER_FLAG_PRESETS.some(p => p.value === String(comp.flags)) && (
                                  <option value="custom">Custom ({comp.flags})</option>
                                )}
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
                    <div
                      style={{
                        textAlign: 'center',
                        padding: '50px 20px',
                        color: 'var(--color-text-tertiary)',
                        fontSize: '12px',
                        background: 'var(--color-bg-secondary)',
                        borderRadius: '8px',
                      }}
                    >
                      No layers defined for this tile.
                      <br />
                      Click "+ Add Layer" to add geometry components.
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        ) : (
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--color-text-tertiary)',
              fontSize: '14px',
              textAlign: 'center',
            }}
          >
            <div>
              <div style={{ fontSize: '48px', marginBottom: '16px', opacity: 0.5 }}>🧩</div>
              Select a tile from the list
              <br />
              or create a new one to begin editing.
            </div>
          </div>
        )}
      </div>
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
