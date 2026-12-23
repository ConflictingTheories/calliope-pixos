// Headless schema definitions and table-detection helpers extracted from GameDatabaseEditor.

export const DEFAULT_STAT_KEYS = ['hp', 'sp', 'atk', 'def', 'int', 'res', 'hit', 'spd'];

export const GENRE_SCHEMA_PRESETS = {
  general: {
    label: 'General / RPG',
    statKeys: DEFAULT_STAT_KEYS,
    archetypeDefaults: { type: 'unit', baseStats: { hp: 30, sp: 15, atk: 16, def: 12, spd: 12 } },
    itemDefaults: { category: 'gear', equipSlot: '', stats: {} },
    actionDefaults: { resourceCost: 10, tag: 'standard', range: 1 },
    modifierDefaults: { stat: 'def', op: 'mul', value: 0.85, resource: 'hp', delta: -5 },
  },
  racing: {
    label: 'Racing & Vehicles',
    statKeys: ['topSpeed', 'accel', 'handling', 'grip', 'nitro', 'durability', 'weight'],
    archetypeDefaults: {
      type: 'chassis',
      baseStats: {
        topSpeed: 180,
        accel: 72,
        handling: 68,
        grip: 75,
        nitro: 50,
        durability: 100,
        weight: 1250,
      },
    },
    itemDefaults: {
      category: 'engine_part',
      equipSlot: 'engine',
      stats: { topSpeed: 12, accel: 8, weight: 15 },
    },
    actionDefaults: { resourceCost: 25, tag: 'boost', range: 0 },
    modifierDefaults: { stat: 'grip', op: 'mul', value: 0.78, resource: 'durability', delta: -2 },
  },
  mech: {
    label: 'Mech Builder',
    statKeys: ['armor', 'power', 'heatCap', 'thrust', 'firepower', 'sensors', 'tonnage'],
    archetypeDefaults: {
      type: 'mech_frame',
      baseStats: {
        armor: 420,
        power: 160,
        heatCap: 100,
        thrust: 65,
        firepower: 80,
        sensors: 70,
        tonnage: 65,
      },
    },
    itemDefaults: {
      category: 'mech_module',
      equipSlot: 'right_arm',
      stats: { firepower: 28, heatCap: -5, tonnage: 8 },
    },
    actionDefaults: { resourceCost: 18, tag: 'ordnance', range: 6 },
    modifierDefaults: { stat: 'thrust', op: 'mul', value: 0.7, resource: 'heatCap', delta: -10 },
  },
  stealth: {
    label: 'Stealth & Espionage',
    statKeys: ['noise', 'visibility', 'speed', 'stamina', 'hack', 'lockpick', 'awareness'],
    archetypeDefaults: {
      type: 'operative',
      baseStats: {
        noise: 20,
        visibility: 25,
        speed: 14,
        stamina: 100,
        hack: 60,
        lockpick: 55,
        awareness: 75,
      },
    },
    itemDefaults: { category: 'gadget', equipSlot: 'utility', stats: { noise: -8, hack: 15 } },
    actionDefaults: { resourceCost: 15, tag: 'covert', range: 4 },
    modifierDefaults: { stat: 'visibility', op: 'mul', value: 0.5, resource: 'stamina', delta: -4 },
  },
  sim: {
    label: 'Survival / Sim',
    statKeys: ['health', 'energy', 'hunger', 'comfort', 'craft', 'carryCap', 'morale'],
    archetypeDefaults: {
      type: 'blueprint',
      baseStats: {
        health: 100,
        energy: 100,
        hunger: 100,
        comfort: 70,
        craft: 10,
        carryCap: 50,
        morale: 80,
      },
    },
    itemDefaults: { category: 'resource', equipSlot: '', stats: { energy: 20, hunger: 25 } },
    actionDefaults: { resourceCost: 10, tag: 'craft', range: 1 },
    modifierDefaults: { stat: 'energy', op: 'add', value: -10, resource: 'morale', delta: 5 },
  },
};

export const TABLE_GROUPS = [
  { id: 'state', label: 'State & Saves' },
  { id: 'characters', label: 'Characters & Mechanics' },
  { id: 'world', label: 'World & Content' },
];

export const TABLE_SCHEMAS = {
  flags: {
    label: 'Flags & Variables',
    groupId: 'state',
    group: 'State & Saves',
    fileName: 'data/flags.json',
    description:
      'Story switches, quest counters, and global variables read by PixoScript (@if, pixos.flags) and saved to player slots.',
    defaultRow: () => ({
      id: `flag_${Date.now()}`,
      name: 'New Flag',
      type: 'boolean',
      defaultValue: false,
      scope: 'save',
      persistInSave: true,
      category: 'progression',
      description: '',
      linkedCutscene: '',
      linkedScript: '',
    }),
  },
  'state-schema': {
    label: 'Save Bindings',
    groupId: 'state',
    group: 'State & Saves',
    fileName: 'data/state-schema.json',
    description:
      'Defines which runtime flags, party stats, and world states are snapshotted into player save slots and checkpoints.',
    defaultRow: () => ({
      id: `bind_${Date.now()}`,
      name: 'New Save Binding',
      bindType: 'flag',
      targetRef: '',
      defaultValue: false,
      requiredForCheckpoint: true,
      description: '',
    }),
  },
  characters: {
    label: 'Characters Roster',
    groupId: 'characters',
    group: 'Characters & Mechanics',
    fileName: 'characters/',
    description:
      'All hero, party, and NPC sheets in characters/*.json. Characters reference Classes, Items, Skills, and Statuses below.',
    readOnlyRoster: true,
    defaultRow: () => ({}),
  },
  classes: {
    label: 'Classes & Archetypes',
    groupId: 'characters',
    group: 'Characters & Mechanics',
    fileName: 'data/classes.json',
    description:
      'Reusable unit archetypes, movement/jump stats, and base stat curves selectable in Character Designer.',
    defaultRow: (preset = GENRE_SCHEMA_PRESETS.general) => ({
      id: `archetype_${Date.now()}`,
      name: 'New Class',
      type: preset.archetypeDefaults.type,
      mv: 4,
      jm: 20,
      baseStats: { ...preset.archetypeDefaults.baseStats },
    }),
  },
  skills: {
    label: 'Skills & Abilities',
    groupId: 'characters',
    group: 'Characters & Mechanics',
    fileName: 'data/skills.json',
    description:
      'Active skills and abilities assigned on Character sheets, linked to .vfx.json timelines and .pxc cutaways.',
    defaultRow: (preset = GENRE_SCHEMA_PRESETS.general) => ({
      id: `action_${Date.now()}`,
      name: 'New Skill',
      spCost: preset.actionDefaults.resourceCost,
      element: preset.actionDefaults.tag,
      powerGrade: 'C',
      aoePattern: 'single',
      vfxScript: 'vfx/skill.vfx.json',
      cutawayScript: 'cutscenes/skill.pxc',
    }),
  },
  items: {
    label: 'Items & Gear',
    groupId: 'characters',
    group: 'Characters & Mechanics',
    fileName: 'data/items.json',
    description:
      'Equippable gear, consumables, and key items available in Character Designer equipment slots and inventories.',
    defaultRow: (preset = GENRE_SCHEMA_PRESETS.general) => ({
      id: `item_${Date.now()}`,
      name: 'New Item',
      category: preset.itemDefaults.category,
      stackable: true,
      maxStack: 99,
      persistInSave: true,
      shareable: true,
      equipSlot: preset.itemDefaults.equipSlot,
      usable: false,
      stats: { ...preset.itemDefaults.stats },
      overlayLayer: { slot: '', src: '', tint: '#ffffff' },
      vfxScript: '',
      cutawayScript: '',
      description: '',
    }),
  },
  statuses: {
    label: 'Status Effects',
    groupId: 'characters',
    group: 'Characters & Mechanics',
    fileName: 'data/statuses.json',
    description:
      'Buffs, ailments, and stat modifiers testable directly in the Character Designer Status Sandbox.',
    defaultRow: (preset = GENRE_SCHEMA_PRESETS.general) => ({
      id: `mod_${Date.now()}`,
      name: 'New Status',
      category: 'state',
      durationType: 'turns',
      defaultDuration: 3,
      maxStacks: 1,
      modifiers: [
        {
          stat: preset.modifierDefaults.stat,
          op: preset.modifierDefaults.op,
          value: preset.modifierDefaults.value,
        },
      ],
      tickEffect: {
        resource: preset.modifierDefaults.resource,
        delta: preset.modifierDefaults.delta,
        scaleByStacks: false,
      },
      visualOverlay: { slot: 'aura', tint: '#72e354aa' },
    }),
  },
  outfits: {
    label: 'Visual Skins & Layers',
    groupId: 'characters',
    group: 'Characters & Mechanics',
    fileName: 'data/outfits.json',
    description:
      'Modular sprite overlay layers and cosmetics shared by Character Designer and BYOC avatars.',
    defaultRow: () => ({
      id: `skin_${Date.now()}`,
      name: 'New Visual Layer',
      slot: 'body',
      src: 'sprites/overlays/outfit/new_layer.png',
      tint: '#ffffff',
      rigProfileId: 'hd2d_96x128_8dir',
      tags: ['starter'],
    }),
  },
  factions: {
    label: 'Factions & Teams',
    groupId: 'characters',
    group: 'Characters & Mechanics',
    fileName: 'data/factions.json',
    description:
      'Alliances, reputation baselines, and team dispositions shared across NPCs and scripts.',
    defaultRow: () => ({
      id: `faction_${Date.now()}`,
      name: 'New Faction',
      disposition: 50,
      tags: ['neutral'],
    }),
  },
  stages: {
    label: 'Scenes & Stages',
    groupId: 'world',
    group: 'World & Content',
    fileName: 'data/stages.json',
    description: 'Playable zones, chapter progression, unlock flags, and entry cutscenes.',
    defaultRow: () => ({
      id: `stage_${Date.now()}`,
      title: 'New Scene',
      mapId: 'main',
      chapter: 1,
      unlockFlag: '',
      entryCutscene: '',
      rewards: [],
    }),
  },
  objects: {
    label: 'World Objects',
    groupId: 'world',
    group: 'World & Content',
    fileName: 'data/objects.json',
    description: 'Interactive props, chests, doors, and persistent object states across maps.',
    defaultRow: () => ({
      id: `obj_${Date.now()}`,
      name: 'New Object',
      kind: 'prop',
      spriteId: '',
      modelPath: '',
      mapId: '',
      persistInSave: true,
      defaultState: { active: true, interacted: false },
      tags: [],
      script: '',
    }),
  },
  localization: {
    label: 'Localization Strings',
    groupId: 'world',
    group: 'World & Content',
    fileName: 'data/localization.json',
    description: 'Multi-language UI and dialogue string keys.',
    defaultRow: () => ({
      id: `str_${Date.now()}`,
      key: 'ui.new_key',
      context: 'UI / Dialogue',
      strings: { en: '', fr: '', ja: '' },
    }),
  },
};

/**
 * Converts `data/localization.json` rows into canonical `locales/<lang>.json` string maps
 * so Studio edits stay aligned with `LocalizationManager` and `SPRITZ_FORMAT.md`.
 * @param {string|Array<object>|object} serializedOrRows
 * @returns {Record<string, Record<string, string>>}
 */
export function extractLocaleTablesFromRows(serializedOrRows) {
  let parsed = serializedOrRows;
  if (typeof serializedOrRows === 'string') {
    try {
      parsed = JSON.parse(serializedOrRows);
    } catch {
      return {};
    }
  }
  const rows = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.localization)
      ? parsed.localization
      : [];
  const tables = {};
  for (const row of rows) {
    const key = row?.key || row?.id;
    if (!key || typeof key !== 'string') continue;
    const map = row?.strings || row?.translations || null;
    if (!map || typeof map !== 'object') continue;
    for (const [code, val] of Object.entries(map)) {
      if (typeof val !== 'string' || !val) continue;
      if (!tables[code]) tables[code] = {};
      tables[code][key] = val;
    }
  }
  return tables;
}

export const FIELD_LABELS = {
  id: 'ID',
  name: 'Display Name',
  title: 'Title',
  type: 'Value Type',
  defaultValue: 'Default Value',
  scope: 'Lifetime Scope',
  persistInSave: 'Persist in Save',
  category: 'Category',
  description: 'Description',
  linkedCutscene: 'Linked Cutscene',
  linkedScript: 'Linked Script',
  bindType: 'Binding Type',
  targetRef: 'Target Reference',
  requiredForCheckpoint: 'Required for Checkpoint',
  kind: 'Object Kind',
  spriteId: 'Sprite ID',
  modelPath: '3D Model Path',
  mapId: 'Map ID',
  defaultState: 'Default State',
  tags: 'Tags',
  script: 'Interaction Script',
  chapter: 'Chapter',
  unlockFlag: 'Unlock Flag',
  entryCutscene: 'Entry Cutscene',
  rewards: 'Rewards',
  stackable: 'Stackable',
  maxStack: 'Max Stack',
  shareable: 'BYOC Shareable',
  equipSlot: 'Equipment Slot',
  usable: 'Usable in Menu / Battle',
  stats: 'Stat Modifiers',
  baseStats: 'Base Stats',
  overlayLayer: 'Visual Overlay Layer',
  visualOverlay: 'Status Visual Overlay',
  vfxScript: 'VFX Timeline (.vfx.json)',
  cutawayScript: 'Cutscene Cutaway (.pxc)',
  slot: 'Overlay Slot',
  src: 'Texture / Asset Path',
  tint: 'Tint Color',
  rigProfileId: 'Rig Profile',
  mv: 'Move Range (MV)',
  jm: 'Jump Height (JM)',
  spCost: 'Resource Cost (SP)',
  element: 'Element / Tag',
  powerGrade: 'Power Grade',
  aoePattern: 'Target Pattern',
  durationType: 'Duration Unit',
  defaultDuration: 'Default Duration',
  maxStacks: 'Max Stacks',
  modifiers: 'Stat Modifiers',
  tickEffect: 'Per-Turn / Tick Effect',
  disposition: 'Base Disposition',
  key: 'String Key',
  context: 'Context',
  strings: 'Localized Text',
};

export const FIELD_ENUM_OPTIONS = {
  type: ['boolean', 'number', 'string', 'json'],
  scope: ['save', 'session', 'global'],
  bindType: ['flag', 'inventory', 'party', 'position', 'stat', 'custom'],
  aoePattern: ['single', 'radius', 'line', 'cone', 'ring', 'cross', 'all'],
  powerGrade: ['S', 'A', 'B', 'C', 'D', 'E'],
  durationType: ['turns', 'seconds', 'permanent'],
  kind: ['prop', 'chest', 'door', 'switch', 'npc', 'portal', 'trigger'],
};

export const CUSTOM_FIELD_TYPES = [
  { id: 'text', label: 'Text', initial: '' },
  { id: 'number', label: 'Number', initial: 0 },
  { id: 'boolean', label: 'Checkbox', initial: false },
  { id: 'tags', label: 'Tags List', initial: [] },
  { id: 'map', label: 'Key-Value Map', initial: {} },
];

export function humanizeField(field) {
  if (FIELD_LABELS[field]) return FIELD_LABELS[field];
  return String(field || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}

/**
 * @param {string} filePath - File path.
 * @param {*} initialData - Initial data.
 * @returns {string}
 */
export function detectTableKey(filePath, initialData) {
  const lower = String(filePath || '').toLowerCase();
  for (const key of Object.keys(TABLE_SCHEMAS)) {
    if (key === 'characters') continue;
    if (lower.includes(`/${key}.json`) || lower === `${key}.json`) {
      return key;
    }
  }
  const customMatch = lower.match(/(?:^|\/)data\/([a-z0-9_-]+)\.json$/i);
  if (customMatch && customMatch[1] !== 'character-schema') {
    return customMatch[1];
  }
  for (const key of Object.keys(TABLE_SCHEMAS)) {
    if (key === 'characters') continue;
    if (lower.includes(key)) return key;
  }
  if (initialData && typeof initialData === 'object' && !Array.isArray(initialData)) {
    for (const key of Object.keys(TABLE_SCHEMAS)) {
      if (Array.isArray(initialData[key])) return key;
    }
  }
  return 'flags';
}

/**
 * @param {{ field: string, value: any, onChange: Function, statKeys?: Array<any> }} props - Component props.
 * @returns {JSX.Element}
 */
