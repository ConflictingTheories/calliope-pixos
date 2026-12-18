/*
 * ---------------------------------------------------------------
 *             PixoSpritz – Editor – MapCanvas
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * (P3-07) Memoized map canvas.  Panel interactions (toolbar,
 * tabs, dialogs) change parent state constantly; the WebGL canvas
 * must not rerender for those.  React.memo with a targeted
 * comparator re-renders only when canvas-relevant inputs change:
 * viewMode, the cells/heights identity, the error banner, or the
 * camera seed.  Handler props are expected to be stable
 * (useCallback) in the parent.
 */

import React from 'react';
import PropTypes from 'prop-types';
import WebGL3DCanvas from '../../../shared/WebGL3DCanvas.jsx';
import './MapCanvas.css';

/**
 * Executes props equal.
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
    prev.skyboxBackground === next.skyboxBackground &&
    prev.onRender === next.onRender &&
    prev.onInit === next.onInit &&
    prev.onCellClick === next.onCellClick &&
    prev.onCellHover === next.onCellHover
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
  paintDragEnabled = false,
  showGrid = true,
  onShowGridChange,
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
        viewMode={viewMode}
        showControls={false}
        initialCamera={cameraSeed}
        cameraPreset={cameraPreset}
        paintDragEnabled={paintDragEnabled}
        showGrid={showGrid}
        onShowGridChange={onShowGridChange}
        transparentBackground={Boolean(skyboxBackground)}
      />
    </div>
  );
}, propsEqual);

MapCanvas.propTypes = {
  onRender: PropTypes.func,
  onInit: PropTypes.func,
  onCellClick: PropTypes.func,
  onCellHover: PropTypes.func,
  viewMode: PropTypes.string,
  error: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  cells: PropTypes.array,
  heights: PropTypes.array,
  cameraSeed: PropTypes.object,
  cameraPreset: PropTypes.object,
  paintDragEnabled: PropTypes.bool,
  showGrid: PropTypes.bool,
  onShowGridChange: PropTypes.func,
  skyboxBackground: PropTypes.string,
};

export default MapCanvas;
