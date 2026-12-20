/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import EditorShell from '../EditorShell.jsx';
import { ToastProvider } from '../../shared/components/Toast.jsx';
import { Input } from '@pixospritz/ui';
import { buildAssetCatalog } from '../useAssetCatalog.js';

const tabs = [
  { id: 'maps/village/map.json', label: 'map.json', kind: 'document' },
  { id: 'sprites/hero.json', label: 'hero.json', kind: 'document' },
];

function renderWithTabs(overrides = {}) {
  const callbacks = {
    onSelectTab: vi.fn(),
    onCloseTab: vi.fn(),
    onToggleAssets: vi.fn(),
  };
  render(
    <ToastProvider>
      <EditorShell
        project={{
          zip: {},
          dirtyPaths: ['maps/village/map.json'],
          assetCategories: [],
          validationState: 'complete',
        }}
        activeTabLabel="map.json"
        assetsOpen={false}
        tabs={tabs}
        activeTabId="maps/village/map.json"
        {...callbacks}
        {...overrides}
      >
        <div>Canvas</div>
      </EditorShell>
    </ToastProvider>
  );
  return callbacks;
}

describe('workspace tab bar', () => {
  it('shows open documents with dirty state and switches/closes by pointer', () => {
    const callbacks = renderWithTabs();

    const tablist = screen.getByRole('tablist', { name: 'Open documents' });
    expect(tablist).toBeInTheDocument();
    const tab = screen.getByRole('tab', { name: /map\.json/ });
    expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(tab.querySelector('.editor-tab__dirty')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /hero\.json/ }));
    expect(callbacks.onSelectTab).toHaveBeenCalledWith('sprites/hero.json');

    fireEvent.click(screen.getByRole('button', { name: 'Close map.json' }));
    expect(callbacks.onCloseTab).toHaveBeenCalledWith('maps/village/map.json');
  });

  it('supports arrow-key tab navigation', () => {
    const callbacks = renderWithTabs();
    const tab = screen.getByRole('tab', { name: /map\.json/ });

    fireEvent.keyDown(tab, { key: 'ArrowRight' });
    expect(callbacks.onSelectTab).toHaveBeenCalledWith('sprites/hero.json');
  });
});

describe('shared Input contract', () => {
  it('forwards standard DOM change events', () => {
    let observed = null;
    const onChange = vi.fn(e => {
      observed = e.target.value;
    });
    render(<Input value="hello" onChange={onChange} aria-label="name" />);

    fireEvent.change(screen.getByLabelText('name'), { target: { value: 'world' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(observed).toBe('world');
  });
});

describe('asset catalog links', () => {
  it('folds map sidecars into the map document (no standalone cells/heights rows)', () => {
    const zip = {
      children: [
        {
          name: 'maps',
          directory: true,
          children: [
            {
              name: 'village',
              directory: true,
              children: [
                { name: 'map.json', directory: false },
                { name: 'cells.json', directory: false },
                { name: 'heights.json', directory: false },
              ],
            },
          ],
        },
        { name: 'manifest.json', directory: false },
      ],
    };
    const catalog = buildAssetCatalog(zip, null, vi.fn());

    const map = catalog.byPath.get('maps/village/map.json');
    expect(map).toBeTruthy();
    expect(map.hidden).toBeFalsy();
    // The GUI owns the sidecars; they are attached to the map, not navigable.
    expect(map.managedBy.map(m => m.path).sort()).toEqual([
      'maps/village/cells.json',
      'maps/village/heights.json',
    ]);
    expect(catalog.byPath.get('maps/village/cells.json').hidden).toBe(true);

    const mapItems = catalog.categories.find(c => c.key === 'maps').items;
    expect(mapItems.map(item => item.path)).toEqual(['maps/village/map.json']);
    // A map document is labelled by its folder, not the shared filename.
    expect(mapItems[0].displayName).toBe('village');

    for (const item of catalog.byPath.values()) {
      expect(item.links.every(link => link.target !== item.path)).toBe(true);
      expect(item.referencedBy.every(link => link.path !== item.path)).toBe(true);
    }
  });

  it('folds tiles.json and geometry.json into tileset.json as managed sidecars', () => {
    const zip = {
      children: [
        {
          name: 'tilesets',
          directory: true,
          children: [
            {
              name: 'village',
              directory: true,
              children: [
                { name: 'tileset.json', directory: false },
                { name: 'tiles.json', directory: false },
                { name: 'geometry.json', directory: false },
              ],
            },
          ],
        },
      ],
    };
    const catalog = buildAssetCatalog(zip, null, vi.fn());

    const ts = catalog.byPath.get('tilesets/village/tileset.json');
    expect(ts).toBeTruthy();
    expect(ts.hidden).toBe(false);
    expect(ts.displayName).toBe('village');
    expect(ts.managedBy.map(m => m.path).sort()).toEqual([
      'tilesets/village/geometry.json',
      'tilesets/village/tiles.json',
    ]);
    expect(catalog.byPath.get('tilesets/village/tiles.json').hidden).toBe(true);
    expect(catalog.byPath.get('tilesets/village/geometry.json').hidden).toBe(true);

    const tilesetItems = catalog.categories.find(c => c.key === 'tilesets').items;
    expect(tilesetItems.map(item => item.path)).toEqual(['tilesets/village/tileset.json']);
  });
});
