import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import {
  generateGardenTilesetAtlas,
  generatePortrait,
  generatePropSheet,
} from '../verdant-sanctum/art-renderer.mjs';
import {
  generateOverlaySheet,
  generateBaseHeroSheet,
  generateCompositeCharacterSheet,
} from './overlay-renderer.mjs';
import {
  buildBakedSpriteDefinition,
  buildSpritePixoscriptDeclaration,
  selectCoreRpgClips,
} from '../../editor/src/model-preview/spriteBakerEngine.js';
import { parse3DModelAsset } from '../../editor/src/model-preview/gltfWebGLRenderer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const PXZ_OUT = path.join(ROOT, 'emberfall-haven.pxz');

const ASSETS_ROOT = '/Users/kderbyma/Documents/GameAssets';
const ASSETS_3D = path.join(ASSETS_ROOT, '3D assets');
const ASSETS_AUDIO = path.join(ASSETS_ROOT, 'Audio');
const ASSETS_UI = path.join(ASSETS_ROOT, 'UI assets');

const FANTASY_TOWN_OBJ = path.join(ASSETS_3D, 'Fantasy Town Kit/Models/OBJ format');
const CASTLE_OBJ = path.join(ASSETS_3D, 'Castle Kit/Models/OBJ format');
const DUNGEON_OBJ = path.join(ASSETS_3D, 'Mini Dungeon/Models/OBJ format');
const MINI_CHARS_GLB = path.join(ASSETS_3D, 'Mini Characters 1/Models/GLB format');

// ---------------------------------------------------------------------------
// File Helpers
// ---------------------------------------------------------------------------
const writtenFiles = [];
/**
 * Handles put file.
 * @param {string} rel - Rel.
 * @param {React.ReactNode} content - Content.
 */
function putFile(rel, content) {
  const full = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
  if (!writtenFiles.includes(rel)) writtenFiles.push(rel);
}
/**
 * Handles put JSON.
 * @param {string} rel - Rel.
 * @param {Object} obj - OBJ.
 */
function putJson(rel, obj) {
  putFile(rel, `${JSON.stringify(obj, null, 2)}\n`);
}
/**
 * Copies asset.
 * @param {*} srcAbs - Src abs.
 * @param {*} relDest - Rel dest.
 * @param {string} [transformText] - Transform text.
 * @returns {boolean}
 */
function copyAsset(srcAbs, relDest, transformText = null) {
  const existing = path.join(ROOT, relDest);
  try {
    if (fs.existsSync(srcAbs)) {
      if (transformText) {
        const text = fs.readFileSync(srcAbs, 'utf8');
        putFile(relDest, transformText(text));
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
// 1. Official Kenney CC0 3D Models (3 Kits with Kit-Isolated Colormaps + GLB Rigs)
// ---------------------------------------------------------------------------
const importedModels = [];

/**
 * Handles import OBJ kit.
 * @param {*} kitDir - Kit dir.
 * @param {*} modelNames - Model names.
 * @param {string} colormapName - Colormap name.
 * @param {string} [prefix] - Prefix.
 */
function importObjKit(kitDir, modelNames, colormapName, prefix = '') {
  copyAsset(path.join(kitDir, 'Textures/colormap.png'), `models/Textures/${colormapName}`);
  for (const name of modelNames) {
    const outBase = prefix ? `${prefix}-${name}` : name;
    const objRel = `models/${outBase}.obj`;
    const mtlRel = `models/${outBase}.mtl`;
    if (
      copyAsset(path.join(kitDir, `${name}.obj`), objRel, txt =>
        prefix ? txt.replace(`mtllib ${name}.mtl`, `mtllib ${outBase}.mtl`) : txt
      )
    ) {
      importedModels.push(objRel);
    }
    copyAsset(path.join(kitDir, `${name}.mtl`), mtlRel, txt =>
      txt.replace(/Textures\/colormap\.png/g, `Textures/${colormapName}`)
    );
  }
}

// Fantasy Town Kit (Village Landmark Props)
importObjKit(
  FANTASY_TOWN_OBJ,
  [
    'windmill',
    'watermill',
    'fountain-round-detail',
    'lantern',
    'banner-green',
    'banner-red',
    'stall-red',
    'stall-green',
    'cart',
    'tree-high',
    'tree-crooked',
    'hedge-gate',
    'rock-large',
    'pillar-stone',
    'wall-arch-top-detail',
  ],
  'fantasy_town_colormap.png'
);

// Castle Kit (Skyward Viaduct & Spire Architecture)
importObjKit(
  CASTLE_OBJ,
  ['tower-hexagon-roof', 'bridge-straight', 'gate', 'flag-banner-long'],
  'castle_colormap.png',
  'castle'
);

// Mini Dungeon Kit (Obsidian Sanctum Props)
importObjKit(
  DUNGEON_OBJ,
  ['chest', 'barrel', 'column', 'trap', 'coin'],
  'dungeon_colormap.png',
  'dungeon'
);

// Mini Characters 1 (Rigged Animated 3D GLB Characters)
const GLB_CHARS = [
  'character-female-a.glb',
  'character-male-b.glb',
  'character-female-d.glb',
  'character-male-d.glb',
];
const discoveredCharClips = {};
for (const file of GLB_CHARS) {
  const rel = `models/${file}`;
  if (copyAsset(path.join(MINI_CHARS_GLB, file), rel)) {
    importedModels.push(rel);
    const bytes = new Uint8Array(fs.readFileSync(path.join(ROOT, rel)));
    const parsed = parse3DModelAsset(bytes, { fileName: file });
    discoveredCharClips[file] = selectCoreRpgClips(
      parsed.animations.map(a => a.name),
      6
    );
  }
}
copyAsset(
  path.join(MINI_CHARS_GLB, 'Textures/colormap.png'),
  'models/Textures/character_colormap.png'
);

// Official Kenney Fantasy UI Border Frame
copyAsset(
  path.join(ASSETS_UI, 'Fantasy UI Borders/PNG/Default/Border/panel-border-009.png'),
  'textures/ui/panel_border.png'
);

// ---------------------------------------------------------------------------
// 2. Official Kenney CC0 Studio Audio (Layered Music Stems + Foley/RPG/UI SFX)
// ---------------------------------------------------------------------------
const AUDIO_MAP = [
  ['Music Loops/Loops/Flowing Rocks.ogg', 'audio/music/haven_base.ogg'],
  ['Music Loops/Loops/Mission Plausible.ogg', 'audio/music/haven_tension.ogg'],
  ['Music Loops/Loops/Infinite Descent.ogg', 'audio/music/sanctum_boss.ogg'],
  ['Impact Sounds/Audio/footstep_concrete_000.ogg', 'audio/sfx/footstep.ogg'],
  ['RPG Audio/Audio/cloth1.ogg', 'audio/sfx/jump.ogg'],
  ['RPG Audio/Audio/knifeSlice.ogg', 'audio/sfx/slash.ogg'],
  ['Impact Sounds/Audio/impactMetal_heavy_000.ogg', 'audio/sfx/impact.ogg'],
  ['RPG Audio/Audio/handleCoins.ogg', 'audio/sfx/pickup.ogg'],
  ['RPG Audio/Audio/doorOpen_1.ogg', 'audio/sfx/door.ogg'],
  ['Interface Sounds/Audio/confirmation_002.ogg', 'audio/sfx/chime.ogg'],
  ['Interface Sounds/Audio/select_004.ogg', 'audio/sfx/select.ogg'],
  ['Impact Sounds/Audio/impactBell_heavy_000.ogg', 'audio/sfx/bell.ogg'],
];

const importedAudio = [];
for (const [srcRel, destRel] of AUDIO_MAP) {
  if (copyAsset(path.join(ASSETS_AUDIO, srcRel), destRel)) {
    importedAudio.push(destRel);
  }
}

// ---------------------------------------------------------------------------
// 3. 3D 2.5HD Tileset (1024x512 — Strictly within ARM 1024x1024 Budget)
// ---------------------------------------------------------------------------
/**
 * Handles r3.
 * @param {number} v - V.
 * @returns {number}
 */
function r3(v) {
  return Math.round(v * 1000) / 1000;
}
/**
 * Pushes quad.
 * @param {number[]} verts - Verts.
 * @param {Array<Object>} surfs - Surfs.
 * @param {number[]} p0 - P0.
 * @param {number[]} p1 - P1.
 * @param {number[]} p2 - P2.
 * @param {number[]} p3 - P3.
 * @param {number} [u0] - U0.
 * @param {number} [v0] - V0.
 * @param {number} [u1] - U1.
 * @param {number} [v1] - V1.
 */
function pushQuad(verts, surfs, p0, p1, p2, p3, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
  verts.push([p0.map(r3), p1.map(r3), p2.map(r3)], [p0.map(r3), p2.map(r3), p3.map(r3)]);
  surfs.push(
    [
      [r3(u0), r3(v1)],
      [r3(u1), r3(v1)],
      [r3(u1), r3(v0)],
    ],
    [
      [r3(u0), r3(v1)],
      [r3(u1), r3(v0)],
      [r3(u0), r3(v0)],
    ]
  );
}
/**
 * Adds box.
 * @param {number[]} verts - Verts.
 * @param {Array<Object>} surfs - Surfs.
 * @param {number} x0 - X0.
 * @param {number} y0 - Y0.
 * @param {number} z0 - Z0.
 * @param {number} x1 - X1.
 * @param {number} y1 - Y1.
 * @param {number} z1 - Z1.
 */
function addBox(verts, surfs, x0, y0, z0, x1, y1, z1) {
  pushQuad(verts, surfs, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
  pushQuad(verts, surfs, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  pushQuad(verts, surfs, [x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]);
  pushQuad(verts, surfs, [x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]);
  pushQuad(verts, surfs, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]);
}
/**
 * Builds stairs.
 * @param {string} dir - Dir.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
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
/**
 * Builds bridge.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildBridge() {
  const verts = [];
  const surfs = [];
  addBox(verts, surfs, 0, 0.04, -0.06, 1, 0.96, 0.1);
  return { type: 15, vertices: verts, surfaces: surfs };
}
/**
 * Builds battlement.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildBattlement() {
  const verts = [];
  const surfs = [];
  addBox(verts, surfs, 0, 0, 0, 1, 1, 0.9);
  addBox(verts, surfs, 0.04, 0.08, 0.9, 0.38, 0.92, 1.35);
  addBox(verts, surfs, 0.62, 0.08, 0.9, 0.96, 0.92, 1.35);
  return { type: 0, vertices: verts, surfaces: surfs };
}

putFile('textures/emberfall_tiles.png', generateGardenTilesetAtlas());
putJson('tilesets/emberfall/geometry.json', {
  FLAT: {
    type: 15,
    vertices: [
      [
        [0, 1, 0],
        [1, 1, 0],
        [1, 0, 0],
      ],
      [
        [0, 1, 0],
        [1, 0, 0],
        [0, 0, 0],
      ],
    ],
    surfaces: [
      [
        [0, 1],
        [1, 1],
        [1, 0],
      ],
      [
        [0, 1],
        [1, 0],
        [0, 0],
      ],
    ],
  },
  FLAT_BLOCKED: {
    type: 0,
    vertices: [
      [
        [0, 1, 0],
        [1, 1, 0],
        [1, 0, 0],
      ],
      [
        [0, 1, 0],
        [1, 0, 0],
        [0, 0, 0],
      ],
    ],
    surfaces: [
      [
        [0, 1],
        [1, 1],
        [1, 0],
      ],
      [
        [0, 1],
        [1, 0],
        [0, 0],
      ],
    ],
  },
  STAIR_N_3D: buildStairs('N'),
  STAIR_S_3D: buildStairs('S'),
  STAIR_E_3D: buildStairs('E'),
  STAIR_W_3D: buildStairs('W'),
  BRIDGE_3D: buildBridge(),
  BATTLEMENT_3D: buildBattlement(),
});

putJson('tilesets/emberfall/tileset.json', {
  name: 'emberfall',
  src: 'emberfall_tiles.png',
  sheetSize: [1024, 512],
  tileSize: 64,
  bgColor: [26, 22, 34],
  textures: {
    GRASS: [0, 0],
    WILDFLOWER: [1, 0],
    COBBLESTONE: [2, 0],
    MARBLE_PLAZA: [3, 0],
    MOSS_CLIFF: [5, 0],
    CASTLE_WALL: [6, 0],
    WOOD_BRIDGE: [9, 0],
    STAIR_N: [10, 0],
    STAIR_S: [11, 0],
    STAIR_E: [12, 0],
    STAIR_W: [13, 0],
    RUNE_PAD: [15, 0],
    WATER_1: [1, 1],
    WATER_2: [2, 1],
    WATER_3: [3, 1],
    WATER_4: [4, 1],
    LANTERN_1: [9, 1],
    LANTERN_2: [10, 1],
    LANTERN_3: [11, 1],
    LANTERN_4: [12, 1],
    SANCTUM_FLOOR: [5, 2],
  },
  sideTextures: {
    GRASS: 'MOSS_CLIFF',
    WILDFLOWER: 'MOSS_CLIFF',
    COBBLESTONE: 'MOSS_CLIFF',
    MARBLE_PLAZA: 'CASTLE_WALL',
    RUNE_PAD: 'CASTLE_WALL',
    SANCTUM_FLOOR: 'CASTLE_WALL',
  },
  animations: {
    WATER_1: { frames: ['WATER_1', 'WATER_2', 'WATER_3', 'WATER_4'], fps: 4 },
    LANTERN_1: { frames: ['LANTERN_1', 'LANTERN_2', 'LANTERN_3', 'LANTERN_4'], fps: 5 },
  },
  emissive: { LANTERN_1: 1.0, RUNE_PAD: 0.72, SANCTUM_FLOOR: 0.35 },
  tileLights: {
    LANTERN_1: { color: [1.0, 0.78, 0.36], radius: 4.8, intensity: 1.3 },
    RUNE_PAD: { color: [0.35, 0.85, 1.0], radius: 3.6, intensity: 0.9 },
  },
  tileMetadata: {
    GRASS: { flags: { solid: false } },
    COBBLESTONE: { flags: { solid: false } },
    WATER_1: { flags: { water: true, solid: true } },
    CASTLE_WALL: { flags: { solid: true } },
    STAIR_N: { flags: { stairs: true } },
    STAIR_S: { flags: { stairs: true } },
    STAIR_E: { flags: { stairs: true } },
    STAIR_W: { flags: { stairs: true } },
  },
});

putJson('tilesets/emberfall/tiles.json', {
  GRASS: ['FLAT', 'GRASS', 0],
  WILDFLOWER: ['FLAT', 'WILDFLOWER', 0],
  COBBLESTONE: ['FLAT', 'COBBLESTONE', 0],
  MARBLE_PLAZA: ['FLAT', 'MARBLE_PLAZA', 0],
  RUNE_PAD: ['FLAT', 'RUNE_PAD', 0],
  SANCTUM_FLOOR: ['FLAT', 'SANCTUM_FLOOR', 0],
  LANTERN_TILE: ['FLAT', 'LANTERN_1', 0],
  WOOD_BRIDGE: ['BRIDGE_3D', 'WOOD_BRIDGE', 0],
  STAIR_N: ['STAIR_N_3D', 'STAIR_N', 0],
  STAIR_S: ['STAIR_S_3D', 'STAIR_S', 0],
  STAIR_E: ['STAIR_E_3D', 'STAIR_E', 0],
  STAIR_W: ['STAIR_W_3D', 'STAIR_W', 0],
  WATER: ['FLAT_BLOCKED', 'WATER_1', -0.25],
  CASTLE_WALL: ['BATTLEMENT_3D', 'CASTLE_WALL', 0],
});

// ---------------------------------------------------------------------------
// 4. Multi-Action 2.5HD Character Sprites Linked to Real Kenney .glb Rigs
// ---------------------------------------------------------------------------
const OVERLAY_SPECS = [
  {
    id: 'hair_crest',
    name: 'Spiky Crest Hair',
    slot: 'hair',
    style: 'crest',
    main: [184, 76, 44],
    accent: [248, 198, 92],
  },
  {
    id: 'hair_flowing',
    name: 'Flowing Locks',
    slot: 'hair',
    style: 'flowing',
    main: [224, 182, 112],
    accent: [255, 228, 168],
  },
  {
    id: 'hair_bob',
    name: 'Lantern Bob',
    slot: 'hair',
    style: 'bob',
    main: [78, 92, 134],
    accent: [148, 192, 245],
  },
  {
    id: 'eyes_amber',
    name: 'Bright Amber Eyes',
    slot: 'eyes',
    style: 'amber',
    main: [245, 184, 52],
    accent: [255, 242, 188],
  },
  {
    id: 'eyes_emerald',
    name: 'Mana Emerald Eyes',
    slot: 'eyes',
    style: 'emerald',
    main: [56, 188, 122],
    accent: [192, 255, 214],
  },
  {
    id: 'outfit_keeper',
    name: 'Lantern Keeper Tunic',
    slot: 'outfit',
    style: 'keeper',
    main: [204, 126, 42],
    accent: [248, 212, 108],
  },
  {
    id: 'outfit_paladin',
    name: 'Spire Plate',
    slot: 'outfit',
    style: 'paladin',
    main: [112, 136, 174],
    accent: [244, 196, 76],
  },
  {
    id: 'outfit_scholar',
    name: 'Artificer Coat',
    slot: 'outfit',
    style: 'scholar',
    main: [72, 116, 94],
    accent: [228, 196, 114],
  },
  {
    id: 'hat_circlet',
    name: 'Sun Circlet',
    slot: 'hat',
    style: 'circlet',
    main: [242, 198, 72],
    accent: [120, 232, 255],
  },
  {
    id: 'hat_hood',
    name: 'Traveler Hood',
    slot: 'hat',
    style: 'hood',
    main: [94, 62, 48],
    accent: [228, 168, 78],
  },
  {
    id: 'back_cloak',
    name: 'Ember Cloak',
    slot: 'back',
    style: 'cloak',
    main: [168, 52, 42],
    accent: [246, 198, 86],
  },
  {
    id: 'back_wings',
    name: 'Aether Wings',
    slot: 'back',
    style: 'wings',
    main: [124, 214, 255],
    accent: [224, 248, 255],
  },
  {
    id: 'weapon_lantern',
    name: 'Brass Hearth Lantern',
    slot: 'weapon',
    style: 'lantern',
    main: [204, 152, 58],
    accent: [255, 224, 118],
  },
  {
    id: 'weapon_blade',
    name: 'Sunforge Blade',
    slot: 'weapon',
    style: 'blade',
    main: [218, 228, 242],
    accent: [248, 182, 54],
  },
  {
    id: 'aura_ember',
    name: 'Ember Resonance Aura',
    slot: 'aura',
    style: 'ember',
    main: [255, 164, 54],
    accent: [255, 228, 138],
  },
];
const OVERLAY_BY_ID = Object.fromEntries(OVERLAY_SPECS.map(o => [o.id, o]));

const SPRITE_SPECS = {
  hero_base: {
    role: 'avatar',
    sourceModel: 'models/character-female-a.glb',
    archetype: 'base',
    primary: [226, 216, 198],
    secondary: [236, 228, 212],
    pants: [84, 74, 98],
    trim: [218, 166, 68],
    hair: [146, 102, 74],
    underHair: [146, 102, 74],
    skin: [248, 214, 188],
    boot: [106, 68, 46],
    eye: [58, 148, 118],
    bg: [26, 46, 58],
    modularLayers: null,
  },
  soraia: {
    role: 'avatar',
    sourceModel: 'models/character-female-a.glb',
    archetype: 'knight',
    primary: [212, 134, 42],
    secondary: [246, 236, 214],
    cloak: [186, 98, 28],
    pauldron: [244, 198, 78],
    trim: [252, 220, 108],
    hair: [184, 76, 44],
    skin: [248, 214, 188],
    boot: [94, 58, 38],
    eye: [245, 184, 52],
    bg: [22, 54, 64],
    modularLayers: [
      OVERLAY_BY_ID.back_cloak,
      OVERLAY_BY_ID.eyes_amber,
      OVERLAY_BY_ID.outfit_keeper,
      OVERLAY_BY_ID.hair_crest,
      OVERLAY_BY_ID.hat_circlet,
      OVERLAY_BY_ID.weapon_lantern,
    ],
  },
  orin: {
    role: 'npc',
    sourceModel: 'models/character-male-b.glb',
    archetype: 'sage',
    primary: [84, 114, 72],
    secondary: [236, 228, 206],
    cloak: [58, 82, 52],
    pauldron: [218, 174, 78],
    trim: [232, 192, 96],
    hair: [212, 214, 222],
    skin: [238, 200, 174],
    boot: [78, 52, 34],
    eye: [72, 96, 118],
    bg: [48, 38, 28],
    modularLayers: [
      OVERLAY_BY_ID.outfit_scholar,
      { slot: 'hair', style: 'flowing', main: [214, 216, 226], accent: [246, 248, 255] },
      OVERLAY_BY_ID.hat_hood,
    ],
  },
  vespera: {
    role: 'npc',
    sourceModel: 'models/character-female-d.glb',
    archetype: 'golem',
    primary: [46, 42, 64],
    secondary: [196, 162, 78],
    cloak: [32, 28, 48],
    pauldron: [226, 188, 86],
    trim: [132, 216, 255],
    hair: [74, 68, 96],
    skin: [224, 218, 232],
    boot: [44, 38, 58],
    eye: [166, 120, 255],
    outline: [24, 18, 38, 255],
    bg: [30, 24, 52],
    modularLayers: [
      { slot: 'aura', style: 'ember', main: [88, 206, 248], accent: [214, 248, 255] },
      OVERLAY_BY_ID.back_wings,
      OVERLAY_BY_ID.outfit_paladin,
      OVERLAY_BY_ID.hair_bob,
      OVERLAY_BY_ID.hat_circlet,
      OVERLAY_BY_ID.weapon_blade,
    ],
  },
  scout: {
    role: 'npc',
    sourceModel: 'models/character-male-d.glb',
    archetype: 'knight',
    primary: [56, 124, 146],
    secondary: [232, 226, 210],
    cloak: [38, 92, 112],
    pauldron: [210, 178, 92],
    trim: [236, 206, 118],
    hair: [92, 64, 42],
    skin: [236, 198, 168],
    boot: [76, 52, 36],
    eye: [56, 188, 122],
    bg: [28, 48, 62],
    modularLayers: [
      { slot: 'back', style: 'cloak', main: [46, 102, 122], accent: [232, 198, 104] },
      OVERLAY_BY_ID.eyes_emerald,
      { slot: 'outfit', style: 'keeper', main: [56, 124, 146], accent: [236, 206, 118] },
      { slot: 'hair', style: 'crest', main: [108, 72, 46], accent: [224, 186, 114] },
      OVERLAY_BY_ID.weapon_blade,
    ],
  },
};

for (const [id, spec] of Object.entries(SPRITE_SPECS)) {
  const pngBuf =
    id === 'hero_base'
      ? generateBaseHeroSheet(spec)
      : generateCompositeCharacterSheet(spec, spec.modularLayers || []);
  putFile(`textures/sprites/${id}.png`, pngBuf);
  putFile(`textures/portraits/${id}.png`, generatePortrait(id, spec));

  const baseDef = buildBakedSpriteDefinition({
    spriteId: id,
    cellWidth: 96,
    cellHeight: 128,
    dirCount: 4,
    clips: [{ name: 'idle', frameCount: 4, fps: 8, loop: true }],
    type: spec.role,
    sourceModel: spec.sourceModel,
  });

  baseDef.portraitSrc = `portraits/${id}.png`;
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
    hit: { frames: [3, 0], speed: 10, loop: false },
  };
  baseDef.actions = {
    idle: 'idle',
    walk: 'walk',
    run: 'sprint',
    jump: 'jump',
    attack: 'attack-melee-right',
    interact: 'interact',
    pickup: 'pickup',
    hit: 'hit',
  };
  baseDef.sourceClips = discoveredCharClips[path.basename(spec.sourceModel)] || [
    'idle',
    'walk',
    'sprint',
    'attack-melee-right',
    'jump',
    'interact-right',
  ];

  putJson(`sprites/${id}.json`, baseDef);
  putFile(`scripts/sprites/${id}.pxs`, buildSpritePixoscriptDeclaration(id, baseDef));
}

for (const prop of ['chest', 'sundial', 'portal_arch', 'lantern_post']) {
  putFile(`textures/sprites/${prop}.png`, generatePropSheet(prop));
  putJson(`sprites/${prop}.json`, {
    type: 'object',
    src: `sprites/${prop}.png`,
    sheetSize: [96, 64],
    tileSize: [48, 64],
    worldSize: [1.0, 1.35],
    defaultAnimation: 'idle',
    billboard: true,
    blocking: prop !== 'portal_arch',
    anchor: [0.5, 0.9],
    hotspotOffset: [0.5, 0.5, 0],
    drawOffset: { S: [0, 0, 0], W: [0, 0, 0], E: [0, 0, 0], N: [0, 0, 0] },
    frames: {
      S: [
        [0, 0],
        [48, 0],
      ],
      W: [
        [0, 0],
        [48, 0],
      ],
      E: [
        [0, 0],
        [48, 0],
      ],
      N: [
        [0, 0],
        [48, 0],
      ],
    },
    animations: {
      idle: { frames: [0, 1], speed: 3, loop: true },
      opened: { frames: [1], speed: 1, loop: true },
    },
  });
}

// ---------------------------------------------------------------------------
// 4b. Compatible Modular Character Overlay Assets (96x128 · 4-Dir Mana Rig)
// ---------------------------------------------------------------------------

const soraiaTemplateDef = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'sprites/soraia.json'), 'utf8')
);
const overlayTexturePaths = [];
for (const ov of OVERLAY_SPECS) {
  const texRel = `textures/sprites/overlays/${ov.slot}/${ov.id}.png`;
  const jsonRel = `sprites/overlays/${ov.slot}/${ov.id}.json`;
  putFile(texRel, generateOverlaySheet(ov.slot, ov.style, ov));
  overlayTexturePaths.push(texRel);
  putJson(jsonRel, {
    id: ov.id,
    name: ov.name,
    type: 'overlay',
    layerSlot: ov.slot,
    src: `sprites/overlays/${ov.slot}/${ov.id}.png`,
    sheetSize: soraiaTemplateDef.sheetSize,
    tileSize: soraiaTemplateDef.tileSize,
    worldSize: soraiaTemplateDef.worldSize,
    defaultAnimation: 'idle',
    billboard: true,
    anchor: soraiaTemplateDef.anchor,
    directions: soraiaTemplateDef.directions,
    frames: soraiaTemplateDef.frames,
    animations: soraiaTemplateDef.animations,
    rigProfile: soraiaTemplateDef.rigProfile,
  });
}

// ---------------------------------------------------------------------------
// 5. Universal State Database, Character Designer Schema & VFX Timelines
// ---------------------------------------------------------------------------
putJson('data/character-schema.json', {
  version: '1.0.0',
  preset: 'classic-rpg',
  stats: [
    { id: 'hp', label: 'Vitality', default: 100, min: 0, max: 999 },
    { id: 'aether', label: 'Lantern Aether', default: 60, min: 0, max: 200 },
    { id: 'atk', label: 'Strike', default: 22, min: 1, max: 255 },
    { id: 'def', label: 'Ward', default: 14, min: 0, max: 255 },
    { id: 'spd', label: 'Agility', default: 12, min: 1, max: 99 },
  ],
  resources: [
    { id: 'hp', label: 'Vitality', maxStat: 'hp', color: '#22c55e' },
    { id: 'aether', label: 'Aether', maxStat: 'aether', color: '#f59e0b' },
  ],
  equipmentSlots: [
    { id: 'weapon', label: 'Lantern / Weapon', categories: ['weapon'], visualSlot: 'weapon' },
    { id: 'body', label: 'Tunic / Armor', categories: ['outfit', 'armor'], visualSlot: 'outfit' },
    { id: 'head', label: 'Headgear', categories: ['hat', 'helmet'], visualSlot: 'hat' },
    { id: 'back', label: 'Cloak / Wings', categories: ['back', 'cape'], visualSlot: 'back' },
    {
      id: 'accessory',
      label: 'Charm',
      categories: ['accessory', 'key_item'],
      visualSlot: 'accessory',
    },
  ],
});

putJson('data/flags.json', [
  {
    id: 'haven_intro_seen',
    name: 'Haven Opening Seen',
    type: 'boolean',
    defaultValue: false,
    scope: 'save',
    persistInSave: true,
    category: 'story',
    description: 'Tracks whether the Lantern Square intro cutscene played.',
    linkedCutscene: 'cutscenes/haven_opening.pxc',
    linkedScript: 'scripts/zone/lantern_square_load.pxs',
  },
  {
    id: 'met_orin',
    name: 'Spoke with Master Orin',
    type: 'boolean',
    defaultValue: false,
    scope: 'save',
    persistInSave: true,
    category: 'quest',
    description: 'Set after talking to Master Orin by the fountain.',
    linkedCutscene: '',
    linkedScript: 'scripts/sprite/orin_talk.pxs',
  },
  {
    id: 'lantern_charm',
    name: 'Brass Lantern Charm',
    type: 'boolean',
    defaultValue: false,
    scope: 'save',
    persistInSave: true,
    category: 'inventory',
    description: 'Grants alternate dialogue during Warden Vespera awakening.',
    linkedCutscene: 'cutscenes/vespera_awakening.pxc',
    linkedScript: 'scripts/sprite/orin_talk.pxs',
  },
  {
    id: 'haven_chest_opened',
    name: 'Haven Chest Opened',
    type: 'boolean',
    defaultValue: false,
    scope: 'save',
    persistInSave: true,
    category: 'world',
    description: 'Prevents re-looting the Lantern Square chest.',
    linkedCutscene: '',
    linkedScript: 'scripts/sprite/haven_chest.pxs',
  },
  {
    id: 'aether_shards',
    name: 'Aether Shards Collected',
    type: 'number',
    defaultValue: 0,
    scope: 'save',
    persistInSave: true,
    category: 'counter',
    description: 'Total Aether Shards collected across zones.',
    linkedCutscene: '',
    linkedScript: 'modes/adventure/update.pxs',
  },
  {
    id: 'spire_rekindled',
    name: 'Lantern Spire Rekindled',
    type: 'boolean',
    defaultValue: false,
    scope: 'save',
    persistInSave: true,
    category: 'story',
    description: 'Marks main quest completion and attunes the federated portal.',
    linkedCutscene: 'cutscenes/vespera_awakening.pxc',
    linkedScript: 'scripts/sprite/vespera_duel.pxs',
  },
]);

putJson('data/objects.json', [
  {
    id: 'haven_chest',
    name: 'Lantern Square Chest',
    kind: 'container',
    spriteId: 'chest',
    modelPath: 'models/dungeon-chest.obj',
    mapId: 'lantern_square',
    persistInSave: true,
    defaultState: { opened: false },
    tags: ['loot', 'interactable'],
    script: 'scripts/sprite/haven_chest.pxs',
  },
  {
    id: 'shard_square',
    name: 'Plaza Aether Shard',
    kind: 'collectible',
    spriteId: '',
    modelPath: 'models/dungeon-coin.obj',
    mapId: 'lantern_square',
    persistInSave: true,
    defaultState: { collected: false },
    tags: ['shard'],
    script: 'modes/adventure/update.pxs',
  },
  {
    id: 'shard_viaduct',
    name: 'Viaduct Aether Shard',
    kind: 'collectible',
    spriteId: '',
    modelPath: 'models/dungeon-coin.obj',
    mapId: 'clockwork_bridge',
    persistInSave: true,
    defaultState: { collected: false },
    tags: ['shard'],
    script: 'modes/adventure/update.pxs',
  },
  {
    id: 'shard_sanctum',
    name: 'Sanctum Aether Shard',
    kind: 'collectible',
    spriteId: '',
    modelPath: 'models/dungeon-coin.obj',
    mapId: 'obsidian_sanctum',
    persistInSave: true,
    defaultState: { collected: false },
    tags: ['shard'],
    script: 'modes/adventure/update.pxs',
  },
  {
    id: 'federated_gate',
    name: 'Federated Portal Arch',
    kind: 'portal',
    spriteId: 'portal_arch',
    modelPath: '',
    mapId: 'obsidian_sanctum',
    persistInSave: true,
    defaultState: { attuned: false },
    tags: ['federated', 'portal'],
    script: 'scripts/sprite/federated_portal.pxs',
  },
]);

putJson('data/items.json', [
  {
    id: 'brass_hearth_lantern',
    name: 'Brass Hearth Lantern',
    category: 'weapon',
    equipSlot: 'weapon',
    stackable: false,
    maxStack: 1,
    persistInSave: true,
    shareable: true,
    stats: { atk: 6, aether: 20 },
    overlayLayer: {
      slot: 'weapon',
      src: 'sprites/overlays/weapon/weapon_lantern.png',
      spriteConfig: 'sprites/overlays/weapon/weapon_lantern.json',
      tint: '#ffffff',
    },
    description: 'Soraia’s heirloom brass lantern infused with hearth-flame.',
  },
  {
    id: 'sunforge_blade',
    name: 'Sunforge Blade',
    category: 'weapon',
    equipSlot: 'weapon',
    stackable: false,
    maxStack: 1,
    persistInSave: true,
    shareable: true,
    stats: { atk: 12, spd: 2 },
    overlayLayer: {
      slot: 'weapon',
      src: 'sprites/overlays/weapon/weapon_blade.png',
      spriteConfig: 'sprites/overlays/weapon/weapon_blade.json',
      tint: '#ffffff',
    },
    description: 'A radiant blade forged atop the Lantern Spire.',
  },
  {
    id: 'spire_plate',
    name: 'Spire Guard Plate',
    category: 'outfit',
    equipSlot: 'body',
    stackable: false,
    maxStack: 1,
    persistInSave: true,
    shareable: true,
    stats: { def: 8, hp: 20 },
    overlayLayer: {
      slot: 'outfit',
      src: 'sprites/overlays/outfit/outfit_paladin.png',
      spriteConfig: 'sprites/overlays/outfit/outfit_paladin.json',
      tint: '#ffffff',
    },
    description: 'Ceremonial plate worn by Spire keepers.',
  },
  {
    id: 'ember_cloak',
    name: 'Ember Cloak',
    category: 'back',
    equipSlot: 'back',
    stackable: false,
    maxStack: 1,
    persistInSave: true,
    shareable: true,
    stats: { def: 4, spd: 3 },
    overlayLayer: {
      slot: 'back',
      src: 'sprites/overlays/back/back_cloak.png',
      spriteConfig: 'sprites/overlays/back/back_cloak.json',
      tint: '#ffffff',
    },
    description: 'A weatherproof cloak woven with ember-thread.',
  },
  {
    id: 'sun_circlet',
    name: 'Sun Circlet',
    category: 'hat',
    equipSlot: 'head',
    stackable: false,
    maxStack: 1,
    persistInSave: true,
    shareable: true,
    stats: { aether: 15, def: 3 },
    overlayLayer: {
      slot: 'hat',
      src: 'sprites/overlays/hat/hat_circlet.png',
      spriteConfig: 'sprites/overlays/hat/hat_circlet.json',
      tint: '#ffffff',
    },
    description: 'Focuses lantern resonance during duels.',
  },
  {
    id: 'aether_shard',
    name: 'Aether Shard',
    category: 'key_item',
    equipSlot: '',
    stackable: true,
    maxStack: 99,
    persistInSave: true,
    shareable: true,
    stats: {},
    overlayLayer: { slot: '', src: '', tint: '#ffffff' },
    description: 'Crystallized ember-light used to rekindle the Spire.',
  },
]);

putJson('data/state-schema.json', [
  {
    id: 'bind_shards',
    name: 'Aether Shards Counter',
    bindType: 'counter',
    targetRef: 'aether_shards',
    defaultValue: 0,
    requiredForCheckpoint: true,
    description: 'Synced to save slots and BYOC .pxa avatar.',
  },
  {
    id: 'bind_spire',
    name: 'Spire Rekindled Flag',
    bindType: 'flag',
    targetRef: 'spire_rekindled',
    defaultValue: false,
    requiredForCheckpoint: true,
    description: 'Controls federated portal unlock state.',
  },
  {
    id: 'bind_charm',
    name: 'Lantern Charm Flag',
    bindType: 'flag',
    targetRef: 'lantern_charm',
    defaultValue: false,
    requiredForCheckpoint: false,
    description: 'Persisted narrative choice from Master Orin.',
  },
  {
    id: 'bind_chest',
    name: 'Haven Chest State',
    bindType: 'object_state',
    targetRef: 'haven_chest',
    defaultValue: { opened: false },
    requiredForCheckpoint: true,
    description: 'Persists chest opened status across reloads.',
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
    tags: ['emberfall', 'compatible'],
  }))
);

putJson('data/skills.json', [
  {
    id: 'lantern_flare',
    name: 'Lantern Flare',
    spCost: 15,
    element: 'fire',
    powerGrade: 'A',
    aoePattern: 'cross',
    vfxScript: 'vfx/lantern_flare.vfx.json',
    cutawayScript: 'cutscenes/vfx_lantern_flare.pxc',
  },
  {
    id: 'spire_resonance',
    name: 'Spire Resonance',
    spCost: 24,
    element: 'thunder',
    powerGrade: 'S',
    aoePattern: 'ring',
    vfxScript: 'vfx/spire_resonance.vfx.json',
    cutawayScript: 'cutscenes/vespera_awakening.pxc',
  },
]);

putJson('vfx/lantern_flare.vfx.json', {
  id: 'lantern_flare',
  name: 'Lantern Flare',
  sprite: 'sprites/soraia.json',
  cutawayScript: 'cutscenes/vfx_lantern_flare.pxc',
  color: '#f59e0b',
  particles: 56,
  durationMs: 1100,
  tracks: [
    {
      id: 'lf1',
      timeMs: 0,
      command: '@camera',
      args: 'zoom [distance=10] [pitch=24] [duration=300]',
    },
    { id: 'lf2', timeMs: 180, command: '@sprite', args: 'soraia anim [name=attack]' },
    { id: 'lf3', timeMs: 360, command: '@audio', args: 'sfx audio/sfx/impact.ogg' },
    { id: 'lf4', timeMs: 400, command: '@vfx', args: 'fire [x=5] [y=5] [z=1] [count=56]' },
    { id: 'lf5', timeMs: 500, command: '@hitstop', args: '140' },
    { id: 'lf6', timeMs: 560, command: '@damage', args: '1850 [x=5] [y=5] [kind=crit]' },
  ],
});

putJson('vfx/spire_resonance.vfx.json', {
  id: 'spire_resonance',
  name: 'Spire Resonance',
  sprite: 'sprites/vespera.json',
  cutawayScript: 'cutscenes/vespera_awakening.pxc',
  color: '#38bdf8',
  particles: 64,
  durationMs: 1200,
  tracks: [
    {
      id: 'sr1',
      timeMs: 0,
      command: '@camera',
      args: 'zoom [distance=11] [pitch=28] [duration=320]',
    },
    { id: 'sr2', timeMs: 220, command: '@vfx', args: 'thunder [x=5] [y=5] [z=2] [count=64]' },
    { id: 'sr3', timeMs: 420, command: '@effect', args: 'flash 180' },
    { id: 'sr4', timeMs: 480, command: '@hitstop', args: '150' },
    { id: 'sr5', timeMs: 540, command: '@damage', args: '2400 [x=5] [y=5] [kind=crit]' },
  ],
});

putFile(
  'cutscenes/vfx_lantern_flare.pxc',
  `# Skill Cutaway: Lantern Flare
@live3d on
@camera zoom [distance=10] [pitch=24] [duration=300]
@wait 180
@sprite soraia anim [name=attack]
@wait 180
@audio sfx audio/sfx/impact.ogg
@wait 40
@vfx fire [x=5] [y=5] [z=1] [count=56]
@wait 100
@hitstop 140
@wait 60
@damage 1850 [x=5] [y=5] [kind=crit]
@live3d off
@camera reset 280
@end
`
);

putJson('characters/soraia.json', {
  id: 'soraia',
  name: 'Soraia',
  title: 'Lantern Keeper',
  classId: 'lantern_keeper',
  level: 3,
  exp: 240,
  sprite: 'sprites/hero_base.json',
  portraitSrc: 'textures/portraits/soraia.png',
  appearance: {
    bodyType: 'default',
    skinTint: '#ffffff',
    hairTint: '#ffffff',
    eyeTint: '#ffffff',
    layers: [
      {
        slot: 'back',
        src: 'sprites/overlays/back/back_cloak.png',
        spriteConfig: 'sprites/overlays/back/back_cloak.json',
        tint: '#ffffff',
        visible: true,
      },
      {
        slot: 'eyes',
        src: 'sprites/overlays/eyes/eyes_amber.png',
        spriteConfig: 'sprites/overlays/eyes/eyes_amber.json',
        tint: '#ffffff',
        visible: true,
      },
      {
        slot: 'outfit',
        src: 'sprites/overlays/outfit/outfit_keeper.png',
        spriteConfig: 'sprites/overlays/outfit/outfit_keeper.json',
        tint: '#ffffff',
        visible: true,
      },
      {
        slot: 'hair',
        src: 'sprites/overlays/hair/hair_crest.png',
        spriteConfig: 'sprites/overlays/hair/hair_crest.json',
        tint: '#ffffff',
        visible: true,
      },
      {
        slot: 'hat',
        src: 'sprites/overlays/hat/hat_circlet.png',
        spriteConfig: 'sprites/overlays/hat/hat_circlet.json',
        tint: '#ffffff',
        visible: true,
      },
      {
        slot: 'weapon',
        src: 'sprites/overlays/weapon/weapon_lantern.png',
        spriteConfig: 'sprites/overlays/weapon/weapon_lantern.json',
        tint: '#ffffff',
        visible: true,
      },
    ],
  },
  stats: { hp: 120, aether: 80, atk: 26, def: 15, spd: 16 },
  equipment: {
    weapon: 'brass_hearth_lantern',
    back: 'ember_cloak',
    head: 'sun_circlet',
  },
  inventory: [{ id: 'aether_shard', quantity: 1 }],
  statuses: [],
  skills: ['lantern_flare', 'spire_resonance'],
  tags: ['protagonist', 'byoc-ready'],
});

putJson('characters/orin.json', {
  id: 'orin',
  name: 'Master Orin',
  title: 'Clockwork Artificer',
  classId: 'artificer',
  level: 8,
  exp: 0,
  sprite: 'sprites/hero_base.json',
  portraitSrc: 'textures/portraits/orin.png',
  appearance: {
    bodyType: 'default',
    skinTint: '#ffffff',
    layers: [
      {
        slot: 'outfit',
        src: 'sprites/overlays/outfit/outfit_scholar.png',
        spriteConfig: 'sprites/overlays/outfit/outfit_scholar.json',
        tint: '#ffffff',
        visible: true,
      },
      {
        slot: 'hat',
        src: 'sprites/overlays/hat/hat_hood.png',
        spriteConfig: 'sprites/overlays/hat/hat_hood.json',
        tint: '#ffffff',
        visible: true,
      },
    ],
  },
  stats: { hp: 90, aether: 110, atk: 14, def: 18, spd: 10 },
  equipment: {},
  inventory: [],
  statuses: [],
  skills: ['lantern_flare'],
  tags: ['mentor', 'npc'],
});

putJson('characters/vespera.json', {
  id: 'vespera',
  name: 'Warden Vespera',
  title: 'Spire Automaton',
  classId: 'warden',
  level: 10,
  exp: 0,
  sprite: 'sprites/hero_base.json',
  portraitSrc: 'textures/portraits/vespera.png',
  appearance: {
    bodyType: 'default',
    skinTint: '#ffffff',
    layers: [
      {
        slot: 'back',
        src: 'sprites/overlays/back/back_wings.png',
        spriteConfig: 'sprites/overlays/back/back_wings.json',
        tint: '#ffffff',
        visible: true,
      },
      {
        slot: 'outfit',
        src: 'sprites/overlays/outfit/outfit_paladin.png',
        spriteConfig: 'sprites/overlays/outfit/outfit_paladin.json',
        tint: '#ffffff',
        visible: true,
      },
      {
        slot: 'weapon',
        src: 'sprites/overlays/weapon/weapon_blade.png',
        spriteConfig: 'sprites/overlays/weapon/weapon_blade.json',
        tint: '#ffffff',
        visible: true,
      },
      {
        slot: 'aura',
        src: 'sprites/overlays/aura/aura_ember.png',
        spriteConfig: 'sprites/overlays/aura/aura_ember.json',
        tint: '#38bdf8',
        visible: true,
      },
    ],
  },
  stats: { hp: 160, aether: 140, atk: 30, def: 22, spd: 13 },
  equipment: { weapon: 'sunforge_blade', body: 'spire_plate' },
  inventory: [],
  statuses: [],
  skills: ['spire_resonance'],
  tags: ['boss', 'warden'],
});

putJson('data/characters.json', {
  soraia: {
    id: 'soraia',
    name: 'Soraia',
    title: 'Lantern Keeper',
    stats: { hp: 120, aether: 80, atk: 26, def: 15, spd: 16 },
    equipment: {
      lantern: {
        id: 'brass_hearth_lantern',
        name: 'Brass Hearth Lantern',
        modifiers: { atk: 6, aether: 20 },
      },
    },
  },
  orin: {
    id: 'orin',
    name: 'Master Orin',
    title: 'Clockwork Artificer',
    stats: { hp: 90, aether: 110, atk: 14, def: 18, spd: 10 },
  },
  vespera: {
    id: 'vespera',
    name: 'Warden Vespera',
    title: 'Spire Automaton',
    stats: { hp: 160, aether: 140, atk: 30, def: 22, spd: 13 },
  },
});

putJson('locales/en.json', {
  'zone.lantern_square': 'Emberfall Haven — Lantern Square',
  'zone.clockwork_bridge': 'Skyward Viaduct — Clockwork Span',
  'zone.obsidian_sanctum': 'The Lantern Spire — Obsidian Sanctum',
  'quest.title': 'Rekindle the Spire',
  'quest.step1': 'Speak with Master Orin by the fountain',
  'quest.step2': 'Cross the Clockwork Viaduct & gather Aether Shards',
  'quest.step3': 'Calm Warden Vespera inside the Obsidian Sanctum',
  'hud.controls':
    'WASD Move | Shift Sprint | Space Jump | J Attack | E Interact | Tab Radial Wheel',
  'toast.shard': 'Aether Shard resonated (+1)',
  'toast.federated': 'Federated Portal attuned to Verdant Sanctum!',
});

putJson('locales/fr.json', {
  'zone.lantern_square': 'Havre-Braise — Place des Lanternes',
  'zone.clockwork_bridge': 'Viaduc Céleste — Arche Mécanique',
  'zone.obsidian_sanctum': 'Flèche des Lanternes — Sanctuaire d’Obsidienne',
  'quest.title': 'Raviver la Flèche',
  'quest.step1': 'Parlez à Maître Orin près de la fontaine',
  'quest.step2': 'Traversez le Viaduc et récoltez les Éclats d’Éther',
  'quest.step3': 'Apaisez la Gardienne Vespera dans le Sanctuaire',
  'hud.controls':
    'WASD Bouger | Shift Courir | Espace Sauter | J Attaquer | E Interagir | Tab Roue',
  'toast.shard': 'Éclat d’Éther récolté (+1)',
  'toast.federated': 'Portail fédéré synchronisé avec Verdant Sanctum !',
});

putJson('universe.json', {
  universeId: 'pixospritz-festival',
  name: 'PixoSpritz Federated Realms',
  version: '1.0.0',
  worldId: 'emberfall-haven',
  saveNamespace: 'universe:pixospritz-festival/world:emberfall-haven',
  portals: {
    allowOutbound: true,
    allowInbound: true,
    transferableKeys: ['aether_shards', 'spire_rekindled', 'lantern_charm'],
  },
  linkedWorlds: [
    {
      worldId: 'verdant-sanctum',
      uri: 'pxz://pixospritz-festival/verdant-sanctum#sunlit_terrace',
      packageUrl: '../demos/verdant-sanctum/verdant-sanctum.pxz',
      label: 'Verdant Sanctum — Sunlit Terrace',
    },
  ],
});

// ---------------------------------------------------------------------------
// 6. Three Multi-Elevation 3D Zones (Fantasy Town + Castle Viaduct + Sanctum)
// ---------------------------------------------------------------------------
/**
 * Builds lantern square.
 */
function buildLanternSquare() {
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
      let tile = (x + y) % 4 === 0 ? 'WILDFLOWER' : 'GRASS';
      let z = 0;
      let attr = { walkable: true };

      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
        tile = 'CASTLE_WALL';
        z = 2;
        attr = { walkable: false };
      } else if (x >= 5 && x <= 14 && y >= 6 && y <= 12) {
        tile = 'COBBLESTONE';
        z = 0;
      } else if (x >= 7 && x <= 12 && y >= 2 && y <= 5) {
        tile = 'MARBLE_PLAZA';
        z = 1;
      } else if (x >= 14 && x <= 18 && y >= 2 && y <= 5) {
        tile = 'MARBLE_PLAZA';
        z = 2;
      }

      // Scenic water canal along the west side with a wooden bridge
      if ((x === 3 || x === 4) && y >= 4 && y <= 13) {
        tile = 'WATER';
        z = 0;
        attr = { walkable: false };
      }
      if ((x === 3 || x === 4) && (y === 8 || y === 9)) {
        tile = 'WOOD_BRIDGE';
        z = 0;
        attr = { walkable: true };
      }

      // Stairs climbing from square -> north terrace -> viaduct gate
      if ((x === 9 || x === 10) && y === 6) {
        tile = 'STAIR_N';
        z = 0;
      }
      if (x === 13 && (y === 3 || y === 4)) {
        tile = 'STAIR_E';
        z = 1;
      }

      // Glowing lantern tiles around the plaza
      if ((x === 6 && y === 7) || (x === 13 && y === 7) || (x === 15 && y === 3)) {
        tile = 'LANTERN_TILE';
      }
      if (x === 17 && y === 3) {
        tile = 'RUNE_PAD';
        z = 2;
      }

      cr.push(tile);
      hr.push(z);
      ar.push(attr);
    }
    cells.push(cr);
    heights.push(hr);
    attrs.push(ar);
  }

  putJson('maps/lantern_square/cells.json', cells);
  putJson('maps/lantern_square/heights.json', heights);
  putJson('maps/lantern_square/attributes.json', attrs);
  putJson('maps/lantern_square/map.json', {
    name: 'Emberfall Haven — Lantern Square',
    mode: 'adventure',
    tileset: 'emberfall',
    bounds: [0, 0, W, H],
    skyboxShader: 'sunset',
    audioSrc: 'audio/music/haven_base.ogg',
    atmosphere: {
      sunDirection: [0.52, -0.45, 0.72],
      sunColor: [1.0, 0.88, 0.7],
      sunIntensity: 1.3,
      skyAmbient: [0.46, 0.56, 0.78],
      groundAmbient: [0.28, 0.24, 0.2],
      fogColor: [0.84, 0.74, 0.66],
      fogDensity: 0.14,
      fogHeightFalloff: 0.3,
    },
    objects: [
      { id: 'haven_windmill', type: 'windmill', pos: [2, 3, 0], useScale: [1.15, 1.15, 1.15] },
      { id: 'haven_watermill', type: 'watermill', pos: [2, 12, 0], useScale: [1.0, 1.0, 1.0] },
      {
        id: 'plaza_fountain',
        type: 'fountain-round-detail',
        pos: [9.5, 9.5, 0],
        useScale: [1.0, 1.0, 1.0],
      },
      { id: 'stall_amber', type: 'stall-red', pos: [6, 11, 0], useScale: [0.95, 0.95, 0.95] },
      { id: 'stall_herbs', type: 'stall-green', pos: [13, 11, 0], useScale: [0.95, 0.95, 0.95] },
      { id: 'merchant_cart', type: 'cart', pos: [15, 12, 0], useScale: [0.9, 0.9, 0.9] },
      { id: 'lantern_west', type: 'lantern', pos: [6, 7, 0], useScale: [0.9, 0.9, 0.9] },
      { id: 'lantern_east', type: 'lantern', pos: [13, 7, 0], useScale: [0.9, 0.9, 0.9] },
      { id: 'banner_gate_l', type: 'banner-red', pos: [15, 2, 2], useScale: [0.9, 0.9, 0.9] },
      { id: 'banner_gate_r', type: 'banner-green', pos: [15, 5, 2], useScale: [0.9, 0.9, 0.9] },
      { id: 'tree_ne', type: 'tree-high', pos: [17, 13, 0], useScale: [1.0, 1.0, 1.0] },
      { id: 'tree_sw', type: 'tree-crooked', pos: [2, 6, 0], useScale: [0.95, 0.95, 0.95] },
      {
        id: 'arch_north',
        type: 'wall-arch-top-detail',
        pos: [9.5, 2, 1],
        useScale: [1.0, 1.0, 1.0],
      },
      { id: 'shard_square', type: 'dungeon-coin', pos: [8, 3, 1.25], useScale: [0.75, 0.75, 0.75] },
    ],
    portals: [
      {
        id: 'to_viaduct',
        pos: [17, 3, 2],
        targetMap: 'clockwork_bridge',
        targetPortal: 'from_haven',
        transition: 'fade',
      },
    ],
    sprites: [
      { id: 'avatar', type: 'soraia', pos: [9, 12, 0], facing: 'N' },
      {
        id: 'master_orin',
        type: 'orin',
        pos: [11, 9, 0],
        facing: 'W',
        scripts: { onInteract: 'sprite/orin_talk' },
      },
      {
        id: 'village_scout',
        type: 'scout',
        pos: [6, 9, 0],
        facing: 'E',
        scripts: { onInteract: 'sprite/scout_talk' },
      },
      {
        id: 'haven_chest',
        type: 'chest',
        pos: [2, 8, 0],
        facing: 'E',
        scripts: { onInteract: 'sprite/haven_chest' },
      },
      {
        id: 'viaduct_portal',
        type: 'portal_arch',
        pos: [17, 3, 2],
        facing: 'W',
        zones: ['clockwork_bridge'],
        scripts: { onInteract: 'sprite/viaduct_portal' },
      },
    ],
    scripts: [{ id: 'haven_init', trigger: 'zone/lantern_square_load' }],
  });
}

/**
 * Builds clockwork bridge.
 */
function buildClockworkBridge() {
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
      let tile = 'WATER';
      let z = 0;
      let attr = { walkable: false };

      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
        tile = 'CASTLE_WALL';
        z = 3;
        attr = { walkable: false };
      } else if (x >= 1 && x <= 5 && y >= 4 && y <= 7) {
        tile = 'MARBLE_PLAZA';
        z = 1;
        attr = { walkable: true };
      } else if (x >= 6 && x <= 13 && y >= 5 && y <= 6) {
        // Grand Skyward Viaduct Bridge
        tile = 'WOOD_BRIDGE';
        z = 1;
        attr = { walkable: true };
      } else if (x >= 8 && x <= 11 && y >= 3 && y <= 4) {
        // Elevated one-way jump ledge for Aether Shard
        tile = 'MARBLE_PLAZA';
        z = 2;
        attr = { walkable: true };
      } else if (x >= 14 && x <= 18 && y >= 3 && y <= 8) {
        tile = 'MARBLE_PLAZA';
        z = 2;
        attr = { walkable: true };
      }

      if (x === 13 && (y === 5 || y === 6)) {
        tile = 'STAIR_E';
        z = 1;
        attr = { walkable: true };
      }
      if (x === 2 && y === 5) {
        tile = 'RUNE_PAD';
        z = 1;
      }
      if (x === 17 && y === 5) {
        tile = 'RUNE_PAD';
        z = 2;
      }
      if ((x === 5 && y === 4) || (x === 14 && y === 4) || (x === 14 && y === 7)) {
        tile = 'LANTERN_TILE';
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

  putJson('maps/clockwork_bridge/cells.json', cells);
  putJson('maps/clockwork_bridge/heights.json', heights);
  putJson('maps/clockwork_bridge/attributes.json', attrs);
  putJson('maps/clockwork_bridge/map.json', {
    name: 'Skyward Viaduct — Clockwork Span',
    mode: 'adventure',
    tileset: 'emberfall',
    bounds: [0, 0, W, H],
    skyboxShader: 'sunset',
    audioSrc: 'audio/music/haven_base.ogg',
    objects: [
      {
        id: 'bridge_arch_1',
        type: 'castle-bridge-straight',
        pos: [7, 5.5, 0.8],
        useScale: [1.1, 1.1, 1.1],
      },
      {
        id: 'bridge_arch_2',
        type: 'castle-bridge-straight',
        pos: [11, 5.5, 0.8],
        useScale: [1.1, 1.1, 1.1],
      },
      {
        id: 'spire_tower_n',
        type: 'castle-tower-hexagon-roof',
        pos: [16, 2, 2],
        useScale: [1.1, 1.1, 1.1],
      },
      { id: 'spire_gate', type: 'castle-gate', pos: [17, 5.5, 2], useScale: [1.0, 1.0, 1.0] },
      {
        id: 'banner_v1',
        type: 'castle-flag-banner-long',
        pos: [5, 7, 1],
        useScale: [1.0, 1.0, 1.0],
      },
      {
        id: 'banner_v2',
        type: 'castle-flag-banner-long',
        pos: [15, 8, 2],
        useScale: [1.0, 1.0, 1.0],
      },
      {
        id: 'shard_viaduct',
        type: 'dungeon-coin',
        pos: [10, 3.5, 2.25],
        useScale: [0.8, 0.8, 0.8],
      },
    ],
    portals: [
      {
        id: 'from_haven',
        pos: [2, 5, 1],
        targetMap: 'lantern_square',
        targetPortal: 'to_viaduct',
        transition: 'fade',
      },
      {
        id: 'to_sanctum',
        pos: [17, 5, 2],
        targetMap: 'obsidian_sanctum',
        targetPortal: 'from_viaduct',
        transition: 'cross',
      },
    ],
    sprites: [
      { id: 'avatar', type: 'soraia', pos: [3, 5, 1], facing: 'E' },
      {
        id: 'return_haven_portal',
        type: 'portal_arch',
        pos: [2, 5, 1],
        facing: 'E',
        zones: ['lantern_square'],
        scripts: { onInteract: 'sprite/haven_return' },
      },
      {
        id: 'sanctum_portal',
        type: 'portal_arch',
        pos: [17, 5, 2],
        facing: 'W',
        zones: ['obsidian_sanctum'],
        scripts: { onInteract: 'sprite/sanctum_portal' },
      },
    ],
    scripts: [{ id: 'viaduct_init', trigger: 'zone/clockwork_bridge_load' }],
  });
}

/**
 * Builds obsidian sanctum.
 */
function buildObsidianSanctum() {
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
      let tile = 'SANCTUM_FLOOR';
      let z = 0;
      let attr = { walkable: true };

      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
        tile = 'CASTLE_WALL';
        z = 2;
        attr = { walkable: false };
      } else if (x >= 5 && x <= 10 && y >= 3 && y <= 6) {
        tile = 'MARBLE_PLAZA';
        z = 1;
      }

      if ((x === 7 || x === 8) && y === 7) {
        tile = 'STAIR_N';
        z = 0;
      }
      if (
        (x === 4 && y === 4) ||
        (x === 11 && y === 4) ||
        (x === 4 && y === 10) ||
        (x === 11 && y === 10)
      ) {
        tile = 'LANTERN_TILE';
      }
      if (x === 8 && y === 4) {
        tile = 'RUNE_PAD';
        z = 1;
      }
      if (x === 13 && y === 3) {
        tile = 'RUNE_PAD';
        z = 0;
      }

      cr.push(tile);
      hr.push(z);
      ar.push(attr);
    }
    cells.push(cr);
    heights.push(hr);
    attrs.push(ar);
  }

  putJson('maps/obsidian_sanctum/cells.json', cells);
  putJson('maps/obsidian_sanctum/heights.json', heights);
  putJson('maps/obsidian_sanctum/attributes.json', attrs);
  putJson('maps/obsidian_sanctum/map.json', {
    name: 'The Lantern Spire — Obsidian Sanctum',
    mode: 'adventure',
    tileset: 'emberfall',
    bounds: [0, 0, W, H],
    skyboxShader: 'night',
    audioSrc: 'audio/music/sanctum_boss.ogg',
    atmosphere: {
      sunDirection: [0.2, -0.3, 0.93],
      sunColor: [0.68, 0.62, 0.96],
      sunIntensity: 0.85,
      skyAmbient: [0.24, 0.22, 0.42],
      groundAmbient: [0.12, 0.1, 0.18],
      fogColor: [0.12, 0.1, 0.22],
      fogDensity: 0.22,
      fogHeightFalloff: 0.35,
    },
    objects: [
      { id: 'col_nw', type: 'dungeon-column', pos: [4, 3, 0], useScale: [1.1, 1.1, 1.1] },
      { id: 'col_ne', type: 'dungeon-column', pos: [11, 3, 0], useScale: [1.1, 1.1, 1.1] },
      { id: 'col_sw', type: 'dungeon-column', pos: [4, 9, 0], useScale: [1.1, 1.1, 1.1] },
      { id: 'col_se', type: 'dungeon-column', pos: [11, 9, 0], useScale: [1.1, 1.1, 1.1] },
      {
        id: 'sanctum_chest_3d',
        type: 'dungeon-chest',
        pos: [2, 3, 0],
        useScale: [0.95, 0.95, 0.95],
      },
      { id: 'sanctum_barrel', type: 'dungeon-barrel', pos: [2, 10, 0], useScale: [0.9, 0.9, 0.9] },
      {
        id: 'shard_sanctum',
        type: 'dungeon-coin',
        pos: [8, 4, 1.35],
        useScale: [0.85, 0.85, 0.85],
      },
    ],
    portals: [
      {
        id: 'from_viaduct',
        pos: [7, 12, 0],
        targetMap: 'clockwork_bridge',
        targetPortal: 'to_sanctum',
        transition: 'cross',
      },
      {
        id: 'federated_verdant_sanctum',
        pos: [13, 3, 0],
        targetUri: 'pxz://pixospritz-festival/verdant-sanctum#sunlit_terrace',
        transition: 'swirl',
      },
    ],
    sprites: [
      { id: 'avatar', type: 'soraia', pos: [7, 11, 0], facing: 'N' },
      {
        id: 'warden_vespera',
        type: 'vespera',
        pos: [8, 5, 1],
        facing: 'S',
        faction: 'enemy',
        scripts: { onInteract: 'sprite/vespera_duel' },
      },
      {
        id: 'viaduct_return',
        type: 'portal_arch',
        pos: [7, 12, 0],
        facing: 'N',
        zones: ['clockwork_bridge'],
        scripts: { onInteract: 'sprite/viaduct_return' },
      },
      {
        id: 'federated_gate',
        type: 'portal_arch',
        pos: [13, 3, 0],
        facing: 'W',
        scripts: { onInteract: 'sprite/federated_portal' },
      },
    ],
    scripts: [{ id: 'sanctum_init', trigger: 'zone/obsidian_sanctum_load' }],
  });
}

buildLanternSquare();
buildClockworkBridge();
buildObsidianSanctum();

// ---------------------------------------------------------------------------
// 7. Adventure Mode (Fixed-Timestep Physics, Declarative pixos.ui HUD & Radial Wheel)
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
  `-- Emberfall Haven Adventure Mode Setup (Milestone 1 & 2 Showcase)
Haven = Haven or {
  walkSpeed = 0.088,
  runSpeed = 0.148,
  z = 0,
  vz = 0,
  gravity = 0.018,
  jumpForce = 0.27,
  grounded = true,
  hp = 120,
  maxHp = 120,
  aether = 80,
  maxAether = 80,
  shards = 0,
  attackTimer = 0,
  interactCool = 0,
  radialCool = 0,
  anim = 'idle',
  lastPrompt = nil,
  shrinePickups = {
    lantern_square = { { id = 'shard_square', x = 8, y = 3, taken = false } },
    clockwork_bridge = { { id = 'shard_viaduct', x = 10, y = 3.5, taken = false } },
    obsidian_sanctum = { { id = 'shard_sanctum', x = 8, y = 4, taken = false } },
  }
}

function haven_set_anim(name)
  if Haven.anim ~= name then
    Haven.anim = name
    pixos.play_sprite_anim('avatar', name)
  end
end

function haven_refresh_hud()
  pixos.ui.meter('hp', { label = 'Vitality', value = Haven.hp, max = Haven.maxHp, color = '#22c55e' })
  pixos.ui.meter('aether', { label = 'Lantern Aether', value = Haven.aether, max = Haven.maxAether, color = '#f59e0b' })
  pixos.ui.counter('shards', { label = 'Aether Shards', value = Haven.shards, icon = '✦' })
  local step = pixos.get_flag('spire_rekindled')
    and 'Spire Rekindled! Step through the Federated Portal'
    or (pixos.get_flag('met_orin') and 'Cross the Skyward Viaduct to the Obsidian Sanctum' or 'Speak with Master Orin by the fountain')
  pixos.ui.panel('quest', {
    title = pixos.t('quest.title'),
    lines = { step }
  })
end

pixos.register_mode('adventure', {
  picker = true,
  setup = function(params)
    local savedShards = pixos.get_flag('aether_shards')
    if savedShards then Haven.shards = savedShards end
    pixos.camera_hd2d_preset()
    pixos.bind_camera('avatar')
    haven_refresh_hud()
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
  `-- Emberfall Haven Adventure Update Loop
return function(time, params)
  local world = pixos.get_world()
  if world and pixos.from(world, 'isPaused') then return end

  if Haven.attackTimer > 0 then Haven.attackTimer = math.max(0, Haven.attackTimer - 16.67) end
  if Haven.interactCool > 0 then Haven.interactCool = math.max(0, Haven.interactCool - 16.67) end
  if Haven.radialCool > 0 then Haven.radialCool = math.max(0, Haven.radialCool - 16.67) end

  -- Consume async selection from Declarative Radial Lantern Menu
  local radialChoice = pixos.ui.consume_menu('lantern_wheel')
  if radialChoice then
    if radialChoice == 'Hearth Pulse (Heal)' then
      Haven.hp = Haven.maxHp
      Haven.aether = math.max(0, Haven.aether - 15)
      pixos.play_sfx('audio/sfx/chime.ogg')
      pixos.play_pixel_vfx('heal_aura', { targetId = 'avatar' })
      pixos.ui.toast('Hearth Pulse restored Vitality!', { kind = 'success', durationMs = 2000 })
      haven_refresh_hud()
    elseif radialChoice == 'Toggle Language (EN/FR)' then
      local cur = pixos.get_locale()
      local nextLang = (cur == 'en') and 'fr' or 'en'
      pixos.set_locale(nextLang)
      pixos.ui.toast('Locale: ' .. string.upper(nextLang), { kind = 'info', durationMs = 1800 })
      haven_refresh_hud()
    elseif radialChoice == 'Quick Save' then
      pixos.quick_save()
      pixos.play_sfx('audio/sfx/chime.ogg')
      pixos.ui.toast('Progress saved to slot 1', { kind = 'success', durationMs = 1800 })
    end
  end

  -- Lock gameplay & camera inputs while dialogue, choice, cutscene, or modal menu is active
  if pixos.is_input_locked() or (world and (pixos.from(world, '_pendingMessage') or pixos.from(world, '_pendingChoice'))) then
    return
  end

  if pixos.is_action_pressed('cam_left') then pixos.camera_snap_yaw(-90) end
  if pixos.is_action_pressed('cam_right') then pixos.camera_snap_yaw(90) end
  if pixos.is_action_pressed('cam_pitch') then pixos.camera_cycle_pitch() end

  local pos = pixos.get_sprite_pos('avatar')
  if not pos then return end
  local px, py = pos[1], pos[2]
  local zone = (world and pixos.from(world, 'currentZoneId')) or 'lantern_square'

  -- Open Radial Lantern Menu (Declarative pixos.ui.menu)
  if Haven.radialCool <= 0 and not pixos.ui.has_open_menu() and pixos.is_action_pressed('radial') then
    Haven.radialCool = 450
    pixos.play_sfx('audio/sfx/select.ogg')
    pixos.ui.menu('lantern_wheel', {
      layout = 'radial',
      title = 'Lantern Wheel',
      items = { 'Hearth Pulse (Heal)', 'Toggle Language (EN/FR)', 'Quick Save', 'Close' }
    })
    return
  end

  -- Locomotion (Walk + Sprint + 2.5D Jump)
  local dx, dy = 0, 0
  if pixos.is_action_held('move_up') then dy = -1
  elseif pixos.is_action_held('move_down') then dy = 1 end
  if pixos.is_action_held('move_left') then dx = -1
  elseif pixos.is_action_held('move_right') then dx = 1 end

  local sprinting = pixos.is_action_held('sprint')
  local speed = sprinting and Haven.runSpeed or Haven.walkSpeed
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
      local nextFloor = pixos.get_cell_height(math.floor(nx), math.floor(ny)) or 0
      if pixos.can_walk(nx, ny, 'avatar') or (not Haven.grounded and Haven.z >= nextFloor - 0.15) then
        if Haven.grounded then
          pixos.move_sprite('avatar', sx, sy)
        else
          if math.abs(sx) >= math.abs(sy) then
            pixos.set_sprite_facing('avatar', sx > 0 and 'E' or 'W')
          else
            pixos.set_sprite_facing('avatar', sy > 0 and 'S' or 'N')
          end
        end
        px, py = nx, ny
      end
    end
  end

  local floorZ = pixos.get_cell_height(math.floor(px), math.floor(py)) or 0
  if Haven.grounded and pixos.is_action_pressed('jump') then
    Haven.vz = Haven.jumpForce
    Haven.grounded = false
    pixos.play_sfx('audio/sfx/jump.ogg')
    haven_set_anim('jump')
  end

  if not Haven.grounded or Haven.z > floorZ then
    Haven.z = Haven.z + Haven.vz
    Haven.vz = Haven.vz - Haven.gravity
    if Haven.z <= floorZ then
      Haven.z = floorZ
      Haven.vz = 0
      Haven.grounded = true
      pixos.play_sfx('audio/sfx/footstep.ogg')
    end
    pixos.set_sprite_pos('avatar', px, py, Haven.z)
  else
    Haven.z = floorZ
  end

  -- Lantern Strike (J / F)
  if Haven.attackTimer <= 0 and pixos.is_action_pressed('attack') then
    Haven.attackTimer = 280
    haven_set_anim('attack')
    pixos.play_sfx('audio/sfx/slash.ogg')
    pixos.play_pixel_vfx('slash', { targetId = 'avatar' })
    pixos.emit_particles({ px, py, Haven.z + 0.8 }, {
      count = 18, life = 380, speed = 0.09, size = 0.13, color = { 1.0, 0.78, 0.32 }
    })
  end

  -- Shard Pickups & Proximity Interactions
  local nearPrompt = nil
  local nearAction = nil

  local zonePickups = Haven.shrinePickups[zone] or {}
  for _, item in ipairs(zonePickups) do
    if not item.taken and not pixos.get_flag('picked_' .. item.id) then
      if math.sqrt((px - item.x) ^ 2 + (py - item.y) ^ 2) < 1.65 then
        nearPrompt = '[E] Attune Aether Shard'
        nearAction = function()
          item.taken = true
          pixos.set_flag('picked_' .. item.id, true)
          Haven.shards = Haven.shards + 1
          pixos.set_flag('aether_shards', Haven.shards)
          haven_set_anim('pickup')
          pixos.play_sfx('audio/sfx/pickup.ogg')
          pixos.ui.toast(pixos.t('toast.shard'), { kind = 'success', durationMs = 2000 })
          haven_refresh_hud()
        end
        break
      end
    end
  end

  if not nearAction then
    local targets = {}
    if zone == 'lantern_square' then
      targets = {
        { x = 11, y = 9, prompt = '[E] Speak with Master Orin', trigger = 'sprite/orin_talk' },
        { x = 6, y = 9, prompt = '[E] Talk to Village Scout', trigger = 'sprite/scout_talk' },
        { x = 2, y = 8, prompt = '[E] Open Lantern Chest', trigger = 'sprite/haven_chest' },
        { x = 17, y = 3, prompt = '[E] Cross to Skyward Viaduct', trigger = 'sprite/viaduct_portal' },
      }
    elseif zone == 'clockwork_bridge' then
      targets = {
        { x = 2, y = 5, prompt = '[E] Return to Lantern Square', trigger = 'sprite/haven_return' },
        { x = 17, y = 5, prompt = '[E] Enter Obsidian Sanctum', trigger = 'sprite/sanctum_portal' },
      }
    elseif zone == 'obsidian_sanctum' then
      targets = {
        { x = 8, y = 5, prompt = '[E] Confront Warden Vespera', trigger = 'sprite/vespera_duel' },
        { x = 7, y = 12, prompt = '[E] Return to Skyward Viaduct', trigger = 'sprite/viaduct_return' },
        { x = 13, y = 3, prompt = '[E] Step into Federated Portal (Verdant Sanctum)', trigger = 'sprite/federated_portal' },
      }
    end
    for _, t in ipairs(targets) do
      if math.sqrt((px - t.x) ^ 2 + (py - t.y) ^ 2) < 1.95 then
        nearPrompt = t.prompt
        nearAction = function()
          haven_set_anim('interact')
          pixos.run_trigger(t.trigger)
        end
        break
      end
    end
  end

  if nearPrompt then
    if Haven.lastPrompt ~= nearPrompt then
      pixos.show_interaction_prompt(nearPrompt)
      Haven.lastPrompt = nearPrompt
    end
    if Haven.interactCool <= 0 and pixos.is_action_pressed('interact') then
      Haven.interactCool = 320
      nearAction()
    end
  elseif Haven.lastPrompt then
    pixos.show_interaction_prompt(pixos.t('hud.controls'))
    Haven.lastPrompt = nil
  end

  if Haven.attackTimer <= 0 then
    if not Haven.grounded then
      haven_set_anim('jump')
    elseif moving then
      haven_set_anim(sprinting and 'run' or 'walk')
    else
      haven_set_anim('idle')
    end
  end
end
`
);

putFile('modes/adventure/teardown.pxs', `pixos.hide_interaction_prompt()\n`);

// ---------------------------------------------------------------------------
// 8. Linear Async Lua Triggers & SpritzCut 2.0 @mode live Cutscenes
// ---------------------------------------------------------------------------
/**
 * Handles put trigger.
 * @param {string} rel - Rel.
 * @param {*} body - Body.
 */
function putTrigger(rel, body) {
  putFile(`triggers/${rel}.pxs`, body);
  putFile(`scripts/${rel}.pxs`, body);
}

putTrigger(
  'zone/lantern_square_load',
  `-- Layered Audio Stems + Linear Async Intro Cutscene
pixos.play_stems('haven_bgm', {
  base = 'audio/music/haven_base.ogg',
  tension = 'audio/music/haven_tension.ogg'
}, { loop = true, weights = { base = 1.0, tension = 0.0 } })

pixos.ui.toast(pixos.t('zone.lantern_square'), { kind = 'info', durationMs = 2400 })

if not pixos.get_flag('haven_intro_seen') then
  pixos.set_flag('haven_intro_seen', true)
  pixos.wait(250)
  pixos.play_pxc_cutscene('cutscenes/haven_opening.pxc')
end
`
);

putTrigger(
  'zone/clockwork_bridge_load',
  `-- Fade in tension stem + register 2.5D Trigger Volume along the Viaduct
pixos.set_stem_weight('haven_bgm', 'tension', 0.65, 1.2)
pixos.ui.toast(pixos.t('zone.clockwork_bridge'), { kind = 'info', durationMs = 2400 })
pixos.add_trigger_volume({
  id = 'viaduct_overlook',
  min = { 8, 4, 0 },
  max = { 12, 7, 3 },
  onEnter = function()
    pixos.play_sfx('audio/sfx/bell.ogg')
    pixos.ui.toast('The Lantern Spire hums ahead — leap to the upper ledge for an Aether Shard!', { kind = 'info', durationMs = 2600 })
  end
})
`
);

putTrigger(
  'zone/obsidian_sanctum_load',
  `pixos.stop_stems('haven_bgm', 0.8)
pixos.play_music('audio/music/sanctum_boss.ogg', { fadeIn = 0.8, loop = true })
pixos.ui.toast(pixos.t('zone.obsidian_sanctum'), { kind = 'warning', durationMs = 2600 })
if not pixos.get_flag('vespera_intro_seen') then
  pixos.set_flag('vespera_intro_seen', true)
  pixos.play_pxc_cutscene('cutscenes/vespera_awakening.pxc')
end
`
);

putTrigger(
  'sprite/orin_talk',
  `pixos.set_flag('met_orin', true)
pixos.play_sfx('audio/sfx/chime.ogg')
local choice = pixos.show_choice(
  'Master Orin: The Lantern Spire flickered at dawn, Soraia. Ready to cross the Skyward Viaduct?',
  { 'Tell me about the Spire', 'Give me a Lantern Charm', 'On my way!' }
)
if choice == 0 then
  pixos.show_message(
    'Warden Vespera guards the Spire Core. Gather Aether Shards along the upper terraces and calm her resonance!',
    { speaker = 'Master Orin', portrait = 'textures/portraits/orin.png' }
  )
elseif choice == 1 then
  pixos.set_flag('lantern_charm', true)
  pixos.play_sfx('audio/sfx/pickup.ogg')
  pixos.ui.toast('Received Brass Lantern Charm!', { kind = 'success', durationMs = 2000 })
else
  pixos.show_message(
    'May the hearth-flame steady your stride, Soraia.',
    { speaker = 'Master Orin', portrait = 'textures/portraits/orin.png' }
  )
end
`
);

putTrigger(
  'sprite/scout_talk',
  `pixos.show_message(
  'Tip: Press [Tab] or [M] anytime to open your declarative Radial Lantern Wheel, or [Space] to leap onto elevated viaduct ledges!',
  { speaker = 'Village Scout', portrait = 'textures/portraits/scout.png' }
)
`
);

putTrigger(
  'sprite/haven_chest',
  `if pixos.get_flag('haven_chest_opened') then
  pixos.show_message('The Lantern Chest is empty.', { speaker = 'Soraia', portrait = 'textures/portraits/soraia.png' })
  return
end
pixos.set_flag('haven_chest_opened', true)
pixos.play_sprite_anim('haven_chest', 'opened')
pixos.play_sfx('audio/sfx/door.ogg')
pixos.set_flag('aether_shards', (pixos.get_flag('aether_shards') or 0) + 1)
pixos.ui.toast('Found a Hearthstone Aether Shard inside the chest!', { kind = 'success', durationMs = 2200 })
`
);

putTrigger(
  'sprite/viaduct_portal',
  `pixos.play_sfx('audio/sfx/door.ogg')
pixos.transition_zone('clockwork_bridge', 'fade', 420)
`
);

putTrigger(
  'sprite/haven_return',
  `pixos.play_sfx('audio/sfx/door.ogg')
pixos.set_stem_weight('haven_bgm', 'tension', 0.0, 0.8)
pixos.transition_zone('lantern_square', 'fade', 420)
`
);

putTrigger(
  'sprite/sanctum_portal',
  `pixos.play_sfx('audio/sfx/door.ogg')
pixos.transition_zone('obsidian_sanctum', 'cross', 480)
`
);

putTrigger(
  'sprite/viaduct_return',
  `pixos.play_sfx('audio/sfx/door.ogg')
pixos.transition_zone('clockwork_bridge', 'cross', 480)
`
);

putTrigger(
  'sprite/vespera_duel',
  `if pixos.get_flag('spire_rekindled') then
  pixos.show_message(
    'Warden Vespera: The Spire flame burns true once more. The Federated Portal to Verdant Sanctum stands open to you.',
    { speaker = 'Warden Vespera', portrait = 'textures/portraits/vespera.png' }
  )
  return
end
pixos.play_vfx('vfx/lantern_flare.vfx.json')
pixos.play_sfx('audio/sfx/impact.ogg')
pixos.screen_shake(0.25, 180)
pixos.emit_particles({ 8, 5, 1.8 }, { count = 28, life = 550, speed = 0.1, size = 0.16, color = { 0.65, 0.55, 1.0 } })
pixos.set_flag('spire_rekindled', true)
pixos.play_sfx('audio/sfx/bell.ogg')
pixos.show_banner('LANTERN SPIRE REKINDLED!', '#f5c451', 2600)
pixos.show_message(
  'Warden Vespera: Your hearth-flame resonates with the old covenant. Pass freely through the Federated Archway!',
  { speaker = 'Warden Vespera', portrait = 'textures/portraits/vespera.png' }
)
`
);

putTrigger(
  'sprite/federated_portal',
  `pixos.play_sfx('audio/sfx/chime.ogg')
local choice = pixos.show_choice(
  'Federated Archway (pxz://pixospritz-festival/verdant-sanctum#sunlit_terrace) — Cross into Verdant Sanctum?',
  { 'Cross into Verdant Sanctum', 'Stay in Emberfall Haven' }
)
if choice == 0 then
  pixos.ui.toast(pixos.t('toast.federated'), { kind = 'success', durationMs = 2400 })
  pixos.travel_portal('federated_verdant_sanctum')
end
`
);

putFile(
  'cutscenes/haven_opening.pxc',
  `@mode live
@camera target=9.5,9.5,0.5 duration=900
@bubble master_orin "Soraia! The Lantern Spire just flickered!" duration=2200
Master Orin: The clockwork beacon atop the Obsidian Sanctum has dimmed, Soraia.
Soraia: Don't worry, Master Orin—I'll cross the Skyward Viaduct and rekindle the flame!
@bubble avatar "Time to light the Spire!" duration=1800
@camera reset 320
@end
`
);

putFile(
  'cutscenes/vespera_awakening.pxc',
  `@mode live
@camera target=8,5,1.2 duration=1000
@bubble warden_vespera "Who bears ember-light into the Sanctum?" duration=2400
Warden Vespera: Only a true Lantern Keeper may attune the Spire Core.
@if flag:lantern_charm == true
Soraia: Master Orin entrusted me with the Brass Lantern Charm—let our flames harmonize!
@else
Soraia: My lantern burns bright enough to steady the Sanctum!
@endif
@camera reset 320
@end
`
);

// ---------------------------------------------------------------------------
// 9. Manifest + .pxz Archive Build
// ---------------------------------------------------------------------------
putJson('manifest.json', {
  title: 'Emberfall Haven: The Lantern Spire',
  version: '1.0.0',
  format: 'spritz',
  kind: 'game',
  formatVersion: '1.1.0',
  description:
    'Flagship PixoSpritz 2.5HD spritz built with official Kenney CC0 3D kits (Fantasy Town, Castle, Mini Dungeon, Mini Characters), studio OGG audio stems & foley, modular Character Designer overlays, universal State DB, VFX timelines, SpritzCut @mode live cutscenes, BYOC avatar support, and federated pxz:// portals.',
  author: 'PixoSpritz',
  initialZones: ['lantern_square'],
  maps: ['lantern_square', 'clockwork_bridge', 'obsidian_sanctum'],
  modes: ['adventure'],
  tilesets: ['emberfall'],
  sprites: [
    'hero_base',
    'soraia',
    'orin',
    'vespera',
    'scout',
    'chest',
    'sundial',
    'portal_arch',
    'lantern_post',
  ],
  models: importedModels,
  textures: [
    'textures/emberfall_tiles.png',
    'textures/ui/panel_border.png',
    'textures/sprites/hero_base.png',
    'textures/sprites/soraia.png',
    'textures/sprites/orin.png',
    'textures/sprites/vespera.png',
    'textures/sprites/scout.png',
    'textures/sprites/chest.png',
    'textures/sprites/sundial.png',
    'textures/sprites/portal_arch.png',
    'textures/sprites/lantern_post.png',
    'textures/portraits/soraia.png',
    'textures/portraits/orin.png',
    'textures/portraits/vespera.png',
    'textures/portraits/scout.png',
    ...overlayTexturePaths,
  ],
  audio: importedAudio,
  cutscenes: [
    'cutscenes/haven_opening.pxc',
    'cutscenes/vespera_awakening.pxc',
    'cutscenes/vfx_lantern_flare.pxc',
  ],
  byoc: {
    enabled: true,
    policy: 'universe',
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
  spriteAnimations: {
    soraia: {
      config: 'sprites/soraia.json',
      texture: 'textures/sprites/soraia.png',
      declaration: 'scripts/sprites/soraia.pxs',
      defaultAnimation: 'idle',
      actions: {
        idle: 'idle',
        walk: 'walk',
        run: 'sprint',
        jump: 'jump',
        attack: 'attack-melee-right',
        interact: 'interact',
        pickup: 'pickup',
      },
    },
  },
  theme: {
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
    panelBg: 'rgba(18, 16, 28, 0.92)',
    panelBorder: '#f59e0b',
    accentColor: '#fbbf24',
    textColor: '#fef9ef',
    mutedTextColor: '#cbbba0',
    dangerColor: '#ef4444',
    successColor: '#22c55e',
    borderRadius: 10,
    backdropBlur: 10,
  },
  settings: {
    resolution: [1280, 720],
    fullscreen: false,
    musicVolume: 0.78,
    sfxVolume: 0.9,
    language: 'en',
  },
  locales: ['en', 'fr'],
  defaultLocale: 'en',
  saveConfig: {
    slots: 3,
    autosave: true,
    autosaveInterval: 300,
    quicksave: true,
  },
});

const zip = new JSZip();
for (const rel of writtenFiles) {
  zip.file(rel, fs.readFileSync(path.join(ROOT, rel)));
}
const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
fs.writeFileSync(PXZ_OUT, bytes);
console.log(
  `Built ${PXZ_OUT} (${bytes.length} bytes, ${writtenFiles.length} entries, ${importedModels.length} 3D models, ${importedAudio.length} OGG audio tracks)`
);
