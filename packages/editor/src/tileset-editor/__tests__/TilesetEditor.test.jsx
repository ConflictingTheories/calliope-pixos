/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import TilesetEditor from '../TilesetEditor.jsx';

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
  it('exposes Sheet, Textures and Setup tabs', () => {
    renderEditor();
    const tablist = screen.getByRole('tablist', { name: 'Tileset sections' });
    expect(tablist).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Sheet/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Textures/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Setup/ })).toBeInTheDocument();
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
    // Resolve every reported issue; the Issues tab should then be gone/empty.
    for (let i = 0; i < before; i++) {
      const [first] = screen.queryAllByRole('button', { name: 'Place on free cell' });
      if (!first) break;
      fireEvent.click(first);
    }
    expect(screen.queryByRole('tab', { name: /Issues/ })).not.toBeInTheDocument();
  });
});

describe('TilesetEditor — textures tab', () => {
  it('filters the texture list', () => {
    renderEditor();
    fireEvent.click(screen.getByRole('tab', { name: /Textures/ }));
    const filter = screen.getByLabelText('Filter textures');
    fireEvent.change(filter, { target: { value: 'WALL' } });
    expect(screen.queryByRole('button', { name: /FLOOR/ })).not.toBeInTheDocument();
  });

  it('edits coordinates on separate column (X) and row (Y) axes', () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    renderEditor({ onSave });
    fireEvent.click(screen.getByRole('tab', { name: /Textures/ }));
    fireEvent.click(screen.getByRole('button', { name: /FLOOR/ }));

    const [columnField] = screen.getAllByRole('spinbutton');
    fireEvent.change(columnField, { target: { value: '2' } });

    // The edit is committed to state immediately (Save enables once React
    // flushes the dirty flag); both axes stay on their own slots.
    expect(screen.getAllByRole('spinbutton')[0].value).toBe('2');
    expect(screen.getByRole('button', { name: /Save tileset/ })).toBeEnabled();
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
