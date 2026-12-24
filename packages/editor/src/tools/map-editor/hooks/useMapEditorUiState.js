import { useCallback, useReducer } from 'react';

const INITIAL_UI_STATE = {
  selectedTile: 'FLOOR',
  autotileEnabled: false,
  preserveHeight: true,
  heightBrushOp: 'set',
  structureBrush: { dir: 'N', underpassWalkable: true },
  heightHeatmap: false,
  currentHeight: 0,
  showGrid: true,
  lightsEnabled: true,
  skyboxEnabled: true,
  viewMode: '3D',
  leftPanelOpen: true,
  sidebarTab: 'tools',
  localRightOpen: true,
  gizmoMode: 'translate',
  viewportFrame: 'free',
  showSafeGuides: false,
};

function mapUiReducer(state, action) {
  if (action.type === 'SET') {
    const prev = state[action.key];
    const next = typeof action.value === 'function' ? action.value(prev) : action.value;
    if (Object.is(prev, next)) return state;
    return { ...state, [action.key]: next };
  }
  return state;
}

/**
 * Consolidated reducer-backed UI & brush state slice for UnifiedMapEditor.
 * Replaces 15 independent `useState` hooks with a single predictable state container.
 */
export function useMapEditorUiState() {
  const [ui, dispatch] = useReducer(mapUiReducer, INITIAL_UI_STATE);

  const setField = useCallback(key => value => dispatch({ type: 'SET', key, value }), []);

  return {
    selectedTile: ui.selectedTile,
    setSelectedTile: setField('selectedTile'),
    autotileEnabled: ui.autotileEnabled,
    setAutotileEnabled: setField('autotileEnabled'),
    preserveHeight: ui.preserveHeight,
    setPreserveHeight: setField('preserveHeight'),
    heightBrushOp: ui.heightBrushOp,
    setHeightBrushOp: setField('heightBrushOp'),
    structureBrush: ui.structureBrush,
    setStructureBrush: setField('structureBrush'),
    heightHeatmap: ui.heightHeatmap,
    setHeightHeatmap: setField('heightHeatmap'),
    currentHeight: ui.currentHeight,
    setCurrentHeight: setField('currentHeight'),
    showGrid: ui.showGrid,
    setShowGrid: setField('showGrid'),
    lightsEnabled: ui.lightsEnabled,
    setLightsEnabled: setField('lightsEnabled'),
    skyboxEnabled: ui.skyboxEnabled,
    setSkyboxEnabled: setField('skyboxEnabled'),
    viewMode: ui.viewMode,
    setViewMode: setField('viewMode'),
    leftPanelOpen: ui.leftPanelOpen,
    setLeftPanelOpen: setField('leftPanelOpen'),
    sidebarTab: ui.sidebarTab,
    setSidebarTab: setField('sidebarTab'),
    localRightOpen: ui.localRightOpen,
    setLocalRightOpen: setField('localRightOpen'),
    gizmoMode: ui.gizmoMode,
    setGizmoMode: setField('gizmoMode'),
    viewportFrame: ui.viewportFrame,
    setViewportFrame: setField('viewportFrame'),
    showSafeGuides: ui.showSafeGuides,
    setShowSafeGuides: setField('showSafeGuides'),
  };
}

export default useMapEditorUiState;
