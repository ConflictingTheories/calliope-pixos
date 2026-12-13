/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Game Mode Blueprints & Snippets
 * ---------------------------------------------------------------
 * Production-ready PixoScript blueprints and quick-insert snippets
 * aligned with traditional game development loops:
 *   Launch / Start Screen (.pxa Save & New Game) -> Level Exploration
 *   -> Battle / Tactics / Action / Platformer / Puzzle / Story / Movie
 */

export const LIFECYCLE_STAGES = [
  {
    key: 'setup',
    file: 'setup.pxs',
    title: '1. Setup (Runs Once on Enter)',
    summary:
      'Initialize _G mode state, position the camera, start BGM, show the Start Menu or HUD, and register input/selection handlers.',
    examples: 'Start Menu, camera angle, BGM, _G state defaults, load .pxa save check',
  },
  {
    key: 'update',
    file: 'update.pxs',
    title: '2. Update (Runs Every Frame)',
    summary:
      'Poll keyboard/gamepad/menu actions, move sprites, check random encounters, advance timers, and transition to other modes or zones.',
    examples: 'Menu choice dispatch, movement, combat turns, encounter rolls, pause toggle',
  },
  {
    key: 'teardown',
    file: 'teardown.pxs',
    title: '3. Teardown (Runs Once on Exit)',
    summary:
      'Clean up overlays, close active menus, disable temporary post-processing effects (DoF/bloom), and flush transient mode state.',
    examples: 'Close menus, clear tile highlights, disable focalShift, save checkpoint',
  },
];

export const MODE_BLUEPRINTS = [
  {
    id: 'title',
    name: 'title',
    category: 'Launch',
    label: 'Start Menu / Launch Screen',
    summary:
      'Traditional title screen over a live 3D background map with New Game, Continue (.pxa Save), Settings, and Credits.',
    setup: `-- Start Menu / Game Launch Screen (setup.pxs)
-- Runs once when the game boots into the Title zone.
_G.title = {
  orbitAngle = 0,
  hasSave = pixos.has_save and pixos.has_save(1) or false,
  menuOpen = true,
}

-- Frame the background showcase map with a gentle HD-2D tilt-shift lens
if pixos.apply_post_effect then
  pixos.apply_post_effect('focalShift', { uFocusY = 0.52, uFocusRange = 0.24, uBlurAmount = 1.1 })
end

-- Build traditional Start Menu choices (Continue appears when a .pxa save exists)
local choices = {}
if _G.title.hasSave then
  table.insert(choices, { id = 'continue', label = 'Continue Journey (.pxa Save)' })
end
table.insert(choices, { id = 'new_game', label = 'New Game' })
table.insert(choices, { id = 'settings', label = 'Settings' })
table.insert(choices, { id = 'credits', label = 'Credits' })

pixos.show_menu({
  id = 'title_menu',
  title = 'PRESS START',
  choices = choices,
  cancelable = false,
})
`,
    update: `-- Start Menu / Game Launch Screen (update.pxs)
-- Gently orbits the background scene and dispatches Start Menu selections.
return function(dt)
  if not _G.title then return end

  -- Subtle cinematic background camera drift
  _G.title.orbitAngle = (_G.title.orbitAngle or 0) + (dt or 0.016) * 0.12
  if pixos.camera_orbit then
    pixos.camera_orbit(_G.title.orbitAngle, 0.52)
  end

  local action = pixos.poll_menu_action and pixos.poll_menu_action() or nil
  if not action then return end

  if action == 'continue' then
    -- Restore player state, inventory, flags, and avatar from .pxa save slot 1
    if pixos.load_game then
      pixos.load_game(1)
    end
    pixos.set_mode('explore')
  elseif action == 'new_game' then
    -- Reset world flags, spawn default playable avatar, and enter the first zone
    if pixos.reset_state then pixos.reset_state() end
    if pixos.load_zone then
      pixos.load_zone('starting_village', { transition = 'fade', duration = 600 })
    end
    pixos.set_mode('explore')
  elseif action == 'settings' then
    pixos.show_toast('Settings: Adjust audio, display & controls in HUD menu.')
  elseif action == 'credits' then
    pixos.show_dialogue('PixoSpritz Studio', 'Crafted with PixoSpritz Engine.')
  end
end
`,
    teardown: `-- Start Menu Teardown (teardown.pxs)
-- Clean up title menu and restore sharp gameplay focus.
if pixos.close_menu then pixos.close_menu('title_menu') end
if pixos.disable_post_effect then pixos.disable_post_effect('focalShift') end
_G.title = nil
`,
  },
  {
    id: 'explore',
    name: 'explore',
    category: 'RPG',
    label: 'RPG Overworld / Exploration',
    summary:
      'Classic RPG exploration with movement, NPC dialogue, shops, portals, optional random encounters, and .pxa quick-save.',
    setup: `-- RPG Exploration Mode (setup.pxs)
_G.explore = {
  stepCounter = 0,
  encounterThreshold = 14,
  encountersEnabled = true,
  paused = false,
}

-- Lock camera gently onto the playable avatar
if pixos.camera_follow then
  pixos.camera_follow('avatar')
end
`,
    update: `-- RPG Exploration Mode (update.pxs)
return function(dt)
  if not _G.explore then return end

  -- Open Pause / Inventory / Save (.pxa) menu on Escape
  if pixos.key_just_pressed and pixos.key_just_pressed('Escape') then
    pixos.show_menu({
      id = 'pause_menu',
      title = 'PAUSED',
      choices = {
        { id = 'resume', label = 'Resume' },
        { id = 'save_pxa', label = 'Save Game (.pxa Slot 1)' },
        { id = 'title', label = 'Return to Title' },
      },
    })
  end

  local action = pixos.poll_menu_action and pixos.poll_menu_action() or nil
  if action == 'save_pxa' then
    if pixos.save_game then pixos.save_game(1) end
    pixos.show_toast('Saved avatar & world progress to Slot 1 (.pxa)')
  elseif action == 'title' then
    pixos.set_mode('title')
    return
  end

  -- Optional random encounter roll after walking steps in danger zones
  if _G.explore.encountersEnabled and pixos.avatar_stepped and pixos.avatar_stepped() then
    _G.explore.stepCounter = _G.explore.stepCounter + 1
    if _G.explore.stepCounter >= _G.explore.encounterThreshold then
      _G.explore.stepCounter = 0
      pixos.set_mode('battle', { returnZone = pixos.current_zone and pixos.current_zone() or nil })
    end
  end
end
`,
    teardown: `-- RPG Exploration Teardown (teardown.pxs)
if pixos.close_menu then pixos.close_menu('pause_menu') end
_G.explore = nil
`,
  },
  {
    id: 'battle',
    name: 'battle',
    category: 'Combat',
    label: 'Turn-Based RPG Battle',
    summary:
      'Menu-driven party vs enemy combat with Attack, Skill, Item, and Flee actions, VFX feedback, and victory return.',
    setup: `-- Turn-Based Battle Mode (setup.pxs)
_G.battle = {
  turn = 'player',
  enemyHp = 45,
  playerHp = 60,
  promptOpen = false,
}

pixos.show_toast('Battle Start!')
pixos.show_menu({
  id = 'battle_cmd',
  title = 'BATTLE COMMAND',
  choices = {
    { id = 'attack', label = 'Attack' },
    { id = 'skill', label = 'Magic / Skill' },
    { id = 'item', label = 'Use Potion' },
    { id = 'flee', label = 'Flee' },
  },
  cancelable = false,
})
`,
    update: `-- Turn-Based Battle Mode (update.pxs)
return function(dt)
  if not _G.battle then return end

  local action = pixos.poll_menu_action and pixos.poll_menu_action() or nil
  if not action then return end

  if action == 'attack' or action == 'skill' then
    local dmg = action == 'skill' and 22 or 14
    _G.battle.enemyHp = math.max(0, _G.battle.enemyHp - dmg)
    pixos.show_toast('Dealt ' .. tostring(dmg) .. ' damage! Enemy HP: ' .. tostring(_G.battle.enemyHp))
    if _G.battle.enemyHp <= 0 then
      pixos.show_toast('Victory!')
      pixos.set_mode('explore')
      return
    end
    -- Enemy counterattack
    _G.battle.playerHp = math.max(0, _G.battle.playerHp - 8)
    if _G.battle.playerHp <= 0 then
      pixos.show_toast('Defeated — returning to Title Screen')
      pixos.set_mode('title')
      return
    end
  elseif action == 'item' then
    _G.battle.playerHp = math.min(60, _G.battle.playerHp + 25)
    pixos.show_toast('Restored HP to ' .. tostring(_G.battle.playerHp))
  elseif action == 'flee' then
    pixos.show_toast('Escaped safely!')
    pixos.set_mode('explore')
  end
end
`,
    teardown: `-- Turn-Based Battle Teardown (teardown.pxs)
if pixos.close_menu then pixos.close_menu('battle_cmd') end
_G.battle = nil
`,
  },
  {
    id: 'tactics',
    name: 'tactics',
    category: 'Strategy',
    label: 'Tactics / Strategy Grid',
    summary:
      'Isometric grid tactics with cursor picking, move/attack range overlays, elevation advantage, and turn phases.',
    setup: `-- Tactics / Strategy Mode (setup.pxs)
_G.tactics = {
  phase = 'player',
  selectedUnit = nil,
  moveRange = 4,
}

pixos.show_toast('Player Phase — Select a unit or tile')
return {
  picker = true,
  onSelect = function(zone, row, cell, kind)
    if zone and zone.setTileOverlay then
      zone.setTileOverlay(3, { { x = cell, y = row } }, 255)
    end
    pixos.show_toast('Selected tile (' .. tostring(cell) .. ', ' .. tostring(row) .. ')')
    return true
  end,
}
`,
    update: `-- Tactics / Strategy Mode (update.pxs)
return function(dt)
  if not _G.tactics then return end
  if pixos.key_just_pressed and pixos.key_just_pressed('Tab') then
    _G.tactics.phase = _G.tactics.phase == 'player' and 'enemy' or 'player'
    pixos.show_toast(_G.tactics.phase == 'player' and 'Player Phase' or 'Enemy Phase')
  end
end
`,
    teardown: `-- Tactics / Strategy Teardown (teardown.pxs)
if zone and zone.clearTileOverlay then
  zone.clearTileOverlay(1)
  zone.clearTileOverlay(2)
  zone.clearTileOverlay(3)
end
_G.tactics = nil
`,
  },
  {
    id: 'action',
    name: 'action',
    category: 'Combat',
    label: 'Action / Hack-n-Slash',
    summary:
      'Real-time melee & dash combat with attack cooldowns, hit-stop VFX, and responsive dodge controls.',
    setup: `-- Action / Hack-n-Slash Mode (setup.pxs)
_G.action = {
  attackCooldown = 0,
  dashCooldown = 0,
  comboStep = 0,
}

if pixos.camera_follow then pixos.camera_follow('avatar') end
pixos.show_toast('Action Mode: [Space] Attack · [Shift] Dash')
`,
    update: `-- Action / Hack-n-Slash Mode (update.pxs)
return function(dt)
  if not _G.action then return end
  local step = dt or 0.016
  _G.action.attackCooldown = math.max(0, _G.action.attackCooldown - step)
  _G.action.dashCooldown = math.max(0, _G.action.dashCooldown - step)

  if pixos.key_just_pressed and pixos.key_just_pressed('Space') and _G.action.attackCooldown <= 0 then
    _G.action.comboStep = (_G.action.comboStep % 3) + 1
    _G.action.attackCooldown = 0.28
    if pixos.camera_shake then pixos.camera_shake(0.15, 120) end
    pixos.show_toast('Slash Combo #' .. tostring(_G.action.comboStep))
  end

  if pixos.key_just_pressed and pixos.key_just_pressed('Shift') and _G.action.dashCooldown <= 0 then
    _G.action.dashCooldown = 0.65
    pixos.show_toast('Dash!')
  end
end
`,
    teardown: `-- Action Mode Teardown (teardown.pxs)
_G.action = nil
`,
  },
  {
    id: 'platformer',
    name: 'platformer',
    category: 'Arcade',
    label: '2.5D Platformer',
    summary:
      'Jump physics, gravity, coyote time, elevated walkways/overpasses, and ladder climbing.',
    setup: `-- 2.5D Platformer Mode (setup.pxs)
_G.platformer = {
  vz = 0,
  gravity = -24,
  jumpSpeed = 10.5,
  grounded = true,
  coyoteTimer = 0,
}

if pixos.camera_follow then pixos.camera_follow('avatar') end
pixos.show_toast('Platformer Mode: Move + [Space] Jump')
`,
    update: `-- 2.5D Platformer Mode (update.pxs)
return function(dt)
  if not _G.platformer then return end
  local step = dt or 0.016
  local p = _G.platformer

  if p.grounded then
    p.coyoteTimer = 0.12
  else
    p.coyoteTimer = math.max(0, p.coyoteTimer - step)
  end

  if pixos.key_just_pressed and pixos.key_just_pressed('Space') and p.coyoteTimer > 0 then
    p.vz = p.jumpSpeed
    p.grounded = false
    p.coyoteTimer = 0
  end

  if not p.grounded then
    p.vz = p.vz + p.gravity * step
    if p.vz < -18 then p.vz = -18 end
  end
end
`,
    teardown: `-- Platformer Mode Teardown (teardown.pxs)
_G.platformer = nil
`,
  },
  {
    id: 'puzzle',
    name: 'puzzle',
    category: 'Puzzle',
    label: 'Grid Puzzle / Switches',
    summary:
      'Turn-stepped puzzle logic with move counter, reset key [R], and win-condition portal unlock.',
    setup: `-- Grid Puzzle Mode (setup.pxs)
_G.puzzle = {
  moves = 0,
  solved = false,
}

pixos.show_toast('Puzzle Mode: Solve the room · [R] Reset')
`,
    update: `-- Grid Puzzle Mode (update.pxs)
return function(dt)
  if not _G.puzzle or _G.puzzle.solved then return end
  if pixos.key_just_pressed and pixos.key_just_pressed('KeyR') then
    _G.puzzle.moves = 0
    pixos.show_toast('Puzzle reset!')
  end
end
`,
    teardown: `-- Puzzle Mode Teardown (teardown.pxs)
_G.puzzle = nil
`,
  },
  {
    id: 'visual-novel',
    name: 'visual-novel',
    category: 'Story',
    label: 'Visual Novel / Interactive Story',
    summary:
      'Dialogue-first storytelling with portraits, branching player choices, story flags, and scene jumps.',
    setup: `-- Visual Novel / Story Mode (setup.pxs)
_G.story = {
  chapter = 1,
  beat = 1,
}

if pixos.apply_post_effect then
  pixos.apply_post_effect('focalShift', { uFocusY = 0.45, uFocusRange = 0.25, uBlurAmount = 1.4 })
end

pixos.show_dialogue('Narrator', 'The lanterns flicker across the courtyard. What do you do?')
pixos.show_menu({
  id = 'vn_choice',
  title = 'CHOOSE YOUR PATH',
  choices = {
    { id = 'investigate', label = 'Investigate the glowing shrine' },
    { id = 'talk', label = 'Speak with the keeper' },
  },
})
`,
    update: `-- Visual Novel / Story Mode (update.pxs)
return function(dt)
  if not _G.story then return end
  local choice = pixos.poll_menu_action and pixos.poll_menu_action() or nil
  if choice == 'investigate' then
    if pixos.set_flag then pixos.set_flag('visited_shrine', true) end
    pixos.show_dialogue('Narrator', 'A hidden staircase reveals itself beneath the stone.')
  elseif choice == 'talk' then
    pixos.show_dialogue('Keeper', 'Welcome, traveler. Take this key before dusk.')
  end
end
`,
    teardown: `-- Visual Novel Teardown (teardown.pxs)
if pixos.close_menu then pixos.close_menu('vn_choice') end
if pixos.disable_post_effect then pixos.disable_post_effect('focalShift') end
_G.story = nil
`,
  },
  {
    id: 'movie',
    name: 'movie',
    category: 'Cinema',
    label: 'Autoplay Movie / Cutscene Reel',
    summary:
      'Hands-free scripted cinema mode that autoplays a sequence of .pxc cutscenes and returns to the Title Screen.',
    setup: `-- Autoplay Movie / Cutscene Reel (setup.pxs)
_G.movie = {
  playlist = { 'cutscenes/intro.pxc' },
  index = 1,
  playing = false,
}

if pixos.apply_post_effect then
  pixos.apply_post_effect('vignette', { uIntensity = 0.35, uSoftness = 0.65 })
end
`,
    update: `-- Autoplay Movie / Cutscene Reel (update.pxs)
return function(dt)
  if not _G.movie then return end
  if not _G.movie.playing then
    local nextScene = _G.movie.playlist[_G.movie.index]
    if not nextScene then
      pixos.set_mode('title')
      return
    end
    _G.movie.playing = true
    _G.movie.index = _G.movie.index + 1
    if pixos.play_cutscene then
      pixos.play_cutscene(nextScene)
    end
    _G.movie.playing = false
  end
end
`,
    teardown: `-- Autoplay Movie Teardown (teardown.pxs)
if pixos.disable_post_effect then pixos.disable_post_effect('vignette') end
_G.movie = nil
`,
  },
];

export const MODE_SNIPPETS = [
  {
    id: 'load_pxa_save',
    label: '+ Load .pxa Save',
    target: 'update',
    code: `\n-- Load player progress & avatar from .pxa save slot 1\nif pixos.has_save and pixos.has_save(1) then\n  pixos.load_game(1)\n  pixos.set_mode('explore')\nend\n`,
  },
  {
    id: 'save_pxa_save',
    label: '+ Save .pxa Slot',
    target: 'update',
    code: `\n-- Save current avatar, inventory & flags to .pxa slot 1\nif pixos.save_game then\n  pixos.save_game(1)\n  pixos.show_toast('Saved to Slot 1 (.pxa)')\nend\n`,
  },
  {
    id: 'play_cutscene',
    label: '+ Play Cutscene (.pxc)',
    target: 'setup',
    code: `\n-- Trigger a SpritzCut (.pxc) cutscene\nif pixos.play_cutscene then\n  pixos.play_cutscene('cutscenes/intro.pxc')\nend\n`,
  },
  {
    id: 'focal_dof',
    label: '+ HD-2D Tilt-Shift DoF',
    target: 'setup',
    code: `\n-- Enable HD-2D lens focal shifting (depth of field)\nif pixos.apply_post_effect then\n  pixos.apply_post_effect('focalShift', { uFocusY = 0.5, uFocusRange = 0.22, uBlurAmount = 1.5, uBokehBoost = 0.45 })\nend\n`,
  },
  {
    id: 'random_encounter',
    label: '+ Random Encounter',
    target: 'update',
    code: `\n-- Roll for random encounter every step\nif pixos.avatar_stepped and pixos.avatar_stepped() and math.random() < 0.08 then\n  pixos.set_mode('battle')\nend\n`,
  },
];
