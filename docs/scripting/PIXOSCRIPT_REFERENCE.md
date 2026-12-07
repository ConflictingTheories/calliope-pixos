# PixoScript Reference

PixoScript is a Lua-like scripting language for PixoSpritz games. Scripts run in a sandbox with explicit capabilities.

## Modes

Each game mode supports up to three lifecycle scripts:

- **setup.pxs** — Runs once when the mode starts
- **update.pxs** — Runs every frame
- **teardown.pxs** _(optional)_ — Runs when transitioning out of the mode

```lua
-- setup.pxs
local world = pixos.get_world()
pixos.log('Mode started!')

-- update.pxs
return function(time, params)
  -- Runs every frame
  -- time: seconds since mode started
  -- params: mode-specific data
end
```

## World

```lua
local world = pixos.get_world()

-- Get the avatar (player)
local avatar = world.avatarManager.avatar

-- Get a zone/map
local zone = world.getZone('village-hub')

-- Find objects
local chest = world.behaviorManager  -- (use via object references)
```

## Avatar

```lua
local avatar = pixos.get_world().avatarManager.avatar

-- Position (array: [x, y, z])
avatar.pos[1]  -- x
avatar.pos[2]  -- y

-- Move
avatar.pos[1] = avatar.pos[1] + 1

-- Facing: 'Up', 'Down', 'Left', 'Right'
avatar.facing = 'Up'

-- Inventory (persists across maps)
table.insert(avatar.inventory, 'sword')

-- Flags (persists)
avatar._manager.state.flags['met_elder'] = true
```

## Input

```lua
-- Check if key is held
if pixos.input_down('w') then
  -- Move up
end

-- Check if key was just pressed
if pixos.input_pressed('e') then
  -- Interact
end

-- Keys: 'w', 'a', 's', 'd', 'up', 'down', 'left', 'right',
--        'space', 'enter', 'escape', 'e', 'tab'
```

## UI

```lua
-- Show a message
pixos.show_message('Hello!')

-- Show a dialog with prompt and options
local choice = pixos.show_choice('Elder: What do you want?', {'Buy sword', 'Leave'})
-- choice is the selected option index (1 or 2), or nil if cancelled

-- Show damage number at tile (x, y)
pixos.show_damage_number(5, 5, 8)

-- Add item to inventory
pixos.add_inventory('potion')

-- Set master volume (0.0 - 1.0) and move a sprite
pixos.set_volume(0.8)
pixos.move_sprite('hero', { 6, 4, 0 }, true)

-- Log to console
pixos.log('Something happened')
```

## Modes

```lua
-- Switch to another mode
pixos.switch_mode('battle')

-- Load a different map
pixos.load_map('dungeon-entrance')
```

## Camera

```lua
local world = pixos.get_world()
local hero = world.spriteDict['hero']
if hero then
  pixos.bind_camera(hero)
end
```

## HUD

```lua
-- Show a HUD layout
pixos.show_hud('battle')
pixos.show_hud('hub')
```

## HD-2D Tactical Camera, Combat HUD & Tactics API

```lua
-- HD-2D Tactical Camera
pixos.camera_hd2d_preset()
pixos.camera_snap_yaw(90)          -- ±90° isometric quadrant snap
pixos.camera_cycle_pitch()         -- Tactical / High / Dramatic pitch
pixos.camera_push_cutaway({ target = { 5, 5, 0 }, distance = 10, pitch = 24, durationMs = 350 })
pixos.camera_pop_cutaway(300)
pixos.screen_shake(0.35, 250)      -- intensity, duration in ms
pixos.hit_stop(120)
pixos.set_time_scale(0.35, 400)

-- Sprite v2, Lift/Throw & Tactical Overlays
pixos.play_sprite_anim("hero", "attack")
pixos.lift_unit("hero", "ally")
pixos.throw_unit("hero", 7, 5, { arcHeight = 2.5 })
pixos.set_tile_overlay(1, { { x = 4, y = 4 } }, 255)
pixos.clear_tile_overlay(1)

-- Geo Chains & Procedural Item World
local chain = pixos.resolve_geo_chain("geo_red", 5, 5)
local effects = pixos.get_geo_effects_at(5, 5)
pixos.build_procedural_zone("bonus_floor_1", { cells = cells, heights = heights, bounds = { 0, 0, 12, 12 } })

-- Combat HUD & AudioSystem
pixos.show_damage_number(5, 5, 9999, { type = "crit" })
pixos.show_combo(4, "GEO CHAIN")
pixos.show_banner("PLAYER TURN", "#3b82f6", 1400)
pixos.show_action_menu({ unit = "hero", items = { "Move", "Attack", "Lift", "Throw" } })
pixos.play_music("audio/battle.mp3", { loopStart = 0, loopEnd = 32 })
pixos.crossfade_music("audio/village.mp3")
```

## Complete Example: Simple NPC Dialogue

```lua
-- npc_talk.pxs (attached to onInteract hook)
return function(ctx)
  local met = ctx.obj._manager.state.flags['met_elder']
  if not met then
    pixos.show_message('Elder: Hello, traveler! Take this potion.')
    pixos.add_inventory('potion')
    ctx.obj._manager.state.flags['met_elder'] = true
  else
    pixos.show_message('Elder: Good luck on your journey!')
  end
end
```

## Sandbox Restrictions

PixoScript cannot:

- Access the network
- Read/write arbitrary files
- Execute shell commands
- Access browser DOM directly

All capabilities must be granted explicitly via the `pixos.*` API.
