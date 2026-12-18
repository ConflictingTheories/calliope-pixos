import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import {
  createAvatarDoc,
  createMemoryCardDoc,
  validateAvatarBundle,
  validateMemoryCardDoc,
  validateMemoryCard,
  validateSave,
} from 'pixospritz-specs';
import ContentDatabase from '../src/engine/core/content/ContentDatabase.js';
import AvatarBundleManager from '../src/engine/core/character/AvatarBundleManager.js';
import StateRegistry from '../src/engine/core/store/StateRegistry.js';
import CharacterManager from '../src/engine/core/character/CharacterManager.js';
import UnitDatabase from '../src/engine/core/database/UnitDatabase.js';
import Store from '../src/engine/core/store/index.js';
import SaveManager from '../src/engine/core/persistence/SaveManager.js';
import SaveMigration from '../src/engine/core/persistence/SaveMigration.js';

describe('Phase 1 Reconciliation — .pxa v2 Memory Card, ContentDatabase & Unified SaveManager', () => {
  it('createAvatarDoc and createMemoryCardDoc conform to their canonical schemas', () => {
    const avatar = createAvatarDoc({ id: 'hero_1', name: 'Aeliana', sprite: 'assets/body.png' });
    const avCheck = validateAvatarBundle(avatar, {
      archiveFiles: ['avatar.json', 'assets/body.png'],
    });
    expect(avCheck.valid).toBe(true);

    const card = createMemoryCardDoc({ cardId: 'main-card', name: 'Main Memory Card' });
    expect(validateMemoryCardDoc(card).valid).toBe(true);
    expect(validateMemoryCard(card).valid).toBe(true);
  });

  it('ContentDatabase loads all 10 Studio RPG tables, applies mod overlays, and hydrates engine subsystems', async () => {
    const baseZip = new JSZip();
    baseZip.file(
      'data/flags.json',
      JSON.stringify([{ id: 'intro_done', defaultValue: false, persistInSave: true }])
    );
    baseZip.file(
      'data/state-schema.json',
      JSON.stringify([{ id: 'bind_1', bindType: 'flag', targetRef: 'intro_done' }])
    );
    baseZip.file(
      'data/objects.json',
      JSON.stringify([{ id: 'chest_1', defaultState: { opened: false }, persistInSave: true }])
    );
    baseZip.file('data/stages.json', JSON.stringify([{ id: 'stage_1', title: 'Town Square' }]));
    baseZip.file(
      'data/items.json',
      JSON.stringify([{ id: 'potion', name: 'Potion', category: 'consumable', shareable: true }])
    );
    baseZip.file('data/outfits.json', JSON.stringify([{ id: 'cloak_1', name: 'Traveler Cloak' }]));
    baseZip.file(
      'data/classes.json',
      JSON.stringify([{ id: 'knight', name: 'Knight', baseStats: { HP: 50, ATK: 20 } }])
    );
    baseZip.file('data/skills.json', JSON.stringify([{ id: 'slash', name: 'Slash', spCost: 5 }]));
    baseZip.file('data/statuses.json', JSON.stringify([{ id: 'poison', name: 'Poison' }]));
    baseZip.file('data/factions.json', JSON.stringify([{ id: 'guild', name: 'Lantern Guild' }]));
    baseZip.file('characters/hero.json', JSON.stringify({ id: 'hero', name: 'Hero', level: 3 }));

    const modZip = new JSZip();
    modZip.file(
      'data/items.json',
      JSON.stringify([
        { id: 'potion', name: 'Hi-Potion (Modded)' },
        { id: 'elixir', name: 'Elixir', category: 'consumable', shareable: true },
      ])
    );

    const contentDb = new ContentDatabase();
    await contentDb.loadFromZip(baseZip);
    await contentDb.loadOverlayFromZip(modZip, 'balance-mod');

    expect(contentDb.getEntry('items', 'potion').name).toBe('Hi-Potion (Modded)');
    expect(contentDb.getEntry('items', 'elixir').name).toBe('Elixir');
    expect(contentDb.getEntry('stages', 'stage_1').title).toBe('Town Square');
    expect(contentDb.getEntry('outfits', 'cloak_1').name).toBe('Traveler Cloak');
    expect(contentDb.getEntry('classes', 'knight').name).toBe('Knight');
    expect(contentDb.getEntry('skills', 'slash').name).toBe('Slash');
    expect(contentDb.getEntry('factions', 'guild').name).toBe('Lantern Guild');

    const store = new Store();
    const stateRegistry = new StateRegistry({ store });
    const unitDatabase = new UnitDatabase();
    const world = { characters: new CharacterManager() };

    contentDb.hydrateEngine({ store, stateRegistry, unitDatabase }, world);

    expect(store.get('intro_done')).toBe(false);
    expect(stateRegistry.getObjectState('chest_1')).toEqual({ opened: false });
    expect(world.characters.itemCatalog.has('elixir')).toBe(true);
    expect(world.characters.statusCatalog.has('poison')).toBe(true);
    expect(world.characters.getCharacter('hero').level).toBe(3);
    expect(unitDatabase.classes.has('knight')).toBe(true);
  });

  it('.pxa v2 Memory Card round-trips multiple Avatar Slots, non-BYOC game saves, and trophies deterministically', async () => {
    const card = new AvatarBundleManager();
    const av1 = createAvatarDoc({ id: 'knight', name: 'Ser Aria', sprite: 'assets/body.png' });
    const av2 = createAvatarDoc({ id: 'mage', name: 'Lyra', sprite: 'assets/body.png' });
    const dummyPng = new Uint8Array([137, 80, 78, 71]);

    card.upsertAvatar(av1, new Map([['assets/body.png', dummyPng]]));
    card.upsertAvatar(av2, new Map([['assets/body.png', dummyPng]]));
    card.selectAvatar('mage');

    // Non-BYOC game save stored directly on the Memory Card
    card.putSave('standalone', 'cozy-farm', '1', {
      version: '2.0.0',
      format: 'pxa-save',
      universeId: 'standalone',
      gameId: 'cozy-farm',
      timestamp: '2026-12-17T23:30:00.000Z',
      slotId: '1',
      slotName: 'Spring Day 4',
      player: { zone: 'farmhouse', position: [10, 12, 0] },
      flags: { crops_watered: true },
    });
    card.putTrophies('cozy-farm', { first_harvest: '2026-12-17T23:25:00.000Z' });

    const bytes = await card.exportToBytes();

    const reloaded = new AvatarBundleManager();
    const res = await reloaded.loadFromBytes(bytes);

    expect(res.validation.valid).toBe(true);
    expect(reloaded.listAvatars().map(a => a.id)).toEqual(['knight', 'mage']);
    expect(reloaded.activeAvatarId).toBe('mage');
    expect(reloaded.avatarDoc.name).toBe('Lyra');
    expect(reloaded.getSave('standalone', 'cozy-farm', '1').flags.crops_watered).toBe(true);
    expect(reloaded.getTrophies('cozy-farm').first_harvest).toBe('2026-12-17T23:25:00.000Z');
  });

  it('SaveManager writes canonical pxa-save v2.0.0 with full party into the mounted .pxa Memory Card and restores it', async () => {
    const store = new Store();
    store.set('quest_started', true);
    store.set('ephemeral_ui', 'open');

    const stateRegistry = new StateRegistry({ store });
    stateRegistry.loadTables({
      flags: [
        { id: 'quest_started', defaultValue: false, persistInSave: true },
        { id: 'ephemeral_ui', defaultValue: '', persistInSave: false },
      ],
      objects: [{ id: 'gate_1', defaultState: { open: true }, persistInSave: true }],
    });

    const unitDatabase = new UnitDatabase();
    unitDatabase.currency = 7750;
    unitDatabase.addUnit({ uid: 'u1', name: 'Laharl', classId: 'overlord', level: 42 });
    unitDatabase.addUnit({ uid: 'u2', name: 'Etna', classId: 'vassal', level: 39 });

    const charMgr = new CharacterManager();
    charMgr.createCharacter({ id: 'hero', name: 'Hero', level: 5 });

    const memoryCard = new AvatarBundleManager();
    const avatarObj = { id: 'hero', pos: { x: 4, y: 8, z: 0 }, facing: 2, state: 'idle' };
    const world = {
      currentZoneId: 'citadel',
      zoneDict: { citadel: { cleared: true, entityStates: {}, triggeredEvents: ['intro'] } },
      avatarManager: { avatar: avatarObj },
      characters: charMgr,
      loadZone: async z => {
        world.currentZoneId = z;
      },
    };

    const engine = {
      store,
      stateRegistry,
      unitDatabase,
      avatarBundleManager: memoryCard,
      simTime: 12345,
      spritz: {
        manifest: { id: 'tactics-saga', version: '1.0.0', universe: { id: 'netherworld' } },
        world,
      },
    };

    const saveManager = new SaveManager(engine);
    const saved = await saveManager.saveGame(1, 'Before Boss', { captureScreenshot: false });
    expect(saved).toBe(true);

    const cardSave = memoryCard.getSave('netherworld', 'tactics-saga', '1');
    expect(cardSave).toBeTruthy();
    expect(cardSave.format).toBe(SaveMigration.FORMAT);
    expect(cardSave.version).toBe('2.0.0');
    expect(cardSave.playTime).toBe(12345);
    expect(cardSave.flags).toEqual({ quest_started: true }); // ephemeral_ui excluded, not duplicated
    expect(cardSave.party.unitDatabase.currency).toBe(7750);
    expect(cardSave.party.unitDatabase.party).toHaveLength(2);
    expect(validateSave(cardSave).valid).toBe(true);

    // Mutate state and reload from Memory Card
    unitDatabase.currency = 0;
    unitDatabase.party = [];
    store.clear();
    engine.simTime = 0;

    const loaded = await saveManager.loadGame(1);
    expect(loaded).toBe(true);
    expect(unitDatabase.currency).toBe(7750);
    expect(unitDatabase.party).toHaveLength(2);
    expect(store.get('quest_started')).toBe(true);
    expect(engine.simTime).toBe(12345);
  });

  it('persists and hydrates .pxa Memory Card via PixoVault', async () => {
    const cardsMap = new Map();
    const avatarsMap = new Map();
    const mockDb = {
      db: {
        cards: {
          put: async rec => cardsMap.set(rec.id, rec),
          get: async id => cardsMap.get(id),
        },
        avatars: {
          put: async rec => avatarsMap.set(rec.id, rec),
        },
      },
    };

    const card = new AvatarBundleManager();
    const av = createAvatarDoc({ id: 'ranger', name: 'Kael', sprite: 'assets/body.png' });
    card.upsertAvatar(av, new Map([['assets/body.png', new Uint8Array([1, 2, 3, 4])]]));
    card.putTrophies('emberfall', { first_step: '2026-12-18T00:00:00.000Z' });

    const persisted = await card.persistToVault(mockDb);
    expect(persisted).toBe(true);
    expect(cardsMap.has('default-card')).toBe(true);
    expect(avatarsMap.has('ranger')).toBe(true);

    const restored = new AvatarBundleManager();
    const hydrated = await restored.hydrateFromVault(mockDb, 'default-card');
    expect(hydrated).toBe(true);
    expect(restored.avatarDoc.name).toBe('Kael');
    expect(restored.getTrophies('emberfall').first_step).toBe('2026-12-18T00:00:00.000Z');
  });
});
