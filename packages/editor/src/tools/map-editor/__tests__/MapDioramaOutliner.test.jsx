import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  DEFAULT_LAYER_VISIBILITY,
  DEFAULT_MARKER_VISIBILITY,
  makeEntityVisKey,
  buildVisibleSceneArrays,
  toggleSoloLayerVisibility,
  countHiddenSceneItems,
} from '../model/sceneVisibility.js';
import { MapDioramaOutliner } from '../panels/MapDioramaOutliner.jsx';

describe('Map Editor Scene Visibility Model', () => {
  const sampleSprites = [
    { id: 'hero', type: 'characters/hero', pos: [2, 2, 0] },
    { id: 'north-gate', type: 'furniture/portal', pos: [4, 0, 0], zones: ['town'] },
    { id: 'villager', type: 'npc/elder', pos: [3, 4, 0] },
  ];
  const sampleObjects = [
    { id: 'oak_tree', type: 'models/tree', pos: [1, 1, 0] },
    { id: 'chest_1', type: 'furniture/chest', pos: [5, 5, 0] },
  ];
  const sampleLights = [{ id: 'lantern', pos: [2, 3, 1], density: 1 }];

  it('masks hidden layers with index-preserving nulls so selection indices never shift', () => {
    const masked = buildVisibleSceneArrays({
      sprites: sampleSprites,
      objects: sampleObjects,
      lights: sampleLights,
      layerVisibility: { ...DEFAULT_LAYER_VISIBILITY, sprites: false, objects: false },
      hiddenEntityKeys: new Set(),
    });

    // Portal at index 1 stays at index 1 while sprites at 0 and 2 become null
    expect(masked.visibleSprites).toHaveLength(3);
    expect(masked.visibleSprites[0]).toBeNull();
    expect(masked.visibleSprites[1]?.id).toBe('north-gate');
    expect(masked.visibleSprites[2]).toBeNull();

    // All 3D objects masked
    expect(masked.visibleObjects).toEqual([null, null]);
    // Tile layer and lights remain visible
    expect(masked.showTiles).toBe(true);
    expect(masked.visibleLights[0]?.id).toBe('lantern');
  });

  it('masks individual hidden objects without hiding siblings or shifting indices', () => {
    const hiddenKeys = new Set([makeEntityVisKey('objects', 0, sampleObjects[0])]);
    const masked = buildVisibleSceneArrays({
      sprites: sampleSprites,
      objects: sampleObjects,
      lights: sampleLights,
      layerVisibility: DEFAULT_LAYER_VISIBILITY,
      hiddenEntityKeys: hiddenKeys,
    });

    expect(masked.visibleObjects[0]).toBeNull();
    expect(masked.visibleObjects[1]?.id).toBe('chest_1');
  });

  it('toggles solo isolation for a layer and restores all layers on second click', () => {
    const soloTiles = toggleSoloLayerVisibility(DEFAULT_LAYER_VISIBILITY, 'tiles');
    expect(soloTiles.tiles).toBe(true);
    expect(soloTiles.objects).toBe(false);
    expect(soloTiles.sprites).toBe(false);
    expect(soloTiles.portals).toBe(false);

    const restored = toggleSoloLayerVisibility(soloTiles, 'tiles');
    expect(restored).toEqual(DEFAULT_LAYER_VISIBILITY);
  });

  it('counts hidden layers and hidden individual entities accurately', () => {
    const counts = countHiddenSceneItems(
      { ...DEFAULT_LAYER_VISIBILITY, objects: false, sprites: false },
      new Set(['objects:id:oak_tree:0'])
    );
    expect(counts).toEqual({ hiddenLayers: 2, hiddenEntities: 1, totalHidden: 3 });
  });
});

describe('MapDioramaOutliner UI', () => {
  it('toggles layers, solos layers, toggles individual objects, filters, and selects items', () => {
    const onToggleLayer = vi.fn();
    const onToggleLayerMarkers = vi.fn();
    const onSoloLayer = vi.fn();
    const onToggleEntity = vi.fn();
    const onShowAll = vi.fn();
    const onSelectEntity = vi.fn();

    const objects = [
      { id: 'oak_tree', type: 'models/tree', pos: [1, 2, 0] },
      { id: 'lantern_post', type: 'models/lamp', pos: [4, 5, 1] },
    ];
    const sprites = [{ id: 'hero', type: 'characters/hero', pos: [3, 3, 0] }];

    render(
      <MapDioramaOutliner
        cells={[
          ['FLOOR', 'FLOOR'],
          ['FLOOR', 'FLOOR'],
        ]}
        sprites={sprites}
        objects={objects}
        animatedTiles={[]}
        lights={[]}
        map={{}}
        layerVisibility={{ ...DEFAULT_LAYER_VISIBILITY, sprites: false }}
        markerVisibility={{ ...DEFAULT_MARKER_VISIBILITY, objects: false }}
        hiddenEntityKeys={new Set()}
        onToggleLayer={onToggleLayer}
        onToggleLayerMarkers={onToggleLayerMarkers}
        onSoloLayer={onSoloLayer}
        onToggleEntity={onToggleEntity}
        onShowAll={onShowAll}
        onSelectEntity={onSelectEntity}
      />
    );

    // Tile Layer is present as a whole-layer toggle (no individual tiles, no marker toggle)
    expect(screen.getByText('Tile Layer')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Tile Layer markers/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Hide Tile Layer' }));
    expect(onToggleLayer).toHaveBeenCalledWith('tiles');

    // Marker toggles exist on all non-tile categories and call onToggleLayerMarkers
    fireEvent.click(screen.getByRole('button', { name: 'Show 3D Objects markers' }));
    expect(onToggleLayerMarkers).toHaveBeenCalledWith('objects');
    fireEvent.click(screen.getByRole('button', { name: 'Hide Sprites markers' }));
    expect(onToggleLayerMarkers).toHaveBeenCalledWith('sprites');

    // Solo button isolates 3D Objects
    fireEvent.click(screen.getByRole('button', { name: 'Solo 3D Objects' }));
    expect(onSoloLayer).toHaveBeenCalledWith('objects');

    // Individual object visibility toggle works
    fireEvent.click(screen.getByRole('button', { name: 'Hide oak_tree' }));
    expect(onToggleEntity).toHaveBeenCalledWith(makeEntityVisKey('objects', 0, objects[0]));

    // Clicking an object row selects it
    fireEvent.click(screen.getByText('lantern_post'));
    expect(onSelectEntity).toHaveBeenCalledWith({ kind: 'objects', index: 1 }, 4, 5);

    // Search filters visible items
    fireEvent.change(screen.getByLabelText('Filter scene objects'), {
      target: { value: 'oak' },
    });
    expect(screen.getByText('oak_tree')).toBeTruthy();
    expect(screen.queryByText('lantern_post')).toBeNull();

    // Show All button appears because sprites layer is hidden
    fireEvent.click(screen.getByRole('button', { name: /Show All/i }));
    expect(onShowAll).toHaveBeenCalled();
  });
});
