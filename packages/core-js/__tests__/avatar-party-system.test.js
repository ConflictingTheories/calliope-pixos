import { describe, expect, it } from 'vitest';
import CharacterSheet from '../src/engine/core/character/CharacterSheet.js';
import CharacterManager from '../src/engine/core/character/CharacterManager.js';
import AvatarManager from '../src/engine/core/scene/AvatarManager.js';

describe('CharacterSheet role, playability & customization + AvatarManager party/BYOC', () => {
  it('preserves role, playability, and customization across CharacterSheet serialize/deserialize', () => {
    const sheet = new CharacterSheet({
      id: 'kael',
      name: 'Kael',
      role: 'playable',
      playability: {
        canBeControlled: true,
        canJoinParty: true,
        startsAsNpc: true,
        avatarSlot: false,
      },
      customization: {
        mode: 'outfits_only',
        allowNameChange: false,
      },
    });

    const serialized = sheet.serialize();
    expect(serialized.role).toBe('playable');
    expect(serialized.playability.startsAsNpc).toBe(true);
    expect(serialized.customization.mode).toBe('outfits_only');

    const restored = CharacterSheet.deserialize(serialized);
    expect(restored.role).toBe('playable');
    expect(restored.playability.canBeControlled).toBe(true);
    expect(restored.customization.mode).toBe('outfits_only');
  });

  it('supports manifest player/party setup, leader swap, and NPC-to-playable promotion', async () => {
    const characters = new CharacterManager();
    characters.createCharacter({
      id: 'soraia',
      name: 'Soraia',
      sprite: 'sprites/soraia.json',
      role: 'protagonist',
    });
    characters.createCharacter({
      id: 'orin',
      name: 'Orin',
      sprite: 'sprites/orin.json',
      role: 'party_member',
    });
    characters.createCharacter({
      id: 'vespera',
      name: 'Vespera',
      sprite: 'sprites/vespera.json',
      role: 'npc',
    });

    const mockWorld = {
      characters,
      getMap: () => ({
        sprites: [
          { id: 'player_spawn', actorBinding: 'player_avatar', pos: [5, 7, 0], facing: 'N' },
        ],
      }),
      getZone: () => ({ spriteList: [], spriteDict: {} }),
    };

    const avatarMgr = new AvatarManager(mockWorld);
    avatarMgr.configureFromManifest({
      player: {
        mode: 'party',
        defaultCharacterId: 'soraia',
        startingParty: ['soraia', 'orin'],
        maxPartySize: 4,
        allowLeaderSwap: true,
      },
    });
    avatarMgr.createAvatar('sprites/soraia.json');

    expect(avatarMgr.getLeaderId()).toBe('soraia');
    expect(avatarMgr.getFollowers()).toEqual(['orin']);

    // Swap leader to Orin
    expect(avatarMgr.swapLeader('orin')).toBe(true);
    expect(avatarMgr.getLeaderId()).toBe('orin');
    expect(avatarMgr.getFollowers()).toEqual(['soraia']);
    expect(avatarMgr.avatar.type).toBe('sprites/orin.json');

    // Promote former NPC Vespera to playable leader
    await avatarMgr.setActiveCharacter('vespera', { addToParty: true, makeLeader: true });
    expect(avatarMgr.getLeaderId()).toBe('vespera');
    expect(avatarMgr.party).toEqual(['vespera', 'orin', 'soraia']);

    // Uses actorBinding: 'player_avatar' spawn automatically
    avatarMgr.placeInMap('haven');
    expect(avatarMgr.avatar.pos).toEqual([5, 7, 0]);
    expect(avatarMgr.avatar.facing).toBe('N');
  });

  it('applies BYOC .pxa avatar override and cleanly reverts to fallback character', async () => {
    const characters = new CharacterManager();
    characters.createCharacter({ id: 'soraia', name: 'Soraia', sprite: 'sprites/soraia.json' });
    const mockWorld = { characters };

    const avatarMgr = new AvatarManager(mockWorld);
    avatarMgr.configureFromManifest({
      player: { defaultCharacterId: 'soraia', startingParty: ['soraia'] },
      byoc: { enabled: true, policy: 'universe' },
    });
    avatarMgr.createAvatar('sprites/soraia.json');

    await avatarMgr.applyByocAvatar({
      id: 'traveler_nova',
      name: 'Nova',
      sprite: 'sprites/nova.json',
    });
    expect(avatarMgr.byocApplied).toBe(true);
    expect(avatarMgr.getActiveCharacterId()).toBe('traveler_nova');
    expect(avatarMgr.party[0]).toBe('traveler_nova');

    const saved = avatarMgr.serialize();
    expect(saved.byocApplied).toBe(true);
    expect(saved.activeCharacterId).toBe('traveler_nova');

    await avatarMgr.clearByocAvatar();
    expect(avatarMgr.byocApplied).toBe(false);
    expect(avatarMgr.getActiveCharacterId()).toBe('soraia');
    expect(avatarMgr.party[0]).toBe('soraia');
  });

  it('places and removes the avatar using canonical World.getZoneById', () => {
    const zone = {
      spriteList: [],
      spriteDict: {},
      sprites: [{ id: 'player_spawn', actorBinding: 'player_avatar', pos: [2, 3, 0], facing: 'E' }],
    };
    const world = {
      getZoneById: id => (id === 'start_map' ? zone : null),
    };
    const avatarMgr = new AvatarManager(world);
    const avatar = avatarMgr.createAvatar('sprites/soraia.json');

    expect(avatarMgr.placeInMap('start_map')).toBe(avatar);
    expect(zone.spriteList).toEqual([avatar]);
    expect(zone.spriteDict.avatar).toBe(avatar);
    expect(avatar.pos).toEqual([2, 3, 0]);
    expect(avatar.facing).toBe('E');

    avatarMgr.removeFromMap('start_map');
    expect(zone.spriteList).toEqual([]);
    expect(zone.spriteDict.avatar).toBeUndefined();
  });
});
