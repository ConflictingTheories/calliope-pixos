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
      'Register mode handlers via pixos.register_mode(), initialize _G state, position the camera, start BGM, and show the Start Menu or HUD.',
    examples:
      'pixos.register_mode, Start Menu, camera angle, BGM, _G state defaults, .pxa save load',
  },
  {
    key: 'update',
    file: 'update.pxs',
    title: '2. Update (Runs Every Frame)',
    summary:
      'Return function(time, params) to poll keyboard/gamepad/menu actions, move sprites, check random encounters, advance timers, and transition modes or zones.',
    examples: 'Menu choice dispatch, movement, combat turns, encounter rolls, pause toggle',
  },
  {
    key: 'teardown',
    file: 'teardown.pxs',
    title: '3. Teardown (Runs Once on Exit)',
    summary:
      'Clean up overlays, hide active menus, disable temporary post-processing effects (DoF/vignette), and flush transient mode state.',
    examples: 'Hide menus, clear tile highlights, disable focalShift, save checkpoint',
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
-- Registers the 'title' mode lifecycle and opens the Start Menu over a live showcase zone.
pixos.register_mode('title', {
  setup = function()
    _G.title = {
      lastTime = nil,
      menuOpen = true,
    }

    -- Frame the background showcase map with a gentle 2.5HD tilt-shift lens
    pixos.set_focal_shift({ focusY = 0.52, focusRange = 0.24, blurAmount = 1.1 })

    -- Build traditional Start Menu choices (Continue loads .pxa save slot 1)
    local choices = {
      { id = 'continue', label = 'Continue Journey (.pxa Save)' },
      { id = 'new_game', label = 'New Game' },
      { id = 'settings', label = 'Settings' },
      { id = 'credits', label = 'Credits' },
    }

    pixos.ui.menu('title_menu', {
      title = 'PRESS START',
      items = choices,
    })
  end,
})
`,
    update: `-- Start Menu / Game Launch Screen (update.pxs)
-- Gently orbits the background scene and dispatches Start Menu selections.
return function(time, params)
  if not _G.title then return end

  local dt = 0.016
  if _G.title.lastTime and time then
    dt = math.min(0.05, math.max(0, time - _G.title.lastTime))
  end
  _G.title.lastTime = time

  -- Subtle cinematic background camera drift (incremental delta yaw/pitch)
  pixos.camera_orbit(dt * 0.15, 0)

  local action = pixos.ui.consume_menu('title_menu')
  if not action then return end

  if action == 'continue' then
    -- Restore player state, inventory, flags, and avatar from .pxa save slot 1
    pixos.load(1)
    pixos.set_mode('explore')
  elseif action == 'new_game' then
    -- Initialize fresh journey flags and transition to the starting zone
    pixos.set_flag('started_new_game', true)
    pixos.transition_zone('starting_village', 'fade', 600)
    pixos.set_mode('explore')
  elseif action == 'settings' then
    pixos.toast('Settings: Adjust audio, display & controls in HUD menu.')
  elseif action == 'credits' then
    pixos.show_dialogue('PixoSpritz Studio', 'Crafted with PixoSpritz Engine.')
  end
end
`,
    teardown: `-- Start Menu Teardown (teardown.pxs)
-- Clean up title menu and restore sharp gameplay focus.
pixos.ui.hide_menu('title_menu')
pixos.disable_post_effect('focalShift')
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
pixos.register_mode('explore', {
  setup = function()
    _G.explore = {
      stepCounter = 0,
      encounterThreshold = 14,
      encountersEnabled = true,
      lastPos = pixos.get_sprite_pos('avatar'),
      paused = false,
    }

    -- Lock camera gently onto the playable avatar
    pixos.bind_camera('avatar')
  end,
})
`,
    update: `-- RPG Exploration Mode (update.pxs)
return function(time, params)
  if not _G.explore then return end

  -- Open Pause / Inventory / Save (.pxa) menu on Escape
  if pixos.input_pressed('Escape') then
    pixos.ui.menu('pause_menu', {
      title = 'PAUSED',
      items = {
        { id = 'resume', label = 'Resume' },
        { id = 'save_pxa', label = 'Save Game (.pxa Slot 1)' },
        { id = 'title', label = 'Return to Title' },
      },
    })
  end

  local action = pixos.ui.consume_menu('pause_menu')
  if action == 'resume' then
    pixos.ui.hide_menu('pause_menu')
  elseif action == 'save_pxa' then
    pixos.save(1, 'Slot 1')
    pixos.toast('Saved avatar & world progress to Slot 1 (.pxa)')
  elseif action == 'title' then
    pixos.set_mode('title')
    return
  end

  -- Optional random encounter roll when avatar moves to a new position
  if _G.explore.encountersEnabled then
    local pos = pixos.get_sprite_pos('avatar')
    local prev = _G.explore.lastPos
    if pos and prev and (math.abs((pos[1] or 0) - (prev[1] or 0)) >= 1 or math.abs((pos[2] or 0) - (prev[2] or 0)) >= 1) then
      _G.explore.lastPos = pos
      _G.explore.stepCounter = _G.explore.stepCounter + 1
      if _G.explore.stepCounter >= _G.explore.encounterThreshold then
        _G.explore.stepCounter = 0
        local zone = pixos.get_zone()
        pixos.set_mode('battle', { returnZone = zone and zone.id or nil })
      end
    elseif pos and not prev then
      _G.explore.lastPos = pos
    end
  end
end
`,
    teardown: `-- RPG Exploration Teardown (teardown.pxs)
pixos.ui.hide_menu('pause_menu')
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
pixos.register_mode('battle', {
  setup = function()
    _G.battle = {
      turn = 'player',
      enemyHp = 45,
      playerHp = 60,
      promptOpen = false,
    }

    pixos.toast('Battle Start!')
    pixos.ui.menu('battle_cmd', {
      title = 'BATTLE COMMAND',
      items = {
        { id = 'attack', label = 'Attack' },
        { id = 'skill', label = 'Magic / Skill' },
        { id = 'item', label = 'Use Potion' },
        { id = 'flee', label = 'Flee' },
      },
    })
  end,
})
`,
    update: `-- Turn-Based Battle Mode (update.pxs)
return function(time, params)
  if not _G.battle then return end

  local action = pixos.ui.consume_menu('battle_cmd')
  if not action then return end

  if action == 'attack' or action == 'skill' then
    local dmg = action == 'skill' and 22 or 14
    _G.battle.enemyHp = math.max(0, _G.battle.enemyHp - dmg)
    pixos.toast('Dealt ' .. tostring(dmg) .. ' damage! Enemy HP: ' .. tostring(_G.battle.enemyHp))
    if _G.battle.enemyHp <= 0 then
      pixos.toast('Victory!')
      pixos.set_mode('explore')
      return
    end
    -- Enemy counterattack
    _G.battle.playerHp = math.max(0, _G.battle.playerHp - 8)
    if _G.battle.playerHp <= 0 then
      pixos.toast('Defeated — returning to Title Screen')
      pixos.set_mode('title')
      return
    end
  elseif action == 'item' then
    _G.battle.playerHp = math.min(60, _G.battle.playerHp + 25)
    pixos.toast('Restored HP to ' .. tostring(_G.battle.playerHp))
  elseif action == 'flee' then
    pixos.toast('Escaped safely!')
    pixos.set_mode('explore')
  end
end
`,
    teardown: `-- Turn-Based Battle Teardown (teardown.pxs)
pixos.ui.hide_menu('battle_cmd')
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
pixos.register_mode('tactics', {
  picker = true,
  setup = function()
    _G.tactics = {
      phase = 'player',
      selectedUnit = nil,
      moveRange = 4,
    }
    pixos.toast('Player Phase — Select a unit or tile')
  end,
  onSelect = function(zone, row, cell, kind)
    pixos.clear_tile_highlights()
    pixos.highlight_tile(cell, row, 'move')
    pixos.toast('Selected tile (' .. tostring(cell) .. ', ' .. tostring(row) .. ')')
    return true
  end,
})
`,
    update: `-- Tactics / Strategy Mode (update.pxs)
return function(time, params)
  if not _G.tactics then return end
  if pixos.input_pressed('Tab') then
    _G.tactics.phase = _G.tactics.phase == 'player' and 'enemy' or 'player'
    pixos.toast(_G.tactics.phase == 'player' and 'Player Phase' or 'Enemy Phase')
  end
end
`,
    teardown: `-- Tactics / Strategy Teardown (teardown.pxs)
pixos.clear_tile_highlights()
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
pixos.register_mode('action', {
  setup = function()
    _G.action = {
      lastTime = nil,
      attackCooldown = 0,
      dashCooldown = 0,
      comboStep = 0,
    }

    pixos.bind_camera('avatar')
    pixos.toast('Action Mode: [Space] Attack · [Shift] Dash')
  end,
})
`,
    update: `-- Action / Hack-n-Slash Mode (update.pxs)
return function(time, params)
  if not _G.action then return end
  local step = 0.016
  if _G.action.lastTime and time then
    step = math.min(0.05, math.max(0, time - _G.action.lastTime))
  end
  _G.action.lastTime = time

  _G.action.attackCooldown = math.max(0, _G.action.attackCooldown - step)
  _G.action.dashCooldown = math.max(0, _G.action.dashCooldown - step)

  if pixos.input_pressed('Space') and _G.action.attackCooldown <= 0 then
    _G.action.comboStep = (_G.action.comboStep % 3) + 1
    _G.action.attackCooldown = 0.28
    pixos.screen_shake(0.15, 120)
    pixos.toast('Slash Combo #' .. tostring(_G.action.comboStep))
  end

  if pixos.input_pressed('Shift') and _G.action.dashCooldown <= 0 then
    _G.action.dashCooldown = 0.65
    pixos.toast('Dash!')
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
    label: '2.5HD Platformer',
    summary:
      'Jump physics, gravity, coyote time, elevated walkways/overpasses, and ladder climbing.',
    setup: `-- 2.5HD Platformer Mode (setup.pxs)
pixos.register_mode('platformer', {
  setup = function()
    _G.platformer = {
      lastTime = nil,
      vz = 0,
      gravity = -24,
      jumpSpeed = 10.5,
      grounded = true,
      coyoteTimer = 0,
    }

    pixos.bind_camera('avatar')
    pixos.toast('Platformer Mode: Move + [Space] Jump')
  end,
})
`,
    update: `-- 2.5HD Platformer Mode (update.pxs)
return function(time, params)
  if not _G.platformer then return end
  local p = _G.platformer
  local step = 0.016
  if p.lastTime and time then
    step = math.min(0.05, math.max(0, time - p.lastTime))
  end
  p.lastTime = time

  if p.grounded then
    p.coyoteTimer = 0.12
  else
    p.coyoteTimer = math.max(0, p.coyoteTimer - step)
  end

  if pixos.input_pressed('Space') and p.coyoteTimer > 0 then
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
pixos.register_mode('puzzle', {
  setup = function()
    _G.puzzle = {
      moves = 0,
      solved = false,
    }

    pixos.toast('Puzzle Mode: Solve the room · [R] Reset')
  end,
})
`,
    update: `-- Grid Puzzle Mode (update.pxs)
return function(time, params)
  if not _G.puzzle or _G.puzzle.solved then return end
  if pixos.input_pressed('KeyR') then
    _G.puzzle.moves = 0
    pixos.toast('Puzzle reset!')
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
pixos.register_mode('visual-novel', {
  setup = function()
    _G.story = {
      chapter = 1,
      beat = 1,
    }

    pixos.set_focal_shift({ focusY = 0.45, focusRange = 0.25, blurAmount = 1.4 })
    pixos.show_dialogue('Narrator', 'The lanterns flicker across the courtyard. What do you do?')
    pixos.ui.menu('vn_choice', {
      title = 'CHOOSE YOUR PATH',
      items = {
        { id = 'investigate', label = 'Investigate the glowing shrine' },
        { id = 'talk', label = 'Speak with the keeper' },
      },
    })
  end,
})
`,
    update: `-- Visual Novel / Story Mode (update.pxs)
return function(time, params)
  if not _G.story then return end
  local choice = pixos.ui.consume_menu('vn_choice')
  if choice == 'investigate' then
    pixos.set_flag('visited_shrine', true)
    pixos.show_dialogue('Narrator', 'A hidden staircase reveals itself beneath the stone.')
  elseif choice == 'talk' then
    pixos.show_dialogue('Keeper', 'Welcome, traveler. Take this key before dusk.')
  end
end
`,
    teardown: `-- Visual Novel Teardown (teardown.pxs)
pixos.ui.hide_menu('vn_choice')
pixos.disable_post_effect('focalShift')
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
pixos.register_mode('movie', {
  setup = function()
    _G.movie = {
      playlist = { 'cutscenes/intro.pxc' },
      index = 1,
      playing = false,
    }

    pixos.set_post_effect('vignette', { uIntensity = 0.35, uSoftness = 0.65 })
  end,
})
`,
    update: `-- Autoplay Movie / Cutscene Reel (update.pxs)
return function(time, params)
  if not _G.movie then return end
  if not _G.movie.playing then
    local nextScene = _G.movie.playlist[_G.movie.index]
    if not nextScene then
      pixos.set_mode('title')
      return
    end
    _G.movie.playing = true
    _G.movie.index = _G.movie.index + 1
    pixos.play_cutscene(nextScene)
    _G.movie.playing = false
  end
end
`,
    teardown: `-- Autoplay Movie Teardown (teardown.pxs)
pixos.disable_post_effect('vignette')
_G.movie = nil
`,
  },
];

export const MODE_SNIPPETS = [
  {
    id: 'load_pxa_save',
    label: '+ Load .pxa Save',
    target: 'update',
    code: `\n-- Load player progress & avatar from .pxa save slot 1\nif pixos.load(1) then\n  pixos.set_mode('explore')\nend\n`,
  },
  {
    id: 'save_pxa_save',
    label: '+ Save .pxa Slot',
    target: 'update',
    code: `\n-- Save current avatar, inventory & flags to .pxa slot 1\npixos.save(1, 'Slot 1')\npixos.toast('Saved to Slot 1 (.pxa)')\n`,
  },
  {
    id: 'play_cutscene',
    label: '+ Play Cutscene (.pxc)',
    target: 'setup',
    code: `\n-- Trigger a SpritzCut (.pxc) cutscene\npixos.play_cutscene('cutscenes/intro.pxc')\n`,
  },
  {
    id: 'focal_dof',
    label: '+ 2.5HD Tilt-Shift DoF',
    target: 'setup',
    code: `\n-- Enable 2.5HD lens focal shifting (depth of field)\npixos.set_focal_shift({ focusY = 0.5, focusRange = 0.22, blurAmount = 1.5, bokehBoost = 0.45 })\n`,
  },
  {
    id: 'random_encounter',
    label: '+ Random Encounter',
    target: 'update',
    code: `\n-- Roll for random encounter when avatar changes position\nlocal pos = pixos.get_sprite_pos('avatar')\nif pos and _G.lastEncounterPos and (math.abs((pos[1] or 0) - (_G.lastEncounterPos[1] or 0)) >= 1 or math.abs((pos[2] or 0) - (_G.lastEncounterPos[2] or 0)) >= 1) then\n  _G.lastEncounterPos = pos\n  if math.random() < 0.08 then\n    pixos.set_mode('battle')\n  end\nelseif pos and not _G.lastEncounterPos then\n  _G.lastEncounterPos = pos\nend\n`,
  },
];
