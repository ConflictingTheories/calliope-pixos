import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import {
  generateGardenTilesetAtlas,
  generateCharacterSheet,
  generatePortrait,
  generatePropSheet,
} from '../verdant-sanctum/art-renderer.mjs';
import {
  buildBakedSpriteDefinition,
  buildSpritePixoscriptDeclaration,
  selectCoreRpgClips,
} from '../../editor/src/model-preview/spriteBakerEngine.js';
import { parse3DModelAsset } from '../../editor/src/model-preview/gltfWebGLRenderer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const PXZ_OUT = path.join(ROOT, 'skyward-citadel.pxz');

const ASSETS_ROOT = '/Users/kderbyma/Documents/GameAssets';
const GAME_ASSETS_ROOT = path.join(ASSETS_ROOT, '3D assets');
const ASSETS_AUDIO = path.join(ASSETS_ROOT, 'Audio');
const ASSETS_UI = path.join(ASSETS_ROOT, 'UI assets');
const MINI_CHARS_GLB = path.join(GAME_ASSETS_ROOT, 'Mini Characters 1/Models/GLB format');
const PLATFORMER_OBJ = path.join(GAME_ASSETS_ROOT, 'Platformer Kit/Models/OBJ format');
const CASTLE_OBJ = path.join(GAME_ASSETS_ROOT, 'Castle Kit/Models/OBJ format');

// ---------------------------------------------------------------------------
// File Writers + Procedural WAV Audio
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
 * Copies if present.
 * @param {*} srcAbs - Src abs.
 * @param {*} relDest - Rel dest.
 * @param {string} [transformText] - Transform text.
 * @returns {boolean}
 */
function copyIfPresent(srcAbs, relDest, transformText = null) {
  const existing = path.join(ROOT, relDest);
  try {
    if (fs.existsSync(srcAbs)) {
      if (transformText) putFile(relDest, transformText(fs.readFileSync(srcAbs, 'utf8')));
      else putFile(relDest, fs.readFileSync(srcAbs));
      return true;
    }
  } catch {
    // Fallback to existing checked-in asset if local GameAssets folder is unavailable.
  }
  if (fs.existsSync(existing)) {
    if (!writtenFiles.includes(relDest)) writtenFiles.push(relDest);
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// 1. Import Real 3D Models (.glb, .obj, .mtl, Textures) from GameAssets
// ---------------------------------------------------------------------------
const importedModels = [];
const OBJ_PROPS = [
  'coin-gold',
  'jewel',
  'chest',
  'heart',
  'key',
  'crate',
  'flag',
  'tree',
  'sign',
  'platform-ramp',
];
for (const prop of OBJ_PROPS) {
  if (copyIfPresent(path.join(PLATFORMER_OBJ, `${prop}.obj`), `models/${prop}.obj`)) {
    importedModels.push(`models/${prop}.obj`);
  }
  copyIfPresent(path.join(PLATFORMER_OBJ, `${prop}.mtl`), `models/${prop}.mtl`);
}
copyIfPresent(path.join(PLATFORMER_OBJ, 'Textures/colormap.png'), 'models/Textures/colormap.png');
copyIfPresent(
  path.join(CASTLE_OBJ, 'Textures/colormap.png'),
  'models/Textures/castle_colormap.png'
);
for (const prop of ['tower-hexagon-roof', 'gate', 'flag-banner-long']) {
  if (
    copyIfPresent(path.join(CASTLE_OBJ, prop + '.obj'), 'models/castle-' + prop + '.obj', txt =>
      txt.replace('mtllib ' + prop + '.mtl', 'mtllib castle-' + prop + '.mtl')
    )
  ) {
    importedModels.push('models/castle-' + prop + '.obj');
  }
  copyIfPresent(path.join(CASTLE_OBJ, prop + '.mtl'), 'models/castle-' + prop + '.mtl', txt =>
    txt.replace(/Textures\/colormap\.png/g, 'Textures/castle_colormap.png')
  );
}
copyIfPresent(
  path.join(ASSETS_UI, 'Fantasy UI Borders/PNG/Default/Border/panel-border-009.png'),
  'textures/ui/panel_border.png'
);

const GLB_CHARS = ['character-female-a.glb', 'character-male-a.glb'];
const discoveredCharClips = {};
for (const file of GLB_CHARS) {
  const rel = `models/${file}`;
  if (copyIfPresent(path.join(MINI_CHARS_GLB, file), rel)) {
    importedModels.push(rel);
    const bytes = new Uint8Array(fs.readFileSync(path.join(ROOT, rel)));
    const parsed = parse3DModelAsset(bytes, { fileName: file });
    discoveredCharClips[file] = selectCoreRpgClips(
      parsed.animations.map(a => a.name),
      6
    );
  }
}
copyIfPresent(
  path.join(MINI_CHARS_GLB, 'Textures/colormap.png'),
  'models/Textures/character_colormap.png'
);

// ---------------------------------------------------------------------------
// 2. 3D Platformer Tileset Geometry & Atlas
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
 * Builds pillar.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildPillar() {
  const verts = [];
  const surfs = [];
  addBox(verts, surfs, 0.14, 0.14, 0, 0.86, 0.86, 0.24);
  addBox(verts, surfs, 0.28, 0.28, 0.24, 0.72, 0.72, 1.8);
  addBox(verts, surfs, 0.12, 0.12, 1.8, 0.88, 0.88, 2.05);
  return { type: 0, vertices: verts, surfaces: surfs };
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

putFile('textures/skyward_tiles.png', generateGardenTilesetAtlas());
putJson('tilesets/skyward/geometry.json', {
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
  STAIR_E_3D: buildStairs('E'),
  STAIR_W_3D: buildStairs('W'),
  BRIDGE_3D: buildBridge(),
  PILLAR_3D: buildPillar(),
  BATTLEMENT_3D: buildBattlement(),
});

putJson('tilesets/skyward/tileset.json', {
  name: 'skyward',
  src: 'skyward_tiles.png',
  sheetSize: [1024, 512],
  tileSize: 64,
  bgColor: [24, 42, 68],
  textures: {
    GRASS: [0, 0],
    WILDFLOWER: [1, 0],
    PATH_STONE: [2, 0],
    MARBLE_PLAZA: [3, 0],
    MOSS_CLIFF: [5, 0],
    CASTLE_WALL: [6, 0],
    WOOD_BRIDGE: [9, 0],
    STAIR_N: [10, 0],
    STAIR_E: [12, 0],
    STAIR_W: [13, 0],
    JUMP_PAD: [15, 0],
    WATER_1: [1, 1],
    WATER_2: [2, 1],
    WATER_3: [3, 1],
    WATER_4: [4, 1],
    LANTERN_1: [9, 1],
    LANTERN_2: [10, 1],
    LANTERN_3: [11, 1],
    LANTERN_4: [12, 1],
    GOAL_PAD: [5, 2],
  },
  sideTextures: {
    GRASS: 'MOSS_CLIFF',
    WILDFLOWER: 'MOSS_CLIFF',
    PATH_STONE: 'MOSS_CLIFF',
    MARBLE_PLAZA: 'CASTLE_WALL',
    JUMP_PAD: 'CASTLE_WALL',
    GOAL_PAD: 'MARBLE_PLAZA',
  },
  animations: {
    WATER_1: { frames: ['WATER_1', 'WATER_2', 'WATER_3', 'WATER_4'], fps: 4 },
    LANTERN_1: { frames: ['LANTERN_1', 'LANTERN_2', 'LANTERN_3', 'LANTERN_4'], fps: 5 },
  },
  emissive: { LANTERN_1: 1.0, JUMP_PAD: 0.65, GOAL_PAD: 0.55 },
  tileLights: {
    LANTERN_1: { color: [1.0, 0.82, 0.42], radius: 4.5, intensity: 1.2 },
  },
  tileMetadata: {
    GRASS: { flags: { solid: false } },
    WATER_1: { flags: { water: true, solid: true } },
    CASTLE_WALL: { flags: { solid: true } },
    PILLAR: { flags: { solid: true } },
    STAIR_N: { flags: { stairs: true } },
    STAIR_E: { flags: { stairs: true } },
    STAIR_W: { flags: { stairs: true } },
  },
});

putJson('tilesets/skyward/tiles.json', {
  GRASS: ['FLAT', 'GRASS', 0],
  WILDFLOWER: ['FLAT', 'WILDFLOWER', 0],
  PATH_STONE: ['FLAT', 'PATH_STONE', 0],
  MARBLE_PLAZA: ['FLAT', 'MARBLE_PLAZA', 0],
  JUMP_PAD: ['FLAT', 'JUMP_PAD', 0],
  GOAL_PAD: ['FLAT', 'GOAL_PAD', 0],
  WOOD_BRIDGE: ['BRIDGE_3D', 'WOOD_BRIDGE', 0],
  STAIR_N: ['STAIR_N_3D', 'STAIR_N', 0],
  STAIR_E: ['STAIR_E_3D', 'STAIR_E', 0],
  STAIR_W: ['STAIR_W_3D', 'STAIR_W', 0],
  WATER: ['FLAT_BLOCKED', 'WATER_1', -0.25],
  CASTLE_WALL: ['BATTLEMENT_3D', 'CASTLE_WALL', 0],
  PILLAR: ['PILLAR_3D', 'MARBLE_PLAZA', 0],
});

// ---------------------------------------------------------------------------
// 3. Multi-Action 2.5HD Character Sprites (96x128 native) + Linked PixoScript Declarations
// ---------------------------------------------------------------------------
const SPRITE_SPECS = {
  hero: {
    role: 'avatar',
    sourceModel: 'models/character-female-a.glb',
    archetype: 'knight',
    primary: [42, 118, 214],
    secondary: [244, 240, 224],
    cloak: [198, 46, 62],
    pauldron: [246, 202, 82],
    trim: [250, 214, 96],
    hair: [244, 192, 74],
    skin: [248, 214, 188],
    boot: [86, 52, 34],
    eye: [34, 96, 168],
    bg: [26, 48, 86],
  },
  lyra_npc: {
    role: 'npc',
    sourceModel: 'models/character-female-a.glb',
    archetype: 'sage',
    primary: [48, 146, 98],
    secondary: [232, 224, 198],
    cloak: [32, 108, 74],
    pauldron: [228, 190, 92],
    trim: [240, 206, 108],
    hair: [212, 116, 68],
    skin: [242, 206, 178],
    boot: [74, 48, 32],
    eye: [46, 126, 86],
    bg: [24, 62, 48],
  },
  iron_sentinel: {
    role: 'npc',
    sourceModel: 'models/character-male-a.glb',
    archetype: 'golem',
    primary: [152, 46, 58],
    secondary: [88, 92, 108],
    trim: [244, 176, 66],
    hair: [56, 52, 66],
    skin: [164, 168, 182],
    boot: [44, 42, 52],
    eye: [255, 106, 88],
    outline: [28, 16, 24, 245],
    bg: [68, 24, 34],
  },
};

const heroClips = discoveredCharClips['character-female-a.glb'] || [
  'idle',
  'walk',
  'sprint',
  'attack-melee-right',
  'jump',
  'interact-right',
];

for (const [id, spec] of Object.entries(SPRITE_SPECS)) {
  putFile(`textures/sprites/${id}.png`, generateCharacterSheet(id, spec));
  putFile(`textures/portraits/${id}.png`, generatePortrait(id, spec));

  // Build PixoSpritz v2 sprite definition using our Sprite Baker engine,
  // linking all discovered 3D rig animations (idle, walk, run/sprint, jump, attack, interact/skill)
  const baseDef = buildBakedSpriteDefinition({
    spriteId: id,
    cellWidth: 96,
    cellHeight: 128,
    dirCount: 4,
    clips: [{ name: 'idle', frameCount: 4, fps: 8, loop: true }],
    type: spec.role,
    sourceModel: spec.sourceModel,
  });

  // Bind rich multi-action animations (walk, run, jump, attack, interact, pickup, hit)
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
    die: { frames: [3], speed: 4, loop: false },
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
    die: 'die',
  };
  baseDef.sourceClips = heroClips;

  putJson(`sprites/${id}.json`, baseDef);
  putFile(`scripts/sprites/${id}.pxs`, buildSpritePixoscriptDeclaration(id, baseDef));
}

// Collectible & interactive props
for (const prop of ['chest', 'sundial', 'portal_arch']) {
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
    drawOffset: {
      S: [0, 0, 0],
      W: [0, 0, 0],
      E: [0, 0, 0],
      N: [0, 0, 0],
    },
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
// 4. Official Kenney CC0 Studio OGG Audio (BGM + Jump / Slash / Pickup SFX)
// ---------------------------------------------------------------------------
const AUDIO_MAP = [
  ['Music Loops/Loops/Alpha Dance.ogg', 'audio/music/skyward_theme.ogg'],
  ['RPG Audio/Audio/cloth1.ogg', 'audio/sfx/jump.ogg'],
  ['RPG Audio/Audio/knifeSlice.ogg', 'audio/sfx/slash.ogg'],
  ['RPG Audio/Audio/handleCoins.ogg', 'audio/sfx/pickup.ogg'],
];
const importedAudio = [];
for (const [srcRel, destRel] of AUDIO_MAP) {
  if (copyIfPresent(path.join(ASSETS_AUDIO, srcRel), destRel)) importedAudio.push(destRel);
}

// ---------------------------------------------------------------------------
// 5. Multi-Tier 3D Action-Platformer Maps (sunlit_keep + sky_spire)
// ---------------------------------------------------------------------------
/**
 * Builds sunlit keep.
 */
function buildSunlitKeep() {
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
      let tile = (x + y) % 5 === 0 ? 'WILDFLOWER' : 'GRASS';
      let z = 0;
      let attr = { walkable: true };

      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
        tile = 'CASTLE_WALL';
        z = 2;
        attr = { walkable: false };
      } else if (x >= 7 && x <= 10 && y >= 5 && y <= 8) {
        // Central elevated courtyard platform (height 1)
        tile = 'MARBLE_PLAZA';
        z = 1;
      } else if (x >= 12 && x <= 16 && y >= 2 && y <= 5) {
        // High Spire ledge (height 2 — reachable by jumping or stairs!)
        tile = 'MARBLE_PLAZA';
        z = 2;
      } else if (x >= 2 && x <= 5 && y >= 2 && y <= 4) {
        // West treasure terrace (height 1)
        tile = 'PATH_STONE';
        z = 1;
      }

      // Stairs & Bridges for smooth platforming + jump shortcuts
      if (x === 6 && (y === 6 || y === 7)) {
        tile = 'STAIR_E';
        z = 0;
      }
      if (x === 11 && y === 4) {
        tile = 'STAIR_E';
        z = 1;
      }
      if (x === 11 && y === 7) {
        tile = 'WOOD_BRIDGE';
        z = 1;
      }
      if (x === 8 && y === 9) {
        tile = 'JUMP_PAD';
        z = 0;
      }
      if (x === 14 && y === 3) {
        tile = 'GOAL_PAD';
        z = 2;
      }
      if ((x === 3 || x === 4) && (y === 9 || y === 10)) {
        tile = 'WATER';
        z = 0;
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

  putJson('maps/sunlit_keep/cells.json', cells);
  putJson('maps/sunlit_keep/heights.json', heights);
  putJson('maps/sunlit_keep/attributes.json', attrs);
  putJson('maps/sunlit_keep/map.json', {
    name: 'Sunlit Keep',
    mode: 'platformer',
    tileset: 'skyward',
    bounds: [0, 0, W, H],
    skyboxShader: 'morning',
    audioSrc: 'audio/music/skyward_theme.ogg',
    atmosphere: {
      sunDirection: [0.45, -0.5, 0.74],
      sunColor: [1.0, 0.95, 0.84],
      sunIntensity: 1.25,
      skyAmbient: [0.52, 0.68, 0.92],
      groundAmbient: [0.26, 0.34, 0.24],
      fogColor: [0.76, 0.86, 0.96],
      fogDensity: 0.16,
      fogHeightFalloff: 0.28,
    },
    objects: [
      {
        id: 'keep_tower_ne',
        type: 'castle-tower-hexagon-roof',
        pos: [16, 2, 2],
        useScale: [1.05, 1.05, 1.05],
      },
      { id: 'keep_gate_spire', type: 'castle-gate', pos: [14, 2, 2], useScale: [0.95, 0.95, 0.95] },
      {
        id: 'keep_banner_w',
        type: 'castle-flag-banner-long',
        pos: [5, 2, 1],
        useScale: [0.95, 0.95, 0.95],
      },
      { id: 'tree_nw', type: 'tree', pos: [2, 11, 0], useScale: [0.9, 0.9, 0.9] },
      { id: 'tree_se', type: 'tree', pos: [15, 11, 0], useScale: [0.95, 0.95, 0.95] },
      { id: 'crate_1', type: 'crate', pos: [5, 6, 0], useScale: [0.7, 0.7, 0.7] },
      { id: 'sign_start', type: 'sign', pos: [4, 11, 0], useScale: [0.8, 0.8, 0.8] },
      { id: 'coin_1', type: 'coin-gold', pos: [8, 7, 1.2], useScale: [0.65, 0.65, 0.65] },
      { id: 'coin_2', type: 'coin-gold', pos: [9, 6, 1.2], useScale: [0.65, 0.65, 0.65] },
      { id: 'jewel_west', type: 'jewel', pos: [4, 3, 1.2], useScale: [0.7, 0.7, 0.7] },
      { id: 'heart_east', type: 'heart', pos: [14, 8, 0.2], useScale: [0.65, 0.65, 0.65] },
      { id: 'flag_spire', type: 'flag', pos: [15, 3, 2], useScale: [0.9, 0.9, 0.9] },
    ],
    sprites: [
      { id: 'avatar', type: 'hero', pos: [3, 11, 0], facing: 'E' },
      {
        id: 'lyra_npc',
        type: 'lyra_npc',
        pos: [5, 11, 0],
        facing: 'W',
        scripts: { onInteract: 'sprite/lyra_talk' },
      },
      {
        id: 'iron_sentinel',
        type: 'iron_sentinel',
        pos: [9, 7, 1],
        facing: 'W',
        faction: 'enemy',
      },
      {
        id: 'treasure_chest',
        type: 'chest',
        pos: [3, 3, 1],
        facing: 'S',
        scripts: { onInteract: 'sprite/treasure_chest' },
      },
      {
        id: 'spire_portal',
        type: 'portal_arch',
        pos: [14, 3, 2],
        facing: 'S',
        zones: ['sky_spire'],
        scripts: { onInteract: 'sprite/spire_portal' },
      },
    ],
    scripts: [{ id: 'keep_init', trigger: 'zone/keep_load' }],
  });
}

/**
 * Builds sky spire.
 */
function buildSkySpire() {
  const W = 12;
  const H = 10;
  const cells = [];
  const heights = [];
  const attrs = [];
  for (let y = 0; y < H; y++) {
    const cr = [];
    const hr = [];
    const ar = [];
    for (let x = 0; x < W; x++) {
      let tile = 'MARBLE_PLAZA';
      let z = 0;
      let attr = { walkable: true };
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
        tile = 'CASTLE_WALL';
        z = 2;
        attr = { walkable: false };
      } else if (x >= 4 && x <= 7 && y >= 2 && y <= 4) {
        z = 1;
      }
      if (y === 5 && (x === 5 || x === 6)) {
        tile = 'STAIR_N';
        z = 0;
      }
      if (x === 5 && y === 3) tile = 'GOAL_PAD';
      cr.push(tile);
      hr.push(z);
      ar.push(attr);
    }
    cells.push(cr);
    heights.push(hr);
    attrs.push(ar);
  }
  putJson('maps/sky_spire/cells.json', cells);
  putJson('maps/sky_spire/heights.json', heights);
  putJson('maps/sky_spire/attributes.json', attrs);
  putJson('maps/sky_spire/map.json', {
    name: 'Sky Spire Summit',
    mode: 'platformer',
    tileset: 'skyward',
    bounds: [0, 0, W, H],
    skyboxShader: 'sunset',
    audioSrc: 'audio/music/skyward_theme.ogg',
    objects: [
      {
        id: 'summit_tower',
        type: 'castle-tower-hexagon-roof',
        pos: [9, 2, 0],
        useScale: [1.1, 1.1, 1.1],
      },
      {
        id: 'summit_banner',
        type: 'castle-flag-banner-long',
        pos: [3, 2, 0],
        useScale: [1.0, 1.0, 1.0],
      },
      { id: 'summit_flag', type: 'flag', pos: [5, 2, 1], useScale: [1.0, 1.0, 1.0] },
      { id: 'summit_jewel', type: 'jewel', pos: [6, 3, 1.2], useScale: [0.85, 0.85, 0.85] },
    ],
    sprites: [
      { id: 'avatar', type: 'hero', pos: [5, 8, 0], facing: 'N' },
      {
        id: 'spire_guardian',
        type: 'iron_sentinel',
        pos: [6, 4, 1],
        facing: 'S',
        faction: 'enemy',
      },
      {
        id: 'keep_return',
        type: 'portal_arch',
        pos: [4, 8, 0],
        facing: 'N',
        zones: ['sunlit_keep'],
        scripts: { onInteract: 'sprite/keep_return' },
      },
    ],
  });
}

buildSunlitKeep();
buildSkySpire();

// ---------------------------------------------------------------------------
// 6. Action-Platformer Mode (Walk, Run, Jump, Attack, Fight, Pickup, Talk)
// ---------------------------------------------------------------------------
putJson('modes/platformer/mode.json', {
  name: 'platformer',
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
    cam_left: ['q'],
    cam_right: ['r'],
    cam_pitch: ['c'],
  },
});

putFile(
  'modes/platformer/setup.pxs',
  `-- Skyward Citadel Action-Platformer Mode Setup
Platformer = Platformer or {
  walkSpeed = 0.085,
  runSpeed = 0.145,
  z = 0,
  vz = 0,
  gravity = 0.018,
  jumpForce = 0.26,
  grounded = true,
  hp = 100,
  maxHp = 100,
  coins = 0,
  relics = 0,
  hasKey = false,
  attackTimer = 0,
  interactCool = 0,
  hurtCool = 0,
  anim = 'idle',
  lastPrompt = nil,
  pickups = {
    { id = 'coin_1', x = 8, y = 7, kind = 'coin', label = 'Gold Coin', taken = false },
    { id = 'coin_2', x = 9, y = 6, kind = 'coin', label = 'Gold Coin', taken = false },
    { id = 'jewel_west', x = 4, y = 3, kind = 'relic', label = 'Sun Jewel', taken = false },
    { id = 'heart_east', x = 14, y = 8, kind = 'heart', label = 'Heart Crystal', taken = false },
  },
  enemies = {
    iron_sentinel = { id = 'iron_sentinel', name = 'Iron Sentinel', x = 9, y = 7, homeX = 9, homeY = 7, hp = 80, maxHp = 80, atk = 14, dir = 1, hitCool = 0, alive = true },
    spire_guardian = { id = 'spire_guardian', name = 'Spire Guardian', x = 6, y = 4, homeX = 6, homeY = 4, hp = 120, maxHp = 120, atk = 18, dir = -1, hitCool = 0, alive = true },
  }
}

function platformer_set_anim(name)
  if Platformer.anim ~= name then
    Platformer.anim = name
    pixos.play_sprite_anim('avatar', name)
  end
end

pixos.register_mode('platformer', {
  picker = true,
  setup = function(params)
    local savedHp = pixos.get_flag('platformer_hp')
    if savedHp then Platformer.hp = savedHp end
    local savedCoins = pixos.get_flag('platformer_coins')
    if savedCoins then Platformer.coins = savedCoins end
    local savedRelics = pixos.get_flag('platformer_relics')
    if savedRelics then Platformer.relics = savedRelics end
    if pixos.get_flag('sentinel_defeated') then
      Platformer.hasKey = true
      if Platformer.enemies.iron_sentinel then Platformer.enemies.iron_sentinel.alive = false end
    end
    if pixos.get_flag('spire_cleared') and Platformer.enemies.spire_guardian then
      Platformer.enemies.spire_guardian.alive = false
    end
    for _, item in ipairs(Platformer.pickups) do
      if pixos.get_flag('pickup_' .. item.id) then item.taken = true end
    end
    pixos.camera_hd2d_preset()
    pixos.bind_camera('avatar')
    pixos.update_health_bar('Hero', Platformer.hp, Platformer.maxHp)
    pixos.show_interaction_prompt('WASD Move | Shift Run | Space Jump | J/F Attack | E Talk/Pickup')
    return {}
  end,
  teardown = function(params)
    pixos.hide_interaction_prompt()
  end
})
`
);

putFile(
  'modes/platformer/update.pxs',
  `-- Skyward Citadel Action-Platformer Update Loop
return function(time, params)
  local world = pixos.get_world()
  if world and pixos.from(world, 'isPaused') then return end
  if pixos.is_input_locked() or (world and (pixos.from(world, '_pendingMessage') or pixos.from(world, '_pendingChoice'))) then
    return
  end

  if pixos.is_action_pressed('cam_left') then pixos.camera_snap_yaw(-90) end
  if pixos.is_action_pressed('cam_right') then pixos.camera_snap_yaw(90) end
  if pixos.is_action_pressed('cam_pitch') then pixos.camera_cycle_pitch() end

  if Platformer.attackTimer > 0 then Platformer.attackTimer = math.max(0, Platformer.attackTimer - 16.67) end
  if Platformer.interactCool > 0 then Platformer.interactCool = math.max(0, Platformer.interactCool - 16.67) end
  if Platformer.hurtCool > 0 then Platformer.hurtCool = math.max(0, Platformer.hurtCool - 16.67) end

  local pos = pixos.get_sprite_pos('avatar')
  if not pos then return end
  local px, py = pos[1], pos[2]
  local zone = (world and pixos.from(world, 'currentZoneId')) or 'sunlit_keep'

  -- 1. Walk & Run (Shift)
  local dx, dy = 0, 0
  if pixos.is_action_held('move_up') then dy = -1
  elseif pixos.is_action_held('move_down') then dy = 1 end
  if pixos.is_action_held('move_left') then dx = -1
  elseif pixos.is_action_held('move_right') then dx = 1 end

  local sprinting = pixos.is_action_held('sprint')
  local speed = sprinting and Platformer.runSpeed or Platformer.walkSpeed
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
      local inBounds = (zone == 'sky_spire' and nx >= 1 and nx < 11 and ny >= 1 and ny < 9) or (zone ~= 'sky_spire' and nx >= 1 and nx < 17 and ny >= 1 and ny < 13)
      -- Allow stepping up or jumping onto ledges inside playable map bounds
      if pixos.can_walk(nx, ny, 'avatar') or (inBounds and not Platformer.grounded and Platformer.z >= nextFloor - 0.15) then
        if Platformer.grounded then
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

  -- 2. Jump & Vertical Gravity Physics (Space)
  local floorZ = pixos.get_cell_height(math.floor(px), math.floor(py)) or 0
  if Platformer.grounded and pixos.is_action_pressed('jump') then
    Platformer.vz = Platformer.jumpForce
    Platformer.grounded = false
    pixos.play_sfx('audio/sfx/jump.ogg')
    platformer_set_anim('jump')
  end

  if not Platformer.grounded or Platformer.z > floorZ then
    Platformer.z = Platformer.z + Platformer.vz
    Platformer.vz = Platformer.vz - Platformer.gravity
    if Platformer.z <= floorZ then
      Platformer.z = floorZ
      Platformer.vz = 0
      Platformer.grounded = true
    end
    pixos.set_sprite_pos('avatar', px, py, Platformer.z)
  else
    Platformer.z = floorZ
  end

  -- 3. Attack & Real-Time Combat (J / F)
  local enemyId = zone == 'sky_spire' and 'spire_guardian' or 'iron_sentinel'
  local enemy = Platformer.enemies[enemyId]

  if Platformer.attackTimer <= 0 and pixos.is_action_pressed('attack') then
    Platformer.attackTimer = 280
    platformer_set_anim('attack')
    pixos.play_sfx('audio/sfx/slash.ogg')
    pixos.play_pixel_vfx('slash', { targetId = 'avatar' })
    pixos.emit_particles({ px, py, Platformer.z + 0.8 }, {
      count = 16, life = 350, speed = 0.08, size = 0.12, color = { 0.45, 0.85, 1.0 }
    })
    if enemy and enemy.alive then
      local dist = math.sqrt((px - enemy.x) ^ 2 + (py - enemy.y) ^ 2)
      if dist <= 2.2 then
        local dmg = sprinting and 34 or 24
        enemy.hp = math.max(0, enemy.hp - dmg)
        enemy.hitCool = 320
        pixos.play_sprite_anim(enemy.id, 'hit')
        pixos.play_pixel_vfx('slash', { targetId = enemy.id })
        pixos.show_damage_number(enemy.x, enemy.y, dmg, { type = sprinting and 'crit' or 'damage' })
        pixos.update_health_bar(enemy.name, enemy.hp, enemy.maxHp)
        pixos.screen_shake(0.22, 140)
        if enemy.hp <= 0 then
          enemy.alive = false
          pixos.destroy_sprite(enemy.id)
          pixos.play_sfx('audio/sfx/pickup.ogg')
          if enemy.id == 'iron_sentinel' then
            Platformer.hasKey = true
            pixos.set_flag('sentinel_defeated', true)
            pixos.show_banner('IRON SENTINEL DEFEATED! CITADEL KEY OBTAINED!', '#f5c451', 2200)
          else
            pixos.set_flag('spire_cleared', true)
            pixos.show_banner('SKYWARD CITADEL CONQUERED!', '#4ade80', 2600)
            pixos.play_pxc_cutscene('cutscenes/victory.pxc')
          end
        end
      end
    end
  end

  -- 4. Enemy Patrol & Chase AI
  if enemy and enemy.alive then
    if enemy.hitCool > 0 then enemy.hitCool = math.max(0, enemy.hitCool - 16.67) end
    local dist = math.sqrt((px - enemy.x) ^ 2 + (py - enemy.y) ^ 2)
    if dist < 4.5 and dist > 0.9 then
      local stepX = ((px - enemy.x) / dist) * 0.032
      local stepY = ((py - enemy.y) / dist) * 0.032
      local nx, ny = enemy.x + stepX, enemy.y + stepY
      if pixos.can_walk(nx, enemy.y, enemy.id) then enemy.x = nx end
      if pixos.can_walk(enemy.x, ny, enemy.id) then enemy.y = ny end
      pixos.set_sprite_pos(enemy.id, enemy.x, enemy.y)
    elseif dist >= 4.5 then
      local nx = enemy.x + enemy.dir * 0.018
      if math.abs(nx - enemy.homeX) > 1.2 or not pixos.can_walk(nx, enemy.y, enemy.id) then
        enemy.dir = -enemy.dir
      else
        enemy.x = nx
      end
      pixos.set_sprite_pos(enemy.id, enemy.x, enemy.y)
    end
    if dist <= 1.05 and Platformer.hurtCool <= 0 and enemy.hitCool <= 0 then
      Platformer.hurtCool = 900
      Platformer.hp = math.max(10, Platformer.hp - enemy.atk)
      pixos.set_flag('platformer_hp', Platformer.hp)
      pixos.update_health_bar('Hero', Platformer.hp, Platformer.maxHp)
      pixos.show_damage_number(px, py, enemy.atk, { type = 'damage' })
      pixos.play_sprite_anim('avatar', 'hit')
    end
  end

  -- 5. Context-Sensitive Interact / Pickup / Talk (E)
  local nearPrompt = nil
  local nearAction = nil

  if zone == 'sunlit_keep' then
    for _, item in ipairs(Platformer.pickups) do
      if not item.taken then
        local d = math.sqrt((px - item.x) ^ 2 + (py - item.y) ^ 2)
        if d < 1.65 then
          nearPrompt = '[E] Pick up ' .. item.label
          nearAction = function()
            item.taken = true
            pixos.set_flag('pickup_' .. item.id, true)
            platformer_set_anim('pickup')
            pixos.play_sfx('audio/sfx/pickup.ogg')
            if item.kind == 'coin' then
              Platformer.coins = Platformer.coins + 1
              pixos.set_flag('platformer_coins', Platformer.coins)
              pixos.show_damage_number(px, py, 100, { type = 'heal' })
              pixos.show_banner('GOLD COIN (' .. tostring(Platformer.coins) .. '/2)', '#f5c451', 1200)
            elseif item.kind == 'relic' then
              Platformer.relics = Platformer.relics + 1
              pixos.set_flag('platformer_relics', Platformer.relics)
              pixos.set_flag('has_sun_jewel', true)
              pixos.show_banner('SUN JEWEL COLLECTED!', '#38bdf8', 1600)
            elseif item.kind == 'heart' then
              Platformer.hp = Platformer.maxHp
              pixos.set_flag('platformer_hp', Platformer.hp)
              pixos.update_health_bar('Hero', Platformer.hp, Platformer.maxHp)
              pixos.play_pixel_vfx('heal_aura', { targetId = 'avatar' })
              pixos.show_damage_number(px, py, 50, { type = 'heal' })
            end
          end
          break
        end
      end
    end
    if not nearAction then
      local npcTargets = {
        { x = 5, y = 11, prompt = '[E] Talk to Ranger Lyra', trigger = 'sprite/lyra_talk' },
        { x = 3, y = 3, prompt = '[E] Open Skyward Chest', trigger = 'sprite/treasure_chest' },
        { x = 14, y = 3, prompt = '[E] Ascend to Sky Spire Summit', trigger = 'sprite/spire_portal' },
      }
      for _, t in ipairs(npcTargets) do
        if math.sqrt((px - t.x) ^ 2 + (py - t.y) ^ 2) < 1.9 then
          nearPrompt = t.prompt
          nearAction = function()
            platformer_set_anim('interact')
            pixos.run_trigger(t.trigger)
          end
          break
        end
      end
    end
  elseif zone == 'sky_spire' then
    if math.sqrt((px - 4) ^ 2 + (py - 8) ^ 2) < 1.9 then
      nearPrompt = '[E] Return to Sunlit Keep'
      nearAction = function() pixos.run_trigger('sprite/keep_return') end
    end
  end

  if nearPrompt then
    if Platformer.lastPrompt ~= nearPrompt then
      pixos.show_interaction_prompt(nearPrompt)
      Platformer.lastPrompt = nearPrompt
    end
    if Platformer.interactCool <= 0 and pixos.is_action_pressed('interact') then
      Platformer.interactCool = 320
      nearAction()
    end
  elseif Platformer.lastPrompt then
    pixos.show_interaction_prompt('WASD Move | Shift Run | Space Jump | J/F Attack | E Talk/Pickup')
    Platformer.lastPrompt = nil
  end

  -- 6. Locomotion Animation Selection
  if Platformer.attackTimer <= 0 then
    if not Platformer.grounded then
      platformer_set_anim('jump')
    elseif moving then
      platformer_set_anim(sprinting and 'run' or 'walk')
    else
      platformer_set_anim('idle')
    end
  end
end
`
);

putFile('modes/platformer/teardown.pxs', `pixos.hide_interaction_prompt()\n`);

// ---------------------------------------------------------------------------
// 7. Triggers & SpritzCut Cutscenes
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
  'zone/keep_load',
  `pixos.play_music('audio/music/skyward_theme.ogg', { fadeIn = 0.6, loop = true })
if not pixos.get_flag('skyward_intro_seen') then
  pixos.set_flag('skyward_intro_seen', true)
  pixos.sync({
    pixos.play_pxc_cutscene('cutscenes/lyra_talk.pxc')
  })
end
`
);

putTrigger(
  'sprite/lyra_talk',
  `if pixos.get_flag('sentinel_defeated') then
  pixos.show_message(
    "You bested the Iron Sentinel and claimed the Citadel Key! Ascend the eastern ramp to the Sky Spire portal whenever you're ready!",
    { speaker = 'Ranger Lyra', portrait = 'textures/portraits/lyra_npc.png' }
  )
else
  pixos.show_message(
    "Welcome to Skyward Citadel! Hold [Shift] to sprint, press [Space] to jump onto the marble ledges, [E] to pick up coins & the Sun Jewel, and [J]/[F] to fight the Iron Sentinel!",
    { speaker = 'Ranger Lyra', portrait = 'textures/portraits/lyra_npc.png' }
  )
end
`
);

putTrigger(
  'sprite/treasure_chest',
  `if pixos.get_flag('chest_opened') then
  pixos.show_message("The Skyward Chest is empty.", { speaker = 'Hero', portrait = 'textures/portraits/hero.png' })
  return
end
pixos.set_flag('chest_opened', true)
pixos.play_sprite_anim('treasure_chest', 'opened')
pixos.play_sfx('audio/sfx/pickup.ogg')
pixos.show_message("Found the Windwalker Boots! Sprint + Jump across the citadel platforms!", {
  speaker = 'Skyward Chest', portrait = 'textures/portraits/hero.png'
})
`
);

putTrigger(
  'sprite/spire_portal',
  `if not pixos.get_flag('sentinel_defeated') then
  pixos.show_message("The Sky Spire gate is locked! Defeat the Iron Sentinel patrolling the central plaza to claim the Citadel Key.", {
    speaker = 'Hero', portrait = 'textures/portraits/hero.png'
  })
  return
end
pixos.play_sfx('audio/sfx/pickup.ogg')
pixos.set_zone('sky_spire')
pixos.set_mode('platformer')
`
);

putTrigger(
  'sprite/keep_return',
  `pixos.set_zone('sunlit_keep')
pixos.set_mode('platformer')
`
);

putFile(
  'cutscenes/lyra_talk.pxc',
  `Ranger Lyra: Hey! The Iron Sentinel locked the Sky Spire gate and scattered the citadel's gold across the ledges!
Hero: Leave it to me - I'll sprint the rooftops, gather the relics, and clear the plaza!
@end
`
);

putFile(
  'cutscenes/victory.pxc',
  `Hero: The Spire Guardian is down and the Skyward Citadel shines clear!
Ranger Lyra: Incredible footwork! Every leap, strike, and relic recovery - textbook heroics!
@end
`
);

// ---------------------------------------------------------------------------
// 8. Manifest + .pxz Archive Build
// ---------------------------------------------------------------------------
putJson('manifest.json', {
  title: 'Skyward Citadel',
  version: '1.0.0',
  format: 'pixozine',
  formatVersion: '1.1.0',
  description:
    'Action-Platformer showcase built with real 3D .obj/.mtl/.glb assets, multi-action 2.5HD sprites (walk, run, jump, attack, pickup, talk), real-time enemy combat, and multi-tier 3D maps.',
  author: 'PixoSpritz',
  initialZones: ['sunlit_keep'],
  maps: ['sunlit_keep', 'sky_spire'],
  modes: ['platformer'],
  tilesets: ['skyward'],
  sprites: ['hero', 'lyra_npc', 'iron_sentinel', 'chest', 'sundial', 'portal_arch'],
  models: importedModels,
  textures: [
    'textures/skyward_tiles.png',
    'textures/ui/panel_border.png',
    'textures/sprites/hero.png',
    'textures/sprites/lyra_npc.png',
    'textures/sprites/iron_sentinel.png',
    'textures/sprites/chest.png',
    'textures/sprites/sundial.png',
    'textures/sprites/portal_arch.png',
    'textures/portraits/hero.png',
    'textures/portraits/lyra_npc.png',
    'textures/portraits/iron_sentinel.png',
  ],
  audio: importedAudio,
  cutscenes: ['cutscenes/lyra_talk.pxc', 'cutscenes/victory.pxc'],
  byoc: {
    enabled: true,
    policy: 'universe',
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
    hero: {
      config: 'sprites/hero.json',
      texture: 'textures/sprites/hero.png',
      declaration: 'scripts/sprites/hero.pxs',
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
    panelBg: 'rgba(14, 22, 38, 0.92)',
    panelBorder: '#38bdf8',
    accentColor: '#f5c451',
    textColor: '#f4f8ff',
    mutedTextColor: '#9ab4d4',
    dangerColor: '#ef4444',
    successColor: '#22c55e',
    borderRadius: 10,
    backdropBlur: 10,
  },
  settings: {
    resolution: [1280, 720],
    fullscreen: false,
    musicVolume: 0.75,
    sfxVolume: 0.9,
    language: 'en',
  },
});

const zip = new JSZip();
for (const rel of writtenFiles) {
  zip.file(rel, fs.readFileSync(path.join(ROOT, rel)));
}
const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
fs.writeFileSync(PXZ_OUT, bytes);
console.log(
  `Built ${PXZ_OUT} (${bytes.length} bytes, ${writtenFiles.length} entries, ${importedModels.length} 3D models)`
);
