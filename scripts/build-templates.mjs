#!/usr/bin/env node
/**
 * Builds and validates `packages/editor/src/data/templates.json` (TM-01, TM-02).
 *
 * Ensures every template declares Spritz formatVersion 1.2.0, includes an
 * Action Platformer starter, and passes manifest/map/sprite validation.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateManifest, validateMap, validateSprite } from '../packages/specs/src/validator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const TEMPLATES_JSON = path.join(REPO_ROOT, 'packages/editor/src/data/templates.json');

const data = JSON.parse(fs.readFileSync(TEMPLATES_JSON, 'utf8'));
const templates = Array.isArray(data.templates) ? data.templates : [];

const TEMPLATE_METADATA = {
  'hello-world': {
    genre: 'Interactive Diorama',
    formatMode: 'game',
    difficulty: 'beginner',
    themePreset: 'classic-crystal',
    tags: ['beginner', 'tutorial', 'starter', '2.5hd'],
    teaches: ['Zones & Tilemaps', 'Sprites & Camera', 'First Trigger'],
  },
  blank: {
    genre: 'Top-Down Adventure',
    formatMode: 'game',
    difficulty: 'beginner',
    themePreset: 'storybook-walnut',
    tags: ['beginner', 'blank', 'starter'],
    teaches: ['Multi-Zone Portals', 'Flags & Quests', 'NPC Dialogue'],
  },
  'dialogue-sequence': {
    genre: 'Visual Novel / Narrative',
    formatMode: 'visual-novel',
    difficulty: 'beginner',
    themePreset: 'illuminated-parchment',
    tags: ['visual-novel', 'dialogue', 'cutscene', 'branching'],
    teaches: ['SpritzCut 2.0 (.pxc)', 'Branching Choices', 'Portraits & Camera Rails'],
  },
  'cinema-short': {
    genre: 'Animated Film / Machinima',
    formatMode: 'cinema',
    difficulty: 'beginner',
    themePreset: 'obsidian-forge',
    tags: ['cinema', 'movie', 'machinima', 'cutscene', 'camera-rails', '2.5hd'],
    teaches: ['Live Camera Rails', 'Atmospheric Fog & Bloom', '16:9 / 9:16 Video Export'],
  },
  'animated-podcast': {
    genre: 'Animated Podcast / Audio Drama',
    formatMode: 'podcast',
    difficulty: 'beginner',
    themePreset: 'storybook-walnut',
    tags: ['podcast', 'audio-drama', 'captions', 'subtitles', '9:16', '2.5hd'],
    teaches: ['Multi-Host Portrait Staging', '@subtitle Captions', 'Media Transport & Clips'],
  },
  'pixel-art-challenge': {
    genre: 'Arcade Puzzle',
    formatMode: 'game',
    difficulty: 'intermediate',
    themePreset: 'cobalt-filigree',
    tags: ['intermediate', 'pixel-art', 'sprites', 'vfx'],
    teaches: ['Custom Pixel VFX', 'Timer & Score HUD', 'Tile Interactions'],
  },
  'space-shooter': {
    genre: 'Sci-Fi Arcade',
    formatMode: 'game',
    difficulty: 'intermediate',
    themePreset: 'holo-terminal',
    tags: ['intermediate', 'arcade', 'action', 'sci-fi'],
    teaches: ['Custom Game Modes', 'Projectiles & Waves', 'Dynamic Particles'],
  },
  'action-platformer': {
    genre: '2.5HD Action-Platformer',
    formatMode: 'game',
    difficulty: 'intermediate',
    themePreset: 'cobalt-filigree',
    tags: ['intermediate', 'platformer', 'action', 'physics', '2.5hd'],
    teaches: ['Multi-Elevation Heights', 'Jump & Gravity Physics', 'Relic Pickups'],
  },
  'tactical-grid-rpg': {
    genre: 'Tactical Strategy RPG',
    formatMode: 'game',
    difficulty: 'advanced',
    themePreset: 'royal-velvet',
    tags: ['tactics', 'rpg', 'tile-effects', 'turn-based'],
    teaches: ['Turn Order & Grid Highlighting', 'Geo Panels', 'Battle & Explore Modes'],
  },
  'multiplayer-plaza': {
    genre: 'Multiplayer Social & Arena',
    formatMode: 'game',
    difficulty: 'advanced',
    themePreset: 'obsidian-forge',
    tags: ['multiplayer', 'byoc', 'trophies', 'social', 'network'],
    teaches: ['WebSocket Zone Sync', 'Shared Beacons & Emotes', 'Co-op & Duel Modes'],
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
      '-- Platformer mode setup (canonical contract)\nPlatformer = Platformer or { walkSpeed = 0.12, z = 0, vz = 0, gravity = 0.018, jumpForce = 0.26, groundZ = 0 }\npixos.register_mode("platformer", {\n  setup = function()\n    pixos.set_flag("crystals", 0)\n    pixos.play_cutscene("cutscenes/intro.pxc")\n    return {}\n  end,\n  cleanup = function() end,\n})\n',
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

fs.writeFileSync(TEMPLATES_JSON, `${JSON.stringify({ ...data, templates }, null, 2)}\n`, 'utf8');
console.log(`Built and validated ${templates.length} templates in ${TEMPLATES_JSON}`);
