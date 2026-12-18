/** @vitest-environment jsdom */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import JSZip from 'jszip';
import NetworkEditor from '../../tools/world-inspectors/NetworkEditor.jsx';
import MenuEditor, { normalizeMenusDocument } from '../../tools/menu-editor/MenuEditor.jsx';
import { NewFileDialog } from '../../zip-manager/NewFileDialog.jsx';
import { ExportDialog } from '../../zip-manager/ExportDialog.jsx';
import { ToastProvider } from '../../shared/components/Toast.jsx';
import TilesetSiblingSwitcher from '../../shared/components/TilesetSiblingSwitcher.jsx';
import {
  compileTracksToPxc,
  parsePxcToTracks,
} from '../../tools/vfx-skill-editor/VFXSkillEditor.jsx';

afterEach(() => {
  cleanup();
});

describe('Editor Overhaul Components', () => {
  it('NetworkEditor validates WebSocket URL when enabled and saves normalized config', () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    render(
      <NetworkEditor
        network={{ enabled: false, url: 'invalid-url', tickRate: 20, maxPlayers: 8 }}
        onSave={onSave}
        onClose={onClose}
      />
    );

    const checkbox = screen.getByLabelText(/Enable multiplayer WebSocket synchronization/i);
    fireEvent.click(checkbox);

    fireEvent.click(screen.getByRole('button', { name: /Save Network Config/i }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(/valid ws:\/\/ or wss:\/\/ server URL/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Server WebSocket URL/i), {
      target: { value: 'wss://relay.pixospritz.dev' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Network Config/i }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: true,
        url: 'wss://relay.pixospritz.dev',
        tickRate: 20,
        maxPlayers: 8,
      })
    );
  });

  it('MenuEditor converts and round-trips canonical menus document format', () => {
    const onSave = vi.fn();
    const doc = normalizeMenusDocument({
      menus: {
        main: {
          title: 'Main Menu',
          items: [
            { id: 'start', label: 'Start Adventure', action: 'close_menu' },
            { id: 'options', label: 'Options', action: 'open_settings' },
          ],
        },
      },
    });

    render(<MenuEditor content={JSON.stringify(doc)} onSave={onSave} tabId="menus/menus.json" />);

    expect(screen.getAllByText('Main Menu').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /\+ Add item/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save menus/i }));
    expect(onSave).toHaveBeenCalled();
    const saved = onSave.mock.calls[0][0];
    expect(saved.menus.main).toBeDefined();
    expect(saved.menus.main.items.length).toBe(3);
  });

  it('NewFileDialog creates multi-file map bundles with sidecars and manifest patch', () => {
    const onCreate = vi.fn();
    const onClose = vi.fn();

    render(
      <NewFileDialog open={true} onClose={onClose} onCreate={onCreate} onImportFiles={vi.fn()} />
    );

    // Switch type to Map / Zone via visual asset type card grid
    fireEvent.click(screen.getByRole('radio', { name: /PixoScript/i }));
    fireEvent.click(screen.getByRole('radio', { name: /Map \/ Zone/i }));

    const nameInput = screen.getByLabelText(/Name or Path/i);
    fireEvent.change(nameInput, { target: { value: 'dark_castle' } });

    fireEvent.click(screen.getByRole('button', { name: /Create asset/i }));
    expect(onCreate).toHaveBeenCalledTimes(1);
    const [primaryPath, content, extraFiles, manifestPatch] = onCreate.mock.calls[0];
    expect(primaryPath).toBe('maps/dark_castle/map.json');
    expect(JSON.parse(content).name).toBe('dark_castle');
    expect(extraFiles.map(f => f.path)).toEqual([
      'maps/dark_castle/cells.json',
      'maps/dark_castle/heights.json',
    ]);
    expect(typeof manifestPatch).toBe('function');
    expect(manifestPatch({ maps: ['hub'] }).maps).toEqual(['hub', 'dark_castle']);
  });

  it('ExportDialog exports deterministically from @zip.js/zip.js FS via exportUint8Array', async () => {
    const sampleZip = new JSZip();
    sampleZip.file('manifest.json', JSON.stringify({ title: 'Test', version: '1.0.0' }));
    const sampleBytes = await sampleZip.generateAsync({ type: 'uint8array' });

    const mockZipFs = {
      exportUint8Array: vi.fn(async () => sampleBytes),
    };

    const createObjectURL = vi.fn(() => 'blob:mock-export');
    const revokeObjectURL = vi.fn();
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const origAnchorClick = window.HTMLAnchorElement.prototype.click;
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
    window.HTMLAnchorElement.prototype.click = vi.fn();

    const onClose = vi.fn();
    try {
      render(
        <ToastProvider>
          <ExportDialog
            open={true}
            onClose={onClose}
            zip={mockZipFs}
            repository={{
              getInfo: async () => ({ deterministic: false }),
              list: async () => ['manifest.json'],
              read: async () => sampleBytes,
            }}
            defaultFileName="my-game"
          />
        </ToastProvider>
      );

      fireEvent.click(screen.getByRole('button', { name: /^Export$/i }));
      await waitFor(() => {
        expect(mockZipFs.exportUint8Array).toHaveBeenCalledTimes(1);
        expect(createObjectURL).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledTimes(1);
      });
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      window.HTMLAnchorElement.prototype.click = origAnchorClick;
    }
  });

  it('TilesetSiblingSwitcher switches between Tileset, Tiles, and Geometry 3D siblings', () => {
    const onOpenSibling = vi.fn();
    render(
      <TilesetSiblingSwitcher
        active="tileset"
        siblingLinks={[
          { id: 'tileset', label: 'Tileset', path: 'tilesets/dungeon/tileset.json' },
          { id: 'tiles', label: 'Tiles', path: 'tilesets/dungeon/tiles.json' },
          { id: 'geometry', label: 'Geometry 3D', path: null },
        ]}
        onOpenSibling={onOpenSibling}
      />
    );

    const tilesetBtn = screen.getByRole('button', { name: 'Tileset' });
    const tilesBtn = screen.getByRole('button', { name: 'Tiles' });
    const geoBtn = screen.getByRole('button', { name: 'Geometry 3D' });

    expect(tilesetBtn.disabled).toBe(true);
    expect(geoBtn.disabled).toBe(true);
    fireEvent.click(tilesBtn);
    expect(onOpenSibling).toHaveBeenCalledWith('tilesets/dungeon/tiles.json');
  });

  it('VFXSkillEditor round-trips compileTracksToPxc and parsePxcToTracks', () => {
    const tracks = [
      { id: '1', timeMs: 0, command: '@camera', args: 'zoom [distance=10]' },
      { id: '2', timeMs: 250, command: '@vfx', args: 'ice [x=5] [y=5] [z=1] [count=40]' },
    ];
    const pxc = compileTracksToPxc('Ice Nova', tracks);
    const parsed = parsePxcToTracks(pxc);
    expect(parsed.skillName).toBe('Ice Nova');
    expect(parsed.tracks).toHaveLength(2);
    expect(parsed.tracks[0]).toMatchObject({
      timeMs: 0,
      command: '@camera',
      args: 'zoom [distance=10]',
    });
    expect(parsed.tracks[1]).toMatchObject({
      timeMs: 250,
      command: '@vfx',
      args: 'ice [x=5] [y=5] [z=1] [count=40]',
    });
  });
});
