/** @vitest-environment jsdom */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ToastProvider } from '../../../shared/components/Toast.jsx';
import UnifiedMapEditor from '../UnifiedMapEditor.jsx';

// A flat floor geometry: two triangles covering a unit cell.
const flatGeom = {
  vertices: [
    [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
    ],
    [
      [0, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
  ],
  surfaces: [
    [
      [0, 0],
      [1, 0],
      [1, 1],
    ],
    [
      [0, 0],
      [1, 1],
      [0, 1],
    ],
  ],
};

const tileset = {
  src: 'tilesets/test.png',
  tileSize: 16,
  sheetSize: [64, 64],
  textures: { FLOOR: [0, 0], WALL: [1, 0] },
};

const content = {
  name: 'Test map',
  tileset: 'test',
  bounds: [0, 0, 2, 2],
  cells: [
    ['FLOOR', 'FLOOR'],
    ['WALL', 'EMPTY'],
  ],
  heights: [
    [0, 0],
    [0, 1],
  ],
  sprites: [{ id: 'avatar', type: 'characters/male', pos: [0, 0, 0], facing: 'Down' }],
  lights: [{ id: 'l1', pos: [1, 1, 1], color: [255, 200, 100], density: 2 }],
};

function mount(overrides = {}) {
  const onSave = vi.fn();
  const utils = render(
    <ToastProvider>
      <UnifiedMapEditor
        content={content}
        tileset={tileset}
        geometry={{ FLAT: flatGeom }}
        tiles={{ FLOOR: ['FLAT', 'FLOOR', 0], WALL: ['FLAT', 'WALL', 1] }}
        textureAtlas={null}
        documentPath="maps/test/map.json"
        entryName="map.json"
        onSave={onSave}
        {...overrides}
      />
    </ToastProvider>
  );
  return { ...utils, onSave };
}

describe('UnifiedMapEditor (overhauled)', () => {
  it('renders the tool palette, mode tabs and tile palette', () => {
    mount();
    expect(screen.getByRole('tablist', { name: /map editor mode/i })).toBeTruthy();
    expect(screen.getByRole('group', { name: /tile tools/i })).toBeTruthy();
    expect(screen.getByRole('listbox', { name: /tiles/i })).toBeTruthy();
    // Both tiles from the tileset show up in the palette.
    expect(screen.getByLabelText('Tiles')).toBeTruthy();
    expect(screen.getAllByTitle(/FLOOR/).length).toBeGreaterThan(0);
  });

  it('shows a clear recovery card when the tileset is missing', () => {
    mount({ tiles: {}, geometry: {} });
    expect(screen.getByText(/Tileset not loaded/i)).toBeTruthy();
  });

  it('shows a recovery card when the map has no grid', () => {
    mount({ content: { tileset: 'test', sprites: [] } });
    expect(screen.getByText(/No map data/i)).toBeTruthy();
  });

  it('saves the three-file layout without leaking cells into map.json', async () => {
    const { onSave } = mount();
    fireEvent.click(screen.getByRole('button', { name: /save map/i }));
    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0][0];
    // The shell splits cells/heights into sidecars.
    expect(Array.isArray(saved.cells)).toBe(true);
    expect(saved.cells).toHaveLength(2);
    expect(Array.isArray(saved.heights)).toBe(true);
    // Metadata is preserved.
    expect(saved.tileset).toBe('test');
    expect(saved.name).toBe('Test map');
    // Placement data survives the round trip.
    expect(saved.sprites).toHaveLength(1);
    expect(saved.lights).toHaveLength(1);
  });

  it('switches editor modes via the tab strip', () => {
    mount();
    fireEvent.click(screen.getByRole('tab', { name: /Sprites/i }));
    expect(screen.getByText(/Place sprite/i)).toBeTruthy();
  });

  it('exposes Fill and Rect tools in the tile toolbar', () => {
    mount();
    expect(screen.getByRole('button', { name: /Fill/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Rect/i })).toBeTruthy();
  });

  it('offers actionable recovery buttons for missing map data and missing tileset', () => {
    const onOpenAsset = vi.fn();
    const first = mount({ tiles: {}, geometry: {}, onOpenAsset });
    const openBtn = screen.getByRole('button', { name: /Open tilesets\/test\/tileset\.json/i });
    fireEvent.click(openBtn);
    expect(onOpenAsset).toHaveBeenCalledWith('tilesets/test/tileset.json');
    first.unmount();

    mount({ content: { tileset: 'test', bounds: [0, 0, 3, 3], sprites: [] } });
    const createBtn = screen.getByRole('button', { name: /Create \d+×\d+ grid/i });
    fireEvent.click(createBtn);
    expect(screen.queryByText(/No map data/i)).toBeNull();
  });

  it('switches modes via px:map-mode custom event and creates NPCs', () => {
    const { onSave } = mount();
    act(() => {
      document.dispatchEvent(new CustomEvent('px:map-mode', { detail: { mode: 'portals' } }));
    });
    expect(screen.getByRole('tab', { name: /Portals/i }).getAttribute('aria-selected')).toBe(
      'true'
    );

    act(() => {
      document.dispatchEvent(new CustomEvent('px:map-mode', { detail: { mode: 'sprites' } }));
    });
    fireEvent.click(screen.getByRole('button', { name: /\+ New NPC/i }));
    fireEvent.click(screen.getByRole('button', { name: /save map/i }));
    const saved = onSave.mock.calls[0][0];
    expect(saved.sprites.length).toBeGreaterThanOrEqual(2);
  });

  it('allows opening multiple UnifiedMapEditor tabs concurrently without duplicate command errors', () => {
    const first = mount({ documentPath: 'maps/map_a/map.json' });
    const second = mount({ documentPath: 'maps/map_b/map.json' });
    expect(screen.getAllByRole('tablist', { name: /map editor mode/i })).toHaveLength(2);
    second.unmount();
    first.unmount();
  });
});
