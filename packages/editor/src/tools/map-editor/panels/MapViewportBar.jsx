/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – MapViewportBar (viewport toolbar strip & display popover)
 */

import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { LAYER_LEGEND, getEditorModeLabel, getEditorModeHint } from '../model/mapUi.js';

/**
 * Renders the map editor viewport toolbar strip (view presets, Grid quick toggle,
 * Display popover for Skybox/Lights/Shadows/Textures/Atmosphere/Wireframe/Height Map,
 * panel toggles, and layer legend).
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
  const [displayOpen, setDisplayOpen] = useState(false);
  const displayMenuRef = useRef(null);

  useEffect(() => {
    if (!displayOpen) return undefined;
    const onDocDown = e => {
      if (displayMenuRef.current && !displayMenuRef.current.contains(e.target)) {
        setDisplayOpen(false);
      }
    };
    const onKey = e => {
      if (e.key === 'Escape') setDisplayOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [displayOpen]);

  const displayToggles = [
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

  const activeDisplayCount = displayToggles.filter(([, checked]) => Boolean(checked)).length;

  return (
    <div className="map-editor__toolbar-strip">
      <div className="map-editor__toolbar-group">
        <span className="map-editor__meta-pill map-editor__meta-pill--mode">
          {getEditorModeLabel(editorMode)}
        </span>
        <span>{getEditorModeHint(editorMode, currentTool)}</span>
      </div>
      <div className="map-editor__toolbar-group">
        <button
          type="button"
          className={`map-segmented__btn map-segmented__btn--compact${leftPanelOpen ? ' is-active' : ''}`}
          onClick={onToggleLeftPanel}
          aria-pressed={leftPanelOpen}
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
          aria-pressed={viewMode === '3D'}
          title="Switch to 3D Isometric view"
        >
          3D Iso
        </button>
        <button
          type="button"
          className={`map-segmented__btn map-segmented__btn--compact${viewMode === '2D' ? ' is-active' : ''}`}
          onClick={onSwitch2D}
          aria-pressed={viewMode === '2D'}
          title="Switch to 2D Top-Down view"
        >
          2D Top
        </button>
        <button
          type="button"
          className={`map-segmented__btn map-segmented__btn--compact${showGrid ? ' is-active' : ''}`}
          onClick={onToggleGrid}
          aria-pressed={showGrid}
          title="Toggle tile grid overlay"
        >
          Grid
        </button>
        <div className="map-editor__display-menu" ref={displayMenuRef}>
          <button
            type="button"
            className={`map-segmented__btn map-segmented__btn--compact${displayOpen ? ' is-active' : ''}`}
            onClick={() => setDisplayOpen(v => !v)}
            aria-haspopup="menu"
            aria-expanded={displayOpen}
            title="Viewport display & shading layers"
          >
            Display ({activeDisplayCount}/{displayToggles.length}) ▾
          </button>
          {displayOpen && (
            <div
              className="map-editor__display-popover"
              role="menu"
              aria-label="Viewport display options"
            >
              {displayToggles.map(([label, checked, onChange, tip]) => (
                <label
                  key={label}
                  className="map-editor__display-item"
                  title={tip}
                  role="menuitemcheckbox"
                  aria-checked={Boolean(checked)}
                >
                  <input type="checkbox" checked={Boolean(checked)} onChange={onChange} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          )}
        </div>
        {hasActiveInspector && (
          <button
            type="button"
            className={`map-segmented__btn map-segmented__btn--compact${rightPanelOpen ? ' is-active' : ''}`}
            onClick={onToggleRightPanel}
            aria-pressed={rightPanelOpen}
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
