import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  applyRoomManifestPatch,
  buildNewPortalPlan,
  buildNewQuestPlan,
  buildNewRoomPlan,
  buildRoomCells,
  mergeQuestIntoDatabase,
} from '../worldIntents.js';
import { NewRoomIntentDialog } from '../NewRoomIntentDialog.jsx';
import { NewPortalIntentDialog } from '../NewPortalIntentDialog.jsx';
import { NewQuestIntentDialog } from '../NewQuestIntentDialog.jsx';

describe('worldIntents pure planners', () => {
  it('builds bordered room cells with corners, walls, and floor', () => {
    const grid = buildRoomCells(5, 4);
    expect(grid).toHaveLength(4);
    expect(grid[0]).toEqual(['NLW_CORNER', 'N_WALL', 'N_WALL', 'N_WALL', 'NRW_CORNER']);
    expect(grid[1]).toEqual(['L_WALL', 'FLOOR', 'FLOOR', 'FLOOR', 'R_WALL']);
    expect(grid[3]).toEqual(['SLW_CORNER', 'S_WALL', 'S_WALL', 'S_WALL', 'SRW_CORNER']);
  });

  it('compiles a New Room plan with two-way portal linking and manifest patch', () => {
    const plan = buildNewRoomPlan({
      name: 'Tavern Cellar',
      existingMaps: ['town'],
      width: 10,
      height: 8,
      tileset: 'dungeon',
      mode: 'explore',
      connectFromMap: true,
      sourceMapId: 'town',
      sourceX: 3,
      sourceY: 5,
      sourceZ: 0,
    });

    expect(plan.valid).toBe(true);
    expect(plan.slug).toBe('tavern-cellar');
    expect(plan.mapFile.path).toBe('maps/tavern-cellar/map.json');
    expect(plan.cellsFile.path).toBe('maps/tavern-cellar/cells.json');
    expect(plan.sourcePortalSprite).toMatchObject({
      id: 'to_tavern_cellar',
      type: 'furniture/portal',
      pos: [3, 5, 0],
      zones: ['tavern-cellar'],
      targetPortal: 'to_town',
    });
    expect(plan.mapFile.data.sprites[0]).toMatchObject({
      id: 'to_town',
      type: 'furniture/portal',
      zones: ['town'],
      targetPortal: 'to_tavern_cellar',
    });

    const patched = applyRoomManifestPatch(
      { maps: ['town'], worlds: ['town'] },
      plan.manifestPatch
    );
    expect(patched.maps).toEqual(['town', 'tavern-cellar']);
    expect(patched.worlds).toEqual(['town', 'tavern-cellar']);
  });

  it('rejects duplicate map IDs in buildNewRoomPlan', () => {
    const plan = buildNewRoomPlan({
      name: 'Town',
      existingMaps: ['town'],
    });
    expect(plan.valid).toBe(false);
    expect(plan.errors[0]).toContain('already exists');
  });

  it('compiles a two-way internal New Portal plan and a federated pxz:// plan', () => {
    const twoWay = buildNewPortalPlan({
      sourceMapId: 'town',
      linkMode: 'internal',
      targetMapId: 'forest',
      twoWay: true,
      sourceX: 2,
      sourceY: 6,
      destX: 8,
      destY: 3,
    });
    expect(twoWay.valid).toBe(true);
    expect(twoWay.sourcePortalSprite).toMatchObject({
      id: 'to_forest',
      zones: ['forest'],
      targetPortal: 'to_town',
      pos: [2, 6, 0],
    });
    expect(twoWay.returnPortalSprite).toMatchObject({
      id: 'to_town',
      zones: ['town'],
      targetPortal: 'to_forest',
      pos: [8, 3, 0],
    });

    const badFed = buildNewPortalPlan({
      sourceMapId: 'town',
      linkMode: 'federated',
      targetUri: 'https://invalid',
    });
    expect(badFed.valid).toBe(false);

    const goodFed = buildNewPortalPlan({
      sourceMapId: 'town',
      linkMode: 'federated',
      targetUri: 'pxz://hub/world.pxz#plaza',
    });
    expect(goodFed.valid).toBe(true);
    expect(goodFed.sourcePortalSprite.targetUri).toBe('pxz://hub/world.pxz#plaza');
    expect(goodFed.returnPortalSprite).toBeNull();
  });

  it('compiles an idempotent New Quest plan and merges into quests.json without duplicates', () => {
    const plan = buildNewQuestPlan({
      title: 'The Lost Locket',
      giver: 'Elder Rowan',
      summary: 'Find the heirloom in the well.',
      stages: 'Talk to Rowan\nSearch the well\nReturn the locket',
      rewardGold: 120,
      rewardItem: 'silver_key',
    });

    expect(plan.valid).toBe(true);
    expect(plan.slug).toBe('the_lost_locket');
    expect(plan.scriptFile.path).toBe('scripts/quests/the_lost_locket.pxs');
    expect(plan.scriptFile.content).toContain('quest:the_lost_locket:reward_claimed');
    expect(plan.scriptFile.content).toContain('pixos.give_gold(120)');
    expect(plan.scriptFile.content).toContain('pixos.give_item("silver_key", 1)');

    const db1 = mergeQuestIntoDatabase(null, plan.questRecord);
    expect(db1.quests).toHaveLength(1);
    const db2 = mergeQuestIntoDatabase(db1, { ...plan.questRecord, summary: 'Updated summary' });
    expect(db2.quests).toHaveLength(1);
    expect(db2.quests[0].summary).toBe('Updated summary');
  });
});

describe('World Intent Dialogs', () => {
  it('NewRoomIntentDialog validates and submits a compiled room plan', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <NewRoomIntentDialog
        open
        onClose={vi.fn()}
        onSubmit={onSubmit}
        existingMaps={['town']}
        availableTilesets={['village', 'dungeon']}
        initialContext={{ sourceMapId: 'town', x: 5, y: 4, z: 0 }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Create Room' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Room name is required.');

    fireEvent.change(screen.getByLabelText('Room Name'), { target: { value: 'Secret Vault' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Room' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].slug).toBe('secret-vault');
    expect(onSubmit.mock.calls[0][0].connectFromMap).toBe(true);
  });

  it('NewPortalIntentDialog submits a two-way portal plan', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <NewPortalIntentDialog
        open
        onClose={vi.fn()}
        onSubmit={onSubmit}
        maps={['town', 'forest']}
        initialContext={{ mapId: 'town', x: 3, y: 7, z: 0 }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Create Portal' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const plan = onSubmit.mock.calls[0][0];
    expect(plan.sourceMapId).toBe('town');
    expect(plan.targetMapId).toBe('forest');
    expect(plan.twoWay).toBe(true);
    expect(plan.sourcePos).toEqual([3, 7, 0]);
  });

  it('NewQuestIntentDialog validates title and submits a compiled quest plan', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<NewQuestIntentDialog open onClose={vi.fn()} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole('button', { name: 'Create Quest' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Quest title is required.');

    fireEvent.change(screen.getByLabelText('Quest Title'), {
      target: { value: 'Lantern Vigil' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create Quest' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].slug).toBe('lantern_vigil');
    expect(onSubmit.mock.calls[0][0].scriptFile.path).toBe('scripts/quests/lantern_vigil.pxs');
  });
});
