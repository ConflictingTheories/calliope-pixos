/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Enhanced Map Editor
 * ---------------------------------------------------------------
 * Copyright (c) 2022‑2025  Kyle Derby MacInnis
 *
 * Thin composition shell for the 3-region WebGL 2D/3D map editor:
 * - render/mapWebGLRenderer.js (WebGL terrain/skirt caching, picking, model preview)
 * - hooks/useMapPackageAssets.js (ZIP asset discovery, GLTF clips, tileset hot-reload)
 * - hooks/useMapBrushTools.js (tile/height brush, fill, rect, line, copy/paste, resize)
 * - hooks/useMapEntities.js (entity selection, picking, CRUD)
 * - hooks/useMapCommands.js (commands, keymaps, px:map-mode events)
 * - hooks/useMapViewportInteraction.js (hover, drag-painting, cell/entity click picking)
 * - hooks/useMapHistory.js (single-source undo/redo store)
 * - panels/MapLayerInspector.jsx & panels/MapEntityInspector.jsx
 */

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import PropTypes from 'prop-types';
import { Button } from '../ui';
import { useConfirm } from '../shared/hooks/useConfirm.jsx';
import { useToast } from '../shared/components/Toast.jsx';
import { useMachine } from '../shared/hooks/useMachine.js';
import { MapToolbar } from './panels/MapToolbar.jsx';
import { MapTopBar } from './panels/MapTopBar.jsx';
import { MapCanvas } from './panels/MapCanvas.jsx';
import { MapLayerInspector } from './panels/MapLayerInspector.jsx';
import { MapEntityInspector } from './panels/MapEntityInspector.jsx';
import { ResizablePanel } from '../shell/ResizablePanel.jsx';
import { createEditorModeMachine, setEditorMode, createToolMachine, setTool, createPaintingMachine, paintToolChange } from './mapEditorMachines.js';
import { buildMapSaveDocument, normalizeLight, inBounds } from './model/mapDocument.js';
import { applyProceduralZoneToEditor } from './model/proceduralZone.js';
import { useMapHistory } from './hooks/useMapHistory.js';
import { useMapPackageAssets } from './hooks/useMapPackageAssets.js';
import { useMapBrushTools } from './hooks/useMapBrushTools.js';
import { useMapEntities } from './hooks/useMapEntities.js';
import { useMapCommands } from './hooks/useMapCommands.js';
import { useMapViewportInteraction } from './hooks/useMapViewportInteraction.js';
import { useShellSave } from '../shared/hooks/useShellSave.js';
import { LAYER_LEGEND } from './model/mapUi.js';
import { SKYBOX_PRESETS, isPortalSprite, createMapGLState, disposeMapGLState, initMapGLProgram, loadMapGLAtlasTexture, renderMapGLFrame } from './render/mapWebGLRenderer.js';
import '../shell/ResizablePanel.css';
import './UnifiedMapEditor.css';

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
  const [error, setError] = useState(null);
  const [viewMode, setViewMode] = useState('3D');
  const [cameraPreset, setCameraPreset] = useState(null);
  const [leftPanelOpen, setLeftPanelOpen] = useState(true);
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [selectedCell, setSelectedCell] = useState(null);
  const [atlasImage, setAtlasImage] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [rectStart, setRectStart] = useState(null);
  const [lineStart, setLineStart] = useState(null);
  const [newMapWidth, setNewMapWidth] = useState(17);
  const [newMapHeight, setNewMapHeight] = useState(19);
  const [hoveredCell, setHoveredCell] = useState(null);

  const mapPathRef = useRef(null);
  const rootRef = useRef(null);
  const strokeActiveRef = useRef(false);
  const copyRef = useRef(null);
  const pasteRef = useRef(null);
  const cellCallbacksRef = useRef({});
  const hoveredCellRef = useRef(null);
  hoveredCellRef.current = hoveredCell;

  // State machines
  const editorModeMachine = useMemo(() => createEditorModeMachine(), []);
  const editorMode = useMachine(editorModeMachine).state;
  const toolMachine = useMemo(() => createToolMachine(), []);
  const currentTool = useMachine(toolMachine).state;
  const paintingMachine = useMemo(() => createPaintingMachine(), []);
  const paintingState = useMachine(paintingMachine);
  const isPainting = paintingState.matches('painting');
  const lastPaintedCell = paintingState.context.lastCell;

  // Single-source history store (ED-02)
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
    mapHistory.push(snapshot, options);
    setDirty(true);
  }

  // Package asset discovery & live tileset hot-reload
  const setObjectTypeDefaultRef = useRef(null);
  const pkg = useMapPackageAssets({
    zip,
    manifest,
    map,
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
    heightBrushOp, structureBrush,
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
  };

  // WebGL renderer state
  const glStateRef = useRef(null);
  if (!glStateRef.current) glStateRef.current = createMapGLState();
  const textureAtlasRef = useRef(textureAtlas);
  textureAtlasRef.current = textureAtlas;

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

  // Canvas hover, drag-paint, and picking interactions
  const { handleCellHover, handleCellClick } = useMapViewportInteraction({
    cells,
    heights,
    tiles,
    geometry,
    viewMode,
    glStateRef,
    setHoveredCell,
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
  });

  const handleWebGLInit = useCallback(gl => {
    initMapGLProgram(glStateRef.current, gl, textureAtlasRef.current, setAtlasImage);
  }, []);

  const handleRender = useCallback(
    (gl, projectionMatrix, viewMatrix, camera, showGridFlag, cameraPos) => {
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
          selectedSprite: entities.selectedSprite,
          selectedObject: entities.selectedObject,
          selectedLight: entities.selectedLight,
          tiles,
          geometry,
          tileset,
          sprites,
          objects,
          animatedTiles,
          lights,
          lightsEnabled,
          heightHeatmap,
          atmosphere: map?.atmosphere,
          emitters: map?.emitters,
          modelMeshCache: pkg.modelMeshCacheRef.current,
        }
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
      sprites,
      objects,
      animatedTiles,
      lights,
      lightsEnabled,
      heightHeatmap,
      map?.atmosphere,
      map?.emitters,
      pkg.modelMeshVersion,
      atlasImage,
    ]
  );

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
      (editorMode === 'lights' &&
        entities.selectedLight != null &&
        lights[entities.selectedLight]) ||
      (selectedCell && inBounds(cells, selectedCell.x, selectedCell.y))
  );

  return (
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
        viewMode={viewMode}
        setViewMode={setViewMode}
        mapHistory={mapHistory}
        selectedCell={selectedCell}
        onTestScene={onTestScene}
        onSave={handleSave}
        dirty={dirty}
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

              <MapLayerInspector
                {...entities}
                {...pkg}
                editorMode={editorMode}
                editorModeMachine={editorModeMachine}
                documentPath={documentPath}
                entryName={entryName}
                selectedCell={selectedCell}
                setSelectedCell={setSelectedCell}
                map={map}
                setMap={setMap}
                cells={cells}
                heights={heights}
                attributes={attributes}
                setAttributes={setAttributes}
                tileOptions={tileOptions}
                atlasImage={atlasImage}
                currentTool={currentTool}
                toolMachine={toolMachine}
                selectedTile={selectedTile}
                setSelectedTile={setSelectedTile}
                currentHeight={currentHeight}
                setCurrentHeight={setCurrentHeight}
                preserveHeight={preserveHeight}
                setPreserveHeight={setPreserveHeight}
                heightBrushOp={heightBrushOp}
                setHeightBrushOp={setHeightBrushOp}
                heightHeatmap={heightHeatmap}
                setHeightHeatmap={setHeightHeatmap}
                autotileEnabled={autotileEnabled}
                setAutotileEnabled={setAutotileEnabled}
                showGrid={showGrid}
                setShowGrid={setShowGrid}
                lightsEnabled={lightsEnabled}
                setLightsEnabled={setLightsEnabled}
                skyboxEnabled={skyboxEnabled}
                setSkyboxEnabled={setSkyboxEnabled}
                newMapWidth={newMapWidth}
                setNewMapWidth={setNewMapWidth}
                newMapHeight={newMapHeight}
                setNewMapHeight={setNewMapHeight}
                resizeMap={brush.resizeMap}
                clearMap={brush.clearMap}
                onGenerateProcedural={opts =>
                  applyProceduralZoneToEditor(opts, {
                    tiles, setCells, setHeights, setAttributes, setNewMapWidth, setNewMapHeight,
                    setMap, lights, setLights, sprites, setSprites, pushHistory, toast,
                  })
                }
                confirm={confirm}
                toast={toast}
                sprites={sprites}
                setSprites={setSprites}
                objects={objects}
                animatedTiles={animatedTiles}
                lights={lights}
                triggers={triggers}
                setTriggers={setTriggers}
                portalEntries={portalEntries}
                manifest={manifest}
                pushHistory={pushHistory}
                setDirty={setDirty}
                onOpenAsset={onOpenAsset}
                onCreateAsset={onCreateAsset}
                onNewNpc={onNewNpc}
                onNewPortal={onNewPortal}
              />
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
              {hasActiveInspector && (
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

        {hasActiveInspector && rightPanelOpen && (
          <aside className="map-editor__inspector" aria-label="Map Contextual Inspector">
            <MapEntityInspector
              {...entities}
              {...pkg}
              editorMode={editorMode}
              cells={cells}
              heights={heights}
              attributes={attributes}
              setAttributes={setAttributes}
              sprites={sprites}
              setSprites={setSprites}
              objects={objects}
              setObjects={setObjects}
              animatedTiles={animatedTiles}
              setAnimatedTiles={setAnimatedTiles}
              lights={lights}
              setLights={setLights}
              selectedCell={selectedCell}
              setSelectedCell={setSelectedCell}
              manifest={manifest}
              pushHistory={pushHistory}
              onOpenAsset={onOpenAsset}
              onCreateAsset={onCreateAsset}
              toast={toast}
            />
          </aside>
        )}
      </div>
    </div>
  );
}

UnifiedMapEditor.propTypes = {
  content: PropTypes.oneOfType([PropTypes.string, PropTypes.object, PropTypes.array]),
  onSave: PropTypes.func,
  tileset: PropTypes.shape({ name: PropTypes.string }),
  geometry: PropTypes.object,
  tiles: PropTypes.object,
  textureAtlas: PropTypes.string,
  zip: PropTypes.shape({ root: PropTypes.object, entries: PropTypes.func }),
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
