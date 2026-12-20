/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { ResizablePanel } from '../../../shell/ResizablePanel.jsx';
import { setTool, paintToolChange } from '../mapEditorMachines.js';
import { MapToolbar } from './MapToolbar.jsx';
import { MapDioramaOutliner } from './MapDioramaOutliner.jsx';

/**
 * Collapsible, resizable left sidebar for UnifiedMapEditor with Tools & Scene tabs.
 */
export function MapSidebarPanel({
  sidebarTab,
  setSidebarTab,
  hiddenSceneCount,
  cells,
  sprites,
  objects,
  animatedTiles,
  lights,
  map,
  layerVisibility,
  markerVisibility,
  hiddenEntityKeys,
  toggleSceneLayer,
  toggleLayerMarkers,
  soloSceneLayer,
  toggleSceneEntity,
  showAllSceneItems,
  entities,
  editorMode,
  currentTool,
  toolMachine,
  paintingMachine,
  selectedTile,
  setSelectedTile,
  tileOptions,
  tiles,
  tileset,
  atlasImage,
  currentHeight,
  setCurrentHeight,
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
  layerInspector,
}) {
  return (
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
              <span className="map-sidebar-tabs__badge" title={`${hiddenSceneCount} hidden`}>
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
            markerVisibility={markerVisibility}
            hiddenEntityKeys={hiddenEntityKeys}
            onToggleLayer={toggleSceneLayer}
            onToggleLayerMarkers={toggleLayerMarkers}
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
              <summary className="map-collapsible__summary">Layer Properties &amp; Items</summary>
              {layerInspector}
            </details>
          </>
        )}
      </div>
    </ResizablePanel>
  );
}

/**
 * Floating bottom status bar for the Map Editor viewport.
 */
export function MapViewportStatusBar({
  hoveredEntity,
  hoveredCell,
  currentTool,
  editorMode,
  selectedTile,
  currentHeight,
  isPainting,
  dirty,
}) {
  return (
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
          Brush: <strong>{editorMode === 'tiles' ? selectedTile || '—' : editorMode}</strong>
        </span>
        <span className="map-editor__statusbar-sep" />
        <span>Z {currentHeight}</span>
      </div>
      <div className="map-editor__toolbar-group">
        {isPainting && <span>Painting…</span>}
        {dirty ? <span className="map-editor__dirty">Unsaved changes</span> : <span>Saved</span>}
      </div>
    </div>
  );
}
