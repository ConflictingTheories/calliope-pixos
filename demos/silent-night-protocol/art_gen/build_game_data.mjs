#!/usr/bin/env node
/**
 * Upgraded Silent Night Protocol data & manifest builder.
 * Lives in art_gen/ so build-demos.mjs excludes it from the .pxz cartridge.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEMO = path.resolve(__dirname, '..');
const REPO = path.resolve(DEMO, '../..');

function writeJson(rel, obj) {
  const full = path.join(DEMO, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, JSON.stringify(obj, null, 2) + '\n');
}

function writeText(rel, txt) {
  const full = path.join(DEMO, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, txt);
}

// 1. Tileset bundle (41 unique hand-painted tiles across Rows 0-3)
fs.mkdirSync(path.join(DEMO, 'tilesets/silent_night'), { recursive: true });
const geoDest = path.join(DEMO, 'tilesets/silent_night/geometry.json');
const geoSrc = path.join(REPO, 'demos/yuletide-nocturne/tilesets/yuletide/geometry.json');
if (!fs.existsSync(geoDest) && fs.existsSync(geoSrc)) {
  fs.copyFileSync(geoSrc, geoDest);
}

writeJson('tilesets/silent_night/tileset.json', {
  name: 'silent_night',
  src: 'silent_night_tiles.png',
  sheetSize: [1024, 512],
  tileSize: 64,
  bgColor: [12, 16, 28],
  textures: {
    SNOW_DRIFT: [0, 0],
    SNOW_HOLLY: [1, 0],
    ICY_COBBLE: [2, 0],
    WORKSHOP_PARQUET: [3, 0],
    CLOCKWORK_GRATE: [4, 0],
    FROST_CLIFF: [5, 0],
    TIMBER_WALL: [6, 0],
    ICE_CAVERN_WALL: [7, 0],
    ICE_VAULT_FLOOR: [8, 0],
    WOOD_BRIDGE: [9, 0],
    STAIR_N: [10, 0],
    STAIR_S: [11, 0],
    STAIR_E: [12, 0],
    STAIR_W: [13, 0],
    SLEIGH_PAD: [14, 0],
    FESTIVE_RUG: [15, 0],
    AURORA_WATER_1: [1, 1],
    AURORA_WATER_2: [2, 1],
    AURORA_WATER_3: [3, 1],
    AURORA_WATER_4: [4, 1],
    HEARTH_FIRE_1: [5, 1],
    HEARTH_FIRE_2: [6, 1],
    HEARTH_FIRE_3: [7, 1],
    HEARTH_FIRE_4: [8, 1],
    BRASS_LANTERN_1: [9, 1],
    BRASS_LANTERN_2: [10, 1],
    BRASS_LANTERN_3: [11, 1],
    BRASS_LANTERN_4: [12, 1],
    CRYO_CRYSTAL_1: [13, 1],
    CRYO_CRYSTAL_2: [14, 1],
    CRYO_CRYSTAL_3: [15, 1],
    CRYO_CRYSTAL_4: [0, 2],
    SHADOW_ALCOVE: [1, 2],
    VENT_GRATE: [2, 2],
    STEEL_BULKHEAD: [3, 2],
    LIBRARY_SHELF_WALL: [4, 2],
    ASTROLABE_FLOOR: [5, 2],
    CRYO_VENT_TILE: [6, 2],
    LASER_EMITTER_PAD: [7, 2],
    SECURITY_FLOOR: [8, 2],
    SLEIGH_RUNWAY: [9, 2],
    ALERT_BEACON_1: [10, 2],
    ALERT_BEACON_2: [11, 2],
    ALERT_BEACON_3: [12, 2],
    ALERT_BEACON_4: [13, 2],
    VELVET_RUNNER: [14, 2],
    RED_BRICK_NOIR: [15, 2],
    SHOPFRONT_WINDOW: [0, 3],
    STONE_ARCH_WALL: [1, 3],
    WROUGHT_RAIL: [2, 3],
    CLOCKWORK_GEARS: [3, 3],
    COPPER_PIPES: [4, 3],
    STAINED_GLASS_WALL: [5, 3],
    VAULT_DOOR_WALL: [6, 3],
    HEARTH_MANTLE: [7, 3],
  },
  sideTextures: {
    SNOW_DRIFT: 'FROST_CLIFF',
    SNOW_HOLLY: 'FROST_CLIFF',
    ICY_COBBLE: 'FROST_CLIFF',
    SHADOW_ALCOVE: 'STEEL_BULKHEAD',
    WORKSHOP_PARQUET: 'TIMBER_WALL',
    CLOCKWORK_GRATE: 'STEEL_BULKHEAD',
    CLOCKWORK_GEARS: 'STEEL_BULKHEAD',
    VELVET_RUNNER: 'TIMBER_WALL',
    FESTIVE_RUG: 'LIBRARY_SHELF_WALL',
    ASTROLABE_FLOOR: 'STONE_ARCH_WALL',
    SECURITY_FLOOR: 'STEEL_BULKHEAD',
    ICE_VAULT_FLOOR: 'ICE_CAVERN_WALL',
    SLEIGH_RUNWAY: 'STEEL_BULKHEAD',
    SLEIGH_PAD: 'STONE_ARCH_WALL',
  },
  animations: {
    AURORA_WATER_1: { frames: ['AURORA_WATER_1', 'AURORA_WATER_2', 'AURORA_WATER_3', 'AURORA_WATER_4'], fps: 4 },
    HEARTH_FIRE_1: { frames: ['HEARTH_FIRE_1', 'HEARTH_FIRE_2', 'HEARTH_FIRE_3', 'HEARTH_FIRE_4'], fps: 6 },
    BRASS_LANTERN_1: { frames: ['BRASS_LANTERN_1', 'BRASS_LANTERN_2', 'BRASS_LANTERN_3', 'BRASS_LANTERN_4'], fps: 4 },
    CRYO_CRYSTAL_1: { frames: ['CRYO_CRYSTAL_1', 'CRYO_CRYSTAL_2', 'CRYO_CRYSTAL_3', 'CRYO_CRYSTAL_4'], fps: 4 },
    ALERT_BEACON_1: { frames: ['ALERT_BEACON_1', 'ALERT_BEACON_2', 'ALERT_BEACON_3', 'ALERT_BEACON_4'], fps: 5 },
  },
  emissive: {
    HEARTH_FIRE_1: 1.0,
    CRYO_CRYSTAL_1: 0.9,
    ALERT_BEACON_1: 1.0,
    SLEIGH_RUNWAY: 0.65,
    LASER_EMITTER_PAD: 0.85,
    BRASS_LANTERN_1: 0.82,
    ASTROLABE_FLOOR: 0.35,
    SHOPFRONT_WINDOW: 0.72,
    STAINED_GLASS_WALL: 0.68,
    HEARTH_MANTLE: 0.88,
  },
  tileLights: {
    ALERT_BEACON_1: { color: [1.0, 0.22, 0.24], range: 4.8, intensity: 1.25 },
    HEARTH_FIRE_1: { color: [1.0, 0.6, 0.26], range: 5.5, intensity: 1.4 },
    CRYO_CRYSTAL_1: { color: [0.42, 0.88, 1.0], range: 4.2, intensity: 1.1 },
  },
  wetness: {
    ICY_COBBLE: 0.42,
    ICE_VAULT_FLOOR: 0.38,
    FROST_CLIFF: 0.22,
    AURORA_WATER_1: 0.92,
    SECURITY_FLOOR: 0.28,
    SLEIGH_RUNWAY: 0.32,
  },
  reflectiveness: {
    ICY_COBBLE: 0.72,
    ICE_VAULT_FLOOR: 0.86,
    AURORA_WATER_1: 0.92,
    ASTROLABE_FLOOR: 0.58,
    SECURITY_FLOOR: 0.48,
    STAINED_GLASS_WALL: 0.65,
  },
  tileMetadata: {
    SNOW_DRIFT: { footstepSurface: 'snow', flags: { solid: false } },
    SNOW_HOLLY: { footstepSurface: 'snow', flags: { solid: false } },
    ICY_COBBLE: { footstepSurface: 'stone', flags: { solid: false } },
    WORKSHOP_PARQUET: { footstepSurface: 'wood', flags: { solid: false } },
    CLOCKWORK_GRATE: { footstepSurface: 'metal_grate', flags: { solid: false } },
    CLOCKWORK_GEARS: { footstepSurface: 'metal', flags: { solid: false } },
    SHADOW_ALCOVE: { footstepSurface: 'stone', flags: { solid: false, cover: true } },
    VENT_GRATE: { footstepSurface: 'metal_grate', flags: { solid: false } },
    VELVET_RUNNER: { footstepSurface: 'carpet', flags: { solid: false } },
    FESTIVE_RUG: { footstepSurface: 'carpet', flags: { solid: false } },
    ASTROLABE_FLOOR: { footstepSurface: 'stone', flags: { solid: false } },
    SECURITY_FLOOR: { footstepSurface: 'metal', flags: { solid: false } },
    ICE_VAULT_FLOOR: { footstepSurface: 'crystal', flags: { solid: false } },
    SLEIGH_RUNWAY: { footstepSurface: 'metal', flags: { solid: false } },
    SLEIGH_PAD: { footstepSurface: 'stone', flags: { solid: false } },
    WOOD_BRIDGE: { footstepSurface: 'wood', flags: { solid: false } },
    AURORA_WATER_1: { footstepSurface: 'water', flags: { water: true, solid: true } },
    FROST_CLIFF: { footstepSurface: 'stone', flags: { solid: true } },
    TIMBER_WALL: { footstepSurface: 'wood', flags: { solid: true } },
    STEEL_BULKHEAD: { footstepSurface: 'metal', flags: { solid: true } },
    LIBRARY_SHELF_WALL: { footstepSurface: 'wood', flags: { solid: true } },
    ICE_CAVERN_WALL: { footstepSurface: 'crystal', flags: { solid: true } },
    RED_BRICK_NOIR: { footstepSurface: 'stone', flags: { solid: true } },
    SHOPFRONT_WINDOW: { footstepSurface: 'stone', flags: { solid: true } },
    STONE_ARCH_WALL: { footstepSurface: 'stone', flags: { solid: true } },
    WROUGHT_RAIL: { footstepSurface: 'metal', flags: { solid: true } },
    COPPER_PIPES: { footstepSurface: 'metal', flags: { solid: true } },
    STAINED_GLASS_WALL: { footstepSurface: 'crystal', flags: { solid: true } },
    VAULT_DOOR_WALL: { footstepSurface: 'metal', flags: { solid: true } },
    HEARTH_MANTLE: { footstepSurface: 'stone', flags: { solid: true } },
    STAIR_N: { footstepSurface: 'stone', flags: { stairs: true } },
    STAIR_S: { footstepSurface: 'stone', flags: { stairs: true } },
    STAIR_E: { footstepSurface: 'stone', flags: { stairs: true } },
    STAIR_W: { footstepSurface: 'stone', flags: { stairs: true } },
  },
});

writeJson('tilesets/silent_night/tiles.json', {
  VOID: [],
  SNOW_DRIFT: ['FLAT', 'SNOW_DRIFT', 0],
  SNOW_HOLLY: ['FLAT', 'SNOW_HOLLY', 0],
  ICY_COBBLE: ['FLAT', 'ICY_COBBLE', 0],
  WORKSHOP_PARQUET: ['FLAT', 'WORKSHOP_PARQUET', 0],
  CLOCKWORK_GRATE: ['FLAT', 'CLOCKWORK_GRATE', 0],
  CLOCKWORK_GEARS: ['FLAT', 'CLOCKWORK_GEARS', 0],
  SHADOW_ALCOVE: ['FLAT', 'SHADOW_ALCOVE', 0],
  VENT_GRATE: ['FLAT', 'VENT_GRATE', 0],
  VELVET_RUNNER: ['FLAT', 'VELVET_RUNNER', 0],
  FESTIVE_RUG: ['FLAT', 'FESTIVE_RUG', 0],
  ASTROLABE_FLOOR: ['FLAT', 'ASTROLABE_FLOOR', 0],
  SECURITY_FLOOR: ['FLAT', 'SECURITY_FLOOR', 0],
  ICE_VAULT_FLOOR: ['FLAT', 'ICE_VAULT_FLOOR', 0],
  SLEIGH_RUNWAY: ['FLAT', 'SLEIGH_RUNWAY', 0],
  SLEIGH_PAD: ['FLAT', 'SLEIGH_PAD', 0],
  CRYO_VENT_TILE: ['FLAT', 'CRYO_VENT_TILE', 0],
  LASER_EMITTER_PAD: ['FLAT', 'LASER_EMITTER_PAD', 0],
  ALERT_BEACON: ['FLAT', 'ALERT_BEACON_1', 0],
  BRASS_LANTERN: ['FLAT', 'BRASS_LANTERN_1', 0],
  HEARTH_FIRE: ['FLAT_BLOCKED', 'HEARTH_FIRE_1', 0],
  CRYO_CRYSTAL: ['FLAT', 'CRYO_CRYSTAL_1', 0],
  WOOD_BRIDGE: ['BRIDGE_3D', 'WOOD_BRIDGE', 0],
  STAIR_N: ['STAIR_N_3D', 'STAIR_N', 0],
  STAIR_S: ['STAIR_S_3D', 'STAIR_S', 0],
  STAIR_E: ['STAIR_E_3D', 'STAIR_E', 0],
  STAIR_W: ['STAIR_W_3D', 'STAIR_W', 0],
  AURORA_WATER: ['FLAT_BLOCKED', 'AURORA_WATER_1', -0.25],
  FROST_WALL: ['WALL_3D', 'FROST_CLIFF', 0],
  TIMBER_WALL: ['WALL_3D', 'TIMBER_WALL', 0],
  STEEL_WALL: ['WALL_3D', 'STEEL_BULKHEAD', 0],
  LIBRARY_WALL: ['WALL_3D', 'LIBRARY_SHELF_WALL', 0],
  ICE_WALL: ['WALL_3D', 'ICE_CAVERN_WALL', 0],
  BRICK_WALL: ['WALL_3D', 'RED_BRICK_NOIR', 0],
  SHOP_WALL: ['WALL_3D', 'SHOPFRONT_WINDOW', 0],
  ARCH_WALL: ['WALL_3D', 'STONE_ARCH_WALL', 0],
  RAIL_WALL: ['WALL_3D', 'WROUGHT_RAIL', 0],
  PIPE_WALL: ['WALL_3D', 'COPPER_PIPES', 0],
  GLASS_WALL: ['WALL_3D', 'STAINED_GLASS_WALL', 0],
  VAULT_WALL: ['WALL_3D', 'VAULT_DOOR_WALL', 0],
  HEARTH_WALL: ['WALL_3D', 'HEARTH_MANTLE', 0],
});

// 2. 8-Directional Character Sprites
const DIRS_8 = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'];
function make8DirSprite(id, portrait, worldSize = [1.22, 1.62]) {
  const directions = {};
  const frames = {};
  DIRS_8.forEach((d, r) => {
    const row = [0, 96, 192, 288].map(x => [x, r * 128]);
    directions[d] = row;
    frames[d] = row;
  });
  return {
    type: id === 'holly' ? 'avatar' : 'npc',
    src: `sprites/${id}.png`,
    sheetSize: [384, 1024],
    tileSize: [96, 128],
    worldSize,
    defaultAnimation: 'idle',
    billboard: true,
    anchor: [0.5, 0.92],
    hotspotOffset: [0.5, 0.5, 0],
    drawOffset: { S: [0, 0, 0], W: [0, 0, 0], E: [0, 0, 0], N: [0, 0, 0] },
    directions,
    frames,
    animations: {
      idle: { frames: [0, 2], speed: 3, loop: true },
      walk: { frames: [0, 1, 2, 3], speed: 8, loop: true },
      sneak: { frames: [0, 1, 2, 3], speed: 5, loop: true },
      run: { frames: [0, 1, 2, 3], speed: 13, loop: true },
      dodge: { frames: [1, 3, 2, 0], speed: 16, loop: false },
      attack: { frames: [1, 2, 3, 0], speed: 16, loop: false },
      interact: { frames: [1, 2], speed: 8, loop: false },
      hit: { frames: [2, 0], speed: 12, loop: false },
      celebrate: { frames: [1, 2, 3, 0], speed: 8, loop: true },
    },
    rigProfile: {
      id: 'hd2d_96x128_8dir',
      cellSize: [96, 128],
      directions: 8,
      framesPerClip: 4,
      anchor: [0.5, 0.92],
    },
    portraitSrc: `portraits/${portrait}.png`,
    mirrorDiagonals: false,
  };
}

for (const [id, port, ws] of [
  ['holly', 'holly_neutral', [1.22, 1.62]],
  ['balthazar', 'balthazar_neutral', [1.22, 1.62]],
  ['seraphina', 'seraphina_neutral', [1.22, 1.64]],
  ['tinsel', 'tinsel_neutral', [1.14, 1.5]],
  ['pip', 'pip_neutral', [1.12, 1.48]],
  ['sentinel', 'sentinel_alert', [1.34, 1.82]],
  ['santa_claus', 'santa_neutral', [1.32, 1.72]],
  ['mrs_claus', 'mrs_claus_neutral', [1.2, 1.6]],
]) {
  writeJson(`sprites/${id}.json`, make8DirSprite(id, port, ws));
}

writeJson('sprites/krampus_prime.json', {
  type: 'npc',
  src: 'sprites/krampus_prime.png',
  sheetSize: [512, 512],
  tileSize: [128, 128],
  worldSize: [2.75, 2.75],
  defaultAnimation: 'idle',
  billboard: true,
  blocking: true,
  anchor: [0.5, 0.92],
  hotspotOffset: [0.5, 0.5, 0],
  portraitSrc: 'portraits/krampus_alert.png',
  frames: {
    S: [
      [0, 0], [128, 0], [256, 0], [384, 0],
      [0, 128], [128, 128], [256, 128], [384, 128],
      [0, 256], [128, 256], [256, 256], [384, 256],
      [0, 384], [128, 384], [256, 384], [384, 384],
    ],
  },
  animations: {
    idle: { frames: [0, 1, 2, 3], speed: 4, loop: true },
    charge: { frames: [4, 5, 6, 7], speed: 8, loop: true },
    attack: { frames: [8, 9, 10, 11], speed: 12, loop: false },
    stagger: { frames: [12, 13, 14, 15], speed: 10, loop: true },
  },
});

const propNames = [
  ['prop_clue', [0.64, 0.64], false],
  ['prop_rare_toy', [0.66, 0.66], false],
  ['prop_terminal', [0.80, 1.05], true],
  ['prop_vent', [0.86, 0.62], false],
  ['prop_pylon', [0.96, 1.50], true],
  ['prop_emp', [0.72, 0.86], false],
  ['prop_cryptex', [0.74, 0.88], true],
  ['prop_memorial', [0.85, 0.92], false],
  ['prop_lever', [0.72, 0.88], false],
  ['prop_locker', [0.86, 1.32], false],
  ['prop_dial', [0.76, 0.76], true],
  ['prop_fusebox', [0.76, 0.92], true],
];
for (const [id, ws, blocking] of propNames) {
  writeJson(`sprites/${id}.json`, {
    type: 'object',
    src: `sprites/${id}.png`,
    sheetSize: [192, 96],
    tileSize: [96, 96],
    worldSize: ws,
    defaultAnimation: 'idle',
    billboard: true,
    blocking,
    anchor: [0.5, 0.95],
    hotspotOffset: [0.5, 0.5, 0],
    frames: {
      S: [[0, 0], [96, 0]],
      W: [[0, 0], [96, 0]],
      E: [[0, 0], [96, 0]],
      N: [[0, 0], [96, 0]],
    },
    animations: {
      idle: { frames: [0], speed: 2, loop: true },
      pulse: { frames: [0, 1], speed: 3, loop: true },
      active: { frames: [1], speed: 1, loop: true },
    },
  });
}

// 3. Characters
const chars = [
  { id: 'holly', name: 'Inspector Holly Vance', title: 'Solstice Detective', classId: 'investigator', port: 'holly_neutral', hp: 100, sp: 100, atk: 28, def: 16, lck: 22 },
  { id: 'balthazar', name: 'Balthazar Cogsworth', title: 'Chief Engineer', classId: 'engineer', port: 'balthazar_neutral', hp: 110, sp: 70, atk: 24, def: 22, lck: 14 },
  { id: 'seraphina', name: 'Seraphina Frost', title: 'Head Archivist', classId: 'archivist', port: 'seraphina_neutral', hp: 90, sp: 120, atk: 22, def: 14, lck: 24 },
  { id: 'tinsel', name: 'Tinsel McJingle', title: 'Information Broker', classId: 'rogue', port: 'tinsel_neutral', hp: 85, sp: 90, atk: 20, def: 12, lck: 30 },
  { id: 'pip', name: 'Pip Bellwether', title: 'Express Station Witness', classId: 'courier', port: 'pip_neutral', hp: 75, sp: 60, atk: 12, def: 10, lck: 24 },
  { id: 'santa_claus', name: 'Nicholas Claus', title: 'Commander of the North Pole', classId: 'commander', port: 'santa_neutral', hp: 180, sp: 150, atk: 35, def: 30, lck: 35 },
  { id: 'mrs_claus', name: 'Evelyn Claus', title: 'Tactical Director', classId: 'tactician', port: 'mrs_claus_neutral', hp: 140, sp: 140, atk: 28, def: 24, lck: 28 },
];
for (const c of chars) {
  writeJson(`characters/${c.id}.json`, {
    id: c.id, name: c.name, title: c.title, classId: c.classId, level: 10, exp: 1200,
    sprite: `sprites/${c.id}.json`, portraitSrc: `textures/portraits/${c.port}.png`,
    stats: { hp: c.hp, sp: c.sp, atk: c.atk, def: c.def, lck: c.lck },
    tags: ['silent-night-protocol'],
  });
}

// 4. Data tables
writeJson('data/character-schema.json', {
  version: '1.0.0',
  stats: [
    { key: 'hp', label: 'Vitality', default: 100 },
    { key: 'sp', label: 'EMP Charge', default: 100 },
    { key: 'atk', label: 'Strike', default: 25 },
    { key: 'def', label: 'Resolve', default: 15 },
    { key: 'lck', label: 'Intuition', default: 20 },
  ],
});
writeJson('data/state-schema.json', { version: '1.0.0', namespaces: ['clues', 'toys', 'stealth', 'dials'] });
writeJson('data/outfits.json', [{ id: 'inspector_trench', name: 'Spruce Noir Trenchcoat', slot: 'body', portable: true }]);
writeJson('data/skills.json', [
  { id: 'emp_pulse', name: 'Candy-Cane EMP Disruptor', cost: 25, kind: 'gadget', description: 'Stuns Sentinels for 7s, blinds Spotlights for 8s, and overloads Krampus-Prime Shield Pylons.' },
  { id: 'jingle_decoy', name: 'Jingle-Bell Decoy', cost: 0, kind: 'stealth', description: 'Tosses a resonant brass bell forward to lure patrolling Sentinels within 7 tiles.' },
  { id: 'smoke_cloak', name: 'Frost-Smoke Cloak', cost: 20, kind: 'stealth', description: 'Deploys 4.5s of freezing mist that conceals Holly in plain sight.' },
  { id: 'dodge_roll', name: 'Tactical Dodge Roll', cost: 0, kind: 'action', description: 'Quick evasive roll with brief invulnerability frames.' },
  { id: 'noir_lens', name: 'Silver-Noir Forensic Lens', cost: 0, kind: 'detective', description: 'Shifts optics into high-contrast noir vision, highlighting clues and wiring.' },
]);
writeJson('data/items.json', [
  { id: 'starlight_badge', name: 'Starlight Detective Badge', category: 'key_item', persistInSave: true, shareable: true, tags: ['portable-pxa'], description: 'Awarded to Inspector Holly Vance for solving Operation Crimson Sleigh.' },
  { id: 'first_silver_bell', name: 'First Silver Bell', category: 'key_item', persistInSave: true, shareable: true, tags: ['portable-pxa'], description: 'Rings only for those who still believe. Travels inside your .pxa avatar.' },
  { id: 'emp_disruptor', name: 'Candy-Cane EMP Disruptor', category: 'gadget', persistInSave: true, description: 'Overloads holiday defense automatons, spotlights, and shield pylons.' },
  { id: 'vintage_toy', name: 'Rare Vintage Toy', category: 'collectable', stackable: true, maxStack: 6, description: 'Heirloom prototype toys recovered during the lockdown.' },
]);
writeJson('data/objects.json', propNames.map(([id]) => ({ id, label: id.replace(/^prop_/, '').replace(/_/g, ' ') })));
writeJson('data/flags.json', [
  'opening_seen', 'clue_watch', 'clue_ribbon', 'clue_wrench', 'clue_blueprint', 'clue_ledger', 'clue_manifest',
  'alibi_balthazar_cleared', 'alibi_shattered', 'fusebox_cut', 'workshop_unlocked', 'breakers_solved',
  'emp_acquired', 'dial_1_aligned', 'dial_2_aligned', 'dial_3_aligned', 'cryptex_solved',
  'node_1_hacked', 'node_2_hacked', 'node_3_hacked', 'boss_revealed', 'boss_defeated', 'santa_freed', 'miracle_seen',
].map(id => ({ id, type: 'boolean', default: false })));

writeJson('locales/en.json', {
  'hud.controls': 'WASD Move · Shift Sneak · Space Dodge · J Combo/Parry · H Cocoa · F EMP · Q Decoy · C Smoke · E Interact/KO · N Noir · X Board',
});
writeJson('universe.json', { universeId: 'pixospritz-festival', name: 'PixoSpritz Shared Universe', cartridgeId: 'silent-night-protocol', version: '1.0.0' });

function listRel(dirRel, extFilter) {
  const full = path.join(DEMO, dirRel);
  if (!fs.existsSync(full)) return [];
  const out = [];
  const walk = cur => {
    for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
      const p = path.join(cur, ent.name);
      if (ent.isDirectory()) walk(p);
      else if (!extFilter || extFilter.test(ent.name)) out.push(path.relative(DEMO, p).split(path.sep).join('/'));
    }
  };
  walk(full);
  return out.sort();
}

const manifest = {
  id: 'silent-night-protocol',
  title: 'Silent Night Protocol: Operation Crimson Sleigh',
  version: '6.0.0',
  format: 'spritz',
  kind: 'game',
  formatVersion: '1.2.0',
  genre: 'Holiday Noir Stealth-Detective Thriller',
  author: 'PixoSpritz',
  description:
    'Head Elf Barnaby is dead. Santa and Mrs. Claus have vanished. Progress from a peaceful Noir Investigation Plaza into guided stealth-combat inside the Grand Workshop, Marksman & Spotlight rotunda puzzles in the Solstice Archives, a staggered Cryo-Wave & Heavy Sentinel gauntlet in the Sub-Zero Ducts, and the 3-phase MK-X Krampus-Prime boss fight.',
  aestheticLineage: 'Da Vinci Code × Chinatown × Metal Gear Solid × Arthur Christmas × Die Hard × Sly Cooper',
  initialZones: ['aurora_plaza'],
  maps: ['aurora_plaza', 'grand_workshop', 'solstice_archives', 'subzero_ducts', 'sleigh_hangar', 'rooftop_helipad'],
  modes: ['noir_stealth'],
  tilesets: ['silent_night'],
  sprites: [
    'holly', 'balthazar', 'seraphina', 'tinsel', 'pip', 'sentinel', 'santa_claus', 'mrs_claus', 'krampus_prime',
  ],
  models: listRel('models', /\.obj$/i),
  textures: listRel('textures', /\.png$/i),
  audio: listRel('audio', /\.(ogg|wav|mp3)$/i),
  cutscenes: [
    'cutscenes/act1_opening.pxc',
    'cutscenes/act1_crime_deduction.pxc',
    'cutscenes/act2_balthazar_interrogation.pxc',
    'cutscenes/act3_seraphina_archives.pxc',
    'cutscenes/act3_cryptex_vault.pxc',
    'cutscenes/act4_krampus_reveal.pxc',
    'cutscenes/act4_victory.pxc',
    'cutscenes/act5_miracle.pxc',
  ],
  vfx: [
    'vfx/baton_slash.pxfx',
    'vfx/parry_spark.pxfx',
    'vfx/emp_burst.pxfx',
    'vfx/frost_smoke.pxfx',
    'vfx/noir_scan.pxfx',
    'vfx/alert_pulse.pxfx',
    'vfx/boss_shockwave.pxfx',
    'vfx/aurora_miracle.pxfx',
  ],
  characters: chars.map(c => `characters/${c.id}.json`),
  data: { items: 'data/items.json', skills: 'data/skills.json' },
  triggers: listRel('triggers', /\.pxs$/i),
  shadows: { enabled: true, softness: 0.65, resolution: 1024, bias: 0.0045, ambientOcclusion: 0.44, spriteShadowMode: 'directional' },
  postProcessing: {
    toneMap: { enabled: true, mode: 'aces', exposure: 1.06, contrast: 1.12, saturation: 1.05 },
    bloom: { enabled: true, threshold: 0.74, intensity: 0.36, radius: 1.8 },
    focalShift: { enabled: true, focusY: 0.5, focusRange: 0.44, blurAmount: 0.35, bokehBoost: 0.28 },
    vignette: { enabled: true, intensity: 0.36, softness: 0.68 },
  },
  theme: {
    preset: 'royal-velvet',
    panelBg: 'rgba(11, 15, 28, 0.94)',
    panelBorder: '#d99a36',
    accentColor: '#e8a849',
    textColor: '#f8fafc',
    mutedTextColor: '#cbd5e1',
    successColor: '#34d399',
  },
  settings: {
    resolution: [1280, 720], fullscreen: false, musicVolume: 0.78, sfxVolume: 0.9, language: 'en',
    movement: { mode: 'free-roam', basis: 'camera', diagonals: true, speed: 4.5 },
  },
  saveConfig: { enabled: true, slots: 3, autosave: true, autosaveInterval: 180, quicksave: true, includeFlags: true, includeInventory: true },
  byoc: {
    enabled: true, policy: 'unrestricted',
    allowedRigProfiles: ['hd2d_96x128_8dir', 'rig_96x128_4dir'],
    allowedUniverses: ['pixospritz-festival'],
    allowCrossWorldWardrobe: true, allowCrossWorldItems: true, allowCrossWorldSkills: true, allowCrossWorldStats: false,
  },
  hud: { showControlsHint: true, showZoneBanner: true, showPartyBar: false, showMinimap: true },
  menus: {
    start: {
      title: 'SILENT NIGHT PROTOCOL',
      subtitle: 'Operation Crimson Sleigh — Holiday Noir Stealth-Detective Thriller',
      items: [
        { label: 'Begin Investigation', action: 'new_game' },
        { label: 'Continue / Load Save', action: 'open_saves' },
        { label: 'Case Briefing & Controls', action: 'briefing' },
        { label: 'Trophies', action: 'open_trophies' },
        { label: 'Controls', action: 'open_controls' },
      ],
    },
    pause: { title: 'CASE DOSSIER', items: ['Resume', 'Trophies', 'Controls'] },
  },
  controls: {
    Move: 'WASD / Arrows',
    Sneak: 'Shift',
    Dodge: 'Space (Perfect Dodge Counter!)',
    'Combo / Parry': 'J (3-Hit Combo · Parry Telegraphs)',
    'Hot Cocoa Heal': 'H',
    'EMP Pulse': 'F',
    'Jingle Decoy': 'Q',
    'Frost-Smoke': 'C / K',
    'Interact / KO': 'E (Silent Takedown / Riposte)',
    'Noir Lens': 'N',
    Caseboard: 'X / Tab',
    Camera: '[ / ] · P',
  },
  trophies: [
    { id: 'silent_night_detective', title: 'North Pole Gumshoe', description: 'Collect all 6 forensic clues and shatter both alibis.' },
    { id: 'silent_night_ghost', title: 'Silent Night Ghost', description: 'Reach the Sleigh Hangar with zero full lockdowns.' },
    { id: 'silent_night_toymaker', title: 'Heirloom Rescuer', description: 'Recover all 6 named Rare Vintage Toys.' },
    { id: 'silent_night_cryptex', title: 'Master of the Solstice', description: 'Solve the Workshop Levers, Star-Seal Dials, and Solstice Cryptex.' },
    { id: 'silent_night_core_breaker', title: 'Krampus Unplugged', description: 'Defeat 3-phase MK-X Krampus-Prime.' },
    { id: 'silent_night_miracle', title: 'Operation Crimson Sleigh', description: 'Rescue Santa & Mrs. Claus and launch the Enchanted Sleigh.' },
  ],
  universe: { id: 'pixospritz-festival', name: 'PixoSpritz Shared Universe' },
  modding: { allowMods: true },
  locales: ['en'],
  defaultLocale: 'en',
  packs: [
    { id: 'explore-kit', version: '1.1.0', enabled: true, params: { speed: 0.11, interactRadius: 2.1 } },
    { id: 'quest-journal', version: '1.1.0', enabled: true, params: { showToasts: true, hudAnchor: 'top-right' } },
    { id: 'detective-puzzle-kit', version: '1.1.0', enabled: true },
  ],
};

writeJson('manifest.json', manifest);
writeText('README.md', `# Silent Night Protocol: Operation Crimson Sleigh\n\nFinished 6-zone 2.5HD holiday noir stealth-detective thriller with hand-painted tiles, oil/gouache portraits, Nano Banana 8-dir sprites, 41+ curated 3D models, 6 unique music tracks, wall-occluded stealth AI, 4-gadget kit, Star-Seal & Cryptex puzzles, and a 3-phase MK-X Krampus-Prime boss fight.\n`);
console.log(`[build_game_data] OK — ${manifest.models.length} models, ${manifest.textures.length} textures, ${manifest.audio.length} audio, ${manifest.triggers.length} triggers`);
