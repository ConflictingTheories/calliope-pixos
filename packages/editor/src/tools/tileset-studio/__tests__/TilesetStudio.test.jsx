/** @vitest-environment jsdom */
/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TilesetStudio from '../TilesetStudio.jsx';
import { InteractiveUvEditor } from '../InteractiveUvEditor.jsx';

const FLAT_GEO = {
  type: 15,
  vertices: [
    [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
    ],
  ],
  surfaces: [
    [
      [0, 0],
      [1, 0],
      [1, 1],
    ],
  ],
};

function renderStudio(overrides = {}) {
  const onSaveFiles = vi.fn().mockResolvedValue(undefined);
  const view = render(
    <TilesetStudio
      dirPath="tilesets/village"
      initialTab="geometry"
      tileset={{
        name: 'village',
        tileSize: 16,
        sheetSize: [64, 64],
        textures: { GRASS: [0, 0], STONE: [1, 0] },
      }}
      tiles={{
        GRASS_FLOOR: ['FLAT_ALL', 'GRASS', 0],
      }}
      geometry={{
        FLAT_ALL: FLAT_GEO,
      }}
      inherited={{
        geometry: {
          BASE_STAIRS: { ...FLAT_GEO, type: 15 },
        },
      }}
      onSaveFiles={onSaveFiles}
      {...overrides}
    />
  );
  return { ...view, onSaveFiles };
}

describe('TilesetStudio — unified 4-tab workflow', () => {
  it('renders all 4 workflow tabs and switches cleanly between them', () => {
    renderStudio();
    expect(screen.getByRole('tab', { name: /1\. Atlas & Materials/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /2\. Geometry Bricks/ })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.getByRole('tab', { name: /3\. Tile Composer/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /4\. 2\.5HD Sandbox/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /3\. Tile Composer/ }));
    expect(screen.getAllByText('GRASS_FLOOR').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('tab', { name: /1\. Atlas & Materials/ }));
    expect(screen.getByRole('button', { name: /Smart Auto-Slice Atlas/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /4\. 2\.5HD Sandbox/ }));
    expect(screen.getByText(/Live 2\.5HD Diorama Sandbox/)).toBeInTheDocument();
  });

  it('toggles directional walkability via visual compass and saves dirty files atomically', async () => {
    const { onSaveFiles } = renderStudio();
    const northBtn = screen.getByRole('button', { name: 'N ↑' });
    expect(northBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(northBtn);
    expect(northBtn).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText(/1 file unsaved/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Save Tileset/ }));
    await waitFor(() => {
      expect(onSaveFiles).toHaveBeenCalledTimes(1);
    });
    expect(onSaveFiles.mock.calls[0][0]).toBe('tilesets/village/geometry.json');
  });

  it('cascades geometry renames into Tile Composer and reverses both on Undo', () => {
    renderStudio();
    const nameInput = screen.getByLabelText('Geometry brick name');
    fireEvent.change(nameInput, { target: { value: 'GROUND_SLAB' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));

    expect(screen.getByText(/2 files unsaved/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /3\. Tile Composer/ }));
    expect(screen.getByRole('button', { name: /L1: GROUND_SLAB/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: /L1: FLAT_ALL/ })).toBeInTheDocument();
  });

  it('supports 1-click Override Locally and Revert to Inherited for extends bricks', () => {
    renderStudio();
    fireEvent.click(screen.getByRole('button', { name: /BASE_STAIRS/ }));
    expect(screen.getByText('Inherited from extends')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Override Locally' }));
    expect(screen.getByText('Local Override')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Revert to Inherited' }));
    expect(screen.getByText('Inherited from extends')).toBeInTheDocument();
  });

  it('shows all >12 textures in Tile Composer and >16 tiles in Sandbox with search filters', () => {
    const textures = {};
    const tiles = {};
    for (let i = 0; i < 18; i++) {
      textures[`TEX_${i}`] = [i % 4, Math.floor(i / 4)];
      tiles[`TILE_${i}`] = ['FLAT_ALL', `TEX_${i}`, 0];
    }
    renderStudio({
      initialTab: 'tiles',
      tileset: { name: 'big', tileSize: 16, sheetSize: [64, 80], textures },
      tiles,
    });
    expect(screen.getByLabelText('Filter layer textures')).toBeInTheDocument();
    expect(document.querySelectorAll('.px-ts-swatch-strip button').length).toBeGreaterThanOrEqual(
      18
    );

    fireEvent.click(screen.getByRole('tab', { name: /4\. 2\.5HD Sandbox/ }));
    expect(screen.getByLabelText('Filter sandbox tile brushes')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /TILE_17/ })).toBeInTheDocument();
  });

  it('commits UV drag only once on pointerup in InteractiveUvEditor', () => {
    const onChangeSurfaces = vi.fn();
    render(
      <InteractiveUvEditor
        surfaces={[
          [
            [0, 0],
            [1, 0],
            [1, 1],
          ],
        ]}
        highlightedTriangle={0}
        onChangeSurfaces={onChangeSurfaces}
        onProject={vi.fn()}
      />
    );
    const canvas = screen.getByLabelText('Interactive graphical UV editor');
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 224,
      height: 224,
      right: 224,
      bottom: 224,
      x: 0,
      y: 0,
      toJSON: () => {},
    });

    // Vertex 0 is at (pad=16, pad=16); use MouseEvent with pointerId for jsdom clientX/Y support
    const makePtr = (type, x, y) => {
      const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
      ev.pointerId = 1;
      return ev;
    };
    fireEvent(canvas, makePtr('pointerdown', 16, 16));
    fireEvent(canvas, makePtr('pointermove', 40, 40));
    fireEvent(canvas, makePtr('pointermove', 64, 64));
    expect(onChangeSurfaces).not.toHaveBeenCalled();

    fireEvent(canvas, makePtr('pointerup', 64, 64));
    expect(onChangeSurfaces).toHaveBeenCalledTimes(1);
  });

  it('supports Atlas Settings auto-slice full grid and Delete Texture cleanup', () => {
    renderStudio({
      initialTab: 'atlas',
      tileset: {
        name: 'atlas_ops',
        tileSize: 16,
        sheetSize: [32, 32],
        textures: { GRASS: [0, 0] },
        emissive: { GRASS: 0.5 },
        sideTextures: { GRASS: 'GRASS' },
      },
    });
    // Expand Atlas Settings & Import collapsible section
    fireEvent.click(screen.getByRole('button', { name: /Atlas Settings & Import/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Auto-Slice Full Grid' }));
    // 2x2 sheet had 1 cell -> adds 3 cells -> 4 total
    expect(screen.getByRole('tab', { name: /1\. Atlas & Materials \(4\)/ })).toBeInTheDocument();

    // Select GRASS and delete it
    fireEvent.click(screen.getByRole('button', { name: /GRASS/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete Texture' }));
    expect(screen.getByRole('tab', { name: /1\. Atlas & Materials \(3\)/ })).toBeInTheDocument();
  });
});
