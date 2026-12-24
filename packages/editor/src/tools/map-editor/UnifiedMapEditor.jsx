/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – UnifiedMapEditor (3-region WebGL 2D/3D map composer shell)
 */

import { useState, useEffect, useRef, useMemo } from 'react';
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
import { inBounds } from './model/mapDocument.js';
import { applyProceduralZoneToEditor } from './model/proceduralZone.js';
import { useMapDocumentState } from './hooks/useMapDocumentState.js';
import { useMapWebGLRenderer } from './hooks/useMapWebGLRenderer.js';
import { useMapPackageAssets } from './hooks/useMapPackageAssets.js';
import { useMapBrushTools } from './hooks/useMapBrushTools.js';
import { useMapEntities } from './hooks/useMapEntities.js';
import { useMapEditorUiState } from './hooks/useMapEditorUiState.js';
import { useMapViewportControls } from './hooks/useMapViewportControls.js';
import { useMapCommands } from './hooks/useMapCommands.js';
import { useMapViewportInteraction } from './hooks/useMapViewportInteraction.js';
import { useMapGizmoAndMenu } from './hooks/useMapGizmoAndMenu.js';
import { SKYBOX_PRESETS, isPortalSprite } from './render/mapWebGLRenderer.js';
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

  // Map document state, undo/redo history, parsing, and save
  const doc = useMapDocumentState({
    content,
    onSave,
    documentPath,
    entryName,
    onRegisterUndoHandler,
    toast,
  });
  const {
    map,
    setMap,
    cells,
    setCells,
    heights,
    setHeights,
    attributes,
    setAttributes,
    sprites,
    setSprites,
    objects,
    setObjects,
    triggers,
    setTriggers,
    lights,
    setLights,
    animatedTiles,
    setAnimatedTiles,
    dirty,
    setDirty,
    error,
    newMapWidth,
    setNewMapWidth,
    newMapHeight,
    setNewMapHeight,
    mapHistory,
    pushHistory,
    createDefaultGrid,
  } = doc;

  // Consolidated viewport & brush UI state
  const ui = useMapEditorUiState();
  const {
    selectedTile,
    setSelectedTile,
    autotileEnabled,
    setAutotileEnabled,
    preserveHeight,
    setPreserveHeight,
    heightBrushOp,
    setHeightBrushOp,
    structureBrush,
    setStructureBrush,
    heightHeatmap,
    setHeightHeatmap,
    currentHeight,
    setCurrentHeight,
    showGrid,
    setShowGrid,
    lightsEnabled,
    setLightsEnabled,
    skyboxEnabled,
    viewMode,
    leftPanelOpen,
    setLeftPanelOpen,
    sidebarTab,
    setSidebarTab,
    localRightOpen,
    setLocalRightOpen,
    gizmoMode,
    setGizmoMode,
    viewportFrame,
    setViewportFrame,
    showSafeGuides,
    setShowSafeGuides,
  } = ui;

  const autotileInitRef = useRef(null);
  const shellInspector = useShellInspector();
  const setShellInspectorOpen = shellInspector?.setInspectorOpen;
  const rightPanelOpen = setShellInspectorOpen ? shellInspector.inspectorOpen : localRightOpen;
  const setRightPanelOpen = setShellInspectorOpen || setLocalRightOpen;
  const [contextMenu, setContextMenu] = useState(null);
  const sceneVisibility = useMapSceneVisibility({ sprites, objects, animatedTiles, lights, map });
  const { markerVisibility, visibleScene, hiddenSceneCount } = sceneVisibility;
  const [selectedCell, setSelectedCell] = useState(null);
  const [rectStart, setRectStart] = useState(null);
  const [lineStart, setLineStart] = useState(null);
  const [hoveredCell, setHoveredCell] = useState(null);
  const [hoveredEntity, setHoveredEntity] = useState(null);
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

  // WebGL renderer state & frame draw loop
  const glRenderer = useMapWebGLRenderer({
    cells,
    heights,
    attributes,
    selectedCell,
    hoveredCellRef,
    hoveredEntityRef,
    overlayStateRef,
    entities,
    tiles,
    geometry,
    tileset,
    textureAtlas,
    visibleScene,
    markerVisibility,
    lightsEnabled,
    heightHeatmap,
    map,
    viewMode,
    pkg,
  });
  const {
    glStateRef,
    cameraMatricesRef,
    atlasImage,
    viewFlags,
    setViewFlags,
    toggleViewFlag,
    cameraSeed,
    cameraPreset,
    setCameraPreset,
    cameraPose,
    handleCameraChange,
    handleWebGLInit,
    handleRender,
  } = glRenderer;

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

  // Canvas hover, drag-paint, and picking interactions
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
    setAttributes,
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

  const mapEditorContextValue = useMemo(
    () => ({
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
      ...ui,
      currentTool,
      toolMachine,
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
    }),
    [
      entities,
      pkg,
      editorMode,
      editorModeMachine,
      documentPath,
      entryName,
      selectedCell,
      map,
      cells,
      heights,
      attributes,
      tileOptions,
      atlasImage,
      ui,
      currentTool,
      toolMachine,
      newMapWidth,
      newMapHeight,
      brush.resizeMap,
      brush.clearMap,
      tiles,
      lights,
      sprites,
      objects,
      animatedTiles,
      triggers,
      portalEntries,
      manifest,
      confirm,
      toast,
      onOpenAsset,
      onCreateAsset,
      onNewNpc,
      onNewPortal,
    ]
  );

  const { viewportBarHandlers, cameraGizmoHandlers } = useMapViewportControls({
    ui,
    rightPanelOpen,
    setShellInspectorOpen,
    setCameraPreset,
    cameraSeed,
    setMap,
    setViewFlags,
    setDirty,
    toast,
  });

  if (!cells.length) {
    return (
      <MapNoGridState
        rootRef={rootRef}
        newMapWidth={newMapWidth}
        newMapHeight={newMapHeight}
        onCreateDefaultGrid={() => createDefaultGrid(tiles)}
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
              {...sceneVisibility}
              cells={cells}
              sprites={sprites}
              objects={objects}
              animatedTiles={animatedTiles}
              lights={lights}
              map={map}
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
              sidebarTab={sidebarTab}
              hiddenSceneCount={hiddenSceneCount}
              rightPanelOpen={rightPanelOpen}
              hasActiveInspector={hasActiveInspector}
              viewMode={viewMode}
              showGrid={showGrid}
              skyboxEnabled={skyboxEnabled}
              lightsEnabled={lightsEnabled}
              heightHeatmap={heightHeatmap}
              viewFlags={viewFlags}
              onToggleViewFlag={toggleViewFlag}
              activeLookPresetId={map?.lookPresetId || ''}
              viewportFrame={viewportFrame}
              onChangeViewportFrame={setViewportFrame}
              showSafeGuides={showSafeGuides}
              onToggleSafeGuides={setShowSafeGuides}
              {...viewportBarHandlers}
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
              viewportFrame={viewportFrame}
              showSafeGuides={showSafeGuides}
              skyboxBackground={
                skyboxEnabled
                  ? SKYBOX_PRESETS.find(
                      p => p.id === (map?.skyboxShader || map?.skybox || 'cosmic')
                    )?.bg || SKYBOX_PRESETS[0].bg
                  : null
              }
            />

            <MapCameraGizmo cameraPose={cameraPose} viewMode={viewMode} {...cameraGizmoHandlers} />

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
              cells={cells}
              heights={heights}
              attributes={attributes}
              sprites={sprites}
              objects={objects}
              lights={lights}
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
