import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import {
  generateGardenTilesetAtlas,
  generatePortrait,
  generatePropSheet,
} from '../verdant-sanctum/art-renderer.mjs';
import { generateCompositeCharacterSheet } from '../emberfall-haven/overlay-renderer.mjs';
import {
  buildBakedSpriteDefinition,
  buildSpritePixoscriptDeclaration,
} from '../../editor/src/model-preview/spriteBakerEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const PXZ_OUT = path.join(ROOT, 'lantern-plaza-mp.pxz');
const EMBERFALL_AUDIO = path.resolve(ROOT, '../emberfall-haven/audio');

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

// 1. Copy crisp OGG audio from emberfall-haven if present
const importedAudio = [];
for (const rel of [
  'audio/music/haven_base.ogg',
  'audio/sfx/chime.ogg',
  'audio/sfx/door.ogg',
  'audio/sfx/select.ogg',
  'audio/sfx/bell.ogg',
]) {
  const src = path.join(EMBERFALL_AUDIO, rel.replace(/^audio\//, ''));
  if (fs.existsSync(src)) {
    putFile(rel, fs.readFileSync(src));
    importedAudio.push(rel);
  }
}

// 2. Tileset (1024x512 2.5HD plaza atlas)
putFile('textures/plaza_tiles.png', generateGardenTilesetAtlas());
putJson('tilesets/plaza/geometry.json', {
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
});

putJson('tilesets/plaza/tileset.json', {
  name: 'plaza',
  src: 'plaza_tiles.png',
  sheetSize: [1024, 512],
  tileSize: 64,
  bgColor: [20, 24, 38],
  textures: {
    GRASS: [0, 0],
    COBBLESTONE: [2, 0],
    MARBLE_PLAZA: [3, 0],
    CASTLE_WALL: [6, 0],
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
    GRASS: 'CASTLE_WALL',
    COBBLESTONE: 'CASTLE_WALL',
    MARBLE_PLAZA: 'CASTLE_WALL',
    RUNE_PAD: 'CASTLE_WALL',
    SANCTUM_FLOOR: 'CASTLE_WALL',
  },
  animations: {
    WATER_1: { frames: ['WATER_1', 'WATER_2', 'WATER_3', 'WATER_4'], fps: 4 },
    LANTERN_1: { frames: ['LANTERN_1', 'LANTERN_2', 'LANTERN_3', 'LANTERN_4'], fps: 5 },
  },
  emissive: { LANTERN_1: 1.0, RUNE_PAD: 0.85 },
  tileLights: {
    LANTERN_1: { color: [1.0, 0.8, 0.38], radius: 5.0, intensity: 1.35 },
    RUNE_PAD: { color: [0.35, 0.9, 1.0], radius: 4.0, intensity: 1.0 },
  },
});

putJson('tilesets/plaza/tiles.json', {
  GRASS: ['FLAT', 'GRASS', 0],
  COBBLESTONE: ['FLAT', 'COBBLESTONE', 0],
  MARBLE_PLAZA: ['FLAT', 'MARBLE_PLAZA', 0],
  RUNE_PAD: ['FLAT', 'RUNE_PAD', 0],
  SANCTUM_FLOOR: ['FLAT', 'SANCTUM_FLOOR', 0],
  LANTERN_TILE: ['FLAT', 'LANTERN_1', 0],
  WATER: ['FLAT_BLOCKED', 'WATER_1', -0.25],
  CASTLE_WALL: ['FLAT_BLOCKED', 'CASTLE_WALL', 1],
});

// 3. Player & NPC Sprites (48x64 / 96x128 crisp modular rig)
const CHARS = {
  traveler: {
    role: 'avatar',
    archetype: 'knight',
    primary: [62, 142, 208],
    secondary: [240, 236, 224],
    cloak: [46, 98, 164],
    pauldron: [244, 198, 78],
    trim: [252, 220, 108],
    hair: [192, 88, 52],
    skin: [246, 212, 184],
    boot: [82, 56, 40],
    eye: [245, 192, 64],
    bg: [22, 34, 54],
    layers: [
      { slot: 'back', style: 'cloak', main: [46, 98, 164], accent: [248, 206, 92] },
      { slot: 'outfit', style: 'keeper', main: [62, 142, 208], accent: [248, 216, 112] },
      { slot: 'hair', style: 'crest', main: [192, 88, 52], accent: [248, 198, 92] },
      { slot: 'weapon', style: 'lantern', main: [204, 152, 58], accent: [255, 224, 118] },
    ],
  },
  guide_lyra: {
    role: 'npc',
    archetype: 'sage',
    primary: [164, 92, 184],
    secondary: [244, 236, 224],
    cloak: [112, 74, 148],
    pauldron: [244, 206, 118],
    trim: [242, 198, 72],
    hair: [226, 192, 128],
    skin: [248, 214, 188],
    boot: [86, 54, 62],
    eye: [72, 204, 168],
    bg: [36, 24, 52],
    layers: [
      { slot: 'outfit', style: 'scholar', main: [112, 74, 148], accent: [244, 206, 118] },
      { slot: 'hair', style: 'flowing', main: [226, 192, 128], accent: [255, 232, 178] },
      { slot: 'hat', style: 'circlet', main: [242, 198, 72], accent: [120, 232, 255] },
    ],
  },
};

for (const [id, spec] of Object.entries(CHARS)) {
  putFile(`textures/sprites/${id}.png`, generateCompositeCharacterSheet(spec, spec.layers));
  putFile(`textures/portraits/${id}.png`, generatePortrait(id, spec));
  const def = buildBakedSpriteDefinition({
    spriteId: id,
    cellWidth: 96,
    cellHeight: 128,
    dirCount: 4,
    clips: [{ name: 'idle', frameCount: 4, fps: 8, loop: true }],
    type: spec.role,
  });
  def.portraitSrc = `portraits/${id}.png`;
  def.animations = {
    idle: { frames: [0, 2], speed: 3, loop: true },
    walk: { frames: [0, 1, 2, 3], speed: 8, loop: true },
    interact: { frames: [2, 0], speed: 8, loop: false },
  };
  putJson(`sprites/${id}.json`, def);
  putFile(`scripts/sprites/${id}.pxs`, buildSpritePixoscriptDeclaration(id, def));
}

for (const prop of ['lantern_post', 'portal_arch']) {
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
      lit: { frames: [1], speed: 4, loop: true },
    },
  });
}

/**
 * 4. Two Linked Multiplayer Zones: plaza_hub & duel_courtyard.
 * @param {number} W - W.
 * @param {*} H - H.
 * @param {Function} builder - Builder.
 * @returns {{ cells: Array<any>, heights: Array<any>, attrs: Array<any> }}
 */
function buildZoneGrid(W, H, builder) {
  const cells = [];
  const heights = [];
  const attrs = [];
  for (let y = 0; y < H; y++) {
    const cr = [];
    const hr = [];
    const ar = [];
    for (let x = 0; x < W; x++) {
      const cell = builder(x, y, W, H);
      cr.push(cell.tile);
      hr.push(cell.z);
      ar.push({ walkable: cell.walkable });
    }
    cells.push(cr);
    heights.push(hr);
    attrs.push(ar);
  }
  return { cells, heights, attrs };
}

// Zone 1: Lantern Plaza Hub (16x14)
{
  const W = 16;
  const H = 14;
  const grid = buildZoneGrid(W, H, (x, y) => {
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
      return { tile: 'CASTLE_WALL', z: 1, walkable: false };
    }
    if ((x === 4 && y === 4) || (x === 11 && y === 4) || (x === 8 && y === 9)) {
      return { tile: 'LANTERN_TILE', z: 0, walkable: true };
    }
    if (x === 13 && y === 7) {
      return { tile: 'RUNE_PAD', z: 0, walkable: true };
    }
    if (x >= 3 && x <= 12 && y >= 3 && y <= 10) {
      return { tile: 'MARBLE_PLAZA', z: 0, walkable: true };
    }
    return { tile: 'COBBLESTONE', z: 0, walkable: true };
  });
  putJson('maps/plaza_hub/cells.json', grid.cells);
  putJson('maps/plaza_hub/heights.json', grid.heights);
  putJson('maps/plaza_hub/attributes.json', grid.attrs);
  putJson('maps/plaza_hub/map.json', {
    name: 'Lantern Plaza Online — Central Hub',
    mode: 'multiplayer',
    tileset: 'plaza',
    bounds: [0, 0, W, H],
    skyboxShader: 'sunset',
    audioSrc: importedAudio[0] || '',
    portals: [
      {
        id: 'to_courtyard',
        pos: [13, 7, 0],
        targetMap: 'duel_courtyard',
        targetPortal: 'from_plaza',
        transition: 'fade',
      },
    ],
    sprites: [
      { id: 'avatar', type: 'traveler', pos: [7, 7, 0], facing: 'S' },
      {
        id: 'guide_lyra',
        type: 'guide_lyra',
        pos: [8, 5, 0],
        facing: 'S',
        scripts: { onInteract: 'sprite/lyra_welcome' },
      },
      {
        id: 'beacon_west',
        type: 'lantern_post',
        pos: [4, 4, 0],
        facing: 'S',
        scripts: { onInteract: 'sprite/beacon_west' },
      },
      {
        id: 'beacon_east',
        type: 'lantern_post',
        pos: [11, 4, 0],
        facing: 'S',
        scripts: { onInteract: 'sprite/beacon_east' },
      },
      {
        id: 'beacon_south',
        type: 'lantern_post',
        pos: [8, 9, 0],
        facing: 'N',
        scripts: { onInteract: 'sprite/beacon_south' },
      },
      {
        id: 'courtyard_portal',
        type: 'portal_arch',
        pos: [13, 7, 0],
        facing: 'W',
        zones: ['duel_courtyard'],
        scripts: { onInteract: 'sprite/courtyard_portal' },
      },
    ],
    scripts: [{ id: 'plaza_init', trigger: 'zone/plaza_hub_load' }],
  });
}

// Zone 2: Duel Courtyard (14x12)
{
  const W = 14;
  const H = 12;
  const grid = buildZoneGrid(W, H, (x, y) => {
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
      return { tile: 'CASTLE_WALL', z: 1, walkable: false };
    }
    if (x === 2 && y === 6) {
      return { tile: 'RUNE_PAD', z: 0, walkable: true };
    }
    if (
      (x === 5 && y === 3) ||
      (x === 9 && y === 3) ||
      (x === 5 && y === 8) ||
      (x === 9 && y === 8)
    ) {
      return { tile: 'LANTERN_TILE', z: 0, walkable: true };
    }
    return { tile: 'SANCTUM_FLOOR', z: 0, walkable: true };
  });
  putJson('maps/duel_courtyard/cells.json', grid.cells);
  putJson('maps/duel_courtyard/heights.json', grid.heights);
  putJson('maps/duel_courtyard/attributes.json', grid.attrs);
  putJson('maps/duel_courtyard/map.json', {
    name: 'Lantern Plaza Online — Duel Courtyard',
    mode: 'multiplayer',
    tileset: 'plaza',
    bounds: [0, 0, W, H],
    skyboxShader: 'night',
    audioSrc: importedAudio[0] || '',
    portals: [
      {
        id: 'from_plaza',
        pos: [2, 6, 0],
        targetMap: 'plaza_hub',
        targetPortal: 'to_courtyard',
        transition: 'fade',
      },
    ],
    sprites: [
      { id: 'avatar', type: 'traveler', pos: [4, 6, 0], facing: 'E' },
      {
        id: 'plaza_return_portal',
        type: 'portal_arch',
        pos: [2, 6, 0],
        facing: 'E',
        zones: ['plaza_hub'],
        scripts: { onInteract: 'sprite/plaza_return' },
      },
    ],
    scripts: [{ id: 'courtyard_init', trigger: 'zone/duel_courtyard_load' }],
  });
}

// 5. Multiplayer Mode Scripts (Avatar Sync, Emotes, Co-op Beacons)
putJson('modes/multiplayer/mode.json', {
  name: 'multiplayer',
  setup: 'setup.pxs',
  update: 'update.pxs',
  mappings: {
    move_up: ['w', 'ArrowUp'],
    move_down: ['s', 'ArrowDown'],
    move_left: ['a', 'ArrowLeft'],
    move_right: ['d', 'ArrowRight'],
    interact: ['e', 'Enter'],
    emote_wave: ['1'],
    emote_cheer: ['2'],
    emote_lantern: ['3'],
  },
});

putFile(
  'modes/multiplayer/setup.pxs',
  `-- Lantern Plaza Online Multiplayer Mode Setup
PlazaMP = PlazaMP or {
  speed = 0.095,
  interactCool = 0,
  emoteCool = 0,
  beaconsLit = 0,
  anim = 'idle',
  lastPrompt = nil,
}

function plaza_set_anim(name)
  if PlazaMP.anim ~= name then
    PlazaMP.anim = name
    pixos.play_sprite_anim('avatar', name)
  end
end

function plaza_refresh_hud()
  pixos.ui.counter('beacons', { label = 'Co-op Beacons Lit', value = PlazaMP.beaconsLit, icon = '🔥' })
  pixos.ui.panel('mp_status', {
    title = 'Lantern Plaza Online',
    lines = {
      'WASD Move · E Interact · 1/2/3 Emotes',
      'Light all 3 plaza beacons together!'
    }
  })
end

pixos.register_mode('multiplayer', {
  picker = true,
  setup = function(params)
    PlazaMP.anim = 'idle'
    pixos.camera_hd2d_preset()
    pixos.bind_camera('avatar')
    plaza_refresh_hud()
    pixos.show_interaction_prompt('WASD Move | E Interact | 1 Wave | 2 Cheer | 3 Flare')
    return {}
  end,
  teardown = function(params)
    pixos.hide_interaction_prompt()
  end
})
`
);

putFile(
  'modes/multiplayer/update.pxs',
  `-- Lantern Plaza Online Multiplayer Update Loop
return function(time, params)
  local world = pixos.get_world()
  if world and pixos.from(world, 'isPaused') then return end
  if pixos.is_input_locked() or (world and (pixos.from(world, '_pendingMessage') or pixos.from(world, '_pendingChoice'))) then
    return
  end
  if PlazaMP.interactCool > 0 then PlazaMP.interactCool = math.max(0, PlazaMP.interactCool - 16.67) end
  if PlazaMP.emoteCool > 0 then PlazaMP.emoteCool = math.max(0, PlazaMP.emoteCool - 16.67) end

  local pos = pixos.get_sprite_pos('avatar')
  if not pos then return end
  local px, py = pos[1], pos[2]
  local zone = (world and pixos.from(world, 'currentZoneId')) or 'plaza_hub'

  -- Live Emotes (1 / 2 / 3)
  if PlazaMP.emoteCool <= 0 then
    if pixos.is_action_pressed('emote_wave') then
      PlazaMP.emoteCool = 800
      pixos.play_sfx('audio/sfx/chime.ogg')
      pixos.ui.toast('You waved to nearby players!', { kind = 'info', durationMs = 1500 })
    elseif pixos.is_action_pressed('emote_cheer') then
      PlazaMP.emoteCool = 800
      pixos.play_sfx('audio/sfx/bell.ogg')
      pixos.play_pixel_vfx('heal_aura', { targetId = 'avatar' })
      pixos.emit_particles({ px, py, 1.0 }, { count = 16, life = 420, speed = 0.08, size = 0.14, color = { 1.0, 0.85, 0.35 } })
    elseif pixos.is_action_pressed('emote_lantern') then
      PlazaMP.emoteCool = 800
      pixos.play_sfx('audio/sfx/select.ogg')
      pixos.play_pixel_vfx('lightning', { targetId = 'avatar' })
      pixos.emit_particles({ px, py, 1.0 }, { count = 20, life = 480, speed = 0.09, size = 0.15, color = { 0.38, 0.88, 1.0 } })
    end
  end

  -- Camera-relative Movement with axis sliding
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
      local sx = (rfx / mag) * PlazaMP.speed
      local sy = (rfy / mag) * PlazaMP.speed
      local moved = false
      if pixos.can_walk(px + sx, py + sy, 'avatar') then
        pixos.move_sprite('avatar', sx, sy)
        moved = true
      elseif pixos.can_walk(px + sx, py, 'avatar') then
        pixos.move_sprite('avatar', sx, 0)
        moved = true
      elseif pixos.can_walk(px, py + sy, 'avatar') then
        pixos.move_sprite('avatar', 0, sy)
        moved = true
      end
      plaza_set_anim(moved and 'walk' or 'idle')
    end
  else
    plaza_set_anim('idle')
  end

  -- Proximity Interactables
  local targets = {}
  if zone == 'plaza_hub' then
    targets = {
      { x = 8, y = 5, prompt = '[E] Speak with Guide Lyra', trigger = 'sprite/lyra_welcome' },
      { x = 4, y = 4, prompt = '[E] Light West Lantern Beacon', trigger = 'sprite/beacon_west' },
      { x = 11, y = 4, prompt = '[E] Light East Lantern Beacon', trigger = 'sprite/beacon_east' },
      { x = 8, y = 9, prompt = '[E] Light South Lantern Beacon', trigger = 'sprite/beacon_south' },
      { x = 13, y = 7, prompt = '[E] Enter Duel Courtyard', trigger = 'sprite/courtyard_portal' },
    }
  else
    targets = {
      { x = 2, y = 6, prompt = '[E] Return to Lantern Plaza', trigger = 'sprite/plaza_return' },
    }
  end

  local near = nil
  for _, t in ipairs(targets) do
    if math.sqrt((px - t.x) ^ 2 + (py - t.y) ^ 2) < 1.8 then
      near = t
      break
    end
  end

  if near then
    if PlazaMP.lastPrompt ~= near.prompt then
      pixos.show_interaction_prompt(near.prompt)
      PlazaMP.lastPrompt = near.prompt
    end
    if PlazaMP.interactCool <= 0 and pixos.is_action_pressed('interact') then
      PlazaMP.interactCool = 320
      pixos.run_trigger(near.trigger)
    end
  elseif PlazaMP.lastPrompt then
    pixos.show_interaction_prompt('WASD Move | E Interact | 1 Wave | 2 Cheer | 3 Flare')
    PlazaMP.lastPrompt = nil
  end
end
`
);

putFile('modes/multiplayer/teardown.pxs', `pixos.hide_interaction_prompt()\n`);

/**
 * 6. Triggers.
 * @param {string} rel - Rel.
 * @param {*} body - Body.
 */
function putTrigger(rel, body) {
  putFile(`triggers/${rel}.pxs`, body);
  putFile(`scripts/${rel}.pxs`, body);
}

putTrigger(
  'zone/plaza_hub_load',
  `pixos.ui.toast('Welcome to Lantern Plaza Online! Open a second tab to see live multiplayer sync.', { kind = 'info', durationMs = 2800 })\n`
);
putTrigger(
  'zone/duel_courtyard_load',
  `pixos.ui.toast('Entered Duel Courtyard — remote players in this zone appear automatically.', { kind = 'info', durationMs = 2400 })\n`
);
putTrigger(
  'sprite/lyra_welcome',
  `pixos.play_sfx('audio/sfx/chime.ogg')
pixos.show_dialogue(
  'Guide Lyra: Welcome to Lantern Plaza Online! Walk around with friends, press 1/2/3 to emote, and light all three lantern beacons together.',
  { speaker = 'Guide Lyra', portrait = 'textures/portraits/guide_lyra.png' }
)\n`
);

for (const [id, label] of [
  ['beacon_west', 'West Beacon'],
  ['beacon_east', 'East Beacon'],
  ['beacon_south', 'South Beacon'],
]) {
  putTrigger(
    `sprite/${id}`,
    `if pixos.get_flag('lit_${id}') then
  pixos.ui.toast('${label} is already blazing!', { kind = 'info', durationMs = 1600 })
  return
end
pixos.set_flag('lit_${id}', true)
pixos.play_sprite_anim('${id}', 'lit')
pixos.play_sfx('audio/sfx/bell.ogg')
PlazaMP.beaconsLit = (PlazaMP.beaconsLit or 0) + 1
plaza_refresh_hud()
pixos.ui.toast('${label} ignited! (' .. tostring(PlazaMP.beaconsLit) .. '/3)', { kind = 'success', durationMs = 2200 })
if PlazaMP.beaconsLit >= 3 then
  pixos.show_banner('ALL PLAZA BEACONS LIT!', '#fbbf24', 2600)
end\n`
  );
}

putTrigger(
  'sprite/courtyard_portal',
  `pixos.play_sfx('audio/sfx/door.ogg')
pixos.transition_zone('duel_courtyard', 'fade', 380)\n`
);
putTrigger(
  'sprite/plaza_return',
  `pixos.play_sfx('audio/sfx/door.ogg')
pixos.transition_zone('plaza_hub', 'fade', 380)\n`
);

// 7. Manifest with Formal Network Config
putJson('manifest.json', {
  title: 'Lantern Plaza Online',
  version: '1.0.0',
  format: 'spritz',
  kind: 'game',
  formatVersion: '1.1.0',
  description:
    'Real-time multiplayer PixoSpritz demo featuring live WebSocket avatar sync, cooperative lantern beacons, emotes, and cross-zone portals between Lantern Plaza Hub and Duel Courtyard.',
  author: 'PixoSpritz',
  initialZones: ['plaza_hub'],
  maps: ['plaza_hub', 'duel_courtyard'],
  modes: ['multiplayer'],
  tilesets: ['plaza'],
  sprites: ['traveler', 'guide_lyra', 'lantern_post', 'portal_arch'],
  textures: [
    'textures/plaza_tiles.png',
    'textures/sprites/traveler.png',
    'textures/sprites/guide_lyra.png',
    'textures/sprites/lantern_post.png',
    'textures/sprites/portal_arch.png',
    'textures/portraits/traveler.png',
    'textures/portraits/guide_lyra.png',
  ],
  audio: importedAudio,
  scripts: writtenFiles.filter(f => f.startsWith('scripts/')),
  triggers: writtenFiles.filter(f => f.startsWith('triggers/')),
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
  network: {
    enabled: true,
    url: 'ws://localhost:8080',
    authority: 'server',
    maxPlayers: 16,
    tickRate: 20,
  },
  theme: {
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
    panelBg: 'rgba(16, 20, 34, 0.92)',
    panelBorder: '#38bdf8',
    accentColor: '#fbbf24',
    textColor: '#f8fafc',
    mutedTextColor: '#94a3b8',
    borderRadius: 10,
  },
  settings: {
    resolution: [1280, 720],
    fullscreen: false,
    musicVolume: 0.7,
    sfxVolume: 0.85,
    language: 'en',
  },
});

const zip = new JSZip();
for (const rel of writtenFiles) {
  zip.file(rel, fs.readFileSync(path.join(ROOT, rel)));
}
const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
fs.writeFileSync(PXZ_OUT, bytes);
console.log(`Built ${PXZ_OUT} (${bytes.length} bytes, ${writtenFiles.length} entries)`);
