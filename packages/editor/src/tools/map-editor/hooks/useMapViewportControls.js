/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useCallback } from 'react';

export const VIEW_3D_PRESET = {
  angleX: ((90 - 42) * Math.PI) / 180,
  angleY: 0,
  distance: 25,
};

/**
 * Consolidates viewport bar & camera gizmo action handlers for UnifiedMapEditor.
 */
export function useMapViewportControls({
  ui,
  rightPanelOpen,
  setShellInspectorOpen,
  setCameraPreset,
  cameraSeed,
  setMap,
  setViewFlags,
  setDirty,
  toast,
}) {
  const {
    leftPanelOpen,
    setLeftPanelOpen,
    sidebarTab,
    setSidebarTab,
    setLocalRightOpen,
    viewMode,
    setViewMode,
    setShowGrid,
    setSkyboxEnabled,
    setLightsEnabled,
    setHeightHeatmap,
  } = ui;

  const onToggleLeftPanel = useCallback(() => setLeftPanelOpen(v => !v), [setLeftPanelOpen]);

  const onOpenScenePanel = useCallback(() => {
    if (leftPanelOpen && sidebarTab === 'scene') {
      setSidebarTab('tools');
    } else {
      setLeftPanelOpen(true);
      setSidebarTab('scene');
    }
  }, [leftPanelOpen, sidebarTab, setLeftPanelOpen, setSidebarTab]);

  const onToggleRightPanel = useCallback(() => {
    if (setShellInspectorOpen) setShellInspectorOpen(!rightPanelOpen);
    else setLocalRightOpen(v => !v);
  }, [setShellInspectorOpen, rightPanelOpen, setLocalRightOpen]);

  const onRecenter = useCallback(
    () => setCameraPreset({ nonce: Date.now(), ...cameraSeed }),
    [setCameraPreset, cameraSeed]
  );

  const onSwitch3D = useCallback(() => {
    setViewMode('3D');
    setCameraPreset({ nonce: Date.now(), ...VIEW_3D_PRESET });
  }, [setViewMode, setCameraPreset]);

  const onSwitch2D = useCallback(() => setViewMode('2D'), [setViewMode]);
  const onToggleGrid = useCallback(() => setShowGrid(v => !v), [setShowGrid]);
  const onToggleSkybox = useCallback(() => setSkyboxEnabled(v => !v), [setSkyboxEnabled]);
  const onToggleLights = useCallback(() => setLightsEnabled(v => !v), [setLightsEnabled]);
  const onToggleHeightHeatmap = useCallback(() => setHeightHeatmap(v => !v), [setHeightHeatmap]);

  const onApplyLookPreset = useCallback(
    preset => {
      setMap(prev => ({
        ...(prev || {}),
        lookPresetId: preset.id,
        atmosphere: structuredClone(preset.atmosphere),
        postProcessing: structuredClone(preset.postProcessing),
      }));
      setViewFlags(prev => ({ ...prev, atmosphere: true, shadows: true }));
      setDirty(true);
      toast?.info?.(`Applied 2.5HD Look: ${preset.label}`);
    },
    [setMap, setViewFlags, setDirty, toast]
  );

  const onOrbitDelta = useCallback(
    (deltaAngleY, deltaAngleX) => {
      if (viewMode === '2D') setViewMode('3D');
      setCameraPreset({ nonce: Date.now() + Math.random(), deltaAngleY, deltaAngleX });
    },
    [viewMode, setViewMode, setCameraPreset]
  );

  const onSnapView = useCallback(
    ({ angleX, angleY, viewMode: nextMode }) => {
      if (nextMode) setViewMode(nextMode);
      setCameraPreset({ nonce: Date.now() + Math.random(), angleX, angleY });
    },
    [setViewMode, setCameraPreset]
  );

  const onZoom = useCallback(
    zoomFactor => setCameraPreset({ nonce: Date.now() + Math.random(), zoomFactor }),
    [setCameraPreset]
  );

  const onToggleViewMode = useCallback(() => {
    const next = viewMode === '3D' ? '2D' : '3D';
    setViewMode(next);
    if (next === '3D') setCameraPreset({ nonce: Date.now(), ...VIEW_3D_PRESET });
  }, [viewMode, setViewMode, setCameraPreset]);

  return {
    viewportBarHandlers: {
      onToggleLeftPanel,
      onOpenScenePanel,
      onToggleRightPanel,
      onRecenter,
      onSwitch3D,
      onSwitch2D,
      onToggleGrid,
      onToggleSkybox,
      onToggleLights,
      onToggleHeightHeatmap,
      onApplyLookPreset,
    },
    cameraGizmoHandlers: {
      onOrbitDelta,
      onSnapView,
      onZoom,
      onRecenter,
      onToggleViewMode,
    },
  };
}
