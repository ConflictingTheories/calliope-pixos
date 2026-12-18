import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveAssetsRoot } from '../../../scripts/lib/demoArchiveUtils.mjs';
import JSZip from 'jszip';
import {
  generateGardenTilesetAtlas,
  generateCharacterSheet,
  generatePortrait,
  generatePropSheet,
} from './art-renderer.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const PXZ_OUT = path.join(ROOT, 'verdant-sanctum.pxz');
const ASSETS_ROOT = resolveAssetsRoot();
const FANTASY_TOWN_OBJ = path.join(ASSETS_ROOT, '3D assets/Fantasy Town Kit/Models/OBJ format');
const ASSETS_AUDIO = path.join(ASSETS_ROOT, 'Audio');
const ASSETS_UI = path.join(ASSETS_ROOT, 'UI assets');

// ---------------------------------------------------------------------------
// File Writers + Manifest/Data Definitions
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
const importedModels = [];
copyAsset(
  path.join(FANTASY_TOWN_OBJ, 'Textures/colormap.png'),
  'models/Textures/fantasy_town_colormap.png'
);
for (const name of [
  'fountain-round-detail',
  'hedge-gate',
  'lantern',
  'tree-high',
  'tree-crooked',
  'pillar-stone',
  'banner-green',
]) {
  if (copyAsset(path.join(FANTASY_TOWN_OBJ, name + '.obj'), 'models/' + name + '.obj')) {
    importedModels.push('models/' + name + '.obj');
  }
  copyAsset(path.join(FANTASY_TOWN_OBJ, name + '.mtl'), 'models/' + name + '.mtl', txt =>
    txt.replace(/Textures\/colormap\.png/g, 'Textures/fantasy_town_colormap.png')
  );
}
copyAsset(
  path.join(ASSETS_UI, 'Fantasy UI Borders/PNG/Default/Border/panel-border-009.png'),
  'textures/ui/panel_border.png'
);
/**
 * Handles put JSON.
 * @param {string} rel - Rel.
 * @param {Object} obj - OBJ.
 */
function putJson(rel, obj) {
  putFile(rel, `${JSON.stringify(obj, null, 2)}\n`);
}

// ---------------------------------------------------------------------------
// 3D Geometry Builders (Counter-clockwise outward normals, local [0..1, 0..1, z])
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
 * @param {Object} [opts] - Opts.
 */
function addBox(verts, surfs, x0, y0, z0, x1, y1, z1, opts = {}) {
  const { skipBottom = true, uvScale = 1 } = opts;
  const uMax = Math.min(1, Math.max(0.15, (x1 - x0) * uvScale));
  const vMax = Math.min(1, Math.max(0.15, (y1 - y0) * uvScale));
  const hMax = Math.min(1, Math.max(0.15, (z1 - z0) * uvScale));
  // Top (+Z)
  pushQuad(verts, surfs, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, uMax, vMax);
  // South (-Y face, y = y0)
  pushQuad(verts, surfs, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0, 0, uMax, hMax);
  // North (+Y face, y = y1)
  pushQuad(verts, surfs, [x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], 0, 0, uMax, hMax);
  // West (-X face, x = x0)
  pushQuad(verts, surfs, [x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], 0, 0, vMax, hMax);
  // East (+X face, x = x1)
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
 * Adds pyramid.
 * @param {number[]} verts - Verts.
 * @param {Array<Object>} surfs - Surfs.
 * @param {number} x0 - X0.
 * @param {number} y0 - Y0.
 * @param {number} z0 - Z0.
 * @param {number} x1 - X1.
 * @param {number} y1 - Y1.
 * @param {*} zApex - Z apex.
 */
function addPyramid(verts, surfs, x0, y0, z0, x1, y1, zApex) {
  const cx = r3((x0 + x1) * 0.5);
  const cy = r3((y0 + y1) * 0.5);
  const apex = [cx, cy, r3(zApex)];
  const p00 = [r3(x0), r3(y0), r3(z0)];
  const p10 = [r3(x1), r3(y0), r3(z0)];
  const p11 = [r3(x1), r3(y1), r3(z0)];
  const p01 = [r3(x0), r3(y1), r3(z0)];
  const triUv = [
    [0, 1],
    [1, 1],
    [0.5, 0],
  ];
  verts.push([p00, p10, apex], [p10, p11, apex], [p11, p01, apex], [p01, p00, apex]);
  surfs.push(triUv, triUv, triUv, triUv);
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
  for (let s = 0; s < steps; s++) {
    const f0 = s / steps;
    const f1 = (s + 1) / steps;
    const zTop = ((s + 1) / steps) * 1.0;
    if (dir === 'N') {
      // Ascending toward y=0 (North)
      addBox(verts, surfs, 0, 1 - f1, 0, 1, 1 - f0, zTop);
    } else if (dir === 'S') {
      // Ascending toward y=1 (South)
      addBox(verts, surfs, 0, f0, 0, 1, f1, zTop);
    } else if (dir === 'E') {
      // Ascending toward x=1 (East)
      addBox(verts, surfs, f0, 0, 0, f1, 1, zTop);
    } else {
      // Ascending toward x=0 (West)
      addBox(verts, surfs, 1 - f1, 0, 0, 1 - f0, 1, zTop);
    }
  }
  return { type: 15, vertices: verts, surfaces: surfs };
}

/**
 * Builds bridge deck geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildBridgeDeckGeometry() {
  const verts = [];
  const surfs = [];
  // 3-segment gently arched cedar deck
  addBox(verts, surfs, 0.0, 0.04, -0.08, 0.34, 0.96, 0.08);
  addBox(verts, surfs, 0.32, 0.04, -0.02, 0.68, 0.96, 0.16);
  addBox(verts, surfs, 0.66, 0.04, -0.08, 1.0, 0.96, 0.08);
  return { type: 15, vertices: verts, surfaces: surfs };
}

/**
 * Builds bridge rails geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildBridgeRailsGeometry() {
  const verts = [];
  const surfs = [];
  // Corner & mid timber posts along North (y=0.05) and South (y=0.95) edges
  for (const py of [0.02, 0.88]) {
    addBox(verts, surfs, 0.04, py, 0.08, 0.16, py + 0.1, 0.62);
    addBox(verts, surfs, 0.44, py, 0.14, 0.56, py + 0.1, 0.72);
    addBox(verts, surfs, 0.84, py, 0.08, 0.96, py + 0.1, 0.62);
    // Top handrail beam & lower cross-bar
    addBox(verts, surfs, 0.02, py + 0.01, 0.52, 0.98, py + 0.09, 0.6);
    addBox(verts, surfs, 0.04, py + 0.02, 0.28, 0.96, py + 0.08, 0.35);
  }
  return { type: 15, vertices: verts, surfaces: surfs };
}

/**
 * Builds fountain stone geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildFountainStoneGeometry() {
  const verts = [];
  const surfs = [];
  // Outer stepped stone plinth & 4 carved basin rim walls
  addBox(verts, surfs, 0.02, 0.02, 0.0, 0.98, 0.98, 0.14);
  addBox(verts, surfs, 0.06, 0.06, 0.14, 0.94, 0.18, 0.44); // S rim
  addBox(verts, surfs, 0.06, 0.82, 0.14, 0.94, 0.94, 0.44); // N rim
  addBox(verts, surfs, 0.06, 0.18, 0.14, 0.18, 0.82, 0.44); // W rim
  addBox(verts, surfs, 0.82, 0.18, 0.14, 0.94, 0.82, 0.44); // E rim
  // Central fluted marble pedestal
  addBox(verts, surfs, 0.36, 0.36, 0.14, 0.64, 0.64, 0.78);
  // Upper flared spout basin
  addBox(verts, surfs, 0.24, 0.24, 0.78, 0.76, 0.76, 0.94);
  // Top spire finial
  addBox(verts, surfs, 0.42, 0.42, 0.94, 0.58, 0.58, 1.24);
  addPyramid(verts, surfs, 0.4, 0.4, 1.24, 0.6, 0.6, 1.48);
  return { type: 0, vertices: verts, surfaces: surfs };
}

/**
 * Builds fountain water geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildFountainWaterGeometry() {
  const verts = [];
  const surfs = [];
  // Lower basin water surface
  pushQuad(
    verts,
    surfs,
    [0.16, 0.16, 0.38],
    [0.84, 0.16, 0.38],
    [0.84, 0.84, 0.38],
    [0.16, 0.84, 0.38]
  );
  // Upper bowl water surface
  pushQuad(
    verts,
    surfs,
    [0.27, 0.27, 0.96],
    [0.73, 0.27, 0.96],
    [0.73, 0.73, 0.96],
    [0.27, 0.73, 0.96]
  );
  // 4 cascading water jets
  addBox(verts, surfs, 0.47, 0.18, 0.38, 0.53, 0.32, 0.92);
  addBox(verts, surfs, 0.47, 0.68, 0.38, 0.53, 0.82, 0.92);
  addBox(verts, surfs, 0.18, 0.47, 0.38, 0.32, 0.53, 0.92);
  addBox(verts, surfs, 0.68, 0.47, 0.38, 0.82, 0.53, 0.92);
  return { type: 0, vertices: verts, surfaces: surfs };
}

/**
 * Builds lantern stone geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildLanternStoneGeometry() {
  const verts = [];
  const surfs = [];
  // Stepped stone base
  addBox(verts, surfs, 0.14, 0.14, 0.0, 0.86, 0.86, 0.18);
  addBox(verts, surfs, 0.26, 0.26, 0.18, 0.74, 0.74, 0.3);
  // Tapered shaft
  addBox(verts, surfs, 0.36, 0.36, 0.3, 0.64, 0.64, 0.72);
  // Lantern sill platform
  addBox(verts, surfs, 0.22, 0.22, 0.72, 0.78, 0.78, 0.82);
  // Overhanging pagoda roof eaves + pyramid cap
  addBox(verts, surfs, 0.1, 0.1, 1.18, 0.9, 0.9, 1.28);
  addPyramid(verts, surfs, 0.12, 0.12, 1.28, 0.88, 0.88, 1.64);
  return { type: 0, vertices: verts, surfaces: surfs };
}

/**
 * Builds lantern glow geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildLanternGlowGeometry() {
  const verts = [];
  const surfs = [];
  // Glowing emissive lantern core
  addBox(verts, surfs, 0.28, 0.28, 0.82, 0.72, 0.72, 1.18);
  return { type: 0, vertices: verts, surfaces: surfs };
}

/**
 * Builds brazier base geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildBrazierBaseGeometry() {
  const verts = [];
  const surfs = [];
  // Stepped stone & iron pedestal
  addBox(verts, surfs, 0.12, 0.12, 0.0, 0.88, 0.88, 0.2);
  addBox(verts, surfs, 0.3, 0.3, 0.2, 0.7, 0.7, 0.54);
  // Flared fire-bowl
  addBox(verts, surfs, 0.16, 0.16, 0.54, 0.84, 0.84, 0.78);
  return { type: 0, vertices: verts, surfaces: surfs };
}

/**
 * Builds brazier flame geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildBrazierFlameGeometry() {
  const verts = [];
  const surfs = [];
  // Glowing ember bed + 3D dancing flame pyramid
  addBox(verts, surfs, 0.22, 0.22, 0.76, 0.78, 0.78, 0.86);
  addPyramid(verts, surfs, 0.24, 0.24, 0.86, 0.76, 0.76, 1.46);
  return { type: 0, vertices: verts, surfaces: surfs };
}

/**
 * Builds clock plinth geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildClockPlinthGeometry() {
  const verts = [];
  const surfs = [];
  // 2-tier stepped ceremonial marble dais (walkable top so sprites/sundial sit cleanly)
  addBox(verts, surfs, 0.02, 0.02, 0.0, 0.98, 0.98, 0.16);
  addBox(verts, surfs, 0.14, 0.14, 0.16, 0.86, 0.86, 0.3);
  return { type: 15, vertices: verts, surfaces: surfs };
}

/**
 * Builds pillar geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildPillarGeometry() {
  const verts = [];
  const surfs = [];
  // Classical molded base, tall shaft, and overhanging cornice capital
  addBox(verts, surfs, 0.12, 0.12, 0.0, 0.88, 0.88, 0.22);
  addBox(verts, surfs, 0.2, 0.2, 0.22, 0.8, 0.8, 0.36);
  addBox(verts, surfs, 0.28, 0.28, 0.36, 0.72, 0.72, 1.82);
  addBox(verts, surfs, 0.18, 0.18, 1.82, 0.82, 0.82, 1.98);
  addBox(verts, surfs, 0.1, 0.1, 1.98, 0.9, 0.9, 2.16);
  return { type: 0, vertices: verts, surfaces: surfs };
}

/**
 * Builds battlement geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildBattlementGeometry() {
  const verts = [];
  const surfs = [];
  // Main castle wall parapet + 2 crenellated merlons
  addBox(verts, surfs, 0.0, 0.0, 0.0, 1.0, 1.0, 0.88);
  addBox(verts, surfs, 0.02, 0.06, 0.88, 0.38, 0.94, 1.32);
  addBox(verts, surfs, 0.62, 0.06, 0.88, 0.98, 0.94, 1.32);
  return { type: 0, vertices: verts, surfaces: surfs };
}

/**
 * Builds hedge curb geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildHedgeCurbGeometry() {
  const verts = [];
  const surfs = [];
  addBox(verts, surfs, 0.02, 0.02, 0.0, 0.98, 0.98, 0.26);
  return { type: 0, vertices: verts, surfaces: surfs };
}

/**
 * Builds hedge canopy geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildHedgeCanopyGeometry() {
  const verts = [];
  const surfs = [];
  // Sculpted 2-tier overhanging rose hedge
  addBox(verts, surfs, 0.06, 0.06, 0.26, 0.94, 0.94, 0.96);
  addBox(verts, surfs, 0.14, 0.14, 0.96, 0.86, 0.86, 1.18);
  return { type: 0, vertices: verts, surfaces: surfs };
}

// Tileset assets
putFile('textures/garden_tiles.png', generateGardenTilesetAtlas());
putJson('tilesets/garden/geometry.json', {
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
    surfaces: [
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
    ],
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
    surfaces: [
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
    ],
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
    surfaces: [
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
    ],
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
    surfaces: [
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
    ],
  },
  STAIR_N_3D: buildStairGeometry('N', 4),
  STAIR_S_3D: buildStairGeometry('S', 4),
  STAIR_E_3D: buildStairGeometry('E', 4),
  STAIR_W_3D: buildStairGeometry('W', 4),
  BRIDGE_DECK_3D: buildBridgeDeckGeometry(),
  BRIDGE_RAILS_3D: buildBridgeRailsGeometry(),
  FOUNTAIN_STONE_3D: buildFountainStoneGeometry(),
  FOUNTAIN_WATER_3D: buildFountainWaterGeometry(),
  LANTERN_STONE_3D: buildLanternStoneGeometry(),
  LANTERN_GLOW_3D: buildLanternGlowGeometry(),
  BRAZIER_BASE_3D: buildBrazierBaseGeometry(),
  BRAZIER_FLAME_3D: buildBrazierFlameGeometry(),
  CLOCK_PLINTH_3D: buildClockPlinthGeometry(),
  PILLAR_3D: buildPillarGeometry(),
  BATTLEMENT_3D: buildBattlementGeometry(),
  HEDGE_CURB_3D: buildHedgeCurbGeometry(),
  HEDGE_CANOPY_3D: buildHedgeCanopyGeometry(),
});

putJson('tilesets/garden/tileset.json', {
  name: 'garden',
  src: 'garden_tiles.png',
  sheetSize: [1024, 512],
  tileSize: 64,
  bgColor: [18, 32, 24],
  textures: {
    GRASS: [0, 0],
    WILDFLOWER: [1, 0],
    PATH_STONE: [2, 0],
    MARBLE_PLAZA: [3, 0],
    ROSE_HEDGE: [4, 0],
    MOSS_CLIFF: [5, 0],
    ROSEWOOD_WALL: [6, 0],
    GROTTO_ROCK: [7, 0],
    GROTTO_FLOOR: [8, 0],
    WOOD_BRIDGE: [9, 0],
    STAIR_N: [10, 0],
    STAIR_S: [11, 0],
    STAIR_E: [12, 0],
    STAIR_W: [13, 0],
    GEO_EMERALD: [14, 0],
    GEO_AMBER: [15, 0],
    GEO_AZURE: [0, 1],
    KOI_WATER_1: [1, 1],
    KOI_WATER_2: [2, 1],
    KOI_WATER_3: [3, 1],
    KOI_WATER_4: [4, 1],
    FOUNTAIN_1: [5, 1],
    FOUNTAIN_2: [6, 1],
    FOUNTAIN_3: [7, 1],
    FOUNTAIN_4: [8, 1],
    LANTERN_1: [9, 1],
    LANTERN_2: [10, 1],
    LANTERN_3: [11, 1],
    LANTERN_4: [12, 1],
    RUNE_POOL_1: [13, 1],
    RUNE_POOL_2: [14, 1],
    RUNE_POOL_3: [15, 1],
    RUNE_POOL_4: [0, 2],
    BRAZIER_1: [1, 2],
    BRAZIER_2: [2, 2],
    BRAZIER_3: [3, 2],
    BRAZIER_4: [4, 2],
    SUNDIAL_PAD: [5, 2],
    GROTTO_PAD: [6, 2],
    BASTION_PAD: [7, 2],
  },
  sideTextures: {
    GRASS: 'MOSS_CLIFF',
    WILDFLOWER: 'MOSS_CLIFF',
    PATH_STONE: 'MOSS_CLIFF',
    MARBLE_PLAZA: 'ROSEWOOD_WALL',
    ROSE_HEDGE: 'MOSS_CLIFF',
    STAIR_N: 'MOSS_CLIFF',
    STAIR_S: 'MOSS_CLIFF',
    STAIR_E: 'MOSS_CLIFF',
    STAIR_W: 'MOSS_CLIFF',
    GROTTO_FLOOR: 'GROTTO_ROCK',
    GEO_EMERALD: 'ROSEWOOD_WALL',
    GEO_AMBER: 'ROSEWOOD_WALL',
    GEO_AZURE: 'ROSEWOOD_WALL',
    SUNDIAL_PAD: 'MARBLE_PLAZA',
    GROTTO_PAD: 'GROTTO_ROCK',
    BASTION_PAD: 'ROSEWOOD_WALL',
  },
  animations: {
    KOI_WATER_1: { frames: ['KOI_WATER_1', 'KOI_WATER_2', 'KOI_WATER_3', 'KOI_WATER_4'], fps: 4 },
    FOUNTAIN_1: { frames: ['FOUNTAIN_1', 'FOUNTAIN_2', 'FOUNTAIN_3', 'FOUNTAIN_4'], fps: 6 },
    LANTERN_1: { frames: ['LANTERN_1', 'LANTERN_2', 'LANTERN_3', 'LANTERN_4'], fps: 5 },
    RUNE_POOL_1: { frames: ['RUNE_POOL_1', 'RUNE_POOL_2', 'RUNE_POOL_3', 'RUNE_POOL_4'], fps: 4 },
    BRAZIER_1: { frames: ['BRAZIER_1', 'BRAZIER_2', 'BRAZIER_3', 'BRAZIER_4'], fps: 7 },
  },
  emissive: {
    LANTERN_1: 1.0,
    RUNE_POOL_1: 1.0,
    BRAZIER_1: 1.0,
    GEO_EMERALD: 0.45,
    GEO_AMBER: 0.45,
    GEO_AZURE: 0.45,
    GROTTO_PAD: 0.5,
  },
  tileLights: {
    LANTERN_1: {
      color: [1.0, 0.78, 0.36],
      range: 4.8,
      intensity: 1.25,
      flicker: { speed: 5, amount: 0.12 },
    },
    RUNE_POOL_1: {
      color: [0.22, 0.92, 1.0],
      range: 5.2,
      intensity: 1.35,
      flicker: { speed: 3, amount: 0.1 },
    },
    BRAZIER_1: {
      color: [1.0, 0.54, 0.2],
      range: 5.0,
      intensity: 1.35,
      flicker: { speed: 7, amount: 0.18 },
    },
  },
  tileEmitters: {
    FOUNTAIN_1: { preset: 'fountain', rate: 6 },
    RUNE_POOL_1: { preset: 'fireflies', rate: 3 },
    BRAZIER_1: { preset: 'embers', rate: 5 },
  },
  tileMetadata: {
    GRASS: { flags: { solid: false } },
    KOI_WATER_1: { flags: { water: true, solid: true } },
    FOUNTAIN_1: { flags: { water: true, solid: true } },
    ROSE_HEDGE: { flags: { solid: true } },
    LANTERN_1: { flags: { solid: true } },
    BRAZIER_1: { flags: { solid: true, hazard: true } },
    PILLAR_3D: { flags: { solid: true } },
    BATTLEMENT_3D: { flags: { solid: true } },
    STAIR_N: { flags: { stairs: true } },
    STAIR_S: { flags: { stairs: true } },
    STAIR_E: { flags: { stairs: true } },
    STAIR_W: { flags: { stairs: true } },
  },
});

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

putJson('tilesets/garden/tiles.json', {
  GRASS: ['FLAT', 'GRASS', 0],
  WILDFLOWER: ['FLAT', 'WILDFLOWER', 0],
  PATH_STONE: ['FLAT', 'PATH_STONE', 0],
  MARBLE_PLAZA: ['FLAT', 'MARBLE_PLAZA', 0],
  GROTTO_FLOOR: ['FLAT', 'GROTTO_FLOOR', 0],
  WOOD_BRIDGE: ['BRIDGE_DECK_3D', 'WOOD_BRIDGE', 0, 'BRIDGE_RAILS_3D', 'ROSEWOOD_WALL', 0],
  STAIR_N: ['STAIR_N_3D', 'STAIR_N', 0],
  STAIR_S: ['STAIR_S_3D', 'STAIR_S', 0],
  STAIR_E: ['STAIR_E_3D', 'STAIR_E', 0],
  STAIR_W: ['STAIR_W_3D', 'STAIR_W', 0],
  GEO_EMERALD: ['FLAT', 'GEO_EMERALD', 0],
  GEO_AMBER: ['FLAT', 'GEO_AMBER', 0],
  GEO_AZURE: ['FLAT', 'GEO_AZURE', 0],
  SUNDIAL_PAD: ['CLOCK_PLINTH_3D', 'SUNDIAL_PAD', 0],
  GROTTO_PAD: ['FLAT', 'GROTTO_PAD', 0],
  BASTION_PAD: ['FLAT', 'BASTION_PAD', 0],
  KOI_WATER: ['FLAT_BLOCKED', 'KOI_WATER_1', -0.25],
  RUNE_POOL: ['FLAT_BLOCKED', 'RUNE_POOL_1', -0.2],
  FOUNTAIN: ['FOUNTAIN_STONE_3D', 'MARBLE_PLAZA', 0, 'FOUNTAIN_WATER_3D', 'FOUNTAIN_1', 0],
  ROSE_HEDGE: ['HEDGE_CURB_3D', 'PATH_STONE', 0, 'HEDGE_CANOPY_3D', 'ROSE_HEDGE', 0],
  ROSEWOOD_WALL: ['BATTLEMENT_3D', 'ROSEWOOD_WALL', 0],
  GROTTO_ROCK: wallBlock('GROTTO_ROCK'),
  PILLAR: ['PILLAR_3D', 'MARBLE_PLAZA', 0],
  GROTTO_PILLAR: ['PILLAR_3D', 'GROTTO_ROCK', 0],
  LANTERN: ['LANTERN_STONE_3D', 'PATH_STONE', 0, 'LANTERN_GLOW_3D', 'LANTERN_1', 0],
  BRAZIER: ['BRAZIER_BASE_3D', 'ROSEWOOD_WALL', 0, 'BRAZIER_FLAME_3D', 'BRAZIER_1', 0],
});

// Character sprites & portraits (distinct 2.5HD archetypes)
const CHARACTERS = {
  aurelia: {
    archetype: 'knight',
    primary: [34, 128, 86],
    secondary: [236, 228, 204],
    cloak: [26, 106, 72],
    pauldron: [242, 198, 82],
    trim: [245, 196, 81],
    hair: [244, 206, 92],
    skin: [246, 212, 186],
    boot: [94, 58, 36],
    eye: [34, 112, 92],
    bg: [22, 68, 50],
  },
  bramble: {
    archetype: 'warden',
    primary: [76, 134, 68],
    secondary: [132, 96, 62],
    cloak: [84, 58, 38],
    pauldron: [164, 138, 84],
    trim: [224, 180, 78],
    hair: [78, 122, 54],
    skin: [222, 186, 152],
    boot: [58, 42, 32],
    eye: [58, 92, 46],
    bg: [42, 54, 34],
  },
  elder_rowan: {
    archetype: 'sage',
    primary: [62, 112, 74],
    secondary: [98, 76, 54],
    cloak: [54, 86, 62],
    pauldron: [188, 158, 94],
    trim: [218, 186, 108],
    hair: [230, 236, 244],
    skin: [234, 196, 170],
    boot: [64, 48, 34],
    eye: [72, 96, 118],
    bg: [46, 44, 34],
  },
  wisp_keeper: {
    archetype: 'spirit',
    primary: [28, 108, 132],
    secondary: [96, 224, 236],
    trim: [148, 248, 255],
    hair: [182, 246, 255],
    skin: [204, 236, 248],
    boot: [26, 68, 86],
    eye: [255, 245, 148],
    outline: [16, 42, 64, 235],
    bg: [18, 46, 68],
  },
  thornstalker: {
    archetype: 'monster',
    primary: [118, 36, 66],
    secondary: [68, 134, 72],
    trim: [220, 74, 108],
    hair: [64, 34, 62],
    skin: [176, 192, 162],
    boot: [46, 24, 34],
    eye: [255, 92, 120],
    outline: [32, 14, 24, 245],
    bg: [68, 22, 42],
  },
  gilded_golem: {
    archetype: 'golem',
    primary: [168, 134, 62],
    secondary: [112, 92, 68],
    trim: [250, 212, 96],
    hair: [245, 198, 74],
    skin: [194, 164, 112],
    boot: [98, 78, 48],
    eye: [96, 236, 255],
    outline: [36, 26, 14, 245],
    bg: [64, 52, 26],
  },
  blight_moth: {
    archetype: 'moth',
    primary: [104, 52, 136],
    secondary: [186, 78, 144],
    trim: [238, 134, 212],
    hair: [132, 68, 168],
    skin: [212, 186, 224],
    boot: [64, 34, 84],
    eye: [255, 210, 92],
    outline: [32, 14, 44, 245],
    bg: [58, 26, 74],
  },
};

/**
 * Creates frames map.
 * @returns {Record<string, any>}
 */
const makeFramesMap = () => ({
  S: [
    [0, 0],
    [96, 0],
    [192, 0],
    [288, 0],
  ],
  W: [
    [0, 128],
    [96, 128],
    [192, 128],
    [288, 128],
  ],
  E: [
    [0, 256],
    [96, 256],
    [192, 256],
    [288, 256],
  ],
  N: [
    [0, 384],
    [96, 384],
    [192, 384],
    [288, 384],
  ],
  SE: [
    [0, 0],
    [96, 0],
    [192, 0],
    [288, 0],
  ],
  SW: [
    [0, 0],
    [96, 0],
    [192, 0],
    [288, 0],
  ],
  NE: [
    [0, 384],
    [96, 384],
    [192, 384],
    [288, 384],
  ],
  NW: [
    [0, 384],
    [96, 384],
    [192, 384],
    [288, 384],
  ],
});

for (const [id, spec] of Object.entries(CHARACTERS)) {
  putFile(`textures/sprites/${id}.png`, generateCharacterSheet(id, spec));
  putFile(`textures/portraits/${id}.png`, generatePortrait(id, spec));
  putJson(`sprites/${id}.json`, {
    type: id === 'aurelia' ? 'avatar' : 'npc',
    src: `sprites/${id}.png`,
    portraitSrc: `portraits/${id}.png`,
    sheetSize: [384, 512],
    tileSize: [96, 128],
    worldSize: id === 'gilded_golem' ? [1.45, 1.9] : [1.2, 1.6],
    defaultAnimation: 'idle',
    billboard: true,
    anchor: [0.5, 0.92],
    hotspotOffset: [0.5, 0.5, 0],
    drawOffset: {
      S: [-0.1, -0.1, 0],
      W: [-0.1, -0.1, 0],
      E: [-0.1, -0.1, 0],
      N: [-0.1, -0.1, 0],
    },
    directions: {
      S: [
        [0, 0],
        [96, 0],
        [192, 0],
        [288, 0],
      ],
      W: [
        [0, 128],
        [96, 128],
        [192, 128],
        [288, 128],
      ],
      E: [
        [0, 256],
        [96, 256],
        [192, 256],
        [288, 256],
      ],
      N: [
        [0, 384],
        [96, 384],
        [192, 384],
        [288, 384],
      ],
    },
    frames: makeFramesMap(),
    animations: {
      idle: { frames: [0, 2], speed: 2, loop: true },
      walk: { frames: [0, 1, 2, 3], speed: 8, loop: true },
      attack: { frames: [1, 2, 3, 0], speed: 12, loop: false },
      skill: { frames: [2, 3, 1, 0], speed: 10, loop: false },
      hit: { frames: [3, 0], speed: 8, loop: false },
    },
  });
}

for (const prop of ['chest', 'sundial', 'portal_arch', 'lantern_post']) {
  putFile(`textures/sprites/${prop}.png`, generatePropSheet(prop));
  putJson(`sprites/${prop}.json`, {
    type: 'object',
    src: `sprites/${prop}.png`,
    sheetSize: [96, 64],
    tileSize: [48, 64],
    defaultAnimation: 'idle',
    billboard: true,
    blocking: prop !== 'portal_arch',
    anchor: [0.5, 0.9],
    hotspotOffset: [0.5, 0.5, 0],
    drawOffset: { S: [-0.2, -0.1, 0], W: [-0.2, -0.1, 0], E: [-0.2, -0.1, 0], N: [-0.2, -0.1, 0] },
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
      SE: [
        [0, 0],
        [48, 0],
      ],
      SW: [
        [0, 0],
        [48, 0],
      ],
      NE: [
        [0, 0],
        [48, 0],
      ],
      NW: [
        [0, 0],
        [48, 0],
      ],
    },
    animations: {
      idle: { frames: [0, 1], speed: 2, loop: true },
      opened: { frames: [1], speed: 1, loop: true },
    },
  });
}

// Official Kenney CC0 Studio OGG Music & SFX
const AUDIO_MAP = [
  ['Music Loops/Loops/Farm Frolics.ogg', 'audio/music/garden_serenade.ogg'],
  ['Music Loops/Loops/Night at the Beach.ogg', 'audio/music/grotto_whispers.ogg'],
  ['Music Loops/Loops/Mission Plausible.ogg', 'audio/music/bastion_tactics.ogg'],
  ['Interface Sounds/Audio/confirmation_002.ogg', 'audio/sfx/chime.ogg'],
  ['Impact Sounds/Audio/impactMetal_heavy_000.ogg', 'audio/sfx/hit.ogg'],
  ['Interface Sounds/Audio/glass_004.ogg', 'audio/sfx/spell.ogg'],
];
const importedAudio = [];
for (const [srcRel, destRel] of AUDIO_MAP) {
  if (copyAsset(path.join(ASSETS_AUDIO, srcRel), destRel)) importedAudio.push(destRel);
}
putJson('universe.json', {
  universeId: 'pixospritz-festival',
  name: 'PixoSpritz Federated Realms',
  version: '1.0.0',
  worldId: 'verdant-sanctum',
  saveNamespace: 'universe:pixospritz-festival/world:verdant-sanctum',
  portals: {
    allowOutbound: true,
    allowInbound: true,
    transferableKeys: ['sunblade_blessing', 'aether_shards', 'spire_rekindled'],
  },
  linkedWorlds: [
    {
      worldId: 'emberfall-haven',
      uri: 'pxz://pixospritz-festival/emberfall-haven#obsidian_sanctum',
      packageUrl: '../demos/emberfall-haven/emberfall-haven.pxz',
      label: 'Emberfall Haven — Obsidian Sanctum',
    },
  ],
});

// ---------------------------------------------------------------------------
// Maps: Zone 1 — sunlit_terrace (18x16), Zone 2 — whispering_grotto (14x12), Zone 3 — rosewood_bastion (16x14)
// ---------------------------------------------------------------------------
/**
 * Builds sunlit terrace.
 */
function buildSunlitTerrace() {
  const W = 18;
  const H = 16;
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
      const border = x === 0 || y === 0 || x === W - 1 || y === H - 1;
      if (border && !(x >= 16 && y >= 7 && y <= 8)) {
        tile = 'ROSE_HEDGE';
        z = 0;
        attr = { walkable: false };
      } else if (y <= 5 && x >= 5 && x <= 12) {
        z = y <= 3 ? 2 : 1;
        tile = y <= 3 ? 'MARBLE_PLAZA' : 'PATH_STONE';
      }
      if (y === 4 && (x === 8 || x === 9)) {
        tile = 'STAIR_N';
        z = 1;
      }
      if (y === 6 && (x === 8 || x === 9)) {
        tile = 'STAIR_N';
        z = 0;
      }
      if ((x === 8 || x === 9) && y >= 7 && y <= 13) tile = 'PATH_STONE';
      if (y >= 8 && y <= 9 && x >= 3 && x <= 16) tile = 'PATH_STONE';
      if ((x === 4 || x === 5) && (y === 11 || y === 12)) {
        tile = 'KOI_WATER';
        attr = { walkable: false };
      }
      if ((x === 12 || x === 13) && (y === 11 || y === 12)) {
        tile = 'KOI_WATER';
        attr = { walkable: false };
      }
      if (x === 8 && y === 9) {
        tile = 'FOUNTAIN';
        z = 0;
        attr = { walkable: false };
      }
      if ((x === 6 || x === 11) && (y === 1 || y === 3)) {
        tile = 'PILLAR';
        z = 2;
        attr = { walkable: false };
      }
      if (x === 8 && y === 2) {
        tile = 'SUNDIAL_PAD';
        z = 2;
      }
      if (x === 2 && y === 8) {
        tile = 'GROTTO_PAD';
        z = 0;
      }
      if ((x === 15 || x === 16) && (y === 7 || y === 8)) {
        tile = 'WOOD_BRIDGE';
        z = 0;
      }
      if (
        (x === 2 && y === 2) ||
        (x === 15 && y === 2) ||
        (x === 2 && y === 13) ||
        (x === 15 && y === 13) ||
        (x === 6 && y === 7) ||
        (x === 11 && y === 7)
      ) {
        tile = 'LANTERN';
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
  putJson('maps/sunlit_terrace/cells.json', cells);
  putJson('maps/sunlit_terrace/heights.json', heights);
  putJson('maps/sunlit_terrace/attributes.json', attrs);
  putJson('maps/sunlit_terrace/map.json', {
    name: 'Sunlit Terrace',
    mode: 'explore',
    tileset: 'garden',
    bounds: [0, 0, W, H],
    skyboxShader: 'morning',
    audioSrc: 'audio/music/garden_serenade.ogg',
    atmosphere: {
      sunDirection: [0.45, -0.55, 0.72],
      sunColor: [1.0, 0.94, 0.8],
      sunIntensity: 1.2,
      skyAmbient: [0.55, 0.66, 0.86],
      groundAmbient: [0.28, 0.36, 0.24],
      fogColor: [0.85, 0.9, 0.82],
      fogDensity: 0.22,
      fogHeightFalloff: 0.3,
    },
    objects: [
      { id: 'garden_tree_nw', type: 'tree-high', pos: [3, 3, 0], scale: [1.0, 1.0, 1.0] },
      { id: 'garden_tree_ne', type: 'tree-crooked', pos: [14, 3, 0], scale: [1.0, 1.0, 1.0] },
      { id: 'garden_gate_w', type: 'hedge-gate', pos: [2, 8, 0], scale: [0.95, 0.95, 0.95] },
      { id: 'garden_banner_e', type: 'banner-green', pos: [15, 6, 0], scale: [0.9, 0.9, 0.9] },
      { id: 'garden_lantern_sw', type: 'lantern', pos: [6, 13, 0], scale: [0.9, 0.9, 0.9] },
    ],
    portals: [
      {
        id: 'federated_emberfall',
        pos: [12, 2, 2],
        targetUri: 'pxz://pixospritz-festival/emberfall-haven#obsidian_sanctum',
        transition: 'swirl',
      },
    ],
    emitters: [
      { id: 'garden_petals_1', preset: 'petals', pos: [6, 8, 3.2], rate: 5, radius: 7 },
      { id: 'garden_pollen_1', preset: 'pollen', pos: [12, 8, 2.4], rate: 4, radius: 6 },
    ],
    sprites: [
      { id: 'avatar', type: 'aurelia', pos: [9, 12, 0], facing: 'N' },
      {
        id: 'elder_rowan',
        type: 'elder_rowan',
        pos: [10, 8, 0],
        facing: 'W',
        scripts: { onInteract: 'sprite/elder_rowan' },
      },
      {
        id: 'bramble',
        type: 'bramble',
        pos: [14, 8, 0],
        facing: 'W',
        scripts: { onInteract: 'sprite/bramble_talk' },
      },
      {
        id: 'sundial',
        type: 'sundial',
        pos: [8, 2, 2],
        facing: 'S',
        scripts: { onInteract: 'sprite/sundial_secret' },
      },
      {
        id: 'grotto_portal',
        type: 'portal_arch',
        pos: [2, 8, 0],
        facing: 'E',
        zones: ['whispering_grotto'],
        scripts: { onInteract: 'sprite/grotto_portal' },
      },
      {
        id: 'bastion_portal',
        type: 'portal_arch',
        pos: [16, 8, 0],
        facing: 'W',
        zones: ['rosewood_bastion'],
        scripts: { onInteract: 'sprite/bastion_portal' },
      },
      {
        id: 'federated_emberfall_gate',
        type: 'portal_arch',
        pos: [12, 2, 2],
        facing: 'S',
        scripts: { onInteract: 'sprite/federated_emberfall' },
      },
    ],
    scripts: [{ id: 'terrace_init', trigger: 'zone/terrace_load' }],
  });
}

/**
 * Builds whispering grotto.
 */
function buildWhisperingGrotto() {
  const W = 14;
  const H = 12;
  const cells = [];
  const heights = [];
  const attrs = [];
  for (let y = 0; y < H; y++) {
    const cr = [];
    const hr = [];
    const ar = [];
    for (let x = 0; x < W; x++) {
      let tile = 'GROTTO_FLOOR';
      let z = 0;
      let attr = { walkable: true };
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
        tile = 'GROTTO_ROCK';
        z = 2;
        attr = { walkable: false };
      } else if (
        (x >= 2 && x <= 4 && y >= 2 && y <= 3) ||
        (x >= 9 && x <= 11 && y >= 8 && y <= 9)
      ) {
        tile = 'RUNE_POOL';
        attr = { walkable: false };
      } else if (x >= 5 && x <= 8 && y <= 3) {
        z = 1;
        tile = 'MARBLE_PLAZA';
      }
      if (y === 4 && (x === 6 || x === 7)) {
        tile = 'STAIR_N';
        z = 0;
      }
      if ((x === 5 || x === 8) && (y === 1 || y === 3)) {
        tile = 'GROTTO_PILLAR';
        z = 1;
        attr = { walkable: false };
      }
      if (x === 11 && y === 6) tile = 'GROTTO_PAD';
      cr.push(tile);
      hr.push(z);
      ar.push(attr);
    }
    cells.push(cr);
    heights.push(hr);
    attrs.push(ar);
  }
  putJson('maps/whispering_grotto/cells.json', cells);
  putJson('maps/whispering_grotto/heights.json', heights);
  putJson('maps/whispering_grotto/attributes.json', attrs);
  putJson('maps/whispering_grotto/map.json', {
    name: 'Whispering Grotto',
    mode: 'explore',
    tileset: 'garden',
    bounds: [0, 0, W, H],
    skyboxShader: 'cosmic',
    audioSrc: 'audio/music/grotto_whispers.ogg',
    atmosphere: {
      sunDirection: [-0.35, -0.45, 0.82],
      sunColor: [0.62, 0.82, 1.0],
      sunIntensity: 0.72,
      skyAmbient: [0.24, 0.36, 0.56],
      groundAmbient: [0.12, 0.22, 0.28],
      fogColor: [0.1, 0.18, 0.28],
      fogDensity: 0.38,
      fogHeightFalloff: 0.25,
    },
    emitters: [
      { id: 'grotto_fireflies', preset: 'fireflies', pos: [7, 6, 1.8], rate: 5, radius: 5 },
    ],
    sprites: [
      { id: 'avatar', type: 'aurelia', pos: [10, 6, 0], facing: 'W' },
      {
        id: 'wisp_keeper',
        type: 'wisp_keeper',
        pos: [7, 5, 0],
        facing: 'S',
        scripts: { onInteract: 'sprite/wisp_keeper' },
      },
      {
        id: 'relic_chest',
        type: 'chest',
        pos: [6, 2, 1],
        facing: 'S',
        scripts: { onInteract: 'sprite/relic_chest' },
      },
      {
        id: 'terrace_return',
        type: 'portal_arch',
        pos: [11, 6, 0],
        facing: 'W',
        zones: ['sunlit_terrace'],
        scripts: { onInteract: 'sprite/terrace_return' },
      },
    ],
    scripts: [{ id: 'grotto_init', trigger: 'zone/grotto_load' }],
  });
}

/**
 * Builds rosewood bastion.
 */
function buildRosewoodBastion() {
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
      let tile = (x + y) % 2 === 0 ? 'MARBLE_PLAZA' : 'PATH_STONE';
      let z = 0;
      let attr = { walkable: true };
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
        tile = 'ROSEWOOD_WALL';
        z = 2;
        attr = { walkable: false };
      } else if (y <= 4 && x >= 4 && x <= 11) {
        z = y <= 2 ? 2 : 1;
      } else if (x >= 2 && x <= 4 && y >= 5 && y <= 8) {
        z = 1;
      } else if (x >= 11 && x <= 13 && y >= 5 && y <= 8) {
        z = 1;
      }
      if (y === 5 && (x === 7 || x === 8)) {
        tile = 'STAIR_N';
        z = 0;
      }
      if (y === 3 && (x === 7 || x === 8)) {
        tile = 'STAIR_N';
        z = 1;
      }
      if (x === 3 && y === 6) {
        tile = 'GEO_AMBER';
        attr = { walkable: true, geoColor: 'yellow', geoSymbol: 'atk_up_50' };
      }
      if (x === 12 && y === 6) {
        tile = 'GEO_AZURE';
        attr = { walkable: true, geoColor: 'blue', geoSymbol: 'def_up_50' };
      }
      if (x === 7 && y === 7) {
        tile = 'GEO_EMERALD';
        attr = { walkable: true, geoColor: 'green', geoSymbol: 'regen' };
      }
      if ((x === 5 || x === 10) && y === 1) {
        tile = 'PILLAR';
        z = 2;
        attr = { walkable: false };
      }
      if (
        (x === 3 && y === 2) ||
        (x === 12 && y === 2) ||
        (x === 2 && y === 11) ||
        (x === 13 && y === 11)
      ) {
        tile = 'BRAZIER';
        z = 0;
        attr = { walkable: false };
      }
      if (x === 7 && y === 12) tile = 'BASTION_PAD';
      cr.push(tile);
      hr.push(z);
      ar.push(attr);
    }
    cells.push(cr);
    heights.push(hr);
    attrs.push(ar);
  }
  putJson('maps/rosewood_bastion/cells.json', cells);
  putJson('maps/rosewood_bastion/heights.json', heights);
  putJson('maps/rosewood_bastion/attributes.json', attrs);
  putJson('maps/rosewood_bastion/map.json', {
    name: 'Rosewood Bastion',
    mode: 'tactics',
    tileset: 'garden',
    bounds: [0, 0, W, H],
    skyboxShader: 'sunset',
    audioSrc: 'audio/music/bastion_tactics.ogg',
    atmosphere: {
      sunDirection: [0.6, -0.45, 0.65],
      sunColor: [1.0, 0.84, 0.62],
      sunIntensity: 1.15,
      skyAmbient: [0.46, 0.42, 0.62],
      groundAmbient: [0.24, 0.2, 0.22],
      fogColor: [0.42, 0.34, 0.44],
      fogDensity: 0.24,
      fogHeightFalloff: 0.28,
    },
    objects: [
      { id: 'bastion_pillar_w', type: 'pillar-stone', pos: [4, 2, 2], scale: [1.0, 1.0, 1.0] },
      { id: 'bastion_pillar_e', type: 'pillar-stone', pos: [11, 2, 2], scale: [1.0, 1.0, 1.0] },
      {
        id: 'bastion_banner_w',
        type: 'banner-green',
        pos: [2, 5, 1],
        scale: [0.95, 0.95, 0.95],
      },
      {
        id: 'bastion_banner_e',
        type: 'banner-green',
        pos: [13, 5, 1],
        scale: [0.95, 0.95, 0.95],
      },
    ],
    emitters: [{ id: 'bastion_petals', preset: 'petals', pos: [8, 7, 3.0], rate: 3, radius: 6 }],
    sprites: [
      { id: 'aurelia', type: 'aurelia', pos: [7, 11, 0], facing: 'N', faction: 'player' },
      { id: 'bramble', type: 'bramble', pos: [8, 11, 0], facing: 'N', faction: 'player' },
      { id: 'thornstalker', type: 'thornstalker', pos: [5, 4, 1], facing: 'S', faction: 'enemy' },
      { id: 'blight_moth', type: 'blight_moth', pos: [11, 4, 1], facing: 'S', faction: 'enemy' },
      { id: 'gilded_golem', type: 'gilded_golem', pos: [8, 2, 2], facing: 'S', faction: 'enemy' },
    ],
    scripts: [{ id: 'bastion_init', trigger: 'zone/bastion_load' }],
  });
}

buildSunlitTerrace();
buildWhisperingGrotto();
buildRosewoodBastion();

// ---------------------------------------------------------------------------
// Modes: explore & tactics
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
    cancel: ['Escape'],
  },
});

putFile(
  'modes/explore/setup.pxs',
  `-- Verdant Sanctum Explore Mode Setup
ExploreState = ExploreState or {
  speed = 0.095,
  cooldown = 0,
  lastPrompt = nil
}

pixos.register_mode('explore', {
  picker = true,
  setup = function(params)
    pixos.camera_hd2d_preset()
    pixos.bind_camera('avatar')
    pixos.hide_action_menu()
    pixos.update_turn_order({})
    pixos.update_health_bar('Aurelia', 160, 160)
    pixos.update_mp_bar('Aurelia', 50, 50)
    pixos.update_health_bar('Bramble', 210, 210)
    pixos.update_mp_bar('Bramble', 40, 40)
    return {}
  end,
  teardown = function(params)
    pixos.hide_interaction_prompt()
  end
})
`
);

putFile(
  'modes/explore/update.pxs',
  `-- Verdant Sanctum Explore Mode Update
return function(time, params)
  local world = pixos.get_world()
  if world and pixos.from(world, 'isPaused') then return end
  if ExploreState.cooldown > 0 then
    ExploreState.cooldown = math.max(0, ExploreState.cooldown - 16.67)
  end

  if pixos.is_input_locked() or (world and (pixos.from(world, '_pendingMessage') or pixos.from(world, '_pendingChoice'))) then
    return
  end

  if pixos.is_action_pressed('cam_left') then pixos.camera_snap_yaw(-90) end
  if pixos.is_action_pressed('cam_right') then pixos.camera_snap_yaw(90) end
  if pixos.is_action_pressed('cam_pitch') then pixos.camera_cycle_pitch() end

  if pixos.is_action_pressed('battle') then
    pixos.hide_interaction_prompt()
    pixos.load_zone('rosewood_bastion')
    pixos.set_mode('tactics')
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
    local rel = pixos.camera_move_relative(dx, dy)
    local rfx = (rel and pixos.from(rel, 'fx')) or dx
    local rfy = (rel and pixos.from(rel, 'fy')) or dy
    local mag = math.sqrt(rfx * rfx + rfy * rfy)
    if mag > 0.001 then
      local sx = (rfx / mag) * ExploreState.speed
      local sy = (rfy / mag) * ExploreState.speed
      local nx, ny = pos[1] + sx, pos[2] + sy
      if pixos.can_walk(nx, ny, 'avatar') then
        pixos.move_sprite('avatar', sx, sy)
      end
    end
  end

  -- Check clickable object / NPC interaction
  local zone = pixos.get_world() and pixos.from(world, 'currentZoneId') or 'sunlit_terrace'
  local targets = {}
  if zone == 'sunlit_terrace' then
    targets = {
      { id = 'elder_rowan', x = 10, y = 8, prompt = '[E] Speak with Elder Rowan', script = 'sprite/elder_rowan' },
      { id = 'bramble', x = 14, y = 8, prompt = '[E] Check with Bramble', script = 'sprite/bramble_talk' },
      { id = 'sundial', x = 8, y = 2, prompt = '[E] Inspect Grand Sun-Dial', script = 'sprite/sundial_secret' },
      { id = 'grotto_portal', x = 2, y = 8, prompt = '[E] Enter Secret Whispering Grotto', script = 'sprite/grotto_portal' },
      { id = 'bastion_portal', x = 16, y = 8, prompt = '[E] Cross Bridge -> Rosewood Bastion (Battle)', script = 'sprite/bastion_portal' },
      { id = 'federated_emberfall_gate', x = 12, y = 2, prompt = '[E] Step into Federated Portal (Emberfall Haven)', script = 'sprite/federated_emberfall' },
    }
  elseif zone == 'whispering_grotto' then
    targets = {
      { id = 'wisp_keeper', x = 7, y = 5, prompt = '[E] Listen to Wisp Keeper', script = 'sprite/wisp_keeper' },
      { id = 'relic_chest', x = 6, y = 2, prompt = '[E] Open Sunblade Relic Chest', script = 'sprite/relic_chest' },
      { id = 'terrace_return', x = 11, y = 6, prompt = '[E] Return to Sunlit Terrace', script = 'sprite/terrace_return' },
    }
  end

  local near = nil
  local bestDist = 2.0
  for _, t in ipairs(targets) do
    local d = math.sqrt((pos[1] - t.x) ^ 2 + (pos[2] - t.y) ^ 2)
    if d < bestDist then
      bestDist = d
      near = t
    end
  end

  if near then
    if ExploreState.lastPrompt ~= near.prompt then
      pixos.show_interaction_prompt(near.prompt)
      ExploreState.lastPrompt = near.prompt
    end
    if ExploreState.cooldown <= 0 and pixos.is_action_pressed('interact') then
      ExploreState.cooldown = 350
      pixos.run_trigger(near.script)
    end
  elseif ExploreState.lastPrompt then
    pixos.hide_interaction_prompt()
    ExploreState.lastPrompt = nil
  end
end
`
);

putFile(
  'modes/explore/teardown.pxs',
  `pixos.hide_interaction_prompt()\npixos.hide_action_menu()\n`
);

putJson('modes/tactics/mode.json', {
  name: 'tactics',
  setup: 'setup.pxs',
  update: 'update.pxs',
  mappings: {
    cursor_up: ['w', 'ArrowUp'],
    cursor_down: ['s', 'ArrowDown'],
    cursor_left: ['a', 'ArrowLeft'],
    cursor_right: ['d', 'ArrowRight'],
    confirm: ['e', 'Enter', ' '],
    switch_unit: ['Tab'],
    cam_left: ['q'],
    cam_right: ['r'],
    cam_pitch: ['c'],
    explore: ['Escape'],
  },
});

putFile(
  'modes/tactics/setup.pxs',
  `-- Verdant Sanctum 3D Tactical RPG Mode Setup
Tactics = Tactics or {
  turn = 1,
  phase = 'player', -- 'player' | 'enemy' | 'victory' | 'defeat'
  substate = 'command', -- 'command' | 'move' | 'attack' | 'skill'
  activeId = 'aurelia',
  cursorX = 7,
  cursorY = 11,
  cursorCool = 0,
  combo = 0,
  moveAnim = nil,
  enemyQueue = nil,
  enemyTimer = 0,
  reachable = {},
  targets = {},
  units = {}
}

function tactics_init_units()
  local blessing = pixos.get_flag('sunblade_blessing') and 15 or 0
  Tactics.turn = 1
  Tactics.phase = 'player'
  Tactics.substate = 'command'
  Tactics.activeId = 'aurelia'
  Tactics.combo = 0
  Tactics.moveAnim = nil
  Tactics.enemyQueue = nil
  Tactics.enemyTimer = 0
  Tactics.units = {
    aurelia = { id = 'aurelia', name = 'Aurelia', team = 'ally', x = 7, y = 11, hp = 160, maxHp = 160, sp = 50, maxSp = 50, mv = 5, atk = 48 + blessing, moved = false, acted = false },
    bramble = { id = 'bramble', name = 'Bramble', team = 'ally', x = 8, y = 11, hp = 210, maxHp = 210, sp = 40, maxSp = 40, mv = 4, atk = 42, moved = false, acted = false },
    thornstalker = { id = 'thornstalker', name = 'Thornstalker', team = 'enemy', x = 5, y = 4, hp = 110, maxHp = 110, atk = 28 },
    blight_moth = { id = 'blight_moth', name = 'Blight Moth', team = 'enemy', x = 11, y = 4, hp = 95, maxHp = 95, atk = 25 },
    gilded_golem = { id = 'gilded_golem', name = 'Gilded Golem', team = 'enemy', x = 8, y = 2, hp = 175, maxHp = 175, atk = 34 },
  }
end

function tactics_sync_ui()
  local order = {}
  for _, id in ipairs({ 'aurelia', 'bramble', 'thornstalker', 'blight_moth', 'gilded_golem' }) do
    local u = Tactics.units[id]
    if u and u.hp > 0 then
      pixos.update_health_bar(u.name, u.hp, u.maxHp)
      if u.maxSp then pixos.update_mp_bar(u.name, u.sp, u.maxSp) end
      table.insert(order, {
        name = u.name,
        team = u.team,
        active = (Tactics.phase == 'player' and id == Tactics.activeId) or (Tactics.phase == 'enemy' and u.team == 'enemy')
      })
    end
  end
  pixos.update_turn_order(order)
end

function tactics_geo_bonus(x, y)
  if x == 3 and y == 6 then return 1.3, 'AMBER MIGHT (+30%)' end
  if x == 12 and y == 6 then return 1.0, 'AZURE WARD (+25% DEF)' end
  return 1.0, nil
end

function tactics_unit_at(gx, gy)
  for id, u in pairs(Tactics.units) do
    if u.hp > 0 and u.x == gx and u.y == gy then return id, u end
  end
  return nil, nil
end

function tactics_compute_reachable(unit)
  local list = {}
  for gy = 1, 12 do
    for gx = 1, 14 do
      local dist = math.abs(gx - unit.x) + math.abs(gy - unit.y)
      if dist > 0 and dist <= unit.mv and pixos.can_walk(gx + 0.5, gy + 0.5, unit.id) then
        local occ = tactics_unit_at(gx, gy)
        if not occ then
          table.insert(list, { x = gx, y = gy })
        end
      end
    end
  end
  Tactics.reachable = list
  pixos.highlight_tiles(list, 'reachable')
end

function tactics_compute_targets(unit, maxRange)
  local list = {}
  for id, u in pairs(Tactics.units) do
    if u.team == 'enemy' and u.hp > 0 then
      local dist = math.abs(u.x - unit.x) + math.abs(u.y - unit.y)
      if dist <= maxRange then
        table.insert(list, { x = u.x, y = u.y, targetId = id })
      end
    end
  end
  Tactics.targets = list
  pixos.highlight_tiles(list, 'targetable')
end

function tactics_open_command(unitId)
  local u = Tactics.units[unitId]
  if not u then return end
  Tactics.activeId = unitId
  Tactics.substate = 'command'
  Tactics.cursorX = u.x
  Tactics.cursorY = u.y
  pixos.clear_tile_highlights()
  pixos.set_tile_overlay(3, { { x = u.x, y = u.y } }, 210)
  pixos.bind_camera(unitId)
  pixos.show_interaction_prompt(u.name .. ' — Choose command · Right-drag Orbit · Wheel Zoom · Tab Switch')
  local items = {}
  if not u.moved then table.insert(items, 'Move') end
  if not u.acted then
    table.insert(items, 'Attack')
    table.insert(items, u.id == 'aurelia' and 'Sunburst Nova (15 SP)' or 'Thorn Bastion (12 SP)')
  end
  table.insert(items, 'Switch Ally')
  table.insert(items, 'End Turn')
  pixos.show_action_menu({ unit = u.name, items = items })
  tactics_sync_ui()
end

function tactics_face_step(unitId, fx, fy, tx, ty)
  local dx = tx - fx
  local dy = ty - fy
  if math.abs(dx) >= math.abs(dy) and dx ~= 0 then
    pixos.set_sprite_facing(unitId, dx > 0 and 'E' or 'W')
  elseif dy ~= 0 then
    pixos.set_sprite_facing(unitId, dy > 0 and 'S' or 'N')
  end
end

function tactics_move_unit(u, tx, ty)
  local path = pixos.find_path(u.x, u.y, tx, ty)
  local steps = {}
  if path then
    for _, step in ipairs(path) do
      local sx = pixos.from(step, 'x')
      local sy = pixos.from(step, 'y')
      if sx and sy and not (sx == u.x and sy == u.y) then
        table.insert(steps, { x = sx, y = sy })
      end
    end
  end
  local last = steps[#steps]
  if not last or last.x ~= tx or last.y ~= ty then
    table.insert(steps, { x = tx, y = ty })
  end
  pixos.clear_tile_highlights()
  pixos.hide_action_menu()
  pixos.play_sprite_anim(u.id, 'walk')
  Tactics.moveAnim = {
    unit = u,
    steps = steps,
    index = 1,
    timer = 0,
    stepMs = 110
  }
end

function tactics_step_move_anim(dt)
  local anim = Tactics.moveAnim
  if not anim then return false end
  anim.timer = anim.timer - dt
  if anim.timer > 0 then return true end
  local u = anim.unit
  local step = anim.steps[anim.index]
  if step then
    tactics_face_step(u.id, u.x, u.y, step.x, step.y)
    pixos.set_sprite_pos(u.id, step.x, step.y)
    u.x = step.x
    u.y = step.y
    anim.index = anim.index + 1
    anim.timer = anim.stepMs
    return true
  end
  Tactics.moveAnim = nil
  u.moved = true
  pixos.play_sprite_anim(u.id, 'idle')
  if u.x == 7 and u.y == 7 then
    u.hp = math.min(u.maxHp, u.hp + 20)
    pixos.play_pixel_vfx('heal_aura', { targetId = u.id })
    pixos.show_damage_number(u.x, u.y, 20, { type = 'heal' })
  end
  tactics_open_command(u.id)
  return true
end

function tactics_check_victory()
  for _, u in pairs(Tactics.units) do
    if u.team == 'enemy' and u.hp > 0 then return false end
  end
  Tactics.phase = 'victory'
  Tactics.enemyQueue = nil
  pixos.clear_tile_highlights()
  pixos.hide_action_menu()
  pixos.hide_interaction_prompt()
  pixos.show_banner('BASTION LIBERATED!', '#f5c451', 2400)
  pixos.sync({
    pixos.play_cutscene('cutscenes/bastion_victory.pxc'),
    function()
      pixos.show_battle_results({
        victory = true,
        title = 'Rosewood Bastion Cleared',
        summary = 'The blight has lifted from the sanctum courtyard.',
        returnZone = 'sunlit_terrace',
        returnMode = 'explore',
        rewards = {
          'Suncrest Laurel Earned',
          'Aurelia & Bramble +120 EXP',
          'Press Enter / Esc or Continue to Return to Sunlit Terrace'
        }
      })
    end
  })
  return true
end

function tactics_execute_strike(attacker, target, skillMult, particleColor)
  pixos.clear_tile_highlights()
  tactics_face_step(attacker.id, attacker.x, attacker.y, target.x, target.y)
  pixos.play_sprite_anim(attacker.id, skillMult > 1.2 and 'skill' or 'attack')
  pixos.play_sfx(skillMult > 1.2 and 'audio/sfx/spell.ogg' or 'audio/sfx/hit.ogg')
  pixos.play_pixel_vfx(skillMult > 1.2 and 'fire' or 'slash', { targetId = target.id })
  pixos.emit_particles({ target.x + 0.5, target.y + 0.5, 1.0 }, {
    count = 36, life = 900, speed = 0.08, spread = 1.2, size = 0.16,
    color = particleColor, gravity = { 0, 0, -0.0015 }
  })
  pixos.hit_stop(80)
  pixos.screen_shake(0.32, 220)

  Tactics.combo = Tactics.combo + 1
  local mult, geoTag = tactics_geo_bonus(attacker.x, attacker.y)
  local atkZ = pixos.get_cell_height(attacker.x, attacker.y)
  local tgtZ = pixos.get_cell_height(target.x, target.y)
  local highGround = atkZ > tgtZ and 1.25 or 1.0
  local dmg = math.floor(attacker.atk * skillMult * mult * highGround)
  target.hp = math.max(0, target.hp - dmg)
  pixos.play_sprite_anim(target.id, 'hit')
  pixos.show_damage_number(target.x, target.y, dmg, { type = highGround > 1 and 'crit' or 'damage' })
  if Tactics.combo >= 2 then
    pixos.show_combo(Tactics.combo, geoTag or 'SANCTUM CHAIN')
  end
  if target.hp <= 0 then
    pixos.destroy_sprite(target.id)
  end
  attacker.acted = true
  tactics_sync_ui()
  if not tactics_check_victory() then
    local other = attacker.id == 'aurelia' and Tactics.units.bramble or Tactics.units.aurelia
    if other and other.hp > 0 and not other.acted then
      tactics_open_command(other.id)
    else
      tactics_enemy_phase()
    end
  end
end

function tactics_check_defeat()
  for _, u in pairs(Tactics.units) do
    if u.team == 'ally' and u.hp > 0 then return false end
  end
  Tactics.phase = 'defeat'
  Tactics.enemyQueue = nil
  pixos.clear_tile_highlights()
  pixos.hide_action_menu()
  pixos.hide_interaction_prompt()
  pixos.show_banner('PARTY FALLEN...', '#ef4444', 2400)
  pixos.show_battle_results({
    victory = false,
    title = 'Rosewood Bastion — Defeat',
    summary = 'Both knights fell in battle. Retreat to Verdant Sanctum to recover.',
    returnZone = 'sunlit_terrace',
    returnMode = 'explore',
    rewards = { 'Press Enter / Esc or Continue to Return to Sunlit Terrace' }
  })
  return true
end

function tactics_enemy_phase()
  Tactics.phase = 'enemy'
  pixos.hide_action_menu()
  pixos.clear_tile_highlights()
  pixos.show_banner('ENEMY TURN', '#ef4444', 1100)
  tactics_sync_ui()

  local queue = {}
  for _, eid in ipairs({ 'thornstalker', 'blight_moth', 'gilded_golem' }) do
    local enemy = Tactics.units[eid]
    if enemy and enemy.hp > 0 then
      table.insert(queue, eid)
    end
  end
  Tactics.enemyQueue = queue
  Tactics.enemyTimer = 650
end

function tactics_step_enemy_phase(dt)
  if Tactics.phase ~= 'enemy' then return end
  Tactics.enemyTimer = Tactics.enemyTimer - dt
  if Tactics.enemyTimer > 0 then return end

  if Tactics.enemyQueue and #Tactics.enemyQueue > 0 then
    local eid = table.remove(Tactics.enemyQueue, 1)
    local enemy = Tactics.units[eid]
    if enemy and enemy.hp > 0 then
      pixos.bind_camera(enemy.id)
      local bestAlly = nil
      local bestDist = 999
      for _, aid in ipairs({ 'aurelia', 'bramble' }) do
        local ally = Tactics.units[aid]
        if ally and ally.hp > 0 then
          local d = math.abs(ally.x - enemy.x) + math.abs(ally.y - enemy.y)
          if d < bestDist then bestDist = d; bestAlly = ally end
        end
      end
      if bestAlly then
        if bestDist > 1 then
          local nx, ny = enemy.x, enemy.y
          local sx = enemy.x + (bestAlly.x > enemy.x and 1 or (bestAlly.x < enemy.x and -1 or 0))
          local sy = enemy.y + (bestAlly.y > enemy.y and 1 or (bestAlly.y < enemy.y and -1 or 0))
          if sx ~= enemy.x and not tactics_unit_at(sx, enemy.y) and pixos.can_walk(sx + 0.5, enemy.y + 0.5, enemy.id) then
            nx = sx
          elseif sy ~= enemy.y and not tactics_unit_at(enemy.x, sy) and pixos.can_walk(enemy.x + 0.5, sy + 0.5, enemy.id) then
            ny = sy
          end
          tactics_face_step(enemy.id, enemy.x, enemy.y, nx, ny)
          enemy.x = nx
          enemy.y = ny
          pixos.play_sprite_anim(enemy.id, 'walk')
          pixos.set_sprite_pos(enemy.id, enemy.x, enemy.y)
        end
        local dNow = math.abs(bestAlly.x - enemy.x) + math.abs(bestAlly.y - enemy.y)
        if dNow <= 2 then
          tactics_face_step(enemy.id, enemy.x, enemy.y, bestAlly.x, bestAlly.y)
          pixos.play_sprite_anim(enemy.id, 'attack')
          local dmg = enemy.atk
          if bestAlly.x == 12 and bestAlly.y == 6 then dmg = math.floor(dmg * 0.75) end
          bestAlly.hp = math.max(0, bestAlly.hp - dmg)
          pixos.play_sfx('audio/sfx/hit.ogg')
          pixos.play_pixel_vfx('slash', { targetId = bestAlly.id })
          pixos.play_sprite_anim(bestAlly.id, 'hit')
          pixos.show_damage_number(bestAlly.x, bestAlly.y, dmg, { type = 'damage' })
        end
      end
    end
    tactics_sync_ui()
    if tactics_check_defeat() then
      return
    end
    Tactics.enemyTimer = 520
    return
  end

  Tactics.enemyQueue = nil
  Tactics.turn = Tactics.turn + 1
  Tactics.phase = 'player'
  for _, aid in ipairs({ 'aurelia', 'bramble' }) do
    local u = Tactics.units[aid]
    if u then u.moved = false; u.acted = false end
  end
  pixos.show_banner('PLAYER TURN ' .. tostring(Tactics.turn), '#4ade80', 1100)
  local starter = Tactics.units.aurelia.hp > 0 and 'aurelia' or 'bramble'
  tactics_open_command(starter)
end

pixos.register_mode('tactics', {
  picker = true,
  setup = function(params)
    tactics_init_units()
    pixos.camera_hd2d_preset()
    tactics_open_command('aurelia')
    return {}
  end,
  teardown = function(params)
    Tactics.moveAnim = nil
    Tactics.enemyQueue = nil
    pixos.clear_tile_highlights()
    pixos.clear_tile_overlay(3)
    pixos.hide_action_menu()
    pixos.hide_interaction_prompt()
    pixos.reset_hud()
  end
})
`
);

putFile(
  'modes/tactics/update.pxs',
  `-- Verdant Sanctum 3D Tactical RPG Mode Update
return function(time, params)
  local world = pixos.get_world()
  if world and pixos.from(world, 'isPaused') then return end
  if Tactics.cursorCool > 0 then Tactics.cursorCool = math.max(0, Tactics.cursorCool - 16.67) end

  if pixos.is_input_locked() or (world and (pixos.from(world, '_pendingMessage') or pixos.from(world, '_pendingChoice'))) then
    return
  end

  if Tactics.moveAnim then
    tactics_step_move_anim(16.67)
    return
  end

  if Tactics.phase == 'enemy' then
    tactics_step_enemy_phase(16.67)
    return
  end

  if pixos.is_action_pressed('cam_left') then pixos.camera_snap_yaw(-90) end
  if pixos.is_action_pressed('cam_right') then pixos.camera_snap_yaw(90) end
  if pixos.is_action_pressed('cam_pitch') then pixos.camera_cycle_pitch() end

  if pixos.is_action_pressed('explore') then
    if Tactics.substate == 'move' or Tactics.substate == 'attack' or Tactics.substate == 'skill' then
      tactics_open_command(Tactics.activeId)
      return
    end
    pixos.clear_tile_highlights()
    pixos.hide_action_menu()
    pixos.load_zone('sunlit_terrace')
    pixos.set_mode('explore')
    return
  end

  if Tactics.phase ~= 'player' then return end

  local unit = Tactics.units[Tactics.activeId]
  if not unit then return end

  -- Menu commands
  local chosen = pixos.consume_menu_action()
  if chosen then
    if chosen == 'Move' and not unit.moved then
      Tactics.substate = 'move'
      tactics_compute_reachable(unit)
      pixos.show_interaction_prompt('Select a blue tile to Move (Esc/Tab cancel)')
    elseif chosen == 'Attack' and not unit.acted then
      Tactics.substate = 'attack'
      tactics_compute_targets(unit, 2)
      pixos.show_interaction_prompt('Select an enemy within range (Click or E · Esc cancel)')
    elseif chosen == 'Sunburst Nova (15 SP)' then
      if not unit.acted and unit.sp >= 15 then
        Tactics.substate = 'skill'
        tactics_compute_targets(unit, 4)
        pixos.show_interaction_prompt('Target Sunburst Nova (Range 4) — Click or E · Esc cancel')
      else
        pixos.show_banner('NOT ENOUGH SP (NEEDS 15 SP)!', '#ef4444', 1200)
        tactics_open_command(unit.id)
      end
    elseif chosen == 'Thorn Bastion (12 SP)' then
      if not unit.acted and unit.sp >= 12 then
        unit.sp = unit.sp - 12
        unit.hp = math.min(unit.maxHp, unit.hp + 35)
        pixos.show_damage_number(unit.x, unit.y, 35, { type = 'heal' })
        Tactics.substate = 'attack'
        tactics_compute_targets(unit, 2)
        pixos.show_interaction_prompt('Thorn Shield Raised! Pick enemy to Bash or Esc')
      else
        pixos.show_banner('NOT ENOUGH SP (NEEDS 12 SP)!', '#ef4444', 1200)
        tactics_open_command(unit.id)
      end
    elseif chosen == 'Switch Ally' then
      local nextId = unit.id == 'aurelia' and 'bramble' or 'aurelia'
      if Tactics.units[nextId] and Tactics.units[nextId].hp > 0 then
        tactics_open_command(nextId)
      else
        tactics_open_command(unit.id)
      end
    elseif chosen == 'End Turn' then
      tactics_enemy_phase()
    else
      tactics_open_command(unit.id)
    end
    return
  end

  if pixos.is_action_pressed('switch_unit') then
    if Tactics.substate == 'move' or Tactics.substate == 'attack' or Tactics.substate == 'skill' then
      tactics_open_command(unit.id)
      return
    end
    local nextId = unit.id == 'aurelia' and 'bramble' or 'aurelia'
    if Tactics.units[nextId] and Tactics.units[nextId].hp > 0 then
      tactics_open_command(nextId)
    end
    return
  end

  if Tactics.substate == 'move' or Tactics.substate == 'attack' or Tactics.substate == 'skill' then
    -- Mouse hover cursor update
    local hovered = pixos.get_hovered_tile()
    if hovered then
      local hx = pixos.from(hovered, 'x')
      local hy = pixos.from(hovered, 'y')
      if hx and hy then
        Tactics.cursorX = hx
        Tactics.cursorY = hy
      end
    end

    -- Keyboard cursor step
    if Tactics.cursorCool <= 0 then
      local dx, dy = 0, 0
      if pixos.is_action_held('cursor_up') then dy = -1
      elseif pixos.is_action_held('cursor_down') then dy = 1
      elseif pixos.is_action_held('cursor_left') then dx = -1
      elseif pixos.is_action_held('cursor_right') then dx = 1 end
      if dx ~= 0 or dy ~= 0 then
        Tactics.cursorX = math.max(1, math.min(14, Tactics.cursorX + dx))
        Tactics.cursorY = math.max(1, math.min(12, Tactics.cursorY + dy))
        Tactics.cursorCool = 140
      end
    end
    pixos.set_tile_overlay(3, { { x = Tactics.cursorX, y = Tactics.cursorY } }, 240)

    local clicked = pixos.consume_clicked_tile()
    local confirmed = pixos.is_action_pressed('confirm')
    local tx = clicked and pixos.from(clicked, 'x') or Tactics.cursorX
    local ty = clicked and pixos.from(clicked, 'y') or Tactics.cursorY

    if clicked or confirmed then
      if Tactics.substate == 'move' then
        for _, cell in ipairs(Tactics.reachable) do
          if cell.x == tx and cell.y == ty then
            tactics_move_unit(unit, tx, ty)
            return
          end
        end
      else
        for _, tgt in ipairs(Tactics.targets) do
          if tgt.x == tx and tgt.y == ty then
            local enemy = Tactics.units[tgt.targetId]
            if enemy and enemy.hp > 0 then
              local isSkill = Tactics.substate == 'skill'
              if isSkill then unit.sp = math.max(0, unit.sp - 15) end
              tactics_execute_strike(
                unit,
                enemy,
                isSkill and 1.45 or 1.0,
                isSkill and { 1.0, 0.85, 0.35 } or { 0.45, 0.95, 0.65 }
              )
              return
            end
          end
        end
      end
    end
  end
end
`
);

// ---------------------------------------------------------------------------
// Triggers (zone + sprite) & Cutscenes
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
  'zone/terrace_load',
  `pixos.play_bgm('audio/music/garden_serenade.ogg', { fadeIn = 0.8, loop = true })
if not pixos.get_flag('sanctum_intro_seen') then
  pixos.set_flag('sanctum_intro_seen', true)
  pixos.sync({
    pixos.play_cutscene('cutscenes/sanctum_intro.pxc')
  })
end
`
);

putTrigger(
  'zone/grotto_load',
  `pixos.play_bgm('audio/music/grotto_whispers.ogg', { fadeIn = 0.8, loop = true })
pixos.show_banner('WHISPERING GROTTO — SECRET SANCTUM', '#38bdf8', 1800)
`
);

putTrigger(
  'zone/bastion_load',
  `pixos.play_bgm('audio/music/bastion_tactics.ogg', { fadeIn = 0.6, loop = true })
pixos.show_banner('ROSEWOOD BASTION — TACTICAL ENGAGEMENT', '#f5c451', 1800)
`
);

putTrigger(
  'sprite/elder_rowan',
  `pixos.show_dialogue(
  "Welcome to Verdant Sanctum, Aurelia. Turn the Grand Sun-Dial three times to awaken the secret Whispering Grotto to the west — or cross the eastern cedar bridge to reclaim Rosewood Bastion.",
  { speaker = 'Elder Rowan', portrait = 'textures/portraits/elder_rowan.png' }
)
`
);

putTrigger(
  'sprite/bramble_talk',
  `pixos.show_dialogue(
  "My shield is steady! Walk across the cedar bridge anytime — or press [B] to engage our 3D tactical formation at Rosewood Bastion.",
  { speaker = 'Bramble', portrait = 'textures/portraits/bramble.png' }
)
`
);

putTrigger(
  'sprite/sundial_secret',
  `local turns = pixos.get_flag('sundial_turns') or 0
if pixos.get_flag('grotto_unlocked') then
  pixos.show_dialogue("The Sun-Dial hums softly. Its emerald beam points toward the western archway.", {
    speaker = 'Grand Sun-Dial', portrait = 'textures/portraits/aurelia.png'
  })
  return
end
turns = turns + 1
pixos.set_flag('sundial_turns', turns)
pixos.play_sfx('audio/sfx/chime.ogg')
pixos.emit_particles({ 8.5, 2.5, 2.8 }, { count = 24, life = 900, speed = 0.05, size = 0.14, color = { 0.4, 0.95, 0.65 } })
if turns >= 3 then
  pixos.set_flag('grotto_unlocked', true)
  pixos.play_sfx('audio/sfx/spell.ogg')
  pixos.show_banner('SECRET GROTTO UNLOCKED!', '#4ade80', 2000)
  pixos.show_dialogue("A hidden resonance echoes from the western hollow — the portal to Whispering Grotto is now open!", {
    speaker = 'Grand Sun-Dial', portrait = 'textures/portraits/aurelia.png'
  })
else
  pixos.show_dialogue("You rotate the gilded gnomon (" .. tostring(turns) .. "/3). Light gathers along the stone dial.", {
    speaker = 'Grand Sun-Dial'
  })
end
`
);

putTrigger(
  'sprite/grotto_portal',
  `if not pixos.get_flag('grotto_unlocked') then
  pixos.show_dialogue("Ancient vines seal the western portal. Perhaps the Grand Sun-Dial at the northern gazebo holds the key.", {
    speaker = 'Aurelia', portrait = 'textures/portraits/aurelia.png'
  })
  return
end
pixos.play_sfx('audio/sfx/spell.ogg')
pixos.hide_interaction_prompt()
pixos.load_zone('whispering_grotto')
pixos.set_mode('explore')
`
);

putTrigger(
  'sprite/bastion_portal',
  `pixos.play_sfx('audio/sfx/chime.ogg')
pixos.hide_interaction_prompt()
pixos.load_zone('rosewood_bastion')
pixos.set_mode('tactics')
`
);

putTrigger(
  'sprite/wisp_keeper',
  `pixos.show_dialogue(
  "Few mortals solve the Sun-Dial harmony. Take the Sunblade Blessing from the northern altar — it will empower your blade against the Gilded Golem!",
  { speaker = 'Wisp Keeper', portrait = 'textures/portraits/wisp_keeper.png' }
)
`
);

putTrigger(
  'sprite/relic_chest',
  `if pixos.get_flag('sunblade_blessing') then
  pixos.show_dialogue("The chest's radiant sigil already rests within Aurelia's sword.", { speaker = 'Aurelia', portrait = 'textures/portraits/aurelia.png' })
  return
end
pixos.set_flag('sunblade_blessing', true)
pixos.play_sprite_anim('relic_chest', 'opened')
pixos.play_sfx('audio/sfx/spell.ogg')
pixos.emit_particles({ 6.5, 2.5, 1.5 }, { count = 42, life = 1100, speed = 0.08, size = 0.16, color = { 1.0, 0.85, 0.35 } })
pixos.show_dialogue("Obtained Suncrest Charm! Aurelia gains +15 ATK in Rosewood Bastion tactical battles!", {
  speaker = 'Suncrest Relic', portrait = 'textures/portraits/aurelia.png'
})
`
);

putTrigger(
  'sprite/terrace_return',
  `pixos.play_sfx('audio/sfx/chime.ogg')
pixos.hide_interaction_prompt()
pixos.load_zone('sunlit_terrace')
pixos.set_mode('explore')
`
);

putTrigger(
  'sprite/federated_emberfall',
  `pixos.play_sfx('audio/sfx/chime.ogg')
local choice = pixos.show_choice(
  'Federated Archway (pxz://pixospritz-festival/emberfall-haven#obsidian_sanctum) — Cross into Emberfall Haven?',
  { 'Cross into Emberfall Haven', 'Stay in Verdant Sanctum' }
)
if choice == 0 then
  pixos.hide_interaction_prompt()
  pixos.travel_portal('federated_emberfall')
end
`
);

// Cutscenes (.pxc)
putFile(
  'cutscenes/sanctum_intro.pxc',
  `@backdrop textures/garden_tiles.png
@speaker Aurelia [portrait=textures/portraits/aurelia.png]
Golden light returns to the Verdant Sanctum terraces... yet blight still lingers atop Rosewood Bastion.
@speaker Elder Rowan [portrait=textures/portraits/elder_rowan.png]
Seek the secret Whispering Grotto by aligning the northern Sun-Dial, or rally Bramble at the eastern bridge when you are ready!
@end
`
);

putFile(
  'cutscenes/bastion_victory.pxc',
  `@speaker Aurelia [portrait=textures/portraits/aurelia.png]
The suncrest shines unbroken once more! Bramble, let us tend the sanctum roots while the petals fall.
@speaker Bramble [portrait=textures/portraits/bramble.png]
Aye, Knight Commander! Victory is ours!
@end
`
);

// Root manifest.json
putJson('manifest.json', {
  title: 'Verdant Sanctum',
  version: '1.0.0',
  format: 'spritz',
  formatVersion: '1.2.0',
  description:
    'Flagship PixoSpritz 3D Botanical Garden & Tactical RPG showcase featuring sunlit terraced 3D maps, a secret bioluminescent grotto, 4-direction animated characters, custom UI theming, and 3D grid tactical combat.',
  author: 'PixoSpritz',
  initialZones: ['sunlit_terrace'],
  maps: ['sunlit_terrace', 'whispering_grotto', 'rosewood_bastion'],
  modes: ['explore', 'tactics'],
  tilesets: ['garden'],
  sprites: [
    'aurelia',
    'bramble',
    'elder_rowan',
    'wisp_keeper',
    'thornstalker',
    'gilded_golem',
    'blight_moth',
    'chest',
    'sundial',
    'portal_arch',
    'lantern_post',
  ],
  models: importedModels,
  textures: [
    'textures/garden_tiles.png',
    'textures/ui/panel_border.png',
    'textures/sprites/aurelia.png',
    'textures/sprites/bramble.png',
    'textures/sprites/elder_rowan.png',
    'textures/sprites/wisp_keeper.png',
    'textures/sprites/thornstalker.png',
    'textures/sprites/gilded_golem.png',
    'textures/sprites/blight_moth.png',
    'textures/sprites/chest.png',
    'textures/sprites/sundial.png',
    'textures/sprites/portal_arch.png',
    'textures/sprites/lantern_post.png',
    'textures/portraits/aurelia.png',
    'textures/portraits/bramble.png',
    'textures/portraits/elder_rowan.png',
    'textures/portraits/wisp_keeper.png',
    'textures/portraits/thornstalker.png',
    'textures/portraits/gilded_golem.png',
    'textures/portraits/blight_moth.png',
  ],
  audio: [
    'audio/music/garden_serenade.ogg',
    'audio/music/grotto_whispers.ogg',
    'audio/music/bastion_tactics.ogg',
    'audio/sfx/chime.ogg',
    'audio/sfx/hit.ogg',
    'audio/sfx/spell.ogg',
  ],
  cutscenes: ['cutscenes/sanctum_intro.pxc', 'cutscenes/bastion_victory.pxc'],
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
  theme: {
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
    panelBg: 'rgba(12, 24, 20, 0.92)',
    panelBorder: '#4ade80',
    accentColor: '#f5c451',
    textColor: '#f4faf5',
    mutedTextColor: '#9fc5b2',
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
  saveConfig: {
    slots: 3,
    autosave: true,
    autosaveInterval: 300,
    quicksave: true,
  },
});

// Build verdant-sanctum.pxz archive
const zip = new JSZip();
for (const rel of writtenFiles) {
  zip.file(rel, fs.readFileSync(path.join(ROOT, rel)));
}
const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
fs.writeFileSync(PXZ_OUT, bytes);
console.log(`Built ${PXZ_OUT} (${bytes.length} bytes, ${writtenFiles.length} entries)`);
