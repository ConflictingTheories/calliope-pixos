/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – UnifiedMapEditor (3-region WebGL 2D/3D map composer shell)
 */

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { ShellInspectorPortal } from '@pixospritz/ui';
import { useConfirm } from '../../shared/hooks/useConfirm.jsx';
import { useToast } from '../../shared/components/Toast.jsx';
import { useMachine } from '../../shared/hooks/useMachine.js';
import { MapToolbar } from './panels/MapToolbar.jsx';
import { MapTopBar } from './panels/MapTopBar.jsx';
import { MapViewportBar } from './panels/MapViewportBar.jsx';
import { MapCanvas } from './panels/MapCanvas.jsx';
import { MapNoGridState, MapMissingTilesetState } from './panels/MapEmptyStates.jsx';
import { MapLayerInspector } from './panels/MapLayerInspector.jsx';
import { MapDioramaOutliner } from './panels/MapDioramaOutliner.jsx';
import { MapEntityInspector } from './panels/MapEntityInspector.jsx';
import { MapTransformGizmo } from './panels/MapTransformGizmo.jsx';
import { MapContextMenu } from './panels/MapContextMenu.jsx';
import { MapEditorProvider } from './MapEditorContext.jsx';
import {
  DEFAULT_LAYER_VISIBILITY,
  buildVisibleSceneArrays,
  toggleSoloLayerVisibility,
  countHiddenSceneItems,
} from './model/sceneVisibility.js';
import { ResizablePanel } from '../../shell/ResizablePanel.jsx';
import {
  createEditorModeMachine,
  setEditorMode,
  createToolMachine,
  setTool,
  createPaintingMachine,
  paintToolChange,
} from './mapEditorMachines.js';
import {
  buildMapSaveDocument,
  mergeMapPortalsIntoSprites,
  normalizeLight,
  inBounds,
} from './model/mapDocument.js';
import { applyProceduralZoneToEditor } from './model/proceduralZone.js';
import { useMapHistory } from './hooks/useMapHistory.js';
import { useMapPackageAssets } from './hooks/useMapPackageAssets.js';
import { useMapBrushTools } from './hooks/useMapBrushTools.js';
import { useMapEntities } from './hooks/useMapEntities.js';
import { useMapCommands } from './hooks/useMapCommands.js';
import { useMapViewportInteraction } from './hooks/useMapViewportInteraction.js';
import { useShellSave } from '../../shared/hooks/useShellSave.js';
import {
  SKYBOX_PRESETS,
  isPortalSprite,
  createMapGLState,
  disposeMapGLState,
  initMapGLProgram,
  loadMapGLAtlasTexture,
  renderMapGLFrame,
} from './render/mapWebGLRenderer.js';
import '../../shell/ResizablePanel.css';
import './UnifiedMapEditor.css';

/** @param {{ content: any, onSave: Function, tileset: Record<string, any>, geometry: Record<string, any>, [key: string]: any }} props - Component props. @returns {JSX.Element} */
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

  // Map document state
  const [map, setMap] = useState(null);
  const [cells, setCells] = useState([]);
  const [heights, setHeights] = useState([]);
  const [attributes, setAttributes] = useState([]);
  const [sprites, setSprites] = useState([]);
  const [objects, setObjects] = useState([]);
  const [triggers, setTriggers] = useState({ selectTrigger: '', scripts: [] });
  const [lights, setLights] = useState([]);
  const [animatedTiles, setAnimatedTiles] = useState([]);

  // Viewport & brush UI state
  const [selectedTile, setSelectedTile] = useState('FLOOR');
  const [autotileEnabled, setAutotileEnabled] = useState(false);
  const autotileInitRef = useRef(null);
  const [preserveHeight, setPreserveHeight] = useState(true);
  const [heightBrushOp, setHeightBrushOp] = useState('set');
  const [structureBrush, setStructureBrush] = useState({ dir: 'N', underpassWalkable: true });
  const [heightHeatmap, setHeightHeatmap] = useState(false);
  const [currentHeight, setCurrentHeight] = useState(0);
  const [showGrid, setShowGrid] = useState(true);
  const [lightsEnabled, setLightsEnabled] = useState(true);
  const [skyboxEnabled, setSkyboxEnabled] = useState(true);
  const [viewFlags, setViewFlags] = useState({
    shadows: true,
    textures: true,
    atmosphere: true,
    wireframe: false,
  });
  const [modelTexVersion, setModelTexVersion] = useState(0);
  const toggleViewFlag = key => setViewFlags(prev => ({ ...prev, [key]: !prev[key] }));
  const [error, setError] = useState(null);
  const [viewMode, setViewMode] = useState('3D');
  const [cameraPreset, setCameraPreset] = useState(null);
  const [leftPanelOpen, setLeftPanelOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState('tools');
  const [layerVisibility, setLayerVisibility] = useState(() => ({ ...DEFAULT_LAYER_VISIBILITY }));
  const [hiddenEntityKeys, setHiddenEntityKeys] = useState(() => new Set());
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [gizmoMode, setGizmoMode] = useState('translate');
  const [contextMenu, setContextMenu] = useState(null);
  const cameraMatricesRef = useRef({ projectionMatrix: null, viewMatrix: null });

  const toggleSceneLayer = useCallback(layerId => {
    setLayerVisibility(prev => ({ ...prev, [layerId]: prev[layerId] === false }));
  }, []);

  const soloSceneLayer = useCallback(layerId => {
    setLayerVisibility(prev => toggleSoloLayerVisibility(prev, layerId));
  }, []);

  const toggleSceneEntity = useCallback(visKey => {
    setHiddenEntityKeys(prev => {
      const next = new Set(prev);
      if (next.has(visKey)) next.delete(visKey);
      else next.add(visKey);
      return next;
    });
  }, []);

  const showAllSceneItems = useCallback(() => {
    setLayerVisibility({ ...DEFAULT_LAYER_VISIBILITY });
    setHiddenEntityKeys(new Set());
  }, []);
  const [selectedCell, setSelectedCell] = useState(null);
  const [atlasImage, setAtlasImage] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [rectStart, setRectStart] = useState(null);
  const [lineStart, setLineStart] = useState(null);
  const [newMapWidth, setNewMapWidth] = useState(17);
  const [newMapHeight, setNewMapHeight] = useState(19);
  const [hoveredCell, setHoveredCell] = useState(null);
  const [hoveredEntity, setHoveredEntity] = useState(null);
  const mapPathRef = useRef(null);
  const rootRef = useRef(null);
  const strokeActiveRef = useRef(false);
  const copyRef = useRef(null);
  const pasteRef = useRef(null);
  const cellCallbacksRef = useRef({});
  const hoveredCellRef = useRef(null);
  hoveredCellRef.current = hoveredCell;
  const hoveredEntityRef = useRef(null);
  hoveredEntityRef.current = hoveredEntity;
  const overlayStateRef = useRef({});
  // State machines
  const editorModeMachine = useMemo(() => createEditorModeMachine(), []);
  const editorMode = useMachine(editorModeMachine).state;
  const toolMachine = useMemo(() => createToolMachine(), []);
  const currentTool = useMachine(toolMachine).state;
  const paintingMachine = useMemo(() => createPaintingMachine(), []);
  const paintingState = useMachine(paintingMachine);
  const isPainting = paintingState.matches('painting');
  const lastPaintedCell = paintingState.context.lastCell;

  // Single-source history store
  const restoreSnapshot = useCallback(state => {
    setCells(state.cells);
    setHeights(state.heights);
    setAttributes(state.attributes);
    if (state.sprites) setSprites(state.sprites);
    if (state.objects) setObjects(state.objects);
    if (state.animatedTiles) setAnimatedTiles(state.animatedTiles);
    if (state.triggers) setTriggers(state.triggers);
    if (state.lights) setLights(state.lights);
  }, []);

  const mapHistory = useMapHistory({ onRestore: restoreSnapshot, onRegisterUndoHandler });

  /** Pushes history. @param {*} newCells - New cells. @param {*} newHeights - New heights. @param {*} newAttributes - New attributes. @param {Object} [extras] - Extras. @param {Object} [options] - Options. */
  function pushHistory(newCells, newHeights, newAttributes, extras = {}, options = {}) {
    const snapshot = {
      cells: structuredClone(newCells),
      heights: structuredClone(newHeights),
      attributes: structuredClone(newAttributes),
      sprites: structuredClone(extras.sprites ?? sprites),
      objects: structuredClone(extras.objects ?? objects),
      animatedTiles: structuredClone(extras.animatedTiles ?? animatedTiles),
      triggers: structuredClone(extras.triggers ?? triggers),
      lights: structuredClone(extras.lights ?? lights),
    };
    mapHistory.push(snapshot, options);
    setDirty(true);
  }

  // Package asset discovery & live tileset hot-reload
  const setObjectTypeDefaultRef = useRef(null);
  const pkg = useMapPackageAssets({
    zip,
    manifest,
    map,
    sprites,
    objects,
    propTileset,
    propGeometry,
    propTiles,
    propTextureAtlas,
    onDefaultObjectType: modelAssets => {
      setObjectTypeDefaultRef.current?.(prev =>
        prev && modelAssets.some(m => m.type === prev) ? prev : modelAssets[0]?.type || prev
      );
    },
  });
  const { tileset, geometry, tiles, textureAtlas } = pkg;

  useEffect(() => {
    const keys = Object.keys(tiles || {}).sort();
    if (keys.length > 0 && !tiles?.[selectedTile]) setSelectedTile(keys[0]);
  }, [tiles, selectedTile]);

  useEffect(() => {
    const keys = Object.keys(tiles || {}).sort();
    const signature = `${tileset?.name || ''}:${keys.join(',')}`;
    if (keys.length === 0 || autotileInitRef.current === signature) return;
    autotileInitRef.current = signature;
    setAutotileEnabled(keys.some(k => /_(N|S|E|W|NE|NW|SE|SW|EDGE)$/i.test(k)));
  }, [tiles, tileset?.name]);

  // Brush tools controller
  const brush = useMapBrushTools({
    map,
    setMap,
    cells,
    setCells,
    heights,
    setHeights,
    attributes,
    setAttributes,
    tiles,
    selectedTile,
    setSelectedTile,
    autotileEnabled,
    preserveHeight,
    heightBrushOp,
    structureBrush,
    currentHeight,
    setCurrentHeight,
    selectedCell,
    setSelectedCell,
    hoveredCell,
    pushHistory,
    toast,
  });
  copyRef.current = brush.copyCell;
  pasteRef.current = brush.pasteCell;

  const visibleScene = useMemo(
    () =>
      buildVisibleSceneArrays({
        sprites,
        objects,
        animatedTiles,
        lights,
        emitters: map?.emitters,
        decals: Array.isArray(map?.decals) ? map.decals : [],
        triggerVolumes: Array.isArray(map?.triggerVolumes) ? map.triggerVolumes : [],
        reverbZones: Array.isArray(map?.reverbZones) ? map.reverbZones : [],
        layerVisibility,
        hiddenEntityKeys,
      }),
    [
      sprites,
      objects,
      animatedTiles,
      lights,
      map?.emitters,
      map?.decals,
      map?.triggerVolumes,
      map?.reverbZones,
      layerVisibility,
      hiddenEntityKeys,
    ]
  );
  const { totalHidden: hiddenSceneCount } = useMemo(
    () => countHiddenSceneItems(layerVisibility, hiddenEntityKeys),
    [layerVisibility, hiddenEntityKeys]
  );

  // Entities controller
  const entities = useMapEntities({
    cells,
    heights,
    attributes,
    currentHeight,
    sprites,
    setSprites,
    objects,
    setObjects,
    animatedTiles,
    setAnimatedTiles,
    lights,
    setLights,
    visibleSprites: visibleScene.visibleSprites,
    visibleObjects: visibleScene.visibleObjects,
    visibleAnimatedTiles: visibleScene.visibleAnimatedTiles,
    visibleLights: visibleScene.visibleLights,
    setSelectedCell,
    availableSprites: pkg.availableSprites,
    availableObjects: pkg.availableObjects,
    availableModelAssets: pkg.availableModelAssets,
    gltfAnimationsByType: pkg.gltfAnimationsByType,
    manifest,
    editorModeMachine,
    pushHistory,
    toast,
  });
  setObjectTypeDefaultRef.current = entities.setObjectTypeInput;
  const { placementSnapPreset } = entities;
  overlayStateRef.current = { editorMode, currentTool, currentHeight, placementSnapPreset };

  cellCallbacksRef.current = {
    paintCell: brush.paintCell,
    paintLine: brush.paintLine,
    eraseCell: brush.eraseCell,
    eraseLine: brush.eraseLine,
    paintHeightCell: brush.paintHeightCell,
    paintHeightLine: brush.paintHeightLine,
    fillCell: brush.fillCell,
    paintRect: brush.paintRect,
    pickCell: brush.pickCell,
    addSprite: entities.addSprite,
    addPortal: entities.addPortal,
    addObject: entities.addObject,
    addAnimatedTile: entities.addAnimatedTile,
    addLight: entities.addLight,
    pickEntityAtCell: entities.pickEntityAtCell,
    eraseEntityAtCell: entities.eraseEntityAtCell,
  };

  // WebGL renderer state
  const glStateRef = useRef(null);
  if (!glStateRef.current) glStateRef.current = createMapGLState();
  const textureAtlasRef = useRef(textureAtlas);
  textureAtlasRef.current = textureAtlas;

  const cameraSeed = useMemo(
    () => ({
      distance: 25,
      angleX: ((90 - 42) * Math.PI) / 180,
      angleY: 0,
      centerX: (cells[0]?.length || 16) / 2,
      centerY: (cells.length || 16) / 2,
      centerZ: 0,
    }),
    [cells.length, cells[0]?.length]
  );

  useEffect(() => {
    if (mapPathRef.current) return;
    mapPathRef.current = documentPath || content?.__path || entryName || null;
  }, [content, entryName, documentPath]);

  // Parse incoming map content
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
        for (const k of ['cells', 'heights', 'attributes']) delete metaOnly[k];
        parsedMap = metaOnly;
      }

      setMap(parsedMap);
      setCells(parsedCells || []);
      setSprites(mergeMapPortalsIntoSprites(parsedMap));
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

      const currentHeights = rawHeights
        ? rawHeights
        : parsedCells?.length > 0
          ? parsedCells.map(row => row.map(() => 0))
          : [];
      setHeights(currentHeights);

      const currentAttributes = rawAttributes
        ? rawAttributes
        : parsedCells?.length > 0
          ? parsedCells.map(row => row.map(() => ({})))
          : [];
      setAttributes(currentAttributes);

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

  useEffect(() => () => disposeMapGLState(glStateRef.current), []);

  useEffect(() => {
    if (!textureAtlas || !glStateRef.current?.gl) return undefined;
    return loadMapGLAtlasTexture(glStateRef.current, textureAtlas, setAtlasImage);
  }, [textureAtlas]);

  // Commands, keymaps, and px:map-mode event listener
  useMapCommands({
    rootRef,
    editorModeMachine,
    toolMachine,
    paintingMachine,
    mapHistory,
    strokeActiveRef,
    copyRef,
    pasteRef,
    setRectStart,
    setLineStart,
    setShowGrid,
    setLightsEnabled,
    setSprites,
    setSelectedSprite: entities.setSelectedSprite,
    setSelectedCell,
    setRightPanelOpen,
  });

  // Canvas hover, drag-paint, and picking interactions (uses visible masked arrays
  // so hidden layers and objects cannot be accidentally hovered or clicked)
  const { handleCellHover, handleCellClick } = useMapViewportInteraction({
    cells,
    heights,
    tiles,
    geometry,
    sprites: visibleScene.visibleSprites,
    objects: visibleScene.visibleObjects,
    lights: visibleScene.visibleLights,
    modelMeshCacheRef: pkg.modelMeshCacheRef,
    spritePreviewCacheRef: pkg.spritePreviewCacheRef,
    viewMode,
    glStateRef,
    setHoveredCell,
    setHoveredEntity,
    setSelectedCell,
    currentTool,
    rectStart,
    setRectStart,
    lineStart,
    setLineStart,
    editorModeMachine,
    paintingMachine,
    lastPaintedCell,
    strokeActiveRef,
    cellCallbacksRef,
    findEntityAtCell: entities.findEntityAtCell,
    selectPickedEntity: entities.selectPickedEntity,
    onOpenContextMenu: setContextMenu,
  });

  const handleWebGLInit = useCallback(gl => {
    initMapGLProgram(glStateRef.current, gl, textureAtlasRef.current, setAtlasImage);
  }, []);

  const handleRender = useCallback(
    (gl, projectionMatrix, viewMatrix, camera, showGridFlag, cameraPos, frameTimeSec) => {
      cameraMatricesRef.current = { projectionMatrix, viewMatrix };
      renderMapGLFrame(
        glStateRef.current,
        gl,
        projectionMatrix,
        viewMatrix,
        camera,
        showGridFlag,
        cameraPos,
        {
          cells,
          heights,
          attributes,
          selectedCell,
          hoveredCell: hoveredCellRef.current,
          hoveredEntity: hoveredEntityRef.current,
          ...overlayStateRef.current,
          selectedSprite: entities.selectedSprite,
          selectedObject: entities.selectedObject,
          selectedLight: entities.selectedLight,
          tiles,
          geometry,
          tileset,
          showTiles: visibleScene.showTiles,
          sprites: visibleScene.visibleSprites,
          objects: visibleScene.visibleObjects,
          animatedTiles: visibleScene.visibleAnimatedTiles,
          lights: visibleScene.visibleLights,
          lightsEnabled,
          shadowsEnabled: viewFlags.shadows,
          texturesEnabled: viewFlags.textures,
          atmosphereEnabled: viewFlags.atmosphere,
          wireframeEnabled: viewFlags.wireframe,
          onTextureLoaded: () => setModelTexVersion(v => v + 1),
          heightHeatmap,
          atmosphere: map?.atmosphere,
          postProcessing: map?.postProcessing,
          viewMode,
          emitters: visibleScene.visibleEmitters,
          decals: visibleScene.visibleDecals,
          triggerVolumes: visibleScene.visibleTriggerVolumes,
          reverbZones: visibleScene.visibleReverbZones,
          modelMeshCache: pkg.modelMeshCacheRef.current,
          spritePreviewCache: pkg.spritePreviewCacheRef.current,
        },
        frameTimeSec
      );
    },
    [
      cells,
      heights,
      attributes,
      selectedCell,
      entities.selectedSprite,
      entities.selectedObject,
      entities.selectedLight,
      tiles,
      geometry,
      tileset,
      visibleScene,
      lightsEnabled,
      viewFlags,
      heightHeatmap,
      map?.atmosphere,
      map?.postProcessing,
      viewMode,
      pkg.modelMeshVersion,
      pkg.spritePreviewVersion,
      modelTexVersion,
      atlasImage,
    ]
  );

  /** Handles save. @returns {Promise<void>} */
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

  useShellSave(mapPathRef.current || documentPath || entryName || null, handleSave, { dirty });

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

  // Resolve active selected entity for the in-scene 3D Transform Gizmo
  const activeGizmoTarget = useMemo(() => {
    if (
      (editorMode === 'sprites' || editorMode === 'portals') &&
      entities.selectedSprite != null &&
      sprites[entities.selectedSprite]
    ) {
      return {
        entity: sprites[entities.selectedSprite],
        kind: editorMode,
        index: entities.selectedSprite,
        update: entities.updateSprite,
      };
    }
    if (
      editorMode === 'objects' &&
      entities.selectedObject != null &&
      objects[entities.selectedObject]
    ) {
      return {
        entity: objects[entities.selectedObject],
        kind: 'objects',
        index: entities.selectedObject,
        update: entities.updateObject,
      };
    }
    if (
      editorMode === 'lights' &&
      entities.selectedLight != null &&
      lights[entities.selectedLight]
    ) {
      return {
        entity: lights[entities.selectedLight],
        kind: 'light',
        index: entities.selectedLight,
        update: entities.updateLight,
      };
    }
    if (
      editorMode === 'animatedTiles' &&
      entities.selectedAnimatedTile != null &&
      animatedTiles[entities.selectedAnimatedTile]
    ) {
      return {
        entity: animatedTiles[entities.selectedAnimatedTile],
        kind: 'animatedTile',
        index: entities.selectedAnimatedTile,
        update: entities.updateAnimatedTile,
      };
    }
    return null;
  }, [editorMode, entities, sprites, objects, lights, animatedTiles]);

  // W / E / R shortcuts for in-scene 3D gizmo modes when an entity is selected
  useEffect(() => {
    if (!activeGizmoTarget) return undefined;
    const onKey = e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable)
        return;
      const k = e.key.toLowerCase();
      if (k === 'w') {
        setGizmoMode('translate');
      } else if (k === 'e' && activeGizmoTarget.kind === 'objects') {
        setGizmoMode('rotate');
      } else if (k === 'r' && activeGizmoTarget.kind === 'objects') {
        setGizmoMode('scale');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeGizmoTarget]);

  const contextMenuActions = useMemo(
    () => ({
      setTransformMode: mode => setGizmoMode(mode),
      pickTile: (cx, cy) => brush.pickCell(cx, cy),
      placeSprite: (cx, cy) => {
        setEditorMode(editorModeMachine, 'sprites');
        entities.addSprite(cx, cy);
      },
      placePortal: (cx, cy) => {
        setEditorMode(editorModeMachine, 'portals');
        entities.addPortal(cx, cy);
      },
      placeObject: (cx, cy) => {
        setEditorMode(editorModeMachine, 'objects');
        entities.addObject(cx, cy);
      },
      placeLight: (cx, cy) => {
        setEditorMode(editorModeMachine, 'lights');
        entities.addLight(cx, cy);
      },
      addTriggerVolume: (cx, cy) => {
        const cz = heights[cy]?.[cx] ?? 0;
        const nextVol = {
          id: `volume_${Date.now()}`,
          shape: 'aabb',
          min: [cx, cy, cz],
          max: [cx + 2, cy + 2, cz + 2],
          onEnter: '',
          onExit: '',
          onlyAvatar: true,
        };
        setMap(prev => ({
          ...(prev || {}),
          triggerVolumes: [...(prev?.triggerVolumes || []), nextVol],
        }));
        setEditorMode(editorModeMachine, 'triggers');
        setDirty(true);
        toast.success(`Added trigger volume at (${cx}, ${cy})`);
      },
      addCallbackScript: async hit => {
        const cleanId = String(hit.id || `${hit.kind}_${hit.index}`)
          .replace(/[^a-z0-9_-]+/gi, '_')
          .toLowerCase();
        const scriptPath = `scripts/${cleanId}_interact.pxs`;
        if (hit.kind === 'object') {
          entities.updateObject(hit.index, { selectTrigger: scriptPath });
        } else if (hit.kind === 'sprite' || hit.kind === 'portal') {
          entities.updateSprite(hit.index, { selectTrigger: scriptPath });
        }
        if (onCreateAsset) {
          try {
            await onCreateAsset(scriptPath);
          } catch {
            onOpenAsset?.(scriptPath);
          }
        } else {
          onOpenAsset?.(scriptPath);
        }
        toast.success(`Linked callback ${scriptPath}`);
      },
      attachCutscene: async hit => {
        const cleanId = String(hit.id || `${hit.kind}_${hit.index}`)
          .replace(/[^a-z0-9_-]+/gi, '_')
          .toLowerCase();
        const pxcPath = `cutscenes/${cleanId}_scene.pxc`;
        if (hit.kind === 'object') {
          entities.updateObject(hit.index, { cutscene: pxcPath });
        } else if (hit.kind === 'sprite' || hit.kind === 'portal') {
          entities.updateSprite(hit.index, { cutscene: pxcPath });
        }
        if (onCreateAsset) {
          try {
            await onCreateAsset(pxcPath);
          } catch {
            onOpenAsset?.(pxcPath);
          }
        } else {
          onOpenAsset?.(pxcPath);
        }
        toast.success(`Attached cutscene ${pxcPath}`);
      },
      applyZoneShader: () => {
        setEditorMode(editorModeMachine, 'skybox');
        setLeftPanelOpen(true);
        setSidebarTab('tools');
        toast.info('Opened Atmosphere, Skybox & Shaders panel for this zone.');
      },
      duplicateEntity: hit => {
        if (hit.kind === 'object' && objects[hit.index]) {
          const copy = structuredClone(objects[hit.index]);
          copy.id = `${copy.id || 'obj'}_copy`;
          copy.pos = [(copy.pos?.[0] ?? 0) + 1, copy.pos?.[1] ?? 0, copy.pos?.[2] ?? 0];
          const next = [...objects, copy];
          setObjects(next);
          entities.setSelectedObject(next.length - 1);
          pushHistory(cells, heights, attributes, { objects: next });
        } else if (hit.kind === 'light' && lights[hit.index]) {
          const copy = structuredClone(lights[hit.index]);
          copy.id = `${copy.id || 'light'}_copy`;
          copy.pos = [(copy.pos?.[0] ?? 0) + 1, copy.pos?.[1] ?? 0, copy.pos?.[2] ?? 0];
          const next = [...lights, copy];
          setLights(next);
          entities.setSelectedLight(next.length - 1);
          pushHistory(cells, heights, attributes, { lights: next });
        } else if (sprites[hit.index]) {
          const copy = structuredClone(sprites[hit.index]);
          copy.id = `${copy.id || 'sprite'}_copy`;
          copy.pos = [(copy.pos?.[0] ?? 0) + 1, copy.pos?.[1] ?? 0, copy.pos?.[2] ?? 0];
          const next = [...sprites, copy];
          setSprites(next);
          entities.setSelectedSprite(next.length - 1);
          pushHistory(cells, heights, attributes, { sprites: next });
        }
      },
      deleteEntity: hit => {
        entities.eraseEntityAtCell?.(hit);
      },
    }),
    [
      brush,
      editorModeMachine,
      entities,
      heights,
      cells,
      attributes,
      sprites,
      objects,
      lights,
      onCreateAsset,
      onOpenAsset,
      toast,
    ]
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
      <MapNoGridState
        rootRef={rootRef}
        newMapWidth={newMapWidth}
        newMapHeight={newMapHeight}
        onCreateDefaultGrid={createDefaultGrid}
      />
    );
  }

  if (!tiles || Object.keys(tiles).length === 0) {
    return (
      <MapMissingTilesetState rootRef={rootRef} map={map} cells={cells} onOpenAsset={onOpenAsset} />
    );
  }

  const hasActiveInspector = Boolean(
    ((editorMode === 'sprites' || editorMode === 'portals') &&
      entities.selectedSprite != null &&
      sprites[entities.selectedSprite]) ||
    (editorMode === 'objects' &&
      entities.selectedObject != null &&
      objects[entities.selectedObject]) ||
    (editorMode === 'animatedTiles' &&
      entities.selectedAnimatedTile != null &&
      animatedTiles[entities.selectedAnimatedTile]) ||
    (editorMode === 'lights' && entities.selectedLight != null && lights[entities.selectedLight]) ||
    (selectedCell && inBounds(cells, selectedCell.x, selectedCell.y))
  );

  const mapEditorContextValue = {
    ...entities,
    ...pkg,
    editorMode,
    editorModeMachine,
    documentPath,
    entryName,
    selectedCell,
    setSelectedCell,
    map,
    setMap,
    cells,
    heights,
    attributes,
    setAttributes,
    tileOptions,
    atlasImage,
    currentTool,
    toolMachine,
    selectedTile,
    setSelectedTile,
    currentHeight,
    setCurrentHeight,
    preserveHeight,
    setPreserveHeight,
    heightBrushOp,
    setHeightBrushOp,
    heightHeatmap,
    setHeightHeatmap,
    autotileEnabled,
    setAutotileEnabled,
    showGrid,
    setShowGrid,
    lightsEnabled,
    setLightsEnabled,
    skyboxEnabled,
    setSkyboxEnabled,
    newMapWidth,
    setNewMapWidth,
    newMapHeight,
    setNewMapHeight,
    resizeMap: brush.resizeMap,
    clearMap: brush.clearMap,
    onGenerateProcedural: opts =>
      applyProceduralZoneToEditor(opts, {
        tiles,
        setCells,
        setHeights,
        setAttributes,
        setNewMapWidth,
        setNewMapHeight,
        setMap,
        lights,
        setLights,
        sprites,
        setSprites,
        pushHistory,
        toast,
      }),
    confirm,
    toast,
    sprites,
    setSprites,
    objects,
    setObjects,
    animatedTiles,
    setAnimatedTiles,
    lights,
    setLights,
    triggers,
    setTriggers,
    portalEntries,
    manifest,
    pushHistory,
    setDirty,
    onOpenAsset,
    onCreateAsset,
    onNewNpc,
    onNewPortal,
  };

  return (
    <MapEditorProvider value={mapEditorContextValue}>
      <div className="map-editor" ref={rootRef}>
        <ConfirmDialog />
        <datalist id="map-editor-scripts-list">
          {pkg.availableScripts.map(p => (
            <option key={p} value={p} />
          ))}
        </datalist>

        <MapTopBar
          map={map}
          entryName={entryName}
          cells={cells}
          heights={heights}
          attributes={attributes}
          tileset={tileset}
          tiles={tiles}
          editorMode={editorMode}
          onSelectMode={mode => setEditorMode(editorModeMachine, mode)}
          sprites={sprites}
          objects={objects}
          animatedTiles={animatedTiles}
          lights={lights}
          portalEntries={portalEntries}
          scriptCount={triggers.scripts.length}
          selectedCell={selectedCell}
          onTestScene={onTestScene}
        />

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
                <div className="map-sidebar-tabs" role="tablist" aria-label="Map sidebar panels">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sidebarTab === 'tools'}
                    className={`map-sidebar-tabs__btn${sidebarTab === 'tools' ? ' is-active' : ''}`}
                    onClick={() => setSidebarTab('tools')}
                  >
                    Tools
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sidebarTab === 'scene'}
                    className={`map-sidebar-tabs__btn${sidebarTab === 'scene' ? ' is-active' : ''}`}
                    onClick={() => setSidebarTab('scene')}
                  >
                    <span>Scene &amp; Layers</span>
                    {hiddenSceneCount > 0 && (
                      <span
                        className="map-sidebar-tabs__badge"
                        title={`${hiddenSceneCount} hidden`}
                      >
                        {hiddenSceneCount}
                      </span>
                    )}
                  </button>
                </div>

                {sidebarTab === 'scene' ? (
                  <MapDioramaOutliner
                    cells={cells}
                    sprites={sprites}
                    objects={objects}
                    animatedTiles={animatedTiles}
                    lights={lights}
                    map={map}
                    layerVisibility={layerVisibility}
                    hiddenEntityKeys={hiddenEntityKeys}
                    onToggleLayer={toggleSceneLayer}
                    onSoloLayer={soloSceneLayer}
                    onToggleEntity={toggleSceneEntity}
                    onShowAll={showAllSceneItems}
                    selectedSprite={entities.selectedSprite}
                    selectedObject={entities.selectedObject}
                    selectedAnimatedTile={entities.selectedAnimatedTile}
                    selectedLight={entities.selectedLight}
                    onSelectEntity={entities.selectPickedEntity}
                  />
                ) : (
                  <>
                    <details className="map-collapsible" open>
                      <summary className="map-collapsible__summary">Tools &amp; Brush</summary>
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
                        structureBrush={structureBrush}
                        onStructureBrushChange={setStructureBrush}
                        heightHeatmap={heightHeatmap}
                        onToggleHeightHeatmap={setHeightHeatmap}
                      />
                    </details>

                    <details className="map-collapsible" open>
                      <summary className="map-collapsible__summary">
                        Layer Properties &amp; Items
                      </summary>
                      <MapLayerInspector />
                    </details>
                  </>
                )}
              </div>
            </ResizablePanel>
          )}

          <div
            className="map-editor__main"
            data-cursor={
              editorMode === 'tiles' &&
              ['paint', 'erase', 'height', 'fill', 'rect', 'line'].includes(currentTool)
                ? 'paint'
                : 'orbit'
            }
          >
            <MapViewportBar
              editorMode={editorMode}
              currentTool={currentTool}
              leftPanelOpen={leftPanelOpen}
              onToggleLeftPanel={() => setLeftPanelOpen(v => !v)}
              sidebarTab={sidebarTab}
              hiddenSceneCount={hiddenSceneCount}
              onOpenScenePanel={() => {
                if (leftPanelOpen && sidebarTab === 'scene') {
                  setSidebarTab('tools');
                } else {
                  setLeftPanelOpen(true);
                  setSidebarTab('scene');
                }
              }}
              rightPanelOpen={rightPanelOpen}
              onToggleRightPanel={() => setRightPanelOpen(v => !v)}
              hasActiveInspector={hasActiveInspector}
              viewMode={viewMode}
              onRecenter={() => setCameraPreset({ nonce: Date.now(), ...cameraSeed })}
              onSwitch3D={() => {
                setViewMode('3D');
                setCameraPreset({
                  nonce: Date.now(),
                  angleX: ((90 - 42) * Math.PI) / 180,
                  angleY: 0,
                  distance: 25,
                });
              }}
              onSwitch2D={() => setViewMode('2D')}
              showGrid={showGrid}
              onToggleGrid={() => setShowGrid(v => !v)}
              skyboxEnabled={skyboxEnabled}
              onToggleSkybox={() => setSkyboxEnabled(v => !v)}
              lightsEnabled={lightsEnabled}
              onToggleLights={() => setLightsEnabled(v => !v)}
              heightHeatmap={heightHeatmap}
              onToggleHeightHeatmap={() => setHeightHeatmap(v => !v)}
              viewFlags={viewFlags}
              onToggleViewFlag={toggleViewFlag}
            />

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
                  ? SKYBOX_PRESETS.find(
                      p => p.id === (map?.skyboxShader || map?.skybox || 'cosmic')
                    )?.bg || SKYBOX_PRESETS[0].bg
                  : null
              }
            />

            {activeGizmoTarget && (
              <MapTransformGizmo
                entity={activeGizmoTarget.entity}
                entityKind={activeGizmoTarget.kind}
                gizmoMode={gizmoMode}
                onChangeGizmoMode={setGizmoMode}
                cameraStateRef={cameraMatricesRef}
                onTransformChange={patch =>
                  activeGizmoTarget.update(activeGizmoTarget.index, patch)
                }
                onTransformCommit={patch =>
                  activeGizmoTarget.update(activeGizmoTarget.index, patch)
                }
              />
            )}

            <MapContextMenu
              menu={contextMenu}
              onClose={() => setContextMenu(null)}
              actions={contextMenuActions}
            />

            <div className="map-editor__statusbar">
              <div className="map-editor__toolbar-group">
                <span>
                  Hover:{' '}
                  <strong>
                    {hoveredEntity
                      ? `${hoveredEntity.kind}: ${hoveredEntity.id || hoveredEntity.index} (${hoveredEntity.x}, ${hoveredEntity.y})`
                      : hoveredCell
                        ? `${hoveredCell.x}, ${hoveredCell.y}`
                        : '—'}
                  </strong>
                </span>
                <span className="map-editor__statusbar-sep" />
                <span>
                  Tool: <strong>{currentTool}</strong>
                </span>
                <span className="map-editor__statusbar-sep" />
                <span>
                  Brush:{' '}
                  <strong>{editorMode === 'tiles' ? selectedTile || '—' : editorMode}</strong>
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

          {hasActiveInspector && rightPanelOpen && (
            <ShellInspectorPortal title="Map Inspector">
              <aside className="map-editor__inspector" aria-label="Map Contextual Inspector">
                <MapEntityInspector />
              </aside>
            </ShellInspectorPortal>
          )}
        </div>
      </div>
    </MapEditorProvider>
  );
}

export default UnifiedMapEditor;
