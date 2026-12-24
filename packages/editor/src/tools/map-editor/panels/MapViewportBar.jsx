/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – MapViewportBar (viewport toolbar strip & display popover)
 */

import { useEffect, useRef, useState } from 'react';
import { LAYER_LEGEND, getEditorModeLabel, getEditorModeHint } from '../model/mapUi.js';
import { ATMOSPHERE_LOOK_PRESETS } from './atmospherePresets.js';
import { ViewportFrameSwitcher } from '../../../shared/components/ViewportFrameSwitcher.jsx';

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
  sidebarTab = 'tools',
  hiddenSceneCount = 0,
  onOpenScenePanel = null,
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
  activeLookPresetId = null,
  onApplyLookPreset = null,
  viewportFrame = 'free',
  onChangeViewportFrame = null,
  showSafeGuides = false,
  onToggleSafeGuides = null,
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
        {onOpenScenePanel && (
          <button
            type="button"
            className={`map-segmented__btn map-segmented__btn--compact${leftPanelOpen && sidebarTab === 'scene' ? ' is-active' : ''}`}
            onClick={onOpenScenePanel}
            aria-pressed={leftPanelOpen && sidebarTab === 'scene'}
            title="Toggle Scene & Layers visibility panel"
          >
            {hiddenSceneCount > 0 ? `Layers (${hiddenSceneCount} hidden)` : 'Layers'}
          </button>
        )}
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
        {onChangeViewportFrame && (
          <ViewportFrameSwitcher
            value={viewportFrame}
            onChange={onChangeViewportFrame}
            showSafeGuides={showSafeGuides}
            onToggleSafeGuides={onToggleSafeGuides}
            includeFree
            compact
          />
        )}
        {onApplyLookPreset && (
          <select
            className="map-segmented__btn map-segmented__btn--compact map-editor__look-select"
            aria-label="2.5HD Look Preset"
            title="Apply a 1-click 2.5HD lighting, fog, and post-processing look preset"
            value={activeLookPresetId || ''}
            onChange={e => {
              const preset = ATMOSPHERE_LOOK_PRESETS.find(p => p.id === e.target.value);
              if (preset) onApplyLookPreset(preset);
            }}
          >
            <option value="">Look: Custom…</option>
            {ATMOSPHERE_LOOK_PRESETS.map(p => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        )}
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

export default MapViewportBar;
