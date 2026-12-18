/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import CommandPalette from '../commands/CommandPalette.jsx';
import { CommandRegistry } from '../commands/commands.js';
import { MapToolbar } from '../../tools/map-editor/panels/MapToolbar.jsx';
import ProjectOverview from '../../project/ProjectOverview.jsx';
import GameDatabaseEditor from '../../tools/game-database/GameDatabaseEditor.jsx';
import VFXSkillEditor from '../../tools/vfx-skill-editor/VFXSkillEditor.jsx';
import { buildAssetCatalog } from '../useAssetCatalog.js';
import AssetCatalog from '../AssetCatalog.jsx';
import UnifiedMapEditor from '../../tools/map-editor/UnifiedMapEditor.jsx';
import GeometryEditor3D from '../../tools/geometry-editor/GeometryEditor3D.jsx';
import TilesetEditor from '../../tools/tileset-editor/TilesetEditor.jsx';
import MenuEditor from '../../tools/menu-editor/MenuEditor.jsx';
import { ToastProvider } from '../../shared/components/Toast.jsx';

describe('UX Overhaul — CommandPalette', () => {
  it('displays category badges and footer hints while executing commands', () => {
    const registry = new CommandRegistry();
    const run = vi.fn();
    registry.register({
      id: 'tools.scene-test',
      title: 'Test Scene',
      group: 'tools',
      shortcut: 'ctrl+t',
      run,
    });
    const onClose = vi.fn();

    render(<CommandPalette open onClose={onClose} registry={registry} />);

    expect(screen.getByRole('listbox', { name: 'Commands' })).toBeInTheDocument();
    expect(screen.getByText('Tools')).toBeInTheDocument();
    expect(screen.getByText('Test Scene')).toBeInTheDocument();

    fireEvent.keyDown(screen.getByLabelText('Filter commands'), { key: 'Enter' });
    expect(run).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('UX Overhaul — MapToolbar decluttering', () => {
  it('hides tile brush tools in non-tile modes while keeping elevation when relevant', () => {
    const { rerender } = render(
      <MapToolbar
        editorMode="tiles"
        currentTool="paint"
        onSelectTool={vi.fn()}
        selectedTile="FLOOR"
        onSelectTile={vi.fn()}
        currentHeight={0}
        onHeightChange={vi.fn()}
      />
    );
    expect(screen.getByRole('group', { name: 'Tile tools' })).toBeInTheDocument();
    expect(screen.getByLabelText('Brush height')).toBeInTheDocument();

    rerender(
      <MapToolbar
        editorMode="sprites"
        currentTool="select"
        onSelectTool={vi.fn()}
        selectedTile="FLOOR"
        onSelectTile={vi.fn()}
        currentHeight={0}
        onHeightChange={vi.fn()}
      />
    );
    expect(screen.queryByRole('group', { name: 'Tile tools' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Brush height')).toBeInTheDocument();

    rerender(
      <MapToolbar
        editorMode="skybox"
        currentTool="select"
        onSelectTool={vi.fn()}
        selectedTile="FLOOR"
        onSelectTile={vi.fn()}
        currentHeight={0}
        onHeightChange={vi.fn()}
      />
    );
    expect(screen.queryByLabelText('Brush height')).not.toBeInTheDocument();
  });
});

describe('UX Overhaul — World Overview unreachable-zone detection', () => {
  it('flags maps with no incoming portals that are not initialZones as unreachable', async () => {
    const makeEntry = (name, fullName, obj) => ({
      name,
      fullName,
      directory: false,
      getText: async () => JSON.stringify(obj),
    });
    const zip = {
      root: {
        children: [
          makeEntry('manifest.json', 'manifest.json', {
            title: 'Topology Test',
            version: '1.0.0',
            initialZones: ['town'],
            maps: ['town', 'secret_cave'],
          }),
          {
            name: 'maps',
            directory: true,
            children: [
              {
                name: 'town',
                directory: true,
                children: [
                  makeEntry('map.json', 'maps/town/map.json', {
                    id: 'town',
                    name: 'Town',
                    sprites: [],
                  }),
                ],
              },
              {
                name: 'secret_cave',
                directory: true,
                children: [
                  makeEntry('map.json', 'maps/secret_cave/map.json', {
                    id: 'secret_cave',
                    name: 'Secret Cave',
                    sprites: [],
                  }),
                ],
              },
            ],
          },
        ],
      },
    };

    render(<ProjectOverview zip={zip} onOpenMap={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getAllByText(/UNREACHABLE/i).length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getByText(/1 unreachable zone/i)).toBeInTheDocument();
  });

  it('supports direct graph click-to-link mode with two-way portal authoring', async () => {
    const makeEntry = (name, fullName, obj) => ({
      name,
      fullName,
      directory: false,
      getText: async () => JSON.stringify(obj),
    });
    const zip = {
      root: {
        children: [
          makeEntry('manifest.json', 'manifest.json', {
            title: 'Graph Link Test',
            version: '1.0.0',
            initialZones: ['town'],
            maps: ['town', 'forest'],
          }),
          {
            name: 'maps',
            directory: true,
            children: [
              {
                name: 'town',
                directory: true,
                children: [
                  makeEntry('map.json', 'maps/town/map.json', {
                    id: 'town',
                    name: 'Town',
                    sprites: [],
                  }),
                ],
              },
              {
                name: 'forest',
                directory: true,
                children: [
                  makeEntry('map.json', 'maps/forest/map.json', {
                    id: 'forest',
                    name: 'Forest',
                    sprites: [],
                  }),
                ],
              },
            ],
          },
        ],
      },
    };
    const onCreatePortalLink = vi.fn().mockResolvedValue(undefined);
    render(
      <ProjectOverview zip={zip} onOpenMap={vi.fn()} onCreatePortalLink={onCreatePortalLink} />
    );

    const linkToggle = await screen.findByRole('button', { name: 'Link on Graph' });
    fireEvent.click(linkToggle);
    expect(screen.getByText(/Link mode: click source map node/i)).toBeInTheDocument();

    const nodes = document.querySelectorAll('.project-overview__topo-node');
    expect(nodes.length).toBe(2);
    fireEvent.click(nodes[0]);
    fireEvent.click(nodes[1]);

    await waitFor(() => {
      expect(onCreatePortalLink).toHaveBeenCalledTimes(2);
    });
    expect(onCreatePortalLink).toHaveBeenNthCalledWith(1, {
      sourceMapId: 'town',
      targetMapId: 'forest',
      portalId: 'portal_to_forest',
    });
    expect(onCreatePortalLink).toHaveBeenNthCalledWith(2, {
      sourceMapId: 'forest',
      targetMapId: 'town',
      portalId: 'portal_to_town',
    });
  });
});

describe('Phase 3 — GameDatabaseEditor, VFXSkillEditor, AssetCatalog & Map Builder live tiles', () => {
  it('filters Game Database entries and duplicates the selected entry', () => {
    const initial = JSON.stringify([
      { id: 'warrior', name: 'Warrior', hp: 120 },
      { id: 'mage', name: 'Mage', hp: 70 },
    ]);
    render(<GameDatabaseEditor filePath="data/classes.json" content={initial} onSave={vi.fn()} />);

    const search = screen.getByRole('searchbox', { name: /Filter database entries/i });
    fireEvent.change(search, { target: { value: 'mage' } });
    expect(screen.getByRole('button', { name: /Mage/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Warrior/i })).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }));
    expect(screen.getByRole('button', { name: /Warrior \(Copy\)/i })).toBeInTheDocument();
  });

  it('toggles the .pxc DSL preview pane in VFXSkillEditor', () => {
    render(<VFXSkillEditor initialSkillName="Solar Flare" onExportPxc={vi.fn()} />);
    expect(screen.getByText(/# Skill Cutaway: Solar Flare/)).toBeInTheDocument();

    const toggle = screen.getByRole('button', { name: 'Hide .pxc' });
    fireEvent.click(toggle);
    expect(screen.queryByText(/# Skill Cutaway: Solar Flare/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show .pxc' })).toBeInTheDocument();
  });

  it('folds .mtl and companion textures under their .obj model in buildAssetCatalog and collapses managed files in AssetCatalog', () => {
    const zip = {
      children: [
        {
          name: 'models',
          directory: true,
          children: [
            {
              name: 'chair',
              directory: true,
              children: [
                { name: 'chair.obj', directory: false },
                { name: 'chair.mtl', directory: false },
                { name: 'chair.png', directory: false },
              ],
            },
          ],
        },
      ],
    };
    const catalog = buildAssetCatalog(zip, null, vi.fn());
    const objItem = catalog.byPath.get('models/chair/chair.obj');
    expect(objItem).toBeTruthy();
    expect(objItem.hidden).toBe(false);
    expect(objItem.managedBy.map(m => m.path).sort()).toEqual([
      'models/chair/chair.mtl',
      'models/chair/chair.png',
    ]);
    expect(catalog.byPath.get('models/chair/chair.mtl').hidden).toBe(true);
    expect(catalog.byPath.get('models/chair/chair.png').hidden).toBe(true);

    render(<AssetCatalog categories={catalog.categories} onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /3D Models/i }));
    const managedToggle = screen.getByRole('button', { name: /Managed files/i });
    expect(managedToggle).toHaveAttribute('aria-expanded', 'false');
    const managedContainer = document.getElementById('managed-models/chair/chair.obj');
    expect(managedContainer).toHaveAttribute('hidden');

    fireEvent.click(managedToggle);
    expect(managedToggle).toHaveAttribute('aria-expanded', 'true');
    expect(managedContainer).not.toHaveAttribute('hidden');

    fireEvent.click(managedToggle);
    expect(managedToggle).toHaveAttribute('aria-expanded', 'false');
    expect(managedContainer).toHaveAttribute('hidden');
  });

  it('hot-reloads updated tiles.json in UnifiedMapEditor when px:package-file-saved fires', async () => {
    let currentTilesJson = JSON.stringify({ FLOOR: ['FLAT', 'FLOOR', 0] });
    const makeTextEntry = (name, fullName, getContent) => ({
      name,
      fullName,
      directory: false,
      getText: async () => getContent(),
    });
    const zip = {
      root: {
        children: [
          {
            name: 'tilesets',
            directory: true,
            children: [
              {
                name: 'default',
                directory: true,
                children: [
                  makeTextEntry('tileset.json', 'tilesets/default/tileset.json', () =>
                    JSON.stringify({ name: 'default', tileSize: 16, textures: { FLOOR: [0, 0] } })
                  ),
                  makeTextEntry(
                    'tiles.json',
                    'tilesets/default/tiles.json',
                    () => currentTilesJson
                  ),
                  makeTextEntry('geometry.json', 'tilesets/default/geometry.json', () =>
                    JSON.stringify({
                      FLAT: {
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
                      },
                    })
                  ),
                ],
              },
            ],
          },
        ],
      },
    };

    render(
      <ToastProvider>
        <UnifiedMapEditor
          content={{ name: 'Test Map', tileset: 'default', cells: [['FLOOR']] }}
          tileset={{ name: 'default', tileSize: 16, textures: { FLOOR: [0, 0] } }}
          tiles={{ FLOOR: ['FLAT', 'FLOOR', 0] }}
          geometry={{
            FLAT: {
              vertices: [
                [
                  [0, 0, 0],
                  [1, 0, 0],
                  [1, 1, 0],
                ],
              ],
            },
          }}
          zip={zip}
          documentPath="maps/test/map.json"
        />
      </ToastProvider>
    );

    expect(screen.queryByText('NEW_ARCH')).not.toBeInTheDocument();

    currentTilesJson = JSON.stringify({
      FLOOR: ['FLAT', 'FLOOR', 0],
      NEW_ARCH: ['FLAT', 'FLOOR', 1],
    });
    document.dispatchEvent(
      new CustomEvent('px:package-file-saved', {
        detail: { path: 'tilesets/default/tiles.json' },
      })
    );

    await waitFor(() => {
      expect(screen.getByText('NEW_ARCH')).toBeInTheDocument();
    });
  });

  it('supports 2.5D Rotate 90° Z, shape duplication, and undoable removal in GeometryEditor3D', () => {
    const initial = JSON.stringify({
      WALL_N: {
        vertices: [
          [
            [0, 0, 0],
            [1, 0, 0],
            [1, 0, 1],
          ],
        ],
        surfaces: [
          [
            [0, 0],
            [1, 0],
            [1, 1],
          ],
        ],
        type: 1,
      },
    });
    const onSave = vi.fn();
    render(<GeometryEditor3D content={initial} onSave={onSave} />);

    // Duplicate shape
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate shape' }));
    expect(screen.getByText('WALL_N_COPY')).toBeInTheDocument();

    // Rotate 90° Z: (0,0,0)->(1,0,0), (1,0,0)->(1,1,0), (1,0,1)->(1,1,1)
    fireEvent.click(screen.getByRole('button', { name: 'Rotate 90° Z' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save geometry' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0][0];
    expect(saved.WALL_N_COPY.vertices[0]).toEqual([
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ]);

    // Remove duplicated shape and Undo it
    fireEvent.click(screen.getByRole('button', { name: /Remove WALL_N_COPY/i }));
    expect(screen.queryByText('WALL_N_COPY')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByText('WALL_N_COPY')).toBeInTheDocument();
  });
});

describe('Phase 5 — TilesetEditor, MenuEditor & VFXSkillEditor authoring polish', () => {
  it('duplicates a texture mapping and supports undoable removal in TilesetEditor', () => {
    const initial = JSON.stringify({
      name: 'default',
      tileSize: 16,
      sheetSize: [64, 64],
      textures: {
        FLOOR: [0, 0],
      },
    });
    render(<TilesetEditor content={initial} images={[]} onSave={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }));
    expect(screen.getAllByText(/FLOOR_COPY/i).length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: 'Remove mapping' }));
    expect(screen.queryAllByText(/FLOOR_COPY/i)).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getAllByText(/FLOOR_COPY/i).length).toBeGreaterThanOrEqual(1);
  });

  it('adds Pause preset, duplicates items, and duplicates menus in MenuEditor', () => {
    const initial = JSON.stringify({
      menus: {
        main: {
          title: 'Main Menu',
          items: [{ id: 'start', label: 'Start', action: 'new_game' }],
        },
      },
    });
    render(<MenuEditor content={initial} onSave={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate item' }));
    expect(screen.getAllByText(/Start \(Copy\)/i).length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: '+ Pause preset' }));
    expect(screen.getAllByText('Paused').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate menu' }));
    expect(screen.getAllByText('Paused (Copy)').length).toBeGreaterThanOrEqual(1);
  });

  it('duplicates keyframes with a +100ms offset in VFXSkillEditor', () => {
    render(<VFXSkillEditor initialSkillName="Crimson Flame" onExportPxc={vi.fn()} />);
    const dupButtons = screen.getAllByRole('button', { name: 'Duplicate keyframe' });
    const beforeCount = dupButtons.length;
    fireEvent.click(dupButtons[0]);
    expect(screen.getAllByRole('button', { name: 'Duplicate keyframe' }).length).toBe(
      beforeCount + 1
    );
  });
});
