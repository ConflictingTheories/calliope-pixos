import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import ContentDatabase from '../src/engine/core/content/ContentDatabase.js';
import AvatarBundleManager from '../src/engine/core/character/AvatarBundleManager.js';
import StateRegistry from '../src/engine/core/store/StateRegistry.js';
import CharacterManager from '../src/engine/core/character/CharacterManager.js';
import UnitDatabase from '../src/engine/core/database/UnitDatabase.js';
import Store from '../src/engine/core/store/index.js';
import SaveManager from '../src/engine/core/persistence/SaveManager.js';
import ReplayManager, {
  deriveDailySeed,
  createSeededRng,
  REPLAY_FORMAT,
} from '../src/engine/core/persistence/ReplayManager.js';
import GLEngine from '../src/engine/core/index.js';

describe('Phase 3 — Episodic Sagas, Runtime Mod Overlays & Deterministic Replays', () => {
  it('imports Episode 1 flags and capped party into Episode 2 directly off the .pxa Memory Card', async () => {
    const memoryCard = new AvatarBundleManager();

    // Episode 1 save stored on the player's .pxa Memory Card
    const ep1UnitDb = new UnitDatabase();
    ep1UnitDb.currency = 5000;
    ep1UnitDb.addUnit({ uid: 'u1', name: 'Aeliana', classId: 'knight', level: 25 });

    memoryCard.putSave('aether', 'chronicles-ep1', '1', {
      version: '2.0.0',
      format: 'pxa-save',
      universeId: 'aether',
      gameId: 'chronicles-ep1',
      timestamp: '2026-12-18T00:10:00.000Z',
      slotId: '1',
      slotName: 'Ep1 Clear Data',
      player: { zone: 'citadel_roof', position: [5, 5, 0] },
      flags: { saved_village: true, rival_allied: true },
      party: { unitDatabase: ep1UnitDb.serialize() },
      zones: {},
    });

    // Episode 2 boots with manifest.saga.importSavesFrom
    const ep2Store = new Store();
    const ep2UnitDb = new UnitDatabase();
    const ep2Engine = {
      store: ep2Store,
      unitDatabase: ep2UnitDb,
      avatarBundleManager: memoryCard,
      spritz: {
        manifest: {
          id: 'chronicles-ep2',
          universe: { id: 'aether' },
          saga: { universeId: 'aether', importSavesFrom: ['chronicles-ep1'] },
        },
        world: { characters: new CharacterManager() },
      },
    };

    const saveMgr = new SaveManager(ep2Engine);
    const candidates = saveMgr.listImportableSagaSaves();
    expect(candidates).toHaveLength(1);
    expect(candidates[0].gameId).toBe('chronicles-ep1');

    const res = await saveMgr.importFromGame('chronicles-ep1', '1', {
      flagPrefix: 'ep1_',
      levelCap: 15,
    });
    expect(res.ok).toBe(true);
    expect(res.importedFlags).toBe(2);
    expect(res.importedParty).toBe(true);
    expect(ep2Store.get('ep1_saved_village')).toBe(true);
    expect(ep2UnitDb.party[0].level).toBe(15); // capped from 25 -> 15
  });

  it('mounts layered .pxpack mod overlays at runtime and respects manifest.modding.allowMods = false', async () => {
    const modZip = new JSZip();
    modZip.file(
      'data/items.json',
      JSON.stringify([{ id: 'mega_blade', name: 'Modded Mega Blade', category: 'weapon' }])
    );
    const modBytes = await modZip.generateAsync({ type: 'uint8array' });

    const mockEngine = {
      contentDatabase: new ContentDatabase(),
      stateRegistry: new StateRegistry(),
      unitDatabase: new UnitDatabase(),
      spritz: {
        manifest: { id: 'sandbox-rpg', modding: { allowMods: true } },
        world: { characters: new CharacterManager() },
      },
    };

    const allowed = await GLEngine.prototype.mountModOverlay.call(mockEngine, modBytes, 'mega-mod');
    expect(allowed.ok).toBe(true);
    expect(allowed.overlays).toContain('mega-mod');
    expect(mockEngine.spritz.world.characters.itemCatalog.has('mega_blade')).toBe(true);

    // Locked cartridge blocks mod overlays
    mockEngine.spritz.manifest.modding = { allowMods: false };
    const blocked = await GLEngine.prototype.mountModOverlay.call(
      mockEngine,
      modBytes,
      'cheat-mod'
    );
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toContain('disabled');
  });

  it('records, replays deterministically, and round-trips sparse input replays inside .pxa Memory Cards', async () => {
    const dailyA = deriveDailySeed('emberfall-haven', '2026-12-18');
    const dailyB = deriveDailySeed('emberfall-haven', '2026-12-18');
    expect(dailyA.seed).toBe(dailyB.seed);

    const rng1 = createSeededRng(dailyA.seed);
    const rng2 = createSeededRng(dailyB.seed);
    expect([rng1(), rng1(), rng1()]).toEqual([rng2(), rng2(), rng2()]);

    const memoryCard = new AvatarBundleManager();
    const engine = {
      simTick: 10,
      avatarBundleManager: memoryCard,
      spritz: { manifest: { id: 'emberfall-haven' } },
    };

    const replays = new ReplayManager(engine);
    replays.startRecording({ challengeId: dailyA.challengeId, seed: dailyA.seed });
    replays.recordInput('move_right', true, 12);
    replays.recordInput('attack', true, 15);
    engine.simTick = 30;
    const savedReplay = replays.stopRecording({ score: 9450, durationMs: 4200 });

    expect(savedReplay.format).toBe(REPLAY_FORMAT);
    expect(savedReplay.events).toHaveLength(2);
    expect(memoryCard.listReplays('emberfall-haven')).toHaveLength(1);

    // Round-trip through .pxa binary ZIP
    const bytes = await memoryCard.exportToBytes();
    const reloadedCard = new AvatarBundleManager();
    await reloadedCard.loadFromBytes(bytes);
    const loadedReplay = reloadedCard.getReplay('emberfall-haven', savedReplay.id);
    expect(loadedReplay.score).toBe(9450);

    // Deterministic playback dispatches events at exact relative ticks (2 and 5)
    const received = [];
    replays.startPlayback(loadedReplay, ev => received.push(ev));
    expect(replays.stepPlayback(1)).toHaveLength(0);
    expect(replays.stepPlayback(2)).toHaveLength(1);
    expect(replays.stepPlayback(5)).toHaveLength(1);
    expect(received.map(e => e.a)).toEqual(['move_right', 'attack']);
  });

  it('GLEngine.loadByocAvatar updates the live rendered Sprite textures, portrait, and AvatarManager from .pxa binary assets', async () => {
    const fakePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const card = new AvatarBundleManager();
    card.upsertAvatar(
      {
        specVersion: '1.0.0',
        id: 'lyra',
        name: 'Lyra Dawnstrider',
        rigProfile: { id: 'hd2d_96x128_8dir', cellSize: [96, 128] },
        portrait: 'assets/portrait.png',
        appearance: {
          layers: [
            { slot: 'body', src: 'assets/body.png' },
            { slot: 'outfit', src: 'assets/outfit.png', tint: '#4ecdc4' },
          ],
        },
        progression: { level: 5, exp: 0, titles: [], worldsVisited: [] },
        wardrobe: [],
        items: [],
        skills: [],
        saves: {},
      },
      new Map([
        ['assets/portrait.png', fakePng],
        ['assets/body.png', fakePng],
        ['assets/outfit.png', fakePng],
      ])
    );
    const pxaBytes = await card.exportToBytes();

    const loadedTextures = [];
    const mockResourceManager = {
      loadTextureFromZip: async (key, zip) => {
        const entry = zip.file(key);
        const buf = await entry.async('arrayBuffer');
        const tex = { key, byteLength: buf.byteLength, loaded: true };
        loadedTextures.push(tex);
        return tex;
      },
    };

    const { default: SpriteLayerStack } =
      await import('../src/engine/core/scene/sprite/SpriteLayerStack.js');
    const { default: AvatarManager } = await import('../src/engine/core/scene/AvatarManager.js');

    const targetMgr = new AvatarBundleManager();
    const charMgr = new CharacterManager();
    const liveSprite = {
      id: 'avatar',
      displayName: 'Default Hero',
      portrait: null,
      engine: null,
      layerStack: null,
      async applyAppearance(layers) {
        this.layerStack.clearLayers();
        await this.layerStack.loadLayers(layers, null);
      },
    };

    const world = {
      characters: charMgr,
      avatar: liveSprite,
      currentZone: { avatar: liveSprite },
      avatarManager: null,
    };
    world.avatarManager = new AvatarManager(world);
    world.avatarManager.avatar = liveSprite;

    const mockEngine = {
      avatarBundleManager: targetMgr,
      resourceManager: mockResourceManager,
      store: new Store(),
      _callbackManager: { emit: () => {} },
      spritz: {
        manifest: {
          id: 'emberfall-haven',
          universe: { id: 'pixospritz-festival' },
          byoc: { enabled: true, policy: 'unrestricted' },
        },
        world,
      },
      applyActiveByocToWorld: GLEngine.prototype.applyActiveByocToWorld,
      loadByocAvatar: GLEngine.prototype.loadByocAvatar,
    };
    liveSprite.engine = mockEngine;
    liveSprite.layerStack = new SpriteLayerStack(liveSprite);

    const res = await mockEngine.loadByocAvatar(pxaBytes);
    expect(res.projection.compatible).toBe(true);
    expect(world.avatarManager.byocApplied).toBe(true);
    expect(world.avatarManager.byocAvatarId).toBe('lyra');
    expect(liveSprite.displayName).toBe('Lyra Dawnstrider');
    expect(liveSprite.layerStack.getLayer('body')?.texture?.key).toBe('pxa:lyra:assets/body.png');
    expect(liveSprite.layerStack.getLayer('outfit')?.texture?.key).toBe(
      'pxa:lyra:assets/outfit.png'
    );
    expect(liveSprite.portrait?.key).toBe('pxa:lyra:assets/portrait.png');
    expect(loadedTextures).toHaveLength(3);
  });
});
