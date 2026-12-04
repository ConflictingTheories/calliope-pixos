/*
 * ---------------------------------------------------------------
 *        Pixospritz – Editor – Enhanced Map Editor
 * ---------------------------------------------------------------
 * Copyright (c) 2022‑2025  Kyle Derby MacInnis
 *
 * Advanced 3D map editor with WebGL rendering, height map support,
 * and full integration with tileset/geometry system. Features:
 * - 3D WebGL visualization with camera controls
 * - Paint/Erase/Pick tools
 * - Height map support
 * - Multi-layer editing
 * - Grid toggle
 * - Undo/Redo functionality
 */

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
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

const IDENTITY_4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

/** Unit cube (36 verts) used to draw placement markers/hover highlight. */
function buildUnitCube() {
  const s = 0.5;
  const faces = [
    // front (z+)
    [
      [-s, -s, s],
      [s, -s, s],
      [s, s, s],
      [-s, -s, s],
      [s, s, s],
      [-s, s, s],
    ],
    // back (z-)
    [
      [-s, s, -s],
      [s, s, -s],
      [s, -s, -s],
      [-s, s, -s],
      [s, -s, -s],
      [-s, -s, -s],
    ],
    // top (y+)
    [
      [-s, s, s],
      [s, s, s],
      [s, s, -s],
      [-s, s, s],
      [s, s, -s],
      [-s, s, -s],
    ],
    // bottom (y-)
    [
      [-s, -s, -s],
      [s, -s, -s],
      [s, -s, s],
      [-s, -s, -s],
      [s, -s, s],
      [-s, -s, s],
    ],
    // right (x+)
    [
      [s, -s, s],
      [s, -s, -s],
      [s, s, -s],
      [s, -s, s],
      [s, s, -s],
      [s, s, s],
    ],
    // left (x-)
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

/**
 * Enhanced MapEditor with 3D rendering
 */
function UnifiedMapEditor({
  content,
  onSave,
  tileset,
  geometry,
  tiles,
  textureAtlas,
  zip,
  entryName,
  documentPath,
}) {
  const { confirm, ConfirmDialog } = useConfirm();
  const toast = useToast();
  // Map state
  const [map, setMap] = useState(null);
  const [cells, setCells] = useState([]);
  const [heights, setHeights] = useState([]);

  // Available sprite/object types from package
  const [availableSprites, setAvailableSprites] = useState([]);
  const [availableObjects, setAvailableObjects] = useState([]);

  // New: Sprites, Objects, Triggers state
  const [sprites, setSprites] = useState([]);
  const [objects, setObjects] = useState([]);
  const [triggers, setTriggers] = useState({ selectTrigger: '', scripts: [] });
  const [lights, setLights] = useState([]);
  const [lightsEnabled, setLightsEnabled] = useState(true); // Preview lighting toggle (default ON)
  const [animatedTiles, setAnimatedTiles] = useState([]);

  // UI state
  const [selectedTile, setSelectedTile] = useState('FLOOR');
  const [currentHeight, setCurrentHeight] = useState(0);
  const [showGrid, setShowGrid] = useState(true);
  const [error, setError] = useState(null);
  const [viewMode, setViewMode] = useState('3D'); // '2D' or '3D'
  const [attributes, setAttributes] = useState([]);
  const [selectedCell, setSelectedCell] = useState(null);
  // Atlas image element used by the tile palette thumbnails.
  const [atlasImage, setAtlasImage] = useState(null);

  // Map state vs. saved state: drives the dirty indicator and prevents
  // silently dropping edits when the shell asks to save.
  const [dirty, setDirty] = useState(false);
  // Path of the document this editor is showing (used to match shell saves).
  const mapPathRef = useRef(null);

  // Explicit state machines (replacing scattered booleans/string enums)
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

  // Sprite/Object editing state
  const [selectedSprite, setSelectedSprite] = useState(null);
  const [spriteTypeInput, setSpriteTypeInput] = useState('');
  const [spriteIdInput, setSpriteIdInput] = useState('');
  const [spriteFacing, setSpriteFacing] = useState('Down');
  const [selectedObject, setSelectedObject] = useState(null);
  const [selectedLight, setSelectedLight] = useState(null);

  // Dialog state
  const [newMapWidth, setNewMapWidth] = useState(17);
  const [newMapHeight, setNewMapHeight] = useState(19);

  // History
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // WebGL state
  const glRef = useRef(null);
  // Natural pixel size of the loaded atlas (UV fallback when sheetSize is absent).
  const atlasSizeRef = useRef(null);

  // (P3-07) Stable camera seed for the memoized canvas. Negative pitch = the
  // camera sits below the horizon, giving the classic slightly-top-down look.
  const cameraSeed = useMemo(
    () => ({
      distance: 25,
      angleX: -0.55,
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

  // The map document path isn't a prop of this tool (the shell opens the
  // map.json tab); keep it best-effort for shell-save matching and labels.
  useEffect(() => {
    if (mapPathRef.current) return;
    mapPathRef.current = documentPath || content?.__path || entryName || null;
  }, [content, entryName, documentPath]);

  // Discover available sprite and object types from the package
  useEffect(() => {
    if (!zip) return;

    const spriteTypes = new Set();
    const objectTypes = new Set();

    try {
      // Get all entries from zip
      let entries = [];
      if (typeof zip.entries === 'function') {
        entries = Array.from(zip.entries());
      } else if (zip.root) {
        // Build entry list from root
        const buildList = (node, path = '', list = []) => {
          if (node.children) {
            node.children.forEach(child => {
              const fullPath = path ? `${path}/${child.name}` : child.name;
              if (!child.directory) {
                list.push({ name: child.name, fullName: fullPath });
              }
              buildList(child, fullPath, list);
            });
          }
          return list;
        };
        entries = buildList(zip.root);
      }

      // Filter sprite and object JSON files
      entries.forEach(entry => {
        const fullPath = entry.fullName || entry.name;

        // Skip macOS metadata
        if (fullPath.includes('__MACOSX') || fullPath.includes('/.')) return;

        if (fullPath.startsWith('sprites/') && fullPath.endsWith('.json')) {
          // Extract type path (e.g., "sprites/characters/male.json" -> "characters/male")
          const typePath = fullPath.replace('sprites/', '').replace('.json', '');

          // Categorize as object or sprite based on path
          if (typePath.startsWith('objects/') || typePath.startsWith('furniture/')) {
            objectTypes.add(typePath);
          } else {
            spriteTypes.add(typePath);
          }
        }
      });

      setAvailableSprites(Array.from(spriteTypes).sort());
      setAvailableObjects(Array.from(objectTypes).sort());

      debug('MapEditor3D', ' Discovered sprite types:', spriteTypes.size);
      debug('MapEditor3D', ' Discovered object types:', objectTypes.size);
    } catch (err) {
      console.error('[MapEditor3D] Failed to discover sprite/object types:', err);
    }
  }, [zip]);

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

      // Metadata must not carry the sidecar grids back into map.json: keep a
      // clean copy so save() preserves the three-file layout.
      if (parsedMap) {
        const { cells: _c, heights: _h, attributes: _a, ...metaOnly } = parsedMap;
        parsedMap = metaOnly;
      }

      setMap(parsedMap);
      setCells(parsedCells || []);

      // Load sprites if present
      if (parsedMap?.sprites && Array.isArray(parsedMap.sprites)) {
        setSprites(parsedMap.sprites);
      } else {
        setSprites([]);
      }

      // Load objects if present
      if (parsedMap?.objects && Array.isArray(parsedMap.objects)) {
        setObjects(parsedMap.objects);
      } else {
        setObjects([]);
      }

      // Load triggers if present
      const loadedTriggers = {
        selectTrigger: parsedMap?.selectTrigger || '',
        scripts: parsedMap?.scripts || [],
      };
      if (parsedMap) {
        setTriggers(loadedTriggers);
      }

      // Load lights if present (normalized so the lights panel always has the
      // fields it edits; extras the engine understands are preserved)
      const loadedLights = (
        parsedMap?.lights && Array.isArray(parsedMap.lights) ? parsedMap.lights : []
      ).map((light, idx) => normalizeLight(light, idx));
      setLights(loadedLights);

      // Load animated tiles if present
      if (parsedMap?.animatedTiles && Array.isArray(parsedMap.animatedTiles)) {
        setAnimatedTiles(parsedMap.animatedTiles);
      } else {
        setAnimatedTiles([]);
      }

      // Set map dimensions for resize dialog
      if (parsedCells && parsedCells.length > 0) {
        setNewMapWidth(parsedCells[0]?.length || 17);
        setNewMapHeight(parsedCells.length || 19);
      }

      // Initialize or load heights
      let currentHeights;
      if (parsedMap?.heights) {
        currentHeights = parsedMap.heights;
        setHeights(parsedMap.heights);
      } else if (parsedCells && parsedCells.length > 0) {
        // Create empty height map
        currentHeights = parsedCells.map(row => row.map(() => 0));
        setHeights(currentHeights);
      } else {
        currentHeights = [];
        setHeights([]);
      }

      // Initialize or load attributes
      let currentAttributes;
      if (parsedMap?.attributes) {
        currentAttributes = parsedMap.attributes;
        setAttributes(parsedMap.attributes);
      } else if (parsedCells && parsedCells.length > 0) {
        // Create empty attributes map
        currentAttributes = parsedCells.map(row => row.map(() => ({})));
        setAttributes(currentAttributes);
      } else {
        currentAttributes = [];
        setAttributes([]);
      }

      // Initialize history (snapshot placements explicitly: the state vars in
      // this closure may still hold the previous map's values on first load)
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

  // Load texture atlas
  useEffect(() => {
    if (!textureAtlas) {
      debug('MapEditor3D', ' No texture atlas provided');
      return;
    }

    if (!glRef.current) {
      debug('MapEditor3D', ' GL context not ready, waiting...');
      return;
    }

    debug('MapEditor3D', ' Loading texture atlas:', textureAtlas.substring(0, 50) + '...');
    const img = new Image();
    img.onload = () => {
      debug('MapEditor3D', ' Texture image loaded:', img.width, 'x', img.height);
      if (glRef.current) {
        const texture = createTextureFromImage(glRef.current, img);
        textureRef.current = texture;
        atlasSizeRef.current = [img.naturalWidth || img.width, img.naturalHeight || img.height];
        setAtlasImage(img);
        debug('MapEditor3D', ' WebGL texture created:', texture);

        // Verify texture was created successfully
        if (!texture) {
          console.error('[MapEditor3D] Failed to create WebGL texture object!');
        } else {
          debug('MapEditor3D', ' Texture successfully bound to textureRef');
        }
      } else {
        console.error('[MapEditor3D] GL context lost after image load!');
      }
    };
    img.onerror = e => {
      console.error('[MapEditor3D] Failed to load texture image:', e);
    };
    img.src = textureAtlas;
  }, [textureAtlas]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = e => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;

      switch (e.key.toLowerCase()) {
        case 'p':
          setTool(toolMachine, 'paint');
          paintToolChange(paintingMachine);
          break;
        case 'e':
          setTool(toolMachine, 'erase');
          paintToolChange(paintingMachine);
          break;
        case 'i':
          setTool(toolMachine, 'pick');
          paintToolChange(paintingMachine);
          break;
        case 'r':
          // Reset camera - would need to expose this from WebGL3DCanvas
          break;
        default:
          break;
      }
    };

    const handleMouseUp = () => {
      paintEnd(paintingMachine);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mouseup', handleMouseUp);

    // End any active painting stroke when leaving tiles mode
    const modeUnsub = editorModeMachine.on(() => {
      if (!editorModeMachine.matches('tiles')) {
        paintEnd(paintingMachine);
      }
    });

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mouseup', handleMouseUp);
      modeUnsub();
    };
  }, []);

  // Initialize WebGL program
  const handleWebGLInit = useCallback(
    gl => {
      debug('MapEditor3D', ' WebGL initialized');
      glRef.current = gl;

      // Create shader program
      const program = createProgram(gl, defaultVertexShader, defaultFragmentShader);
      if (program) {
        shaderProgramRef.current = program;
        debug('MapEditor3D', ' Shader program created');

        // If we already have a texture atlas, load it now
        if (textureAtlas && !textureRef.current) {
          debug('MapEditor3D', ' Texture atlas available, loading now...');
          const img = new Image();
          img.onload = () => {
            debug('MapEditor3D', ' Texture image loaded in init:', img.width, 'x', img.height);
            const texture = createTextureFromImage(gl, img);
            textureRef.current = texture;
            atlasSizeRef.current = [img.naturalWidth || img.width, img.naturalHeight || img.height];
            setAtlasImage(img);
            debug('MapEditor3D', ' WebGL texture created in init:', texture);
          };
          img.onerror = e => {
            console.error('[MapEditor3D] Failed to load texture in init:', e);
          };
          img.src = textureAtlas;
        }
      } else {
        console.error('[MapEditor3D] Failed to create shader program');
      }
    },
    [textureAtlas]
  );

  // Max map lights forwarded to the preview shader (matches uLights[16] in webgl-utils)
  const PREVIEW_MAX_LIGHTS = 16;

  // Uniform/attribute locations are resolved once per program, not per frame.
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
      uCameraPos: gl.getUniformLocation(program, 'uCameraPos'),
      aPosition: gl.getAttribLocation(program, 'aPosition'),
      aTexCoord: gl.getAttribLocation(program, 'aTexCoord'),
      aNormal: gl.getAttribLocation(program, 'aNormal'),
      uLightStructs,
    };
    programInfoRef.current = info;
    return info;
  }

  // Scratch buffers reused every frame (no per-frame allocation churn).
  const scratchRef = useRef({
    positions: new Float32Array(3 * 6 * 6),
    normals: new Float32Array(3 * 6 * 6),
    uvs: new Float32Array(2 * 6 * 6),
    buffers: null,
  });

  function ensureBuffers(gl, info) {
    const s = scratchRef.current;
    if (s.buffers) return s.buffers;
    s.buffers = {
      position: gl.createBuffer(),
      normal: gl.createBuffer(),
      uv: gl.createBuffer(),
    };
    return s.buffers;
  }

  // Setup per-frame buffers; drawn with TRIANGLES and a per-vertex stride.
  function bindTriangleBuffers(gl, info, positions, normals, uvs) {
    const buffers = ensureBuffers(gl, info);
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

  const WHITE = [1, 1, 1];

  // Render callback for WebGL3DCanvas.
  // Draw order: tile layers (opaque) -> placement markers -> hovered cell.
  const handleRender = useCallback(
    (gl, projectionMatrix, viewMatrix, camera, showGridFlag, cameraPos) => {
      if (!shaderProgramRef.current || !cells.length) return;

      const program = shaderProgramRef.current;
      gl.useProgram(program);
      const info = getProgramInfo(gl, program);

      gl.uniformMatrix4fv(info.uProjectionMatrix, false, projectionMatrix);
      gl.uniform1i(info.uShowGrid, showGridFlag ? 1 : 0);
      // The whole map shares one model view matrix; per-tile translation is
      // baked into the vertex positions (see emitTile) to avoid streaming
      // textures/UVs, which silently breaks multi-buffer meshes.
      gl.uniformMatrix4fv(info.uModelViewMatrix, false, viewMatrix);
      gl.uniformMatrix4fv(info.uModelMatrix, false, IDENTITY_4);
      gl.uniform1i(info.uUseLights, lightsEnabled ? 1 : 0);
      if (cameraPos) gl.uniform3f(info.uCameraPos, cameraPos[0], cameraPos[1], cameraPos[2]);

      // Forward map lights to the shader (colors normalized; respect enabled).
      for (let i = 0; i < PREVIEW_MAX_LIGHTS; i++) {
        const light = lights[i];
        const loc = info.uLightStructs[i];
        if (light) {
          const pos = Array.isArray(light.pos) ? light.pos : [0, 0, 0];
          const color = Array.isArray(light.color) ? light.color : [255, 255, 255];
          gl.uniform1f(loc.enabled, light.enabled !== false ? 1 : 0);
          gl.uniform3f(loc.position, pos[0] ?? 0, pos[1] ?? 0, pos[2] ?? 0);
          gl.uniform3f(
            loc.color,
            (color[0] ?? 255) / 255,
            (color[1] ?? 255) / 255,
            (color[2] ?? 255) / 255
          );
          gl.uniform1f(loc.density, typeof light.density === 'number' ? light.density : 1);
        } else {
          // Uniforms persist across frames — every unused slot must be off.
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

      // 1) Tile geometry — every layer of every non-empty cell in one draw.
      const scratch = scratchRef.current;
      const maxVerts = cells.length * (cells[0]?.length || 0) * 3 * 4;
      if (scratch.positions.length < maxVerts * 3) {
        scratch.positions = new Float32Array(maxVerts * 3);
        scratch.normals = new Float32Array(maxVerts * 3);
        scratch.uvs = new Float32Array(maxVerts * 2);
      }
      scratchRef.current.vertexCount = 0;

      for (let y = 0; y < cells.length; y++) {
        for (let x = 0; x < cells[y].length; x++) {
          const tileType = cells[y][x];
          if (!tileType || tileType === 'EMPTY') continue;
          emitTile(x, y, tileType, heights[y]?.[x] || 0);
        }
      }

      const vertexCount = scratchRef.current.vertexCount;

      if (vertexCount > 0) {
        bindTriangleBuffers(
          gl,
          info,
          scratch.positions.subarray(0, vertexCount * 3),
          scratch.normals.subarray(0, vertexCount * 3),
          scratch.uvs.subarray(0, vertexCount * 2)
        );
        gl.uniform1i(info.uIsHovered, 0);
        gl.uniform1i(info.uUseTexture, hasTexture ? 1 : 0);
        if (hasTexture) gl.uniform3f(info.uColor, 1, 1, 1);
        else gl.uniform3f(info.uColor, 0.62, 0.62, 0.66);
        gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
      }

      // 2) Hovered cell outline — a translucent slab on top of the tile.
      gl.uniform1i(info.uIsHovered, 0);
      if (hoveredCell && inBounds(cells, hoveredCell.x, hoveredCell.y)) {
        const hz = heights[hoveredCell.y]?.[hoveredCell.x] || 0;
        renderMarker(gl, info, [hoveredCell.x, hoveredCell.y, hz + 0.02], [0.31, 0.76, 0.97], {
          size: 0.98,
          height: 0.05,
        });
      }

      // 3) Placement markers.
      gl.uniform1i(info.uUseLights, lightsEnabled ? 1 : 0);

      sprites.forEach(sprite => renderMarker(gl, info, sprite.pos, [0.37, 0.83, 0.55]));
      objects.forEach(obj => renderMarker(gl, info, obj.pos, [0.42, 0.66, 1.0]));
      animatedTiles.forEach(tile => renderMarker(gl, info, tile.pos, [0.91, 0.78, 0.35]));
      lights.forEach(light =>
        renderMarker(
          gl,
          info,
          Array.isArray(light.pos) ? light.pos : [0, 0, 0],
          light.enabled !== false ? [1.0, 0.72, 0.42] : [0.4, 0.4, 0.44]
        )
      );
    },
    [
      cells,
      heights,
      hoveredCell,
      tiles,
      geometry,
      tileset,
      sprites,
      objects,
      animatedTiles,
      lights,
      lightsEnabled,
    ]
  );

  const MARKER_CUBE = buildUnitCube();

  // Append one tile's geometry into the scratch buffers.
  function emitTile(x, y, tileType, cellHeight) {
    const tileData = tiles?.[tileType];
    if (!tileData || !Array.isArray(tileData)) return;
    const scratch = scratchRef.current;

    for (let i = 0; i < tileData.length; i += 3) {
      const geometryName = tileData[i];
      const textureName = tileData[i + 1];
      const heightOffset = cellHeight + (tileData[i + 2] || 0);
      const geom = geometry?.[geometryName];
      if (!geom || !Array.isArray(geom.vertices)) continue;

      const uv = textureName
        ? textureCellUV(tileset, textureName, { imageSize: atlasSizeRef.current })
        : null;

      for (let t = 0; t < geom.vertices.length; t++) {
        const tri = geom.vertices[t];
        const texTri = geom.surfaces?.[t] || [
          [0, 0],
          [1, 0],
          [1, 1],
        ];

        // Face normal
        const v1 = [tri[1][0] - tri[0][0], tri[1][1] - tri[0][1], tri[1][2] - tri[0][2]];
        const v2 = [tri[2][0] - tri[0][0], tri[2][1] - tri[0][1], tri[2][2] - tri[0][2]];
        let nx = v1[1] * v2[2] - v1[2] * v2[1];
        let ny = v1[2] * v2[0] - v1[0] * v2[2];
        let nz = v1[0] * v2[1] - v1[1] * v2[0];
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len;
        ny /= len;
        nz /= len;

        for (let j = 0; j < 3; j++) {
          const vi = scratchRef.current.vertexCount++;
          scratch.positions[vi * 3] = tri[j][0] + x;
          scratch.positions[vi * 3 + 1] = tri[j][1] + y;
          scratch.positions[vi * 3 + 2] = tri[j][2] + heightOffset;
          scratch.normals[vi * 3] = nx;
          scratch.normals[vi * 3 + 1] = ny;
          scratch.normals[vi * 3 + 2] = nz;

          if (uv) {
            const [su, sv] = texTri[j];
            scratch.uvs[vi * 2] = uv.u0 + (uv.u1 - uv.u0) * su;
            scratch.uvs[vi * 2 + 1] = uv.v0 + (uv.v1 - uv.v0) * sv;
          } else {
            scratch.uvs[vi * 2] = texTri[j][0];
            scratch.uvs[vi * 2 + 1] = texTri[j][1];
          }
        }
      }
    }
  }

  // Unit cube used for placement markers (centered on origin).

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

  // Handle cell hover for highlighting
  const handleCellHover = useCallback(
    (screenX, screenY, camera, event) => {
      if (!cells.length) return;

      const cellCoords = screenToCell(screenX, screenY, camera, glRef.current?.canvas);
      setHoveredCell(cellCoords);

      // Drag painting: once a stroke has started (click), every hovered cell
      // along the path is filled with Bresenham interpolation. No modifier is
      // needed — the tool (paint/erase) and the mouse button decide.
      if (editorModeMachine.matches('tiles') && paintingMachine.matches('painting') && cellCoords) {
        const { x, y } = cellCoords;
        if (!lastPaintedCell || lastPaintedCell.x !== x || lastPaintedCell.y !== y) {
          const isErase = currentTool === 'erase' || event?.buttons === 2;
          if (isErase) {
            if (lastPaintedCell) eraseLine(lastPaintedCell.x, lastPaintedCell.y, x, y);
            else eraseCell(x, y);
          } else if (lastPaintedCell) {
            paintLine(lastPaintedCell.x, lastPaintedCell.y, x, y);
          } else {
            paintCell(x, y);
          }
          paintMove(paintingMachine, { x, y });
        }
      }
    },
    [
      cells,
      paintingMachine,
      lastPaintedCell,
      selectedTile,
      currentHeight,
      currentTool,
      editorModeMachine,
      toolMachine,
    ]
  );

  // Handle cell click for editing
  const handleCellClick = useCallback(
    (screenX, screenY, camera, event) => {
      if (!cells.length) return;

      debug('MapEditor3D', ' Cell click:', {
        shiftKey: event.shiftKey,
        button: event.button,
        type: event.type,
        currentTool,
        editorMode,
      });

      const cellCoords = screenToCell(screenX, screenY, camera, glRef.current?.canvas);
      if (!cellCoords) {
        debug('MapEditor3D', ' No cell coords found');
        return;
      }

      const { x, y } = cellCoords;
      debug(
        'MapEditor3D',
        ' Cell coords:',
        x,
        y,
        'tile:',
        cells[y]?.[x],
        'editorMode:',
        editorMode
      );

      // Handle different editor modes - each mode is completely separate
      if (editorModeMachine.matches('sprites')) {
        if (event.type === 'click' && event.button === 0) {
          debug('MapEditor3D', ' Placing sprite at:', x, y);
          addSprite(x, y);
        }
        return; // Don't process any other actions in sprite mode
      }

      if (editorModeMachine.matches('objects')) {
        if (event.type === 'click' && event.button === 0) {
          debug('MapEditor3D', ' Placing object at:', x, y);
          addObject(x, y);
        }
        return; // Don't process any other actions in object mode
      }

      if (editorModeMachine.matches('animatedTiles')) {
        if (event.type === 'click' && event.button === 0) {
          debug('MapEditor3D', ' Placing animated tile at:', x, y);
          addAnimatedTile(x, y);
        }
        return; // Don't process any other actions in animated tile mode
      }

      // Attributes mode - select the clicked cell so its attributes can be
      // edited in the Cell Attributes panel
      if (editorModeMachine.matches('attributes')) {
        if (event.type === 'click' && event.button === 0) {
          debug('MapEditor3D', ' Selecting cell for attributes:', x, y);
          setSelectedCell({ x, y });
        }
        return; // Don't process any other actions in attributes mode
      }

      // Lights mode - place a new light at the clicked cell
      if (editorModeMachine.matches('lights')) {
        if (event.type === 'click' && event.button === 0) {
          debug('MapEditor3D', ' Placing light at:', x, y);
          addLight(x, y);
        }
        return; // Don't process any other actions in lights mode
      }

      // Tile mode - handle paint/erase/pick tools. Left click acts; right
      // click is the secondary action (erase while painting, otherwise pick)
      // so a mistake is one click away without changing tools.
      if (editorModeMachine.matches('tiles')) {
        const isLeft = event.button === 0;
        const isRight = event.button === 2 || event.type === 'contextmenu';
        if (currentTool === 'pick' || (isRight && currentTool !== 'erase')) {
          pickCell(x, y);
        } else if (currentTool === 'erase') {
          eraseCell(x, y);
          paintStart(paintingMachine, { x, y });
        } else if (currentTool === 'paint' && isLeft) {
          paintCell(x, y);
          paintStart(paintingMachine, { x, y });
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
      spriteIdInput,
      spriteFacing,
      toolMachine,
      paintingMachine,
    ]
  );

  // Convert screen coordinates to cell coordinates.
  // The 2D view is a top-down orthographic map (lookAt with +Z up); the 3D
  // view is the Y-up perspective camera in WebGL3DCanvas. Picking mirrors
  // buildCameraMatrices exactly (aspect from the canvas' CSS box, same basis
  // vectors, no sign flips) or clicks land on the wrong cell.
  function screenToCell(screenX, screenY, camera, canvas) {
    if (!cells || cells.length === 0) return null;

    const rect = canvas.getBoundingClientRect
      ? canvas.getBoundingClientRect()
      : { width: canvas.width, height: canvas.height };
    const cssWidth = rect.width || canvas.width;
    const cssHeight = rect.height || canvas.height;
    if (!cssWidth || !cssHeight) return null;

    // Normalised device coordinates (+X right, +Y up).
    const normX = (screenX / cssWidth) * 2 - 1;
    const normY = 1 - (screenY / cssHeight) * 2;
    const aspect = cssWidth / cssHeight;

    if (viewMode === '2D') {
      // Camera looks straight down at (centerX, centerY) with up = +Y, so
      // the visible half-height is distance/2 and the half-width scales by
      // aspect. Screen-right is +X, screen-up is +Y.
      const halfH = camera.distance * 0.5;
      const hitX = camera.centerX + normX * halfH * aspect;
      const hitY = camera.centerY + normY * halfH;
      const cellX = Math.floor(hitX);
      const cellY = Math.floor(hitY);
      if (cellX >= 0 && cellX < cells[0].length && cellY >= 0 && cellY < cells.length) {
        return { x: cellX, y: cellY };
      }
      return null;
    }

    // 3D: derive the exact same camera basis WebGL3DCanvas renders with.
    // Eye orbits a Y-up sphere: angleY = yaw, angleX = pitch (positive = the
    // camera is above the target).
    const camX =
      camera.centerX + camera.distance * Math.cos(camera.angleX) * Math.cos(camera.angleY);
    const camY =
      camera.centerY + camera.distance * Math.cos(camera.angleX) * Math.sin(camera.angleY);
    const camZ = camera.centerZ + camera.distance * Math.sin(camera.angleX);

    // forward = normalize(target - eye)
    const viewDirX = camera.centerX - camX;
    const viewDirY = camera.centerY - camY;
    const viewDirZ = camera.centerZ - camZ;
    const viewLen = Math.sqrt(viewDirX ** 2 + viewDirY ** 2 + viewDirZ ** 2) || 1;
    const fX = viewDirX / viewLen;
    const fY = viewDirY / viewLen;
    const fZ = viewDirZ / viewLen;

    // right = normalize(cross(forward, worldUp=[0,0,1]))
    let rightX = fY;
    let rightY = -fX;
    let rightZ = 0;
    const rightLen = Math.hypot(rightX, rightY, rightZ) || 1;
    rightX /= rightLen;
    rightY /= rightLen;
    rightZ /= rightLen;

    // up = cross(right, forward)
    const upX = rightY * fZ - rightZ * fY;
    const upY = rightZ * fX - rightX * fZ;
    const upZ = rightX * fY - rightY * fX;

    // Ray from the eye through the picked pixel.
    const fov = Math.PI / 4;
    const tanFov = Math.tan(fov / 2);
    const rayDirX = fX + rightX * normX * tanFov * aspect + upX * normY * tanFov;
    const rayDirY = fY + rightY * normX * tanFov * aspect + upY * normY * tanFov;
    const rayDirZ = fZ + rightZ * normX * tanFov * aspect + upZ * normY * tanFov;

    // Intersect with the z=0 ground plane.
    if (Math.abs(rayDirZ) < 0.0001) return null;
    const t = -camZ / rayDirZ;
    if (t < 0) return null;

    const cellX = Math.floor(camX + t * rayDirX);
    const cellY = Math.floor(camY + t * rayDirY);

    if (cellX >= 0 && cellX < cells[0].length && cellY >= 0 && cellY < cells.length) {
      return { x: cellX, y: cellY };
    }

    return null;
  }

  // Paint cell
  function paintCell(x, y) {
    const newCells = cells.map((row, rowIdx) =>
      row.map((cell, colIdx) => (rowIdx === y && colIdx === x ? selectedTile : cell))
    );
    const newHeights = heights.map((row, rowIdx) =>
      row.map((h, colIdx) => (rowIdx === y && colIdx === x ? currentHeight : h))
    );
    const newAttributes = attributes.map((row, rowIdx) =>
      row.map((attr, colIdx) => (rowIdx === y && colIdx === x ? {} : attr))
    );
    setCells(newCells);
    setHeights(newHeights);
    setAttributes(newAttributes);
    pushHistory(newCells, newHeights, newAttributes);
  }

  // Bresenham line interpolation for smooth drag painting
  function paintLine(x0, y0, x1, y1) {
    const cellsToPaint = [];
    let dx = Math.abs(x1 - x0);
    let dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    let x = x0,
      y = y0;
    while (true) {
      cellsToPaint.push([x, y]);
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
    // Batch paint all cells in the line
    const newCells = cells.map(row => [...row]);
    const newHeights = heights.map(row => [...row]);
    const newAttributes = attributes.map(row => row.map(a => ({ ...a })));
    cellsToPaint.forEach(([cx, cy]) => {
      if (cy >= 0 && cy < newCells.length && cx >= 0 && cx < newCells[0].length) {
        newCells[cy][cx] = selectedTile;
        newHeights[cy][cx] = currentHeight;
        newAttributes[cy][cx] = {};
      }
    });
    setCells(newCells);
    setHeights(newHeights);
    setAttributes(newAttributes);
    pushHistory(newCells, newHeights, newAttributes);
  }

  // Bresenham path between two cells, inclusive.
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

  // Erase along a stroke (same interpolation as paintLine).
  function eraseLine(x0, y0, x1, y1) {
    const newCells = cells.map(row => [...row]);
    const newHeights = heights.map(row => [...row]);
    const newAttributes = attributes.map(row => row.map(a => ({ ...a })));
    for (const [cx, cy] of lineCells(x0, y0, x1, y1)) {
      if (inBounds(newCells, cx, cy)) {
        newCells[cy][cx] = 'EMPTY';
        newHeights[cy][cx] = 0;
        newAttributes[cy][cx] = {};
      }
    }
    setCells(newCells);
    setHeights(newHeights);
    setAttributes(newAttributes);
    pushHistory(newCells, newHeights, newAttributes);
  }

  // Erase cell
  function eraseCell(x, y) {
    const newCells = cells.map((row, rowIdx) =>
      row.map((cell, colIdx) => (rowIdx === y && colIdx === x ? 'EMPTY' : cell))
    );
    const newHeights = heights.map((row, rowIdx) =>
      row.map((h, colIdx) => (rowIdx === y && colIdx === x ? 0 : h))
    );
    const newAttributes = attributes.map((row, rowIdx) =>
      row.map((attr, colIdx) => (rowIdx === y && colIdx === x ? {} : attr))
    );
    setCells(newCells);
    setHeights(newHeights);
    setAttributes(newAttributes);
    pushHistory(newCells, newHeights, newAttributes);
  }

  // Pick cell
  function pickCell(x, y) {
    const pickedTile = cells[y]?.[x];
    if (pickedTile && pickedTile !== 'EMPTY') {
      setSelectedTile(pickedTile);
      setCurrentHeight(heights[y]?.[x] || 0);
      setSelectedCell({ x, y });
    }
  }

  // Resize map
  function resizeMap(width, height) {
    const newCells = [];
    const newHeights = [];
    const newAttributes = [];

    for (let y = 0; y < height; y++) {
      const row = [];
      const heightRow = [];
      const attrRow = [];
      for (let x = 0; x < width; x++) {
        // Copy existing data if within bounds, otherwise use EMPTY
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

    // Update map bounds
    if (map) {
      setMap({ ...map, bounds: [0, 0, width, height] });
    }
  }

  // Clear map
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

  // History management
  // Optional `extras` snapshots placement state (sprites, objects, animated
  // tiles, triggers, lights). When omitted, the current state is used, so
  // tile-only call sites keep working unchanged.
  function pushHistory(newCells, newHeights, newAttributes, extras = {}) {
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
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push(snapshot);
    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
    setDirty(true);
  }

  // Snapshots taken before placements were tracked may lack those fields;
  // keep the current placement state for anything a snapshot does not carry.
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
    if (historyIndex > 0) {
      restoreSnapshot(history[historyIndex - 1]);
      setHistoryIndex(historyIndex - 1);
    }
  }

  function redo() {
    if (historyIndex < history.length - 1) {
      restoreSnapshot(history[historyIndex + 1]);
      setHistoryIndex(historyIndex + 1);
    }
  }

  // Save
  async function handleSave() {
    // Resolve through the shared save-document builder: keeps `cells` and
    // `heights` top-level so the shell writes them as sidecars.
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
        // Only clear the dirty flag once the host confirms the write — a
        // failed save must keep the unsaved-changes indicator honest.
        setDirty(false);
      } catch (err) {
        toast.error(err?.message ? `Save failed: ${err.message}` : 'Save failed', {
          title: 'Map save failed',
        });
      }
    }
  }

  // (UX) Universal save: the shell dispatches 'px:shell-save' with the active
  // tab id. Map tabs had no listener, so Ctrl+S did nothing on a map.
  useEffect(() => {
    const onShellSave = event => {
      if (event?.detail?.tabId && event.detail.tabId !== mapPathRef.current) return;
      handleSave();
    };
    document.addEventListener('px:shell-save', onShellSave);
    return () => document.removeEventListener('px:shell-save', onShellSave);
  });

  // Add sprite to map
  function addSprite(x, y) {
    if (!spriteTypeInput || !spriteIdInput) {
      toast.warning('Please enter both Sprite ID and Type', { title: 'Missing fields' });
      return;
    }

    const newSprite = {
      id: spriteIdInput,
      type: spriteTypeInput,
      pos: [x, y, currentHeight],
      facing: spriteFacing,
    };

    const newSprites = [...sprites, newSprite];
    setSprites(newSprites);
    pushHistory(cells, heights, attributes, { sprites: newSprites });
    toast.success(`Sprite "${spriteIdInput}" added at [${x}, ${y}, ${currentHeight}]`);
  }

  // Remove sprite
  function removeSprite(index) {
    const newSprites = sprites.filter((_, i) => i !== index);
    setSprites(newSprites);
    setSelectedSprite(null);
    pushHistory(cells, heights, attributes, { sprites: newSprites });
  }

  // Update sprite
  function updateSprite(index, updates) {
    const newSprites = [...sprites];
    newSprites[index] = { ...newSprites[index], ...updates };
    setSprites(newSprites);
    pushHistory(cells, heights, attributes, { sprites: newSprites });
  }

  // Add object to map
  function addObject(x, y) {
    if (!spriteTypeInput || !spriteIdInput) {
      toast.warning('Please enter both Object ID and Type', { title: 'Missing fields' });
      return;
    }

    const newObject = {
      id: spriteIdInput,
      type: spriteTypeInput,
      pos: [x, y, currentHeight],
      facing: spriteFacing,
    };

    const newObjects = [...objects, newObject];
    setObjects(newObjects);
    pushHistory(cells, heights, attributes, { objects: newObjects });
    toast.success(`Object "${spriteIdInput}" added at [${x}, ${y}, ${currentHeight}]`);
  }

  // Remove object
  function removeObject(index) {
    const newObjects = objects.filter((_, i) => i !== index);
    setObjects(newObjects);
    setSelectedObject(null);
    pushHistory(cells, heights, attributes, { objects: newObjects });
  }

  // Update object
  function updateObject(index, updates) {
    const newObjects = [...objects];
    newObjects[index] = { ...newObjects[index], ...updates };
    setObjects(newObjects);
    pushHistory(cells, heights, attributes, { objects: newObjects });
  }

  // Add animated tile
  function addAnimatedTile(x, y) {
    if (!spriteTypeInput) {
      toast.warning('Please enter the Sprite Type for the animated tile', {
        title: 'Missing fields',
      });
      return;
    }

    const newAnimatedTile = {
      type: spriteTypeInput,
      pos: [x, y, currentHeight],
    };

    const newTiles = [...animatedTiles, newAnimatedTile];
    setAnimatedTiles(newTiles);
    pushHistory(cells, heights, attributes, { animatedTiles: newTiles });
    toast.success(`Animated tile added at [${x}, ${y}, ${currentHeight}]`);
  }

  // Remove animated tile
  function removeAnimatedTile(index) {
    const newTiles = animatedTiles.filter((_, i) => i !== index);
    setAnimatedTiles(newTiles);
    pushHistory(cells, heights, attributes, { animatedTiles: newTiles });
  }

  // Light helpers (normalizeLight / rgbToHex / hexToRgb) are imported from the
  // map document model so the editor and the project tools agree on shape.

  // Add light to map at the given cell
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
    pushHistory(cells, heights, attributes, { lights: newLights });
    toast.success(`Light "${newLight.id}" added at [${x}, ${y}, ${currentHeight}]`);
  }

  // Remove light
  function removeLight(index) {
    const newLights = lights.filter((_, i) => i !== index);
    setLights(newLights);
    setSelectedLight(null);
    pushHistory(cells, heights, attributes, { lights: newLights });
  }

  // Update light
  function updateLight(index, updates) {
    const newLights = [...lights];
    newLights[index] = { ...newLights[index], ...updates };
    setLights(newLights);
    pushHistory(cells, heights, attributes, { lights: newLights });
  }

  // Available tiles for the palette (sorted for a stable grid).
  const tileOptions = useMemo(
    () =>
      tiles
        ? Object.keys(tiles)
            .sort()
            .map(key => ({ label: key, value: key }))
        : [],
    [tiles]
  );

  // Recovery states — a map with no grid, or whose tileset failed to load,
  // gets a clear card instead of a blank canvas.
  if (!cells.length) {
    return (
      <div className="map-editor__empty">
        <div className="map-editor__empty-card">
          <h3>No map data</h3>
          This document has no tile grid. Open <code>maps/&lt;id&gt;/map.json</code> alongside its{' '}
          <code>cells.json</code> sidecar.
        </div>
      </div>
    );
  }

  if (!tiles || Object.keys(tiles).length === 0) {
    return (
      <div className="map-editor__empty">
        <div className="map-editor__empty-card">
          <h3>Tileset not loaded</h3>
          The map references tileset <code>{map?.tileset || 'unknown'}</code>, but its tiles or
          geometry could not be found. Check that{' '}
          {<code>tilesets/{map?.tileset || '<name>'}/tileset.json</code>} exists and references a
          valid <code>src</code> atlas.
          <p className="map-editor__hint">
            Grid is {cells[0]?.length || 0}×{cells.length} cells.
          </p>
        </div>
      </div>
    );
  }

  // Inline editor for a placed item (sprite / object / light).
  const renderItemEditor = (item, idx, updateFn, kind) => {
    const pos = Array.isArray(item.pos) ? item.pos : [0, 0, 0];
    const setPosAxis = (axis, value) => {
      const nextPos = [...pos];
      nextPos[axis] = value;
      updateFn(idx, { pos: nextPos });
    };
    return (
      <div className="map-editor__item-editor">
        <div className="map-editor__field">
          <label className="map-editor__label">ID</label>
          <Input value={item.id || ''} onChange={e => updateFn(idx, { id: e.target.value })} />
        </div>
        <div className="map-editor__field">
          <label className="map-editor__label">Type</label>
          <Input value={item.type || ''} onChange={e => updateFn(idx, { type: e.target.value })} />
        </div>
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
        </div>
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
      </div>
    );
  };

  // Compact, consistent list row for a placed item.
  const renderPlacedItem = (item, idx, opts) => {
    const selected = opts.selected === idx;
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
        {selected && opts.editor}
      </div>
    );
  };

  const placedSprites = sprites;
  const placedObjects = objects;
  const placementList = editorMode === 'sprites' ? placedSprites : placedObjects;
  const placementUpdate = editorMode === 'sprites' ? updateSprite : updateObject;
  const placementSelected = editorMode === 'sprites' ? selectedSprite : selectedObject;
  const placementSetSelected = editorMode === 'sprites' ? setSelectedSprite : setSelectedObject;
  const placementRemove = editorMode === 'sprites' ? removeSprite : removeObject;

  return (
    <div className="map-editor">
      <ConfirmDialog />
      <ResizablePanel
        id="map-editor-sidebar"
        initialWidth={320}
        minWidth={260}
        maxWidth={560}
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
            onUndo={undo}
            onRedo={redo}
            canUndo={historyIndex > 0}
            canRedo={historyIndex < history.length - 1}
            historyIndex={historyIndex}
            historyLength={history.length}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            onSave={handleSave}
            onInspectTile={name => setSelectedTile(name)}
            dirty={dirty}
          />

          <MapModeTabs
            editorMode={editorMode}
            onSelectMode={mode => setEditorMode(editorModeMachine, mode)}
            cells={cells}
            sprites={sprites}
            objects={objects}
            animatedTiles={animatedTiles}
            lights={lights}
            scriptCount={triggers.scripts.length}
          />

          <div id="map-mode-panel" role="tabpanel" aria-labelledby={`map-mode-${editorMode}`}>
            {editorMode === 'tiles' && (
              <div className="map-editor__panel">
                <div className="map-editor__panel-header">
                  <span>Grid</span>
                </div>
                <div className="map-editor__panel-body">
                  <div className="map-editor__row">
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
                    <span className="map-editor__hint">
                      Current: {cells[0]?.length || 0} × {cells.length}. Resizing keeps existing
                      cells.
                    </span>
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
                      Click a cell on the map to place. The <strong>brush height</strong> sets the Z
                      position.
                    </span>
                  </div>

                  <div className="map-editor__field">
                    <label className="map-editor__label" htmlFor="placement-id">
                      ID
                    </label>
                    <Input
                      id="placement-id"
                      value={spriteIdInput}
                      onChange={e => setSpriteIdInput(e.target.value)}
                      placeholder="e.g. avatar, chest1"
                    />
                    {spriteIdInput && placementList.some(item => item.id === spriteIdInput) && (
                      <span className="map-editor__warning-banner">
                        An item with ID “{spriteIdInput}” already exists on this map.
                      </span>
                    )}
                  </div>

                  <div className="map-editor__field">
                    <label className="map-editor__label" htmlFor="placement-type">
                      Type
                    </label>
                    {(editorMode === 'sprites' ? availableSprites : availableObjects).length > 0 ? (
                      <SelectPicker
                        data={(editorMode === 'sprites' ? availableSprites : availableObjects).map(
                          type => ({ value: type, label: type })
                        )}
                        value={spriteTypeInput}
                        onChange={v => setSpriteTypeInput(v)}
                        cleanable={false}
                        block
                      />
                    ) : (
                      <Input
                        id="placement-type"
                        value={spriteTypeInput}
                        onChange={e => setSpriteTypeInput(e.target.value)}
                        placeholder="e.g. characters/male, furniture/chest"
                      />
                    )}
                    <span className="map-editor__hint">
                      {(editorMode === 'sprites' ? availableSprites : availableObjects).length > 0
                        ? 'Types discovered from sprites/*.json in the package.'
                        : 'No types found in the package — enter a path manually.'}
                    </span>
                  </div>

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
                    <div className="map-editor__scroll-list">
                      {placementList.map((item, idx) =>
                        renderPlacedItem(item, idx, {
                          selected: placementSelected,
                          swatch: editorMode === 'sprites' ? '#5fd38d' : '#6aa9ff',
                          title: item.id,
                          meta: `${item.type} · [${(item.pos || []).join(', ')}] · ${item.facing || 'Down'}`,
                          onToggle: placementSetSelected,
                          onRemove: () => placementRemove(idx),
                          editor: renderItemEditor(item, idx, placementUpdate, editorMode),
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

            {editorMode === 'animatedTiles' && (
              <div className="map-editor__panel">
                <div className="map-editor__panel-header">
                  <span>Animated tiles</span>
                </div>
                <div className="map-editor__panel-body">
                  <div className="map-editor__info-banner">
                    <span>Click a cell to place an animated sprite (fire, water, fixtures).</span>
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
                        onChange={e => setSpriteTypeInput(e.target.value)}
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
                    Add at center
                  </Button>
                </div>
                <div className="map-editor__panel-body">
                  <div className="map-editor__info-banner">
                    <span>
                      Click a cell to place a light; select one to edit color and intensity.
                    </span>
                  </div>
                  <div className="map-editor__scroll-list">
                    {lights.map((light, idx) =>
                      renderPlacedItem(light, idx, {
                        swatch: rgbToHex(light.color),
                        title: light.id,
                        meta: `[${(light.pos || []).join(', ')}] · intensity ${light.density ?? 1}${light.enabled === false ? ' · off' : ''}`,
                        selected: selectedLight,
                        onToggle: setSelectedLight,
                        onRemove: () => removeLight(idx),
                        editor: renderItemEditor(light, idx, updateLight, 'light'),
                      })
                    )}
                    {lights.length === 0 && <div className="map-editor__hint">No lights yet.</div>}
                  </div>
                </div>
              </div>
            )}

            {editorMode === 'attributes' && (
              <div className="map-editor__panel">
                <div className="map-editor__panel-header">
                  <span>Cell attributes</span>
                </div>
                <div className="map-editor__panel-body">
                  {!selectedCell ? (
                    <div className="map-editor__hint">
                      Click a cell on the map to edit its walkability and event.
                    </div>
                  ) : (
                    <>
                      <div className="map-editor__hint">
                        Selected cell:{' '}
                        <strong>
                          x {selectedCell.x}, y {selectedCell.y}
                        </strong>
                      </div>
                      <label className="map-editor__toggle">
                        <input
                          type="checkbox"
                          checked={!!attributes[selectedCell.y]?.[selectedCell.x]?.walkable}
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
                      <div className="map-editor__field">
                        <label className="map-editor__label" htmlFor="cell-event">
                          Event / script
                        </label>
                        <Input
                          id="cell-event"
                          value={attributes[selectedCell.y]?.[selectedCell.x]?.event || ''}
                          onChange={e => {
                            const val = e.target.value;
                            const next = attributes.map((row, j) =>
                              row.map((attr, i) =>
                                j === selectedCell.y && i === selectedCell.x
                                  ? { ...attr, event: val }
                                  : attr
                              )
                            );
                            setAttributes(next);
                            pushHistory(cells, heights, next);
                          }}
                          placeholder="e.g. door_open, trigger_cutscene"
                        />
                        <span className="map-editor__hint">
                          Fires when the player enters or interacts with the cell.
                        </span>
                      </div>
                      <div className="map-editor__field">
                        <label className="map-editor__label" htmlFor="cell-geo-color">
                          Geo Panel Color
                        </label>
                        <select
                          id="cell-geo-color"
                          value={attributes[selectedCell.y]?.[selectedCell.x]?.geoColor || 'none'}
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
                          <option value="null">Null (Clear)</option>
                        </select>
                      </div>
                      <div className="map-editor__field">
                        <label className="map-editor__label" htmlFor="cell-geo-symbol">
                          Geo Symbol Effect
                        </label>
                        <select
                          id="cell-geo-symbol"
                          value={attributes[selectedCell.y]?.[selectedCell.x]?.geoSymbol || 'none'}
                          onChange={e => {
                            const val = e.target.value;
                            const next = attributes.map((row, j) =>
                              row.map((attr, i) =>
                                j === selectedCell.y && i === selectedCell.x
                                  ? { ...attr, geoSymbol: val === 'none' ? null : val }
                                  : attr
                              )
                            );
                            setAttributes(next);
                            pushHistory(cells, heights, next);
                          }}
                        >
                          <option value="none">None</option>
                          <option value="atk_up_50">ATK +50%</option>
                          <option value="def_up_50">DEF +50%</option>
                          <option value="exp_up_50">EXP +50%</option>
                          <option value="invincible">Invincible</option>
                          <option value="no_entry">No Entry</option>
                          <option value="damage_20">Enemy Boost / Damage 20%</option>
                          <option value="null">Null Symbol</option>
                        </select>
                      </div>
                      <label className="map-editor__toggle">
                        <input
                          type="checkbox"
                          checked={!!attributes[selectedCell.y]?.[selectedCell.x]?.basePanel}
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
                        Base Panel (Deploy Slot)
                      </label>
                      <Button size="sm" appearance="ghost" onClick={() => setSelectedCell(null)}>
                        Done
                      </Button>
                    </>
                  )}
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
                  <div className="map-editor__field">
                    <label className="map-editor__label" htmlFor="select-trigger">
                      Select trigger (tile click)
                    </label>
                    <Input
                      id="select-trigger"
                      value={triggers.selectTrigger}
                      onChange={e => setTriggers({ ...triggers, selectTrigger: e.target.value })}
                      placeholder="e.g. tile/select_test"
                    />
                    <span className="map-editor__hint">Lua script path relative to triggers/.</span>
                  </div>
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
                              onChange={e => {
                                const newScripts = triggers.scripts.map((s, i) =>
                                  i === idx ? { ...s, id: e.target.value } : s
                                );
                                setTriggers({ ...triggers, scripts: newScripts });
                              }}
                            />
                          </div>
                          <div className="map-editor__field">
                            <label className="map-editor__label">Trigger</label>
                            <Input
                              value={script.trigger}
                              onChange={e => {
                                const newScripts = triggers.scripts.map((s, i) =>
                                  i === idx ? { ...s, trigger: e.target.value } : s
                                );
                                setTriggers({ ...triggers, scripts: newScripts });
                              }}
                              placeholder="e.g. zone/room_clear_path"
                            />
                          </div>
                          <Button
                            size="sm"
                            appearance="danger"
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
                </div>
              </div>
            )}
          </div>
        </div>
      </ResizablePanel>

      <div className="map-editor__main">
        <div className="map-editor__toolbar-strip">
          <div className="map-editor__toolbar-group">
            <span>
              {map?.name || entryName || 'Map'} · {cells[0]?.length || 0}×{cells.length}
            </span>
            <span className="map-editor__statusbar-sep" />
            <span>{tileset?.name || map?.tileset || 'tileset'}</span>
            <span className="map-editor__statusbar-sep" />
            <span>{viewMode} view</span>
          </div>
          <div className="map-editor__toolbar-group">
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
        />

        <div className="map-editor__statusbar">
          <div className="map-editor__toolbar-group">
            <span>
              Hover: <strong>{hoveredCell ? `${hoveredCell.x}, ${hoveredCell.y}` : '—'}</strong>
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
    </div>
  );
}

export default UnifiedMapEditor;
