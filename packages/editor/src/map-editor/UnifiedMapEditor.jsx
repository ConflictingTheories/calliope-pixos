/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Enhanced Map Editor
 * ---------------------------------------------------------------
 * Copyright (c) 2022‑2025  Kyle Derby MacInnis
 *
 * Spacious 3-region WebGL 2D/3D map editor:
 * - Top bar: mode tabs, 2D/3D projection, undo/redo, Test Scene & Save
 * - Left dock: brush/palette or active entity list with connection badges
 * - Center viewport: WebGL 2D/3D canvas with direct entity/cell picking
 * - Right inspector: contextual properties, portal linking, behaviors & scripts
 */

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import PropTypes from 'prop-types';
import { Play, ExternalLink } from 'lucide-react';
import { Button, Input, InputNumber, SelectPicker } from '../ui';
import { useConfirm } from '../shared/hooks/useConfirm.jsx';
import { useToast } from '../shared/components/Toast.jsx';
import { useMachine } from '../shared/hooks/useMachine.js';
import { MapToolbar } from './panels/MapToolbar.jsx';
import { MapModeTabs } from './panels/MapModeTabs.jsx';
import { MapCanvas } from './panels/MapCanvas.jsx';
import { ResizablePanel } from '../shell/ResizablePanel.jsx';
import {
  createEditorModeMachine,
  setEditorMode,
  createToolMachine,
  setTool,
  createPaintingMachine,
  paintStart,
  paintMove,
  paintEnd,
  paintToolChange,
} from './mapEditorMachines.js';
import {
  buildMapSaveDocument,
  normalizeLight,
  rgbToHex,
  hexToRgb,
  textureCellUV,
  inBounds,
  resolveAssetPath,
  extractCellTile,
} from './model/mapDocument.js';
import { LAYER_LEGEND, FACINGS } from './model/mapUi.js';
import '../shell/ResizablePanel.css';
import './UnifiedMapEditor.css';
import {
  createProgram,
  createTextureFromImage,
  defaultVertexShader,
  defaultFragmentShader,
} from '../shared/webgl-utils.js';
import { debug } from '../shared/debug-logger.js';
import { keymap } from '../shell/commands/keymap.js';
import { commands } from '../shell/commands/commands.js';
import { AssetPicker } from '../shared/components/AssetPicker.jsx';
import { loadTilesetWithExtends } from '../shared/extends-utils.js';
import { readZipEntryData } from '../shell/zipEntryData.js';
import {
  discoverPackageModels,
  extractGltfAnimations,
  parseObjPreviewMesh,
  parseGltfPreviewMesh,
  evaluateGLTFAnimation,
} from './model/mapModels.js';

const IDENTITY_4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

const SKYBOX_PRESETS = [
  { id: 'cosmic', label: 'Cosmic', bg: 'linear-gradient(#171347, #552d83 58%, #e98b92)' },
  { id: 'morning', label: 'Morning', bg: 'linear-gradient(#75bde8, #f2d7a2 70%, #80a96b)' },
  { id: 'sky', label: 'Clear Sky', bg: 'linear-gradient(#2678c8, #8fd1f1 68%, #c6e8d3)' },
  { id: 'sunset', label: 'Sunset', bg: 'linear-gradient(#531f71, #e96859 58%, #ffd48b)' },
  {
    id: 'matrix',
    label: 'Matrix',
    bg: 'repeating-linear-gradient(0deg, #020b07, #020b07 9px, #0b4830 10px)',
  },
  { id: 'neon', label: 'Neon', bg: 'linear-gradient(135deg, #1e064c, #db168d 48%, #08d9ed)' },
];

const BUILT_IN_BEHAVIORS = [
  { id: 'wander', label: 'Wander', defaults: { radius: 3, speed: 1 } },
  { id: 'dialog', label: 'Dialog', defaults: { greeting: 'Hello!' } },
  { id: 'chest', label: 'Chest', defaults: { items: [], locked: false } },
  { id: 'trigger', label: 'Trigger', defaults: { once: true, radius: 1 } },
  { id: 'door', label: 'Door', defaults: { portalId: '' } },
];

const SCRIPT_HOOKS = ['onInteract', 'onEnter', 'onExit', 'onUpdate'];

function isPortalSprite(sprite) {
  return (
    Boolean(sprite) &&
    ((Array.isArray(sprite.zones) && sprite.zones.length > 0) || sprite.type === 'furniture/portal')
  );
}

/** Unit cube (36 verts) used to draw placement markers/hover highlight. */
function buildUnitCube() {
  const s = 0.5;
  const faces = [
    [
      [-s, -s, s],
      [s, -s, s],
      [s, s, s],
      [-s, -s, s],
      [s, s, s],
      [-s, s, s],
    ],
    [
      [-s, s, -s],
      [s, s, -s],
      [s, -s, -s],
      [-s, s, -s],
      [s, -s, -s],
      [-s, -s, -s],
    ],
    [
      [-s, s, s],
      [s, s, s],
      [s, s, -s],
      [-s, s, s],
      [s, s, -s],
      [-s, s, -s],
    ],
    [
      [-s, -s, -s],
      [s, -s, -s],
      [s, -s, s],
      [-s, -s, -s],
      [s, -s, s],
      [-s, -s, s],
    ],
    [
      [s, -s, s],
      [s, -s, -s],
      [s, s, -s],
      [s, -s, s],
      [s, s, -s],
      [s, s, s],
    ],
    [
      [-s, -s, s],
      [-s, s, s],
      [-s, s, -s],
      [-s, -s, s],
      [-s, s, -s],
      [-s, -s, -s],
    ],
  ];
  const positions = [];
  const normals = [];
  for (const face of faces) {
    const [a, b, c] = face;
    const n = faceNormal(a, b, c);
    for (const v of face) {
      positions.push(v[0], v[1], v[2]);
      normals.push(n[0], n[1], n[2]);
    }
  }
  return { positions, normals };
}

function faceNormal(a, b, c) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [
    ab[1] * ac[2] - ab[2] * ac[1],
    ab[2] * ac[0] - ab[0] * ac[2],
    ab[0] * ac[1] - ab[1] * ac[0],
  ];
  const len = Math.hypot(n[0], n[1], n[2]) || 1;
  return [n[0] / len, n[1] / len, n[2] / len];
}

async function readZipTextSafe(zip, targetPath) {
  if (!zip) return null;
  if (typeof zip.file === 'function') {
    const entry = zip.file(targetPath);
    return entry?.async ? entry.async('string') : null;
  }
  const walk = (node, prefix = '') => {
    for (const child of node?.children || []) {
      const parentPath = prefix ? `${prefix}/${child.name}` : child.name;
      const fullPath = child.fullName?.includes('/') ? child.fullName : parentPath;
      if (!child.directory && fullPath === targetPath) return child;
      if (child.directory) {
        const found = walk(child, parentPath);
        if (found) return found;
      }
    }
    return null;
  };
  const entry = walk(zip.root || zip);
  if (!entry) return null;
  if (typeof entry.getText === 'function') return entry.getText();
  if (entry.data?.getData) {
    const stream = new TransformStream();
    const textPromise = new Response(stream.readable).text();
    await entry.data.getData(stream.writable);
    return textPromise;
  }
  return null;
}

/**
 * Enhanced MapEditor with 3D/2D rendering, direct preview picking, and contextual map tools.
 */
function UnifiedMapEditor({
  content,
  onSave,
  tileset: propTileset,
  geometry: propGeometry,
  tiles: propTiles,
  textureAtlas: propTextureAtlas,
  zip,
  entryName,
  documentPath,
  manifest = null,
  onOpenAsset = null,
  onCreateAsset = null,
  onTestScene = null,
  onNewNpc = null,
  onNewPortal = null,
  onRegisterUndoHandler = null,
}) {
  const { confirm, ConfirmDialog } = useConfirm();
  const toast = useToast();

  // Live tileset/geometry/tiles state — stays in sync when tiles.json,
  // geometry.json, or tileset.json are edited in another tab or when the
  // map's tileset reference changes.
  const [tileset, setLiveTileset] = useState(propTileset);
  const [geometry, setLiveGeometry] = useState(propGeometry);
  const [tiles, setLiveTiles] = useState(propTiles);
  const [textureAtlas, setLiveTextureAtlas] = useState(propTextureAtlas);

  useEffect(() => {
    setLiveTileset(propTileset);
  }, [propTileset]);
  useEffect(() => {
    setLiveGeometry(propGeometry);
  }, [propGeometry]);
  useEffect(() => {
    setLiveTiles(propTiles);
  }, [propTiles]);
  useEffect(() => {
    setLiveTextureAtlas(propTextureAtlas);
  }, [propTextureAtlas]);

  // Map state
  const [map, setMap] = useState(null);
  const [cells, setCells] = useState([]);
  const [heights, setHeights] = useState([]);

  const reloadActiveTileset = useCallback(
    async targetTilesetName => {
      const tsName = targetTilesetName || map?.tileset || propTileset?.name;
      if (!zip || !tsName) return;
      try {
        const resolved = await loadTilesetWithExtends(zip, tsName, readZipEntryData);
        if (!resolved) return;
        setLiveTileset(resolved);
        setLiveGeometry(resolved.geometry || {});
        setLiveTiles(resolved.tiles || {});

        if (resolved.src) {
          const allEntries = [];
          const walk = (node, prefix = '') => {
            for (const child of node?.children || []) {
              const p = prefix ? `${prefix}/${child.name}` : child.name;
              if (p.includes('__MACOSX') || child.name.startsWith('._')) continue;
              if (child.directory) walk(child, p);
              else
                allEntries.push({
                  entry: child,
                  path: child.fullName?.includes('/') ? child.fullName : p,
                });
            }
          };
          walk(zip.root || zip);
          const resolvedPath = resolveAssetPath(
            resolved.src,
            allEntries.map(e => e.path),
            { fromPath: `tilesets/${tsName}/tileset.json` }
          );
          const texMatch = resolvedPath ? allEntries.find(e => e.path === resolvedPath) : null;
          if (texMatch) {
            const bytes = await readZipEntryData(texMatch.entry, false);
            if (bytes && bytes.length) {
              const ext = resolvedPath.split('.').pop().toLowerCase();
              const mime = `image/${ext === 'jpg' ? 'jpeg' : ext}`;
              let binary = '';
              const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
              for (let i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
              setLiveTextureAtlas(`data:${mime};base64,${btoa(binary)}`);
            }
          }
        }
      } catch (err) {
        debug('MapEditor3D', 'Failed to hot-reload tileset:', err);
      }
    },
    [zip, map?.tileset, propTileset?.name, documentPath]
  );

  // Hot-reload tiles, geometry, and tileset atlas whenever those files are saved anywhere in the editor
  useEffect(() => {
    if (!zip) return undefined;
    const onPackageFileSaved = event => {
      const savedPath = String(event?.detail?.path || '').toLowerCase();
      if (!savedPath) return;
      const isTilesetAsset =
        savedPath.endsWith('/tiles.json') ||
        savedPath === 'tiles.json' ||
        savedPath.endsWith('/geometry.json') ||
        savedPath === 'geometry.json' ||
        savedPath.endsWith('/tileset.json') ||
        savedPath === 'tileset.json' ||
        (tileset?.src && savedPath.endsWith(String(tileset.src).toLowerCase().split('/').pop()));
      if (isTilesetAsset) {
        reloadActiveTileset();
      }
    };
    document.addEventListener('px:package-file-saved', onPackageFileSaved);
    return () => document.removeEventListener('px:package-file-saved', onPackageFileSaved);
  }, [zip, tileset?.src, reloadActiveTileset]);

  // Also reload if the user switches the map's Tileset Reference in Sky & Mode
  const initialTilesetNameRef = useRef(propTileset?.name || null);
  useEffect(() => {
    if (!zip || !map?.tileset) return;
    if (initialTilesetNameRef.current === null) {
      initialTilesetNameRef.current = map.tileset;
      return;
    }
    if (map.tileset !== initialTilesetNameRef.current) {
      initialTilesetNameRef.current = map.tileset;
      reloadActiveTileset(map.tileset);
    }
  }, [zip, map?.tileset, reloadActiveTileset]);

  // Available sprite/object/model/script/tileset/audio/mode assets from package
  const [availableSprites, setAvailableSprites] = useState([]);
  const [availableObjects, setAvailableObjects] = useState([]);
  const [availableModelAssets, setAvailableModelAssets] = useState([]);
  const [gltfAnimationsByType, setGltfAnimationsByType] = useState({});
  const zipEntryMapRef = useRef(new Map());
  const modelMeshCacheRef = useRef(new Map());
  const [modelMeshVersion, setModelMeshVersion] = useState(0);
  const [availableScripts, setAvailableScripts] = useState([]);
  const [availableTilesets, setAvailableTilesets] = useState([]);
  const [availableAudio, setAvailableAudio] = useState([]);
  const [availableModes, setAvailableModes] = useState([]);
  const [portalsByMap, setPortalsByMap] = useState({});

  // Sprites, Objects, Triggers, Lights, AnimatedTiles state
  const [sprites, setSprites] = useState([]);
  const [objects, setObjects] = useState([]);
  const [triggers, setTriggers] = useState({ selectTrigger: '', scripts: [] });
  const [lights, setLights] = useState([]);
  const [lightsEnabled, setLightsEnabled] = useState(true);
  const [skyboxEnabled, setSkyboxEnabled] = useState(true);
  const [animatedTiles, setAnimatedTiles] = useState([]);

  // UI state
  const [selectedTile, setSelectedTile] = useState('FLOOR');
  const [autotileEnabled, setAutotileEnabled] = useState(false);
  const autotileInitRef = useRef(null);

  useEffect(() => {
    const keys = Object.keys(tiles || {}).sort();
    if (keys.length > 0 && !Object.prototype.hasOwnProperty.call(tiles, selectedTile)) {
      setSelectedTile(keys[0]);
    }
  }, [tiles, selectedTile]);

  useEffect(() => {
    const keys = Object.keys(tiles || {}).sort();
    const signature = `${tileset?.name || ''}:${keys.join(',')}`;
    if (autotileInitRef.current === signature) return;
    autotileInitRef.current = signature;
    if (keys.some(k => /_(N|S|E|W|NE|NW|SE|SW|EDGE)$/i.test(k))) {
      setAutotileEnabled(true);
    }
  }, [tileset?.name, tiles]);
  const [preserveHeight, setPreserveHeight] = useState(true);
  const [heightBrushOp, setHeightBrushOp] = useState('set');
  const [heightHeatmap, setHeightHeatmap] = useState(false);
  const [currentHeight, setCurrentHeight] = useState(0);
  const [showGrid, setShowGrid] = useState(true);
  const [error, setError] = useState(null);
  const [viewMode, setViewMode] = useState('3D');
  const [cameraPreset, setCameraPreset] = useState(null);
  const [leftPanelOpen, setLeftPanelOpen] = useState(true);
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [attributes, setAttributes] = useState([]);
  const [selectedCell, setSelectedCell] = useState(null);
  const [atlasImage, setAtlasImage] = useState(null);

  const [dirty, setDirty] = useState(false);
  const mapPathRef = useRef(null);
  const rootRef = useRef(null);
  const strokeActiveRef = useRef(false);
  const [rectStart, setRectStart] = useState(null);
  const [lineStart, setLineStart] = useState(null);
  const [copiedCell, setCopiedCell] = useState(null);
  const copyRef = useRef(null);
  const pasteRef = useRef(null);

  // Explicit state machines
  const editorModeMachine = useMemo(() => createEditorModeMachine(), []);
  const editorModeState = useMachine(editorModeMachine);
  const editorMode = editorModeState.state;

  const toolMachine = useMemo(() => createToolMachine(), []);
  const toolState = useMachine(toolMachine);
  const currentTool = toolState.state;

  const paintingMachine = useMemo(() => createPaintingMachine(), []);
  const paintingState = useMachine(paintingMachine);
  const isPainting = paintingState.matches('painting');
  const lastPaintedCell = paintingState.context.lastCell;

  // Entity selection & placement inputs
  const [selectedSprite, setSelectedSprite] = useState(null);
  const [spriteTypeInput, setSpriteTypeInput] = useState('');
  const [objectTypeInput, setObjectTypeInput] = useState('');
  const [objectAnimInput, setObjectAnimInput] = useState('');
  const [objectAnimLoop, setObjectAnimLoop] = useState(true);
  const [objectAnimSpeed, setObjectAnimSpeed] = useState(1);
  const [spriteIdInput, setSpriteIdInput] = useState('');
  const [spriteFacing, setSpriteFacing] = useState('Down');
  const [selectedObject, setSelectedObject] = useState(null);
  const [selectedLight, setSelectedLight] = useState(null);
  const [portalTargetMapInput, setPortalTargetMapInput] = useState('');
  const [portalTargetPortalInput, setPortalTargetPortalInput] = useState('');
  const [entityFilter, setEntityFilter] = useState('');

  // Dialog state
  const [newMapWidth, setNewMapWidth] = useState(17);
  const [newMapHeight, setNewMapHeight] = useState(19);

  // History
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const historyRef = useRef([]);
  const historyIndexRef = useRef(-1);
  const undoRef = useRef(null);
  const redoRef = useRef(null);
  // Human-readable label for the most recent undoable map action, set by
  // pushHistory (e.g. 'Paint tiles', 'Map edit').  Exposed to the shell bus
  // so the undo button can show "Undo: Paint tiles".
  const lastUndoLabelRef = useRef('Map edit');
  const onRegisterRef = useRef(onRegisterUndoHandler);
  onRegisterRef.current = onRegisterUndoHandler;

  // Register this editor's undo/redo as the active shell handler so Ctrl+Z
  // targets the map document while this editor is mounted.  Cleared on
  // unmount so the shell command stack resumes.
  useEffect(() => {
    const handler = {
      undo: () => {
        const fn = undoRef.current;
        return typeof fn === 'function' ? fn() : false;
      },
      redo: () => {
        const fn = redoRef.current;
        return typeof fn === 'function' ? fn() : false;
      },
      getUndoLabel: () => lastUndoLabelRef.current || 'Map edit',
      getRedoLabel: () => lastUndoLabelRef.current || 'Map edit',
      canUndo: () => historyIndexRef.current > 0,
      canRedo: () =>
        historyRef.current != null && historyIndexRef.current < historyRef.current.length - 1,
    };
    onRegisterRef.current?.(handler);
    return () => onRegisterRef.current?.(null);
  }, []);

  useEffect(() => {
    if (!mapPathRef.current) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', {
        detail: { path: mapPathRef.current, dirty },
      })
    );
  }, [dirty]);

  // WebGL state
  const glRef = useRef(null);
  const atlasSizeRef = useRef(null);

  const cameraSeed = useMemo(
    () => ({
      distance: 25,
      angleX: 0.65,
      angleY: 0.5,
      centerX: (cells[0]?.length || 16) / 2,
      centerY: (cells.length || 16) / 2,
      centerZ: 0,
    }),
    [cells.length, cells[0]?.length]
  );
  const shaderProgramRef = useRef(null);
  const textureRef = useRef(null);
  const [hoveredCell, setHoveredCell] = useState(null);
  const hoveredCellRef = useRef(null);
  hoveredCellRef.current = hoveredCell;

  useEffect(() => {
    if (mapPathRef.current) return;
    mapPathRef.current = documentPath || content?.__path || entryName || null;
  }, [content, entryName, documentPath]);

  // Discover available sprite, 3D model (.obj/.gltf/.glb), object, and script files from package
  useEffect(() => {
    if (!zip) return undefined;
    let cancelled = false;

    const spriteTypes = new Set();
    const scriptPaths = new Set();
    const tilesetNames = new Set();
    const audioPaths = new Set();
    const modeNames = new Set(
      (manifest?.modes || []).map(m => (typeof m === 'string' ? m : m?.name)).filter(Boolean)
    );

    try {
      let entries = [];
      const entryMap = new Map();
      if (typeof zip.entries === 'function') {
        entries = Array.from(zip.entries());
        for (const e of entries) {
          if (!e.directory) {
            const p = String(e.fullName || e.name || '').replace(/^\/+/, '');
            if (p) entryMap.set(p, e);
          }
        }
      } else if (zip.root) {
        const buildList = (node, path = '', list = []) => {
          if (node.children) {
            node.children.forEach(child => {
              const fullPath = path ? `${path}/${child.name}` : child.name;
              if (!child.directory) {
                const item = { name: child.name, fullName: fullPath, entry: child };
                list.push(item);
                entryMap.set(fullPath, child);
              }
              buildList(child, fullPath, list);
            });
          }
          return list;
        };
        entries = buildList(zip.root);
      }
      zipEntryMapRef.current = entryMap;
      modelMeshCacheRef.current.clear();

      entries.forEach(entry => {
        const fullPath = entry.fullName || entry.name;
        if (fullPath.includes('__MACOSX') || fullPath.includes('/.')) return;

        if (fullPath.startsWith('sprites/') && fullPath.endsWith('.json')) {
          const typePath = fullPath.replace('sprites/', '').replace('.json', '');
          if (!typePath.startsWith('objects/') && !typePath.startsWith('furniture/')) {
            spriteTypes.add(typePath);
          }
        }
        if (fullPath.endsWith('.pxs') || fullPath.endsWith('.pxc')) {
          scriptPaths.add(fullPath);
        }
        const tsMatch = fullPath.match(/^tilesets\/([^/]+)\/tileset\.json$/);
        if (tsMatch) tilesetNames.add(tsMatch[1]);
        if (/\.(mp3|wav|ogg)$/i.test(fullPath)) audioPaths.add(fullPath);
        const modeMatch = fullPath.match(/^modes\/([^/]+)\//);
        if (modeMatch) modeNames.add(modeMatch[1]);
      });

      const modelAssets = discoverPackageModels(entries);
      setAvailableModelAssets(modelAssets);
      setAvailableObjects(modelAssets.map(m => m.type));
      setObjectTypeInput(prev =>
        prev && modelAssets.some(m => m.type === prev) ? prev : modelAssets[0]?.type || prev
      );
      setAvailableSprites(Array.from(spriteTypes).sort());
      setAvailableScripts(Array.from(scriptPaths).sort());
      setAvailableTilesets(Array.from(tilesetNames).sort());
      setAvailableAudio(Array.from(audioPaths).sort());
      setAvailableModes(Array.from(modeNames).sort());

      // Extract embedded animation clip metadata for all .gltf/.glb models
      const gltfModels = modelAssets.filter(m => m.format === 'gltf' || m.format === 'glb');
      if (gltfModels.length > 0) {
        (async () => {
          const animMap = {};
          for (const m of gltfModels) {
            try {
              const rawEntry = entryMap.get(m.path);
              if (!rawEntry) continue;
              const data = await readZipEntryData(rawEntry, m.format === 'gltf');
              animMap[m.type] = extractGltfAnimations(data, m.format === 'glb');
            } catch {
              animMap[m.type] = [];
            }
          }
          if (!cancelled) setGltfAnimationsByType(animMap);
        })();
      } else {
        setGltfAnimationsByType({});
      }
    } catch (err) {
      console.error('[MapEditor3D] Failed to discover package assets:', err);
    }
    return () => {
      cancelled = true;
    };
  }, [zip]);

  // Load lightweight 3D preview meshes for placed .obj/.gltf/.glb objects
  useEffect(() => {
    if (!zip || !objects.length || !availableModelAssets.length) return undefined;
    let cancelled = false;
    const entryMap = zipEntryMapRef.current;
    const cache = modelMeshCacheRef.current;
    const needed = new Set(objects.map(o => o?.type).filter(Boolean));

    (async () => {
      let loadedAny = false;
      for (const type of needed) {
        if (cache.has(type)) continue;
        const asset = availableModelAssets.find(m => m.type === type);
        if (!asset || asset.format === 'sprite') {
          cache.set(type, null);
          continue;
        }
        const rawEntry = entryMap.get(asset.path);
        if (!rawEntry) {
          cache.set(type, null);
          continue;
        }
        try {
          if (asset.format === 'obj') {
            const txt = await readZipEntryData(rawEntry, true);
            cache.set(type, parseObjPreviewMesh(txt));
          } else if (asset.format === 'glb') {
            const bytes = await readZipEntryData(rawEntry, false);
            cache.set(type, parseGltfPreviewMesh(bytes, true));
          } else if (asset.format === 'gltf') {
            const txt = await readZipEntryData(rawEntry, true);
            const dir = asset.path.includes('/')
              ? asset.path.slice(0, asset.path.lastIndexOf('/') + 1)
              : '';
            const parsedJson = JSON.parse(txt || '{}');
            const extBufs = [];
            for (const buf of parsedJson.buffers || []) {
              if (buf.uri && !buf.uri.startsWith('data:')) {
                const binEntry =
                  entryMap.get(`${dir}${buf.uri}`) || entryMap.get(`models/${buf.uri}`);
                const binBytes = binEntry ? await readZipEntryData(binEntry, false) : null;
                extBufs.push(
                  binBytes
                    ? binBytes.buffer.slice(
                        binBytes.byteOffset,
                        binBytes.byteOffset + binBytes.byteLength
                      )
                    : new ArrayBuffer(0)
                );
              } else {
                extBufs.push(new ArrayBuffer(0));
              }
            }
            cache.set(type, parseGltfPreviewMesh(txt, false, extBufs));
          }
          loadedAny = true;
        } catch {
          cache.set(type, null);
        }
      }
      if (!cancelled && loadedAny) setModelMeshVersion(v => v + 1);
    })();
    return () => {
      cancelled = true;
    };
  }, [zip, objects, availableModelAssets]);

  // Discover portals across all maps in manifest for seamless portal linking
  useEffect(() => {
    if (!zip || !manifest?.maps?.length) return undefined;
    let cancelled = false;
    (async () => {
      const result = {};
      for (const mapId of manifest.maps) {
        try {
          const txt = await readZipTextSafe(zip, `maps/${mapId}/map.json`);
          if (!txt) continue;
          const data = JSON.parse(txt);
          result[mapId] = (data.sprites || []).filter(isPortalSprite).map(s => ({
            id: s.id,
            x: Array.isArray(s.pos) ? (s.pos[0] ?? 0) : 0,
            y: Array.isArray(s.pos) ? (s.pos[1] ?? 0) : 0,
            z: Array.isArray(s.pos) ? (s.pos[2] ?? 0) : 0,
            targetMap: s.zones?.[0] || null,
            targetPortal: s.targetPortal || null,
          }));
        } catch {
          // ignore unreadable map
        }
      }
      if (!cancelled) setPortalsByMap(result);
    })();
    return () => {
      cancelled = true;
    };
  }, [zip, manifest?.maps]);

  // Parse incoming map data
  useEffect(() => {
    if (!content) return;

    try {
      let parsedMap, parsedCells;

      if (typeof content === 'string') {
        const data = JSON.parse(content);
        if (data.cells) {
          parsedCells = data.cells;
          parsedMap = data;
        } else if (Array.isArray(data)) {
          parsedCells = data;
          parsedMap = { bounds: [0, 0, data[0]?.length || 0, data.length || 0] };
        }
      } else if (content.cells) {
        parsedCells = content.cells;
        parsedMap = content;
      } else if (Array.isArray(content)) {
        parsedCells = content;
        parsedMap = { bounds: [0, 0, content[0]?.length || 0, content.length || 0] };
      }

      let rawHeights;
      let rawAttributes;
      if (parsedMap) {
        rawHeights = parsedMap.heights;
        rawAttributes = parsedMap.attributes;
        const metaOnly = { ...parsedMap };
        delete metaOnly.cells;
        delete metaOnly.heights;
        delete metaOnly.attributes;
        parsedMap = metaOnly;
      }

      setMap(parsedMap);
      setCells(parsedCells || []);
      setSprites(Array.isArray(parsedMap?.sprites) ? parsedMap.sprites : []);
      setObjects(Array.isArray(parsedMap?.objects) ? parsedMap.objects : []);

      const loadedTriggers = {
        selectTrigger: parsedMap?.selectTrigger || '',
        scripts: parsedMap?.scripts || [],
      };
      if (parsedMap) setTriggers(loadedTriggers);

      const loadedLights = (
        parsedMap?.lights && Array.isArray(parsedMap.lights) ? parsedMap.lights : []
      ).map((light, idx) => normalizeLight(light, idx));
      setLights(loadedLights);

      setAnimatedTiles(Array.isArray(parsedMap?.animatedTiles) ? parsedMap.animatedTiles : []);

      if (parsedCells && parsedCells.length > 0) {
        setNewMapWidth(parsedCells[0]?.length || 17);
        setNewMapHeight(parsedCells.length || 19);
      }

      let currentHeights;
      if (rawHeights) {
        currentHeights = rawHeights;
        setHeights(rawHeights);
      } else if (parsedCells && parsedCells.length > 0) {
        currentHeights = parsedCells.map(row => row.map(() => 0));
        setHeights(currentHeights);
      } else {
        currentHeights = [];
        setHeights([]);
      }

      let currentAttributes;
      if (rawAttributes) {
        currentAttributes = rawAttributes;
        setAttributes(rawAttributes);
      } else if (parsedCells && parsedCells.length > 0) {
        currentAttributes = parsedCells.map(row => row.map(() => ({})));
        setAttributes(currentAttributes);
      } else {
        currentAttributes = [];
        setAttributes([]);
      }

      if (parsedCells) {
        pushHistory(parsedCells, currentHeights, currentAttributes, {
          sprites: parsedMap?.sprites ?? [],
          objects: parsedMap?.objects ?? [],
          animatedTiles: parsedMap?.animatedTiles ?? [],
          lights: loadedLights,
          triggers: loadedTriggers,
        });
      }
      setError(null);
      setDirty(false);
    } catch (err) {
      console.error('Failed to parse map data:', err);
      setError('Invalid map JSON');
    }
  }, [content]);

  // Load texture atlas (disposing previous GL texture on swap to prevent GPU leaks)
  useEffect(() => {
    if (!textureAtlas || !glRef.current) return undefined;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      const gl = glRef.current;
      if (cancelled || !gl) return;
      if (textureRef.current) {
        gl.deleteTexture(textureRef.current);
        textureRef.current = null;
      }
      const texture = createTextureFromImage(gl, img);
      textureRef.current = texture;
      atlasSizeRef.current = [img.naturalWidth || img.width, img.naturalHeight || img.height];
      setAtlasImage(img);
    };
    img.onerror = e => {
      console.error('[MapEditor3D] Failed to load texture image:', e);
    };
    img.src = textureAtlas;
    return () => {
      cancelled = true;
    };
  }, [textureAtlas]);

  // Keyboard shortcuts wired into the shell keymap + command registry (priority over shell bus when active)
  useEffect(() => {
    const isMapActive = () => {
      const el = rootRef.current;
      if (!el || !el.isConnected) return false;
      return !el.closest('[hidden]');
    };
    const isTilesActive = () => isMapActive() && editorModeMachine.matches('tiles');
    const selectTileTool = tool => {
      setTool(toolMachine, tool);
      paintToolChange(paintingMachine);
      setRectStart(null);
      setLineStart(null);
    };

    const modeIds = [
      'tiles',
      'sprites',
      'objects',
      'animatedTiles',
      'lights',
      'portals',
      'attributes',
      'triggers',
      'skybox',
    ];

    const registerMapCmd = def => commands.register(def, { allowMultiple: true });
    const offs = [
      registerMapCmd({
        id: 'map.tool.select',
        title: 'Map: Select tool',
        group: 'map',
        shortcut: 'v',
        when: isTilesActive,
        run: () => selectTileTool('select'),
      }),
      registerMapCmd({
        id: 'map.tool.paint',
        title: 'Map: Paint tool',
        group: 'map',
        shortcut: 'p',
        when: isTilesActive,
        run: () => selectTileTool('paint'),
      }),
      registerMapCmd({
        id: 'map.tool.erase',
        title: 'Map: Erase tool',
        group: 'map',
        shortcut: 'e',
        when: isTilesActive,
        run: () => selectTileTool('erase'),
      }),
      registerMapCmd({
        id: 'map.tool.pick',
        title: 'Map: Pick tile',
        group: 'map',
        shortcut: 'i',
        when: isTilesActive,
        run: () => selectTileTool('pick'),
      }),
      registerMapCmd({
        id: 'map.tool.fill',
        title: 'Map: Flood fill',
        group: 'map',
        shortcut: 'f',
        when: isTilesActive,
        run: () => selectTileTool('fill'),
      }),
      registerMapCmd({
        id: 'map.tool.rect',
        title: 'Map: Rectangle fill',
        group: 'map',
        shortcut: 'r',
        when: isTilesActive,
        run: () => selectTileTool('rect'),
      }),
      registerMapCmd({
        id: 'map.tool.line',
        title: 'Map: Line tool',
        group: 'map',
        shortcut: 'm',
        when: isTilesActive,
        run: () => selectTileTool('line'),
      }),
      registerMapCmd({
        id: 'map.tool.height',
        title: 'Map: Height paint tool',
        group: 'map',
        shortcut: 'h',
        when: isTilesActive,
        run: () => selectTileTool('height'),
      }),
      registerMapCmd({
        id: 'map.toggle.grid',
        title: 'Map: Toggle grid',
        group: 'map',
        shortcut: 'g',
        when: isMapActive,
        run: () => setShowGrid(v => !v),
      }),
      registerMapCmd({
        id: 'map.toggle.lights',
        title: 'Map: Toggle lights preview',
        group: 'map',
        shortcut: 'l',
        when: isMapActive,
        run: () => setLightsEnabled(v => !v),
      }),
      registerMapCmd({
        id: 'map.copy-cell',
        title: 'Map: Copy selected cell',
        group: 'map',
        shortcut: 'ctrl+c',
        when: isMapActive,
        run: () => copyRef.current?.(),
      }),
      registerMapCmd({
        id: 'map.paste-cell',
        title: 'Map: Paste cell',
        group: 'map',
        shortcut: 'ctrl+v',
        when: isMapActive,
        run: () => pasteRef.current?.(),
      }),
      ...modeIds.map((modeId, idx) =>
        keymap.register(
          `map.mode.${idx + 1}`,
          String(idx + 1),
          () => setEditorMode(editorModeMachine, modeId),
          {
            when: isMapActive,
            priority: 5,
          }
        )
      ),
      keymap.register('map.undo', 'ctrl+z', () => undoRef.current?.(), {
        when: () => isMapActive() && historyIndexRef.current > 0,
        priority: 10,
      }),
      keymap.register('map.redo', 'ctrl+shift+z', () => redoRef.current?.(), {
        when: () => isMapActive() && historyIndexRef.current < historyRef.current.length - 1,
        priority: 10,
      }),
      keymap.register('map.redo-alt', 'ctrl+y', () => redoRef.current?.(), {
        when: () => isMapActive() && historyIndexRef.current < historyRef.current.length - 1,
        priority: 10,
      }),
    ];

    const onExternalMode = event => {
      if (!isMapActive()) return;
      const mode = event?.detail?.mode;
      if (mode && modeIds.includes(mode)) {
        setEditorMode(editorModeMachine, mode);
      }
      const portalId = event?.detail?.portalId;
      if (portalId) {
        setEditorMode(editorModeMachine, 'portals');
        setSprites(current => {
          const idx = current.findIndex(s => s?.id === portalId);
          if (idx >= 0) {
            setSelectedSprite(idx);
            setRightPanelOpen(true);
          }
          return current;
        });
      }
      const replaceSprites = event?.detail?.replaceSprites;
      if (Array.isArray(replaceSprites)) {
        setSprites(replaceSprites);
        setSelectedSprite(null);
      }
      const addSprite = event?.detail?.addSprite;
      const selectSpriteId = event?.detail?.selectSpriteId;
      if (addSprite && addSprite.id) {
        setEditorMode(editorModeMachine, mode === 'portals' ? 'portals' : 'sprites');
        setSprites(current => {
          const existingIdx = current.findIndex(s => s?.id === addSprite.id);
          if (existingIdx >= 0) {
            setSelectedSprite(existingIdx);
            setRightPanelOpen(true);
            return current;
          }
          const next = [...current, addSprite];
          setSelectedSprite(next.length - 1);
          setRightPanelOpen(true);
          return next;
        });
        if (Array.isArray(addSprite.pos) && addSprite.pos.length >= 2) {
          setSelectedCell({ x: addSprite.pos[0], y: addSprite.pos[1] });
        }
      } else if (selectSpriteId) {
        setEditorMode(editorModeMachine, 'sprites');
        setSprites(current => {
          const idx = current.findIndex(s => s?.id === selectSpriteId);
          if (idx >= 0) {
            setSelectedSprite(idx);
            setRightPanelOpen(true);
            const target = current[idx];
            if (Array.isArray(target?.pos) && target.pos.length >= 2) {
              setSelectedCell({ x: target.pos[0], y: target.pos[1] });
            }
          }
          return current;
        });
      }
    };
    document.addEventListener('px:map-mode', onExternalMode);

    const handleMouseUp = () => {
      strokeActiveRef.current = false;
      paintEnd(paintingMachine);
    };

    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('pointerup', handleMouseUp);
    window.addEventListener('blur', handleMouseUp);

    const modeUnsub = editorModeMachine.on(() => {
      if (!editorModeMachine.matches('tiles')) {
        strokeActiveRef.current = false;
        setRectStart(null);
        setLineStart(null);
        paintEnd(paintingMachine);
      }
    });

    return () => {
      offs.forEach(off => off());
      document.removeEventListener('px:map-mode', onExternalMode);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('pointerup', handleMouseUp);
      window.removeEventListener('blur', handleMouseUp);
      modeUnsub();
    };
  }, [editorModeMachine, paintingMachine, toolMachine]);

  const textureAtlasRef = useRef(textureAtlas);
  textureAtlasRef.current = textureAtlas;
  const cellCallbacksRef = useRef({});

  const staticMeshRef = useRef({
    key: null,
    gl: null,
    buffers: null,
    vertexCount: 0,
    missingCells: [],
    deps: null,
  });

  // Dispose WebGL resources on unmount
  useEffect(() => {
    return () => {
      const gl = glRef.current;
      if (gl) {
        if (shaderProgramRef.current) {
          gl.deleteProgram(shaderProgramRef.current);
          shaderProgramRef.current = null;
        }
        if (textureRef.current) {
          gl.deleteTexture(textureRef.current);
          textureRef.current = null;
        }
        if (scratchRef.current?.buffers) {
          const b = scratchRef.current.buffers;
          if (b.position) gl.deleteBuffer(b.position);
          if (b.normal) gl.deleteBuffer(b.normal);
          if (b.uv) gl.deleteBuffer(b.uv);
          scratchRef.current.buffers = null;
        }
        if (staticMeshRef.current?.buffers) {
          const sb = staticMeshRef.current.buffers;
          if (sb.position) gl.deleteBuffer(sb.position);
          if (sb.normal) gl.deleteBuffer(sb.normal);
          if (sb.uv) gl.deleteBuffer(sb.uv);
          staticMeshRef.current.buffers = null;
        }
      }
      glRef.current = null;
      programInfoRef.current = null;
    };
  }, []);

  // Initialize WebGL program (re-initializes cleanly on context restore)
  const handleWebGLInit = useCallback(gl => {
    debug('MapEditor3D', ' WebGL initialized');
    const prevGl = glRef.current;
    if (prevGl && prevGl !== gl) {
      if (scratchRef.current?.buffers) scratchRef.current.buffers = null;
      if (staticMeshRef.current?.buffers) staticMeshRef.current.buffers = null;
      textureRef.current = null;
      shaderProgramRef.current = null;
      programInfoRef.current = null;
    }
    glRef.current = gl;
    staticMeshRef.current.deps = null;

    if (shaderProgramRef.current) {
      gl.deleteProgram(shaderProgramRef.current);
      shaderProgramRef.current = null;
    }
    const program = createProgram(gl, defaultVertexShader, defaultFragmentShader);
    if (program) {
      shaderProgramRef.current = program;
      const atlas = textureAtlasRef.current;
      if (atlas && !textureRef.current) {
        const img = new Image();
        img.onload = () => {
          if (glRef.current !== gl) return;
          if (textureRef.current) gl.deleteTexture(textureRef.current);
          const texture = createTextureFromImage(gl, img);
          textureRef.current = texture;
          atlasSizeRef.current = [img.naturalWidth || img.width, img.naturalHeight || img.height];
          staticMeshRef.current.deps = null;
          setAtlasImage(img);
        };
        img.src = atlas;
      }
    }
  }, []);

  const PREVIEW_MAX_LIGHTS = 16;
  const programInfoRef = useRef(null);

  function getProgramInfo(gl, program) {
    if (programInfoRef.current && programInfoRef.current.program === program) {
      return programInfoRef.current;
    }
    const uLightStructs = [];
    for (let i = 0; i < PREVIEW_MAX_LIGHTS; i++) {
      uLightStructs.push({
        enabled: gl.getUniformLocation(program, `uLights[${i}].enabled`),
        position: gl.getUniformLocation(program, `uLights[${i}].position`),
        color: gl.getUniformLocation(program, `uLights[${i}].color`),
        density: gl.getUniformLocation(program, `uLights[${i}].density`),
        intensity: gl.getUniformLocation(program, `uLights[${i}].intensity`),
        lightType: gl.getUniformLocation(program, `uLights[${i}].lightType`),
      });
    }
    const info = {
      program,
      uModelViewMatrix: gl.getUniformLocation(program, 'uModelViewMatrix'),
      uProjectionMatrix: gl.getUniformLocation(program, 'uProjectionMatrix'),
      uModelMatrix: gl.getUniformLocation(program, 'uModelMatrix'),
      uUseTexture: gl.getUniformLocation(program, 'uUseTexture'),
      uColor: gl.getUniformLocation(program, 'uColor'),
      uShowGrid: gl.getUniformLocation(program, 'uShowGrid'),
      uTexture: gl.getUniformLocation(program, 'uTexture'),
      uIsHovered: gl.getUniformLocation(program, 'uIsHovered'),
      uUseLights: gl.getUniformLocation(program, 'uUseLights'),
      uUseAtmosphere: gl.getUniformLocation(program, 'uUseAtmosphere'),
      uHeightHeatmap: gl.getUniformLocation(program, 'uHeightHeatmap'),
      uSunDir: gl.getUniformLocation(program, 'uSunDir'),
      uSunColor: gl.getUniformLocation(program, 'uSunColor'),
      uSunIntensity: gl.getUniformLocation(program, 'uSunIntensity'),
      uSkyColor: gl.getUniformLocation(program, 'uSkyColor'),
      uGroundColor: gl.getUniformLocation(program, 'uGroundColor'),
      uFogColor: gl.getUniformLocation(program, 'uFogColor'),
      uFogDensity: gl.getUniformLocation(program, 'uFogDensity'),
      uFogHeightFalloff: gl.getUniformLocation(program, 'uFogHeightFalloff'),
      uCameraPos: gl.getUniformLocation(program, 'uCameraPos'),
      aPosition: gl.getAttribLocation(program, 'aPosition'),
      aTexCoord: gl.getAttribLocation(program, 'aTexCoord'),
      aNormal: gl.getAttribLocation(program, 'aNormal'),
      uLightStructs,
    };
    programInfoRef.current = info;
    return info;
  }

  const scratchRef = useRef({
    positions: new Float32Array(3 * 6 * 6),
    normals: new Float32Array(3 * 6 * 6),
    uvs: new Float32Array(2 * 6 * 6),
    buffers: null,
    gl: null,
  });

  function ensureBuffers(gl) {
    const s = scratchRef.current;
    if (s.buffers && s.gl === gl) return s.buffers;
    s.gl = gl;
    s.buffers = {
      position: gl.createBuffer(),
      normal: gl.createBuffer(),
      uv: gl.createBuffer(),
    };
    return s.buffers;
  }

  function ensureStaticBuffers(gl) {
    const sm = staticMeshRef.current;
    if (sm.buffers && sm.gl === gl) return sm.buffers;
    sm.gl = gl;
    sm.buffers = {
      position: gl.createBuffer(),
      normal: gl.createBuffer(),
      uv: gl.createBuffer(),
    };
    return sm.buffers;
  }

  function bindBufferSet(gl, info, buffers) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.position);
    gl.enableVertexAttribArray(info.aPosition);
    gl.vertexAttribPointer(info.aPosition, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.normal);
    gl.enableVertexAttribArray(info.aNormal);
    gl.vertexAttribPointer(info.aNormal, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.uv);
    gl.enableVertexAttribArray(info.aTexCoord);
    gl.vertexAttribPointer(info.aTexCoord, 2, gl.FLOAT, false, 0, 0);
  }

  function bindTriangleBuffers(gl, info, positions, normals, uvs) {
    const buffers = ensureBuffers(gl);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.position);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(info.aPosition);
    gl.vertexAttribPointer(info.aPosition, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.normal);
    gl.bufferData(gl.ARRAY_BUFFER, normals, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(info.aNormal);
    gl.vertexAttribPointer(info.aNormal, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.uv);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(info.aTexCoord);
    gl.vertexAttribPointer(info.aTexCoord, 2, gl.FLOAT, false, 0, 0);
  }

  const MARKER_CUBE = buildUnitCube();

  const handleRender = useCallback(
    (gl, projectionMatrix, viewMatrix, camera, showGridFlag, cameraPos) => {
      if (!shaderProgramRef.current || !cells.length) return;

      const program = shaderProgramRef.current;
      gl.useProgram(program);
      const info = getProgramInfo(gl, program);

      gl.uniformMatrix4fv(info.uProjectionMatrix, false, projectionMatrix);
      gl.uniform1i(info.uShowGrid, showGridFlag ? 1 : 0);
      gl.uniformMatrix4fv(info.uModelViewMatrix, false, viewMatrix);
      gl.uniformMatrix4fv(info.uModelMatrix, false, IDENTITY_4);
      gl.uniform1i(info.uUseLights, lightsEnabled ? 1 : 0);
      if (info.uHeightHeatmap) gl.uniform1i(info.uHeightHeatmap, heightHeatmap ? 1 : 0);
      if (cameraPos) gl.uniform3f(info.uCameraPos, cameraPos[0], cameraPos[1], cameraPos[2]);

      // Atmosphere uniforms (sun, hemisphere ambient, depth/height fog)
      const atmo = map?.atmosphere;
      const hasAtmo = Boolean(atmo && typeof atmo === 'object');
      if (info.uUseAtmosphere) gl.uniform1i(info.uUseAtmosphere, hasAtmo ? 1 : 0);
      if (hasAtmo) {
        const sd = Array.isArray(atmo.sunDirection) ? atmo.sunDirection : [0.45, -0.55, 0.7];
        const sc = Array.isArray(atmo.sunColor) ? atmo.sunColor : [1, 0.96, 0.86];
        const fc = Array.isArray(atmo.fogColor) ? atmo.fogColor : [0.12, 0.16, 0.22];
        const skyC = Array.isArray(atmo.skyColor) ? atmo.skyColor : [0.56, 0.62, 0.72];
        const groundC = Array.isArray(atmo.groundColor) ? atmo.groundColor : [0.36, 0.34, 0.4];
        if (info.uSunDir) gl.uniform3f(info.uSunDir, sd[0] ?? 0.45, sd[1] ?? -0.55, sd[2] ?? 0.7);
        if (info.uSunColor) gl.uniform3f(info.uSunColor, sc[0] ?? 1, sc[1] ?? 0.96, sc[2] ?? 0.86);
        if (info.uSunIntensity)
          gl.uniform1f(
            info.uSunIntensity,
            typeof atmo.sunIntensity === 'number' ? atmo.sunIntensity : 1.0
          );
        if (info.uSkyColor)
          gl.uniform3f(info.uSkyColor, skyC[0] ?? 0.56, skyC[1] ?? 0.62, skyC[2] ?? 0.72);
        if (info.uGroundColor)
          gl.uniform3f(
            info.uGroundColor,
            groundC[0] ?? 0.36,
            groundC[1] ?? 0.34,
            groundC[2] ?? 0.4
          );
        if (info.uFogColor)
          gl.uniform3f(info.uFogColor, fc[0] ?? 0.12, fc[1] ?? 0.16, fc[2] ?? 0.22);
        if (info.uFogDensity)
          gl.uniform1f(info.uFogDensity, typeof atmo.fogDensity === 'number' ? atmo.fogDensity : 0);
        if (info.uFogHeightFalloff)
          gl.uniform1f(
            info.uFogHeightFalloff,
            typeof atmo.fogHeightFalloff === 'number' ? atmo.fogHeightFalloff : 0.25
          );
      }

      for (let i = 0; i < PREVIEW_MAX_LIGHTS; i++) {
        const light = lights[i];
        const loc = info.uLightStructs[i];
        if (light) {
          const pos = Array.isArray(light.pos)
            ? light.pos
            : Array.isArray(light.position)
              ? light.position
              : Array.isArray(light.direction)
                ? light.direction
                : [0, 0, 0];
          const color = Array.isArray(light.color) ? light.color : [255, 255, 255];
          const isNorm =
            color.length >= 3 &&
            color.every(c => typeof c === 'number' && c >= 0 && c <= 1) &&
            color.some(c => c > 0 && c < 1);
          const scale = isNorm ? 1 : 1 / 255;
          gl.uniform1f(loc.enabled, light.enabled !== false ? 1 : 0);
          gl.uniform3f(loc.position, pos[0] ?? 0, pos[1] ?? 0, pos[2] ?? 0);
          gl.uniform3f(
            loc.color,
            (color[0] ?? 255) * scale,
            (color[1] ?? 255) * scale,
            (color[2] ?? 255) * scale
          );
          gl.uniform1f(loc.density, typeof light.density === 'number' ? light.density : 1);
          if (loc.intensity) {
            const intensity =
              typeof light.intensity === 'number'
                ? light.intensity
                : typeof light.density === 'number'
                  ? light.density
                  : 1;
            gl.uniform1f(loc.intensity, intensity);
          }
          if (loc.lightType) {
            gl.uniform1f(loc.lightType, light.type === 'directional' ? 1 : 0);
          }
        } else {
          gl.uniform1f(loc.enabled, 0);
        }
      }

      const hasTexture = !!textureRef.current;
      if (hasTexture) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, textureRef.current);
        gl.uniform1i(info.uTexture, 0);
      }
      gl.uniform1i(info.uUseTexture, hasTexture ? 1 : 0);
      if (!hasTexture) gl.uniform3f(info.uColor, 0.5, 0.5, 0.5);

      // 1) Static terrain & cliff-skirt geometry (rebuilt only when map/tileset inputs change)
      const sm = staticMeshRef.current;
      const atlasW = atlasSizeRef.current?.[0] || 0;
      const atlasH = atlasSizeRef.current?.[1] || 0;
      const deps = sm.deps;
      const needsRebuild =
        !deps ||
        sm.gl !== gl ||
        deps.cells !== cells ||
        deps.heights !== heights ||
        deps.tiles !== tiles ||
        deps.geometry !== geometry ||
        deps.tileset !== tileset ||
        deps.atlasW !== atlasW ||
        deps.atlasH !== atlasH;

      if (needsRebuild) {
        const scratch = scratchRef.current;
        const maxVerts = Math.max(36, cells.length * (cells[0]?.length || 0) * 3 * 4);
        if (scratch.positions.length < maxVerts * 3) {
          scratch.positions = new Float32Array(maxVerts * 3);
          scratch.normals = new Float32Array(maxVerts * 3);
          scratch.uvs = new Float32Array(maxVerts * 2);
        }
        scratchRef.current.vertexCount = 0;

        const missingCells = [];
        for (let y = 0; y < cells.length; y++) {
          for (let x = 0; x < cells[y].length; x++) {
            const { tileType, inlineHeight } = extractCellTile(cells[y][x]);
            if (!tileType || tileType === 'EMPTY') continue;
            const rawH = heights[y]?.[x];
            const cellH =
              typeof rawH === 'number' && !Number.isNaN(rawH) ? rawH : (inlineHeight ?? 0);
            if (!tiles?.[tileType]) {
              missingCells.push([x, y, cellH]);
              continue;
            }
            emitTile(x, y, tileType, cellH);
          }
        }

        const vertexCount = scratchRef.current.vertexCount;
        sm.vertexCount = vertexCount;
        sm.missingCells = missingCells;
        sm.deps = { cells, heights, tiles, geometry, tileset, atlasW, atlasH };
        const sBufs = ensureStaticBuffers(gl);
        if (vertexCount > 0) {
          gl.bindBuffer(gl.ARRAY_BUFFER, sBufs.position);
          gl.bufferData(
            gl.ARRAY_BUFFER,
            scratch.positions.subarray(0, vertexCount * 3),
            gl.STATIC_DRAW
          );
          gl.bindBuffer(gl.ARRAY_BUFFER, sBufs.normal);
          gl.bufferData(
            gl.ARRAY_BUFFER,
            scratch.normals.subarray(0, vertexCount * 3),
            gl.STATIC_DRAW
          );
          gl.bindBuffer(gl.ARRAY_BUFFER, sBufs.uv);
          gl.bufferData(gl.ARRAY_BUFFER, scratch.uvs.subarray(0, vertexCount * 2), gl.STATIC_DRAW);
        }
      }

      if (sm.vertexCount > 0 && sm.buffers) {
        bindBufferSet(gl, info, sm.buffers);
        gl.uniform1i(info.uIsHovered, 0);
        gl.uniform1i(info.uUseTexture, hasTexture ? 1 : 0);
        if (hasTexture) gl.uniform3f(info.uColor, 1, 1, 1);
        else gl.uniform3f(info.uColor, 0.62, 0.62, 0.66);
        gl.drawArrays(gl.TRIANGLES, 0, sm.vertexCount);
      }

      // Highlight cells referencing undefined tiles in tiles.json
      for (const [mx, my, mz] of sm.missingCells) {
        renderMarker(gl, info, [mx, my, mz + 0.04], [0.95, 0.25, 0.25], {
          size: 0.72,
          height: 0.14,
        });
      }

      // 2) Hovered cell outline (read via ref so hover never restarts rAF)
      gl.uniform1i(info.uIsHovered, 0);
      const activeHover = hoveredCellRef.current;
      if (activeHover && inBounds(cells, activeHover.x, activeHover.y)) {
        const hz = Math.max(0, getEffectiveCellTopZ(activeHover.x, activeHover.y));
        renderMarker(gl, info, [activeHover.x, activeHover.y, hz + 0.025], [0.31, 0.76, 0.97], {
          size: 0.98,
          height: 0.05,
        });
      }

      // 3) Selected cell / entity halo
      if (selectedCell && inBounds(cells, selectedCell.x, selectedCell.y)) {
        const sz = Math.max(0, getEffectiveCellTopZ(selectedCell.x, selectedCell.y));
        renderMarker(gl, info, [selectedCell.x, selectedCell.y, sz + 0.04], [1.0, 0.85, 0.25], {
          size: 0.94,
          height: 0.08,
        });
      }

      // 3b) Cell attribute overlays (Unwalkable, Geo Color, Base Deploy Panels)
      const GEO_COLOR_RGB = {
        red: [0.95, 0.28, 0.28],
        blue: [0.25, 0.56, 0.96],
        green: [0.24, 0.84, 0.45],
        yellow: [0.96, 0.82, 0.24],
        purple: [0.74, 0.42, 0.96],
        aqua: [0.22, 0.88, 0.92],
        null: [0.78, 0.78, 0.84],
      };
      for (let ay = 0; ay < attributes.length; ay++) {
        const row = attributes[ay];
        if (!Array.isArray(row)) continue;
        for (let ax = 0; ax < row.length; ax++) {
          const attr = row[ax];
          if (!attr) continue;
          const az = Math.max(0, getEffectiveCellTopZ(ax, ay));
          if (attr.geoColor && GEO_COLOR_RGB[attr.geoColor]) {
            renderMarker(gl, info, [ax, ay, az + 0.015], GEO_COLOR_RGB[attr.geoColor], {
              size: 0.86,
              height: 0.02,
            });
          }
          if (attr.walkable === false) {
            renderMarker(gl, info, [ax, ay, az + 0.032], [0.92, 0.22, 0.22], {
              size: 0.42,
              height: 0.035,
            });
          }
          if (attr.basePanel) {
            renderMarker(gl, info, [ax, ay, az + 0.05], [0.22, 0.88, 0.98], {
              size: 0.62,
              height: 0.045,
            });
          }
        }
      }

      // 4) Placement markers
      gl.uniform1i(info.uUseLights, lightsEnabled ? 1 : 0);

      sprites.forEach((sprite, idx) => {
        const portal = isPortalSprite(sprite);
        const isSel = selectedSprite === idx;
        renderMarker(
          gl,
          info,
          sprite.pos,
          isSel ? [1.0, 0.9, 0.35] : portal ? [0.75, 0.52, 0.99] : [0.37, 0.83, 0.55],
          isSel ? { size: 0.48, height: 0.9 } : portal ? { size: 0.42, height: 0.8 } : undefined
        );
      });
      objects.forEach((obj, idx) => {
        const isSel = selectedObject === idx;
        const previewMesh = modelMeshCacheRef.current.get(obj.type);
        if (previewMesh && previewMesh.vertexCount > 0) {
          renderModelPreviewMesh(gl, info, obj, previewMesh, isSel);
        } else {
          renderMarker(
            gl,
            info,
            obj.pos,
            isSel ? [1.0, 0.9, 0.35] : [0.42, 0.66, 1.0],
            isSel ? { size: 0.48, height: 0.9 } : undefined
          );
        }
      });
      animatedTiles.forEach(tile => renderMarker(gl, info, tile.pos, [0.91, 0.78, 0.35]));
      (map?.emitters || []).forEach(em => {
        const ep = Array.isArray(em.position)
          ? em.position
          : Array.isArray(em.pos)
            ? em.pos
            : [0, 0, 1];
        renderMarker(gl, info, ep, [0.28, 0.92, 0.84], { size: 0.34, height: 0.45 });
      });
      lights.forEach((light, idx) =>
        renderMarker(
          gl,
          info,
          Array.isArray(light.pos) ? light.pos : [0, 0, 0],
          selectedLight === idx
            ? [1.0, 0.95, 0.45]
            : light.enabled !== false
              ? [1.0, 0.72, 0.42]
              : [0.4, 0.4, 0.44],
          selectedLight === idx ? { size: 0.46, height: 0.85 } : undefined
        )
      );
    },
    [
      cells,
      heights,
      attributes,
      selectedCell,
      selectedSprite,
      selectedObject,
      selectedLight,
      tiles,
      geometry,
      tileset,
      sprites,
      objects,
      animatedTiles,
      lights,
      lightsEnabled,
      heightHeatmap,
      map?.atmosphere,
      map?.emitters,
      modelMeshVersion,
      atlasImage,
    ]
  );

  function ensureScratchCapacity(requiredVerts) {
    const scratch = scratchRef.current;
    const currentCap = scratch.positions.length / 3;
    if (requiredVerts <= currentCap) return;
    let nextCap = Math.max(currentCap || 36, 256);
    while (nextCap < requiredVerts) nextCap *= 2;
    const nextPositions = new Float32Array(nextCap * 3);
    const nextNormals = new Float32Array(nextCap * 3);
    const nextUvs = new Float32Array(nextCap * 2);
    const used = scratch.vertexCount || 0;
    if (used > 0) {
      nextPositions.set(scratch.positions.subarray(0, used * 3));
      nextNormals.set(scratch.normals.subarray(0, used * 3));
      nextUvs.set(scratch.uvs.subarray(0, used * 2));
    }
    scratch.positions = nextPositions;
    scratch.normals = nextNormals;
    scratch.uvs = nextUvs;
  }

  function getGeometryMaxZ(geomName) {
    const geom = geometry?.[geomName];
    if (!geom || !Array.isArray(geom.vertices) || geom.vertices.length === 0) return 0;
    let maxZ = -Infinity;
    for (let t = 0; t < geom.vertices.length; t++) {
      const tri = geom.vertices[t];
      for (let j = 0; j < 3; j++) {
        const vz = Number(tri[j]?.[2]) || 0;
        if (vz > maxZ) maxZ = vz;
      }
    }
    return Number.isFinite(maxZ) ? maxZ : 0;
  }

  function getEffectiveCellTopZ(cx, cy) {
    if (cy < 0 || cy >= cells.length || cx < 0 || cx >= (cells[cy]?.length || 0)) return -2.0;
    const { tileType, inlineHeight } = extractCellTile(cells[cy]?.[cx]);
    if (!tileType || tileType === 'EMPTY') return -2.0;
    const rawH = heights[cy]?.[cx];
    const h = typeof rawH === 'number' && !Number.isNaN(rawH) ? rawH : (inlineHeight ?? 0);
    const tData = tiles?.[tileType];
    if (!Array.isArray(tData) || tData.length === 0) return h;

    const baseLayerZ = Number(tData[2]) || 0;
    const deltaZ = h !== 0 ? h - baseLayerZ : 0;
    let maxTop = -Infinity;
    for (let i = 0; i < tData.length; i += 3) {
      const layerZ = (Number(tData[i + 2]) || 0) + deltaZ;
      const geomMaxZ = getGeometryMaxZ(tData[i]);
      const layerTop = layerZ + geomMaxZ;
      if (layerTop > maxTop) maxTop = layerTop;
    }
    return Number.isFinite(maxTop) ? maxTop : h;
  }

  function lookupTilesetTexKey(texMap, key) {
    if (!texMap || !key) return null;
    if (Object.prototype.hasOwnProperty.call(texMap, key)) return key;
    const lower = String(key).toLowerCase();
    for (const k of Object.keys(texMap)) {
      if (k.toLowerCase() === lower) return k;
    }
    return null;
  }

  function resolveSideUV(tileType, fallbackTexName) {
    const texMap = tileset?.textures || {};
    const sideKey =
      tileset?.tileMetadata?.[tileType]?.sideTexture ||
      tileset?.tileMetadata?.[fallbackTexName]?.sideTexture ||
      tileset?.sideTextures?.[fallbackTexName] ||
      tileset?.sideTextures?.[tileType];
    const firstTex = Object.keys(texMap)[0] || null;
    const candidates = [sideKey, 'cliff', 'wall', 'wall_l', fallbackTexName, firstTex].filter(
      Boolean
    );
    for (const candidate of candidates) {
      const matchedKey = lookupTilesetTexKey(texMap, candidate);
      if (!matchedKey) continue;
      const uv = textureCellUV(tileset, matchedKey, {
        imageSize: atlasSizeRef.current,
        inset: true,
      });
      if (uv) return uv;
    }
    return null;
  }

  function subtractCoveredIntervals(zBottom, zTop, ranges) {
    if (zTop <= zBottom + 0.001) return [];
    if (!ranges || ranges.length === 0) return [[zBottom, zTop]];
    const sorted = ranges
      .map(([a, b]) => [Math.min(a, b), Math.max(a, b)])
      .filter(([a, b]) => b > zBottom + 0.001 && a < zTop - 0.001)
      .sort((r1, r2) => r1[0] - r2[0]);
    const out = [];
    let cursor = zBottom;
    for (const [a, b] of sorted) {
      if (a > cursor + 0.001) {
        out.push([cursor, Math.min(a, zTop)]);
      }
      if (b > cursor) cursor = b;
      if (cursor >= zTop - 0.001) break;
    }
    if (cursor < zTop - 0.001) {
      out.push([cursor, zTop]);
    }
    return out;
  }

  function emitSkirtSide(x, y, zTop, zBottom, side, uv, coveredRanges = null) {
    if (!uv) return;
    const segments = subtractCoveredIntervals(zBottom, zTop, coveredRanges);
    if (segments.length === 0) return;

    const scratch = scratchRef.current;
    const normal =
      side === 'S' ? [0, -1, 0] : side === 'N' ? [0, 1, 0] : side === 'W' ? [-1, 0, 0] : [1, 0, 0];
    const u0 = uv.u0;
    const v0 = uv.v0;
    const u1 = uv.u1;
    const v1 = uv.v1;

    for (const [segBot, segTop] of segments) {
      const dz = segTop - segBot;
      if (dz <= 0.001) continue;
      const span = Math.max(1, Math.ceil(dz));
      const stepZ = dz / span;
      ensureScratchCapacity(scratch.vertexCount + span * 6);

      for (let s = 0; s < span; s++) {
        const zb = segBot + s * stepZ;
        const zt = zb + stepZ;
        // Crop V proportionally for fractional terrace heights instead of squashing full tile
        const sliceV1 = v0 + (v1 - v0) * Math.min(1, stepZ);
        let p0, p1, p2, p3;
        if (side === 'S') {
          p0 = [x, y, zb];
          p1 = [x + 1, y, zb];
          p2 = [x + 1, y, zt];
          p3 = [x, y, zt];
        } else if (side === 'N') {
          p0 = [x + 1, y + 1, zb];
          p1 = [x, y + 1, zb];
          p2 = [x, y + 1, zt];
          p3 = [x + 1, y + 1, zt];
        } else if (side === 'W') {
          p0 = [x, y + 1, zb];
          p1 = [x, y, zb];
          p2 = [x, y, zt];
          p3 = [x, y + 1, zt];
        } else {
          p0 = [x + 1, y, zb];
          p1 = [x + 1, y + 1, zb];
          p2 = [x + 1, y + 1, zt];
          p3 = [x + 1, y, zt];
        }
        const quadVerts = [p0, p1, p2, p0, p2, p3];
        const quadUvs = [
          [u0, sliceV1],
          [u1, sliceV1],
          [u1, v0],
          [u0, sliceV1],
          [u1, v0],
          [u0, v0],
        ];
        for (let k = 0; k < 6; k++) {
          const vi = scratchRef.current.vertexCount++;
          scratch.positions[vi * 3] = quadVerts[k][0];
          scratch.positions[vi * 3 + 1] = quadVerts[k][1];
          scratch.positions[vi * 3 + 2] = quadVerts[k][2];
          scratch.normals[vi * 3] = normal[0];
          scratch.normals[vi * 3 + 1] = normal[1];
          scratch.normals[vi * 3 + 2] = normal[2];
          scratch.uvs[vi * 2] = quadUvs[k][0];
          scratch.uvs[vi * 2 + 1] = quadUvs[k][1];
        }
      }
    }
  }

  function emitTile(x, y, tileType, cellHeight) {
    const tileData = tiles?.[tileType];
    if (!tileData || !Array.isArray(tileData)) return;
    const scratch = scratchRef.current;
    let lastTexName = null;
    const baseLayerZ = Number(tileData[2]) || 0;
    const deltaZ = cellHeight !== 0 ? cellHeight - baseLayerZ : 0;
    const coveredWalls = { S: [], N: [], W: [], E: [] };

    const sheetW =
      Number(tileset?.sheetSize?.[0]) ||
      Number(atlasSizeRef.current?.[0]) ||
      Number(tileset?.tileSize) ||
      16;
    const sheetH =
      Number(tileset?.sheetSize?.[1]) ||
      Number(atlasSizeRef.current?.[1]) ||
      Number(tileset?.tileSize) ||
      16;
    const tilePx = Number(tileset?.tileSize) || 16;
    const padU = 0.25 / sheetW;
    const padV = 0.25 / sheetH;
    const unitU = tilePx / sheetW;
    const unitV = tilePx / sheetH;

    for (let i = 0; i < tileData.length; i += 3) {
      const geometryName = tileData[i];
      const textureName = tileData[i + 1];
      const layerZ = Number(tileData[i + 2]) || 0;
      lastTexName = textureName || lastTexName;
      const heightOffset = layerZ + deltaZ;
      const geom = geometry?.[geometryName];
      if (!geom || !Array.isArray(geom.vertices)) continue;

      ensureScratchCapacity(scratch.vertexCount + geom.vertices.length * 3);

      const matchedTexKey = lookupTilesetTexKey(tileset?.textures, textureName);
      const texOffset = matchedTexKey ? tileset.textures[matchedTexKey] : null;

      for (let t = 0; t < geom.vertices.length; t++) {
        const tri = geom.vertices[t];
        const texTri = geom.surfaces?.[t] || [
          [0, 0],
          [1, 0],
          [1, 1],
        ];

        const v1 = [tri[1][0] - tri[0][0], tri[1][1] - tri[0][1], tri[1][2] - tri[0][2]];
        const v2 = [tri[2][0] - tri[0][0], tri[2][1] - tri[0][1], tri[2][2] - tri[0][2]];
        let nx = v1[1] * v2[2] - v1[2] * v2[1];
        let ny = v1[2] * v2[0] - v1[0] * v2[2];
        let nz = v1[0] * v2[1] - v1[1] * v2[0];
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len;
        ny /= len;
        nz /= len;

        // Many FLAT* tile definitions are wound clockwise from above -> [0,0,-1].
        // Flip horizontal normals upward so directional/point lights illuminate floors.
        if (Math.abs(nz) > 0.5 && nz < 0) {
          nx = -nx;
          ny = -ny;
          nz = -nz;
        } else if (Math.abs(nz) < 0.25) {
          // Ensure vertical boundary walls (e.g. WALL_B/WALL_L) point outward from cell
          const onS = tri.every(v => Math.abs(v[1]) < 0.01);
          const onN = tri.every(v => Math.abs(v[1] - 1) < 0.01);
          const onW = tri.every(v => Math.abs(v[0]) < 0.01);
          const onE = tri.every(v => Math.abs(v[0] - 1) < 0.01);
          if (onS && ny > 0) ny = -ny;
          if (onN && ny < 0) ny = -ny;
          if (onW && nx > 0) nx = -nx;
          if (onE && nx < 0) nx = -nx;
          const z0 = (Number(tri[0][2]) || 0) + heightOffset;
          const z1 = (Number(tri[1][2]) || 0) + heightOffset;
          const z2 = (Number(tri[2][2]) || 0) + heightOffset;
          const minZ = Math.min(z0, z1, z2);
          const maxZ = Math.max(z0, z1, z2);
          if (maxZ > minZ + 0.01) {
            if (onS) coveredWalls.S.push([minZ, maxZ]);
            if (onN) coveredWalls.N.push([minZ, maxZ]);
            if (onW) coveredWalls.W.push([minZ, maxZ]);
            if (onE) coveredWalls.E.push([minZ, maxZ]);
          }
        }

        for (let j = 0; j < 3; j++) {
          const vi = scratchRef.current.vertexCount++;
          scratch.positions[vi * 3] = tri[j][0] + x;
          scratch.positions[vi * 3 + 1] = tri[j][1] + y;
          scratch.positions[vi * 3 + 2] = tri[j][2] + heightOffset;
          scratch.normals[vi * 3] = nx;
          scratch.normals[vi * 3 + 1] = ny;
          scratch.normals[vi * 3 + 2] = nz;

          if (Array.isArray(texOffset)) {
            const [su, sv] = texTri[j];
            const rawU = (Number(texOffset[0]) + su) * unitU;
            const rawV = (Number(texOffset[1]) + sv) * unitV;
            scratch.uvs[vi * 2] = su <= 0.5 ? rawU + padU : rawU - padU;
            scratch.uvs[vi * 2 + 1] = sv <= 0.5 ? rawV + padV : rawV - padV;
          } else {
            scratch.uvs[vi * 2] = texTri[j][0];
            scratch.uvs[vi * 2 + 1] = texTri[j][1];
          }
        }
      }
    }

    // Emit vertical cliff/terrace skirt walls down to lower neighbor cells (skipping covered wall spans)
    const zTop = getEffectiveCellTopZ(x, y);
    const sideUV = resolveSideUV(tileType, lastTexName);
    const zS = getEffectiveCellTopZ(x, y - 1);
    const zN = getEffectiveCellTopZ(x, y + 1);
    const zW = getEffectiveCellTopZ(x - 1, y);
    const zE = getEffectiveCellTopZ(x + 1, y);
    if (zTop > zS) emitSkirtSide(x, y, zTop, zS, 'S', sideUV, coveredWalls.S);
    if (zTop > zN) emitSkirtSide(x, y, zTop, zN, 'N', sideUV, coveredWalls.N);
    if (zTop > zW) emitSkirtSide(x, y, zTop, zW, 'W', sideUV, coveredWalls.W);
    if (zTop > zE) emitSkirtSide(x, y, zTop, zE, 'E', sideUV, coveredWalls.E);
  }

  function renderMarker(gl, info, pos, color, sizeOpts) {
    const [x = 0, y = 0, z = 0] = Array.isArray(pos) ? pos : [];
    const size = sizeOpts?.size ?? 0.3;
    const height = sizeOpts?.height ?? 0.6;
    const scratch = scratchRef.current;
    const vCount = MARKER_CUBE.positions.length / 3;
    for (let i = 0; i < vCount; i++) {
      scratch.positions[i * 3] = MARKER_CUBE.positions[i * 3] * size + x + 0.5;
      scratch.positions[i * 3 + 1] = MARKER_CUBE.positions[i * 3 + 1] * size + y + 0.5;
      scratch.positions[i * 3 + 2] = MARKER_CUBE.positions[i * 3 + 2] * height + z + height / 2;
      scratch.normals[i * 3] = MARKER_CUBE.normals[i * 3];
      scratch.normals[i * 3 + 1] = MARKER_CUBE.normals[i * 3 + 1];
      scratch.normals[i * 3 + 2] = MARKER_CUBE.normals[i * 3 + 2];
      scratch.uvs[i * 2] = 0;
      scratch.uvs[i * 2 + 1] = 0;
    }
    gl.uniform1i(info.uUseTexture, 0);
    gl.uniform3f(info.uColor, color[0], color[1], color[2]);
    bindTriangleBuffers(
      gl,
      info,
      scratch.positions.subarray(0, vCount * 3),
      scratch.normals.subarray(0, vCount * 3),
      scratch.uvs.subarray(0, vCount * 2)
    );
    gl.drawArrays(gl.TRIANGLES, 0, vCount);
  }

  function renderModelPreviewMesh(gl, info, obj, mesh, isSelected) {
    const [x = 0, y = 0, z = 0] = Array.isArray(obj.pos) ? obj.pos : [];
    const vCount = mesh.vertexCount;
    if (!vCount) return;
    ensureScratchCapacity(vCount);
    const scratch = scratchRef.current;

    const scaleArr = Array.isArray(obj.scale)
      ? obj.scale
      : typeof obj.scale === 'number'
        ? [obj.scale, obj.scale, obj.scale]
        : [1, 1, 1];
    let sx = scaleArr[0] ?? 1;
    let sy = scaleArr[1] ?? 1;
    let sz = scaleArr[2] ?? 1;

    const rotDeg = Array.isArray(obj.rotation) ? obj.rotation : [0, 0, 0];
    const facingYaw =
      obj.facing === 'Up'
        ? Math.PI
        : obj.facing === 'Left'
          ? -Math.PI / 2
          : obj.facing === 'Right'
            ? Math.PI / 2
            : 0;
    const rx = ((rotDeg[0] ?? 0) * Math.PI) / 180;
    const ry = ((rotDeg[1] ?? 0) * Math.PI) / 180;
    let rz = ((rotDeg[2] ?? 0) * Math.PI) / 180 + facingYaw;

    let animTx = 0;
    let animTy = 0;
    let animTz = 0;
    if (mesh.animations?.length > 0 && (obj.animation || obj.animationAutoplay !== false)) {
      const speed = typeof obj.animationSpeed === 'number' ? obj.animationSpeed : 1;
      const timeSec =
        ((typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000) * speed;
      const pose = evaluateGLTFAnimation(
        mesh.animations,
        mesh.nodes,
        obj.animation || 0,
        timeSec,
        obj.animationLoop !== false
      );
      const firstPose =
        pose instanceof Map ? pose.values().next().value : pose ? Object.values(pose)[0] : null;
      if (firstPose) {
        if (firstPose.translation) {
          animTx = firstPose.translation[0] || 0;
          animTy = -(firstPose.translation[2] || 0);
          animTz = firstPose.translation[1] || 0;
        }
        if (firstPose.scale) {
          sx *= firstPose.scale[0] ?? 1;
          sy *= firstPose.scale[2] ?? 1;
          sz *= firstPose.scale[1] ?? 1;
        }
        if (firstPose.rotation) {
          const [, qy, , qw] = firstPose.rotation;
          rz += 2 * Math.atan2(qy || 0, qw ?? 1);
        }
      }
    }

    const cx = Math.cos(rx),
      sxR = Math.sin(rx);
    const cy = Math.cos(ry),
      syR = Math.sin(ry);
    const cz = Math.cos(rz),
      szR = Math.sin(rz);

    for (let i = 0; i < vCount; i++) {
      const px = mesh.positions[i * 3] * sx;
      const py = mesh.positions[i * 3 + 1] * sy;
      const pz = mesh.positions[i * 3 + 2] * sz;

      const y1 = py * cx - pz * sxR;
      const z1 = py * sxR + pz * cx;
      const x2 = px * cy + z1 * syR;
      const z2 = -px * syR + z1 * cy;
      const x3 = x2 * cz - y1 * szR;
      const y3 = x2 * szR + y1 * cz;

      scratch.positions[i * 3] = x3 + x + 0.5 + animTx;
      scratch.positions[i * 3 + 1] = y3 + y + 0.5 + animTy;
      scratch.positions[i * 3 + 2] = z2 + z + animTz;

      const nx = mesh.normals[i * 3];
      const ny = mesh.normals[i * 3 + 1];
      const nz = mesh.normals[i * 3 + 2];
      scratch.normals[i * 3] = nx * cz - ny * szR;
      scratch.normals[i * 3 + 1] = nx * szR + ny * cz;
      scratch.normals[i * 3 + 2] = nz;
      scratch.uvs[i * 2] = 0;
      scratch.uvs[i * 2 + 1] = 0;
    }

    const color = isSelected
      ? [1.0, 0.9, 0.35]
      : mesh.baseColor
        ? [mesh.baseColor[0] ?? 0.55, mesh.baseColor[1] ?? 0.78, mesh.baseColor[2] ?? 1.0]
        : [0.42, 0.66, 1.0];
    gl.uniform1i(info.uUseTexture, 0);
    gl.uniform3f(info.uColor, color[0], color[1], color[2]);
    bindTriangleBuffers(
      gl,
      info,
      scratch.positions.subarray(0, vCount * 3),
      scratch.normals.subarray(0, vCount * 3),
      scratch.uvs.subarray(0, vCount * 2)
    );
    gl.drawArrays(gl.TRIANGLES, 0, vCount);
  }

  // Hit-test existing entities at grid cell (x, y)
  const findEntityAtCell = useCallback(
    (x, y, preferredKind = null) => {
      const atCell = pos =>
        Array.isArray(pos) && Math.floor(pos[0]) === x && Math.floor(pos[1]) === y;

      if (preferredKind === 'portals') {
        const idx = sprites.findIndex(s => isPortalSprite(s) && atCell(s.pos));
        if (idx >= 0) return { kind: 'portals', index: idx };
      }
      if (preferredKind === 'sprites') {
        const idx = sprites.findIndex(s => atCell(s.pos));
        if (idx >= 0) return { kind: 'sprites', index: idx };
      }
      if (preferredKind === 'objects') {
        const idx = objects.findIndex(o => atCell(o.pos));
        if (idx >= 0) return { kind: 'objects', index: idx };
      }
      if (preferredKind === 'lights') {
        const idx = lights.findIndex(l => atCell(l.pos));
        if (idx >= 0) return { kind: 'lights', index: idx };
      }

      // General pick order: portals -> sprites -> objects -> lights
      const portalIdx = sprites.findIndex(s => isPortalSprite(s) && atCell(s.pos));
      if (portalIdx >= 0) return { kind: 'portals', index: portalIdx };

      const spriteIdx = sprites.findIndex(s => atCell(s.pos));
      if (spriteIdx >= 0) return { kind: 'sprites', index: spriteIdx };

      const objIdx = objects.findIndex(o => atCell(o.pos));
      if (objIdx >= 0) return { kind: 'objects', index: objIdx };

      const lightIdx = lights.findIndex(l => atCell(l.pos));
      if (lightIdx >= 0) return { kind: 'lights', index: lightIdx };

      return null;
    },
    [sprites, objects, lights]
  );

  const selectPickedEntity = useCallback(
    (picked, cellX, cellY) => {
      setSelectedCell({ x: cellX, y: cellY });
      if (!picked) {
        setSelectedSprite(null);
        setSelectedObject(null);
        setSelectedLight(null);
        return false;
      }
      if (picked.kind === 'portals' || picked.kind === 'sprites') {
        setSelectedSprite(picked.index);
        setSelectedObject(null);
        setSelectedLight(null);
        setEditorMode(editorModeMachine, picked.kind);
        return true;
      }
      if (picked.kind === 'objects') {
        setSelectedObject(picked.index);
        setSelectedSprite(null);
        setSelectedLight(null);
        setEditorMode(editorModeMachine, 'objects');
        return true;
      }
      if (picked.kind === 'lights') {
        setSelectedLight(picked.index);
        setSelectedSprite(null);
        setSelectedObject(null);
        setEditorMode(editorModeMachine, 'lights');
        return true;
      }
      return false;
    },
    [editorModeMachine]
  );

  // Handle cell hover
  const handleCellHover = useCallback(
    (screenX, screenY, camera, event) => {
      if (!cells.length) return;

      const cellCoords = screenToCell(screenX, screenY, camera, glRef.current?.canvas);
      setHoveredCell(cellCoords);

      // Hard guard: stop paint stroke immediately if primary mouse button is released
      if (
        paintingMachine.matches('painting') &&
        event &&
        typeof event.buttons === 'number' &&
        !(event.buttons & 1)
      ) {
        strokeActiveRef.current = false;
        paintEnd(paintingMachine);
        return;
      }

      if (
        editorModeMachine.matches('tiles') &&
        (currentTool === 'paint' || currentTool === 'erase' || currentTool === 'height') &&
        paintingMachine.matches('painting') &&
        cellCoords
      ) {
        const { x, y } = cellCoords;
        if (!lastPaintedCell || lastPaintedCell.x !== x || lastPaintedCell.y !== y) {
          const isErase = currentTool === 'erase';
          const opts = { replaceTop: strokeActiveRef.current };
          if (currentTool === 'height') {
            if (lastPaintedCell) {
              cellCallbacksRef.current.paintHeightLine(
                lastPaintedCell.x,
                lastPaintedCell.y,
                x,
                y,
                opts
              );
            } else {
              cellCallbacksRef.current.paintHeightCell(x, y, opts);
            }
          } else if (isErase) {
            if (lastPaintedCell) {
              cellCallbacksRef.current.eraseLine(lastPaintedCell.x, lastPaintedCell.y, x, y, opts);
            } else {
              cellCallbacksRef.current.eraseCell(x, y, opts);
            }
          } else if (lastPaintedCell) {
            cellCallbacksRef.current.paintLine(lastPaintedCell.x, lastPaintedCell.y, x, y, opts);
          } else {
            cellCallbacksRef.current.paintCell(x, y, opts);
          }
          strokeActiveRef.current = true;
          paintMove(paintingMachine, { x, y });
        }
      }
    },
    [
      cells,
      heights,
      paintingMachine,
      lastPaintedCell,
      selectedTile,
      currentHeight,
      currentTool,
      editorModeMachine,
    ]
  );

  // Handle cell click for picking or editing
  const handleCellClick = useCallback(
    (screenX, screenY, camera, event) => {
      if (!cells.length) return;

      const cellCoords = screenToCell(screenX, screenY, camera, glRef.current?.canvas);
      if (!cellCoords) return;

      const { x, y } = cellCoords;
      const forceSelect = currentTool === 'select' || event?.altKey || event?.metaKey;

      // Direct preview picking when Select tool is active or Alt/Cmd+Click
      if (forceSelect) {
        const picked = findEntityAtCell(x, y);
        selectPickedEntity(picked, x, y);
        return;
      }

      if (editorModeMachine.matches('portals')) {
        if (event.type === 'click' && event.button === 0) {
          const existing = findEntityAtCell(x, y, 'portals');
          if (existing) {
            selectPickedEntity(existing, x, y);
          } else {
            cellCallbacksRef.current.addPortal(x, y);
          }
        }
        return;
      }

      if (editorModeMachine.matches('sprites')) {
        if (event.type === 'click' && event.button === 0) {
          const existing = findEntityAtCell(x, y, 'sprites');
          if (existing) {
            selectPickedEntity(existing, x, y);
          } else {
            cellCallbacksRef.current.addSprite(x, y);
          }
        }
        return;
      }

      if (editorModeMachine.matches('objects')) {
        if (event.type === 'click' && event.button === 0) {
          const existing = findEntityAtCell(x, y, 'objects');
          if (existing) {
            selectPickedEntity(existing, x, y);
          } else {
            cellCallbacksRef.current.addObject(x, y);
          }
        }
        return;
      }

      if (editorModeMachine.matches('animatedTiles')) {
        if (event.type === 'click' && event.button === 0) {
          cellCallbacksRef.current.addAnimatedTile(x, y);
        }
        return;
      }

      if (editorModeMachine.matches('attributes')) {
        if (event.type === 'click' && event.button === 0) {
          setSelectedCell({ x, y });
        }
        return;
      }

      if (editorModeMachine.matches('lights')) {
        if (event.type === 'click' && event.button === 0) {
          const existing = findEntityAtCell(x, y, 'lights');
          if (existing) {
            selectPickedEntity(existing, x, y);
          } else {
            cellCallbacksRef.current.addLight(x, y);
          }
        }
        return;
      }

      // Tile mode
      if (editorModeMachine.matches('tiles')) {
        const isLeft = event.button === 0;
        const isRight = event.button === 2 || event.type === 'contextmenu';
        if (currentTool === 'pick' || (isRight && currentTool !== 'erase')) {
          cellCallbacksRef.current.pickCell(x, y);
        } else if (currentTool === 'fill' && isLeft) {
          cellCallbacksRef.current.fillCell(x, y);
        } else if (currentTool === 'rect' && isLeft) {
          if (!rectStart) {
            setRectStart({ x, y });
            setSelectedCell({ x, y });
          } else {
            cellCallbacksRef.current.paintRect(rectStart.x, rectStart.y, x, y);
            setRectStart(null);
          }
        } else if (currentTool === 'line' && isLeft) {
          if (!lineStart) {
            setLineStart({ x, y });
            setSelectedCell({ x, y });
          } else {
            cellCallbacksRef.current.paintLine(lineStart.x, lineStart.y, x, y);
            setLineStart(null);
          }
        } else if (currentTool === 'height' && isLeft) {
          cellCallbacksRef.current.paintHeightCell(x, y);
          if (event.type === 'pointerdown') {
            strokeActiveRef.current = true;
            paintStart(paintingMachine, { x, y });
          }
        } else if (currentTool === 'erase') {
          cellCallbacksRef.current.eraseCell(x, y);
          if (event.type === 'pointerdown') {
            strokeActiveRef.current = true;
            paintStart(paintingMachine, { x, y });
          }
        } else if (currentTool === 'paint' && isLeft) {
          cellCallbacksRef.current.paintCell(x, y);
          if (event.type === 'pointerdown') {
            strokeActiveRef.current = true;
            paintStart(paintingMachine, { x, y });
          }
        }
      }
    },
    [
      cells,
      currentTool,
      selectedTile,
      currentHeight,
      editorModeMachine,
      spriteTypeInput,
      objectTypeInput,
      objectAnimInput,
      objectAnimLoop,
      objectAnimSpeed,
      availableModelAssets,
      gltfAnimationsByType,
      spriteIdInput,
      spriteFacing,
      portalTargetMapInput,
      portalTargetPortalInput,
      toolMachine,
      paintingMachine,
      findEntityAtCell,
      selectPickedEntity,
    ]
  );

  function screenToCell(screenX, screenY, camera, canvas) {
    if (!cells || cells.length === 0 || !canvas) return null;

    const rect = canvas.getBoundingClientRect
      ? canvas.getBoundingClientRect()
      : { width: canvas.width, height: canvas.height };
    const cssWidth = rect.width || canvas.width;
    const cssHeight = rect.height || canvas.height;
    if (!cssWidth || !cssHeight) return null;

    const normX = (screenX / cssWidth) * 2 - 1;
    const normY = 1 - (screenY / cssHeight) * 2;
    const aspect = cssWidth / cssHeight;

    if (viewMode === '2D') {
      const halfH = camera.distance * 0.5;
      const hitX = camera.centerX + normX * halfH * aspect;
      // Top-down ortho flips Y (row 0 at top, +Y downward), so screen top (normY=+1) maps to centerY - halfH.
      const hitY = camera.centerY - normY * halfH;
      const cellX = Math.floor(hitX);
      const cellY = Math.floor(hitY);
      if (cellX >= 0 && cellX < cells[0].length && cellY >= 0 && cellY < cells.length) {
        return { x: cellX, y: cellY };
      }
      return null;
    }

    const camX =
      camera.centerX + camera.distance * Math.cos(camera.angleX) * Math.cos(camera.angleY);
    const camY =
      camera.centerY + camera.distance * Math.cos(camera.angleX) * Math.sin(camera.angleY);
    const camZ = camera.centerZ + camera.distance * Math.sin(camera.angleX);

    const viewDirX = camera.centerX - camX;
    const viewDirY = camera.centerY - camY;
    const viewDirZ = camera.centerZ - camZ;
    const viewLen = Math.sqrt(viewDirX ** 2 + viewDirY ** 2 + viewDirZ ** 2) || 1;
    const fX = viewDirX / viewLen;
    const fY = viewDirY / viewLen;
    const fZ = viewDirZ / viewLen;

    let rightX = fY;
    let rightY = -fX;
    let rightZ = 0;
    const rightLen = Math.hypot(rightX, rightY, rightZ) || 1;
    rightX /= rightLen;
    rightY /= rightLen;
    rightZ /= rightLen;

    const upX = rightY * fZ - rightZ * fY;
    const upY = rightZ * fX - rightX * fZ;
    const upZ = rightX * fY - rightY * fX;

    const fov = Math.PI / 4;
    const tanFov = Math.tan(fov / 2);
    const rayDirX = fX + rightX * normX * tanFov * aspect + upX * normY * tanFov;
    const rayDirY = fY + rightY * normX * tanFov * aspect + upY * normY * tanFov;
    const rayDirZ = fZ + rightZ * normX * tanFov * aspect + upZ * normY * tanFov;

    if (Math.abs(rayDirZ) < 0.0001 && Math.abs(rayDirX) < 0.0001 && Math.abs(rayDirY) < 0.0001) {
      return null;
    }

    // Ray-box picking against each cell's true top elevation [cx, cx+1] x [cy, cy+1] x [-2, zTop],
    // picking the closest positive ray distance t (matches core-js Camera.screenToTile).
    const rows = cells.length;
    const cols = cells[0]?.length || 0;
    const invDx = Math.abs(rayDirX) > 1e-6 ? 1 / rayDirX : Infinity;
    const invDy = Math.abs(rayDirY) > 1e-6 ? 1 / rayDirY : Infinity;
    const invDz = Math.abs(rayDirZ) > 1e-6 ? 1 / rayDirZ : Infinity;

    let bestT = Infinity;
    let bestCell = null;
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        const effTop = getEffectiveCellTopZ(cx, cy);
        const zMax = effTop <= -1.99 ? 0 : effTop;
        const zMin = Math.min(-2.0, zMax - 0.05);

        const tx1 = (cx - camX) * invDx;
        const tx2 = (cx + 1 - camX) * invDx;
        let tmin = Math.min(tx1, tx2);
        let tmax = Math.max(tx1, tx2);

        const ty1 = (cy - camY) * invDy;
        const ty2 = (cy + 1 - camY) * invDy;
        tmin = Math.max(tmin, Math.min(ty1, ty2));
        tmax = Math.min(tmax, Math.max(ty1, ty2));

        const tz1 = (zMin - camZ) * invDz;
        const tz2 = (zMax - camZ) * invDz;
        tmin = Math.max(tmin, Math.min(tz1, tz2));
        tmax = Math.min(tmax, Math.max(tz1, tz2));

        if (tmax >= Math.max(0, tmin) && tmin < bestT && tmax > 0) {
          const hitT = tmin > 0 ? tmin : tmax;
          if (hitT < bestT) {
            bestT = hitT;
            bestCell = { x: cx, y: cy };
          }
        }
      }
    }
    if (bestCell) return bestCell;

    if (Math.abs(rayDirZ) > 0.0001) {
      const tFloor = -camZ / rayDirZ;
      if (tFloor >= 0) {
        const fx = Math.floor(camX + tFloor * rayDirX);
        const fy = Math.floor(camY + tFloor * rayDirY);
        if (fx >= 0 && fx < cols && fy >= 0 && fy < rows) {
          return { x: fx, y: fy };
        }
      }
    }

    return null;
  }

  function resolveAutotileVariant(x, y, baseTile, grid) {
    if (!autotileEnabled || !baseTile || !tiles) return baseTile;
    const stem = String(baseTile).replace(/_(N|S|E|W|NE|NW|SE|SW|EDGE)$/i, '');
    const same = (cx, cy) => {
      const val = grid[cy]?.[cx];
      return typeof val === 'string' && val.startsWith(stem);
    };
    const n = same(x, y - 1);
    const s = same(x, y + 1);
    const e = same(x + 1, y);
    const w = same(x - 1, y);
    const candidates = [];
    if (!n && !w) candidates.push(`${stem}_NW`);
    if (!n && !e) candidates.push(`${stem}_NE`);
    if (!s && !w) candidates.push(`${stem}_SW`);
    if (!s && !e) candidates.push(`${stem}_SE`);
    if (!n) candidates.push(`${stem}_N`);
    if (!s) candidates.push(`${stem}_S`);
    if (!e) candidates.push(`${stem}_E`);
    if (!w) candidates.push(`${stem}_W`);
    if (!n || !s || !e || !w) candidates.push(`${stem}_EDGE`);
    candidates.push(baseTile);
    return candidates.find(k => Object.prototype.hasOwnProperty.call(tiles, k)) || baseTile;
  }

  function refreshAutotileNeighbors(grid, cx, cy, stem) {
    if (!autotileEnabled || !tiles || !stem) return grid;
    const dirs = [
      [0, -1],
      [0, 1],
      [1, 0],
      [-1, 0],
    ];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      const nVal = grid[ny]?.[nx];
      if (typeof nVal === 'string' && nVal !== 'EMPTY' && nVal.startsWith(stem)) {
        grid[ny][nx] = resolveAutotileVariant(nx, ny, stem, grid);
      }
    }
    return grid;
  }

  function paintCell(x, y, options = {}) {
    const newCells = cells.map(row => [...row]);
    if (inBounds(newCells, x, y)) {
      const targetTile = resolveAutotileVariant(x, y, selectedTile, newCells);
      newCells[y][x] = targetTile;
      const stem = String(selectedTile || '').replace(/_(N|S|E|W|NE|NW|SE|SW|EDGE)$/i, '');
      refreshAutotileNeighbors(newCells, x, y, stem);
    }
    const newHeights = preserveHeight
      ? heights
      : heights.map((row, rowIdx) =>
          row.map((h, colIdx) => (rowIdx === y && colIdx === x ? currentHeight : h))
        );
    setCells(newCells);
    if (!preserveHeight) setHeights(newHeights);
    pushHistory(newCells, newHeights, attributes, {}, options);
  }

  function applyHeightOpAt(grid, x, y) {
    if (!inBounds(cells, x, y)) return grid[y]?.[x] ?? 0;
    const prev = Number(grid[y]?.[x]) || 0;
    if (heightBrushOp === 'raise') return Math.round((prev + 0.5) * 4) / 4;
    if (heightBrushOp === 'lower') return Math.round((prev - 0.5) * 4) / 4;
    if (heightBrushOp === 'smooth') {
      let sum = prev;
      let count = 1;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        if (inBounds(cells, x + dx, y + dy)) {
          sum += Number(grid[y + dy]?.[x + dx]) || 0;
          count++;
        }
      }
      return Math.round((sum / count) * 4) / 4;
    }
    return currentHeight;
  }

  function paintHeightCell(x, y, options = {}) {
    const nextVal = applyHeightOpAt(heights, x, y);
    const newHeights = heights.map((row, rowIdx) =>
      row.map((h, colIdx) => (rowIdx === y && colIdx === x ? nextVal : h))
    );
    setHeights(newHeights);
    pushHistory(cells, newHeights, attributes, {}, options);
  }

  function paintHeightLine(x0, y0, x1, y1, options = {}) {
    const newHeights = heights.map(row => [...row]);
    lineCells(x0, y0, x1, y1).forEach(([cx, cy]) => {
      if (inBounds(cells, cx, cy)) newHeights[cy][cx] = applyHeightOpAt(heights, cx, cy);
    });
    setHeights(newHeights);
    pushHistory(cells, newHeights, attributes, {}, options);
  }

  function lineCells(x0, y0, x1, y1) {
    const out = [];
    let dx = Math.abs(x1 - x0);
    let dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    let x = x0;
    let y = y0;
    for (;;) {
      out.push([x, y]);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x += sx;
      }
      if (e2 < dx) {
        err += dx;
        y += sy;
      }
    }
    return out;
  }

  function paintLine(x0, y0, x1, y1, options = {}) {
    const newCells = cells.map(row => [...row]);
    const newHeights = preserveHeight ? heights : heights.map(row => [...row]);
    const stem = String(selectedTile || '').replace(/_(N|S|E|W|NE|NW|SE|SW|EDGE)$/i, '');
    const pts = lineCells(x0, y0, x1, y1);
    pts.forEach(([cx, cy]) => {
      if (cy >= 0 && cy < newCells.length && cx >= 0 && cx < newCells[0].length) {
        newCells[cy][cx] = resolveAutotileVariant(cx, cy, selectedTile, newCells);
        if (!preserveHeight) newHeights[cy][cx] = currentHeight;
      }
    });
    if (autotileEnabled) {
      pts.forEach(([cx, cy]) => refreshAutotileNeighbors(newCells, cx, cy, stem));
    }
    setCells(newCells);
    if (!preserveHeight) setHeights(newHeights);
    pushHistory(newCells, newHeights, attributes, {}, options);
  }

  function eraseLine(x0, y0, x1, y1, options = {}) {
    const newCells = cells.map(row => [...row]);
    const newHeights = heights.map(row => [...row]);
    for (const [cx, cy] of lineCells(x0, y0, x1, y1)) {
      if (inBounds(newCells, cx, cy)) {
        newCells[cy][cx] = 'EMPTY';
        newHeights[cy][cx] = 0;
      }
    }
    setCells(newCells);
    setHeights(newHeights);
    pushHistory(newCells, newHeights, attributes, {}, options);
  }

  function eraseCell(x, y, options = {}) {
    const prevTile = cells[y]?.[x];
    const newCells = cells.map((row, rowIdx) =>
      row.map((cell, colIdx) => (rowIdx === y && colIdx === x ? 'EMPTY' : cell))
    );
    if (autotileEnabled && typeof prevTile === 'string' && prevTile !== 'EMPTY') {
      const stem = prevTile.replace(/_(N|S|E|W|NE|NW|SE|SW|EDGE)$/i, '');
      refreshAutotileNeighbors(newCells, x, y, stem);
    }
    const newHeights = heights.map((row, rowIdx) =>
      row.map((h, colIdx) => (rowIdx === y && colIdx === x ? 0 : h))
    );
    setCells(newCells);
    setHeights(newHeights);
    pushHistory(newCells, newHeights, attributes, {}, options);
  }

  function fillCell(startX, startY) {
    if (!inBounds(cells, startX, startY)) return;
    const targetTile = cells[startY][startX];
    const targetHeight = heights[startY]?.[startX] ?? 0;
    if (targetTile === selectedTile && (preserveHeight || targetHeight === currentHeight)) return;
    const newCells = cells.map(row => [...row]);
    const newHeights = preserveHeight ? heights : heights.map(row => [...row]);
    const visited = new Set();
    const filled = [];
    const queue = [[startX, startY]];
    while (queue.length > 0) {
      const [cx, cy] = queue.shift();
      const key = `${cx},${cy}`;
      if (visited.has(key) || !inBounds(newCells, cx, cy)) continue;
      if (newCells[cy][cx] !== targetTile) continue;
      visited.add(key);
      newCells[cy][cx] = selectedTile;
      if (!preserveHeight) newHeights[cy][cx] = currentHeight;
      filled.push([cx, cy]);
      queue.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
    }
    if (autotileEnabled) {
      const stem = String(selectedTile || '').replace(/_(N|S|E|W|NE|NW|SE|SW|EDGE)$/i, '');
      for (const [fx, fy] of filled) {
        newCells[fy][fx] = resolveAutotileVariant(fx, fy, selectedTile, newCells);
        refreshAutotileNeighbors(newCells, fx, fy, stem);
      }
    }
    setCells(newCells);
    if (!preserveHeight) setHeights(newHeights);
    pushHistory(newCells, newHeights, attributes);
  }

  function paintRect(x0, y0, x1, y1) {
    const minX = Math.max(0, Math.min(x0, x1));
    const maxX = Math.min((cells[0]?.length || 1) - 1, Math.max(x0, x1));
    const minY = Math.max(0, Math.min(y0, y1));
    const maxY = Math.min(cells.length - 1, Math.max(y0, y1));
    const newCells = cells.map((row, ry) =>
      ry >= minY && ry <= maxY
        ? row.map((c, cx) => (cx >= minX && cx <= maxX ? selectedTile : c))
        : [...row]
    );
    if (autotileEnabled) {
      const stem = String(selectedTile || '').replace(/_(N|S|E|W|NE|NW|SE|SW|EDGE)$/i, '');
      for (let ry = minY; ry <= maxY; ry++) {
        for (let cx = minX; cx <= maxX; cx++) {
          newCells[ry][cx] = resolveAutotileVariant(cx, ry, selectedTile, newCells);
          refreshAutotileNeighbors(newCells, cx, ry, stem);
        }
      }
    }
    const newHeights = preserveHeight
      ? heights
      : heights.map((row, ry) =>
          ry >= minY && ry <= maxY
            ? row.map((h, cx) => (cx >= minX && cx <= maxX ? currentHeight : h))
            : [...row]
        );
    setCells(newCells);
    if (!preserveHeight) setHeights(newHeights);
    pushHistory(newCells, newHeights, attributes);
  }

  function pickCell(x, y) {
    const pickedTile = cells[y]?.[x];
    if (pickedTile && pickedTile !== 'EMPTY') {
      setSelectedTile(pickedTile);
      setCurrentHeight(heights[y]?.[x] || 0);
      setSelectedCell({ x, y });
    }
  }

  function resizeMap(width, height) {
    const newCells = [];
    const newHeights = [];
    const newAttributes = [];

    for (let y = 0; y < height; y++) {
      const row = [];
      const heightRow = [];
      const attrRow = [];
      for (let x = 0; x < width; x++) {
        if (y < cells.length && x < (cells[0]?.length || 0)) {
          row.push(cells[y][x]);
          heightRow.push(heights[y]?.[x] || 0);
          attrRow.push(attributes[y]?.[x] || {});
        } else {
          row.push('EMPTY');
          heightRow.push(0);
          attrRow.push({});
        }
      }
      newCells.push(row);
      newHeights.push(heightRow);
      newAttributes.push(attrRow);
    }

    setCells(newCells);
    setHeights(newHeights);
    setAttributes(newAttributes);
    pushHistory(newCells, newHeights, newAttributes);

    if (map) {
      setMap({ ...map, bounds: [0, 0, width, height] });
    }
  }

  function clearMap() {
    const newCells = cells.map(row => row.map(() => 'EMPTY'));
    const newHeights = heights.map(row => row.map(() => 0));
    const newAttributes = attributes.map(row => row.map(() => ({})));
    setCells(newCells);
    setHeights(newHeights);
    setAttributes(newAttributes);
    setCurrentHeight(0);
    pushHistory(newCells, newHeights, newAttributes);
  }

  function pushHistory(newCells, newHeights, newAttributes, extras = {}, options = {}) {
    const snapshot = {
      cells: JSON.parse(JSON.stringify(newCells)),
      heights: JSON.parse(JSON.stringify(newHeights)),
      attributes: JSON.parse(JSON.stringify(newAttributes)),
      sprites: JSON.parse(JSON.stringify(extras.sprites ?? sprites)),
      objects: JSON.parse(JSON.stringify(extras.objects ?? objects)),
      animatedTiles: JSON.parse(JSON.stringify(extras.animatedTiles ?? animatedTiles)),
      triggers: JSON.parse(JSON.stringify(extras.triggers ?? triggers)),
      lights: JSON.parse(JSON.stringify(extras.lights ?? lights)),
    };
    lastUndoLabelRef.current = options.label || 'Map edit';
    const prevHistory = historyRef.current;
    const prevIndex = historyIndexRef.current;
    let newHistory;
    if (options.replaceTop && prevIndex > 0) {
      newHistory = [...prevHistory.slice(0, prevIndex), snapshot];
    } else {
      newHistory = prevHistory.slice(0, prevIndex + 1);
      newHistory.push(snapshot);
    }
    const nextIndex = newHistory.length - 1;
    historyRef.current = newHistory;
    historyIndexRef.current = nextIndex;
    setHistory(newHistory);
    setHistoryIndex(nextIndex);
    setDirty(true);
  }

  function restoreSnapshot(state) {
    setCells(state.cells);
    setHeights(state.heights);
    setAttributes(state.attributes);
    if (state.sprites) setSprites(state.sprites);
    if (state.objects) setObjects(state.objects);
    if (state.animatedTiles) setAnimatedTiles(state.animatedTiles);
    if (state.triggers) setTriggers(state.triggers);
    if (state.lights) setLights(state.lights);
  }

  function undo() {
    const idx = historyIndexRef.current;
    if (idx > 0) {
      const nextIdx = idx - 1;
      restoreSnapshot(historyRef.current[nextIdx]);
      historyIndexRef.current = nextIdx;
      setHistoryIndex(nextIdx);
    }
  }

  function redo() {
    const idx = historyIndexRef.current;
    if (idx < historyRef.current.length - 1) {
      const nextIdx = idx + 1;
      restoreSnapshot(historyRef.current[nextIdx]);
      historyIndexRef.current = nextIdx;
      setHistoryIndex(nextIdx);
    }
  }

  undoRef.current = undo;
  redoRef.current = redo;

  copyRef.current = () => {
    const target = selectedCell || hoveredCell;
    if (!target || !inBounds(cells, target.x, target.y)) return;
    setCopiedCell({
      tile: cells[target.y][target.x],
      height: heights[target.y]?.[target.x] ?? 0,
      attr: attributes[target.y]?.[target.x] ? { ...attributes[target.y][target.x] } : {},
    });
    toast.info(`Copied cell (${target.x}, ${target.y})`);
  };

  pasteRef.current = () => {
    if (!copiedCell) return;
    const target = hoveredCell || selectedCell;
    if (!target || !inBounds(cells, target.x, target.y)) return;
    const newCells = cells.map((row, ry) =>
      ry === target.y ? row.map((c, cx) => (cx === target.x ? copiedCell.tile : c)) : row
    );
    const newHeights = heights.map((row, ry) =>
      ry === target.y ? row.map((h, cx) => (cx === target.x ? copiedCell.height : h)) : row
    );
    const newAttrs = attributes.map((row, ry) =>
      ry === target.y ? row.map((a, cx) => (cx === target.x ? { ...copiedCell.attr } : a)) : row
    );
    setCells(newCells);
    setHeights(newHeights);
    setAttributes(newAttrs);
    pushHistory(newCells, newHeights, newAttrs);
    toast.info(`Pasted cell at (${target.x}, ${target.y})`);
  };

  async function handleSave() {
    const mapData = buildMapSaveDocument(map, {
      cells,
      heights,
      attributes,
      sprites,
      objects,
      lights,
      animatedTiles,
      triggers,
    });

    if (onSave) {
      try {
        await onSave(mapData);
        setDirty(false);
      } catch (err) {
        toast.error(err?.message ? `Save failed: ${err.message}` : 'Save failed', {
          title: 'Map save failed',
        });
      }
    }
  }

  useEffect(() => {
    const onShellSave = event => {
      if (event?.detail?.tabId && event.detail.tabId !== mapPathRef.current) return;
      handleSave();
    };
    document.addEventListener('px:shell-save', onShellSave);
    return () => document.removeEventListener('px:shell-save', onShellSave);
  });

  function addSprite(x, y) {
    const id = spriteIdInput.trim() || `sprite_${sprites.length + 1}`;
    const type = spriteTypeInput || availableSprites[0] || 'characters/male';
    const newSprite = {
      id,
      type,
      pos: [x, y, currentHeight],
      facing: spriteFacing,
    };
    const newSprites = [...sprites, newSprite];
    setSprites(newSprites);
    setSelectedSprite(newSprites.length - 1);
    setSelectedCell({ x, y });
    pushHistory(cells, heights, attributes, { sprites: newSprites });
    toast.success(`Sprite "${id}" placed at [${x}, ${y}, ${currentHeight}]`);
  }

  function addPortal(x, y) {
    const portalCount = sprites.filter(isPortalSprite).length;
    const id = spriteIdInput.trim() || `portal_${portalCount + 1}`;
    const targetMap = portalTargetMapInput || manifest?.maps?.[0] || '';
    const newPortal = {
      id,
      type: 'furniture/portal',
      pos: [x, y, currentHeight],
      facing: 'Down',
      zones: targetMap ? [targetMap] : [],
      ...(portalTargetPortalInput ? { targetPortal: portalTargetPortalInput } : {}),
    };
    const newSprites = [...sprites, newPortal];
    setSprites(newSprites);
    setSelectedSprite(newSprites.length - 1);
    setSelectedCell({ x, y });
    pushHistory(cells, heights, attributes, { sprites: newSprites });
    toast.success(`Portal "${id}" placed at [${x}, ${y}, ${currentHeight}]`);
  }

  function removeSprite(index) {
    const newSprites = sprites.filter((_, i) => i !== index);
    setSprites(newSprites);
    setSelectedSprite(null);
    pushHistory(cells, heights, attributes, { sprites: newSprites });
  }

  function updateSprite(index, updates) {
    const newSprites = [...sprites];
    newSprites[index] = { ...newSprites[index], ...updates };
    setSprites(newSprites);
    pushHistory(cells, heights, attributes, { sprites: newSprites });
  }

  function addObject(x, y) {
    const id = spriteIdInput.trim() || `object_${objects.length + 1}`;
    const type =
      objectTypeInput || availableModelAssets[0]?.type || availableObjects[0] || 'furniture/chest';
    const matchedModel = availableModelAssets.find(m => m.type === type);
    const isGltf = matchedModel?.format === 'gltf' || matchedModel?.format === 'glb';
    const clips = isGltf ? gltfAnimationsByType[type] || [] : [];
    const chosenAnim = isGltf ? objectAnimInput || clips[0]?.name || '' : '';
    const newObject = {
      id,
      type,
      pos: [x, y, currentHeight],
      facing: spriteFacing,
      ...(matchedModel?.mtl ? { mtl: matchedModel.mtl } : {}),
      ...(chosenAnim
        ? {
            animation: chosenAnim,
            animationAutoplay: true,
            animationLoop: objectAnimLoop,
            animationSpeed: objectAnimSpeed,
          }
        : {}),
    };
    const newObjects = [...objects, newObject];
    setObjects(newObjects);
    setSelectedObject(newObjects.length - 1);
    setSelectedCell({ x, y });
    pushHistory(cells, heights, attributes, { objects: newObjects });
    toast.success(`Object "${id}" placed at [${x}, ${y}, ${currentHeight}]`);
  }

  function removeObject(index) {
    const newObjects = objects.filter((_, i) => i !== index);
    setObjects(newObjects);
    setSelectedObject(null);
    pushHistory(cells, heights, attributes, { objects: newObjects });
  }

  function updateObject(index, updates) {
    const newObjects = [...objects];
    newObjects[index] = { ...newObjects[index], ...updates };
    setObjects(newObjects);
    pushHistory(cells, heights, attributes, { objects: newObjects });
  }

  function addAnimatedTile(x, y) {
    const type = spriteTypeInput || availableSprites[0] || 'effects/fire';
    const newAnimatedTile = {
      type,
      pos: [x, y, currentHeight],
    };
    const newTiles = [...animatedTiles, newAnimatedTile];
    setAnimatedTiles(newTiles);
    pushHistory(cells, heights, attributes, { animatedTiles: newTiles });
    toast.success(`Animated tile added at [${x}, ${y}, ${currentHeight}]`);
  }

  function removeAnimatedTile(index) {
    const newTiles = animatedTiles.filter((_, i) => i !== index);
    setAnimatedTiles(newTiles);
    pushHistory(cells, heights, attributes, { animatedTiles: newTiles });
  }

  function addLight(x, y) {
    const newLight = normalizeLight(
      {
        id: `light-${lights.length + 1}`,
        pos: [x, y, currentHeight],
        color: [255, 255, 255],
        density: 1,
        enabled: true,
      },
      lights.length
    );
    const newLights = [...lights, newLight];
    setLights(newLights);
    setSelectedLight(newLights.length - 1);
    setSelectedCell({ x, y });
    pushHistory(cells, heights, attributes, { lights: newLights });
    toast.success(`Light "${newLight.id}" added at [${x}, ${y}, ${currentHeight}]`);
  }

  cellCallbacksRef.current = {
    paintCell,
    paintLine,
    eraseCell,
    eraseLine,
    paintHeightCell,
    paintHeightLine,
    fillCell,
    paintRect,
    pickCell,
    addSprite,
    addPortal,
    addObject,
    addAnimatedTile,
    addLight,
  };

  function removeLight(index) {
    const newLights = lights.filter((_, i) => i !== index);
    setLights(newLights);
    setSelectedLight(null);
    pushHistory(cells, heights, attributes, { lights: newLights });
  }

  function updateLight(index, updates) {
    const newLights = [...lights];
    newLights[index] = { ...newLights[index], ...updates };
    setLights(newLights);
    pushHistory(cells, heights, attributes, { lights: newLights });
  }

  const tileOptions = useMemo(
    () =>
      tiles
        ? Object.keys(tiles)
            .sort()
            .map(key => ({ label: key, value: key }))
        : [],
    [tiles]
  );

  const portalEntries = useMemo(
    () =>
      sprites
        .map((sprite, index) => ({ sprite, index }))
        .filter(({ sprite }) => isPortalSprite(sprite)),
    [sprites]
  );

  if (!cells.length) {
    const defaultTile = (tiles && Object.keys(tiles)[0]) || 'FLOOR';
    const createDefaultGrid = () => {
      const w = Math.max(1, newMapWidth || 10);
      const h = Math.max(1, newMapHeight || 10);
      const nextCells = Array.from({ length: h }, () => Array(w).fill(defaultTile));
      const nextHeights = Array.from({ length: h }, () => Array(w).fill(0));
      const nextAttrs = Array.from({ length: h }, () => Array.from({ length: w }, () => ({})));
      setCells(nextCells);
      setHeights(nextHeights);
      setAttributes(nextAttrs);
      setMap(prev => ({ ...(prev || {}), bounds: [0, 0, w, h] }));
      pushHistory(nextCells, nextHeights, nextAttrs);
    };
    return (
      <div className="map-editor__empty" ref={rootRef}>
        <div className="map-editor__empty-card">
          <h3>No map data</h3>
          This document has no tile grid. Open <code>maps/&lt;id&gt;/map.json</code> alongside its{' '}
          <code>cells.json</code> sidecar, or create a blank grid now.
          <div style={{ marginTop: 12 }}>
            <Button size="sm" appearance="primary" onClick={createDefaultGrid}>
              Create {newMapWidth || 10}×{newMapHeight || 10} grid
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!tiles || Object.keys(tiles).length === 0) {
    const tilesetPath = map?.tileset ? `tilesets/${map.tileset}/tileset.json` : null;
    return (
      <div className="map-editor__empty" ref={rootRef}>
        <div className="map-editor__empty-card">
          <h3>Tileset not loaded</h3>
          The map references tileset <code>{map?.tileset || 'unknown'}</code>, but its tiles or
          geometry could not be found. Check that{' '}
          {<code>tilesets/{map?.tileset || '<name>'}/tileset.json</code>} exists and references a
          valid <code>src</code> atlas.
          <p className="map-editor__hint">
            Grid is {cells[0]?.length || 0}×{cells.length} cells.
          </p>
          {onOpenAsset && tilesetPath && (
            <div style={{ marginTop: 12 }}>
              <Button size="sm" appearance="primary" onClick={() => onOpenAsset(tilesetPath)}>
                Open {tilesetPath}
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Helper to open a referenced script or sprite asset
  const openScriptPath = raw => {
    if (!raw || !onOpenAsset) return;
    const clean = raw.trim();
    if (!clean) return;
    const candidate =
      clean.endsWith('.pxs') || clean.endsWith('.pxc')
        ? clean
        : clean.startsWith('scripts/') || clean.startsWith('triggers/')
          ? `${clean}.pxs`
          : `scripts/${clean}.pxs`;
    onOpenAsset(candidate);
  };

  // Render script selector using unified AssetPicker (supports pick, open, and inline create)
  const renderScriptConnector = (label, value, onChange, placeholder = 'scripts/event.pxs') => (
    <AssetPicker
      label={label}
      value={value}
      onChange={onChange}
      options={availableScripts}
      placeholder={placeholder}
      onOpenAsset={onOpenAsset ? () => openScriptPath(value) : null}
      onCreateAsset={onCreateAsset}
      resolveOpenPath={raw => {
        const clean = String(raw || '').trim();
        if (!clean) return '';
        return clean.endsWith('.pxs') || clean.endsWith('.pxc')
          ? clean
          : clean.startsWith('scripts/') || clean.startsWith('triggers/')
            ? `${clean}.pxs`
            : `scripts/${clean}.pxs`;
      }}
      createDefaultPath={`scripts/${label.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pxs`}
    />
  );

  // Contextual Inspector for Sprite / Object / Portal / Light
  const renderEntityInspector = (item, idx, updateFn, removeFn, kind) => {
    const pos = Array.isArray(item.pos) ? item.pos : [0, 0, 0];
    const setPosAxis = (axis, value) => {
      const nextPos = [...pos];
      nextPos[axis] = value;
      updateFn(idx, { pos: nextPos });
    };
    const isPortal = kind === 'portals' || isPortalSprite(item);
    const behaviors = item.behaviors || {};
    const scripts = item.scripts || {};
    const targetMap = item.zones?.[0] || '';
    const targetPortals = targetMap ? portalsByMap[targetMap] || [] : [];
    const availableMaps = manifest?.maps || Object.keys(portalsByMap);

    const duplicateEntity = () => {
      const copy = JSON.parse(JSON.stringify(item));
      copy.id = `${item.id || kind}_copy`;
      copy.pos = [
        Math.min((cells[0]?.length || 1) - 1, (pos[0] ?? 0) + 1),
        pos[1] ?? 0,
        pos[2] ?? 0,
      ];
      if (kind === 'light') {
        const nextLights = [...lights, copy];
        setLights(nextLights);
        setSelectedLight(nextLights.length - 1);
        pushHistory(cells, heights, attributes, { lights: nextLights });
      } else if (kind === 'objects') {
        const nextObjects = [...objects, copy];
        setObjects(nextObjects);
        setSelectedObject(nextObjects.length - 1);
        pushHistory(cells, heights, attributes, { objects: nextObjects });
      } else {
        const nextSprites = [...sprites, copy];
        setSprites(nextSprites);
        setSelectedSprite(nextSprites.length - 1);
        pushHistory(cells, heights, attributes, { sprites: nextSprites });
      }
      toast.success(`Duplicated "${copy.id}"`);
    };

    const nudgePos = (dx, dy) => {
      const nx = Math.max(0, Math.min((cells[0]?.length || 1) - 1, (pos[0] ?? 0) + dx));
      const ny = Math.max(0, Math.min(cells.length - 1, (pos[1] ?? 0) + dy));
      updateFn(idx, { pos: [nx, ny, pos[2] ?? 0] });
    };

    return (
      <div className="map-editor__panel">
        <div className="map-editor__panel-header">
          <span>
            {isPortal
              ? 'Portal'
              : kind === 'light'
                ? 'Light'
                : kind === 'objects'
                  ? 'Object'
                  : 'Sprite'}
            : {item.id}
          </span>
          <div style={{ display: 'flex', gap: 4 }}>
            <Button size="sm" appearance="ghost" onClick={duplicateEntity} title="Duplicate entity">
              Duplicate
            </Button>
            <Button size="sm" appearance="primary" color="red" onClick={() => removeFn(idx)}>
              Remove
            </Button>
          </div>
        </div>
        <div className="map-editor__panel-body">
          <div className="map-editor__field">
            <label className="map-editor__label">ID</label>
            <Input
              value={item.id || ''}
              onChange={v =>
                updateFn(idx, { id: typeof v === 'string' ? v : (v?.target?.value ?? '') })
              }
            />
          </div>

          {kind !== 'light' &&
            (() => {
              const matchedModel =
                kind === 'objects' ? availableModelAssets.find(m => m.type === item.type) : null;
              const openPath = matchedModel?.path || `sprites/${item.type}.json`;
              const isGltfModel =
                kind === 'objects' &&
                (matchedModel?.format === 'gltf' ||
                  matchedModel?.format === 'glb' ||
                  Boolean(item.animation));
              const modelClips = isGltfModel ? gltfAnimationsByType[item.type] || [] : [];
              const scaleArr = Array.isArray(item.scale)
                ? item.scale
                : typeof item.scale === 'number'
                  ? [item.scale, item.scale, item.scale]
                  : [1, 1, 1];
              const rotArr = Array.isArray(item.rotation) ? item.rotation : [0, 0, 0];

              return (
                <>
                  <div className="map-editor__field">
                    <label className="map-editor__label">
                      {kind === 'objects' ? 'Model / Object Asset' : 'Sprite / Asset Type'}
                    </label>
                    <div className="map-editor__script-row">
                      {kind === 'objects' && availableModelAssets.length > 0 ? (
                        <select
                          className="ps-input"
                          aria-label="Object model asset"
                          value={item.type || ''}
                          onChange={e => {
                            const nextType = e.target.value;
                            const nextModel = availableModelAssets.find(m => m.type === nextType);
                            const nextClips = gltfAnimationsByType[nextType] || [];
                            const patch = {
                              type: nextType,
                              mtl: nextModel?.mtl || undefined,
                            };
                            if (nextModel?.format === 'gltf' || nextModel?.format === 'glb') {
                              patch.animation = nextClips[0]?.name || '';
                              if (patch.animation) {
                                patch.animationAutoplay = item.animationAutoplay !== false;
                                patch.animationLoop = item.animationLoop !== false;
                                patch.animationSpeed = item.animationSpeed ?? 1;
                              }
                            } else {
                              patch.animation = undefined;
                            }
                            updateFn(idx, patch);
                          }}
                        >
                          {item.type && !availableModelAssets.some(m => m.type === item.type) && (
                            <option value={item.type}>{item.type}</option>
                          )}
                          {availableModelAssets.map(m => (
                            <option key={m.type} value={m.type}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Input
                          value={item.type || ''}
                          onChange={v =>
                            updateFn(idx, {
                              type: typeof v === 'string' ? v : (v?.target?.value ?? ''),
                            })
                          }
                        />
                      )}
                      {onOpenAsset && item.type && (
                        <Button
                          size="sm"
                          appearance="ghost"
                          title={`Open ${openPath}`}
                          onClick={() => onOpenAsset(openPath)}
                        >
                          <ExternalLink size={12} />
                        </Button>
                      )}
                    </div>
                    {kind === 'objects' && (matchedModel?.format === 'obj' || item.mtl) && (
                      <div className="map-editor__hint" style={{ marginTop: 4 }}>
                        Material (.mtl): <code>{item.mtl || matchedModel?.mtl || 'none'}</code>
                      </div>
                    )}
                  </div>

                  {kind === 'objects' && (
                    <>
                      <div className="map-editor__field">
                        <label className="map-editor__label">Scale X / Y / Z</label>
                        <div className="map-editor__row">
                          {['X', 'Y', 'Z'].map((axis, i) => (
                            <InputNumber
                              key={axis}
                              step={0.1}
                              min={0.05}
                              value={scaleArr[i] ?? 1}
                              onChange={v => {
                                const next = [...scaleArr];
                                next[i] = v;
                                updateFn(idx, { scale: next });
                              }}
                              aria-label={`${axis} scale`}
                            />
                          ))}
                        </div>
                      </div>

                      <div className="map-editor__field">
                        <label className="map-editor__label">Rotation X / Y / Z (°)</label>
                        <div className="map-editor__row">
                          {['X', 'Y', 'Z'].map((axis, i) => (
                            <InputNumber
                              key={axis}
                              step={15}
                              value={rotArr[i] ?? 0}
                              onChange={v => {
                                const next = [...rotArr];
                                next[i] = v;
                                updateFn(idx, { rotation: next });
                              }}
                              aria-label={`${axis} rotation`}
                            />
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {isGltfModel && (
                    <div className="map-editor__divider">
                      <div className="map-editor__section-title">
                        <span>GLTF Animation ({modelClips.length})</span>
                      </div>
                      <div className="map-editor__field" style={{ marginTop: 6 }}>
                        <label className="map-editor__label" htmlFor="inspector-gltf-anim">
                          Clip
                        </label>
                        <select
                          id="inspector-gltf-anim"
                          className="ps-input"
                          value={item.animation || ''}
                          onChange={e =>
                            updateFn(idx, {
                              animation: e.target.value || undefined,
                              ...(e.target.value
                                ? {
                                    animationAutoplay: item.animationAutoplay !== false,
                                    animationLoop: item.animationLoop !== false,
                                    animationSpeed: item.animationSpeed ?? 1,
                                  }
                                : {}),
                            })
                          }
                        >
                          <option value="">— None (static) —</option>
                          {item.animation && !modelClips.some(c => c.name === item.animation) && (
                            <option value={item.animation}>{item.animation}</option>
                          )}
                          {modelClips.map(c => (
                            <option key={c.index} value={c.name}>
                              {c.name}
                              {c.duration > 0 ? ` (${c.duration.toFixed(2)}s)` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div
                        className="map-editor__row"
                        style={{ flexWrap: 'wrap', gap: 10, marginTop: 6 }}
                      >
                        <label className="map-editor__toggle">
                          <input
                            type="checkbox"
                            checked={item.animationAutoplay !== false}
                            onChange={e => updateFn(idx, { animationAutoplay: e.target.checked })}
                          />
                          Autoplay
                        </label>
                        <label className="map-editor__toggle">
                          <input
                            type="checkbox"
                            checked={item.animationLoop !== false}
                            onChange={e => updateFn(idx, { animationLoop: e.target.checked })}
                          />
                          Loop
                        </label>
                      </div>
                      <div className="map-editor__field" style={{ marginTop: 6 }}>
                        <label className="map-editor__label">Playback Speed</label>
                        <InputNumber
                          min={0}
                          step={0.1}
                          value={item.animationSpeed ?? 1}
                          onChange={v => updateFn(idx, { animationSpeed: v })}
                          aria-label="GLTF animation speed"
                        />
                      </div>
                    </div>
                  )}
                </>
              );
            })()}

          {kind !== 'light' && (
            <div className="map-editor__field">
              <label className="map-editor__label">Facing</label>
              <SelectPicker
                data={FACINGS}
                value={item.facing || 'Down'}
                onChange={v => updateFn(idx, { facing: v })}
                cleanable={false}
                block
              />
            </div>
          )}

          <div className="map-editor__field">
            <label className="map-editor__label">Position X / Y / Z</label>
            <div className="map-editor__row">
              {['X', 'Y', 'Z'].map((axis, i) => (
                <InputNumber
                  key={axis}
                  value={pos[i] ?? 0}
                  onChange={v => setPosAxis(i, v)}
                  aria-label={`${axis} position`}
                />
              ))}
            </div>
            <div className="map-editor__row" style={{ marginTop: 6, flexWrap: 'wrap', gap: 4 }}>
              <Button
                size="xs"
                appearance="ghost"
                onClick={() => nudgePos(-1, 0)}
                title="Nudge West"
              >
                ←
              </Button>
              <Button
                size="xs"
                appearance="ghost"
                onClick={() => nudgePos(1, 0)}
                title="Nudge East"
              >
                →
              </Button>
              <Button
                size="xs"
                appearance="ghost"
                onClick={() => nudgePos(0, -1)}
                title="Nudge North"
              >
                ↑
              </Button>
              <Button
                size="xs"
                appearance="ghost"
                onClick={() => nudgePos(0, 1)}
                title="Nudge South"
              >
                ↓
              </Button>
              {selectedCell && (selectedCell.x !== pos[0] || selectedCell.y !== pos[1]) && (
                <Button
                  size="xs"
                  appearance="subtle"
                  onClick={() =>
                    updateFn(idx, {
                      pos: [
                        selectedCell.x,
                        selectedCell.y,
                        heights[selectedCell.y]?.[selectedCell.x] ?? pos[2] ?? 0,
                      ],
                    })
                  }
                  title={`Move to selected cell (${selectedCell.x}, ${selectedCell.y})`}
                >
                  Move to ({selectedCell.x}, {selectedCell.y})
                </Button>
              )}
            </div>
          </div>

          {isPortal && (
            <div className="map-editor__divider">
              <div className="map-editor__section-title">
                <span>Portal Destination &amp; Transition</span>
              </div>
              <div className="map-editor__field" style={{ marginTop: 8 }}>
                <label className="map-editor__label">Target Map</label>
                <div className="map-editor__script-row">
                  <select
                    className="ps-input"
                    value={targetMap}
                    onChange={e =>
                      updateFn(idx, {
                        zones: e.target.value ? [e.target.value] : [],
                        targetPortal: null,
                      })
                    }
                  >
                    <option value="">— Unlinked —</option>
                    {availableMaps.map(m => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  {onOpenAsset && targetMap && (
                    <Button
                      size="sm"
                      appearance="ghost"
                      title={`Open maps/${targetMap}/map.json`}
                      onClick={() => onOpenAsset(`maps/${targetMap}/map.json`)}
                    >
                      <ExternalLink size={12} />
                    </Button>
                  )}
                </div>
              </div>
              {targetMap && (
                <div className="map-editor__field" style={{ marginTop: 8 }}>
                  <label className="map-editor__label">Target Portal</label>
                  <select
                    className="ps-input"
                    value={item.targetPortal || ''}
                    onChange={e => updateFn(idx, { targetPortal: e.target.value || null })}
                  >
                    <option value="">— Default spawn —</option>
                    {targetPortals.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.id} ({p.x}, {p.y})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="map-editor__field" style={{ marginTop: 8 }}>
                <label className="map-editor__label">Transition Effect &amp; Duration (ms)</label>
                <div className="map-editor__row">
                  <select
                    className="ps-input"
                    aria-label="Transition effect"
                    value={item.transition?.effect || 'fade'}
                    onChange={e =>
                      updateFn(idx, {
                        transition: {
                          ...(item.transition || {}),
                          effect: e.target.value,
                          duration: item.transition?.duration ?? 450,
                        },
                      })
                    }
                  >
                    <option value="fade">Fade</option>
                    <option value="cross">Crossfade</option>
                    <option value="swirl">Swirl</option>
                    <option value="wipe">Wipe</option>
                    <option value="none">Instant (None)</option>
                  </select>
                  <InputNumber
                    min={0}
                    max={5000}
                    step={50}
                    value={item.transition?.duration ?? 450}
                    onChange={v =>
                      updateFn(idx, {
                        transition: {
                          ...(item.transition || {}),
                          effect: item.transition?.effect || 'fade',
                          duration: Math.max(0, Number(v) || 0),
                        },
                      })
                    }
                    aria-label="Transition duration ms"
                  />
                </div>
              </div>
              <div className="map-editor__field" style={{ marginTop: 8 }}>
                <label className="map-editor__label">Arrival Facing</label>
                <SelectPicker
                  data={FACINGS}
                  value={item.targetFacing || 'Down'}
                  onChange={v => updateFn(idx, { targetFacing: v })}
                  cleanable={false}
                  block
                />
              </div>
            </div>
          )}

          {kind === 'light' && (
            <>
              <label className="map-editor__toggle">
                <input
                  type="checkbox"
                  checked={item.enabled !== false}
                  onChange={e => updateFn(idx, { enabled: e.target.checked })}
                />
                Enabled in preview
              </label>
              <div className="map-editor__field">
                <label className="map-editor__label">Color</label>
                <input
                  type="color"
                  value={rgbToHex(item.color)}
                  onChange={e => updateFn(idx, { color: hexToRgb(e.target.value) })}
                  aria-label="Light color"
                />
              </div>
              <div className="map-editor__field">
                <label className="map-editor__label">Intensity</label>
                <InputNumber
                  min={0}
                  step={0.1}
                  value={item.density ?? 1}
                  onChange={v => updateFn(idx, { density: v })}
                />
              </div>
            </>
          )}

          {kind !== 'light' && (
            <>
              <div className="map-editor__divider">
                <div className="map-editor__section-title">
                  <span>Quick Links (Interact · VFX · Cutscene)</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
                  {renderScriptConnector(
                    'Interact Trigger (selectTrigger)',
                    item.selectTrigger || '',
                    val => updateFn(idx, { selectTrigger: val.trim() || undefined }),
                    'sprite/npc_talk'
                  )}
                  {renderScriptConnector(
                    'Step / Particle Script (onStep)',
                    item.onStep || '',
                    val => updateFn(idx, { onStep: val.trim() || undefined }),
                    'sprite/fountain_particles'
                  )}
                  {renderScriptConnector(
                    'Cutscene (.pxc)',
                    item.cutscene || '',
                    val => updateFn(idx, { cutscene: val.trim() || undefined }),
                    'cutscenes/intro.pxc'
                  )}
                </div>
              </div>

              <details className="map-editor__divider" open={Object.keys(behaviors).length > 0}>
                <summary className="map-editor__section-title" style={{ cursor: 'pointer' }}>
                  <span>Behaviors ({Object.keys(behaviors).length})</span>
                </summary>
                <div className="map-editor__chips" style={{ marginTop: 6 }}>
                  {BUILT_IN_BEHAVIORS.map(b => {
                    const active = Boolean(behaviors[b.id]);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        className={`map-editor__conn-chip${active ? '' : ' map-editor__conn-chip--warn'}`}
                        style={
                          active
                            ? undefined
                            : {
                                opacity: 0.6,
                                background: 'var(--color-bg-base)',
                                borderColor: 'var(--color-border-default)',
                                color: 'var(--color-text-secondary)',
                              }
                        }
                        onClick={() => {
                          const next = { ...behaviors };
                          if (active) delete next[b.id];
                          else next[b.id] = { ...b.defaults };
                          updateFn(idx, { behaviors: next });
                        }}
                      >
                        {active ? `✓ ${b.label}` : `+ ${b.label}`}
                      </button>
                    );
                  })}
                </div>
              </details>

              <details
                className="map-editor__divider"
                open={Object.values(scripts).some(v => Boolean(v))}
              >
                <summary className="map-editor__section-title" style={{ cursor: 'pointer' }}>
                  <span>Script Hooks ({Object.values(scripts).filter(Boolean).length})</span>
                </summary>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
                  {SCRIPT_HOOKS.map(hook => (
                    <React.Fragment key={hook}>
                      {renderScriptConnector(
                        hook,
                        scripts[hook] || '',
                        val => {
                          const nextScripts = { ...scripts };
                          if (val.trim()) nextScripts[hook] = val.trim();
                          else delete nextScripts[hook];
                          updateFn(idx, { scripts: nextScripts });
                        },
                        `scripts/${hook}.pxs`
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </details>
            </>
          )}
        </div>
      </div>
    );
  };

  // Compact list row with visible connection chips
  const renderPlacedItem = (item, idx, opts) => {
    const selected = opts.selected === idx;
    const chips = [];
    const matchedModel = availableModelAssets.find(m => m.type === item.type);
    if (matchedModel && matchedModel.format !== 'sprite') {
      chips.push({ label: matchedModel.format.toUpperCase(), warn: false });
    }
    if (item.animation) {
      chips.push({ label: `▶ ${item.animation}`, warn: false });
    }
    if (isPortalSprite(item)) {
      const target = item.zones?.[0];
      chips.push({
        label: target
          ? `→ ${target}${item.targetPortal ? `:${item.targetPortal}` : ''}`
          : 'Unlinked portal',
        warn: !target,
      });
    }
    if (item.behaviors) {
      for (const b of Object.keys(item.behaviors)) {
        chips.push({ label: `⚙ ${b}`, warn: false });
      }
    }
    if (item.scripts && typeof item.scripts === 'object') {
      for (const [hook, file] of Object.entries(item.scripts)) {
        if (file) chips.push({ label: `⚡ ${hook}: ${file}`, warn: false, script: file });
      }
    }

    return (
      <div key={opts.key ?? idx}>
        <div
          className={`map-editor__item${selected ? ' is-selected' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => opts.onToggle(selected ? null : idx)}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              opts.onToggle(selected ? null : idx);
            }
          }}
        >
          {opts.swatch && (
            <span className="map-editor__swatch" style={{ background: opts.swatch }} />
          )}
          <span className="map-editor__item-main">
            <span className="map-editor__list-item-title">{opts.title}</span>
            <span className="map-editor__list-item-meta">{opts.meta}</span>
            {chips.length > 0 && (
              <div className="map-editor__chips">
                {chips.map((c, cIdx) => (
                  <span
                    key={cIdx}
                    className={`map-editor__conn-chip${c.warn ? ' map-editor__conn-chip--warn' : ''}`}
                    onClick={e => {
                      if (c.script && onOpenAsset) {
                        e.stopPropagation();
                        openScriptPath(c.script);
                      }
                    }}
                  >
                    {c.label}
                  </span>
                ))}
              </div>
            )}
          </span>
          <button
            type="button"
            className="map-editor__icon-btn map-editor__icon-btn--danger"
            title="Remove"
            aria-label={`Remove ${opts.title}`}
            onClick={e => {
              e.stopPropagation();
              opts.onRemove();
            }}
          >
            ✕
          </button>
        </div>
      </div>
    );
  };

  const placementList = editorMode === 'sprites' ? sprites : objects;
  const placementSelected = editorMode === 'sprites' ? selectedSprite : selectedObject;
  const placementSetSelected = editorMode === 'sprites' ? setSelectedSprite : setSelectedObject;
  const placementRemove = editorMode === 'sprites' ? removeSprite : removeObject;

  // Determine what appears in the Right Contextual Inspector
  const activeInspectorNode = (() => {
    if (
      (editorMode === 'sprites' || editorMode === 'portals') &&
      selectedSprite != null &&
      sprites[selectedSprite]
    ) {
      return renderEntityInspector(
        sprites[selectedSprite],
        selectedSprite,
        updateSprite,
        removeSprite,
        editorMode === 'portals' ? 'portals' : 'sprites'
      );
    }
    if (editorMode === 'objects' && selectedObject != null && objects[selectedObject]) {
      return renderEntityInspector(
        objects[selectedObject],
        selectedObject,
        updateObject,
        removeObject,
        'objects'
      );
    }
    if (editorMode === 'lights' && selectedLight != null && lights[selectedLight]) {
      return renderEntityInspector(
        lights[selectedLight],
        selectedLight,
        updateLight,
        removeLight,
        'light'
      );
    }
    if (selectedCell && inBounds(cells, selectedCell.x, selectedCell.y)) {
      const cellAttr = attributes[selectedCell.y]?.[selectedCell.x] || {};
      return (
        <div className="map-editor__panel">
          <div className="map-editor__panel-header">
            <span>
              Cell ({selectedCell.x}, {selectedCell.y})
            </span>
            <div style={{ display: 'flex', gap: 4 }}>
              <Button
                size="sm"
                appearance="ghost"
                onClick={() => {
                  const next = attributes.map((row, j) =>
                    row.map((attr, i) => (j === selectedCell.y && i === selectedCell.x ? {} : attr))
                  );
                  setAttributes(next);
                  pushHistory(cells, heights, next);
                }}
                title="Reset all attributes on this cell"
              >
                Clear attributes
              </Button>
              <Button size="sm" appearance="ghost" onClick={() => setSelectedCell(null)}>
                Close
              </Button>
            </div>
          </div>
          <div className="map-editor__panel-body">
            <div className="map-editor__hint">
              Tile: <strong>{cells[selectedCell.y]?.[selectedCell.x] || 'EMPTY'}</strong> · Z:{' '}
              <strong>{heights[selectedCell.y]?.[selectedCell.x] || 0}</strong>
            </div>
            <label className="map-editor__toggle">
              <input
                type="checkbox"
                checked={!!cellAttr.walkable}
                onChange={e => {
                  const next = attributes.map((row, j) =>
                    row.map((attr, i) =>
                      j === selectedCell.y && i === selectedCell.x
                        ? { ...attr, walkable: e.target.checked }
                        : attr
                    )
                  );
                  setAttributes(next);
                  pushHistory(cells, heights, next);
                }}
              />
              Walkable
            </label>
            {renderScriptConnector(
              'Event / Script',
              cellAttr.event || '',
              val => {
                const next = attributes.map((row, j) =>
                  row.map((attr, i) =>
                    j === selectedCell.y && i === selectedCell.x ? { ...attr, event: val } : attr
                  )
                );
                setAttributes(next);
                pushHistory(cells, heights, next);
              },
              'e.g. door_open'
            )}
            <div className="map-editor__field">
              <label className="map-editor__label" htmlFor="cell-geo-color">
                Tile Zone Color
              </label>
              <select
                id="cell-geo-color"
                className="ps-input"
                value={cellAttr.geoColor || 'none'}
                onChange={e => {
                  const val = e.target.value;
                  const next = attributes.map((row, j) =>
                    row.map((attr, i) =>
                      j === selectedCell.y && i === selectedCell.x
                        ? { ...attr, geoColor: val === 'none' ? null : val }
                        : attr
                    )
                  );
                  setAttributes(next);
                  pushHistory(cells, heights, next);
                }}
              >
                <option value="none">None</option>
                <option value="red">Red</option>
                <option value="blue">Blue</option>
                <option value="green">Green</option>
                <option value="yellow">Yellow</option>
                <option value="purple">Purple</option>
                <option value="aqua">Aqua</option>
                <option value="null">Clear</option>
              </select>
            </div>
            <div className="map-editor__field">
              <label className="map-editor__label" htmlFor="cell-geo-symbol">
                Tile Effect Tag
              </label>
              <input
                id="cell-geo-symbol"
                type="text"
                list="cell-tile-effect-presets"
                className="ps-input"
                placeholder="e.g. atk_up_50, regen, hazard, no_entry, null"
                value={cellAttr.geoSymbol || ''}
                onChange={e => {
                  const val = e.target.value.trim();
                  const next = attributes.map((row, j) =>
                    row.map((attr, i) =>
                      j === selectedCell.y && i === selectedCell.x
                        ? { ...attr, geoSymbol: val && val !== 'none' ? val : null }
                        : attr
                    )
                  );
                  setAttributes(next);
                  pushHistory(cells, heights, next);
                }}
              />
              <datalist id="cell-tile-effect-presets">
                <option value="atk_up_50" />
                <option value="def_up_50" />
                <option value="regen" />
                <option value="hazard" />
                <option value="no_entry" />
                <option value="null" />
              </datalist>
            </div>
            <label className="map-editor__toggle">
              <input
                type="checkbox"
                checked={!!cellAttr.basePanel}
                onChange={e => {
                  const next = attributes.map((row, j) =>
                    row.map((attr, i) =>
                      j === selectedCell.y && i === selectedCell.x
                        ? { ...attr, basePanel: e.target.checked }
                        : attr
                    )
                  );
                  setAttributes(next);
                  pushHistory(cells, heights, next);
                }}
              />
              Spawn / Deploy Point
            </label>
          </div>
        </div>
      );
    }
    return null;
  })();

  const availableTargetMaps = manifest?.maps || Object.keys(portalsByMap);
  const targetPortalsForNew = portalTargetMapInput ? portalsByMap[portalTargetMapInput] || [] : [];

  return (
    <div className="map-editor" ref={rootRef}>
      <ConfirmDialog />
      <datalist id="map-editor-scripts-list">
        {availableScripts.map(p => (
          <option key={p} value={p} />
        ))}
      </datalist>

      {/* Top Action & Mode Bar */}
      <div className="map-editor__topbar">
        <div className="map-editor__topbar-left">
          <span className="map-editor__title">{map?.name || entryName || 'Map'}</span>
          <span className="map-editor__meta-pill">
            {cells[0]?.length || 0}×{cells.length}
          </span>
          <span className="map-editor__meta-pill">
            {tileset?.name || map?.tileset || 'tileset'}
          </span>
          {(() => {
            if (!tiles || !Object.keys(tiles).length || !cells.length) return null;
            const unknown = new Set();
            for (const row of cells) {
              for (const cell of row || []) {
                const { tileType } = extractCellTile(cell);
                if (
                  tileType &&
                  tileType !== 'EMPTY' &&
                  !Object.prototype.hasOwnProperty.call(tiles, tileType)
                ) {
                  unknown.add(tileType);
                }
              }
            }
            if (unknown.size === 0) return null;
            const list = Array.from(unknown).slice(0, 6).join(', ');
            return (
              <span
                className="map-editor__meta-pill"
                style={{ color: 'var(--color-warning)', borderColor: 'var(--color-warning)' }}
                title={`Undefined tile key(s) in tiles.json: ${list}`}
              >
                ⚠ {unknown.size} missing tile{unknown.size > 1 ? 's' : ''}
              </span>
            );
          })()}
        </div>

        <div className="map-editor__topbar-center">
          <MapModeTabs
            editorMode={editorMode}
            onSelectMode={mode => setEditorMode(editorModeMachine, mode)}
            cells={cells}
            sprites={sprites}
            objects={objects}
            animatedTiles={animatedTiles}
            lights={lights}
            portals={portalEntries}
            scriptCount={triggers.scripts.length}
          />
        </div>

        <div className="map-editor__topbar-right">
          <div className="map-segmented" role="group" aria-label="Projection">
            {['2D', '3D'].map(mode => (
              <button
                key={mode}
                type="button"
                className={`map-segmented__btn map-segmented__btn--compact${viewMode === mode ? ' is-active' : ''}`}
                onClick={() => setViewMode(mode)}
                aria-pressed={viewMode === mode}
                title={`${mode} projection`}
              >
                {mode}
              </button>
            ))}
          </div>
          <Button
            size="sm"
            appearance="ghost"
            onClick={undo}
            disabled={historyIndex <= 0}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
          >
            ↶
          </Button>
          <Button
            size="sm"
            appearance="ghost"
            onClick={redo}
            disabled={historyIndex >= history.length - 1}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
          >
            ↷
          </Button>
          <span className="map-editor__history-depth">
            {Math.max(0, historyIndex)}/{Math.max(0, historyLengthLabel(history.length))}
          </span>
          {onTestScene && (
            <>
              {selectedCell && inBounds(cells, selectedCell.x, selectedCell.y) && (
                <Button
                  size="sm"
                  appearance="subtle"
                  onClick={() =>
                    onTestScene({
                      x: selectedCell.x,
                      y: selectedCell.y,
                      z: heights[selectedCell.y]?.[selectedCell.x] ?? 0,
                    })
                  }
                  title={`Play from selected cell (${selectedCell.x}, ${selectedCell.y})`}
                >
                  <Play size={12} />
                  Play ({selectedCell.x},{selectedCell.y})
                </Button>
              )}
              <Button
                size="sm"
                appearance="default"
                onClick={() => onTestScene(null)}
                title="Test this map live"
              >
                <Play size={12} />
                Test
              </Button>
            </>
          )}
          <Button size="sm" appearance="primary" onClick={handleSave}>
            {dirty ? 'Save map •' : 'Save map'}
          </Button>
        </div>
      </div>

      {/* Main 3-Region Workspace */}
      <div className="map-editor__workspace">
        {leftPanelOpen && (
          <ResizablePanel
            id="map-editor-sidebar"
            initialWidth={268}
            minWidth={220}
            maxWidth={440}
            handleSide="right"
          >
            <div className="map-editor__sidebar">
              <MapToolbar
                editorMode={editorMode}
                currentTool={currentTool}
                onSelectTool={tool => {
                  setTool(toolMachine, tool);
                  paintToolChange(paintingMachine);
                }}
                selectedTile={selectedTile}
                onSelectTile={setSelectedTile}
                tileOptions={tileOptions}
                tiles={tiles}
                tileset={tileset}
                atlasImage={atlasImage}
                currentHeight={currentHeight}
                onHeightChange={setCurrentHeight}
                onInspectTile={name => setSelectedTile(name)}
                autotileEnabled={autotileEnabled}
                onToggleAutotile={setAutotileEnabled}
                preserveHeight={preserveHeight}
                onTogglePreserveHeight={setPreserveHeight}
                heightBrushOp={heightBrushOp}
                onHeightBrushOpChange={setHeightBrushOp}
                heightHeatmap={heightHeatmap}
                onToggleHeightHeatmap={setHeightHeatmap}
              />

              <div id="map-mode-panel" role="tabpanel" aria-labelledby={`map-mode-${editorMode}`}>
                {editorMode === 'tiles' && (
                  <div className="map-editor__panel">
                    <div className="map-editor__panel-header">
                      <span>Grid & View</span>
                    </div>
                    <div className="map-editor__panel-body">
                      <div className="map-editor__row" style={{ flexWrap: 'wrap' }}>
                        <label className="map-editor__toggle">
                          <input
                            type="checkbox"
                            checked={showGrid}
                            onChange={() => setShowGrid(v => !v)}
                          />
                          Show grid
                        </label>
                        <label className="map-editor__toggle">
                          <input
                            type="checkbox"
                            checked={lightsEnabled}
                            onChange={() => setLightsEnabled(v => !v)}
                          />
                          Preview lights
                        </label>
                        <label className="map-editor__toggle">
                          <input
                            type="checkbox"
                            checked={skyboxEnabled}
                            onChange={() => setSkyboxEnabled(v => !v)}
                          />
                          Preview skybox
                        </label>
                      </div>
                      <div className="map-editor__field">
                        <label className="map-editor__label">Grid size</label>
                        <div className="map-editor__row">
                          <InputNumber
                            min={1}
                            value={newMapWidth}
                            onChange={v => setNewMapWidth(Math.max(1, Math.round(v)))}
                            aria-label="Map width"
                          />
                          <span className="map-editor__hint">×</span>
                          <InputNumber
                            min={1}
                            value={newMapHeight}
                            onChange={v => setNewMapHeight(Math.max(1, Math.round(v)))}
                            aria-label="Map height"
                          />
                          <Button
                            size="sm"
                            appearance="default"
                            onClick={() => resizeMap(newMapWidth, newMapHeight)}
                          >
                            Resize
                          </Button>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        appearance="ghost"
                        onClick={async () => {
                          if (await confirm('Clear every tile on this map?')) clearMap();
                        }}
                      >
                        Clear all tiles
                      </Button>
                    </div>
                  </div>
                )}

                {(editorMode === 'sprites' || editorMode === 'objects') && (
                  <div className="map-editor__panel">
                    <div className="map-editor__panel-header">
                      <span>{editorMode === 'sprites' ? 'Place sprite' : 'Place object'}</span>
                    </div>
                    <div className="map-editor__panel-body">
                      <div className="map-editor__info-banner">
                        <span>
                          Click an empty cell to place, or click an existing marker in the preview
                          to inspect its scripts & behaviors.
                        </span>
                      </div>
                      {editorMode === 'sprites' && (
                        <Button
                          size="sm"
                          appearance="primary"
                          onClick={async () => {
                            const cx = selectedCell?.x ?? Math.floor((cells[0]?.length || 10) / 2);
                            const cy = selectedCell?.y ?? Math.floor((cells.length || 10) / 2);
                            const cz = heights[cy]?.[cx] ?? 0;
                            if (onNewNpc) {
                              const mapIdMatch = String(documentPath || entryName || '').match(
                                /(?:^|\/)maps\/([^/]+)\//
                              );
                              onNewNpc({
                                mapId: mapIdMatch?.[1] || map?.id || '',
                                x: cx,
                                y: cy,
                                z: cz,
                                initialId: spriteIdInput.trim(),
                                initialSpriteType: spriteTypeInput,
                                initialFacing: spriteFacing || 'Down',
                              });
                              return;
                            }
                            const npcId = (spriteIdInput || `npc_${sprites.length + 1}`).trim();
                            const scriptPath = `scripts/${npcId}.pxs`;
                            const chosenType =
                              spriteTypeInput || availableSprites[0] || 'characters/npc';
                            const newNpc = {
                              id: npcId,
                              type: chosenType,
                              pos: [cx, cy, cz],
                              facing: spriteFacing || 'Down',
                              scripts: { onInteract: scriptPath },
                            };
                            const nextSprites = [...sprites, newNpc];
                            setSprites(nextSprites);
                            setSelectedSprite(nextSprites.length - 1);
                            setSelectedCell({ x: cx, y: cy });
                            pushHistory(cells, heights, attributes, { sprites: nextSprites });
                            setSpriteIdInput('');
                            if (onCreateAsset) {
                              try {
                                if (!availableSprites.includes(chosenType)) {
                                  await onCreateAsset(`sprites/${chosenType}.json`, {
                                    open: false,
                                  });
                                }
                                await onCreateAsset(scriptPath);
                              } catch {
                                /* ignore if cancelled */
                              }
                            }
                          }}
                          title="Create NPC script stub, place sprite on map, and open inspector"
                        >
                          + New NPC (Sprite + Script)
                        </Button>
                      )}

                      <div className="map-editor__field">
                        <label className="map-editor__label" htmlFor="placement-id">
                          ID (auto-generated if blank)
                        </label>
                        <Input
                          id="placement-id"
                          value={spriteIdInput}
                          onChange={v =>
                            setSpriteIdInput(typeof v === 'string' ? v : (v?.target?.value ?? ''))
                          }
                          placeholder="e.g. avatar, chest1"
                        />
                      </div>

                      <div className="map-editor__field">
                        <label className="map-editor__label" htmlFor="placement-type">
                          {editorMode === 'objects' ? 'Model / Object Asset' : 'Type'}
                        </label>
                        {editorMode === 'objects' ? (
                          availableModelAssets.length > 0 ? (
                            <select
                              id="placement-type"
                              className="ps-input"
                              value={objectTypeInput}
                              onChange={e => {
                                const nextType = e.target.value;
                                setObjectTypeInput(nextType);
                                const clips = gltfAnimationsByType[nextType] || [];
                                setObjectAnimInput(clips[0]?.name || '');
                              }}
                            >
                              {availableModelAssets.map(m => (
                                <option key={m.type} value={m.type}>
                                  {m.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <Input
                              id="placement-type"
                              value={objectTypeInput}
                              onChange={v =>
                                setObjectTypeInput(
                                  typeof v === 'string' ? v : (v?.target?.value ?? '')
                                )
                              }
                              placeholder="e.g. furniture/chest or models/tree"
                            />
                          )
                        ) : availableSprites.length > 0 ? (
                          <SelectPicker
                            data={availableSprites.map(type => ({ value: type, label: type }))}
                            value={spriteTypeInput}
                            onChange={v => setSpriteTypeInput(v)}
                            cleanable={false}
                            block
                          />
                        ) : (
                          <Input
                            id="placement-type"
                            value={spriteTypeInput}
                            onChange={v =>
                              setSpriteTypeInput(
                                typeof v === 'string' ? v : (v?.target?.value ?? '')
                              )
                            }
                            placeholder="e.g. characters/male"
                          />
                        )}
                      </div>

                      {editorMode === 'objects' &&
                        (() => {
                          const activeModel = availableModelAssets.find(
                            m => m.type === objectTypeInput
                          );
                          if (
                            !activeModel ||
                            (activeModel.format !== 'gltf' && activeModel.format !== 'glb')
                          ) {
                            return null;
                          }
                          const clips = gltfAnimationsByType[activeModel.type] || [];
                          return (
                            <div className="map-editor__divider">
                              <div className="map-editor__section-title">
                                <span>GLTF Animation ({clips.length})</span>
                              </div>
                              {clips.length > 0 ? (
                                <>
                                  <div className="map-editor__field" style={{ marginTop: 6 }}>
                                    <label
                                      className="map-editor__label"
                                      htmlFor="placement-gltf-anim"
                                    >
                                      Default Clip
                                    </label>
                                    <select
                                      id="placement-gltf-anim"
                                      className="ps-input"
                                      value={objectAnimInput}
                                      onChange={e => setObjectAnimInput(e.target.value)}
                                    >
                                      <option value="">— None (static) —</option>
                                      {clips.map(c => (
                                        <option key={c.index} value={c.name}>
                                          {c.name}
                                          {c.duration > 0 ? ` (${c.duration.toFixed(2)}s)` : ''}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div
                                    className="map-editor__row"
                                    style={{ alignItems: 'center', marginTop: 6 }}
                                  >
                                    <label className="map-editor__toggle">
                                      <input
                                        type="checkbox"
                                        checked={objectAnimLoop}
                                        onChange={e => setObjectAnimLoop(e.target.checked)}
                                      />
                                      Loop
                                    </label>
                                    <InputNumber
                                      min={0}
                                      step={0.1}
                                      value={objectAnimSpeed}
                                      onChange={v => setObjectAnimSpeed(v)}
                                      aria-label="Default GLTF animation speed"
                                    />
                                  </div>
                                </>
                              ) : (
                                <div className="map-editor__hint" style={{ marginTop: 4 }}>
                                  No embedded animation clips in this{' '}
                                  {activeModel.format.toUpperCase()} model.
                                </div>
                              )}
                            </div>
                          );
                        })()}

                      <div className="map-editor__field">
                        <label className="map-editor__label">Facing</label>
                        <SelectPicker
                          data={FACINGS}
                          value={spriteFacing}
                          onChange={v => setSpriteFacing(v)}
                          cleanable={false}
                          block
                        />
                      </div>

                      <div className="map-editor__divider">
                        <div className="map-editor__section-title">
                          <span>
                            Placed {editorMode === 'sprites' ? 'sprites' : 'objects'} (
                            {placementList.length})
                          </span>
                        </div>
                        {placementList.length > 4 && (
                          <input
                            type="search"
                            className="map-toolbar__filter"
                            value={entityFilter}
                            onChange={e => setEntityFilter(e.target.value)}
                            placeholder={`Filter ${editorMode}…`}
                            aria-label={`Filter placed ${editorMode}`}
                            style={{ marginTop: 6 }}
                          />
                        )}
                        <div className="map-editor__scroll-list">
                          {placementList
                            .map((item, idx) => ({ item, idx }))
                            .filter(({ item }) => {
                              const q = entityFilter.trim().toLowerCase();
                              if (!q) return true;
                              return `${item.id || ''} ${item.type || ''}`
                                .toLowerCase()
                                .includes(q);
                            })
                            .map(({ item, idx }) =>
                              renderPlacedItem(item, idx, {
                                selected: placementSelected,
                                swatch:
                                  editorMode === 'sprites'
                                    ? isPortalSprite(item)
                                      ? '#c084fc'
                                      : '#5fd38d'
                                    : '#6aa9ff',
                                title: item.id,
                                meta: `${item.type} · [${(item.pos || []).join(', ')}]`,
                                onToggle: placementSetSelected,
                                onRemove: () => placementRemove(idx),
                              })
                            )}
                          {placementList.length === 0 && (
                            <div className="map-editor__hint">
                              Nothing placed yet — click the map to add one.
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {editorMode === 'portals' && (
                  <div className="map-editor__panel">
                    <div className="map-editor__panel-header">
                      <span>Portals ({portalEntries.length})</span>
                    </div>
                    <div className="map-editor__panel-body">
                      <div className="map-editor__info-banner">
                        <span>
                          Click a cell in the preview to place a portal, or click an existing purple
                          portal to link its destination.
                        </span>
                      </div>
                      {onNewPortal && (
                        <Button
                          size="sm"
                          appearance="primary"
                          onClick={() => {
                            const cx = selectedCell?.x ?? Math.floor((cells[0]?.length || 10) / 2);
                            const cy = selectedCell?.y ?? Math.floor((cells.length || 10) / 2);
                            const cz = heights[cy]?.[cx] ?? 0;
                            const mapIdMatch = String(documentPath || entryName || '').match(
                              /(?:^|\/)maps\/([^/]+)\//
                            );
                            onNewPortal({
                              mapId: mapIdMatch?.[1] || map?.id || '',
                              x: cx,
                              y: cy,
                              z: cz,
                            });
                          }}
                          title="Create a one-way, two-way, or federated portal link"
                        >
                          + New Portal (Two-Way / Link)
                        </Button>
                      )}
                      <div className="map-editor__field">
                        <label className="map-editor__label">New Portal ID</label>
                        <Input
                          value={spriteIdInput}
                          onChange={v =>
                            setSpriteIdInput(typeof v === 'string' ? v : (v?.target?.value ?? ''))
                          }
                          placeholder="north-door"
                        />
                      </div>
                      <div className="map-editor__field">
                        <label className="map-editor__label">Default Target Map</label>
                        <select
                          className="ps-input"
                          value={portalTargetMapInput}
                          onChange={e => {
                            setPortalTargetMapInput(e.target.value);
                            setPortalTargetPortalInput('');
                          }}
                        >
                          <option value="">— Select map —</option>
                          {availableTargetMaps.map(m => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                      {portalTargetMapInput && (
                        <div className="map-editor__field">
                          <label className="map-editor__label">Default Target Portal</label>
                          <select
                            className="ps-input"
                            value={portalTargetPortalInput}
                            onChange={e => setPortalTargetPortalInput(e.target.value)}
                          >
                            <option value="">— Default spawn —</option>
                            {targetPortalsForNew.map(p => (
                              <option key={p.id} value={p.id}>
                                {p.id} ({p.x}, {p.y})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      <div className="map-editor__divider">
                        <div className="map-editor__section-title">
                          <span>Map Portals ({portalEntries.length})</span>
                        </div>
                        <div className="map-editor__scroll-list">
                          {portalEntries.map(({ sprite, index }) =>
                            renderPlacedItem(sprite, index, {
                              swatch: '#c084fc',
                              title: sprite.id,
                              meta: `[${(sprite.pos || []).join(', ')}]${sprite.transition?.effect ? ` · ${sprite.transition.effect} ${sprite.transition.duration ?? 450}ms` : ''}`,
                              selected: selectedSprite,
                              onToggle: setSelectedSprite,
                              onRemove: () => removeSprite(index),
                            })
                          )}
                          {portalEntries.length === 0 && (
                            <div className="map-editor__hint">No portals on this map yet.</div>
                          )}
                        </div>
                      </div>

                      {(() => {
                        const currentMapId =
                          String(documentPath || entryName || '').match(/^maps\/([^/]+)\//)?.[1] ||
                          map?.id ||
                          null;
                        const incoming = [];
                        for (const [mId, list] of Object.entries(portalsByMap || {})) {
                          if (mId === currentMapId) continue;
                          for (const p of list || []) {
                            if (currentMapId && p.targetMap === currentMapId) {
                              incoming.push({ fromMap: mId, portal: p });
                            }
                          }
                        }
                        return (
                          <div className="map-editor__divider">
                            <div className="map-editor__section-title">
                              <span>Multi-Zone Connections ({incoming.length} incoming)</span>
                            </div>
                            <div className="map-editor__scroll-list" style={{ marginTop: 6 }}>
                              {incoming.map(({ fromMap, portal }) => (
                                <div key={`${fromMap}:${portal.id}`} className="map-editor__item">
                                  <span
                                    className="map-editor__swatch"
                                    style={{ background: '#38bdf8' }}
                                  />
                                  <span className="map-editor__item-main">
                                    <span className="map-editor__list-item-title">
                                      {fromMap} → {portal.targetPortal || 'spawn'}
                                    </span>
                                    <span className="map-editor__list-item-meta">
                                      via {portal.id} ({portal.x}, {portal.y})
                                    </span>
                                  </span>
                                  {onOpenAsset && (
                                    <Button
                                      size="xs"
                                      appearance="ghost"
                                      title={`Open maps/${fromMap}/map.json`}
                                      onClick={() => onOpenAsset(`maps/${fromMap}/map.json`)}
                                    >
                                      <ExternalLink size={12} />
                                    </Button>
                                  )}
                                </div>
                              ))}
                              {incoming.length === 0 && (
                                <div className="map-editor__hint">
                                  No incoming portals from other zones yet.
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                )}

                {editorMode === 'animatedTiles' && (
                  <div className="map-editor__panel">
                    <div className="map-editor__panel-header">
                      <span>Animated tiles</span>
                    </div>
                    <div className="map-editor__panel-body">
                      <div className="map-editor__info-banner">
                        <span>
                          Click a cell to place an animated sprite (fire, water, fixtures).
                        </span>
                      </div>
                      <div className="map-editor__field">
                        <label className="map-editor__label">Sprite type</label>
                        {availableSprites.length > 0 ? (
                          <SelectPicker
                            data={availableSprites.map(type => ({ value: type, label: type }))}
                            value={spriteTypeInput}
                            onChange={v => setSpriteTypeInput(v)}
                            cleanable={false}
                            block
                          />
                        ) : (
                          <Input
                            value={spriteTypeInput}
                            onChange={v =>
                              setSpriteTypeInput(
                                typeof v === 'string' ? v : (v?.target?.value ?? '')
                              )
                            }
                            placeholder="e.g. effects/fire"
                          />
                        )}
                      </div>
                      <div className="map-editor__divider">
                        <div className="map-editor__section-title">
                          <span>Placed ({animatedTiles.length})</span>
                        </div>
                        <div className="map-editor__scroll-list">
                          {animatedTiles.map((tile, idx) =>
                            renderPlacedItem(tile, idx, {
                              swatch: '#e8c65a',
                              title: tile.type,
                              meta: `Animated · [${(tile.pos || []).join(', ')}]`,
                              selected: -1,
                              onToggle: () => {},
                              onRemove: () => removeAnimatedTile(idx),
                            })
                          )}
                          {animatedTiles.length === 0 && (
                            <div className="map-editor__hint">No animated tiles placed yet.</div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {editorMode === 'lights' && (
                  <div className="map-editor__panel">
                    <div className="map-editor__panel-header">
                      <span>Lights ({lights.length})</span>
                      <Button
                        size="sm"
                        appearance="primary"
                        onClick={() => {
                          const cx = Math.floor((cells[0]?.length || 0) / 2);
                          const cy = Math.floor(cells.length / 2);
                          addLight(cx, cy);
                        }}
                      >
                        + Center
                      </Button>
                    </div>
                    <div className="map-editor__panel-body">
                      <label className="map-editor__toggle">
                        <input
                          type="checkbox"
                          checked={lightsEnabled}
                          onChange={() => setLightsEnabled(v => !v)}
                        />
                        Preview lights in viewport
                      </label>
                      <div className="map-editor__scroll-list">
                        {lights.map((light, idx) =>
                          renderPlacedItem(light, idx, {
                            swatch: rgbToHex(light.color),
                            title: light.id,
                            meta: `[${(light.pos || []).join(', ')}] · intensity ${light.density ?? 1}${light.enabled === false ? ' · off' : ''}`,
                            selected: selectedLight,
                            onToggle: setSelectedLight,
                            onRemove: () => removeLight(idx),
                          })
                        )}
                        {lights.length === 0 && (
                          <div className="map-editor__hint">No lights yet.</div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {editorMode === 'attributes' && (
                  <div className="map-editor__panel">
                    <div className="map-editor__panel-header">
                      <span>Cell Attributes</span>
                    </div>
                    <div className="map-editor__panel-body">
                      <div className="map-editor__info-banner">
                        <span>
                          Click any cell in the preview to inspect & edit its walkability, geo
                          panel, and event script in the right inspector.
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {editorMode === 'triggers' && (
                  <div className="map-editor__panel">
                    <div className="map-editor__panel-header">
                      <span>Map logic</span>
                      <Button
                        size="sm"
                        appearance="primary"
                        onClick={() => {
                          const newScript = { id: `script-${Date.now()}`, trigger: '' };
                          const next = { ...triggers, scripts: [...triggers.scripts, newScript] };
                          setTriggers(next);
                          pushHistory(cells, heights, attributes, { triggers: next });
                        }}
                      >
                        Add script
                      </Button>
                    </div>
                    <div className="map-editor__panel-body">
                      {renderScriptConnector(
                        'Select trigger (tile click)',
                        triggers.selectTrigger,
                        val => {
                          setTriggers({ ...triggers, selectTrigger: val });
                          setDirty(true);
                        },
                        'e.g. tile/select_test'
                      )}
                      <div className="map-editor__divider">
                        <div className="map-editor__section-title">
                          <span>Scripts on load ({triggers.scripts.length})</span>
                        </div>
                        <div className="map-editor__scroll-list">
                          {triggers.scripts.map((script, idx) => (
                            <div key={script.id || idx} className="map-editor__item-editor">
                              <div className="map-editor__field">
                                <label className="map-editor__label">ID</label>
                                <Input
                                  value={script.id}
                                  onChange={v => {
                                    const nextId =
                                      typeof v === 'string' ? v : (v?.target?.value ?? '');
                                    const newScripts = triggers.scripts.map((s, i) =>
                                      i === idx ? { ...s, id: nextId } : s
                                    );
                                    setTriggers({ ...triggers, scripts: newScripts });
                                    setDirty(true);
                                  }}
                                />
                              </div>
                              {renderScriptConnector(
                                'Trigger',
                                script.trigger,
                                val => {
                                  const newScripts = triggers.scripts.map((s, i) =>
                                    i === idx ? { ...s, trigger: val } : s
                                  );
                                  setTriggers({ ...triggers, scripts: newScripts });
                                  setDirty(true);
                                },
                                'e.g. zone/room_clear_path'
                              )}
                              <Button
                                size="sm"
                                appearance="primary"
                                color="red"
                                onClick={() => {
                                  const next = {
                                    ...triggers,
                                    scripts: triggers.scripts.filter((_, i) => i !== idx),
                                  };
                                  setTriggers(next);
                                  pushHistory(cells, heights, attributes, { triggers: next });
                                }}
                              >
                                Remove
                              </Button>
                            </div>
                          ))}
                          {triggers.scripts.length === 0 && (
                            <div className="map-editor__hint">No scripts configured.</div>
                          )}
                        </div>
                      </div>

                      {(() => {
                        const wired = [];
                        sprites.forEach((s, idx) => {
                          const links = [];
                          if (s.selectTrigger)
                            links.push({ hook: 'selectTrigger', path: s.selectTrigger });
                          if (s.onStep) links.push({ hook: 'onStep', path: s.onStep });
                          if (s.cutscene) links.push({ hook: 'cutscene', path: s.cutscene });
                          if (s.scripts && typeof s.scripts === 'object') {
                            for (const [k, v] of Object.entries(s.scripts)) {
                              if (v) links.push({ hook: k, path: v });
                            }
                          }
                          if (links.length > 0) {
                            wired.push({
                              kind: isPortalSprite(s) ? 'portals' : 'sprites',
                              index: idx,
                              id: s.id,
                              links,
                            });
                          }
                        });
                        objects.forEach((o, idx) => {
                          const links = [];
                          if (o.selectTrigger)
                            links.push({ hook: 'selectTrigger', path: o.selectTrigger });
                          if (o.cutscene) links.push({ hook: 'cutscene', path: o.cutscene });
                          if (o.scripts && typeof o.scripts === 'object') {
                            for (const [k, v] of Object.entries(o.scripts)) {
                              if (v) links.push({ hook: k, path: v });
                            }
                          }
                          if (links.length > 0) {
                            wired.push({ kind: 'objects', index: idx, id: o.id, links });
                          }
                        });
                        return (
                          <div className="map-editor__divider">
                            <div className="map-editor__section-title">
                              <span>Wired Entity Triggers ({wired.length})</span>
                            </div>
                            <div className="map-editor__scroll-list" style={{ marginTop: 6 }}>
                              {wired.map(entry => (
                                <div
                                  key={`${entry.kind}:${entry.id}:${entry.index}`}
                                  className="map-editor__item"
                                  role="button"
                                  tabIndex={0}
                                  onClick={() => {
                                    if (entry.kind === 'objects') {
                                      setSelectedObject(entry.index);
                                      setSelectedSprite(null);
                                      setEditorMode(editorModeMachine, 'objects');
                                    } else {
                                      setSelectedSprite(entry.index);
                                      setSelectedObject(null);
                                      setEditorMode(editorModeMachine, entry.kind);
                                    }
                                  }}
                                  onKeyDown={e => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      if (entry.kind === 'objects') {
                                        setSelectedObject(entry.index);
                                        setEditorMode(editorModeMachine, 'objects');
                                      } else {
                                        setSelectedSprite(entry.index);
                                        setEditorMode(editorModeMachine, entry.kind);
                                      }
                                    }
                                  }}
                                >
                                  <span
                                    className="map-editor__swatch"
                                    style={{
                                      background:
                                        entry.kind === 'portals'
                                          ? '#c084fc'
                                          : entry.kind === 'objects'
                                            ? '#6aa9ff'
                                            : '#5fd38d',
                                    }}
                                  />
                                  <span className="map-editor__item-main">
                                    <span className="map-editor__list-item-title">{entry.id}</span>
                                    <div className="map-editor__chips">
                                      {entry.links.map((lk, i) => (
                                        <span
                                          key={i}
                                          className="map-editor__conn-chip"
                                          title={`Open ${lk.path}`}
                                          onClick={e => {
                                            e.stopPropagation();
                                            openScriptPath(lk.path);
                                          }}
                                        >
                                          ⚡ {lk.hook}: {lk.path}
                                        </span>
                                      ))}
                                    </div>
                                  </span>
                                </div>
                              ))}
                              {wired.length === 0 && (
                                <div className="map-editor__hint">
                                  No sprite, portal, or object triggers wired yet. Select any entity
                                  to attach scripts or cutscenes.
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                )}

                {editorMode === 'skybox' && (
                  <div className="map-editor__panel">
                    <div className="map-editor__panel-header">
                      <span>Sky, Mode & References</span>
                    </div>
                    <div className="map-editor__panel-body">
                      <label className="map-editor__toggle">
                        <input
                          type="checkbox"
                          checked={skyboxEnabled}
                          onChange={() => setSkyboxEnabled(v => !v)}
                        />
                        Preview skybox in viewport
                      </label>
                      <div className="map-editor__field">
                        <label className="map-editor__label">Skybox Shader</label>
                        <div className="map-editor__skybox-grid">
                          {SKYBOX_PRESETS.map(preset => {
                            const active =
                              (map?.skyboxShader || map?.skybox || 'cosmic') === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                className={`map-editor__skybox-card${active ? ' is-selected' : ''}`}
                                onClick={() => {
                                  setMap(prev => ({
                                    ...(prev || {}),
                                    skyboxShader: preset.id,
                                    skybox: preset.id,
                                  }));
                                  setDirty(true);
                                }}
                              >
                                <div
                                  className="map-editor__skybox-swatch"
                                  style={{ background: preset.bg }}
                                />
                                <span>{preset.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="map-editor__field">
                        <label className="map-editor__label">Tileset Reference</label>
                        <div className="map-editor__script-row">
                          {availableTilesets.length > 0 ? (
                            <select
                              className="ps-input"
                              value={map?.tileset || ''}
                              onChange={e => {
                                setMap(prev => ({ ...(prev || {}), tileset: e.target.value }));
                                setDirty(true);
                              }}
                            >
                              {!availableTilesets.includes(map?.tileset) && map?.tileset && (
                                <option value={map.tileset}>{map.tileset}</option>
                              )}
                              {availableTilesets.map(ts => (
                                <option key={ts} value={ts}>
                                  {ts}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <Input
                              value={map?.tileset || ''}
                              onChange={v => {
                                const val = typeof v === 'string' ? v : (v?.target?.value ?? '');
                                setMap(prev => ({ ...(prev || {}), tileset: val }));
                                setDirty(true);
                              }}
                            />
                          )}
                          {onOpenAsset && map?.tileset && (
                            <Button
                              size="sm"
                              appearance="ghost"
                              title={`Open tilesets/${map.tileset}/tileset.json`}
                              onClick={() => onOpenAsset(`tilesets/${map.tileset}/tileset.json`)}
                            >
                              <ExternalLink size={12} />
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="map-editor__field">
                        <label className="map-editor__label">Default Game Mode</label>
                        {availableModes.length > 0 ? (
                          <select
                            className="ps-input"
                            value={map?.mode || ''}
                            onChange={e => {
                              setMap(prev => ({ ...(prev || {}), mode: e.target.value }));
                              setDirty(true);
                            }}
                          >
                            <option value="">— Default —</option>
                            {availableModes.map(m => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <Input
                            value={map?.mode || ''}
                            onChange={v => {
                              const val = typeof v === 'string' ? v : (v?.target?.value ?? '');
                              setMap(prev => ({ ...(prev || {}), mode: val }));
                              setDirty(true);
                            }}
                            placeholder="e.g. explore, battle"
                          />
                        )}
                      </div>

                      <div className="map-editor__field">
                        <label className="map-editor__label">Background Music (BGM)</label>
                        <div className="map-editor__script-row">
                          {availableAudio.length > 0 ? (
                            <select
                              className="ps-input"
                              value={map?.audioSrc || ''}
                              onChange={e => {
                                setMap(prev => ({ ...(prev || {}), audioSrc: e.target.value }));
                                setDirty(true);
                              }}
                            >
                              <option value="">— None —</option>
                              {map?.audioSrc && !availableAudio.includes(map.audioSrc) && (
                                <option value={map.audioSrc}>{map.audioSrc}</option>
                              )}
                              {availableAudio.map(a => (
                                <option key={a} value={a}>
                                  {a}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <Input
                              value={map?.audioSrc || ''}
                              onChange={v => {
                                const val = typeof v === 'string' ? v : (v?.target?.value ?? '');
                                setMap(prev => ({ ...(prev || {}), audioSrc: val }));
                                setDirty(true);
                              }}
                              placeholder="audio/bgm.mp3"
                            />
                          )}
                          {onOpenAsset && map?.audioSrc && (
                            <Button
                              size="sm"
                              appearance="ghost"
                              title={`Open ${map.audioSrc}`}
                              onClick={() => onOpenAsset(map.audioSrc)}
                            >
                              <ExternalLink size={12} />
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Atmosphere & Sun/Fog Lighting */}
                      <div className="map-editor__divider">
                        <div className="map-editor__section-title">
                          <span>Atmosphere &amp; Fog</span>
                        </div>
                        <div className="map-editor__field">
                          <label className="map-editor__label">Sun Color &amp; Intensity</label>
                          <div className="map-editor__row">
                            <input
                              type="color"
                              aria-label="Sun color"
                              value={
                                Array.isArray(map?.atmosphere?.sunColor)
                                  ? `#${map.atmosphere.sunColor
                                      .map(c =>
                                        Math.round(Math.max(0, Math.min(1, c)) * 255)
                                          .toString(16)
                                          .padStart(2, '0')
                                      )
                                      .join('')}`
                                  : '#fff4db'
                              }
                              onChange={e => {
                                const hex = e.target.value.replace('#', '');
                                const rgb = [
                                  parseInt(hex.slice(0, 2), 16) / 255,
                                  parseInt(hex.slice(2, 4), 16) / 255,
                                  parseInt(hex.slice(4, 6), 16) / 255,
                                ];
                                setMap(prev => ({
                                  ...(prev || {}),
                                  atmosphere: { ...(prev?.atmosphere || {}), sunColor: rgb },
                                }));
                                setDirty(true);
                              }}
                            />
                            <InputNumber
                              min={0}
                              max={3}
                              step={0.1}
                              value={map?.atmosphere?.sunIntensity ?? 1.15}
                              onChange={v => {
                                setMap(prev => ({
                                  ...(prev || {}),
                                  atmosphere: {
                                    ...(prev?.atmosphere || {}),
                                    sunIntensity: Number(v) || 0,
                                  },
                                }));
                                setDirty(true);
                              }}
                              aria-label="Sun intensity"
                            />
                          </div>
                        </div>
                        <div className="map-editor__field">
                          <label className="map-editor__label">Sun Direction (X, Y, Z)</label>
                          <div className="map-editor__row">
                            {[0, 1, 2].map(axis => (
                              <InputNumber
                                key={axis}
                                step={0.1}
                                value={
                                  (Array.isArray(map?.atmosphere?.sunDirection)
                                    ? map.atmosphere.sunDirection[axis]
                                    : [0.45, -0.55, 0.7][axis]) ?? 0
                                }
                                onChange={v => {
                                  const cur = Array.isArray(map?.atmosphere?.sunDirection)
                                    ? [...map.atmosphere.sunDirection]
                                    : [0.45, -0.55, 0.7];
                                  cur[axis] = Number(v) || 0;
                                  setMap(prev => ({
                                    ...(prev || {}),
                                    atmosphere: { ...(prev?.atmosphere || {}), sunDirection: cur },
                                  }));
                                  setDirty(true);
                                }}
                                aria-label={`Sun direction axis ${axis}`}
                              />
                            ))}
                          </div>
                        </div>
                        <div className="map-editor__field">
                          <label className="map-editor__label">Fog Color &amp; Density</label>
                          <div className="map-editor__row">
                            <input
                              type="color"
                              aria-label="Fog color"
                              value={
                                Array.isArray(map?.atmosphere?.fogColor)
                                  ? `#${map.atmosphere.fogColor
                                      .map(c =>
                                        Math.round(Math.max(0, Math.min(1, c)) * 255)
                                          .toString(16)
                                          .padStart(2, '0')
                                      )
                                      .join('')}`
                                  : '#1e2838'
                              }
                              onChange={e => {
                                const hex = e.target.value.replace('#', '');
                                const rgb = [
                                  parseInt(hex.slice(0, 2), 16) / 255,
                                  parseInt(hex.slice(2, 4), 16) / 255,
                                  parseInt(hex.slice(4, 6), 16) / 255,
                                ];
                                setMap(prev => ({
                                  ...(prev || {}),
                                  atmosphere: { ...(prev?.atmosphere || {}), fogColor: rgb },
                                }));
                                setDirty(true);
                              }}
                            />
                            <InputNumber
                              min={0}
                              max={1}
                              step={0.05}
                              value={map?.atmosphere?.fogDensity ?? 0.35}
                              onChange={v => {
                                setMap(prev => ({
                                  ...(prev || {}),
                                  atmosphere: {
                                    ...(prev?.atmosphere || {}),
                                    fogDensity: Number(v) || 0,
                                  },
                                }));
                                setDirty(true);
                              }}
                              aria-label="Fog density"
                            />
                            <InputNumber
                              min={0}
                              max={2}
                              step={0.05}
                              value={map?.atmosphere?.fogHeightFalloff ?? 0.25}
                              onChange={v => {
                                setMap(prev => ({
                                  ...(prev || {}),
                                  atmosphere: {
                                    ...(prev?.atmosphere || {}),
                                    fogHeightFalloff: Number(v) || 0,
                                  },
                                }));
                                setDirty(true);
                              }}
                              aria-label="Fog height falloff"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Post-Processing Stack Overrides */}
                      <div className="map-editor__divider">
                        <div className="map-editor__section-title">
                          <span>Post-Processing (Map Override)</span>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                          {[
                            {
                              key: 'bloom',
                              label: 'Bloom',
                              defaults: { threshold: 0.78, intensity: 0.55 },
                            },
                            {
                              key: 'vignette',
                              label: 'Vignette',
                              defaults: { intensity: 0.35, radius: 0.65 },
                            },
                            {
                              key: 'chromaticAberration',
                              label: 'Chromatic',
                              defaults: { intensity: 0.004 },
                            },
                            {
                              key: 'crt',
                              label: 'CRT',
                              defaults: { curvature: 3.5, scanlineIntensity: 0.2 },
                            },
                          ].map(fx => (
                            <label key={fx.key} className="map-editor__toggle">
                              <input
                                type="checkbox"
                                checked={Boolean(map?.postProcessing?.[fx.key]?.enabled)}
                                onChange={e => {
                                  const checked = e.target.checked;
                                  setMap(prev => ({
                                    ...(prev || {}),
                                    postProcessing: {
                                      ...(prev?.postProcessing || {}),
                                      [fx.key]: {
                                        ...fx.defaults,
                                        ...(prev?.postProcessing?.[fx.key] || {}),
                                        enabled: checked,
                                      },
                                    },
                                  }));
                                  setDirty(true);
                                }}
                              />
                              {fx.label}
                            </label>
                          ))}
                        </div>
                      </div>

                      {/* Looping Ambient Particle Emitters */}
                      <div className="map-editor__divider">
                        <div className="map-editor__section-title">
                          <span>Particle Emitters ({(map?.emitters || []).length})</span>
                          <Button
                            size="sm"
                            appearance="ghost"
                            onClick={() => {
                              const cx = Math.floor((cells[0]?.length || 10) / 2);
                              const cy = Math.floor((cells.length || 10) / 2);
                              const nextEmitter = {
                                id: `emitter_${Date.now()}`,
                                preset: 'petals',
                                position: [cx, cy, 3],
                                pos: [cx, cy, 3],
                                rate: 4,
                                radius: 6,
                              };
                              setMap(prev => ({
                                ...(prev || {}),
                                emitters: [...(prev?.emitters || []), nextEmitter],
                              }));
                              setDirty(true);
                            }}
                          >
                            + Add
                          </Button>
                        </div>
                        <div className="map-editor__scroll-list">
                          {(map?.emitters || []).map((em, idx) => (
                            <div key={em.id || idx} className="map-editor__item-editor">
                              <div className="map-editor__row">
                                <select
                                  className="ps-input"
                                  value={em.preset || 'petals'}
                                  onChange={e => {
                                    const next = (map.emitters || []).map((it, i) =>
                                      i === idx ? { ...it, preset: e.target.value } : it
                                    );
                                    setMap(prev => ({ ...(prev || {}), emitters: next }));
                                    setDirty(true);
                                  }}
                                >
                                  {[
                                    'petals',
                                    'pollen',
                                    'fireflies',
                                    'embers',
                                    'fountain',
                                    'sparks',
                                    'water',
                                  ].map(p => (
                                    <option key={p} value={p}>
                                      {p}
                                    </option>
                                  ))}
                                </select>
                                <InputNumber
                                  min={1}
                                  max={60}
                                  value={em.rate ?? 4}
                                  onChange={v => {
                                    const next = (map.emitters || []).map((it, i) =>
                                      i === idx ? { ...it, rate: Number(v) || 1 } : it
                                    );
                                    setMap(prev => ({ ...(prev || {}), emitters: next }));
                                    setDirty(true);
                                  }}
                                  aria-label="Emitter rate"
                                />
                                <Button
                                  size="sm"
                                  appearance="primary"
                                  color="red"
                                  onClick={() => {
                                    const next = (map.emitters || []).filter((_, i) => i !== idx);
                                    setMap(prev => ({ ...(prev || {}), emitters: next }));
                                    setDirty(true);
                                  }}
                                >
                                  ×
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </ResizablePanel>
        )}

        <div className="map-editor__main">
          <div className="map-editor__toolbar-strip">
            <div className="map-editor__toolbar-group">
              <span
                className="map-editor__meta-pill"
                style={{ textTransform: 'capitalize', color: 'var(--color-brand-secondary)' }}
              >
                {editorMode === 'animatedTiles'
                  ? 'Animated'
                  : editorMode === 'attributes'
                    ? 'Cells'
                    : editorMode === 'triggers'
                      ? 'Logic'
                      : editorMode === 'skybox'
                        ? 'Sky & Mode'
                        : editorMode}
              </span>
              <span>
                {editorMode === 'tiles'
                  ? currentTool === 'select'
                    ? 'Click any entity or cell in the preview to inspect'
                    : 'Click/drag to paint · Alt+Click to inspect any entity'
                  : editorMode === 'sprites'
                    ? 'Click empty cell to add actor · click marker to edit scripts'
                    : editorMode === 'objects'
                      ? 'Click empty cell to place prop · click marker to edit behaviors'
                      : editorMode === 'portals'
                        ? 'Click cell to place doorway · click purple marker to link map'
                        : editorMode === 'lights'
                          ? 'Click cell to place light · click amber marker to tune color'
                          : editorMode === 'attributes'
                            ? 'Click any cell to edit walkability, geo panels & events'
                            : 'Edit map-wide settings in the left dock'}
              </span>
            </div>
            <div className="map-editor__toolbar-group">
              <button
                type="button"
                className={`map-segmented__btn map-segmented__btn--compact${leftPanelOpen ? ' is-active' : ''}`}
                onClick={() => setLeftPanelOpen(v => !v)}
                title="Toggle left tool panel"
              >
                {leftPanelOpen ? '◀ Tools' : '▶ Tools'}
              </button>
              <button
                type="button"
                className="map-segmented__btn map-segmented__btn--compact"
                onClick={() => setCameraPreset({ nonce: Date.now(), ...cameraSeed })}
                title="Recenter camera on map"
              >
                Recenter
              </button>
              <button
                type="button"
                className={`map-segmented__btn map-segmented__btn--compact${viewMode === '3D' ? ' is-active' : ''}`}
                onClick={() => {
                  setViewMode('3D');
                  setCameraPreset({ nonce: Date.now(), angleX: 0.65, angleY: 0.5, distance: 25 });
                }}
                title="Switch to 3D Isometric view"
              >
                3D Iso
              </button>
              <button
                type="button"
                className={`map-segmented__btn map-segmented__btn--compact${viewMode === '2D' ? ' is-active' : ''}`}
                onClick={() => setViewMode('2D')}
                title="Switch to 2D Top-Down view"
              >
                2D Top
              </button>
              <label className="map-editor__toggle" style={{ fontSize: 11 }}>
                <input type="checkbox" checked={showGrid} onChange={() => setShowGrid(v => !v)} />
                Grid
              </label>
              <label className="map-editor__toggle" style={{ fontSize: 11 }}>
                <input
                  type="checkbox"
                  checked={skyboxEnabled}
                  onChange={() => setSkyboxEnabled(v => !v)}
                />
                Skybox
              </label>
              <label className="map-editor__toggle" style={{ fontSize: 11 }}>
                <input
                  type="checkbox"
                  checked={lightsEnabled}
                  onChange={() => setLightsEnabled(v => !v)}
                />
                Lights
              </label>
              {activeInspectorNode && (
                <button
                  type="button"
                  className={`map-segmented__btn map-segmented__btn--compact${rightPanelOpen ? ' is-active' : ''}`}
                  onClick={() => setRightPanelOpen(v => !v)}
                  title="Toggle right inspector panel"
                >
                  Inspector
                </button>
              )}
              <span className="map-editor__statusbar-sep" />
              {LAYER_LEGEND.map(layer => (
                <span key={layer.key} className="map-editor__legend">
                  <span className="map-editor__legend-dot" style={{ background: layer.color }} />
                  {layer.label}
                </span>
              ))}
            </div>
          </div>

          <MapCanvas
            onRender={handleRender}
            onInit={handleWebGLInit}
            onCellClick={handleCellClick}
            onCellHover={handleCellHover}
            viewMode={viewMode}
            error={error}
            cells={cells}
            heights={heights}
            cameraSeed={cameraSeed}
            cameraPreset={cameraPreset}
            paintDragEnabled={
              editorMode === 'tiles' && ['paint', 'erase', 'height'].includes(currentTool)
            }
            showGrid={showGrid}
            onShowGridChange={setShowGrid}
            skyboxBackground={
              skyboxEnabled
                ? SKYBOX_PRESETS.find(p => p.id === (map?.skyboxShader || map?.skybox || 'cosmic'))
                    ?.bg || SKYBOX_PRESETS[0].bg
                : null
            }
          />

          <div className="map-editor__statusbar">
            <div className="map-editor__toolbar-group">
              <span>
                Hover: <strong>{hoveredCell ? `${hoveredCell.x}, ${hoveredCell.y}` : '—'}</strong>
              </span>
              <span className="map-editor__statusbar-sep" />
              <span>
                Tool: <strong>{currentTool}</strong>
              </span>
              <span className="map-editor__statusbar-sep" />
              <span>
                Brush: <strong>{editorMode === 'tiles' ? selectedTile || '—' : editorMode}</strong>
              </span>
              <span className="map-editor__statusbar-sep" />
              <span>Z {currentHeight}</span>
            </div>
            <div className="map-editor__toolbar-group">
              {isPainting && <span>Painting…</span>}
              {dirty ? (
                <span className="map-editor__dirty">Unsaved changes</span>
              ) : (
                <span>Saved</span>
              )}
            </div>
          </div>
        </div>

        {activeInspectorNode && rightPanelOpen && (
          <aside className="map-editor__inspector" aria-label="Map Contextual Inspector">
            {activeInspectorNode}
          </aside>
        )}
      </div>
    </div>
  );
}

function historyLengthLabel(len) {
  return Math.max(0, len - 1);
}

UnifiedMapEditor.propTypes = {
  content: PropTypes.oneOfType([PropTypes.string, PropTypes.object, PropTypes.array]),
  onSave: PropTypes.func,
  tileset: PropTypes.shape({
    name: PropTypes.string,
  }),
  geometry: PropTypes.object,
  tiles: PropTypes.object,
  textureAtlas: PropTypes.string,
  zip: PropTypes.shape({
    root: PropTypes.object,
    entries: PropTypes.func,
  }),
  entryName: PropTypes.string,
  documentPath: PropTypes.string,
  manifest: PropTypes.object,
  onOpenAsset: PropTypes.func,
  onCreateAsset: PropTypes.func,
  onTestScene: PropTypes.func,
  onNewNpc: PropTypes.func,
  onNewPortal: PropTypes.func,
  onRegisterUndoHandler: PropTypes.func,
};

export default UnifiedMapEditor;
