#!/usr/bin/env node
/**
 * Traverse Town — The World Between (PixoSpritz 2.5HD Diorama Showcase)
 * Builds flagship-scale open 2.5HD diorama maps (matching Emberfall Haven's
 * verified OBJ scaling, dramatic twilight lantern lighting, reflective puddles,
 * and multi-tier terraces), 12 8-directional chibi sprites, 8 watercolor portraits,
 * 6 SpritzCut 2.0 cutscenes (including Riku & Kairi cameos), 4 Heartless enemy
 * types, 5 zones (including Alleyway & Secret Waterway), and manifest.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;

function writeJson(relPath, obj) {
  const full = path.join(ROOT, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, JSON.stringify(obj, null, 2) + '\n', 'utf8');
}

function writeText(relPath, text) {
  const full = path.join(ROOT, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, text.trimStart() + '\n', 'utf8');
}

// ============================================================================
// 1. TILESET: traverse_town
// ============================================================================
writeJson('tilesets/traverse_town/tileset.json', {
  name: 'traverse_town',
  src: 'traverse_town_tiles.png',
  sheetSize: [512, 512],
  tileSize: 64,
  bgColor: [14, 18, 34],
  textures: {
    COBBLE: [0, 0],
    COBBLE_LANTERN: [1, 0],
    PLAZA_STAR: [2, 0],
    CAFE_TILE: [3, 0],
    BRICK_WALL: [4, 0],
    SHOP_WALL: [5, 0],
    ARCH_WALL: [6, 0],
    IRON_CURB: [7, 0],
    FLOWERBED: [0, 1],
    KEYHOLE_SEAL: [1, 1],
    WOOD_DECK: [2, 1],
    STAIR_N: [3, 1],
    STAIR_S: [4, 1],
    STAIR_E: [5, 1],
    STAIR_W: [6, 1],
    GIZMO_PLAZA: [7, 1],
    WATER_1: [0, 2],
    WATER_2: [1, 2],
    WATER_3: [2, 2],
    WATER_4: [3, 2],
    DARK_COBBLE: [4, 2],
    GLOW_PAD: [5, 2],
  },
  sideTextures: {
    COBBLE: 'BRICK_WALL',
    COBBLE_LANTERN: 'BRICK_WALL',
    PLAZA_STAR: 'ARCH_WALL',
    CAFE_TILE: 'BRICK_WALL',
    FLOWERBED: 'IRON_CURB',
    KEYHOLE_SEAL: 'ARCH_WALL',
    WOOD_DECK: 'IRON_CURB',
    GIZMO_PLAZA: 'ARCH_WALL',
    DARK_COBBLE: 'BRICK_WALL',
    GLOW_PAD: 'ARCH_WALL',
    STAIR_N: 'ARCH_WALL',
    STAIR_S: 'ARCH_WALL',
    STAIR_E: 'ARCH_WALL',
    STAIR_W: 'ARCH_WALL',
  },
  animations: {
    WATER_1: {
      frames: ['WATER_1', 'WATER_2', 'WATER_3', 'WATER_4'],
      fps: 5,
    },
  },
  emissive: {
    KEYHOLE_SEAL: 0.16,
    GLOW_PAD: 0.18,
    COBBLE_LANTERN: 0.06,
  },
  tileLights: {},
  tileEmitters: {
    WATER_1: {
      preset: 'fountain',
      rate: 1.5,
    },
  },
  tileMetadata: {
    COBBLE: { flags: { solid: false } },
    COBBLE_LANTERN: { flags: { solid: false } },
    PLAZA_STAR: { flags: { solid: false } },
    CAFE_TILE: { flags: { solid: false } },
    WOOD_DECK: { flags: { solid: false } },
    GIZMO_PLAZA: { flags: { solid: false } },
    DARK_COBBLE: { flags: { solid: false } },
    KEYHOLE_SEAL: { flags: { solid: false } },
    GLOW_PAD: { flags: { solid: false } },
    FLOWERBED: { flags: { solid: false } },
    WATER_1: { flags: { water: true, solid: true } },
    STAIR_N: { flags: { stairs: true } },
    STAIR_S: { flags: { stairs: true } },
    STAIR_E: { flags: { stairs: true } },
    STAIR_W: { flags: { stairs: true } },
  },
});

writeJson('tilesets/traverse_town/tiles.json', {
  COBBLE: ['FLAT', 'COBBLE', 0],
  COBBLE_LANTERN: ['FLAT', 'COBBLE_LANTERN', 0],
  PLAZA_STAR: ['FLAT', 'PLAZA_STAR', 0],
  CAFE_TILE: ['FLAT', 'CAFE_TILE', 0],
  WOOD_DECK: ['FLAT', 'WOOD_DECK', 0],
  GIZMO_PLAZA: ['FLAT', 'GIZMO_PLAZA', 0],
  DARK_COBBLE: ['FLAT', 'DARK_COBBLE', 0],
  KEYHOLE_SEAL: ['FLAT', 'KEYHOLE_SEAL', 0],
  GLOW_PAD: ['FLAT', 'GLOW_PAD', 0],
  FLOWERBED: ['FLAT', 'FLOWERBED', 0],
  WATER_1: ['FLAT_BLOCKED', 'WATER_1', -0.25],
  STAIR_N: ['STAIR_N_3D', 'STAIR_N', 0],
  STAIR_S: ['STAIR_S_3D', 'STAIR_S', 0],
  STAIR_E: ['STAIR_E_3D', 'STAIR_E', 0],
  STAIR_W: ['STAIR_W_3D', 'STAIR_W', 0],
});

// ============================================================================
// 2. SPRITES (12 8-directional 2.5HD chibi sheets + interactive props)
// ============================================================================
function make8DirSprite({ id, type = 'npc', worldSize = [1.15, 1.55], portrait = true, blocking = true }) {
  const dirs = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'];
  const dirMap = {};
  dirs.forEach((d, r) => {
    dirMap[d] = [
      [0, r * 128],
      [96, r * 128],
      [192, r * 128],
      [288, r * 128],
    ];
  });
  const spec = {
    type,
    src: `sprites/${id}.png`,
    sheetSize: [384, 1024],
    tileSize: [96, 128],
    worldSize,
    defaultAnimation: 'idle',
    billboard: true,
    blocking,
    anchor: [0.5, 0.92],
    hotspotOffset: [0.5, 0.5, 0],
    drawOffset: { S: [0, 0, 0], W: [0, 0, 0], E: [0, 0, 0], N: [0, 0, 0] },
    directions: dirMap,
    frames: dirMap,
    animations: {
      idle: { frames: [0, 2], speed: 2.2, loop: true },
      walk: { frames: [0, 1, 2, 3], speed: 8, loop: true },
      attack: { frames: [1, 2, 3, 0], speed: 12, loop: false },
      skill: { frames: [1, 2, 3, 0], speed: 10, loop: false },
      hit: { frames: [1, 2], speed: 8, loop: false },
    },
    mirrorDiagonals: false,
    rigProfile: {
      id: 'hd2d_96x128_8dir',
      cellSize: [96, 128],
      directions: 8,
      framesPerClip: 4,
      anchor: [0.5, 0.92],
    },
  };
  if (portrait) spec.portraitSrc = `portraits/${id}.png`;
  return spec;
}

function makePropSprite({ id, worldSize = [1.0, 1.35], blocking = true }) {
  const single = [[0, 0]];
  return {
    type: 'object',
    src: `sprites/${id}.png`,
    sheetSize: [96, 128],
    tileSize: [96, 128],
    worldSize,
    defaultAnimation: 'idle',
    billboard: true,
    blocking,
    anchor: [0.5, 0.92],
    hotspotOffset: [0.5, 0.5, 0],
    drawOffset: { S: [0, 0, 0], W: [0, 0, 0], E: [0, 0, 0], N: [0, 0, 0] },
    frames: {
      S: single, SW: single, W: single, NW: single,
      N: single, NE: single, E: single, SE: single,
    },
    animations: {
      idle: { frames: [0], speed: 2, loop: true },
    },
  };
}

const CHAR_SPRITES = [
  { id: 'sora', type: 'avatar', worldSize: [1.15, 1.55], portrait: true, blocking: true },
  { id: 'donald', type: 'npc', worldSize: [1.02, 1.38], portrait: true, blocking: false },
  { id: 'goofy', type: 'npc', worldSize: [1.22, 1.68], portrait: true, blocking: false },
  { id: 'riku', type: 'npc', worldSize: [1.2, 1.62], portrait: true, blocking: true },
  { id: 'kairi', type: 'npc', worldSize: [1.12, 1.52], portrait: true, blocking: false },
  { id: 'leon', type: 'npc', worldSize: [1.18, 1.6], portrait: true, blocking: true },
  { id: 'aerith', type: 'npc', worldSize: [1.12, 1.52], portrait: true, blocking: true },
  { id: 'cid', type: 'npc', worldSize: [1.18, 1.58], portrait: true, blocking: true },
  { id: 'shadow', type: 'monster', worldSize: [0.95, 1.22], portrait: false, blocking: false },
  { id: 'soldier', type: 'monster', worldSize: [1.15, 1.52], portrait: false, blocking: false },
  { id: 'red_nocturne', type: 'monster', worldSize: [0.98, 1.32], portrait: false, blocking: false },
  { id: 'guard_armor', type: 'monster', worldSize: [1.75, 2.25], portrait: true, blocking: true },
];
for (const c of CHAR_SPRITES) {
  writeJson(`sprites/${c.id}.json`, make8DirSprite(c));
}

const PROP_SPRITES = [
  { id: 'prop_postbox', worldSize: [0.95, 1.35], blocking: true },
  { id: 'trinity_blue', worldSize: [1.15, 1.15], blocking: false },
  { id: 'gizmo_bell', worldSize: [1.35, 1.85], blocking: true },
  { id: 'save_point', worldSize: [1.3, 1.3], blocking: false },
  { id: 'prop_streetlamp', worldSize: [1.15, 2.05], blocking: true },
  { id: 'zone_portal', worldSize: [1.35, 1.75], blocking: false },
  { id: 'prop_cafe_table', worldSize: [1.25, 1.35], blocking: true },
  { id: 'treasure_chest', worldSize: [0.95, 1.1], blocking: true },
];
for (const p of PROP_SPRITES) {
  writeJson(`sprites/${p.id}.json`, makePropSprite(p));
}

// ============================================================================
// 3. CHARACTERS & RPG DATABASE
// ============================================================================
writeJson('characters/sora.json', {
  id: 'sora',
  name: 'Sora',
  classId: 'keyblade_wielder',
  outfitId: 'destiny_hoodie',
  sprite: 'sprites/sora.json',
  portraitSrc: 'textures/portraits/sora.png',
  skills: ['keyblade_combo', 'sonic_blade', 'fire', 'blizzard', 'cure', 'trinity_limit'],
});
writeJson('characters/donald.json', {
  id: 'donald',
  name: 'Donald',
  classId: 'royal_court_mage',
  outfitId: 'court_mage_coat',
  sprite: 'sprites/donald.json',
  portraitSrc: 'textures/portraits/donald.png',
  skills: ['firaga', 'blizzara', 'thundara', 'curaga'],
});
writeJson('characters/goofy.json', {
  id: 'goofy',
  name: 'Goofy',
  classId: 'royal_knight_captain',
  outfitId: 'knight_captain_vest',
  sprite: 'sprites/goofy.json',
  portraitSrc: 'textures/portraits/goofy.png',
  skills: ['goofy_tornado', 'mp_gift', 'shield_wall'],
});
writeJson('characters/riku.json', {
  id: 'riku',
  name: 'Riku',
  classId: 'island_rival',
  outfitId: 'destiny_vest',
  sprite: 'sprites/riku.json',
  portraitSrc: 'textures/portraits/riku.png',
  skills: ['keyblade_combo'],
});
writeJson('characters/kairi.json', {
  id: 'kairi',
  name: 'Kairi',
  classId: 'princess_of_heart',
  outfitId: 'island_dress',
  sprite: 'sprites/kairi.json',
  portraitSrc: 'textures/portraits/kairi.png',
  skills: ['cure'],
});
writeJson('characters/leon.json', {
  id: 'leon',
  name: 'Leon',
  classId: 'gunblade_guardian',
  outfitId: 'traverse_jacket',
  sprite: 'sprites/leon.json',
  portraitSrc: 'textures/portraits/leon.png',
  skills: ['keyblade_combo'],
});

writeJson('data/classes.json', [
  { id: 'keyblade_wielder', name: 'Keyblade Wielder', hp: 420, mp: 90, atk: 44, def: 30, mag: 34, spd: 38 },
  { id: 'royal_court_mage', name: 'Royal Court Mage', hp: 310, mp: 140, atk: 24, def: 22, mag: 54, spd: 34 },
  { id: 'royal_knight_captain', name: 'Royal Knight Captain', hp: 510, mp: 75, atk: 40, def: 48, mag: 18, spd: 30 },
  { id: 'island_rival', name: 'Seeker of Horizons', hp: 460, mp: 85, atk: 48, def: 34, mag: 32, spd: 40 },
  { id: 'princess_of_heart', name: 'Light of the Islands', hp: 340, mp: 130, atk: 22, def: 26, mag: 50, spd: 36 },
  { id: 'gunblade_guardian', name: 'Twilight Guardian', hp: 490, mp: 85, atk: 48, def: 36, mag: 32, spd: 36 },
]);

writeJson('data/skills.json', [
  { id: 'keyblade_combo', name: 'Keyblade Combo', mpCost: 0, power: 130, element: 'light', description: 'Three-hit Kingdom Key combo.' },
  { id: 'sonic_blade', name: 'Sonic Blade', mpCost: 18, power: 245, element: 'light', vfx: 'vfx/sonic_blade.vfx.json', description: 'Blinding high-speed Keyblade lunge.' },
  { id: 'trinity_limit', name: 'Trinity Limit', mpCost: 28, power: 420, element: 'starlight', vfx: 'vfx/trinity_limit.vfx.json', description: 'Sora, Donald, and Goofy unite in a burst of starlight!' },
  { id: 'fire', name: 'Fire', mpCost: 10, power: 155, element: 'fire', description: 'Hurls a homing ring of twilight flame.' },
  { id: 'blizzard', name: 'Blizzard', mpCost: 10, power: 165, element: 'ice', description: 'Shoots frost crystals (super effective on Red Nocturnes!).' },
  { id: 'cure', name: 'Cure', mpCost: 12, power: 210, element: 'heal', description: 'Warm floral light restores HP.' },
  { id: 'firaga', name: 'Firaga Burst', mpCost: 18, power: 245, element: 'fire', description: 'Donald unleashes a blazing sphere of fire.' },
  { id: 'blizzara', name: 'Blizzara', mpCost: 16, power: 235, element: 'ice', description: 'Volley of crystalline frost shards.' },
  { id: 'thundara', name: 'Thundara', mpCost: 20, power: 265, element: 'lightning', description: 'Calls twin twilight lightning bolts from the stars.' },
  { id: 'curaga', name: 'Curaga', mpCost: 22, power: 260, element: 'heal', description: 'Restores the entire party when Donald remembers to heal!' },
  { id: 'goofy_tornado', name: 'Goofy Tornado', mpCost: 14, power: 225, element: 'physical', description: 'Spinning shield cyclone that batters Heartless.' },
  { id: 'mp_gift', name: 'MP Gift', mpCost: 12, power: 0, element: 'support', description: 'Goofy shares his spirit, restoring +35 MP to Sora & Donald.' },
  { id: 'shield_wall', name: 'Knight Shield Wall', mpCost: 14, power: 0, element: 'support', description: 'Halves incoming Heartless damage for 2 turns.' },
]);

writeJson('data/items.json', [
  { id: 'potion', name: 'Potion', type: 'consumable', hpRestore: 200, description: 'Restores 200 HP to the active hero.' },
  { id: 'ether', name: 'Ether', type: 'consumable', mpRestore: 45, description: 'Restores 45 MP with shimmering stardust.' },
  { id: 'postcard', name: 'Traverse Postcard', type: 'key', description: 'Mail at the red Postbox in First District for rare gifts.' },
  { id: 'brave_warrior', name: 'Brave Warrior Charm', type: 'accessory', atkBonus: 12, description: 'Cid’s finest Traverse Town charm (+30 Keyblade DMG).' },
  { id: 'oathkeeper_charm', name: 'Wayfinder Promise', type: 'accessory', atkBonus: 25, description: 'Kairi’s warm light (+25 DMG & +20 Max MP).' },
]);

writeJson('data/statuses.json', [
  { id: 'shield_wall', name: 'Shield Wall', duration: 2, damageMultiplier: 0.55 },
  { id: 'staggered', name: 'Armor Staggered', duration: 1, defenseMultiplier: 0.75 },
]);

writeJson('data/outfits.json', [
  { id: 'destiny_hoodie', name: 'Twilight Traveler Jacket', characterId: 'sora' },
  { id: 'court_mage_coat', name: 'Royal Court Mage Coat', characterId: 'donald' },
  { id: 'knight_captain_vest', name: 'Royal Knight Tunic', characterId: 'goofy' },
  { id: 'destiny_vest', name: 'Island Rival Vest', characterId: 'riku' },
  { id: 'island_dress', name: 'Destiny Island Dress', characterId: 'kairi' },
  { id: 'traverse_jacket', name: 'Fur-Collared Guardian Coat', characterId: 'leon' },
]);

writeJson('data/stages.json', [
  { id: 'first_district', name: 'First District', order: 1 },
  { id: 'second_district', name: 'Second District', order: 2 },
  { id: 'third_district', name: 'Third District', order: 3 },
  { id: 'secret_waterway', name: 'Alleyway & Secret Waterway', order: 4 },
  { id: 'battle_arena', name: 'Twilight Plaza (Battle)', order: 5 },
]);

// ============================================================================
// 4. VFX TIMELINES
// ============================================================================
writeJson('vfx/sonic_blade.vfx.json', {
  id: 'sonic_blade',
  name: 'Sora — Sonic Blade',
  sprite: 'sprites/sora.json',
  color: '#fbbf24',
  particles: 44,
  durationMs: 1050,
  tracks: [
    { id: 'sb1', timeMs: 0, command: '@camera', args: 'zoom [distance=9.2] [pitch=20] [duration=220]' },
    { id: 'sb2', timeMs: 140, command: '@sprite', args: 'avatar anim [name=attack]' },
    { id: 'sb3', timeMs: 280, command: '@vfx', args: 'sparks [x=7] [y=5] [z=1] [count=44]' },
    { id: 'sb4', timeMs: 420, command: '@hitstop', args: '110' },
  ],
});

writeJson('vfx/trinity_limit.vfx.json', {
  id: 'trinity_limit',
  name: 'Sora, Donald & Goofy — Trinity Limit',
  sprite: 'sprites/sora.json',
  color: '#38bdf8',
  particles: 72,
  durationMs: 1350,
  tracks: [
    { id: 'tl1', timeMs: 0, command: '@camera', args: 'zoom [distance=8.5] [pitch=24] [duration=280]' },
    { id: 'tl2', timeMs: 220, command: '@vfx', args: 'starburst [x=7] [y=5] [z=1.2] [count=72]' },
    { id: 'tl3', timeMs: 520, command: '@hitstop', args: '140' },
  ],
});

writeJson('vfx/keyhole_seal.vfx.json', {
  id: 'keyhole_seal',
  name: 'Keyhole of Traverse Town — Seal of Light',
  sprite: 'sprites/sora.json',
  color: '#fde047',
  particles: 96,
  durationMs: 1600,
  tracks: [
    { id: 'kh1', timeMs: 0, command: '@camera', args: 'zoom [distance=8.2] [pitch=22] [duration=350]' },
    { id: 'kh2', timeMs: 300, command: '@vfx', args: 'starburst [x=9] [y=3] [z=2.4] [count=96]' },
    { id: 'kh3', timeMs: 850, command: '@effect', args: 'shake 260' },
  ],
});

// ============================================================================
// 5. FLAGSHIP 2.5HD DIORAMA MAPS (Emberfall Haven-calibrated OBJ scales!)
// ============================================================================
const SOLID_TILES = new Set(['WATER_1']);

function buildGrid(w, h, fillTile = 'COBBLE', fillHeight = 1.0) {
  const cells = Array.from({ length: h }, () => Array(w).fill(fillTile));
  const heights = Array.from({ length: h }, () => Array(w).fill(fillHeight));
  return { cells, heights };
}

function finalizeMapGrid(dir, { cells, heights }, blockedCoords = []) {
  const h = cells.length;
  const w = cells[0].length;
  const blockedSet = new Set(blockedCoords.map(([x, y]) => `${x},${y}`));
  const attributes = Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, (_, x) => ({
      walkable: !SOLID_TILES.has(cells[y][x]) && !blockedSet.has(`${x},${y}`),
    }))
  );
  writeJson(`maps/${dir}/cells.json`, cells);
  writeJson(`maps/${dir}/heights.json`, heights);
  writeJson(`maps/${dir}/attributes.json`, attributes);
}

// Rich Emberfall-calibrated eternal twilight atmosphere & post-processing
const TWILIGHT_ATMOSPHERE = {
  sunDirection: [-0.26, 0.56, 0.78],
  sunColor: [0.38, 0.52, 0.88],
  sunIntensity: 0.24,
  skyAmbient: [0.18, 0.22, 0.36],
  groundAmbient: [0.06, 0.07, 0.12],
  fogColor: [0.08, 0.11, 0.21],
  fogDensity: 0.0075,
  fogNear: 44,
  fogFar: 118,
  fogHeightFalloff: 0.2,
  rimLightColor: [0.52, 0.68, 1.0],
  rimLightStrength: 0.38,
  bounceStrength: 0.14,
  wetness: 0.0,
  windStrength: 0.24,
  windDirection: [1, 0.35],
  shadows: { enabled: true, softness: 0.55, bias: 0.0045, resolution: 1024 },
};

const TWILIGHT_POST = {
  bloom: { enabled: true, threshold: 0.92, intensity: 0.10, radius: 1.2 },
  ssao: { enabled: true, intensity: 0.46, radius: 2.2, bias: 0.08, maxDistance: 4.5 },
  toneMap: { enabled: true, mode: 'aces', exposure: 1.08, contrast: 1.22, saturation: 1.2 },
  vignette: { enabled: true, intensity: 0.18, softness: 0.72 },
};

function lampPool(id, x, y, z = 2.8, range = 5.8, intensity = 1.25) {
  return {
    id,
    pos: [x, y, z],
    color: [1.0, 0.56, 0.1],
    range,
    intensity,
    scatteringCoefficients: [0.0, 0.0, 0.0],
    flicker: { speed: 0.12, amount: 0.06 },
  };
}

function warmWindow(id, x, y, z = 3.6, range = 6.2, intensity = 1.15) {
  return { id, pos: [x, y, z], color: [1.0, 0.58, 0.12], range, intensity, scatteringCoefficients: [0.0, 0.0, 0.0] };
}

// --- MAP 1: FIRST DISTRICT (18x18 Open 2.5HD Diorama) ---
{
  const W = 18, H = 18;
  const g = buildGrid(W, H, 'COBBLE', 1.0);
  const blocked = [];

  // North elevated gateway terrace (y=0..4, height=2.0) — cottages & grand stone arch!
  for (let y = 0; y <= 4; y++) {
    for (let x = 0; x < W; x++) {
      g.heights[y][x] = 2.0;
      g.cells[y][x] = (x >= 7 && x <= 10) ? 'COBBLE_LANTERN' : 'COBBLE';
    }
  }
  // Stairs up to North Gateway Terrace (y=5, x=7..10)
  for (let x = 7; x <= 10; x++) {
    g.cells[5][x] = 'STAIR_N';
    g.heights[5][x] = 1.45;
  }
  // Flowerbeds along terrace edge
  for (const x of [4, 5, 6, 11, 12, 13]) g.cells[5][x] = 'FLOWERBED';

  // West Elevated Accessory Shop Terrace (x=0..4, y=6..14, height=1.6)
  for (let y = 6; y <= 14; y++) {
    for (let x = 0; x <= 4; x++) {
      g.heights[y][x] = 1.6;
      g.cells[y][x] = (y >= 8 && y <= 12) ? 'WOOD_DECK' : 'COBBLE_LANTERN';
    }
  }
  for (const y of [9, 10, 11]) {
    g.cells[y][5] = 'STAIR_W';
    g.heights[y][5] = 1.3;
  }

  // East Outdoor Twilight Cafe Courtyard (x=13..16, y=7..13, height=1.0)
  for (let y = 7; y <= 13; y++) {
    for (let x = 13; x <= 16; x++) {
      g.cells[y][x] = 'CAFE_TILE';
    }
  }

  // Central Starlight Cobble Medallion (x=8..9, y=10..11)
  g.cells[10][8] = 'PLAZA_STAR';
  g.cells[10][9] = 'PLAZA_STAR';
  g.cells[11][8] = 'PLAZA_STAR';
  g.cells[11][9] = 'PLAZA_STAR';
  for (let y = 6; y <= 15; y++) {
    if (g.cells[y][8] === 'COBBLE') g.cells[y][8] = 'COBBLE_LANTERN';
    if (g.cells[y][9] === 'COBBLE') g.cells[y][9] = 'COBBLE_LANTERN';
  }

  // Portal glow pads
  g.cells[2][8] = 'GLOW_PAD';
  g.cells[2][9] = 'GLOW_PAD';
  g.cells[6][16] = 'GLOW_PAD';
  g.cells[15][15] = 'GLOW_PAD';

  // Perimeter water canal along south-east / south-west diorama edge for depth
  for (let x = 0; x < W; x++) {
    if (x < 3 || x > 16) {
      g.cells[17][x] = 'WATER_1';
      g.heights[17][x] = 0.15;
    }
  }

  // Block building footprints so player doesn't clip through cottages/tower
  for (let y = 0; y <= 2; y++) {
    for (const x of [0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17]) blocked.push([x, y]);
  }
  for (let y = 6; y <= 11; y++) blocked.push([0, y], [1, y]);

  finalizeMapGrid('first_district', g, blocked);
  writeJson('maps/first_district/map.json', {
    name: 'Traverse Town — First District',
    mode: 'explore',
    tileset: 'traverse_town',
    bounds: [0, 0, W, H],
    voidZ: -0.75,
    skyboxTexture: 'textures/skybox_twilight.png',
    audioSrc: 'audio/music/bgm_traverse_town.wav',
    atmosphere: TWILIGHT_ATMOSPHERE,
    postProcessing: TWILIGHT_POST,
    objects: [
      // Towering North-West Clock/Lantern Spire (Emberfall scale: 7.2!)
      { id: 'd1_lantern_spire', type: 'diorama-lantern-tower', pos: [2.4, 2.2, 2.0], scale: [7.2, 7.2, 7.2], emissiveStrength: 0.75, contactFootprint: [0.35, 0.35] },
      // Monumental North Stone Archway to Second District (scale: 4.0!)
      { id: 'd1_north_arch', type: 'diorama-stone-arch', pos: [8.8, 2.1, 2.0], scale: [4.0, 4.0, 4.0], blocking: false, contactMode: 'none' },
      // Warm-lit European Shopfronts & Cottages (scale: 3.8..4.0!)
      { id: 'd1_cottage_nw', type: 'diorama-cottage-mid', pos: [5.4, 1.4, 2.0], scale: [3.8, 3.8, 3.8], emissiveStrength: 0.75, contactFootprint: [0.42, 0.24] },
      { id: 'd1_cottage_ne', type: 'diorama-cottage-slate', pos: [13.2, 1.6, 2.0], scale: [4.0, 4.0, 4.0], emissiveStrength: 0.75, contactFootprint: [0.42, 0.24] },
      { id: 'd1_accessory_shop', type: 'diorama-cottage-thatch', pos: [1.3, 8.6, 1.6], rotation: [0, 90, 0], scale: [3.7, 3.7, 3.7], emissiveStrength: 0.75, contactFootprint: [0.35, 0.42] },
      { id: 'd1_accessory_stall', type: 'diorama-stall', pos: [3.2, 8.6, 1.6], rotation: [0, 90, 0], scale: [1.3, 1.3, 1.3], contactFootprint: [0.65, 0.55] },
      { id: 'd1_cafe_cottage', type: 'diorama-cottage-mid', pos: [16.5, 3.8, 2.0], rotation: [0, -90, 0], scale: [3.6, 3.6, 3.6], emissiveStrength: 0.75, contactFootprint: [0.35, 0.35] },
      // Full-scale 3D Wrought-Iron Gas Streetlamps (scale: 2.45!)
      { id: 'd1_lamp_nw', type: 'diorama-streetlamp', pos: [6.5, 7.6, 1.0], scale: [2.45, 2.45, 2.45], emissiveStrength: 0.75, contactFootprint: [0.16, 0.16] },
      { id: 'd1_lamp_ne', type: 'diorama-streetlamp', pos: [11.6, 7.6, 1.0], scale: [2.45, 2.45, 2.45], emissiveStrength: 0.75, contactFootprint: [0.16, 0.16] },
      { id: 'd1_lamp_sw', type: 'diorama-streetlamp', pos: [6.5, 13.8, 1.0], scale: [2.45, 2.45, 2.45], emissiveStrength: 0.75, contactFootprint: [0.16, 0.16] },
      { id: 'd1_lamp_se', type: 'diorama-streetlamp', pos: [11.6, 13.8, 1.0], scale: [2.45, 2.45, 2.45], emissiveStrength: 0.75, contactFootprint: [0.16, 0.16] },
      // Plaza Benches, Arrival Crates/Barrels & Front Stone Parapets
      { id: 'd1_bench_w', type: 'diorama-bench', pos: [6.8, 10.6, 1.0], rotation: [0, 90, 0], scale: [1.85, 1.85, 1.85], blocking: false, contactMode: 'none' },
      { id: 'd1_bench_e', type: 'diorama-bench', pos: [11.4, 10.6, 1.0], rotation: [0, -90, 0], scale: [1.85, 1.85, 1.85], blocking: false, contactMode: 'none' },
      { id: 'd1_crate_1', type: 'diorama-crate', pos: [6.3, 15.6, 1.0], scale: [0.76, 0.76, 0.76], blocking: false, contactMode: 'none' },
      { id: 'd1_barrel_1', type: 'diorama-barrel', pos: [7.0, 15.8, 1.0], scale: [0.72, 0.72, 0.72], blocking: false, contactMode: 'none' },
      { id: 'd1_sacks_1', type: 'diorama-sacks', pos: [4.2, 13.4, 1.6], scale: [0.8, 0.8, 0.8], blocking: false, contactMode: 'none' },
      { id: 'd1_parapet_s1', type: 'diorama-parapet', pos: [5.0, 16.8, 1.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      { id: 'd1_parapet_s2', type: 'diorama-parapet', pos: [7.0, 16.8, 1.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      { id: 'd1_parapet_s3', type: 'diorama-parapet', pos: [11.0, 16.8, 1.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      { id: 'd1_parapet_s4', type: 'diorama-parapet', pos: [13.0, 16.8, 1.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      { id: 'd1_bush_w', type: 'diorama-bush', pos: [4.5, 5.4, 1.0], scale: [1.15, 1.15, 1.15], swayWeight: 0.25, blocking: false, contactMode: 'none', castShadow: false },
      { id: 'd1_bush_e', type: 'diorama-bush', pos: [12.8, 5.4, 1.0], scale: [1.15, 1.15, 1.15], swayWeight: 0.25, blocking: false, contactMode: 'none', castShadow: false },
    ],
    decals: [],
    lights: [
      { id: 'd1_spire_crown', scatteringCoefficients: [0.0, 0.0, 0.0], pos: [2.8, 2.5, 8.2], color: [1.0, 0.62, 0.16], range: 13.0, intensity: 1.45 },
      lampPool('d1_l_nw', 6.8, 7.8, 2.9),
      lampPool('d1_l_ne', 11.8, 7.8, 2.9),
      lampPool('d1_l_sw', 6.8, 14.0, 2.9),
      lampPool('d1_l_se', 11.8, 14.0, 2.9),
      warmWindow('d1_w_nw', 5.4, 2.8, 3.8),
      warmWindow('d1_w_ne', 13.2, 2.8, 3.8),
      warmWindow('d1_w_shop', 2.8, 9.2, 3.4),
      { id: 'd1_portal_star', scatteringCoefficients: [0.0, 0.0, 0.0], pos: [8.8, 2.5, 3.2], color: [0.35, 0.78, 1.0], range: 5.5, intensity: 1.5 },
    ],
    emitters: [
      { id: 'd1_smoke_nw', pos: [5.2, 1.6, 5.6], preset: 'smoke', rate: 5.5, relativeToZone: false },
      { id: 'd1_smoke_ne', pos: [13.0, 1.8, 5.8], preset: 'smoke', rate: 5.5, relativeToZone: false },
      { id: 'd1_embers', pos: [3.2, 2.6, 4.5], preset: 'embers', rate: 5.0, relativeToZone: false },
      { id: 'd1_fireflies', pos: [9.0, 10.5, 2.2], preset: 'fireflies', rate: 5.5, relativeToZone: false },
      { id: 'd1_mist_front', pos: [9.0, 17.0, 0.3], preset: 'mist', rate: 10, size: 1.8, relativeToZone: false },
    ],
    sprites: [
      { id: 'avatar', type: 'sora', pos: [9, 15, 1.0], facing: 'N', bindCamera: true },
      { id: 'donald', type: 'donald', pos: [14, 10, 1.0], facing: 'W', cutscene: 'cutscenes/trio_reunion.pxc', scripts: { onInteract: 'sprite/trio_reunion' } },
      { id: 'goofy', type: 'goofy', pos: [15.5, 10, 1.0], facing: 'W', scripts: { onInteract: 'sprite/trio_reunion' } },
      { id: 'cid', type: 'cid', pos: [3.5, 10.2, 1.6], facing: 'E', scripts: { onInteract: 'sprite/cid_shop' } },
      { id: 'leon', type: 'leon', pos: [10.2, 4.2, 2.0], facing: 'S', scripts: { onInteract: 'sprite/leon_talk' } },
      { id: 'postbox', type: 'prop_postbox', pos: [6.2, 12.2, 1.0], facing: 'E', scripts: { onInteract: 'sprite/postbox_mail' } },
      { id: 'trinity_blue', type: 'trinity_blue', pos: [3.2, 7.2, 1.6], facing: 'S', scripts: { onInteract: 'sprite/blue_trinity' } },
      { id: 'save_first', type: 'save_point', pos: [3.2, 12.8, 1.6], facing: 'S', scripts: { onInteract: 'sprite/save_point' } },
      { id: 'chest_postcard_1', type: 'treasure_chest', pos: [15.5, 13.2, 1.0], facing: 'W', scripts: { onInteract: 'sprite/chest_postcard_1' } },
      { id: 'cafe_table_1', type: 'prop_cafe_table', pos: [14.8, 11.8, 1.0], facing: 'S' },
      { id: 'cafe_table_2', type: 'prop_cafe_table', pos: [14.8, 8.2, 1.0], facing: 'S' },
      {
        id: 'portal_to_second',
        type: 'zone_portal',
        pos: [8.8, 2.4, 2.0],
        facing: 'S',
        zones: ['second_district'],
        targetPortal: 'portal_second_to_first',
        targetFacing: 'N',
        transition: { effect: 'fade', duration: 480 },
        scripts: { onInteract: 'sprite/to_second_district' },
      },
      {
        id: 'portal_to_third',
        type: 'zone_portal',
        pos: [16, 6, 1.0],
        facing: 'W',
        zones: ['third_district'],
        targetPortal: 'portal_third_to_first',
        targetFacing: 'E',
        transition: { effect: 'fade', duration: 480 },
        scripts: { onInteract: 'sprite/to_third_district' },
      },
      {
        id: 'portal_to_waterway',
        type: 'zone_portal',
        pos: [15, 15, 1.0],
        facing: 'N',
        zones: ['secret_waterway'],
        targetPortal: 'portal_waterway_to_first',
        targetFacing: 'N',
        transition: { effect: 'fade', duration: 480 },
        scripts: { onInteract: 'sprite/to_secret_waterway' },
      },
    ],
    scripts: [{ id: 'first_district_load', trigger: 'zone/first_district_load' }],
  });
}

// --- MAP 2: SECOND DISTRICT — GIZMO FOUNTAIN PLAZA (18x18 Open 2.5HD Diorama) ---
{
  const W = 18, H = 18;
  const g = buildGrid(W, H, 'COBBLE', 1.0);
  const blocked = [];

  // North Elevated Gizmo Shop & Bell Tower Terrace (y=0..4, x=4..13, height=2.0)
  for (let y = 0; y <= 4; y++) {
    for (let x = 4; x <= 13; x++) {
      g.heights[y][x] = 2.0;
      g.cells[y][x] = 'GIZMO_PLAZA';
    }
  }
  g.cells[3][8] = 'KEYHOLE_SEAL';
  g.cells[3][9] = 'KEYHOLE_SEAL';
  for (const x of [8, 9]) {
    g.cells[5][x] = 'STAIR_N';
    g.heights[5][x] = 1.45;
  }

  // West Hotel Balcony (x=0..3, y=5..13, height=1.8)
  for (let y = 5; y <= 13; y++) {
    for (let x = 0; x <= 3; x++) {
      g.heights[y][x] = 1.8;
      g.cells[y][x] = 'WOOD_DECK';
    }
  }
  for (const y of [9, 10]) {
    g.cells[y][4] = 'STAIR_W';
    g.heights[y][4] = 1.4;
  }

  // East Cafe Overlook Balcony (x=14..17, y=5..13, height=1.8) — Riku's perch!
  for (let y = 5; y <= 13; y++) {
    for (let x = 14; x <= 17; x++) {
      g.heights[y][x] = 1.8;
      g.cells[y][x] = 'CAFE_TILE';
    }
  }
  for (const y of [9, 10]) {
    g.cells[y][13] = 'STAIR_E';
    g.heights[y][13] = 1.4;
  }

  // Central Fountain Pool (x=8..9, y=9..10)
  for (let y = 7; y <= 12; y++) {
    for (let x = 6; x <= 11; x++) {
      g.cells[y][x] = 'COBBLE_LANTERN';
    }
  }
  g.cells[9][8] = 'WATER_1';
  g.cells[9][9] = 'WATER_1';
  g.cells[10][8] = 'WATER_1';
  g.cells[10][9] = 'WATER_1';
  g.heights[9][8] = 0.7;
  g.heights[9][9] = 0.7;
  g.heights[10][8] = 0.7;
  g.heights[10][9] = 0.7;

  // Portal glow pads
  g.cells[16][8] = 'GLOW_PAD';
  g.cells[16][9] = 'GLOW_PAD';
  g.cells[12][16] = 'GLOW_PAD';

  // Block rear cottage/tower footprints
  for (let y = 0; y <= 1; y++) {
    for (let x = 0; x < W; x++) blocked.push([x, y]);
  }

  finalizeMapGrid('second_district', g, blocked);
  writeJson('maps/second_district/map.json', {
    name: 'Traverse Town — Second District (Gizmo Plaza)',
    mode: 'explore',
    tileset: 'traverse_town',
    bounds: [0, 0, W, H],
    voidZ: -0.75,
    skyboxTexture: 'textures/skybox_twilight.png',
    audioSrc: 'audio/music/bgm_traverse_town.wav',
    atmosphere: TWILIGHT_ATMOSPHERE,
    postProcessing: TWILIGHT_POST,
    objects: [
      // Grand Central 3D Water Fountain (Emberfall scale: 2.35!)
      { id: 'd2_fountain_3d', type: 'diorama-fountain', pos: [8.8, 9.8, 1.0], scale: [2.35, 2.35, 2.35], contactFootprint: [0.68, 0.68] },
      // Towering Gizmo Clock/Bell Spire (scale: 7.4!)
      { id: 'd2_gizmo_spire', type: 'diorama-lantern-tower', pos: [8.8, 1.4, 2.0], scale: [7.4, 7.4, 7.4], emissiveStrength: 0.75, contactFootprint: [0.35, 0.35] },
      // Flanking European Hotel & Gizmo Wing Cottages (scale: 3.9!)
      { id: 'd2_hotel_nw', type: 'diorama-cottage-mid', pos: [2.2, 2.4, 1.8], scale: [3.9, 3.9, 3.9], emissiveStrength: 0.75, contactFootprint: [0.42, 0.28] },
      { id: 'd2_gizmo_ne', type: 'diorama-cottage-slate', pos: [14.8, 2.4, 1.8], scale: [3.9, 3.9, 3.9], emissiveStrength: 0.75, contactFootprint: [0.42, 0.28] },
      // Full-scale 3D Gas Streetlamps (scale: 2.45!)
      { id: 'd2_lamp_nw', type: 'diorama-streetlamp', pos: [6.0, 7.4, 1.0], scale: [2.45, 2.45, 2.45], emissiveStrength: 0.75, contactFootprint: [0.16, 0.16] },
      { id: 'd2_lamp_ne', type: 'diorama-streetlamp', pos: [11.8, 7.4, 1.0], scale: [2.45, 2.45, 2.45], emissiveStrength: 0.75, contactFootprint: [0.16, 0.16] },
      { id: 'd2_lamp_sw', type: 'diorama-streetlamp', pos: [6.0, 12.8, 1.0], scale: [2.45, 2.45, 2.45], emissiveStrength: 0.75, contactFootprint: [0.16, 0.16] },
      { id: 'd2_lamp_se', type: 'diorama-streetlamp', pos: [11.8, 12.8, 1.0], scale: [2.45, 2.45, 2.45], emissiveStrength: 0.75, contactFootprint: [0.16, 0.16] },
      // South Stone Archway back to First District
      { id: 'd2_south_arch', type: 'diorama-stone-arch', pos: [8.8, 16.5, 1.0], scale: [3.8, 3.8, 3.8], blocking: false, contactMode: 'none' },
      { id: 'd2_bench_n', type: 'diorama-bench', pos: [8.8, 7.0, 1.0], scale: [1.85, 1.85, 1.85], blocking: false, contactMode: 'none' },
      { id: 'd2_parapet_s1', type: 'diorama-parapet', pos: [4.5, 16.8, 1.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      { id: 'd2_parapet_s2', type: 'diorama-parapet', pos: [13.2, 16.8, 1.0], scale: [1.95, 1.95, 1.95], castShadow: false },
    ],
    decals: [],
    lights: [
      { id: 'd2_spire_gold', scatteringCoefficients: [0.0, 0.0, 0.0], pos: [8.8, 2.2, 8.0], color: [1.0, 0.72, 0.2], range: 13.5, intensity: 1.5 },
      { id: 'd2_fountain_blue', scatteringCoefficients: [0.0, 0.0, 0.0], pos: [8.8, 9.8, 2.6], color: [0.45, 0.82, 1.0], range: 6.0, intensity: 1.0 },
      lampPool('d2_l_nw', 6.2, 7.6, 2.9),
      lampPool('d2_l_ne', 12.0, 7.6, 2.9),
      lampPool('d2_l_sw', 6.2, 13.0, 2.9),
      lampPool('d2_l_se', 12.0, 13.0, 2.9),
      warmWindow('d2_w_hotel', 2.6, 3.8, 3.8),
      warmWindow('d2_w_gizmo', 14.8, 3.8, 3.8),
    ],
    emitters: [
      { id: 'd2_fountain_spray', pos: [8.8, 9.8, 2.3], preset: 'fountain', rate: 14, relativeToZone: false },
      { id: 'd2_fireflies', pos: [8.8, 9.8, 2.6], preset: 'fireflies', rate: 6.0, relativeToZone: false },
      { id: 'd2_smoke_w', pos: [2.2, 2.4, 5.8], preset: 'smoke', rate: 5.0, relativeToZone: false },
      { id: 'd2_smoke_e', pos: [14.8, 2.4, 5.8], preset: 'smoke', rate: 5.0, relativeToZone: false },
    ],
    sprites: [
      { id: 'avatar', type: 'sora', pos: [8.8, 14.8, 1.0], facing: 'N', bindCamera: true },
      { id: 'gizmo_bell', type: 'gizmo_bell', pos: [8.8, 3.2, 2.0], facing: 'S', scripts: { onInteract: 'sprite/gizmo_bell' } },
      { id: 'guard_armor', type: 'guard_armor', pos: [8.8, 12.6, 1.0], facing: 'S', scripts: { onInteract: 'sprite/guard_armor_boss' } },
      { id: 'riku', type: 'riku', pos: [15.6, 7.2, 1.8], facing: 'W', scripts: { onInteract: 'sprite/riku_cameo' } },
      { id: 'soldier_second_w', type: 'soldier', pos: [2.2, 11.4, 1.8], facing: 'E', scripts: { onInteract: 'sprite/soldier_battle' } },
      { id: 'nocturne_second_e', type: 'red_nocturne', pos: [15.4, 10.6, 1.8], facing: 'W', scripts: { onInteract: 'sprite/nocturne_battle' } },
      { id: 'chest_postcard_2', type: 'treasure_chest', pos: [1.8, 6.2, 1.8], facing: 'E', scripts: { onInteract: 'sprite/chest_postcard_2' } },
      {
        id: 'portal_second_to_first',
        type: 'zone_portal',
        pos: [8.8, 16.2, 1.0],
        facing: 'N',
        zones: ['first_district'],
        targetPortal: 'portal_to_second',
        targetFacing: 'S',
        transition: { effect: 'fade', duration: 480 },
        scripts: { onInteract: 'sprite/to_first_district' },
      },
      {
        id: 'portal_second_to_third',
        type: 'zone_portal',
        pos: [16, 12.5, 1.8],
        facing: 'W',
        zones: ['third_district'],
        targetPortal: 'portal_third_to_second',
        targetFacing: 'E',
        transition: { effect: 'fade', duration: 480 },
        scripts: { onInteract: 'sprite/to_third_district' },
      },
    ],
    scripts: [{ id: 'second_district_load', trigger: 'zone/second_district_load' }],
  });
}

// --- MAP 3: THIRD DISTRICT — MYSTIC COURTYARD (16x16 Open 2.5HD Diorama) ---
{
  const W = 16, H = 16;
  const g = buildGrid(W, H, 'DARK_COBBLE', 1.0);
  const blocked = [];

  // North Elevated Mystic Terrace (y=0..4, height=1.8)
  for (let y = 0; y <= 4; y++) {
    for (let x = 0; x < W; x++) {
      g.heights[y][x] = 1.8;
      g.cells[y][x] = (x >= 6 && x <= 9) ? 'PLAZA_STAR' : 'COBBLE_LANTERN';
    }
  }
  for (const x of [7, 8]) {
    g.cells[5][x] = 'STAIR_N';
    g.heights[5][x] = 1.4;
  }
  for (const x of [3, 4, 5, 6, 9, 10, 11, 12]) g.cells[5][x] = 'FLOWERBED';

  g.cells[9][7] = 'PLAZA_STAR';
  g.cells[9][8] = 'PLAZA_STAR';
  g.cells[10][1] = 'GLOW_PAD';
  g.cells[3][1] = 'GLOW_PAD';

  for (let x = 0; x < W; x++) blocked.push([x, 0]);

  finalizeMapGrid('third_district', g, blocked);
  writeJson('maps/third_district/map.json', {
    name: 'Traverse Town — Third District',
    mode: 'explore',
    tileset: 'traverse_town',
    bounds: [0, 0, W, H],
    voidZ: -0.75,
    skyboxTexture: 'textures/skybox_twilight.png',
    audioSrc: 'audio/music/bgm_traverse_town.wav',
    atmosphere: TWILIGHT_ATMOSPHERE,
    postProcessing: TWILIGHT_POST,
    objects: [
      { id: 'd3_mystic_arch', type: 'diorama-stone-arch', pos: [7.8, 1.8, 1.8], scale: [3.9, 3.9, 3.9], blocking: false, contactMode: 'none' },
      { id: 'd3_cottage_nw', type: 'diorama-cottage-slate', pos: [3.2, 1.4, 1.8], scale: [3.8, 3.8, 3.8], emissiveStrength: 0.75, contactFootprint: [0.4, 0.25] },
      { id: 'd3_cottage_ne', type: 'diorama-cottage-thatch', pos: [12.8, 1.6, 1.8], scale: [3.7, 3.7, 3.7], emissiveStrength: 0.75, contactFootprint: [0.4, 0.25] },
      { id: 'd3_lamp_w', type: 'diorama-streetlamp', pos: [4.5, 8.8, 1.0], scale: [2.45, 2.45, 2.45], emissiveStrength: 0.75, contactFootprint: [0.16, 0.16] },
      { id: 'd3_lamp_e', type: 'diorama-streetlamp', pos: [11.5, 8.8, 1.0], scale: [2.45, 2.45, 2.45], emissiveStrength: 0.75, contactFootprint: [0.16, 0.16] },
      { id: 'd3_bench_se', type: 'diorama-bench', pos: [12.2, 12.6, 1.0], rotation: [0, -90, 0], scale: [1.85, 1.85, 1.85], blocking: false, contactMode: 'none' },
      { id: 'd3_parapet_s1', type: 'diorama-parapet', pos: [4.0, 14.8, 1.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      { id: 'd3_parapet_s2', type: 'diorama-parapet', pos: [8.0, 14.8, 1.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      { id: 'd3_parapet_s3', type: 'diorama-parapet', pos: [12.0, 14.8, 1.0], scale: [1.95, 1.95, 1.95], castShadow: false },
    ],
    decals: [],
    lights: [
      { id: 'd3_mystic_violet', scatteringCoefficients: [0.0, 0.0, 0.0], pos: [7.8, 3.0, 3.4], color: [0.68, 0.56, 1.0], range: 7.5, intensity: 1.15 },
      lampPool('d3_l_w', 4.8, 9.0, 2.9),
      lampPool('d3_l_e', 11.8, 9.0, 2.9),
      warmWindow('d3_w_nw', 3.4, 2.6, 3.6),
      warmWindow('d3_w_ne', 12.6, 2.8, 3.6),
    ],
    emitters: [
      { id: 'd3_fireflies', pos: [7.8, 7.8, 2.4], preset: 'fireflies', rate: 6.0, relativeToZone: false },
      { id: 'd3_smoke_nw', pos: [3.2, 1.5, 5.6], preset: 'smoke', rate: 5.0, relativeToZone: false },
    ],
    sprites: [
      { id: 'avatar', type: 'sora', pos: [3.2, 10, 1.0], facing: 'E', bindCamera: true },
      { id: 'aerith', type: 'aerith', pos: [7.8, 3.2, 1.8], facing: 'S', scripts: { onInteract: 'sprite/aerith_talk' } },
      { id: 'shadow_third', type: 'shadow', pos: [8.2, 10.2, 1.0], facing: 'W', scripts: { onInteract: 'sprite/shadow_battle' } },
      { id: 'soldier_third', type: 'soldier', pos: [11.2, 11.2, 1.0], facing: 'W', scripts: { onInteract: 'sprite/soldier_battle' } },
      { id: 'save_third', type: 'save_point', pos: [4.2, 12.8, 1.0], facing: 'S', scripts: { onInteract: 'sprite/save_point' } },
      { id: 'chest_postcard_3', type: 'treasure_chest', pos: [13.2, 3.4, 1.8], facing: 'W', scripts: { onInteract: 'sprite/chest_postcard_3' } },
      {
        id: 'portal_third_to_first',
        type: 'zone_portal',
        pos: [1.4, 10, 1.0],
        facing: 'E',
        zones: ['first_district'],
        targetPortal: 'portal_to_third',
        targetFacing: 'W',
        transition: { effect: 'fade', duration: 480 },
        scripts: { onInteract: 'sprite/to_first_district' },
      },
      {
        id: 'portal_third_to_second',
        type: 'zone_portal',
        pos: [1.4, 3.2, 1.8],
        facing: 'E',
        zones: ['second_district'],
        targetPortal: 'portal_second_to_third',
        targetFacing: 'W',
        transition: { effect: 'fade', duration: 480 },
        scripts: { onInteract: 'sprite/to_second_district' },
      },
    ],
    scripts: [{ id: 'third_district_load', trigger: 'zone/third_district_load' }],
  });
}

// --- MAP 4: ALLEYWAY & SECRET WATERWAY (16x16 NEW Twilight Canal Diorama!) ---
{
  const W = 16, H = 16;
  const g = buildGrid(W, H, 'DARK_COBBLE', 1.0);
  const blocked = [];

  // Glowing Twilight Canal running horizontally across y=7..9 (height=0.15)
  for (let y = 7; y <= 9; y++) {
    for (let x = 0; x < W; x++) {
      if (x < 6 || x > 9) {
        g.cells[y][x] = 'WATER_1';
        g.heights[y][x] = 0.15;
      } else {
        // Stone bridge crossing x=6..9!
        g.cells[y][x] = 'COBBLE_LANTERN';
        g.heights[y][x] = 1.0;
      }
    }
  }
  // North Sanctuary Island (y=1..5) — Kairi's Starlight Mural Alcove!
  for (let y = 1; y <= 5; y++) {
    for (let x = 4; x <= 11; x++) {
      g.cells[y][x] = (x >= 6 && x <= 9 && y >= 2 && y <= 4) ? 'KEYHOLE_SEAL' : 'PLAZA_STAR';
      g.heights[y][x] = 1.0;
    }
  }
  g.cells[14][7] = 'GLOW_PAD';
  g.cells[14][8] = 'GLOW_PAD';

  for (let x = 0; x < W; x++) blocked.push([x, 0]);

  finalizeMapGrid('secret_waterway', g, blocked);
  writeJson('maps/secret_waterway/map.json', {
    name: 'Traverse Town — Alleyway & Secret Waterway',
    mode: 'explore',
    tileset: 'traverse_town',
    bounds: [0, 0, W, H],
    voidZ: -0.75,
    skyboxTexture: 'textures/skybox_twilight.png',
    audioSrc: 'audio/music/bgm_traverse_town.wav',
    atmosphere: TWILIGHT_ATMOSPHERE,
    postProcessing: TWILIGHT_POST,
    objects: [
      // Full-scale 3D Stone Bridge spanning the Secret Waterway canal (scale: 3.2!)
      { id: 'sw_bridge', type: 'diorama-stone-bridge', pos: [7.8, 8.0, 1.0], rotation: [0, 90, 0], scale: [3.2, 3.2, 3.2], blocking: false, contactMode: 'none' },
      { id: 'sw_parapet_s1', type: 'diorama-parapet', pos: [3.5, 14.8, 1.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      { id: 'sw_parapet_s2', type: 'diorama-parapet', pos: [12.0, 14.8, 1.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      { id: 'sw_sanctuary_arch', type: 'diorama-stone-arch', pos: [7.8, 1.8, 1.0], scale: [3.9, 3.9, 3.9], blocking: false, contactMode: 'none' },
      { id: 'sw_cottage_w', type: 'diorama-cottage-mid', pos: [2.2, 2.4, 1.0], scale: [3.6, 3.6, 3.6], emissiveStrength: 0.75, contactFootprint: [0.4, 0.3] },
      { id: 'sw_cottage_e', type: 'diorama-cottage-slate', pos: [13.5, 2.4, 1.0], scale: [3.6, 3.6, 3.6], emissiveStrength: 0.75, contactFootprint: [0.4, 0.3] },
      { id: 'sw_lamp_nw', type: 'diorama-streetlamp', pos: [5.2, 4.6, 1.0], scale: [2.4, 2.4, 2.4], emissiveStrength: 0.75 },
      { id: 'sw_lamp_ne', type: 'diorama-streetlamp', pos: [10.4, 4.6, 1.0], scale: [2.4, 2.4, 2.4], emissiveStrength: 0.75 },
      { id: 'sw_lamp_s', type: 'diorama-streetlamp', pos: [5.2, 12.2, 1.0], scale: [2.4, 2.4, 2.4], emissiveStrength: 0.75 },
      { id: 'sw_crate', type: 'diorama-crate', pos: [3.4, 12.6, 1.0], scale: [0.76, 0.76, 0.76], blocking: false, contactMode: 'none' },
      { id: 'sw_barrel', type: 'diorama-barrel', pos: [4.1, 12.8, 1.0], scale: [0.72, 0.72, 0.72], blocking: false, contactMode: 'none' },
    ],
    decals: [],
    lights: [
      { id: 'sw_kairi_star', scatteringCoefficients: [0.0, 0.0, 0.0], pos: [7.8, 3.2, 3.2], color: [0.55, 0.85, 1.0], range: 8.5, intensity: 1.1 },
      lampPool('sw_l_nw', 5.4, 4.8, 2.8),
      lampPool('sw_l_ne', 10.6, 4.8, 2.8),
      lampPool('sw_l_s', 5.4, 12.4, 2.8),
    ],
    emitters: [
      { id: 'sw_canal_mist_w', pos: [2.5, 8.2, 0.4], preset: 'mist', rate: 12, size: 1.9, relativeToZone: false },
      { id: 'sw_canal_mist_e', pos: [13.2, 8.2, 0.4], preset: 'mist', rate: 12, size: 1.9, relativeToZone: false },
      { id: 'sw_fireflies', pos: [7.8, 3.4, 2.2], preset: 'fireflies', rate: 7.0, relativeToZone: false },
    ],
    sprites: [
      { id: 'avatar', type: 'sora', pos: [7.8, 13.0, 1.0], facing: 'N', bindCamera: true },
      { id: 'kairi', type: 'kairi', pos: [7.8, 3.2, 1.0], facing: 'S', scripts: { onInteract: 'sprite/kairi_vision' } },
      { id: 'nocturne_waterway', type: 'red_nocturne', pos: [11.2, 11.8, 1.0], facing: 'W', scripts: { onInteract: 'sprite/nocturne_battle' } },
      {
        id: 'portal_waterway_to_first',
        type: 'zone_portal',
        pos: [7.8, 14.4, 1.0],
        facing: 'N',
        zones: ['first_district'],
        targetPortal: 'portal_to_waterway',
        targetFacing: 'N',
        transition: { effect: 'fade', duration: 480 },
        scripts: { onInteract: 'sprite/to_first_district' },
      },
    ],
    scripts: [{ id: 'secret_waterway_load', trigger: 'zone/secret_waterway_load' }],
  });
}

// --- MAP 5: BATTLE ARENA (14x12 Open Starlit Diorama) ---
{
  const W = 14, H = 12;
  const g = buildGrid(W, H, 'COBBLE', 1.0);
  for (let y = 4; y <= 7; y++) {
    for (let x = 5; x <= 8; x++) g.cells[y][x] = 'PLAZA_STAR';
  }
  finalizeMapGrid('battle_arena', g);
  writeJson('maps/battle_arena/map.json', {
    name: 'Traverse Town — Twilight Plaza (Battle)',
    mode: 'battle',
    tileset: 'traverse_town',
    bounds: [0, 0, W, H],
    voidZ: -0.75,
    skyboxTexture: 'textures/skybox_twilight.png',
    audioSrc: 'audio/music/bgm_battle.wav',
    atmosphere: TWILIGHT_ATMOSPHERE,
    postProcessing: TWILIGHT_POST,
    objects: [
      { id: 'ba_arch_n', type: 'diorama-stone-arch', pos: [6.8, 1.4, 1.0], scale: [3.8, 3.8, 3.8], blocking: false, contactMode: 'none' },
      { id: 'ba_lamp_nw', type: 'diorama-streetlamp', pos: [2.8, 2.8, 1.0], scale: [2.4, 2.4, 2.4], emissiveStrength: 0.75 },
      { id: 'ba_lamp_ne', type: 'diorama-streetlamp', pos: [10.8, 2.8, 1.0], scale: [2.4, 2.4, 2.4], emissiveStrength: 0.75 },
      { id: 'ba_lamp_sw', type: 'diorama-streetlamp', pos: [2.8, 9.2, 1.0], scale: [2.4, 2.4, 2.4], emissiveStrength: 0.75 },
      { id: 'ba_lamp_se', type: 'diorama-streetlamp', pos: [10.8, 9.2, 1.0], scale: [2.4, 2.4, 2.4], emissiveStrength: 0.75 },
      { id: 'ba_parapet_1', type: 'diorama-parapet', pos: [4.5, 10.8, 1.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      { id: 'ba_parapet_2', type: 'diorama-parapet', pos: [9.0, 10.8, 1.0], scale: [1.95, 1.95, 1.95], castShadow: false },
    ],
    decals: [],
    lights: [
      lampPool('ba_l_nw', 3.0, 3.0, 2.9),
      lampPool('ba_l_ne', 11.0, 3.0, 2.9),
      lampPool('ba_l_sw', 3.0, 9.4, 2.9),
      lampPool('ba_l_se', 11.0, 9.4, 2.9),
    ],
    emitters: [
      { id: 'ba_sparks', pos: [6.8, 5.8, 2.4], preset: 'fireflies', rate: 6.0, relativeToZone: false },
    ],
    sprites: [
      { id: 'avatar', type: 'sora', pos: [4.2, 6, 1.0], facing: 'E', bindCamera: true },
      { id: 'ally_donald', type: 'donald', pos: [3.2, 4.2, 1.0], facing: 'E' },
      { id: 'ally_goofy', type: 'goofy', pos: [3.2, 7.8, 1.0], facing: 'E' },
      { id: 'battle_enemy', type: 'guard_armor', pos: [9.8, 6, 1.0], facing: 'W' },
    ],
    scripts: [],
  });
}

// ============================================================================
// 6. SPRITZCUT 2.0 CUTSCENES (Including Riku & Kairi Cameos!)
// ============================================================================
writeText('cutscenes/awakening_first_district.pxc', `
# Traverse Town — Arrival Under the Stars
@char Sora sprite=sprites/sora.json portrait=textures/portraits/sora.png
@char Cid sprite=sprites/cid.json portrait=textures/portraits/cid.png
@transition bayer_fade [duration=500]
@camera zoom 10.4 [duration=600]
Sora: Wha... where am I? The island... Riku! Kairi!
Cid: Easy there, kid! You washed up right on the cobblestones of First District. Name's Cid—I run the Accessory Shop up those west steps.
Sora: Traverse Town? Why is it night everywhere?
Cid: Because this is the world where folks end up when their own world vanishes. Don't worry—you're not alone here.
Cid: Two loud fellas looking for a "Key" were just asking around over by the outdoor cafe to the east, Leon's keeping watch by the north archway, and there's a quiet alley path south-east leading to the Secret Waterway.
? Ask Cid about Riku and Kairi -> ask_friends
? Ask Cid about the glowing Keyblade -> ask_keyblade
? Head out to explore First District -> explore_now

@label ask_friends
@do setFlag kh_asked_friends true
Cid: Folks say a silver-haired kid was spotted up on the Second District overlook—and something's glowing down in the Secret Waterway. Worth a look!
Sora: Riku?! And maybe Kairi too! Thanks, Cid—I'm on my way!
@camera pop 300
@end

@label ask_keyblade
@do setFlag kh_asked_keyblade true
Cid: Heh, that giant golden key you're clutching? Talk to Leon by the north archway—he knows more about the Heartless and that blade than anyone in town.
Sora: Got it. I'll find out what this Keyblade really is!
@camera pop 300
@end

@label explore_now
Sora: I've gotta find my friends—and figure out what's happening in this town. Let's go!
@camera pop 300
@end
`);

writeText('cutscenes/trio_reunion.pxc', `
# Traverse Town — All for One!
@char Sora sprite=sprites/sora.json portrait=textures/portraits/sora.png
@char Donald sprite=sprites/donald.json portrait=textures/portraits/donald.png
@char Goofy sprite=sprites/goofy.json portrait=textures/portraits/goofy.png
@transition bayer_fade [duration=400]
@camera zoom 10.0 [duration=500]
Donald: Hey!! Wait a second—that's IT! That's the KEY!
Goofy: Gawrsh, Donald, you're right! Look at the shiny keychain on it!
Sora: Whoa—you two were looking for me? I'm Sora!
Donald: I'm Donald, Royal Court Mage! And this is Captain Goofy! The King sent us to find the wielder of the Keyblade!
Goofy: Hyuck! We're looking for our King, and it sounds like you're looking for your friends too!
Donald: Come with us! If we travel together, we can visit other worlds and find everybody!
? "Count me in! Let's find them together!" -> unite_eager
? "Only if you promise not to hog all the Potions, Donald!" -> unite_playful

@label unite_eager
@do setFlag kh_trio_united true
Sora: Deal! Riku, Kairi, your King—we'll find them all!
Goofy: All for one, and one for all!
Donald: Now we can even activate that glowing Blue Trinity mark up by Cid's shop—and take on whatever's rumbling in Second District!
@camera pop 300
@end

@label unite_playful
@do setFlag kh_trio_united true
Donald: Wak?! I'm a master of Curaga! Probably!
Goofy: Gawrsh, Sora, don't worry—I've got MP Gift and my Knight's Shield ready to back you both up!
Sora: Haha, alright—let's team up! Second District, here we come!
@camera pop 300
@end
`);

writeText('cutscenes/riku_balcony_cameo.pxc', `
# Second District Overlook — Crossed Paths
@char Sora sprite=sprites/sora.json portrait=textures/portraits/sora.png
@char Riku sprite=sprites/riku.json portrait=textures/portraits/riku.png
@char Donald sprite=sprites/donald.json portrait=textures/portraits/donald.png
@camera zoom 9.8 [duration=480]
Sora: Riku!! You made it! You're really here!
Riku: Hey, Sora. Took you long enough. Looks like you picked up a pretty flashy weapon—and some new friends.
Sora: Riku, come with us! Donald and Goofy have a ship—we can look for Kairi together!
Riku: ...Take care of her, Sora. Don't let your new pals make you forget why we left the islands.
Donald: Hey! Who's he calling "new pals"?!
Riku: Keep getting stronger. Next time we cross paths, let's see if you're still worthy of that Keyblade.
@camera pop 300
@end
`);

writeText('cutscenes/kairi_waterway_vision.pxc', `
# Secret Waterway — Memory of the Islands
@char Sora sprite=sprites/sora.json portrait=textures/portraits/sora.png
@char Kairi sprite=sprites/kairi.json portrait=textures/portraits/kairi.png
@camera zoom 9.4 [duration=500]
Sora: Kairi?! Wait—you're here in the Secret Waterway?!
Kairi: Sora... don't ever change. Wherever we go, our hearts are always connected under the same sky.
Sora: Kairi! Don't disappear—I'm going to find you, I promise!
Kairi: I know you will, Sora. Take this light with you... and remember our promise.
@effect shake 160
Sora: ...She vanished into starlight. Wait—there's a warm Wayfinder Promise glowing in my hand! I won't stop until I bring both of them home!
@camera pop 300
@end
`);

writeText('cutscenes/guard_armor_descent.pxc', `
# Second District — Descent of the Guard Armor
@char Sora sprite=sprites/sora.json portrait=textures/portraits/sora.png
@char Donald sprite=sprites/donald.json portrait=textures/portraits/donald.png
@char Goofy sprite=sprites/goofy.json portrait=textures/portraits/goofy.png
@char GuardArmor sprite=sprites/guard_armor.json portrait=textures/portraits/guard_armor.png
@camera zoom 9.8 [duration=450]
@effect shake 320
Donald: W-what is THAT?! The streetlamps just flickered out!
Goofy: Gawrsh! That suit of purple armor is floating all by itself!
GuardArmor: ...[A resonant metallic shriek echoes across the fountain plaza as detached gauntlets lock into battle stance!]...
Sora: Hold tight, guys! Keep your eyes on its arms—let's show it what the Keyblade can do!
@camera pop 250
@end
`);

writeText('cutscenes/keyhole_sealed.pxc', `
# Gizmo Bell Tower — The Keyhole of Traverse Town
@char Sora sprite=sprites/sora.json portrait=textures/portraits/sora.png
@char Donald sprite=sprites/donald.json portrait=textures/portraits/donald.png
@char Goofy sprite=sprites/goofy.json portrait=textures/portraits/goofy.png
@char Aerith sprite=sprites/aerith.json portrait=textures/portraits/aerith.png
@camera zoom 9.2 [duration=500]
@vfx vfx/keyhole_seal.vfx.json
Sora: Look—the bell's chime opened a shimmering golden Keyhole right in the plaza stones!
Goofy: Your Keyblade's glowing all by itself, Sora!
Sora: Here goes...!!
@effect shake 240
Donald: WHOA!! A beam of starlight shot straight into the Keyhole! *Click!*
Aerith: You did it, Sora. The Heart of Traverse Town is safe from the Heartless now.
Sora: Wherever Riku and Kairi are under these stars... we're going to find them. Come on, Donald, Goofy—our journey's just beginning!
@camera pop 350
@end
`);

// ============================================================================
// 7. PIXOSCRIPT MODES (explore & 3-hero battle with 4 Heartless types!)
// ============================================================================
writeText('modes/explore/setup.pxs', `
-- Traverse Town Explore Mode Setup
KHLocal = KHLocal or {
  speed = 0.115,
  cooldown = 0,
  lastPrompt = nil,
  walkTarget = nil,
  menuOpen = false
}

local function kh_init_flag(key, defVal)
  if pixos.get_flag(key) == nil then
    pixos.set_flag(key, defVal)
  end
end

KH_SPRITE_SCRIPTS = {
  donald = 'sprite/trio_reunion',
  goofy = 'sprite/trio_reunion',
  riku = 'sprite/riku_cameo',
  kairi = 'sprite/kairi_vision',
  cid = 'sprite/cid_shop',
  leon = 'sprite/leon_talk',
  aerith = 'sprite/aerith_talk',
  postbox = 'sprite/postbox_mail',
  trinity_blue = 'sprite/blue_trinity',
  gizmo_bell = 'sprite/gizmo_bell',
  save_first = 'sprite/save_point',
  save_third = 'sprite/save_point',
  chest_postcard_1 = 'sprite/chest_postcard_1',
  chest_postcard_2 = 'sprite/chest_postcard_2',
  chest_postcard_3 = 'sprite/chest_postcard_3',
  shadow_third = 'sprite/shadow_battle',
  soldier_second_w = 'sprite/soldier_battle',
  soldier_third = 'sprite/soldier_battle',
  nocturne_second_e = 'sprite/nocturne_battle',
  nocturne_waterway = 'sprite/nocturne_battle',
  guard_armor = 'sprite/guard_armor_boss',
  portal_to_second = 'sprite/to_second_district',
  portal_to_third = 'sprite/to_third_district',
  portal_to_waterway = 'sprite/to_secret_waterway',
  portal_second_to_first = 'sprite/to_first_district',
  portal_second_to_third = 'sprite/to_third_district',
  portal_third_to_first = 'sprite/to_first_district',
  portal_third_to_second = 'sprite/to_second_district',
  portal_waterway_to_first = 'sprite/to_first_district',
}

pixos.register_mode('explore', {
  picker = true,
  setup = function(params)
    kh_init_flag('kh_hp', 420)
    kh_init_flag('kh_max_hp', 420)
    kh_init_flag('kh_mp', 90)
    kh_init_flag('kh_max_mp', 90)
    kh_init_flag('kh_potions', 4)
    kh_init_flag('kh_ethers', 2)
    kh_init_flag('kh_munny', 250)
    kh_init_flag('kh_trio_united', false)
    kh_init_flag('kh_intro_played', false)
    kh_init_flag('kh_riku_met', false)
    kh_init_flag('kh_kairi_vision', false)
    kh_init_flag('kh_guard_armor_defeated', false)
    kh_init_flag('kh_keyhole_sealed', false)
    kh_init_flag('kh_bell_rings', 0)
    kh_init_flag('kh_postcards_held', 0)
    kh_init_flag('kh_postcards_mailed', 0)
    kh_init_flag('kh_blue_trinity_done', false)
    kh_init_flag('kh_brave_charm', false)
    kh_init_flag('kh_enemy_target', 'shadow')

    KHLocal.menuOpen = false
    KHLocal.walkTarget = nil
    pixos.reset_hud()
    pixos.camera_hd2d_preset()
    pixos.bind_camera('avatar')
    pixos.set_post_effect('bloom', { uThreshold = 0.92, uIntensity = 0.10, uRadius = 1.2 })
    pixos.set_post_effect('vignette', { uIntensity = 0.18, uSoftness = 0.72 })
    pixos.hide_action_menu()
    return {}
  end,
  onSelect = function(zone, target, cell, selType, params)
    if KHLocal.menuOpen then return true end
    local world = pixos.get_world()
    if world and (pixos.from(world, '_pendingMessage') or pixos.from(world, '_pendingChoice')) then
      return true
    end
    if selType == 'sprite' and target then
      local sid = pixos.from(target, 'id')
      if sid and sid ~= 'avatar' then
        local trig = KH_SPRITE_SCRIPTS[sid]
        if trig then
          KHLocal.walkTarget = nil
          pixos.run_trigger(trig)
          return true
        end
      end
      return true
    elseif selType == 'tile' and type(target) == 'number' and type(cell) == 'number' then
      local gx = cell + 0.5
      local gy = target + 0.5
      if pixos.can_walk(gx, gy, 'avatar') then
        KHLocal.walkTarget = { x = gx, y = gy }
      end
      return true
    end
    return false
  end,
  teardown = function(params)
    KHLocal.menuOpen = false
    KHLocal.walkTarget = nil
    pixos.hide_action_menu()
    pixos.hide_interaction_prompt()
  end
})
`);

writeText('modes/explore/update.pxs', `
-- Traverse Town Explore Update
local function kh_flag(key, defVal)
  local v = pixos.get_flag(key)
  if v == nil then return defVal end
  return v
end

function kh_open_field_menu()
  KHLocal.menuOpen = true
  KHLocal.walkTarget = nil
  pixos.show_action_menu({
    unit = 'Jiminy\\'s Journal',
    items = {
      'Party & Quest Status',
      'Cast Cure (12 MP)',
      'Use Potion (' .. tostring(kh_flag('kh_potions', 4)) .. ')',
      'Use Ether (' .. tostring(kh_flag('kh_ethers', 2)) .. ')',
      'Heartless Skirmish',
      'Resume'
    }
  })
end

local function kh_follow_companions(avatarPos)
  if not kh_flag('kh_trio_united', false) then return end
  local followers = {
    { id = 'donald', ox = -1.1, oy = 0.8 },
    { id = 'goofy', ox = 1.1, oy = 0.8 },
  }
  for _, f in ipairs(followers) do
    local cpos = pixos.get_sprite_pos(f.id)
    if cpos and type(cpos[1]) == 'number' and type(cpos[2]) == 'number' then
      local tx = avatarPos[1] + f.ox
      local ty = avatarPos[2] + f.oy
      local dx = tx - cpos[1]
      local dy = ty - cpos[2]
      local dist = math.sqrt(dx * dx + dy * dy)
      if dist > 0.65 and dist < 9.0 then
        local spd = dist > 2.4 and 0.105 or 0.075
        local sx = (dx / dist) * spd
        local sy = (dy / dist) * spd
        if pixos.can_walk(cpos[1] + sx, cpos[2] + sy, f.id) then
          pixos.move_sprite(f.id, sx, sy)
        elseif pixos.can_walk(cpos[1] + sx, cpos[2], f.id) then
          pixos.move_sprite(f.id, sx, 0)
        elseif pixos.can_walk(cpos[1], cpos[2] + sy, f.id) then
          pixos.move_sprite(f.id, 0, sy)
        end
      end
    end
  end
end

return function(time, params)
  local world = pixos.get_world()
  if world and pixos.from(world, 'isPaused') then return end
  if KHLocal.cooldown > 0 then
    KHLocal.cooldown = math.max(0, KHLocal.cooldown - 16.67)
  end

  if pixos.is_input_locked() or (world and (pixos.from(world, '_pendingMessage') or pixos.from(world, '_pendingChoice'))) then
    return
  end

  if pixos.is_action_pressed('cam_left') then pixos.camera_snap_yaw(-90) end
  if pixos.is_action_pressed('cam_right') then pixos.camera_snap_yaw(90) end
  if pixos.is_action_pressed('cam_pitch') then pixos.camera_cycle_pitch() end

  if pixos.is_action_pressed('menu') or (KHLocal.menuOpen and pixos.is_action_pressed('cancel')) then
    if KHLocal.menuOpen then
      KHLocal.menuOpen = false
      pixos.hide_action_menu()
    else
      kh_open_field_menu()
    end
    return
  end

  if KHLocal.menuOpen then
    local chosen = pixos.consume_menu_action()
    if chosen then
      if chosen == 'Party & Quest Status' then
        KHLocal.menuOpen = false
        pixos.hide_action_menu()
        local partyStr = kh_flag('kh_trio_united', false) and 'Sora, Donald & Goofy' or 'Sora (Meet Donald & Goofy at the East Cafe!)'
        local goal = 'Unite with Donald & Goofy in First District.'
        if kh_flag('kh_keyhole_sealed', false) then
          goal = 'Keyhole Sealed! Visit Riku in 2nd District & Kairi in the Secret Waterway.'
        elseif kh_flag('kh_guard_armor_defeated', false) then
          goal = 'Ring the Gizmo Shop Bell 3 times in Second District!'
        elseif kh_flag('kh_trio_united', false) then
          goal = 'Head north to Second District and confront Guard Armor!'
        end
        pixos.show_dialogue(
          'Party: ' .. partyStr ..
          ' | HP ' .. tostring(kh_flag('kh_hp', 420)) .. '/' .. tostring(kh_flag('kh_max_hp', 420)) ..
          ' | MP ' .. tostring(kh_flag('kh_mp', 90)) .. '/' .. tostring(kh_flag('kh_max_mp', 90)) ..
          ' | Munny: ' .. tostring(kh_flag('kh_munny', 250)) ..
          ' | Postcards: ' .. tostring(kh_flag('kh_postcards_mailed', 0)) .. '/3' ..
          ' | Objective: ' .. goal,
          { speaker = 'Jiminy\\'s Journal', portrait = 'textures/portraits/sora.png' }
        )
      elseif string.find(chosen, 'Cast Cure', 1, true) then
        local mp = kh_flag('kh_mp', 90)
        local hp = kh_flag('kh_hp', 420)
        local maxHp = kh_flag('kh_max_hp', 420)
        if mp >= 12 then
          pixos.set_flag('kh_mp', mp - 12)
          hp = math.min(maxHp, hp + 210)
          pixos.set_flag('kh_hp', hp)
          pixos.play_sfx('audio/sfx/sfx_cure.wav')
          pixos.show_banner('CURE! HP ' .. tostring(hp) .. '/' .. tostring(maxHp), '#4ade80', 1300)
        else
          pixos.show_banner('Not enough MP (needs 12 MP)!', '#ef4444', 1100)
        end
        kh_open_field_menu()
      elseif string.find(chosen, 'Use Potion', 1, true) then
        local pots = kh_flag('kh_potions', 4)
        local hp = kh_flag('kh_hp', 420)
        local maxHp = kh_flag('kh_max_hp', 420)
        if pots > 0 then
          pixos.set_flag('kh_potions', pots - 1)
          hp = math.min(maxHp, hp + 200)
          pixos.set_flag('kh_hp', hp)
          pixos.play_sfx('audio/sfx/sfx_cure.wav')
          pixos.show_banner('POTION! HP ' .. tostring(hp) .. '/' .. tostring(maxHp), '#4ade80', 1300)
        else
          pixos.show_banner('No Potions left!', '#ef4444', 1100)
        end
        kh_open_field_menu()
      elseif string.find(chosen, 'Use Ether', 1, true) then
        local eth = kh_flag('kh_ethers', 2)
        local mp = kh_flag('kh_mp', 90)
        local maxMp = kh_flag('kh_max_mp', 90)
        if eth > 0 then
          pixos.set_flag('kh_ethers', eth - 1)
          mp = math.min(maxMp, mp + 45)
          pixos.set_flag('kh_mp', mp)
          pixos.play_sfx('audio/sfx/sfx_trinity.wav')
          pixos.show_banner('ETHER! MP ' .. tostring(mp) .. '/' .. tostring(maxMp), '#38bdf8', 1300)
        else
          pixos.show_banner('No Ethers left!', '#ef4444', 1100)
        end
        kh_open_field_menu()
      elseif chosen == 'Heartless Skirmish' then
        KHLocal.menuOpen = false
        pixos.hide_action_menu()
        pixos.set_flag('kh_enemy_target', 'shadow')
        pixos.set_mode('battle')
      elseif chosen == 'Resume' or chosen == '__cancel__' then
        KHLocal.menuOpen = false
        pixos.hide_action_menu()
      end
    end
    return
  end

  local pos = pixos.get_sprite_pos('avatar')
  if not pos then return end

  local dx, dy = 0, 0
  if pixos.is_action_held('move_up') then dy = -1
  elseif pixos.is_action_held('move_down') then dy = 1 end
  if pixos.is_action_held('move_left') then dx = -1
  elseif pixos.is_action_held('move_right') then dx = 1 end

  if dx ~= 0 or dy ~= 0 then
    KHLocal.walkTarget = nil
    local rel = pixos.camera_move_relative(dx, dy)
    local rfx = (rel and pixos.from(rel, 'fx')) or dx
    local rfy = (rel and pixos.from(rel, 'fy')) or dy
    local mag = math.sqrt(rfx * rfx + rfy * rfy)
    if mag > 0.001 then
      local sx = (rfx / mag) * KHLocal.speed
      local sy = (rfy / mag) * KHLocal.speed
      if pixos.can_walk(pos[1] + sx, pos[2] + sy, 'avatar') then
        pixos.move_sprite('avatar', sx, sy)
      elseif pixos.can_walk(pos[1] + sx, pos[2], 'avatar') then
        pixos.move_sprite('avatar', sx, 0)
      elseif pixos.can_walk(pos[1], pos[2] + sy, 'avatar') then
        pixos.move_sprite('avatar', 0, sy)
      end
    end
  elseif KHLocal.walkTarget then
    local tx = KHLocal.walkTarget.x - pos[1]
    local ty = KHLocal.walkTarget.y - pos[2]
    local dist = math.sqrt(tx * tx + ty * ty)
    if dist < 0.18 then
      KHLocal.walkTarget = nil
    else
      local sx = (tx / dist) * KHLocal.speed
      local sy = (ty / dist) * KHLocal.speed
      if pixos.can_walk(pos[1] + sx, pos[2] + sy, 'avatar') then
        pixos.move_sprite('avatar', sx, sy)
      elseif pixos.can_walk(pos[1] + sx, pos[2], 'avatar') then
        pixos.move_sprite('avatar', sx, 0)
      elseif pixos.can_walk(pos[1], pos[2] + sy, 'avatar') then
        pixos.move_sprite('avatar', 0, sy)
      else
        KHLocal.walkTarget = nil
      end
    end
  end

  local zone = world and pixos.from(world, 'currentZoneId') or 'first_district'
  if zone == 'first_district' then
    kh_follow_companions(pos)
  end

  local targets = {}
  if zone == 'first_district' then
    targets = {
      { x = 3.5, y = 10.2, prompt = '[E] Speak with Cid (Accessory Shop)', script = 'sprite/cid_shop' },
      { x = 10.2, y = 4.2, prompt = '[E] Speak with Leon', script = 'sprite/leon_talk' },
      { x = 6.2, y = 12.2, prompt = '[E] Traverse Town Postbox', script = 'sprite/postbox_mail' },
      { x = 3.2, y = 7.2, prompt = '[E] Blue Trinity Mark', script = 'sprite/blue_trinity' },
      { x = 3.2, y = 12.8, prompt = '[E] Save Point (Restore HP/MP)', script = 'sprite/save_point' },
      { x = 15.5, y = 13.2, prompt = '[E] Open Treasure Chest', script = 'sprite/chest_postcard_1' },
      { x = 8.8, y = 2.4, prompt = '[E] Enter Second District (Gizmo Plaza)', script = 'sprite/to_second_district' },
      { x = 16.0, y = 6.0, prompt = '[E] Enter Third District', script = 'sprite/to_third_district' },
      { x = 15.0, y = 15.0, prompt = '[E] Enter Alleyway & Secret Waterway', script = 'sprite/to_secret_waterway' },
    }
    local dp = pixos.get_sprite_pos('donald')
    if dp and type(dp[1]) == 'number' then
      table.insert(targets, { x = dp[1], y = dp[2], prompt = '[E] Talk to Donald & Goofy', script = 'sprite/trio_reunion' })
    end
    local gp = pixos.get_sprite_pos('goofy')
    if gp and type(gp[1]) == 'number' then
      table.insert(targets, { x = gp[1], y = gp[2], prompt = '[E] Talk to Goofy & Donald', script = 'sprite/trio_reunion' })
    end
  elseif zone == 'second_district' then
    targets = {
      { x = 8.8, y = 3.2, prompt = '[E] Ring Gizmo Shop Bell', script = 'sprite/gizmo_bell' },
      { x = 15.6, y = 7.2, prompt = '[E] Approach Riku on the Overlook', script = 'sprite/riku_cameo' },
      { x = 1.8, y = 6.2, prompt = '[E] Open Hotel Balcony Chest', script = 'sprite/chest_postcard_2' },
      { x = 8.8, y = 16.2, prompt = '[E] Return to First District', script = 'sprite/to_first_district' },
      { x = 16.0, y = 12.5, prompt = '[E] Enter Third District', script = 'sprite/to_third_district' },
    }
    if not kh_flag('kh_guard_armor_defeated', false) and pixos.get_sprite_pos('guard_armor') then
      table.insert(targets, { x = 8.8, y = 12.6, prompt = '[E] Confront Guard Armor!', script = 'sprite/guard_armor_boss' })
    end
    if pixos.get_sprite_pos('soldier_second_w') then
      table.insert(targets, { x = 2.2, y = 11.4, prompt = '[E] Fight Soldier Heartless', script = 'sprite/soldier_battle' })
    end
    if pixos.get_sprite_pos('nocturne_second_e') then
      table.insert(targets, { x = 15.4, y = 10.6, prompt = '[E] Fight Red Nocturne Heartless', script = 'sprite/nocturne_battle' })
    end
  elseif zone == 'third_district' then
    targets = {
      { x = 7.8, y = 3.2, prompt = '[E] Speak with Aerith', script = 'sprite/aerith_talk' },
      { x = 4.2, y = 12.8, prompt = '[E] Save Point (Restore HP/MP)', script = 'sprite/save_point' },
      { x = 13.2, y = 3.4, prompt = '[E] Open Terrace Chest', script = 'sprite/chest_postcard_3' },
      { x = 1.4, y = 10.0, prompt = '[E] Return to First District', script = 'sprite/to_first_district' },
      { x = 1.4, y = 3.2, prompt = '[E] Climb to Second District', script = 'sprite/to_second_district' },
    }
    if pixos.get_sprite_pos('shadow_third') then
      table.insert(targets, { x = 8.2, y = 10.2, prompt = '[E] Fight Shadow Heartless', script = 'sprite/shadow_battle' })
    end
    if pixos.get_sprite_pos('soldier_third') then
      table.insert(targets, { x = 11.2, y = 11.2, prompt = '[E] Fight Soldier Heartless', script = 'sprite/soldier_battle' })
    end
  elseif zone == 'secret_waterway' then
    targets = {
      { x = 7.8, y = 3.2, prompt = '[E] Approach the Starlight Vision (Kairi)', script = 'sprite/kairi_vision' },
      { x = 7.8, y = 14.4, prompt = '[E] Return to First District', script = 'sprite/to_first_district' },
    }
    if pixos.get_sprite_pos('nocturne_waterway') then
      table.insert(targets, { x = 11.2, y = 11.8, prompt = '[E] Fight Red Nocturne Heartless', script = 'sprite/nocturne_battle' })
    end
  end

  local near = nil
  local bestDist = 2.15
  for _, t in ipairs(targets) do
    local d = math.sqrt((pos[1] - t.x) ^ 2 + (pos[2] - t.y) ^ 2)
    if d < bestDist then
      bestDist = d
      near = t
    end
  end

  if near then
    if KHLocal.lastPrompt ~= near.prompt then
      pixos.show_interaction_prompt(near.prompt)
      KHLocal.lastPrompt = near.prompt
    end
    if KHLocal.cooldown <= 0 and pixos.is_action_pressed('interact') then
      KHLocal.cooldown = 360
      pixos.run_trigger(near.script)
    end
  elseif KHLocal.lastPrompt then
    pixos.hide_interaction_prompt()
    KHLocal.lastPrompt = nil
  end
end
`);

writeText('modes/battle/setup.pxs', `
-- Traverse Town 3-Hero Active Turn Battle (Shadow, Soldier, Red Nocturne, Guard Armor!)
local function kh_flag(key, defVal)
  local v = pixos.get_flag(key)
  if v == nil then return defVal end
  return v
end

KHBattle = KHBattle or {
  phase = 'player',
  turn = 1,
  activeMember = 'sora',
  enemyTimer = 0,
  phaseTimer = 0,
  enemyId = 'shadow',
  enemyName = 'Shadow Heartless Pack',
  enemyHp = 340,
  enemyMaxHp = 340,
  enemyAtk = 34,
  weakness = 'none',
  donaldHp = 310,
  donaldMaxHp = 310,
  donaldMp = 140,
  donaldMaxMp = 140,
  goofyHp = 510,
  goofyMaxHp = 510,
  goofyMp = 75,
  goofyMaxMp = 75,
  shieldWallTurns = 0,
  soraActed = false,
  donaldActed = false,
  goofyActed = false,
}

function kh_sync_bars()
  local sHp = kh_flag('kh_hp', 420)
  local sMaxHp = kh_flag('kh_max_hp', 420)
  pixos.update_health_bar('Sora', sHp, sMaxHp)
  pixos.update_mp_bar('Sora', kh_flag('kh_mp', 90), kh_flag('kh_max_mp', 90))
  if kh_flag('kh_trio_united', false) then
    pixos.update_health_bar('Donald', KHBattle.donaldHp, KHBattle.donaldMaxHp)
    pixos.update_mp_bar('Donald', KHBattle.donaldMp, KHBattle.donaldMaxMp)
    pixos.update_health_bar('Goofy', KHBattle.goofyHp, KHBattle.goofyMaxHp)
    pixos.update_mp_bar('Goofy', KHBattle.goofyMp, KHBattle.goofyMaxMp)
  end
  pixos.update_health_bar(KHBattle.enemyName, KHBattle.enemyHp, KHBattle.enemyMaxHp)

  local order = {}
  if sHp > 0 then table.insert(order, { name = 'Sora', team = 'ally', active = (KHBattle.phase == 'player' and KHBattle.activeMember == 'sora') }) end
  if kh_flag('kh_trio_united', false) and KHBattle.donaldHp > 0 then
    table.insert(order, { name = 'Donald', team = 'ally', active = (KHBattle.phase == 'player' and KHBattle.activeMember == 'donald') })
  end
  if kh_flag('kh_trio_united', false) and KHBattle.goofyHp > 0 then
    table.insert(order, { name = 'Goofy', team = 'ally', active = (KHBattle.phase == 'player' and KHBattle.activeMember == 'goofy') })
  end
  table.insert(order, { name = KHBattle.enemyName, team = 'enemy', active = (KHBattle.phase == 'enemy' or KHBattle.phase == 'post_enemy') })
  pixos.update_turn_order(order)
end

function kh_open_battle_menu(memberId)
  local trio = kh_flag('kh_trio_united', false)
  local m = memberId or KHBattle.activeMember
  if not trio then m = 'sora' end
  KHBattle.activeMember = m
  KHBattle.phase = 'player'

  local items = {}
  local title = 'Sora (Keyblade)'
  if m == 'sora' then
    items = {
      'Keyblade Combo (Attack)',
      'Sonic Blade (18 MP)',
      'Magic: Fire (10 MP)',
      'Magic: Blizzard (10 MP)',
      'Magic: Cure (12 MP)',
    }
    if trio then table.insert(items, 'Trinity Limit — Starlight (28 MP)') end
    table.insert(items, 'Item: Potion (' .. tostring(kh_flag('kh_potions', 4)) .. ')')
    table.insert(items, 'Retreat')
  elseif m == 'donald' then
    title = 'Donald (Court Mage)'
    items = {
      'Mage Staff Strike',
      'Magic: Firaga Burst (18 MP)',
      'Magic: Blizzara (16 MP)',
      'Magic: Thundara (20 MP)',
      'Magic: Curaga Party (22 MP)',
    }
  else
    title = 'Goofy (Knight Captain)'
    items = {
      'Knight Shield Bash',
      'Goofy Tornado (14 MP)',
      'MP Gift (+35 MP Party, 12 MP)',
      'Shield Wall (Party -45% DMG, 14 MP)',
    }
  end

  local wallTag = KHBattle.shieldWallTurns > 0 and ' · [SHIELD WALL]' or ''
  pixos.show_action_menu({ unit = title, items = items })
  pixos.show_interaction_prompt(KHBattle.enemyName .. ' (' .. tostring(KHBattle.enemyHp) .. '/' .. tostring(KHBattle.enemyMaxHp) .. ' HP)' .. wallTag)
  kh_sync_bars()
end

function kh_advance_after_player()
  local trio = kh_flag('kh_trio_united', false)
  if kh_flag('kh_hp', 420) > 0 and not KHBattle.soraActed then kh_open_battle_menu('sora'); return end
  if trio and KHBattle.donaldHp > 0 and not KHBattle.donaldActed then kh_open_battle_menu('donald'); return end
  if trio and KHBattle.goofyHp > 0 and not KHBattle.goofyActed then kh_open_battle_menu('goofy'); return end
  KHBattle.phase = 'enemy'
  KHBattle.enemyTimer = 1150
  pixos.hide_action_menu()
  pixos.show_banner(KHBattle.enemyName .. ' prepares to strike...', '#a855f7', 1100)
  kh_sync_bars()
end

function kh_resolve_enemy_strike()
  if KHBattle.enemyHp <= 0 then return end
  local isFire = (KHBattle.enemyId == 'red_nocturne')
  pixos.play_sfx(isFire and 'audio/sfx/sfx_magic_fire.wav' or 'audio/sfx/sfx_keyblade.wav')
  pixos.play_pixel_vfx(isFire and 'fire' or 'slash', { targetId = 'avatar' })
  pixos.screen_shake(0.32, 220)

  local isAoE = (KHBattle.enemyId == 'guard_armor' and KHBattle.turn % 2 == 0)
  local dmg = KHBattle.enemyAtk + (isAoE and 20 or 0)
  if KHBattle.shieldWallTurns > 0 then dmg = math.floor(dmg * 0.55) end

  local sHp = kh_flag('kh_hp', 420)
  local trio = kh_flag('kh_trio_united', false)
  if isAoE and trio then
    sHp = math.max(0, sHp - dmg)
    KHBattle.donaldHp = math.max(0, KHBattle.donaldHp - dmg)
    KHBattle.goofyHp = math.max(0, KHBattle.goofyHp - dmg)
    pixos.set_flag('kh_hp', sHp)
    pixos.show_banner('GUARD ARMOR — SPINNING TORSO AoE! -' .. tostring(dmg) .. ' HP!', '#c084fc', 1300)
  else
    sHp = math.max(0, sHp - dmg)
    pixos.set_flag('kh_hp', sHp)
    local atkLabel = isFire and ' casts FIRA on Sora!' or ' strikes Sora!'
    pixos.show_banner(KHBattle.enemyName .. atkLabel .. ' -' .. tostring(dmg) .. ' HP', '#f87171', 1100)
  end

  if KHBattle.shieldWallTurns > 0 then KHBattle.shieldWallTurns = KHBattle.shieldWallTurns - 1 end
  kh_sync_bars()

  if sHp <= 0 then
    KHBattle.phase = 'defeat'
    pixos.hide_action_menu()
    pixos.hide_interaction_prompt()
    pixos.show_banner('Sora fell! Leon carries you back to First District...', '#ef4444', 1800)
    pixos.set_flag('kh_hp', kh_flag('kh_max_hp', 420))
    pixos.set_flag('kh_mp', kh_flag('kh_max_mp', 90))
    kh_exit_battle()
    return
  end

  KHBattle.phase = 'post_enemy'
  KHBattle.phaseTimer = 950
  kh_sync_bars()
end

function kh_exit_battle(opts)
  pixos.hide_action_menu()
  pixos.hide_interaction_prompt()
  pixos.reset_hud()
  if pixos.get_zone_stack_depth and pixos.get_zone_stack_depth() > 0 and pixos.pop_zone then
    local popOpts = opts or {}
    popOpts.mode = 'explore'
    pixos.pop_zone(popOpts)
  else
    pixos.set_mode('explore')
  end
end

pixos.register_mode('battle', {
  picker = true,
  setup = function(params)
    local target = kh_flag('kh_enemy_target', 'shadow')
    KHBattle.phase = 'player'
    KHBattle.turn = 1
    KHBattle.activeMember = 'sora'
    KHBattle.soraActed = false
    KHBattle.donaldActed = false
    KHBattle.goofyActed = false
    KHBattle.shieldWallTurns = 0
    KHBattle.donaldHp = KHBattle.donaldMaxHp
    KHBattle.donaldMp = KHBattle.donaldMaxMp
    KHBattle.goofyHp = KHBattle.goofyMaxHp
    KHBattle.goofyMp = KHBattle.goofyMaxMp
    KHBattle.enemyId = target
    if target == 'guard_armor' then
      KHBattle.enemyName = 'Guard Armor'
      KHBattle.enemyMaxHp = 1280
      KHBattle.enemyAtk = 64
      KHBattle.weakness = 'lightning'
    elseif target == 'soldier' then
      KHBattle.enemyName = 'Soldier Heartless'
      KHBattle.enemyMaxHp = 520
      KHBattle.enemyAtk = 46
      KHBattle.weakness = 'fire'
    elseif target == 'red_nocturne' then
      KHBattle.enemyName = 'Red Nocturne'
      KHBattle.enemyMaxHp = 440
      KHBattle.enemyAtk = 42
      KHBattle.weakness = 'ice'
    else
      KHBattle.enemyName = 'Shadow Heartless Pack'
      KHBattle.enemyMaxHp = 340
      KHBattle.enemyAtk = 34
      KHBattle.weakness = 'none'
    end
    KHBattle.enemyHp = KHBattle.enemyMaxHp
    if pixos.push_zone and pixos.get_zone_stack_depth and pixos.get_zone_stack_depth() == 0 then
      pixos.push_zone('battle_arena', { transition = { effect = 'fade', duration = 300 } })
    end
    pixos.play_bgm(target == 'guard_armor' and 'audio/music/bgm_boss.wav' or 'audio/music/bgm_battle.wav')
    pixos.camera_hd2d_preset()
    pixos.show_banner('HEARTLESS ENCOUNTER — ' .. KHBattle.enemyName, '#fbbf24', 1500)
    kh_open_battle_menu('sora')
    return {}
  end,
  teardown = function(params)
    pixos.hide_action_menu()
    pixos.hide_interaction_prompt()
    pixos.reset_hud()
  end
})
`);

writeText('modes/battle/update.pxs', `
-- Traverse Town 3-Hero Battle Update
local function kh_flag(key, defVal)
  local v = pixos.get_flag(key)
  if v == nil then return defVal end
  return v
end

local function kh_vfx_target()
  if pixos.get_sprite_pos('battle_enemy') then return { targetId = 'battle_enemy' } end
  return { space = 'screen' }
end

return function(time, params)
  local world = pixos.get_world()
  if world and pixos.from(world, 'isPaused') then return end
  if pixos.is_input_locked() or (world and (pixos.from(world, '_pendingMessage') or pixos.from(world, '_pendingChoice'))) then
    return
  end

  local explore = pixos.lib and pixos.lib.explore
  local dt = explore and explore.dt(time, KHBattle) or 16.67

  if KHBattle.phase == 'post_player' then
    KHBattle.phaseTimer = math.max(0, (KHBattle.phaseTimer or 0) - dt)
    if KHBattle.phaseTimer <= 0 then kh_advance_after_player() end
    return
  elseif KHBattle.phase == 'enemy' then
    KHBattle.enemyTimer = math.max(0, (KHBattle.enemyTimer or 0) - dt)
    if KHBattle.enemyTimer <= 0 then kh_resolve_enemy_strike() end
    return
  elseif KHBattle.phase == 'post_enemy' then
    KHBattle.phaseTimer = math.max(0, (KHBattle.phaseTimer or 0) - dt)
    if KHBattle.phaseTimer <= 0 then
      KHBattle.turn = KHBattle.turn + 1
      KHBattle.soraActed = false
      KHBattle.donaldActed = false
      KHBattle.goofyActed = false
      kh_open_battle_menu('sora')
    end
    return
  end

  if KHBattle.phase ~= 'player' then return end
  local chosen = pixos.consume_menu_action()
  if not chosen then return end

  if chosen == '__cancel__' then kh_open_battle_menu(KHBattle.activeMember); return
  elseif chosen == 'Retreat' then kh_exit_battle(); return end

  local bonus = (kh_flag('kh_brave_charm', false) and 30 or 0) + (kh_flag('kh_kairi_vision', false) and 25 or 0)
  local m = KHBattle.activeMember

  if m == 'sora' then
    if string.find(chosen, 'Keyblade Combo', 1, true) then
      pixos.play_sfx('audio/sfx/sfx_keyblade.wav')
      pixos.play_pixel_vfx('slash', kh_vfx_target())
      pixos.hit_stop(70)
      pixos.screen_shake(0.25, 160)
      local dmg = 145 + bonus
      KHBattle.enemyHp = math.max(0, KHBattle.enemyHp - dmg)
      pixos.show_banner('SORA — KEYBLADE COMBO! ' .. tostring(dmg) .. ' DMG', '#fbbf24', 1050)
    elseif string.find(chosen, 'Sonic Blade', 1, true) then
      local mp = kh_flag('kh_mp', 90)
      if mp < 18 then pixos.show_banner('Needs 18 MP!', '#ef4444', 900); kh_open_battle_menu('sora'); return end
      pixos.set_flag('kh_mp', mp - 18)
      pixos.play_sfx('audio/sfx/sfx_keyblade.wav')
      pixos.play_pixel_vfx('slash', kh_vfx_target())
      pixos.screen_shake(0.35, 220)
      local dmg = 265 + bonus
      KHBattle.enemyHp = math.max(0, KHBattle.enemyHp - dmg)
      pixos.show_banner('SORA — SONIC BLADE! ' .. tostring(dmg) .. ' DMG!', '#fde047', 1200)
    elseif string.find(chosen, 'Fire', 1, true) then
      local mp = kh_flag('kh_mp', 90)
      if mp < 10 then pixos.show_banner('Needs 10 MP!', '#ef4444', 900); kh_open_battle_menu('sora'); return end
      pixos.set_flag('kh_mp', mp - 10)
      pixos.play_sfx('audio/sfx/sfx_magic_fire.wav')
      pixos.play_pixel_vfx('fire', kh_vfx_target())
      local dmg = KHBattle.enemyId == 'red_nocturne' and 40 or (KHBattle.weakness == 'fire' and 245 or 175)
      KHBattle.enemyHp = math.max(0, KHBattle.enemyHp - dmg)
      pixos.show_banner('SORA — FIRE! ' .. tostring(dmg) .. ' DMG', '#fb923c', 1050)
    elseif string.find(chosen, 'Blizzard', 1, true) then
      local mp = kh_flag('kh_mp', 90)
      if mp < 10 then pixos.show_banner('Needs 10 MP!', '#ef4444', 900); kh_open_battle_menu('sora'); return end
      pixos.set_flag('kh_mp', mp - 10)
      pixos.play_sfx('audio/sfx/sfx_magic_blizzard.wav')
      pixos.play_pixel_vfx('ice', kh_vfx_target())
      local dmg = KHBattle.weakness == 'ice' and 290 or 165
      KHBattle.enemyHp = math.max(0, KHBattle.enemyHp - dmg)
      pixos.show_banner('SORA — BLIZZARD! ' .. tostring(dmg) .. ' DMG', '#60a5fa', 1050)
    elseif string.find(chosen, 'Cure', 1, true) then
      local mp = kh_flag('kh_mp', 90)
      if mp < 12 then pixos.show_banner('Needs 12 MP!', '#ef4444', 900); kh_open_battle_menu('sora'); return end
      pixos.set_flag('kh_mp', mp - 12)
      pixos.play_sfx('audio/sfx/sfx_cure.wav')
      pixos.play_pixel_vfx('heal_aura', { targetId = 'avatar' })
      pixos.set_flag('kh_hp', math.min(kh_flag('kh_max_hp', 420), kh_flag('kh_hp', 420) + 220))
      pixos.show_banner('SORA — CURE! +220 HP', '#4ade80', 1050)
    elseif string.find(chosen, 'Trinity Limit', 1, true) then
      local mp = kh_flag('kh_mp', 90)
      if mp < 28 then pixos.show_banner('Needs 28 MP!', '#ef4444', 900); kh_open_battle_menu('sora'); return end
      pixos.set_flag('kh_mp', mp - 28)
      pixos.play_sfx('audio/sfx/sfx_trinity.wav')
      pixos.play_pixel_vfx('lightning', kh_vfx_target())
      pixos.hit_stop(120)
      pixos.screen_shake(0.45, 300)
      local dmg = 435 + bonus
      KHBattle.enemyHp = math.max(0, KHBattle.enemyHp - dmg)
      pixos.show_banner('TRINITY LIMIT — STARLIGHT BURST! ' .. tostring(dmg) .. ' DMG!', '#38bdf8', 1450)
    elseif string.find(chosen, 'Potion', 1, true) then
      local pots = kh_flag('kh_potions', 4)
      if pots <= 0 then pixos.show_banner('No Potions left!', '#ef4444', 900); kh_open_battle_menu('sora'); return end
      pixos.set_flag('kh_potions', pots - 1)
      pixos.play_sfx('audio/sfx/sfx_cure.wav')
      pixos.set_flag('kh_hp', math.min(kh_flag('kh_max_hp', 420), kh_flag('kh_hp', 420) + 200))
      pixos.show_banner('POTION! Sora +200 HP', '#4ade80', 1050)
    end
    KHBattle.soraActed = true
  elseif m == 'donald' then
    if string.find(chosen, 'Staff', 1, true) then
      pixos.play_sfx('audio/sfx/sfx_keyblade.wav')
      pixos.play_pixel_vfx('slash', kh_vfx_target())
      local dmg = 95
      KHBattle.enemyHp = math.max(0, KHBattle.enemyHp - dmg)
      pixos.show_banner('DONALD — STAFF BONK! ' .. tostring(dmg) .. ' DMG', '#60a5fa', 1000)
    elseif string.find(chosen, 'Firaga', 1, true) then
      if KHBattle.donaldMp < 18 then pixos.show_banner('Donald needs 18 MP!', '#ef4444', 900); kh_open_battle_menu('donald'); return end
      KHBattle.donaldMp = KHBattle.donaldMp - 18
      pixos.play_sfx('audio/sfx/sfx_magic_fire.wav')
      pixos.play_pixel_vfx('fire', kh_vfx_target())
      local dmg = KHBattle.enemyId == 'red_nocturne' and 50 or (KHBattle.weakness == 'fire' and 320 or 245)
      KHBattle.enemyHp = math.max(0, KHBattle.enemyHp - dmg)
      pixos.show_banner('DONALD — FIRAGA BURST! ' .. tostring(dmg) .. ' DMG!', '#fb923c', 1150)
    elseif string.find(chosen, 'Blizzara', 1, true) then
      if KHBattle.donaldMp < 16 then pixos.show_banner('Donald needs 16 MP!', '#ef4444', 900); kh_open_battle_menu('donald'); return end
      KHBattle.donaldMp = KHBattle.donaldMp - 16
      pixos.play_sfx('audio/sfx/sfx_magic_blizzard.wav')
      pixos.play_pixel_vfx('ice', kh_vfx_target())
      local dmg = KHBattle.weakness == 'ice' and 340 or 230
      KHBattle.enemyHp = math.max(0, KHBattle.enemyHp - dmg)
      pixos.show_banner('DONALD — BLIZZARA! ' .. tostring(dmg) .. ' DMG!', '#60a5fa', 1150)
    elseif string.find(chosen, 'Thundara', 1, true) then
      if KHBattle.donaldMp < 20 then pixos.show_banner('Donald needs 20 MP!', '#ef4444', 900); kh_open_battle_menu('donald'); return end
      KHBattle.donaldMp = KHBattle.donaldMp - 20
      pixos.play_sfx('audio/sfx/sfx_magic_thunder.wav')
      pixos.play_pixel_vfx('lightning', kh_vfx_target())
      local dmg = KHBattle.weakness == 'lightning' and 340 or 265
      KHBattle.enemyHp = math.max(0, KHBattle.enemyHp - dmg)
      pixos.show_banner('DONALD — THUNDARA! ' .. tostring(dmg) .. ' DMG!', '#facc15', 1150)
    elseif string.find(chosen, 'Curaga', 1, true) then
      if KHBattle.donaldMp < 22 then pixos.show_banner('Donald needs 22 MP!', '#ef4444', 900); kh_open_battle_menu('donald'); return end
      KHBattle.donaldMp = KHBattle.donaldMp - 22
      pixos.play_sfx('audio/sfx/sfx_cure.wav')
      pixos.play_pixel_vfx('heal_aura', { targetId = 'avatar' })
      pixos.set_flag('kh_hp', math.min(kh_flag('kh_max_hp', 420), kh_flag('kh_hp', 420) + 240))
      KHBattle.donaldHp = math.min(KHBattle.donaldMaxHp, KHBattle.donaldHp + 200)
      KHBattle.goofyHp = math.min(KHBattle.goofyMaxHp, KHBattle.goofyHp + 240)
      pixos.show_banner('DONALD — CURAGA! PARTY HEALED!', '#4ade80', 1200)
    end
    KHBattle.donaldActed = true
  else
    if string.find(chosen, 'Shield Bash', 1, true) then
      pixos.play_sfx('audio/sfx/sfx_keyblade.wav')
      pixos.play_pixel_vfx('slash', kh_vfx_target())
      local dmg = 130
      KHBattle.enemyHp = math.max(0, KHBattle.enemyHp - dmg)
      pixos.show_banner('GOOFY — KNIGHT SHIELD BASH! ' .. tostring(dmg) .. ' DMG', '#4ade80', 1050)
    elseif string.find(chosen, 'Tornado', 1, true) then
      if KHBattle.goofyMp < 14 then pixos.show_banner('Goofy needs 14 MP!', '#ef4444', 900); kh_open_battle_menu('goofy'); return end
      KHBattle.goofyMp = KHBattle.goofyMp - 14
      pixos.play_sfx('audio/sfx/sfx_keyblade.wav')
      pixos.play_pixel_vfx('slash', kh_vfx_target())
      pixos.screen_shake(0.3, 200)
      local dmg = 225
      KHBattle.enemyHp = math.max(0, KHBattle.enemyHp - dmg)
      pixos.show_banner('GOOFY — GOOFY TORNADO! ' .. tostring(dmg) .. ' DMG!', '#34d399', 1150)
    elseif string.find(chosen, 'MP Gift', 1, true) then
      if KHBattle.goofyMp < 12 then pixos.show_banner('Goofy needs 12 MP!', '#ef4444', 900); kh_open_battle_menu('goofy'); return end
      KHBattle.goofyMp = KHBattle.goofyMp - 12
      pixos.set_flag('kh_mp', math.min(kh_flag('kh_max_mp', 90), kh_flag('kh_mp', 90) + 35))
      KHBattle.donaldMp = math.min(KHBattle.donaldMaxMp, KHBattle.donaldMp + 35)
      pixos.play_sfx('audio/sfx/sfx_trinity.wav')
      pixos.show_banner('GOOFY — MP GIFT! SORA & DONALD +35 MP!', '#38bdf8', 1200)
    elseif string.find(chosen, 'Shield Wall', 1, true) then
      if KHBattle.goofyMp < 14 then pixos.show_banner('Goofy needs 14 MP!', '#ef4444', 900); kh_open_battle_menu('goofy'); return end
      KHBattle.goofyMp = KHBattle.goofyMp - 14
      KHBattle.shieldWallTurns = 2
      pixos.play_sfx('audio/sfx/sfx_trinity.wav')
      pixos.show_banner('GOOFY — SHIELD WALL! PARTY -45% DMG FOR 2 TURNS!', '#4ade80', 1250)
    end
    KHBattle.goofyActed = true
  end

  kh_sync_bars()
  if KHBattle.enemyHp <= 0 then
    KHBattle.phase = 'victory'
    pixos.hide_action_menu()
    pixos.hide_interaction_prompt()
    pixos.play_sfx('audio/sfx/sfx_victory.wav')
    local munnyGain = KHBattle.enemyId == 'guard_armor' and 350 or (KHBattle.enemyId == 'soldier' and 140 or 100)
    pixos.set_flag('kh_munny', kh_flag('kh_munny', 250) + munnyGain)
    pixos.set_flag('kh_potions', kh_flag('kh_potions', 4) + 1)
    if KHBattle.enemyId == 'guard_armor' then
      pixos.set_flag('kh_guard_armor_defeated', true)
      pixos.show_banner('GUARD ARMOR VANQUISHED! Ring the Gizmo Bell to reveal the Keyhole!', '#fbbf24', 2400)
      kh_exit_battle({ removeSpriteIds = { 'guard_armor' } })
    else
      pixos.show_banner(KHBattle.enemyName .. ' DEFEATED! +' .. tostring(munnyGain) .. ' Munny & +1 Potion!', '#4ade80', 1500)
      kh_exit_battle()
    end
    return
  end

  KHBattle.phase = 'post_player'
  KHBattle.phaseTimer = 680
  pixos.hide_action_menu()
  kh_sync_bars()
end
`);

// ============================================================================
// 8. ZONE & SPRITE TRIGGERS (.pxs)
// ============================================================================
writeText('triggers/zone/first_district_load.pxs', `
pixos.reset_hud_theme()
pixos.play_bgm('audio/music/bgm_traverse_town.wav')
pixos.show_banner('Traverse Town — First District (WASD/Click · E Interact · M Journal)', '#fbbf24', 2400)
if not pixos.get_flag('kh_intro_played') then
  pixos.set_flag('kh_intro_played', true)
  pixos.play_cutscene('cutscenes/awakening_first_district.pxc')
end
`);

writeText('triggers/zone/second_district_load.pxs', `
pixos.play_bgm('audio/music/bgm_traverse_town.wav')
pixos.show_banner('Traverse Town — Second District (Gizmo Fountain Plaza)', '#38bdf8', 2200)
if pixos.get_flag('kh_guard_armor_defeated') and pixos.get_sprite_pos('guard_armor') then
  pixos.hide_sprite('guard_armor')
end
`);

writeText('triggers/zone/third_district_load.pxs', `
pixos.play_bgm('audio/music/bgm_traverse_town.wav')
pixos.show_banner('Traverse Town — Third District (Mystic Courtyard)', '#c084fc', 2200)
`);

writeText('triggers/zone/secret_waterway_load.pxs', `
pixos.play_bgm('audio/music/bgm_traverse_town.wav')
pixos.show_banner('Traverse Town — Alleyway & Secret Waterway', '#60a5fa', 2200)
`);

writeText('triggers/sprite/trio_reunion.pxs', `
if not pixos.get_flag('kh_trio_united') then
  pixos.play_cutscene('cutscenes/trio_reunion.pxc', {
    onEnd = function()
      pixos.set_flag('kh_trio_united', true)
      pixos.unlock_trophy('trio_united', 'All for One')
      pixos.play_sfx('audio/sfx/sfx_trinity.wav')
      pixos.show_banner('DONALD & GOOFY JOINED YOUR PARTY! (Blue Trinity & Trinity Limit Unlocked!)', '#38bdf8', 2500)
    end
  })
else
  pixos.show_dialogue(
    'Donald: "Stay sharp, Sora! That Guard Armor in Second District won\\'t stand a chance against my Firaga!"  Goofy: "Hyuck! And I\\'ll keep my Knight\\'s Shield ready!"',
    { speaker = 'Donald & Goofy', portrait = 'textures/portraits/donald.png' }
  )
end
`);

writeText('triggers/sprite/riku_cameo.pxs', `
if not pixos.get_flag('kh_riku_met') then
  pixos.play_cutscene('cutscenes/riku_balcony_cameo.pxc', {
    onEnd = function()
      pixos.set_flag('kh_riku_met', true)
      pixos.play_sfx('audio/sfx/sfx_trinity.wav')
      pixos.show_banner('Crossed Paths with Riku on the Second District Overlook!', '#a5b4fc', 2200)
    end
  })
else
  pixos.show_dialogue(
    'Riku: "Don\\'t fall behind, Sora. Seal this world\\'s Keyhole—and keep looking for Kairi."',
    { speaker = 'Riku', portrait = 'textures/portraits/riku.png' }
  )
end
`);

writeText('triggers/sprite/kairi_vision.pxs', `
if not pixos.get_flag('kh_kairi_vision') then
  pixos.play_cutscene('cutscenes/kairi_waterway_vision.pxc', {
    onEnd = function()
      pixos.set_flag('kh_kairi_vision', true)
      pixos.set_flag('kh_max_mp', 110)
      pixos.set_flag('kh_mp', 110)
      pixos.unlock_trophy('island_memory', 'Memory of the Islands')
      pixos.play_sfx('audio/sfx/sfx_keyhole.wav')
      pixos.show_banner('WAYFINDER PROMISE RECEIVED! (+25 Keyblade DMG & +20 Max MP!)', '#fde047', 2500)
    end
  })
else
  pixos.show_dialogue(
    'A gentle starlight ripples across the Secret Waterway. Kairi\\'s Wayfinder Promise warms Sora\\'s hand.',
    { speaker = 'Secret Waterway', portrait = 'textures/portraits/kairi.png' }
  )
end
`);

writeText('triggers/sprite/cid_shop.pxs', `
local choice = pixos.show_choice(
  'Cid: Welcome to the Traverse Town Accessory Shop! Munny: ' .. tostring(pixos.get_flag('kh_munny') or 250),
  { 'Buy Potion (60 Munny)', 'Buy Ether (90 Munny)', 'Buy Brave Warrior Charm (+ATK, 180 Munny)', 'Just browsing!' }
)
local munny = pixos.get_flag('kh_munny') or 250
if choice == 0 then
  if munny >= 60 then
    pixos.set_flag('kh_munny', munny - 60)
    pixos.set_flag('kh_potions', (pixos.get_flag('kh_potions') or 0) + 1)
    pixos.play_sfx('audio/sfx/sfx_cure.wav')
    pixos.show_banner('Purchased Potion! (-60 Munny)', '#4ade80', 1300)
  else
    pixos.show_dialogue('Cid: Short on Munny, kid! Go clear some Heartless in Second District!', { speaker = 'Cid', portrait = 'textures/portraits/cid.png' })
  end
elseif choice == 1 then
  if munny >= 90 then
    pixos.set_flag('kh_munny', munny - 90)
    pixos.set_flag('kh_ethers', (pixos.get_flag('kh_ethers') or 0) + 1)
    pixos.play_sfx('audio/sfx/sfx_trinity.wav')
    pixos.show_banner('Purchased Ether! (-90 Munny)', '#38bdf8', 1300)
  else
    pixos.show_dialogue('Cid: Ethers aren\\'t cheap—90 Munny flat!', { speaker = 'Cid', portrait = 'textures/portraits/cid.png' })
  end
elseif choice == 2 then
  if pixos.get_flag('kh_brave_charm') then
    pixos.show_dialogue('Cid: You\\'re already wearing my finest Brave Warrior Charm!', { speaker = 'Cid', portrait = 'textures/portraits/cid.png' })
  elseif munny >= 180 then
    pixos.set_flag('kh_munny', munny - 180)
    pixos.set_flag('kh_brave_charm', true)
    pixos.play_sfx('audio/sfx/sfx_victory.wav')
    pixos.show_banner('EQUIPPED BRAVE WARRIOR CHARM! (+30 Keyblade DMG)', '#fbbf24', 1800)
  else
    pixos.show_dialogue('Cid: That beauty costs 180 Munny—worth every piece!', { speaker = 'Cid', portrait = 'textures/portraits/cid.png' })
  end
else
  pixos.show_dialogue('Cid: Keep your eyes peeled for Postcards around town—mail \\'em at that red Postbox down the steps!', { speaker = 'Cid', portrait = 'textures/portraits/cid.png' })
end
`);

writeText('triggers/sprite/leon_talk.pxs', `
if pixos.get_flag('kh_keyhole_sealed') then
  pixos.show_dialogue('You sealed Traverse Town\\'s Keyhole. Whatever waits beyond these stars, Sora—keep that light steady.', { speaker = 'Leon', portrait = 'textures/portraits/leon.png' })
elseif pixos.get_flag('kh_trio_united') then
  pixos.show_dialogue('Good—you teamed up with the court mage and the knight. Head through this north archway into Second District. Guard Armor is prowling the Fountain Plaza—and Soldiers & Red Nocturnes are out in force.', { speaker = 'Leon', portrait = 'textures/portraits/leon.png' })
else
  pixos.show_dialogue('The Keyblade chose you, Sora. Meet the two travelers at the east cafe before venturing into Second District.', { speaker = 'Leon', portrait = 'textures/portraits/leon.png' })
end
`);

writeText('triggers/sprite/aerith_talk.pxs', `
if pixos.get_flag('kh_keyhole_sealed') then
  pixos.show_dialogue('The stars above Traverse Town look brighter already. Check the Secret Waterway south-east of First District if you haven\\'t yet—I sensed a warm light calling for you there.', { speaker = 'Aerith', portrait = 'textures/portraits/aerith.png' })
else
  pixos.show_dialogue('Every world has a hidden Keyhole. Ring the Gizmo Shop Bell in Second District three times once Guard Armor is defeated to reveal Traverse Town\\'s Keyhole.', { speaker = 'Aerith', portrait = 'textures/portraits/aerith.png' })
end
`);

writeText('triggers/sprite/postbox_mail.pxs', `
local held = pixos.get_flag('kh_postcards_held') or 0
local mailed = pixos.get_flag('kh_postcards_mailed') or 0
if held > 0 then
  pixos.set_flag('kh_postcards_held', held - 1)
  mailed = mailed + 1
  pixos.set_flag('kh_postcards_mailed', mailed)
  pixos.play_sfx('audio/sfx/sfx_trinity.wav')
  pixos.set_flag('kh_munny', (pixos.get_flag('kh_munny') or 250) + 120)
  pixos.set_flag('kh_ethers', (pixos.get_flag('kh_ethers') or 2) + 1)
  pixos.show_banner('POSTCARD MAILED (' .. tostring(mailed) .. '/3)! +120 Munny & +1 Ether!', '#fbbf24', 1800)
  if mailed >= 3 then
    pixos.unlock_trophy('postcard_collector', 'Traverse Postman')
    pixos.show_dialogue('You mailed all 3 Traverse Town Postcards! A sparkling Starlight Ribbon pops out of the return slot (+100 Max HP)!', { speaker = 'Postbox', portrait = 'textures/portraits/sora.png' })
    pixos.set_flag('kh_max_hp', 520)
    pixos.set_flag('kh_hp', 520)
  end
else
  pixos.show_dialogue('Traverse Town Postbox (' .. tostring(mailed) .. '/3 Postcards mailed). Search treasure chests across First, Second, and Third Districts for hidden Postcards!', { speaker = 'Postbox', portrait = 'textures/portraits/cid.png' })
end
`);

writeText('triggers/sprite/blue_trinity.pxs', `
if pixos.get_flag('kh_blue_trinity_done') then
  pixos.show_dialogue('The Blue Trinity crest shimmers softly—you already claimed its starlight cache!', { speaker = 'Blue Trinity', portrait = 'textures/portraits/donald.png' })
  return
end
if not pixos.get_flag('kh_trio_united') then
  pixos.show_dialogue('A glowing Blue Trinity emblem! You\\'ll need two trusted companions standing beside you to activate it.', { speaker = 'Blue Trinity', portrait = 'textures/portraits/sora.png' })
  return
end
pixos.set_flag('kh_blue_trinity_done', true)
pixos.unlock_trophy('blue_trinity', 'Trinity Explorer')
pixos.play_sfx('audio/sfx/sfx_trinity.wav')
pixos.play_pixel_vfx('heal_aura', { targetId = 'avatar' })
pixos.set_flag('kh_munny', (pixos.get_flag('kh_munny') or 250) + 200)
pixos.set_flag('kh_potions', (pixos.get_flag('kh_potions') or 4) + 2)
pixos.set_flag('kh_ethers', (pixos.get_flag('kh_ethers') or 2) + 2)
pixos.show_banner('BLUE TRINITY ACTIVATED! +200 Munny, +2 Potions, +2 Ethers!', '#38bdf8', 2200)
`);

writeText('triggers/sprite/gizmo_bell.pxs', `
if pixos.get_flag('kh_keyhole_sealed') then
  pixos.play_sfx('audio/sfx/sfx_bell.wav')
  pixos.show_dialogue('The Gizmo Shop Bell rings sweetly over the peaceful starlit plaza. Traverse Town\\'s Keyhole is sealed!', { speaker = 'Gizmo Bell', portrait = 'textures/portraits/sora.png' })
  return
end
if not pixos.get_flag('kh_guard_armor_defeated') then
  pixos.play_sfx('audio/sfx/sfx_bell.wav')
  pixos.show_dialogue('The bell\\'s chime resonates with the golden Keyhole tile—but Guard Armor\\'s dark presence in the plaza below blocks the light!', { speaker = 'Gizmo Bell', portrait = 'textures/portraits/goofy.png' })
  return
end
local rings = (pixos.get_flag('kh_bell_rings') or 0) + 1
pixos.set_flag('kh_bell_rings', rings)
pixos.play_sfx('audio/sfx/sfx_bell.wav')
if rings < 3 then
  pixos.show_banner('GIZMO BELL CHIMES! (' .. tostring(rings) .. '/3) — Ring it again!', '#fbbf24', 1500)
else
  pixos.set_flag('kh_keyhole_sealed', true)
  pixos.unlock_trophy('keyhole_sealed', 'Guardian of the Light')
  pixos.play_sfx('audio/sfx/sfx_keyhole.wav')
  pixos.play_cutscene('cutscenes/keyhole_sealed.pxc', {
    onEnd = function()
      pixos.show_banner('KEYHOLE OF TRAVERSE TOWN SEALED! TROPHY UNLOCKED!', '#fde047', 2800)
    end
  })
end
`);

writeText('triggers/sprite/save_point.pxs', `
pixos.play_sfx('audio/sfx/sfx_cure.wav')
pixos.play_pixel_vfx('heal_aura', { targetId = 'avatar' })
pixos.set_flag('kh_hp', pixos.get_flag('kh_max_hp') or 420)
pixos.set_flag('kh_mp', pixos.get_flag('kh_max_mp') or 90)
pixos.quick_save()
pixos.show_banner('SAVE POINT — HP & MP Fully Restored! Progress Saved.', '#4ade80', 1800)
`);

for (const idx of [1, 2, 3]) {
  writeText(`triggers/sprite/chest_postcard_${idx}.pxs`, `
local key = 'kh_chest_pc_${idx}'
if pixos.get_flag(key) then
  pixos.show_dialogue('This keyhole treasure chest is already empty.', { speaker = 'Treasure Chest', portrait = 'textures/portraits/sora.png' })
  return
end
pixos.set_flag(key, true)
pixos.set_flag('kh_postcards_held', (pixos.get_flag('kh_postcards_held') or 0) + 1)
pixos.play_sfx('audio/sfx/sfx_trinity.wav')
pixos.show_banner('FOUND TRAVERSE POSTCARD #${idx}! Mail it at the Red Postbox in First District!', '#fbbf24', 2000)
`);
}

writeText('triggers/sprite/shadow_battle.pxs', `pixos.set_flag('kh_enemy_target', 'shadow')\npixos.set_mode('battle')`);
writeText('triggers/sprite/soldier_battle.pxs', `pixos.set_flag('kh_enemy_target', 'soldier')\npixos.set_mode('battle')`);
writeText('triggers/sprite/nocturne_battle.pxs', `pixos.set_flag('kh_enemy_target', 'red_nocturne')\npixos.set_mode('battle')`);

writeText('triggers/sprite/guard_armor_boss.pxs', `
if pixos.get_flag('kh_guard_armor_defeated') then
  pixos.show_dialogue('Guard Armor has been vanquished! Climb the north steps to ring the Gizmo Shop Bell!', { speaker = 'Goofy', portrait = 'textures/portraits/goofy.png' })
  return
end
if not pixos.get_flag('kh_trio_united') then
  pixos.show_dialogue('Donald & Goofy aren\\'t with you yet! Head back to First District\\'s east cafe to unite your party before challenging Guard Armor!', { speaker = 'Leon', portrait = 'textures/portraits/leon.png' })
  return
end
pixos.set_flag('kh_enemy_target', 'guard_armor')
pixos.play_cutscene('cutscenes/guard_armor_descent.pxc', {
  onEnd = function()
    pixos.set_mode('battle')
  end
})
`);

writeText('triggers/sprite/to_first_district.pxs', `pixos.hide_interaction_prompt()\npixos.transition_zone('first_district', 'fade', 480)`);
writeText('triggers/sprite/to_second_district.pxs', `pixos.hide_interaction_prompt()\npixos.transition_zone('second_district', 'fade', 480)`);
writeText('triggers/sprite/to_third_district.pxs', `pixos.hide_interaction_prompt()\npixos.transition_zone('third_district', 'fade', 480)`);
writeText('triggers/sprite/to_secret_waterway.pxs', `pixos.hide_interaction_prompt()\npixos.transition_zone('secret_waterway', 'fade', 480)`);

// ============================================================================
// 9. MANIFEST.JSON (Spritz Format v1.2.0)
// ============================================================================
writeJson('manifest.json', {
  id: 'traverse-town',
  title: 'Traverse Town — The World Between',
  version: '1.1.0',
  format: 'spritz',
  formatVersion: '1.2.0',
  description: "A 2.5HD painterly twilight diorama homage to Kingdom Hearts' Traverse Town: explore First District, Second District's Gizmo Fountain Plaza, Third District's Mystic Courtyard, and the Alleyway & Secret Waterway with 12 8-directional chibi sprites (Sora, Donald, Goofy, Riku, Kairi, Leon, Aerith, Cid, Shadow, Soldier, Red Nocturne & Guard Armor), full-scale European lantern architecture, reflective rain puddles, and 3-hero Active Turn Battle.",
  author: 'PixoSpritz',
  genre: 'Action-JRPG Homage',
  aestheticLineage: 'Classic PS2 Action-JRPG twilight plazas (fan tribute)',
  initialZones: ['first_district'],
  maps: ['first_district', 'second_district', 'third_district', 'secret_waterway', 'battle_arena'],
  modes: ['explore', 'battle'],
  tilesets: ['traverse_town'],
  sprites: [
    ...CHAR_SPRITES.map(c => c.id),
    ...PROP_SPRITES.map(p => p.id),
  ],
  models: [
    'models/diorama-stone-arch.obj',
    'models/diorama-lantern-tower.obj',
    'models/diorama-fountain.obj',
    'models/diorama-cottage-mid.obj',
    'models/diorama-cottage-slate.obj',
    'models/diorama-cottage-thatch.obj',
    'models/diorama-streetlamp.obj',
    'models/diorama-stone-bridge.obj',
    'models/diorama-parapet.obj',
    'models/diorama-stall.obj',
    'models/diorama-bench.obj',
    'models/diorama-crate.obj',
    'models/diorama-barrel.obj',
    'models/diorama-sacks.obj',
    'models/diorama-bush.obj',
  ],
  textures: [
    'textures/traverse_town_tiles.png',
    'textures/skybox_twilight.png',
    ...CHAR_SPRITES.map(c => `textures/sprites/${c.id}.png`),
    ...CHAR_SPRITES.filter(c => c.portrait).map(c => `textures/portraits/${c.id}.png`),
    ...PROP_SPRITES.map(p => `textures/sprites/${p.id}.png`),
  ],
  audio: [
    'audio/music/bgm_traverse_town.wav',
    'audio/music/bgm_battle.wav',
    'audio/music/bgm_boss.wav',
    'audio/sfx/sfx_keyblade.wav',
    'audio/sfx/sfx_magic_fire.wav',
    'audio/sfx/sfx_magic_blizzard.wav',
    'audio/sfx/sfx_magic_thunder.wav',
    'audio/sfx/sfx_cure.wav',
    'audio/sfx/sfx_trinity.wav',
    'audio/sfx/sfx_keyhole.wav',
    'audio/sfx/sfx_bell.wav',
    'audio/sfx/sfx_victory.wav',
  ],
  cutscenes: [
    'cutscenes/awakening_first_district.pxc',
    'cutscenes/trio_reunion.pxc',
    'cutscenes/riku_balcony_cameo.pxc',
    'cutscenes/kairi_waterway_vision.pxc',
    'cutscenes/guard_armor_descent.pxc',
    'cutscenes/keyhole_sealed.pxc',
  ],
  triggers: [
    'triggers/zone/first_district_load.pxs',
    'triggers/zone/second_district_load.pxs',
    'triggers/zone/third_district_load.pxs',
    'triggers/zone/secret_waterway_load.pxs',
    'triggers/sprite/trio_reunion.pxs',
    'triggers/sprite/riku_cameo.pxs',
    'triggers/sprite/kairi_vision.pxs',
    'triggers/sprite/cid_shop.pxs',
    'triggers/sprite/leon_talk.pxs',
    'triggers/sprite/aerith_talk.pxs',
    'triggers/sprite/postbox_mail.pxs',
    'triggers/sprite/blue_trinity.pxs',
    'triggers/sprite/gizmo_bell.pxs',
    'triggers/sprite/save_point.pxs',
    'triggers/sprite/chest_postcard_1.pxs',
    'triggers/sprite/chest_postcard_2.pxs',
    'triggers/sprite/chest_postcard_3.pxs',
    'triggers/sprite/shadow_battle.pxs',
    'triggers/sprite/soldier_battle.pxs',
    'triggers/sprite/nocturne_battle.pxs',
    'triggers/sprite/guard_armor_boss.pxs',
    'triggers/sprite/to_first_district.pxs',
    'triggers/sprite/to_second_district.pxs',
    'triggers/sprite/to_third_district.pxs',
    'triggers/sprite/to_secret_waterway.pxs',
  ],
  characters: [
    'characters/sora.json',
    'characters/donald.json',
    'characters/goofy.json',
    'characters/riku.json',
    'characters/kairi.json',
    'characters/leon.json',
  ],
  data: {
    classes: 'data/classes.json',
    skills: 'data/skills.json',
    items: 'data/items.json',
    statuses: 'data/statuses.json',
    outfits: 'data/outfits.json',
    stages: 'data/stages.json',
  },
  vfx: [
    'vfx/sonic_blade.vfx.json',
    'vfx/trinity_limit.vfx.json',
    'vfx/keyhole_seal.vfx.json',
  ],
  theme: {
    preset: 'royal-velvet',
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
    titleFontFamily: "Georgia, 'Palatino Linotype', 'Book Antiqua', serif",
    fontSize: 13,
    titleFontSize: 12,
    letterSpacing: '0.08em',
    textShadow: '0 1px 3px rgba(0, 0, 0, 0.8)',
    panelBg: 'rgba(16, 23, 44, 0.94)',
    panelBgSecondary: 'rgba(10, 14, 30, 0.97)',
    panelBorder: '#fbbf24',
    innerBorderColor: '#38bdf8',
    ornamentColor: '#fde047',
    accentColor: '#fbbf24',
    textColor: '#f8fafc',
    mutedTextColor: '#a5b4fc',
    selectionBg: 'rgba(251, 191, 36, 0.22)',
    selectionBorder: '#fde047',
    dangerColor: '#ef4444',
    successColor: '#4ade80',
    hpBarColor: '#4ade80',
    mpBarColor: '#38bdf8',
    enemyBarColor: '#c084fc',
    staminaBarColor: '#fbbf24',
    borderRadius: 6,
    borderWidth: 2,
    panelPadding: 12,
    itemPadding: '7px 12px',
    itemGap: 4,
    backdropBlur: 10,
    shadowDepth: 'deep',
    frameStyle: 'filigree',
    cornerOrnament: 'filigree',
    headerDecoration: 'flourish',
    bgPattern: 'weave',
    cursorSymbol: '✦',
    portraitStyle: 'smooth',
    portraitShape: 'rounded',
  },
  settings: {
    resolution: [1280, 720],
    fullscreen: false,
    musicVolume: 0.72,
    sfxVolume: 0.9,
    language: 'en',
    movement: {
      mode: 'snap-to-tile',
      basis: 'tile',
      diagonals: true,
      speed: 3.6,
    },
  },
  saveConfig: {
    enabled: true,
    slots: 3,
    autosave: true,
    autosaveInterval: 300,
    quicksave: true,
    includeFlags: true,
    includeInventory: true,
  },
  hud: {
    showControlsHint: true,
    showZoneBanner: true,
    showPartyBar: true,
    showMinimap: true,
  },
  menus: {
    start: {
      title: 'TRAVERSE TOWN — THE WORLD BETWEEN',
      items: [
        { label: 'Awaken in First District', action: 'new_game' },
        { label: 'Continue / Load Save', action: 'open_saves' },
        { label: 'Trophies', action: 'open_trophies' },
        { label: 'Controls', action: 'open_controls' },
      ],
    },
    pause: {
      title: "JIMINY'S JOURNAL",
      items: ['Resume', 'Party & Quest Status', 'Controls'],
    },
  },
  trophies: [
    { id: 'trio_united', title: 'All for One', description: 'Unite Sora, Donald, and Goofy in Traverse Town.' },
    { id: 'blue_trinity', title: 'Trinity Explorer', description: "Activate the Blue Trinity mark by Cid's Accessory Shop." },
    { id: 'postcard_collector', title: 'Traverse Postman', description: 'Find and mail all 3 hidden Postcards at the Red Postbox.' },
    { id: 'island_memory', title: 'Memory of the Islands', description: 'Discover the starlight vision of Kairi in the Secret Waterway.' },
    { id: 'keyhole_sealed', title: 'Guardian of the Light', description: 'Defeat Guard Armor and seal the Keyhole of Traverse Town.' },
  ],
  controls: {
    Move: 'WASD / Arrows / Click',
    Interact: 'E / Space',
    Camera: 'Q / E · V',
    Journal: 'M / Esc',
  },
  universe: { id: 'standalone', name: 'Standalone' },
  byoc: {
    enabled: true,
    policy: 'base-only',
    allowCrossWorldWardrobe: true,
    allowCrossWorldItems: false,
    allowCrossWorldSkills: false,
    allowCrossWorldStats: false,
    resetToLevel1: true,
    allowedRigProfiles: ['hd2d_96x128_8dir'],
  },
  modding: { allowMods: true },
});

console.log('[traverse-town] Rebuilt flagship 2.5HD diorama maps, Riku/Kairi cameos, Secret Waterway, and 4 Heartless types!');
