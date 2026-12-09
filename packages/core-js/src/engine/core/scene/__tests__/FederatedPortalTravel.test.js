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
});
