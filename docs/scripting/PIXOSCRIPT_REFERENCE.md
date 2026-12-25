# PixoScript Reference

PixoScript is a Lua-like scripting language for PixoSpritz games. Scripts run in a sandbox with explicit capabilities.

## Modes

Each game mode supports up to three lifecycle scripts (`setup.pxs`, `update.pxs`, and optional `teardown.pxs`):

```lua
-- setup.pxs
pixos.register_mode('explore', {
  setup = function()
    pixos.log('Mode started!')
  end,
})

-- update.pxs
return function(time, params)
  -- Runs every frame
  -- time: seconds since engine started
  -- params: mode-specific data
end
```

## World

```lua
local world = pixos.get_world()

-- Get the avatar (player)
local avatar = pixos.get_avatar()

-- Get the currently active zone/map
local zone = pixos.get_zone()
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

## UI, Dialogue, Floating Bubbles & Chat Input

```lua
-- Bottom HUD dialogue textbox
pixos.show_dialogue('Elder', 'Hello!')

-- In-scene floating speech bubble above a sprite or 3D object (distinct from the HUD textbox)
pixos.say('npc_elder', 'Over here, traveler!', { style = 'default', duration = 2800 })
pixos.show_bubble('avatar', 'Hmm...', { style = 'thought', duration = 2000 })
pixos.set_greeting('avatar', 'Looking for a party!')

-- Text-input prompt for passwords, riddles, names, or greetings
local secret = pixos.prompt_input('Speak the gate password:', {
  speaker = 'Gatekeeper',
  password = true,
  placeholder = 'Enter password...',
})
if secret == 'ember' then
  pixos.say('npc_gatekeeper', 'Welcome inside!', { style = 'shout', duration = 2400 })
end

-- Multiplayer / in-world zone chat
pixos.open_chat()
pixos.send_chat('Greetings everyone!')

-- Show a branching choice menu (0-based index)
local choice = pixos.show_choice('Elder: What do you want?', {'Buy sword', 'Leave'})
if choice == 0 then
  pixos.add_item('sword')
end

-- Show damage number at tile (x, y)
pixos.show_damage_number(5, 5, 8)

-- Add item to inventory
pixos.add_item('potion')

-- Set master volume (0.0 - 1.0) and move a sprite
pixos.set_volume(0.8)
pixos.move_to('hero', 6, 4, { running = true })

-- Log to console
pixos.log('Something happened')
```

## Modes & Zones

```lua
-- Switch to another mode
pixos.set_mode('battle')

-- Load or transition to a different zone
pixos.transition_zone('dungeon-entrance', 'fade', 450)
```

## Camera

```lua
pixos.bind_camera('hero')
```

## HUD

```lua
-- Show a HUD layout or declarative HUD widget
pixos.show_hud('battle')
pixos.ui.meter('hp', { label = 'HP', value = 80, max = 100 })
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
pixos.play_bgm("audio/battle.mp3", { loop = true, loopStart = 0, loopEnd = 32 })
pixos.crossfade_music("audio/village.mp3")
```

## Complete Example: Simple NPC Dialogue

```lua
-- triggers/sprite/npc_talk.pxs
if not pixos.get_flag('met_elder') then
  pixos.show_dialogue('Elder', 'Hello, traveler! Take this potion.')
  pixos.add_item('potion')
  pixos.set_flag('met_elder', true)
else
  pixos.show_dialogue('Elder', 'Good luck on your journey!')
end
```

<!-- BEGIN GENERATED PIXOSCRIPT API -->

## Complete `pixos.*` API Reference

The following bindings are generated from `packages/specs/scripting/pixoscript-api.json` and are available with live autocomplete inside **PixoSpritz Studio**.

### Audio

| Function                                                                   | Description                                                                                                                                                       |
| :------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pixos.add_reverb_zone(id: string, cfg: table)`                            | Registers a 3D spatial reverb zone ({ pos, radius, preset, wet, priority }).                                                                                      |
| `pixos.clear_reverb_zones()`                                               | Clears all registered spatial reverb zones.                                                                                                                       |
| `pixos.crossfade_music(src: string, opts?: table)`                         | Crossfades smoothly to a new BGM track via AudioSystem.                                                                                                           |
| `pixos.get_audio_amplitude(channel?: string)`                              | Returns normalized RMS amplitude [0..1] for a mixer channel (master, dialogue, music, sfx, ambient) to drive reactive sprites, lighting, camera cues, or shaders. |
| `pixos.play_bgm(track: string, opts?: table)`                              | Starts or crossfades background music.                                                                                                                            |
| `pixos.play_footstep(surface?: string, opts?: table)`                      | Plays a randomized surface-aware footstep SFX with subtle pitch jitter.                                                                                           |
| `pixos.play_sfx(name: string, opts?: table)`                               | Plays a one-shot sound effect.                                                                                                                                    |
| `pixos.play_spatial_sfx(src: string, pos: table, opts?: table)`            | Plays a 3D positioned spatial sound effect at the given world position.                                                                                           |
| `pixos.play_stems(stems: table, opts?: table)`                             | Starts synchronized multi-stem adaptive music playback.                                                                                                           |
| `pixos.register_track_meta(url: string, meta: table)`                      | Registers BPM, loop points, or display metadata for an audio track URL.                                                                                           |
| `pixos.set_reverb(presetOrAmount: string\|number, wet?: number)`           | Applies a named environmental reverb preset (none, outdoor, room, hall, cavern, cathedral) or numeric wet mix.                                                    |
| `pixos.set_stem_weight(stemName: string, weight: number, fadeMs?: number)` | Adjusts the mix weight (0.0-1.0) of an adaptive music stem.                                                                                                       |
| `pixos.set_volume(level: number)`                                          | Sets the master volume.                                                                                                                                           |
| `pixos.stop_audio(name?: string)`                                          | Stops a specific audio track or all audio if name omitted.                                                                                                        |
| `pixos.stop_bgm(fadeOut?: number)`                                         | Stops the currently playing background music track.                                                                                                               |
| `pixos.stop_stems(fadeMs?: number)`                                        | Stops all active adaptive music stems.                                                                                                                            |

### BYOC

| Function                                                       | Description                                                                       |
| :------------------------------------------------------------- | :-------------------------------------------------------------------------------- |
| `pixos.apply_byoc_avatar()`                                    | Applies the loaded BYOC avatar appearance and stats to the configured target.     |
| `pixos.clear_byoc_avatar()`                                    | Clears the active BYOC avatar override and restores the default protagonist.      |
| `pixos.commit_byoc_save(saveStateTbl?: table, ctxTbl?: table)` | Commits world progression back into the player local .pxa BYOC avatar.            |
| `pixos.export_byoc_avatar(filename?: string)`                  | Exports the active BYOC avatar and earned rewards as a downloadable .pxa archive. |
| `pixos.get_byoc_avatar()`                                      | Returns the active Bring-Your-Own-Character (.pxa) avatar projection, or nil.     |
| `pixos.is_byoc_active()`                                       | Returns true when a local .pxa BYOC avatar is currently active in the world.      |

### Camera

| Function                                                                                           | Description                                                                                          |
| :------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------- |
| `pixos.bind_camera(spriteId: string, opts?: table)`                                                | Binds the camera to smoothly follow a sprite (pass opts = { snap = true, lerp = 0.2 } to customize). |
| `pixos.camera_cycle_pitch()`                                                                       | Cycles through tactical, high-elevation, and dramatic camera pitch presets.                          |
| `pixos.camera_focus(target: string \| table, opts?: table)`                                        | Smoothly focuses the camera on a sprite ID or {x, y, z} coordinate.                                  |
| `pixos.camera_hd2d_preset()`                                                                       | Configures the camera with the 2.5HD diorama projection (FOV 26°, dist 26).                          |
| `pixos.camera_move_relative(dx: number, dy: number)`                                               | Converts screen-relative (dx, dy) movement into camera-yaw-aligned world offsets.                    |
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
| `pixos.get_camera_target()`                                                                        | Returns the ID of the sprite the camera is currently bound to, or nil.                               |
| `pixos.get_camera_yaw()`                                                                           | Returns the current effective camera yaw angle in degrees.                                           |
| `pixos.look_at(position: table, target: table, up: table)`                                         | Sets camera view matrix.                                                                             |
| `pixos.unbind_camera()`                                                                            | Stops automatic camera follow so the camera stays at its current focus point.                        |

### Camera & Movement

| Function                      | Description |
| :---------------------------- | :---------- |
| `pixos.get_movement_config()` |             |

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

| Function                                                               | Description                                                                              |
| :--------------------------------------------------------------------- | :--------------------------------------------------------------------------------------- |
| `pixos.is_cutscene_playing()`                                          | Returns true while a SpritzCut (.pxc) cutscene is actively playing.                      |
| `pixos.play_cutscene(name: string)`                                    | Plays a .pxc cutscene file, .vfx.json timeline, inline @-script, or registered cutscene. |
| `pixos.set_backdrop(backdrop: string \| table)`                        | Sets the active cutscene stage backdrop image or gradient.                               |
| `pixos.show_cutout(sprite: string, cutout: string, position?: string)` | Displays a character portrait cutout on the cutscene stage (left, right, center).        |
| `pixos.skip_cutscene()`                                                | Skips the currently playing cutscene.                                                    |

### Database

| Function                                      | Description                                                                                         |
| :-------------------------------------------- | :-------------------------------------------------------------------------------------------------- |
| `pixos.db.character(id: string)`              | Returns an authored character sheet document from characters/<id>.json.                             |
| `pixos.db.characters()`                       | Returns all authored character sheet documents.                                                     |
| `pixos.db.class(id: string)`                  | Returns a class definition from data/classes.json.                                                  |
| `pixos.db.classes()`                          | Returns all authored classes from data/classes.json.                                                |
| `pixos.db.faction(id: string)`                | Returns a faction definition from data/factions.json.                                               |
| `pixos.db.flag(id: string)`                   | Returns a flag schema definition from data/flags.json.                                              |
| `pixos.db.get(tableName: string, id: string)` | Reads a single authored entry by ID from a Game Database table (e.g. 'skills', 'items', 'classes'). |
| `pixos.db.item(id: string)`                   | Returns an item definition from data/items.json.                                                    |
| `pixos.db.items()`                            | Returns all authored items from data/items.json.                                                    |
| `pixos.db.list(tableName: string)`            | Returns all authored entries from a Game Database table as a list.                                  |
| `pixos.db.object(id: string)`                 | Returns an interactable object definition from data/objects.json.                                   |
| `pixos.db.outfit(id: string)`                 | Returns an outfit definition from data/outfits.json.                                                |
| `pixos.db.skill(id: string)`                  | Returns a skill definition from data/skills.json (including merged .pxpack overlays).               |
| `pixos.db.skills()`                           | Returns all authored skills from data/skills.json.                                                  |
| `pixos.db.stage(id: string)`                  | Returns a stage definition from data/stages.json.                                                   |
| `pixos.db.status(id: string)`                 | Returns a status effect definition from data/statuses.json.                                         |
| `pixos.db.statuses()`                         | Returns all authored status effects from data/statuses.json.                                        |

### Dialogue

| Function                                                                              | Description                                                                                                                           |
| :------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------ |
| `pixos.ask_input(prompt: string, options?: table)`                                    | Alias for pixos.prompt_input — prompts the player for text input (riddles, passwords, greetings).                                     |
| `pixos.hide_bubble(sprite_id?: string)`                                               | Hides a sprite floating speech bubble (or all active bubbles in the zone if omitted).                                                 |
| `pixos.hide_dialogue()`                                                               | Hides the active dialogue box.                                                                                                        |
| `pixos.prompt_input(prompt: string, options?: table)`                                 | Opens a modal text-input prompt for passwords, riddles, names, or greetings and resolves to the entered string (or nil if cancelled). |
| `pixos.say(sprite_id: string, text: string, options?: table)`                         | Alias for pixos.show_bubble — floats an in-scene speech bubble over a sprite.                                                         |
| `pixos.set_greeting(sprite_id_or_text: string, maybe_text?: string, options?: table)` | Sets a sprite or avatar greeting and floats it in an in-scene speech bubble.                                                          |
| `pixos.show_bubble(sprite_id: string, text: string, options?: table)`                 | Displays a floating in-scene speech bubble above a sprite or 3D object (distinct from the HUD textbox).                               |
| `pixos.show_choice(prompt: string, options: table)`                                   | Presents a branching dialogue choice menu to the player and resolves with the 0-based choice index.                                   |
| `pixos.show_dialogue(speaker: string, text: string, opts?: table)`                    | Displays a dialogue box with speaker name and text.                                                                                   |
| `pixos.sprite_dialogue(sprite_id: string, text: string, options?: table)`             | Shows a dialogue bubble above a sprite.                                                                                               |

### Effects

| Function                                                                                                 | Description                                                                                                                             |
| :------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- |
| `pixos.add_emitter(id: string, cfg: table)`                                                              | Adds a persistent 3D particle emitter to the active scene.                                                                              |
| `pixos.add_light(id: string, cfg: table)`                                                                | Adds a dynamic point/directional light ({ pos, color, intensity, attenuation, flicker }).                                               |
| `pixos.clear_decals()`                                                                                   | Clears all active ground/surface decals from the scene.                                                                                 |
| `pixos.clear_particles()`                                                                                | Clears all active 3D particles from the scene.                                                                                          |
| `pixos.clear_pixel_vfx(kind?: string)`                                                                   | Clears all active pixel VFX or only the effects of a specific kind.                                                                     |
| `pixos.clear_post_effects()`                                                                             | Clears all active post-processing shader effects.                                                                                       |
| `pixos.disable_post_effect(name: string)`                                                                | Disables a single active post-processing shader effect.                                                                                 |
| `pixos.emit_particles(pos: table, cfg?: table)`                                                          | Emits a burst of particles at the given {x, y, z} position.                                                                             |
| `pixos.flash_screen(color?: table, durationMs?: number, intensity?: number)`                             | Triggers a dramatic screen impact flash that fades smoothly.                                                                            |
| `pixos.get_decal_count()`                                                                                | Returns the number of currently active ground/surface decals.                                                                           |
| `pixos.get_particle_count()`                                                                             | Returns the number of currently active 3D particles.                                                                                    |
| `pixos.hit_stop(ms: number)`                                                                             | Freezes gameplay simulation for impact freeze-frames while camera shake continues.                                                      |
| `pixos.list_pixel_vfx(category?: string)`                                                                | Returns the registered pixel VFX metadata table (id, category, label, duration).                                                        |
| `pixos.pause_pixel_vfx(paused?: boolean)`                                                                | Freezes/resumes the clock of all active pixel VFX and transitions.                                                                      |
| `pixos.play_pixel_vfx(preset: string, opts?: table)`                                                     | Plays a procedural pixel-art VFX burst. Accepts either (preset, {x, y, z, ...opts}) or (preset, x, y, {opts}).                          |
| `pixos.play_transition(effect: string, duration?: number, opts?: table)`                                 | Plays a pixel or shader screen transition effect.                                                                                       |
| `pixos.play_vfx(vfxId: string, target?: table, opts?: table)`                                            | Plays a VFX asset or preset at a world or sprite position.                                                                              |
| `pixos.pulse_chromatic(amount?: number, durationMs?: number)`                                            | Pulses chromatic aberration color-channel separation on heavy impacts.                                                                  |
| `pixos.pulse_radial_blur(strength?: number, durationMs?: number, center?: table)`                        | Pulses anime/Disgaea-style radial zoom speed-lines blur from a focus point.                                                             |
| `pixos.register_vfx_definition(def: table)`                                                              | Registers a runtime VFX definition ({ id, base, label, overrides }) so it can be spawned by id.                                         |
| `pixos.remove_decal(id: string)`                                                                         | Removes a specific ground/surface decal by ID.                                                                                          |
| `pixos.remove_emitter(id: string)`                                                                       | Removes a 3D particle emitter by ID.                                                                                                    |
| `pixos.remove_light(id: string)`                                                                         | Removes a dynamic light by ID.                                                                                                          |
| `pixos.screen_shake(intensity: number, duration: number)`                                                | Shakes the camera/screen.                                                                                                               |
| `pixos.set_atmosphere(cfg: table)`                                                                       | Applies atmospheric fog, ambient tint, and post-processing mood to the current zone.                                                    |
| `pixos.set_atmosphere_preset(preset: string, overrides?: table)`                                         | Applies a named atmosphere preset (astral, eclipse, celestial, clear) with optional overrides.                                          |
| `pixos.set_bloom(cfg: table)`                                                                            | Configures or tweens bloom post-processing ({ enabled, threshold, intensity, radius, duration }).                                       |
| `pixos.set_focal_shift(cfg: table)`                                                                      | Configures or tweens 2.5HD tilt-shift focal blur ({ enabled, focusY, focusRange, blurAmount, bokehBoost, tiltAngle, duration }).        |
| `pixos.set_fog(cfg: table)`                                                                              | Configures distance fog ({ enabled, color, near, far }).                                                                                |
| `pixos.set_pixel_vfx_time_scale(scale: number)`                                                          | Sets a global playback speed multiplier for active pixel VFX (1 = normal).                                                              |
| `pixos.set_post_effect(name: string, params?: table)`                                                    | Enables a post-processing shader effect and sets its uniform parameters.                                                                |
| `pixos.set_post_processing(cfg: table)`                                                                  | Applies a declarative post-processing config ({ bloom, vignette, colorGrade, focalShift, filmGrain, ... }) to the active zone.          |
| `pixos.set_skybox(shaderName: string)`                                                                   | Switches the active skybox shader at runtime (cosmic, sunset, morning, sky, neon, matrix).                                              |
| `pixos.set_skybox_params(params: table)`                                                                 | Updates runtime uniforms for the active skybox shader ({ timeScale, tint, sunDir, density, ... }).                                      |
| `pixos.set_time_scale(scale: number, durationMs?: number)`                                               | Temporarily scales simulation speed (e.g., 0.25 for dramatic slow-mo).                                                                  |
| `pixos.spawn_decal(opts: table)`                                                                         | Spawns a ground/surface decal ({ pos, x, y, z, shape, size, color, opacity, ttl, fadeOutMs, zBias, wetness }) and returns its decal ID. |
| `pixos.squash_sprite(spriteId: string, scaleX?: number, scaleY?: number, durationMs?: number)`           | Triggers a foot-anchored squash & stretch elastic impulse on a sprite.                                                                  |
| `pixos.trigger_haptics(intensityOrOpts?: number\|table, durationMs?: number)`                            | Triggers tactile haptic rumble on connected gamepads or mobile devices (safe no-op when unsupported).                                   |
| `pixos.tween_post_effect(name: string, params: table, durationMs?: number, disableOnComplete?: boolean)` | Smoothly tweens post-processing shader uniform parameters over time.                                                                    |
| `pixos.update_light(id: string, patch: table)`                                                           | Updates position, color, or intensity of an existing dynamic light.                                                                     |

### Events

| Function                                                        | Description                                                         |
| :-------------------------------------------------------------- | :------------------------------------------------------------------ |
| `pixos.off(eventNameOrId: string, callback?: function)`         | Unsubscribes a previously registered event listener.                |
| `pixos.on(eventName: string, callback: function, opts?: table)` | Subscribes to an engine or custom script event.                     |
| `pixos.once(eventName: string, callback: function)`             | Subscribes to an engine or custom script event for a single firing. |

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

| Function                                                                       | Description                                                                        |
| :----------------------------------------------------------------------------- | :--------------------------------------------------------------------------------- |
| `pixos.clear_hud_timer()`                                                      | Hides and clears the active HUD countdown timer.                                   |
| `pixos.close_menu(menuId?: string)`                                            | Closes the active or specified UI menu.                                            |
| `pixos.consume_menu_action()`                                                  | Returns and clears the latest player menu action, or nil.                          |
| `pixos.hide_action_menu()`                                                     | Hides the tactical unit action menu.                                               |
| `pixos.hide_hud(hudId?: string)`                                               | Hides the HUD or a specific HUD panel.                                             |
| `pixos.hide_interaction_prompt()`                                              | Hides the active interaction prompt.                                               |
| `pixos.open_menu(menuId: string, opts?: table)`                                | Opens a named UI menu.                                                             |
| `pixos.reset_hud()`                                                            | Resets HUD widgets to their default state.                                         |
| `pixos.reset_hud_theme()`                                                      | Restores the default HUD theme.                                                    |
| `pixos.set_hud_theme(theme: table)`                                            | Applies custom theme colors and styles to the HUD.                                 |
| `pixos.set_hud_timer(label: string, seconds: number)`                          | Displays and starts a labeled countdown timer on the HUD.                          |
| `pixos.show_action_menu(opts: table)`                                          | Displays a tactical unit action menu.                                              |
| `pixos.show_banner(text: string, color?: string, durationMs?: number)`         | Displays a full-width tactical phase or skill banner.                              |
| `pixos.show_battle_results(results: table)`                                    | Displays the post-battle summary overlay (XP, gold, drops).                        |
| `pixos.show_combo(count: number, label?: string)`                              | Displays a cascading combo badge (e.g., COMBO x12, CHAIN).                         |
| `pixos.show_damage_number(x: number, y: number, amount: number, opts?: table)` | Spawns a 3D-projected bouncing damage/crit/heal popup.                             |
| `pixos.show_hud(hudId?: string)`                                               | Shows the HUD or a specific HUD panel.                                             |
| `pixos.show_interaction_prompt(text: string, pos?: table)`                     | Shows an interaction prompt near an entity or on the HUD.                          |
| `pixos.toast(text: string, durationMs?: number)`                               | Displays a brief toast notification on screen.                                     |
| `pixos.ui.clear()`                                                             | Removes all declarative HUD widgets, menus, and toasts.                            |
| `pixos.ui.consume_menu(id: string)`                                            | Returns and clears the latest player selection for a declarative HUD menu, or nil. |
| `pixos.ui.counter(id: string, spec: table)`                                    | Creates or updates a declarative HUD numeric/text counter badge.                   |
| `pixos.ui.dismiss_toast(id: string)`                                           | Dismisses an active declarative HUD toast notification by ID.                      |
| `pixos.ui.has_open_menu()`                                                     | Returns true if any declarative HUD menu is currently open.                        |
| `pixos.ui.hide_menu(id?: string)`                                              | Hides a specific declarative HUD menu or all open menus if id is omitted.          |
| `pixos.ui.menu(id: string, spec: table)`                                       | Displays a declarative interactive HUD menu with selectable items.                 |
| `pixos.ui.meter(id: string, spec: table)`                                      | Creates or updates a declarative HUD progress meter (HP, MP, stamina, charge).     |
| `pixos.ui.panel(id: string, spec: table)`                                      | Creates or updates a declarative HUD info panel with title and body/rows.          |
| `pixos.ui.remove(id: string)`                                                  | Removes a declarative HUD widget by ID.                                            |
| `pixos.ui.select_menu(id: string, indexOrValue: number \| string)`             | Programmatically selects an item in an open declarative HUD menu.                  |
| `pixos.ui.set_visible(id: string, visible: boolean)`                           | Shows or hides a declarative HUD widget by ID.                                     |
| `pixos.ui.snapshot()`                                                          | Returns a snapshot table of all active declarative HUD widgets, menus, and toasts. |
| `pixos.ui.toast(msg: string, opts?: table)`                                    | Displays a transient toast notification via the declarative HUD manager.           |
| `pixos.update_health_bar(current: number, max: number, label?: string)`        | Updates the HUD health bar readout.                                                |
| `pixos.update_mp_bar(current: number, max: number, label?: string)`            | Updates the HUD MP/resource bar readout.                                           |
| `pixos.update_stamina_bar(current: number, max: number, label?: string)`       | Updates the HUD stamina bar readout.                                               |
| `pixos.update_turn_order(units: table)`                                        | Updates the tactical turn-order strip on the HUD.                                  |

### Input

| Function                                                                     | Description                                                                                                                                      |
| :--------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------- |
| `pixos.bind_action(action: string, input_type: string, input_value: string)` | Binds an input to an action.                                                                                                                     |
| `pixos.consume_buffered_action(action: string, windowMs?: number)`           | Consumes and returns true once if the named action was pressed within the input buffer window.                                                   |
| `pixos.consume_clicked_target()`                                             | Returns and clears the most recently clicked unified raycast target ({ kind, id, x, y, z, worldX, worldY, worldZ }), or nil.                     |
| `pixos.consume_clicked_tile()`                                               | Returns and clears the most recently clicked map tile, or nil.                                                                                   |
| `pixos.get_action_input(action: string)`                                     | Returns the current input mapping bound to the named action.                                                                                     |
| `pixos.get_clicked_target()`                                                 | Returns the most recently clicked unified raycast target (sprite, 3D object, or elevated tile) without clearing it, or nil.                      |
| `pixos.get_clicked_tile()`                                                   | Returns the most recently clicked tile coordinates without clearing them, or nil.                                                                |
| `pixos.get_hovered_target()`                                                 | Returns the unified 3D raycast hit under the pointer ({ kind: "sprite"\|"object"\|"tile", id, objId, x, y, z, worldX, worldY, worldZ }), or nil. |
| `pixos.get_hovered_tile()`                                                   | Returns the tile currently under the pointer cursor, or nil.                                                                                     |
| `pixos.input_down(key: string)`                                              | Returns true while the specified key or gamepad button is held down.                                                                             |
| `pixos.input_pressed(key: string)`                                           | Returns true on the frame the specified key or gamepad button was pressed.                                                                       |
| `pixos.is_action_active(action: string)`                                     | Checks if an action is currently active (key held).                                                                                              |
| `pixos.is_action_buffered(action: string, windowMs?: number)`                | Returns true if the named action was pressed within the input buffer window (without consuming it).                                              |
| `pixos.is_action_held(action: string)`                                       | Returns true while the named input action is held down.                                                                                          |
| `pixos.is_action_pressed(action: string)`                                    | Returns true on the frame the named input action was pressed.                                                                                    |
| `pixos.is_input_locked()`                                                    | Returns true when player input is currently locked (e.g., during cutscenes).                                                                     |
| `pixos.register_action_hook(action: string, hook: function)`                 | Registers a callback invoked whenever the named input action triggers.                                                                           |
| `pixos.unbind_action(action: string, inputType?: string)`                    | Removes an input binding from a named action.                                                                                                    |

### Inventory

| Function                                                                      | Description                                                            |
| :---------------------------------------------------------------------------- | :--------------------------------------------------------------------- |
| `pixos.add_gold(amount: number)`                                              | Adds (or subtracts) gold in the player inventory.                      |
| `pixos.add_item(itemId: string, action?: boolean)`                            | Adds an item to the player inventory.                                  |
| `pixos.equip_item(charId: string, slotId: string, itemOrId: string \| table)` | Equips an item into the specified character equipment slot.            |
| `pixos.get_item_def(id: string)`                                              | Returns an item definition from the project item database.             |
| `pixos.give_item(charId: string, itemOrId: string \| table, qty?: number)`    | Adds an item to a specific character inventory.                        |
| `pixos.has_item(charId: string, itemId: string, qty?: number)`                | Checks whether a character inventory contains at least qty of an item. |
| `pixos.remove_item(charId: string, itemId: string, qty?: number)`             | Removes an item quantity from a character inventory.                   |
| `pixos.unequip_item(charId: string, slotId: string)`                          | Unequips the item in the specified character equipment slot.           |
| `pixos.use_item(charId: string, itemId: string)`                              | Uses a consumable item on the given character.                         |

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

| Function                                                     | Description                                                                                        |
| :----------------------------------------------------------- | :------------------------------------------------------------------------------------------------- |
| `pixos.get_mode()`                                           | Returns the name of the currently active gameplay mode.                                            |
| `pixos.register_mode(modeId: string, handlers: table)`       | Registers a gameplay mode with { setup, update, teardown, checkInput, onSelect, picker } handlers. |
| `pixos.set_mode(modeId: string, params?: table)`             | Switches to a registered gameplay mode.                                                            |
| `pixos.set_mode_mappings(modeName: string, mappings: table)` | Sets custom input action mappings for a gameplay mode.                                             |

### Network

| Function                                         | Description                                                                                              |
| :----------------------------------------------- | :------------------------------------------------------------------------------------------------------- |
| `pixos.close_chat()`                             | Closes the in-world zone chat drawer.                                                                    |
| `pixos.get_chat_history(limit?: number)`         | Returns recent zone chat messages as an array of { sender, senderId, text, channel, timestamp }.         |
| `pixos.open_chat(options?: table)`               | Opens the in-world zone chat drawer for multiplayer discussions, greetings, and commands.                |
| `pixos.send_action(action: table)`               | Sends a network action to the server.                                                                    |
| `pixos.send_chat(text: string, options?: table)` | Sends a zone chat message (floats a speech bubble, logs to chat history, and broadcasts in multiplayer). |

### Packs & Hooks

| Function                                                                         | Description                                                                         |
| :------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------- |
| `pixos.hooks.apply_filter(hookName: string, initialValue: any, context?: table)` | Pipes a value through all registered filter hooks for `hookName` in priority order. |
| `pixos.hooks.emit(hookName: string, payload?: table)`                            | Emits a named action hook to all subscribed packs and scripts.                      |
| `pixos.hooks.filter(hookName: string, fn: function, opts?: table)`               | Registers a middleware filter `(value, context) -> nextValue` for a hook pipeline.  |
| `pixos.hooks.list()`                                                             | Lists all currently registered action and filter hook names.                        |
| `pixos.hooks.off(registrationId: string)`                                        | Unsubscribes a previously registered action or filter hook by ID.                   |
| `pixos.hooks.on(hookName: string, fn: function, opts?: table)`                   | Subscribes a Lua callback to a named action hook (supports wildcards and priority). |
| `pixos.hooks.once(hookName: string, fn: function, opts?: table)`                 | Subscribes a one-shot Lua callback to a named action hook.                          |
| `pixos.pack_params(packIdOrNamespace: string)`                                   | Returns the resolved configuration parameters for a mounted .pxpack plugin.         |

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
| `pixos.quick_save(action?: boolean)`                                            | Saves the current game state to the quick-save slot.                |
| `pixos.save(slotId?: string \| number, name?: string, action?: boolean)`        | Saves the current game state to the specified save slot.            |

### Sprites

| Function                                                                                                    | Description                                                                                          |
| :---------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------- |
| `pixos.destroy_object(objectId: string)`                                                                    | Removes a 3D object from the active zone and clears its physics and light.                           |
| `pixos.destroy_sprite(spriteId: string)`                                                                    | Removes a sprite from the active zone and clears its physics and light.                              |
| `pixos.get_avatar()`                                                                                        | Returns the active player avatar sprite.                                                             |
| `pixos.get_caller()`                                                                                        | Gets the sprite that triggered this script.                                                          |
| `pixos.get_sprite(spriteId: string)`                                                                        | Returns the sprite instance for the given ID, or nil.                                                |
| `pixos.get_sprite_pos(spriteId: string)`                                                                    | Returns the current {x, y, z} position of a sprite.                                                  |
| `pixos.get_subject()`                                                                                       | Gets the subject sprite (e.g., the one being interacted with).                                       |
| `pixos.hide_object(objectId: string)`                                                                       | Hides a 3D object and disables its blocking collision.                                               |
| `pixos.hide_sprite(spriteId: string)`                                                                       | Hides a sprite and disables its blocking collision.                                                  |
| `pixos.move_sprite(sprite_id: string, location: table, running?: boolean)`                                  | Moves a sprite to a location.                                                                        |
| `pixos.move_to(spriteId: string, x: number, y: number, opts?: table)`                                       | Pathfinds and smoothly moves a sprite to tile coordinates (x, y).                                    |
| `pixos.play_sprite_anim(spriteId: string, animName: string, opts?: table)`                                  | Plays a named Sprite v2 pose animation (idle, walk, attack, lift, throw, hit, etc.).                 |
| `pixos.remove_sprite_layer(spriteId: string, slot: string)`                                                 | Removes an overlay layer slot from a sprite.                                                         |
| `pixos.set_sprite_facing(spriteId: string, direction: string)`                                              | Sets the facing direction of a sprite (up, down, left, right).                                       |
| `pixos.set_sprite_layer(spriteId: string, slot: string, defOrSrc: string \| table, tint?: string \| table)` | Attaches or replaces a modular overlay layer (hair, armor, weapon, etc.) on a sprite.                |
| `pixos.set_sprite_layer_visible(spriteId: string, slot: string, visible: boolean)`                          | Toggles visibility of a modular overlay layer on a sprite.                                           |
| `pixos.set_sprite_pos(spriteId: string, x: number, y: number, z?: number)`                                  | Teleports a sprite to the given coordinates.                                                         |
| `pixos.set_sprite_tint(spriteId: string, slotOrTint: string \| table, maybeTint?: string \| table)`         | Sets the color tint of a sprite or a specific overlay layer slot.                                    |
| `pixos.show_object(objectId: string)`                                                                       | Makes a previously hidden 3D object visible again and restores its static collision body if enabled. |
| `pixos.show_sprite(spriteId: string)`                                                                       | Makes a previously hidden sprite visible again and restores its blocking physics body if enabled.    |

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

| Function                                                                             | Description                                                                                                                                |
| :----------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| `pixos.check_hit_cone(origin: string\|table, target: string\|table, opts?: table)`   | Checks whether target lies within a directional melee/attack cone from origin, returning { hit, distance, effectiveDistance, zDiff, dot }. |
| `pixos.check_hit_radius(origin: string\|table, target: string\|table, opts?: table)` | Checks whether target lies within a circular AoE radius around origin, returning { hit, distance, effectiveDistance, zDiff }.              |
| `pixos.clear_tile_highlights()`                                                      | Clears all tactical tile highlights.                                                                                                       |
| `pixos.clear_tile_overlay(layer: number)`                                            | Clears a layer of the GPU tactical tile overlay.                                                                                           |
| `pixos.find_path(from: table, to: table, opts?: table)`                              | Computes a walkable grid path between two tile coordinates.                                                                                |
| `pixos.get_geo_effects_at(x: number, y: number)`                                     | Returns active tile-zone effects on tile (x, y).                                                                                           |
| `pixos.highlight_tile(x: number, y: number, color?: string)`                         | Highlights a single map tile on the tactical overlay.                                                                                      |
| `pixos.highlight_tiles(tiles: table, color?: string)`                                | Highlights a list of map tiles on the tactical overlay.                                                                                    |
| `pixos.highlight_units(units: table, style?: string \| table)`                       | Highlights a set of unit sprites on the tactical battlefield.                                                                              |
| `pixos.lift_unit(carrierId: string, targetId: string)`                               | Stacks target unit onto carrier unit for Lift/Throw towers.                                                                                |
| `pixos.resolve_geo_chain(symbolId: string, x: number, y: number, label?: string)`    | Triggers a tile-zone flood-fill chain reaction and returns the chain timeline.                                                             |
| `pixos.set_tile_overlay(layer: number, tiles: table, value?: number)`                | Paints tactical range/cursor/path tiles onto the GPU RGBA8 grid overlay.                                                                   |
| `pixos.throw_unit(carrierId: string, tx: number, ty: number, opts?: table)`          | Detaches carried unit and animates a 3D parabolic throw arc to (tx, ty).                                                                   |

### Utility

| Function                                       | Description                                                                                                                            |
| :--------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------- |
| `pixos.as_array(tbl: table)`                   | Converts a Lua table into a dense JavaScript array.                                                                                    |
| `pixos.as_obj(tableVal: table)`                | Converts a Lua table into a plain JS object for engine interop.                                                                        |
| `pixos.as_table(jsVal: any)`                   | Converts a JS array or object into a Lua table.                                                                                        |
| `pixos.clear_interval(id: number)`             | Cancels a repeating timer previously created with pixos.set_interval.                                                                  |
| `pixos.emit(eventName: string, payload?: any)` | Emits a custom engine event.                                                                                                           |
| `pixos.from(iterable: any)`                    | Creates a Lua sequence from an array or iterable.                                                                                      |
| `pixos.get_dt()`                               | Returns the clamped, time-scaled frame delta in seconds (<= 0.1s) for frame-rate-independent gameplay across 30Hz/60Hz/120Hz displays. |
| `pixos.get_dt_ms()`                            | Returns the clamped, time-scaled frame delta in milliseconds (<= 100ms) for timers and cooldowns.                                      |
| `pixos.get_sim_time()`                         | Returns the deterministic accumulated simulation clock time in milliseconds.                                                           |
| `pixos.get_time_scale()`                       | Returns the active simulation time scale multiplier (1.0 = normal speed).                                                              |
| `pixos.length(collection: table)`              | Returns the number of elements in a table or JS array.                                                                                 |
| `pixos.load_scripts(scripts: table)`           | Loads additional script modules.                                                                                                       |
| `pixos.log(...args: any)`                      | Writes a diagnostic message to the engine script console.                                                                              |
| `pixos.reload_scripts()`                       | Reloads all scripts in the current zone (Hot Reload).                                                                                  |
| `pixos.set_interval(fn: function, ms: number)` | Schedules a repeating callback every ms milliseconds.                                                                                  |
| `pixos.sync(actions: table)`                   | Executes async actions in sequence and waits for completion.                                                                           |
| `pixos.to(target: table, duration?: number)`   | Creates a tween/transition target specification.                                                                                       |
| `pixos.wait(ms: number)`                       | Suspends an async sequence for the given number of milliseconds.                                                                       |

### Zone

| Function                                                                                                    | Description                                                                                                                                                                             |
| :---------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pixos.add_trigger_volume(spec: table)`                                                                     | Registers a spatial trigger volume in the active zone.                                                                                                                                  |
| `pixos.build_procedural_zone(zoneId: string, specTable: table)`                                             | Sandboxed procedural terrain builder for generated dungeon or zone floors.                                                                                                              |
| `pixos.can_jump_to(x: number, y: number, z: number, ignoreSpriteId?: string)`                               | Checks whether an airborne sprite at altitude z can jump into or over (x, y). Blocks tall 3D objects unless z clears their top, and blocks non-walkable tiles unless allowJump is true. |
| `pixos.can_walk(x: number, y: number, ignoreSpriteId?: string, opts?: { z?: number, stepHeight?: number })` | Checks whether world coordinates (x, y) can be walked onto, respecting 3D object step-over height and terrain elevation.                                                                |
| `pixos.get_cell_height(x: number, y: number, currentZ?: number)`                                            | Returns the terrain or elevated deck height at tile (x, y). Defaults currentZ to the active avatar Z so overpasses and underpasses disambiguate automatically.                          |
| `pixos.get_current_zone_id()`                                                                               | Returns the ID of the currently active zone or nil if none is loaded.                                                                                                                   |
| `pixos.get_world()`                                                                                         | Returns the world object containing all zones.                                                                                                                                          |
| `pixos.get_zone()`                                                                                          | Returns the current active zone object.                                                                                                                                                 |
| `pixos.get_zone_stack_depth()`                                                                              | Returns the number of stacked parent zones currently saved on the zone stack.                                                                                                           |
| `pixos.is_layer_visible(layerName: string)`                                                                 | Returns whether the given named biome/state layer is currently visible.                                                                                                                 |
| `pixos.load_zone(zone_name: string)`                                                                        | Loads a zone from the package and transitions to it.                                                                                                                                    |
| `pixos.load_zone_from_zip(zone_name: string, zip: ZipObject)`                                               | Loads a zone from a specific zip package.                                                                                                                                               |
| `pixos.pop_zone(opts?: table)`                                                                              | Pops the top zone from the zone stack and restores the previous zone state and player position.                                                                                         |
| `pixos.push_zone(zoneId: string, opts?: table)`                                                             | Pushes the current zone onto the zone stack and transitions to a sub-zone (e.g., interior or battle arena) so it can be restored with pop_zone.                                         |
| `pixos.remove_all_zones()`                                                                                  | Unloads all currently loaded zones from the world.                                                                                                                                      |
| `pixos.remove_trigger_volume(id: string)`                                                                   | Removes a spatial trigger volume from the active zone by ID.                                                                                                                            |
| `pixos.run_trigger(triggerId: string, context?: table)`                                                     | Invokes a named trigger handler in the active zone.                                                                                                                                     |
| `pixos.set_layer_visible(layerName: string, visible?: boolean)`                                             | Shows or hides all sprites and 3D props tagged with the given named biome/state layer.                                                                                                  |
| `pixos.transition_zone(zoneId: string, effect?: string, duration?: number, targetPos?: table)`              | Transitions to another zone with an optional transition effect, duration, and spawn position.                                                                                           |
| `pixos.travel_portal(portalId: string)`                                                                     | Travels through a named portal in the current zone.                                                                                                                                     |

<!-- END GENERATED PIXOSCRIPT API -->

## Sandbox Restrictions

PixoScript cannot:

- Access the network
- Read/write arbitrary files
- Execute shell commands
- Access browser DOM directly

All capabilities must be granted explicitly via the `pixos.*` API.
