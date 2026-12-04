# PixoScript Runtime API Reference

> Canonical reference synced with `packages/core-js/src/engine/scripting/PixoScriptLibrary.js`.
> All engine capabilities are exposed exclusively through the sandboxed `pixos.*` namespace (there are no `game.*` or `entity.*` globals).

## 1. World, Zones & Procedural Maps

- `pixos.get_world()` — Returns the active `World` instance.
- `pixos.get_zone()` — Returns the current `Zone`.
- `pixos.load_map(mapId)` / `pixos.set_zone(mapId)` — Loads and switches to a zone by ID.
- `pixos.build_procedural_zone(zoneId, specTable)` — Sandboxed procedural zone builder (`{ cells, heights, bounds, attributes }`) for Item World and procedural dungeons.

## 2. Modes & Input

- `pixos.register_mode(id, config)` / `pixos.set_mode(id)` / `pixos.switch_mode(id)` — Registers and transitions game modes (`hub`, `tactics`, `assembly`, `item_world`).
- `pixos.is_action_active(action)` / `pixos.is_action_pressed(action)` — Reads mode-mapped input state.
- `pixos.input_down(action)` / `pixos.input_pressed(action)` — Alias input helpers.

## 3. HD-2D Tactical Camera & Screen FX

- `pixos.camera_hd2d_preset()` — Applies HD-2D diorama projection (`fov = 26°`, `distance = 26`, `zNear = 1.0`, `zFar = 160.0`).
- `pixos.camera_snap_yaw(deltaDeg)` — Smoothly snaps camera yaw by `±90°` across 4 isometric quadrants.
- `pixos.camera_cycle_pitch()` — Cycles tactical / high-elevation / dramatic pitch angles.
- `pixos.camera_push_cutaway(opts)` / `pixos.camera_pop_cutaway(durationMs)` — Pushes/pops cinematic skill cutaways.
- `pixos.screen_shake(intensity, durationSec)` — Triggers `CameraEffects` screen shake.
- `pixos.hit_stop(ms)` — Freezes simulation for impact freeze-frames while camera shake continues.
- `pixos.set_time_scale(scale, durationMs)` — Temporarily scales simulation time.

## 4. Sprites (v2), Lift/Throw & Tactical Grid

- `pixos.move_sprite(id, dx, dy)` / `pixos.set_sprite_pos(id, x, y, z)` — Moves sprites in world space.
- `pixos.play_sprite_anim(id, animName, opts)` — Plays named multi-pose animations (`idle`, `walk`, `jump`, `lift`, `throw`, `attack`, `skill`, `hit`, `weak`).
- `pixos.lift_unit(carrierId, targetId)` — Stacks a unit vertically onto `carrierId`.
- `pixos.throw_unit(carrierId, tx, ty, opts)` — Launches the carried unit along a 3D parabolic arc.
- `pixos.set_tile_overlay(layer, tiles, value)` / `pixos.clear_tile_overlay(layer)` — Paints tactical Move/Attack/Cursor/Path layers onto the GPU `RGBA8` overlay texture.
- `pixos.resolve_geo_chain(symbolId, x, y)` / `pixos.get_geo_effects_at(x, y)` — Resolves Geo Symbol destruction flood-fill chains and queries active tile Geo effects.

## 5. Combat HUD, Cutscenes & AudioSystem

- `pixos.show_damage_number(x, y, amount, opts)` — Spawns 3D-projected bouncing damage/crit/heal popups.
- `pixos.show_combo(count, label)` / `pixos.show_banner(text, color, durationMs)` — Shows combo badges and phase banners.
- `pixos.show_action_menu(opts)` / `pixos.show_battle_results(opts)` — Shows tactical menus and victory results.
- `pixos.play_pxc_cutscene(path, opts)` / `pixos.play_pxc_script(script, opts)` — Executes SpritzCut 2.0 cutscenes (VN Backdrop Mode or Live 3D Stage Mode).
- `pixos.play_music(src, opts)` / `pixos.crossfade_music(src, opts)` / `pixos.stop_music(fadeOutSec)` — Unified WebAudio `AudioSystem` playback with `loopStart`/`loopEnd` support.
- `pixos.play_sound(src, opts)` / `pixos.set_volume(channel, vol)` — Plays SFX and controls channel mixer levels.
