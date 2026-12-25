#!/usr/bin/env node
/**
 * Builds deterministic, schema-valid `.pxpack` archives for all official
 * store asset listings in `packages/website/data/ecosystem.json` using real,
 * verified assets from `demos/`.
 *
 * Output directory: `packages/website/packs/<id>.pxpack`
 *
 * Usage: node scripts/build-packs.mjs
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import {
  PACK_FORMAT,
  PACK_FORMAT_VERSION,
  validatePackArchive,
} from '../packages/specs/src/pack.js';
import { buildThemedPacks } from './build-themed-packs.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const demosDir = join(repoRoot, 'demos');
const outDir = join(repoRoot, 'packages', 'website', 'packs');

function readDemoFile(demoId, relPath) {
  return readFileSync(join(demosDir, demoId, relPath));
}

function buildHeroRigPack() {
  const files = {
    'sprites/hero_base.json': readDemoFile('emberfall-haven', 'sprites/hero_base.json'),
    'textures/sprites/hero_base.png': readDemoFile(
      'emberfall-haven',
      'textures/sprites/hero_base.png'
    ),
    'textures/portraits/hero_base.png': readDemoFile(
      'emberfall-haven',
      'textures/portraits/hero_base.png'
    ),
  };

  const overlays = [];
  const overlayRoot = join(demosDir, 'emberfall-haven', 'sprites', 'overlays');
  for (const slot of readdirSync(overlayRoot).sort()) {
    const slotDir = join(overlayRoot, slot);
    for (const file of readdirSync(slotDir).sort()) {
      if (!file.endsWith('.json')) continue;
      const stem = file.replace(/\.json$/, '');
      const jsonDest = `overlays/${slot}/${file}`;
      const pngDest = `textures/sprites/overlays/${slot}/${stem}.png`;
      files[jsonDest] = readDemoFile('emberfall-haven', `sprites/overlays/${slot}/${file}`);
      files[pngDest] = readDemoFile(
        'emberfall-haven',
        `textures/sprites/overlays/${slot}/${stem}.png`
      );
      overlays.push({
        id: stem.replace(/_/g, '-'),
        name: stem.replace(/_/g, ' '),
        files: [jsonDest, pngDest],
      });
    }
  }

  return {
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
        'Formalized 48x64 base hero rig plus 15 pixel-aligned hair, eye, outfit, hat, cloak, wing, lantern, blade, and aura overlay sheets.',
      tags: ['Free', '16-Bit', '48x64', 'BYOC'],
      contents: {
        characters: [
          {
            id: 'hero-base-48x64',
            name: '48x64 Base Hero Rig',
            files: [
              'sprites/hero_base.json',
              'textures/sprites/hero_base.png',
              'textures/portraits/hero_base.png',
            ],
          },
        ],
        overlays,
      },
    },
    files,
  };
}

function buildPixelVfxGrimoire() {
  const vfxSources = [
    ['emberfall-haven', 'vfx/lantern_flare.vfx.json', 'Lantern Flare'],
    ['emberfall-haven', 'vfx/spire_resonance.vfx.json', 'Spire Resonance'],
    ['astral-sanctum', 'vfx/astral_dimension_sever.vfx.json', 'Astral Dimension Sever'],
    ['astral-sanctum', 'vfx/astral_storm_convergence.vfx.json', 'Astral Storm Convergence'],
    ['astral-sanctum', 'vfx/celestial_judgment.vfx.json', 'Celestial Judgment'],
    ['astral-sanctum', 'vfx/eclipse_apocalypse.vfx.json', 'Eclipse Apocalypse'],
  ];
  const cutsceneSources = [
    ['emberfall-haven', 'cutscenes/vfx_lantern_flare.pxc', 'Lantern Flare Cutscene'],
    ['astral-sanctum', 'cutscenes/astral_dimension_sever.pxc', 'Astral Dimension Sever Cutscene'],
    ['astral-sanctum', 'cutscenes/celestial_judgment.pxc', 'Celestial Judgment Cutscene'],
    ['astral-sanctum', 'cutscenes/eclipse_apocalypse.pxc', 'Eclipse Apocalypse Cutscene'],
  ];

  const files = {};
  const vfx = vfxSources.map(([demo, rel, name]) => {
    files[rel] = readDemoFile(demo, rel);
    return {
      id: rel
        .split('/')
        .pop()
        .replace(/\.vfx\.json$/, '')
        .replace(/_/g, '-'),
      name,
      files: [rel],
    };
  });
  const cutscenes = cutsceneSources.map(([demo, rel, name]) => {
    files[rel] = readDemoFile(demo, rel);
    return {
      id: rel
        .split('/')
        .pop()
        .replace(/\.pxc$/, '')
        .replace(/_/g, '-'),
      name,
      files: [rel],
    };
  });

  return {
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
        'Native PixoSpritz dual-buffer pixel-art VFX presets and SpritzCut 2.0 cinematic sequences.',
      tags: ['Official', 'VFX', 'Transitions', 'Pixel Art'],
      contents: { vfx, cutscenes },
    },
    files,
  };
}

function buildVerdantTerraceTiles() {
  const files = {
    'tilesets/garden/tileset.json': readDemoFile('verdant-sanctum', 'tilesets/garden/tileset.json'),
    'tilesets/garden/tiles.json': readDemoFile('verdant-sanctum', 'tilesets/garden/tiles.json'),
    'tilesets/garden/geometry.json': readDemoFile(
      'verdant-sanctum',
      'tilesets/garden/geometry.json'
    ),
    'textures/garden_tiles.png': readDemoFile('verdant-sanctum', 'textures/garden_tiles.png'),
  };

  return {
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
        'Sunlit stonework, mossy arches, bioluminescent flora, and modular 3D-pixel bridge geometry tuned for 2.5D zones.',
      tags: ['Official', 'Tileset', '3D Props', 'Fantasy'],
      contents: {
        tilesets: [
          {
            id: 'verdant-terrace',
            name: 'Verdant Terrace Stone & Flora',
            files: [
              'tilesets/garden/tileset.json',
              'tilesets/garden/tiles.json',
              'tilesets/garden/geometry.json',
              'textures/garden_tiles.png',
            ],
          },
        ],
      },
    },
    files,
  };
}

function buildHearthChiptuneOst() {
  const files = {};
  const audio = [];
  for (const kind of ['music', 'sfx']) {
    const dir = join(demosDir, 'emberfall-haven', 'audio', kind);
    for (const file of readdirSync(dir).sort()) {
      if (!file.endsWith('.ogg')) continue;
      const dest = `audio/${kind}/${file}`;
      files[dest] = readDemoFile('emberfall-haven', dest);
      const stem = file.replace(/\.ogg$/, '');
      audio.push({
        id: `${kind}-${stem.replace(/_/g, '-')}`,
        name: stem.replace(/_/g, ' '),
        files: [dest],
      });
    }
  }

  return {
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
        '3 seamless OGG music loops plus 9 retro-crisp UI chimes, footsteps, impacts, and combat SFX.',
      tags: ['Free', 'Audio', 'OGG', 'SFX'],
      contents: { audio },
    },
    files,
  };
}

function buildVnDialogueFrames() {
  const themes = [
    {
      id: 'theme-emberfall-parchment',
      name: 'Emberfall Parchment Frame',
      demo: 'emberfall-haven',
      panelBg: '#231b15',
      panelBorder: '#e2a856',
      textColor: '#fef6e4',
    },
    {
      id: 'theme-verdant-sanctum',
      name: 'Verdant Sanctum Moss Frame',
      demo: 'verdant-sanctum',
      panelBg: '#13211b',
      panelBorder: '#52b788',
      textColor: '#ecf8f1',
    },
    {
      id: 'theme-aether-glass',
      name: 'Aether Chronicles Glass Frame',
      demo: 'aether-chronicles',
      panelBg: '#12182d',
      panelBorder: '#64dfdf',
      textColor: '#edf2f4',
    },
    {
      id: 'theme-skyward-cobalt',
      name: 'Skyward Citadel Cobalt Frame',
      demo: 'skyward-citadel',
      panelBg: '#111a2e',
      panelBorder: '#38bdf8',
      textColor: '#f0f9ff',
    },
  ];

  const files = {};
  const ui = [];
  for (const t of themes) {
    const pngPath = `textures/ui/${t.id}_border.png`;
    const jsonPath = `ui/${t.id}.json`;
    files[pngPath] = readDemoFile(t.demo, 'textures/ui/panel_border.png');
    files[jsonPath] = JSON.stringify(
      {
        id: t.id,
        name: t.name,
        borderImage: pngPath,
        nineSlice: { top: 12, right: 12, bottom: 12, left: 12 },
        panelBg: t.panelBg,
        panelBorder: t.panelBorder,
        textColor: t.textColor,
      },
      null,
      2
    );
    ui.push({ id: t.id, name: t.name, files: [jsonPath, pngPath] });
  }

  return {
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
        '4 verified 48x48 9-slice pixel-art dialogue border sheets and JSON themes for RPGs and visual novels.',
      tags: ['Free', 'UI', 'Visual Novel', '9-Slice'],
      contents: { ui },
    },
    files,
  };
}

function buildScriptModulePack(packId) {
  const packDir = join(demosDir, 'packs', packId);
  const packMeta = JSON.parse(readFileSync(join(packDir, 'pack.json'), 'utf8'));
  const files = {};
  for (const entries of Object.values(packMeta.contents || {})) {
    for (const entry of entries) {
      for (const rel of entry.files || []) {
        files[rel] = readFileSync(join(packDir, rel));
      }
    }
  }
  return {
    filename: `${packId}.pxpack`,
    pack: {
      ...packMeta,
      format: PACK_FORMAT,
      formatVersion: packMeta.formatVersion || PACK_FORMAT_VERSION,
    },
    files,
  };
}

const FIXED_DATE = new Date('2026-01-01T00:00:00.000Z');

export async function buildPacks({ targetDir = outDir } = {}) {
  mkdirSync(targetDir, { recursive: true });
  const definitions = [
    buildHeroRigPack(),
    buildPixelVfxGrimoire(),
    buildVerdantTerraceTiles(),
    buildHearthChiptuneOst(),
    buildVnDialogueFrames(),
    buildScriptModulePack('quest-journal'),
    buildScriptModulePack('turn-battle'),
    buildScriptModulePack('world-clock'),
    buildScriptModulePack('platformer-kit'),
    buildScriptModulePack('souls-combat-kit'),
    buildScriptModulePack('explore-kit'),
    buildScriptModulePack('tactics-kit'),
    buildScriptModulePack('detective-puzzle-kit'),
    buildScriptModulePack('cinema-director-kit'),
    buildScriptModulePack('arcade-shooter-kit'),
  ];

  const built = [];
  for (const def of definitions) {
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
