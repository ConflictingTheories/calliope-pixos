/*
 * Flagship Action, Atmosphere, Procedural & Perspective Demos (6):
 * Souls-Lite, Survival Horror, Tactical Stealth, Infinite World, Rail Shooter, FPS.
 * Built exclusively with real 1024x512 / 512x512 HD-2D tilesets, 384x1024 8-dir (96x128)
 * painterly sprites, 160x160 portraits, Kenney 2D Space Shooter Redux ships, painted skyboxes,
 * and sculpted 10-16 model 2.5HD 3D sets.
 */

function grid(w, h, fn) {
  return Array.from({ length: h }, (_r, y) => Array.from({ length: w }, (_c, x) => fn(x, y)));
}

export const ACTION_FRONTIER_DEMOS = [
  // =========================================================================
  // 8. SOULS-LITE ACTION RPG — Ashen Cathedral
  // =========================================================================
  {
    id: 'ashen-cathedral-souls',
    title: 'Ashen Cathedral',
    kind: 'game',
    genre: 'Souls-Lite Action RPG',
    themePreset: 'obsidian-forge',
    startLabel: 'Kindle Bonfire',
    tags: ['Souls-Lite', 'Action RPG', 'Boss Fight', 'Dodge Roll', 'Stamina'],
    description:
      'Flagship gothic 2.5HD souls-lite boss duel inside a ruined cathedral nave. Features painterly 8-dir Ashen Knight & Hollow Prelate boss, stamina-managed light/heavy swings, i-frame dodge rolls, Ember Flask healing at a glowing Brazier Bonfire, and telegraphed boss strikes.',
    controls: {
      move: 'WASD / Arrows',
      attack: 'Space / J (Light) · K (Heavy)',
      dodge: 'Shift (Dodge Roll i-frames)',
      heal: 'H (Ember Flask · Refills at Bonfire)',
    },
    tilesetSource: {
      demo: 'emberfall-haven',
      name: 'emberfall',
      grade: { hue: -18, sat: 0.62, val: 0.72, tint: [34, 18, 22], tintStrength: 0.25 },
    },
    skyboxSource: {
      demo: 'astral-sanctum',
      file: 'astral_eclipse_backdrop.png',
      grade: { hue: 145, sat: 0.85, val: 0.68 },
    },
    models: [
      { kit: 'Graveyard Kit', file: 'altar-stone.obj' },
      { kit: 'Graveyard Kit', file: 'column-large.obj' },
      { kit: 'Graveyard Kit', file: 'crypt-a.obj' },
      { kit: 'Graveyard Kit', file: 'coffin-old.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-stone-arch.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-lantern-tower.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-rock-crag.obj' },
    ],
    audio: [
      { src: 'Audio/Music Loops/Loops/German Virtue.ogg', dst: 'audio/music/cathedral_boss.ogg' },
      { src: 'Audio/Impact Sounds/Audio/impactMetal_heavy_002.ogg', dst: 'audio/sfx/clang.ogg' },
      { src: 'Audio/RPG Audio/Audio/knifeSlice.ogg', dst: 'audio/sfx/slash.ogg' },
      { src: 'Audio/RPG Audio/Audio/cloth1.ogg', dst: 'audio/sfx/roll.ogg' },
    ],
    sprites: [
      { id: 'ashen_knight', fromDemo: 'skyward-citadel', fromSprite: 'hero', grade: { hue: 185, sat: 0.55, val: 0.92 } },
      { id: 'hollow_prelate', fromDemo: 'astral-sanctum', fromSprite: 'aurelion_archon', grade: { hue: -25, sat: 1.15, val: 0.86, tint: [110, 20, 24], tintStrength: 0.22 } },
      { id: 'bonfire', fromDemo: 'astral-sanctum', fromSprite: 'astral_brazier', grade: { hue: -45, sat: 1.25, val: 1.1 } },
    ],
    zones: [
      {
        id: 'ashen_nave',
        name: 'Ashen Cathedral — Ruined Nave',
        width: 16,
        height: 14,
        audioSrc: 'audio/music/cathedral_boss.ogg',
        atmosphere: {
          sunDirection: [-0.3, 0.35, 0.75],
          sunColor: [0.88, 0.42, 0.28],
          sunIntensity: 0.2,
          skyAmbient: [0.1, 0.08, 0.14],
          groundAmbient: [0.05, 0.04, 0.06],
          fogColor: [0.07, 0.05, 0.09],
          fogDensity: 0.02,
          rimLightColor: [1.0, 0.52, 0.22],
          rimLightStrength: 0.56,
          wetness: 0.4,
          shadows: { enabled: true, softness: 0.6, bias: 0.004, resolution: 1024 },
        },
        cells: grid(16, 14, (x, y) => {
          if (x === 0 || y === 0 || x === 15) return 'CASTLE_WALL';
          if ((x === 7 || x === 8) && y === 3) return 'STAIR_N';
          if (x >= 7 && x <= 8) return 'SANCTUM_FLOOR';
          if (y <= 2) return 'MARBLE_PLAZA';
          return (x + y) % 2 === 0 ? 'COBBLESTONE' : 'COBBLESTONE_MOSS';
        }),
        heights: grid(16, 14, (x, y) => (x === 0 || y === 0 || x === 15 ? 2 : y <= 2 ? 1 : 0)),
        sprites: [
          { id: 'ashen_knight', type: 'ashen_knight', pos: [7.5, 11, 0], bindCamera: true, facing: 'N' },
          { id: 'bonfire', type: 'bonfire', pos: [3.2, 10.5, 0] },
          { id: 'hollow_prelate', type: 'hollow_prelate', pos: [7.5, 4.5, 0], facing: 'S' },
        ],
        lights: [
          { id: 'bonfire_glow', pos: [3.2, 10.5, 2], color: [1.0, 0.56, 0.18], range: 10, intensity: 1.6 },
          { id: 'altar_cinder', pos: [7.5, 2.2, 3.8], color: [1.0, 0.34, 0.24], range: 13, intensity: 1.35 },
          { id: 'nave_rim', pos: [12.5, 6, 4], color: [0.55, 0.45, 0.85], range: 12, intensity: 0.7 },
        ],
        emitters: [
          { id: 'bonfire_embers', pos: [3.2, 10.5, 1], preset: 'embers', rate: 18 },
        ],
        objects: [
          { id: 'nave_altar', type: 'altar-stone', pos: [7.5, 1.4, 1], scale: 1.3 },
          { id: 'nave_arch', type: 'diorama-stone-arch', pos: [7.5, 3.2, 0.5], scale: 1.3 },
          { id: 'col_1', type: 'column-large', pos: [3.5, 4.5, 0], scale: 1.2 },
          { id: 'col_2', type: 'column-large', pos: [11.5, 4.5, 0], scale: 1.2 },
          { id: 'col_3', type: 'column-large', pos: [3.5, 8, 0], scale: 1.2 },
          { id: 'col_4', type: 'column-large', pos: [11.5, 8, 0], scale: 1.2 },
          { id: 'crypt_w', type: 'crypt-a', pos: [2, 2.2, 1], scale: 1.0 },
          { id: 'crypt_e', type: 'crypt-a', pos: [13, 2.2, 1], scale: 1.0 },
          { id: 'coffin_se', type: 'coffin-old', pos: [12.2, 10.5, 0], scale: 1.1 },
          { id: 'crag_sw', type: 'diorama-rock-crag', pos: [2, 11.8, 0], scale: 1.0 },
        ],
      },
    ],
    modeName: 'souls_action',
    modeSetup: `-- Ashen Cathedral — Souls-Lite Action Combat
Souls = Souls or {
  hp = 100, maxHp = 100, stam = 100, maxStam = 100, flasks = 3,
  rollTimer = 0, atkCool = 0, invuln = 0, faceX = 0, faceY = -1,
  boss = { hp = 260, maxHp = 260, x = 7.5, y = 4.5, windup = 0, cool = 1100, alive = true },
  souls = 0,
}

function souls_hud()
  pixos.ui.meter('hp', { label = 'Vigor', value = math.floor(Souls.hp), max = Souls.maxHp, color = '#dc2626' })
  pixos.ui.meter('stam', { label = 'Stamina', value = math.floor(Souls.stam), max = Souls.maxStam, color = '#22c55e' })
  pixos.ui.counter('flasks', { label = 'Ember Flasks', value = Souls.flasks, icon = '🜂' })
  if Souls.boss.alive then pixos.update_health_bar('Hollow Prelate', Souls.boss.hp, Souls.boss.maxHp) end
  pixos.ui.panel('souls_tip', {
    title = 'ASHEN CATHEDRAL · SOULS-LITE',
    lines = {
      '[Space/J] Light Swing  [K] Heavy Cleave  [Shift] Dodge Roll (i-frames)',
      '[H] Ember Flask  |  Rest near Brazier Bonfire (SW) + [E] to Restore'
    }
  })
end

pixos.register_mode('souls_action', {
  picker = false,
  setup = function()
    pixos.camera_hd2d_preset()
    pixos.bind_camera('ashen_knight')
    pixos.play_bgm('audio/music/cathedral_boss.ogg', { volume = 0.62 })
    souls_hud()
    return {}
  end,
  teardown = function() end,
})
`,
    modeUpdate: `return function(time, params)
  if _pixos_locked() then return end
  local pos = pixos.get_sprite_pos('ashen_knight')
  if not pos then return end
  local px, py = pos[1], pos[2]
  local dt = (pixos.get_dt_ms and pixos.get_dt_ms()) or 16.67

  Souls.stam = math.min(Souls.maxStam, Souls.stam + 0.42)
  if Souls.rollTimer > 0 then Souls.rollTimer = math.max(0, Souls.rollTimer - dt) end
  if Souls.atkCool > 0 then Souls.atkCool = math.max(0, Souls.atkCool - dt) end
  if Souls.invuln > 0 then Souls.invuln = math.max(0, Souls.invuln - dt) end

  local dx, dy = 0, 0
  if pixos.input_down('right') or pixos.input_down('d') then dx = 1 end
  if pixos.input_down('left') or pixos.input_down('a') then dx = -1 end
  if pixos.input_down('down') or pixos.input_down('s') then dy = 1 end
  if pixos.input_down('up') or pixos.input_down('w') then dy = -1 end
  if dx ~= 0 or dy ~= 0 then Souls.faceX, Souls.faceY = dx, dy end

  if pixos.input_pressed('shift') and Souls.rollTimer <= 0 and Souls.stam >= 22 then
    Souls.stam = Souls.stam - 22; Souls.rollTimer = 260; Souls.invuln = 320
    pixos.play_sfx('audio/sfx/roll.ogg')
    pixos.play_pixel_vfx('dash_blink', { targetId = 'ashen_knight' })
  end

  local spd = Souls.rollTimer > 0 and 0.19 or 0.085
  if (dx ~= 0 or dy ~= 0) and Souls.atkCool <= 0 then pixos.move_sprite('ashen_knight', dx * spd, dy * spd) end

  if math.abs(px - 3.2) + math.abs(py - 10.5) < 1.8 and pixos.input_pressed('e') then
    Souls.hp = Souls.maxHp; Souls.flasks = 3
    pixos.play_pixel_vfx('fire', { targetId = 'bonfire' })
    pixos.show_banner('BONFIRE KINDLED — VIGOR & FLASKS RESTORED', '#f97316', 1500)
    souls_hud()
  end

  if pixos.input_pressed('h') and Souls.flasks > 0 and Souls.hp < Souls.maxHp then
    Souls.flasks = Souls.flasks - 1; Souls.hp = math.min(Souls.maxHp, Souls.hp + 55)
    pixos.play_pixel_vfx('heal_aura', { targetId = 'ashen_knight' }); souls_hud()
  end

  local heavy = pixos.input_pressed('k')
  local light = pixos.input_pressed('space') or pixos.input_pressed('j')
  if (light or heavy) and Souls.atkCool <= 0 then
    local cost = heavy and 32 or 18
    if Souls.stam >= cost then
      Souls.stam = Souls.stam - cost; Souls.atkCool = heavy and 460 or 260
      pixos.play_sfx('audio/sfx/slash.ogg')
      pixos.play_pixel_vfx(heavy and 'dimension_slash' or 'slash', { targetId = 'ashen_knight' })
      if Souls.boss.alive then
        local d = math.sqrt((px - Souls.boss.x)^2 + (py - Souls.boss.y)^2)
        if d <= (heavy and 2.9 or 2.3) then
          local dmg = heavy and 48 or 24
          Souls.boss.hp = math.max(0, Souls.boss.hp - dmg)
          pixos.play_sfx('audio/sfx/clang.ogg')
          pixos.show_damage_number(Souls.boss.x, Souls.boss.y, dmg, { type = heavy and 'crit' or 'damage' })
          pixos.hit_stop(heavy and 75 or 40); pixos.screen_shake(heavy and 0.35 or 0.18, 180)
          if Souls.boss.hp <= 0 then
            Souls.boss.alive = false; Souls.souls = Souls.souls + 5000
            pixos.play_pixel_vfx('supernova', { targetId = 'hollow_prelate' })
            pixos.show_banner('HEIR OF ASH FELLED! +5000 SOULS', '#fde047', 2600)
          end
          souls_hud()
        end
      end
    end
  end

  local b = Souls.boss
  if b.alive then
    local bx, by = b.x, b.y
    local dist = math.sqrt((px - bx)^2 + (py - by)^2)
    if b.windup > 0 then
      b.windup = b.windup - dt
      if b.windup <= 0 then
        pixos.play_pixel_vfx('shockwave', { targetId = 'hollow_prelate' })
        pixos.play_sfx('audio/sfx/clang.ogg'); pixos.screen_shake(0.32, 220)
        if dist < 2.9 and Souls.invuln <= 0 then
          Souls.hp = math.max(0, Souls.hp - 28)
          pixos.show_damage_number(px, py, 28, { type = 'damage' })
          if Souls.hp <= 0 then
            Souls.hp = Souls.maxHp; Souls.flasks = 3
            pixos.set_sprite_pos('ashen_knight', 3.8, 10.5, 0)
            pixos.show_banner('YOU DIED — REKINDLED AT BONFIRE', '#dc2626', 2200)
          end
        end
        b.cool = 1400; souls_hud()
      end
    else
      if b.cool > 0 then b.cool = b.cool - dt end
      if dist > 2.2 and dist < 10.5 then
        local step = 0.044
        b.x = bx + ((px - bx) / dist) * step; b.y = by + ((py - by) / dist) * step
        pixos.set_sprite_pos('hollow_prelate', b.x, b.y, 0)
      elseif dist <= 2.4 and b.cool <= 0 then
        b.windup = 650
        pixos.play_pixel_vfx('vfx/boss_telegraph.pxfx', { targetId = 'hollow_prelate' })
      end
    end
  end
end
`,
    extraFiles: {
      'vfx/boss_telegraph.pxfx': `; PixoFX (.pxfx) — Boss Telegraph Danger Ring
FX "boss_telegraph"
CATEGORY combat
DURATION 0.65
SEED 666
PALETTE #ffffff #ef4444 #7f1d1d

PHASE 0.00 1.00 back
  RING  x=0 y=0 rx=6..36 ry=3..16 col=1 glow=1 thick=2 ease=out
  FLASH x=0 y=-8 r=2..8 col=0 glow=1
`,
    },
  },

  // =========================================================================
  // 9. SURVIVAL HORROR — Blackwood Ward
  // =========================================================================
  {
    id: 'blackwood-asylum-horror',
    title: 'Blackwood Ward',
    kind: 'game',
    genre: 'Survival Horror',
    themePreset: 'obsidian-forge',
    startLabel: 'Enter Ward',
    tags: ['Horror', 'Survival', 'Flashlight', 'Sanity', 'Fog'],
    description:
      'Flagship claustrophobic 2.5HD survival horror inside an abandoned hospital wing. Features heavy volumetric darkness fog, a dynamic facing flashlight cone with battery management, sanity drain, a haunted Thornstalker Apparition, and 3 Fuse Cells to power the exit.',
    controls: {
      move: 'WASD / Arrows',
      flashlight: 'F (Toggle Flashlight — Hides you from Stalker)',
      interact: 'E / Space',
      menu: 'Esc',
    },
    tilesetSource: {
      demo: 'emberfall-haven',
      name: 'emberfall',
      grade: { hue: 160, sat: 0.35, val: 0.52, tint: [14, 22, 24], tintStrength: 0.35 },
    },
    skyboxSource: {
      demo: 'astral-sanctum',
      file: 'astral_eclipse_backdrop.png',
      grade: { sat: 0.2, val: 0.25 },
    },
    models: [
      { kit: 'Furniture Kit', file: 'bedSingle.obj' },
      { kit: 'Furniture Kit', file: 'cabinetBed.obj' },
      { kit: 'Furniture Kit', file: 'bookcaseClosed.obj' },
      { kit: 'Modular Dungeon Kit', file: 'corridor-end.obj' },
      { kit: 'Graveyard Kit', file: 'column-large.obj' },
    ],
    audio: [
      { src: 'Audio/Music Loops/Loops/Infinite Descent.ogg', dst: 'audio/music/ward_drone.ogg' },
      { src: 'Audio/Retro Sounds 1/Audio/creature1.ogg', dst: 'audio/sfx/stalker.ogg' },
      { src: 'Audio/Interface Sounds/Audio/switch_002.ogg', dst: 'audio/sfx/click.ogg' },
    ],
    sprites: [
      { id: 'survivor', fromDemo: 'lantern-plaza-mp', fromSprite: 'traveler', grade: { sat: 0.45, val: 0.85 } },
      { id: 'apparition', fromDemo: 'verdant-sanctum', fromSprite: 'thornstalker', grade: { hue: -90, sat: 0.4, val: 0.42, tint: [140, 12, 16], tintStrength: 0.28 } },
      { id: 'fuse_1', fromDemo: 'aether-chronicles', fromSprite: 'torch', grade: { hue: 95, sat: 1.3, val: 1.15 } },
      { id: 'fuse_2', fromDemo: 'aether-chronicles', fromSprite: 'torch', grade: { hue: 95, sat: 1.3, val: 1.15 } },
      { id: 'fuse_3', fromDemo: 'aether-chronicles', fromSprite: 'torch', grade: { hue: 95, sat: 1.3, val: 1.15 } },
    ],
    zones: [
      {
        id: 'ward_corridor',
        name: 'Blackwood Ward — East Wing',
        width: 16,
        height: 12,
        audioSrc: 'audio/music/ward_drone.ogg',
        atmosphere: {
          sunDirection: [0, 0.2, 0.9],
          sunColor: [0.12, 0.16, 0.22],
          sunIntensity: 0.05,
          skyAmbient: [0.03, 0.04, 0.06],
          groundAmbient: [0.02, 0.02, 0.03],
          fogColor: [0.02, 0.02, 0.04],
          fogDensity: 0.075,
          rimLightColor: [0.22, 0.3, 0.38],
          rimLightStrength: 0.18,
          wetness: 0.55,
        },
        cells: grid(16, 12, (x, y) => {
          if (x === 0 || y === 0 || x === 15) return 'CASTLE_WALL';
          if (x === 14 && y === 6) return 'RUNE_PAD';
          if ((x === 6 && y <= 5) || (x === 10 && y >= 6)) return 'CASTLE_WALL';
          return (x + y) % 2 === 0 ? 'COBBLESTONE_WET' : 'SANCTUM_FLOOR';
        }),
        heights: grid(16, 12, (x, y) => (x === 0 || y === 0 || x === 15 ? 2 : 0)),
        sprites: [
          { id: 'survivor', type: 'survivor', pos: [2, 6, 0], bindCamera: true, facing: 'E' },
          { id: 'apparition', type: 'apparition', pos: [12, 2.5, 0], facing: 'W' },
          { id: 'fuse_1', type: 'fuse_1', pos: [3.5, 2.5, 0] },
          { id: 'fuse_2', type: 'fuse_2', pos: [8, 9, 0] },
          { id: 'fuse_3', type: 'fuse_3', pos: [13, 2.5, 0] },
        ],
        lights: [
          { id: 'flashlight', pos: [3.5, 6, 1.5], color: [1.0, 0.96, 0.82], range: 8.5, intensity: 1.95 },
          { id: 'exit_beacon', pos: [14, 6, 2], color: [0.15, 0.9, 0.4], range: 6, intensity: 0.85 },
          { id: 'emergency_flicker', pos: [8, 5, 3.2], color: [0.95, 0.22, 0.2], range: 8.5, intensity: 0.72, flicker: { speed: 0.28, amount: 0.35 } },
        ],
        objects: [
          { id: 'ward_bed_1', type: 'bedSingle', pos: [2, 1.8, 0], scale: 1.05 },
          { id: 'ward_cab_1', type: 'cabinetBed', pos: [3.2, 1.6, 0], scale: 1.0 },
          { id: 'ward_bed_2', type: 'bedSingle', pos: [8, 1.8, 0], scale: 1.05 },
          { id: 'ward_bed_3', type: 'bedSingle', pos: [12, 9.6, 0], scale: 1.05 },
          { id: 'ward_shelf', type: 'bookcaseClosed', pos: [4.5, 9.8, 0], scale: 1.1 },
          { id: 'ward_col_1', type: 'column-large', pos: [6, 6.2, 0], scale: 1.1 },
          { id: 'ward_col_2', type: 'column-large', pos: [10, 4.8, 0], scale: 1.1 },
        ],
      },
    ],
    modeName: 'survival_horror',
    modeSetup: `-- Blackwood Ward — Survival Horror
Horror = Horror or {
  battery = 100, sanity = 100, lightOn = true,
  fuses = 0, taken = {}, faceX = 1, faceY = 0,
  stalkerX = 12, stalkerY = 2.5, scareCool = 0, escaped = false,
}

function horror_hud()
  pixos.ui.meter('battery', { label = 'Flashlight', value = math.floor(Horror.battery), max = 100, color = '#fde047' })
  pixos.ui.meter('sanity', { label = 'Sanity', value = math.floor(Horror.sanity), max = 100, color = '#ef4444' })
  pixos.ui.counter('fuses', { label = 'Fuse Cells', value = Horror.fuses, icon = '⚡' })
  pixos.ui.panel('horror_note', {
    title = 'BLACKWOOD WARD · SURVIVAL HORROR',
    lines = {
      Horror.escaped and 'POWER RESTORED — YOU ESCAPED BLACKWOOD WARD!' or ('Find 3 Fuse Cells (' .. tostring(Horror.fuses) .. '/3) and reach the East Exit.'),
      '[F] Toggle Flashlight (Hides you from the Apparition)'
    }
  })
end

pixos.register_mode('survival_horror', {
  picker = false,
  setup = function()
    pixos.camera_set_angle(0, 32, 9.8, 0)
    pixos.bind_camera('survivor')
    pixos.play_bgm('audio/music/ward_drone.ogg', { volume = 0.65 })
    horror_hud()
    return {}
  end,
  teardown = function() end,
})
`,
    modeUpdate: `return function(time, params)
  if _pixos_locked() then return end
  if Horror.escaped then return end
  local pos = pixos.get_sprite_pos('survivor')
  if not pos then return end
  local px, py = pos[1], pos[2]
  local dx, dy = 0, 0
  if pixos.input_down('right') or pixos.input_down('d') then dx = 1 end
  if pixos.input_down('left') or pixos.input_down('a') then dx = -1 end
  if pixos.input_down('down') or pixos.input_down('s') then dy = 1 end
  if pixos.input_down('up') or pixos.input_down('w') then dy = -1 end
  if dx ~= 0 or dy ~= 0 then Horror.faceX, Horror.faceY = dx, dy; pixos.move_sprite('survivor', dx * 0.074, dy * 0.074) end

  if pixos.input_pressed('f') then Horror.lightOn = not Horror.lightOn; pixos.play_sfx('audio/sfx/click.ogg'); horror_hud() end
  if Horror.lightOn and Horror.battery > 0 then
    Horror.battery = math.max(0, Horror.battery - 0.028)
    pixos.update_light('flashlight', { pos = { px + Horror.faceX * 1.7, py + Horror.faceY * 1.7, 1.5 }, intensity = 1.95 })
  else
    Horror.lightOn = false
    pixos.update_light('flashlight', { pos = { px, py, 1.5 }, intensity = 0.2 })
  end

  local sdx, sdy = px - Horror.stalkerX, py - Horror.stalkerY
  local dist = math.sqrt(sdx * sdx + sdy * sdy)
  local stalkSpd = Horror.lightOn and 0.038 or 0.018
  if dist > 0.5 then
    Horror.stalkerX = Horror.stalkerX + (sdx / dist) * stalkSpd
    Horror.stalkerY = Horror.stalkerY + (sdy / dist) * stalkSpd
    pixos.set_sprite_pos('apparition', Horror.stalkerX, Horror.stalkerY, 0)
  end

  local dt = (pixos.get_dt_ms and pixos.get_dt_ms()) or 16.67
  if Horror.scareCool > 0 then Horror.scareCool = math.max(0, Horror.scareCool - dt) end
  if dist < 2.6 then
    Horror.sanity = math.max(0, Horror.sanity - 0.25)
    if Horror.scareCool <= 0 then
      Horror.scareCool = 1400
      pixos.play_sfx('audio/sfx/stalker.ogg')
      pixos.play_pixel_vfx('dark_tendrils', { targetId = 'apparition' })
      pixos.screen_shake(0.32, 260); horror_hud()
    end
  end

  local fuseCoords = { { id = 'fuse_1', x = 3.5, y = 2.5 }, { id = 'fuse_2', x = 8, y = 9 }, { id = 'fuse_3', x = 13, y = 2.5 } }
  for _, f in ipairs(fuseCoords) do
    if not Horror.taken[f.id] and math.abs(px - f.x) + math.abs(py - f.y) < 1.4 then
      Horror.taken[f.id] = true; Horror.fuses = Horror.fuses + 1; Horror.battery = math.min(100, Horror.battery + 25)
      pixos.set_sprite_pos(f.id, -50, -50, 0); pixos.play_sfx('audio/sfx/click.ogg')
      pixos.play_pixel_vfx('sparkle', { targetId = 'survivor' })
      pixos.show_banner('FUSE CELL COLLECTED (' .. tostring(Horror.fuses) .. '/3)', '#22c55e', 1300)
      horror_hud()
    end
  end

  if Horror.fuses >= 3 and math.abs(px - 14) + math.abs(py - 6) < 1.5 then
    Horror.escaped = true
    pixos.play_pixel_vfx('holy_beam', { targetId = 'survivor' })
    pixos.show_banner('EXIT POWERED — YOU SURVIVED BLACKWOOD WARD!', '#4ade80', 2600)
    horror_hud()
  end
end
`,
    extraFiles: {
      'vfx/static_dread.pxfx': `; PixoFX (.pxfx) — Static Dread Distortion
FX "static_dread"
CATEGORY magic
DURATION 0.70
SEED 999
PALETTE #09090b #ef4444 #e2e8f0

PHASE 0.00 1.00 front
  DITHER x=0 y=0 r=18..10 density=0.6..0.1 col=0
  BOLT   x0=-20 y0=-12 x1=20 y1=12 segs=6 jitter=16 forks=1 w=1 flicker=30 col=1 col2=2 glow=1
`,
    },
  },

  // =========================================================================
  // 10. STEALTH — Velvet Heist
  // =========================================================================
  {
    id: 'velvet-heist-stealth',
    title: 'Velvet Heist',
    kind: 'game',
    genre: 'Tactical Stealth',
    themePreset: 'royal-velvet',
    startLabel: 'Begin Heist',
    tags: ['Stealth', 'Vision Cones', 'Patrol AI', 'Distraction', 'Heist'],
    description:
      'Flagship moonlit museum stealth infiltration with painterly Phantom Thief & armored Sentinel guards, live floor-highlighted vision cones, shadow alcoves, distraction coin tosses, and a Star Sapphire vault extraction.',
    controls: {
      move: 'WASD / Arrows (Hold Shift to Creep)',
      distract: 'Q (Toss Distraction Coin)',
      interact: 'E / Space (Steal Sapphire / Extract)',
      menu: 'Esc',
    },
    tilesetSource: {
      demo: 'emberfall-haven',
      name: 'emberfall',
      grade: { hue: 245, sat: 0.78, val: 0.76, tint: [24, 18, 52], tintStrength: 0.24 },
    },
    skyboxSource: {
      demo: 'astral-sanctum',
      file: 'astral_eclipse_backdrop.png',
      grade: { hue: 20, sat: 1.0, val: 0.8 },
    },
    models: [
      { kit: 'Furniture Kit', file: 'desk.obj' },
      { kit: 'Furniture Kit', file: 'bookcaseClosed.obj' },
      { kit: 'Retro Urban Kit', file: 'detail-light-single.obj' },
      { kit: 'Graveyard Kit', file: 'column-large.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-stone-arch.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-bench.obj' },
    ],
    audio: [
      { src: 'Audio/Music Loops/Loops/Mission Plausible.ogg', dst: 'audio/music/heist.ogg' },
      { src: 'Audio/RPG Audio/Audio/handleCoins.ogg', dst: 'audio/sfx/coin.ogg' },
      { src: 'Audio/Interface Sounds/Audio/error_004.ogg', dst: 'audio/sfx/alarm.ogg' },
    ],
    sprites: [
      { id: 'phantom', fromDemo: 'emberfall-haven', fromSprite: 'vespera', grade: { hue: 15, sat: 1.08, val: 0.92 } },
      { id: 'guard_a', fromDemo: 'aether-chronicles', fromSprite: 'sentinel', grade: { hue: -140, sat: 1.15, val: 0.94 } },
      { id: 'guard_b', fromDemo: 'aether-chronicles', fromSprite: 'sentinel', grade: { hue: -140, sat: 1.15, val: 0.94 } },
      { id: 'sapphire', fromDemo: 'astral-sanctum', fromSprite: 'eclipse_crystal', grade: { hue: -70, sat: 1.25, val: 1.15 } },
    ],
    zones: [
      {
        id: 'velvet_gallery',
        name: 'Velvet Heist — Grand Sapphire Gallery',
        width: 16,
        height: 12,
        audioSrc: 'audio/music/heist.ogg',
        atmosphere: {
          sunDirection: [-0.2, 0.4, 0.85],
          sunColor: [0.46, 0.54, 0.92],
          sunIntensity: 0.22,
          skyAmbient: [0.12, 0.1, 0.22],
          groundAmbient: [0.06, 0.05, 0.1],
          fogColor: [0.08, 0.06, 0.14],
          fogDensity: 0.012,
          shadows: { enabled: true, softness: 0.55, bias: 0.004, resolution: 1024 },
        },
        cells: grid(16, 12, (x, y) => {
          if (x === 0 || y === 0 || x === 15) return 'CASTLE_WALL';
          if ((x === 3 && y === 3) || (x === 3 && y === 8) || (x === 10 && y === 8)) return 'SANCTUM_FLOOR';
          if (x === 13 && y === 6) return 'RUNE_PAD';
          if (x >= 5 && x <= 10 && y >= 5 && y <= 6) return 'MARBLE_PLAZA';
          return 'COBBLESTONE';
        }),
        heights: grid(16, 12, (x, y) => (x === 0 || y === 0 || x === 15 ? 2 : 0)),
        sprites: [
          { id: 'phantom', type: 'phantom', pos: [2, 6, 0], bindCamera: true, facing: 'E' },
          { id: 'guard_a', type: 'guard_a', pos: [6.5, 2.5, 0], facing: 'S' },
          { id: 'guard_b', type: 'guard_b', pos: [11, 8.5, 0], facing: 'N' },
          { id: 'sapphire', type: 'sapphire', pos: [13, 6, 0] },
        ],
        lights: [
          { id: 'vault_spot', pos: [13, 6, 3.2], color: [0.22, 0.84, 1.0], range: 9, intensity: 1.5 },
          { id: 'gallery_warm', pos: [7.5, 6, 4], color: [0.78, 0.56, 1.0], range: 12, intensity: 0.9 },
        ],
        objects: [
          { id: 'pedestal', type: 'desk', pos: [13, 6, 0], scale: 0.9 },
          { id: 'gallery_arch', type: 'diorama-stone-arch', pos: [11.8, 6, 0], scale: 1.15 },
          { id: 'col_nw', type: 'column-large', pos: [4.5, 2.5, 0], scale: 1.1 },
          { id: 'col_sw', type: 'column-large', pos: [4.5, 9.2, 0], scale: 1.1 },
          { id: 'col_ne', type: 'column-large', pos: [9, 2.5, 0], scale: 1.1 },
          { id: 'col_se', type: 'column-large', pos: [9, 9.2, 0], scale: 1.1 },
          { id: 'case_n', type: 'bookcaseClosed', pos: [7, 1.5, 0], scale: 1.1 },
          { id: 'bench_mid', type: 'diorama-bench', pos: [7.5, 9.5, 0], scale: 1.0 },
          { id: 'lamp_w', type: 'detail-light-single', pos: [3, 4.5, 0], scale: 1.0 },
        ],
      },
    ],
    modeName: 'stealth',
    modeSetup: `-- Velvet Heist — Tactical Stealth Mode
Stealth = Stealth or {
  alert = 0, stolen = false, won = false, coinCool = 0,
  guards = {
    { id = 'guard_a', x = 6.5, y = 2.5, dir = 1, minY = 2, maxY = 9, lureX = nil, lureY = nil },
    { id = 'guard_b', x = 11, y = 8.5, dir = -1, minY = 2, maxY = 9, lureX = nil, lureY = nil },
  }
}

function stealth_hud(inShadow)
  local state = Stealth.alert >= 95 and 'ALERT!' or (Stealth.alert > 25 and 'SUSPICIOUS' or (inShadow and 'SHADOWED' or 'HIDDEN'))
  pixos.ui.meter('alert', { label = 'Alert (' .. state .. ')', value = math.floor(Stealth.alert), max = 100, color = Stealth.alert > 50 and '#ef4444' or '#c084fc' })
  pixos.ui.panel('heist_info', {
    title = 'VELVET HEIST · TACTICAL STEALTH',
    lines = {
      Stealth.won and 'HEIST COMPLETE! Escaped with the Star Sapphire!' or (Stealth.stolen and 'SAPPHIRE STOLEN! Return to West Entry (2, 6)!' or 'Slip past Guard Vision Cones (Red) and steal the Sapphire (East).'),
      '[Q] Toss Distraction Coin  |  [Shift] Silent Creep'
    }
  })
end

pixos.register_mode('stealth', {
  picker = false,
  setup = function()
    pixos.camera_set_angle(0, 48, 15.8, 0)
    pixos.bind_camera('phantom')
    pixos.play_bgm('audio/music/heist.ogg', { volume = 0.55 })
    stealth_hud(false)
    return {}
  end,
  teardown = function() end,
})
`,
    modeUpdate: `return function(time, params)
  if _pixos_locked() then return end
  if Stealth.won then return end
  local pos = pixos.get_sprite_pos('phantom')
  if not pos then return end
  local px, py = pos[1], pos[2]
  local spd = pixos.input_down('shift') and 0.055 or 0.095
  local dx, dy = 0, 0
  if pixos.input_down('right') or pixos.input_down('d') then dx = spd end
  if pixos.input_down('left') or pixos.input_down('a') then dx = -spd end
  if pixos.input_down('down') or pixos.input_down('s') then dy = spd end
  if pixos.input_down('up') or pixos.input_down('w') then dy = -spd end
  if dx ~= 0 or dy ~= 0 then pixos.move_sprite('phantom', dx, dy) end

  local inShadow = (math.abs(px - 3) < 0.9 and (math.abs(py - 3) < 0.9 or math.abs(py - 8) < 0.9))
    or (math.abs(px - 10) < 0.9 and math.abs(py - 8) < 0.9)

  local dt = (pixos.get_dt_ms and pixos.get_dt_ms()) or 16.67
  if Stealth.coinCool > 0 then Stealth.coinCool = math.max(0, Stealth.coinCool - dt) end
  if pixos.input_pressed('q') and Stealth.coinCool <= 0 then
    Stealth.coinCool = 2200
    pixos.play_sfx('audio/sfx/coin.ogg')
    pixos.play_pixel_vfx('vfx/coin_ping.pxfx', { targetId = 'phantom' })
    Stealth.guards[1].lureX, Stealth.guards[1].lureY = px + 2, py
    pixos.show_banner('COIN TOSSED — GUARD INVESTIGATING!', '#fbbf24', 1200)
  end

  pixos.clear_tile_highlights()
  local spotted = false
  for _, g in ipairs(Stealth.guards) do
    if g.lureX then
      local ldx, ldy = g.lureX - g.x, g.lureY - g.y
      local ld = math.sqrt(ldx * ldx + ldy * ldy)
      if ld < 0.3 then g.lureX, g.lureY = nil, nil
      else g.x = g.x + (ldx / ld) * 0.04; g.y = g.y + (ldy / ld) * 0.04 end
    else
      g.y = g.y + g.dir * 0.036
      if g.y >= g.maxY then g.dir = -1 elseif g.y <= g.minY then g.dir = 1 end
    end
    pixos.set_sprite_pos(g.id, g.x, g.y, 0)
    for step = 1, 3 do
      local vx = math.floor(g.x + 0.5)
      local vy = math.floor(g.y + g.dir * step + 0.5)
      if vy > 0 and vy < 11 then pixos.highlight_tile(vx, vy, '#ef4444') end
      if not inShadow and math.abs(px - g.x) < 1.1 and math.abs(py - (g.y + g.dir * step)) < 0.95 then spotted = true end
    end
  end

  if spotted then
    Stealth.alert = math.min(100, Stealth.alert + 2.6)
    if Stealth.alert >= 100 then
      pixos.play_sfx('audio/sfx/alarm.ogg'); pixos.screen_shake(0.35, 280); Stealth.alert = 0
      pixos.set_sprite_pos('phantom', 2, 6, 0)
      pixos.show_banner('SPOTTED! RESETTING TO ENTRY SHADOWS', '#ef4444', 1600)
    end
  else
    Stealth.alert = math.max(0, Stealth.alert - 0.6)
  end

  if not Stealth.stolen and math.abs(px - 13) + math.abs(py - 6) < 1.5 then
    Stealth.stolen = true
    pixos.set_sprite_pos('sapphire', -50, -50, 0)
    pixos.play_sfx('audio/sfx/coin.ogg'); pixos.play_pixel_vfx('sparkle', { targetId = 'phantom' })
    pixos.show_banner('STAR SAPPHIRE ACQUIRED! REACH WEST EXIT!', '#38bdf8', 1800)
  elseif Stealth.stolen and math.abs(px - 2) + math.abs(py - 6) < 1.4 then
    Stealth.won = true
    pixos.play_pixel_vfx('portal_ring', { targetId = 'phantom' })
    pixos.show_banner('VELVET HEIST COMPLETE — CLEAN EXTRACTION!', '#c084fc', 2500)
  end
  stealth_hud(inShadow)
end
`,
    extraFiles: {
      'vfx/coin_ping.pxfx': `; PixoFX (.pxfx) — Distraction Sound Ping
FX "coin_ping"
CATEGORY feedback
DURATION 0.60
SEED 212
PALETTE #ffffff #fde047 #c084fc

PHASE 0.00 1.00 back
  RING x=0 y=0 rx=4..28 ry=2..12 col=1 glow=1 thick=1 ease=out
`,
    },
  },

  // =========================================================================
  // 11. 'INFINITE' PROCEDURAL WORLD — Horizon Drift
  // =========================================================================
  {
    id: 'horizon-drift-infinite',
    title: 'Horizon Drift',
    kind: 'game',
    genre: 'Infinite World',
    themePreset: 'classic-crystal',
    startLabel: 'Explore Frontier',
    tags: ['Infinite World', 'Procedural', 'Biomes', 'Exploration', 'Endless'],
    description:
      'Flagship endless 2.5HD frontier with terraced stone ruins, oak groves, and seamless N/S/E/W horizon chunk streaming across seeded biomes (Emerald Meadow, Amber Canyon, Crystal Tundra, Ember Wastes) with dynamic atmosphere shifts and Waystone Shrines.',
    controls: {
      move: 'WASD / Arrows (Hold Shift to Sprint)',
      attune: 'E / Space (Attune Biome Waystone)',
      menu: 'Esc',
    },
    tilesetSource: {
      demo: 'verdant-sanctum',
      name: 'garden',
      grade: { hue: 0, sat: 1.08, val: 1.04 },
    },
    skyboxSource: {
      demo: 'emberfall-haven',
      file: 'skybox_twilight.png',
      grade: { hue: -25, sat: 1.0, val: 1.2 },
    },
    models: [
      { kit: 'Nature Kit', file: 'bridge_stone.obj' },
      { kit: 'Graveyard Kit', file: 'altar-stone.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-oak-tree.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-rock-crag.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-stone-arch.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-bush.obj' },
    ],
    audio: [
      { src: 'Audio/Music Loops/Loops/Flowing Rocks.ogg', dst: 'audio/music/frontier.ogg' },
      { src: 'Audio/Interface Sounds/Audio/confirmation_002.ogg', dst: 'audio/sfx/waystone.ogg' },
    ],
    sprites: [
      { id: 'drifter', fromDemo: 'verdant-sanctum', fromSprite: 'aurelia', grade: { hue: 14, sat: 1.05, val: 1.04 } },
      { id: 'waystone', fromDemo: 'astral-sanctum', fromSprite: 'summon_pedestal' },
    ],
    zones: [
      {
        id: 'frontier_origin',
        name: 'Horizon Drift — Origin (0, 0)',
        width: 16,
        height: 16,
        audioSrc: 'audio/music/frontier.ogg',
        atmosphere: {
          sunDirection: [0.35, 0.55, 0.75],
          sunColor: [1.0, 0.95, 0.85],
          sunIntensity: 0.58,
          skyAmbient: [0.32, 0.44, 0.58],
          groundAmbient: [0.16, 0.2, 0.14],
          fogColor: [0.55, 0.72, 0.86],
          fogDensity: 0.008,
          shadows: { enabled: true, softness: 0.5, bias: 0.004, resolution: 1024 },
        },
        cells: grid(16, 16, (x, y) => {
          if (x === 8 && y === 8) return 'SUNDIAL_PAD';
          if (x === 8 || y === 8) return 'PATH_STONE';
          if (x >= 6 && x <= 10 && y >= 6 && y <= 10) return 'MARBLE_PLAZA';
          return (x + y) % 3 === 0 ? 'WILDFLOWER' : 'GRASS';
        }),
        heights: grid(16, 16, (x, y) => (x <= 1 || y <= 1 || x >= 14 || y >= 14 ? 0 : 1)),
        sprites: [
          { id: 'drifter', type: 'drifter', pos: [8, 10.5, 1], bindCamera: true, facing: 'N' },
          { id: 'waystone', type: 'waystone', pos: [8, 8, 1] },
        ],
        lights: [
          { id: 'shrine_light', pos: [8, 8, 3.2], color: [0.32, 0.88, 1.0], range: 14, intensity: 1.35 },
        ],
        objects: [
          { id: 'origin_shrine', type: 'altar-stone', pos: [8, 8, 1], scale: 1.05 },
          { id: 'arch_n', type: 'diorama-stone-arch', pos: [8, 3.5, 1], scale: 1.15 },
          { id: 'tree_nw', type: 'diorama-oak-tree', pos: [3.5, 3.5, 1], scale: 1.15 },
          { id: 'tree_ne', type: 'diorama-oak-tree', pos: [12.5, 3.5, 1], scale: 1.15 },
          { id: 'tree_sw', type: 'diorama-oak-tree', pos: [3.5, 12.5, 1], scale: 1.1 },
          { id: 'tree_se', type: 'diorama-oak-tree', pos: [12.5, 12.5, 1], scale: 1.1 },
          { id: 'crag_w', type: 'diorama-rock-crag', pos: [2.5, 8, 1], scale: 1.0 },
          { id: 'crag_e', type: 'diorama-rock-crag', pos: [13.5, 8, 1], scale: 1.0 },
          { id: 'bush_1', type: 'diorama-bush', pos: [5.5, 5.5, 1], scale: 1.0 },
          { id: 'bush_2', type: 'diorama-bush', pos: [10.5, 10.5, 1], scale: 1.0 },
        ],
      },
    ],
    modeName: 'infinite_world',
    modeSetup: `-- Horizon Drift — Infinite Procedural Chunk Streaming
Drift = Drift or {
  cx = 0, cy = 0, shrines = 0, attuned = {},
  biomes = {
    { name = 'Emerald Meadow', fog = { 0.48, 0.72, 0.62 }, sun = { 1.0, 0.96, 0.84 } },
    { name = 'Amber Canyon', fog = { 0.74, 0.46, 0.28 }, sun = { 1.0, 0.72, 0.44 } },
    { name = 'Crystal Tundra', fog = { 0.62, 0.82, 0.96 }, sun = { 0.86, 0.94, 1.0 } },
    { name = 'Ember Wastes', fog = { 0.34, 0.14, 0.16 }, sun = { 1.0, 0.46, 0.28 } },
  }
}

function drift_biome(cx, cy)
  local idx = (math.abs(cx * 7 + cy * 13) % #Drift.biomes) + 1
  return Drift.biomes[idx]
end

function drift_hud()
  local b = drift_biome(Drift.cx, Drift.cy)
  local dist = math.abs(Drift.cx) + math.abs(Drift.cy)
  pixos.ui.counter('shrines', { label = 'Waystones', value = Drift.shrines, icon = '✦' })
  pixos.ui.counter('dist', { label = 'Chunks From Origin', value = dist, icon = '🧭' })
  pixos.ui.panel('compass', {
    title = string.format('SECTOR (%d, %d) · %s', Drift.cx, Drift.cy, b.name),
    lines = {
      'Walk past any N / S / E / W edge to stream a new procedural biome chunk!',
      '[E/Space] Attune Biome Waystone  |  [Shift] Sprint'
    }
  })
end

function drift_stream_chunk(nx, ny, spawnX, spawnY)
  Drift.cx, Drift.cy = nx, ny
  local b = drift_biome(nx, ny)
  local seed = math.abs(nx * 73856093 + ny * 19349663) % 99991
  pixos.set_atmosphere({ sunColor = b.sun, fogColor = b.fog })
  pixos.set_sprite_pos('drifter', spawnX, spawnY, 1)
  local wx = 5 + (seed % 6)
  local wy = 5 + (math.floor(seed / 7) % 6)
  pixos.set_sprite_pos('waystone', wx, wy, 1)
  pixos.play_pixel_vfx('vfx/waystone_beacon.pxfx', { targetId = 'waystone' })
  pixos.show_banner('ENTERED ' .. string.upper(b.name) .. ' (' .. nx .. ', ' .. ny .. ')', '#38bdf8', 1300)
  drift_hud()
end

pixos.register_mode('infinite_world', {
  picker = false,
  setup = function()
    pixos.camera_hd2d_preset()
    pixos.bind_camera('drifter')
    pixos.play_bgm('audio/music/frontier.ogg', { volume = 0.55 })
    drift_hud()
    return {}
  end,
  teardown = function() end,
})
`,
    modeUpdate: `return function(time, params)
  if _pixos_locked() then return end
  local pos = pixos.get_sprite_pos('drifter')
  if not pos then return end
  local px, py = pos[1], pos[2]
  local spd = pixos.input_down('shift') and 0.15 or 0.095
  local dx, dy = 0, 0
  if pixos.input_down('right') or pixos.input_down('d') then dx = spd end
  if pixos.input_down('left') or pixos.input_down('a') then dx = -spd end
  if pixos.input_down('down') or pixos.input_down('s') then dy = spd end
  if pixos.input_down('up') or pixos.input_down('w') then dy = -spd end
  if dx ~= 0 or dy ~= 0 then pixos.move_sprite('drifter', dx, dy) end

  if px > 14.4 then drift_stream_chunk(Drift.cx + 1, Drift.cy, 1.8, py)
  elseif px < 1.5 then drift_stream_chunk(Drift.cx - 1, Drift.cy, 14.0, py)
  elseif py > 14.4 then drift_stream_chunk(Drift.cx, Drift.cy + 1, px, 1.8)
  elseif py < 1.5 then drift_stream_chunk(Drift.cx, Drift.cy - 1, px, 14.0) end

  if pixos.input_pressed('e') or pixos.input_pressed('space') then
    local wp = pixos.get_sprite_pos('waystone')
    local key = tostring(Drift.cx) .. ':' .. tostring(Drift.cy)
    if wp and math.abs(px - wp[1]) + math.abs(py - wp[2]) < 2.4 and not Drift.attuned[key] then
      Drift.attuned[key] = true; Drift.shrines = Drift.shrines + 1
      pixos.play_sfx('audio/sfx/waystone.ogg')
      pixos.play_pixel_vfx('vfx/waystone_beacon.pxfx', { targetId = 'waystone' })
      pixos.show_banner('WAYSTONE ATTUNED! (' .. tostring(Drift.shrines) .. ')', '#fde047', 1300)
      drift_hud()
    end
  end
end
`,
    extraFiles: {
      'vfx/waystone_beacon.pxfx': `; PixoFX (.pxfx) — Frontier Waystone Beacon
FX "waystone_beacon"
CATEGORY magic
DURATION 0.90
SEED 808
PALETTE #ffffff #38bdf8 #fde047

PHASE 0.00 1.00 front
  COLUMN x=0 y=2 w=14 rings=2 glow=1
  SPARK  n=10 x=0 y=-12 r=6..24 arm=2..1 col=2 glow=1
`,
    },
  },

  // =========================================================================
  // 12. RAIL SHOOTER — Starwing Trench
  // =========================================================================
  {
    id: 'starwing-corridor-rail',
    title: 'Starwing Trench',
    kind: 'game',
    genre: 'Rail Shooter',
    themePreset: 'holo-terminal',
    startLabel: 'Launch Sortie',
    tags: ['Rail Shooter', 'Arcade', 'Sci-Fi', 'Action', 'VFX'],
    description:
      'Flagship 2.5HD on-rails trench shooter featuring high-res Kenney Space Shooter Redux starfighter & interceptor billboards flying through a metallic Precursor canyon lined with Space Kit corridors, twin plasma blasters, barrel-roll shield, and combo chains.',
    controls: {
      steer: 'WASD / Arrows (Bank & Aim Across Trench)',
      fire: 'Space (Twin Plasma Blasters)',
      roll: 'Shift (Barrel Roll Shield)',
      menu: 'Esc',
    },
    tilesetSource: {
      demo: 'aether-chronicles',
      name: 'precursor',
      grade: { hue: 8, sat: 1.12, val: 0.92 },
    },
    skyboxSource: {
      demo: 'astral-sanctum',
      file: 'astral_eclipse_backdrop.png',
      grade: { hue: -35, sat: 1.1, val: 0.78 },
    },
    models: [
      { kit: 'Space Kit', file: 'corridor.obj' },
      { kit: 'Space Kit', file: 'corridor_detailed.obj' },
      { kit: 'Space Kit', file: 'craft_cargoA.obj' },
    ],
    audio: [
      { src: 'Audio/Music Loops/Loops/Space Cadet.ogg', dst: 'audio/music/trench_run.ogg' },
      { src: 'Audio/Sci-Fi Sounds/Audio/laserSmall_001.ogg', dst: 'audio/sfx/laser.ogg' },
      { src: 'Audio/Sci-Fi Sounds/Audio/explosionCrunch_000.ogg', dst: 'audio/sfx/boom.ogg' },
    ],
    sprites: [
      { id: 'starwing', kenney2d: 'Space Shooter Redux/PNG/playerShip1_blue.png', worldSize: [1.5, 1.5] },
      { id: 'drone_1', kenney2d: 'Space Shooter Redux/PNG/Enemies/enemyRed1.png', flipY: true, worldSize: [1.3, 1.3] },
      { id: 'drone_2', kenney2d: 'Space Shooter Redux/PNG/Enemies/enemyBlue2.png', flipY: true, worldSize: [1.3, 1.3] },
      { id: 'drone_3', kenney2d: 'Space Shooter Redux/PNG/Enemies/enemyBlack3.png', flipY: true, worldSize: [1.3, 1.3] },
    ],
    zones: [
      {
        id: 'orbital_trench',
        name: 'Starwing Trench — Sector Alpha',
        width: 12,
        height: 22,
        audioSrc: 'audio/music/trench_run.ogg',
        atmosphere: {
          sunDirection: [0.1, 0.3, 0.9],
          sunColor: [0.42, 0.85, 1.0],
          sunIntensity: 0.38,
          skyAmbient: [0.1, 0.14, 0.24],
          groundAmbient: [0.05, 0.06, 0.12],
          fogColor: [0.04, 0.06, 0.14],
          fogDensity: 0.016,
          rimLightColor: [0.18, 0.88, 1.0],
          rimLightStrength: 0.6,
        },
        cells: grid(12, 22, (x, y) => {
          if (x <= 1 || x >= 10) return 'WALL';
          if (x === 5 || x === 6) return 'ECO_BLUE';
          return y % 4 === 0 ? 'RUNE_PAD' : 'PRECURSOR';
        }),
        heights: grid(12, 22, (x) => (x <= 1 || x >= 10 ? 2 : 0)),
        sprites: [
          { id: 'starwing', type: 'starwing', pos: [6, 17.5, 1], bindCamera: true, facing: 'N' },
          { id: 'drone_1', type: 'drone_1', pos: [4, 4, 1], facing: 'S' },
          { id: 'drone_2', type: 'drone_2', pos: [6, 2, 1], facing: 'S' },
          { id: 'drone_3', type: 'drone_3', pos: [8, 5, 1], facing: 'S' },
        ],
        lights: [
          { id: 'trench_cyan', pos: [6, 11, 4.5], color: [0.22, 0.88, 1.0], range: 20, intensity: 1.4 },
          { id: 'trench_far', pos: [6, 4, 4.5], color: [0.95, 0.32, 0.55], range: 16, intensity: 1.1 },
        ],
        objects: [
          { id: 'wall_l1', type: 'corridor', pos: [1, 5, 2], scale: 1.5 },
          { id: 'wall_l2', type: 'corridor_detailed', pos: [1, 11, 2], scale: 1.5 },
          { id: 'wall_l3', type: 'corridor', pos: [1, 17, 2], scale: 1.5 },
          { id: 'wall_r1', type: 'corridor', pos: [10, 5, 2], scale: 1.5 },
          { id: 'wall_r2', type: 'corridor_detailed', pos: [10, 11, 2], scale: 1.5 },
          { id: 'wall_r3', type: 'corridor', pos: [10, 17, 2], scale: 1.5 },
          { id: 'cruiser_bg', type: 'craft_cargoA', pos: [6, 1.5, 3], scale: 1.8 },
        ],
      },
    ],
    modeName: 'rail_shooter',
    modeSetup: `-- Starwing Trench — 2.5HD On-Rails Arcade Shooter
Rail = Rail or {
  shipX = 6, shipY = 17.5, shield = 100, score = 0, combo = 0,
  fireCool = 0, rollTimer = 0,
  drones = {
    { id = 'drone_1', x = 4, y = 4, spd = 0.095 },
    { id = 'drone_2', x = 6, y = 1.5, spd = 0.115 },
    { id = 'drone_3', x = 8, y = 6, spd = 0.09 },
  }
}

function rail_hud()
  pixos.ui.meter('shield', { label = 'Deflector Shield', value = math.floor(Rail.shield), max = 100, color = '#22d3ee' })
  pixos.ui.counter('score', { label = 'Score', value = Rail.score, icon = '★' })
  pixos.ui.panel('rail_bar', {
    title = 'STARWING TRENCH · ON-RAILS SORTIE',
    lines = {
      '[A/D / Left/Right] Bank Starfighter  |  [Space] Fire Plasma Blasters',
      '[Shift] Barrel Roll Shield  |  Intercept incoming drone waves!'
    }
  })
end

pixos.register_mode('rail_shooter', {
  picker = false,
  setup = function()
    pixos.camera_set_angle(0, 18, 8.8, 0)
    pixos.bind_camera('starwing')
    pixos.set_bloom({ intensity = 0.6, threshold = 0.65 })
    pixos.play_bgm('audio/music/trench_run.ogg', { volume = 0.55 })
    rail_hud()
    return {}
  end,
  teardown = function() end,
})
`,
    modeUpdate: `return function(time, params)
  if _pixos_locked() then return end
  local dt = (pixos.get_dt_ms and pixos.get_dt_ms()) or 16.67
  if Rail.fireCool > 0 then Rail.fireCool = Rail.fireCool - dt end
  if Rail.rollTimer > 0 then Rail.rollTimer = Rail.rollTimer - dt end

  if pixos.input_down('left') or pixos.input_down('a') then Rail.shipX = math.max(2.4, Rail.shipX - 0.15) end
  if pixos.input_down('right') or pixos.input_down('d') then Rail.shipX = math.min(9.6, Rail.shipX + 0.15) end
  if pixos.input_down('up') or pixos.input_down('w') then Rail.shipY = math.max(14.5, Rail.shipY - 0.08) end
  if pixos.input_down('down') or pixos.input_down('s') then Rail.shipY = math.min(19.0, Rail.shipY + 0.08) end
  pixos.set_sprite_pos('starwing', Rail.shipX, Rail.shipY, 1)

  if pixos.input_pressed('shift') and Rail.rollTimer <= 0 then
    Rail.rollTimer = 380; pixos.play_pixel_vfx('shield_aura', { targetId = 'starwing' })
  end

  if pixos.input_pressed('space') and Rail.fireCool <= 0 then
    Rail.fireCool = 150
    pixos.play_sfx('audio/sfx/laser.ogg')
    pixos.play_pixel_vfx('vfx/plasma_burst.pxfx', { targetId = 'starwing' })
    for _, d in ipairs(Rail.drones) do
      if math.abs(d.x - Rail.shipX) < 1.4 and d.y < Rail.shipY and d.y > 1 then
        Rail.score = Rail.score + 250; Rail.combo = Rail.combo + 1
        pixos.play_sfx('audio/sfx/boom.ogg')
        pixos.play_pixel_vfx('explosion', { targetId = d.id })
        pixos.show_combo(Rail.combo, 'INTERCEPT!')
        d.y = 1.5; d.x = 3 + ((Rail.score / 250 * 3) % 6)
        rail_hud()
      end
    end
  end

  for _, d in ipairs(Rail.drones) do
    d.y = d.y + d.spd
    if math.abs(d.x - Rail.shipX) < 1.05 and math.abs(d.y - Rail.shipY) < 1.05 then
      if Rail.rollTimer <= 0 then
        Rail.shield = math.max(0, Rail.shield - 18); Rail.combo = 0
        pixos.screen_shake(0.32, 220)
        if Rail.shield <= 0 then
          Rail.shield = 100; Rail.score = 0
          pixos.show_banner('SHIELD BREACHED — REBOOTING SORTIE', '#f43f5e', 1600)
        end
        rail_hud()
      end
      d.y = 1.5
    elseif d.y > 20.0 then
      d.y = 1.5; d.x = 2.8 + ((d.x * 3.7 + 1.3) % 6.4)
    end
    pixos.set_sprite_pos(d.id, d.x, d.y, 1)
  end
end
`,
    extraFiles: {
      'vfx/plasma_burst.pxfx': `; PixoFX (.pxfx) — Starfighter Twin Plasma Bolt
FX "plasma_burst"
CATEGORY combat
DURATION 0.35
SEED 404
PALETTE #ffffff #22d3ee #3b82f6

PHASE 0.00 1.00 front
  BEAM  x0=-4 y0=-4 x1=-4 y1=-56 w=2 col=1 glow=1
  BEAM  x0=4 y0=-4 x1=4 y1=-56 w=2 col=1 glow=1
  FLASH x=0 y=-6 r=4..1 col=0 glow=1
`,
    },
  },

  // =========================================================================
  // 13. FIRST-PERSON SHOOTER (FPS) — Neon Breach
  // =========================================================================
  {
    id: 'neon-breach-fps',
    title: 'Neon Breach FPS',
    kind: 'game',
    genre: 'First-Person Shooter',
    themePreset: 'holo-terminal',
    startLabel: 'Breach Sector',
    tags: ['FPS', 'First-Person', 'Shooter', 'Sci-Fi', 'Hitscan'],
    description:
      'Flagship eye-level First-Person Shooter inside a neon Precursor cyber-corridor facility with Space Kit arches, Kenney Space Shooter Redux security drones & Sentinel boss, yaw turning & strafing, hitscan blaster fire with muzzle_flash.pxfx, and reload.',
    controls: {
      move: 'W/S Forward & Back · Q/E Strafe',
      look: 'A / D or Left / Right (Turn Yaw)',
      fire: 'Space / F (Fire Blaster) · R (Reload)',
      menu: 'Esc',
    },
    tilesetSource: {
      demo: 'aether-chronicles',
      name: 'precursor',
      grade: { hue: 265, sat: 1.1, val: 0.85 },
    },
    skyboxSource: {
      demo: 'astral-sanctum',
      file: 'astral_eclipse_backdrop.png',
      grade: { hue: 40, sat: 1.15, val: 0.72 },
    },
    models: [
      { kit: 'Space Kit', file: 'corridor_detailed.obj' },
      { kit: 'Space Kit', file: 'corridor_corner.obj' },
      { kit: 'Blaster Kit', file: 'blaster-a.obj' },
    ],
    audio: [
      { src: 'Audio/Music Loops/Loops/Alpha Dance.ogg', dst: 'audio/music/breach_beat.ogg' },
      { src: 'Audio/Sci-Fi Sounds/Audio/laserRetro_001.ogg', dst: 'audio/sfx/blaster.ogg' },
      { src: 'Audio/Sci-Fi Sounds/Audio/explosionCrunch_001.ogg', dst: 'audio/sfx/drone_down.ogg' },
      { src: 'Audio/Interface Sounds/Audio/click_003.ogg', dst: 'audio/sfx/reload.ogg' },
    ],
    sprites: [
      { id: 'fps_agent', fromDemo: 'aether-chronicles', fromSprite: 'kael', grade: { hue: 15, sat: 1.1, val: 1.0 } },
      { id: 'sec_drone_1', kenney2d: 'Space Shooter Redux/PNG/ufoRed.png', worldSize: [1.3, 1.3] },
      { id: 'sec_drone_2', kenney2d: 'Space Shooter Redux/PNG/ufoBlue.png', worldSize: [1.3, 1.3] },
      { id: 'sec_drone_3', fromDemo: 'aether-chronicles', fromSprite: 'sentinel', grade: { hue: -120, sat: 1.2, val: 1.0 } },
    ],
    zones: [
      {
        id: 'sector_seven',
        name: 'Neon Breach — Sector 7 Corridor',
        width: 14,
        height: 14,
        audioSrc: 'audio/music/breach_beat.ogg',
        atmosphere: {
          sunDirection: [0, 0.3, 0.9],
          sunColor: [0.32, 0.82, 1.0],
          sunIntensity: 0.34,
          skyAmbient: [0.12, 0.14, 0.28],
          groundAmbient: [0.06, 0.06, 0.12],
          fogColor: [0.04, 0.06, 0.14],
          fogDensity: 0.025,
          rimLightColor: [0.95, 0.28, 0.56],
          rimLightStrength: 0.55,
        },
        cells: grid(14, 14, (x, y) => {
          if (x === 0 || y === 0 || x === 13 || y === 13) return 'WALL';
          if ((x === 4 && y === 5) || (x === 9 && y === 5) || (x === 6 && y === 9)) return 'PILLAR';
          if (x === 7 && y === 2) return 'GEO_RED';
          return (x + y) % 2 === 0 ? 'PRECURSOR' : 'ECO_BLUE';
        }),
        heights: grid(14, 14, (x, y) => (x === 0 || y === 0 || x === 13 || y === 13 ? 2 : 0)),
        sprites: [
          { id: 'fps_agent', type: 'fps_agent', pos: [7, 11.2, 0], bindCamera: true, facing: 'N' },
          { id: 'sec_drone_1', type: 'sec_drone_1', pos: [4, 7, 0], facing: 'S' },
          { id: 'sec_drone_2', type: 'sec_drone_2', pos: [10, 7, 0], facing: 'S' },
          { id: 'sec_drone_3', type: 'sec_drone_3', pos: [7, 3.5, 0], facing: 'S' },
        ],
        lights: [
          { id: 'neon_n', pos: [7, 3, 2.8], color: [0.96, 0.25, 0.52], range: 13, intensity: 1.55 },
          { id: 'neon_s', pos: [7, 10, 2.8], color: [0.16, 0.86, 1.0], range: 13, intensity: 1.35 },
        ],
        objects: [
          { id: 'arch_n', type: 'corridor_detailed', pos: [7, 2, 0], scale: 1.3 },
          { id: 'arch_w', type: 'corridor_corner', pos: [2, 5, 0], scale: 1.2 },
          { id: 'arch_e', type: 'corridor_corner', pos: [12, 5, 0], scale: 1.2 },
          { id: 'blaster_pickup', type: 'blaster-a', pos: [7, 9.5, 0.5], scale: 1.4 },
        ],
      },
    ],
    modeName: 'fps',
    modeSetup: `-- Neon Breach — First-Person Shooter Mode
FPS = FPS or {
  yaw = 0, hp = 100, ammo = 12, maxAmmo = 12, fireCool = 0,
  drones = {
    { id = 'sec_drone_1', x = 4, y = 7, hp = 60, alive = true },
    { id = 'sec_drone_2', x = 10, y = 7, hp = 60, alive = true },
    { id = 'sec_drone_3', x = 7, y = 3.5, hp = 90, alive = true },
  }
}

function fps_remaining()
  local n = 0
  for _, d in ipairs(FPS.drones) do if d.alive then n = n + 1 end end
  return n
end

function fps_hud()
  pixos.ui.meter('hp', { label = 'Armor', value = FPS.hp, max = 100, color = '#22c55e' })
  pixos.ui.counter('ammo', { label = 'Pulse Cells', value = FPS.ammo, icon = '▮' })
  pixos.ui.counter('hostiles', { label = 'Hostiles', value = fps_remaining(), icon = '◎' })
  pixos.ui.panel('fps_reticle', {
    title = 'NEON BREACH FPS · [ + ]',
    lines = {
      '[W/S] Move  [A/D] Turn Yaw  [Q/E] Strafe  |  [Space/F] Fire  [R] Reload',
      fps_remaining() == 0 and 'SECTOR 7 CLEARED!' or 'Eliminate all Security Drones & the Sentinel Boss.'
    }
  })
end

pixos.register_mode('fps', {
  picker = false,
  setup = function()
    pixos.bind_camera('fps_agent')
    pixos.camera_set_angle(FPS.yaw, 9, 1.15, 0)
    pixos.set_bloom({ intensity = 0.55, threshold = 0.68 })
    pixos.play_bgm('audio/music/breach_beat.ogg', { volume = 0.52 })
    fps_hud()
    return {}
  end,
  teardown = function() end,
})
`,
    modeUpdate: `return function(time, params)
  if _pixos_locked() then return end
  local pos = pixos.get_sprite_pos('fps_agent')
  if not pos then return end
  local px, py = pos[1], pos[2]
  local dt = (pixos.get_dt_ms and pixos.get_dt_ms()) or 16.67
  if FPS.fireCool > 0 then FPS.fireCool = math.max(0, FPS.fireCool - dt) end

  if pixos.input_down('left') or pixos.input_down('a') then FPS.yaw = FPS.yaw - 2.4 end
  if pixos.input_down('right') or pixos.input_down('d') then FPS.yaw = FPS.yaw + 2.4 end
  pixos.camera_set_angle(FPS.yaw, 9, 1.15, 0)

  local rad = math.rad(FPS.yaw)
  local fx, fy = math.sin(rad), -math.cos(rad)
  local rx, ry = math.cos(rad), math.sin(rad)

  local mx, my = 0, 0
  if pixos.input_down('up') or pixos.input_down('w') then mx = mx + fx * 0.09; my = my + fy * 0.09 end
  if pixos.input_down('down') or pixos.input_down('s') then mx = mx - fx * 0.075; my = my - fy * 0.075 end
  if pixos.input_down('e') then mx = mx + rx * 0.08; my = my + ry * 0.08 end
  if pixos.input_down('q') then mx = mx - rx * 0.08; my = my - ry * 0.08 end
  if mx ~= 0 or my ~= 0 then pixos.move_sprite('fps_agent', mx, my) end

  if pixos.input_pressed('r') then
    FPS.ammo = FPS.maxAmmo; pixos.play_sfx('audio/sfx/reload.ogg')
    pixos.show_banner('RELOADED', '#22d3ee', 700); fps_hud()
  end

  if (pixos.input_pressed('space') or pixos.input_pressed('f')) and FPS.fireCool <= 0 then
    if FPS.ammo <= 0 then
      pixos.ui.toast('Out of Pulse Cells! Press [R] to reload.', { kind = 'warn', durationMs = 1100 })
      return
    end
    FPS.ammo = FPS.ammo - 1; FPS.fireCool = 190
    pixos.play_sfx('audio/sfx/blaster.ogg')
    pixos.play_pixel_vfx('vfx/muzzle_flash.pxfx', { targetId = 'fps_agent' })
    pixos.screen_shake(0.14, 90)

    for _, d in ipairs(FPS.drones) do
      if d.alive then
        local vx, vy = d.x - px, d.y - py
        local dist = math.sqrt(vx * vx + vy * vy)
        if dist > 0.1 and dist < 9.5 then
          local dot = (vx / dist) * fx + (vy / dist) * fy
          if dot > 0.86 then
            d.hp = math.max(0, d.hp - 30)
            pixos.play_pixel_vfx('impact', { targetId = d.id })
            pixos.show_damage_number(d.x, d.y, 30, { type = 'crit' })
            if d.hp <= 0 then
              d.alive = false; pixos.set_sprite_pos(d.id, -50, -50, 0)
              pixos.play_sfx('audio/sfx/drone_down.ogg')
              pixos.play_pixel_vfx('explosion', { targetId = d.id })
              if fps_remaining() == 0 then
                pixos.show_banner('SECTOR 7 CLEARED — BREACH SUCCESSFUL!', '#22d3ee', 2600)
              end
            end
            break
          end
        end
      end
    end
    fps_hud()
  end
end
`,
    extraFiles: {
      'vfx/muzzle_flash.pxfx': `; PixoFX (.pxfx) — FPS Blaster Muzzle Flash
FX "muzzle_flash"
CATEGORY combat
DURATION 0.22
SEED 117
PALETTE #ffffff #22d3ee #f43f5e

PHASE 0.00 1.00 front
  FLASH x=0 y=-8 r=7..1 col=0 glow=1
  RAYS  n=8 x=0 y=-8 len=16 squash=1 col=1 glow=1
`,
    },
  },
];
