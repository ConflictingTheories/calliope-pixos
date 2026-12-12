#!/usr/bin/env node
/**
 * Builds deterministic, schema-valid `.pxpack` archives for all official
 * store asset listings in `packages/website/data/ecosystem.json`.
 *
 * Output directory: `packages/website/packs/<id>.pxpack`
 *
 * Usage: node scripts/build-packs.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { PACK_FORMAT, PACK_FORMAT_VERSION, validatePackArchive } from '../packages/specs/src/pack.js';
import { buildThemedPacks } from './build-themed-packs.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const outDir = join(repoRoot, 'packages', 'website', 'packs');

// Minimal 1x1 transparent PNG for deterministic sprite/tileset preview stubs
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

// Minimal valid OGG header stub for deterministic audio pack asset
const TINY_WAV = Buffer.from(
  'UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=',
  'base64'
);

const PACK_DEFINITIONS = [
  {
    filename: 'hero-rig-pack.pxpack',
    pack: {
      format: PACK_FORMAT,
      formatVersion: PACK_FORMAT_VERSION,
      id: 'hero-rig-pack',
      name: 'Modular 48x64 Hero Overlay Pack',
      version: '1.0.0',
      author: 'PixoSpritz Official',
      license: 'CC-BY-4.0',
      description:
        'Formalized 48x64 (2x crisp) base hero rig plus pixel-aligned hair, eye, outfit, cloak, and lantern overlay layers.',
      tags: ['Free', '16-Bit', '48x64', 'BYOC'],
      contents: {
        overlays: [
          {
            id: 'hero-cloak-ember',
            name: 'Ember Cloak Overlay',
            files: ['overlays/hero-cloak-ember.json', 'overlays/hero-cloak-ember.png'],
          },
          {
            id: 'hero-lantern-hand',
            name: 'Lantern Hand Overlay',
            files: ['overlays/hero-lantern-hand.json', 'overlays/hero-lantern-hand.png'],
          },
        ],
        characters: [
          {
            id: 'hero-base-48x64',
            name: '48x64 Base Hero Rig',
            files: ['characters/hero-base-48x64.json'],
          },
        ],
      },
    },
    files: {
      'overlays/hero-cloak-ember.json': JSON.stringify(
        { id: 'hero-cloak-ember', slot: 'cloak', rigProfile: 'humanoid-48x64', src: 'overlays/hero-cloak-ember.png' },
        null,
        2
      ),
      'overlays/hero-cloak-ember.png': TINY_PNG,
      'overlays/hero-lantern-hand.json': JSON.stringify(
        { id: 'hero-lantern-hand', slot: 'offhand', rigProfile: 'humanoid-48x64', src: 'overlays/hero-lantern-hand.png' },
        null,
        2
      ),
      'overlays/hero-lantern-hand.png': TINY_PNG,
      'characters/hero-base-48x64.json': JSON.stringify(
        { id: 'hero-base-48x64', name: 'Base Hero', rigProfile: { id: 'humanoid-48x64', cellSize: [48, 64] } },
        null,
        2
      ),
    },
  },
  {
    filename: 'pixel-vfx-grimoire.pxpack',
    pack: {
      format: PACK_FORMAT,
      formatVersion: PACK_FORMAT_VERSION,
      id: 'pixel-vfx-grimoire',
      name: 'Elemental Pixel-Art VFX & Transitions Grimoire',
      version: '1.0.0',
      author: 'PixoSpritz Official',
      license: 'Commercial-Single',
      description:
        'Native PixoSpritz dual-buffer pixel-art VFX presets (fire bursts, arcane rings, radiant slashes, iris wipes).',
      tags: ['Official', 'VFX', 'Transitions', 'Pixel Art'],
      contents: {
        vfx: [
          {
            id: 'vfx-ember-burst',
            name: 'Ember Burst',
            files: ['vfx/ember-burst.json'],
          },
          {
            id: 'vfx-arcane-ring',
            name: 'Arcane Ring',
            files: ['vfx/arcane-ring.json'],
          },
        ],
        cutscenes: [
          {
            id: 'transition-iris-wipe',
            name: 'Iris Wipe Preset',
            files: ['cutscenes/iris-wipe.pxc'],
          },
        ],
      },
    },
    files: {
      'vfx/ember-burst.json': JSON.stringify(
        { id: 'vfx-ember-burst', type: 'burst', palette: ['#ff6b35', '#ffd166', '#fff3b0'], durationMs: 650 },
        null,
        2
      ),
      'vfx/arcane-ring.json': JSON.stringify(
        { id: 'vfx-arcane-ring', type: 'ring', palette: ['#7b2cbf', '#c77dff', '#e0aaff'], durationMs: 800 },
        null,
        2
      ),
      'cutscenes/iris-wipe.pxc': JSON.stringify(
        { id: 'transition-iris-wipe', version: '2.0', steps: [{ type: 'transition', effect: 'iris', duration: 0.6 }] },
        null,
        2
      ),
    },
  },
  {
    filename: 'verdant-terrace-tiles.pxpack',
    pack: {
      format: PACK_FORMAT,
      formatVersion: PACK_FORMAT_VERSION,
      id: 'verdant-terrace-tiles',
      name: 'Verdant Sanctum Terrace & Grotto Tileset',
      version: '1.0.0',
      author: 'PixoSpritz Official',
      license: 'Commercial-Single',
      description:
        'Sunlit stonework, mossy arches, bioluminescent flora, and modular 3D-pixel bridge props tuned for 2.5D zones.',
      tags: ['Official', 'Tileset', '3D Props', 'Fantasy'],
      contents: {
        tilesets: [
          {
            id: 'verdant-terrace',
            name: 'Verdant Terrace Stone & Flora',
            files: ['tilesets/verdant-terrace.json', 'tilesets/verdant-terrace.png'],
          },
        ],
      },
    },
    files: {
      'tilesets/verdant-terrace.json': JSON.stringify(
        { id: 'verdant-terrace', tileSize: 32, image: 'tilesets/verdant-terrace.png', columns: 8, rows: 8 },
        null,
        2
      ),
      'tilesets/verdant-terrace.png': TINY_PNG,
    },
  },
  {
    filename: 'hearth-chiptune-ost.pxpack',
    pack: {
      format: PACK_FORMAT,
      formatVersion: PACK_FORMAT_VERSION,
      id: 'hearth-chiptune-ost',
      name: 'Emberfall Hearth & Tavern Audio Pack',
      version: '1.0.0',
      author: 'PixoSpritz Official',
      license: 'CC-BY-4.0',
      description:
        'Seamless fantasy loops plus retro-crisp UI chimes, spell impacts, and dialogue voice blips.',
      tags: ['Free', 'Audio', 'SFX'],
      contents: {
        audio: [
          {
            id: 'sfx-ui-chime',
            name: 'Hearth UI Chime',
            files: ['audio/ui-chime.wav'],
          },
          {
            id: 'sfx-lantern-ignite',
            name: 'Lantern Ignite SFX',
            files: ['audio/lantern-ignite.wav'],
          },
        ],
      },
    },
    files: {
      'audio/ui-chime.wav': TINY_WAV,
      'audio/lantern-ignite.wav': TINY_WAV,
    },
  },
  {
    filename: 'vn-dialogue-frames.pxpack',
    pack: {
      format: PACK_FORMAT,
      formatVersion: PACK_FORMAT_VERSION,
      id: 'vn-dialogue-frames',
      name: 'Storybook Spritz UI & Dialogue Frames',
      version: '1.0.0',
      author: 'PixoSpritz Official',
      license: 'CC0-1.0',
      description:
        'Gold-filigree parchment, starlight glass, and retro handheld 9-slice dialogue themes for visual novels.',
      tags: ['Free', 'UI', 'Visual Novel', '9-Slice'],
      contents: {
        ui: [
          {
            id: 'theme-parchment-filigree',
            name: 'Parchment Filigree Theme',
            files: ['ui/parchment-filigree.json'],
          },
          {
            id: 'theme-starlight-glass',
            name: 'Starlight Glass Theme',
            files: ['ui/starlight-glass.json'],
          },
        ],
      },
    },
    files: {
      'ui/parchment-filigree.json': JSON.stringify(
        { id: 'theme-parchment-filigree', panelBg: '#2b2118', panelBorder: '#d4a373', textColor: '#fefae0' },
        null,
        2
      ),
      'ui/starlight-glass.json': JSON.stringify(
        { id: 'theme-starlight-glass', panelBg: 'rgba(18,24,48,0.88)', panelBorder: '#72efdd', textColor: '#edf2f4' },
        null,
        2
      ),
    },
  },
];

const FIXED_DATE = new Date('2026-01-01T00:00:00.000Z');

export async function buildPacks({ targetDir = outDir } = {}) {
  mkdirSync(targetDir, { recursive: true });
  const built = [];
  for (const def of PACK_DEFINITIONS) {
    const zip = new JSZip();
    const packJsonStr = JSON.stringify(def.pack, null, 2) + '\n';
    zip.file('pack.json', packJsonStr, { date: FIXED_DATE });
    const sortedPaths = Object.keys(def.files).sort();
    for (const p of sortedPaths) {
      zip.file(p, def.files[p], { date: FIXED_DATE });
    }
    const validation = validatePackArchive(['pack.json', ...sortedPaths], def.pack);
    if (!validation.valid) {
      throw new Error(
        `Invalid pack definition "${def.pack.id}": ${validation.issues.map(i => i.message).join('; ')}`
      );
    }
    const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    const outPath = join(targetDir, def.filename);
    writeFileSync(outPath, buf);
    built.push({ id: def.pack.id, filename: def.filename, bytes: buf.length });
  }
  const themed = await buildThemedPacks({ outDir: targetDir });
  for (const item of themed) {
    built.push({ id: item.id, filename: item.filename, bytes: item.bytes });
  }
  return built;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const built = await buildPacks();
  for (const item of built) {
    console.log(`[packs] Built ${item.filename} (${item.bytes} bytes)`);
  }
}
