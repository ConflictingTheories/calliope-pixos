import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  appendPlacedSpriteToMap,
  applyManifestPatch,
  buildNewNpcPlan,
  buildNpcScript,
  slugifyNpcId,
} from '../newNpcIntent.js';
import { NewNpcIntentDialog } from '../NewNpcIntentDialog.jsx';

describe('newNpcIntent pure planner', () => {
  it('slugifies NPC names cleanly with fallback', () => {
    expect(slugifyNpcId('Elder Rowan!')).toBe('elder_rowan');
    expect(slugifyNpcId('  ---  ')).toBe('npc');
  });

  it('escapes quotes and newlines in generated talk scripts', () => {
    const script = buildNpcScript({
      id: 'merchant',
      name: 'Shopkeeper "Al"',
      greeting: 'Welcome!\nBrowse my wares.',
    });
    expect(script).toContain('function onInteract(ctx)');
    expect(script).toContain(
      'pixos.show_dialogue("Shopkeeper \\"Al\\"", "Welcome!\\nBrowse my wares.")'
    );
  });

  it('builds a valid plan reusing an existing sprite and placing on map', () => {
    const plan = buildNewNpcPlan({
      name: 'Elder Rowan',
      visualMode: 'existing',
      existingSpriteType: 'npc/villager',
      greeting: 'Stay a while and listen.',
      facing: 'Left',
      behavior: 'wander',
      placeOnMap: true,
      targetMapId: 'town',
      x: 7,
      y: 9,
      z: 1,
    });

    expect(plan.valid).toBe(true);
    expect(plan.errors).toEqual([]);
    expect(plan.slug).toBe('elder_rowan');
    expect(plan.spriteFile).toBeNull();
    expect(plan.scriptFile.path).toBe('scripts/sprite/elder_rowan_talk.pxs');
    expect(plan.manifestPatch).toEqual({
      sprites: [],
      scripts: ['scripts/sprite/elder_rowan_talk.pxs'],
    });
    expect(plan.placedSprite).toEqual({
      id: 'elder_rowan',
      type: 'npc/villager',
      pos: [7, 9, 1],
      facing: 'Left',
      scripts: { onInteract: 'scripts/sprite/elder_rowan_talk.pxs' },
      behaviors: { wander: { radius: 3, speed: 1 } },
    });
  });

  it('builds a valid plan creating a new sprite definition from an image asset', () => {
    const plan = buildNewNpcPlan({
      name: 'Blacksmith',
      visualMode: 'new',
      imageSrc: 'images/blacksmith.png',
      greeting: 'Need a blade?',
      placeOnMap: false,
    });

    expect(plan.valid).toBe(true);
    expect(plan.spriteType).toBe('npc/blacksmith');
    expect(plan.spriteFile?.path).toBe('sprites/npc/blacksmith.json');
    expect(JSON.parse(plan.spriteFile.content)).toMatchObject({
      id: 'npc/blacksmith',
      src: 'images/blacksmith.png',
    });
    expect(plan.manifestPatch).toEqual({
      sprites: ['npc/blacksmith'],
      scripts: ['scripts/sprite/blacksmith_talk.pxs'],
    });
  });

  it('reports validation errors when required fields are missing', () => {
    const plan = buildNewNpcPlan({
      name: '',
      visualMode: 'existing',
      existingSpriteType: '',
      placeOnMap: true,
      targetMapId: '',
    });

    expect(plan.valid).toBe(false);
    expect(plan.errors.length).toBe(3);
  });

  it('applies manifest patches without duplicating entries', () => {
    const patched = applyManifestPatch(
      {
        name: 'Demo',
        sprites: ['npc/villager'],
        scripts: ['scripts/sprite/existing.pxs'],
      },
      {
        sprites: ['npc/villager', 'npc/blacksmith'],
        scripts: ['scripts/sprite/existing.pxs', 'scripts/sprite/blacksmith_talk.pxs'],
      }
    );

    expect(patched.sprites).toEqual(['npc/villager', 'npc/blacksmith']);
    expect(patched.scripts).toEqual([
      'scripts/sprite/existing.pxs',
      'scripts/sprite/blacksmith_talk.pxs',
    ]);
  });

  it('appends placed sprite to map and auto-suffixes duplicate IDs', () => {
    const mapData = {
      id: 'town',
      sprites: [{ id: 'guard', type: 'npc/guard', pos: [1, 1, 0] }],
    };
    const { mapData: nextMap, placedSprite } = appendPlacedSpriteToMap(mapData, {
      id: 'guard',
      type: 'npc/guard',
      pos: [3, 4, 0],
    });

    expect(placedSprite.id).toBe('guard_2');
    expect(nextMap.sprites).toHaveLength(2);
    expect(nextMap.sprites[1].id).toBe('guard_2');
  });
});

describe('NewNpcIntentDialog', () => {
  it('validates missing name and submits a compiled plan in existing-sprite mode', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <NewNpcIntentDialog
        open
        onClose={onClose}
        onSubmit={onSubmit}
        existingSprites={['npc/villager', 'npc/guard']}
        imageAssets={[{ path: 'images/hero.png', url: 'blob:hero' }]}
        maps={['town', 'forest']}
        initialContext={{ mapId: 'forest', x: 6, y: 8, z: 0 }}
      />
    );

    // Submitting without a name displays validation alert
    fireEvent.click(screen.getByRole('button', { name: 'Create NPC' }));
    expect(screen.getByRole('alert')).toHaveTextContent('NPC name is required.');
    expect(onSubmit).not.toHaveBeenCalled();

    // Fill name & greeting and submit
    fireEvent.change(screen.getByLabelText('NPC Name'), {
      target: { value: 'Forest Guide' },
    });
    fireEvent.change(screen.getByLabelText('Greeting Dialogue'), {
      target: { value: 'Watch your step!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create NPC' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const submittedPlan = onSubmit.mock.calls[0][0];
    expect(submittedPlan.slug).toBe('forest_guide');
    expect(submittedPlan.spriteType).toBe('npc/villager');
    expect(submittedPlan.targetMapId).toBe('forest');
    expect(submittedPlan.pos).toEqual([6, 8, 0]);
    expect(submittedPlan.scriptFile.path).toBe('scripts/sprite/forest_guide_talk.pxs');
  });

  it('supports switching to New Sprite mode with an image asset', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <NewNpcIntentDialog
        open
        onClose={vi.fn()}
        onSubmit={onSubmit}
        existingSprites={['npc/villager']}
        imageAssets={[{ path: 'images/merchant.png', url: 'blob:merchant' }]}
        maps={['town']}
      />
    );

    fireEvent.click(screen.getByRole('tab', { name: 'New Sprite' }));
    fireEvent.change(screen.getByLabelText('NPC Name'), {
      target: { value: 'Merchant' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create NPC' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const submittedPlan = onSubmit.mock.calls[0][0];
    expect(submittedPlan.visualMode).toBe('new');
    expect(submittedPlan.spriteFile?.path).toBe('sprites/npc/merchant.json');
  });
});
