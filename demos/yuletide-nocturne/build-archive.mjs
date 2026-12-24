import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDemoWriter, resolveAssetsRoot } from '../../scripts/lib/demoArchiveUtils.mjs';
import JSZip from 'jszip';
import {
  generateYuletideTilesetAtlas,
  generateYuletideOverlaySheet,
  generateYuletideBaseHeroSheet,
  generateYuletideCharacterSheet,
  generateYuletidePortrait,
  generateYuletidePropSheet,
} from './art-renderer.mjs';
import {
  buildBakedSpriteDefinition,
  buildSpritePixoscriptDeclaration,
} from '../../packages/editor/src/previews/model-preview/spriteBakerEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const PXZ_OUT = path.join(ROOT, 'yuletide-nocturne.pxz');

const ASSETS_ROOT = resolveAssetsRoot();
const ASSETS_3D = path.join(ASSETS_ROOT, '3D assets');
const ASSETS_AUDIO = path.join(ASSETS_ROOT, 'Audio');
const ASSETS_UI = path.join(ASSETS_ROOT, 'UI assets');
const HOLIDAY_OBJ = path.join(ASSETS_3D, 'Holiday Kit/Models/OBJ format');

// ---------------------------------------------------------------------------
// File Helpers
// ---------------------------------------------------------------------------
const { writtenFiles, putFile, putJson } = createDemoWriter(ROOT);
function copyAsset(srcAbs, relDest, transformText = null) {
  const existing = path.join(ROOT, relDest);
  try {
    if (fs.existsSync(srcAbs)) {
      if (transformText) {
        putFile(relDest, transformText(fs.readFileSync(srcAbs, 'utf8')));
      } else {
        putFile(relDest, fs.readFileSync(srcAbs));
      }
      return true;
    }
  } catch {
    // Fallback to already-copied in-repo file when GameAssets is unavailable.
  }
  if (fs.existsSync(existing)) {
    if (!writtenFiles.includes(relDest)) writtenFiles.push(relDest);
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// 1. Official Kenney CC0 Holiday Kit 3D Models + UI Border + Studio Audio
// ---------------------------------------------------------------------------
const importedModels = [];
function importHolidayModels(modelNames) {
  copyAsset(
    path.join(HOLIDAY_OBJ, 'Textures/colormap.png'),
    'models/Textures/holiday_colormap.png'
  );
  for (const name of modelNames) {
    const objRel = `models/${name}.obj`;
    const mtlRel = `models/${name}.mtl`;
    if (copyAsset(path.join(HOLIDAY_OBJ, `${name}.obj`), objRel)) {
      importedModels.push(objRel);
    }
    copyAsset(path.join(HOLIDAY_OBJ, `${name}.mtl`), mtlRel, txt =>
      txt.replace(/Textures\/colormap\.png/g, 'Textures/holiday_colormap.png')
    );
  }
}

importHolidayModels([
  'tree-decorated-snow',
  'tree-snow-a',
  'tree-snow-b',
  'cabin-wall-wreath',
  'cabin-doorway',
  'cabin-roof-snow-chimney',
  'present-a-cube',
  'present-a-rectangle',
  'present-b-round',
  'candy-cane-red',
  'candy-cane-green',
  'reindeer',
  'sled-long',
  'snowman-hat',
  'nutcracker',
  'gingerbread-man',
  'lantern',
  'lights-colored',
  'wreath-decorated',
  'rocks-large',
  'rocks-medium',
  'snow-pile',
  'train-locomotive',
  'train-wagon',
]);

copyAsset(
  path.join(ASSETS_UI, 'Fantasy UI Borders/PNG/Default/Border/panel-border-009.png'),
  'textures/ui/panel_border.png'
);

const AUDIO_MAP = [
  ['Music Loops/Loops/Flowing Rocks.ogg', 'audio/music/north_pole_theme.ogg'],
  ['Music Loops/Loops/Mission Plausible.ogg', 'audio/music/workshop_cozy.ogg'],
  ['Music Loops/Loops/Infinite Descent.ogg', 'audio/music/frostfang_lair.ogg'],
  ['Impact Sounds/Audio/footstep_concrete_000.ogg', 'audio/sfx/footstep.ogg'],
  ['RPG Audio/Audio/cloth1.ogg', 'audio/sfx/jump.ogg'],
  ['RPG Audio/Audio/knifeSlice.ogg', 'audio/sfx/slash.ogg'],
  ['Impact Sounds/Audio/impactMetal_heavy_000.ogg', 'audio/sfx/impact.ogg'],
  ['RPG Audio/Audio/handleCoins.ogg', 'audio/sfx/pickup.ogg'],
  ['RPG Audio/Audio/doorOpen_1.ogg', 'audio/sfx/door.ogg'],
  ['Interface Sounds/Audio/confirmation_002.ogg', 'audio/sfx/chime.ogg'],
  ['Interface Sounds/Audio/select_004.ogg', 'audio/sfx/select.ogg'],
  ['Impact Sounds/Audio/impactBell_heavy_000.ogg', 'audio/sfx/sleigh_bells.ogg'],
];

const importedAudio = [];
for (const [srcRel, destRel] of AUDIO_MAP) {
  if (copyAsset(path.join(ASSETS_AUDIO, srcRel), destRel)) {
    importedAudio.push(destRel);
  }
}

// ---------------------------------------------------------------------------
// 2. 3D 2.5HD Winter Tileset (1024x512)
// ---------------------------------------------------------------------------
function r3(v) {
  return Math.round(v * 1000) / 1000;
}
function pushQuad(verts, surfs, p0, p1, p2, p3, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
  verts.push([p0.map(r3), p1.map(r3), p2.map(r3)], [p0.map(r3), p2.map(r3), p3.map(r3)]);
  surfs.push(
    [[r3(u0), r3(v1)], [r3(u1), r3(v1)], [r3(u1), r3(v0)]],
    [[r3(u0), r3(v1)], [r3(u1), r3(v0)], [r3(u0), r3(v0)]]
  );
}
function addBox(verts, surfs, x0, y0, z0, x1, y1, z1) {
  pushQuad(verts, surfs, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
  pushQuad(verts, surfs, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  pushQuad(verts, surfs, [x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]);
  pushQuad(verts, surfs, [x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]);
  pushQuad(verts, surfs, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]);
}
function buildStairs(dir) {
  const verts = [];
  const surfs = [];
  for (let s = 0; s < 4; s++) {
    const f0 = s / 4;
    const f1 = (s + 1) / 4;
    const zTop = (s + 1) / 4;
    if (dir === 'N') addBox(verts, surfs, 0, 1 - f1, 0, 1, 1 - f0, zTop);
    else if (dir === 'E') addBox(verts, surfs, f0, 0, 0, f1, 1, zTop);
    else if (dir === 'W') addBox(verts, surfs, 1 - f1, 0, 0, 1 - f0, 1, zTop);
    else addBox(verts, surfs, 0, f0, 0, 1, f1, zTop);
  }
  return { type: 15, vertices: verts, surfaces: surfs };
}
function buildBridge() {
  const verts = [];
  const surfs = [];
  addBox(verts, surfs, 0, 0.04, -0.06, 1, 0.96, 0.1);
  return { type: 15, vertices: verts, surfaces: surfs };
}
function buildWallBlock() {
  const verts = [];
  const surfs = [];
  addBox(verts, surfs, 0, 0, 0, 1, 1, 1.15);
  return { type: 0, vertices: verts, surfaces: surfs };
}

putFile('textures/yuletide_tiles.png', generateYuletideTilesetAtlas());
putJson('tilesets/yuletide/geometry.json', {
  FLAT: {
    type: 15,
    vertices: [
      [[0, 1, 0], [1, 1, 0], [1, 0, 0]],
      [[0, 1, 0], [1, 0, 0], [0, 0, 0]],
    ],
    surfaces: [
      [[0, 1], [1, 1], [1, 0]],
      [[0, 1], [1, 0], [0, 0]],
    ],
  },
  FLAT_BLOCKED: {
    type: 0,
    vertices: [
      [[0, 1, 0], [1, 1, 0], [1, 0, 0]],
      [[0, 1, 0], [1, 0, 0], [0, 0, 0]],
    ],
    surfaces: [
      [[0, 1], [1, 1], [1, 0]],
      [[0, 1], [1, 0], [0, 0]],
    ],
  },
  STAIR_N_3D: buildStairs('N'),
  STAIR_S_3D: buildStairs('S'),
  STAIR_E_3D: buildStairs('E'),
  STAIR_W_3D: buildStairs('W'),
  BRIDGE_3D: buildBridge(),
  WALL_3D: buildWallBlock(),
});

putJson('tilesets/yuletide/tileset.json', {
  name: 'yuletide',
  src: 'yuletide_tiles.png',
  sheetSize: [1024, 512],
  tileSize: 64,
  bgColor: [18, 16, 36],
  textures: {
    SNOW_DRIFT: [0, 0],
    SNOW_HOLLY: [1, 0],
    CANDY_COBBLE: [2, 0],
    WORKSHOP_PARQUET: [3, 0],
    TOY_GEAR_FLOOR: [4, 0],
    FROST_CLIFF: [5, 0],
    TIMBER_WALL: [6, 0],
    ICE_CAVERN_WALL: [7, 0],
    ICE_CAVERN_FLOOR: [8, 0],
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
    CANDY_LANTERN_1: [9, 1],
    CANDY_LANTERN_2: [10, 1],
    CANDY_LANTERN_3: [11, 1],
    CANDY_LANTERN_4: [12, 1],
    ICE_CRYSTAL_1: [13, 1],
    ICE_CRYSTAL_2: [14, 1],
    ICE_CRYSTAL_3: [15, 1],
    ICE_CRYSTAL_4: [0, 2],
  },
  sideTextures: {
    SNOW_DRIFT: 'FROST_CLIFF',
    SNOW_HOLLY: 'FROST_CLIFF',
    CANDY_COBBLE: 'FROST_CLIFF',
    SLEIGH_PAD: 'FROST_CLIFF',
    WORKSHOP_PARQUET: 'TIMBER_WALL',
    TOY_GEAR_FLOOR: 'TIMBER_WALL',
    FESTIVE_RUG: 'TIMBER_WALL',
    ICE_CAVERN_FLOOR: 'ICE_CAVERN_WALL',
  },
  animations: {
    AURORA_WATER_1: {
      frames: ['AURORA_WATER_1', 'AURORA_WATER_2', 'AURORA_WATER_3', 'AURORA_WATER_4'],
      fps: 4,
    },
    HEARTH_FIRE_1: {
      frames: ['HEARTH_FIRE_1', 'HEARTH_FIRE_2', 'HEARTH_FIRE_3', 'HEARTH_FIRE_4'],
      fps: 6,
    },
    CANDY_LANTERN_1: {
      frames: ['CANDY_LANTERN_1', 'CANDY_LANTERN_2', 'CANDY_LANTERN_3', 'CANDY_LANTERN_4'],
      fps: 5,
    },
    ICE_CRYSTAL_1: {
      frames: ['ICE_CRYSTAL_1', 'ICE_CRYSTAL_2', 'ICE_CRYSTAL_3', 'ICE_CRYSTAL_4'],
      fps: 4,
    },
  },
  emissive: {
    CANDY_LANTERN_1: 1.0,
    HEARTH_FIRE_1: 1.0,
    ICE_CRYSTAL_1: 0.92,
    SLEIGH_PAD: 0.72,
  },
  tileLights: {
    CANDY_LANTERN_1: { color: [1.0, 0.82, 0.42], range: 5.0, intensity: 1.3 },
    HEARTH_FIRE_1: { color: [1.0, 0.56, 0.24], range: 5.8, intensity: 1.45 },
    ICE_CRYSTAL_1: { color: [0.46, 0.88, 1.0], range: 4.8, intensity: 1.15 },
    SLEIGH_PAD: { color: [1.0, 0.86, 0.44], range: 4.2, intensity: 1.0 },
  },
  tileMetadata: {
    SNOW_DRIFT: { flags: { solid: false } },
    CANDY_COBBLE: { flags: { solid: false } },
    WORKSHOP_PARQUET: { flags: { solid: false } },
    ICE_CAVERN_FLOOR: { flags: { solid: false } },
    AURORA_WATER_1: { flags: { water: true, solid: true } },
    FROST_CLIFF: { flags: { solid: true } },
    TIMBER_WALL: { flags: { solid: true } },
    ICE_CAVERN_WALL: { flags: { solid: true } },
    STAIR_N: { flags: { stairs: true } },
    STAIR_S: { flags: { stairs: true } },
    STAIR_E: { flags: { stairs: true } },
    STAIR_W: { flags: { stairs: true } },
  },
});

putJson('tilesets/yuletide/tiles.json', {
  SNOW_DRIFT: ['FLAT', 'SNOW_DRIFT', 0],
  SNOW_HOLLY: ['FLAT', 'SNOW_HOLLY', 0],
  CANDY_COBBLE: ['FLAT', 'CANDY_COBBLE', 0],
  WORKSHOP_PARQUET: ['FLAT', 'WORKSHOP_PARQUET', 0],
  TOY_GEAR_FLOOR: ['FLAT', 'TOY_GEAR_FLOOR', 0],
  FESTIVE_RUG: ['FLAT', 'FESTIVE_RUG', 0],
  SLEIGH_PAD: ['FLAT', 'SLEIGH_PAD', 0],
  ICE_CAVERN_FLOOR: ['FLAT', 'ICE_CAVERN_FLOOR', 0],
  CANDY_LANTERN: ['FLAT', 'CANDY_LANTERN_1', 0],
  HEARTH_FIRE: ['FLAT_BLOCKED', 'HEARTH_FIRE_1', 0],
  ICE_CRYSTAL: ['FLAT', 'ICE_CRYSTAL_1', 0],
  WOOD_BRIDGE: ['BRIDGE_3D', 'WOOD_BRIDGE', 0],
  STAIR_N: ['STAIR_N_3D', 'STAIR_N', 0],
  STAIR_S: ['STAIR_S_3D', 'STAIR_S', 0],
  STAIR_E: ['STAIR_E_3D', 'STAIR_E', 0],
  STAIR_W: ['STAIR_W_3D', 'STAIR_W', 0],
  AURORA_WATER: ['FLAT_BLOCKED', 'AURORA_WATER_1', -0.25],
  FROST_WALL: ['WALL_3D', 'FROST_CLIFF', 0],
  TIMBER_WALL: ['WALL_3D', 'TIMBER_WALL', 0],
  ICE_WALL: ['WALL_3D', 'ICE_CAVERN_WALL', 0],
});

// ---------------------------------------------------------------------------
// 3. Modular .pxa Overlays & Cohesive Character / Boss / Prop Sprites
// ---------------------------------------------------------------------------
const OVERLAY_SPECS = [
  {
    id: 'outfit_elf',
    name: 'North Pole Elf Costume (Tunic)',
    slot: 'outfit',
    style: 'elf',
    main: [32, 152, 84],
    accent: [226, 42, 68],
    shareable: true,
    tags: ['christmas', 'holiday', 'elf', 'costume', 'cosmetic'],
  },
  {
    id: 'hat_elf',
    name: 'North Pole Elf Costume (Jingle Cap)',
    slot: 'hat',
    style: 'elf',
    main: [32, 152, 84],
    accent: [226, 42, 68],
    shareable: true,
    tags: ['christmas', 'holiday', 'elf', 'costume', 'cosmetic'],
  },
  {
    id: 'weapon_christmas_wish',
    name: 'The Christmas Wish (Starlight Charm)',
    slot: 'weapon',
    style: 'christmas_wish',
    main: [252, 212, 82],
    accent: [122, 252, 214],
    shareable: true,
    tags: ['christmas', 'holiday', 'first-gift', 'wish'],
  },
  {
    id: 'aura_christmas_wish',
    name: 'Christmas Wish Starlight Aura',
    slot: 'aura',
    style: 'christmas_wish',
    main: [255, 214, 82],
    accent: [118, 255, 214],
    shareable: true,
    tags: ['christmas', 'holiday', 'first-gift', 'wish'],
  },
  {
    id: 'outfit_winter_coat',
    name: 'Midnight Courier Coat',
    slot: 'outfit',
    style: 'winter',
    main: [52, 74, 146],
    accent: [226, 46, 72],
    shareable: true,
    tags: ['christmas', 'winter'],
  },
  {
    id: 'hat_winter_beanie',
    name: 'Starlight Winter Cap',
    slot: 'hat',
    style: 'beanie',
    main: [52, 74, 146],
    accent: [242, 198, 78],
    shareable: true,
    tags: ['christmas', 'winter'],
  },
  {
    id: 'back_holly_cape',
    name: 'Yuletide Holly Mantle',
    slot: 'back',
    style: 'cloak',
    main: [176, 36, 58],
    accent: [248, 206, 78],
    shareable: true,
    tags: ['christmas', 'holiday'],
  },
  {
    id: 'hair_frost_crest',
    name: 'Frost-Crest Hair',
    slot: 'hair',
    style: 'crest',
    main: [232, 212, 168],
    accent: [182, 236, 255],
    shareable: true,
    tags: ['christmas', 'hair'],
  },
  {
    id: 'eyes_starlight',
    name: 'Starlight Gold Eyes',
    slot: 'eyes',
    style: 'starlight',
    main: [248, 202, 68],
    accent: [255, 248, 212],
    shareable: true,
    tags: ['christmas', 'eyes'],
  },
];
const OV = Object.fromEntries(OVERLAY_SPECS.map(o => [o.id, o]));

const SPRITE_SPECS = {
  hero_base: {
    role: 'avatar',
    primary: [226, 222, 236],
    secondary: [232, 228, 240],
    skin: [248, 214, 188],
    eye: [248, 202, 68],
    bg: [22, 24, 52],
    layers: null,
  },
  noel: {
    role: 'avatar',
    primary: [52, 74, 146],
    accent: [226, 46, 72],
    hair: [232, 212, 168],
    skin: [248, 214, 188],
    eye: [248, 202, 68],
    bg: [22, 26, 58],
    layers: [
      OV.back_holly_cape,
      OV.eyes_starlight,
      OV.outfit_winter_coat,
      OV.hair_frost_crest,
      OV.hat_winter_beanie,
    ],
  },
  jingle: {
    role: 'npc',
    primary: [32, 152, 84],
    accent: [226, 42, 68],
    hair: [242, 198, 92],
    skin: [248, 216, 190],
    eye: [46, 196, 124],
    bg: [18, 46, 44],
    layers: [
      OV.outfit_elf,
      { slot: 'hair', style: 'crest', main: [242, 198, 92], accent: [255, 236, 156] },
      OV.hat_elf,
    ],
  },
  pip: {
    role: 'npc',
    primary: [36, 134, 118],
    accent: [242, 186, 68],
    hair: [184, 78, 54],
    skin: [246, 212, 186],
    eye: [92, 188, 246],
    bg: [42, 28, 34],
    layers: [
      { slot: 'outfit', style: 'elf', main: [36, 134, 118], accent: [242, 186, 68] },
      { slot: 'hair', style: 'crest', main: [184, 78, 54], accent: [248, 198, 128] },
      { slot: 'hat', style: 'elf', main: [188, 42, 68], accent: [248, 206, 78] },
    ],
  },
  nutcracker_guard: {
    role: 'npc',
    primary: [196, 36, 58],
    accent: [248, 204, 78],
    hair: [242, 244, 250],
    skin: [248, 224, 206],
    eye: [52, 118, 224],
    bg: [42, 18, 34],
    layers: [
      { slot: 'outfit', style: 'winter', main: [196, 36, 58], accent: [248, 204, 78] },
      { slot: 'hat', style: 'beanie', main: [34, 30, 56], accent: [248, 204, 78] },
      { slot: 'weapon', style: 'staff', main: [224, 232, 248], accent: [248, 204, 78] },
    ],
  },
  santa_claus: {
    role: 'npc',
    primary: [208, 32, 54],
    accent: [246, 246, 252],
    hair: [242, 246, 252],
    skin: [248, 210, 186],
    eye: [72, 152, 236],
    bg: [58, 18, 32],
    layers: [
      { slot: 'back', style: 'cloak', main: [164, 24, 44], accent: [248, 206, 78] },
      { slot: 'outfit', style: 'santa', main: [208, 32, 54], accent: [246, 246, 252] },
      { slot: 'hat', style: 'santa', main: [208, 32, 54], accent: [246, 246, 252] },
      { slot: 'weapon', style: 'christmas_wish', main: [252, 212, 82], accent: [122, 252, 214] },
    ],
  },
  sasquatch: {
    role: 'npc',
    primary: [148, 162, 206],
    accent: [118, 226, 255],
    bg: [22, 20, 56],
    layers: [],
  },
};

for (const [id, spec] of Object.entries(SPRITE_SPECS)) {
  const pngBuf =
    id === 'hero_base'
      ? generateYuletideBaseHeroSheet(spec)
      : generateYuletideCharacterSheet(id, spec, spec.layers || []);
  putFile(`textures/sprites/${id}.png`, pngBuf);
  if (id !== 'hero_base') {
    putFile(`textures/portraits/${id}.png`, generateYuletidePortrait(id, spec));
  }

  const baseDef = buildBakedSpriteDefinition({
    spriteId: id,
    cellWidth: 96,
    cellHeight: 128,
    dirCount: 4,
    clips: [{ name: 'idle', frameCount: 4, fps: 8, loop: true }],
    type: spec.role,
  });
  if (id === 'sasquatch') {
    baseDef.worldSize = [1.55, 2.05];
  }
  baseDef.portraitSrc = id === 'hero_base' ? 'portraits/noel.png' : `portraits/${id}.png`;
  baseDef.animations = {
    idle: { frames: [0, 2], speed: 3, loop: true },
    walk: { frames: [0, 1, 2, 3], speed: 8, loop: true },
    run: { frames: [1, 2, 3, 0], speed: 14, loop: true, aliasOf: 'sprint' },
    sprint: { frames: [1, 2, 3, 0], speed: 14, loop: true },
    jump: { frames: [1, 2], speed: 10, loop: false },
    attack: { frames: [2, 3, 1, 0], speed: 16, loop: false, aliasOf: 'attack-melee-right' },
    'attack-melee-right': { frames: [2, 3, 1, 0], speed: 16, loop: false },
    interact: { frames: [2, 0], speed: 8, loop: false },
    pickup: { frames: [1, 2, 0], speed: 10, loop: false },
    celebrate: { frames: [1, 3, 1, 2], speed: 8, loop: true },
  };
  baseDef.actions = {
    idle: 'idle',
    walk: 'walk',
    run: 'sprint',
    jump: 'jump',
    attack: 'attack-melee-right',
    interact: 'interact',
    pickup: 'pickup',
  };
  putJson(`sprites/${id}.json`, baseDef);
  putFile(`scripts/sprites/${id}.pxs`, buildSpritePixoscriptDeclaration(id, baseDef));
}

const noelTemplateDef = JSON.parse(fs.readFileSync(path.join(ROOT, 'sprites/noel.json'), 'utf8'));
const overlayTexturePaths = [];
for (const ov of OVERLAY_SPECS) {
  const texRel = `textures/sprites/overlays/${ov.slot}/${ov.id}.png`;
  const jsonRel = `sprites/overlays/${ov.slot}/${ov.id}.json`;
  putFile(texRel, generateYuletideOverlaySheet(ov.slot, ov.style, ov));
  overlayTexturePaths.push(texRel);
  putJson(jsonRel, {
    id: ov.id,
    name: ov.name,
    type: 'overlay',
    layerSlot: ov.slot,
    src: `sprites/overlays/${ov.slot}/${ov.id}.png`,
    sheetSize: noelTemplateDef.sheetSize,
    tileSize: noelTemplateDef.tileSize,
    worldSize: noelTemplateDef.worldSize,
    defaultAnimation: 'idle',
    billboard: true,
    anchor: noelTemplateDef.anchor,
    directions: noelTemplateDef.directions,
    frames: noelTemplateDef.frames,
    animations: noelTemplateDef.animations,
    rigProfile: noelTemplateDef.rigProfile,
  });
}

const PROP_IDS = [
  'clue_footprints',
  'clue_ribbon',
  'clue_ledger',
  'santas_sleigh',
  'wardrobe_mirror',
  'candy_cage',
  'first_gift_box',
  'portal_arch',
];
for (const prop of PROP_IDS) {
  putFile(`textures/sprites/${prop}.png`, generateYuletidePropSheet(prop));
  putJson(`sprites/${prop}.json`, {
    type: 'object',
    src: `sprites/${prop}.png`,
    sheetSize: [96, 64],
    tileSize: [48, 64],
    worldSize: prop === 'santas_sleigh' || prop === 'candy_cage' ? [1.45, 1.8] : [1.0, 1.35],
    defaultAnimation: 'idle',
    billboard: true,
    blocking: prop !== 'portal_arch' && prop !== 'clue_footprints',
    anchor: [0.5, 0.9],
    hotspotOffset: [0.5, 0.5, 0],
    drawOffset: { S: [0, 0, 0], W: [0, 0, 0], E: [0, 0, 0], N: [0, 0, 0] },
    frames: {
      S: [[0, 0], [48, 0]],
      W: [[0, 0], [48, 0]],
      E: [[0, 0], [48, 0]],
      N: [[0, 0], [48, 0]],
    },
    animations: {
      idle: { frames: [0, 1], speed: 3, loop: true },
      inspected: { frames: [1], speed: 1, loop: true },
    },
  });
}

// ---------------------------------------------------------------------------
// 4. Universal State DB, .pxa Shareable Items & Outfits, Characters & VFX
// ---------------------------------------------------------------------------
putJson('data/character-schema.json', {
  version: '1.0.0',
  preset: 'classic-rpg',
  stats: [
    { id: 'hp', label: 'Holiday Cheer', default: 120, min: 0, max: 999 },
    { id: 'sp', label: 'Starlight', default: 80, min: 0, max: 200 },
    { id: 'atk', label: 'Jingle Strike', default: 24, min: 1, max: 255 },
    { id: 'def', label: 'Winter Ward', default: 16, min: 0, max: 255 },
    { id: 'lck', label: 'Wish Luck', default: 25, min: 1, max: 99 },
  ],
  equipmentSlots: [
    { id: 'weapon', label: 'Festive Charm', categories: ['weapon', 'key_item'], visualSlot: 'weapon' },
    { id: 'body', label: 'Costume / Coat', categories: ['outfit', 'costume'], visualSlot: 'outfit' },
    { id: 'head', label: 'Festive Hat', categories: ['hat', 'costume'], visualSlot: 'hat' },
    { id: 'back', label: 'Winter Mantle', categories: ['back'], visualSlot: 'back' },
    { id: 'aura', label: 'Holiday Aura', categories: ['aura', 'key_item'], visualSlot: 'aura' },
  ],
});

putJson('data/items.json', [
  {
    id: 'christmas_wish',
    name: 'Christmas Wish',
    category: 'key_item',
    equipSlot: 'weapon',
    stackable: false,
    maxStack: 1,
    persistInSave: true,
    shareable: true,
    stats: { lck: 25, sp: 30 },
    overlayLayer: {
      slot: 'weapon',
      src: 'sprites/overlays/weapon/weapon_christmas_wish.png',
      spriteConfig: 'sprites/overlays/weapon/weapon_christmas_wish.json',
      tint: '#ffffff',
    },
    tags: ['christmas', 'first-gift', 'wish', 'portable-pxa'],
    description:
      'The First Gift of Christmas, presented by Santa Claus himself. Radiates warm starlight and travels inside your .pxa avatar across worlds.',
  },
  {
    id: 'elf_tunic',
    name: 'Elf Costume Tunic',
    category: 'outfit',
    equipSlot: 'body',
    stackable: false,
    maxStack: 1,
    persistInSave: true,
    shareable: true,
    stats: { def: 8, lck: 10 },
    overlayLayer: {
      slot: 'outfit',
      src: 'sprites/overlays/outfit/outfit_elf.png',
      spriteConfig: 'sprites/overlays/outfit/outfit_elf.json',
      tint: '#ffffff',
    },
    tags: ['christmas', 'elf', 'costume', 'cosmetic', 'portable-pxa'],
    description:
      'Hand-stitched emerald velvet North Pole Elf tunic with a jester-bell collar. Wearable here and in any other .pxa-compatible game.',
  },
  {
    id: 'elf_hat',
    name: 'Elf Costume Jingle Cap',
    category: 'hat',
    equipSlot: 'head',
    stackable: false,
    maxStack: 1,
    persistInSave: true,
    shareable: true,
    stats: { sp: 15, lck: 10 },
    overlayLayer: {
      slot: 'hat',
      src: 'sprites/overlays/hat/hat_elf.png',
      spriteConfig: 'sprites/overlays/hat/hat_elf.json',
      tint: '#ffffff',
    },
    tags: ['christmas', 'elf', 'costume', 'cosmetic', 'portable-pxa'],
    description:
      'Curved Disgaea-style North Pole Elf cap topped with a golden jingle bell. Carries over in your .pxa wardrobe.',
  },
]);

putJson(
  'data/outfits.json',
  OVERLAY_SPECS.map(ov => ({
    id: ov.id,
    name: ov.name,
    slot: ov.slot,
    src: `sprites/overlays/${ov.slot}/${ov.id}.png`,
    spriteConfig: `sprites/overlays/${ov.slot}/${ov.id}.json`,
    tint: '#ffffff',
    rigProfileId: 'rig_96x128_4dir',
    shareable: ov.shareable,
    tags: ov.tags,
  }))
);

putJson('data/flags.json', [
  { id: 'yuletide_intro_seen', name: 'Opening Seen', type: 'boolean', defaultValue: false, scope: 'save', persistInSave: true, category: 'story' },
  { id: 'clue_footprints_found', name: 'Clue: Giant Frost Footprints', type: 'boolean', defaultValue: false, scope: 'save', persistInSave: true, category: 'mystery' },
  { id: 'clue_ribbon_found', name: 'Clue: Torn Velvet & Yeti Fur', type: 'boolean', defaultValue: false, scope: 'save', persistInSave: true, category: 'mystery' },
  { id: 'clue_ledger_found', name: 'Clue: Clawed Naughty-or-Nice Ledger', type: 'boolean', defaultValue: false, scope: 'save', persistInSave: true, category: 'mystery' },
  { id: 'mystery_solved', name: 'Culprit Deduced (Sasquatch)', type: 'boolean', defaultValue: false, scope: 'save', persistInSave: true, category: 'story' },
  { id: 'sleigh_unlocked', name: 'Santa Sleigh Ready for Flight', type: 'boolean', defaultValue: false, scope: 'save', persistInSave: true, category: 'story' },
  { id: 'santa_rescued', name: 'Santa Rescued from Frostfang Lair', type: 'boolean', defaultValue: false, scope: 'save', persistInSave: true, category: 'story' },
  { id: 'first_gift_received', name: 'First Gift of Christmas Earned', type: 'boolean', defaultValue: false, scope: 'save', persistInSave: true, category: 'reward' },
  { id: 'wearing_elf_costume', name: 'Wearing Elf Costume', type: 'boolean', defaultValue: false, scope: 'save', persistInSave: true, category: 'wardrobe' },
]);

putJson('data/objects.json', [
  { id: 'clue_footprints', name: 'Giant Frost Footprints', kind: 'clue', spriteId: 'clue_footprints', mapId: 'north_pole_square', persistInSave: true, defaultState: { inspected: false }, script: 'scripts/sprite/clue_footprints.pxs' },
  { id: 'clue_ribbon', name: 'Torn Velvet & Yeti Fur', kind: 'clue', spriteId: 'clue_ribbon', mapId: 'north_pole_square', persistInSave: true, defaultState: { inspected: false }, script: 'scripts/sprite/clue_ribbon.pxs' },
  { id: 'clue_ledger', name: 'Naughty-or-Nice Ledger', kind: 'clue', spriteId: 'clue_ledger', mapId: 'santas_workshop', persistInSave: true, defaultState: { inspected: false }, script: 'scripts/sprite/clue_ledger.pxs' },
  { id: 'santas_sleigh', name: 'Santa’s Enchanted Sleigh', kind: 'vehicle', spriteId: 'santas_sleigh', mapId: 'north_pole_square', persistInSave: true, defaultState: { unlocked: false }, script: 'scripts/sprite/sleigh_board.pxs' },
  { id: 'wardrobe_mirror', name: 'Festive Wardrobe Mirror', kind: 'station', spriteId: 'wardrobe_mirror', mapId: 'santas_workshop', persistInSave: true, defaultState: { active: true }, script: 'scripts/sprite/wardrobe_mirror.pxs' },
]);

putJson('data/state-schema.json', [
  { id: 'bind_mystery', name: 'Mystery Solved', bindType: 'flag', targetRef: 'mystery_solved', defaultValue: false, requiredForCheckpoint: true },
  { id: 'bind_rescued', name: 'Santa Rescued', bindType: 'flag', targetRef: 'santa_rescued', defaultValue: false, requiredForCheckpoint: true },
  { id: 'bind_gift', name: 'First Gift Earned', bindType: 'flag', targetRef: 'first_gift_received', defaultValue: false, requiredForCheckpoint: true },
  { id: 'bind_elf', name: 'Elf Costume Active', bindType: 'flag', targetRef: 'wearing_elf_costume', defaultValue: false, requiredForCheckpoint: false },
]);

putJson('data/skills.json', [
  {
    id: 'starlight_wish',
    name: 'Starlight Wish',
    spCost: 16,
    element: 'light',
    powerGrade: 'S',
    aoePattern: 'ring',
    vfxScript: 'vfx/starlight_wish.vfx.json',
    cutawayScript: 'cutscenes/first_gift_ceremony.pxc',
  },
  {
    id: 'frost_roar',
    name: 'Glacier Roar',
    spCost: 18,
    element: 'ice',
    powerGrade: 'A',
    aoePattern: 'cross',
    vfxScript: 'vfx/frost_roar.vfx.json',
    cutawayScript: 'cutscenes/sasquatch_confrontation.pxc',
  },
]);

putJson('vfx/starlight_wish.vfx.json', {
  id: 'starlight_wish',
  name: 'Starlight Wish',
  sprite: 'sprites/santa_claus.json',
  cutawayScript: 'cutscenes/first_gift_ceremony.pxc',
  color: '#fbbf24',
  particles: 64,
  durationMs: 1200,
  tracks: [
    { id: 'sw1', timeMs: 0, command: '@camera', args: 'zoom [distance=9.5] [pitch=24] [duration=350]' },
    { id: 'sw2', timeMs: 200, command: '@audio', args: 'sfx audio/sfx/sleigh_bells.ogg' },
    { id: 'sw3', timeMs: 320, command: '@vfx', args: 'sparkle [x=8] [y=5] [z=1.4] [count=64]' },
    { id: 'sw4', timeMs: 560, command: '@effect', args: 'flash 200' },
  ],
});

putJson('vfx/frost_roar.vfx.json', {
  id: 'frost_roar',
  name: 'Glacier Roar',
  sprite: 'sprites/sasquatch.json',
  cutawayScript: 'cutscenes/sasquatch_confrontation.pxc',
  color: '#38bdf8',
  particles: 56,
  durationMs: 1100,
  tracks: [
    { id: 'fr1', timeMs: 0, command: '@camera', args: 'zoom [distance=10.5] [pitch=26] [duration=300]' },
    { id: 'fr2', timeMs: 220, command: '@audio', args: 'sfx audio/sfx/impact.ogg' },
    { id: 'fr3', timeMs: 340, command: '@vfx', args: 'ice [x=8] [y=5] [z=1.6] [count=56]' },
    { id: 'fr4', timeMs: 480, command: '@hitstop', args: '140' },
  ],
});

putJson('characters/noel.json', {
  id: 'noel',
  name: 'Noel',
  title: 'Starlight Courier',
  classId: 'courier',
  level: 5,
  exp: 420,
  sprite: 'sprites/hero_base.json',
  portraitSrc: 'textures/portraits/noel.png',
  appearance: {
    bodyType: 'default',
    layers: [
      { slot: 'back', src: 'sprites/overlays/back/back_holly_cape.png', spriteConfig: 'sprites/overlays/back/back_holly_cape.json', visible: true },
      { slot: 'eyes', src: 'sprites/overlays/eyes/eyes_starlight.png', spriteConfig: 'sprites/overlays/eyes/eyes_starlight.json', visible: true },
      { slot: 'outfit', src: 'sprites/overlays/outfit/outfit_winter_coat.png', spriteConfig: 'sprites/overlays/outfit/outfit_winter_coat.json', visible: true },
      { slot: 'hair', src: 'sprites/overlays/hair/hair_frost_crest.png', spriteConfig: 'sprites/overlays/hair/hair_frost_crest.json', visible: true },
      { slot: 'hat', src: 'sprites/overlays/hat/hat_winter_beanie.png', spriteConfig: 'sprites/overlays/hat/hat_winter_beanie.json', visible: true },
    ],
  },
  stats: { hp: 120, sp: 80, atk: 24, def: 16, lck: 25 },
  equipment: {},
  inventory: [],
  skills: ['starlight_wish'],
  tags: ['protagonist', 'byoc-ready'],
});

putJson('characters/santa_claus.json', {
  id: 'santa_claus',
  name: 'Santa Claus',
  title: 'Keeper of the First Gift',
  classId: 'solstice_sage',
  level: 99,
  sprite: 'sprites/santa_claus.json',
  portraitSrc: 'textures/portraits/santa_claus.png',
  stats: { hp: 999, sp: 999, atk: 50, def: 50, lck: 99 },
  tags: ['santa', 'npc'],
});

putJson('characters/sasquatch.json', {
  id: 'sasquatch',
  name: 'Bramblefrost Sasquatch',
  title: 'Lonely Giant of Frostfang',
  classId: 'glacier_beast',
  level: 14,
  sprite: 'sprites/sasquatch.json',
  portraitSrc: 'textures/portraits/sasquatch.png',
  stats: { hp: 220, sp: 100, atk: 32, def: 22, lck: 12 },
  skills: ['frost_roar'],
  tags: ['boss', 'sasquatch'],
});

putJson('locales/en.json', {
  'zone.north_pole_square': 'North Pole Square — Starlight Spire Plaza',
  'zone.santas_workshop': 'Santa’s Workshop — Clockwork Toymaker Hall',
  'zone.frostfang_approach': 'Frostfang Glacier — Sleigh Landing Ridge',
  'zone.sasquatch_lair': 'Sasquatch’s Lair — The Frostfang Cavern',
  'quest.title': 'The Stolen Solstice',
  'hud.controls': 'WASD Move | Shift Sprint | Space Jump | J Strike | E Interact | Tab Festive Wheel',
});

putJson('locales/fr.json', {
  'zone.north_pole_square': 'Place du Pôle Nord — Flèche Étoilée',
  'zone.santas_workshop': 'Atelier du Père Noël — Salle des Jouets',
  'zone.frostfang_approach': 'Glacier Croc-de-Givre — Crête du Traîneau',
  'zone.sasquatch_lair': 'Antre du Sasquatch — Caverne de Givre',
  'quest.title': 'Le Solstice Volé',
  'hud.controls': 'WASD Bouger | Shift Courir | Espace Sauter | J Frapper | E Interagir | Tab Roue',
});

putJson('universe.json', {
  universeId: 'pixospritz-festival',
  name: 'PixoSpritz Federated Realms',
  version: '1.0.0',
  worldId: 'yuletide-nocturne',
  saveNamespace: 'universe:pixospritz-festival/world:yuletide-nocturne',
  portals: {
    allowOutbound: true,
    allowInbound: true,
    transferableKeys: ['first_gift_received', 'wearing_elf_costume', 'santa_rescued'],
  },
  linkedWorlds: [
    {
      worldId: 'emberfall-haven',
      uri: 'pxz://pixospritz-festival/emberfall-haven#lantern_square',
      packageUrl: '../demos/emberfall-haven/emberfall-haven.pxz',
      label: 'Emberfall Haven — Lantern Square',
    },
    {
      worldId: 'verdant-sanctum',
      uri: 'pxz://pixospritz-festival/verdant-sanctum#sunlit_terrace',
      packageUrl: '../demos/verdant-sanctum/verdant-sanctum.pxz',
      label: 'Verdant Sanctum — Sunlit Terrace',
    },
  ],
});

// ---------------------------------------------------------------------------
// 5. Four Unique Multi-Elevation 3D Zones
// ---------------------------------------------------------------------------
function buildNorthPoleSquare() {
  const W = 20;
  const H = 16;
  const cells = [];
  const heights = [];
  const attrs = [];
  for (let y = 0; y < H; y++) {
    const cr = [];
    const hr = [];
    const ar = [];
    for (let x = 0; x < W; x++) {
      let tile = (x + y) % 5 === 0 ? 'SNOW_HOLLY' : 'SNOW_DRIFT';
      let z = 0;
      let attr = { walkable: true };

      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
        tile = 'FROST_WALL';
        z = 2;
        attr = { walkable: false };
      } else if (x >= 5 && x <= 13 && y >= 5 && y <= 12) {
        tile = 'CANDY_COBBLE';
      } else if (x >= 7 && x <= 11 && y >= 2 && y <= 4) {
        // Elevated front porch of Santa's Workshop
        tile = 'CANDY_COBBLE';
        z = 1;
      } else if (x >= 15 && x <= 18 && y >= 4 && y <= 8) {
        // Elevated Sleigh Launch Terrace on the East
        tile = 'SLEIGH_PAD';
        z = 1;
      }

      // Frozen aurora pond on the west side with a snow-dusted bridge
      if ((x === 2 || x === 3) && y >= 5 && y <= 12) {
        tile = 'AURORA_WATER';
        z = 0;
        attr = { walkable: false };
      }
      if ((x === 2 || x === 3) && (y === 8 || y === 9)) {
        tile = 'WOOD_BRIDGE';
        z = 0;
        attr = { walkable: true };
      }

      // Stairs to Workshop Porch & Sleigh Terrace
      if ((x === 9 || x === 10) && y === 5) {
        tile = 'STAIR_N';
        z = 0;
      }
      if (x === 14 && (y === 6 || y === 7)) {
        tile = 'STAIR_E';
        z = 0;
      }

      // Glowing Candy-Cane Lantern Pedestals
      if ((x === 6 && y === 6) || (x === 12 && y === 6) || (x === 6 && y === 11) || (x === 12 && y === 11)) {
        tile = 'CANDY_LANTERN';
      }

      cr.push(tile);
      hr.push(z);
      ar.push(attr);
    }
    cells.push(cr);
    heights.push(hr);
    attrs.push(ar);
  }

  putJson('maps/north_pole_square/cells.json', cells);
  putJson('maps/north_pole_square/heights.json', heights);
  putJson('maps/north_pole_square/attributes.json', attrs);
  putJson('maps/north_pole_square/map.json', {
    name: 'North Pole Square — Starlight Spire Plaza',
    mode: 'adventure',
    tileset: 'yuletide',
    bounds: [0, 0, W, H],
    skyboxShader: 'night',
    audioSrc: 'audio/music/north_pole_theme.ogg',
    atmosphere: {
      sunDirection: [0.35, -0.4, 0.85],
      sunColor: [0.78, 0.86, 1.0],
      sunIntensity: 1.05,
      skyAmbient: [0.24, 0.28, 0.56],
      groundAmbient: [0.18, 0.16, 0.3],
      fogColor: [0.14, 0.16, 0.34],
      fogDensity: 0.14,
      fogHeightFalloff: 0.28,
    },
    emitters: [
      { preset: 'snow', pos: [10, 8, 8], rate: 28, spread: 14 },
    ],
    objects: [
      { id: 'grand_tree_center', type: 'tree-decorated-snow', pos: [9.5, 9, 0], scale: [1.35, 1.35, 1.35] },
      { id: 'workshop_facade_l', type: 'cabin-wall-wreath', pos: [7, 1.8, 1], scale: [1.1, 1.1, 1.1] },
      { id: 'workshop_door_3d', type: 'cabin-doorway', pos: [9.5, 1.8, 1], scale: [1.15, 1.15, 1.15] },
      { id: 'workshop_facade_r', type: 'cabin-wall-wreath', pos: [12, 1.8, 1], scale: [1.1, 1.1, 1.1] },
      { id: 'workshop_roof', type: 'cabin-roof-snow-chimney', pos: [9.5, 1.4, 2.2], scale: [1.3, 1.3, 1.3] },
      { id: 'sleigh_3d', type: 'sled-long', pos: [16.8, 6.2, 1], scale: [1.25, 1.25, 1.25] },
      { id: 'reindeer_lead', type: 'reindeer', pos: [17.8, 5.2, 1], scale: [1.05, 1.05, 1.05] },
      { id: 'reindeer_wing', type: 'reindeer', pos: [17.8, 7.2, 1], scale: [1.05, 1.05, 1.05] },
      { id: 'snowman_west', type: 'snowman-hat', pos: [5, 12.5, 0], scale: [1.0, 1.0, 1.0] },
      { id: 'cane_l', type: 'candy-cane-red', pos: [7.5, 5.2, 0], scale: [1.1, 1.1, 1.1] },
      { id: 'cane_r', type: 'candy-cane-green', pos: [11.5, 5.2, 0], scale: [1.1, 1.1, 1.1] },
      { id: 'pine_nw', type: 'tree-snow-a', pos: [2, 3, 0], scale: [1.15, 1.15, 1.15] },
      { id: 'pine_se', type: 'tree-snow-b', pos: [17, 13, 0], scale: [1.15, 1.15, 1.15] },
      { id: 'present_plaza_1', type: 'present-a-cube', pos: [8.5, 9.8, 0], scale: [0.85, 0.85, 0.85] },
      { id: 'present_plaza_2', type: 'present-b-round', pos: [10.5, 9.8, 0], scale: [0.85, 0.85, 0.85] },
      { id: 'lantern_n', type: 'lantern', pos: [6, 6, 0], scale: [0.95, 0.95, 0.95] },
      { id: 'lantern_e', type: 'lantern', pos: [12, 6, 0], scale: [0.95, 0.95, 0.95] },
    ],
    portals: [
      { id: 'to_workshop', pos: [9, 2, 1], targetMap: 'santas_workshop', targetPortal: 'from_square', transition: 'fade' },
      { id: 'to_frostfang', pos: [16, 6, 1], targetMap: 'frostfang_approach', targetPortal: 'from_north_pole', transition: 'swirl' },
    ],
    sprites: [
      { id: 'avatar', type: 'noel', pos: [9, 12, 0], facing: 'N', bindCamera: true },
      { id: 'elf_jingle', type: 'jingle', pos: [11, 10, 0], facing: 'W', scripts: { onInteract: 'sprite/jingle_talk' } },
      { id: 'nutcracker_sentry', type: 'nutcracker_guard', pos: [6, 8, 0], facing: 'E', scripts: { onInteract: 'sprite/nutcracker_talk' } },
      { id: 'clue_footprints', type: 'clue_footprints', pos: [14, 9, 0], facing: 'S', blocking: false, scripts: { onInteract: 'sprite/clue_footprints' } },
      { id: 'clue_ribbon', type: 'clue_ribbon', pos: [4, 7, 0], facing: 'E', scripts: { onInteract: 'sprite/clue_ribbon' } },
      { id: 'santas_sleigh', type: 'santas_sleigh', pos: [16, 6, 1], facing: 'W', scripts: { onInteract: 'sprite/sleigh_board' } },
      { id: 'workshop_portal', type: 'portal_arch', pos: [9, 2, 1], facing: 'S', blocking: false, zones: ['santas_workshop'], scripts: { onInteract: 'sprite/workshop_enter' } },
    ],
    scripts: [{ id: 'north_pole_init', trigger: 'zone/north_pole_square_load' }],
    lights: [
      { id: 'tree_star_glow', pos: [9.5, 9, 4], color: [1.0, 0.84, 0.36], range: 14, intensity: 1.25 },
      { id: 'aurora_rim', pos: [3, 8, 6], color: [0.36, 0.94, 0.78], range: 16, intensity: 0.78 },
      { id: 'sleigh_beacon', pos: [16.5, 6, 4], color: [1.0, 0.72, 0.32], range: 12, intensity: 1.05 },
    ],
  });
}

function buildSantasWorkshop() {
  const W = 18;
  const H = 14;
  const cells = [];
  const heights = [];
  const attrs = [];
  for (let y = 0; y < H; y++) {
    const cr = [];
    const hr = [];
    const ar = [];
    for (let x = 0; x < W; x++) {
      let tile = 'WORKSHOP_PARQUET';
      let z = 0;
      let attr = { walkable: true };

      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
        tile = 'TIMBER_WALL';
        z = 2;
        attr = { walkable: false };
      } else if (x >= 6 && x <= 11 && y >= 4 && y <= 9) {
        tile = 'FESTIVE_RUG';
      } else if ((x >= 2 && x <= 4 && y >= 3 && y <= 10) || (x >= 13 && x <= 15 && y >= 3 && y <= 10)) {
        tile = 'TOY_GEAR_FLOOR';
      }

      // Raised Santa's Hearth Dais at the north end
      if (x >= 6 && x <= 11 && y >= 2 && y <= 3) {
        tile = 'FESTIVE_RUG';
        z = 1;
      }
      if ((x === 8 || x === 9) && y === 4) {
        tile = 'STAIR_N';
        z = 0;
      }
      if ((x === 7 || x === 10) && y === 2) {
        tile = 'HEARTH_FIRE';
        z = 1;
        attr = { walkable: false };
      }
      if ((x === 5 && y === 4) || (x === 12 && y === 4) || (x === 5 && y === 10) || (x === 12 && y === 10)) {
        tile = 'CANDY_LANTERN';
      }

      cr.push(tile);
      hr.push(z);
      ar.push(attr);
    }
    cells.push(cr);
    heights.push(hr);
    attrs.push(ar);
  }

  putJson('maps/santas_workshop/cells.json', cells);
  putJson('maps/santas_workshop/heights.json', heights);
  putJson('maps/santas_workshop/attributes.json', attrs);
  putJson('maps/santas_workshop/map.json', {
    name: 'Santa’s Workshop — Clockwork Toymaker Hall',
    mode: 'adventure',
    tileset: 'yuletide',
    bounds: [0, 0, W, H],
    skyboxShader: 'sunset',
    audioSrc: 'audio/music/workshop_cozy.ogg',
    atmosphere: {
      sunDirection: [0.3, -0.5, 0.8],
      sunColor: [1.0, 0.82, 0.56],
      sunIntensity: 1.35,
      skyAmbient: [0.46, 0.34, 0.28],
      groundAmbient: [0.28, 0.18, 0.14],
      fogColor: [0.26, 0.16, 0.18],
      fogDensity: 0.08,
      fogHeightFalloff: 0.3,
    },
    objects: [
      { id: 'ws_train_engine', type: 'train-locomotive', pos: [3, 4, 0], scale: [0.95, 0.95, 0.95] },
      { id: 'ws_train_car', type: 'train-wagon', pos: [3, 6, 0], scale: [0.95, 0.95, 0.95] },
      { id: 'ws_present_1', type: 'present-a-rectangle', pos: [14, 4, 0], scale: [1.0, 1.0, 1.0] },
      { id: 'ws_present_2', type: 'present-a-cube', pos: [15, 5.5, 0], scale: [0.95, 0.95, 0.95] },
      { id: 'ws_present_3', type: 'present-b-round', pos: [14, 7, 0], scale: [0.95, 0.95, 0.95] },
      { id: 'ws_nutcracker_l', type: 'nutcracker', pos: [6, 3, 1], scale: [1.0, 1.0, 1.0] },
      { id: 'ws_nutcracker_r', type: 'nutcracker', pos: [11, 3, 1], scale: [1.0, 1.0, 1.0] },
      { id: 'ws_gingerbread', type: 'gingerbread-man', pos: [14, 9.5, 0], scale: [1.1, 1.1, 1.1] },
      { id: 'ws_wreath', type: 'wreath-decorated', pos: [8.5, 1.2, 2.2], scale: [1.2, 1.2, 1.2] },
      { id: 'ws_lights', type: 'lights-colored', pos: [8.5, 1.4, 2.8], scale: [1.2, 1.2, 1.2] },
    ],
    portals: [
      { id: 'from_square', pos: [8, 12, 0], targetMap: 'north_pole_square', targetPortal: 'to_workshop', transition: 'fade' },
    ],
    sprites: [
      { id: 'avatar', type: 'noel', pos: [8, 11, 0], facing: 'N', bindCamera: true },
      { id: 'elf_pip', type: 'pip', pos: [6, 7, 0], facing: 'E', scripts: { onInteract: 'sprite/pip_talk' } },
      { id: 'clue_ledger', type: 'clue_ledger', pos: [11, 7, 0], facing: 'W', scripts: { onInteract: 'sprite/clue_ledger' } },
      { id: 'wardrobe_mirror', type: 'wardrobe_mirror', pos: [3, 9, 0], facing: 'E', scripts: { onInteract: 'sprite/wardrobe_mirror' } },
      { id: 'santa_workshop', type: 'santa_claus', pos: [8.5, 2.8, 1], facing: 'S', scripts: { onInteract: 'sprite/santa_workshop_talk' } },
      { id: 'first_gift_box', type: 'first_gift_box', pos: [9.5, 3, 1], facing: 'S', scripts: { onInteract: 'sprite/santa_workshop_talk' } },
      { id: 'square_exit', type: 'portal_arch', pos: [8, 12, 0], facing: 'N', blocking: false, zones: ['north_pole_square'], scripts: { onInteract: 'sprite/workshop_exit' } },
    ],
    scripts: [{ id: 'workshop_init', trigger: 'zone/santas_workshop_load' }],
    lights: [
      { id: 'hearth_warmth', pos: [8.5, 3, 3.5], color: [1.0, 0.68, 0.3], range: 15, intensity: 1.4 },
      { id: 'mirror_glow', pos: [3, 9, 2.5], color: [0.36, 0.96, 0.72], range: 8, intensity: 0.9 },
    ],
  });
}

function buildFrostfangApproach() {
  const W = 20;
  const H = 12;
  const cells = [];
  const heights = [];
  const attrs = [];
  for (let y = 0; y < H; y++) {
    const cr = [];
    const hr = [];
    const ar = [];
    for (let x = 0; x < W; x++) {
      let tile = 'AURORA_WATER';
      let z = 0;
      let attr = { walkable: false };

      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
        tile = 'FROST_WALL';
        z = 3;
        attr = { walkable: false };
      } else if (x >= 1 && x <= 5 && y >= 3 && y <= 8) {
        tile = 'SNOW_DRIFT';
        z = 1;
        attr = { walkable: true };
      } else if (x >= 6 && x <= 13 && y >= 5 && y <= 6) {
        tile = 'WOOD_BRIDGE';
        z = 1;
        attr = { walkable: true };
      } else if (x >= 14 && x <= 18 && y >= 3 && y <= 8) {
        tile = 'ICE_CAVERN_FLOOR';
        z = 2;
        attr = { walkable: true };
      }

      if (x === 13 && (y === 5 || y === 6)) {
        tile = 'STAIR_E';
        z = 1;
        attr = { walkable: true };
      }
      if (x === 3 && y === 5) {
        tile = 'SLEIGH_PAD';
        z = 1;
      }
      if ((x === 5 && y === 4) || (x === 14 && y === 4) || (x === 14 && y === 7)) {
        tile = 'ICE_CRYSTAL';
        attr = { walkable: true };
      }

      cr.push(tile);
      hr.push(z);
      ar.push(attr);
    }
    cells.push(cr);
    heights.push(hr);
    attrs.push(ar);
  }

  putJson('maps/frostfang_approach/cells.json', cells);
  putJson('maps/frostfang_approach/heights.json', heights);
  putJson('maps/frostfang_approach/attributes.json', attrs);
  putJson('maps/frostfang_approach/map.json', {
    name: 'Frostfang Glacier — Sleigh Landing Ridge',
    mode: 'adventure',
    tileset: 'yuletide',
    bounds: [0, 0, W, H],
    skyboxShader: 'night',
    audioSrc: 'audio/music/frostfang_lair.ogg',
    atmosphere: {
      sunDirection: [0.22, -0.32, 0.92],
      sunColor: [0.64, 0.78, 1.0],
      sunIntensity: 0.9,
      skyAmbient: [0.22, 0.2, 0.48],
      groundAmbient: [0.12, 0.14, 0.28],
      fogColor: [0.12, 0.12, 0.28],
      fogDensity: 0.2,
      fogHeightFalloff: 0.34,
    },
    emitters: [
      { preset: 'snow', pos: [10, 6, 7], rate: 36, spread: 14 },
    ],
    objects: [
      { id: 'ridge_sleigh_3d', type: 'sled-long', pos: [2.5, 4.5, 1], scale: [1.2, 1.2, 1.2] },
      { id: 'ridge_reindeer', type: 'reindeer', pos: [2.2, 6.2, 1], scale: [1.0, 1.0, 1.0] },
      { id: 'crag_nw', type: 'rocks-large', pos: [4, 2.2, 1], scale: [1.3, 1.3, 1.3] },
      { id: 'crag_ne', type: 'rocks-large', pos: [16, 2.4, 2], scale: [1.4, 1.4, 1.4] },
      { id: 'crag_se', type: 'rocks-medium', pos: [16, 8.2, 2], scale: [1.2, 1.2, 1.2] },
      { id: 'drift_1', type: 'snow-pile', pos: [4.5, 7.6, 1], scale: [1.1, 1.1, 1.1] },
      { id: 'crooked_pine', type: 'tree-snow-b', pos: [15, 3.2, 2], scale: [1.2, 1.2, 1.2] },
    ],
    portals: [
      { id: 'from_north_pole', pos: [3, 5, 1], targetMap: 'north_pole_square', targetPortal: 'to_frostfang', transition: 'swirl' },
      { id: 'to_lair', pos: [17, 5, 2], targetMap: 'sasquatch_lair', targetPortal: 'from_ridge', transition: 'cross' },
    ],
    sprites: [
      { id: 'avatar', type: 'noel', pos: [4, 5, 1], facing: 'E', bindCamera: true },
      { id: 'sleigh_return', type: 'santas_sleigh', pos: [3, 5, 1], facing: 'E', scripts: { onInteract: 'sprite/sleigh_return' } },
      { id: 'lair_entrance', type: 'portal_arch', pos: [17, 5, 2], facing: 'W', blocking: false, zones: ['sasquatch_lair'], scripts: { onInteract: 'sprite/lair_enter' } },
    ],
    scripts: [{ id: 'ridge_init', trigger: 'zone/frostfang_approach_load' }],
    lights: [
      { id: 'ridge_aurora', pos: [10, 5.5, 5], color: [0.38, 0.92, 0.84], range: 16, intensity: 0.95 },
      { id: 'lair_mouth_glow', pos: [17, 5, 4], color: [0.58, 0.46, 1.0], range: 11, intensity: 1.1 },
    ],
  });
}

function buildSasquatchLair() {
  const W = 16;
  const H = 14;
  const cells = [];
  const heights = [];
  const attrs = [];
  for (let y = 0; y < H; y++) {
    const cr = [];
    const hr = [];
    const ar = [];
    for (let x = 0; x < W; x++) {
      let tile = 'ICE_CAVERN_FLOOR';
      let z = 0;
      let attr = { walkable: true };

      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
        tile = 'ICE_WALL';
        z = 2;
        attr = { walkable: false };
      } else if (x >= 5 && x <= 10 && y >= 2 && y <= 5) {
        // Elevated Frostfang Dais where Sasquatch keeps Santa's Candy-Cane Cage
        tile = 'SNOW_DRIFT';
        z = 1;
      }

      if ((x === 7 || x === 8) && y === 6) {
        tile = 'STAIR_N';
        z = 0;
      }
      if ((x === 3 && y === 4) || (x === 12 && y === 4) || (x === 3 && y === 10) || (x === 12 && y === 10)) {
        tile = 'ICE_CRYSTAL';
      }
      if (x === 8 && y === 8) {
        tile = 'HEARTH_FIRE';
        attr = { walkable: false };
      }

      cr.push(tile);
      hr.push(z);
      ar.push(attr);
    }
    cells.push(cr);
    heights.push(hr);
    attrs.push(ar);
  }

  putJson('maps/sasquatch_lair/cells.json', cells);
  putJson('maps/sasquatch_lair/heights.json', heights);
  putJson('maps/sasquatch_lair/attributes.json', attrs);
  putJson('maps/sasquatch_lair/map.json', {
    name: 'Sasquatch’s Lair — The Frostfang Cavern',
    mode: 'adventure',
    tileset: 'yuletide',
    bounds: [0, 0, W, H],
    skyboxShader: 'night',
    audioSrc: 'audio/music/frostfang_lair.ogg',
    atmosphere: {
      sunDirection: [0.18, -0.25, 0.95],
      sunColor: [0.58, 0.72, 1.0],
      sunIntensity: 0.82,
      skyAmbient: [0.22, 0.18, 0.46],
      groundAmbient: [0.12, 0.12, 0.24],
      fogColor: [0.1, 0.08, 0.24],
      fogDensity: 0.24,
      fogHeightFalloff: 0.36,
    },
    objects: [
      { id: 'stolen_tree', type: 'tree-decorated-snow', pos: [2.6, 3, 0], scale: [1.15, 1.15, 1.15] },
      { id: 'stolen_present_1', type: 'present-a-cube', pos: [12.5, 3, 0], scale: [1.0, 1.0, 1.0] },
      { id: 'stolen_present_2', type: 'present-b-round', pos: [13, 4.4, 0], scale: [0.95, 0.95, 0.95] },
      { id: 'lair_rock_l', type: 'rocks-large', pos: [2.4, 8, 0], scale: [1.25, 1.25, 1.25] },
      { id: 'lair_rock_r', type: 'rocks-large', pos: [13.2, 8.5, 0], scale: [1.25, 1.25, 1.25] },
      { id: 'lair_cane_1', type: 'candy-cane-red', pos: [5.5, 2.5, 1], scale: [1.1, 1.1, 1.1] },
      { id: 'lair_cane_2', type: 'candy-cane-green', pos: [10.5, 2.5, 1], scale: [1.1, 1.1, 1.1] },
    ],
    portals: [
      { id: 'from_ridge', pos: [7, 12, 0], targetMap: 'frostfang_approach', targetPortal: 'to_lair', transition: 'cross' },
    ],
    sprites: [
      { id: 'avatar', type: 'noel', pos: [7, 11, 0], facing: 'N', bindCamera: true },
      { id: 'boss_sasquatch', type: 'sasquatch', pos: [8, 5, 1], facing: 'S', faction: 'enemy', scripts: { onInteract: 'sprite/sasquatch_encounter' } },
      { id: 'santa_cage', type: 'candy_cage', pos: [8, 3, 1], facing: 'S', scripts: { onInteract: 'sprite/santa_cage' } },
      { id: 'santa_captive', type: 'santa_claus', pos: [8, 2.8, 1], facing: 'S', scripts: { onInteract: 'sprite/santa_cage' } },
      { id: 'ridge_return', type: 'portal_arch', pos: [7, 12, 0], facing: 'N', blocking: false, zones: ['frostfang_approach'], scripts: { onInteract: 'sprite/ridge_return' } },
    ],
    scripts: [{ id: 'lair_init', trigger: 'zone/sasquatch_lair_load' }],
    lights: [
      { id: 'cavern_camp', pos: [8, 8, 3], color: [1.0, 0.58, 0.24], range: 11, intensity: 1.25 },
      { id: 'dais_crystal', pos: [8, 3.5, 4.5], color: [0.46, 0.86, 1.0], range: 13, intensity: 1.2 },
    ],
  });
}

buildNorthPoleSquare();
buildSantasWorkshop();
buildFrostfangApproach();
buildSasquatchLair();

// ---------------------------------------------------------------------------
// 6. Adventure Mode (Movement, Clues HUD, Elf Costume Toggle & .pxa Export!)
// ---------------------------------------------------------------------------
putJson('modes/adventure/mode.json', {
  name: 'adventure',
  setup: 'setup.pxs',
  update: 'update.pxs',
  mappings: {
    move_up: ['w', 'ArrowUp'],
    move_down: ['s', 'ArrowDown'],
    move_left: ['a', 'ArrowLeft'],
    move_right: ['d', 'ArrowRight'],
    sprint: ['Shift'],
    jump: [' '],
    attack: ['j', 'f'],
    interact: ['e', 'Enter'],
    radial: ['Tab', 'm'],
    cam_left: ['q'],
    cam_right: ['r'],
    cam_pitch: ['c'],
  },
});

putFile(
  'modes/adventure/setup.pxs',
  `-- Yuletide Nocturne Adventure Mode Setup (Mystery, Sleigh Ride, Elf Costume & .pxa Export)
Yule = Yule or {
  walkSpeed = 0.09,
  runSpeed = 0.15,
  z = 0,
  vz = 0,
  gravity = 0.018,
  jumpForce = 0.27,
  grounded = true,
  hp = 120,
  maxHp = 120,
  sp = 80,
  maxSp = 80,
  attackTimer = 0,
  interactCool = 0,
  radialCool = 0,
  anim = 'idle',
  lastPrompt = nil,
}

function yule_set_anim(name)
  if Yule.anim ~= name then
    Yule.anim = name
    pixos.play_sprite_anim('avatar', name)
  end
end

function yule_clue_count()
  local c = 0
  if pixos.get_flag('clue_footprints_found') then c = c + 1 end
  if pixos.get_flag('clue_ribbon_found') then c = c + 1 end
  if pixos.get_flag('clue_ledger_found') then c = c + 1 end
  return c
end

function yule_apply_elf_costume(enable)
  pixos.set_flag('wearing_elf_costume', enable)
  if enable then
    pixos.set_sprite_layer('avatar', 'outfit', 'sprites/overlays/outfit/outfit_elf.png')
    pixos.set_sprite_layer('avatar', 'hat', 'sprites/overlays/hat/hat_elf.png')
    if pixos.get_flag('first_gift_received') then
      pixos.set_sprite_layer('avatar', 'weapon', 'sprites/overlays/weapon/weapon_christmas_wish.png')
      pixos.set_sprite_layer('avatar', 'aura', 'sprites/overlays/aura/aura_christmas_wish.png')
    end
  else
    pixos.set_sprite_layer('avatar', 'outfit', 'sprites/overlays/outfit/outfit_winter_coat.png')
    pixos.set_sprite_layer('avatar', 'hat', 'sprites/overlays/hat/hat_winter_beanie.png')
  end
end

function yule_commit_pxa_prizes()
  pixos.commit_byoc_save({
    level = 6,
    expGained = 500,
    flags = {
      santa_rescued = true,
      first_gift_received = true,
      wearing_elf_costume = pixos.get_flag('wearing_elf_costume') or false
    },
    earnedItems = {
      {
        id = 'christmas_wish',
        name = 'Christmas Wish',
        category = 'key_item',
        quantity = 1,
        shareable = true,
        stats = { lck = 25, sp = 30 },
        visualLayer = { slot = 'weapon', src = 'sprites/overlays/weapon/weapon_christmas_wish.png' },
        tags = { 'christmas', 'first-gift', 'wish', 'holiday' }
      }
    },
    earnedWardrobe = {
      {
        id = 'elf_tunic',
        name = 'North Pole Elf Tunic',
        slot = 'outfit',
        src = 'sprites/overlays/outfit/outfit_elf.png',
        shareable = true,
        tags = { 'christmas', 'elf', 'costume', 'cosmetic' }
      },
      {
        id = 'elf_hat',
        name = 'North Pole Elf Jingle Cap',
        slot = 'hat',
        src = 'sprites/overlays/hat/hat_elf.png',
        shareable = true,
        tags = { 'christmas', 'elf', 'costume', 'cosmetic' }
      },
      {
        id = 'christmas_wish_aura',
        name = 'Christmas Wish Starlight Aura',
        slot = 'aura',
        src = 'sprites/overlays/aura/aura_christmas_wish.png',
        shareable = true,
        tags = { 'christmas', 'first-gift', 'wish', 'cosmetic' }
      }
    },
    earnedSkills = {
      { id = 'starlight_wish', name = 'Starlight Wish', level = 1, cost = 16, shareable = true, tags = { 'christmas', 'light' } }
    }
  }, { universeId = 'pixospritz-festival', worldId = 'yuletide-nocturne' })
end

function yule_refresh_hud()
  local clues = yule_clue_count()
  pixos.ui.meter('hp', { label = 'Holiday Cheer', value = Yule.hp, max = Yule.maxHp, color = '#22c55e' })
  pixos.ui.meter('sp', { label = 'Starlight', value = Yule.sp, max = Yule.maxSp, color = '#fbbf24' })
  pixos.ui.counter('clues', { label = 'Clues Solved', value = clues .. '/3', icon = '❄' })

  local step = 'Investigate North Pole Square & Santa’s Workshop (0/3 Clues)'
  if pixos.get_flag('first_gift_received') then
    step = 'First Gift Earned! Press [Tab] to wear Elf Costume or Export .pxa'
  elseif pixos.get_flag('santa_rescued') then
    step = 'Return to Santa’s Workshop for the First Gift of Christmas!'
  elseif pixos.get_flag('mystery_solved') then
    step = 'Board Santa’s Sleigh on the East Terrace -> Frostfang Lair!'
  elseif clues > 0 then
    step = 'Find the remaining clues around the North Pole & Workshop (' .. clues .. '/3)'
  end

  local costumeTag = pixos.get_flag('wearing_elf_costume') and 'Outfit: North Pole Elf Costume' or 'Outfit: Midnight Courier Coat'
  pixos.ui.panel('quest', {
    title = pixos.t('quest.title'),
    lines = { step, costumeTag }
  })
end

pixos.register_mode('adventure', {
  picker = true,
  setup = function(params)
    pixos.camera_hd2d_preset()
    pixos.bind_camera('avatar')
    if pixos.get_flag('wearing_elf_costume') then
      yule_apply_elf_costume(true)
    end
    yule_refresh_hud()
    pixos.show_interaction_prompt(pixos.t('hud.controls'))
    return {}
  end,
  teardown = function(params)
    pixos.hide_interaction_prompt()
  end
})
`
);

putFile(
  'modes/adventure/update.pxs',
  `-- Yuletide Nocturne Adventure Update Loop
return function(time, params)
  local world = pixos.get_world()
  if world and pixos.from(world, 'isPaused') then return end

  if Yule.attackTimer > 0 then Yule.attackTimer = math.max(0, Yule.attackTimer - 16.67) end
  if Yule.interactCool > 0 then Yule.interactCool = math.max(0, Yule.interactCool - 16.67) end
  if Yule.radialCool > 0 then Yule.radialCool = math.max(0, Yule.radialCool - 16.67) end

  -- Consume Festive Radial Wheel choices (Elf Costume Toggle, Export .pxa, Clues, Quick Save)
  local radialChoice = pixos.ui.consume_menu('festive_wheel')
  if radialChoice then
    if radialChoice == 'Toggle Elf Costume' then
      if not pixos.get_flag('first_gift_received') then
        pixos.ui.toast('Rescue Santa first to unlock the North Pole Elf Costume!', { kind = 'info', durationMs = 2200 })
      else
        local nextWear = not pixos.get_flag('wearing_elf_costume')
        yule_apply_elf_costume(nextWear)
        pixos.play_sfx('audio/sfx/sleigh_bells.ogg')
        pixos.emit_particles(pixos.get_sprite_pos('avatar') or { 8, 8, 1 }, { count = 24, life = 500, speed = 0.08, size = 0.14, color = { 0.25, 0.95, 0.55 } })
        pixos.ui.toast(nextWear and 'Changed into the North Pole Elf Costume!' or 'Changed back into Winter Courier Coat.', { kind = 'success', durationMs = 2200 })
        yule_refresh_hud()
      end
    elseif radialChoice == 'Export .pxa Avatar' then
      if pixos.get_flag('first_gift_received') then
        yule_commit_pxa_prizes()
      end
      pixos.export_byoc_avatar('yuletide-avatar.pxa')
      pixos.play_sfx('audio/sfx/chime.ogg')
      pixos.ui.toast('Exported yuleti­de-avatar.pxa with your Christmas Wish & Elf Costume!', { kind = 'success', durationMs = 2600 })
    elseif radialChoice == 'Inspect Clue Log' then
      local c = yule_clue_count()
      pixos.show_dialogue(
        'Clues Discovered: ' .. c .. '/3. ' ..
        (pixos.get_flag('clue_footprints_found') and '[✓] Frost Footprints  ' or '[ ] Footprints near Sleigh  ') ..
        (pixos.get_flag('clue_ribbon_found') and '[✓] Velvet & Yeti Fur  ' or '[ ] Torn Ribbon by Pond  ') ..
        (pixos.get_flag('clue_ledger_found') and '[✓] Clawed Workshop Ledger' or '[ ] Santa’s Ledger in Workshop'),
        { speaker = 'Case Notebook', portrait = 'textures/portraits/noel.png' }
      )
    elseif radialChoice == 'Quick Save' then
      pixos.quick_save()
      pixos.play_sfx('audio/sfx/chime.ogg')
      pixos.ui.toast('Saved Yuletide progress!', { kind = 'success', durationMs = 1800 })
    end
  end

  if pixos.is_input_locked() or (world and (pixos.from(world, '_pendingMessage') or pixos.from(world, '_pendingChoice'))) then
    return
  end

  if pixos.is_action_pressed('cam_left') then pixos.camera_snap_yaw(-90) end
  if pixos.is_action_pressed('cam_right') then pixos.camera_snap_yaw(90) end
  if pixos.is_action_pressed('cam_pitch') then pixos.camera_cycle_pitch() end

  local pos = pixos.get_sprite_pos('avatar')
  if not pos then return end
  local px, py = pos[1], pos[2]
  local zone = (world and pixos.from(world, 'currentZoneId')) or 'north_pole_square'

  if Yule.radialCool <= 0 and not pixos.ui.has_open_menu() and pixos.is_action_pressed('radial') then
    Yule.radialCool = 420
    pixos.play_sfx('audio/sfx/select.ogg')
    pixos.ui.menu('festive_wheel', {
      layout = 'radial',
      title = 'Festive Wheel',
      items = { 'Toggle Elf Costume', 'Export .pxa Avatar', 'Inspect Clue Log', 'Quick Save', 'Close' }
    })
    return
  end

  -- Locomotion
  local dx, dy = 0, 0
  if pixos.is_action_held('move_up') then dy = -1
  elseif pixos.is_action_held('move_down') then dy = 1 end
  if pixos.is_action_held('move_left') then dx = -1
  elseif pixos.is_action_held('move_right') then dx = 1 end

  local sprinting = pixos.is_action_held('sprint')
  local speed = sprinting and Yule.runSpeed or Yule.walkSpeed
  local moving = (dx ~= 0 or dy ~= 0)

  if moving then
    local rel = pixos.camera_move_relative(dx, dy)
    local rfx = (rel and pixos.from(rel, 'fx')) or dx
    local rfy = (rel and pixos.from(rel, 'fy')) or dy
    local mag = math.sqrt(rfx * rfx + rfy * rfy)
    if mag > 0.001 then
      local sx = (rfx / mag) * speed
      local sy = (rfy / mag) * speed
      local nx, ny = px + sx, py + sy
      local canEnter = function(tx, ty)
        if Yule.grounded then
          return pixos.can_walk(tx, ty, 'avatar', { z = Yule.z })
        end
        return pixos.can_jump_to(tx, ty, Yule.z, 'avatar')
      end
      if canEnter(nx, ny) then
        if Yule.grounded then
          pixos.move_sprite('avatar', sx, sy)
        else
          if math.abs(sx) >= math.abs(sy) then
            pixos.set_sprite_facing('avatar', sx > 0 and 'E' or 'W')
          else
            pixos.set_sprite_facing('avatar', sy > 0 and 'S' or 'N')
          end
        end
        px, py = nx, ny
      else
        if math.abs(sx) > 0.001 and canEnter(px + sx, py) then
          if Yule.grounded then pixos.move_sprite('avatar', sx, 0) end
          px = px + sx
        elseif math.abs(sy) > 0.001 and canEnter(px, py + sy) then
          if Yule.grounded then pixos.move_sprite('avatar', 0, sy) end
          py = py + sy
        end
      end
    end
  end

  local floorZ = pixos.get_cell_height(px, py, Yule.z) or 0
  if Yule.grounded and pixos.is_action_pressed('jump') then
    Yule.vz = Yule.jumpForce
    Yule.grounded = false
    pixos.play_sfx('audio/sfx/jump.ogg')
    yule_set_anim('jump')
  end

  if not Yule.grounded or Yule.z > floorZ then
    Yule.z = Yule.z + Yule.vz
    Yule.vz = Yule.vz - Yule.gravity
    if Yule.z <= floorZ then
      Yule.z = floorZ
      Yule.vz = 0
      Yule.grounded = true
      pixos.play_sfx('audio/sfx/footstep.ogg')
    end
    pixos.set_sprite_pos('avatar', px, py, Yule.z)
  else
    Yule.z = floorZ
  end

  -- Festive Starlight Strike [J / F]
  if Yule.attackTimer <= 0 and pixos.is_action_pressed('attack') then
    Yule.attackTimer = 280
    yule_set_anim('attack')
    pixos.play_sfx('audio/sfx/slash.ogg')
    pixos.emit_particles({ px, py, Yule.z + 0.8 }, {
      count = 20, life = 400, speed = 0.09, size = 0.14, color = { 1.0, 0.86, 0.35 }
    })
  end

  -- Zone Proximity Interactions
  local nearPrompt = nil
  local nearAction = nil
  local targets = {}

  if zone == 'north_pole_square' then
    targets = {
      { x = 11, y = 10, prompt = '[E] Speak with Jingle (Head Elf)', trigger = 'sprite/jingle_talk' },
      { x = 6, y = 8, prompt = '[E] Ask Nutcracker Sentinel', trigger = 'sprite/nutcracker_talk' },
      { x = 14, y = 9, prompt = '[E] Inspect Giant Frost Footprints', trigger = 'sprite/clue_footprints' },
      { x = 4, y = 7, prompt = '[E] Inspect Torn Velvet & Fur', trigger = 'sprite/clue_ribbon' },
      { x = 16, y = 6, prompt = '[E] Board Santa’s Enchanted Sleigh', trigger = 'sprite/sleigh_board' },
      { x = 9, y = 2, prompt = '[E] Enter Santa’s Workshop', trigger = 'sprite/workshop_enter' },
    }
  elseif zone == 'santas_workshop' then
    targets = {
      { x = 6, y = 7, prompt = '[E] Speak with Pip (Toymaker Elf)', trigger = 'sprite/pip_talk' },
      { x = 11, y = 7, prompt = '[E] Inspect Naughty-or-Nice Ledger', trigger = 'sprite/clue_ledger' },
      { x = 3, y = 9, prompt = '[E] Festive Wardrobe Mirror (Elf Costume & .pxa)', trigger = 'sprite/wardrobe_mirror' },
      { x = 8.5, y = 3, prompt = '[E] Speak with Santa Claus', trigger = 'sprite/santa_workshop_talk' },
      { x = 8, y = 12, prompt = '[E] Exit to North Pole Square', trigger = 'sprite/workshop_exit' },
    }
  elseif zone == 'frostfang_approach' then
    targets = {
      { x = 3, y = 5, prompt = '[E] Fly Sleigh Back to North Pole', trigger = 'sprite/sleigh_return' },
      { x = 17, y = 5, prompt = '[E] Enter Sasquatch’s Lair', trigger = 'sprite/lair_enter' },
    }
  elseif zone == 'sasquatch_lair' then
    targets = {
      { x = 8, y = 5, prompt = '[E] Confront Bramblefrost Sasquatch', trigger = 'sprite/sasquatch_encounter' },
      { x = 8, y = 3, prompt = '[E] Inspect Candy-Cane Cage', trigger = 'sprite/santa_cage' },
      { x = 7, y = 12, prompt = '[E] Return to Frostfang Ridge', trigger = 'sprite/ridge_return' },
    }
  end

  for _, t in ipairs(targets) do
    if math.sqrt((px - t.x) ^ 2 + (py - t.y) ^ 2) < 1.95 then
      nearPrompt = t.prompt
      nearAction = function()
        yule_set_anim('interact')
        pixos.run_trigger(t.trigger)
      end
      break
    end
  end

  if nearPrompt then
    if Yule.lastPrompt ~= nearPrompt then
      pixos.show_interaction_prompt(nearPrompt)
      Yule.lastPrompt = nearPrompt
    end
    if Yule.interactCool <= 0 and pixos.is_action_pressed('interact') then
      Yule.interactCool = 320
      nearAction()
    end
  elseif Yule.lastPrompt then
    pixos.show_interaction_prompt(pixos.t('hud.controls'))
    Yule.lastPrompt = nil
  end

  if Yule.attackTimer <= 0 then
    if not Yule.grounded then yule_set_anim('jump')
    elseif moving then yule_set_anim(sprinting and 'run' or 'walk')
    else yule_set_anim('idle') end
  end
end
`
);

putFile('modes/adventure/teardown.pxs', `pixos.hide_interaction_prompt()\n`);

// ---------------------------------------------------------------------------
// 7. Triggers & SpritzCut 2.0 @mode live Cutscenes
// ---------------------------------------------------------------------------
function putTrigger(rel, body) {
  putFile(`triggers/${rel}.pxs`, body);
  putFile(`scripts/${rel}.pxs`, body);
}

putTrigger(
  'zone/north_pole_square_load',
  `pixos.play_bgm('audio/music/north_pole_theme.ogg', { fadeIn = 0.8, loop = true })
pixos.ui.toast(pixos.t('zone.north_pole_square'), { kind = 'info', durationMs = 2400 })
if not pixos.get_flag('yuletide_intro_seen') then
  pixos.set_flag('yuletide_intro_seen', true)
  pixos.wait(250)
  pixos.play_cutscene('cutscenes/yuletide_opening.pxc')
end
`
);

putTrigger(
  'zone/santas_workshop_load',
  `pixos.play_bgm('audio/music/workshop_cozy.ogg', { fadeIn = 0.7, loop = true })
pixos.ui.toast(pixos.t('zone.santas_workshop'), { kind = 'info', durationMs = 2400 })
if pixos.get_flag('santa_rescued') and not pixos.get_flag('first_gift_received') then
  pixos.wait(300)
  pixos.run_trigger('sprite/santa_workshop_talk')
end
`
);

putTrigger(
  'zone/frostfang_approach_load',
  `pixos.play_bgm('audio/music/frostfang_lair.ogg', { fadeIn = 0.8, loop = true })
pixos.ui.toast(pixos.t('zone.frostfang_approach'), { kind = 'warning', durationMs = 2500 })
`
);

putTrigger(
  'zone/sasquatch_lair_load',
  `pixos.play_bgm('audio/music/frostfang_lair.ogg', { fadeIn = 0.6, loop = true })
pixos.ui.toast(pixos.t('zone.sasquatch_lair'), { kind = 'warning', durationMs = 2600 })
`
);

putTrigger(
  'sprite/jingle_talk',
  `pixos.play_sfx('audio/sfx/sleigh_bells.ogg')
if pixos.get_flag('first_gift_received') then
  pixos.show_dialogue('Jingle: You saved Christmas AND look dashing in your Elf Costume! Don’t forget you can export your .pxa avatar anytime from the [Tab] Festive Wheel!', { speaker = 'Jingle', portrait = 'textures/portraits/jingle.png' })
elseif pixos.get_flag('santa_rescued') then
  pixos.show_dialogue('Jingle: Santa is safe inside the Workshop waiting to present the First Gift of Christmas to you!', { speaker = 'Jingle', portrait = 'textures/portraits/jingle.png' })
elseif pixos.get_flag('mystery_solved') then
  pixos.show_dialogue('Jingle: Bramblefrost Sasquatch took Santa to Frostfang Cavern?! Hurry to Santa’s Sleigh on the east terrace—the reindeer know the way!', { speaker = 'Jingle', portrait = 'textures/portraits/jingle.png' })
else
  pixos.show_dialogue('Jingle: Disaster! Santa vanished right before Christmas Eve! Search the Square AND Santa’s Workshop for 3 clues so we know who took him and where to steer the Sleigh!', { speaker = 'Jingle', portrait = 'textures/portraits/jingle.png' })
end
`
);

putTrigger(
  'sprite/nutcracker_talk',
  `pixos.play_sfx('audio/sfx/select.ogg')
pixos.show_dialogue('Nutcracker Sentinel: At midnight I saw a towering horned silhouette leap off the Workshop roof with a bulging crimson sack—it bounded east toward the Sleigh Terrace, dropping fur near the pond!', { speaker = 'Nutcracker Sentinel', portrait = 'textures/portraits/nutcracker_guard.png' })
`
);

putTrigger(
  'sprite/pip_talk',
  `pixos.play_sfx('audio/sfx/chime.ogg')
if pixos.get_flag('santa_rescued') then
  pixos.show_dialogue('Pip: The gears are humming again! Try the Festive Wardrobe Mirror in the corner whenever you want to swap into your Elf Costume or save your .pxa!', { speaker = 'Pip', portrait = 'textures/portraits/pip.png' })
else
  pixos.show_dialogue('Pip: Whoever snatched Santa knocked over the Naughty-or-Nice Ledger on the eastern bench! Go inspect it—there are huge icy claw marks on the page!', { speaker = 'Pip', portrait = 'textures/portraits/pip.png' })
end
`
);

function clueCheckScript(flagName, clueTitle, dialogue) {
  return `if not pixos.get_flag('${flagName}') then
  pixos.set_flag('${flagName}', true)
  pixos.play_sfx('audio/sfx/pickup.ogg')
  pixos.ui.toast('Clue Discovered: ${clueTitle}!', { kind = 'success', durationMs = 2400 })
end
pixos.show_dialogue('${dialogue}', { speaker = 'Clue Examined', portrait = 'textures/portraits/noel.png' })
if yule_clue_count() >= 3 and not pixos.get_flag('mystery_solved') then
  pixos.set_flag('mystery_solved', true)
  pixos.set_flag('sleigh_unlocked', true)
  pixos.play_cutscene('cutscenes/clue_deduction.pxc')
end
yule_refresh_hud()
`;
}

putTrigger(
  'sprite/clue_footprints',
  clueCheckScript(
    'clue_footprints_found',
    'Giant Frost Footprints',
    'Enormous three-toed frost-caked footprints lead straight from the Workshop chimney toward the northern mountain peaks. They smell of pine resin and glacier snow!'
  )
);

putTrigger(
  'sprite/clue_ribbon',
  clueCheckScript(
    'clue_ribbon_found',
    'Torn Velvet & Silver Yeti Fur',
    'A torn scrap of Santa’s crimson velvet coat is snagged on the gothic lantern post—entangled with coarse silver-violet Sasquatch fur!'
  )
);

putTrigger(
  'sprite/clue_ledger',
  clueCheckScript(
    'clue_ledger_found',
    'Clawed Naughty-or-Nice Ledger',
    'The gilded ledger is slashed open to "Bramblefrost Sasquatch — Frostfang Glacier Cavern" with gingerbread crumbs and a scribbled note: "NOBODY EVER BRINGS PRESENTS TO THE SASQUATCH!"'
  )
);

putTrigger(
  'sprite/sleigh_board',
  `if not pixos.get_flag('sleigh_unlocked') then
  local c = yule_clue_count()
  pixos.play_sfx('audio/sfx/select.ogg')
  pixos.show_dialogue('Santa’s Enchanted Sleigh needs a destination! Solve all 3 clues in North Pole Square and Santa’s Workshop first (' .. c .. '/3 found).', { speaker = 'Enchanted Sleigh', portrait = 'textures/portraits/jingle.png' })
  return
end
pixos.play_sfx('audio/sfx/sleigh_bells.ogg')
pixos.play_cutscene('cutscenes/sleigh_flight.pxc')
pixos.transition_zone('frostfang_approach', 'swirl', 600)
`
);

putTrigger(
  'sprite/sleigh_return',
  `pixos.play_sfx('audio/sfx/sleigh_bells.ogg')
if pixos.get_flag('santa_rescued') then
  pixos.show_banner('RETURNING TO SANTA’S WORKSHOP!', '#fbbf24', 2200)
  pixos.transition_zone('santas_workshop', 'swirl', 560)
else
  pixos.transition_zone('north_pole_square', 'swirl', 520)
end
`
);

putTrigger(
  'sprite/workshop_enter',
  `pixos.play_sfx('audio/sfx/door.ogg')
pixos.transition_zone('santas_workshop', 'fade', 420)
`
);

putTrigger(
  'sprite/workshop_exit',
  `pixos.play_sfx('audio/sfx/door.ogg')
pixos.transition_zone('north_pole_square', 'fade', 420)
`
);

putTrigger(
  'sprite/lair_enter',
  `pixos.play_sfx('audio/sfx/door.ogg')
pixos.transition_zone('sasquatch_lair', 'cross', 480)
`
);

putTrigger(
  'sprite/ridge_return',
  `pixos.play_sfx('audio/sfx/door.ogg')
pixos.transition_zone('frostfang_approach', 'cross', 480)
`
);

putTrigger(
  'sprite/santa_cage',
  `if pixos.get_flag('santa_rescued') then
  pixos.show_dialogue('The Candy-Cane Cage stands open! Santa is already heading back to the Workshop on his Sleigh.', { speaker = 'Noel', portrait = 'textures/portraits/noel.png' })
else
  pixos.show_dialogue('Santa Claus: Ho ho—careful, young courier! Bramblefrost Sasquatch isn’t wicked, just terribly lonely. Speak with him on the dais!', { speaker = 'Santa Claus', portrait = 'textures/portraits/santa_claus.png' })
end
`
);

putTrigger(
  'sprite/sasquatch_encounter',
  `if pixos.get_flag('santa_rescued') then
  pixos.show_dialogue('Bramblefrost Sasquatch: Heh... first Christmas invite in three hundred winters! Meet you at the Workshop!', { speaker = 'Bramblefrost Sasquatch', portrait = 'textures/portraits/sasquatch.png' })
  return
end
pixos.play_vfx('vfx/frost_roar.vfx.json')
pixos.screen_shake(0.22, 180)
pixos.play_cutscene('cutscenes/sasquatch_confrontation.pxc')
pixos.set_flag('santa_rescued', true)
pixos.play_sfx('audio/sfx/sleigh_bells.ogg')
pixos.show_banner('SANTA CLAUS RESCUED!', '#34d399', 2600)
yule_refresh_hud()
local rideNow = pixos.show_choice(
  'Santa Claus: Marvelous work! Ready to ride the Sleigh straight back to my Workshop for the First Gift of Christmas?',
  { 'Fly Back to Santa’s Workshop!', 'Explore the Lair a bit longer' }
)
if rideNow == 0 then
  pixos.play_sfx('audio/sfx/sleigh_bells.ogg')
  pixos.transition_zone('santas_workshop', 'swirl', 600)
end
`
);

putTrigger(
  'sprite/santa_workshop_talk',
  `if not pixos.get_flag('santa_rescued') then
  pixos.show_dialogue('Santa’s hearth chair is empty! Find all 3 clues and ride the Sleigh to Frostfang Lair to rescue him.', { speaker = 'Empty Chair', portrait = 'textures/portraits/pip.png' })
  return
end
if not pixos.get_flag('first_gift_received') then
  pixos.set_flag('first_gift_received', true)
  pixos.play_vfx('vfx/starlight_wish.vfx.json')
  pixos.play_cutscene('cutscenes/first_gift_ceremony.pxc')
  yule_apply_elf_costume(true)
  yule_commit_pxa_prizes()
  pixos.play_sfx('audio/sfx/sleigh_bells.ogg')
  pixos.show_banner('EARNED: CHRISTMAS WISH + ELF COSTUME!', '#fbbf24', 3200)
  yule_refresh_hud()
end
local choice = pixos.show_choice(
  'Santa Claus: Your .pxa Avatar now holds the Christmas Wish and the North Pole Elf Costume! What would you like to do?',
  { 'Export & Save .pxa Avatar Now', 'Toggle Elf Costume On/Off', 'Keep Celebrating in the Workshop' }
)
if choice == 0 then
  yule_commit_pxa_prizes()
  pixos.export_byoc_avatar('yuletide-avatar.pxa')
  pixos.play_sfx('audio/sfx/chime.ogg')
  pixos.ui.toast('Exported yuletide-avatar.pxa! Bring your Christmas Wish & Elf Costume to any compatible game!', { kind = 'success', durationMs = 3000 })
elseif choice == 1 then
  local nextWear = not pixos.get_flag('wearing_elf_costume')
  yule_apply_elf_costume(nextWear)
  pixos.play_sfx('audio/sfx/sleigh_bells.ogg')
  yule_refresh_hud()
end
`
);

putTrigger(
  'sprite/wardrobe_mirror',
  `pixos.play_sfx('audio/sfx/chime.ogg')
if not pixos.get_flag('first_gift_received') then
  pixos.show_dialogue('Festive Wardrobe Mirror: A shimmering enchanted mirror for North Pole Elves. Rescue Santa to unlock your portable Elf Costume and Christmas Wish!', { speaker = 'Wardrobe Mirror', portrait = 'textures/portraits/pip.png' })
  return
end
local choice = pixos.show_choice(
  'Festive Wardrobe Mirror — Customize your avatar or export your .pxa with the Christmas Wish & Elf Costume:',
  { 'Put On North Pole Elf Costume', 'Wear Midnight Courier Coat', 'Export & Save .pxa Avatar', 'Close' }
)
if choice == 0 then
  yule_apply_elf_costume(true)
  pixos.play_sfx('audio/sfx/sleigh_bells.ogg')
  pixos.ui.toast('Equipped North Pole Elf Costume!', { kind = 'success', durationMs = 2000 })
  yule_refresh_hud()
elseif choice == 1 then
  yule_apply_elf_costume(false)
  pixos.play_sfx('audio/sfx/select.ogg')
  pixos.ui.toast('Equipped Midnight Courier Coat.', { kind = 'info', durationMs = 1800 })
  yule_refresh_hud()
elseif choice == 2 then
  yule_commit_pxa_prizes()
  pixos.export_byoc_avatar('yuletide-avatar.pxa')
  pixos.play_sfx('audio/sfx/chime.ogg')
  pixos.ui.toast('Exported yuletide-avatar.pxa!', { kind = 'success', durationMs = 2400 })
end
`
);

// SpritzCut 2.0 Cutscenes
putFile(
  'cutscenes/yuletide_opening.pxc',
  `# Yuletide Nocturne — Opening: The Stolen Solstice
@mode live
@transition bayer_fade [duration=600]
@camera zoom 10.4 [duration=700]
@bubble elf_jingle "Santa is missing!! Christmas Eve is in hours!" [duration=2200]
Jingle: Thank the stars you're here, Courier! Someone snatched Santa right out of the Workshop under the midnight aurora!
Noel: Don't panic, Jingle. I'll search North Pole Square and Santa's Workshop for clues—whoever took him left a trail in the snow.
@bubble avatar "Time to solve this winter mystery!" [duration=1800]
@camera reset 350
@end
`
);

putFile(
  'cutscenes/clue_deduction.pxc',
  `# Clue Deduction — The Culprit Revealed
@mode live
@camera zoom 9.8 [duration=500]
@vfx sparkle
Noel: Giant frost-caked footprints... coarse silver-violet yeti fur... and the Naughty-or-Nice Ledger slashed open to "Bramblefrost Sasquatch — Frostfang Glacier Cavern"!
Jingle: Of course! Bramblefrost Sasquatch lives atop Frostfang Peak! And he scribbled that nobody ever brings him presents!
Noel: Head to Santa's Enchanted Sleigh on the East Terrace of North Pole Square—we're flying to Frostfang Glacier!
@camera reset 350
@end
`
);

putFile(
  'cutscenes/sleigh_flight.pxc',
  `# Sleigh Ride Across the Aurora Sky
@mode live
@camera zoom 11.2 [duration=650]
@audio sfx audio/sfx/sleigh_bells.ogg
@vfx sparkle
Jingle: Hold onto your scarf! The Starlight Reindeer have locked onto Frostfang Glacier!
Noel: Up into the midnight aurora—we're coming for you, Santa!
@camera reset 300
@end
`
);

putFile(
  'cutscenes/sasquatch_confrontation.pxc',
  `# Confrontation in Sasquatch's Lair
@mode live
@camera zoom 10.2 [duration=600]
@bubble boss_sasquatch "GRAAAH! STAY BACK! SANTA IS HAVING CHRISTMAS WITH ME!" [duration=2400]
Bramblefrost Sasquatch: Three hundred winters up on this crooked glacier... and NOT ONE stocking, NOT ONE jingle bell! So I borrowed Santa myself!
Santa Claus: Ho ho, Bramblefrost—my sleigh couldn't see your cavern through the blizzard, not because you were forgotten!
Noel: How will you settle this with Bramblefrost Sasquatch?
? Offer him the first seat at the Workshop Christmas Eve Feast (Heart of the Solstice) -> invite_feast
? Dazzle him with a Starlight Strike to pop open the Candy-Cane Cage (JRPG Heroic Flair) -> heroic_strike

@label invite_feast
@vfx sparkle
Noel: We read your note in the Ledger, Bramblefrost. Put down the icicles and come back to the Workshop—there's gingerbread and a gift with your name on it!
Bramblefrost Sasquatch: ...Wait. Gingerbread?! AND a real present?! Oh, jingle-bells—I'll unlock the cage right now!
@camera reset 350
@end

@label heroic_strike
@vfx fire_burst
Noel: Starlight Strike! *PING!* The candy-cane padlock shatters in a shower of peppermint sparks!
Bramblefrost Sasquatch: Whoa—nice footwork, tiny courier! Alright, alright, you win—just save me a gingerbread cookie at the Workshop!
@camera reset 350
@end
`
);

putFile(
  'cutscenes/first_gift_ceremony.pxc',
  `# The First Gift of Christmas — .pxa Reward Ceremony
@mode live
@camera zoom 9.6 [duration=650]
@audio sfx audio/sfx/sleigh_bells.ogg
@vfx sparkle
Santa Claus: Ho ho ho! You solved every clue, braved the Frostfang Glacier, and even brought Bramblefrost a seat by the hearth!
Santa Claus: For your courage and kindness, I present to you the First Gift of Christmas—the **Christmas Wish**—together with an official **North Pole Elf Costume**!
Santa Claus: Both are woven with Starlight Thread directly into your portable .pxa Avatar. Change into your Elf Costume anytime, export your .pxa, and carry the spirit of Christmas to every world you visit!
@bubble avatar "The First Gift of Christmas!" [duration=2200]
@camera reset 350
@end
`
);

// ---------------------------------------------------------------------------
// 8. Manifest v1.2.0 & Deterministic .pxz Archive Build
// ---------------------------------------------------------------------------
putJson('manifest.json', {
  title: 'Yuletide Nocturne: The Stolen Solstice',
  version: '1.0.0',
  format: 'spritz',
  kind: 'game',
  formatVersion: '1.2.0',
  description:
    'A festive JRPG winter mystery reminiscent of Disgaea 2, Sword of Mana, and The Nightmare Before Christmas. Investigate clues across North Pole Square and Santa’s Workshop, fly Santa’s Sleigh to Frostfang Glacier, rescue Santa from Bramblefrost Sasquatch’s Lair, and earn the portable .pxa "Christmas Wish" item and wearable "Elf" costume!',
  author: 'PixoSpritz',
  initialZones: ['north_pole_square'],
  maps: ['north_pole_square', 'santas_workshop', 'frostfang_approach', 'sasquatch_lair'],
  modes: ['adventure'],
  tilesets: ['yuletide'],
  sprites: [
    'hero_base',
    'noel',
    'jingle',
    'pip',
    'nutcracker_guard',
    'santa_claus',
    'sasquatch',
    ...PROP_IDS,
  ],
  models: importedModels,
  textures: [
    'textures/yuletide_tiles.png',
    'textures/ui/panel_border.png',
    'textures/sprites/hero_base.png',
    'textures/sprites/noel.png',
    'textures/sprites/jingle.png',
    'textures/sprites/pip.png',
    'textures/sprites/nutcracker_guard.png',
    'textures/sprites/santa_claus.png',
    'textures/sprites/sasquatch.png',
    ...PROP_IDS.map(p => `textures/sprites/${p}.png`),
    'textures/portraits/noel.png',
    'textures/portraits/jingle.png',
    'textures/portraits/pip.png',
    'textures/portraits/nutcracker_guard.png',
    'textures/portraits/santa_claus.png',
    'textures/portraits/sasquatch.png',
    ...overlayTexturePaths,
  ],
  audio: importedAudio,
  cutscenes: [
    'cutscenes/yuletide_opening.pxc',
    'cutscenes/clue_deduction.pxc',
    'cutscenes/sleigh_flight.pxc',
    'cutscenes/sasquatch_confrontation.pxc',
    'cutscenes/first_gift_ceremony.pxc',
  ],
  vfx: ['vfx/starlight_wish.vfx.json', 'vfx/frost_roar.vfx.json'],
  characters: [
    'characters/noel.json',
    'characters/santa_claus.json',
    'characters/sasquatch.json',
  ],
  data: {
    items: 'data/items.json',
    skills: 'data/skills.json',
  },
  byoc: {
    enabled: true,
    policy: 'unrestricted',
    allowedRigProfiles: ['rig_96x128_4dir', 'hd2d_96x128_8dir'],
    allowedUniverses: ['pixospritz-festival'],
    allowCrossWorldWardrobe: true,
    allowCrossWorldItems: true,
    allowCrossWorldSkills: true,
    allowCrossWorldStats: false,
    resetToLevel1: false,
  },
  scripts: writtenFiles.filter(f => f.startsWith('scripts/')),
  triggers: writtenFiles.filter(f => f.startsWith('triggers/')),
  theme: {
    preset: 'royal-velvet',
    panelBg: 'rgba(14, 12, 29, 0.93)',
    panelBorder: '#e11d48',
    accentColor: '#fbbf24',
    textColor: '#f8fafc',
    mutedTextColor: '#cbd5e1',
    successColor: '#34d399',
  },
  settings: {
    resolution: [1280, 720],
    fullscreen: false,
    musicVolume: 0.78,
    sfxVolume: 0.9,
    language: 'en',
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
  locales: ['en', 'fr'],
  defaultLocale: 'en',
  genre: 'Festive JRPG Mystery',
  menus: {
    start: {
      title: 'YULETIDE NOCTURNE: THE STOLEN SOLSTICE',
      items: [
        { label: 'Begin Winter Investigation', action: 'new_game' },
        { label: 'Continue / Load Save', action: 'open_saves' },
        { label: 'BYOC .pxa Prizes & Lore', action: 'briefing' },
        { label: 'Trophies', action: 'open_trophies' },
        { label: 'Controls', action: 'open_controls' },
      ],
    },
    pause: {
      title: 'SOLSTICE CASEBOOK',
      items: ['Resume', 'Clue Log', 'Elf Costume & .pxa Export', 'Controls'],
    },
  },
  trophies: [
    {
      id: 'yuletide_sleuth',
      title: 'North Pole Sleuth',
      description: 'Solve all 3 clues across North Pole Square and Santa’s Workshop.',
    },
    {
      id: 'yuletide_sleigh',
      title: 'Aurora Sleigh Rider',
      description: 'Ride Santa’s Enchanted Sleigh to Frostfang Glacier.',
    },
    {
      id: 'yuletide_first_gift',
      title: 'Keeper of the First Gift',
      description: 'Rescue Santa from Bramblefrost Sasquatch and earn the Christmas Wish & Elf Costume.',
    },
  ],
  controls: {
    Move: 'WASD / Arrows',
    Strike: 'J / F',
    Interact: 'Space / E',
    FestiveWheel: 'Tab / M',
  },
  aestheticLineage: 'Disgaea 2 · Sword of Mana · The Nightmare Before Christmas',
});

const zip = new JSZip();
for (const rel of writtenFiles) {
  zip.file(rel, fs.readFileSync(path.join(ROOT, rel)), {
    date: new Date('1980-01-01T00:00:00.000Z'),
  });
}
const bytes = await zip.generateAsync({
  type: 'uint8array',
  compression: 'DEFLATE',
  compressionOptions: { level: 6 },
  platform: 'DOS',
});
fs.writeFileSync(PXZ_OUT, bytes);
console.log(
  `Built ${PXZ_OUT} (${bytes.length} bytes, ${writtenFiles.length} entries, ${importedModels.length} 3D models, ${importedAudio.length} OGG audio tracks)`
);
