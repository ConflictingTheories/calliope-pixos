/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MapToolbar } from '../panels/MapToolbar.jsx';
import { MapViewportBar } from '../panels/MapViewportBar.jsx';
import { MapCameraGizmo } from '../panels/MapCameraGizmo.jsx';
import {
  GroupedEntityList,
  extractAssetFolder,
  groupAssetsByFolder,
} from '../panels/GroupedEntityList.jsx';

describe('Map Editor UI consistency', () => {
  it('exposes distinct Select, Place, Eyedrop, and Erase tools in entity sub-modes and consolidates inspect-only modes to Select', () => {
    const onSelectTool = vi.fn();
    const { rerender } = render(
      <MapToolbar
        editorMode="objects"
        currentTool="paint"
        onSelectTool={onSelectTool}
        selectedTile="FLOOR"
        onSelectTile={() => {}}
        currentHeight={0}
        onHeightChange={() => {}}
      />
    );

    expect(screen.getByRole('button', { name: /Select/i })).toBeVisible();
    expect(screen.getByRole('button', { name: /Place/i })).toBeVisible();
    expect(screen.getByRole('button', { name: /Eyedrop/i })).toBeVisible();
    expect(screen.getByRole('button', { name: /Erase/i })).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: /Eyedrop/i }));
    expect(onSelectTool).toHaveBeenCalledWith('pick');

    rerender(
      <MapToolbar
        editorMode="attributes"
        currentTool="select"
        onSelectTool={onSelectTool}
        selectedTile="FLOOR"
        onSelectTile={() => {}}
        currentHeight={0}
        onHeightChange={() => {}}
      />
    );
    expect(screen.getByRole('button', { name: /Select/i })).toBeVisible();
    expect(screen.queryByRole('button', { name: /Eyedrop/i })).toBeNull();
  });

  it('renders graphical MapCameraGizmo quick controls for orbit, zoom, recenter, and 2D/3D', () => {
    const onOrbitDelta = vi.fn();
    const onSnapView = vi.fn();
    const onZoom = vi.fn();
    const onRecenter = vi.fn();
    const onToggleViewMode = vi.fn();
    render(
      <MapCameraGizmo
        viewMode="3D"
        onOrbitDelta={onOrbitDelta}
        onSnapView={onSnapView}
        onZoom={onZoom}
        onRecenter={onRecenter}
        onToggleViewMode={onToggleViewMode}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Orbit camera left/i }));
    expect(onOrbitDelta).toHaveBeenCalledWith(Math.PI / 4, 0);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(onZoom).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Recenter camera' }));
    expect(onRecenter).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Switch to 2D view/i }));
    expect(onToggleViewMode).toHaveBeenCalledTimes(1);
  });

  it('includes all viewport preview toggles consistently in MapViewportBar', () => {
    const onToggleHeightHeatmap = vi.fn();
    render(
      <MapViewportBar
        editorMode="tiles"
        currentTool="paint"
        leftPanelOpen
        onToggleLeftPanel={() => {}}
        rightPanelOpen={false}
        onToggleRightPanel={() => {}}
        hasActiveInspector={false}
        viewMode="3D"
        onRecenter={() => {}}
        onSwitch3D={() => {}}
        onSwitch2D={() => {}}
        showGrid
        onToggleGrid={() => {}}
        skyboxEnabled
        onToggleSkybox={() => {}}
        lightsEnabled
        onToggleLights={() => {}}
        heightHeatmap={false}
        onToggleHeightHeatmap={onToggleHeightHeatmap}
        viewFlags={{ shadows: true, textures: true, atmosphere: true, wireframe: false }}
        onToggleViewFlag={() => {}}
      />
    );

    expect(screen.getByRole('button', { name: 'Grid' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: /Display/i }));

    for (const label of [
      'Skybox',
      'Lights',
      'Shadows',
      'Textures',
      'Atmosphere',
      'Wireframe',
      'Height Map',
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    fireEvent.click(screen.getByLabelText('Height Map'));
    expect(onToggleHeightHeatmap).toHaveBeenCalledTimes(1);
  });

  it('groups entities by folder and supports collapse/expand in GroupedEntityList', () => {
    const items = [
      { id: 'oak_1', type: 'models/nature/oak' },
      { id: 'pine_1', type: 'models/nature/pine' },
      { id: 'chair_1', type: 'models/furniture/chair' },
    ];
    expect(groupAssetsByFolder(items, i => i.type).map(g => g.folder)).toEqual([
      'models/furniture',
      'models/nature',
    ]);

    render(
      <GroupedEntityList
        items={items}
        getGroupKey={item => extractAssetFolder(item.type, 'Root')}
        getSearchText={item => `${item.id} ${item.type}`}
        renderItem={(item, idx) => <div key={idx}>{item.id}</div>}
      />
    );

    expect(screen.getByText('oak_1')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse' }));
    expect(screen.queryByText('oak_1')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Expand' }));
    expect(screen.getByText('oak_1')).toBeVisible();
  });
});
