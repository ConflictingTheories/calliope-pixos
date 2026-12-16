#!/usr/bin/env node
/**
 * Astral Sanctum: Sovereign of the Eclipse — Flagship Cinematic & VFX Tech Demo Builder
 *
 * Builds all pixel-art textures, 2 connected 2.5HD zones, 128x128 FFIV/V/VI-inspired
 * boss & summon sprites, Disgaea 2-intensity special attack cutscenes & VFX timelines,
 * synthesized WAV audio, PixoScript explore/battle modes, manifest.json, and astral-sanctum.pxz.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import {
  generateAstralSanctumAtlas,
  generateAurelionBossSheet,
  generateBahamutSummonSheet,
  generateAstralHeroSheet,
  generateAstralPortrait,
  generateAstralPropSheet,
  generateEclipseBackdrop,
} from './art-renderer.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const PXZ_OUT = path.join(ROOT, 'astral-sanctum.pxz');

// ---------------------------------------------------------------------------
// 1. Pure-JS Procedural WAV Synthesizer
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
    pushQuad(verts, surfs, [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0], 0, 0, uMax, vMax);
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
 * Builds pillar geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildPillarGeometry() {
  const verts = [];
  const surfs = [];
  addBox(verts, surfs, 0.1, 0.1, 0, 0.9, 0.9, 0.25);
  addBox(verts, surfs, 0.22, 0.22, 0.25, 0.78, 0.78, 1.85);
  addBox(verts, surfs, 0.1, 0.1, 1.85, 0.9, 0.9, 2.05, false);
  return { type: 0, vertices: verts, surfaces: surfs };
}
/**
 * Builds bridge deck geometry.
 * @returns {{ type: number, vertices: Array<any>, surfaces: Array<any> }}
 */
function buildBridgeDeckGeometry() {
  const verts = [];
  const surfs = [];
  addBox(verts, surfs, 0, 0, -0.02, 1, 1, 0.01, false);
  addBox(verts, surfs, 0, 0, 0, 1, 0.08, 0.24, false);
  addBox(verts, surfs, 0, 0.92, 0, 1, 1, 0.24, false);
  return { type: 15, vertices: verts, surfaces: surfs };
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
    PILLAR_3D: buildPillarGeometry(),
    BRIDGE_DECK_3D: buildBridgeDeckGeometry(),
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
// 3. Tileset: astral_temple
// ---------------------------------------------------------------------------
putFile('textures/astral_sanctum_tiles.png', generateAstralSanctumAtlas());
putFile('textures/astral_eclipse_backdrop.png', generateEclipseBackdrop());
putJson('tilesets/astral_temple/geometry.json', makeStandardGeometry());
putJson('tilesets/astral_temple/tileset.json', {
  name: 'astral_temple',
  src: 'astral_sanctum_tiles.png',
  sheetSize: [512, 512],
  tileSize: 64,
  bgColor: [12, 10, 26],
  textures: {
    ASTRAL_MARBLE: [0, 0],
    ASTRAL_MARBLE_ALT: [1, 0],
    ASTRAL_RUNE_RING: [2, 0],
    ASTRAL_CARPET: [3, 0],
    ASTRAL_WALL: [4, 0],
    ASTRAL_STAINED_GLASS: [5, 0],
    ASTRAL_DAIS: [6, 0],
    ASTRAL_BRIDGE: [7, 0],
    ASTRAL_VOID_1: [0, 1],
    ASTRAL_VOID_2: [1, 1],
    ASTRAL_VOID_3: [2, 1],
    ASTRAL_VOID_4: [3, 1],
    ASTRAL_STAIR_N: [4, 1],
    ASTRAL_STAIR_S: [5, 1],
    ASTRAL_STAIR_E: [6, 1],
    ASTRAL_STAIR_W: [7, 1],
    ASTRAL_PORTAL_PAD: [0, 2],
    ASTRAL_PILLAR_TEX: [1, 2],
  },
  sideTextures: {
    ASTRAL_MARBLE: 'ASTRAL_WALL',
    ASTRAL_MARBLE_ALT: 'ASTRAL_WALL',
    ASTRAL_RUNE_RING: 'ASTRAL_WALL',
    ASTRAL_CARPET: 'ASTRAL_WALL',
    ASTRAL_DAIS: 'ASTRAL_WALL',
    ASTRAL_BRIDGE: 'ASTRAL_WALL',
    ASTRAL_STAIR_N: 'ASTRAL_WALL',
    ASTRAL_STAIR_S: 'ASTRAL_WALL',
    ASTRAL_STAIR_E: 'ASTRAL_WALL',
    ASTRAL_STAIR_W: 'ASTRAL_WALL',
  },
  animations: {
    ASTRAL_VOID_1: {
      frames: ['ASTRAL_VOID_1', 'ASTRAL_VOID_2', 'ASTRAL_VOID_3', 'ASTRAL_VOID_4'],
      fps: 4,
    },
  },
  emissive: {
    ASTRAL_RUNE_RING: 0.45,
    ASTRAL_DAIS: 0.35,
    ASTRAL_STAINED_GLASS: 0.4,
    ASTRAL_PORTAL_PAD: 0.55,
  },
  tileLights: {
    ASTRAL_RUNE_RING: {
      color: [0.35, 0.85, 1.0],
      radius: 3.8,
      intensity: 0.6,
      flicker: { speed: 2.2, amount: 0.08 },
    },
    ASTRAL_PORTAL_PAD: {
      color: [0.68, 0.36, 1.0],
      radius: 4.0,
      intensity: 0.65,
      flicker: { speed: 3.0, amount: 0.12 },
    },
  },
  tileMetadata: {
    ASTRAL_MARBLE: { flags: { solid: false } },
    ASTRAL_CARPET: { flags: { solid: false } },
    ASTRAL_DAIS: { flags: { solid: false } },
    ASTRAL_BRIDGE: { flags: { solid: false } },
    ASTRAL_WALL: { flags: { solid: true } },
    ASTRAL_STAINED_GLASS: { flags: { solid: true } },
    ASTRAL_PILLAR: { flags: { solid: true } },
    ASTRAL_VOID_1: { flags: { solid: true, hazard: true } },
    ASTRAL_STAIR_N: { flags: { stairs: true } },
    ASTRAL_STAIR_S: { flags: { stairs: true } },
    ASTRAL_STAIR_E: { flags: { stairs: true } },
    ASTRAL_STAIR_W: { flags: { stairs: true } },
  },
});
putJson('tilesets/astral_temple/tiles.json', {
  ASTRAL_MARBLE: ['FLAT', 'ASTRAL_MARBLE', 0],
  ASTRAL_MARBLE_ALT: ['FLAT', 'ASTRAL_MARBLE_ALT', 0],
  ASTRAL_RUNE_RING: ['FLAT', 'ASTRAL_RUNE_RING', 0],
  ASTRAL_CARPET: ['FLAT', 'ASTRAL_CARPET', 0],
  ASTRAL_WALL: wallBlock('ASTRAL_WALL'),
  ASTRAL_STAINED_GLASS: wallBlock('ASTRAL_STAINED_GLASS'),
  ASTRAL_PILLAR: ['PILLAR_3D', 'ASTRAL_PILLAR_TEX', 0],
  ASTRAL_DAIS: ['FLAT', 'ASTRAL_DAIS', 0],
  ASTRAL_BRIDGE: ['BRIDGE_DECK_3D', 'ASTRAL_BRIDGE', 0],
  ASTRAL_VOID_1: ['FLAT_BLOCKED', 'ASTRAL_VOID_1', 0],
  ASTRAL_PORTAL_PAD: ['FLAT', 'ASTRAL_PORTAL_PAD', 0],
  ASTRAL_STAIR_N: ['STAIR_N_3D', 'ASTRAL_STAIR_N', 0],
  ASTRAL_STAIR_S: ['STAIR_S_3D', 'ASTRAL_STAIR_S', 0],
  ASTRAL_STAIR_E: ['STAIR_E_3D', 'ASTRAL_STAIR_E', 0],
  ASTRAL_STAIR_W: ['STAIR_W_3D', 'ASTRAL_STAIR_W', 0],
});

// ---------------------------------------------------------------------------
// 4. Sprites & Portraits (128x128 Boss/Summon + 48x64 Party + Animated Props)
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

// Party Heroes (48x64)
for (const heroId of ['lyra_valkyrie', 'orion_chronomage', 'sera_summoner']) {
  putFile(`textures/sprites/${heroId}.png`, generateAstralHeroSheet(heroId));
  putFile(`textures/portraits/${heroId}.png`, generateAstralPortrait(heroId));
  const frames = makeGridFrames(48, 64);
  putJson(`sprites/${heroId}.json`, {
    type: heroId === 'lyra_valkyrie' ? 'avatar' : 'npc',
    src: `sprites/${heroId}.png`,
    portraitSrc: `portraits/${heroId}.png`,
    sheetSize: [192, 256],
    tileSize: [48, 64],
    worldSize: [1.15, 1.55],
    defaultAnimation: 'idle',
    billboard: true,
    anchor: [0.5, 0.92],
    hotspotOffset: [0.5, 0.5, 0],
    drawOffset: { S: [0, 0, 0], W: [0, 0, 0], E: [0, 0, 0], N: [0, 0, 0] },
    directions: { S: frames.S, W: frames.W, E: frames.E, N: frames.N },
    frames,
    animations: {
      idle: { frames: [0, 2], speed: 2.5, loop: true },
      walk: { frames: [0, 1, 2, 3], speed: 8, loop: true },
      attack: { frames: [1, 2, 3, 0], speed: 12, loop: false },
      skill: { frames: [2, 3, 1, 0], speed: 10, loop: false },
      hit: { frames: [3, 0], speed: 8, loop: false },
    },
  });
}

// 128x128 Boss (Aurelion, Sovereign of the Eclipse) & Summon (Bahamut Astralis)
for (const titan of [
  { id: 'aurelion_archon', gen: generateAurelionBossSheet, worldSize: [2.8, 3.1] },
  { id: 'bahamut_astralis', gen: generateBahamutSummonSheet, worldSize: [2.7, 3.0] },
]) {
  putFile(`textures/sprites/${titan.id}.png`, titan.gen());
  putFile(`textures/portraits/${titan.id}.png`, generateAstralPortrait(titan.id));
  const frames = makeGridFrames(128, 128);
  putJson(`sprites/${titan.id}.json`, {
    type: 'npc',
    src: `sprites/${titan.id}.png`,
    portraitSrc: `portraits/${titan.id}.png`,
    sheetSize: [512, 512],
    tileSize: [128, 128],
    worldSize: titan.worldSize,
    defaultAnimation: 'idle',
    billboard: true,
    anchor: [0.5, 0.92],
    hotspotOffset: [0.5, 0.5, 0],
    drawOffset: { S: [0, 0, 0], W: [0, 0, 0], E: [0, 0, 0], N: [0, 0, 0] },
    directions: { S: frames.S, W: frames.W, E: frames.E, N: frames.N },
    frames,
    animations: {
      idle: { frames: [0, 1, 2, 3], speed: 4, loop: true },
      walk: { frames: [0, 1, 2, 3], speed: 6, loop: true },
      attack: { frames: [1, 2, 3, 0], speed: 11, loop: false },
      skill: { frames: [2, 3, 1, 0], speed: 9, loop: false },
      hit: { frames: [3, 0], speed: 8, loop: false },
    },
  });
}

// Animated Props (dimension_portal MUST have blocking: false!)
for (const prop of ['astral_brazier', 'eclipse_crystal', 'summon_pedestal', 'dimension_portal']) {
  putFile(`textures/sprites/${prop}.png`, generateAstralPropSheet(prop));
  const two = [
    [0, 0],
    [64, 0],
  ];
  putJson(`sprites/${prop}.json`, {
    type: 'object',
    src: `sprites/${prop}.png`,
    sheetSize: [128, 80],
    tileSize: [64, 80],
    worldSize: [1.1, 1.4],
    defaultAnimation: 'idle',
    billboard: true,
    blocking: prop !== 'dimension_portal',
    anchor: [0.5, 0.92],
    hotspotOffset: [0.5, 0.5, 0],
    drawOffset: { S: [0, 0, 0], W: [0, 0, 0], E: [0, 0, 0], N: [0, 0, 0] },
    frames: { S: two, W: two, E: two, N: two, SE: two, SW: two, NE: two, NW: two },
    animations: {
      idle: { frames: [0, 1], speed: 3.5, loop: true },
    },
  });
}

// ---------------------------------------------------------------------------
// 5. Synthesized Celestial & Boss Audio (WAV)
// ---------------------------------------------------------------------------
putFile(
  'audio/music/bgm_astral_sanctum.wav',
  encodeWav({
    durationSec: 4.0,
    renderSample: t => {
      const chords = [
        [220.0, 261.63, 329.63, 392.0],
        [174.61, 220.0, 261.63, 349.23],
        [196.0, 246.94, 293.66, 392.0],
        [164.81, 246.94, 329.63, 493.88],
      ];
      const bar = Math.floor(t) % 4;
      const step = Math.floor((t % 1) * 4);
      const freq = chords[bar][step];
      const choirPad = Math.sin(2 * Math.PI * (chords[bar][0] * 0.5) * t) * 0.09;
      const harp = Math.sin(2 * Math.PI * freq * t) * 0.14 * Math.exp(-((t * 4) % 1) * 2.5);
      return choirPad + harp;
    },
  })
);

putFile(
  'audio/music/bgm_eclipse_boss.wav',
  encodeWav({
    durationSec: 2.0,
    renderSample: t => {
      // Dramatic FFVI-style driving boss ostinato in D minor
      const riff = [293.66, 293.66, 349.23, 329.63, 261.63, 293.66, 440.0, 415.3];
      const f = riff[Math.floor(t * 4) % riff.length];
      const bass = Math.sin(2 * Math.PI * 73.42 * t) * 0.14;
      const lead =
        (Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(3 * Math.PI * f * t)) *
        0.16 *
        Math.exp(-((t * 4) % 1) * 2.4);
      return bass + lead;
    },
  })
);

putFile(
  'audio/sfx/sfx_dimension_slash.wav',
  encodeWav({
    durationSec: 0.32,
    renderSample: t => {
      const sweep = Math.sin(2 * Math.PI * (1450 - t * 3200) * t) * Math.exp(-t * 11);
      const crack = Math.sin(2 * Math.PI * 190 * t) * 0.35 * Math.exp(-t * 14);
      return (sweep * 0.55 + crack) * 0.8;
    },
  })
);

putFile(
  'audio/sfx/sfx_holy_beam.wav',
  encodeWav({
    durationSec: 0.55,
    renderSample: t => {
      const shimmer =
        Math.sin(2 * Math.PI * 523.25 * t) +
        0.6 * Math.sin(2 * Math.PI * 783.99 * t) +
        0.4 * Math.sin(2 * Math.PI * 1046.5 * t);
      return shimmer * 0.22 * Math.exp(-t * 3.2);
    },
  })
);

putFile(
  'audio/sfx/sfx_supernova.wav',
  encodeWav({
    durationSec: 0.7,
    renderSample: t => {
      const boom = Math.sin(2 * Math.PI * (110 - t * 90) * t) * 0.5 * Math.exp(-t * 3.8);
      const ring = Math.sin(2 * Math.PI * (880 + Math.sin(t * 60) * 140) * t) * 0.25 * Math.exp(-t * 4.5);
      return boom + ring;
    },
  })
);

putFile(
  'audio/sfx/sfx_summon.wav',
  encodeWav({
    durationSec: 0.5,
    renderSample: t => {
      const freq = 330 + t * 880;
      return (Math.sin(2 * Math.PI * freq * t) + 0.35 * Math.sin(2 * Math.PI * freq * 1.5 * t)) * 0.28 * Math.exp(-t * 3.5);
    },
  })
);

putFile(
  'audio/sfx/sfx_victory.wav',
  encodeWav({
    durationSec: 0.7,
    renderSample: t => {
      const f = t < 0.16 ? 523.25 : t < 0.32 ? 659.25 : t < 0.48 ? 783.99 : 1046.5;
      return Math.sin(2 * Math.PI * f * t) * 0.28 * Math.exp(-t * 2.1);
    },
  })
);

// ---------------------------------------------------------------------------
// 6. Maps: astral_bridge & sanctum_throne (2.5HD Atmosphere, Fog, Lighting)
// ---------------------------------------------------------------------------
/**
 * Builds astral bridge map.
 */
function buildAstralBridgeMap() {
  const W = 18;
  const H = 18;
  const cells = [];
  const heights = [];
  const attrs = [];

  for (let y = 0; y < H; y += 1) {
    const cr = [];
    const hr = [];
    const ar = [];
    for (let x = 0; x < W; x += 1) {
      let tile = 'ASTRAL_VOID_1';
      let z = 0;
      let attr = { walkable: false };

      // Southern Arrival Plaza
      if (y >= 11 && y <= 16 && x >= 4 && x <= 13) {
        tile = (x + y) % 2 === 0 ? 'ASTRAL_MARBLE' : 'ASTRAL_MARBLE_ALT';
        attr = { walkable: true };
      }
      // Central Starlight Bridge spanning the cosmic chasm
      if (y >= 6 && y <= 10 && x >= 7 && x <= 10) {
        tile = x === 8 || x === 9 ? 'ASTRAL_CARPET' : 'ASTRAL_BRIDGE';
        attr = { walkable: true };
      }
      // Northern Gate Terrace (elevated z = 1)
      if (y >= 1 && y <= 4 && x >= 4 && x <= 13) {
        tile = (x + y) % 2 === 0 ? 'ASTRAL_MARBLE' : 'ASTRAL_MARBLE_ALT';
        z = 1;
        attr = { walkable: true };
      }
      if (y === 5 && x >= 7 && x <= 10) {
        tile = 'ASTRAL_STAIR_N';
        z = 0;
        attr = { walkable: true };
      }
      // Stained-glass north wall & pillars
      if (y === 1 && x >= 4 && x <= 13) {
        tile = x % 2 === 0 ? 'ASTRAL_STAINED_GLASS' : 'ASTRAL_WALL';
        z = 2;
        attr = { walkable: false };
      }
      if ((x === 5 || x === 12) && (y === 3 || y === 12 || y === 15)) {
        tile = 'ASTRAL_PILLAR';
        z = y <= 4 ? 1 : 0;
        attr = { walkable: false };
      }
      // Rune Ring & Portal Pad
      if ((x === 8 || x === 9) && y === 13) {
        tile = 'ASTRAL_RUNE_RING';
        attr = { walkable: true };
      }
      if ((x === 8 || x === 9) && y === 2) {
        tile = 'ASTRAL_PORTAL_PAD';
        z = 1;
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

  putJson('maps/astral_bridge/cells.json', cells);
  putJson('maps/astral_bridge/heights.json', heights);
  putJson('maps/astral_bridge/attributes.json', attrs);
  putJson('maps/astral_bridge/map.json', {
    name: 'Astral Bridge — Starlight Approach',
    mode: 'explore',
    tileset: 'astral_temple',
    bounds: [0, 0, W, H],
    skyboxShader: 'cosmic',
    audioSrc: 'audio/music/bgm_astral_sanctum.wav',
    atmosphere: {
      sunDirection: [0.35, -0.45, 0.82],
      sunColor: [0.76, 0.84, 1.0],
      sunIntensity: 0.72,
      skyAmbient: [0.22, 0.24, 0.46],
      groundAmbient: [0.14, 0.1, 0.28],
      fogColor: [0.09, 0.08, 0.22],
      fogDensity: 0.12,
      fogHeightFalloff: 0.24,
    },
    lights: [
      {
        id: 'bridge_brazier_sw',
        pos: [6.5, 11.5, 1.6],
        color: [0.35, 0.82, 1.0],
        attenuation: [0.85, 0.5, 0.32],
        density: 0.9,
        flicker: { speed: 0.15, amount: 0.12 },
      },
      {
        id: 'bridge_brazier_se',
        pos: [11.5, 11.5, 1.6],
        color: [0.35, 0.82, 1.0],
        attenuation: [0.85, 0.5, 0.32],
        density: 0.9,
        flicker: { speed: 0.16, amount: 0.12 },
      },
      {
        id: 'bridge_portal_glow',
        pos: [8.5, 2.5, 2.4],
        color: [0.72, 0.42, 1.0],
        attenuation: [0.8, 0.45, 0.28],
        density: 0.95,
        flicker: { speed: 0.18, amount: 0.14 },
      },
    ],
    emitters: [
      { id: 'bridge_stardust', preset: 'fireflies', pos: [8.5, 8.5, 1.8], rate: 8, radius: 6 },
      { id: 'portal_sparks', preset: 'embers', pos: [8.5, 2.5, 2.2], rate: 7, radius: 2.5 },
    ],
    sprites: [
      { id: 'avatar', type: 'lyra_valkyrie', pos: [8, 14, 0], facing: 'N' },
      {
        id: 'orion',
        type: 'orion_chronomage',
        pos: [6, 13, 0],
        facing: 'E',
        scripts: { onInteract: 'sprite/orion_brief' },
      },
      {
        id: 'sera',
        type: 'sera_summoner',
        pos: [11, 13, 0],
        facing: 'W',
        scripts: { onInteract: 'sprite/sera_summon_preview' },
      },
      {
        id: 'pedestal_bahamut',
        type: 'summon_pedestal',
        pos: [11, 3, 1],
        facing: 'S',
        scripts: { onInteract: 'sprite/preview_celestial_judgment' },
      },
      {
        id: 'portal_to_throne',
        type: 'dimension_portal',
        pos: [8, 2, 1],
        facing: 'S',
        zones: ['sanctum_throne'],
        targetPortal: 'portal_to_bridge',
        targetFacing: 'N',
        transition: { effect: 'dimension_crack', duration: 650 },
        scripts: { onInteract: 'sprite/to_throne' },
      },
      { id: 'brazier_sw', type: 'astral_brazier', pos: [6, 11, 0], facing: 'S' },
      { id: 'brazier_se', type: 'astral_brazier', pos: [11, 11, 0], facing: 'S' },
      { id: 'crystal_nw', type: 'eclipse_crystal', pos: [6, 3, 1], facing: 'S' },
    ],
    scripts: [{ id: 'bridge_load', trigger: 'zone/astral_bridge_load' }],
  });
}

/**
 * Builds sanctum throne map.
 */
function buildSanctumThroneMap() {
  const W = 20;
  const H = 18;
  const cells = [];
  const heights = [];
  const attrs = [];

  for (let y = 0; y < H; y += 1) {
    const cr = [];
    const hr = [];
    const ar = [];
    for (let x = 0; x < W; x += 1) {
      let tile = (x + y) % 2 === 0 ? 'ASTRAL_MARBLE' : 'ASTRAL_MARBLE_ALT';
      let z = 0;
      let attr = { walkable: true };

      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
        tile = y === 0 && x % 2 === 0 ? 'ASTRAL_STAINED_GLASS' : 'ASTRAL_WALL';
        z = 2;
        attr = { walkable: false };
      }
      // Cosmic nebula chasms flanking the central sanctuary aisle
      if ((x <= 3 || x >= W - 4) && y >= 7 && y <= 14 && x > 0 && x < W - 1) {
        tile = 'ASTRAL_VOID_1';
        z = 0;
        attr = { walkable: false };
      }
      // Royal crimson runner carpet down center aisle
      if ((x === 9 || x === 10) && y >= 6 && y <= 15) {
        tile = 'ASTRAL_CARPET';
      }
      // Elevated Sovereign Eclipse Altar Dais (North)
      if (y >= 1 && y <= 5 && x >= 5 && x <= 14) {
        tile = x >= 8 && x <= 11 && y >= 2 && y <= 4 ? 'ASTRAL_DAIS' : 'ASTRAL_MARBLE';
        z = 1;
      }
      if (y === 6 && x >= 8 && x <= 11) {
        tile = 'ASTRAL_STAIR_N';
        z = 0;
      }
      // Ornate fluted pillars
      if ((x === 5 || x === 14) && (y === 2 || y === 5 || y === 10 || y === 14)) {
        tile = 'ASTRAL_PILLAR';
        z = y <= 5 ? 1 : 0;
        attr = { walkable: false };
      }
      // Rune circles & South return portal pad
      if ((x === 6 || x === 13) && y === 8) {
        tile = 'ASTRAL_RUNE_RING';
      }
      if ((x === 9 || x === 10) && y === 16) {
        tile = 'ASTRAL_PORTAL_PAD';
      }

      cr.push(tile);
      hr.push(z);
      ar.push(attr);
    }
    cells.push(cr);
    heights.push(hr);
    attrs.push(ar);
  }

  putJson('maps/sanctum_throne/cells.json', cells);
  putJson('maps/sanctum_throne/heights.json', heights);
  putJson('maps/sanctum_throne/attributes.json', attrs);
  putJson('maps/sanctum_throne/map.json', {
    name: 'Sanctum Throne — Eclipse Altar',
    mode: 'explore',
    tileset: 'astral_temple',
    bounds: [0, 0, W, H],
    skyboxShader: 'cosmic',
    audioSrc: 'audio/music/bgm_astral_sanctum.wav',
    atmosphere: {
      sunDirection: [0.25, -0.4, 0.88],
      sunColor: [0.95, 0.82, 0.56],
      sunIntensity: 0.78,
      skyAmbient: [0.28, 0.18, 0.44],
      groundAmbient: [0.16, 0.1, 0.24],
      fogColor: [0.12, 0.08, 0.22],
      fogDensity: 0.14,
      fogHeightFalloff: 0.26,
    },
    lights: [
      {
        id: 'throne_aurelion_gold',
        pos: [9.5, 3.5, 2.8],
        color: [0.98, 0.78, 0.34],
        attenuation: [0.8, 0.42, 0.25],
        density: 0.95,
        flicker: { speed: 0.14, amount: 0.12 },
      },
      {
        id: 'throne_rune_w',
        pos: [6.5, 8.5, 1.8],
        color: [0.32, 0.85, 1.0],
        attenuation: [0.85, 0.5, 0.32],
        density: 0.9,
        flicker: { speed: 0.16, amount: 0.1 },
      },
      {
        id: 'throne_rune_e',
        pos: [13.5, 8.5, 1.8],
        color: [0.32, 0.85, 1.0],
        attenuation: [0.85, 0.5, 0.32],
        density: 0.9,
        flicker: { speed: 0.16, amount: 0.1 },
      },
    ],
    emitters: [
      { id: 'throne_eclipse_motes', preset: 'embers', pos: [9.5, 3.5, 2.6], rate: 9, radius: 5 },
      { id: 'throne_stardust', preset: 'fireflies', pos: [9.5, 10.5, 2.0], rate: 7, radius: 6 },
    ],
    sprites: [
      { id: 'avatar', type: 'lyra_valkyrie', pos: [9, 14, 0], facing: 'N' },
      {
        id: 'aurelion_boss',
        type: 'aurelion_archon',
        pos: [9, 3, 1],
        facing: 'S',
        faction: 'enemy',
        cutscene: 'cutscenes/sanctum_arrival.pxc',
        scripts: { onInteract: 'sprite/challenge_aurelion' },
      },
      {
        id: 'portal_to_bridge',
        type: 'dimension_portal',
        pos: [9, 16, 0],
        facing: 'N',
        zones: ['astral_bridge'],
        targetPortal: 'portal_to_throne',
        targetFacing: 'S',
        transition: { effect: 'iris_wipe', duration: 600 },
        scripts: { onInteract: 'sprite/to_bridge' },
      },
      { id: 'throne_brazier_w', type: 'astral_brazier', pos: [7, 5, 1], facing: 'S' },
      { id: 'throne_brazier_e', type: 'astral_brazier', pos: [12, 5, 1], facing: 'S' },
      { id: 'throne_crystal_w', type: 'eclipse_crystal', pos: [6, 12, 0], facing: 'S' },
      { id: 'throne_crystal_e', type: 'eclipse_crystal', pos: [13, 12, 0], facing: 'S' },
    ],
    scripts: [{ id: 'throne_load', trigger: 'zone/sanctum_throne_load' }],
  });
}

buildAstralBridgeMap();
buildSanctumThroneMap();

// ---------------------------------------------------------------------------
// 7. RPG Database, Characters, Disgaea-Intensity VFX Timelines & SpritzCut Cutaways
// ---------------------------------------------------------------------------
putJson('data/classes.json', [
  { id: 'astral_valkyrie', name: 'Astral Valkyrie', hpBase: 9999, mpBase: 999, atk: 420, def: 180, spd: 95 },
  { id: 'chronomage', name: 'Chronomage', hpBase: 8200, mpBase: 1400, atk: 310, def: 150, spd: 110 },
  { id: 'eidolon_summoner', name: 'Eidolon Summoner', hpBase: 7800, mpBase: 1600, atk: 290, def: 160, spd: 102 },
]);

putJson('data/skills.json', [
  {
    id: 'astral_dimension_sever',
    name: 'OVERLOAD: Astral Dimension Sever',
    mpCost: 0,
    power: 9.9,
    type: 'physical',
    vfxScript: 'vfx/astral_dimension_sever.vfx.json',
    cutawayScript: 'cutscenes/astral_dimension_sever.pxc',
  },
  {
    id: 'celestial_judgment',
    name: 'SUMMON: Bahamut Astralis — Celestial Judgment',
    mpCost: 120,
    power: 12.0,
    element: 'holy',
    vfxScript: 'vfx/celestial_judgment.vfx.json',
    cutawayScript: 'cutscenes/celestial_judgment.pxc',
  },
  {
    id: 'eclipse_apocalypse',
    name: 'SOVEREIGN ART: Eclipse Apocalypse',
    mpCost: 0,
    power: 10.5,
    element: 'void',
    vfxScript: 'vfx/eclipse_apocalypse.vfx.json',
    cutawayScript: 'cutscenes/eclipse_apocalypse.pxc',
  },
]);

putJson('data/items.json', [
  { id: 'astral_elixir', name: 'Astral Elixir', type: 'consumable', healHp: 9999, price: 1500 },
  { id: 'eclipse_crest', name: 'Eclipse Crest', type: 'accessory', atkBonus: 80 },
]);

putJson('data/statuses.json', [
  { id: 'starlight_overdrive', name: 'Starlight Overdrive', color: '#38bdf8' },
  { id: 'eclipse_doom', name: 'Eclipse Doom', color: '#c084fc' },
]);

putJson('data/outfits.json', [
  { id: 'valkyrie_plate', name: 'Astral Valkyrie Plate', sprite: 'sprites/lyra_valkyrie.json' },
  { id: 'chronomage_vestment', name: 'Chronomage Vestment', sprite: 'sprites/orion_chronomage.json' },
  { id: 'summoner_garb', name: 'Eidolon Summoner Garb', sprite: 'sprites/sera_summoner.json' },
]);

putJson('data/stages.json', [
  { id: 'astral_bridge', name: 'Astral Bridge — Starlight Approach', mapId: 'astral_bridge' },
  { id: 'sanctum_throne', name: 'Sanctum Throne — Eclipse Altar', mapId: 'sanctum_throne' },
]);

for (const c of [
  {
    id: 'lyra_valkyrie',
    name: 'Lyra, Astral Valkyrie',
    classId: 'astral_valkyrie',
    outfitId: 'valkyrie_plate',
    sprite: 'sprites/lyra_valkyrie.json',
    portraitSrc: 'textures/portraits/lyra_valkyrie.png',
    skills: ['astral_dimension_sever'],
  },
  {
    id: 'orion_chronomage',
    name: 'Orion, Chronomage',
    classId: 'chronomage',
    outfitId: 'chronomage_vestment',
    sprite: 'sprites/orion_chronomage.json',
    portraitSrc: 'textures/portraits/orion_chronomage.png',
    skills: ['astral_dimension_sever'],
  },
  {
    id: 'sera_summoner',
    name: 'Sera, Eidolon Summoner',
    classId: 'eidolon_summoner',
    outfitId: 'summoner_garb',
    sprite: 'sprites/sera_summoner.json',
    portraitSrc: 'textures/portraits/sera_summoner.png',
    skills: ['celestial_judgment'],
  },
]) {
  putJson(`characters/${c.id}.json`, c);
}

// 3 Disgaea 2-Intensity .vfx.json Timelines
putJson('vfx/astral_dimension_sever.vfx.json', {
  id: 'astral_dimension_sever',
  name: 'Astral Dimension Sever',
  category: 'limit_break',
  duration: 2800,
  cutawayScript: 'cutscenes/astral_dimension_sever.pxc',
  tracks: [
    { type: 'skybox', start: 0, kind: 'neon' },
    { type: 'shader', start: 0, duration: 500, kind: 'focalShift', params: { uFocusY: 0.48, uBlurAmount: 0.55 } },
    { type: 'pixel_vfx', start: 100, duration: 700, kind: 'summon_circle', target: 'aurelion_boss' },
    { type: 'pixel_vfx', start: 450, duration: 600, kind: 'dimension_slash', target: 'aurelion_boss' },
    { type: 'shader', start: 500, duration: 400, kind: 'radialBlur', params: { uStrength: 0.52 } },
    { type: 'shader', start: 700, duration: 350, kind: 'chromaticAberration', params: { uOffset: 0.018 } },
    { type: 'pixel_vfx', start: 1200, duration: 1200, kind: 'supernova', target: 'aurelion_boss' },
    { type: 'damage', start: 1500, target: 'aurelion_boss', params: { amount: 999999, crit: true } },
  ],
});

putJson('vfx/celestial_judgment.vfx.json', {
  id: 'celestial_judgment',
  name: 'Bahamut Astralis — Celestial Judgment',
  category: 'summon',
  duration: 3200,
  cutawayScript: 'cutscenes/celestial_judgment.pxc',
  tracks: [
    { type: 'skybox', start: 0, kind: 'cosmic' },
    { type: 'fog', start: 0, params: { color: [0.06, 0.1, 0.28], density: 0.22 } },
    { type: 'pixel_vfx', start: 150, duration: 900, kind: 'summon_circle', target: 'aurelion_boss' },
    { type: 'pixel_vfx', start: 750, duration: 1100, kind: 'holy_beam', target: 'aurelion_boss' },
    { type: 'pixel_vfx', start: 1250, duration: 1200, kind: 'meteor_rain', target: 'aurelion_boss' },
    { type: 'shader', start: 1400, duration: 700, kind: 'bloom', params: { uIntensity: 0.85, uThreshold: 0.45 } },
    { type: 'transition', start: 2200, duration: 500, kind: 'white_out' },
    { type: 'damage', start: 2300, target: 'aurelion_boss', params: { amount: 888888, crit: true } },
  ],
});

putJson('vfx/eclipse_apocalypse.vfx.json', {
  id: 'eclipse_apocalypse',
  name: 'Eclipse Apocalypse',
  category: 'limit_break',
  duration: 2900,
  cutawayScript: 'cutscenes/eclipse_apocalypse.pxc',
  tracks: [
    { type: 'skybox', start: 0, kind: 'sunset' },
    { type: 'fog', start: 0, params: { color: [0.32, 0.05, 0.14], density: 0.25 } },
    { type: 'pixel_vfx', start: 200, duration: 900, kind: 'void', target: 'avatar' },
    { type: 'pixel_vfx', start: 650, duration: 1100, kind: 'spirit_storm', target: 'avatar' },
    { type: 'skybox', start: 1100, kind: 'matrix' },
    { type: 'pixel_vfx', start: 1200, duration: 800, kind: 'lightning', target: 'avatar' },
    { type: 'shader', start: 1350, duration: 600, kind: 'displacement', params: { uStrength: 0.03 } },
    { type: 'damage', start: 1800, target: 'avatar', params: { amount: 4444, crit: true } },
  ],
});

// 4 Full SpritzCut 2.0 Cutscenes using all new cinematic commands!
putFile(
  'cutscenes/sanctum_arrival.pxc',
  `# Sovereign of the Eclipse — Opening Confrontation
@mode backdrop
@backdrop textures/astral_eclipse_backdrop.png [fadeIn=500]
@skybox cosmic
@fog color=#1b1038 density=0.18
@bloom intensity=0.55 threshold=0.65 radius=1.8
@focal focus=0.46 range=0.16 blur=0.48
@camera shake 0.25 320
@vfx summon_circle 9 3 1.2
@speaker Aurelion, Sovereign of the Eclipse [portrait=textures/portraits/aurelion_archon.png]
Six wings of starlight... and still mortals ascend the Astral Bridge to defy the Eclipse?
@speaker Lyra, Astral Valkyrie [portrait=textures/portraits/lyra_valkyrie.png]
Your sky-vault fractures the world below, Aurelion! Sera, Orion—ready our Overdrive Arts!
@speaker Sera, Eidolon Summoner [portrait=textures/portraits/sera_summoner.png]
Bahamut Astralis answers the Astral Sanctum's call! Let's shatter the Eclipse!
@transition dimension_crack [duration=550]
@end
`
);

putFile(
  'cutscenes/astral_dimension_sever.pxc',
  `# Disgaea 2-Intensity Overdrive: Astral Dimension Sever
@mode live
@skybox neon
@focal focus=0.5 range=0.14 blur=0.6
@bloom intensity=0.72 threshold=0.52 radius=2.2
@effect radialBlur uStrength=0.52 uEdgeDarken=0.35 duration=450
@vfx summon_circle 9 3 1.0
@speaker Lyra, Astral Valkyrie [portrait=textures/portraits/lyra_valkyrie.png]
SPACE ITSELF BENDS TO MY BLADE! OVERLOAD — ASTRAL DIMENSION SEVER!!
@vfx dimension_slash 9 3 1.2
@camera shake 0.55 320
@hitstop 120
@effect chromaticAberration uOffset=0.02 duration=350
@vfx dimension_slash 9 3 1.4
@vfx dimension_slash 9 3 1.1
@vfx supernova 9 3 1.3
@camera shake 0.8 480
@damage aurelion_boss 999999 [crit=true]
@transition white_out [duration=420]
@effect radialBlur disable
@effect chromaticAberration disable
@skybox cosmic
@end
`
);

putFile(
  'cutscenes/celestial_judgment.pxc',
  `# FFVI/Disgaea-Style Eidolon Summon: Bahamut Astralis — Celestial Judgment
@mode live
@skybox cosmic
@fog color=#0f1848 density=0.22
@light summon_flare pos=9,3,3 color=#5ce1ff radius=10 intensity=1.6
@bloom intensity=0.82 threshold=0.46 radius=2.4
@focal focus=0.44 range=0.15 blur=0.58
@vfx summon_circle 9 3 1.0
@speaker Sera, Eidolon Summoner [portrait=textures/portraits/sera_summoner.png]
Descend from the Seventh Constellation, Sovereign Dragon — BAHAMUT ASTRALIS!!
@speaker Bahamut Astralis [portrait=textures/portraits/bahamut_astralis.png]
[A blinding pillar of starlight tears open the sanctuary vault — CELESTIAL JUDGMENT!]
@vfx holy_beam 9 3 1.4
@camera shake 0.6 420
@vfx meteor_rain 9 3 1.6
@hitstop 140
@damage aurelion_boss 888888 [crit=true]
@transition white_out [duration=500]
@bloom intensity=0.32 threshold=0.78 radius=1.5
@end
`
);

putFile(
  'cutscenes/eclipse_apocalypse.pxc',
  `# Boss Limit Break: Eclipse Apocalypse
@mode live
@skybox sunset
@fog color=#4c0a20 density=0.26
@atmosphere sunIntensity=0.45 fogDensity=0.26
@light eclipse_crimson pos=9,3,3 color=#ff2e63 radius=11 intensity=1.7
@vfx void 9 10 1.2
@speaker Aurelion, Sovereign of the Eclipse [portrait=textures/portraits/aurelion_archon.png]
Witness the death of light itself — ECLIPSE APOCALYPSE!!
@skybox matrix
@vfx spirit_storm 9 10 1.2
@vfx lightning 9 10 1.3
@effect displacement uStrength=0.025 duration=450
@camera shake 0.72 450
@hitstop 110
@damage avatar 4444 [crit=true]
@effect displacement disable
@skybox cosmic
@end
`
);

// ---------------------------------------------------------------------------
// 8. Modes: explore & battle (Full Shader/Focal/Atmosphere/VFX Showcase)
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
    toggle_dof: ['f'],
    battle: ['b'],
    menu: ['m', 'Tab'],
    cancel: ['Escape'],
  },
});

putFile(
  'modes/explore/setup.pxs',
  `-- Astral Sanctum Explore Mode Setup
AstralState = AstralState or {
  speed = 0.115,
  cooldown = 0,
  lastPrompt = nil,
  walkTarget = nil,
  menuOpen = false,
  dofEnabled = true,
  skyIdx = 1
}

ASTRAL_SKYBOXES = { 'cosmic', 'sunset', 'neon', 'morning', 'matrix' }

local function init_flag(k, v)
  if pixos.get_flag(k) == nil then pixos.set_flag(k, v) end
end

ASTRAL_SPRITE_SCRIPTS = {
  orion = 'sprite/orion_brief',
  sera = 'sprite/sera_summon_preview',
  pedestal_bahamut = 'sprite/preview_celestial_judgment',
  portal_to_throne = 'sprite/to_throne',
  portal_to_bridge = 'sprite/to_bridge',
  aurelion_boss = 'sprite/challenge_aurelion'
}

pixos.register_mode('explore', {
  picker = true,
  setup = function(params)
    init_flag('astral_hp', 9999)
    init_flag('astral_max_hp', 9999)
    init_flag('astral_mp', 999)
    init_flag('astral_max_mp', 999)
    init_flag('aurelion_defeated', false)
    AstralState.menuOpen = false
    AstralState.walkTarget = nil
    pixos.reset_hud()
    pixos.camera_hd2d_preset()
    pixos.bind_camera('avatar')
    pixos.set_bloom(0.32, 0.76, 1.5)
    if AstralState.dofEnabled then
      pixos.set_focal_shift(0.5, 0.2, 0.42)
    else
      pixos.disable_post_effect('focalShift')
    end
    pixos.set_effect('vignette', true, { uIntensity = 0.22, uSoftness = 0.68 })
    pixos.hide_action_menu()
    return {}
  end,
  onSelect = function(zone, target, cell, selType, params)
    if AstralState.menuOpen then return true end
    local world = pixos.get_world()
    if world and (pixos.from(world, '_pendingMessage') or pixos.from(world, '_pendingChoice')) then
      return true
    end
    if selType == 'sprite' and target then
      local sid = pixos.from(target, 'id')
      if sid and sid ~= 'avatar' and ASTRAL_SPRITE_SCRIPTS[sid] then
        AstralState.walkTarget = nil
        pixos.run_trigger(ASTRAL_SPRITE_SCRIPTS[sid])
        return true
      end
      return true
    elseif selType == 'tile' and type(target) == 'number' and type(cell) == 'number' then
      local gx = cell + 0.5
      local gy = target + 0.5
      if pixos.can_walk(gx, gy, 'avatar') then
        AstralState.walkTarget = { x = gx, y = gy }
      end
      return true
    end
    return false
  end,
  teardown = function(params)
    AstralState.menuOpen = false
    AstralState.walkTarget = nil
    pixos.hide_action_menu()
    pixos.hide_interaction_prompt()
  end
})
`
);

putFile(
  'modes/explore/update.pxs',
  `-- Astral Sanctum Explore Update
function astral_open_showcase_menu()
  AstralState.menuOpen = true
  AstralState.walkTarget = nil
  local dofLabel = AstralState.dofEnabled and 'Disable 2.5HD Focal Shift' or 'Enable 2.5HD Focal Shift'
  pixos.show_action_menu({
    unit = 'Astral Visual Showcase',
    items = {
      dofLabel,
      'Cycle Skybox Shader (' .. ASTRAL_SKYBOXES[AstralState.skyIdx] .. ')',
      'Preview: Astral Dimension Sever',
      'Preview: Bahamut Celestial Judgment',
      'Challenge Aurelion (Boss Battle)',
      'Resume'
    }
  })
end

return function(time, params)
  local world = pixos.get_world()
  if world and pixos.from(world, 'isPaused') then return end
  if AstralState.cooldown > 0 then
    AstralState.cooldown = math.max(0, AstralState.cooldown - 16.67)
  end

  if pixos.is_input_locked() or (world and (pixos.from(world, '_pendingMessage') or pixos.from(world, '_pendingChoice'))) then
    return
  end

  if pixos.is_action_pressed('cam_left') then pixos.camera_snap_yaw(-90) end
  if pixos.is_action_pressed('cam_right') then pixos.camera_snap_yaw(90) end
  if pixos.is_action_pressed('cam_pitch') then pixos.camera_cycle_pitch() end

  if pixos.is_action_pressed('toggle_dof') then
    AstralState.dofEnabled = not AstralState.dofEnabled
    if AstralState.dofEnabled then
      pixos.set_focal_shift(0.5, 0.2, 0.42)
      pixos.show_banner('2.5HD Focal Shift (Tilt-Shift DOF): ON', '#38bdf8', 1300)
    else
      pixos.disable_post_effect('focalShift')
      pixos.show_banner('2.5HD Focal Shift (Tilt-Shift DOF): OFF', '#94a3b8', 1300)
    end
  end

  if pixos.is_action_pressed('menu') or (AstralState.menuOpen and pixos.is_action_pressed('cancel')) then
    if AstralState.menuOpen then
      AstralState.menuOpen = false
      pixos.hide_action_menu()
    else
      astral_open_showcase_menu()
    end
    return
  end

  if AstralState.menuOpen then
    local chosen = pixos.consume_menu_action()
    if chosen then
      if string.find(chosen, 'Focal Shift', 1, true) then
        AstralState.dofEnabled = not AstralState.dofEnabled
        if AstralState.dofEnabled then pixos.set_focal_shift(0.5, 0.2, 0.42)
        else pixos.disable_post_effect('focalShift') end
        astral_open_showcase_menu()
      elseif string.find(chosen, 'Cycle Skybox', 1, true) then
        AstralState.skyIdx = (AstralState.skyIdx % #ASTRAL_SKYBOXES) + 1
        pixos.set_skybox(ASTRAL_SKYBOXES[AstralState.skyIdx])
        pixos.show_banner('Skybox Shader: ' .. ASTRAL_SKYBOXES[AstralState.skyIdx], '#c084fc', 1200)
        astral_open_showcase_menu()
      elseif string.find(chosen, 'Dimension Sever', 1, true) then
        AstralState.menuOpen = false
        pixos.hide_action_menu()
        pixos.play_pxc_cutscene('cutscenes/astral_dimension_sever.pxc')
      elseif string.find(chosen, 'Celestial Judgment', 1, true) then
        AstralState.menuOpen = false
        pixos.hide_action_menu()
        pixos.play_pxc_cutscene('cutscenes/celestial_judgment.pxc')
      elseif string.find(chosen, 'Challenge Aurelion', 1, true) then
        AstralState.menuOpen = false
        pixos.hide_action_menu()
        pixos.set_mode('battle')
      else
        AstralState.menuOpen = false
        pixos.hide_action_menu()
      end
    end
    return
  end

  if pixos.is_action_pressed('battle') then
    pixos.hide_interaction_prompt()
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
    AstralState.walkTarget = nil
    local rel = pixos.camera_move_relative(dx, dy)
    local rfx = (rel and pixos.from(rel, 'fx')) or dx
    local rfy = (rel and pixos.from(rel, 'fy')) or dy
    local mag = math.sqrt(rfx * rfx + rfy * rfy)
    if mag > 0.001 then
      local sx = (rfx / mag) * AstralState.speed
      local sy = (rfy / mag) * AstralState.speed
      if pixos.can_walk(pos[1] + sx, pos[2] + sy, 'avatar') then
        pixos.move_sprite('avatar', sx, sy)
      elseif pixos.can_walk(pos[1] + sx, pos[2], 'avatar') then
        pixos.move_sprite('avatar', sx, 0)
      elseif pixos.can_walk(pos[1], pos[2] + sy, 'avatar') then
        pixos.move_sprite('avatar', 0, sy)
      end
    end
  elseif AstralState.walkTarget then
    local tx = AstralState.walkTarget.x - pos[1]
    local ty = AstralState.walkTarget.y - pos[2]
    local dist = math.sqrt(tx * tx + ty * ty)
    if dist < 0.18 then
      AstralState.walkTarget = nil
    else
      local sx = (tx / dist) * AstralState.speed
      local sy = (ty / dist) * AstralState.speed
      if pixos.can_walk(pos[1] + sx, pos[2] + sy, 'avatar') then
        pixos.move_sprite('avatar', sx, sy)
      else
        AstralState.walkTarget = nil
      end
    end
  end

  local zone = world and pixos.from(world, 'currentZoneId') or 'astral_bridge'
  local targets = {}
  if zone == 'astral_bridge' then
    targets = {
      { x = 6, y = 13, prompt = '[E] Speak with Orion (Chronomage)', script = 'sprite/orion_brief' },
      { x = 11, y = 13, prompt = '[E] Speak with Sera (Summoner)', script = 'sprite/sera_summon_preview' },
      { x = 11, y = 3, prompt = '[E] Inspect Bahamut Summoning Pedestal', script = 'sprite/preview_celestial_judgment' },
      { x = 8, y = 2, prompt = '[E] Step Through Dimensional Rift to Sanctum Throne', script = 'sprite/to_throne' },
    }
  else
    targets = {
      { x = 9, y = 3, prompt = '[E] Challenge Aurelion, Sovereign of the Eclipse!', script = 'sprite/challenge_aurelion' },
      { x = 9, y = 16, prompt = '[E] Return to Astral Bridge', script = 'sprite/to_bridge' },
    }
  end

  local near = nil
  local bestDist = 2.3
  for _, t in ipairs(targets) do
    local d = math.sqrt((pos[1] - t.x) ^ 2 + (pos[2] - t.y) ^ 2)
    if d < bestDist then
      bestDist = d
      near = t
    end
  end

  if near then
    if AstralState.lastPrompt ~= near.prompt then
      pixos.show_interaction_prompt(near.prompt)
      AstralState.lastPrompt = near.prompt
    end
    if AstralState.cooldown <= 0 and pixos.is_action_pressed('interact') then
      AstralState.cooldown = 400
      pixos.run_trigger(near.script)
    end
  elseif AstralState.lastPrompt then
    pixos.hide_interaction_prompt()
    AstralState.lastPrompt = nil
  end
end
`
);

putFile(
  'modes/explore/teardown.pxs',
  `AstralState.menuOpen = false
AstralState.walkTarget = nil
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
  `-- Astral Sanctum Disgaea-Intensity Boss Battle Setup
AstralBattle = AstralBattle or {
  phase = 'player',
  turn = 1,
  bossHp = 2500000,
  bossMaxHp = 2500000
}

function astral_sync_hud()
  pixos.update_health_bar('Lyra Party', pixos.get_flag('astral_hp') or 9999, pixos.get_flag('astral_max_hp') or 9999)
  pixos.update_mp_bar('Lyra Party', pixos.get_flag('astral_mp') or 999, pixos.get_flag('astral_max_mp') or 999)
  pixos.update_health_bar('Aurelion, Sovereign', AstralBattle.bossHp, AstralBattle.bossMaxHp)
  pixos.update_turn_order({ 'Lyra', 'Sera', 'Orion', 'Aurelion' })
end

function astral_open_battle_menu()
  AstralBattle.phase = 'player'
  pixos.show_action_menu({
    unit = 'Starlight Overdrive',
    items = {
      'OVERLOAD: Astral Dimension Sever (999,999)',
      'SUMMON: Bahamut Astralis — Celestial Judgment',
      'CHRONO: Spirit Storm Barrage',
      'GUARD: Astral Elixir (Full Heal)',
      'Retreat to Sanctum'
    }
  })
  pixos.show_interaction_prompt('Aurelion (' .. tostring(AstralBattle.bossHp) .. ' HP) — Unleash an Overdrive Art!')
  astral_sync_hud()
end

function astral_boss_counter()
  if AstralBattle.bossHp <= 0 then return end
  AstralBattle.phase = 'enemy'
  pixos.hide_action_menu()
  if AstralBattle.turn % 2 == 0 then
    pixos.play_sfx('audio/sfx/sfx_supernova.wav')
    pixos.play_pxc_cutscene('cutscenes/eclipse_apocalypse.pxc')
    local nextHp = math.max(1, (pixos.get_flag('astral_hp') or 9999) - 4444)
    pixos.set_flag('astral_hp', nextHp)
    pixos.show_banner('AURELION — ECLIPSE APOCALYPSE! -4,444 HP', '#f43f5e', 1600)
  else
    pixos.play_sfx('audio/sfx/sfx_dimension_slash.wav')
    pixos.play_pixel_vfx('void', { targetId = 'avatar' })
    pixos.pulse_chromatic(0.015, 280)
    pixos.screen_shake(0.4, 240)
    local nextHp = math.max(1, (pixos.get_flag('astral_hp') or 9999) - 1850)
    pixos.set_flag('astral_hp', nextHp)
    pixos.show_banner('Aurelion casts Eclipse Flare! -1,850 HP', '#c084fc', 1300)
  end
  AstralBattle.turn = AstralBattle.turn + 1
  astral_open_battle_menu()
end

pixos.register_mode('battle', {
  picker = true,
  setup = function(params)
    AstralBattle.turn = 1
    AstralBattle.bossHp = AstralBattle.bossMaxHp
    pixos.play_bgm('audio/music/bgm_eclipse_boss.wav')
    pixos.camera_hd2d_preset()
    pixos.set_bloom(0.42, 0.68, 1.8)
    pixos.set_focal_shift(0.48, 0.18, 0.45)
    pixos.show_banner('BOSS ENCOUNTER — AURELION, SOVEREIGN OF THE ECLIPSE', '#facc15', 1800)
    astral_open_battle_menu()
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
  `-- Astral Sanctum Boss Battle Update
return function(time, params)
  local world = pixos.get_world()
  if world and pixos.from(world, 'isPaused') then return end
  if pixos.is_input_locked() or (world and (pixos.from(world, '_pendingMessage') or pixos.from(world, '_pendingChoice'))) then
    return
  end

  if pixos.is_action_pressed('cam_left') then pixos.camera_snap_yaw(-90) end
  if pixos.is_action_pressed('cam_right') then pixos.camera_snap_yaw(90) end
  if pixos.is_action_pressed('explore') then
    pixos.set_mode('explore')
    return
  end

  if AstralBattle.phase ~= 'player' then return end
  local chosen = pixos.consume_menu_action()
  if not chosen then return end

  if string.find(chosen, 'Dimension Sever', 1, true) then
    pixos.play_sfx('audio/sfx/sfx_dimension_slash.wav')
    pixos.pulse_radial_blur(0.5, 420)
    pixos.pulse_chromatic(0.02, 360)
    pixos.play_pxc_cutscene('cutscenes/astral_dimension_sever.pxc')
    pixos.play_sfx('audio/sfx/sfx_supernova.wav')
    AstralBattle.bossHp = math.max(0, AstralBattle.bossHp - 999999)
    pixos.show_banner('CRITICAL OVERLOAD!! 999,999 DMG!!', '#38bdf8', 1600)
  elseif string.find(chosen, 'Bahamut Astralis', 1, true) then
    pixos.play_sfx('audio/sfx/sfx_summon.wav')
    pixos.play_pxc_cutscene('cutscenes/celestial_judgment.pxc')
    pixos.play_sfx('audio/sfx/sfx_holy_beam.wav')
    pixos.flash_screen(1, 0.96, 0.85, 380)
    AstralBattle.bossHp = math.max(0, AstralBattle.bossHp - 888888)
    pixos.show_banner('BAHAMUT ASTRALIS — CELESTIAL JUDGMENT! 888,888 DMG!', '#facc15', 1600)
  elseif string.find(chosen, 'Spirit Storm', 1, true) then
    pixos.play_sfx('audio/sfx/sfx_holy_beam.wav')
    pixos.play_pixel_vfx('spirit_storm', { targetId = 'aurelion_boss' })
    pixos.play_pixel_vfx('meteor_rain', { targetId = 'aurelion_boss' })
    pixos.pulse_radial_blur(0.38, 320)
    pixos.screen_shake(0.45, 280)
    AstralBattle.bossHp = math.max(0, AstralBattle.bossHp - 520000)
    pixos.show_banner('CHRONO SPIRIT STORM! 520,000 DMG!', '#60a5fa', 1400)
  elseif string.find(chosen, 'Astral Elixir', 1, true) then
    pixos.play_sfx('audio/sfx/sfx_summon.wav')
    pixos.play_pixel_vfx('heal_aura', { targetId = 'avatar' })
    pixos.set_flag('astral_hp', pixos.get_flag('astral_max_hp') or 9999)
    pixos.show_banner('ASTRAL ELIXIR — FULL HP RESTORED!', '#4ade80', 1300)
  else
    pixos.set_mode('explore')
    return
  end

  astral_sync_hud()
  if AstralBattle.bossHp <= 0 then
    pixos.hide_action_menu()
    pixos.hide_interaction_prompt()
    pixos.play_sfx('audio/sfx/sfx_victory.wav')
    pixos.flash_screen(1, 1, 1, 500)
    pixos.set_flag('aurelion_defeated', true)
    pixos.show_banner('ECLIPSE SHATTERED! AURELION DEFEATED!', '#facc15', 2400)
    pixos.reset_hud()
    pixos.set_mode('explore')
    return
  end

  astral_boss_counter()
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
// 9. Triggers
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
  'zone/astral_bridge_load',
  `pixos.play_bgm('audio/music/bgm_astral_sanctum.wav')
pixos.set_skybox('cosmic')
pixos.set_bloom(0.32, 0.76, 1.5)
pixos.set_focal_shift(0.5, 0.2, 0.42)
pixos.show_banner('Astral Bridge — Press [F] for Focal Shift | [M] Showcase Menu | [B] Boss Battle', '#38bdf8', 2600)
`
);

putTrigger(
  'zone/sanctum_throne_load',
  `pixos.play_bgm('audio/music/bgm_astral_sanctum.wav')
pixos.set_skybox('cosmic')
pixos.set_bloom(0.38, 0.72, 1.7)
pixos.set_focal_shift(0.48, 0.18, 0.46)
pixos.show_banner('Sanctum Throne — Eclipse Altar (Approach Aurelion to Challenge!)', '#facc15', 2200)
`
);

putTrigger(
  'sprite/orion_brief',
  `pixos.show_message("Press [F] anytime to toggle 2.5HD Tilt-Shift Focal Blur, or press [M] to cycle Skybox Shaders and preview our Disgaea-intensity Overdrive VFX!", {
  speaker = 'Orion, Chronomage',
  portrait = 'textures/portraits/orion_chronomage.png'
})
`
);

putTrigger(
  'sprite/sera_summon_preview',
  `pixos.show_message("Inspect the Summoning Pedestal across the Starlight Bridge to channel Bahamut Astralis, or step through the Dimensional Rift to face Aurelion!", {
  speaker = 'Sera, Eidolon Summoner',
  portrait = 'textures/portraits/sera_summoner.png'
})
`
);

putTrigger(
  'sprite/preview_celestial_judgment',
  `pixos.play_sfx('audio/sfx/sfx_summon.wav')
pixos.play_pxc_cutscene('cutscenes/celestial_judgment.pxc')
`
);

putTrigger(
  'sprite/to_throne',
  `pixos.hide_interaction_prompt()
pixos.transition_zone('sanctum_throne', 'dimension_crack', 650)
`
);

putTrigger(
  'sprite/to_bridge',
  `pixos.hide_interaction_prompt()
pixos.transition_zone('astral_bridge', 'iris_wipe', 600)
`
);

putTrigger(
  'sprite/challenge_aurelion',
  `pixos.play_pxc_cutscene('cutscenes/sanctum_arrival.pxc')
pixos.set_mode('battle')
`
);

// ---------------------------------------------------------------------------
// 10. Normative Manifest & .pxz Package
// ---------------------------------------------------------------------------
putJson('manifest.json', {
  title: 'Astral Sanctum — Sovereign of the Eclipse',
  version: '1.0.0',
  format: 'pixozine',
  formatVersion: '1.1.0',
  description:
    'Flagship 2.5HD & Cinematic VFX Tech Demo featuring 128x128 FFIV/V/VI-inspired boss & summon pixel art, Disgaea 2-intensity Overdrive cutaways, dynamic lighting, volumetric fog, bloom, tilt-shift focal shifting, skybox shaders, and dimensional rift transitions.',
  author: 'PixoSpritz',
  genre: 'JRPG Showcase',
  tags: ['Flagship', '2.5HD', 'VFX', 'Shaders', 'Boss Showcase'],
  initialZones: ['astral_bridge'],
  maps: ['astral_bridge', 'sanctum_throne'],
  modes: ['explore', 'battle'],
  tilesets: ['astral_temple'],
  sprites: [
    'lyra_valkyrie',
    'orion_chronomage',
    'sera_summoner',
    'aurelion_archon',
    'bahamut_astralis',
    'astral_brazier',
    'eclipse_crystal',
    'summon_pedestal',
    'dimension_portal',
  ],
  textures: writtenFiles.filter(f => f.startsWith('textures/')),
  audio: writtenFiles.filter(f => f.startsWith('audio/')),
  cutscenes: writtenFiles.filter(f => f.startsWith('cutscenes/')),
  triggers: writtenFiles.filter(f => f.startsWith('triggers/')),
  characters: writtenFiles.filter(f => f.startsWith('characters/')),
  vfx: writtenFiles.filter(f => f.startsWith('vfx/')),
  data: {
    classes: 'data/classes.json',
    skills: 'data/skills.json',
    items: 'data/items.json',
    statuses: 'data/statuses.json',
    outfits: 'data/outfits.json',
    stages: 'data/stages.json',
  },
  controls: {
    keyboard: {
      'WASD / Arrows': 'Move',
      'E / Enter': 'Interact',
      F: 'Toggle 2.5HD Focal Shift',
      M: 'Visual Showcase Menu',
      B: 'Boss Battle',
      'Q / R': 'Rotate Camera',
    },
    gamepad: {
      'D-Pad / Stick': 'Move',
      A: 'Interact',
      Start: 'Showcase Menu',
    },
    touch: {
      'Virtual D-Pad': 'Move',
      'Tap Tile / Sprite': 'Walk or Interact',
    },
  },
  theme: {
    preset: 'cobalt-filigree',
    panelBg: 'rgba(14, 14, 34, 0.94)',
    panelBorder: '#facc15',
    accentColor: '#38bdf8',
    textColor: '#f8fafc',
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
  zip.file(rel, fs.readFileSync(path.join(ROOT, rel)), {
    date: new Date('1980-01-01T00:00:00.000Z'),
  });
}
const bytes = await zip.generateAsync({
  type: 'nodebuffer',
  compression: 'DEFLATE',
  compressionOptions: { level: 6 },
  platform: 'DOS',
});
fs.writeFileSync(PXZ_OUT, bytes);
console.log(`Built ${PXZ_OUT} (${bytes.length} bytes, ${writtenFiles.length} entries)`);
