/** @vitest-environment jsdom */

import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ShellInspectorPortal, ShellInspectorScope } from '@pixospritz/ui';
import EditorShell from '../EditorShell.jsx';
import { ToastProvider } from '../../shared/components/Toast.jsx';

const categories = [
  {
    key: 'maps',
    title: 'Maps',
    icon: 'map',
    items: [
      {
        path: 'maps/battle/map.json',
        name: 'map.json',
        icon: 'map',
        category: 'maps',
        links: [{ type: 'sibling', target: 'maps/battle/cells.json', label: 'cells.json' }],
        referencedBy: [],
      },
    ],
  },
];

function renderShell(overrides = {}) {
  const callbacks = {
    onAssetSelect: vi.fn(),
    onAssetLink: vi.fn(),
    onAssetAdd: vi.fn(),
    onAssetImport: vi.fn(),
    onAssetDelete: vi.fn(),
    onAssetsDropFiles: vi.fn(),
    onOpenPackage: vi.fn(),
    onOpenCommandPalette: vi.fn(),
    onOpenShortcutHelp: vi.fn(),
    onOpenGettingStarted: vi.fn(),
    onToggleAssets: vi.fn(),
    onToggleConsole: vi.fn(),
    onToolChange: vi.fn(),
  };
  function Harness() {
    const [assetsOpen, setAssetsOpen] = useState(true);
    return (
      <EditorShell
        project={{
          zip: {},
          dirtyPaths: ['maps/battle/map.json'],
          selectedAssetId: 'maps/battle/map.json',
          selectedAsset: {
            name: 'map.json',
            category: 'maps',
            path: 'maps/battle/map.json',
          },
          assetCategories: categories,
          validationState: 'complete',
          cartridgeBytes: 2048,
        }}
        activeTabLabel="map.json"
        activeTool="map-editor"
        assetsOpen={overrides.assetsOpen ?? assetsOpen}
        onSave={vi.fn()}
        onExport={vi.fn()}
        onPlay={vi.fn()}
        showConsole
        consoleState={{ messages: [], clear: vi.fn() }}
        {...callbacks}
        onToggleAssets={next => {
          callbacks.onToggleAssets(next);
          setAssetsOpen(current => (typeof next === 'boolean' ? next : !current));
        }}
        {...overrides}
      >
        {overrides.children ?? <div>Map canvas</div>}
      </EditorShell>
    );
  }
  render(
    <ToastProvider>
      <Harness />
    </ToastProvider>
  );
  return callbacks;
}

describe('EditorShell interactions', () => {
  it('routes package, palette, shortcut, and asset actions to App callbacks', () => {
    const callbacks = renderShell();

    fireEvent.click(screen.getByRole('button', { name: 'Open command palette' }));
    fireEvent.click(screen.getByRole('button', { name: 'More editor actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Open Package…' }));
    fireEvent.click(screen.getByRole('button', { name: 'More editor actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Keyboard shortcuts (Shift+?)' }));
    fireEvent.click(screen.getByRole('button', { name: 'More editor actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Help & learning hub' }));
    const mapsToggle = screen.getByRole('button', { name: /Maps/ });
    if (mapsToggle.getAttribute('aria-expanded') === 'false') {
      fireEvent.click(mapsToggle);
    }
    fireEvent.click(screen.getByRole('button', { name: /map.json/ }));
    fireEvent.click(screen.getByRole('button', { name: 'cells.json' }));
    fireEvent.click(screen.getByRole('button', { name: '+ Add' }));
    fireEvent.click(screen.getByRole('button', { name: 'Import' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete selected asset' }));

    expect(callbacks.onOpenPackage).toHaveBeenCalledOnce();
    expect(callbacks.onOpenCommandPalette).toHaveBeenCalledOnce();
    expect(callbacks.onOpenShortcutHelp).toHaveBeenCalledOnce();
    expect(callbacks.onOpenGettingStarted).toHaveBeenCalledOnce();
    expect(callbacks.onAssetSelect).toHaveBeenCalledWith('maps/battle/map.json');
    expect(callbacks.onAssetLink).toHaveBeenCalledWith('maps/battle/cells.json', 'cells.json');
    expect(callbacks.onAssetAdd).toHaveBeenCalledOnce();
    expect(callbacks.onAssetImport).toHaveBeenCalledOnce();
    expect(callbacks.onAssetDelete).toHaveBeenCalledOnce();
  });

  it('shows the last exported cartridge weight in the status bar', () => {
    renderShell();
    expect(screen.getByText('Cartridge: 2 KB / 64 MB')).toBeVisible();
  });

  it('switches Studio format modes from the overflow menu and via hotkey command event', () => {
    const callbacks = renderShell();
    fireEvent.click(screen.getByRole('button', { name: 'More editor actions' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Visual Novel' }));
    expect(callbacks.onToolChange).toHaveBeenCalledWith('cutscene-tool');

    document.dispatchEvent(new CustomEvent('px:cycle-format-mode'));
    fireEvent.click(screen.getByRole('button', { name: 'More editor actions' }));
    expect(screen.getByRole('menuitemradio', { name: 'Movie' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
  });

  it('saves and restores a custom workspace layout', () => {
    localStorage.clear();
    renderShell();
    fireEvent.click(screen.getByRole('button', { name: 'More editor actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Save current layout' }));
    expect(JSON.parse(localStorage.getItem('pixospritz_workspace_layout'))).toMatchObject({
      assetsOpen: true,
    });
    fireEvent.click(screen.getByRole('button', { name: 'More editor actions' }));
    expect(screen.getByRole('menuitem', { name: 'Restore saved layout' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Clear saved layout' }));
    expect(localStorage.getItem('pixospritz_workspace_layout')).toBeNull();
  });

  it('routes dropped files and tool navigation without placeholder actions', () => {
    const callbacks = renderShell();
    const file = new globalThis.File(['asset'], 'hero.png', { type: 'image/png' });
    const list = document.querySelector('.asset-catalog');

    fireEvent.drop(list, { dataTransfer: { files: [file] } });
    fireEvent.click(screen.getByRole('tab', { name: 'Map / Zone Editor' }));

    expect(callbacks.onAssetsDropFiles).toHaveBeenCalledWith([file]);
    expect(callbacks.onToolChange).toHaveBeenCalledWith('map-editor');
  });

  it('keeps collapsed assets and inspector panels reopenable', () => {
    renderShell();

    fireEvent.click(screen.getByRole('button', { name: 'Close assets panel' }));
    expect(screen.getByRole('button', { name: 'Show assets' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show assets' }));
    expect(screen.getByRole('button', { name: 'Hide assets panel' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );

    fireEvent.click(screen.getByRole('button', { name: 'Collapse inspector' }));
    expect(screen.getByRole('button', { name: 'Show inspector' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
  });

  it('keeps the narrow header compact and shows only one side drawer at a time', () => {
    const originalMatchMedia = window.matchMedia;
    const listeners = new Set();
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: query === '(max-width: 900px)',
      addEventListener: (_event, listener) => listeners.add(listener),
      removeEventListener: (_event, listener) => listeners.delete(listener),
    }));

    try {
      renderShell();

      expect(screen.getByRole('button', { name: 'Test Zone' })).toBeVisible();
      expect(screen.getByRole('button', { name: 'More editor actions' })).toBeVisible();
      expect(screen.getByRole('dialog', { name: 'Project assets' })).toBeInTheDocument();
      expect(screen.queryByRole('dialog', { name: 'Inspector' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Switch to inspector' }));
      expect(screen.getByRole('dialog', { name: 'Inspector' })).toBeInTheDocument();
      expect(screen.queryByRole('dialog', { name: 'Project assets' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Switch to assets' }));
      expect(screen.getByRole('dialog', { name: 'Project assets' })).toBeInTheDocument();
      expect(screen.queryByRole('dialog', { name: 'Inspector' })).not.toBeInTheDocument();

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByRole('dialog', { name: 'Project assets' })).not.toBeInTheDocument();
    } finally {
      if (originalMatchMedia) window.matchMedia = originalMatchMedia;
      else delete window.matchMedia;
    }
  });

  it('renders the active Workspace Mode Switcher in the header with zero hidden tools', () => {
    const callbacks = renderShell({ activeTool: 'tileset-editor' });

    const tablist = screen.getByRole('tablist', { name: 'Tiles workspace tools' });
    expect(tablist).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Tileset Studio' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.queryByRole('tab', { name: 'Tile Definition Editor' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: '3D Block Geometry' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Tileset Studio' }));
    expect(callbacks.onToolChange).toHaveBeenCalledWith('tileset-editor');
  });

  it('suppresses the shell inspector entirely when the active tool owns its inspector', () => {
    renderShell({ toolOwnsInspector: true });

    expect(screen.queryByRole('button', { name: 'Show inspector' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Collapse inspector' })).not.toBeInTheDocument();
  });

  it('automatically restores a saved workspace layout on mount and shows all Code workspace tools plus overflow utilities', () => {
    localStorage.setItem(
      'pixospritz_workspace_layout',
      JSON.stringify({ assetsOpen: false, inspectorOpen: false, consoleOpen: true })
    );
    const onOpenAssetImport = vi.fn();
    const onOpenTriggerDrawer = vi.fn();
    try {
      const callbacks = renderShell({
        activeTool: 'script-editor',
        onOpenAssetImport,
        onOpenTriggerDrawer,
      });
      expect(callbacks.onToggleAssets).toHaveBeenCalledWith(false);
      expect(callbacks.onToggleConsole).toHaveBeenCalledWith(true);
      // Saved inspectorOpen: false must not be clobbered on mount by initial selectedAssetId
      expect(screen.getByRole('button', { name: 'Show inspector' })).toHaveAttribute(
        'aria-expanded',
        'false'
      );
      expect(screen.getByRole('tablist', { name: 'Code workspace tools' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Shader Editor' })).toBeInTheDocument();
      expect(
        screen.getByRole('tab', { name: 'Multiplayer & Network Settings' })
      ).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Project Update History' })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'More editor actions' }));
      fireEvent.click(screen.getByRole('menuitem', { name: /Import Tiled/i }));
      expect(onOpenAssetImport).toHaveBeenCalledOnce();
    } finally {
      localStorage.clear();
    }
  });

  it('docks tool inspectors via ShellInspectorPortal into the unified Right Inspector with Tool/Asset tabs', () => {
    renderShell({
      activeTool: 'hud-editor',
      children: (
        <div>
          <div>HUD Stage</div>
          <ShellInspectorPortal title="HUD & Theme">
            <div data-testid="portaled-tool-inspector">Theme Controls</div>
          </ShellInspectorPortal>
        </div>
      ),
    });

    expect(screen.getByText('HUD & Theme')).toBeInTheDocument();
    expect(screen.getByTestId('portaled-tool-inspector')).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Tool' })).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(screen.getByRole('tab', { name: 'Asset' }));
    expect(screen.getByRole('tab', { name: 'Asset' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Asset inspector')).toBeInTheDocument();
    expect(screen.getByText('maps/battle/map.json')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Tool' }));
    expect(screen.getByTestId('portaled-tool-inspector')).toBeVisible();
  });

  it('isolates background tabs via ShellInspectorScope so inactive tool portals never stack', () => {
    renderShell({
      activeTool: 'hud-editor',
      children: (
        <div>
          <ShellInspectorScope active={false}>
            <ShellInspectorPortal title="Background Tool">
              <div data-testid="inactive-portal">Should stay hidden</div>
            </ShellInspectorPortal>
          </ShellInspectorScope>
          <ShellInspectorScope active>
            <ShellInspectorPortal title="Active Tool">
              <div data-testid="active-portal">Visible controls</div>
            </ShellInspectorPortal>
          </ShellInspectorScope>
        </div>
      ),
    });

    expect(screen.getByText('Active Tool')).toBeInTheDocument();
    expect(screen.getByTestId('active-portal')).toBeVisible();
    expect(screen.queryByTestId('inactive-portal')).not.toBeInTheDocument();
  });

  it('preserves user inspector preference across toolOwnsInspector transitions', () => {
    function ToggleHarness() {
      const [owns, setOwns] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOwns(v => !v)}>
            Toggle tool ownership
          </button>
          <EditorShell
            project={{
              zip: {},
              dirtyPaths: [],
              selectedAssetId: 'maps/battle/map.json',
              selectedAsset: {
                name: 'map.json',
                category: 'maps',
                path: 'maps/battle/map.json',
              },
              assetCategories: categories,
              validationState: 'complete',
            }}
            activeTabLabel="map.json"
            activeTool={owns ? 'tileset-editor' : 'map-editor'}
            toolOwnsInspector={owns}
            assetsOpen
            onSave={vi.fn()}
            onExport={vi.fn()}
            onPlay={vi.fn()}
          >
            <div>Stage</div>
          </EditorShell>
        </>
      );
    }

    render(
      <ToastProvider>
        <ToggleHarness />
      </ToastProvider>
    );

    // Collapse inspector explicitly
    fireEvent.click(screen.getByRole('button', { name: 'Collapse inspector' }));
    expect(screen.getByRole('button', { name: 'Show inspector' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );

    // Switch to a tool that owns its own inspector and back
    fireEvent.click(screen.getByRole('button', { name: 'Toggle tool ownership' }));
    expect(screen.queryByRole('button', { name: 'Show inspector' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Toggle tool ownership' }));

    // Inspector stays closed as the user left it
    expect(screen.getByRole('button', { name: 'Show inspector' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
  });
});
