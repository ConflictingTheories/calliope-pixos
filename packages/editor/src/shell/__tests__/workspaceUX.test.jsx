/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import EditorShell from '../EditorShell.jsx';
import { ToastProvider } from '../../shared/components/Toast.jsx';
import { Input } from '../../ui/inputs/Input.jsx';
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
  it('reports the string value instead of a React event', () => {
    const onChange = vi.fn();
    render(<Input value="hello" onChange={onChange} aria-label="name" />);

    fireEvent.change(screen.getByLabelText('name'), { target: { value: 'world' } });
    expect(onChange).toHaveBeenCalledWith('world', expect.anything());
  });
});

describe('asset catalog links', () => {
  it('links map sidecars to the map document without self-links', () => {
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
    const cells = catalog.byPath.get('maps/village/cells.json');
    expect(map.links.map(l => l.target)).toContain('maps/village/cells.json');
    expect(cells.links.map(l => l.target)).toContain('maps/village/map.json');
    for (const item of catalog.byPath.values()) {
      expect(item.links.every(link => link.target !== item.path)).toBe(true);
      expect(item.referencedBy.every(link => link.path !== item.path)).toBe(true);
    }
  });
});
