/**
 * Formalized Character Role, Playability, Customization & Player/Party/BYOC Model
 * Pure helpers shared by CharacterBuilderTool, CastRosterSidebar, CharacterRolePanel,
 * CharacterSchemaEditor, and unit tests.
 */

export const CHARACTER_ROLES = [
  {
    id: 'protagonist',
    label: 'Main Protagonist',
    shortLabel: 'Hero',
    group: 'playable',
    description: 'Primary playable lead character controlled by the player.',
    defaultPlayability: {
      canBeControlled: true,
      canJoinParty: true,
      startsAsNpc: false,
      avatarSlot: false,
    },
  },
  {
    id: 'party_member',
    label: 'Party Member',
    shortLabel: 'Party',
    group: 'playable',
    description: 'Ally who joins the active party, follows the leader, or swaps in as leader.',
    defaultPlayability: {
      canBeControlled: true,
      canJoinParty: true,
      startsAsNpc: false,
      avatarSlot: false,
    },
  },
  {
    id: 'playable',
    label: 'Playable / Switchable',
    shortLabel: 'Playable',
    group: 'playable',
    description: 'Can be an NPC for part of the story and become player-controlled after an event.',
    defaultPlayability: {
      canBeControlled: true,
      canJoinParty: true,
      startsAsNpc: true,
      avatarSlot: false,
    },
  },
  {
    id: 'avatar_template',
    label: 'Default Avatar Slot',
    shortLabel: 'Avatar',
    group: 'playable',
    description: 'Default fallback hero for custom character creation or BYOC (.pxa) visitors.',
    defaultPlayability: {
      canBeControlled: true,
      canJoinParty: true,
      startsAsNpc: false,
      avatarSlot: true,
    },
  },
  {
    id: 'npc',
    label: 'NPC',
    shortLabel: 'NPC',
    group: 'npc',
    description: 'Non-player townsperson, quest giver, merchant, or story cast member.',
    defaultPlayability: {
      canBeControlled: false,
      canJoinParty: false,
      startsAsNpc: true,
      avatarSlot: false,
    },
  },
  {
    id: 'enemy',
    label: 'Enemy',
    shortLabel: 'Enemy',
    group: 'enemy',
    description: 'Hostile combatant or encounter unit.',
    defaultPlayability: {
      canBeControlled: false,
      canJoinParty: false,
      startsAsNpc: true,
      avatarSlot: false,
    },
  },
  {
    id: 'boss',
    label: 'Boss',
    shortLabel: 'Boss',
    group: 'enemy',
    description: 'Major story or dungeon boss encounter.',
    defaultPlayability: {
      canBeControlled: false,
      canJoinParty: false,
      startsAsNpc: true,
      avatarSlot: false,
    },
  },
];

export const CUSTOMIZATION_MODES = [
  {
    id: 'fixed',
    label: 'Fixed Creator Art',
    description: 'Hand-crafted sprite or baked 3D model. No runtime paper-doll edits required.',
  },
  {
    id: 'outfits_only',
    label: 'Outfits & Gear Only',
    description: 'Fixed face/hair/body; equipped outfits, weapons, and armor update visually.',
  },
  {
    id: 'modular',
    label: 'Modular Appearance',
    description: 'Player can customize hair, eyes, tints, and outfits on compatible overlay slots.',
  },
  {
    id: 'custom_creator',
    label: 'Custom Character Creator',
    description: 'Full blank-slate player creation + portable .pxa avatar export.',
  },
];

export const PLAYER_PARTY_MODES = [
  {
    id: 'single',
    label: 'Single Protagonist',
    description: 'One defined player character throughout the game.',
  },
  {
    id: 'party',
    label: 'Party with Leader & Followers',
    description:
      'Multi-character party with an active leader, optional followers, and leader swap.',
  },
  {
    id: 'multi_protagonist',
    label: 'Multi-Character Switching',
    description:
      'Story switches between multiple playable characters (who may also appear as NPCs).',
  },
  {
    id: 'custom_avatar',
    label: 'Custom Avatar / BYOC Hero',
    description:
      'Player creates their own hero or brings a portable .pxa avatar (with default fallback).',
  },
];

export const BYOC_TARGET_MODES = [
  {
    id: 'default_avatar',
    label: 'Replace Default Avatar Slot',
    description: 'Incoming .pxa avatar occupies the game’s Default Avatar character slot.',
  },
  {
    id: 'active_leader',
    label: 'Replace Active Party Leader',
    description: 'Incoming .pxa avatar takes over the party leader slot while keeping companions.',
  },
  {
    id: 'custom_slot',
    label: 'Join as Extra Custom Member',
    description: 'Incoming .pxa avatar joins alongside the game’s cast.',
  },
  {
    id: 'disabled',
    label: 'Do Not Auto-Apply',
    description: 'Scripts explicitly call apply_byoc_avatar() when appropriate.',
  },
];

/**
 * Gets role meta.
 * @param {string} roleId - Role ID.
 * @returns {*}
 */
export function getRoleMeta(roleId) {
  return CHARACTER_ROLES.find(r => r.id === roleId) || CHARACTER_ROLES.find(r => r.id === 'npc');
}

/**
 * Normalizes `manifest.player` and `manifest.byoc` into a predictable editor/runtime structure.
 * @param {Record<string, any>} [manifest] - Manifest.
 * @param {Array} [rosterEntries] - Roster entries.
 * @returns {Record<string, any>}
 */
export function normalizePlayerConfig(manifest = null, rosterEntries = []) {
  const rawPlayer = manifest?.player || {};
  const rawByoc = manifest?.byoc || {};
  const startingParty = Array.isArray(rawPlayer.startingParty)
    ? rawPlayer.startingParty.filter(Boolean)
    : [];

  let defaultCharacterId = rawPlayer.defaultCharacterId || startingParty[0] || '';
  if (!defaultCharacterId && Array.isArray(rosterEntries) && rosterEntries.length > 0) {
    const taggedProtag = rosterEntries.find(
      r =>
        r.role === 'protagonist' ||
        r.role === 'avatar_template' ||
        (Array.isArray(r.tags) && r.tags.includes('protagonist'))
    );
    defaultCharacterId = taggedProtag?.id || rosterEntries[0]?.id || '';
  }

  const normalizedParty =
    startingParty.length > 0 ? startingParty : defaultCharacterId ? [defaultCharacterId] : [];

  return {
    mode: rawPlayer.mode || (normalizedParty.length > 1 ? 'party' : 'single'),
    defaultCharacterId,
    startingParty: normalizedParty,
    maxPartySize: Math.max(1, Math.min(12, Number(rawPlayer.maxPartySize) || 4)),
    allowLeaderSwap: rawPlayer.allowLeaderSwap !== false,
    showFollowersOnMap: Boolean(rawPlayer.showFollowersOnMap),
    byocEnabled: Boolean(rawByoc.enabled),
    byocPolicy: rawByoc.policy || 'base-only',
    byocTarget: rawPlayer.byocTarget || (rawByoc.enabled ? 'default_avatar' : 'disabled'),
  };
}

/**
 * Infers a character's effective role cleanly even for legacy `characters/*.json` files
 * that predate the explicit `role` field.
 */
/**
 * Executes infer character role.
 * @param {Object} [charData] - Char data.
 * @param {*} [playerConfig] - Player config.
 * @returns {string}
 */
export function inferCharacterRole(charData = {}, playerConfig = null) {
  if (charData?.role && CHARACTER_ROLES.some(r => r.id === charData.role)) {
    return charData.role;
  }
  const tags = Array.isArray(charData?.tags) ? charData.tags.map(t => String(t).toLowerCase()) : [];
  if (charData?.playability?.avatarSlot) return 'avatar_template';
  if (tags.includes('boss')) return 'boss';
  if (tags.includes('enemy') || tags.includes('monster')) return 'enemy';
  if (tags.includes('protagonist') || tags.includes('hero') || tags.includes('player')) {
    return 'protagonist';
  }
  if (playerConfig?.defaultCharacterId && charData?.id === playerConfig.defaultCharacterId) {
    return 'protagonist';
  }
  if (
    Array.isArray(playerConfig?.startingParty) &&
    playerConfig.startingParty.includes(charData?.id)
  ) {
    return 'party_member';
  }
  if (tags.includes('party') || tags.includes('companion') || tags.includes('ally')) {
    return 'party_member';
  }
  return 'npc';
}

/**
 * Groups roster entries into Playable & Party, NPCs & Cast, and Enemies & Bosses,
 * annotating each entry with live party/leader/BYOC badges.
 * @param {Array} [rosterEntries] - Roster entries.
 * @param {*} [playerConfig] - Player config.
 * @returns {{ playable: Array<any>, npc: Array<any>, enemy: Array<any> }}
 */
export function groupRosterByRole(rosterEntries = [], playerConfig = null) {
  const cfg = playerConfig || normalizePlayerConfig(null, rosterEntries);
  const groups = {
    playable: [],
    npc: [],
    enemy: [],
  };

  for (const entry of rosterEntries) {
    const role = inferCharacterRole(entry, cfg);
    const meta = getRoleMeta(role);
    const partyIdx = cfg.startingParty.indexOf(entry.id);
    const isDefaultAvatar = Boolean(cfg.defaultCharacterId && entry.id === cfg.defaultCharacterId);
    const isByocTarget =
      cfg.byocEnabled &&
      cfg.byocTarget !== 'disabled' &&
      ((cfg.byocTarget === 'default_avatar' && isDefaultAvatar) ||
        (cfg.byocTarget === 'active_leader' && partyIdx === 0) ||
        (cfg.byocTarget === 'default_avatar' && entry.playability?.avatarSlot));

    const enriched = {
      ...entry,
      effectiveRole: role,
      roleMeta: meta,
      isDefaultAvatar,
      partyIndex: partyIdx,
      isByocTarget,
      startsAsNpc: Boolean(entry.playability?.startsAsNpc),
    };

    if (meta.group === 'playable' || isDefaultAvatar || partyIdx >= 0) {
      groups.playable.push(enriched);
    } else if (meta.group === 'enemy') {
      groups.enemy.push(enriched);
    } else {
      groups.npc.push(enriched);
    }
  }

  // Sort playable group: default avatar / leader first, then party order, then name
  groups.playable.sort((a, b) => {
    if (a.isDefaultAvatar !== b.isDefaultAvatar) return a.isDefaultAvatar ? -1 : 1;
    if (a.partyIndex >= 0 && b.partyIndex >= 0) return a.partyIndex - b.partyIndex;
    if (a.partyIndex >= 0) return -1;
    if (b.partyIndex >= 0) return 1;
    return String(a.name || a.id).localeCompare(String(b.name || b.id));
  });

  return groups;
}

/**
 * Generates concise, accurate PixoScript examples for controlling or recruiting this character.
 * @param {Object} [charData] - Char data.
 * @param {*} [playerConfig] - Player config.
 * @returns {string}
 */
export function buildCharacterScriptSnippet(charData = {}, playerConfig = null) {
  const id = charData?.id || 'hero';
  const role = inferCharacterRole(charData, playerConfig);
  const lines = [`-- PixoScript bindings for "${charData?.name || id}" (${id})`];

  if (role === 'npc' || charData?.playability?.startsAsNpc) {
    lines.push(`-- Promote this character from NPC to active playable leader:`);
    lines.push(`set_player_character("${id}", { addToParty = true, makeLeader = true })`);
  } else {
    lines.push(`-- Switch player control to ${id}:`);
    lines.push(`set_player_character("${id}")`);
  }

  lines.push(`-- Party management:`);
  lines.push(`add_party_member("${id}")`);
  lines.push(`swap_party_leader("${id}")`);

  if (playerConfig?.byocEnabled) {
    lines.push(`-- BYOC (.pxa) is enabled (${playerConfig.byocPolicy}):`);
    lines.push(`if is_byoc_active() then apply_byoc_avatar() end`);
  }

  return lines.join('\n');
}
