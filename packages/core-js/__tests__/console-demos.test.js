// @vitest-environment node
import fs from 'node:fs';
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('FontFace', class FontFace {});
vi.stubGlobal('CanvasRenderingContext2D', class CanvasRenderingContext2D {});
vi.stubGlobal('SpeechSynthesisUtterance', class SpeechSynthesisUtterance {});

import SpritzPlayer from '../src/spritz/player.js';
import ModeManager from '../src/engine/core/mode/manager.js';
import Zone from '../src/engine/core/scene/zone.js';
import Sprite from '../src/engine/core/scene/sprite.js';

afterAll(() => vi.unstubAllGlobals());

describe('Console Demos Integration', () => {
  it('validates the Disgaea 2 HD-2D demo manifest without errors', () => {
    const raw = JSON.parse(
      fs.readFileSync(
        new URL('../../demos/disgaea-2-hd2d/manifest.json', import.meta.url),
        'utf8'
      )
    );
    const prepared = SpritzPlayer.prepareManifest(raw);
    expect(prepared.manifest.title).toBe('Disgaea 2 HD-2D: Netherworld Chronicles');
    expect(prepared.manifest.initialZones).toEqual(['holt_village']);
    expect(prepared.manifest.data).toEqual({
      classes: 'data/classes.json',
      skills: 'data/skills.json',
      items: 'data/items.json',
      senators: 'data/senators.json',
      bills: 'data/bills.json',
      stages: 'data/stages.json',
    });
  });

  it('allows Elemental Trials ExploreMode movement, NPC trigger interaction, chest opening, and portal transition after intro cutscene', async () => {
    const heldActions = new Set();
    const pressedActions = new Set();
    const flags = { intro_played: false };

    const zip = {
      has: async p =>
        [
          'modes/explore/mode.json',
          'modes/explore/setup.pxs',
          'modes/explore/update.pxs',
          'modes/explore/teardown.pxs',
          'triggers/sprite/village_elder.pxs',
        ].includes(p),
      file: p => {
        if (p instanceof RegExp) return [];
        const fileUrl = new URL(`../../demos/example-spritz/${p}`, import.meta.url);
        if (!fs.existsSync(fileUrl)) return null;
        return { async: async () => fs.readFileSync(fileUrl, 'utf8') };
      },
    };

    const world = {
      isPaused: false,
      currentZoneId: 'village-hub',
      spriteDict: {},
      spriteList: [],
      loadZoneFromZip: vi.fn(async () => {}),
    };

    const engine = {
      store: {
        has: k => k in flags,
        get: k => flags[k],
        set: (k, v) => (flags[k] = v),
        add: (k, v) => (flags[k] = v),
        all: () => flags,
      },
      spritz: { world, zip },
      world,
      inputManager: {
        setModeMappings: vi.fn(),
        isActionActive: a => heldActions.has(a),
        isActionPressed: a => pressedActions.has(a),
      },
      renderManager: {
        camera: { setMode: vi.fn() },
        particleManager: { preset: () => ({}), emit: vi.fn() },
      },
      hud: { clearHud: vi.fn() },
    };

    const modeManager = new ModeManager(engine);
    engine.modeManager = modeManager;
    world.modeManager = modeManager;

    const zone = new Zone('village-hub', { id: 'demo', engine, modeManager });
    zone.bounds = [0, 0, 21, 16];
    zone.size = [21, 16];
    zone.walkability = new Uint16Array(21 * 16).fill(15);
    zone.getHeight = () => 0;
    world.currentZone = zone;
    world.getZoneById = () => zone;

    const avatar = new Sprite(engine);
    avatar.id = 'avatar';
    avatar.zone = zone;
    avatar.pos = { x: 10, y: 8, z: 0 };
    avatar.blocking = true;

    const elder = new Sprite(engine);
    elder.id = 'village-elder';
    elder.zone = zone;
    elder.pos = { x: 11.2, y: 8, z: 0 };
    elder.selectTrigger = 'sprite/village_elder';

    const chest = new Sprite(engine);
    chest.id = 'treasure-chest-1';
    chest.zone = zone;
    chest.pos = { x: 2, y: 2, z: 0 };
    chest.inventory = ['health_potion', 'gold_coin'];

    const portal = new Sprite(engine);
    portal.id = 'dungeon-portal';
    portal.zone = zone;
    portal.pos = { x: 10, y: 2, z: 0 };
    portal.state = 'open';
    portal.zones = ['dungeon-entrance'];

    zone.spriteDict = {
      avatar,
      'village-elder': elder,
      'treasure-chest-1': chest,
      'dungeon-portal': portal,
    };
    zone.spriteList = [avatar, elder, chest, portal];
    world.spriteDict = zone.spriteDict;
    world.spriteList = zone.spriteList;

    // Zone.canWalk must ignore avatar so avatar does not self-block on its own tile
    expect(zone.canWalk(10.08, 8)).toBe(true);

    await zone.loadModeFromZip('explore', zip);
    expect(modeManager.getMode()).toBe('explore');
    expect(engine.inputManager.setModeMappings).toHaveBeenCalledWith(
      'explore',
      expect.objectContaining({
        move_up: ['w', 'ArrowUp'],
        interact: ['k', 'e', 'Enter', ' '],
      })
    );

    // 1. Movement works when move_left is held
    heldActions.add('move_left');
    await modeManager.update(100);
    heldActions.clear();
    expect(avatar.pos.x).toBeLessThan(10);
    expect(avatar.facing).toBe('Left');
    expect(avatar.currentAnimation).toBe('walk');

    // 2. Idle animation resumes when no movement keys are held
    await modeManager.update(116);
    expect(avatar.currentAnimation).toBe('idle');

    // 3. Interacting near Village Elder runs sprite/village_elder trigger
    avatar.pos.x = 10;
    avatar.pos.y = 8;
    pressedActions.add('interact');
    await modeManager.update(132);
    pressedActions.clear();
    expect(world._tacticalHudState?.interactionPrompt?.visible).toBe(true);

    // 4. Interacting near chest adds items to inventory
    avatar.pos.x = 2;
    avatar.pos.y = 2.5;
    await modeManager.set('explore', {});
    pressedActions.add('interact');
    await modeManager.update(700);
    pressedActions.clear();
    expect(chest.state).toBe('opened');
    expect(flags.inventory).toEqual(['health_potion', 'gold_coin']);

    // 5. Interacting near open portal triggers zone load
    avatar.pos.x = 10;
    avatar.pos.y = 2.5;
    await modeManager.set('explore', {});
    pressedActions.add('interact');
    await modeManager.update(800);
    pressedActions.clear();
    await modeManager.update(816);
    expect(world.loadZoneFromZip).toHaveBeenCalledWith('dungeon-entrance', zip, false, null);
  });
});
