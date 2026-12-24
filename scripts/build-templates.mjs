#!/usr/bin/env node
/**
 * Builds and validates split editor starter templates (`templates-index.json` +
 * `packages/editor/src/data/templates/<id>.json`) (TM-01, TM-02).
 *
 * Ensures every template declares Spritz formatVersion 1.2.0, tags the curated
 * 6 starter templates vs. Remix Gallery (community-labs), and passes
 * manifest/map/sprite validation.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateManifest, validateMap, validateSprite } from '../packages/specs/src/validator.js';
import { MEDIA_NARRATIVE_DEMOS } from './lib/mediaNarrativeDemos.mjs';
import { ACTION_FRONTIER_DEMOS } from './lib/actionFrontierDemos.mjs';
import { optimizePngDataUri } from './lib/optimizePng.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const TEMPLATES_INDEX_JSON = path.join(REPO_ROOT, 'packages/editor/src/data/templates-index.json');
const TEMPLATES_DIR = path.join(REPO_ROOT, 'packages/editor/src/data/templates');

const data = JSON.parse(fs.readFileSync(TEMPLATES_INDEX_JSON, 'utf8'));
const templates = (Array.isArray(data.templates) ? data.templates : [])
  .map(meta => {
    const chunkPath = path.join(TEMPLATES_DIR, `${meta.id}.json`);
    if (fs.existsSync(chunkPath)) {
      return JSON.parse(fs.readFileSync(chunkPath, 'utf8'));
    }
    return null;
  })
  .filter(Boolean);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function pngCrc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Applies a color-grade multiplier to an indexed-color (colorType 3) PNG data URI
 * by adjusting its PLTE palette entries and updating the chunk CRC.
 */
function tintIndexedPngDataUri(dataUri, [rMul, gMul, bMul]) {
  if (typeof dataUri !== 'string' || !dataUri.startsWith('data:image/png;base64,')) {
    return dataUri;
  }
  const buf = Buffer.from(dataUri.slice('data:image/png;base64,'.length), 'base64');
  let offset = 8; // skip PNG signature
  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    if (type === 'PLTE') {
      const dataStart = offset + 8;
      for (let i = 0; i + 2 < length; i += 3) {
        buf[dataStart + i] = Math.min(255, Math.max(0, Math.round(buf[dataStart + i] * rMul)));
        buf[dataStart + i + 1] = Math.min(
          255,
          Math.max(0, Math.round(buf[dataStart + i + 1] * gMul))
        );
        buf[dataStart + i + 2] = Math.min(
          255,
          Math.max(0, Math.round(buf[dataStart + i + 2] * bMul))
        );
      }
      const crc = pngCrc32(buf.subarray(offset + 4, dataStart + length));
      buf.writeUInt32BE(crc, dataStart + length);
      break;
    }
    offset += 12 + length;
  }
  return `data:image/png;base64,${buf.toString('base64')}`;
}

const TEMPLATE_METADATA = {
  'hello-world': {
    icon: '👋',
    tierOrder: 1,
    genre: 'Interactive Diorama',
    formatMode: 'game',
    difficulty: 'beginner',
    themePreset: 'classic-crystal',
    tags: ['beginner', 'tutorial', 'starter', '2.5hd'],
    teaches: ['Zones & Tilemaps', 'Sprites & Camera', 'First Trigger'],
    learningGoals: [
      'Explore a 2.5HD zone in Studio Map Editor',
      'Inspect and customize an NPC PixoScript trigger',
      'Playtest live inside Studio with Ctrl+T',
    ],
  },
  blank: {
    icon: '📄',
    tierOrder: 2,
    genre: 'Top-Down Adventure',
    formatMode: 'game',
    difficulty: 'beginner',
    themePreset: 'storybook-walnut',
    tags: ['beginner', 'blank', 'starter'],
    teaches: ['Multi-Zone Portals', 'Flags & Quests', 'NPC Dialogue'],
    learningGoals: [
      'Connect two zones with spatial portals',
      'Track quest progress with StateRegistry flags',
      'Direct an opening SpritzCut (.pxc) cutscene',
    ],
  },
  'tileset-lab': {
    icon: '🧱',
    tierOrder: 3,
    genre: '2.5HD Diorama & Tileset Lab',
    formatMode: 'game',
    difficulty: 'beginner',
    themePreset: 'classic-crystal',
    tags: ['beginner', '2.5hd', 'tileset', 'diorama', 'stairs', 'lighting'],
    teaches: ['Unified Tileset Studio', 'Walkable 3D Stairs & Cliffs', 'Terraced Diorama Lighting'],
    learningGoals: [
      'Sculpt 3D geometry bricks and walkable ramp stairs in Tileset Studio',
      'Paint multi-elevation terraces with cliff faces and glowing lanterns',
      'Playtest live height transitions and camera angles with Ctrl+T',
    ],
  },
  'dialogue-sequence': {
    icon: '💬',
    tierOrder: 4,
    genre: 'Visual Novel / Narrative',
    formatMode: 'visual-novel',
    difficulty: 'beginner',
    themePreset: 'illuminated-parchment',
    tags: ['visual-novel', 'dialogue', 'cutscene', 'branching'],
    teaches: ['SpritzCut 2.0 (.pxc)', 'Branching Choices', 'Portraits & Camera Rails'],
    learningGoals: [
      'Direct branching @choice dialogue in SpritzCut',
      'Stage portraits, camera pans, and VFX cues',
      'Persist player choices in StateRegistry flags',
    ],
  },
  'cinema-short': {
    icon: '🎬',
    tierOrder: 5,
    genre: 'Animated Film / Machinima',
    formatMode: 'cinema',
    difficulty: 'beginner',
    themePreset: 'obsidian-forge',
    tags: ['cinema', 'movie', 'machinima', 'cutscene', 'camera-rails', '2.5hd'],
    teaches: ['Live Camera Rails', 'Atmospheric Fog & Bloom', '16:9 / 9:16 Video Export'],
    learningGoals: [
      'Stage key and rim lights on a 2.5HD diorama set',
      'Choreograph @camera pans, zooms, and @vfx beats',
      'Export 16:9 or 9:16 video clips directly from Studio',
    ],
  },
  'animated-podcast': {
    icon: '🎙️',
    tierOrder: 6,
    genre: 'Animated Podcast / Audio Drama',
    formatMode: 'podcast',
    difficulty: 'beginner',
    themePreset: 'storybook-walnut',
    tags: ['podcast', 'audio-drama', 'captions', 'subtitles', '9:16', '2.5hd'],
    teaches: ['Multi-Host Portrait Staging', '@subtitle Captions', 'Media Transport & Clips'],
    learningGoals: [
      'Cut between two speakers on a lit 2.5HD booth',
      'Author timed @subtitle captions and dialogue cues',
      'Render vertical 9:16 or widescreen 16:9 episodes',
    ],
  },
  'pixel-art-challenge': {
    icon: '🎨',
    tierOrder: 7,
    genre: 'Arcade Puzzle',
    formatMode: 'game',
    difficulty: 'intermediate',
    themePreset: 'cobalt-filigree',
    tags: ['intermediate', 'pixel-art', 'sprites', 'vfx'],
    teaches: ['Custom Pixel VFX', 'Sprite Animations', 'Tile Interactions'],
    learningGoals: [
      'Cycle 4-directional sprite animations in PixoScript',
      'Slice custom pixel tilesets and 3D block geometry',
      'Layer dynamic lighting and pixel-art VFX bursts',
    ],
  },
  'space-shooter': {
    icon: '🚀',
    tierOrder: 8,
    genre: 'Sci-Fi Arcade',
    formatMode: 'game',
    difficulty: 'intermediate',
    themePreset: 'holo-terminal',
    tags: ['intermediate', 'arcade', 'action', 'sci-fi'],
    teaches: ['Custom Game Modes', 'Projectiles & Waves', 'Dynamic Particles'],
    learningGoals: [
      'Build a custom Arcade game mode with cooldowns',
      'Manage projectiles, wave spawners, and hit VFX',
      'Track live arcade score via StateRegistry flags',
    ],
  },
  'action-platformer': {
    icon: '🏃',
    tierOrder: 9,
    genre: '2.5HD Action-Platformer',
    formatMode: 'game',
    difficulty: 'intermediate',
    themePreset: 'cobalt-filigree',
    tags: ['intermediate', 'platformer', 'action', 'physics', '2.5hd'],
    teaches: ['Multi-Elevation Heights', 'Jump & Gravity Physics', 'Relic Pickups'],
    learningGoals: [
      'Script 2.5HD jump and gravity physics in update.pxs',
      'Sculpt multi-elevation terrain ledges in Map Editor',
      'Wire idempotent collectible pickups with VFX & HUD',
    ],
  },
  'tactical-grid-rpg': {
    icon: '⚔️',
    tierOrder: 10,
    genre: 'Tactical Strategy RPG',
    formatMode: 'game',
    difficulty: 'advanced',
    themePreset: 'royal-velvet',
    tags: ['tactics', 'rpg', 'tile-effects', 'turn-based'],
    teaches: ['Turn Order & Grid Highlighting', 'Geo Panels', 'Battle & Explore Modes'],
    learningGoals: [
      'Orchestrate turn-based tactical movement and unit cycling',
      'Apply Geo Panel tile bonuses with modular helper scripts',
      'Combine RPG database stats with tactical battle modes',
    ],
  },
  'multiplayer-plaza': {
    icon: '🌐',
    tierOrder: 11,
    genre: 'Multiplayer Social & Arena',
    formatMode: 'game',
    difficulty: 'advanced',
    themePreset: 'obsidian-forge',
    tags: ['multiplayer', 'byoc', 'trophies', 'social', 'network'],
    teaches: ['WebSocket Zone Sync', 'BYOC .pxa Avatars', 'Shared Trophies & Emotes'],
    learningGoals: [
      'Configure cloud multiplayer rooms in manifest.json',
      'Support Bring-Your-Own-Character (.pxa) travelers',
      'Award persistent player trophies and social emotes',
    ],
  },
};

// Ensure all existing templates use canonical v1.2.0 format metadata, genres, menus & normalized tiers
for (const tmpl of templates) {
  const meta = TEMPLATE_METADATA[tmpl.id];
  if (meta) {
    tmpl.genre = meta.genre;
    tmpl.formatMode = meta.formatMode;
    tmpl.difficulty = meta.difficulty;
    tmpl.category = meta.difficulty;
    tmpl.teaches = meta.teaches;
    if (!Array.isArray(tmpl.tags) || tmpl.tags.length === 0) {
      tmpl.tags = meta.tags;
    }
  } else if (typeof tmpl.difficulty === 'string') {
    tmpl.difficulty = tmpl.difficulty.toLowerCase();
    tmpl.category = tmpl.difficulty;
  }
  const manifest = tmpl.files?.['manifest.json'];
  if (manifest && typeof manifest === 'object') {
    manifest.format = 'spritz';
    manifest.formatVersion = '1.2.0';
    if (meta && !manifest.genre) manifest.genre = meta.genre;
    if (!manifest.theme) {
      manifest.theme = { preset: meta?.themePreset || 'cobalt-filigree' };
    }
    if (!manifest.saveConfig) {
      manifest.saveConfig = { enabled: true, slots: 3, autosave: true };
    }
    if (!manifest.controls) {
      manifest.controls = {
        move: 'WASD / Arrow Keys',
        interact: 'Space / E',
        menu: 'Esc / M',
      };
    }
    if (!manifest.menus) {
      manifest.menus = {
        start: {
          title: String(manifest.title || tmpl.name || 'PixoSpritz Starter').toUpperCase(),
          items: [
            { label: 'Start New Game', action: 'new_game' },
            { label: 'Continue / Load Save', action: 'open_saves' },
            { label: 'World Briefing', action: 'briefing' },
            { label: 'Controls', action: 'open_controls' },
          ],
        },
        pause: {
          title: 'PAUSE MENU',
          items: [
            { label: 'Resume', action: 'resume' },
            { label: 'Save / Load', action: 'open_saves' },
            { label: 'Controls', action: 'open_controls' },
          ],
        },
      };
    }
  }
}

// Add 7th starter template: Action Platformer (TM-02) if not already present
if (!templates.some(t => t.id === 'action-platformer')) {
  const starter = templates.find(t => t.id === 'blank') || templates[0];
  const basePng = Object.entries(starter.files || {}).find(([p]) => p.endsWith('.png'));
  const tilesetPng = basePng ? basePng[1] : '';
  const avatarPng =
    Object.entries(starter.files || {}).find(
      ([p]) => p.includes('avatar') && p.endsWith('.png')
    )?.[1] || tilesetPng;

  const platformerFiles = {
    'manifest.json': {
      title: 'Skyward Platformer Starter',
      version: '1.0.0',
      description:
        'A 2.5D action-platformer starter with multi-elevation terrain, jump physics, and collectible crystals.',
      author: 'PixoSpritz Templates',
      format: 'spritz',
      formatVersion: '1.2.0',
      initialZones: ['sky-course'],
      maps: ['sky-course'],
      modes: ['platformer'],
      tilesets: ['sky'],
      sprites: ['avatar', 'crystal'],
      cutscenes: ['cutscenes/intro.pxc'],
      controls: {
        move: 'WASD / Arrow Keys',
        jump: 'Space',
        dash: 'Shift',
        menu: 'Esc',
      },
    },
    'tilesets/sky/tileset.json': starter.files['tilesets/starter/tileset.json']
      ? { ...starter.files['tilesets/starter/tileset.json'], name: 'sky' }
      : {
          name: 'sky',
          src: 'textures/tileset.png',
          tileSize: 16,
          sheetSize: [64, 64],
          textures: { FLOOR: [0, 0], STONE: [1, 0] },
        },
    'tilesets/sky/geometry.json': starter.files['tilesets/starter/geometry.json'] || {},
    'tilesets/sky/tiles.json': starter.files['tilesets/starter/tiles.json'] || {},
    'textures/tileset.png': tilesetPng,
    'textures/sprites/avatar.png': avatarPng,
    'sprites/avatar.json': {
      type: 'sprite',
      src: 'textures/sprites/avatar.png',
      sheetSize: [128, 128],
      tileSize: [32, 32],
      hotspotOffset: [0, 0, 0],
      defaultAnimation: 'idle',
      frames: { S: [[0, 0]], N: [[0, 32]], E: [[0, 64]], W: [[0, 96]] },
      animations: {
        idle: {
          frameTime: 220,
          loop: true,
          frames: { S: [[0, 0]], N: [[0, 32]], E: [[0, 64]], W: [[0, 96]] },
        },
      },
    },
    'sprites/crystal.json': {
      type: 'sprite',
      src: 'textures/sprites/avatar.png',
      sheetSize: [128, 128],
      tileSize: [32, 32],
      hotspotOffset: [0, 0, 0],
      defaultAnimation: 'idle',
      frames: { S: [[32, 0]], N: [[32, 0]], E: [[32, 0]], W: [[32, 0]] },
      animations: {
        idle: { frames: [0], frameTime: 180, loop: true },
      },
    },
    'maps/sky-course/map.json': {
      id: 'sky-course',
      name: 'Sky Course',
      bounds: [0, 0, 12, 8],
      mode: 'platformer',
      tileset: 'sky',
      sprites: [
        { id: 'avatar', type: 'avatar', pos: [1, 4, 0], bindCamera: true, facing: 'E' },
        {
          id: 'crystal_1',
          type: 'crystal',
          pos: [6, 4, 1],
          trigger: 'triggers/collect_crystal.pxs',
        },
        {
          id: 'crystal_2',
          type: 'crystal',
          pos: [10, 4, 2],
          trigger: 'triggers/collect_crystal.pxs',
        },
      ],
      portals: [],
      lights: [{ id: 'sun', pos: [6, 4, 8], color: [1.0, 0.96, 0.86], range: 18, intensity: 1.0 }],
      objects: [],
    },
    'maps/sky-course/cells.json': Array.from({ length: 8 }, () => Array(12).fill('GRASS')),
    'maps/sky-course/heights.json': Array.from({ length: 8 }, () =>
      Array.from({ length: 12 }, (_v, x) => (x >= 9 ? 2 : x >= 5 ? 1 : 0))
    ),
    'modes/platformer/mode.json': {
      name: 'platformer',
      setup: 'setup.pxs',
      update: 'update.pxs',
    },
    'modes/platformer/setup.pxs':
      '-- Platformer mode setup (canonical contract)\nPlatformer = Platformer or { walkSpeed = 0.12, z = 0, vz = 0, gravity = 0.018, jumpForce = 0.26, groundZ = 0 }\npixos.register_mode("platformer", {\n  setup = function()\n    pixos.set_flag("crystals", 0)\n    pixos.play_cutscene("cutscenes/intro.pxc")\n    return {}\n  end,\n  teardown = function() end,\n})\n',
    'modes/platformer/update.pxs':
      '-- Platformer mode per-frame movement, jump & gravity physics\nreturn function(time, params)\n  local pos = pixos.get_sprite_pos("avatar")\n  if not pos then return end\n  local dx, dy = 0, 0\n  if pixos.input_down("right") or pixos.input_down("d") then dx = Platformer.walkSpeed end\n  if pixos.input_down("left") or pixos.input_down("a") then dx = -Platformer.walkSpeed end\n  if pixos.input_down("down") or pixos.input_down("s") then dy = Platformer.walkSpeed end\n  if pixos.input_down("up") or pixos.input_down("w") then dy = -Platformer.walkSpeed end\n  if pixos.input_pressed("space") and Platformer.z <= Platformer.groundZ then\n    Platformer.vz = Platformer.jumpForce\n  end\n  Platformer.z = math.max(Platformer.groundZ, Platformer.z + Platformer.vz)\n  if Platformer.z > Platformer.groundZ then Platformer.vz = Platformer.vz - Platformer.gravity else Platformer.vz = 0 end\n  if dx ~= 0 or dy ~= 0 or Platformer.z > Platformer.groundZ then pixos.move_sprite("avatar", dx, dy) end\nend\n',
    'triggers/collect_crystal.pxs':
      '-- Collectible sky crystal\nlocal count = (pixos.get_flag("crystals") or 0) + 1\npixos.set_flag("crystals", count)\npixos.play_pixel_vfx("sparkle", { count = 24 })\npixos.show_dialogue("Collected Sky Crystal (" .. tostring(count) .. "/2)!")\n',
    'cutscenes/intro.pxc':
      '# Sky Course Intro\n@transition iris_in [duration=500]\n@camera zoom 12 [duration=600]\nNARRATOR: Leap across the rising ledges and gather both Sky Crystals!\n@end\n',
  };

  templates.push({
    id: 'action-platformer',
    name: 'Action Platformer',
    icon: '🏃',
    difficulty: 'intermediate',
    description:
      '2.5D multi-elevation platformer with rising terrain ledges, jump/move controls, VFX pickups, and an intro cutscene.',
    files: platformerFiles,
  });
}

// Add 9th starter template: 2.5HD Cinema Short (Animated Film / Machinima)
if (!templates.some(t => t.id === 'cinema-short')) {
  const starter = templates.find(t => t.id === 'blank') || templates[0];
  const basePng = Object.entries(starter.files || {}).find(([p]) => p.endsWith('.png'));
  const tilesetPng = basePng ? basePng[1] : '';
  const avatarPng =
    Object.entries(starter.files || {}).find(
      ([p]) => p.includes('avatar') && p.endsWith('.png')
    )?.[1] || tilesetPng;

  const cinemaFiles = {
    'manifest.json': {
      title: 'Lantern Reel — 2.5HD Cinema Short',
      version: '1.0.0',
      description:
        'A lantern-lit 2.5HD diorama film starter with SpritzCut 2.0 live camera rails, atmospheric lighting, pixel VFX cues, and 16:9 / 9:16 capture framing.',
      author: 'PixoSpritz Templates',
      format: 'spritz',
      formatVersion: '1.2.0',
      genre: 'Animated Film / Machinima',
      initialZones: ['lantern-stage'],
      maps: ['lantern-stage'],
      modes: ['cinema'],
      tilesets: ['stage'],
      sprites: ['lead_actor', 'lantern_guide'],
      cutscenes: ['cutscenes/opening_reel.pxc'],
      theme: { preset: 'obsidian-forge' },
      controls: {
        play: 'Space',
        scrub: 'Left / Right',
        menu: 'Esc',
      },
    },
    'tilesets/stage/tileset.json': starter.files['tilesets/starter/tileset.json']
      ? { ...starter.files['tilesets/starter/tileset.json'], name: 'stage' }
      : {
          name: 'stage',
          src: 'textures/tileset.png',
          tileSize: 16,
          sheetSize: [64, 64],
          textures: { FLOOR: [0, 0], STONE: [1, 0] },
        },
    'tilesets/stage/geometry.json': starter.files['tilesets/starter/geometry.json'] || {},
    'tilesets/stage/tiles.json': starter.files['tilesets/starter/tiles.json'] || {},
    'textures/tileset.png': tilesetPng,
    'textures/sprites/avatar.png': avatarPng,
    'sprites/lead_actor.json': {
      type: 'sprite',
      src: 'textures/sprites/avatar.png',
      sheetSize: [128, 128],
      tileSize: [32, 32],
      hotspotOffset: [0, 0, 0],
      defaultAnimation: 'idle',
      frames: { S: [[0, 0]], N: [[0, 32]], E: [[0, 64]], W: [[0, 96]] },
      animations: {
        idle: {
          frameTime: 260,
          loop: true,
          frames: { S: [[0, 0]], N: [[0, 32]], E: [[0, 64]], W: [[0, 96]] },
        },
      },
    },
    'sprites/lantern_guide.json': {
      type: 'sprite',
      src: 'textures/sprites/avatar.png',
      sheetSize: [128, 128],
      tileSize: [32, 32],
      hotspotOffset: [0, 0, 0],
      defaultAnimation: 'idle',
      frames: { S: [[32, 0]], N: [[32, 32]], E: [[32, 64]], W: [[32, 96]] },
      animations: {
        idle: {
          frameTime: 300,
          loop: true,
          frames: { S: [[32, 0]], N: [[32, 32]], E: [[32, 64]], W: [[32, 96]] },
        },
      },
    },
    'maps/lantern-stage/map.json': {
      id: 'lantern-stage',
      name: 'Lantern Overlook Stage',
      bounds: [0, 0, 12, 8],
      mode: 'cinema',
      tileset: 'stage',
      sprites: [
        { id: 'lead_actor', type: 'lead_actor', pos: [4, 4, 0], bindCamera: true, facing: 'E' },
        { id: 'lantern_guide', type: 'lantern_guide', pos: [8, 4, 1], facing: 'W' },
      ],
      portals: [],
      lights: [
        { id: 'lantern_key', pos: [6, 4, 3], color: [1.0, 0.72, 0.36], range: 12, intensity: 1.35 },
        { id: 'moon_rim', pos: [10, 1, 7], color: [0.55, 0.72, 1.0], range: 18, intensity: 0.75 },
      ],
      objects: [],
    },
    'maps/lantern-stage/cells.json': Array.from({ length: 8 }, () => Array(12).fill('GRASS')),
    'maps/lantern-stage/heights.json': Array.from({ length: 8 }, (_r, y) =>
      Array.from({ length: 12 }, (_v, x) => (x >= 7 ? 1 : y === 0 ? 1 : 0))
    ),
    'modes/cinema/mode.json': {
      name: 'cinema',
      setup: 'setup.pxs',
      update: 'update.pxs',
    },
    'modes/cinema/setup.pxs':
      '-- Cinema mode setup: auto-roll the opening SpritzCut 2.0 reel\npixos.register_mode("cinema", {\n  setup = function()\n    pixos.play_cutscene("cutscenes/opening_reel.pxc")\n    return {}\n  end,\n  teardown = function() end,\n})\n',
    'modes/cinema/update.pxs':
      '-- Cinema mode per-frame tick (camera rails driven by SpritzCut 2.0)\nreturn function(time, params)\n  if pixos.input_pressed("space") then\n    pixos.play_cutscene("cutscenes/opening_reel.pxc")\n  end\nend\n',
    'cutscenes/opening_reel.pxc':
      '# Lantern Reel — 2.5HD Cinema Short\n@mode live\n@transition fade_in [duration=700]\n@camera pan [x=4,y=4,duration=1200]\n@subtitle "Scene 01 · Lantern Overlook, Dusk"\n@wait 900\n@camera zoom 14 [duration=900]\n@vfx sparkle 6 4\nLYRA: "Every lantern on this ridge remembers a world that came before."\n@camera pan [x=8,y=4,duration=1400]\nKEEPER: "Then frame the shot tightly—tonight we record the next chapter."\n@wait 800\n@transition fade_out [duration=800]\n@end\n',
  };

  templates.push({
    id: 'cinema-short',
    name: '2.5HD Cinema Short',
    icon: '🎬',
    difficulty: 'beginner',
    description:
      'Lantern-lit 2.5HD film stage with SpritzCut 2.0 live camera rails, dual key/rim lights, pixel VFX cues, and 16:9 / 9:16 capture framing.',
    files: cinemaFiles,
  });
}

// Add 10th starter template: 2.5HD Animated Podcast (Audio Drama / Show)
if (!templates.some(t => t.id === 'animated-podcast')) {
  const starter = templates.find(t => t.id === 'blank') || templates[0];
  const basePng = Object.entries(starter.files || {}).find(([p]) => p.endsWith('.png'));
  const tilesetPng = basePng ? basePng[1] : '';
  const avatarPng =
    Object.entries(starter.files || {}).find(
      ([p]) => p.includes('avatar') && p.endsWith('.png')
    )?.[1] || tilesetPng;

  const podcastFiles = {
    'manifest.json': {
      title: 'Fireside Dispatch — 2.5HD Podcast',
      version: '1.0.0',
      description:
        'A warm two-host 2.5HD diorama podcast set with speaker turns, @subtitle captions, reactive camera focus cuts, and 9:16 / 16:9 clip framing.',
      author: 'PixoSpritz Templates',
      format: 'spritz',
      formatVersion: '1.2.0',
      genre: 'Animated Podcast / Audio Drama',
      initialZones: ['studio-booth'],
      maps: ['studio-booth'],
      modes: ['podcast'],
      tilesets: ['booth'],
      sprites: ['host_a', 'host_b'],
      cutscenes: ['cutscenes/episode_01.pxc'],
      theme: { preset: 'storybook-walnut' },
      controls: {
        play: 'Space',
        next: 'Enter',
        menu: 'Esc',
      },
    },
    'tilesets/booth/tileset.json': starter.files['tilesets/starter/tileset.json']
      ? { ...starter.files['tilesets/starter/tileset.json'], name: 'booth' }
      : {
          name: 'booth',
          src: 'textures/tileset.png',
          tileSize: 16,
          sheetSize: [64, 64],
          textures: { FLOOR: [0, 0], STONE: [1, 0] },
        },
    'tilesets/booth/geometry.json': starter.files['tilesets/starter/geometry.json'] || {},
    'tilesets/booth/tiles.json': starter.files['tilesets/starter/tiles.json'] || {},
    'textures/tileset.png': tilesetPng,
    'textures/sprites/avatar.png': avatarPng,
    'sprites/host_a.json': {
      type: 'sprite',
      src: 'textures/sprites/avatar.png',
      sheetSize: [128, 128],
      tileSize: [32, 32],
      hotspotOffset: [0, 0, 0],
      defaultAnimation: 'idle',
      frames: { S: [[0, 0]], N: [[0, 32]], E: [[0, 64]], W: [[0, 96]] },
      animations: {
        idle: {
          frameTime: 240,
          loop: true,
          frames: { S: [[0, 0]], N: [[0, 32]], E: [[0, 64]], W: [[0, 96]] },
        },
      },
    },
    'sprites/host_b.json': {
      type: 'sprite',
      src: 'textures/sprites/avatar.png',
      sheetSize: [128, 128],
      tileSize: [32, 32],
      hotspotOffset: [0, 0, 0],
      defaultAnimation: 'idle',
      frames: { S: [[32, 0]], N: [[32, 32]], E: [[32, 64]], W: [[32, 96]] },
      animations: {
        idle: {
          frameTime: 240,
          loop: true,
          frames: { S: [[32, 0]], N: [[32, 32]], E: [[32, 64]], W: [[32, 96]] },
        },
      },
    },
    'maps/studio-booth/map.json': {
      id: 'studio-booth',
      name: 'Fireside Studio Booth',
      bounds: [0, 0, 10, 8],
      mode: 'podcast',
      tileset: 'booth',
      sprites: [
        { id: 'host_a', type: 'host_a', pos: [3, 4, 0], bindCamera: true, facing: 'E' },
        { id: 'host_b', type: 'host_b', pos: [6, 4, 0], facing: 'W' },
      ],
      portals: [],
      lights: [
        { id: 'hearth_warm', pos: [5, 3, 3], color: [1.0, 0.78, 0.45], range: 11, intensity: 1.3 },
        { id: 'booth_fill', pos: [2, 6, 5], color: [0.48, 0.82, 0.92], range: 12, intensity: 0.6 },
      ],
      objects: [],
    },
    'maps/studio-booth/cells.json': Array.from({ length: 8 }, () => Array(10).fill('GRASS')),
    'maps/studio-booth/heights.json': Array.from({ length: 8 }, (_r, y) =>
      Array.from({ length: 10 }, () => (y <= 1 ? 1 : 0))
    ),
    'modes/podcast/mode.json': {
      name: 'podcast',
      setup: 'setup.pxs',
      update: 'update.pxs',
    },
    'modes/podcast/setup.pxs':
      '-- Podcast mode setup: launch Episode 01 on the live 2.5HD stage\npixos.register_mode("podcast", {\n  setup = function()\n    pixos.play_cutscene("cutscenes/episode_01.pxc")\n    return {}\n  end,\n  teardown = function() end,\n})\n',
    'modes/podcast/update.pxs':
      '-- Podcast mode tick: press Space to replay the episode segment\nreturn function(time, params)\n  if pixos.input_pressed("space") then\n    pixos.play_cutscene("cutscenes/episode_01.pxc")\n  end\nend\n',
    'cutscenes/episode_01.pxc':
      '# Fireside Dispatch — Episode 01\n@mode live\n@transition fade_in [duration=500]\n@camera pan [x=5,y=4,duration=800]\n@subtitle "EPISODE 01 · Why Lit 2.5HD Dioramas Beat Static Podcast Waveforms"\n@camera pan [x=3,y=4,duration=600]\nHOST A: "Welcome back to Fireside Dispatch! Tonight we are recording live inside a lit 2.5HD booth."\n@camera pan [x=6,y=4,duration=600]\nHOST B: "Drop in your voice track, wire @subtitle captions, and export 16:9 YouTube or 9:16 vertical clips straight from Studio."\n@camera pan [x=5,y=4,duration=700]\nHOST A: "Hit Export Video in SpritzCut to render your first animated episode."\n@end\n',
  };

  templates.push({
    id: 'animated-podcast',
    name: '2.5HD Animated Podcast',
    icon: '🎙️',
    difficulty: 'beginner',
    description:
      'Warm two-host 2.5HD diorama booth with speaker camera cuts, @subtitle captions, and ready-to-export 9:16 / 16:9 podcast episode framing.',
    files: podcastFiles,
  });
}

// Add 11th starter template: 2.5HD Tileset & Diorama Lab
if (!templates.some(t => t.id === 'tileset-lab')) {
  const starter = templates.find(t => t.id === 'blank') || templates[0];
  const basePng = Object.entries(starter.files || {}).find(([p]) => p.endsWith('.png'));
  const tilesetPng = basePng ? basePng[1] : '';
  const avatarPng =
    Object.entries(starter.files || {}).find(
      ([p]) => p.includes('avatar') && p.endsWith('.png')
    )?.[1] || tilesetPng;

  const baseTileset = starter.files['tilesets/starter/tileset.json'] || {
    name: 'diorama',
    src: 'textures/tileset.png',
    tileSize: 16,
    sheetSize: [64, 64],
    textures: { FLOOR: [0, 0], STONE: [1, 0], CLIFF: [0, 1], LANTERN: [1, 1] },
  };

  const baseGeom = starter.files['tilesets/starter/geometry.json'] || {};
  const dioramaGeometry = {
    ...baseGeom,
    FLOOR: baseGeom.FLOOR || {
      type: 1,
      vertices: [
        [
          [0, 0, 0],
          [1, 0, 0],
          [1, 1, 0],
        ],
        [
          [0, 0, 0],
          [1, 1, 0],
          [0, 1, 0],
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
    STAIR_N: {
      type: 2,
      heightProfile: { mode: 'ramp', minZ: 0, maxZ: 1, dir: 'N' },
      vertices: [
        [
          [0, 1, 0],
          [1, 1, 0],
          [1, 0, 1],
        ],
        [
          [0, 1, 0],
          [1, 0, 1],
          [0, 0, 1],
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
    STAIR_E: {
      type: 2,
      heightProfile: { mode: 'ramp', minZ: 0, maxZ: 1, dir: 'E' },
      vertices: [
        [
          [0, 0, 0],
          [1, 0, 1],
          [1, 1, 1],
        ],
        [
          [0, 0, 0],
          [1, 1, 1],
          [0, 1, 0],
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
  };

  const baseTiles = starter.files['tilesets/starter/tiles.json'] || {};
  const firstTexKey = Object.keys(baseTileset.textures || { FLOOR: [0, 0] })[0] || 'FLOOR';
  const secondTexKey = Object.keys(baseTileset.textures || {})[1] || firstTexKey;
  const dioramaTiles = {
    ...baseTiles,
    FLOOR: baseTiles.FLOOR || { geometry: 'FLOOR', texture: firstTexKey },
    TERRACE: { geometry: 'FLOOR', texture: secondTexKey },
    STAIR_N: { geometry: 'STAIR_N', texture: secondTexKey },
    STAIR_E: { geometry: 'STAIR_E', texture: secondTexKey },
  };

  const labCells = Array.from({ length: 10 }, (_r, y) =>
    Array.from({ length: 12 }, (_c, x) => {
      if (y === 4 && (x === 5 || x === 6)) return 'STAIR_N';
      if (x === 8 && (y === 6 || y === 7)) return 'STAIR_E';
      if (y <= 3 || x >= 9) return 'TERRACE';
      return 'FLOOR';
    })
  );
  const labHeights = Array.from({ length: 10 }, (_r, y) =>
    Array.from({ length: 12 }, (_c, x) => {
      if (y <= 3 && x >= 9) return 2;
      if (y <= 3 || x >= 9) return 1;
      return 0;
    })
  );

  const tilesetLabFiles = {
    'manifest.json': {
      title: '2.5HD Tileset & Diorama Lab',
      version: '1.0.0',
      description:
        'A terraced 2.5HD diorama playground showcasing walkable ramp stairs, multi-elevation cliffs, lantern lighting, and the unified Tileset Studio.',
      author: 'PixoSpritz Templates',
      format: 'spritz',
      formatVersion: '1.2.0',
      genre: '2.5HD Diorama & Tileset Lab',
      initialZones: ['terrace-lab'],
      maps: ['terrace-lab'],
      modes: ['explore'],
      tilesets: ['diorama'],
      sprites: ['avatar', 'architect'],
      cutscenes: ['cutscenes/welcome.pxc'],
      theme: { preset: 'classic-crystal' },
      controls: {
        move: 'WASD / Arrow Keys',
        interact: 'Space / E',
        menu: 'Esc / M',
      },
    },
    'tilesets/diorama/tileset.json': {
      ...baseTileset,
      name: 'diorama',
      sideTextures: { TERRACE: secondTexKey },
    },
    'tilesets/diorama/geometry.json': dioramaGeometry,
    'tilesets/diorama/tiles.json': dioramaTiles,
    'textures/tileset.png': tilesetPng,
    'textures/sprites/avatar.png': avatarPng,
    'sprites/avatar.json': {
      type: 'sprite',
      src: 'textures/sprites/avatar.png',
      sheetSize: [128, 128],
      tileSize: [32, 32],
      hotspotOffset: [0, 0, 0],
      defaultAnimation: 'idle',
      frames: { S: [[0, 0]], N: [[0, 32]], E: [[0, 64]], W: [[0, 96]] },
      animations: {
        idle: {
          frameTime: 220,
          loop: true,
          frames: { S: [[0, 0]], N: [[0, 32]], E: [[0, 64]], W: [[0, 96]] },
        },
      },
    },
    'sprites/architect.json': {
      type: 'sprite',
      src: 'textures/sprites/avatar.png',
      sheetSize: [128, 128],
      tileSize: [32, 32],
      hotspotOffset: [0, 0, 0],
      defaultAnimation: 'idle',
      frames: { S: [[32, 0]], N: [[32, 32]], E: [[32, 64]], W: [[32, 96]] },
      animations: {
        idle: {
          frameTime: 260,
          loop: true,
          frames: { S: [[32, 0]], N: [[32, 32]], E: [[32, 64]], W: [[32, 96]] },
        },
      },
    },
    'maps/terrace-lab/map.json': {
      id: 'terrace-lab',
      name: 'Terraced Diorama Lab',
      bounds: [0, 0, 12, 10],
      mode: 'explore',
      tileset: 'diorama',
      sprites: [
        { id: 'avatar', type: 'avatar', pos: [5, 7, 0], bindCamera: true, facing: 'N' },
        {
          id: 'architect',
          type: 'architect',
          pos: [6, 2, 1],
          facing: 'S',
          trigger: 'scripts/architect.pxs',
        },
      ],
      portals: [],
      lights: [
        {
          id: 'warm_lantern',
          pos: [5.5, 4, 2.5],
          color: [1.0, 0.78, 0.42],
          range: 11,
          intensity: 1.35,
        },
        { id: 'sky_fill', pos: [9, 2, 7], color: [0.62, 0.84, 1.0], range: 18, intensity: 0.85 },
      ],
      objects: [],
    },
    'maps/terrace-lab/cells.json': labCells,
    'maps/terrace-lab/heights.json': labHeights,
    'modes/explore/mode.json': {
      name: 'explore',
      setup: 'setup.pxs',
      update: 'update.pxs',
    },
    'modes/explore/setup.pxs':
      "pixos.register_mode('explore', { picker = false, setup = function() pixos.camera_hd2d_preset(); pixos.bind_camera('avatar'); pixos.show_banner('2.5HD TILESET LAB', '#36cef0', 1500); return {} end, teardown = function() end })\n",
    'modes/explore/update.pxs':
      'return function(time, params) local p = pixos.get_sprite_pos("avatar"); if not p then return end; local dx, dy = 0, 0; if pixos.input_down("right") or pixos.input_down("d") then dx = 0.08 end; if pixos.input_down("left") or pixos.input_down("a") then dx = -0.08 end; if pixos.input_down("down") or pixos.input_down("s") then dy = 0.08 end; if pixos.input_down("up") or pixos.input_down("w") then dy = -0.08 end; if dx ~= 0 or dy ~= 0 then pixos.move_sprite("avatar", dx, dy) end end\n',
    'scripts/architect.pxs':
      '-- Diorama Architect guide\npixos.play_pixel_vfx("sparkle", { count = 20 })\npixos.show_dialogue("Diorama Architect", "Climb the north or east stairs, then open tilesets/diorama/tileset.json in Tileset Studio to sculpt bricks, paint atlas cells, and preview live lighting!")\n',
    'cutscenes/welcome.pxc':
      '# 2.5HD Tileset Lab Intro\n@mode live\n@transition fade_in [duration=450]\n@camera pan [x=6,y=4,duration=900]\nARCHITECT: "Welcome to the 2.5HD Tileset Lab! Open Tileset Studio to customize every brick, ramp, and cliff texture."\n@end\n',
  };

  templates.push({
    id: 'tileset-lab',
    name: '2.5HD Tileset & Diorama Lab',
    icon: '🧱',
    difficulty: 'beginner',
    description:
      'Multi-elevation 2.5HD diorama playground with walkable ramp stairs, cliff textures, lantern lighting, and the unified Tileset Studio workflow.',
    files: tilesetLabFiles,
  });
}

// Re-run metadata normalization so newly added templates carry canonical genre, formatMode, tags & teaches
const blankStarter = templates.find(t => t.id === 'blank');
const blankTilesetPng =
  blankStarter?.files?.['textures/starter_tiles.png'] ||
  Object.entries(blankStarter?.files || {}).find(([p]) => p.endsWith('.png'))?.[1];
const blankAvatarPng = Object.entries(blankStarter?.files || {}).find(
  ([p]) => p.includes('avatar') && p.endsWith('.png')
)?.[1];

const TEMPLATE_PALETTE_GRADES = {
  'cinema-short': {
    tileset: [1.06, 0.96, 1.12],
    avatar: [1.08, 0.94, 1.14],
  },
  'animated-podcast': {
    tileset: [1.1, 1.02, 0.88],
    avatar: [1.12, 1.0, 0.86],
  },
  'tileset-lab': {
    tileset: [0.92, 1.06, 1.12],
    avatar: [0.94, 1.08, 1.1],
  },
};

for (const tmpl of templates) {
  const meta = TEMPLATE_METADATA[tmpl.id];
  if (meta) {
    tmpl.genre = meta.genre;
    tmpl.formatMode = meta.formatMode;
    tmpl.difficulty = meta.difficulty;
    tmpl.category = meta.difficulty;
    tmpl.teaches = meta.teaches;
    if (!Array.isArray(tmpl.tags) || tmpl.tags.length === 0) {
      tmpl.tags = meta.tags;
    }
  }

  const files = tmpl.files || {};
  for (const [p, doc] of Object.entries(files)) {
    if (
      p.startsWith('tilesets/') &&
      p.endsWith('/tileset.json') &&
      doc &&
      typeof doc === 'object'
    ) {
      const src = doc.src;
      const texPath = src && !src.startsWith('textures/') ? `textures/${src}` : src;
      if (src && !files[src] && !files[texPath] && files['textures/tileset.png']) {
        doc.src = 'textures/tileset.png';
      }
    }
    if (p.startsWith('maps/') && p.endsWith('/cells.json') && Array.isArray(doc)) {
      const mapId = p.split('/')[1];
      const mapDoc = files[`maps/${mapId}/map.json`];
      const tilesDoc = mapDoc?.tileset ? files[`tilesets/${mapDoc.tileset}/tiles.json`] : null;
      if (tilesDoc && typeof tilesDoc === 'object') {
        const fallbackTile = tilesDoc.FLOOR
          ? 'FLOOR'
          : tilesDoc.COBBLE
            ? 'COBBLE'
            : Object.keys(tilesDoc)[0];
        if (fallbackTile) {
          for (const row of doc) {
            if (!Array.isArray(row)) continue;
            for (let i = 0; i < row.length; i++) {
              if (row[i] && !tilesDoc[row[i]]) {
                row[i] = fallbackTile;
              }
            }
          }
        }
      }
    }
  }

  const grade = TEMPLATE_PALETTE_GRADES[tmpl.id];
  if (grade) {
    if (files['textures/tileset.png'] && files['textures/tileset.png'] === blankTilesetPng) {
      files['textures/tileset.png'] = tintIndexedPngDataUri(
        files['textures/tileset.png'],
        grade.tileset
      );
    }
    if (
      files['textures/sprites/avatar.png'] &&
      files['textures/sprites/avatar.png'] === blankAvatarPng
    ) {
      files['textures/sprites/avatar.png'] = tintIndexedPngDataUri(
        files['textures/sprites/avatar.png'],
        grade.avatar
      );
    }
  }
}

// Golden-example script polish pass: ensure every template has idiomatic,
// well-commented, consistently named PixoScript & SpritzCut reference scripts.
function buildGoldenExploreSetup(heroId, bannerTitle, bannerColor) {
  return [
    '-- ============================================================================',
    `-- Mode: Explore — Setup (${bannerTitle})`,
    '-- Registers the explore mode, configures the 2.5HD diorama camera, binds the',
    '-- player sprite, and shows a brief welcoming banner.',
    '-- ============================================================================',
    "pixos.register_mode('explore', {",
    '  picker = false,',
    '  setup = function()',
    '    pixos.camera_hd2d_preset()',
    `    pixos.bind_camera("${heroId}")`,
    `    pixos.show_banner("${bannerTitle}", "${bannerColor}", 1400)`,
    '    return {}',
    '  end,',
    '  teardown = function() end,',
    '})',
    '',
  ].join('\n');
}

function buildGoldenExploreUpdate(heroId, moveSpeed = 0.08) {
  return [
    '-- ============================================================================',
    '-- Mode: Explore — Per-Frame Movement Loop',
    '-- Reads WASD / Arrow Keys, normalizes diagonal speed, and updates sprite',
    '-- position while preserving its current tile elevation (Z).',
    '-- ============================================================================',
    `local HERO_SPRITE_ID = "${heroId}"`,
    `local MOVE_SPEED = ${moveSpeed}`,
    'local DIAGONAL_NORM = 0.7071',
    '',
    'return function(time, params)',
    '  local heroPos = pixos.get_sprite_pos(HERO_SPRITE_ID)',
    '  if not heroPos then return end',
    '',
    '  local moveX, moveY = 0, 0',
    '  if pixos.input_down("right") or pixos.input_down("d") then moveX = moveX + 1 end',
    '  if pixos.input_down("left") or pixos.input_down("a") then moveX = moveX - 1 end',
    '  if pixos.input_down("down") or pixos.input_down("s") then moveY = moveY + 1 end',
    '  if pixos.input_down("up") or pixos.input_down("w") then moveY = moveY - 1 end',
    '',
    '  if moveX ~= 0 or moveY ~= 0 then',
    '    local step = (moveX ~= 0 and moveY ~= 0) and (MOVE_SPEED * DIAGONAL_NORM) or MOVE_SPEED',
    '    pixos.set_sprite_pos(',
    '      HERO_SPRITE_ID,',
    '      heroPos[1] + moveX * step,',
    '      heroPos[2] + moveY * step,',
    '      heroPos[3] or 0',
    '    )',
    '  end',
    'end',
    '',
  ].join('\n');
}

const GOLDEN_TEMPLATE_SCRIPTS = {
  'hello-world': {
    'modes/explore/setup.pxs': buildGoldenExploreSetup('player', 'HELLO, WORLD!', '#22c55e'),
    'modes/explore/update.pxs': buildGoldenExploreUpdate('player', 0.08),
    'scripts/player.pxs': [
      '-- ============================================================================',
      '-- Player Spawn Greeting',
      '-- Demonstrates triggering a timed HUD banner from a sprite script.',
      '-- ============================================================================',
      'pixos.show_banner("HELLO, WORLD!", "#22c55e", 1400)',
      '',
    ].join('\n'),
    'scripts/guide.pxs': [
      '-- ============================================================================',
      '-- Village Guide NPC Trigger',
      '-- Tracks whether you have spoken to the guide using StateRegistry flags.',
      '-- ============================================================================',
      'local greeted = pixos.get_flag("greeted_guide")',
      'if not greeted then',
      '  pixos.set_flag("greeted_guide", true)',
      '  pixos.play_pixel_vfx("sparkle", { count = 18 })',
      '  pixos.show_dialogue("Village Guide", "Hello, World! Welcome to PixoSpritz — try editing this trigger in Studio!")',
      'else',
      '  pixos.show_dialogue("Village Guide", "Press Ctrl+T anytime in Studio to playtest your edits live.")',
      'end',
      '',
    ].join('\n'),
  },
  blank: {
    'modes/explore/setup.pxs': buildGoldenExploreSetup('avatar', 'SUNLIT COURTYARD', '#36cef0'),
    'modes/explore/update.pxs': buildGoldenExploreUpdate('avatar', 0.08),
    'scripts/main.pxs': [
      '-- ============================================================================',
      '-- Starter Courtyard — Main Entry Script',
      '-- Sets the initial world flag when the cartridge boots.',
      '-- ============================================================================',
      'pixos.set_flag("started", true)',
      '',
    ].join('\n'),
    'scripts/zone/main_load.pxs': [
      '-- ============================================================================',
      '-- Zone Load Trigger: Sunlit Courtyard',
      '-- Fires automatically whenever the player enters the courtyard zone.',
      '-- ============================================================================',
      'pixos.show_banner("SUNLIT COURTYARD", "#36cef0", 1200)',
      '',
    ].join('\n'),
    'cutscenes/intro.pxc': [
      '# Starter Courtyard — Opening Scene',
      '@transition fade_in [duration=450]',
      '@char Elder sprite=sprites/npc/elder.json',
      'Elder: "Welcome to your new PixoSpritz world! Explore the courtyard or step through the portal to the crypt."',
      '@end',
      '',
    ].join('\n'),
  },
  'dialogue-sequence': {
    'modes/explore/setup.pxs': buildGoldenExploreSetup('player', 'TWILIGHT PLAZA', '#c084fc'),
    'modes/explore/update.pxs': buildGoldenExploreUpdate('player', 0.08),
    'scripts/npc-talk.pxs': [
      '-- ============================================================================',
      '-- Twilight Plaza NPC Trigger',
      '-- Launches the branching SpritzCut 2.0 cutscene (`cutscenes/intro.pxc`).',
      '-- ============================================================================',
      'pixos.play_cutscene("cutscenes/intro.pxc")',
      '',
    ].join('\n'),
  },
  'pixel-art-challenge': {
    'modes/explore/setup.pxs': buildGoldenExploreSetup('hero', 'PIXEL ART GALLERY', '#38bdf8'),
    'modes/explore/update.pxs': buildGoldenExploreUpdate('hero', 0.08),
    'scripts/animation-demo.pxs': [
      '-- ============================================================================',
      '-- Sprite Animation Showcase Trigger',
      '-- Cycles the hero sprite between idle and walk animations with a sparkle burst.',
      '-- ============================================================================',
      'local isWalking = pixos.get_flag("demo_walk_active")',
      'if isWalking then',
      '  pixos.set_flag("demo_walk_active", false)',
      '  pixos.play_sprite_anim("hero", "idle")',
      '  pixos.show_banner("ANIMATION: IDLE", "#38bdf8", 1100)',
      'else',
      '  pixos.set_flag("demo_walk_active", true)',
      '  pixos.play_sprite_anim("hero", "walk")',
      '  pixos.play_pixel_vfx("sparkle", { count = 16 })',
      '  pixos.show_banner("ANIMATION: WALK", "#52d68d", 1100)',
      'end',
      '',
    ].join('\n'),
  },
  'multiplayer-plaza': {
    'modes/explore/setup.pxs': buildGoldenExploreSetup(
      'player',
      'MULTIPLAYER SOCIAL PLAZA',
      '#ffb82e'
    ),
    'modes/explore/update.pxs': buildGoldenExploreUpdate('player', 0.085),
    'scripts/player.pxs': [
      '-- ============================================================================',
      '-- Multiplayer Traveler Greeting',
      '-- Welcomes players joining with either the default hero or a BYOC .pxa avatar.',
      '-- ============================================================================',
      'pixos.show_banner("WELCOME TO THE PLAZA!", "#ffb82e", 1400)',
      '',
    ].join('\n'),
    'scripts/guide.pxs': [
      '-- ============================================================================',
      '-- Multiplayer Plaza Guide Trigger',
      '-- Awards the starter social trophy and explains BYOC portable avatars.',
      '-- ============================================================================',
      'pixos.unlock_trophy("plaza_greeter")',
      'pixos.play_pixel_vfx("sparkle", { count = 20 })',
      'pixos.show_dialogue("Plaza Guide", "Welcome to the Multiplayer Plaza! Bring any portable .pxa avatar and explore with friends.")',
      '',
    ].join('\n'),
  },
};

for (const tmpl of templates) {
  const overrides = GOLDEN_TEMPLATE_SCRIPTS[tmpl.id];
  if (overrides && tmpl.files) {
    for (const [filePath, scriptText] of Object.entries(overrides)) {
      tmpl.files[filePath] = scriptText;
    }
  }
  // Ensure every template metadata entry in templates-index.json carries canonical tierOrder & learningGoals
  const meta = TEMPLATE_METADATA[tmpl.id];
  if (meta) {
    tmpl.icon = meta.icon;
    tmpl.tierOrder = meta.tierOrder;
    tmpl.learningGoals = meta.learningGoals;
  }
}

// Refresh 10 flagship genre starter templates directly from the A-grade demos on disk
const GENRE_STARTER_SPECS = [
  {
    tmplId: 'point-and-click',
    demoId: 'clockwork-manor-pnc',
    icon: '🔍',
    tierOrder: 12,
    difficulty: 'intermediate',
    teaches: ['Tile Picker & A* Pathing', 'Hotspot Inspection', 'Inventory Puzzles'],
  },
  {
    tmplId: 'spatial-puzzle',
    demoId: 'prism-sanctuary-puzzle',
    icon: '🧩',
    tierOrder: 13,
    difficulty: 'intermediate',
    teaches: ['Grid Block Pushing', 'Undo/Reset Stack', 'Prismatic VFX Feedback'],
  },
  {
    tmplId: 'life-sim',
    demoId: 'maple-hearth-life',
    icon: '🏡',
    tierOrder: 14,
    difficulty: 'intermediate',
    teaches: ['Needs Meters HUD', 'Dynamic Day/Night Lighting', 'Furniture Routines'],
  },
  {
    tmplId: 'city-builder',
    demoId: 'harborcrest-builder',
    icon: '🏙️',
    tierOrder: 15,
    difficulty: 'advanced',
    teaches: ['Tile Cursor Construction', 'Economy & Population Ticks', 'Diorama Orbit Camera'],
  },
  {
    tmplId: 'souls-lite',
    demoId: 'ashen-cathedral-souls',
    icon: '🔥',
    tierOrder: 16,
    difficulty: 'advanced',
    teaches: ['Stamina & Dodge i-Frames', 'Telegraphed Boss Patterns', 'Bonfire Checkpoints'],
  },
  {
    tmplId: 'survival-horror',
    demoId: 'blackwood-asylum-horror',
    icon: '🔦',
    tierOrder: 17,
    difficulty: 'intermediate',
    teaches: ['Dynamic Flashlight Cone', 'Heavy Darkness Fog', 'Stalker AI & Sanity'],
  },
  {
    tmplId: 'tactical-stealth',
    demoId: 'velvet-heist-stealth',
    icon: '🕶️',
    tierOrder: 18,
    difficulty: 'advanced',
    teaches: ['Guard Vision Cones', 'Shadow Cover & Alert Meter', 'Distraction Lures'],
  },
  {
    tmplId: 'infinite-world',
    demoId: 'horizon-drift-infinite',
    icon: '🧭',
    tierOrder: 19,
    difficulty: 'advanced',
    teaches: ['Infinite Border Streaming', 'Seeded Biome Shifts', 'Dynamic Atmosphere'],
  },
  {
    tmplId: 'rail-shooter',
    demoId: 'starwing-corridor-rail',
    icon: '✈️',
    tierOrder: 20,
    difficulty: 'intermediate',
    teaches: ['Chase-Cam Trench Framing', 'Wave Interception & Combos', 'Barrel Roll Shield'],
  },
  {
    tmplId: 'first-person-shooter',
    demoId: 'neon-breach-fps',
    icon: '🎯',
    tierOrder: 21,
    difficulty: 'advanced',
    teaches: ['Eye-Level FPS Camera', 'Yaw Look & Strafing', 'Hitscan Cone & Muzzle VFX'],
  },
];
const ALL_GENRE_DEMOS = [...MEDIA_NARRATIVE_DEMOS, ...ACTION_FRONTIER_DEMOS];
for (const gs of GENRE_STARTER_SPECS) {
  const existingIdx = templates.findIndex(t => t.id === gs.tmplId);
  const demo = ALL_GENRE_DEMOS.find(d => d.id === gs.demoId);
  const demoDir = path.join(REPO_ROOT, 'demos', gs.demoId);
  if (!demo || !fs.existsSync(path.join(demoDir, 'manifest.json'))) continue;
  const demoManifest = JSON.parse(fs.readFileSync(path.join(demoDir, 'manifest.json'), 'utf8'));
  const tsName = demoManifest.tilesets[0];
  const tsJson = JSON.parse(
    fs.readFileSync(path.join(demoDir, 'tilesets', tsName, 'tileset.json'), 'utf8')
  );
  const geomJson = JSON.parse(
    fs.readFileSync(path.join(demoDir, 'tilesets', tsName, 'geometry.json'), 'utf8')
  );
  const tilesJson = JSON.parse(
    fs.readFileSync(path.join(demoDir, 'tilesets', tsName, 'tiles.json'), 'utf8')
  );
  const texFile = `textures/${path.basename(tsJson.src)}`;
  const modeUpdatePath = path.join(demoDir, 'modes', demo.modeName, 'update.pxs');
  const modeUpdateText = fs.existsSync(modeUpdatePath)
    ? fs.readFileSync(modeUpdatePath, 'utf8')
    : demo.modeUpdate;
  const files = {
    [`tilesets/${tsName}/tileset.json`]: tsJson,
    [`tilesets/${tsName}/geometry.json`]: geomJson,
    [`tilesets/${tsName}/tiles.json`]: tilesJson,
    [texFile]: `data:image/png;base64,${fs.readFileSync(path.join(demoDir, texFile)).toString('base64')}`,
    [`modes/${demo.modeName}/mode.json`]: {
      name: demo.modeName,
      setup: 'setup.pxs',
      update: 'update.pxs',
    },
    [`modes/${demo.modeName}/setup.pxs`]: `-- Lean Starter Kit: ${demo.title}\n-- Full 3D showcase with models & audio lives in demos/${gs.demoId}/\n${demo.modeSetup}`,
    [`modes/${demo.modeName}/update.pxs`]: modeUpdateText,
  };
  for (const sp of demo.sprites || []) {
    const spJson = JSON.parse(
      fs.readFileSync(path.join(demoDir, 'sprites', `${sp.id}.json`), 'utf8')
    );
    const spTexRel = spJson.src.startsWith('textures/') ? spJson.src : `textures/${spJson.src}`;
    files[spTexRel] =
      `data:image/png;base64,${fs.readFileSync(path.join(demoDir, spTexRel)).toString('base64')}`;
    files[`sprites/${sp.id}.json`] = spJson;
  }
  // Keep starter templates lean (<400 KB): full 3D .obj/.mtl dioramas and
  // megabyte texture packs stay in demos/ and the Pixoverse Remix Gallery.
  const embeddedModels = [];
  const demoZoneIds = new Set(demo.zones.map(z => z.id));
  const demoSpriteIds = new Set((demo.sprites || []).map(s => s.id));
  for (const z of demo.zones || []) {
    const zMap = JSON.parse(fs.readFileSync(path.join(demoDir, 'maps', z.id, 'map.json'), 'utf8'));
    delete zMap.audioSrc;
    delete zMap.skyboxTexture;
    zMap.objects = [];
    if (Array.isArray(zMap.portals)) {
      zMap.portals = zMap.portals.filter(p => {
        const dest = p?.targetMap || p?.targetZone || p?.target;
        return !dest || demoZoneIds.has(dest);
      });
    }
    if (Array.isArray(zMap.sprites)) {
      zMap.sprites = zMap.sprites.filter(s => !s?.type || demoSpriteIds.has(s.type));
    }
    files[`maps/${z.id}/map.json`] = zMap;
    files[`maps/${z.id}/cells.json`] = z.cells;
    files[`maps/${z.id}/heights.json`] = z.heights;
  }
  for (const [rp, content] of Object.entries(demo.extraFiles || {})) {
    files[rp] = content;
  }
  for (const trigRel of demoManifest.triggers || []) {
    const absTrig = path.join(demoDir, trigRel);
    if (!files[trigRel] && fs.existsSync(absTrig)) {
      files[trigRel] = fs.readFileSync(absTrig, 'utf8');
    }
  }
  files['manifest.json'] = {
    id: gs.tmplId,
    title: `${demo.title} Starter`,
    version: '1.0.0',
    format: 'spritz',
    kind: demo.kind || 'game',
    formatVersion: '1.2.0',
    genre: demo.genre,
    description: demo.description,
    author: 'PixoSpritz Templates',
    initialZones: [demo.zones[0].id],
    maps: demo.zones.map(z => z.id),
    modes: [demo.modeName],
    tilesets: [tsName],
    sprites: (demo.sprites || []).map(s => s.id),
    ...(embeddedModels.length > 0 ? { models: embeddedModels } : {}),
    theme: { preset: demo.themePreset || 'classic-crystal' },
    saveConfig: { enabled: true, slots: 3, autosave: true },
    controls: demo.controls,
  };
  const entry = {
    id: gs.tmplId,
    name: demo.genre,
    icon: gs.icon,
    genre: demo.genre,
    formatMode: 'game',
    difficulty: gs.difficulty,
    category: gs.difficulty,
    tierOrder: gs.tierOrder,
    tags: demo.tags,
    teaches: gs.teaches,
    learningGoals: gs.teaches,
    description: demo.description,
    files,
  };
  if (existingIdx >= 0) templates[existingIdx] = entry;
  else templates.push(entry);
}

// Sort templates by progressive tierOrder
templates.sort((a, b) => (a.tierOrder ?? 99) - (b.tierOrder ?? 99));

// Validate every template before writing
for (const tmpl of templates) {
  const files = tmpl.files || {};
  const mRes = validateManifest(files['manifest.json']);
  if (!mRes.valid) {
    throw new Error(`Template ${tmpl.id} manifest invalid: ${JSON.stringify(mRes.issues)}`);
  }
  for (const [p, content] of Object.entries(files)) {
    if (p.endsWith('/map.json')) {
      const r = validateMap(content);
      if (!r.valid)
        throw new Error(`Template ${tmpl.id} ${p} invalid: ${JSON.stringify(r.issues)}`);
    } else if (p.startsWith('sprites/') && p.endsWith('.json')) {
      const r = validateSprite(content);
      if (!r.valid)
        throw new Error(`Template ${tmpl.id} ${p} invalid: ${JSON.stringify(r.issues)}`);
    }
  }
}

// Slim the `blank` starter template AFTER all derived templates have cloned the richer base,
// removing crypt/elder/tuxedo-cat/quest-journal boilerplate so `blank.json` is a clean 1-zone canvas.
const blankTmpl = templates.find(t => t.id === 'blank');
if (blankTmpl?.files) {
  const DROP_KEYS = [
    'maps/crypt/map.json',
    'maps/crypt/cells.json',
    'sprites/npc/elder.json',
    'textures/elder.png',
    'sprites/tuxedo_cat.json',
    'textures/sprites/tuxedo_cat.png',
    'scripts/quest_journal.pxs',
    'scripts/sprite/elder_talk.pxs',
    'triggers/sprite/tuxedo_cat_interact.pxs',
    'cutscenes/intro.pxc',
    'vfx/lantern_glow.vfx.json',
  ];
  for (const k of DROP_KEYS) delete blankTmpl.files[k];
  const m = blankTmpl.files['manifest.json'];
  if (m && typeof m === 'object') {
    m.maps = ['main'];
    m.initialZones = ['main'];
    m.sprites = ['characters/avatar'];
    m.textures = ['textures/starter_tiles.png', 'textures/avatar.png'];
    m.scripts = ['scripts/main.pxs', 'scripts/zone/main_load.pxs'];
    m.triggers = [];
    m.cutscenes = [];
    m.vfx = [];
  }
  const mainMap = blankTmpl.files['maps/main/map.json'];
  if (mainMap && typeof mainMap === 'object') {
    if (Array.isArray(mainMap.sprites)) {
      mainMap.sprites = mainMap.sprites.filter(
        s => s?.id === 'avatar' || s?.type === 'characters/avatar'
      );
    }
    if (Array.isArray(mainMap.portals)) mainMap.portals = [];
  }
}

// 4 + 6 Curation Rule: mark the 6 clean starter templates for Studio's primary picker
// and group the remaining genre experiments under the optional Remix Gallery (`community-labs`).
const CORE_STARTER_IDS = new Set([
  'hello-world',
  'tileset-lab',
  'tactical-grid-rpg',
  'point-and-click',
  'dialogue-sequence',
  'cinema-short',
]);
for (const tmpl of templates) {
  tmpl.tier = CORE_STARTER_IDS.has(tmpl.id) ? 'starter' : 'community-labs';
}

// Optimize embedded PNG data URIs (lossless indexing for <=256 colors, adaptive
// quantization so every starter template stays strictly under 400 KB).
let optimizedPngCount = 0;
let savedPngBase64Bytes = 0;
const applyPngPass = (tmpl, opts) => {
  const files = tmpl.files || {};
  for (const [filePath, val] of Object.entries(files)) {
    if (
      filePath.endsWith('.png') &&
      typeof val === 'string' &&
      val.startsWith('data:image/png;base64,') &&
      (!opts.minUriBytes || val.length >= opts.minUriBytes)
    ) {
      const opt = optimizePngDataUri(val, {
        quantizeThresholdBytes: opts.quantizeThresholdBytes,
        maxColors: opts.maxColors,
      });
      if (opt.length < val.length) {
        savedPngBase64Bytes += val.length - opt.length;
        optimizedPngCount++;
        files[filePath] = opt;
      }
    }
  }
};
for (const tmpl of templates) {
  applyPngPass(tmpl, { quantizeThresholdBytes: 16 * 1024, maxColors: 256 });
  if (Buffer.byteLength(`${JSON.stringify(tmpl)}\n`, 'utf8') > 380 * 1024) {
    applyPngPass(tmpl, {
      quantizeThresholdBytes: 16 * 1024,
      maxColors: 64,
      minUriBytes: 40 * 1024,
    });
  }
  if (Buffer.byteLength(`${JSON.stringify(tmpl)}\n`, 'utf8') > 390 * 1024) {
    applyPngPass(tmpl, {
      quantizeThresholdBytes: 16 * 1024,
      maxColors: 32,
      minUriBytes: 40 * 1024,
    });
  }
  if (Buffer.byteLength(`${JSON.stringify(tmpl)}\n`, 'utf8') > 395 * 1024) {
    applyPngPass(tmpl, {
      quantizeThresholdBytes: 16 * 1024,
      maxColors: 20,
      minUriBytes: 40 * 1024,
    });
  }
}

// Emit lightweight metadata-only index (~17 KB) + compact per-template lazy JSON chunks
fs.mkdirSync(TEMPLATES_DIR, { recursive: true });
const indexEntries = templates.map(tmpl => {
  const meta = { ...tmpl };
  delete meta.files;
  return meta;
});
fs.writeFileSync(
  TEMPLATES_INDEX_JSON,
  `${JSON.stringify({ categories: data.categories || [], templates: indexEntries }, null, 2)}\n`,
  'utf8'
);
let totalChunkBytes = 0;
for (const tmpl of templates) {
  const target = path.join(TEMPLATES_DIR, `${tmpl.id}.json`);
  const payload = `${JSON.stringify(tmpl)}\n`;
  totalChunkBytes += Buffer.byteLength(payload, 'utf8');
  fs.writeFileSync(target, payload, 'utf8');
}
console.log(
  `Built and validated ${templates.length} templates (${(totalChunkBytes / 1024 / 1024).toFixed(2)} MB across ${templates.length} chunks; optimized ${optimizedPngCount} PNGs, saved ${(savedPngBase64Bytes / 1024 / 1024).toFixed(2)} MB)`
);
