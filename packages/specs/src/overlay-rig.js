/**
 * PixoSpritz Overlay Rig & Modular Character Schema Contract
 *
 * Shared across packages/specs, packages/core-js, and packages/editor
 * (SpriteBaker, CharacterBuilder, AI Generator) so 2D sprite sheets,
 * 3D-baked modular layers, outfits, equipment, and status auras share
 * identical slot ordering, rig profiles, and compatibility checks.
 */

/**
 * Canonical visual layer slots ordered from back-to-front in standard
 * South/front view. Direction-aware overrides (`dirZOrder`) flip depth
 * for North/back views (e.g., capes draw behind body in South, in front in North).
 */
export const CANONICAL_LAYER_SLOTS = [
  {
    id: 'aura_back',
    label: 'Back Aura',
    defaultZ: -20,
    category: 'effect',
    tintable: true,
    dirZOrder: { N: -20, NE: -20, NW: -20, S: -20, SE: -20, SW: -20, E: -20, W: -20 },
  },
  {
    id: 'back',
    label: 'Back / Cape / Wings',
    defaultZ: -10,
    category: 'outfit',
    tintable: true,
    dirZOrder: { N: 35, NE: 30, NW: 30, S: -10, SE: -10, SW: -10, E: -8, W: -8 },
  },
  {
    id: 'body',
    label: 'Base Body',
    defaultZ: 0,
    category: 'base',
    tintable: true,
    dirZOrder: { N: 0, NE: 0, NW: 0, S: 0, SE: 0, SW: 0, E: 0, W: 0 },
  },
  {
    id: 'eyes',
    label: 'Eyes',
    defaultZ: 5,
    category: 'face',
    tintable: true,
    dirZOrder: { N: -5, NE: 2, NW: 2, S: 5, SE: 5, SW: 5, E: 5, W: 5 },
  },
  {
    id: 'face',
    label: 'Face / Expression / Markings',
    defaultZ: 8,
    category: 'face',
    tintable: true,
    dirZOrder: { N: -4, NE: 4, NW: 4, S: 8, SE: 8, SW: 8, E: 8, W: 8 },
  },
  {
    id: 'outfit',
    label: 'Outfit / Tunic',
    defaultZ: 10,
    category: 'outfit',
    tintable: true,
    dirZOrder: { N: 10, NE: 10, NW: 10, S: 10, SE: 10, SW: 10, E: 10, W: 10 },
  },
  {
    id: 'armor',
    label: 'Armor / Chestplate',
    defaultZ: 15,
    category: 'equipment',
    tintable: true,
    dirZOrder: { N: 15, NE: 15, NW: 15, S: 15, SE: 15, SW: 15, E: 15, W: 15 },
  },
  {
    id: 'hair',
    label: 'Hair Style',
    defaultZ: 20,
    category: 'hair',
    tintable: true,
    dirZOrder: { N: 22, NE: 20, NW: 20, S: 20, SE: 20, SW: 20, E: 20, W: 20 },
  },
  {
    id: 'hat',
    label: 'Hat / Helmet',
    defaultZ: 25,
    category: 'equipment',
    tintable: true,
    dirZOrder: { N: 26, NE: 25, NW: 25, S: 25, SE: 25, SW: 25, E: 25, W: 25 },
  },
  {
    id: 'offhand',
    label: 'Off-Hand / Shield',
    defaultZ: 28,
    category: 'equipment',
    tintable: true,
    dirZOrder: { N: -6, NE: -6, NW: 28, S: 28, SE: 28, SW: 26, E: -6, W: 28 },
  },
  {
    id: 'weapon',
    label: 'Weapon / Tool',
    defaultZ: 30,
    category: 'equipment',
    tintable: true,
    dirZOrder: { N: -8, NE: 30, NW: -8, S: 30, SE: 30, SW: 30, E: 30, W: -8 },
  },
  {
    id: 'accessory',
    label: 'Accessory / Decoration',
    defaultZ: 32,
    category: 'decoration',
    tintable: true,
    dirZOrder: { N: 32, NE: 32, NW: 32, S: 32, SE: 32, SW: 32, E: 32, W: 32 },
  },
  {
    id: 'aura',
    label: 'Front Status Aura',
    defaultZ: 40,
    category: 'effect',
    tintable: true,
    dirZOrder: { N: 40, NE: 40, NW: 40, S: 40, SE: 40, SW: 40, E: 40, W: 40 },
  },
];

export const LAYER_SLOT_BY_ID = Object.fromEntries(CANONICAL_LAYER_SLOTS.map(s => [s.id, s]));

/**
 * Standard compatible sprite sheet rig profiles shared by 3D Baker,
 * 2D Overlay Editor, and Character Builder.
 */
export const RIG_PROFILES = {
  hd2d_96x128_8dir: {
    id: 'hd2d_96x128_8dir',
    label: '2.5HD Standard (96x128 · 8-Dir)',
    cellSize: [96, 128],
    directions: ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'],
    actions: ['idle', 'walk', 'run', 'attack', 'skill', 'jump', 'hit', 'die'],
    framesPerClip: 4,
    anchor: [0.5, 0.92],
    cameraPitch: 25,
  },
  hd2d_64x96_8dir: {
    id: 'hd2d_64x96_8dir',
    label: '2.5HD Compact (64x96 · 8-Dir)',
    cellSize: [64, 96],
    directions: ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'],
    actions: ['idle', 'walk', 'attack', 'skill', 'hit', 'die'],
    framesPerClip: 4,
    anchor: [0.5, 0.92],
    cameraPitch: 25,
  },
  retro_32x32_4dir: {
    id: 'retro_32x32_4dir',
    label: 'Retro Top-Down (32x32 · 4-Dir)',
    cellSize: [32, 32],
    directions: ['S', 'W', 'E', 'N'],
    actions: ['idle', 'walk', 'attack'],
    framesPerClip: 4,
    anchor: [0.5, 0.9],
    cameraPitch: 30,
  },
  compact_48x64_4dir: {
    id: 'compact_48x64_4dir',
    label: 'Compact RPG (48x64 · 4-Dir)',
    cellSize: [48, 64],
    directions: ['S', 'W', 'E', 'N'],
    actions: ['idle', 'walk', 'attack', 'skill'],
    framesPerClip: 4,
    anchor: [0.5, 0.92],
    cameraPitch: 25,
  },
  rig_96x128_4dir: {
    id: 'rig_96x128_4dir',
    label: '2.5HD Formalized 4-Dir (96x128 · 2x Crisp 48x64)',
    cellSize: [96, 128],
    directions: ['S', 'W', 'E', 'N'],
    actions: ['idle', 'walk', 'sprint', 'jump', 'attack', 'interact', 'pickup', 'hit'],
    framesPerClip: 4,
    anchor: [0.5, 0.92],
    cameraPitch: 25,
  },
  hires_128x128_8dir: {
    id: 'hires_128x128_8dir',
    label: 'Hi-Res Character (128x128 · 8-Dir)',
    cellSize: [128, 128],
    directions: ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'],
    actions: ['idle', 'walk', 'run', 'attack', 'skill', 'jump', 'hit', 'die'],
    framesPerClip: 4,
    anchor: [0.5, 0.92],
    cameraPitch: 25,
  },
};

const STARTER_STATUSES = [
  {
    id: 'poison',
    name: 'Poison',
    category: 'debuff',
    durationType: 'turns',
    defaultDuration: 3,
    maxStacks: 3,
    modifiers: [{ stat: 'def', op: 'mul', value: 0.9 }],
    tickEffect: { resource: 'hp', delta: -5, scaleByStacks: true },
    visualOverlay: { slot: 'aura', tint: '#72e354aa' },
  },
  {
    id: 'burn',
    name: 'Burn',
    category: 'debuff',
    durationType: 'turns',
    defaultDuration: 3,
    maxStacks: 1,
    modifiers: [{ stat: 'atk', op: 'mul', value: 0.85 }],
    tickEffect: { resource: 'hp', delta: -8, scaleByStacks: false },
    visualOverlay: { slot: 'aura', tint: '#ff6a2baa' },
  },
  {
    id: 'freeze',
    name: 'Freeze',
    category: 'debuff',
    durationType: 'turns',
    defaultDuration: 2,
    maxStacks: 1,
    modifiers: [
      { stat: 'spd', op: 'mul', value: 0.5 },
      { stat: 'mv', op: 'add', value: -2 },
    ],
    tickEffect: null,
    visualOverlay: { slot: 'aura', tint: '#6fd8ffbb' },
  },
  {
    id: 'haste',
    name: 'Haste',
    category: 'buff',
    durationType: 'turns',
    defaultDuration: 4,
    maxStacks: 1,
    modifiers: [
      { stat: 'spd', op: 'mul', value: 1.35 },
      { stat: 'mv', op: 'add', value: 1 },
    ],
    tickEffect: null,
    visualOverlay: { slot: 'aura', tint: '#ffd95caa' },
  },
  {
    id: 'shield',
    name: 'Aegis Shield',
    category: 'buff',
    durationType: 'turns',
    defaultDuration: 3,
    maxStacks: 1,
    modifiers: [
      { stat: 'def', op: 'mul', value: 1.3 },
      { stat: 'res', op: 'mul', value: 1.25 },
    ],
    tickEffect: null,
    visualOverlay: { slot: 'aura', tint: '#5ca8ffaa' },
  },
  {
    id: 'regen',
    name: 'Regen',
    category: 'buff',
    durationType: 'turns',
    defaultDuration: 4,
    maxStacks: 1,
    modifiers: [],
    tickEffect: { resource: 'hp', delta: 8, scaleByStacks: false },
    visualOverlay: { slot: 'aura', tint: '#57f2a0aa' },
  },
  {
    id: 'stun',
    name: 'Stun',
    category: 'debuff',
    durationType: 'turns',
    defaultDuration: 1,
    maxStacks: 1,
    modifiers: [{ stat: 'spd', op: 'set', value: 0 }],
    tickEffect: null,
    visualOverlay: { slot: 'aura', tint: '#f7e14daa' },
  },
  {
    id: 'berserk',
    name: 'Berserk',
    category: 'buff',
    durationType: 'turns',
    defaultDuration: 3,
    maxStacks: 1,
    modifiers: [
      { stat: 'atk', op: 'mul', value: 1.5 },
      { stat: 'def', op: 'mul', value: 0.75 },
    ],
    tickEffect: null,
    visualOverlay: { slot: 'aura', tint: '#ff3b5caa' },
  },
];

/**
 * Starter Game Character Schema Presets (`data/character-schema.json`).
 * Creators can pick a preset or customize slots/stats/statuses per project.
 */
export const CHARACTER_SCHEMA_PRESETS = {
  'classic-rpg': {
    preset: 'classic-rpg',
    label: 'Classic RPG',
    layerSlots: CANONICAL_LAYER_SLOTS.map(s => ({ ...s })),
    equipmentSlots: [
      { id: 'weapon', label: 'Weapon', categories: ['weapon'], visualSlot: 'weapon' },
      {
        id: 'offhand',
        label: 'Off-Hand',
        categories: ['shield', 'offhand'],
        visualSlot: 'offhand',
      },
      { id: 'head', label: 'Headgear', categories: ['helmet', 'hat'], visualSlot: 'hat' },
      { id: 'body', label: 'Armor / Outfit', categories: ['armor', 'outfit'], visualSlot: 'armor' },
      { id: 'back', label: 'Cape / Back', categories: ['cape', 'back'], visualSlot: 'back' },
      {
        id: 'accessory',
        label: 'Accessory',
        categories: ['accessory', 'ring', 'amulet'],
        visualSlot: 'accessory',
      },
    ],
    stats: [
      { id: 'hp', label: 'Max HP', default: 100, min: 1 },
      { id: 'sp', label: 'Max MP', default: 30, min: 0 },
      { id: 'atk', label: 'Attack', default: 15, min: 0 },
      { id: 'def', label: 'Defense', default: 12, min: 0 },
      { id: 'int', label: 'Magic', default: 12, min: 0 },
      { id: 'res', label: 'Resistance', default: 10, min: 0 },
      { id: 'spd', label: 'Speed', default: 12, min: 1 },
      { id: 'mv', label: 'Move', default: 4, min: 1 },
    ],
    resources: [
      { id: 'hp', label: 'HP', maxStat: 'hp', color: '#e6495c' },
      { id: 'sp', label: 'MP', maxStat: 'sp', color: '#4c8dff' },
    ],
    statuses: STARTER_STATUSES,
  },
  'tactical-rpg': {
    preset: 'tactical-rpg',
    label: 'Tactical Grid RPG',
    layerSlots: CANONICAL_LAYER_SLOTS.map(s => ({ ...s })),
    equipmentSlots: [
      { id: 'weapon', label: 'Weapon', categories: ['weapon'], visualSlot: 'weapon' },
      { id: 'armor1', label: 'Armor 1', categories: ['armor', 'outfit'], visualSlot: 'armor' },
      {
        id: 'armor2',
        label: 'Head / Armor 2',
        categories: ['helmet', 'hat', 'armor'],
        visualSlot: 'hat',
      },
      {
        id: 'armor3',
        label: 'Emblem / Armor 3',
        categories: ['accessory', 'cape', 'armor'],
        visualSlot: 'accessory',
      },
    ],
    stats: [
      { id: 'hp', label: 'HP', default: 30, min: 1 },
      { id: 'sp', label: 'SP', default: 15, min: 0 },
      { id: 'atk', label: 'ATK', default: 16, min: 0 },
      { id: 'def', label: 'DEF', default: 12, min: 0 },
      { id: 'int', label: 'INT', default: 10, min: 0 },
      { id: 'res', label: 'RES', default: 10, min: 0 },
      { id: 'hit', label: 'HIT', default: 14, min: 0 },
      { id: 'spd', label: 'SPD', default: 12, min: 1 },
      { id: 'mv', label: 'MV', default: 4, min: 1 },
      { id: 'jm', label: 'JM', default: 24, min: 0 },
    ],
    resources: [
      { id: 'hp', label: 'HP', maxStat: 'hp', color: '#e6495c' },
      { id: 'sp', label: 'SP', maxStat: 'sp', color: '#4c8dff' },
    ],
    statuses: STARTER_STATUSES,
  },
  'action-cozy': {
    preset: 'action-cozy',
    label: 'Action / Cozy Life Sim',
    layerSlots: CANONICAL_LAYER_SLOTS.map(s => ({ ...s })),
    equipmentSlots: [
      {
        id: 'tool',
        label: 'Active Tool / Weapon',
        categories: ['weapon', 'tool'],
        visualSlot: 'weapon',
      },
      { id: 'outfit', label: 'Outfit', categories: ['outfit', 'armor'], visualSlot: 'outfit' },
      { id: 'hat', label: 'Hat', categories: ['hat', 'helmet'], visualSlot: 'hat' },
      { id: 'back', label: 'Backpack / Wings', categories: ['back', 'cape'], visualSlot: 'back' },
      { id: 'accessory', label: 'Charm', categories: ['accessory'], visualSlot: 'accessory' },
    ],
    stats: [
      { id: 'hp', label: 'Health', default: 50, min: 1 },
      { id: 'stamina', label: 'Stamina', default: 100, min: 0 },
      { id: 'atk', label: 'Power', default: 10, min: 0 },
      { id: 'def', label: 'Toughness', default: 8, min: 0 },
      { id: 'spd', label: 'Speed', default: 14, min: 1 },
      { id: 'luck', label: 'Luck', default: 10, min: 0 },
    ],
    resources: [
      { id: 'hp', label: 'Health', maxStat: 'hp', color: '#e6495c' },
      { id: 'stamina', label: 'Stamina', maxStat: 'stamina', color: '#39c97e' },
    ],
    statuses: STARTER_STATUSES.filter(s =>
      ['poison', 'burn', 'haste', 'regen', 'shield'].includes(s.id)
    ),
  },
  minimal: {
    preset: 'minimal',
    label: 'Minimal (Narrative / Visual Novel)',
    layerSlots: CANONICAL_LAYER_SLOTS.filter(s =>
      ['body', 'eyes', 'face', 'outfit', 'hair', 'hat', 'accessory', 'aura'].includes(s.id)
    ).map(s => ({ ...s })),
    equipmentSlots: [
      { id: 'outfit', label: 'Outfit', categories: ['outfit'], visualSlot: 'outfit' },
      {
        id: 'accessory',
        label: 'Accessory',
        categories: ['accessory', 'hat'],
        visualSlot: 'accessory',
      },
    ],
    stats: [
      { id: 'hp', label: 'HP', default: 20, min: 1 },
      { id: 'charm', label: 'Charm', default: 10, min: 0 },
    ],
    resources: [{ id: 'hp', label: 'HP', maxStat: 'hp', color: '#e6495c' }],
    statuses: STARTER_STATUSES.filter(s => ['haste', 'regen'].includes(s.id)),
  },
};

/**
 * Resolves the effective z-order for a layer slot given the sprite's relative facing direction.
 * @param {object|string} slotOrLayer - layer object or slot id
 * @param {string} [direction='S'] - relative cardinal/diagonal direction ('S','N','E','W','SE','SW','NE','NW')
 * @param {number} [explicitZ] - explicit override zIndex
 * @returns {number}
 */
export function resolveLayerZOrder(slotOrLayer, direction = 'S', explicitZ = undefined) {
  if (typeof explicitZ === 'number' && Number.isFinite(explicitZ)) {
    return explicitZ;
  }
  const slotId =
    typeof slotOrLayer === 'string' ? slotOrLayer : slotOrLayer?.slot || slotOrLayer?.id;
  const canonical = LAYER_SLOT_BY_ID[slotId];
  const dir = String(direction || 'S').toUpperCase();

  if (slotOrLayer && typeof slotOrLayer === 'object') {
    if (slotOrLayer.dirZOrder && typeof slotOrLayer.dirZOrder[dir] === 'number') {
      return slotOrLayer.dirZOrder[dir];
    }
    if (typeof slotOrLayer.zIndex === 'number') {
      return slotOrLayer.zIndex;
    }
  }
  if (canonical) {
    if (canonical.dirZOrder && typeof canonical.dirZOrder[dir] === 'number') {
      return canonical.dirZOrder[dir];
    }
    return canonical.defaultZ;
  }
  return 10;
}

/**
 * Checks whether an overlay sprite sheet definition is compatible with a base sprite sheet
 * (matching rigProfile, cell tileSize, direction keys, and animation frame counts).
 * @param {object} baseSprite
 * @param {object} overlaySprite
 * @returns {{ compatible: boolean, warnings: string[], errors: string[] }}
 */
export function checkOverlayCompatibility(baseSprite, overlaySprite) {
  const warnings = [];
  const errors = [];

  if (!baseSprite || typeof baseSprite !== 'object') {
    errors.push('Base sprite definition is missing');
    return { compatible: false, warnings, errors };
  }
  if (!overlaySprite || typeof overlaySprite !== 'object') {
    errors.push('Overlay sprite definition is missing');
    return { compatible: false, warnings, errors };
  }

  const baseRig = baseSprite.rigProfile?.id;
  const ovRig = overlaySprite.rigProfile?.id;
  if (baseRig && ovRig && baseRig !== ovRig) {
    warnings.push(`Rig profile differs (${baseRig} vs ${ovRig}); verifying raw dimensions`);
  }

  const bTile = baseSprite.tileSize;
  const oTile = overlaySprite.tileSize;
  if (Array.isArray(bTile) && Array.isArray(oTile)) {
    if (bTile[0] !== oTile[0] || bTile[1] !== oTile[1]) {
      errors.push(
        `Tile size mismatch: base is ${bTile[0]}x${bTile[1]}, overlay is ${oTile[0]}x${oTile[1]}`
      );
    }
  }

  const bSheet = baseSprite.sheetSize;
  const oSheet = overlaySprite.sheetSize;
  if (Array.isArray(bSheet) && Array.isArray(oSheet)) {
    if (bSheet[0] !== oSheet[0] || bSheet[1] !== oSheet[1]) {
      warnings.push(
        `Sheet size differs (${bSheet[0]}x${bSheet[1]} vs ${oSheet[0]}x${oSheet[1]}); UV alignment relies on matching frame indices`
      );
    }
  }

  const baseDirs = Object.keys(baseSprite.frames || baseSprite.directions || {});
  const ovDirs = Object.keys(overlaySprite.frames || overlaySprite.directions || {});
  if (baseDirs.length > 0 && ovDirs.length > 0) {
    const missingDirs = baseDirs.filter(d => !ovDirs.includes(d));
    if (missingDirs.length > 0) {
      warnings.push(`Overlay missing directions: ${missingDirs.join(', ')}`);
    }
  }

  const baseAnims = baseSprite.animations || {};
  const ovAnims = overlaySprite.animations || {};
  for (const [animName, bAnim] of Object.entries(baseAnims)) {
    if (!ovAnims[animName]) {
      warnings.push(`Overlay missing animation "${animName}"`);
      continue;
    }
    const bLen = Array.isArray(bAnim?.frames) ? bAnim.frames.length : 0;
    const oLen = Array.isArray(ovAnims[animName]?.frames) ? ovAnims[animName].frames.length : 0;
    if (bLen > 0 && oLen > 0 && bLen !== oLen) {
      warnings.push(`Animation "${animName}" frame count differs (${bLen} vs ${oLen})`);
    }
  }

  return {
    compatible: errors.length === 0,
    warnings,
    errors,
  };
}
