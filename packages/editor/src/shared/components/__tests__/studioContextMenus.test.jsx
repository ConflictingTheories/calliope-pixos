/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AssetCatalog } from '../../../shell/AssetCatalog.jsx';
import { MapContextMenu } from '../../../tools/map-editor/panels/MapContextMenu.jsx';
import CutsceneTimelinePanel from '../../../tools/cutscene-tool/CutsceneTimelinePanel.jsx';
import HudStagePreview from '../../../tools/hud-editor/HudStagePreview.jsx';

describe('Studio Editor Context Menus', () => {
  it('AssetCatalog opens contextual menu on right-click with info and wired actions', () => {
    const onSelect = vi.fn();
    const onDelete = vi.fn();
    const categories = [
      {
        key: 'maps',
        title: 'Maps',
        items: [
          {
            path: 'maps/town/map.json',
            name: 'town',
            displayName: 'Town Square',
            category: 'maps',
            sync: 'warn',
          },
        ],
      },
    ];

    render(
      <AssetCatalog
        categories={categories}
        selectedId="maps/town/map.json"
        onSelect={onSelect}
        onDelete={onDelete}
      />
    );

    const itemBtn = screen.getByRole('button', { name: /Town Square/i });
    fireEvent.contextMenu(itemBtn, { clientX: 90, clientY: 110 });

    expect(screen.getByRole('menu', { name: /Actions for Town Square/i })).toBeTruthy();
    expect(screen.getByText('Modified since export')).toBeTruthy();

    fireEvent.click(screen.getByRole('menuitem', { name: /Edit Raw File/i }));
    expect(onSelect).toHaveBeenCalledWith('maps/town/map.json', { openRaw: true });

    fireEvent.contextMenu(itemBtn, { clientX: 90, clientY: 110 });
    fireEvent.click(screen.getByRole('menuitem', { name: /Delete Asset/i }));
    expect(onDelete).toHaveBeenCalledWith('maps/town/map.json');
  });

  it('MapContextMenu shows cell metadata, shortcuts, and fires toggleCellBlocked', () => {
    const actions = {
      pickTile: vi.fn(),
      toggleCellBlocked: vi.fn(),
    };
    const onClose = vi.fn();
    render(
      <MapContextMenu
        menu={{ x: 120, y: 120, cell: { x: 2, y: 1 }, entity: null }}
        onClose={onClose}
        actions={actions}
        cells={[
          ['FLOOR', 'FLOOR', 'FLOOR'],
          ['FLOOR', 'FLOOR', 'STONE'],
        ]}
        heights={[
          [0, 0, 0],
          [0, 0, 3],
        ]}
        attributes={[
          [{}, {}, {}],
          [{}, {}, { blocked: false }],
        ]}
      />
    );

    expect(screen.getByRole('menu')).toBeTruthy();
    expect(screen.getByText('Tile (2, 1)')).toBeTruthy();
    expect(screen.getByText('z = 3')).toBeTruthy();
    expect(screen.getByText('Walkable')).toBeTruthy();

    fireEvent.click(screen.getByRole('menuitem', { name: /Mark Cell Blocked/i }));
    expect(actions.toggleCellBlocked).toHaveBeenCalledWith(2, 1);
    expect(onClose).toHaveBeenCalled();
  });

  it('CutsceneTimelinePanel opens clip context menu and triggers duplicate and delete', () => {
    const onSelectEvent = vi.fn();
    const onDuplicateEvent = vi.fn();
    const onDeleteEvent = vi.fn();
    const events = [
      { type: 'dialogue', speaker: 'HERO', text: 'Watch out!' },
      { type: 'wait', duration: 500 },
    ];

    render(
      <CutsceneTimelinePanel
        events={events}
        selectedEventIndex={0}
        onSelectEvent={onSelectEvent}
        onDuplicateEvent={onDuplicateEvent}
        onDeleteEvent={onDeleteEvent}
      />
    );

    const clip = screen.getByRole('button', { name: /Watch out/i });
    fireEvent.contextMenu(clip, { clientX: 150, clientY: 160 });

    expect(screen.getByRole('menu')).toBeTruthy();
    fireEvent.click(screen.getByRole('menuitem', { name: /Duplicate Cue/i }));
    expect(onDuplicateEvent).toHaveBeenCalledWith(0);

    fireEvent.contextMenu(clip, { clientX: 150, clientY: 160 });
    fireEvent.click(screen.getByRole('menuitem', { name: /Delete Cue/i }));
    expect(onDeleteEvent).toHaveBeenCalledWith(0);
  });

  it('HudStagePreview opens stage context menu and switches viewport aspect', () => {
    render(<HudStagePreview theme={null} hudLayout={{}} />);

    const stage = screen.getByTestId('hud-stage-viewport');
    expect(stage.getAttribute('data-aspect')).toBe('16:9');

    fireEvent.contextMenu(stage, { clientX: 200, clientY: 200 });
    expect(screen.getByRole('menu', { name: /HUD Stage Preview actions/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('menuitem', { name: /4:3/i }));
    expect(stage.getAttribute('data-aspect')).toBe('4:3');
  });
});
