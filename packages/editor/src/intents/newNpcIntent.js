/**
 * Pure transactional planner for the "New NPC" intent verb in PixoSpritz Studio.
 *
 * Produces all files, manifest entries, and optional map placement payloads
 * required to create a working interactive NPC in a single atomic operation.
 */

export const NPC_FACING_OPTIONS = ['Down', 'Up', 'Left', 'Right'];

export const NPC_BEHAVIOR_OPTIONS = [
  { value: 'none', label: 'None (script only)' },
  { value: 'dialog', label: 'Dialog (built-in greeting)' },
  { value: 'wander', label: 'Wander (patrol around spawn)' },
];

/**
 * Converts text into a URL-safe slug NPC ID.
 * @param {string} raw - Raw.
 * @returns {string}
 */
export function slugifyNpcId(raw) {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'npc';
}

/**
 * Escapes pxs string.
 * @param {*} value - Value.
 * @returns {string}
 */
export function escapePxsString(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, '\\n');
}

/**
 * Builds NPC script.
 * @param {{ id: string, name: string, greeting: any }} options - Options object.
 * @returns {string}
 */
export function buildNpcScript({ id, name, greeting }) {
  const speaker = escapePxsString(name || id || 'NPC');
  const line = escapePxsString(greeting || 'Hello, traveler!');
  return [
    `-- NPC interaction script for ${name || id || 'NPC'}`,
    'function onInteract(ctx)',
    `  pixos.show_dialogue("${speaker}", "${line}")`,
    'end',
    '',
  ].join('\n');
}

/**
 * Builds NPC sprite definition.
 * @param {{ spriteType: string, imageSrc: string, sheetSize?: Array, tileSize?: Array }} options - Options object.
 * @returns {Record<string, any>}
 */
export function buildNpcSpriteDefinition({
  spriteType,
  imageSrc,
  sheetSize = [128, 128],
  tileSize = [32, 32],
}) {
  return {
    id: spriteType,
    src: imageSrc,
    sheetSize,
    tileSize,
    defaultAnimation: 'idle',
    animations: {
      idle: {
        frameTime: 220,
        loop: true,
        frames: {
          S: [[0, 0]],
          N: [[0, 32]],
          E: [[0, 64]],
          W: [[0, 96]],
        },
      },
    },
    frames: {
      S: [[0, 0]],
      N: [[0, 32]],
      E: [[0, 64]],
      W: [[0, 96]],
    },
  };
}

/**
 * Validate and compile a New NPC intent plan.
 *
 * @param {object} input
 * @param {string} input.name - Human-readable NPC name (e.g. "Elder Rowan")
 * @param {string} [input.slug] - Optional custom slug ID (auto-derived from name if omitted)
 * @param {'existing'|'new'} input.visualMode - Reuse an existing sprite definition or create a new one
 * @param {string} [input.existingSpriteType] - Sprite type ID when visualMode === 'existing'
 * @param {string} [input.imageSrc] - Asset path for new sprite sheet when visualMode === 'new'
 * @param {string} [input.greeting] - Dialogue line spoken on interact
 * @param {'Down'|'Up'|'Left'|'Right'} [input.facing] - Initial facing direction
 * @param {'none'|'dialog'|'wander'} [input.behavior] - Optional built-in behavior preset
 * @param {boolean} [input.placeOnMap] - Whether to place the NPC on targetMapId
 * @param {string} [input.targetMapId] - Map ID to place the NPC on
 * @param {number} [input.x] - Map tile X
 * @param {number} [input.y] - Map tile Y
 * @param {number} [input.z] - Map elevation Z
 * @returns {Record<string, any>}
 */
export function buildNewNpcPlan(input = {}) {
  const errors = [];
  const displayName = String(input.name || '').trim();
  if (!displayName) {
    errors.push('NPC name is required.');
  }

  const slug = slugifyNpcId(input.slug ? input.slug : displayName);
  const visualMode = input.visualMode === 'new' ? 'new' : 'existing';
  const existingSpriteType = String(input.existingSpriteType || '').trim();
  const imageSrc = String(input.imageSrc || '').trim();

  if (visualMode === 'existing' && !existingSpriteType) {
    errors.push('Select an existing sprite definition or switch to New Sprite.');
  }
  if (visualMode === 'new' && !imageSrc) {
    errors.push('Select a spritesheet image asset for the new sprite.');
  }

  const facing = NPC_FACING_OPTIONS.includes(input.facing) ? input.facing : 'Down';
  const behavior = ['none', 'dialog', 'wander'].includes(input.behavior) ? input.behavior : 'none';
  const greeting = String(input.greeting ?? '').trim() || `Hello! I'm ${displayName || slug}.`;
  const placeOnMap = Boolean(input.placeOnMap);
  const targetMapId = String(input.targetMapId || '').trim();

  if (placeOnMap && !targetMapId) {
    errors.push('Select a target map to place the NPC on, or uncheck placement.');
  }

  const x = Number.isFinite(Number(input.x)) ? Math.max(0, Math.round(Number(input.x))) : 0;
  const y = Number.isFinite(Number(input.y)) ? Math.max(0, Math.round(Number(input.y))) : 0;
  const z = Number.isFinite(Number(input.z)) ? Math.round(Number(input.z)) : 0;

  const spriteType = visualMode === 'new' ? `npc/${slug}` : existingSpriteType;
  const scriptPath = `scripts/sprite/${slug}_talk.pxs`;

  const spriteFile =
    visualMode === 'new'
      ? {
          path: `sprites/${spriteType}.json`,
          content: JSON.stringify(buildNpcSpriteDefinition({ spriteType, imageSrc }), null, 2),
        }
      : null;

  const scriptFile = {
    path: scriptPath,
    content: buildNpcScript({ id: slug, name: displayName || slug, greeting }),
  };

  const manifestPatch = {
    sprites: visualMode === 'new' ? [spriteType] : [],
    scripts: [scriptPath],
  };

  const placedSprite = {
    id: slug,
    type: spriteType,
    pos: [x, y, z],
    facing,
    scripts: {
      onInteract: scriptPath,
    },
  };

  if (behavior === 'dialog') {
    placedSprite.behaviors = { dialog: { greeting } };
  } else if (behavior === 'wander') {
    placedSprite.behaviors = { wander: { radius: 3, speed: 1 } };
  }

  return {
    valid: errors.length === 0,
    errors,
    slug,
    displayName: displayName || slug,
    visualMode,
    spriteType,
    scriptPath,
    facing,
    behavior,
    greeting,
    placeOnMap,
    targetMapId,
    pos: [x, y, z],
    spriteFile,
    scriptFile,
    manifestPatch,
    placedSprite,
  };
}

/**
 * Merge a manifestPatch into a manifest.json object without duplicating entries.
 * @param {Record<string, any>} manifest - Manifest.
 * @param {*} patch - Patch.
 * @returns {{ sprites: Array<any>, scripts: Array<any> }}
 */
export function applyManifestPatch(manifest, patch) {
  const base = manifest && typeof manifest === 'object' ? { ...manifest } : {};
  const nextSprites = Array.isArray(base.sprites) ? [...base.sprites] : [];
  const nextScripts = Array.isArray(base.scripts) ? [...base.scripts] : [];

  for (const spriteId of patch?.sprites || []) {
    if (spriteId && !nextSprites.includes(spriteId)) {
      nextSprites.push(spriteId);
    }
  }
  for (const scriptPath of patch?.scripts || []) {
    if (scriptPath && !nextScripts.includes(scriptPath)) {
      nextScripts.push(scriptPath);
    }
  }

  return {
    ...base,
    sprites: nextSprites,
    scripts: nextScripts,
  };
}

/**
 * Append a placed NPC sprite to a map.json object, auto-suffixing the sprite ID
 * if another sprite on that map already uses the same ID.
 * @param {*} mapData - Map data.
 * @param {*} placedSprite - Placed sprite.
 * @returns {{ mapData: { sprites: Array<any> }, placedSprite: { id: any } }}
 */
export function appendPlacedSpriteToMap(mapData, placedSprite) {
  const base = mapData && typeof mapData === 'object' ? { ...mapData } : {};
  const existing = Array.isArray(base.sprites) ? [...base.sprites] : [];
  const takenIds = new Set(existing.map(item => item?.id).filter(Boolean));

  let uniqueId = placedSprite.id;
  let suffix = 2;
  while (takenIds.has(uniqueId)) {
    uniqueId = `${placedSprite.id}_${suffix}`;
    suffix += 1;
  }

  const finalSprite = {
    ...placedSprite,
    id: uniqueId,
  };

  return {
    mapData: {
      ...base,
      sprites: [...existing, finalSprite],
    },
    placedSprite: finalSprite,
  };
}
