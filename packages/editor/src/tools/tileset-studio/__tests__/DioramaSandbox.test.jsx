/** @vitest-environment jsdom */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { TilesetBundle } from '../tilesetBundle.js';
import { DioramaSandboxTab } from '../DioramaSandboxTab.jsx';

describe('DioramaSandboxTab — 5x5 interactive painter and sculptor', () => {
  const makeBundle = (withTiles = true) =>
    new TilesetBundle({
      dirPath: 'tilesets/village',
      tileset: {
        name: 'village',
        tileSize: 16,
        textures: { GRASS: [0, 0], STONE: [1, 0] },
      },
      tiles: withTiles
        ? {
            GRASS: ['FLAT', 'GRASS', 0],
            STONE: ['BLOCK', 'STONE', 0],
          }
        : {},
      geometry: {
        FLAT: { type: 15, vertices: [], surfaces: [] },
        BLOCK: { type: 0, vertices: [], surfaces: [] },
      },
    });

  it('paints tiles and sculpts heights across the 5x5 diorama grid', () => {
    const bundle = makeBundle(true);
    render(
      <DioramaSandboxTab
        bundle={bundle}
        selectedTile="GRASS"
        atlasSrc={null}
        atlasImage={null}
        diagnostics={[]}
        onJumpToIssue={vi.fn()}
      />
    );

    const cornerCell = screen.getByRole('button', { name: /Cell 0,0:/i });
    expect(cornerCell.getAttribute('aria-label')).toContain('STONE');
    expect(cornerCell.getAttribute('aria-label')).toContain('height 0');

    // Paint corner cell with GRASS
    fireEvent.click(cornerCell);
    expect(cornerCell.getAttribute('aria-label')).toContain('GRASS');

    // Raise +Z twice (+1.0 total)
    fireEvent.click(screen.getByRole('button', { name: 'Raise +Z' }));
    fireEvent.click(cornerCell);
    fireEvent.click(cornerCell);
    expect(cornerCell.getAttribute('aria-label')).toContain('height 1');

    // Lower -Z once (0.5)
    fireEvent.click(screen.getByRole('button', { name: 'Lower −Z' }));
    fireEvent.click(cornerCell);
    expect(cornerCell.getAttribute('aria-label')).toContain('height 0.5');

    // Flatten resets all heights to 0
    fireEvent.click(screen.getByRole('button', { name: 'Flatten' }));
    const centerCell = screen.getByRole('button', { name: /Cell 2,2:/i });
    expect(centerCell.getAttribute('aria-label')).toContain('height 0');
  });

  it('shows a helpful empty-state message when no composite tiles exist', () => {
    const bundle = makeBundle(false);
    render(
      <DioramaSandboxTab
        bundle={bundle}
        selectedTile=""
        atlasSrc={null}
        atlasImage={null}
        diagnostics={[]}
        onJumpToIssue={vi.fn()}
      />
    );
    expect(screen.getByText(/Add at least one composite tile/i)).toBeInTheDocument();
  });
});
