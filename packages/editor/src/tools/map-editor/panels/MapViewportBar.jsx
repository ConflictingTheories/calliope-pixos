/*
 * PixoSpritz – Editor – MapViewportBar (viewport toolbar strip & preview toggles)
 * Copyright (c) 2022-2026 Kyle Derby MacInnis
 */

import PropTypes from 'prop-types';
import { LAYER_LEGEND, getEditorModeLabel, getEditorModeHint } from '../model/mapUi.js';

/**
 * Renders the map editor viewport toolbar strip (view presets, Grid/Skybox/Lights/
 * Shadows/Textures/Atmosphere/Wireframe preview toggles, panel toggles, and layer legend).
 * @param {Record<string, any>} props - Component props.
 * @returns {JSX.Element}
 */
export function MapViewportBar({
  editorMode,
  currentTool,
  leftPanelOpen,
  onToggleLeftPanel,
  rightPanelOpen,
  onToggleRightPanel,
  hasActiveInspector,
  viewMode,
  onRecenter,
  onSwitch3D,
  onSwitch2D,
  showGrid,
  onToggleGrid,
  skyboxEnabled,
  onToggleSkybox,
  lightsEnabled,
  onToggleLights,
  heightHeatmap = false,
  onToggleHeightHeatmap,
  viewFlags,
  onToggleViewFlag,
}) {
  const toggles = [
    ['Grid', showGrid, onToggleGrid, 'Toggle tile grid overlay'],
    ['Skybox', skyboxEnabled, onToggleSkybox, 'Toggle skybox background'],
    ['Lights', lightsEnabled, onToggleLights, 'Toggle scene lighting'],
    ['Shadows', viewFlags.shadows, () => onToggleViewFlag('shadows'), 'Toggle directional shadows'],
    [
      'Textures',
      viewFlags.textures,
      () => onToggleViewFlag('textures'),
      'Toggle terrain and 3D model textures',
    ],
    [
      'Atmosphere',
      viewFlags.atmosphere,
      () => onToggleViewFlag('atmosphere'),
      'Toggle fog, atmosphere, and post-processing',
    ],
    [
      'Wireframe',
      viewFlags.wireframe,
      () => onToggleViewFlag('wireframe'),
      'Toggle 3D wireframe overlay',
    ],
    ...(onToggleHeightHeatmap
      ? [['Height Map', heightHeatmap, onToggleHeightHeatmap, 'Toggle elevation heatmap tint']]
      : []),
  ];

  return (
    <div className="map-editor__toolbar-strip">
      <div className="map-editor__toolbar-group">
        <span
          className="map-editor__meta-pill"
          style={{ textTransform: 'capitalize', color: 'var(--color-brand-secondary)' }}
        >
          {getEditorModeLabel(editorMode)}
        </span>
        <span>{getEditorModeHint(editorMode, currentTool)}</span>
      </div>
      <div className="map-editor__toolbar-group">
        <button
          type="button"
          className={`map-segmented__btn map-segmented__btn--compact${leftPanelOpen ? ' is-active' : ''}`}
          onClick={onToggleLeftPanel}
          title="Toggle left tool panel"
        >
          {leftPanelOpen ? '◀ Tools' : '▶ Tools'}
        </button>
        <button
          type="button"
          className="map-segmented__btn map-segmented__btn--compact"
          onClick={onRecenter}
          title="Recenter camera on map"
        >
          Recenter
        </button>
        <button
          type="button"
          className={`map-segmented__btn map-segmented__btn--compact${viewMode === '3D' ? ' is-active' : ''}`}
          onClick={onSwitch3D}
          title="Switch to 3D Isometric view"
        >
          3D Iso
        </button>
        <button
          type="button"
          className={`map-segmented__btn map-segmented__btn--compact${viewMode === '2D' ? ' is-active' : ''}`}
          onClick={onSwitch2D}
          title="Switch to 2D Top-Down view"
        >
          2D Top
        </button>
        {toggles.map(([label, checked, onChange, tip]) => (
          <label key={label} className="map-editor__toggle ps-text-xs" title={tip}>
            <input type="checkbox" checked={checked} onChange={onChange} />
            {label}
          </label>
        ))}
        {hasActiveInspector && (
          <button
            type="button"
            className={`map-segmented__btn map-segmented__btn--compact${rightPanelOpen ? ' is-active' : ''}`}
            onClick={onToggleRightPanel}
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
  );
}

MapViewportBar.propTypes = {
  editorMode: PropTypes.string.isRequired,
  currentTool: PropTypes.string.isRequired,
  leftPanelOpen: PropTypes.bool.isRequired,
  onToggleLeftPanel: PropTypes.func.isRequired,
  rightPanelOpen: PropTypes.bool.isRequired,
  onToggleRightPanel: PropTypes.func.isRequired,
  hasActiveInspector: PropTypes.bool.isRequired,
  viewMode: PropTypes.string.isRequired,
  onRecenter: PropTypes.func.isRequired,
  onSwitch3D: PropTypes.func.isRequired,
  onSwitch2D: PropTypes.func.isRequired,
  showGrid: PropTypes.bool.isRequired,
  onToggleGrid: PropTypes.func.isRequired,
  skyboxEnabled: PropTypes.bool.isRequired,
  onToggleSkybox: PropTypes.func.isRequired,
  lightsEnabled: PropTypes.bool.isRequired,
  onToggleLights: PropTypes.func.isRequired,
  heightHeatmap: PropTypes.bool,
  onToggleHeightHeatmap: PropTypes.func,
  viewFlags: PropTypes.shape({
    shadows: PropTypes.bool,
    textures: PropTypes.bool,
    atmosphere: PropTypes.bool,
    wireframe: PropTypes.bool,
  }).isRequired,
  onToggleViewFlag: PropTypes.func.isRequired,
};

export default MapViewportBar;
