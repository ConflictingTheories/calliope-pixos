/**
 * Universal Avatar & Bring Your Own Character (BYOC) Contract (`packages/specs`)
 *
 * Formalizes portable `.pxa` (PixoSpritz Avatar) local character files — the
 * PixoSpritz analogue of a persistent D&D character sheet + wardrobe + arsenal
 * + spellbook + per-world save log — and enforces each spritz's `manifest.byoc`
 * policy (`base-only`, `universe`, `unrestricted`, or `custom`).
 */

import { LAYER_SLOT_BY_ID, RIG_PROFILES } from './overlay-rig.js';

const SAFE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

export const BYOC_POLICIES = Object.freeze({
  BASE_ONLY: 'base-only',
  UNIVERSE: 'universe',
  UNRESTRICTED: 'unrestricted',
  CUSTOM: 'custom',
});

/**
 * Resolves a game manifest's `byoc` policy preset + explicit overrides into
 * concrete boolean/numeric rules.
 * @param {object} gameManifest
 * @returns {Record<string, any>}
 */
export function resolveByocPolicy(gameManifest) {
  const raw = gameManifest?.byoc || {};
  const preset = raw.policy || (raw.allowCrossWorldStats ? 'unrestricted' : 'base-only');

  const defaultsByPreset = {
    'base-only': {
      allowCrossWorldWardrobe: true,
      allowCrossWorldItems: false,
      allowCrossWorldSkills: false,
      allowCrossWorldStats: false,
      resetToLevel1: true,
    },
    universe: {
      allowCrossWorldWardrobe: true,
      allowCrossWorldItems: true,
      allowCrossWorldSkills: true,
      allowCrossWorldStats: true,
      resetToLevel1: false,
    },
    unrestricted: {
      allowCrossWorldWardrobe: true,
      allowCrossWorldItems: true,
      allowCrossWorldSkills: true,
      allowCrossWorldStats: true,
      resetToLevel1: false,
    },
    custom: {
      allowCrossWorldWardrobe: true,
      allowCrossWorldItems: false,
      allowCrossWorldSkills: false,
      allowCrossWorldStats: false,
      resetToLevel1: false,
    },
  };

  const base = defaultsByPreset[preset] || defaultsByPreset['base-only'];
  return {
    enabled: Boolean(raw.enabled),
    policy: preset,
    allowedRigProfiles: Array.isArray(raw.allowedRigProfiles) ? raw.allowedRigProfiles : [],
    allowedUniverses: Array.isArray(raw.allowedUniverses) ? raw.allowedUniverses : [],
    allowCrossWorldWardrobe:
      raw.allowCrossWorldWardrobe !== undefined
        ? Boolean(raw.allowCrossWorldWardrobe)
        : base.allowCrossWorldWardrobe,
    allowCrossWorldItems:
      raw.allowCrossWorldItems !== undefined
        ? Boolean(raw.allowCrossWorldItems)
        : base.allowCrossWorldItems,
    allowCrossWorldSkills:
      raw.allowCrossWorldSkills !== undefined
        ? Boolean(raw.allowCrossWorldSkills)
        : base.allowCrossWorldSkills,
    allowCrossWorldStats:
      raw.allowCrossWorldStats !== undefined
        ? Boolean(raw.allowCrossWorldStats)
        : base.allowCrossWorldStats,
    resetToLevel1:
      raw.resetToLevel1 !== undefined ? Boolean(raw.resetToLevel1) : base.resetToLevel1,
    levelCap: typeof raw.levelCap === 'number' ? raw.levelCap : null,
    defaultStats: raw.defaultStats || {},
    statCaps: raw.statCaps || {},
    allowedTags: Array.isArray(raw.allowedTags) ? raw.allowedTags : [],
    blockedTags: Array.isArray(raw.blockedTags) ? raw.blockedTags : [],
  };
}

/**
 * Validates that an asset path inside a `.pxa` archive is relative, normalized,
 * and free of directory traversal (`..`) or URI schemes.
 * @param {string} rawPath
 * @returns {boolean}
 */
export function isSafeAvatarAssetPath(rawPath) {
  if (typeof rawPath !== 'string' || !rawPath.trim()) return false;
  const p = rawPath.trim().replace(/\\/g, '/');
  if (p.startsWith('/') || /^[a-z][a-z\d+.-]*:/i.test(p)) return false;
  const segments = p.split('/');
  return !segments.some(seg => seg === '..' || seg === '.');
}

/**
 * Validates a `.pxa` avatar.json document and optional archive file manifest.
 * @param {object} avatarDoc
 * @param {{ archiveFiles?: string[] }} [options]
 * @returns {{ valid: boolean, issues: Array<{ code: string, path: string, severity: 'error'|'warning', message: string }> }}
 */
export function validateAvatarBundle(avatarDoc, { archiveFiles = null } = {}) {
  const issues = [];
  if (!avatarDoc || typeof avatarDoc !== 'object') {
    return {
      valid: false,
      issues: [
        {
          code: 'invalid-avatar',
          path: '',
          severity: 'error',
          message: 'Avatar document must be an object',
        },
      ],
    };
  }

  if (avatarDoc.specVersion !== '1.0.0') {
    issues.push({
      code: 'unsupported-spec-version',
      path: 'specVersion',
      severity: 'error',
      message: `Expected specVersion "1.0.0", got "${avatarDoc.specVersion}"`,
    });
  }
  if (!avatarDoc.id || !SAFE_ID_RE.test(String(avatarDoc.id))) {
    issues.push({
      code: 'invalid-avatar-id',
      path: 'id',
      severity: 'error',
      message: 'Avatar id must match [a-zA-Z0-9._-] (1-64 chars)',
    });
  }
  if (!avatarDoc.name || typeof avatarDoc.name !== 'string') {
    issues.push({
      code: 'missing-avatar-name',
      path: 'name',
      severity: 'error',
      message: 'Avatar name is required',
    });
  }

  const rigId = avatarDoc.rigProfile?.id;
  if (!rigId || !Array.isArray(avatarDoc.rigProfile?.cellSize)) {
    issues.push({
      code: 'missing-rig-profile',
      path: 'rigProfile',
      severity: 'error',
      message: 'Avatar rigProfile with id and cellSize [w, h] is required',
    });
  } else if (!RIG_PROFILES[rigId]) {
    issues.push({
      code: 'custom-rig-profile',
      path: 'rigProfile.id',
      severity: 'warning',
      message: `Rig profile "${rigId}" is non-standard; BYOC games may fall back to default sprite`,
    });
  }

  const fileSet = Array.isArray(archiveFiles) ? new Set(archiveFiles) : null;

  const checkAsset = (assetPath, fieldPath) => {
    if (!isSafeAvatarAssetPath(assetPath)) {
      issues.push({
        code: 'unsafe-asset-path',
        path: fieldPath,
        severity: 'error',
        message: `Unsafe asset path "${assetPath}"`,
      });
    } else if (fileSet && !fileSet.has(assetPath)) {
      issues.push({
        code: 'missing-asset',
        path: fieldPath,
        severity: 'error',
        message: `Asset "${assetPath}" not found in archive`,
      });
    }
  };

  if (avatarDoc.portrait) {
    checkAsset(avatarDoc.portrait, 'portrait');
  }

  const layers = avatarDoc.appearance?.layers;
  if (!Array.isArray(layers) || layers.length === 0) {
    issues.push({
      code: 'missing-layers',
      path: 'appearance.layers',
      severity: 'error',
      message: 'At least one visual appearance layer (e.g. body) is required',
    });
  } else {
    layers.forEach((layer, idx) => {
      if (!layer?.slot || !LAYER_SLOT_BY_ID[layer.slot]) {
        issues.push({
          code: 'unknown-layer-slot',
          path: `appearance.layers[${idx}].slot`,
          severity: 'warning',
          message: `Layer slot "${layer?.slot}" is not a canonical overlay slot`,
        });
      }
      checkAsset(layer?.src, `appearance.layers[${idx}].src`);
    });
  }

  if (Array.isArray(avatarDoc.wardrobe)) {
    avatarDoc.wardrobe.forEach((entry, idx) => {
      if (entry?.src) checkAsset(entry.src, `wardrobe[${idx}].src`);
    });
  }

  if (Array.isArray(avatarDoc.items)) {
    avatarDoc.items.forEach((item, idx) => {
      if (item?.visualLayer?.src) {
        checkAsset(item.visualLayer.src, `items[${idx}].visualLayer.src`);
      }
    });
  }

  return {
    valid: !issues.some(i => i.severity === 'error'),
    issues,
  };
}

/**
 * Checks if a player's `.pxa` Universal Avatar is compatible with a game's `manifest.byoc` policy.
 * @param {object} avatarDoc
 * @param {object} gameManifest
 * @returns {{ compatible: boolean, mode: 'full'|'visual-only'|'rejected', policy: string, reasons: string[] }}
 */
export function checkByocCompatibility(avatarDoc, gameManifest) {
  const resolved = resolveByocPolicy(gameManifest);
  if (!resolved.enabled) {
    return {
      compatible: false,
      mode: 'rejected',
      policy: resolved.policy,
      reasons: ['Target game does not opt in to Bring Your Own Character (manifest.byoc.enabled)'],
    };
  }

  const reasons = [];
  const rigId = avatarDoc?.rigProfile?.id;
  if (
    resolved.allowedRigProfiles.length > 0 &&
    rigId &&
    !resolved.allowedRigProfiles.includes(rigId)
  ) {
    reasons.push(
      `Rig profile "${rigId}" is not in game's allowedRigProfiles (${resolved.allowedRigProfiles.join(', ')})`
    );
    return { compatible: false, mode: 'rejected', policy: resolved.policy, reasons };
  }

  const mode =
    resolved.allowCrossWorldStats || resolved.allowCrossWorldItems || resolved.allowCrossWorldSkills
      ? 'full'
      : 'visual-only';
  return { compatible: true, mode, policy: resolved.policy, reasons };
}

/**
 * Checks whether origin allowed.
 * @param {{ tags?: any, originWorld?: any, originUniverse?: any, shareable?: any }} entry - Entry.
 * @param {{ policy: any, universeId: string, worldId: string, allowedUniverses: any, [key: string]: any }} options - Options object.
 * @returns {boolean}
 */
function isOriginAllowed(
  entry,
  { policy, universeId, worldId, allowedUniverses, allowedTags, blockedTags }
) {
  if (!entry) return false;
  const tags = Array.isArray(entry.tags) ? entry.tags : [];
  if (blockedTags.length > 0 && tags.some(t => blockedTags.includes(t))) return false;
  if (allowedTags.length > 0 && !tags.some(t => allowedTags.includes(t))) return false;

  const sameWorld = entry.originWorld === worldId && entry.originUniverse === universeId;
  if (sameWorld) return true;
  if (entry.shareable === false) return false;

  if (policy === 'unrestricted') return true;
  if (policy === 'universe') {
    if (entry.originUniverse === universeId) return true;
    return allowedUniverses.includes(entry.originUniverse);
  }
  return false;
}

/**
 * Projects a Universal Avatar (`.pxa`) into a game-safe CharacterSheet payload for a specific
 * `universeId/worldId`, enforcing `base-only`, `universe`, `unrestricted`, or `custom` BYOC rules,
 * level/stat caps, and per-world save isolation.
 * @param {object} avatarDoc
 * @param {object} gameManifest
 * @param {{ universeId?: string, worldId?: string }} [context]
 * @returns {Record<string, any>}
 */
export function projectAvatarForWorld(avatarDoc, gameManifest, context = {}) {
  const policyCfg = resolveByocPolicy(gameManifest);
  const universeId = context.universeId || gameManifest?.universe?.id || 'standalone';
  const worldId = context.worldId || gameManifest?.id || gameManifest?.title || 'default';
  const saveKey = `${universeId}/${worldId}`;
  const worldSave = avatarDoc?.saves?.[saveKey] || {};

  const filterCtx = {
    policy: policyCfg.policy,
    universeId,
    worldId,
    allowedUniverses: policyCfg.allowedUniverses,
    allowedTags: policyCfg.allowedTags,
    blockedTags: policyCfg.blockedTags,
  };

  // Level & progression
  let level = 1;
  if (!policyCfg.resetToLevel1) {
    const worldLevel = Number(worldSave.level) || 0;
    const globalLevel = policyCfg.allowCrossWorldStats
      ? Number(avatarDoc?.progression?.level) || 1
      : 1;
    level = Math.max(1, worldLevel || globalLevel);
  } else if (Number(worldSave.level) > 0) {
    level = Number(worldSave.level);
  }
  if (typeof policyCfg.levelCap === 'number') {
    level = Math.min(level, policyCfg.levelCap);
  }

  // Stats with caps
  const projectedStats = { ...policyCfg.defaultStats };
  for (const [stat, val] of Object.entries(worldSave.stats || {})) {
    const num = Number(val);
    if (!Number.isFinite(num)) continue;
    const cap = policyCfg.statCaps[stat];
    projectedStats[stat] = typeof cap === 'number' ? Math.min(num, cap) : num;
  }

  // Filter accumulated wardrobe, items, and skills
  const allowedWardrobe = [];
  const deniedWardrobe = [];
  for (const w of avatarDoc?.wardrobe || []) {
    const ok = policyCfg.allowCrossWorldWardrobe
      ? w.shareable !== false &&
        (policyCfg.policy !== 'universe' && policyCfg.policy !== 'custom'
          ? true
          : isOriginAllowed(w, filterCtx))
      : w.originWorld === worldId && w.originUniverse === universeId;
    if (ok) allowedWardrobe.push(w);
    else deniedWardrobe.push(w);
  }

  const allowedItems = [];
  const deniedItems = [];
  for (const item of avatarDoc?.items || []) {
    const ok = policyCfg.allowCrossWorldItems
      ? isOriginAllowed(item, filterCtx)
      : item.originWorld === worldId && item.originUniverse === universeId;
    if (ok) allowedItems.push(item);
    else deniedItems.push(item);
  }

  const allowedSkills = [];
  const deniedSkills = [];
  for (const skill of avatarDoc?.skills || []) {
    const ok = policyCfg.allowCrossWorldSkills
      ? isOriginAllowed(skill, filterCtx)
      : skill.originWorld === worldId && skill.originUniverse === universeId;
    if (ok) allowedSkills.push(skill);
    else deniedSkills.push(skill);
  }

  // Merge world-local inventory with permitted cross-world items
  const worldInventory = Array.isArray(worldSave.inventory) ? [...worldSave.inventory] : [];
  const seenItemIds = new Set(
    worldInventory.map(i => (typeof i === 'string' ? i : i?.id)).filter(Boolean)
  );
  for (const item of allowedItems) {
    if (!seenItemIds.has(item.id)) {
      worldInventory.push(item);
      seenItemIds.add(item.id);
    }
  }

  return {
    id: avatarDoc.id,
    name: avatarDoc.name,
    persona: avatarDoc.persona || null,
    rigProfile: avatarDoc.rigProfile,
    portraitSrc: avatarDoc.portrait || null,
    appearance: avatarDoc.appearance,
    traits: { ...(avatarDoc.traits || {}) },
    policy: policyCfg.policy,
    level,
    exp: Number(worldSave.exp) || 0,
    stats: projectedStats,
    equipment: { ...(worldSave.equipment || {}) },
    wardrobe: allowedWardrobe,
    inventory: worldInventory,
    skills: allowedSkills,
    deniedWardrobe,
    deniedItems,
    deniedSkills,
    flags: { ...(worldSave.flags || {}) },
    saveNamespace: saveKey,
  };
}

/**
 * Commits a world save state back into a `.pxa` Universal Avatar document,
 * isolating per-world state under `saves["<universeId>/<worldId>"]` while
 * harvesting any newly earned `shareable: true` wardrobe pieces, items, and
 * skills into the avatar's persistent D&D-style collection.
 *
 * Returns a new cloned avatar document (pure function; does not mutate input).
 *
 * @param {object} avatarDoc
 * @param {object} gameManifest
 * @param {object} worldSaveState
 * @param {{ universeId?: string, worldId?: string, timestamp?: string }} [context]
 * @returns {object}
 */
export function commitWorldSaveToAvatar(
  avatarDoc,
  gameManifest,
  worldSaveState = {},
  context = {}
) {
  const universeId = context.universeId || gameManifest?.universe?.id || 'standalone';
  const worldId = context.worldId || gameManifest?.id || gameManifest?.title || 'default';
  const saveKey = `${universeId}/${worldId}`;
  const now = context.timestamp || new Date().toISOString();

  const next = JSON.parse(JSON.stringify(avatarDoc || {}));
  next.saves = next.saves || {};
  next.wardrobe = Array.isArray(next.wardrobe) ? next.wardrobe : [];
  next.items = Array.isArray(next.items) ? next.items : [];
  next.skills = Array.isArray(next.skills) ? next.skills : [];
  next.progression = {
    level: Number(next.progression?.level) || 1,
    exp: Number(next.progression?.exp) || 0,
    titles: Array.isArray(next.progression?.titles) ? [...next.progression.titles] : [],
    worldsVisited: Array.isArray(next.progression?.worldsVisited)
      ? [...next.progression.worldsVisited]
      : [],
  };

  if (!next.progression.worldsVisited.includes(saveKey)) {
    next.progression.worldsVisited.push(saveKey);
  }
  if (Number(worldSaveState.level) > next.progression.level) {
    next.progression.level = Number(worldSaveState.level);
  }
  if (Number(worldSaveState.expGained) > 0) {
    next.progression.exp += Number(worldSaveState.expGained);
  }

  // Write isolated world save
  next.saves[saveKey] = {
    ...(next.saves[saveKey] || {}),
    updatedAt: now,
    level: Number(worldSaveState.level) || next.saves[saveKey]?.level || 1,
    exp: Number(worldSaveState.exp) || next.saves[saveKey]?.exp || 0,
    stats: { ...(worldSaveState.stats || next.saves[saveKey]?.stats || {}) },
    equipment: { ...(worldSaveState.equipment || next.saves[saveKey]?.equipment || {}) },
    inventory: Array.isArray(worldSaveState.inventory)
      ? [...worldSaveState.inventory]
      : next.saves[saveKey]?.inventory || [],
    skills: Array.isArray(worldSaveState.skills)
      ? [...worldSaveState.skills]
      : next.saves[saveKey]?.skills || [],
    flags: { ...(worldSaveState.flags || next.saves[saveKey]?.flags || {}) },
    ...(worldSaveState.checkpoint ? { checkpoint: worldSaveState.checkpoint } : {}),
  };

  const harvest = (targetList, incomingList) => {
    const keyOf = e => `${e.originUniverse || universeId}/${e.originWorld || worldId}/${e.id}`;
    const existing = new Set(targetList.map(keyOf));
    for (const raw of incomingList || []) {
      if (!raw || typeof raw !== 'object' || !raw.id) continue;
      if (raw.shareable !== true) continue;
      const entry = {
        ...raw,
        originUniverse: raw.originUniverse || universeId,
        originWorld: raw.originWorld || worldId,
        earnedAt: raw.earnedAt || now,
        shareable: true,
      };
      const k = keyOf(entry);
      if (!existing.has(k)) {
        targetList.push(entry);
        existing.add(k);
      }
    }
  };

  harvest(next.wardrobe, worldSaveState.earnedWardrobe);
  harvest(next.items, worldSaveState.earnedItems);
  harvest(next.skills, worldSaveState.earnedSkills);

  return next;
}

export const MEMORY_CARD_FORMAT = 'pixospritz-memory-card';
export const MEMORY_CARD_SPEC_VERSION = '2.0.0';

/**
 * Construct a valid `avatar.json` document conforming to `avatar-bundle.schema.json`
 * and `validateAvatarBundle()`.
 * @param {object} [opts]
 * @returns {object}
 */
export function createAvatarDoc(opts = {}) {
  const now = new Date().toISOString();
  const id = String(opts.id || 'avatar')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 64);
  const name = String(opts.name || id).slice(0, 64);
  const rigInput = opts.rigProfile;
  const rigId =
    typeof rigInput === 'string'
      ? rigInput
      : rigInput?.id || 'hd2d_96x128_8dir';
  const presetRig = RIG_PROFILES[rigId];
  const cellSize = Array.isArray(rigInput?.cellSize)
    ? rigInput.cellSize
    : presetRig?.cellSize || [96, 128];

  const defaultLayerSrc = opts.sprite || 'assets/body.png';
  const layers =
    Array.isArray(opts.layers) && opts.layers.length > 0
      ? opts.layers
      : [{ slot: 'body', src: defaultLayerSrc }];

  return {
    specVersion: '1.0.0',
    id,
    name,
    ...(opts.persona ? { persona: String(opts.persona).slice(0, 64) } : {}),
    ...(opts.pronouns ? { pronouns: String(opts.pronouns).slice(0, 32) } : {}),
    ...(opts.bio ? { bio: String(opts.bio).slice(0, 512) } : {}),
    ...(opts.creator ? { creator: opts.creator } : {}),
    rigProfile: {
      id: rigId,
      cellSize: [Number(cellSize[0]) || 96, Number(cellSize[1]) || 128],
    },
    ...(opts.portrait ? { portrait: opts.portrait } : {}),
    progression: {
      level: Math.max(1, Number(opts.level) || 1),
      exp: Math.max(0, Number(opts.exp) || 0),
      titles: Array.isArray(opts.titles) ? [...opts.titles] : [],
      worldsVisited: Array.isArray(opts.worldsVisited) ? [...opts.worldsVisited] : [],
    },
    appearance: {
      ...(opts.bodyType ? { bodyType: opts.bodyType } : {}),
      ...(opts.skinTint ? { skinTint: opts.skinTint } : {}),
      ...(opts.hairTint ? { hairTint: opts.hairTint } : {}),
      ...(opts.eyeTint ? { eyeTint: opts.eyeTint } : {}),
      layers,
    },
    wardrobe: Array.isArray(opts.wardrobe) ? [...opts.wardrobe] : [],
    items: Array.isArray(opts.items) ? [...opts.items] : [],
    skills: Array.isArray(opts.skills) ? [...opts.skills] : [],
    traits: opts.traits && typeof opts.traits === 'object' ? { ...opts.traits } : {},
    saves: opts.saves && typeof opts.saves === 'object' ? { ...opts.saves } : {},
    createdAt: opts.createdAt || now,
    updatedAt: opts.updatedAt || now,
  };
}

/**
 * Constructs a canonical `.pxa` v2 Memory Card manifest (`card.json`).
 * @param {object} [opts]
 * @returns {object}
 */
export function createMemoryCardDoc(opts = {}) {
  const now = new Date().toISOString();
  const cardId = String(opts.cardId || 'default-card')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 64);
  return {
    format: MEMORY_CARD_FORMAT,
    specVersion: MEMORY_CARD_SPEC_VERSION,
    cardId,
    name: String(opts.name || 'PixoSpritz Memory Card').slice(0, 64),
    owner: {
      userId: opts.owner?.userId ?? null,
      handle: opts.owner?.handle ?? null,
    },
    activeAvatarId: opts.activeAvatarId ?? null,
    avatars: Array.isArray(opts.avatars) ? [...opts.avatars] : [],
    saves: Array.isArray(opts.saves) ? [...opts.saves] : [],
    trophies: Array.isArray(opts.trophies) ? [...opts.trophies] : [],
    createdAt: opts.createdAt || now,
    updatedAt: opts.updatedAt || now,
  };
}

/**
 * Validates a `.pxa` v2 Memory Card manifest (`card.json`).
 * @param {object} cardDoc
 * @returns {{ valid: boolean, issues: Array<{ code: string, path: string, severity: 'error'|'warning', message: string }> }}
 */
export function validateMemoryCardDoc(cardDoc) {
  const issues = [];
  if (!cardDoc || typeof cardDoc !== 'object') {
    return {
      valid: false,
      issues: [
        {
          code: 'invalid-card',
          path: '',
          severity: 'error',
          message: 'Memory card document must be an object',
        },
      ],
    };
  }
  if (cardDoc.format !== MEMORY_CARD_FORMAT) {
    issues.push({
      code: 'invalid-card-format',
      path: 'format',
      severity: 'error',
      message: `Expected format "${MEMORY_CARD_FORMAT}", got "${cardDoc.format}"`,
    });
  }
  if (cardDoc.specVersion !== MEMORY_CARD_SPEC_VERSION) {
    issues.push({
      code: 'unsupported-card-version',
      path: 'specVersion',
      severity: 'error',
      message: `Expected specVersion "${MEMORY_CARD_SPEC_VERSION}", got "${cardDoc.specVersion}"`,
    });
  }
  if (!cardDoc.cardId || !SAFE_ID_RE.test(String(cardDoc.cardId))) {
    issues.push({
      code: 'invalid-card-id',
      path: 'cardId',
      severity: 'error',
      message: 'cardId must match [a-zA-Z0-9._-] (1-64 chars)',
    });
  }
  if (!cardDoc.name || typeof cardDoc.name !== 'string') {
    issues.push({
      code: 'missing-card-name',
      path: 'name',
      severity: 'error',
      message: 'Memory card name is required',
    });
  }
  return {
    valid: !issues.some(i => i.severity === 'error'),
    issues,
  };
}
