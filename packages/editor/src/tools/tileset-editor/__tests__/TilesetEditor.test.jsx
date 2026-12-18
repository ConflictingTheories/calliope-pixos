/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import TilesetEditor, { renameTextureInTileset } from '../TilesetEditor.jsx';

const SHEET = {
  name: 'dungeon',
  src: 'tilesets/dungeon.png',
  tileSize: 16,
  sheetSize: [64, 32],
  textures: {
    FLOOR: [0, 0],
    WALL: [1, 0],
    WATER: [1, 0], // duplicate of WALL
    OOB: [99, 0], // outside the sheet
  },
};

const images = [
  { name: 'dungeon.png', path: 'tilesets/dungeon.png', uri: 'data:image/png;base64,' },
];

const renderEditor = (overrides = {}) =>
  render(
    <TilesetEditor
      content={JSON.stringify(SHEET)}
      images={images}
      onSave={vi.fn().mockResolvedValue(undefined)}
      {...overrides}
    />
  );

describe('TilesetEditor — tabbed layout', () => {
  it('exposes consolidated Atlas, Setup and Issues tabs', () => {
    renderEditor();
    const tablist = screen.getByRole('tablist', { name: 'Tileset sections' });
    expect(tablist).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Atlas/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Setup/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Issues/ })).toBeInTheDocument();
  });

  it('summary reports the sheet metrics and texture count', () => {
    renderEditor();
    expect(screen.getByText(/4 textures/)).toBeInTheDocument();
    expect(screen.getByText(/4×2 cells/)).toBeInTheDocument();
  });
});

describe('TilesetEditor — validation', () => {
  it('surfaces duplicates and out-of-range mappings in an Issues tab', () => {
    renderEditor();
    const issuesTab = screen.getByRole('tab', { name: /Issues/ });
    expect(issuesTab).toBeInTheDocument();
    fireEvent.click(issuesTab);
    expect(screen.getByRole('button', { name: 'WATER' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'OOB' })).toBeInTheDocument();
  });

  it('can move a problem texture onto a free cell to clear the issue', () => {
    renderEditor();
    fireEvent.click(screen.getByRole('tab', { name: /Issues/ }));
    const before = screen.getAllByRole('button', { name: 'Place on free cell' }).length;
    expect(before).toBeGreaterThan(0);
    for (let i = 0; i < before; i++) {
      const [first] = screen.queryAllByRole('button', { name: 'Place on free cell' });
      if (!first) break;
      fireEvent.click(first);
    }
    expect(screen.queryByRole('tab', { name: /Issues/ })).not.toBeInTheDocument();
  });
});

describe('TilesetEditor — atlas texture sidebar & inspector', () => {
  it('filters the texture list directly inside the Atlas tab', () => {
    renderEditor();
    const filter = screen.getByLabelText(/Filter textures/i);
    fireEvent.change(filter, { target: { value: 'WALL' } });
    expect(screen.queryByRole('button', { name: /FLOOR/ })).not.toBeInTheDocument();
  });

  it('edits coordinates on separate column (X) and row (Y) axes', () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    renderEditor({ onSave });
    fireEvent.click(screen.getByRole('button', { name: /FLOOR/ }));

    const [columnField] = screen.getAllByRole('spinbutton');
    fireEvent.change(columnField, { target: { value: '2' } });

    expect(screen.getAllByRole('spinbutton')[0].value).toBe('2');
    expect(screen.getByRole('button', { name: /Save tileset/ })).toBeEnabled();
  });

  it('atomically migrates all dependent metadata maps on texture rename', () => {
    const source = {
      textures: { LAVA: [0, 0] },
      animations: { LAVA: { fps: 4, frames: [[0, 0]] } },
      sideTextures: { LAVA: { north: 'LAVA' } },
      tileMetadata: { LAVA: { hazard: true } },
      emissive: { LAVA: '#ff5500' },
      tileLights: { LAVA: { color: '#ff5500', intensity: 2 } },
      tileEmitters: { LAVA: { preset: 'fire', rate: 6 } },
    };
    const next = renameTextureInTileset(source, 'LAVA', 'MAGMA');
    expect(next.textures.MAGMA).toEqual([0, 0]);
    expect(next.textures.LAVA).toBeUndefined();
    expect(next.animations.MAGMA).toEqual({ fps: 4, frames: [[0, 0]] });
    expect(next.sideTextures.MAGMA).toEqual({ north: 'LAVA' });
    expect(next.tileMetadata.MAGMA).toEqual({ hazard: true });
    expect(next.emissive.MAGMA).toBe('#ff5500');
    expect(next.tileLights.MAGMA).toEqual({ color: '#ff5500', intensity: 2 });
    expect(next.tileEmitters.MAGMA).toEqual({ preset: 'fire', rate: 6 });
  });
});

describe('TilesetEditor — setup tab', () => {
  it('shows the loaded atlas and matches natural sheet size', () => {
    renderEditor();
    fireEvent.click(screen.getByRole('tab', { name: /Setup/ }));
    expect(screen.getByText(/Loaded/)).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'tilesets/dungeon.png' })).toBeInTheDocument();
  });

  it('reports an invalid document instead of crashing', () => {
    render(<TilesetEditor content="{not json" images={[]} onSave={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent(/Invalid tileset JSON/);
  });
});
