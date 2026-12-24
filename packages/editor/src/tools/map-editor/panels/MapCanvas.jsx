/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – MapCanvas
 * Memoized map canvas.  Panel interactions (toolbar,
 * tabs, dialogs) change parent state constantly; the WebGL canvas
 * must not rerender for those.  React.memo with a targeted
 * comparator re-renders only when canvas-relevant inputs change:
 * viewMode, the cells/heights identity, the error banner, or the
 * camera seed.  Handler props are expected to be stable
 * (useCallback) in the parent.
 */

import React from 'react';
import WebGL3DCanvas from '../../../shared/WebGL3DCanvas.jsx';
import { ViewportFrameOverlay } from '../../../shared/components/ViewportFrameSwitcher.jsx';
import './MapCanvas.css';

/**
 * @param {*} prev - Prev.
 * @param {Record<string, any>} next - Next.
 * @returns {boolean}
 */
function propsEqual(prev, next) {
  return (
    prev.viewMode === next.viewMode &&
    prev.cells === next.cells &&
    prev.heights === next.heights &&
    prev.error === next.error &&
    prev.cameraSeed === next.cameraSeed &&
    prev.cameraPreset === next.cameraPreset &&
    prev.paintDragEnabled === next.paintDragEnabled &&
    prev.showGrid === next.showGrid &&
    prev.viewportFrame === next.viewportFrame &&
    prev.showSafeGuides === next.showSafeGuides &&
    prev.skyboxBackground === next.skyboxBackground &&
    prev.onRender === next.onRender &&
    prev.onInit === next.onInit &&
    prev.onCellClick === next.onCellClick &&
    prev.onCellHover === next.onCellHover &&
    prev.onCameraChange === next.onCameraChange
  );
}

export const MapCanvas = React.memo(function MapCanvas({
  onRender,
  onInit,
  onCellClick,
  onCellHover,
  viewMode,
  error,
  cells,
  heights,
  cameraSeed,
  cameraPreset = null,
  onCameraChange = null,
  paintDragEnabled = false,
  showGrid = true,
  onShowGridChange,
  viewportFrame = 'free',
  showSafeGuides = false,
  skyboxBackground = null,
}) {
  return (
    <div
      className="map-canvas"
      style={skyboxBackground ? { background: skyboxBackground } : undefined}
    >
      {error && (
        <div className="map-canvas__error" role="alert">
          {error}
        </div>
      )}
      <WebGL3DCanvas
        onRender={onRender}
        onInit={onInit}
        onCellClick={onCellClick}
        onCellHover={onCellHover}
        onCameraChange={onCameraChange}
        viewMode={viewMode}
        showControls={false}
        initialCamera={cameraSeed}
        cameraPreset={cameraPreset}
        paintDragEnabled={paintDragEnabled}
        showGrid={showGrid}
        onShowGridChange={onShowGridChange}
        transparentBackground={Boolean(skyboxBackground)}
      />
      <ViewportFrameOverlay presetId={viewportFrame} showSafeGuides={showSafeGuides} />
    </div>
  );
}, propsEqual);

export default MapCanvas;
