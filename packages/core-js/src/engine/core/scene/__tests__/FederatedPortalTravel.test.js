import { describe, expect, it, vi } from 'vitest';
import PortalManager from '../PortalManager.js';
import AvatarManager from '../AvatarManager.js';

describe('Federated pxz:// portal travel', () => {
  it('resolves both canonical targetUri and legacy url alias with universe.json metadata', () => {
    const pm = new PortalManager({});
    pm.loadUniverse({
      id: 'pixospritz-festival',
      name: 'PixoSpritz Festival',
      worlds: {
        'verdant-sanctum': {
          packageUrl: '/demos/verdant-sanctum/verdant-sanctum.pxz',
          transfer: { inventory: true, stats: true, flags: false },
        },
      },
    });

    const canonical = pm.resolveDestination({
      id: 'arch-east',
      targetUri: 'pxz://pixospritz-festival/verdant-sanctum#sunlit_terrace',
    });
    expect(canonical).toMatchObject({
      federated: true,
      universeId: 'pixospritz-festival',
      worldId: 'verdant-sanctum',
      portalId: 'sunlit_terrace',
      packageUrl: '/demos/verdant-sanctum/verdant-sanctum.pxz',
      transferRules: expect.objectContaining({ inventory: true, stats: true }),
    });

    const alias = pm.resolveDestination({
      id: 'arch-legacy',
      url: 'pxz://crossroads/hub',
    });
    expect(alias).toMatchObject({
      federated: true,
      universeId: 'crossroads',
      worldId: 'hub',
    });

    pm.registerPortals('village', [
      { id: 'arch-east', targetUri: 'pxz://pixospritz-festival/verdant-sanctum#sunlit_terrace' },
      { id: 'arch-legacy', url: 'pxz://crossroads/hub' },
    ]);
    expect(pm.validate()).toEqual([]);
  });

  it('dispatches portal:federated with exported .pxa bytes instead of calling loadZone(null)', async () => {
    const emit = vi.fn();
    const loadZone = vi.fn();
    const fakeBytes = new Uint8Array([80, 75, 3, 4]);
    const world = {
      currentZoneId: 'emberfall_village',
      loadZone,
      getZone: () => null,
      getMap: () => null,
      engine: {
        _callbackManager: { emit },
        avatarBundleManager: {
          avatarDoc: { id: 'hero-1', name: 'Aelita' },
          exportToBytes: vi.fn().mockResolvedValue(fakeBytes),
        },
      },
    };
    world.portalManager = new PortalManager(world);
    world.portalManager.loadUniverse({
      id: 'pixospritz-festival',
      worlds: {
        'verdant-sanctum': { packageUrl: '/demos/verdant-sanctum/verdant-sanctum.pxz' },
      },
    });

    const avatarMgr = new AvatarManager(world);
    avatarMgr.createAvatar('characters/hero');
    avatarMgr.avatar.currentMap = 'emberfall_village';

    const payload = await avatarMgr.travelViaPortal({
      id: 'federated_arch',
      targetUri: 'pxz://pixospritz-festival/verdant-sanctum#sunlit_terrace',
    });

    expect(loadZone).not.toHaveBeenCalled();
    expect(payload).toMatchObject({
      federated: true,
      worldId: 'verdant-sanctum',
      portalId: 'sunlit_terrace',
      sourceMap: 'emberfall_village',
      sourcePortalId: 'federated_arch',
      avatarBytes: fakeBytes,
    });
    expect(emit).toHaveBeenCalledWith('portal:federated', payload);
  });

  it('loads demo universe.json schema (universeId + linkedWorlds + transferableKeys)', () => {
    const pm = new PortalManager({});
    pm.loadUniverse({
      universeId: 'pixospritz-festival',
      name: 'PixoSpritz Federated Realms',
      portals: {
        allowOutbound: true,
        allowInbound: true,
        transferableKeys: ['aether_shards', 'spire_rekindled'],
      },
      linkedWorlds: [
        {
          worldId: 'verdant-sanctum',
          uri: 'pxz://pixospritz-festival/verdant-sanctum#sunlit_terrace',
          packageUrl: '../demos/verdant-sanctum/verdant-sanctum.pxz',
        },
      ],
    });

    const dest = pm.resolveDestination({
      id: 'federated_verdant_sanctum',
      targetUri: 'pxz://pixospritz-festival/verdant-sanctum#sunlit_terrace',
    });

    expect(dest).toMatchObject({
      federated: true,
      universeId: 'pixospritz-festival',
      worldId: 'verdant-sanctum',
      portalId: 'sunlit_terrace',
      packageUrl: '../demos/verdant-sanctum/verdant-sanctum.pxz',
      transferRules: expect.objectContaining({
        flags: true,
        transferableKeys: ['aether_shards', 'spire_rekindled'],
      }),
    });
  });

  it('exposes pixos.travel_portal in PixoScriptLibrary for portal IDs and direct pxz:// URIs', async () => {
    const { default: PixoScriptLibrary } = await import('../../../scripting/PixoScriptLibrary.js');
    const emit = vi.fn();
    const world = {
      currentZoneId: 'obsidian_sanctum',
      engine: { _callbackManager: { emit } },
    };
    world.portalManager = new PortalManager(world);
    world.portalManager.loadUniverse({
      universeId: 'pixospritz-festival',
      linkedWorlds: [
        {
          worldId: 'verdant-sanctum',
          packageUrl: '../demos/verdant-sanctum/verdant-sanctum.pxz',
        },
      ],
    });
    world.portalManager.registerPortals('obsidian_sanctum', [
      {
        id: 'federated_verdant_sanctum',
        targetUri: 'pxz://pixospritz-festival/verdant-sanctum#sunlit_terrace',
      },
    ]);
    world.avatarManager = new AvatarManager(world);
    world.avatarManager.createAvatar('characters/soraia');
    world.avatarManager.avatar.currentMap = 'obsidian_sanctum';

    const fakePixoscript = {
      Table: class FakeTable {
        constructor(obj = {}) {
          Object.assign(this, obj);
        }
      },
      utils: { ensureArray: x => (Array.isArray(x) ? x : [x]) },
    };
    const lib = new PixoScriptLibrary(fakePixoscript).getLibrary(
      { world, spritz: { world }, _callbackManager: { emit } },
      {}
    );

    const byId = await lib.travel_portal('federated_verdant_sanctum');
    expect(byId).toMatchObject({
      federated: true,
      worldId: 'verdant-sanctum',
      portalId: 'sunlit_terrace',
      packageUrl: '../demos/verdant-sanctum/verdant-sanctum.pxz',
    });

    const byUri = await lib.travel_portal(
      'pxz://pixospritz-festival/emberfall-haven#obsidian_sanctum'
    );
    expect(byUri).toMatchObject({
      federated: true,
      worldId: 'emberfall-haven',
      portalId: 'obsidian_sanctum',
    });
    expect(emit).toHaveBeenCalledTimes(2);
  });

  it('loads canonical specs universe.json schema where worlds is an array of { id, packageUrl }', () => {
    const pm = new PortalManager({});
    pm.loadUniverse({
      id: 'aether-federation',
      name: 'Aether Federation',
      worlds: [
        {
          id: 'verdant-sanctum',
          packageUrl: '/demos/verdant-sanctum/verdant-sanctum.pxz',
          transfer: { inventory: true, stats: true, flags: true },
        },
        {
          id: 'emberfall-haven',
          packageUrl: '/demos/emberfall-haven/emberfall-haven.pxz',
        },
      ],
    });

    const dest = pm.resolveDestination({
      id: 'spire_gate',
      targetUri: 'pxz://aether-federation/verdant-sanctum#sunlit_terrace',
    });

    expect(dest).toMatchObject({
      federated: true,
      universeId: 'aether-federation',
      worldId: 'verdant-sanctum',
      portalId: 'sunlit_terrace',
      packageUrl: '/demos/verdant-sanctum/verdant-sanctum.pxz',
      transferRules: expect.objectContaining({ inventory: true, stats: true, flags: true }),
    });
  });
});
