import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import {
  generateBalambGardenAtlas,
  generateBalambOverworldAtlas,
  generateFireCavernAtlas,
  generateFF8CharacterSheet,
  generateFF8MonsterSheet,
  generateFF8Portrait,
  generateFF8PropSheet,
} from './art-renderer.mjs';
import {
  buildCatSpriteConfig,
  generateCatPortrait,
  generateCatSpriteSheet,
} from './cat-sprites.mjs';
import { generateFF8Models } from './models-builder.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const PXZ_OUT = path.join(ROOT, 'balamb-garden.pxz');

// ---------------------------------------------------------------------------
// 1. Procedural WAV Audio Encoder (Zero native dependencies)
// ---------------------------------------------------------------------------
/**
 * Encodes wav.
 * @param {{ durationSec?: number, sampleRate?: number, renderSample: any }} options - Options object.
 * @returns {*}
 */
function encodeWav({ durationSec = 2.0, sampleRate = 22050, renderSample }) {
  const numSamples = Math.floor(durationSec * sampleRate);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i += 1) {
    const t = i / sampleRate;
    const val = Math.max(-1, Math.min(1, renderSample(t, durationSec)));
    buf.writeInt16LE(Math.round(val * 32000), 44 + i * 2);
  }
  return buf;
}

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
 * Loads art or fallback.
 * @param {string} relArtPath - Rel art path.
 * @param {Function} fallbackFn - Fallback fn.
 * @returns {*}
 */
function loadArtOrFallback(relArtPath, fallbackFn) {
  const candidate = path.join(ROOT, 'assets', 'art', relArtPath);
  if (fs.existsSync(candidate)) {
    return fs.readFileSync(candidate);
  }
  return fallbackFn();
}

// ---------------------------------------------------------------------------
// 2. Shared 3D Tile Geometry Builder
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
  const a = p0.map(r3);
  const b = p1.map(r3);
  const c = p2.map(r3);
  const d = p3.map(r3);
  verts.push([a, b, c], [a, c, d]);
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
 * @param {boolean} [skipBottom] - Skip bottom.
 */
function addBox(verts, surfs, x0, y0, z0, x1, y1, z1, skipBottom = true) {
  const uMax = Math.min(1, Math.max(0.15, x1 - x0));
  const vMax = Math.min(1, Math.max(0.15, y1 - y0));
  const hMax = Math.min(1, Math.max(0.15, z1 - z0));
  pushQuad(verts, surfs, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, uMax, vMax);
  pushQuad(verts, surfs, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0, 0, uMax, hMax);
  pushQuad(verts, surfs, [x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], 0, 0, uMax, hMax);
  pushQuad(verts, surfs, [x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], 0, 0, vMax, hMax);
  pushQuad(verts, surfs, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], 0, 0, vMax, hMax);
  if (!skipBottom) {
    pushQuad(
      verts,
      surfs,
      [x0, y1, z0],
      [x1, y1, z0],
      [x1, y0, z0],
      [x0, y0, z0],
      0,
      0,
      uMax,
      vMax
    );
  }
}

/**
 * Builds stair geometry.
 * @param {string} dir - Dir.
 * @param {number} [steps] - Steps.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildStairGeometry(dir, steps = 4) {
  const verts = [];
  const surfs = [];
  for (let s = 0; s < steps; s += 1) {
    const f0 = s / steps;
    const f1 = (s + 1) / steps;
    const zTop = ((s + 1) / steps) * 1.0;
    if (dir === 'N') addBox(verts, surfs, 0, 1 - f1, 0, 1, 1 - f0, zTop);
    else if (dir === 'S') addBox(verts, surfs, 0, f0, 0, 1, f1, zTop);
    else if (dir === 'E') addBox(verts, surfs, f0, 0, 0, f1, 1, zTop);
    else addBox(verts, surfs, 1 - f1, 0, 0, 1 - f0, 1, zTop);
  }
  return { type: 15, vertices: verts, surfaces: surfs };
}

/**
 * Builds bridge deck geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildBridgeDeckGeometry() {
  // Flat traversable stone/timber span (z=0.01) flanked by raised 2.5HD side parapets (z=0..0.28)
  const verts = [];
  const surfs = [];
  addBox(verts, surfs, 0, 0, -0.02, 1, 1, 0.01, false);
  addBox(verts, surfs, 0, 0, 0, 1, 0.09, 0.28, false);
  addBox(verts, surfs, 0, 0.91, 0, 1, 1, 0.28, false);
  return { type: 15, vertices: verts, surfaces: surfs };
}

/**
 * Builds parapet geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildParapetGeometry() {
  // Octopath-style sculpted stone curb / planter balustrade (type: 0 = blocking)
  const verts = [];
  const surfs = [];
  addBox(verts, surfs, 0.08, 0.08, 0, 0.92, 0.92, 0.56);
  addBox(verts, surfs, 0.02, 0.02, 0.56, 0.98, 0.98, 0.72, false);
  return { type: 0, vertices: verts, surfaces: surfs };
}

/**
 * Builds pillar geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildPillarGeometry() {
  // Architectural fluted column / cavern basalt spire (type: 0 = blocking)
  const verts = [];
  const surfs = [];
  addBox(verts, surfs, 0.1, 0.1, 0, 0.9, 0.9, 0.24);
  addBox(verts, surfs, 0.24, 0.24, 0.24, 0.76, 0.76, 1.55);
  addBox(verts, surfs, 0.12, 0.12, 1.55, 0.88, 0.88, 1.78, false);
  return { type: 0, vertices: verts, surfaces: surfs };
}

/**
 * Builds fountain stone geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildFountainStoneGeometry() {
  const verts = [];
  const surfs = [];
  addBox(verts, surfs, 0.04, 0.04, 0, 0.96, 0.96, 0.18);
  addBox(verts, surfs, 0.08, 0.08, 0.18, 0.92, 0.2, 0.42);
  addBox(verts, surfs, 0.08, 0.8, 0.18, 0.92, 0.92, 0.42);
  addBox(verts, surfs, 0.08, 0.2, 0.18, 0.2, 0.8, 0.42);
  addBox(verts, surfs, 0.8, 0.2, 0.18, 0.92, 0.8, 0.42);
  addBox(verts, surfs, 0.36, 0.36, 0.18, 0.64, 0.64, 0.78);
  addBox(verts, surfs, 0.26, 0.26, 0.78, 0.74, 0.74, 0.96, false);
  return { type: 0, vertices: verts, surfaces: surfs };
}

/**
 * Builds fountain water geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildFountainWaterGeometry() {
  const verts = [];
  const surfs = [];
  pushQuad(
    verts,
    surfs,
    [0.18, 0.18, 0.38],
    [0.82, 0.18, 0.38],
    [0.82, 0.82, 0.38],
    [0.18, 0.82, 0.38]
  );
  pushQuad(
    verts,
    surfs,
    [0.28, 0.28, 0.97],
    [0.72, 0.28, 0.97],
    [0.72, 0.72, 0.97],
    [0.28, 0.72, 0.97]
  );
  return { type: 0, vertices: verts, surfaces: surfs };
}

/**
 * Builds lamp post geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildLampPostGeometry() {
  const verts = [];
  const surfs = [];
  addBox(verts, surfs, 0.22, 0.22, 0, 0.78, 0.78, 0.24);
  addBox(verts, surfs, 0.38, 0.38, 0.24, 0.62, 0.62, 0.88);
  addBox(verts, surfs, 0.24, 0.24, 1.24, 0.76, 0.76, 1.38, false);
  return { type: 0, vertices: verts, surfaces: surfs };
}

/**
 * Builds lamp glow geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildLampGlowGeometry() {
  const verts = [];
  const surfs = [];
  addBox(verts, surfs, 0.3, 0.3, 0.88, 0.7, 0.7, 1.24, false);
  return { type: 0, vertices: verts, surfaces: surfs };
}

/**
 * Creates standard geometry.
 * @returns {Record<string, any>}
 */
function makeStandardGeometry() {
  const flatVerts = [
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
  ];
  const flatSurfs = [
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
  ];
  const wallSurfs = [
    [
      [0, 0],
      [1, 0],
      [1, 1],
    ],
    [
      [0, 0],
      [1, 1],
      [0, 1],
    ],
  ];
  return {
    FLAT: { type: 15, vertices: flatVerts, surfaces: flatSurfs },
    FLAT_BLOCKED: { type: 0, vertices: flatVerts, surfaces: flatSurfs },
    WALL_T: {
      type: 0,
      vertices: [
        [
          [0, 0, 0],
          [1, 0, 0],
          [1, 0, -1],
        ],
        [
          [0, 0, 0],
          [1, 0, -1],
          [0, 0, -1],
        ],
      ],
      surfaces: wallSurfs,
    },
    WALL_B: {
      type: 0,
      vertices: [
        [
          [0, 1, 0],
          [1, 1, 0],
          [1, 1, -1],
        ],
        [
          [0, 1, 0],
          [1, 1, -1],
          [0, 1, -1],
        ],
      ],
      surfaces: wallSurfs,
    },
    WALL_L: {
      type: 0,
      vertices: [
        [
          [0, 0, 0],
          [0, 1, 0],
          [0, 1, -1],
        ],
        [
          [0, 0, 0],
          [0, 1, -1],
          [0, 0, -1],
        ],
      ],
      surfaces: wallSurfs,
    },
    WALL_R: {
      type: 0,
      vertices: [
        [
          [1, 0, 0],
          [1, 1, 0],
          [1, 1, -1],
        ],
        [
          [1, 0, 0],
          [1, 1, -1],
          [1, 0, -1],
        ],
      ],
      surfaces: wallSurfs,
    },
    STAIR_N_3D: buildStairGeometry('N'),
    STAIR_S_3D: buildStairGeometry('S'),
    STAIR_E_3D: buildStairGeometry('E'),
    STAIR_W_3D: buildStairGeometry('W'),
    BRIDGE_DECK_3D: buildBridgeDeckGeometry(),
    PLANTER_PARAPET_3D: buildParapetGeometry(),
    PILLAR_3D: buildPillarGeometry(),
    FOUNTAIN_STONE_3D: buildFountainStoneGeometry(),
    FOUNTAIN_WATER_3D: buildFountainWaterGeometry(),
    LAMP_POST_3D: buildLampPostGeometry(),
    LAMP_GLOW_3D: buildLampGlowGeometry(),
  };
}

/**
 * Handles wall block.
 * @param {*} tex - Tex.
 * @returns {string[]}
 */
const wallBlock = tex => [
  'WALL_T',
  tex,
  1,
  'WALL_B',
  tex,
  1,
  'WALL_L',
  tex,
  1,
  'WALL_R',
  tex,
  1,
  'FLAT_BLOCKED',
  tex,
  1,
];

// ---------------------------------------------------------------------------
// 3. Tilesets (Balamb Garden, Balamb Overworld, Fire Cavern)
// ---------------------------------------------------------------------------
putFile(
  'textures/balamb_garden_tiles.png',
  loadArtOrFallback('tiles/balamb_garden_tiles.png', generateBalambGardenAtlas)
);
putJson('tilesets/garden_hall/geometry.json', makeStandardGeometry());
putJson('tilesets/garden_hall/tileset.json', {
  name: 'garden_hall',
  src: 'balamb_garden_tiles.png',
  sheetSize: [512, 512],
  tileSize: 64,
  bgColor: [24, 34, 48],
  textures: {
    GARDEN_MARBLE: [0, 0],
    GARDEN_MARBLE_ALT: [1, 0],
    GARDEN_TEAL_RING: [2, 0],
    GARDEN_LIGHT_STRIP: [3, 0],
    GARDEN_STEEL_WALL: [4, 0],
    GARDEN_ARCH_WALL: [5, 0],
    GARDEN_DIR_PLINTH: [6, 0],
    GARDEN_CREVICE_BORDER: [7, 0],
    GARDEN_QUAD_GRASS: [0, 1],
    GARDEN_PLANTER: [1, 1],
    GARDEN_CREST_TILE: [2, 1],
    STAIR_N: [3, 1],
    STAIR_S: [4, 1],
    STAIR_E: [5, 1],
    STAIR_W: [6, 1],
    GARDEN_GLOW_PAD: [7, 1],
    GARDEN_WATER_1: [0, 2],
    GARDEN_WATER_2: [1, 2],
    GARDEN_WATER_3: [2, 2],
    GARDEN_WATER_4: [3, 2],
    GARDEN_WOOD_DECK: [4, 2],
  },
  sideTextures: {
    GARDEN_MARBLE: 'GARDEN_STEEL_WALL',
    GARDEN_MARBLE_ALT: 'GARDEN_STEEL_WALL',
    GARDEN_TEAL_RING: 'GARDEN_STEEL_WALL',
    GARDEN_LIGHT_STRIP: 'GARDEN_STEEL_WALL',
    GARDEN_QUAD_GRASS: 'GARDEN_CREVICE_BORDER',
    GARDEN_CREST_TILE: 'GARDEN_STEEL_WALL',
    GARDEN_GLOW_PAD: 'GARDEN_STEEL_WALL',
    GARDEN_WOOD_DECK: 'GARDEN_CREVICE_BORDER',
    STAIR_N: 'GARDEN_STEEL_WALL',
    STAIR_S: 'GARDEN_STEEL_WALL',
    STAIR_E: 'GARDEN_STEEL_WALL',
    STAIR_W: 'GARDEN_STEEL_WALL',
  },
  animations: {
    GARDEN_WATER_1: {
      frames: ['GARDEN_WATER_1', 'GARDEN_WATER_2', 'GARDEN_WATER_3', 'GARDEN_WATER_4'],
      fps: 5,
    },
  },
  emissive: {
    GARDEN_LIGHT_STRIP: 0.14,
    GARDEN_GLOW_PAD: 0.32,
  },
  tileLights: {
    GARDEN_GLOW_PAD: {
      color: [0.28, 0.68, 0.82],
      radius: 3.5,
      intensity: 0.5,
      flicker: { speed: 2.0, amount: 0.06 },
    },
  },
  tileEmitters: {
    GARDEN_WATER_1: { preset: 'fountain', rate: 3 },
  },
  tileMetadata: {
    GARDEN_MARBLE: { flags: { solid: false } },
    GARDEN_STEEL_WALL: { flags: { solid: true } },
    GARDEN_ARCH_WALL: { flags: { solid: true } },
    GARDEN_PLANTER: { flags: { solid: true } },
    GARDEN_PARAPET: { flags: { solid: true } },
    GARDEN_PILLAR: { flags: { solid: true } },
    GARDEN_WATER_1: { flags: { water: true, solid: true } },
    STAIR_N: { flags: { stairs: true } },
    STAIR_S: { flags: { stairs: true } },
    STAIR_E: { flags: { stairs: true } },
    STAIR_W: { flags: { stairs: true } },
  },
});
putJson('tilesets/garden_hall/tiles.json', {
  GARDEN_MARBLE: ['FLAT', 'GARDEN_MARBLE', 0],
  GARDEN_MARBLE_ALT: ['FLAT', 'GARDEN_MARBLE_ALT', 0],
  GARDEN_TEAL_RING: ['FLAT', 'GARDEN_TEAL_RING', 0],
  GARDEN_LIGHT_STRIP: ['FLAT', 'GARDEN_LIGHT_STRIP', 0],
  GARDEN_STEEL_WALL: wallBlock('GARDEN_STEEL_WALL'),
  GARDEN_ARCH_WALL: wallBlock('GARDEN_ARCH_WALL'),
  GARDEN_DIR_PLINTH: ['FLAT', 'GARDEN_DIR_PLINTH', 0],
  GARDEN_QUAD_GRASS: ['FLAT', 'GARDEN_QUAD_GRASS', 0],
  GARDEN_PLANTER: ['PLANTER_PARAPET_3D', 'GARDEN_PLANTER', 0],
  GARDEN_PARAPET: ['PLANTER_PARAPET_3D', 'GARDEN_CREVICE_BORDER', 0],
  GARDEN_PILLAR: ['PILLAR_3D', 'GARDEN_STEEL_WALL', 0],
  GARDEN_BRIDGE: ['BRIDGE_DECK_3D', 'GARDEN_MARBLE', 0],
  GARDEN_CREST_TILE: ['FLAT_BLOCKED', 'GARDEN_CREST_TILE', 0],
  GARDEN_GLOW_PAD: ['FLAT', 'GARDEN_GLOW_PAD', 0],
  GARDEN_WATER_1: ['FLAT_BLOCKED', 'GARDEN_WATER_1', 0],
  GARDEN_WOOD_DECK: ['FLAT', 'GARDEN_WOOD_DECK', 0],
  STAIR_N: ['STAIR_N_3D', 'STAIR_N', 0],
  STAIR_S: ['STAIR_S_3D', 'STAIR_S', 0],
  STAIR_E: ['STAIR_E_3D', 'STAIR_E', 0],
  STAIR_W: ['STAIR_W_3D', 'STAIR_W', 0],
});

putFile(
  'textures/balamb_overworld_tiles.png',
  loadArtOrFallback('tiles/balamb_overworld_tiles.png', generateBalambOverworldAtlas)
);
putJson('tilesets/peninsula_world/geometry.json', makeStandardGeometry());
putJson('tilesets/peninsula_world/tileset.json', {
  name: 'peninsula_world',
  src: 'balamb_overworld_tiles.png',
  sheetSize: [512, 512],
  tileSize: 64,
  bgColor: [24, 58, 92],
  textures: {
    OW_GRASS: [0, 0],
    OW_GRASS_FLOWER: [1, 0],
    OW_FOREST: [2, 0],
    OW_BEACH: [3, 0],
    OW_ROAD: [4, 0],
    OW_RAIL: [5, 0],
    OW_VOLCANIC_GROUND: [6, 0],
    OW_CLIFF_SIDE: [7, 0],
    OW_OCEAN_1: [0, 1],
    OW_OCEAN_2: [1, 1],
    OW_OCEAN_3: [2, 1],
    OW_OCEAN_4: [3, 1],
    OW_TOWN_PAVING: [4, 1],
    OW_VOLCANIC_CLIFF: [5, 1],
    OW_CAVERN_MOUTH: [6, 1],
    OW_WOOD_PIER: [7, 1],
    OW_STUCCO_WALL: [0, 2],
    OW_TOWN_SUN_TILE: [1, 2],
  },
  sideTextures: {
    OW_GRASS: 'OW_CLIFF_SIDE',
    OW_GRASS_FLOWER: 'OW_CLIFF_SIDE',
    OW_FOREST: 'OW_CLIFF_SIDE',
    OW_BEACH: 'OW_CLIFF_SIDE',
    OW_ROAD: 'OW_CLIFF_SIDE',
    OW_RAIL: 'OW_CLIFF_SIDE',
    OW_TOWN_PAVING: 'OW_CLIFF_SIDE',
    OW_TOWN_SUN_TILE: 'OW_CLIFF_SIDE',
    OW_WOOD_PIER: 'OW_WOOD_PIER',
    OW_VOLCANIC_GROUND: 'OW_VOLCANIC_CLIFF',
    OW_CAVERN_MOUTH: 'OW_VOLCANIC_CLIFF',
  },
  animations: {
    OW_OCEAN_1: {
      frames: ['OW_OCEAN_1', 'OW_OCEAN_2', 'OW_OCEAN_3', 'OW_OCEAN_4'],
      fps: 4,
    },
  },
  emissive: {
    OW_CAVERN_MOUTH: 0.45,
    OW_TOWN_SUN_TILE: 0.2,
  },
  tileMetadata: {
    OW_GRASS: { flags: { solid: false } },
    OW_OCEAN_1: { flags: { water: true, solid: true } },
    OW_FOREST: { flags: { solid: false } },
    OW_WOOD_PIER: { flags: { solid: false } },
    OW_STUCCO_WALL: { flags: { solid: true } },
    OW_CLIFF_SIDE: { flags: { solid: true } },
    OW_VOLCANIC_CLIFF: { flags: { solid: true } },
  },
});
putJson('tilesets/peninsula_world/tiles.json', {
  OW_GRASS: ['FLAT', 'OW_GRASS', 0],
  OW_GRASS_FLOWER: ['FLAT', 'OW_GRASS_FLOWER', 0],
  OW_FOREST: ['FLAT', 'OW_FOREST', 0],
  OW_BEACH: ['FLAT', 'OW_BEACH', 0],
  OW_ROAD: ['FLAT', 'OW_ROAD', 0],
  OW_RAIL: ['FLAT', 'OW_RAIL', 0],
  OW_VOLCANIC_GROUND: ['FLAT', 'OW_VOLCANIC_GROUND', 0],
  OW_TOWN_PAVING: ['FLAT', 'OW_TOWN_PAVING', 0],
  OW_TOWN_SUN_TILE: ['FLAT', 'OW_TOWN_SUN_TILE', 0],
  OW_WOOD_PIER: ['FLAT', 'OW_WOOD_PIER', 0],
  OW_BRIDGE: ['BRIDGE_DECK_3D', 'OW_TOWN_PAVING', 0],
  OW_STUCCO_WALL: wallBlock('OW_STUCCO_WALL'),
  OW_VOLCANIC_CLIFF: wallBlock('OW_VOLCANIC_CLIFF'),
  OW_CLIFF_SIDE: wallBlock('OW_CLIFF_SIDE'),
  OW_CAVERN_MOUTH: ['FLAT', 'OW_CAVERN_MOUTH', 0],
  OW_OCEAN_1: ['FLAT_BLOCKED', 'OW_OCEAN_1', 0],
});

putFile(
  'textures/fire_cavern_tiles.png',
  loadArtOrFallback('tiles/fire_cavern_tiles.png', generateFireCavernAtlas)
);
putJson('tilesets/volcanic_cavern/geometry.json', makeStandardGeometry());
putJson('tilesets/volcanic_cavern/tileset.json', {
  name: 'volcanic_cavern',
  src: 'fire_cavern_tiles.png',
  sheetSize: [512, 512],
  tileSize: 64,
  bgColor: [24, 12, 12],
  textures: {
    FC_FLOOR: [0, 0],
    FC_CRACKED_MAGMA: [1, 0],
    FC_WALL: [2, 0],
    FC_CLIFF_SIDE: [3, 0],
    FC_BRIDGE: [4, 0],
    FC_DAIS: [5, 0],
    FC_VENT_1: [6, 0],
    FC_VENT_2: [7, 0],
    FC_LAVA_1: [0, 1],
    FC_LAVA_2: [1, 1],
    FC_LAVA_3: [2, 1],
    FC_LAVA_4: [3, 1],
    FC_STAIR_N: [4, 1],
    FC_STAIR_S: [5, 1],
    FC_STAIR_E: [6, 1],
    FC_STAIR_W: [7, 1],
  },
  sideTextures: {
    FC_FLOOR: 'FC_CLIFF_SIDE',
    FC_CRACKED_MAGMA: 'FC_CLIFF_SIDE',
    FC_BRIDGE: 'FC_CLIFF_SIDE',
    FC_DAIS: 'FC_CLIFF_SIDE',
    FC_STAIR_N: 'FC_CLIFF_SIDE',
    FC_STAIR_S: 'FC_CLIFF_SIDE',
    FC_STAIR_E: 'FC_CLIFF_SIDE',
    FC_STAIR_W: 'FC_CLIFF_SIDE',
  },
  animations: {
    FC_LAVA_1: { frames: ['FC_LAVA_1', 'FC_LAVA_2', 'FC_LAVA_3', 'FC_LAVA_4'], fps: 5 },
    FC_VENT_1: { frames: ['FC_VENT_1', 'FC_VENT_2'], fps: 4 },
  },
  emissive: {
    FC_LAVA_1: 0.48,
    FC_VENT_1: 0.42,
    FC_CRACKED_MAGMA: 0.22,
  },
  tileLights: {
    FC_LAVA_1: {
      color: [0.65, 0.26, 0.08],
      radius: 3.6,
      intensity: 0.45,
      flicker: { speed: 4, amount: 0.12 },
    },
    FC_VENT_1: {
      color: [0.65, 0.36, 0.12],
      radius: 3.2,
      intensity: 0.4,
      flicker: { speed: 5, amount: 0.14 },
    },
  },
  tileEmitters: {
    FC_VENT_1: { preset: 'embers', rate: 6 },
    FC_LAVA_1: { preset: 'embers', rate: 2 },
  },
  tileMetadata: {
    FC_FLOOR: { flags: { solid: false } },
    FC_BRIDGE: { flags: { solid: false } },
    FC_DAIS: { flags: { solid: false } },
    FC_WALL: { flags: { solid: true } },
    FC_PILLAR: { flags: { solid: true } },
    FC_LAVA_1: { flags: { water: true, hazard: true, solid: true } },
    FC_STAIR_N: { flags: { stairs: true } },
    FC_STAIR_S: { flags: { stairs: true } },
    FC_STAIR_E: { flags: { stairs: true } },
    FC_STAIR_W: { flags: { stairs: true } },
  },
});
putJson('tilesets/volcanic_cavern/tiles.json', {
  FC_FLOOR: ['FLAT', 'FC_FLOOR', 0],
  FC_CRACKED_MAGMA: ['FLAT', 'FC_CRACKED_MAGMA', 0],
  FC_WALL: wallBlock('FC_WALL'),
  FC_PILLAR: ['PILLAR_3D', 'FC_WALL', 0],
  FC_BRIDGE: ['BRIDGE_DECK_3D', 'FC_BRIDGE', 0],
  FC_DAIS: ['FLAT', 'FC_DAIS', 0],
  FC_VENT_1: ['FLAT_BLOCKED', 'FC_VENT_1', 0],
  FC_LAVA_1: ['FLAT_BLOCKED', 'FC_LAVA_1', 0],
  FC_STAIR_N: ['STAIR_N_3D', 'FC_STAIR_N', 0],
  FC_STAIR_S: ['STAIR_S_3D', 'FC_STAIR_S', 0],
  FC_STAIR_E: ['STAIR_E_3D', 'FC_STAIR_E', 0],
  FC_STAIR_W: ['STAIR_W_3D', 'FC_STAIR_W', 0],
});

// ---------------------------------------------------------------------------
// 4. Sprites, Portraits, & Interactive Props
// ---------------------------------------------------------------------------
/**
 * Creates grid frames.
 * @param {number} cw - Cw.
 * @param {number} ch - Ch.
 * @returns {Record<string, any>}
 */
const makeGridFrames = (cw, ch) => {
  const row = y => [
    [0, y],
    [cw, y],
    [cw * 2, y],
    [cw * 3, y],
  ];
  const s = row(0);
  const w = row(ch);
  const e = row(ch * 2);
  const n = row(ch * 3);
  return { S: s, W: w, E: e, N: n, SE: s, SW: s, NE: n, NW: n };
};

for (const id of ['squall', 'quistis', 'zell', 'selphie', 'cadet_m', 'cadet_f']) {
  putFile(
    `textures/sprites/${id}.png`,
    loadArtOrFallback(`sprites/${id}.png`, () => generateFF8CharacterSheet(id))
  );
  putFile(
    `textures/portraits/${id}.png`,
    loadArtOrFallback(`portraits/${id}.png`, () => generateFF8Portrait(id))
  );
  const frames = makeGridFrames(64, 80);
  putJson(`sprites/${id}.json`, {
    type: id === 'squall' ? 'avatar' : 'npc',
    src: `sprites/${id}.png`,
    portraitSrc: `portraits/${id}.png`,
    sheetSize: [256, 320],
    tileSize: [64, 80],
    worldSize: [1.15, 1.55],
    defaultAnimation: 'idle',
    billboard: true,
    anchor: [0.5, 0.92],
    hotspotOffset: [0.5, 0.5, 0],
    drawOffset: {
      S: [-0.08, -0.08, 0],
      W: [-0.08, -0.08, 0],
      E: [-0.08, -0.08, 0],
      N: [-0.08, -0.08, 0],
    },
    directions: { S: frames.S, W: frames.W, E: frames.E, N: frames.N },
    frames,
    animations: {
      idle: { frames: [0, 2], speed: 2, loop: true },
      walk: { frames: [0, 1, 2, 3], speed: 8, loop: true },
      attack: { frames: [1, 2, 3, 0], speed: 12, loop: false },
      skill: { frames: [2, 3, 1, 0], speed: 10, loop: false },
      hit: { frames: [3, 0], speed: 8, loop: false },
    },
  });
}

for (const catVariant of ['tuxedo', 'orange_tabby']) {
  const catId = catVariant === 'tuxedo' ? 'tuxedo_cat' : 'orange_tabby_cat';
  putFile(`textures/sprites/${catId}.png`, generateCatSpriteSheet(catVariant));
  putFile(`textures/portraits/${catId}.png`, generateCatPortrait(catVariant));
  putJson(`sprites/${catId}.json`, buildCatSpriteConfig(catVariant));
}

for (const mob of ['bite_bug', 'bomb', 'ifrit']) {
  const isBoss = mob === 'ifrit';
  const cw = isBoss ? 128 : 64;
  const ch = isBoss ? 128 : 80;
  putFile(
    `textures/sprites/${mob}.png`,
    loadArtOrFallback(`sprites/${mob}.png`, () => generateFF8MonsterSheet(mob))
  );
  if (isBoss) {
    putFile(
      `textures/portraits/${mob}.png`,
      loadArtOrFallback(`portraits/${mob}.png`, () => generateFF8Portrait(mob))
    );
  }
  const frames = makeGridFrames(cw, ch);
  putJson(`sprites/${mob}.json`, {
    type: 'npc',
    src: `sprites/${mob}.png`,
    ...(isBoss ? { portraitSrc: 'portraits/ifrit.png' } : {}),
    sheetSize: isBoss ? [512, 512] : [256, 320],
    tileSize: [cw, ch],
    worldSize: isBoss ? [2.2, 2.5] : [1.15, 1.45],
    defaultAnimation: 'idle',
    billboard: true,
    anchor: [0.5, 0.92],
    hotspotOffset: [0.5, 0.5, 0],
    drawOffset: { S: [0, 0, 0], W: [0, 0, 0], E: [0, 0, 0], N: [0, 0, 0] },
    directions: { S: frames.S, W: frames.W, E: frames.E, N: frames.N },
    frames,
    animations: {
      idle: { frames: [0, 2], speed: 3, loop: true },
      walk: { frames: [0, 1, 2, 3], speed: 7, loop: true },
      attack: { frames: [1, 2, 3, 0], speed: 11, loop: false },
      skill: { frames: [2, 3, 1, 0], speed: 9, loop: false },
      hit: { frames: [3, 0], speed: 8, loop: false },
    },
  });
}

const MID_PROP_IDS = [
  'draw_point',
  'save_point',
  'directory_kiosk',
  'zone_portal',
  'prop_bollard_lamp',
  'prop_holo_console',
  'prop_dock_crates',
  'prop_town_bench',
  'prop_cavern_brazier',
  'prop_magma_crystal',
];

for (const prop of MID_PROP_IDS) {
  putFile(
    `textures/sprites/${prop}.png`,
    loadArtOrFallback(`sprites/${prop}.png`, () => generateFF8PropSheet(prop))
  );
  const two = [
    [0, 0],
    [64, 0],
  ];
  putJson(`sprites/${prop}.json`, {
    type: 'object',
    src: `sprites/${prop}.png`,
    sheetSize: [128, 80],
    tileSize: [64, 80],
    worldSize: prop.startsWith('prop_') ? [1.05, 1.35] : [1.0, 1.3],
    defaultAnimation: 'idle',
    billboard: true,
    blocking: prop !== 'zone_portal',
    anchor: [0.5, 0.9],
    hotspotOffset: [0.5, 0.5, 0],
    drawOffset: { S: [0, 0, 0], W: [0, 0, 0], E: [0, 0, 0], N: [0, 0, 0] },
    frames: { S: two, W: two, E: two, N: two, SE: two, SW: two, NE: two, NW: two },
    animations: {
      idle: { frames: [0, 1], speed: 3, loop: true },
      opened: { frames: [1], speed: 1, loop: true },
    },
  });
}

const TALL_PROP_IDS = [
  'prop_pine_tree',
  'prop_cypress_tree',
  'prop_potted_palm',
  'prop_fountain_statue',
  'prop_streetlamp',
  'prop_harbor_boat',
];

for (const prop of TALL_PROP_IDS) {
  putFile(
    `textures/sprites/${prop}.png`,
    loadArtOrFallback(`sprites/${prop}.png`, () => generateFF8PropSheet(prop))
  );
  const two = [
    [0, 0],
    [128, 0],
  ];
  putJson(`sprites/${prop}.json`, {
    type: 'object',
    src: `sprites/${prop}.png`,
    sheetSize: [256, 128],
    tileSize: [128, 128],
    worldSize: prop === 'prop_harbor_boat' ? [2.3, 2.2] : [1.85, 2.15],
    defaultAnimation: 'idle',
    billboard: true,
    blocking: prop !== 'prop_harbor_boat',
    anchor: [0.5, 0.92],
    hotspotOffset: [0.5, 0.5, 0],
    drawOffset: { S: [0, 0, 0], W: [0, 0, 0], E: [0, 0, 0], N: [0, 0, 0] },
    frames: { S: two, W: two, E: two, N: two, SE: two, SW: two, NE: two, NW: two },
    animations: {
      idle: { frames: [0, 1], speed: 2.5, loop: true },
    },
  });
}

// ---------------------------------------------------------------------------
// 5. 3D OBJ Architectural Landmarks
// ---------------------------------------------------------------------------
const modelsList = generateFF8Models();
const importedModels = [];
for (const model of modelsList) {
  putFile(model.objPath, model.objText);
  putFile(model.mtlPath, model.mtlText);
  putFile(model.texPath, model.texPng);
  const texBase = path.basename(model.texPath);
  putFile(`textures/${texBase}`, model.texPng);
  importedModels.push(model.objPath);
}

// ---------------------------------------------------------------------------
// 6. Original FF8-Inspired Synthesized WAV BGM & SFX
// ---------------------------------------------------------------------------
putFile(
  'audio/music/bgm_balamb_garden.wav',
  encodeWav({
    durationSec: 4.0,
    renderSample: t => {
      // Gentle warm acoustic Balamb Garden arpeggio (Dmaj9 -> Bm7 -> Gmaj7 -> A)
      const chords = [
        [293.66, 369.99, 440.0, 523.25],
        [246.94, 369.99, 440.0, 493.88],
        [196.0, 293.66, 369.99, 493.88],
        [220.0, 329.63, 440.0, 493.88],
      ];
      const bar = Math.floor(t) % 4;
      const step = Math.floor((t % 1) * 4);
      const freq = chords[bar][step];
      const pad = Math.sin(2 * Math.PI * (chords[bar][0] * 0.5) * t) * 0.08;
      const pluck = Math.sin(2 * Math.PI * freq * t) * 0.16 * Math.exp(-((t * 4) % 1) * 2.8);
      return pad + pluck;
    },
  })
);

putFile(
  'audio/music/bgm_overworld.wav',
  encodeWav({
    durationSec: 4.0,
    renderSample: t => {
      // Coastal wandering motif in G major
      const notes = [392.0, 440.0, 493.88, 587.33, 523.25, 493.88, 440.0, 392.0];
      const f = notes[Math.floor(t * 2) % notes.length];
      const bass = Math.sin(2 * Math.PI * 196.0 * t) * 0.07;
      return bass + Math.sin(2 * Math.PI * f * t) * 0.15 * Math.exp(-((t * 2) % 1) * 1.6);
    },
  })
);

putFile(
  'audio/music/bgm_fire_cavern.wav',
  encodeWav({
    durationSec: 3.0,
    renderSample: t => {
      // Brooding volcanic D minor pulse + low fifth drone
      const pulse = [146.83, 146.83, 174.61, 164.81, 130.81, 146.83];
      const f = pulse[Math.floor(t * 2) % pulse.length];
      const sub = Math.sin(2 * Math.PI * 73.42 * t) * 0.11;
      const saw =
        (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(4 * Math.PI * f * t)) *
        0.13 *
        Math.exp(-((t * 4) % 1) * 3.0);
      return sub + saw;
    },
  })
);

putFile(
  'audio/music/bgm_battle.wav',
  encodeWav({
    durationSec: 2.0,
    renderSample: t => {
      // Energetic rhythmic FF8 battle ostinato
      const riff = [220.0, 220.0, 261.63, 293.66, 329.63, 293.66, 261.63, 246.94];
      const f = riff[Math.floor(t * 4) % riff.length];
      const beat = (t * 4) % 1 < 0.08 ? 0.14 : 0;
      return (
        (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(6 * Math.PI * f * t)) *
          0.16 *
          Math.exp(-((t * 4) % 1) * 2.5) +
        beat * Math.sin(2 * Math.PI * 95 * t)
      );
    },
  })
);

putFile(
  'audio/sfx/sfx_gunblade.wav',
  encodeWav({
    durationSec: 0.28,
    renderSample: t => {
      const boom = Math.sin(2 * Math.PI * (160 - t * 320) * t) * Math.exp(-t * 14);
      const ring = Math.sin(2 * Math.PI * 1380 * t) * 0.35 * Math.exp(-t * 16);
      return (boom * 0.55 + ring) * 0.7;
    },
  })
);
putFile(
  'audio/sfx/sfx_draw.wav',
  encodeWav({
    durationSec: 0.42,
    renderSample: t => {
      const freq = 420 + t * 980;
      return (
        (Math.sin(2 * Math.PI * freq * t) + 0.3 * Math.sin(4 * Math.PI * freq * t)) *
        0.28 *
        Math.exp(-t * 4)
      );
    },
  })
);
putFile(
  'audio/sfx/sfx_fire.wav',
  encodeWav({
    durationSec: 0.35,
    renderSample: t =>
      Math.sin(2 * Math.PI * (240 + Math.sin(t * 90) * 80) * t) * 0.32 * Math.exp(-t * 5.5),
  })
);
putFile(
  'audio/sfx/sfx_blizzard.wav',
  encodeWav({
    durationSec: 0.36,
    renderSample: t =>
      (Math.sin(2 * Math.PI * 1120 * t) + 0.5 * Math.sin(2 * Math.PI * 1680 * t)) *
      0.28 *
      Math.exp(-t * 6.5),
  })
);
putFile(
  'audio/sfx/sfx_thunder.wav',
  encodeWav({
    durationSec: 0.32,
    renderSample: t =>
      Math.sin(2 * Math.PI * (110 + Math.sin(t * 240) * 60) * t) * 0.4 * Math.exp(-t * 9),
  })
);
putFile(
  'audio/sfx/sfx_victory.wav',
  encodeWav({
    durationSec: 0.65,
    renderSample: t => {
      const fanfare = t < 0.14 ? 523.25 : t < 0.28 ? 659.25 : t < 0.42 ? 783.99 : 1046.5;
      return Math.sin(2 * Math.PI * fanfare * t) * 0.28 * Math.exp(-t * 2.2);
    },
  })
);
putFile(
  'audio/sfx/cat_meow_high.wav',
  encodeWav({
    durationSec: 0.36,
    renderSample: t => {
      const env =
        Math.sin(Math.min(1, t / 0.08) * Math.PI * 0.5) * Math.exp(-Math.max(0, t - 0.08) * 6.5);
      const pitch = 780 + Math.sin((t / 0.36) * Math.PI) * 320 - t * 220;
      const formant = Math.sin(2 * Math.PI * pitch * t) + 0.32 * Math.sin(4 * Math.PI * pitch * t);
      return formant * 0.24 * env;
    },
  })
);
putFile(
  'audio/sfx/cat_meow_low.wav',
  encodeWav({
    durationSec: 0.38,
    renderSample: t => {
      const env =
        Math.sin(Math.min(1, t / 0.09) * Math.PI * 0.5) * Math.exp(-Math.max(0, t - 0.09) * 5.8);
      const pitch = 520 + Math.sin((t / 0.38) * Math.PI) * 210 - t * 140;
      const formant = Math.sin(2 * Math.PI * pitch * t) + 0.38 * Math.sin(4 * Math.PI * pitch * t);
      return formant * 0.26 * env;
    },
  })
);
putFile(
  'audio/sfx/cat_purr.wav',
  encodeWav({
    durationSec: 0.55,
    renderSample: t => {
      const env = Math.sin((t / 0.55) * Math.PI);
      const rattle = 0.55 + 0.45 * Math.sin(2 * Math.PI * 26 * t);
      const tone = Math.sin(2 * Math.PI * 138 * t) + 0.4 * Math.sin(2 * Math.PI * 276 * t);
      return tone * rattle * 0.22 * env;
    },
  })
);

// ---------------------------------------------------------------------------
// 7. Maps: Balamb Garden Main Hall, Overworld, Balamb Town Harbor, Fire Cavern
// ---------------------------------------------------------------------------
/**
 * Builds balamb garden map.
 */
function buildBalambGardenMap() {
  const W = 22;
  const H = 20;
  const cells = [];
  const heights = [];
  const attrs = [];

  for (let y = 0; y < H; y += 1) {
    const cr = [];
    const hr = [];
    const ar = [];
    for (let x = 0; x < W; x += 1) {
      let tile = (x + y) % 2 === 0 ? 'GARDEN_MARBLE' : 'GARDEN_MARBLE_ALT';
      let z = 0;
      let attr = { walkable: true };

      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
        tile = x % 3 === 0 ? 'GARDEN_ARCH_WALL' : 'GARDEN_STEEL_WALL';
        z = 2;
        attr = { walkable: false };
      }

      // Northern Quad Fountain Courtyard & Overlook Deck (height 1 terrace)
      if (y >= 1 && y <= 4 && x >= 1 && x <= W - 2) {
        tile =
          x >= 8 && x <= 13
            ? 'GARDEN_MARBLE'
            : x >= 5 && x <= 16
              ? 'GARDEN_QUAD_GRASS'
              : 'GARDEN_WOOD_DECK';
        z = 1;
      }
      if ((x === 5 || x === 16) && y >= 2 && y <= 3) {
        tile = 'GARDEN_PLANTER';
        z = 1;
        attr = { walkable: false };
      }
      // Twin grand staircases ascending to North Quad deck
      if (y === 5 && x >= 9 && x <= 12) {
        tile = 'STAIR_N';
        z = 0;
      }

      // Turquoise Caustic Moat & Central Sandstone/Marble Span Bridge
      if ((y === 6 || y === 7) && x >= 1 && x <= W - 2) {
        if (x >= 9 && x <= 12) {
          tile = 'GARDEN_BRIDGE';
          z = 0;
        } else {
          tile = 'GARDEN_WATER_1';
          z = 0;
          attr = { walkable: false };
        }
      }

      // Iconic Concentric Main Hall Terracotta/Teal Ring + Radial Promenade
      const dx = x - 10.5;
      const dy = y - 11.5;
      const dist = Math.hypot(dx, dy);
      if (y >= 8 && y <= H - 2 && x >= 1 && x <= W - 2) {
        if (dist >= 3.4 && dist <= 4.4) {
          tile = 'GARDEN_TEAL_RING';
        }
        if ((x === 10 || x === 11) && y >= 8 && y <= H - 2) {
          tile = 'GARDEN_LIGHT_STRIP';
        }
        if (y === 11 && x >= 2 && x <= W - 3) {
          tile = 'GARDEN_LIGHT_STRIP';
        }
        if (dist < 1.35) {
          tile = 'GARDEN_DIR_PLINTH';
        }
      }

      // Sculpted Fluted Hall Pillars
      if ((x === 6 || x === 15) && (y === 9 || y === 15)) {
        tile = 'GARDEN_PILLAR';
        z = 0;
        attr = { walkable: false };
      }

      // Central Elevator / Bridge Crest & South Front Gate exit strip
      if ((x === 10 || x === 11) && y === 11) {
        tile = 'GARDEN_CREST_TILE';
        attr = { walkable: false };
      }
      if (x >= 9 && x <= 12 && y === H - 2) {
        tile = 'GARDEN_GLOW_PAD';
      }

      cr.push(tile);
      hr.push(z);
      ar.push(attr);
    }
    cells.push(cr);
    heights.push(hr);
    attrs.push(ar);
  }

  putJson('maps/balamb_garden/cells.json', cells);
  putJson('maps/balamb_garden/heights.json', heights);
  putJson('maps/balamb_garden/attributes.json', attrs);
  putJson('maps/balamb_garden/map.json', {
    name: 'Balamb Garden — Main Hall',
    mode: 'explore',
    tileset: 'garden_hall',
    bounds: [0, 0, W, H],
    skyboxShader: 'morning',
    audioSrc: 'audio/music/bgm_balamb_garden.wav',
    atmosphere: {
      sunDirection: [0.38, -0.46, 0.8],
      sunColor: [0.98, 0.94, 0.86],
      sunIntensity: 0.72,
      skyAmbient: [0.42, 0.48, 0.58],
      groundAmbient: [0.22, 0.24, 0.28],
      fogColor: [0.74, 0.8, 0.88],
      fogDensity: 0.08,
      fogHeightFalloff: 0.28,
    },
    lights: [
      {
        id: 'hall_dir_cyan',
        pos: [10.5, 11.5, 1.9],
        color: [0.24, 0.54, 0.62],
        attenuation: [0.85, 0.55, 0.35],
        density: 0.85,
        scatteringCoefficients: [0.03, 0.03, 0.04],
      },
      {
        id: 'hall_lamp_nw',
        pos: [8.5, 8.5, 1.5],
        color: [0.55, 0.42, 0.22],
        attenuation: [0.85, 0.55, 0.35],
        density: 0.9,
        scatteringCoefficients: [0.03, 0.02, 0.02],
      },
      {
        id: 'hall_lamp_ne',
        pos: [13.5, 8.5, 1.5],
        color: [0.55, 0.42, 0.22],
        attenuation: [0.85, 0.55, 0.35],
        density: 0.9,
        scatteringCoefficients: [0.03, 0.02, 0.02],
      },
      {
        id: 'hall_lamp_sw',
        pos: [8.5, 16.5, 1.5],
        color: [0.55, 0.42, 0.22],
        attenuation: [0.85, 0.55, 0.35],
        density: 0.9,
        scatteringCoefficients: [0.03, 0.02, 0.02],
      },
      {
        id: 'hall_lamp_se',
        pos: [13.5, 16.5, 1.5],
        color: [0.55, 0.42, 0.22],
        attenuation: [0.85, 0.55, 0.35],
        density: 0.9,
        scatteringCoefficients: [0.03, 0.02, 0.02],
      },
      {
        id: 'quad_fountain_glow',
        pos: [10.5, 2.5, 2.2],
        color: [0.24, 0.54, 0.62],
        attenuation: [0.85, 0.55, 0.35],
        density: 0.85,
        scatteringCoefficients: [0.03, 0.03, 0.04],
      },
    ],
    emitters: [
      { id: 'garden_halo_pollen', preset: 'pollen', pos: [10.5, 11.5, 2.2], rate: 5, radius: 6 },
      {
        id: 'quad_fountain_spray',
        preset: 'fountain',
        pos: [10.5, 2.5, 2.0],
        rate: 8,
        radius: 1.5,
      },
      { id: 'quad_petals', preset: 'petals', pos: [6.0, 2.5, 2.4], rate: 5, radius: 5 },
    ],
    objects: [
      {
        id: 'garden_ring_3d',
        type: 'garden_directory_ring',
        pos: [10.5, 11.5, 0.05],
        useScale: [1.35, 1.35, 1.35],
      },
      { id: 'quad_pine_w', type: 'world_pine', pos: [3.2, 2.2, 1.0], useScale: [0.85, 0.85, 0.85] },
      {
        id: 'quad_pine_e',
        type: 'world_pine',
        pos: [18.2, 2.2, 1.0],
        useScale: [0.85, 0.85, 0.85],
      },
    ],
    sprites: [
      { id: 'avatar', type: 'squall', pos: [10, 15, 0], facing: 'N' },
      {
        id: 'quistis',
        type: 'quistis',
        pos: [11, 9, 0],
        facing: 'S',
        cutscene: 'cutscenes/garden_morning.pxc',
        scripts: { onInteract: 'sprite/quistis_brief' },
      },
      {
        id: 'zell',
        type: 'zell',
        pos: [5, 12, 0],
        facing: 'E',
        scripts: { onInteract: 'sprite/zell_banter' },
      },
      {
        id: 'selphie',
        type: 'selphie',
        pos: [16, 12, 0],
        facing: 'W',
        scripts: { onInteract: 'sprite/selphie_tour' },
      },
      {
        id: 'cadet_m',
        type: 'cadet_m',
        pos: [4, 9, 0],
        facing: 'S',
        scripts: { onInteract: 'sprite/triple_triad' },
      },
      {
        id: 'cadet_f',
        type: 'cadet_f',
        pos: [12, 4, 1],
        facing: 'S',
        scripts: { onInteract: 'sprite/cadet_junction' },
      },
      {
        id: 'tuxedo_cat',
        type: 'tuxedo_cat',
        pos: [8, 13, 0],
        facing: 'E',
        scripts: { onInteract: 'sprite/tuxedo_cat_interact' },
      },
      {
        id: 'orange_tabby_cat',
        type: 'orange_tabby_cat',
        pos: [13, 13, 0],
        facing: 'W',
        scripts: { onInteract: 'sprite/orange_tabby_cat_interact' },
      },
      {
        id: 'draw_cure',
        type: 'draw_point',
        pos: [7, 3, 1],
        facing: 'S',
        scripts: { onInteract: 'sprite/draw_cure' },
      },
      {
        id: 'save_garden',
        type: 'save_point',
        pos: [14, 3, 1],
        facing: 'S',
        scripts: { onInteract: 'sprite/save_heal' },
      },
      {
        id: 'dir_kiosk',
        type: 'directory_kiosk',
        pos: [10, 12, 0],
        facing: 'S',
        scripts: { onInteract: 'sprite/directory_kiosk' },
      },
      {
        id: 'exit_to_overworld',
        type: 'zone_portal',
        pos: [10, 18, 0],
        facing: 'S',
        zones: ['balamb_overworld'],
        targetPortal: 'portal_garden',
        targetFacing: 'E',
        transition: { effect: 'fade', duration: 500 },
        scripts: { onInteract: 'sprite/to_overworld' },
      },
      { id: 'garden_fountain', type: 'prop_fountain_statue', pos: [10, 2, 1], facing: 'S' },
      { id: 'palm_w', type: 'prop_potted_palm', pos: [4, 2, 1], facing: 'S' },
      { id: 'palm_e', type: 'prop_potted_palm', pos: [17, 2, 1], facing: 'S' },
      { id: 'lamp_nw', type: 'prop_bollard_lamp', pos: [8, 8, 0], facing: 'S' },
      { id: 'lamp_ne', type: 'prop_bollard_lamp', pos: [13, 8, 0], facing: 'S' },
      { id: 'lamp_sw', type: 'prop_bollard_lamp', pos: [8, 16, 0], facing: 'S' },
      { id: 'lamp_se', type: 'prop_bollard_lamp', pos: [13, 16, 0], facing: 'S' },
      { id: 'console_sw', type: 'prop_holo_console', pos: [4, 16, 0], facing: 'E' },
      { id: 'console_se', type: 'prop_holo_console', pos: [17, 16, 0], facing: 'W' },
    ],
    scripts: [{ id: 'garden_load', trigger: 'zone/balamb_garden_load' }],
  });
}

/**
 * Builds balamb overworld map.
 */
function buildBalambOverworldMap() {
  const W = 24;
  const H = 18;
  const cells = [];
  const heights = [];
  const attrs = [];

  for (let y = 0; y < H; y += 1) {
    const cr = [];
    const hr = [];
    const ar = [];
    for (let x = 0; x < W; x += 1) {
      let tile = (x + y * 2) % 5 === 0 ? 'OW_GRASS_FLOWER' : 'OW_GRASS';
      let z = 0;
      let attr = { walkable: true };

      // Coastal ocean border & Aegean cove
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1 || (x <= 5 && y >= 12)) {
        tile = 'OW_OCEAN_1';
        z = 0;
        attr = { walkable: false };
      } else if ((x <= 6 && y === 11) || (x === 6 && y >= 11 && y <= 16)) {
        tile = 'OW_BEACH';
      }

      // Balamb Town bay paving (SW)
      if (x >= 2 && x <= 5 && y >= 9 && y <= 10) {
        tile = 'OW_TOWN_PAVING';
      }
      // Balamb Forest (North Center)
      if (x >= 8 && x <= 15 && y >= 2 && y <= 6) {
        tile = 'OW_FOREST';
      }
      // Highway & Rail running East toward Fire Cavern foothills
      if (y === 9 && x >= 5 && x <= 17) {
        tile = 'OW_ROAD';
      }
      if (y === 10 && x >= 6 && x <= 17) {
        tile = 'OW_RAIL';
      }
      // Eastern volcanic canyon & cliff approach
      if (x >= 18 && x <= 22 && y >= 2 && y <= 15) {
        tile = 'OW_VOLCANIC_GROUND';
        z = 1;
        if (x === 18 && y >= 3 && y <= 14 && y !== 9) {
          tile = 'OW_VOLCANIC_CLIFF';
          z = 2;
          attr = { walkable: false };
        }
      }
      if (x === 18 && y === 9) {
        tile = 'OW_VOLCANIC_GROUND';
        z = 0;
      }
      if (x === 21 && y === 6) {
        tile = 'OW_CAVERN_MOUTH';
        z = 1;
      }

      cr.push(tile);
      hr.push(z);
      ar.push(attr);
    }
    cells.push(cr);
    heights.push(hr);
    attrs.push(ar);
  }

  putJson('maps/balamb_overworld/cells.json', cells);
  putJson('maps/balamb_overworld/heights.json', heights);
  putJson('maps/balamb_overworld/attributes.json', attrs);
  putJson('maps/balamb_overworld/map.json', {
    name: 'Balamb Peninsula — Overworld',
    mode: 'explore',
    tileset: 'peninsula_world',
    bounds: [0, 0, W, H],
    skyboxShader: 'morning',
    audioSrc: 'audio/music/bgm_overworld.wav',
    atmosphere: {
      sunDirection: [0.5, -0.45, 0.74],
      sunColor: [0.98, 0.94, 0.84],
      sunIntensity: 0.78,
      skyAmbient: [0.42, 0.54, 0.72],
      groundAmbient: [0.22, 0.28, 0.2],
      fogColor: [0.72, 0.82, 0.92],
      fogDensity: 0.09,
      fogHeightFalloff: 0.24,
    },
    lights: [
      {
        id: 'ow_garden_halo',
        pos: [4.2, 3.2, 1.8],
        color: [0.26, 0.56, 0.65],
        attenuation: [0.85, 0.55, 0.35],
        density: 0.85,
        scatteringCoefficients: [0.03, 0.03, 0.04],
      },
      {
        id: 'ow_town_glow',
        pos: [3.4, 9.5, 1.5],
        color: [0.58, 0.46, 0.24],
        attenuation: [0.85, 0.55, 0.35],
        density: 0.85,
        scatteringCoefficients: [0.03, 0.02, 0.02],
      },
      {
        id: 'ow_cavern_glow',
        pos: [21.0, 5.4, 1.8],
        color: [0.62, 0.28, 0.1],
        attenuation: [0.85, 0.55, 0.35],
        density: 0.9,
        scatteringCoefficients: [0.03, 0.02, 0.01],
      },
    ],
    objects: [
      {
        id: 'garden_ext_landmark',
        type: 'balamb_garden_ext',
        pos: [4.2, 3.2, 0.05],
        useScale: [1.4, 1.4, 1.4],
      },
      {
        id: 'balamb_town_landmark',
        type: 'balamb_town_ext',
        pos: [3.2, 9.0, 0.05],
        useScale: [1.25, 1.25, 1.25],
      },
      {
        id: 'fire_cavern_landmark',
        type: 'fire_cavern_arch',
        pos: [21.0, 5.2, 1.0],
        useScale: [1.35, 1.35, 1.35],
      },
      { id: 'ow_pine_1', type: 'world_pine', pos: [10.0, 3.2, 0.0], useScale: [1.0, 1.0, 1.0] },
      { id: 'ow_pine_2', type: 'world_pine', pos: [12.5, 4.4, 0.0], useScale: [1.1, 1.1, 1.1] },
      { id: 'ow_pine_3', type: 'world_pine', pos: [14.2, 2.8, 0.0], useScale: [0.95, 0.95, 0.95] },
    ],
    sprites: [
      { id: 'avatar', type: 'squall', pos: [6, 5, 0], facing: 'E' },
      {
        id: 'quistis',
        type: 'quistis',
        pos: [7, 6, 0],
        facing: 'S',
        scripts: { onInteract: 'sprite/quistis_brief' },
      },
      {
        id: 'draw_thunder',
        type: 'draw_point',
        pos: [12, 5, 0],
        facing: 'S',
        scripts: { onInteract: 'sprite/draw_thunder' },
      },
      {
        id: 'bite_bug_patrol',
        type: 'bite_bug',
        pos: [13, 9, 0],
        facing: 'W',
        faction: 'enemy',
        scripts: { onInteract: 'sprite/ow_skirmish' },
      },
      {
        id: 'portal_garden',
        type: 'zone_portal',
        pos: [5, 5, 0],
        facing: 'S',
        zones: ['balamb_garden'],
        targetPortal: 'exit_to_overworld',
        targetFacing: 'N',
        transition: { effect: 'fade', duration: 500 },
        scripts: { onInteract: 'sprite/to_garden' },
      },
      {
        id: 'portal_town',
        type: 'zone_portal',
        pos: [4, 10, 0],
        facing: 'N',
        zones: ['balamb_town'],
        targetPortal: 'portal_town_exit',
        targetFacing: 'S',
        transition: { effect: 'cross', duration: 500 },
        scripts: { onInteract: 'sprite/to_balamb_town' },
      },
      {
        id: 'portal_cavern',
        type: 'zone_portal',
        pos: [20, 6, 1],
        facing: 'W',
        zones: ['fire_cavern'],
        targetPortal: 'portal_cavern_exit',
        targetFacing: 'E',
        transition: { effect: 'swirl', duration: 600 },
        scripts: { onInteract: 'sprite/to_fire_cavern' },
      },
      { id: 'ow_pine_bb_1', type: 'prop_pine_tree', pos: [9, 3, 0], facing: 'S' },
      { id: 'ow_cypress_bb_1', type: 'prop_cypress_tree', pos: [7, 4, 0], facing: 'S' },
      { id: 'ow_cypress_bb_2', type: 'prop_cypress_tree', pos: [15, 5, 0], facing: 'S' },
      { id: 'ow_harbor_skiff', type: 'prop_harbor_boat', pos: [3, 14, 0], facing: 'S' },
    ],
    scripts: [{ id: 'overworld_load', trigger: 'zone/overworld_load' }],
  });
}

/**
 * Builds balamb town map.
 */
function buildBalambTownMap() {
  const W = 20;
  const H = 16;
  const cells = [];
  const heights = [];
  const attrs = [];

  for (let y = 0; y < H; y += 1) {
    const cr = [];
    const hr = [];
    const ar = [];
    for (let x = 0; x < W; x += 1) {
      let tile = 'OW_TOWN_PAVING';
      let z = 0;
      let attr = { walkable: true };

      // Whitewashed Mediterranean stucco buildings flanking North & West terrace
      if (y <= 2 || x <= 1 || x === W - 1) {
        tile = 'OW_STUCCO_WALL';
        z = 2;
        attr = { walkable: false };
      }

      // Iconic cobalt & golden sun-star mosaic center in Balamb Town Square
      if (x >= 8 && x <= 11 && y >= 5 && y <= 7) {
        tile = 'OW_TOWN_SUN_TILE';
      }

      // Southern seaside beach embankment & Balamb Harbor Ocean Cove
      if (y === 10 && x >= 2 && x <= W - 2) {
        tile = 'OW_BEACH';
      }
      if (y >= 11) {
        tile = 'OW_OCEAN_1';
        z = 0;
        attr = { walkable: false };
      }

      // Raised Timber Harbor Pier jutting into the cove
      if (x >= 7 && x <= 11 && y >= 10 && y <= 13) {
        tile = 'OW_WOOD_PIER';
        z = 0;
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

  putJson('maps/balamb_town/cells.json', cells);
  putJson('maps/balamb_town/heights.json', heights);
  putJson('maps/balamb_town/attributes.json', attrs);
  putJson('maps/balamb_town/map.json', {
    name: 'Balamb Town — Harbor & Plaza',
    mode: 'explore',
    tileset: 'peninsula_world',
    bounds: [0, 0, W, H],
    skyboxShader: 'sunset',
    audioSrc: 'audio/music/bgm_overworld.wav',
    atmosphere: {
      sunDirection: [0.46, -0.38, 0.78],
      sunColor: [0.98, 0.8, 0.56],
      sunIntensity: 0.78,
      skyAmbient: [0.42, 0.46, 0.64],
      groundAmbient: [0.24, 0.22, 0.2],
      fogColor: [0.78, 0.7, 0.64],
      fogDensity: 0.09,
      fogHeightFalloff: 0.26,
    },
    lights: [
      {
        id: 'town_lamp_nw',
        pos: [5.5, 4.5, 1.8],
        color: [0.6, 0.46, 0.24],
        attenuation: [0.85, 0.55, 0.35],
        density: 0.85,
        scatteringCoefficients: [0.03, 0.02, 0.02],
      },
      {
        id: 'town_lamp_ne',
        pos: [14.5, 4.5, 1.8],
        color: [0.6, 0.46, 0.24],
        attenuation: [0.85, 0.55, 0.35],
        density: 0.85,
        scatteringCoefficients: [0.03, 0.02, 0.02],
      },
      {
        id: 'town_lamp_sw',
        pos: [6.5, 9.5, 1.8],
        color: [0.6, 0.46, 0.24],
        attenuation: [0.85, 0.55, 0.35],
        density: 0.85,
        scatteringCoefficients: [0.03, 0.02, 0.02],
      },
      {
        id: 'town_lamp_se',
        pos: [12.5, 9.5, 1.8],
        color: [0.6, 0.46, 0.24],
        attenuation: [0.85, 0.55, 0.35],
        density: 0.85,
        scatteringCoefficients: [0.03, 0.02, 0.02],
      },
      {
        id: 'town_ship_glow',
        pos: [14.8, 12.6, 1.6],
        color: [0.62, 0.46, 0.24],
        attenuation: [0.85, 0.55, 0.35],
        density: 0.85,
        scatteringCoefficients: [0.03, 0.02, 0.02],
      },
    ],
    emitters: [
      { id: 'harbor_fireflies', preset: 'fireflies', pos: [9.5, 8.5, 1.6], rate: 5, radius: 6 },
      { id: 'harbor_spray', preset: 'water', pos: [10.0, 13.5, 0.8], rate: 4, radius: 4 },
    ],
    objects: [
      {
        id: 'town_hotel_building',
        type: 'balamb_town_ext',
        pos: [4.2, 2.2, 0.05],
        useScale: [1.3, 1.3, 1.3],
      },
      {
        id: 'harbor_caravel',
        type: 'balamb_harbor_ship',
        pos: [14.8, 12.8, 0.05],
        useScale: [1.6, 1.6, 1.6],
      },
    ],
    sprites: [
      { id: 'avatar', type: 'squall', pos: [9, 5, 0], facing: 'S' },
      {
        id: 'harbor_triad',
        type: 'cadet_m',
        pos: [9, 11, 0],
        facing: 'N',
        scripts: { onInteract: 'sprite/harbor_triad' },
      },
      {
        id: 'town_host',
        type: 'cadet_f',
        pos: [6, 6, 0],
        facing: 'E',
        scripts: { onInteract: 'sprite/town_innkeeper' },
      },
      {
        id: 'draw_town',
        type: 'draw_point',
        pos: [15, 7, 0],
        facing: 'S',
        scripts: { onInteract: 'sprite/draw_cure' },
      },
      {
        id: 'save_town',
        type: 'save_point',
        pos: [4, 8, 0],
        facing: 'E',
        scripts: { onInteract: 'sprite/save_heal' },
      },
      {
        id: 'portal_town_exit',
        type: 'zone_portal',
        pos: [9, 3, 0],
        facing: 'S',
        zones: ['balamb_overworld'],
        targetPortal: 'portal_town',
        targetFacing: 'N',
        transition: { effect: 'cross', duration: 500 },
        scripts: { onInteract: 'sprite/to_overworld' },
      },
      { id: 'streetlamp_nw', type: 'prop_streetlamp', pos: [5, 4, 0], facing: 'S' },
      { id: 'streetlamp_ne', type: 'prop_streetlamp', pos: [14, 4, 0], facing: 'S' },
      { id: 'streetlamp_sw', type: 'prop_streetlamp', pos: [6, 9, 0], facing: 'S' },
      { id: 'streetlamp_se', type: 'prop_streetlamp', pos: [12, 9, 0], facing: 'S' },
      { id: 'town_bench_w', type: 'prop_town_bench', pos: [7, 4, 0], facing: 'S' },
      { id: 'town_bench_e', type: 'prop_town_bench', pos: [12, 4, 0], facing: 'S' },
      { id: 'town_cypress_w', type: 'prop_cypress_tree', pos: [3, 4, 0], facing: 'S' },
      { id: 'town_cypress_e', type: 'prop_cypress_tree', pos: [17, 4, 0], facing: 'S' },
      { id: 'pier_crates_1', type: 'prop_dock_crates', pos: [7, 12, 0], facing: 'S' },
      { id: 'pier_crates_2', type: 'prop_dock_crates', pos: [11, 11, 0], facing: 'S' },
      { id: 'cove_boat_1', type: 'prop_harbor_boat', pos: [4, 13, 0], facing: 'S' },
      { id: 'cove_boat_2', type: 'prop_harbor_boat', pos: [10, 14, 0], facing: 'S' },
    ],
    scripts: [{ id: 'town_load', trigger: 'zone/balamb_town_load' }],
  });
}

/**
 * Builds fire cavern map.
 */
function buildFireCavernMap() {
  const W = 20;
  const H = 16;
  const cells = [];
  const heights = [];
  const attrs = [];

  for (let y = 0; y < H; y += 1) {
    const cr = [];
    const hr = [];
    const ar = [];
    for (let x = 0; x < W; x += 1) {
      let tile = (x + y) % 4 === 0 ? 'FC_CRACKED_MAGMA' : 'FC_FLOOR';
      let z = 0;
      let attr = { walkable: true };

      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
        tile = 'FC_WALL';
        z = 2;
        attr = { walkable: false };
      }

      // Magma lakes cut through central cavern
      if (x >= 6 && x <= 12 && (y <= 5 || y >= 9)) {
        tile = 'FC_LAVA_1';
        z = 0;
        attr = { walkable: false };
      }
      // Narrow basalt bridges over magma
      if (y >= 6 && y <= 8 && x >= 6 && x <= 12) {
        tile = 'FC_BRIDGE';
        z = 0;
      }
      // Basalt Spire Pillars flanking approach & sanctum
      if ((x === 5 && (y === 5 || y === 9)) || (x === 15 && (y === 3 || y === 12))) {
        tile = 'FC_PILLAR';
        z = x >= 14 ? 1 : 0;
        attr = { walkable: false };
      }
      // Thermal vents on corners
      if ((x === 3 && y === 2) || (x === 3 && y === 13)) {
        tile = 'FC_VENT_1';
        z = 0;
        attr = { walkable: false };
      }
      // Ifrit's elevated volcanic sanctum dais (East side)
      if (x >= 14 && x <= 18 && y >= 4 && y <= 11) {
        tile = 'FC_DAIS';
        z = 1;
      }
      if (x === 13 && y >= 6 && y <= 8) {
        tile = 'FC_STAIR_E';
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

  putJson('maps/fire_cavern/cells.json', cells);
  putJson('maps/fire_cavern/heights.json', heights);
  putJson('maps/fire_cavern/attributes.json', attrs);
  putJson('maps/fire_cavern/map.json', {
    name: 'Fire Cavern — GF Ifrit Sanctum',
    mode: 'explore',
    tileset: 'volcanic_cavern',
    bounds: [0, 0, W, H],
    skyboxShader: 'night',
    audioSrc: 'audio/music/bgm_fire_cavern.wav',
    atmosphere: {
      sunDirection: [0.35, -0.5, 0.72],
      sunColor: [0.96, 0.56, 0.34],
      sunIntensity: 0.76,
      skyAmbient: [0.32, 0.16, 0.14],
      groundAmbient: [0.24, 0.09, 0.07],
      fogColor: [0.24, 0.09, 0.07],
      fogDensity: 0.18,
      fogHeightFalloff: 0.25,
    },
    lights: [
      {
        id: 'fc_brazier_nw',
        pos: [3.5, 5.5, 1.4],
        color: [0.65, 0.34, 0.1],
        attenuation: [0.85, 0.55, 0.35],
        density: 0.9,
        scatteringCoefficients: [0.04, 0.02, 0.01],
        flicker: { speed: 0.16, amount: 0.14 },
      },
      {
        id: 'fc_brazier_sw',
        pos: [3.5, 10.5, 1.4],
        color: [0.65, 0.34, 0.1],
        attenuation: [0.85, 0.55, 0.35],
        density: 0.9,
        scatteringCoefficients: [0.04, 0.02, 0.01],
        flicker: { speed: 0.16, amount: 0.14 },
      },
      {
        id: 'fc_magma_center',
        pos: [9.0, 7.5, 1.2],
        color: [0.65, 0.26, 0.08],
        attenuation: [0.85, 0.55, 0.35],
        density: 0.9,
        scatteringCoefficients: [0.04, 0.02, 0.01],
        flicker: { speed: 0.12, amount: 0.12 },
      },
      {
        id: 'fc_dais_nw',
        pos: [14.5, 4.5, 2.2],
        color: [0.65, 0.36, 0.12],
        attenuation: [0.85, 0.55, 0.35],
        density: 0.9,
        scatteringCoefficients: [0.04, 0.02, 0.01],
        flicker: { speed: 0.15, amount: 0.13 },
      },
      {
        id: 'fc_ifrit_aura',
        pos: [16.5, 7.5, 2.4],
        color: [0.65, 0.28, 0.08],
        attenuation: [0.85, 0.55, 0.35],
        density: 0.9,
        scatteringCoefficients: [0.04, 0.02, 0.01],
        flicker: { speed: 0.18, amount: 0.16 },
      },
    ],
    emitters: [
      { id: 'cavern_embers_1', preset: 'embers', pos: [9.0, 7.0, 1.4], rate: 8, radius: 6 },
      { id: 'cavern_embers_2', preset: 'embers', pos: [16.0, 7.5, 2.2], rate: 9, radius: 4 },
    ],
    objects: [
      {
        id: 'cavern_inner_arch',
        type: 'fire_cavern_arch',
        pos: [1.5, 7.0, 0.0],
        useScale: [1.15, 1.15, 1.15],
      },
    ],
    sprites: [
      { id: 'avatar', type: 'squall', pos: [2, 7, 0], facing: 'E' },
      {
        id: 'draw_blizzard',
        type: 'draw_point',
        pos: [4, 3, 0],
        facing: 'S',
        scripts: { onInteract: 'sprite/draw_blizzard' },
      },
      {
        id: 'save_cavern',
        type: 'save_point',
        pos: [4, 11, 0],
        facing: 'N',
        scripts: { onInteract: 'sprite/save_heal' },
      },
      {
        id: 'bomb_guard',
        type: 'bomb',
        pos: [9, 7, 0],
        facing: 'W',
        faction: 'enemy',
        scripts: { onInteract: 'sprite/cavern_bomb' },
      },
      {
        id: 'ifrit',
        type: 'ifrit',
        pos: [16, 7, 1],
        facing: 'W',
        faction: 'enemy',
        cutscene: 'cutscenes/ifrit_challenge.pxc',
        scripts: { onInteract: 'sprite/ifrit_duel' },
      },
      {
        id: 'portal_cavern_exit',
        type: 'zone_portal',
        pos: [1, 7, 0],
        facing: 'E',
        zones: ['balamb_overworld'],
        targetPortal: 'portal_cavern',
        targetFacing: 'W',
        transition: { effect: 'swirl', duration: 600 },
        scripts: { onInteract: 'sprite/to_overworld' },
      },
      { id: 'brazier_nw', type: 'prop_cavern_brazier', pos: [3, 5, 0], facing: 'S' },
      { id: 'brazier_sw', type: 'prop_cavern_brazier', pos: [3, 10, 0], facing: 'N' },
      { id: 'brazier_dais_n', type: 'prop_cavern_brazier', pos: [14, 4, 1], facing: 'W' },
      { id: 'brazier_dais_s', type: 'prop_cavern_brazier', pos: [14, 11, 1], facing: 'W' },
      { id: 'crystal_w', type: 'prop_magma_crystal', pos: [5, 3, 0], facing: 'S' },
      { id: 'crystal_ne', type: 'prop_magma_crystal', pos: [17, 4, 1], facing: 'W' },
      { id: 'crystal_se', type: 'prop_magma_crystal', pos: [17, 11, 1], facing: 'W' },
    ],
    scripts: [{ id: 'cavern_load', trigger: 'zone/fire_cavern_load' }],
  });
}

buildBalambGardenMap();
buildBalambOverworldMap();
buildBalambTownMap();
buildFireCavernMap();

// ---------------------------------------------------------------------------
// 8. Editor-Linked Characters, RPG Database, VFX & Cutscenes
// ---------------------------------------------------------------------------
putJson('data/classes.json', [
  {
    id: 'seed_gunblade',
    name: 'SeeD Specialist',
    hpBase: 480,
    mpBase: 80,
    atk: 34,
    def: 18,
    spd: 14,
  },
  {
    id: 'seed_instructor',
    name: 'Garden Instructor',
    hpBase: 420,
    mpBase: 120,
    atk: 24,
    def: 16,
    spd: 15,
  },
  { id: 'seed_brawler', name: 'Martial Cadet', hpBase: 510, mpBase: 60, atk: 32, def: 20, spd: 16 },
  {
    id: 'garden_committee',
    name: 'Festival Cadet',
    hpBase: 390,
    mpBase: 110,
    atk: 22,
    def: 15,
    spd: 17,
  },
]);

putJson('data/skills.json', [
  {
    id: 'renzokuken',
    name: 'Renzokuken',
    mpCost: 0,
    power: 2.2,
    type: 'physical',
    vfxScript: 'vfx/renzokuken.vfx.json',
    cutawayScript: 'cutscenes/vfx_renzokuken.pxc',
  },
  {
    id: 'blizzard',
    name: 'Blizzard',
    mpCost: 8,
    power: 1.65,
    element: 'ice',
    vfxScript: 'vfx/diamond_dust.vfx.json',
  },
  {
    id: 'fire',
    name: 'Fire',
    mpCost: 8,
    power: 1.5,
    element: 'fire',
    vfxScript: 'vfx/hellfire.vfx.json',
  },
  { id: 'thunder', name: 'Thunder', mpCost: 8, power: 1.55, element: 'lightning' },
  { id: 'cure', name: 'Cure', mpCost: 6, power: 1.8, type: 'heal' },
  {
    id: 'gf_shiva',
    name: 'GF Shiva — Diamond Dust',
    mpCost: 18,
    power: 2.75,
    element: 'ice',
    vfxScript: 'vfx/diamond_dust.vfx.json',
    cutawayScript: 'cutscenes/vfx_diamond_dust.pxc',
  },
  {
    id: 'gf_ifrit',
    name: 'GF Ifrit — Hellfire',
    mpCost: 20,
    power: 2.9,
    element: 'fire',
    vfxScript: 'vfx/hellfire.vfx.json',
    cutawayScript: 'cutscenes/vfx_hellfire.pxc',
  },
]);

putJson('data/items.json', [
  { id: 'potion', name: 'Potion', type: 'consumable', healHp: 200, price: 100 },
  { id: 'hi_potion', name: 'Hi-Potion', type: 'consumable', healHp: 500, price: 500 },
  { id: 'phoenix_down', name: 'Phoenix Down', type: 'consumable', revive: true, price: 500 },
  { id: 'lionheart_emblem', name: 'Lionheart Emblem', type: 'accessory', atkBonus: 12 },
]);

putJson('data/statuses.json', [
  { id: 'junction_ice', name: 'Elem-Atk Ice', color: '#38bdf8' },
  { id: 'junction_fire', name: 'Elem-Def Fire', color: '#fb923c' },
  { id: 'seed_rank_a', name: 'SeeD Candidate', color: '#facc15' },
]);

putJson('data/outfits.json', [
  { id: 'seed_cadet_coat', name: 'Balamb SeeD Jacket', sprite: 'sprites/squall.json' },
  { id: 'garden_uniform', name: 'Garden Cadet Uniform', sprite: 'sprites/zell.json' },
  { id: 'instructor_attire', name: 'SeeD Instructor Coat', sprite: 'sprites/quistis.json' },
]);

putJson('data/stages.json', [
  { id: 'balamb_garden', name: 'Balamb Garden Main Hall', mapId: 'balamb_garden' },
  { id: 'balamb_overworld', name: 'Balamb Peninsula Overworld', mapId: 'balamb_overworld' },
  { id: 'balamb_town', name: 'Balamb Town Harbor & Plaza', mapId: 'balamb_town' },
  { id: 'fire_cavern', name: 'Fire Cavern Sanctum', mapId: 'fire_cavern' },
]);

for (const c of [
  {
    id: 'squall',
    name: 'Squall Leonhart',
    classId: 'seed_gunblade',
    outfitId: 'seed_cadet_coat',
    sprite: 'sprites/squall.json',
    portraitSrc: 'textures/portraits/squall.png',
    skills: ['renzokuken', 'blizzard', 'cure', 'gf_shiva'],
  },
  {
    id: 'quistis',
    name: 'Quistis Trepe',
    classId: 'seed_instructor',
    outfitId: 'instructor_attire',
    sprite: 'sprites/quistis.json',
    portraitSrc: 'textures/portraits/quistis.png',
    skills: ['thunder', 'cure', 'gf_shiva'],
  },
  {
    id: 'zell',
    name: 'Zell Dincht',
    classId: 'seed_brawler',
    outfitId: 'garden_uniform',
    sprite: 'sprites/zell.json',
    portraitSrc: 'textures/portraits/zell.png',
    skills: ['fire', 'cure'],
  },
  {
    id: 'selphie',
    name: 'Selphie Tilmitt',
    classId: 'garden_committee',
    outfitId: 'garden_uniform',
    sprite: 'sprites/selphie.json',
    portraitSrc: 'textures/portraits/selphie.png',
    skills: ['cure', 'thunder'],
  },
]) {
  putJson(`characters/${c.id}.json`, c);
}

putJson('vfx/renzokuken.vfx.json', {
  id: 'renzokuken',
  name: 'Gunblade Trigger & Renzokuken',
  sprite: 'sprites/squall.json',
  cutawayScript: 'cutscenes/vfx_renzokuken.pxc',
  color: '#38bdf8',
  particles: 44,
  durationMs: 900,
});
putJson('vfx/diamond_dust.vfx.json', {
  id: 'diamond_dust',
  name: 'GF Shiva — Diamond Dust',
  sprite: 'sprites/quistis.json',
  cutawayScript: 'cutscenes/vfx_diamond_dust.pxc',
  color: '#93c5fd',
  particles: 60,
  durationMs: 1200,
});
putJson('vfx/hellfire.vfx.json', {
  id: 'hellfire',
  name: 'GF Ifrit — Hellfire',
  sprite: 'sprites/ifrit.json',
  cutawayScript: 'cutscenes/vfx_hellfire.pxc',
  color: '#f97316',
  particles: 64,
  durationMs: 1250,
});

putFile(
  'cutscenes/garden_morning.pxc',
  `# Live In-Scene Cutscene: No background overlay — sprites walk, turn, and converse directly in Balamb Garden
@mode live
@backdrop none
@sprite quistis walk 10 13 [duration=550]
@sprite quistis face S
@sprite avatar face N
@speaker Quistis Trepe [portrait=textures/portraits/quistis.png]
Morning, Squall. Today is the Fire Cavern preliminary exam—head past the Garden gate into Balamb Peninsula and subdue the Guardian Force inside.
? Ready for the Fire Cavern. -> ready_branch
? Review Junctioning first. -> tutorial_branch
? ...Whatever. -> squall_classic
@label ready_branch
@speaker Squall Leonhart [portrait=textures/portraits/squall.png]
Let's head out. No point wasting time in the hall.
@do setFlag [name=quistis_briefed,value=true]
@goto end_brief
@label tutorial_branch
@speaker Quistis Trepe [portrait=textures/portraits/quistis.png]
Stock Blizzard from the Draw Point inside Fire Cavern, or summon GF Shiva—Ifrit is weak to Ice.
@do setFlag [name=quistis_briefed,value=true]
@goto end_brief
@label squall_classic
@speaker Squall Leonhart [portrait=textures/portraits/squall.png]
(...Whatever. Junction Shiva, Draw Blizzard along the way, and finish it cleanly.)
@do setFlag [name=quistis_briefed,value=true]
@label end_brief
@sprite quistis walk 11 9 [duration=550]
@sprite quistis face S
@end
`
);
putFile(
  'cutscenes/ifrit_challenge.pxc',
  `# Background Cutscene with Camera Shake, VFX, and Branching Dialogue
@mode backdrop
@backdrop textures/fire_cavern_arch_tex.png [fadeIn=450]
@camera shake 0.35 350
@vfx embers 16 7 2
@speaker GF Ifrit [portrait=textures/portraits/ifrit.png]
You come seeking my flame, Garden whelps? Very well—show me the cold steel of your Gunblade!
? Face Ifrit's Flame! -> engage_ifrit
? Quistis, any tactical advice? -> tactic_tip
@label tactic_tip
@speaker Quistis Trepe [portrait=textures/portraits/quistis.png]
Watch his Hellfire! Stock Blizzard from the Draw Point or summon Shiva for Diamond Dust!
@label engage_ifrit
@speaker Squall Leonhart [portrait=textures/portraits/squall.png]
Gunblade ready. Let's end this trial!
@end
`
);
putFile(
  'cutscenes/seed_pass.pxc',
  `@speaker GF Ifrit [portrait=textures/portraits/ifrit.png]
Hmph... Shiva's chill cuts deep. You have proven worthy—my flame is now yours to Junction!
@speaker Quistis Trepe [portrait=textures/portraits/quistis.png]
Congratulations, Squall! Ifrit has acknowledged you—welcome one step closer to SeeD!
@end
`
);
putFile(
  'cutscenes/vfx_renzokuken.pxc',
  `@speaker Squall Leonhart [portrait=textures/portraits/squall.png]
Gunblade Trigger — Renzokuken!
@end
`
);
putFile(
  'cutscenes/vfx_diamond_dust.pxc',
  `@speaker Quistis Trepe [portrait=textures/portraits/quistis.png]
Guardian Force Shiva — Diamond Dust!
@end
`
);
putFile(
  'cutscenes/vfx_hellfire.pxc',
  `@speaker GF Ifrit [portrait=textures/portraits/ifrit.png]
Feel the magma of the earth — HELLFIRE!
@end
`
);

// ---------------------------------------------------------------------------
// 9. Modes: explore & battle (FF8 Junction / Draw / GF / Gunblade Trigger / Triple Triad)
// ---------------------------------------------------------------------------
putJson('modes/explore/mode.json', {
  name: 'explore',
  setup: 'setup.pxs',
  update: 'update.pxs',
  mappings: {
    move_up: ['w', 'ArrowUp'],
    move_down: ['s', 'ArrowDown'],
    move_left: ['a', 'ArrowLeft'],
    move_right: ['d', 'ArrowRight'],
    interact: ['e', 'k', 'Enter', ' '],
    cam_left: ['q'],
    cam_right: ['r'],
    cam_pitch: ['c'],
    battle: ['b'],
    bind_camera: false,
    menu: ['m', 'Tab'],
    cancel: ['Escape'],
  },
});

putFile(
  'modes/explore/setup.pxs',
  `-- FF8 Balamb Garden Explore Mode Setup
FF8Local = FF8Local or {
  speed = 0.11,
  cooldown = 0,
  lastPrompt = nil,
  walkTarget = nil,
  menuOpen = false
}

local function ff8_init_flag(key, defVal)
  if pixos.get_flag(key) == nil then
    pixos.set_flag(key, defVal)
  end
end

FF8_SPRITE_SCRIPTS = {
  quistis = 'sprite/quistis_brief',
  zell = 'sprite/zell_banter',
  selphie = 'sprite/selphie_tour',
  cadet_m = 'sprite/triple_triad',
  cadet_f = 'sprite/cadet_junction',
  draw_cure = 'sprite/draw_cure',
  draw_thunder = 'sprite/draw_thunder',
  draw_blizzard = 'sprite/draw_blizzard',
  draw_town = 'sprite/draw_cure',
  save_garden = 'sprite/save_heal',
  save_town = 'sprite/save_heal',
  save_cavern = 'sprite/save_heal',
  dir_kiosk = 'sprite/directory_kiosk',
  exit_to_overworld = 'sprite/to_overworld',
  portal_garden = 'sprite/to_garden',
  portal_town = 'sprite/to_balamb_town',
  portal_town_exit = 'sprite/to_overworld',
  portal_cavern = 'sprite/to_fire_cavern',
  portal_cavern_exit = 'sprite/to_overworld',
  bite_bug_patrol = 'sprite/ow_skirmish',
  bomb_guard = 'sprite/cavern_bomb',
  ifrit = 'sprite/ifrit_duel',
  harbor_triad = 'sprite/harbor_triad',
  town_host = 'sprite/town_innkeeper',
  tuxedo_cat = 'sprite/tuxedo_cat_interact',
  orange_tabby_cat = 'sprite/orange_tabby_cat_interact'
}

pixos.register_mode('explore', {
  picker = true,
  setup = function(params)
    ff8_init_flag('ff8_hp', 520)
    ff8_init_flag('ff8_max_hp', 520)
    ff8_init_flag('ff8_mp', 80)
    ff8_init_flag('ff8_max_mp', 80)
    ff8_init_flag('ff8_blizzard', 4)
    ff8_init_flag('ff8_cure', 4)
    ff8_init_flag('ff8_thunder', 2)
    ff8_init_flag('ff8_potions', 3)
    ff8_init_flag('ff8_has_ifrit', false)
    ff8_init_flag('ff8_triad_wins', 0)
    ff8_init_flag('ff8_enemy_target', 'bomb')
    ff8_init_flag('ff8_tuxedo_friend', false)
    ff8_init_flag('ff8_tabby_friend', false)
    ff8_init_flag('ff8_tuxedo_follow', false)
    ff8_init_flag('ff8_tabby_follow', false)
    ff8_init_flag('ff8_cat_whisperer', false)

    FF8Local.cats = {
      tuxedo_cat = { timer = 1600, tx = 9, ty = 14, idx = 1, state = 'groom', followFlag = 'ff8_tuxedo_follow', home = { { 7, 13 }, { 9, 14 }, { 11, 13 }, { 8, 15 }, { 10, 12 } }, poses = { 'groom', 'idle', 'pounce', 'stretch', 'happy', 'meow', 'sleep' } },
      orange_tabby_cat = { timer = 2000, tx = 12, ty = 14, idx = 1, state = 'stretch', followFlag = 'ff8_tabby_follow', home = { { 13, 13 }, { 11, 14 }, { 14, 15 }, { 12, 12 }, { 9, 13 } }, poses = { 'stretch', 'belly_roll', 'sleep', 'groom', 'meow', 'pounce', 'idle' } }
    }

    FF8Local.menuOpen = false
    FF8Local.walkTarget = nil
    pixos.reset_hud()
    pixos.camera_hd2d_preset()
    pixos.bind_camera('avatar')
    pixos.set_effect('bloom', true, { uThreshold = 0.9, uIntensity = 0.14, uRadius = 1.4 })
    pixos.set_effect('vignette', true, { uIntensity = 0.16, uSoftness = 0.72 })
    pixos.hide_action_menu()
    return {}
  end,
  onSelect = function(zone, target, cell, selType, params)
    if FF8Local.menuOpen then return true end
    local world = pixos.get_world()
    if world and (pixos.from(world, '_pendingMessage') or pixos.from(world, '_pendingChoice')) then
      return true
    end
    if selType == 'sprite' and target then
      local sid = pixos.from(target, 'id')
      if sid and sid ~= 'avatar' then
        local trig = FF8_SPRITE_SCRIPTS[sid]
        if trig then
          FF8Local.walkTarget = nil
          pixos.run_trigger(trig)
          return true
        end
      end
      return true
    elseif selType == 'tile' and type(target) == 'number' and type(cell) == 'number' then
      local gx = cell + 0.5
      local gy = target + 0.5
      if pixos.can_walk(gx, gy, 'avatar') then
        FF8Local.walkTarget = { x = gx, y = gy }
      end
      return true
    end
    return false
  end,
  teardown = function(params)
    FF8Local.menuOpen = false
    FF8Local.walkTarget = nil
    pixos.hide_action_menu()
    pixos.hide_interaction_prompt()
  end
})
`
);

putFile(
  'modes/explore/update.pxs',
  `-- FF8 Balamb Garden Explore Update
local function ff8_flag(key, defVal)
  local v = pixos.get_flag(key)
  if v == nil then return defVal end
  return v
end

function ff8_open_field_menu()
  FF8Local.menuOpen = true
  FF8Local.walkTarget = nil
  pixos.show_action_menu({
    unit = 'SeeD Field Menu',
    items = {
      'Party & Junction Status',
      'Cast Cure (' .. tostring(ff8_flag('ff8_cure', 4)) .. ')',
      'Use Potion (' .. tostring(ff8_flag('ff8_potions', 3)) .. ')',
      'Training Battle',
      'Resume'
    }
  })
end

local function ff8_update_cats(dt, avatarPos)
  if not FF8Local.cats then return end
  for cid, cat in pairs(FF8Local.cats) do
    local cpos = pixos.get_sprite_pos(cid)
    if cpos and type(cpos[1]) == 'number' and type(cpos[2]) == 'number' then
      local follow = ff8_flag(cat.followFlag, false)
      if follow and avatarPos then
        local fx = avatarPos[1] - cpos[1]
        local fy = avatarPos[2] - cpos[2]
        local fdist = math.sqrt(fx * fx + fy * fy)
        if fdist > 1.45 then
          local spd = fdist > 3.0 and 0.085 or 0.055
          local sx = (fx / fdist) * spd
          local sy = (fy / fdist) * spd
          if pixos.can_walk(cpos[1] + sx, cpos[2] + sy, cid) then
            pixos.move_sprite(cid, sx, sy)
            if fdist > 3.0 then pixos.play_sprite_anim(cid, 'run') end
          elseif pixos.can_walk(cpos[1] + sx, cpos[2], cid) then
            pixos.move_sprite(cid, sx, 0)
          elseif pixos.can_walk(cpos[1], cpos[2] + sy, cid) then
            pixos.move_sprite(cid, 0, sy)
          end
        else
          cat.timer = (cat.timer or 0) - dt
          if cat.timer <= 0 then
            cat.idx = (cat.idx % #cat.poses) + 1
            local nextPose = cat.poses[cat.idx]
            pixos.play_sprite_anim(cid, nextPose)
            cat.timer = 2400
          end
        end
      else
        cat.timer = (cat.timer or 0) - dt
        if cat.state == 'wander' then
          local wx = cat.tx - cpos[1]
          local wy = cat.ty - cpos[2]
          local wdist = math.sqrt(wx * wx + wy * wy)
          if wdist < 0.22 or cat.timer <= 0 then
            cat.idx = (cat.idx % #cat.poses) + 1
            cat.state = cat.poses[cat.idx]
            pixos.play_sprite_anim(cid, cat.state)
            cat.timer = 2600 + (cat.idx % 3) * 700
          else
            local sx = (wx / wdist) * 0.042
            local sy = (wy / wdist) * 0.042
            if pixos.can_walk(cpos[1] + sx, cpos[2] + sy, cid) then
              pixos.move_sprite(cid, sx, sy)
            else
              cat.state = 'idle'
              pixos.play_sprite_anim(cid, 'idle')
              cat.timer = 2000
            end
          end
        elseif cat.timer <= 0 then
          cat.idx = (cat.idx % #cat.poses) + 1
          if (cat.idx % 2) == 1 then
            local wpIdx = ((cat.idx + math.floor(cpos[1])) % #cat.home) + 1
            local wp = cat.home[wpIdx]
            cat.tx = wp[1]
            cat.ty = wp[2]
            cat.state = 'wander'
            cat.timer = 3200
          else
            cat.state = cat.poses[cat.idx]
            pixos.play_sprite_anim(cid, cat.state)
            cat.timer = 2400 + (cat.idx % 2) * 800
          end
        end
      end
    end
  end
end

return function(time, params)
  local world = pixos.get_world()
  if world and pixos.from(world, 'isPaused') then return end
  local dt = (type(time) == 'number' and time > 0 and time < 120) and time or 16.67
  if FF8Local.cooldown > 0 then
    FF8Local.cooldown = math.max(0, FF8Local.cooldown - 16.67)
  end

  if pixos.is_input_locked() or (world and (pixos.from(world, '_pendingMessage') or pixos.from(world, '_pendingChoice'))) then
    return
  end

  if pixos.is_action_pressed('cam_left') then pixos.camera_snap_yaw(-90) end
  if pixos.is_action_pressed('cam_right') then pixos.camera_snap_yaw(90) end
  if pixos.is_action_pressed('cam_pitch') then pixos.camera_cycle_pitch() end

  if pixos.is_action_pressed('menu') or (FF8Local.menuOpen and pixos.is_action_pressed('cancel')) then
    if FF8Local.menuOpen then
      FF8Local.menuOpen = false
      pixos.hide_action_menu()
    else
      ff8_open_field_menu()
    end
    return
  end

  if FF8Local.menuOpen then
    local chosen = pixos.consume_menu_action()
    if chosen then
      if chosen == 'Party & Junction Status' then
        FF8Local.menuOpen = false
        pixos.hide_action_menu()
        local gfStr = ff8_flag('ff8_has_ifrit', false) and 'Shiva + Ifrit' or 'Shiva'
        pixos.show_message(
          'Squall HP ' .. tostring(ff8_flag('ff8_hp', 520)) .. '/' .. tostring(ff8_flag('ff8_max_hp', 520)) ..
          ' | MP ' .. tostring(ff8_flag('ff8_mp', 80)) .. '/' .. tostring(ff8_flag('ff8_max_mp', 80)) ..
          ' | Junction GFs: ' .. gfStr ..
          ' | Stock: Blizzard(' .. tostring(ff8_flag('ff8_blizzard', 4)) ..
          '), Cure(' .. tostring(ff8_flag('ff8_cure', 4)) ..
          '), Thunder(' .. tostring(ff8_flag('ff8_thunder', 2)) ..
          ') | Triple Triad Wins: ' .. tostring(ff8_flag('ff8_triad_wins', 0)),
          { speaker = 'SeeD Field Menu', portrait = 'textures/portraits/squall.png' }
        )
      elseif string.find(chosen, 'Cast Cure', 1, true) then
        local cureStock = ff8_flag('ff8_cure', 4)
        local hp = ff8_flag('ff8_hp', 520)
        local maxHp = ff8_flag('ff8_max_hp', 520)
        if cureStock > 0 then
          pixos.set_flag('ff8_cure', cureStock - 1)
          hp = math.min(maxHp, hp + 220)
          pixos.set_flag('ff8_hp', hp)
          pixos.play_sfx('audio/sfx/sfx_draw.wav')
          pixos.show_banner('CURE CAST! HP ' .. tostring(hp) .. '/' .. tostring(maxHp), '#4ade80', 1400)
        else
          pixos.show_banner('No Cure spells stocked!', '#ef4444', 1200)
        end
        ff8_open_field_menu()
      elseif string.find(chosen, 'Use Potion', 1, true) then
        local potions = ff8_flag('ff8_potions', 3)
        local hp = ff8_flag('ff8_hp', 520)
        local maxHp = ff8_flag('ff8_max_hp', 520)
        if potions > 0 then
          pixos.set_flag('ff8_potions', potions - 1)
          hp = math.min(maxHp, hp + 200)
          pixos.set_flag('ff8_hp', hp)
          pixos.play_sfx('audio/sfx/sfx_draw.wav')
          pixos.show_banner('POTION! HP ' .. tostring(hp) .. '/' .. tostring(maxHp), '#4ade80', 1400)
        else
          pixos.show_banner('No Potions remaining!', '#ef4444', 1200)
        end
        ff8_open_field_menu()
      elseif chosen == 'Training Battle' then
        FF8Local.menuOpen = false
        pixos.hide_action_menu()
        local zone = world and pixos.from(world, 'currentZoneId') or 'balamb_garden'
        pixos.set_flag('ff8_enemy_target', zone == 'fire_cavern' and 'bomb' or 'bite_bug')
        pixos.set_mode('battle')
      elseif chosen == 'Resume' or chosen == '__cancel__' then
        FF8Local.menuOpen = false
        pixos.hide_action_menu()
      end
    end
    return
  end

  if pixos.is_action_pressed('battle') then
    pixos.hide_interaction_prompt()
    local zone = world and pixos.from(world, 'currentZoneId') or 'balamb_garden'
    pixos.set_flag('ff8_enemy_target', zone == 'fire_cavern' and 'bomb' or 'bite_bug')
    pixos.set_mode('battle')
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
    FF8Local.walkTarget = nil
    local rel = pixos.camera_move_relative(dx, dy)
    local rfx = (rel and pixos.from(rel, 'fx')) or dx
    local rfy = (rel and pixos.from(rel, 'fy')) or dy
    local mag = math.sqrt(rfx * rfx + rfy * rfy)
    if mag > 0.001 then
      local sx = (rfx / mag) * FF8Local.speed
      local sy = (rfy / mag) * FF8Local.speed
      if pixos.can_walk(pos[1] + sx, pos[2] + sy, 'avatar') then
        pixos.move_sprite('avatar', sx, sy)
      elseif pixos.can_walk(pos[1] + sx, pos[2], 'avatar') then
        pixos.move_sprite('avatar', sx, 0)
      elseif pixos.can_walk(pos[1], pos[2] + sy, 'avatar') then
        pixos.move_sprite('avatar', 0, sy)
      end
    end
  elseif FF8Local.walkTarget then
    local tx = FF8Local.walkTarget.x - pos[1]
    local ty = FF8Local.walkTarget.y - pos[2]
    local dist = math.sqrt(tx * tx + ty * ty)
    if dist < 0.18 then
      FF8Local.walkTarget = nil
    else
      local sx = (tx / dist) * FF8Local.speed
      local sy = (ty / dist) * FF8Local.speed
      if pixos.can_walk(pos[1] + sx, pos[2] + sy, 'avatar') then
        pixos.move_sprite('avatar', sx, sy)
      elseif pixos.can_walk(pos[1] + sx, pos[2], 'avatar') then
        pixos.move_sprite('avatar', sx, 0)
      elseif pixos.can_walk(pos[1], pos[2] + sy, 'avatar') then
        pixos.move_sprite('avatar', 0, sy)
      else
        FF8Local.walkTarget = nil
      end
    end
  end

  local zone = world and pixos.from(world, 'currentZoneId') or 'balamb_garden'
  if zone == 'balamb_garden' then
    ff8_update_cats(dt, pos)
  end
  local targets = {}
  if zone == 'balamb_garden' then
    targets = {
      { x = 11, y = 9, prompt = '[E] Speak with Instructor Quistis', script = 'sprite/quistis_brief' },
      { x = 5, y = 12, prompt = '[E] Talk to Zell', script = 'sprite/zell_banter' },
      { x = 16, y = 12, prompt = '[E] Talk to Selphie', script = 'sprite/selphie_tour' },
      { x = 4, y = 9, prompt = '[E] Challenge Cadet to Triple Triad!', script = 'sprite/triple_triad' },
      { x = 12, y = 4, prompt = '[E] Junction Tutorial Cadet', script = 'sprite/cadet_junction' },
      { x = 7, y = 3, prompt = '[E] Draw Point (Cure)', script = 'sprite/draw_cure' },
      { x = 14, y = 3, prompt = '[E] Save Point (Restore HP/MP)', script = 'sprite/save_heal' },
      { x = 10, y = 12, prompt = '[E] Garden Directory Terminal', script = 'sprite/directory_kiosk' },
      { x = 10, y = 18, prompt = '[E] Exit to Balamb Overworld', script = 'sprite/to_overworld' },
    }
    local tp = pixos.get_sprite_pos('tuxedo_cat')
    if tp and type(tp[1]) == 'number' then
      table.insert(targets, { x = tp[1], y = tp[2], prompt = '[E] Pet Midnight Tuxedo Kitty (Bella)', script = 'sprite/tuxedo_cat_interact' })
    end
    local op = pixos.get_sprite_pos('orange_tabby_cat')
    if op and type(op[1]) == 'number' then
      table.insert(targets, { x = op[1], y = op[2], prompt = '[E] Pet Marmalade Tabby Kitty (Sol)', script = 'sprite/orange_tabby_cat_interact' })
    end
  elseif zone == 'balamb_overworld' then
    targets = {
      { x = 7, y = 6, prompt = '[E] Briefing with Quistis', script = 'sprite/quistis_brief' },
      { x = 12, y = 5, prompt = '[E] Draw Point (Thunder)', script = 'sprite/draw_thunder' },
      { x = 13, y = 9, prompt = '[E] Fight Bite Bug Pack', script = 'sprite/ow_skirmish' },
      { x = 5, y = 5, prompt = '[E] Enter Balamb Garden', script = 'sprite/to_garden' },
      { x = 4, y = 10, prompt = '[E] Visit Balamb Town Harbor', script = 'sprite/to_balamb_town' },
      { x = 20, y = 6, prompt = '[E] Enter Fire Cavern (SeeD Exam)', script = 'sprite/to_fire_cavern' },
    }
  elseif zone == 'balamb_town' then
    targets = {
      { x = 9, y = 11, prompt = '[E] Harbor Triple Triad Master', script = 'sprite/harbor_triad' },
      { x = 6, y = 6, prompt = '[E] Talk to Balamb Townsfolk', script = 'sprite/town_innkeeper' },
      { x = 15, y = 7, prompt = '[E] Draw Point (Cure)', script = 'sprite/draw_cure' },
      { x = 4, y = 8, prompt = '[E] Save Point (Restore HP/MP)', script = 'sprite/save_heal' },
      { x = 9, y = 3, prompt = '[E] Return to Balamb Overworld', script = 'sprite/to_overworld' },
    }
  elseif zone == 'fire_cavern' then
    targets = {
      { x = 4, y = 3, prompt = '[E] Draw Point (Blizzard)', script = 'sprite/draw_blizzard' },
      { x = 4, y = 11, prompt = '[E] Save Point (Restore HP/MP)', script = 'sprite/save_heal' },
      { x = 9, y = 7, prompt = '[E] Engage Cavern Bomb', script = 'sprite/cavern_bomb' },
      { x = 16, y = 7, prompt = '[E] Challenge Guardian Force Ifrit!', script = 'sprite/ifrit_duel' },
      { x = 1, y = 7, prompt = '[E] Return to Balamb Overworld', script = 'sprite/to_overworld' },
    }
  end

  local near = nil
  local bestDist = 2.1
  for _, t in ipairs(targets) do
    local d = math.sqrt((pos[1] - t.x) ^ 2 + (pos[2] - t.y) ^ 2)
    if d < bestDist then
      bestDist = d
      near = t
    end
  end

  if near then
    if FF8Local.lastPrompt ~= near.prompt then
      pixos.show_interaction_prompt(near.prompt)
      FF8Local.lastPrompt = near.prompt
    end
    if FF8Local.cooldown <= 0 and pixos.is_action_pressed('interact') then
      FF8Local.cooldown = 380
      pixos.run_trigger(near.script)
    end
  elseif FF8Local.lastPrompt then
    pixos.hide_interaction_prompt()
    FF8Local.lastPrompt = nil
  end
end
`
);

putFile(
  'modes/explore/teardown.pxs',
  `FF8Local.menuOpen = false
FF8Local.walkTarget = nil
pixos.hide_interaction_prompt()
pixos.hide_action_menu()
`
);

putJson('modes/battle/mode.json', {
  name: 'battle',
  setup: 'setup.pxs',
  update: 'update.pxs',
  mappings: {
    confirm: ['e', 'k', 'Enter', ' '],
    explore: ['Escape', 'b'],
    cam_left: ['q'],
    cam_right: ['r'],
  },
});

putFile(
  'modes/battle/setup.pxs',
  `-- FF8 Active Turn Battle (Gunblade Trigger, Draw, Magic, GF Summon)
local function ff8_flag(key, defVal)
  local v = pixos.get_flag(key)
  if v == nil then return defVal end
  return v
end

FF8Battle = FF8Battle or {
  phase = 'player',
  turn = 1,
  enemyId = 'ifrit',
  enemyName = 'GF Ifrit',
  enemyHp = 980,
  enemyMaxHp = 980,
  enemyAtk = 68,
  weakness = 'ice'
}

function ff8_sync_bars()
  pixos.update_health_bar('Squall', ff8_flag('ff8_hp', 520), ff8_flag('ff8_max_hp', 520))
  pixos.update_mp_bar('Squall', ff8_flag('ff8_mp', 80), ff8_flag('ff8_max_mp', 80))
  pixos.update_health_bar(FF8Battle.enemyName, FF8Battle.enemyHp, FF8Battle.enemyMaxHp)
  pixos.update_turn_order({ 'Squall', 'Quistis', FF8Battle.enemyName })
end

function ff8_open_battle_menu()
  FF8Battle.phase = 'player'
  local items = {
    'Gunblade Trigger (Attack)',
    'Magic: Blizzard (' .. tostring(ff8_flag('ff8_blizzard', 4)) .. ')',
    'Magic: Thunder (' .. tostring(ff8_flag('ff8_thunder', 2)) .. ')',
    'GF: Shiva — Diamond Dust',
    'Draw Magic (+Stock)',
    'Magic: Cure (' .. tostring(ff8_flag('ff8_cure', 4)) .. ')',
    'Item: Potion (' .. tostring(ff8_flag('ff8_potions', 3)) .. ')',
    'Retreat'
  }
  pixos.show_action_menu({ unit = 'Squall', items = items })
  pixos.show_interaction_prompt(FF8Battle.enemyName .. ' (' .. tostring(FF8Battle.enemyHp) .. ' HP) — Select Command')
  ff8_sync_bars()
end

function ff8_enemy_strike()
  if FF8Battle.enemyHp <= 0 then return end
  FF8Battle.phase = 'enemy'
  pixos.hide_action_menu()
  pixos.play_sfx('audio/sfx/sfx_fire.wav')
  pixos.screen_shake(0.28, 220)
  local dmg = FF8Battle.enemyAtk + (FF8Battle.turn % 2 == 0 and 18 or 0)
  local nextHp = math.max(1, ff8_flag('ff8_hp', 520) - dmg)
  pixos.set_flag('ff8_hp', nextHp)
  pixos.show_banner(FF8Battle.enemyName .. ' casts Fire Strike! -' .. tostring(dmg) .. ' HP', '#fb923c', 1100)
  FF8Battle.turn = FF8Battle.turn + 1
  ff8_open_battle_menu()
end

pixos.register_mode('battle', {
  picker = true,
  setup = function(params)
    local target = ff8_flag('ff8_enemy_target', 'bite_bug')
    FF8Battle.turn = 1
    FF8Battle.enemyId = target
    if target == 'ifrit' then
      FF8Battle.enemyName = 'GF Ifrit'
      FF8Battle.enemyMaxHp = 980
      FF8Battle.enemyAtk = 68
      FF8Battle.weakness = 'ice'
    elseif target == 'bomb' then
      FF8Battle.enemyName = 'Bomb'
      FF8Battle.enemyMaxHp = 420
      FF8Battle.enemyAtk = 46
      FF8Battle.weakness = 'ice'
    else
      FF8Battle.enemyName = 'Bite Bug'
      FF8Battle.enemyMaxHp = 260
      FF8Battle.enemyAtk = 28
      FF8Battle.weakness = 'fire'
    end
    FF8Battle.enemyHp = FF8Battle.enemyMaxHp
    pixos.play_bgm('audio/music/bgm_battle.wav')
    pixos.camera_hd2d_preset()
    pixos.set_effect('bloom', true, { uThreshold = 0.88, uIntensity = 0.16, uRadius = 1.5 })
    pixos.set_effect('vignette', true, { uIntensity = 0.2, uSoftness = 0.68 })
    pixos.show_banner('BATTLE START — ' .. FF8Battle.enemyName, '#38bdf8', 1500)
    ff8_open_battle_menu()
    return {}
  end,
  teardown = function(params)
    pixos.hide_action_menu()
    pixos.hide_interaction_prompt()
    pixos.reset_hud()
  end
})
`
);

putFile(
  'modes/battle/update.pxs',
  `-- FF8 Active Turn Battle Update
local function ff8_flag(key, defVal)
  local v = pixos.get_flag(key)
  if v == nil then return defVal end
  return v
end

local function ff8_update_cats(dt, avatarPos)
  if not FF8Local.cats then return end
  for cid, cat in pairs(FF8Local.cats) do
    local cpos = pixos.get_sprite_pos(cid)
    if cpos and type(cpos[1]) == 'number' and type(cpos[2]) == 'number' then
      local follow = ff8_flag(cat.followFlag, false)
      if follow and avatarPos then
        local fx = avatarPos[1] - cpos[1]
        local fy = avatarPos[2] - cpos[2]
        local fdist = math.sqrt(fx * fx + fy * fy)
        if fdist > 1.45 then
          local spd = fdist > 3.0 and 0.085 or 0.055
          local sx = (fx / fdist) * spd
          local sy = (fy / fdist) * spd
          if pixos.can_walk(cpos[1] + sx, cpos[2] + sy, cid) then
            pixos.move_sprite(cid, sx, sy)
            if fdist > 3.0 then pixos.play_sprite_anim(cid, 'run') end
          elseif pixos.can_walk(cpos[1] + sx, cpos[2], cid) then
            pixos.move_sprite(cid, sx, 0)
          elseif pixos.can_walk(cpos[1], cpos[2] + sy, cid) then
            pixos.move_sprite(cid, 0, sy)
          end
        else
          cat.timer = (cat.timer or 0) - dt
          if cat.timer <= 0 then
            cat.idx = (cat.idx % #cat.poses) + 1
            local nextPose = cat.poses[cat.idx]
            pixos.play_sprite_anim(cid, nextPose)
            cat.timer = 2400
          end
        end
      else
        cat.timer = (cat.timer or 0) - dt
        if cat.state == 'wander' then
          local wx = cat.tx - cpos[1]
          local wy = cat.ty - cpos[2]
          local wdist = math.sqrt(wx * wx + wy * wy)
          if wdist < 0.22 or cat.timer <= 0 then
            cat.idx = (cat.idx % #cat.poses) + 1
            cat.state = cat.poses[cat.idx]
            pixos.play_sprite_anim(cid, cat.state)
            cat.timer = 2600 + (cat.idx % 3) * 700
          else
            local sx = (wx / wdist) * 0.042
            local sy = (wy / wdist) * 0.042
            if pixos.can_walk(cpos[1] + sx, cpos[2] + sy, cid) then
              pixos.move_sprite(cid, sx, sy)
            else
              cat.state = 'idle'
              pixos.play_sprite_anim(cid, 'idle')
              cat.timer = 2000
            end
          end
        elseif cat.timer <= 0 then
          cat.idx = (cat.idx % #cat.poses) + 1
          if (cat.idx % 2) == 1 then
            local wpIdx = ((cat.idx + math.floor(cpos[1])) % #cat.home) + 1
            local wp = cat.home[wpIdx]
            cat.tx = wp[1]
            cat.ty = wp[2]
            cat.state = 'wander'
            cat.timer = 3200
          else
            cat.state = cat.poses[cat.idx]
            pixos.play_sprite_anim(cid, cat.state)
            cat.timer = 2400 + (cat.idx % 2) * 800
          end
        end
      end
    end
  end
end

return function(time, params)
  local world = pixos.get_world()
  if world and pixos.from(world, 'isPaused') then return end
  local dt = (type(time) == 'number' and time > 0 and time < 120) and time or 16.67

  if pixos.is_input_locked() or (world and (pixos.from(world, '_pendingMessage') or pixos.from(world, '_pendingChoice'))) then
    return
  end

  if pixos.is_action_pressed('cam_left') then pixos.camera_snap_yaw(-90) end
  if pixos.is_action_pressed('cam_right') then pixos.camera_snap_yaw(90) end

  if pixos.is_action_pressed('explore') then
    pixos.hide_action_menu()
    pixos.hide_interaction_prompt()
    pixos.reset_hud()
    pixos.set_mode('explore')
    return
  end

  if FF8Battle.phase ~= 'player' then return end
  local chosen = pixos.consume_menu_action()
  if not chosen then return end

  local dmg = 0
  if chosen == 'Gunblade Trigger (Attack)' then
    pixos.play_sfx('audio/sfx/sfx_gunblade.wav')
    pixos.play_pixel_vfx('slash', { targetId = FF8Battle.enemyId })
    pixos.hit_stop(75)
    pixos.screen_shake(0.3, 180)
    local critBonus = ff8_flag('ff8_has_ifrit', false) and 45 or 0
    dmg = 165 + critBonus
    FF8Battle.enemyHp = math.max(0, FF8Battle.enemyHp - dmg)
    pixos.show_banner('TRIGGER CRITICAL! ' .. tostring(dmg) .. ' DMG', '#38bdf8', 1100)
  elseif string.find(chosen, 'Blizzard', 1, true) then
    local blizzardStock = ff8_flag('ff8_blizzard', 4)
    if blizzardStock <= 0 then
      pixos.show_banner('No Blizzard stock! Draw more or use Gunblade!', '#ef4444', 1100)
      ff8_open_battle_menu()
      return
    end
    pixos.set_flag('ff8_blizzard', blizzardStock - 1)
    pixos.play_sfx('audio/sfx/sfx_blizzard.wav')
    pixos.play_pixel_vfx('ice', { targetId = FF8Battle.enemyId })
    dmg = FF8Battle.weakness == 'ice' and 260 or 150
    FF8Battle.enemyHp = math.max(0, FF8Battle.enemyHp - dmg)
    pixos.show_banner('BLIZZARD (WEAKNESS!) ' .. tostring(dmg) .. ' DMG', '#60a5fa', 1100)
  elseif string.find(chosen, 'Thunder', 1, true) then
    local thunderStock = ff8_flag('ff8_thunder', 2)
    if thunderStock <= 0 then
      pixos.show_banner('No Thunder stock!', '#ef4444', 1100)
      ff8_open_battle_menu()
      return
    end
    pixos.set_flag('ff8_thunder', thunderStock - 1)
    pixos.play_sfx('audio/sfx/sfx_thunder.wav')
    pixos.play_pixel_vfx('lightning', { targetId = FF8Battle.enemyId })
    dmg = 175
    FF8Battle.enemyHp = math.max(0, FF8Battle.enemyHp - dmg)
    pixos.show_banner('THUNDER! ' .. tostring(dmg) .. ' DMG', '#facc15', 1100)
  elseif string.find(chosen, 'Shiva', 1, true) then
    local mp = ff8_flag('ff8_mp', 80)
    if mp < 18 then
      pixos.show_banner('Needs 18 MP to Summon Shiva!', '#ef4444', 1100)
      ff8_open_battle_menu()
      return
    end
    pixos.set_flag('ff8_mp', mp - 18)
    pixos.play_sfx('audio/sfx/sfx_blizzard.wav')
    pixos.play_pixel_vfx('ice', { targetId = FF8Battle.enemyId })
    pixos.screen_shake(0.4, 300)
    dmg = FF8Battle.weakness == 'ice' and 420 or 260
    FF8Battle.enemyHp = math.max(0, FF8Battle.enemyHp - dmg)
    pixos.show_banner('GF SHIVA — DIAMOND DUST! ' .. tostring(dmg) .. ' DMG!', '#93c5fd', 1400)
  elseif string.find(chosen, 'Draw Magic', 1, true) then
    pixos.play_sfx('audio/sfx/sfx_draw.wav')
    pixos.play_pixel_vfx('heal_aura', { targetId = 'avatar' })
    pixos.set_flag('ff8_blizzard', ff8_flag('ff8_blizzard', 4) + 3)
    pixos.set_flag('ff8_cure', ff8_flag('ff8_cure', 4) + 2)
    pixos.show_banner('DRAWN +3 Blizzard, +2 Cure to Junction Stock!', '#2dd4bf', 1200)
  elseif string.find(chosen, 'Cure', 1, true) then
    local cureStock = ff8_flag('ff8_cure', 4)
    if cureStock <= 0 then
      pixos.show_banner('No Cure stock!', '#ef4444', 1100)
      ff8_open_battle_menu()
      return
    end
    pixos.set_flag('ff8_cure', cureStock - 1)
    pixos.play_sfx('audio/sfx/sfx_draw.wav')
    pixos.play_pixel_vfx('heal_aura', { targetId = 'avatar' })
    local maxHp = ff8_flag('ff8_max_hp', 520)
    pixos.set_flag('ff8_hp', math.min(maxHp, ff8_flag('ff8_hp', 520) + 240))
    pixos.show_banner('CURE! +240 HP', '#4ade80', 1100)
  elseif string.find(chosen, 'Potion', 1, true) then
    local potions = ff8_flag('ff8_potions', 3)
    if potions <= 0 then
      pixos.show_banner('No Potions remaining!', '#ef4444', 1100)
      ff8_open_battle_menu()
      return
    end
    pixos.set_flag('ff8_potions', potions - 1)
    pixos.play_pixel_vfx('heal_aura', { targetId = 'avatar' })
    local maxHp = ff8_flag('ff8_max_hp', 520)
    pixos.set_flag('ff8_hp', math.min(maxHp, ff8_flag('ff8_hp', 520) + 200))
    pixos.show_banner('POTION! +200 HP', '#4ade80', 1100)
  elseif chosen == 'Retreat' or chosen == '__cancel__' then
    pixos.hide_action_menu()
    pixos.hide_interaction_prompt()
    pixos.reset_hud()
    pixos.set_mode('explore')
    return
  end

  ff8_sync_bars()
  if FF8Battle.enemyHp <= 0 then
    pixos.hide_action_menu()
    pixos.hide_interaction_prompt()
    pixos.play_sfx('audio/sfx/sfx_victory.wav')
    if FF8Battle.enemyId == 'ifrit' then
      pixos.set_flag('ff8_has_ifrit', true)
      pixos.set_flag('ifrit_subdued', true)
      pixos.show_banner('GF IFRIT ACQUIRED! SeeD EXAM PASSED!', '#facc15', 2200)
      pixos.play_pxc_cutscene('cutscenes/seed_pass.pxc')
    else
      pixos.show_banner('VICTORY! Earned +2 Potions & +4 AP!', '#4ade80', 1500)
      pixos.set_flag('ff8_potions', ff8_flag('ff8_potions', 3) + 2)
    end
    pixos.reset_hud()
    pixos.set_mode('explore')
    return
  end

  ff8_enemy_strike()
end
`
);

putFile(
  'modes/battle/teardown.pxs',
  `pixos.hide_action_menu()
pixos.hide_interaction_prompt()
pixos.reset_hud()
`
);

// ---------------------------------------------------------------------------
// 10. Zone & Interaction Triggers
// ---------------------------------------------------------------------------
/**
 * Handles put trigger.
 * @param {string} name - Name.
 * @param {string} code - Code.
 */
function putTrigger(name, code) {
  putFile(`triggers/${name}.pxs`, code);
}

putTrigger(
  'zone/balamb_garden_load',
  `pixos.reset_hud_theme()
pixos.play_bgm('audio/music/bgm_balamb_garden.wav')
pixos.show_banner('Balamb Garden — Main Hall (Press M for Menu | Click or WASD to Move)', '#38bdf8', 2200)
`
);

putTrigger(
  'zone/overworld_load',
  `pixos.set_hud_theme('storybook-walnut')
pixos.play_bgm('audio/music/bgm_overworld.wav')
pixos.show_banner('Balamb Peninsula — Sea Breeze Overworld', '#38bdf8', 1800)
`
);

putTrigger(
  'zone/balamb_town_load',
  `pixos.set_hud_theme('illuminated-parchment')
pixos.play_bgm('audio/music/bgm_overworld.wav')
pixos.show_banner('Balamb Town — Harbor & Cobalt Square', '#f59e0b', 1800)
`
);

putTrigger(
  'zone/fire_cavern_load',
  `pixos.set_hud_theme('obsidian-forge')
pixos.play_bgm('audio/music/bgm_fire_cavern.wav')
pixos.show_banner('FIRE CAVERN — Time Trial Initiated', '#f97316', 1800)
`
);

putTrigger(
  'sprite/quistis_brief',
  `pixos.play_pxc_cutscene('cutscenes/garden_morning.pxc')
`
);

putTrigger(
  'sprite/zell_banter',
  `pixos.show_message("Yo Squall! Cafeteria ran out of hot dogs again, so let's work off the steam on those overworld Bite Bugs!", {
  speaker = 'Zell Dincht',
  portrait = 'textures/portraits/zell.png'
})
`
);

putTrigger(
  'sprite/selphie_tour',
  `pixos.show_message("The Garden Festival committee needs recruits! Come back safe from Fire Cavern with Ifrit on our side, okay?", {
  speaker = 'Selphie Tilmitt',
  portrait = 'textures/portraits/selphie.png'
})
`
);

putTrigger(
  'sprite/cadet_junction',
  `pixos.show_message("Tip from the Training Terminal: Junction Blizzard to Elem-Atk, or summon GF Shiva against Fire-elemental foes in Fire Cavern!", {
  speaker = 'SeeD Cadet',
  portrait = 'textures/portraits/cadet_f.png'
})
`
);

putTrigger(
  'sprite/triple_triad',
  `local score = 0
local c1 = pixos.show_choice('Triple Triad Round 1 — Pick your Card:', { 'Squall Card (Rank A)', 'Bite Bug (Rank 2)' })
if c1 == 0 then score = score + 1 end
local c2 = pixos.show_choice('Triple Triad Round 2 — Match the Corner:', { 'Quistis Card (Rank 9)', 'Geezard (Rank 1)' })
if c2 == 0 then score = score + 1 end
local c3 = pixos.show_choice('Triple Triad Final — Flip Opponent:', { 'Shiva Card (Rank 8)', 'Funguar (Rank 3)' })
if c3 == 0 then score = score + 1 end
if score >= 2 then
  pixos.set_flag('ff8_triad_wins', (pixos.get_flag('ff8_triad_wins') or 0) + 1)
  pixos.play_sfx('audio/sfx/sfx_victory.wav')
  pixos.show_message('Triple Triad Victory (' .. tostring(score) .. '/3)! You won a MiniMog Card (+1 Potion bonus)!', {
    speaker = 'Card Club Cadet',
    portrait = 'textures/portraits/cadet_m.png'
  })
  pixos.set_flag('ff8_potions', (pixos.get_flag('ff8_potions') or 3) + 1)
else
  pixos.show_message('Tough match (' .. tostring(score) .. '/3)! Challenge me anytime for another Triple Triad duel!', {
    speaker = 'Card Club Cadet',
    portrait = 'textures/portraits/cadet_m.png'
  })
end
`
);

putTrigger(
  'sprite/directory_kiosk',
  `local dest = pixos.show_choice('Balamb Garden Central Directory — Fast Travel:', { 'Stay in Main Hall', 'Garden Quad & Fountain', 'Main Front Gate (Overworld Exit)' })
if dest == 1 then
  pixos.set_sprite_pos('avatar', 10, 4)
elseif dest == 2 then
  pixos.set_sprite_pos('avatar', 10, 17)
end
pixos.play_sfx('audio/sfx/sfx_draw.wav')
`
);

putTrigger(
  'sprite/harbor_triad',
  `local round = pixos.show_choice('Balamb Harbor Card Challenge — Play Rare Cards?', { 'Challenge with Ifrit / Quistis', 'Watch the Sea Breeze' })
if round == 0 then
  pixos.set_flag('ff8_triad_wins', (pixos.get_flag('ff8_triad_wins') or 0) + 1)
  pixos.set_flag('ff8_blizzard', (pixos.get_flag('ff8_blizzard') or 4) + 2)
  pixos.play_sfx('audio/sfx/sfx_victory.wav')
  pixos.show_message("Nice match! Ships depart for Dollet soon—take these +2 Blizzard stocks for Fire Cavern!", {
    speaker = 'Harbor Card Master',
    portrait = 'textures/portraits/cadet_m.png'
  })
else
  pixos.show_message('Listen to those waves off Balamb Harbor... Timber Owlets arrive by train most afternoons!', {
    speaker = 'Harbor Card Master',
    portrait = 'textures/portraits/cadet_m.png'
  })
end
`
);

putTrigger(
  'sprite/town_innkeeper',
  `pixos.show_message("Welcome to Balamb Town Square! Zell grew up right down this cobblestone lane—and the Balamb Hotel is always open to Garden cadets.", {
  speaker = 'Balamb Townsfolk',
  portrait = 'textures/portraits/cadet_f.png'
})
`
);

putTrigger(
  'sprite/draw_cure',
  `pixos.play_sfx('audio/sfx/sfx_draw.wav')
pixos.emit_particles({ 6.5, 3.5, 1.8 }, { count = 28, life = 900, speed = 0.08, size = 0.14, color = { 0.3, 0.9, 1.0 } })
pixos.set_flag('ff8_cure', (pixos.get_flag('ff8_cure') or 4) + 4)
pixos.show_banner('Drew +4 CURE spells from Garden Draw Point!', '#38bdf8', 1500)
`
);

putTrigger(
  'sprite/draw_thunder',
  `pixos.play_sfx('audio/sfx/sfx_draw.wav')
pixos.emit_particles({ 12.5, 5.5, 0.8 }, { count = 28, life = 900, speed = 0.08, size = 0.14, color = { 0.95, 0.85, 0.25 } })
pixos.set_flag('ff8_thunder', (pixos.get_flag('ff8_thunder') or 2) + 4)
pixos.show_banner('Drew +4 THUNDER spells from Peninsula Draw Point!', '#facc15', 1500)
`
);

putTrigger(
  'sprite/draw_blizzard',
  `pixos.play_sfx('audio/sfx/sfx_draw.wav')
pixos.emit_particles({ 4.5, 4.5, 0.8 }, { count = 32, life = 900, speed = 0.08, size = 0.15, color = { 0.55, 0.88, 1.0 } })
pixos.set_flag('ff8_blizzard', (pixos.get_flag('ff8_blizzard') or 4) + 5)
pixos.show_banner('Drew +5 BLIZZARD spells! Junction ready for Ifrit!', '#60a5fa', 1600)
`
);

putTrigger(
  'sprite/save_heal',
  `pixos.play_sfx('audio/sfx/sfx_victory.wav')
pixos.set_flag('ff8_hp', pixos.get_flag('ff8_max_hp') or 520)
pixos.set_flag('ff8_mp', pixos.get_flag('ff8_max_mp') or 80)
pixos.show_banner('SAVE POINT — Party HP & MP Fully Restored!', '#4ade80', 1500)
`
);

putTrigger(
  'sprite/to_overworld',
  `pixos.hide_interaction_prompt()
pixos.transition_zone('balamb_overworld', 'fade', 500)
`
);
putTrigger(
  'sprite/to_garden',
  `pixos.hide_interaction_prompt()
pixos.transition_zone('balamb_garden', 'fade', 500)
`
);
putTrigger(
  'sprite/to_balamb_town',
  `pixos.hide_interaction_prompt()
pixos.transition_zone('balamb_town', 'cross', 500)
`
);
putTrigger(
  'sprite/to_fire_cavern',
  `pixos.hide_interaction_prompt()
pixos.transition_zone('fire_cavern', 'swirl', 600)
`
);

putTrigger(
  'sprite/ow_skirmish',
  `pixos.set_flag('ff8_enemy_target', 'bite_bug')
pixos.set_mode('battle')
`
);
putTrigger(
  'sprite/cavern_bomb',
  `pixos.set_flag('ff8_enemy_target', 'bomb')
pixos.set_mode('battle')
`
);
putTrigger(
  'sprite/ifrit_duel',
  `pixos.play_pxc_cutscene('cutscenes/ifrit_challenge.pxc')
pixos.set_flag('ff8_enemy_target', 'ifrit')
pixos.set_mode('battle')
`
);

putTrigger(
  'sprite/tuxedo_cat_interact',
  `pixos.play_sfx('audio/sfx/cat_meow_high.wav')
pixos.play_sprite_anim('tuxedo_cat', 'meow')
local following = pixos.get_flag('ff8_tuxedo_follow')
local followLabel = following and 'Stay & nap by the Directory' or 'Follow me around Garden!'
local choice = pixos.show_choice('Bella (Tuxedo Kitty) tilts her rose-ribboned head and purrs! What do you do?', {
  'Pet behind her velvet ears',
  'Play! (Watch her pounce & groom)',
  'Share a Cafeteria Hot Dog bite',
  followLabel
})
if choice == 0 then
  pixos.set_flag('ff8_tuxedo_friend', true)
  pixos.play_sfx('audio/sfx/cat_purr.wav')
  pixos.play_sprite_anim('tuxedo_cat', 'happy')
  pixos.show_message('Mrr-purr~ ♪ Bella leans into your gloved hand, little gold bell chiming softly as emerald eyes blink slow and happy.', {
    speaker = 'Bella · Tuxedo Kitty',
    portrait = 'textures/portraits/tuxedo_cat.png'
  })
elseif choice == 1 then
  pixos.set_flag('ff8_tuxedo_friend', true)
  pixos.play_sfx('audio/sfx/cat_meow_high.wav')
  pixos.play_sprite_anim('tuxedo_cat', 'pounce')
  pixos.show_message('Mew!! Bella does an adorable little wiggle-crouch, leaps up to bat a drifting Garden petal, and proudly sits to wash her white mittens!', {
    speaker = 'Bella · Tuxedo Kitty',
    portrait = 'textures/portraits/tuxedo_cat.png'
  })
elseif choice == 2 then
  pixos.set_flag('ff8_tuxedo_friend', true)
  pixos.play_sfx('audio/sfx/cat_purr.wav')
  pixos.play_sprite_anim('tuxedo_cat', 'happy')
  pixos.show_message('Mrrrow~ ♪ Even the dignified Main Hall tuxedo cat cannot resist sneaking a bite of Zell\\'s secret Balamb Cafeteria hot dogs!', {
    speaker = 'Bella · Tuxedo Kitty',
    portrait = 'textures/portraits/tuxedo_cat.png'
  })
else
  local nextFollow = not following
  pixos.set_flag('ff8_tuxedo_follow', nextFollow)
  if nextFollow then
    pixos.play_sfx('audio/sfx/cat_meow_high.wav')
    pixos.play_sprite_anim('tuxedo_cat', 'happy')
    pixos.show_message('Mew! ♪ Bella trots happily up beside Squall with her tail curled high!', {
      speaker = 'Bella · Tuxedo Kitty',
      portrait = 'textures/portraits/tuxedo_cat.png'
    })
  else
    pixos.play_sprite_anim('tuxedo_cat', 'sleep')
    pixos.show_message('Purrrr... Bella curls into a tidy midnight croissant on the sunlit marble.', {
      speaker = 'Bella · Tuxedo Kitty',
      portrait = 'textures/portraits/tuxedo_cat.png'
    })
  end
end

if pixos.get_flag('ff8_tuxedo_friend') and pixos.get_flag('ff8_tabby_friend') and not pixos.get_flag('ff8_cat_whisperer') then
  pixos.set_flag('ff8_cat_whisperer', true)
  pixos.set_flag('ff8_hp', pixos.get_flag('ff8_max_hp') or 520)
  pixos.set_flag('ff8_cure', (pixos.get_flag('ff8_cure') or 4) + 2)
  pixos.set_flag('ff8_potions', (pixos.get_flag('ff8_potions') or 3) + 1)
  pixos.play_sfx('audio/sfx/sfx_victory.wav')
  pixos.play_sprite_anim('tuxedo_cat', 'happy')
  pixos.play_sprite_anim('orange_tabby_cat', 'happy')
  pixos.show_banner("EASTER EGG! Garden Mascots' Blessing — Full HP, +2 Cure & +1 Potion!", '#f472b6', 2600)
end
`
);

putTrigger(
  'sprite/orange_tabby_cat_interact',
  `pixos.play_sfx('audio/sfx/cat_meow_low.wav')
pixos.play_sprite_anim('orange_tabby_cat', 'meow')
local following = pixos.get_flag('ff8_tabby_follow')
local followLabel = following and 'Stay & bask in a sunbeam' or 'Tag along with Squall!'
local choice = pixos.show_choice('Sol (Orange Tabby Kitty) swishes his striped tail and rolls his big amber eyes up at you!', {
  'Give gentle chin & ear scritches',
  'Belly rubs & Biiig Stretch!',
  'Toss a Cafeteria Hot Dog treat',
  followLabel
})
if choice == 0 then
  pixos.set_flag('ff8_tabby_friend', true)
  pixos.play_sfx('audio/sfx/cat_purr.wav')
  pixos.play_sprite_anim('orange_tabby_cat', 'happy')
  pixos.show_message('Prrrrrr... ♪ Sol rumbles like a tiny sunny engine, rubbing his marmalade cheeks against your boot!', {
    speaker = 'Sol · Orange Tabby',
    portrait = 'textures/portraits/orange_tabby_cat.png'
  })
elseif choice == 1 then
  pixos.set_flag('ff8_tabby_friend', true)
  pixos.play_sfx('audio/sfx/cat_purr.wav')
  pixos.play_sprite_anim('orange_tabby_cat', 'belly_roll')
  pixos.show_message('Mrr-mow~ ♪ Sol flops straight onto his back, flashing four cream paws and pink toe beans before doing a BIIIG stretch!', {
    speaker = 'Sol · Orange Tabby',
    portrait = 'textures/portraits/orange_tabby_cat.png'
  })
  pixos.play_sprite_anim('orange_tabby_cat', 'stretch')
elseif choice == 2 then
  pixos.set_flag('ff8_tabby_friend', true)
  pixos.play_sfx('audio/sfx/cat_meow_low.wav')
  pixos.play_sprite_anim('orange_tabby_cat', 'pounce')
  pixos.show_message('MROW!! ♪ Sol pounces straight at the hot dog crumb in mid-air! Zell definitely wonders where his second lunch always goes...', {
    speaker = 'Sol · Orange Tabby',
    portrait = 'textures/portraits/orange_tabby_cat.png'
  })
else
  local nextFollow = not following
  pixos.set_flag('ff8_tabby_follow', nextFollow)
  if nextFollow then
    pixos.play_sfx('audio/sfx/cat_meow_low.wav')
    pixos.play_sprite_anim('orange_tabby_cat', 'happy')
    pixos.show_message('Mrrr-ow! Sol adjusts his teal bandana and bounds right along beside you!', {
      speaker = 'Sol · Orange Tabby',
      portrait = 'textures/portraits/orange_tabby_cat.png'
    })
  else
    pixos.play_sprite_anim('orange_tabby_cat', 'sleep')
    pixos.show_message('Zzz... Sol curls into a golden cinnamon bun for an afternoon catnap.', {
      speaker = 'Sol · Orange Tabby',
      portrait = 'textures/portraits/orange_tabby_cat.png'
    })
  end
end

if pixos.get_flag('ff8_tuxedo_friend') and pixos.get_flag('ff8_tabby_friend') and not pixos.get_flag('ff8_cat_whisperer') then
  pixos.set_flag('ff8_cat_whisperer', true)
  pixos.set_flag('ff8_hp', pixos.get_flag('ff8_max_hp') or 520)
  pixos.set_flag('ff8_cure', (pixos.get_flag('ff8_cure') or 4) + 2)
  pixos.set_flag('ff8_potions', (pixos.get_flag('ff8_potions') or 3) + 1)
  pixos.play_sfx('audio/sfx/sfx_victory.wav')
  pixos.play_sprite_anim('tuxedo_cat', 'happy')
  pixos.play_sprite_anim('orange_tabby_cat', 'happy')
  pixos.show_banner("EASTER EGG! Garden Mascots' Blessing — Full HP, +2 Cure & +1 Potion!", '#f472b6', 2600)
end
`
);

// ---------------------------------------------------------------------------
// 11. Manifest & .pxz Zip Bundle
// ---------------------------------------------------------------------------
putJson('manifest.json', {
  title: 'Balamb Garden — SeeD Exam',
  version: '1.0.0',
  format: 'pixozine',
  formatVersion: '1.1.0',
  description:
    'Final Fantasy VIII Balamb Garden, Balamb Peninsula Overworld, and Fire Cavern demake featuring concentric Main Hall & 3D architectural landmarks, Triple Triad duels, Draw Points, GF Shiva/Ifrit summons, Gunblade Trigger combat, and integrated Editor RPG assets.',
  author: 'PixoSpritz',
  initialZones: ['balamb_garden'],
  maps: ['balamb_garden', 'balamb_overworld', 'balamb_town', 'fire_cavern'],
  modes: ['explore', 'battle'],
  tilesets: ['garden_hall', 'peninsula_world', 'volcanic_cavern'],
  sprites: [
    'squall',
    'quistis',
    'zell',
    'selphie',
    'cadet_m',
    'cadet_f',
    'tuxedo_cat',
    'orange_tabby_cat',
    'bite_bug',
    'bomb',
    'ifrit',
    'draw_point',
    'save_point',
    'directory_kiosk',
    'zone_portal',
    ...MID_PROP_IDS.filter(
      p => !['draw_point', 'save_point', 'directory_kiosk', 'zone_portal'].includes(p)
    ),
    ...TALL_PROP_IDS,
  ],
  models: importedModels,
  textures: writtenFiles.filter(f => f.startsWith('textures/')),
  audio: writtenFiles.filter(f => f.startsWith('audio/')),
  cutscenes: writtenFiles.filter(f => f.startsWith('cutscenes/')),
  scripts: writtenFiles.filter(f => f.startsWith('scripts/')),
  triggers: writtenFiles.filter(f => f.startsWith('triggers/')),
  characters: writtenFiles.filter(f => f.startsWith('characters/')),
  data: {
    classes: 'data/classes.json',
    skills: 'data/skills.json',
    items: 'data/items.json',
    statuses: 'data/statuses.json',
    outfits: 'data/outfits.json',
    stages: 'data/stages.json',
  },
  vfx: writtenFiles.filter(f => f.startsWith('vfx/')),
  theme: {
    preset: 'cobalt-filigree',
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
    titleFontFamily: "Georgia, 'Palatino Linotype', 'Book Antiqua', serif",
    fontSize: 13,
    titleFontSize: 12,
    letterSpacing: '0.08em',
    textShadow: '0 1px 3px rgba(0, 0, 0, 0.75)',
    panelBg: 'rgba(20, 29, 46, 0.94)',
    panelBgSecondary: 'rgba(10, 15, 28, 0.97)',
    panelBorder: '#60a5fa',
    innerBorderColor: '#d4af37',
    ornamentColor: '#e9c46a',
    accentColor: '#f6d365',
    textColor: '#f4f7fc',
    mutedTextColor: '#9fb4d6',
    selectionBg: 'rgba(56, 189, 248, 0.24)',
    selectionBorder: '#e9c46a',
    dangerColor: '#ef4444',
    successColor: '#34d399',
    hpBarColor: '#34d399',
    mpBarColor: '#38bdf8',
    enemyBarColor: '#f87171',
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
    cursorSymbol: '◆',
    portraitStyle: 'smooth',
    portraitShape: 'rounded',
  },
  settings: {
    resolution: [1280, 720],
    fullscreen: false,
    musicVolume: 0.72,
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
