/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import AssetCatalog from '../AssetCatalog.jsx';

const categories = [
  {
    key: 'maps',
    title: 'Maps',
    icon: 'map',
    items: [
      { path: 'maps/room/map.json', name: 'map.json', icon: 'map' },
      { path: 'maps/village-hub/map.json', name: 'map.json', icon: 'map' },
    ],
  },
];

describe('AssetCatalog', () => {
  it('filters by full path and exposes duplicate basenames accessibly', () => {
    const onSelect = vi.fn();
    render(<AssetCatalog categories={categories} onSelect={onSelect} />);

    expect(screen.queryByRole('button', { name: /maps\/room\/map\.json/ })).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search assets by name or path' }), {
      target: { value: 'village-hub' },
    });

    const villageMap = screen.getByRole('button', {
      name: /map\.json, maps\/village-hub\/map\.json/,
    });
    expect(villageMap).toBeVisible();
    // Raw file paths are hidden by default behind human-readable cards
    expect(screen.queryByText('maps/village-hub/map.json')).not.toBeInTheDocument();
    expect(screen.queryByText('maps/room/map.json')).not.toBeInTheDocument();

    // Toggling "Raw files" reveals raw paths
    fireEvent.click(screen.getByRole('button', { name: /Raw files/i }));
    expect(screen.getByText('maps/village-hub/map.json')).toBeVisible();

    fireEvent.click(villageMap);
    expect(onSelect).toHaveBeenCalledWith('maps/village-hub/map.json');
  });

  it('offers a Recent filter for assets opened before', () => {
    render(<AssetCatalog categories={categories} recentPaths={['maps/room/map.json']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Recent (1)' }));
    expect(screen.getByRole('button', { name: /map\.json, maps\/room\/map\.json/ })).toBeVisible();
    expect(
      screen.queryByRole('button', { name: /map\.json, maps\/village-hub\/map\.json/ })
    ).not.toBeInTheDocument();
  });

  it('collapses category lists and reports unmatched searches', () => {
    render(<AssetCatalog categories={categories} />);

    const mapsCategory = screen.getByRole('button', { name: /Maps/ });
    expect(mapsCategory).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(mapsCategory);
    expect(mapsCategory).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /map\.json, maps\/room\/map\.json/ })).toBeVisible();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search assets by name or path' }), {
      target: { value: 'not-a-real-asset' },
    });
    expect(screen.getByRole('status')).toHaveTextContent('No assets match');
  });

  it('categorizes markdown and script files under Scripts & Docs in buildAssetCatalog', async () => {
    const { buildAssetCatalog } = await import('../useAssetCatalog.js');
    const mockZip = {
      root: {
        children: [
          { name: 'README.md', directory: false },
          {
            name: 'docs',
            directory: true,
            children: [{ name: 'guide.markdown', directory: false }],
          },
          {
            name: 'scripts',
            directory: true,
            children: [{ name: 'intro.pxs', directory: false }],
          },
        ],
      },
    };
    const catalog = buildAssetCatalog(mockZip, null, null);
    const scriptsCategory = catalog.categories.find(c => c.key === 'scripts');
    expect(scriptsCategory).toBeDefined();
    expect(scriptsCategory.title).toBe('Scripts & Docs');
    expect(scriptsCategory.items.map(i => i.path)).toEqual([
      'docs/guide.markdown',
      'scripts/intro.pxs',
      'README.md',
    ]);
  });

  it('supports collapsible Folders tree view and subfolder hierarchy inside categories', () => {
    const nestedCategories = [
      {
        key: 'models',
        title: 'Models',
        items: [
          { path: 'models/nature/oak.glb', name: 'oak.glb', category: 'models' },
          { path: 'models/furniture/chair.obj', name: 'chair.obj', category: 'models' },
        ],
      },
    ];
    render(<AssetCatalog categories={nestedCategories} />);

    // Switch to Folders view
    fireEvent.click(screen.getByRole('button', { name: 'Folders' }));
    const modelsFolder = screen.getByTitle('Folder: models (2)');
    expect(modelsFolder).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTitle('Folder: models/nature (1)')).toBeVisible();
    expect(screen.getByTitle('Folder: models/furniture (1)')).toBeVisible();

    // Collapse all folders hides nested assets
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all folders' }));
    expect(modelsFolder).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: /oak\.glb/ })).not.toBeInTheDocument();

    // Expand all restores them
    fireEvent.click(screen.getByRole('button', { name: 'Expand all folders' }));
    expect(modelsFolder).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /oak\.glb/ })).toBeVisible();
  });
});
