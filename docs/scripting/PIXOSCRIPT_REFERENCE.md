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

## 2.5HD Tactical Camera, Combat HUD & Tactics API

```lua
-- 2.5HD Tactical Camera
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

## Complete `pixos.*` API Reference

The following bindings are exposed to PixoScript runtimes via `PixoScriptLibrary` and match Studio autocomplete (`packages/editor/src/shared/pixoscript-language.js`).

### Audio

| Function                                                                   | Description                                                               |
| :------------------------------------------------------------------------- | :------------------------------------------------------------------------ |
| `pixos.crossfade_music(src: string, opts?: table)`                         | Crossfades smoothly to a new BGM track via AudioSystem.                   |
| `pixos.play_bgm(track: string, opts?: table)`                              | Starts or crossfades background music.                                    |
| `pixos.play_music(name: string, loop?: boolean, volume?: number)`          | Plays background music.                                                   |
| `pixos.play_sfx(name: string, opts?: table)`                               | Plays a one-shot sound effect.                                            |
| `pixos.play_sound(name: string, loop?: boolean, volume?: number)`          | Plays a sound effect.                                                     |
| `pixos.play_stems(stems: table, opts?: table)`                             | Starts synchronized multi-stem adaptive music playback.                   |
| `pixos.register_track_meta(url: string, meta: table)`                      | Registers BPM, loop points, or display metadata for an audio track URL.   |
| `pixos.set_stem_weight(stemName: string, weight: number, fadeMs?: number)` | Adjusts the mix weight (0.0-1.0) of an adaptive music stem.               |
| `pixos.set_volume(level: number)`                                          | Sets the master volume.                                                   |
| `pixos.stop_audio(name?: string)`                                          | Stops a specific audio track or all audio if name omitted.                |
| `pixos.stop_bgm()`                                                         | Stops the currently playing background music track (alias of stop_music). |
| `pixos.stop_music()`                                                       | Stops the background music.                                               |
| `pixos.stop_stems(fadeMs?: number)`                                        | Stops all active adaptive music stems.                                    |

### BYOC

| Function                                                       | Description                                                                   |
| :------------------------------------------------------------- | :---------------------------------------------------------------------------- |
| `pixos.apply_byoc_avatar()`                                    | Applies the loaded BYOC avatar appearance and stats to the configured target. |
| `pixos.clear_byoc_avatar()`                                    | Clears the active BYOC avatar override and restores the default protagonist.  |
| `pixos.commit_byoc_save(saveStateTbl?: table, ctxTbl?: table)` | Commits world progression back into the player local .pxa BYOC avatar.        |
| `pixos.get_byoc_avatar()`                                      | Returns the active Bring-Your-Own-Character (.pxa) avatar projection, or nil. |
| `pixos.is_byoc_active()`                                       | Returns true when a local .pxa BYOC avatar is currently active in the world.  |

### Camera

| Function                                                                                           | Description                                                                                          |
| :------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------- |
| `pixos.bind_camera(spriteId: string, opts?: table)`                                                | Binds the camera to smoothly follow a sprite (pass opts = { snap = true, lerp = 0.2 } to customize). |
| `pixos.camera_cycle_pitch()`                                                                       | Cycles through tactical, high-elevation, and dramatic camera pitch presets.                          |
| `pixos.camera_focus(target: string \| table, opts?: table)`                                        | Smoothly focuses the camera on a sprite ID or {x, y, z} coordinate.                                  |
| `pixos.camera_hd2d_preset()`                                                                       | Configures the camera with the 2.5HD diorama projection (FOV 26°, dist 26).                          |
| `pixos.camera_move_relative(dx: number, dy: number, dz?: number)`                                  | Moves the camera relative to its current position.                                                   |
| `pixos.camera_orbit(dYaw?: number, dPitch?: number)`                                               | Orbits the camera by delta yaw and pitch angles in degrees.                                          |
| `pixos.camera_pan(dx?: number, dy?: number)`                                                       | Pans the camera focus target by screen-relative (dx, dy) offsets.                                    |
| `pixos.camera_pop_cutaway(durationMs?: number)`                                                    | Restores the previous tactical camera from the cutaway stack.                                        |
| `pixos.camera_push_cutaway(opts: table)`                                                           | Pushes a temporary cinematic cutaway camera onto the camera stack.                                   |
| `pixos.camera_reset(durationMs?: number)`                                                          | Clears active cutaways/orbit mode and restores the camera to its default angle and bound target.     |
| `pixos.camera_restore(snapshot: table, opts?: table)`                                              | Restores a previously captured camera snapshot.                                                      |
| `pixos.camera_set_angle(yawDeg: number, pitchDeg: number, distance?: number, durationMs?: number)` | Sets explicit camera yaw, pitch (5°-82°), and optional distance.                                     |
| `pixos.camera_set_mode(mode: string)`                                                              | Sets camera control mode ("fixed", "follow", "free", "scripted").                                    |
| `pixos.camera_snap_yaw(deltaDeg: number)`                                                          | Smoothly rotates tactical camera yaw by ±90° across 4 isometric quadrants.                           |
| `pixos.camera_snapshot()`                                                                          | Captures a snapshot of the current camera state and binding for later restoration.                   |
| `pixos.camera_zoom(delta?: number)`                                                                | Adjusts camera zoom distance by a relative delta.                                                    |
| `pixos.focus_camera(target: table, mode: string, speed?: number)`                                  | Focuses camera on a specific target with a mode (default, follow, topdown, isometric, fps).          |
| `pixos.get_camera_state()`                                                                         | Returns a table with current camera target, position, yaw, pitch, distance, and direction.           |
| `pixos.get_camera_target()`                                                                        | Returns the ID of the sprite the camera is currently bound to, or nil.                               |
| `pixos.get_camera_vector()`                                                                        | Returns the current camera forward/orientation vector.                                               |
| `pixos.get_camera_yaw()`                                                                           | Returns the current effective camera yaw angle in degrees.                                           |
| `pixos.look_at(position: table, target: table, up: table)`                                         | Sets camera view matrix.                                                                             |
| `pixos.pan_camera(from: table, to: table, duration: number)`                                       | Smoothly pans camera between two positions.                                                          |
| `pixos.pitch(direction: string, radians?: number)`                                                 | Pitches the camera CW or CCW by the given angle in radians.                                          |
| `pixos.set_camera()`                                                                               | Resets the camera to default position.                                                               |
| `pixos.tilt(direction: string, radians?: number)`                                                  | Tilts the camera CW or CCW by the given angle in radians.                                            |
| `pixos.unbind_camera()`                                                                            | Stops automatic camera follow so the camera stays at its current focus point.                        |
| `pixos.zoom_camera(level: number, duration?: number)`                                              | Zooms the camera to a specific level.                                                                |

### Character

| Function                                                                        | Description                                                                   |
| :------------------------------------------------------------------------------ | :---------------------------------------------------------------------------- |
| `pixos.apply_status(charId: string, statusOrId: string \| table, opts?: table)` | Applies a status effect to a character.                                       |
| `pixos.bind_character_sprite(charId: string, spriteId: string)`                 | Binds a character record to an active zone sprite.                            |
| `pixos.create_character(spec: table)`                                           | Creates and registers a character record from a character spec table.         |
| `pixos.get_character(charId: string)`                                           | Returns the character record for the given character ID, or nil.              |
| `pixos.get_character_stats(charId: string)`                                     | Returns computed effective stats (base + equipment + status) for a character. |
| `pixos.has_status(charId: string, statusId: string)`                            | Returns true if the character currently has the specified status effect.      |
| `pixos.remove_status(charId: string, statusId: string)`                         | Removes an active status effect from a character.                             |
| `pixos.set_appearance(charId: string, patch: table)`                            | Updates modular appearance layers or tints for a character.                   |
| `pixos.tick_statuses(charId: string)`                                           | Advances turn/duration ticks for all active status effects on a character.    |

### Cutscene

| Function                                                               | Description                                                                       |
| :--------------------------------------------------------------------- | :-------------------------------------------------------------------------------- |
| `pixos.play_cutscene(name: string)`                                    | Plays a registered cutscene or .pxc file.                                         |
| `pixos.play_pxc_cutscene(path: string, options?: table)`               | Loads and plays a .pxc cutscene file.                                             |
| `pixos.play_pxc_script(script: string, options?: table)`               | Plays inline .pxc cutscene script.                                                |
| `pixos.register_cutscene(name: string, steps: table)`                  | Registers a cutscene with step-based definitions.                                 |
| `pixos.run_cutscene(steps: table)`                                     | Runs an ad-hoc cutscene from a step table.                                        |
| `pixos.run_scene(sceneId: string, opts?: table)`                       | Runs a registered scene or scripted sequence.                                     |
| `pixos.set_backdrop(backdrop: string \| table)`                        | Sets the active cutscene stage backdrop image or gradient.                        |
| `pixos.show_cutout(sprite: string, cutout: string, position?: string)` | Displays a character portrait cutout on the cutscene stage (left, right, center). |
| `pixos.skip_cutscene()`                                                | Skips the currently playing cutscene.                                             |
| `pixos.start_cutscene(name: string)`                                   | Starts a pre-registered cutscene immediately.                                     |

### Dialogue

| Function                                                                  | Description                                              |
| :------------------------------------------------------------------------ | :------------------------------------------------------- |
| `pixos.hide_dialogue()`                                                   | Hides the active dialogue box.                           |
| `pixos.show_choice(prompt: string, choices: table, callback?: function)`  | Presents a branching dialogue choice menu to the player. |
| `pixos.show_dialogue(speaker: string, text: string, opts?: table)`        | Displays a dialogue box with speaker name and text.      |
| `pixos.sprite_dialogue(sprite_id: string, text: string, options?: table)` | Shows a dialogue bubble above a sprite.                  |

### Effects

| Function                                                                                                 | Description                                                                                                                                                                                            |
| :------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pixos.add_emitter(id: string, cfg: table)`                                                              | Adds a persistent 3D particle emitter to the active scene.                                                                                                                                             |
| `pixos.add_light(id: string, cfg: table)`                                                                | Adds a dynamic point/directional light ({ pos, color, intensity, attenuation, flicker }).                                                                                                              |
| `pixos.clear_particles()`                                                                                | Clears all active 3D particles from the scene.                                                                                                                                                         |
| `pixos.clear_pixel_vfx(kind?: string)`                                                                   | Clears all active pixel VFX or only the effects of a specific kind.                                                                                                                                    |
| `pixos.clear_post_effects()`                                                                             | Clears all active post-processing shader effects.                                                                                                                                                      |
| `pixos.create_particles(pos: table, presetName?: string)`                                                | Emits a particle burst at pos using an optional named particle preset.                                                                                                                                 |
| `pixos.disable_post_effect(name: string)`                                                                | Disables a single active post-processing shader effect.                                                                                                                                                |
| `pixos.emit_particles(preset: string, pos: table, opts?: table)`                                         | Emits a burst of particles at the given position.                                                                                                                                                      |
| `pixos.flash_screen(color?: table, durationMs?: number, intensity?: number)`                             | Triggers a dramatic screen impact flash that fades smoothly.                                                                                                                                           |
| `pixos.get_particle_count()`                                                                             | Returns the number of currently active 3D particles.                                                                                                                                                   |
| `pixos.hit_stop(ms: number)`                                                                             | Freezes gameplay simulation for impact freeze-frames while camera shake continues.                                                                                                                     |
| `pixos.list_pixel_vfx(category?: string)`                                                                | Returns the registered pixel VFX metadata table (id, category, label, duration).                                                                                                                       |
| `pixos.pause_pixel_vfx(paused?: boolean)`                                                                | Freezes/resumes the clock of all active pixel VFX and transitions.                                                                                                                                     |
| `pixos.play_pixel_transition(preset: string, opts?: table)`                                              | Plays a native pixel-art screen transition (bayer_fade, iris_wipe, scanline_wipe, battle_shatter, pixelate_dissolve, radial_flash, dimension_crack, white_out, clock_wipe, vortex_swirl, glitch_tear). |
| `pixos.play_pixel_vfx(preset: string, opts?: table)`                                                     | Plays a procedural pixel-art VFX burst. Accepts either (preset, {x, y, z, ...opts}) or (preset, x, y, {opts}).                                                                                         |
| `pixos.play_transition(effect: string, duration?: number, opts?: table)`                                 | Plays a pixel or shader screen transition effect.                                                                                                                                                      |
| `pixos.play_vfx(vfxId: string, target?: table, opts?: table)`                                            | Plays a VFX asset or preset at a world or sprite position.                                                                                                                                             |
| `pixos.play_vfx_definition(def: table, opts?: table)`                                                    | Spawns a one-shot VFX from an inline definition table.                                                                                                                                                 |
| `pixos.pulse_chromatic(amount?: number, durationMs?: number)`                                            | Pulses chromatic aberration color-channel separation on heavy impacts.                                                                                                                                 |
| `pixos.pulse_radial_blur(strength?: number, durationMs?: number, center?: table)`                        | Pulses anime/Disgaea-style radial zoom speed-lines blur from a focus point.                                                                                                                            |
| `pixos.register_vfx_definition(def: table)`                                                              | Registers a runtime VFX definition ({ id, base, label, overrides }) so it can be spawned by id.                                                                                                        |
| `pixos.remove_emitter(id: string)`                                                                       | Removes a 3D particle emitter by ID.                                                                                                                                                                   |
| `pixos.remove_light(id: string)`                                                                         | Removes a dynamic light by ID.                                                                                                                                                                         |
| `pixos.run_transition(effect?: string, direction?: string, duration?: number)`                           | Runs a screen transition effect.                                                                                                                                                                       |
| `pixos.screen_shake(intensity: number, duration: number)`                                                | Shakes the camera/screen.                                                                                                                                                                              |
| `pixos.set_atmosphere(cfg: table)`                                                                       | Applies atmospheric fog, ambient tint, and post-processing mood to the current zone.                                                                                                                   |
| `pixos.set_atmosphere_preset(preset: string, overrides?: table)`                                         | Applies a named atmosphere preset (astral, eclipse, celestial, clear) with optional overrides.                                                                                                         |
| `pixos.set_bloom(cfg: table)`                                                                            | Configures or tweens bloom post-processing ({ enabled, threshold, intensity, radius, duration }).                                                                                                      |
| `pixos.set_effect(effectName: string, enabled?: boolean, params?: table)`                                | Enables, disables, or configures a post-processing screen effect.                                                                                                                                      |
| `pixos.set_focal_shift(cfg: table)`                                                                      | Configures or tweens 2.5HD tilt-shift focal blur ({ enabled, focusY, focusRange, blurAmount, bokehBoost, tiltAngle, duration }).                                                                       |
| `pixos.set_fog(cfg: table)`                                                                              | Configures distance fog ({ enabled, color, near, far }).                                                                                                                                               |
| `pixos.set_pixel_vfx_time_scale(scale: number)`                                                          | Sets a global playback speed multiplier for active pixel VFX (1 = normal).                                                                                                                             |
| `pixos.set_post_effect(name: string, params?: table)`                                                    | Enables a post-processing shader effect and sets its uniform parameters.                                                                                                                               |
| `pixos.set_skybox(shaderName: string)`                                                                   | Switches the active skybox shader at runtime (cosmic, sunset, morning, sky, neon, matrix).                                                                                                             |
| `pixos.set_skybox_params(params: table)`                                                                 | Updates runtime uniforms for the active skybox shader ({ timeScale, tint, sunDir, density, ... }).                                                                                                     |
| `pixos.set_skybox_shader(shaderName: string, params?: table)`                                            | Sets the active skybox shader and optional uniforms.                                                                                                                                                   |
| `pixos.set_time_scale(scale: number, durationMs?: number)`                                               | Temporarily scales simulation speed (e.g., 0.25 for dramatic slow-mo).                                                                                                                                 |
| `pixos.tween_post_effect(name: string, params: table, durationMs?: number, disableOnComplete?: boolean)` | Smoothly tweens post-processing shader uniform parameters over time.                                                                                                                                   |
| `pixos.update_light(id: string, patch: table)`                                                           | Updates position, color, or intensity of an existing dynamic light.                                                                                                                                    |

### Events

| Function                                                              | Description                                                                  |
| :-------------------------------------------------------------------- | :--------------------------------------------------------------------------- |
| `pixos.emit_event(eventName: string, data?: table)`                   | Emits a custom engine event with an optional data payload.                   |
| `pixos.off(eventNameOrId: string, callback?: function)`               | Unsubscribes a previously registered event listener.                         |
| `pixos.off_event(eventNameOrId: string, callback?: function)`         | Unsubscribes an event listener by listener ID or (eventName, callback).      |
| `pixos.on(eventName: string, callback: function, opts?: table)`       | Subscribes to an engine or custom script event.                              |
| `pixos.on_event(eventName: string, callback: function, opts?: table)` | Subscribes to an engine or custom script event (canonical form of pixos.on). |
| `pixos.once(eventName: string, callback: function)`                   | Subscribes to an engine or custom script event for a single firing.          |

### Flags

| Function                                  | Description                                                      |
| :---------------------------------------- | :--------------------------------------------------------------- |
| `pixos.add_flag(key: string, value: any)` | Adds a new flag (convenience wrapper for set_flag).              |
| `pixos.all_flags()`                       | Returns all game flags as a table.                               |
| `pixos.get_flag(key: string)`             | Gets the value of a game flag.                                   |
| `pixos.get_flag_def(id: string)`          | Returns the schema/metadata definition for a declared game flag. |
| `pixos.has_flag(key: string)`             | Checks if a flag exists.                                         |
| `pixos.set_flag(key: string, value: any)` | Sets a persistent game flag. Flags are saved with game state.    |

### HUD

| Function                                                                       | Description                                                 |
| :----------------------------------------------------------------------------- | :---------------------------------------------------------- |
| `pixos.clear_hud_timer()`                                                      | Hides and clears the active HUD countdown timer.            |
| `pixos.close_menu(menuId?: string)`                                            | Closes the active or specified UI menu.                     |
| `pixos.consume_menu_action()`                                                  | Returns and clears the latest player menu action, or nil.   |
| `pixos.hide_action_menu()`                                                     | Hides the tactical unit action menu.                        |
| `pixos.hide_hud(hudId?: string)`                                               | Hides the HUD or a specific HUD panel.                      |
| `pixos.hide_interaction_prompt()`                                              | Hides the active interaction prompt.                        |
| `pixos.open_menu(menuId: string, opts?: table)`                                | Opens a named UI menu.                                      |
| `pixos.reset_hud()`                                                            | Resets HUD widgets to their default state.                  |
| `pixos.reset_hud_theme()`                                                      | Restores the default HUD theme.                             |
| `pixos.set_hud_theme(theme: table)`                                            | Applies custom theme colors and styles to the HUD.          |
| `pixos.set_hud_timer(label: string, seconds: number)`                          | Displays and starts a labeled countdown timer on the HUD.   |
| `pixos.show_action_menu(opts: table)`                                          | Displays a tactical unit action menu.                       |
| `pixos.show_banner(text: string, color?: string, durationMs?: number)`         | Displays a full-width tactical phase or skill banner.       |
| `pixos.show_battle_results(results: table)`                                    | Displays the post-battle summary overlay (XP, gold, drops). |
| `pixos.show_combo(count: number, label?: string)`                              | Displays a cascading combo badge (e.g., COMBO x12, CHAIN).  |
| `pixos.show_damage_number(x: number, y: number, amount: number, opts?: table)` | Spawns a 3D-projected bouncing damage/crit/heal popup.      |
| `pixos.show_hud(hudId?: string)`                                               | Shows the HUD or a specific HUD panel.                      |
| `pixos.show_interaction_prompt(text: string, pos?: table)`                     | Shows an interaction prompt near an entity or on the HUD.   |
| `pixos.show_message(text: string, opts?: table)`                               | Displays a modal or banner message to the player.           |
| `pixos.show_notification(text: string, opts?: table)`                          | Displays a transient notification banner.                   |
| `pixos.toast(text: string, durationMs?: number)`                               | Displays a brief toast notification on screen.              |
| `pixos.update_health_bar(current: number, max: number, label?: string)`        | Updates the HUD health bar readout.                         |
| `pixos.update_mp_bar(current: number, max: number, label?: string)`            | Updates the HUD MP/resource bar readout.                    |
| `pixos.update_stamina_bar(current: number, max: number, label?: string)`       | Updates the HUD stamina bar readout.                        |
| `pixos.update_turn_order(units: table)`                                        | Updates the tactical turn-order strip on the HUD.           |

### Declarative HUD (`pixos.ui.*`)

| Function                                                           | Description                                                                        |
| :----------------------------------------------------------------- | :--------------------------------------------------------------------------------- |
| `pixos.ui.clear()`                                                 | Removes all declarative HUD widgets, menus, and toasts.                            |
| `pixos.ui.consume_menu(id: string)`                                | Returns and clears the latest player selection for a declarative HUD menu, or nil. |
| `pixos.ui.counter(id: string, spec: table)`                        | Creates or updates a declarative HUD numeric/text counter badge.                   |
| `pixos.ui.dismiss_toast(id: string)`                               | Dismisses an active declarative HUD toast notification by ID.                      |
| `pixos.ui.has_open_menu()`                                         | Returns true if any declarative HUD menu is currently open.                        |
| `pixos.ui.hide_menu(id?: string)`                                  | Hides a specific declarative HUD menu or all open menus if id is omitted.          |
| `pixos.ui.menu(id: string, spec: table)`                           | Displays a declarative interactive HUD menu with selectable items.                 |
| `pixos.ui.meter(id: string, spec: table)`                          | Creates or updates a declarative HUD progress meter (HP, MP, stamina, charge).     |
| `pixos.ui.panel(id: string, spec: table)`                          | Creates or updates a declarative HUD info panel with title and body/rows.          |
| `pixos.ui.remove(id: string)`                                      | Removes a declarative HUD widget by ID.                                            |
| `pixos.ui.select_menu(id: string, indexOrValue: number \| string)` | Programmatically selects an item in an open declarative HUD menu.                  |
| `pixos.ui.set_visible(id: string, visible: boolean)`               | Shows or hides a declarative HUD widget by ID.                                     |
| `pixos.ui.snapshot()`                                              | Returns a snapshot table of all active declarative HUD widgets, menus, and toasts. |
| `pixos.ui.toast(msg: string, opts?: table)`                        | Displays a transient toast notification via the declarative HUD manager.           |

### Input

| Function                                                                     | Description                                                                       |
| :--------------------------------------------------------------------------- | :-------------------------------------------------------------------------------- |
| `pixos.bind_action(action: string, input_type: string, input_value: string)` | Binds an input to an action.                                                      |
| `pixos.consume_clicked_tile()`                                               | Returns and clears the most recently clicked map tile, or nil.                    |
| `pixos.get_action_input(action: string)`                                     | Returns the current input mapping bound to the named action.                      |
| `pixos.get_clicked_tile()`                                                   | Returns the most recently clicked tile coordinates without clearing them, or nil. |
| `pixos.get_hovered_tile()`                                                   | Returns the tile currently under the pointer cursor, or nil.                      |
| `pixos.input_down(key: string)`                                              | Returns true while the specified key or gamepad button is held down.              |
| `pixos.input_pressed(key: string)`                                           | Returns true on the frame the specified key or gamepad button was pressed.        |
| `pixos.is_action_active(action: string)`                                     | Checks if an action is currently active (key held).                               |
| `pixos.is_action_held(action: string)`                                       | Returns true while the named input action is held down.                           |
| `pixos.is_action_pressed(action: string)`                                    | Returns true on the frame the named input action was pressed.                     |
| `pixos.is_input_locked()`                                                    | Returns true when player input is currently locked (e.g., during cutscenes).      |
| `pixos.register_action_hook(action: string, hook: function)`                 | Registers a callback invoked whenever the named input action triggers.            |
| `pixos.unbind_action(action: string, inputType?: string)`                    | Removes an input binding from a named action.                                     |

### Inventory

| Function                                                                      | Description                                                           |
| :---------------------------------------------------------------------------- | :-------------------------------------------------------------------- |
| `pixos.add_gold(amount: number)`                                              | Adds (or subtracts) gold in the player inventory.                     |
| `pixos.add_inventory(itemId: string, qty?: number)`                           | Adds an item to the player inventory (alias of add_item).             |
| `pixos.add_item(itemId: string, qty?: number)`                                | Adds an item to the player inventory.                                 |
| `pixos.add_to_inventory(itemId: string, qty?: number)`                        | Adds an item to the player inventory (alias of add_item).             |
| `pixos.equip_item(charId: string, slotId: string, itemOrId: string \| table)` | Equips an item into the specified character equipment slot.           |
| `pixos.get_item_def(id: string)`                                              | Returns an item definition from the project item database.            |
| `pixos.give_item(charId: string, itemOrId: string \| table, qty?: number)`    | Adds an item to a specific character inventory.                       |
| `pixos.has_item(itemId: string, qty?: number)`                                | Checks whether the player inventory contains at least qty of an item. |
| `pixos.remove_item(charId: string, itemId: string, qty?: number)`             | Removes an item quantity from a character inventory.                  |
| `pixos.unequip_item(charId: string, slotId: string)`                          | Unequips the item in the specified character equipment slot.          |
| `pixos.use_item(charId: string, itemId: string)`                              | Uses a consumable item on the given character.                        |

### Localization

| Function                               | Description                                                                |
| :------------------------------------- | :------------------------------------------------------------------------- |
| `pixos.get_locale()`                   | Returns the active BCP-47 locale code (e.g., "en").                        |
| `pixos.load_locale(lang: string)`      | Loads a localization JSON table for the specified language code.           |
| `pixos.set_locale(locale: string)`     | Switches the active localization language.                                 |
| `pixos.t(key: string, params?: table)` | Looks up a localized string by key with optional interpolation parameters. |

### Math

| Function                                         | Description                         |
| :----------------------------------------------- | :---------------------------------- |
| `pixos.vec_sub(a: table, b: table)`              | Subtracts vector b from vector a.   |
| `pixos.vector(x: number, y: number, z?: number)` | Constructs a 2D or 3D vector value. |

### Mode

| Function                                                     | Description                                                                 |
| :----------------------------------------------------------- | :-------------------------------------------------------------------------- |
| `pixos.get_mode()`                                           | Returns the name of the currently active gameplay mode.                     |
| `pixos.register_mode(modeId: string, handlers: table)`       | Registers a gameplay mode with enter, update, and exit lifecycle callbacks. |
| `pixos.set_mode(modeId: string, params?: table)`             | Switches to a registered gameplay mode.                                     |
| `pixos.set_mode_mappings(modeName: string, mappings: table)` | Sets custom input action mappings for a gameplay mode.                      |
| `pixos.switch_mode(modeId: string, params?: table)`          | Switches to a registered gameplay mode (alias of set_mode).                 |

### Network

| Function                           | Description                           |
| :--------------------------------- | :------------------------------------ |
| `pixos.send_action(action: table)` | Sends a network action to the server. |

### Party

| Function                                                   | Description                                                                  |
| :--------------------------------------------------------- | :--------------------------------------------------------------------------- |
| `pixos.add_party_member(charId: string)`                   | Adds a character to the active party roster.                                 |
| `pixos.get_party()`                                        | Returns the ordered list of active party member character IDs.               |
| `pixos.get_party_leader()`                                 | Returns the current party leader character record, or nil.                   |
| `pixos.get_player_character()`                             | Returns the currently active player character record, or nil.                |
| `pixos.remove_party_member(charId: string)`                | Removes a character from the active party roster.                            |
| `pixos.set_party(charIds: table)`                          | Replaces the active party roster with an ordered list of character IDs.      |
| `pixos.set_player_character(charId: string, opts?: table)` | Sets the active player character and optionally swaps the controlled sprite. |
| `pixos.swap_party_leader(charIdOrIndex: string \| number)` | Promotes a party member by ID or 1-based index to party leader.              |

### Save

| Function                                                                        | Description                                                         |
| :------------------------------------------------------------------------------ | :------------------------------------------------------------------ |
| `pixos.delete_save(slotId: string \| number, action?: boolean)`                 | Deletes a saved game slot.                                          |
| `pixos.fork_save(slotId: string \| number, branchName?: string, name?: string)` | Creates a branching timeline fork from an existing save slot.       |
| `pixos.get_save_slots()`                                                        | Returns metadata summaries for all save slots.                      |
| `pixos.get_save_tree()`                                                         | Returns the hierarchical save branch tree for the active cartridge. |
| `pixos.has_save(slotId: string \| number, action?: boolean)`                    | Checks whether a saved game exists in the given slot.               |
| `pixos.load(slotId?: string \| number, action?: boolean)`                       | Loads game state from the specified save slot.                      |
| `pixos.quick_save(slot?: number)`                                               | Saves the current game state to the quick-save slot.                |
| `pixos.save(slotId?: string \| number, name?: string, action?: boolean)`        | Saves the current game state to the specified save slot.            |

### Sprites

| Function                                                                                                    | Description                                                                           |
| :---------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------ |
| `pixos.destroy_object(objectId: string)`                                                                    | Removes a 3D object from the active zone and clears its physics and light.            |
| `pixos.destroy_sprite(spriteId: string)`                                                                    | Removes a sprite from the active zone and clears its physics and light.               |
| `pixos.get_avatar()`                                                                                        | Returns the active player avatar sprite.                                              |
| `pixos.get_caller()`                                                                                        | Gets the sprite that triggered this script.                                           |
| `pixos.get_sprite(spriteId: string)`                                                                        | Returns the sprite instance for the given ID, or nil.                                 |
| `pixos.get_sprite_pos(spriteId: string)`                                                                    | Returns the current {x, y, z} position of a sprite.                                   |
| `pixos.get_subject()`                                                                                       | Gets the subject sprite (e.g., the one being interacted with).                        |
| `pixos.hide_object(objectId: string)`                                                                       | Hides a 3D object and disables its blocking collision.                                |
| `pixos.hide_sprite(spriteId: string)`                                                                       | Hides a sprite and disables its blocking collision.                                   |
| `pixos.move_sprite(sprite_id: string, location: table, running?: boolean)`                                  | Moves a sprite to a location.                                                         |
| `pixos.move_to(spriteId: string, x: number, y: number, opts?: table)`                                       | Pathfinds and smoothly moves a sprite to tile coordinates (x, y).                     |
| `pixos.play_sprite_anim(spriteId: string, animName: string, opts?: table)`                                  | Plays a named Sprite v2 pose animation (idle, walk, attack, lift, throw, hit, etc.).  |
| `pixos.remove_object(objectId: string)`                                                                     | Removes a 3D object from the active zone (alias of destroy_object).                   |
| `pixos.remove_sprite(spriteId: string)`                                                                     | Removes a sprite from the active zone (alias of destroy_sprite).                      |
| `pixos.remove_sprite_layer(spriteId: string, slot: string)`                                                 | Removes an overlay layer slot from a sprite.                                          |
| `pixos.set_sprite_facing(spriteId: string, direction: string)`                                              | Sets the facing direction of a sprite (up, down, left, right).                        |
| `pixos.set_sprite_layer(spriteId: string, slot: string, defOrSrc: string \| table, tint?: string \| table)` | Attaches or replaces a modular overlay layer (hair, armor, weapon, etc.) on a sprite. |
| `pixos.set_sprite_layer_visible(spriteId: string, slot: string, visible: boolean)`                          | Toggles visibility of a modular overlay layer on a sprite.                            |
| `pixos.set_sprite_pos(spriteId: string, x: number, y: number, z?: number)`                                  | Teleports a sprite to the given coordinates.                                          |
| `pixos.set_sprite_tint(spriteId: string, slotOrTint: string \| table, maybeTint?: string \| table)`         | Sets the color tint of a sprite or a specific overlay layer slot.                     |
| `pixos.sprite_anim(spriteId: string, animName: string, opts?: table)`                                       | Plays an animation on a sprite.                                                       |

### State

| Function                                                | Description                                                                 |
| :------------------------------------------------------ | :-------------------------------------------------------------------------- |
| `pixos.get_object_def(id: string)`                      | Returns a registered object definition from the project database.           |
| `pixos.get_object_state(id: string)`                    | Returns the live mutable state table for a world object.                    |
| `pixos.get_state(key: string)`                          | Reads a value from the shared game state store.                             |
| `pixos.has_trophy(trophyId: string)`                    | Returns true if the specified trophy has been unlocked.                     |
| `pixos.list_trophies()`                                 | Returns all declared trophies and their unlock status.                      |
| `pixos.set(key: string, value: any)`                    | Sets a runtime variable or state entry.                                     |
| `pixos.set_object_state(id: string, patch: table)`      | Merges a state patch into a world object state record.                      |
| `pixos.set_state(key: string, value: any)`              | Writes a value to the shared game state store.                              |
| `pixos.unlock_trophy(trophyId: string, title?: string)` | Unlocks a manifest trophy, persists it to state, and emits trophy:unlocked. |

### Tactics

| Function                                                                          | Description                                                                    |
| :-------------------------------------------------------------------------------- | :----------------------------------------------------------------------------- |
| `pixos.clear_highlight(x?: number, y?: number)`                                   | Clears tile highlight(s) on the active map.                                    |
| `pixos.clear_tile_highlights()`                                                   | Clears all tactical tile highlights.                                           |
| `pixos.clear_tile_overlay(layer: number)`                                         | Clears a layer of the GPU tactical tile overlay.                               |
| `pixos.find_path(from: table, to: table, opts?: table)`                           | Computes a walkable grid path between two tile coordinates.                    |
| `pixos.get_geo_effects_at(x: number, y: number)`                                  | Returns active tile-zone effects on tile (x, y).                               |
| `pixos.highlight_tile(x: number, y: number, color?: string)`                      | Highlights a single map tile on the tactical overlay.                          |
| `pixos.highlight_tiles(tiles: table, color?: string)`                             | Highlights a list of map tiles on the tactical overlay.                        |
| `pixos.highlight_units(units: table, style?: string \| table)`                    | Highlights a set of unit sprites on the tactical battlefield.                  |
| `pixos.lift_unit(carrierId: string, targetId: string)`                            | Stacks target unit onto carrier unit for Lift/Throw towers.                    |
| `pixos.resolve_geo_chain(symbolId: string, x: number, y: number, label?: string)` | Triggers a tile-zone flood-fill chain reaction and returns the chain timeline. |
| `pixos.set_tile_overlay(layer: number, tiles: table, value?: number)`             | Paints tactical range/cursor/path tiles onto the GPU RGBA8 grid overlay.       |
| `pixos.throw_unit(carrierId: string, tx: number, ty: number, opts?: table)`       | Detaches carried unit and animates a 3D parabolic throw arc to (tx, ty).       |

### Utility

| Function                                       | Description                                                           |
| :--------------------------------------------- | :-------------------------------------------------------------------- |
| `pixos.as_array(tbl: table)`                   | Converts a Lua table into a dense JavaScript array.                   |
| `pixos.as_obj(tableVal: table)`                | Converts a Lua table into a plain JS object for engine interop.       |
| `pixos.as_table(jsVal: any)`                   | Converts a JS array or object into a Lua table.                       |
| `pixos.callback_finish()`                      | Signals completion of an async callback step.                         |
| `pixos.clear_interval(id: number)`             | Cancels a repeating timer previously created with pixos.set_interval. |
| `pixos.delay(ms: number, fn: function)`        | Schedules a callback to run after ms milliseconds.                    |
| `pixos.emit(eventName: string, payload?: any)` | Emits a custom engine event.                                          |
| `pixos.from(iterable: any)`                    | Creates a Lua sequence from an array or iterable.                     |
| `pixos.length(collection: table)`              | Returns the number of elements in a table or JS array.                |
| `pixos.load_scripts(scripts: table)`           | Loads additional script modules.                                      |
| `pixos.log(...args: any)`                      | Writes a diagnostic message to the engine script console.             |
| `pixos.reload_scripts()`                       | Reloads all scripts in the current zone (Hot Reload).                 |
| `pixos.run_callback(fn: function)`             | Runs a callback inside a synchronized action sequence.                |
| `pixos.set_interval(fn: function, ms: number)` | Schedules a repeating callback every ms milliseconds.                 |
| `pixos.sync(actions: table)`                   | Executes async actions in sequence and waits for completion.          |
| `pixos.to(target: table, duration?: number)`   | Creates a tween/transition target specification.                      |
| `pixos.wait(ms: number)`                       | Suspends an async sequence for the given number of milliseconds.      |

### Zone

| Function                                                         | Description                                                                                                                                                    |
| :--------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pixos.add_trigger_volume(spec: table)`                          | Registers a spatial trigger volume in the active zone.                                                                                                         |
| `pixos.build_procedural_zone(zoneId: string, specTable: table)`  | Sandboxed procedural terrain builder for generated dungeon or zone floors.                                                                                     |
| `pixos.can_walk(x: number, y: number)`                           | Checks whether tile coordinates (x, y) are walkable.                                                                                                           |
| `pixos.get_cell_height(x: number, y: number, currentZ?: number)` | Returns the terrain or elevated deck height at tile (x, y). Defaults currentZ to the active avatar Z so overpasses and underpasses disambiguate automatically. |
| `pixos.get_current_zone()`                                       | Returns the identifier of the currently active zone.                                                                                                           |
| `pixos.get_map()`                                                | Returns the current active zone/map object (alias of get_zone).                                                                                                |
| `pixos.get_world()`                                              | Returns the world object containing all zones.                                                                                                                 |
| `pixos.get_zone()`                                               | Returns the current active zone object.                                                                                                                        |
| `pixos.load_map(mapId: string)`                                  | Loads a map/zone by ID and switches the active zone.                                                                                                           |
| `pixos.load_zone(zone_name: string)`                             | Loads a zone from the package and transitions to it.                                                                                                           |
| `pixos.load_zone_from_zip(zone_name: string, zip: ZipObject)`    | Loads a zone from a specific zip package.                                                                                                                      |
| `pixos.remove_all_zones()`                                       | Unloads all currently loaded zones from the world.                                                                                                             |
| `pixos.remove_trigger_volume(id: string)`                        | Removes a spatial trigger volume from the active zone by ID.                                                                                                   |
| `pixos.run_trigger(triggerId: string, context?: table)`          | Invokes a named trigger handler in the active zone.                                                                                                            |
| `pixos.set_zone(mapId: string)`                                  | Loads and switches to a map/zone by ID (alias of load_map).                                                                                                    |
| `pixos.transition_zone(zoneId: string, spawn?: table)`           | Transitions to another zone with an optional spawn point or transition effect.                                                                                 |
| `pixos.travel_portal(portalId: string)`                          | Travels through a named portal in the current zone.                                                                                                            |

## Sandbox Restrictions

PixoScript cannot:

- Access the network
- Read/write arbitrary files
- Execute shell commands
- Access browser DOM directly

All capabilities must be granted explicitly via the `pixos.*` API.
