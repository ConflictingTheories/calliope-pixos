/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – UnifiedMapEditor (3-region WebGL 2D/3D map composer shell)
 */

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { ShellInspectorPortal, useShellInspector } from '@pixospritz/ui';
import { useConfirm } from '../../shared/hooks/useConfirm.jsx';
import { useToast } from '../../shared/components/Toast.jsx';
import { useMachine } from '../../shared/hooks/useMachine.js';
import { MapTopBar } from './panels/MapTopBar.jsx';
import { MapViewportBar } from './panels/MapViewportBar.jsx';
import { MapCanvas } from './panels/MapCanvas.jsx';
import { MapNoGridState, MapMissingTilesetState } from './panels/MapEmptyStates.jsx';
import { MapLayerInspector } from './panels/MapLayerInspector.jsx';
import { MapEntityInspector } from './panels/MapEntityInspector.jsx';
import { MapTransformGizmo } from './panels/MapTransformGizmo.jsx';
import { MapCameraGizmo } from './panels/MapCameraGizmo.jsx';
import { MapContextMenu } from './panels/MapContextMenu.jsx';
import { MapSidebarPanel, MapViewportStatusBar } from './panels/MapSidebarPanel.jsx';
import { MapEditorProvider } from './MapEditorContext.jsx';
import { useMapSceneVisibility } from './hooks/useMapSceneVisibility.js';
import {
  createEditorModeMachine,
  setEditorMode,
  createToolMachine,
  createPaintingMachine,
} from './mapEditorMachines.js';
import { buildMapSaveDocument, parseIncomingMapContent, inBounds } from './model/mapDocument.js';
import { applyProceduralZoneToEditor } from './model/proceduralZone.js';
import { useMapHistory } from './hooks/useMapHistory.js';
import { useMapPackageAssets } from './hooks/useMapPackageAssets.js';
import { useMapBrushTools } from './hooks/useMapBrushTools.js';
import { useMapEntities } from './hooks/useMapEntities.js';
import { useMapCommands } from './hooks/useMapCommands.js';
import { useMapViewportInteraction } from './hooks/useMapViewportInteraction.js';
import { useMapGizmoAndMenu } from './hooks/useMapGizmoAndMenu.js';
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

const VIEW_3D_PRESET = { angleX: ((90 - 42) * Math.PI) / 180, angleY: 0, distance: 25 };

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
  const [cameraPose, setCameraPose] = useState({ angleX: ((90 - 42) * Math.PI) / 180, angleY: 0 });
  const handleCameraChange = useCallback(cam => {
    if (!cam) return;
    setCameraPose(prev =>
      Math.abs(prev.angleX - cam.angleX) < 0.005 && Math.abs(prev.angleY - cam.angleY) < 0.005
        ? prev
        : { angleX: cam.angleX, angleY: cam.angleY }
    );
  }, []);
  const [leftPanelOpen, setLeftPanelOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState('tools');
  const shellInspector = useShellInspector();
  const [localRightOpen, setLocalRightOpen] = useState(true);
  const setShellInspectorOpen = shellInspector?.setInspectorOpen;
  const rightPanelOpen = setShellInspectorOpen ? shellInspector.inspectorOpen : localRightOpen;
  const setRightPanelOpen = setShellInspectorOpen || setLocalRightOpen;
  const [gizmoMode, setGizmoMode] = useState('translate');
  const [contextMenu, setContextMenu] = useState(null);
  const cameraMatricesRef = useRef({ projectionMatrix: null, viewMatrix: null });
  const {
    layerVisibility,
    markerVisibility,
    hiddenEntityKeys,
    toggleSceneLayer,
    toggleLayerMarkers,
    soloSceneLayer,
    toggleSceneEntity,
    showAllSceneItems,
    visibleScene,
    hiddenSceneCount,
  } = useMapSceneVisibility({ sprites, objects, animatedTiles, lights, map });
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
    const snap = {
      cells: newCells === cells ? cells : structuredClone(newCells),
      heights: newHeights === heights ? heights : structuredClone(newHeights),
      attributes: newAttributes === attributes ? attributes : structuredClone(newAttributes),
      sprites: extras.sprites ? structuredClone(extras.sprites) : sprites,
      objects: extras.objects ? structuredClone(extras.objects) : objects,
      animatedTiles: extras.animatedTiles ? structuredClone(extras.animatedTiles) : animatedTiles,
      triggers: extras.triggers ? structuredClone(extras.triggers) : triggers,
      lights: extras.lights ? structuredClone(extras.lights) : lights,
    };
    mapHistory.push(snap, options);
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
      const parsed = parseIncomingMapContent(content);
      setMap(parsed.parsedMap);
      setCells(parsed.cells);
      setSprites(parsed.sprites);
      setObjects(parsed.objects);
      if (parsed.parsedMap) setTriggers(parsed.triggers);
      setLights(parsed.lights);
      setAnimatedTiles(parsed.animatedTiles);
      if (parsed.parsedCells?.length > 0) {
        setNewMapWidth(parsed.parsedCells[0]?.length || 17);
        setNewMapHeight(parsed.parsedCells.length || 19);
      }
      setHeights(parsed.heights);
      setAttributes(parsed.attributes);
      if (parsed.parsedCells) {
        pushHistory(parsed.parsedCells, parsed.heights, parsed.attributes, {
          sprites: parsed.parsedMap?.sprites ?? [],
          objects: parsed.parsedMap?.objects ?? [],
          animatedTiles: parsed.parsedMap?.animatedTiles ?? [],
          lights: parsed.lights,
          triggers: parsed.triggers,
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
    selectedObject: entities.selectedObject,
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
          markerVisibility,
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
      markerVisibility,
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

  const { activeGizmoTarget, contextMenuActions } = useMapGizmoAndMenu({
    editorMode,
    editorModeMachine,
    entities,
    brush,
    sprites,
    setSprites,
    objects,
    setObjects,
    lights,
    setLights,
    animatedTiles,
    cells,
    heights,
    attributes,
    setMap,
    setDirty,
    setGizmoMode,
    setLeftPanelOpen,
    setSidebarTab,
    pushHistory,
    onCreateAsset,
    onOpenAsset,
    toast,
  });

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
            <MapSidebarPanel
              sidebarTab={sidebarTab}
              setSidebarTab={setSidebarTab}
              hiddenSceneCount={hiddenSceneCount}
              cells={cells}
              sprites={sprites}
              objects={objects}
              animatedTiles={animatedTiles}
              lights={lights}
              map={map}
              layerVisibility={layerVisibility}
              markerVisibility={markerVisibility}
              hiddenEntityKeys={hiddenEntityKeys}
              toggleSceneLayer={toggleSceneLayer}
              toggleLayerMarkers={toggleLayerMarkers}
              soloSceneLayer={soloSceneLayer}
              toggleSceneEntity={toggleSceneEntity}
              showAllSceneItems={showAllSceneItems}
              entities={entities}
              editorMode={editorMode}
              currentTool={currentTool}
              toolMachine={toolMachine}
              paintingMachine={paintingMachine}
              selectedTile={selectedTile}
              setSelectedTile={setSelectedTile}
              tileOptions={tileOptions}
              tiles={tiles}
              tileset={tileset}
              atlasImage={atlasImage}
              currentHeight={currentHeight}
              setCurrentHeight={setCurrentHeight}
              autotileEnabled={autotileEnabled}
              setAutotileEnabled={setAutotileEnabled}
              preserveHeight={preserveHeight}
              setPreserveHeight={setPreserveHeight}
              heightBrushOp={heightBrushOp}
              setHeightBrushOp={setHeightBrushOp}
              structureBrush={structureBrush}
              setStructureBrush={setStructureBrush}
              heightHeatmap={heightHeatmap}
              setHeightHeatmap={setHeightHeatmap}
              layerInspector={<MapLayerInspector />}
            />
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
              onToggleRightPanel={() =>
                setShellInspectorOpen
                  ? setShellInspectorOpen(!rightPanelOpen)
                  : setLocalRightOpen(v => !v)
              }
              hasActiveInspector={hasActiveInspector}
              viewMode={viewMode}
              onRecenter={() => setCameraPreset({ nonce: Date.now(), ...cameraSeed })}
              onSwitch3D={() => {
                setViewMode('3D');
                setCameraPreset({ nonce: Date.now(), ...VIEW_3D_PRESET });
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
              activeLookPresetId={map?.lookPresetId || ''}
              onApplyLookPreset={preset => {
                setMap(prev => ({
                  ...(prev || {}),
                  lookPresetId: preset.id,
                  atmosphere: structuredClone(preset.atmosphere),
                  postProcessing: structuredClone(preset.postProcessing),
                }));
                setViewFlags(prev => ({ ...prev, atmosphere: true, shadows: true }));
                setDirty(true);
                toast?.info?.(`Applied 2.5HD Look: ${preset.label}`);
              }}
            />

            <MapCanvas
              onRender={handleRender}
              onInit={handleWebGLInit}
              onCellClick={handleCellClick}
              onCellHover={handleCellHover}
              onCameraChange={handleCameraChange}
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

            <MapCameraGizmo
              cameraPose={cameraPose}
              viewMode={viewMode}
              onOrbitDelta={(deltaAngleY, deltaAngleX) => {
                if (viewMode === '2D') setViewMode('3D');
                setCameraPreset({ nonce: Date.now() + Math.random(), deltaAngleY, deltaAngleX });
              }}
              onSnapView={({ angleX, angleY, viewMode: nextMode }) => {
                if (nextMode) setViewMode(nextMode);
                setCameraPreset({ nonce: Date.now() + Math.random(), angleX, angleY });
              }}
              onZoom={zoomFactor =>
                setCameraPreset({ nonce: Date.now() + Math.random(), zoomFactor })
              }
              onRecenter={() => setCameraPreset({ nonce: Date.now(), ...cameraSeed })}
              onToggleViewMode={() => {
                if (viewMode === '3D') {
                  setViewMode('2D');
                } else {
                  setViewMode('3D');
                  setCameraPreset({ nonce: Date.now(), ...VIEW_3D_PRESET });
                }
              }}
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

            <MapViewportStatusBar
              hoveredEntity={hoveredEntity}
              hoveredCell={hoveredCell}
              currentTool={currentTool}
              editorMode={editorMode}
              selectedTile={selectedTile}
              currentHeight={currentHeight}
              isPainting={isPainting}
              dirty={dirty}
            />
          </div>

          {(setShellInspectorOpen || rightPanelOpen) && (
            <ShellInspectorPortal title="Map Inspector">
              <aside className="map-editor__inspector" aria-label="Map Contextual Inspector">
                {hasActiveInspector ? (
                  <MapEntityInspector />
                ) : (
                  <div className="ps-empty-hint">Select a cell, sprite, or object to inspect.</div>
                )}
              </aside>
            </ShellInspectorPortal>
          )}
        </div>
      </div>
    </MapEditorProvider>
  );
}

export default UnifiedMapEditor;
