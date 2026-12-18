/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2026 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

/**
 * AvatarManager: the player character & party leader as a persistent traveler.
 *
 * The avatar slot is NOT hardcoded to a single character or map sprite:
 * - Can bind to any CharacterSheet (fixed protagonist, custom avatar, or an NPC promoted at runtime)
 * - Supports party rosters (`party[0]` = active leader, `party.slice(1)` = followers) with leader swap
 * - Supports BYOC `.pxa` Universal Avatar overrides while preserving `defaultCharacterId` as fallback
 * - Persists position, facing, active character, party, inventory, stats, and flags across maps
 */

import { debug } from '@Engine/utils/debugLogger.js';

export default class AvatarManager {
  /**
   * Creates a new AvatarManager instance.
   * @param {World} world - World.
   */
  constructor(world) {
    this.world = world;
    this.avatar = null;
    this.playerConfig = {
      mode: 'single',
      defaultCharacterId: null,
      startingParty: [],
      maxPartySize: 4,
      allowLeaderSwap: true,
      showFollowersOnMap: false,
      byocTarget: 'default_avatar',
    };
    this.defaultCharacterId = null;
    this.activeCharacterId = null;
    /** @type {string[]} */
    this.party = [];
    this.byocApplied = false;
    this.byocAvatarId = null;
    this._preByocCharacterId = null;
    this.state = {
      // Persistent state that survives map changes
      inventory: [],
      stats: {},
      flags: {},
    };
  }

  /**
   * Initializes player, party, and default avatar rules from `manifest.player` & `manifest.byoc`.
   * @param {object} manifest
   * @returns {*}
   */
  configureFromManifest(manifest = {}) {
    const p = manifest?.player || {};
    const startingParty = Array.isArray(p.startingParty)
      ? p.startingParty.filter(Boolean)
      : p.defaultCharacterId
        ? [p.defaultCharacterId]
        : [];
    const defaultCharacterId = p.defaultCharacterId || startingParty[0] || null;
    this.playerConfig = {
      mode: p.mode || (startingParty.length > 1 ? 'party' : 'single'),
      defaultCharacterId,
      startingParty,
      maxPartySize: Math.max(1, Number(p.maxPartySize) || 4),
      allowLeaderSwap: p.allowLeaderSwap !== false,
      showFollowersOnMap: Boolean(p.showFollowersOnMap),
      byocTarget: p.byocTarget || (manifest?.byoc?.enabled ? 'default_avatar' : 'disabled'),
    };
    this.defaultCharacterId = defaultCharacterId;
    if (!this.party.length && startingParty.length > 0) {
      this.party = [...startingParty].slice(0, this.playerConfig.maxPartySize);
    }
    if (!this.activeCharacterId && defaultCharacterId) {
      this.activeCharacterId = defaultCharacterId;
    }
    return this.playerConfig;
  }

  /**
   * Create the avatar (once per game session).
   * @param {string} [spriteType] - Sprite type.
   * @returns {Avatar}
   */
  createAvatar(spriteType = 'characters/male') {
    if (this.avatar) return this.avatar;

    this.avatar = {
      id: 'avatar',
      type: spriteType,
      characterId: this.activeCharacterId || this.defaultCharacterId || null,
      pos: [0, 0, 0],
      facing: 'Down',
      isAvatar: true,
      get inventory() {
        return this._manager.state.inventory;
      },
      get stats() {
        return this._manager.state.stats;
      },
      _manager: this,
    };
    return this.avatar;
  }

  /**
   * Binds the active player-controlled avatar to any CharacterSheet ID
   * (supports single hero, multi-protagonist switching, or promoting an NPC to playable).
   * @param {string} charId
   * @param {{ addToParty?: boolean, makeLeader?: boolean }} [opts]
   * @returns {Promise<boolean>}
   */
  async setActiveCharacter(charId, opts = {}) {
    if (!charId) return false;
    this.activeCharacterId = charId;

    const sheet = this.world?.characters?.getCharacter?.(charId) || null;
    if (this.avatar) {
      this.avatar.characterId = charId;
      if (sheet?.sprite) {
        this.avatar.type = sheet.sprite;
      }
      if (sheet && typeof this.world?.characters?.bindSprite === 'function') {
        await this.world.characters.bindSprite(charId, this.avatar);
      }
    }

    if (opts.addToParty) {
      this.addPartyMember(charId);
    }
    if (opts.makeLeader && this.party.includes(charId)) {
      this.party = [charId, ...this.party.filter(id => id !== charId)];
    }

    this.world?.engine?._callbackManager?.emit?.('avatar:character-changed', {
      characterId: charId,
      party: [...this.party],
      byocApplied: this.byocApplied,
    });
    return true;
  }

  /**
   * Gets active character ID.
   * @returns {*|null}
   */
  getActiveCharacterId() {
    return this.activeCharacterId || this.party[0] || this.defaultCharacterId || null;
  }

  /**
   * Gets leader ID.
   * @returns {*|null}
   */
  getLeaderId() {
    return this.party[0] || this.activeCharacterId || this.defaultCharacterId || null;
  }

  /**
   * Gets followers.
   * @returns {Array<any>}
   */
  getFollowers() {
    return this.party.length > 1 ? this.party.slice(1) : [];
  }

  /**
   * Replaces the active party roster (`party[0]` becomes the leader).
   * @param {string[]} charIds
   * @returns {Array<any>}
   */
  setParty(charIds = []) {
    const unique = Array.from(new Set((Array.isArray(charIds) ? charIds : []).filter(Boolean)));
    const max = Math.max(1, Number(this.playerConfig?.maxPartySize) || 4);
    this.party = unique.slice(0, max);
    if (this.party.length > 0) {
      this.setActiveCharacter(this.party[0]);
    }
    return [...this.party];
  }

  /**
   * Recruits a character into the party (if not already present and under `maxPartySize`).
   * @param {string} charId
   * @returns {boolean}
   */
  addPartyMember(charId) {
    if (!charId) return false;
    if (this.party.includes(charId)) return true;
    const max = Math.max(1, Number(this.playerConfig?.maxPartySize) || 4);
    if (this.party.length >= max) return false;
    this.party.push(charId);
    if (this.party.length === 1 && !this.activeCharacterId) {
      this.setActiveCharacter(charId);
    }
    return true;
  }

  /**
   * Removes a character from the party. If the leader was removed, promotes the next member.
   * @param {string} charId
   * @returns {boolean}
   */
  removePartyMember(charId) {
    const idx = this.party.indexOf(charId);
    if (idx < 0) return false;
    this.party.splice(idx, 1);
    if (idx === 0 && this.party.length > 0) {
      this.setActiveCharacter(this.party[0]);
    }
    return true;
  }

  /**
   * Swaps the party leader by character ID or 0-based party index.
   * @param {string|number} charIdOrIndex
   * @returns {boolean}
   */
  swapLeader(charIdOrIndex) {
    if (this.playerConfig?.allowLeaderSwap === false) return false;
    if (this.party.length < 2) return false;
    let targetIdx = -1;
    if (typeof charIdOrIndex === 'number') {
      targetIdx = charIdOrIndex;
    } else if (typeof charIdOrIndex === 'string') {
      targetIdx = this.party.indexOf(charIdOrIndex);
    }
    if (targetIdx < 0 || targetIdx >= this.party.length) return false;
    if (targetIdx === 0) return true;
    const [nextLeader] = this.party.splice(targetIdx, 1);
    this.party.unshift(nextLeader);
    this.setActiveCharacter(nextLeader);
    return true;
  }

  /**
   * Applies a projected `.pxa` BYOC character onto the active avatar slot while
   * remembering the fallback character ID so the game can revert cleanly.
   * @param {object} projectedCharSpec
   * @returns {Promise<boolean>}
   */
  async applyByocAvatar(projectedCharSpec) {
    if (!projectedCharSpec || typeof projectedCharSpec !== 'object') return false;
    const charMgr = this.world?.characters;
    const byocId = projectedCharSpec.id || 'byoc_avatar';
    if (!this.byocApplied) {
      this._preByocCharacterId = this.getActiveCharacterId() || this.defaultCharacterId;
    }
    if (charMgr && typeof charMgr.createCharacter === 'function') {
      charMgr.createCharacter({
        ...projectedCharSpec,
        id: byocId,
        role: projectedCharSpec.role || 'protagonist',
      });
    }
    this.byocApplied = true;
    this.byocAvatarId = byocId;
    if (this.party.length > 0) {
      const replaceIdx = this.party.indexOf(this._preByocCharacterId);
      if (replaceIdx >= 0) this.party[replaceIdx] = byocId;
      else this.party[0] = byocId;
    } else {
      this.party = [byocId];
    }
    await this.setActiveCharacter(byocId);
    return true;
  }

  /**
   * Clears an active `.pxa` BYOC override and restores the game's default/previous character.
   * @returns {Promise<boolean>}
   */
  async clearByocAvatar() {
    if (!this.byocApplied) return false;
    const fallbackId = this._preByocCharacterId || this.defaultCharacterId;
    const prevByocId = this.byocAvatarId;
    this.byocApplied = false;
    this.byocAvatarId = null;
    this._preByocCharacterId = null;
    if (prevByocId && fallbackId) {
      const idx = this.party.indexOf(prevByocId);
      if (idx >= 0) this.party[idx] = fallbackId;
    }
    if (fallbackId) {
      await this.setActiveCharacter(fallbackId);
    }
    return true;
  }

  /**
   * Place avatar in a map.
   * @param {string} mapId - Target map
   * @param {object} options - {x, y, facing} or {viaPortal}
   * @returns {Avatar}
   */
  placeInMap(mapId, options = {}) {
    const avatar = this.avatar;
    if (!avatar) {
      console.warn('AvatarManager: no avatar created yet');
      return;
    }

    let x, y, facing;

    if (options.viaPortal && options.portal) {
      // Arriving through a portal — use linked destination
      const dest = this.world.portalManager.resolveDestination(options.portal);
      if (dest) {
        x = dest.x;
        y = dest.y;
        facing = dest.facing;
      }
    }

    // Fall back to explicit coords or map default
    if (x === undefined) {
      x = options.x;
      y = options.y;
      facing = options.facing || 'Down';
    }

    if (x === undefined) {
      // Check for an explicit player_avatar spawn sprite in the map before falling back
      const map = this.world?.getMap?.(mapId) || this._resolveZone(mapId);
      const avatarSpawn = Array.isArray(map?.sprites)
        ? map.sprites.find(
            s => s?.actorBinding === 'player_avatar' || s?.isAvatarSpawn || s?.id === 'avatar'
          )
        : null;
      if (avatarSpawn && Array.isArray(avatarSpawn.pos)) {
        x = avatarSpawn.pos[0] ?? 0;
        y = avatarSpawn.pos[1] ?? 0;
        facing = avatarSpawn.facing || 'Down';
      } else {
        const spawn = map?.defaultSpawn || map?.spawn || { x: 0, y: 0 };
        x = spawn.x;
        y = spawn.y;
        facing = spawn.facing || 'Down';
      }
      debug('AvatarManager', `using default spawn for ${mapId}`);
    }

    avatar.pos = [x, y, 0];
    avatar.facing = facing;
    avatar.currentMap = mapId;
    avatar.characterId = this.getActiveCharacterId();

    // Inject into the zone's sprite list
    const zone = this._resolveZone(mapId);
    if (zone && !zone.spriteList.find(s => s.id === 'avatar')) {
      zone.spriteList.push(avatar);
      zone.spriteDict['avatar'] = avatar;
    }

    return avatar;
  }

  /**
   * Resolves a zone by ID against canonical `World.getZoneById` (with fallback for legacy mocks).
   * @param {string} mapId - Zone or map ID.
   * @returns {object|null}
   */
  _resolveZone(mapId) {
    return (
      this.world?.getZoneById?.(mapId) ||
      this.world?.getZone?.(mapId) ||
      this.world?.zoneDict?.[mapId] ||
      null
    );
  }

  /**
   * Remove avatar from current map (before loading new one).
   * @param {string} mapId - Map ID.
   */
  removeFromMap(mapId) {
    const zone = this._resolveZone(mapId);
    if (zone) {
      zone.spriteList = zone.spriteList.filter(s => s.id !== 'avatar');
      delete zone.spriteDict['avatar'];
    }
  }

  /**
   * Travel through a portal to another map or across a federated `pxz://` world boundary.
   * @param {*} portal - Portal.
   * @returns {Promise<null>}
   */
  async travelViaPortal(portal) {
    const dest = this.world?.portalManager?.resolveDestination?.(portal) || null;

    if (dest?.federated) {
      let avatarBytes = null;
      const avatarMgr = this.world?.engine?.avatarBundleManager;
      if (avatarMgr?.avatarDoc && typeof avatarMgr.exportToBytes === 'function') {
        try {
          avatarBytes = await avatarMgr.exportToBytes();
        } catch (err) {
          debug('AvatarManager', 'Failed to export .pxa avatar for federated jump:', err?.message);
        }
      }
      const payload = {
        ...dest,
        sourceMap: this.avatar?.currentMap || this.world?.currentZoneId || null,
        sourcePortalId: portal?.id || null,
        avatarState: this.serialize(),
        avatarBytes,
      };
      this.world?.engine?._callbackManager?.emit?.('portal:federated', payload);
      if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
        window.dispatchEvent(new CustomEvent('pixos:federated-portal', { detail: payload }));
      }
      return payload;
    }

    const targetMap = dest?.targetMap || portal?.targetMap || portal?.zones?.[0] || null;
    if (!targetMap) return null;

    const currentMap = this.avatar?.currentMap;
    if (currentMap) {
      this.removeFromMap(currentMap);
    }

    // Load the target map (prefer zip archive loader when running from a .pxz bundle)
    const zip = this.world?.spritz?.zip;
    if (zip && typeof zip.file === 'function' && typeof this.world.loadZoneFromZip === 'function') {
      await this.world.loadZoneFromZip(targetMap, zip, false, dest?.transition);
    } else {
      await this.world.loadZone(targetMap);
    }

    // Place avatar at destination
    this.placeInMap(targetMap, { viaPortal: true, portal });
    return dest;
  }

  /**
   * Save persistent state (for save games).
   * @returns {Record<string, any>}
   */
  serialize() {
    return {
      ...this.state,
      avatarPos: this.avatar?.pos,
      avatarFacing: this.avatar?.facing,
      currentMap: this.avatar?.currentMap,
      spriteType: this.avatar?.type,
      activeCharacterId: this.activeCharacterId,
      defaultCharacterId: this.defaultCharacterId,
      party: [...this.party],
      byocApplied: this.byocApplied,
      byocAvatarId: this.byocAvatarId,
    };
  }

  /**
   * Restore persistent state (from save game).
   * @param {{ inventory?: Inventory, stats?: any, flags?: any, defaultCharacterId?: string, [key: string]: any }} [data] - Data.
   */
  deserialize(data = {}) {
    this.state.inventory = data.inventory || [];
    this.state.stats = data.stats || {};
    this.state.flags = data.flags || {};
    if (data.defaultCharacterId !== undefined) {
      this.defaultCharacterId = data.defaultCharacterId;
    }
    if (Array.isArray(data.party)) {
      this.party = [...data.party];
    }
    if (data.activeCharacterId !== undefined) {
      this.activeCharacterId = data.activeCharacterId;
    }
    this.byocApplied = Boolean(data.byocApplied);
    this.byocAvatarId = data.byocAvatarId || null;
    if (data.spriteType) {
      this.createAvatar(data.spriteType);
    }
    if (this.avatar) {
      this.avatar.pos = data.avatarPos || [0, 0, 0];
      this.avatar.facing = data.avatarFacing || 'Down';
      this.avatar.currentMap = data.currentMap;
      this.avatar.characterId = this.getActiveCharacterId();
    }
  }
}
