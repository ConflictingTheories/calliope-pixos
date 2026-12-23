/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – PixoScript Language Definition
 * Monaco Editor language definition for PixoScript (.pxs files).
 * PixoScript is a Lua-based scripting language with extensions
 * for the PixoSpritz game engine.
 */

/**
 * PixoScript API documentation for autocompletion
 */
export const PIXOS_API = {
  // Zone Management
  'pixos.load_zone': {
    signature: 'load_zone(zone_name: string)',
    description: 'Loads a zone from the package and transitions to it.',
    params: ['zone_name: Path to zone JSON file (e.g., "maps/village.json")'],
    returns: 'Promise that resolves when zone is loaded',
    example: 'pixos.sync({ pixos.load_zone_from_zip("maps/cave.json", zip) })',
    category: 'Zone',
  },
  'pixos.load_zone_from_zip': {
    signature: 'load_zone_from_zip(zone_name: string, zip: ZipObject)',
    description: 'Loads a zone from a specific zip package.',
    params: ['zone_name: Path to zone JSON', 'zip: Zip archive reference'],
    returns: 'Promise that resolves when zone is loaded',
    category: 'Zone',
  },
  'pixos.get_zone': {
    signature: 'get_zone()',
    description: 'Returns the current active zone object.',
    returns: 'Zone object',
    category: 'Zone',
  },
  'pixos.get_world': {
    signature: 'get_world()',
    description: 'Returns the world object containing all zones.',
    returns: 'World object',
    category: 'Zone',
  },
  'pixos.build_procedural_zone': {
    signature: 'build_procedural_zone(zoneId: string, specTable: table)',
    description: 'Sandboxed procedural terrain builder for generated dungeon or zone floors.',
    params: ['zoneId: Target zone ID', 'specTable: { cells, heights, bounds, attributes }'],
    returns: 'boolean',
    category: 'Zone',
  },
  'pixos.push_zone': {
    signature: 'push_zone(zoneId: string, opts?: table)',
    description:
      'Pushes the current zone onto the zone stack and transitions to a sub-zone (e.g., interior or battle arena) so it can be restored with pop_zone.',
    params: ['zoneId: Target zone ID', 'opts: Optional transition/spawn options'],
    returns: 'Promise<boolean>',
    category: 'Zone',
  },
  'pixos.pop_zone': {
    signature: 'pop_zone(opts?: table)',
    description:
      'Pops the top zone from the zone stack and restores the previous zone state and player position.',
    params: ['opts: Optional transition options'],
    returns: 'Promise<boolean>',
    category: 'Zone',
  },
  'pixos.get_zone_stack_depth': {
    signature: 'get_zone_stack_depth()',
    description: 'Returns the number of stacked parent zones currently saved on the zone stack.',
    returns: 'number',
    category: 'Zone',
  },
  'pixos.check_hit_cone': {
    signature: 'check_hit_cone(origin: string|table, target: string|table, opts?: table)',
    description:
      'Checks whether target lies within a directional melee/attack cone from origin, returning { hit, distance, effectiveDistance, zDiff, dot }.',
    params: [
      'origin: Sprite ID or {x, y, z, facing}',
      'target: Sprite ID or {x, y, z}',
      'opts: { range, zTolerance, minDot, pointBlank, facing, dirX, dirY, includeRadii }',
    ],
    returns: 'table',
    category: 'Tactics',
  },
  'pixos.check_hit_radius': {
    signature: 'check_hit_radius(origin: string|table, target: string|table, opts?: table)',
    description:
      'Checks whether target lies within a circular AoE radius around origin, returning { hit, distance, effectiveDistance, zDiff }.',
    params: [
      'origin: Sprite ID or {x, y, z}',
      'target: Sprite ID or {x, y, z}',
      'opts: { radius, zTolerance, includeRadii }',
    ],
    returns: 'table',
    category: 'Tactics',
  },

  // 2.5HD Tactical Camera & FX
  'pixos.camera_hd2d_preset': {
    signature: 'camera_hd2d_preset()',
    description: 'Configures the camera with the 2.5HD diorama projection (FOV 26°, dist 26).',
    category: 'Camera',
  },
  'pixos.camera_snap_yaw': {
    signature: 'camera_snap_yaw(deltaDeg: number)',
    description: 'Smoothly rotates tactical camera yaw by ±90° across 4 isometric quadrants.',
    params: ['deltaDeg: Yaw delta in degrees (-90 or 90)'],
    category: 'Camera',
  },
  'pixos.camera_cycle_pitch': {
    signature: 'camera_cycle_pitch()',
    description: 'Cycles through tactical, high-elevation, and dramatic camera pitch presets.',
    category: 'Camera',
  },
  'pixos.camera_push_cutaway': {
    signature: 'camera_push_cutaway(opts: table)',
    description: 'Pushes a temporary cinematic cutaway camera onto the camera stack.',
    params: ['opts: { target, yaw, pitch, distance, fov, durationMs }'],
    category: 'Camera',
  },
  'pixos.camera_pop_cutaway': {
    signature: 'camera_pop_cutaway(durationMs?: number)',
    description: 'Restores the previous tactical camera from the cutaway stack.',
    category: 'Camera',
  },
  'pixos.hit_stop': {
    signature: 'hit_stop(ms: number)',
    description:
      'Freezes gameplay simulation for impact freeze-frames while camera shake continues.',
    category: 'Effects',
  },
  'pixos.set_time_scale': {
    signature: 'set_time_scale(scale: number, durationMs?: number)',
    description: 'Temporarily scales simulation speed (e.g., 0.25 for dramatic slow-mo).',
    category: 'Effects',
  },
  'pixos.get_dt': {
    signature: 'get_dt()',
    description:
      'Returns the clamped, time-scaled frame delta in seconds (<= 0.1s) for frame-rate-independent gameplay across 30Hz/60Hz/120Hz displays.',
    returns: 'number',
    example: 'local speed = 4.5 * pixos.get_dt()',
    category: 'Utility',
  },
  'pixos.get_dt_ms': {
    signature: 'get_dt_ms()',
    description:
      'Returns the clamped, time-scaled frame delta in milliseconds (<= 100ms) for timers and cooldowns.',
    returns: 'number',
    example: 'cooldown = math.max(0, cooldown - pixos.get_dt_ms())',
    category: 'Utility',
  },
  'pixos.get_time_scale': {
    signature: 'get_time_scale()',
    description: 'Returns the active simulation time scale multiplier (1.0 = normal speed).',
    returns: 'number',
    category: 'Utility',
  },
  'pixos.get_sim_time': {
    signature: 'get_sim_time()',
    description: 'Returns the deterministic accumulated simulation clock time in milliseconds.',
    returns: 'number',
    category: 'Utility',
  },

  // Sprite v2, Lift/Throw, & Tactical Grid
  'pixos.play_sprite_anim': {
    signature: 'play_sprite_anim(spriteId: string, animName: string, opts?: table)',
    description:
      'Plays a named Sprite v2 pose animation (idle, walk, attack, lift, throw, hit, etc.).',
    category: 'Sprites',
  },
  'pixos.lift_unit': {
    signature: 'lift_unit(carrierId: string, targetId: string)',
    description: 'Stacks target unit onto carrier unit for Lift/Throw towers.',
    returns: 'boolean',
    category: 'Tactics',
  },
  'pixos.throw_unit': {
    signature: 'throw_unit(carrierId: string, tx: number, ty: number, opts?: table)',
    description: 'Detaches carried unit and animates a 3D parabolic throw arc to (tx, ty).',
    returns: 'boolean',
    category: 'Tactics',
  },
  'pixos.set_tile_overlay': {
    signature: 'set_tile_overlay(layer: number, tiles: table, value?: number)',
    description: 'Paints tactical range/cursor/path tiles onto the GPU RGBA8 grid overlay.',
    category: 'Tactics',
  },
  'pixos.clear_tile_overlay': {
    signature: 'clear_tile_overlay(layer: number)',
    description: 'Clears a layer of the GPU tactical tile overlay.',
    category: 'Tactics',
  },
  'pixos.resolve_geo_chain': {
    signature: 'resolve_geo_chain(symbolId: string, x: number, y: number, label?: string)',
    description: 'Triggers a tile-zone flood-fill chain reaction and returns the chain timeline.',
    category: 'Tactics',
  },
  'pixos.get_geo_effects_at': {
    signature: 'get_geo_effects_at(x: number, y: number)',
    description: 'Returns active tile-zone effects on tile (x, y).',
    category: 'Tactics',
  },

  // Combat HUD
  'pixos.show_damage_number': {
    signature: 'show_damage_number(x: number, y: number, amount: number, opts?: table)',
    description: 'Spawns a 3D-projected bouncing damage/crit/heal popup.',
    category: 'HUD',
  },
  'pixos.show_combo': {
    signature: 'show_combo(count: number, label?: string)',
    description: 'Displays a cascading combo badge (e.g., COMBO x12, CHAIN).',
    category: 'HUD',
  },
  'pixos.show_banner': {
    signature: 'show_banner(text: string, color?: string, durationMs?: number)',
    description: 'Displays a full-width tactical phase or skill banner.',
    category: 'HUD',
  },
  'pixos.show_action_menu': {
    signature: 'show_action_menu(opts: table)',
    description: 'Displays a tactical unit action menu.',
    category: 'HUD',
  },

  // AudioSystem
  'pixos.crossfade_music': {
    signature: 'crossfade_music(src: string, opts?: table)',
    description: 'Crossfades smoothly to a new BGM track via AudioSystem.',
    category: 'Audio',
  },

  // Flag/State Management
  'pixos.set_flag': {
    signature: 'set_flag(key: string, value: any)',
    description: 'Sets a persistent game flag. Flags are saved with game state.',
    params: ['key: Flag identifier', 'value: Any serializable value'],
    example: 'pixos.set_flag("quest_complete", true)',
    category: 'Flags',
  },
  'pixos.get_flag': {
    signature: 'get_flag(key: string)',
    description: 'Gets the value of a game flag.',
    params: ['key: Flag identifier'],
    returns: 'Flag value or nil if not set',
    example: 'local completed = pixos.get_flag("quest_complete")',
    category: 'Flags',
  },
  'pixos.has_flag': {
    signature: 'has_flag(key: string)',
    description: 'Checks if a flag exists.',
    params: ['key: Flag identifier'],
    returns: 'true if flag exists, false otherwise',
    category: 'Flags',
  },
  'pixos.add_flag': {
    signature: 'add_flag(key: string, value: any)',
    description: 'Adds a new flag (convenience wrapper for set_flag).',
    params: ['key: Flag identifier', 'value: Any serializable value'],
    category: 'Flags',
  },
  'pixos.all_flags': {
    signature: 'all_flags()',
    description: 'Returns all game flags as a table.',
    returns: 'Table of all flags',
    category: 'Flags',
  },

  // Cutscene System
  'pixos.play_cutscene': {
    signature: 'play_cutscene(name: string)',
    description:
      'Plays a .pxc cutscene file, .vfx.json timeline, inline @-script, or registered cutscene.',
    params: ['name: Path to .pxc/.vfx.json file, inline .pxc script, or cutscene name'],
    example: 'pixos.play_cutscene("cutscenes/intro.pxc")',
    category: 'Cutscene',
  },
  'pixos.skip_cutscene': {
    signature: 'skip_cutscene()',
    description: 'Skips the currently playing cutscene.',
    category: 'Cutscene',
  },
  'pixos.is_cutscene_playing': {
    signature: 'is_cutscene_playing()',
    description: 'Returns true while a SpritzCut (.pxc) cutscene is actively playing.',
    returns: 'boolean',
    category: 'Cutscene',
  },

  // Dialogue, Floating Speech Bubbles & Chat/Text Input
  'pixos.sprite_dialogue': {
    signature: 'sprite_dialogue(sprite_id: string, text: string, options?: table)',
    description: 'Shows a dialogue bubble above a sprite.',
    params: [
      'sprite_id: Sprite identifier',
      'text: Dialogue text',
      'options: {duration, style, onClose}',
    ],
    example: 'pixos.sync({ pixos.sprite_dialogue("npc_elder", "Welcome, traveler!") })',
    category: 'Dialogue',
  },
  'pixos.show_bubble': {
    signature: 'show_bubble(sprite_id: string, text: string, options?: table)',
    description:
      'Displays a floating in-scene speech bubble above a sprite or 3D object (distinct from the HUD textbox).',
    params: [
      'sprite_id: Sprite or object ID (or "avatar")',
      'text: Bubble text (empty clears)',
      'options: { duration, style: "default"|"thought"|"shout"|"whisper"|"emote"|"system", speaker, broadcast, wait }',
    ],
    example:
      'pixos.show_bubble("npc_guard", "Halt! Who goes there?", { style = "shout", duration = 2600 })',
    category: 'Dialogue',
  },
  'pixos.say': {
    signature: 'say(sprite_id: string, text: string, options?: table)',
    description: 'Alias for pixos.show_bubble — floats an in-scene speech bubble over a sprite.',
    params: [
      'sprite_id: Sprite or object ID',
      'text: Bubble text',
      'options: { duration, style, speaker, broadcast, wait }',
    ],
    example: 'pixos.say("avatar", "Let us explore!", { duration = 2500, broadcast = true })',
    category: 'Dialogue',
  },
  'pixos.hide_bubble': {
    signature: 'hide_bubble(sprite_id?: string)',
    description:
      'Hides a sprite floating speech bubble (or all active bubbles in the zone if omitted).',
    params: ['sprite_id: Optional sprite or object ID'],
    category: 'Dialogue',
  },
  'pixos.set_greeting': {
    signature: 'set_greeting(sprite_id_or_text: string, maybe_text?: string, options?: table)',
    description: 'Sets a sprite or avatar greeting and floats it in an in-scene speech bubble.',
    params: ['sprite_id_or_text: Sprite ID (or text for avatar)', 'maybe_text: Greeting text'],
    example: 'pixos.set_greeting("avatar", "Looking for a party!")',
    category: 'Dialogue',
  },
  'pixos.prompt_input': {
    signature: 'prompt_input(prompt: string, options?: table)',
    description:
      'Opens a modal text-input prompt for passwords, riddles, names, or greetings and resolves to the entered string (or nil if cancelled).',
    params: [
      'prompt: Prompt question or riddle text',
      'options: { placeholder, defaultValue, maxLength, password, speaker, submitLabel, cancelLabel, showBubble }',
    ],
    returns: 'Promise<string | nil>',
    example:
      'local pw = pixos.prompt_input("Speak the password:", { password = true, speaker = "Gatekeeper" })',
    category: 'Dialogue',
  },
  'pixos.ask_input': {
    signature: 'ask_input(prompt: string, options?: table)',
    description:
      'Alias for pixos.prompt_input — prompts the player for text input (riddles, passwords, greetings).',
    params: ['prompt: Prompt text', 'options: Input prompt options'],
    returns: 'Promise<string | nil>',
    example:
      'local ans = pixos.ask_input("What walks on four legs at dawn?", { speaker = "Sphinx" })',
    category: 'Dialogue',
  },
  'pixos.open_chat': {
    signature: 'open_chat(options?: table)',
    description:
      'Opens the in-world zone chat drawer for multiplayer discussions, greetings, and commands.',
    params: ['options: { channel, placeholder }'],
    category: 'Network',
  },
  'pixos.close_chat': {
    signature: 'close_chat()',
    description: 'Closes the in-world zone chat drawer.',
    category: 'Network',
  },
  'pixos.send_chat': {
    signature: 'send_chat(text: string, options?: table)',
    description:
      'Sends a zone chat message (floats a speech bubble, logs to chat history, and broadcasts in multiplayer).',
    params: ['text: Chat message', 'options: { channel, style, broadcast, showBubble }'],
    returns: 'table | nil',
    category: 'Network',
  },
  'pixos.get_chat_history': {
    signature: 'get_chat_history(limit?: number)',
    description:
      'Returns recent zone chat messages as an array of { sender, senderId, text, channel, timestamp }.',
    params: ['limit: Max messages to return (default 50)'],
    returns: 'table',
    category: 'Network',
  },

  // Sprite Control
  'pixos.move_sprite': {
    signature: 'move_sprite(sprite_id: string, location: table, running?: boolean)',
    description: 'Moves a sprite to a location.',
    params: [
      'sprite_id: Sprite identifier',
      'location: {x, y} or {row, col}',
      'running: Use run animation',
    ],
    example: 'pixos.sync({ pixos.move_sprite("hero", {5, 10}, true) })',
    category: 'Sprites',
  },
  'pixos.get_caller': {
    signature: 'get_caller()',
    description: 'Gets the sprite that triggered this script.',
    returns: 'Sprite object or nil',
    category: 'Sprites',
  },
  'pixos.get_subject': {
    signature: 'get_subject()',
    description: 'Gets the subject sprite (e.g., the one being interacted with).',
    returns: 'Sprite object or nil',
    category: 'Sprites',
  },

  // Camera Control
  'pixos.look_at': {
    signature: 'look_at(position: table, target: table, up: table)',
    description: 'Sets camera view matrix.',
    params: [
      'position: Camera position {x, y, z}',
      'target: Look-at target {x, y, z}',
      'up: Up direction {x, y, z}',
    ],
    category: 'Camera',
  },

  // Audio
  'pixos.stop_audio': {
    signature: 'stop_audio(name?: string)',
    description: 'Stops a specific audio track or all audio if name omitted.',
    params: ['name: Optional audio resource name'],
    category: 'Audio',
  },
  'pixos.set_volume': {
    signature: 'set_volume(level: number)',
    description: 'Sets the master volume.',
    params: ['level: 0.0 - 1.0'],
    category: 'Audio',
  },

  // Transitions & Effects
  'pixos.screen_shake': {
    signature: 'screen_shake(intensity: number, duration: number)',
    description: 'Shakes the camera/screen.',
    params: ['intensity: Shake magnitude', 'duration: Time in ms'],
    category: 'Effects',
  },

  // Input
  'pixos.bind_action': {
    signature: 'bind_action(action: string, input_type: string, input_value: string)',
    description: 'Binds an input to an action.',
    params: [
      'action: Action name',
      'input_type: "keyboard", "mouse", "gamepad"',
      'input_value: Key/button',
    ],
    category: 'Input',
  },
  'pixos.is_action_active': {
    signature: 'is_action_active(action: string)',
    description: 'Checks if an action is currently active (key held).',
    returns: 'boolean',
    category: 'Input',
  },

  // Networking
  'pixos.send_action': {
    signature: 'send_action(action: table)',
    description: 'Sends a network action to the server.',
    params: ['action: Action data to send'],
    category: 'Network',
  },

  // Utility
  'pixos.sync': {
    signature: 'sync(actions: table)',
    description: 'Executes async actions in sequence and waits for completion.',
    params: ['actions: Array of async action functions'],
    example: `pixos.sync({
  pixos.sprite_dialogue("npc", "Hello!"),
  pixos.move_sprite("hero", {5, 5}),
})`,
    category: 'Utility',
  },
  'pixos.load_scripts': {
    signature: 'load_scripts(scripts: table)',
    description: 'Loads additional script modules.',
    params: ['scripts: Array of script paths'],
    category: 'Utility',
  },
  'pixos.reload_scripts': {
    signature: 'reload_scripts()',
    description: 'Reloads all scripts in the current zone (Hot Reload).',
    category: 'Utility',
  },

  // Extended Zone, Navigation & Portals
  'pixos.transition_zone': {
    signature:
      'transition_zone(zoneId: string, effect?: string, duration?: number, targetPos?: table)',
    description:
      'Transitions to another zone with an optional transition effect, duration, and spawn position.',
    category: 'Zone',
  },
  'pixos.travel_portal': {
    signature: 'travel_portal(portalId: string)',
    description: 'Travels through a named portal in the current zone.',
    category: 'Zone',
  },
  'pixos.remove_all_zones': {
    signature: 'remove_all_zones()',
    description: 'Unloads all currently loaded zones from the world.',
    category: 'Zone',
  },
  'pixos.add_trigger_volume': {
    signature: 'add_trigger_volume(spec: table)',
    description: 'Registers a spatial trigger volume in the active zone.',
    category: 'Zone',
  },
  'pixos.run_trigger': {
    signature: 'run_trigger(triggerId: string, context?: table)',
    description: 'Invokes a named trigger handler in the active zone.',
    category: 'Zone',
  },
  'pixos.can_walk': {
    signature:
      'can_walk(x: number, y: number, ignoreSpriteId?: string, opts?: { z?: number, stepHeight?: number })',
    description:
      'Checks whether world coordinates (x, y) can be walked onto, respecting 3D object step-over height and terrain elevation.',
    returns: 'boolean',
    category: 'Zone',
  },
  'pixos.can_jump_to': {
    signature: 'can_jump_to(x: number, y: number, z: number, ignoreSpriteId?: string)',
    description:
      'Checks whether an airborne sprite at altitude z can jump into or over (x, y). Blocks tall 3D objects unless z clears their top, and blocks non-walkable tiles unless allowJump is true.',
    returns: 'boolean',
    category: 'Zone',
  },
  'pixos.get_cell_height': {
    signature: 'get_cell_height(x: number, y: number, currentZ?: number)',
    description:
      'Returns the terrain or elevated deck height at tile (x, y). Defaults currentZ to the active avatar Z so overpasses and underpasses disambiguate automatically.',
    returns: 'number',
    category: 'Zone',
  },
  'pixos.find_path': {
    signature: 'find_path(from: table, to: table, opts?: table)',
    description: 'Computes a walkable grid path between two tile coordinates.',
    returns: 'table',
    category: 'Tactics',
  },
  'pixos.highlight_tile': {
    signature: 'highlight_tile(x: number, y: number, color?: string)',
    description: 'Highlights a single map tile on the tactical overlay.',
    category: 'Tactics',
  },
  'pixos.highlight_tiles': {
    signature: 'highlight_tiles(tiles: table, color?: string)',
    description: 'Highlights a list of map tiles on the tactical overlay.',
    category: 'Tactics',
  },
  'pixos.clear_tile_highlights': {
    signature: 'clear_tile_highlights()',
    description: 'Clears all tactical tile highlights.',
    category: 'Tactics',
  },
  'pixos.get_hovered_tile': {
    signature: 'get_hovered_tile()',
    description: 'Returns the tile currently under the pointer cursor, or nil.',
    returns: 'table | nil',
    category: 'Input',
  },
  'pixos.consume_clicked_tile': {
    signature: 'consume_clicked_tile()',
    description: 'Returns and clears the most recently clicked map tile, or nil.',
    returns: 'table | nil',
    category: 'Input',
  },
  'pixos.get_hovered_target': {
    signature: 'get_hovered_target()',
    description:
      'Returns the unified 3D raycast hit under the pointer ({ kind: "sprite"|"object"|"tile", id, objId, x, y, z, worldX, worldY, worldZ }), or nil.',
    returns: 'table | nil',
    category: 'Input',
  },
  'pixos.get_clicked_target': {
    signature: 'get_clicked_target()',
    description:
      'Returns the most recently clicked unified raycast target (sprite, 3D object, or elevated tile) without clearing it, or nil.',
    returns: 'table | nil',
    category: 'Input',
  },
  'pixos.consume_clicked_target': {
    signature: 'consume_clicked_target()',
    description:
      'Returns and clears the most recently clicked unified raycast target ({ kind, id, x, y, z, worldX, worldY, worldZ }), or nil.',
    returns: 'table | nil',
    category: 'Input',
  },

  // Extended Sprites & Avatar
  'pixos.get_sprite': {
    signature: 'get_sprite(spriteId: string)',
    description: 'Returns the sprite instance for the given ID, or nil.',
    returns: 'Sprite | nil',
    category: 'Sprites',
  },
  'pixos.get_avatar': {
    signature: 'get_avatar()',
    description: 'Returns the active player avatar sprite.',
    returns: 'Sprite | nil',
    category: 'Sprites',
  },
  'pixos.get_sprite_pos': {
    signature: 'get_sprite_pos(spriteId: string)',
    description: 'Returns the current {x, y, z} position of a sprite.',
    returns: 'table',
    category: 'Sprites',
  },
  'pixos.set_sprite_pos': {
    signature: 'set_sprite_pos(spriteId: string, x: number, y: number, z?: number)',
    description: 'Teleports a sprite to the given coordinates.',
    category: 'Sprites',
  },
  'pixos.set_sprite_facing': {
    signature: 'set_sprite_facing(spriteId: string, direction: string)',
    description: 'Sets the facing direction of a sprite (up, down, left, right).',
    category: 'Sprites',
  },
  'pixos.destroy_sprite': {
    signature: 'destroy_sprite(spriteId: string)',
    description: 'Removes a sprite from the active zone and clears its physics and light.',
    category: 'Sprites',
  },
  'pixos.hide_sprite': {
    signature: 'hide_sprite(spriteId: string)',
    description: 'Hides a sprite and disables its blocking collision.',
    category: 'Sprites',
  },
  'pixos.destroy_object': {
    signature: 'destroy_object(objectId: string)',
    description: 'Removes a 3D object from the active zone and clears its physics and light.',
    category: 'Sprites',
  },
  'pixos.hide_object': {
    signature: 'hide_object(objectId: string)',
    description: 'Hides a 3D object and disables its blocking collision.',
    category: 'Sprites',
  },

  // Extended Camera
  'pixos.bind_camera': {
    signature: 'bind_camera(spriteId: string, opts?: table)',
    description:
      'Binds the camera to smoothly follow a sprite (pass opts = { snap = true, lerp = 0.2 } to customize).',
    category: 'Camera',
  },
  'pixos.unbind_camera': {
    signature: 'unbind_camera()',
    description: 'Stops automatic camera follow so the camera stays at its current focus point.',
    category: 'Camera',
  },
  'pixos.get_camera_target': {
    signature: 'get_camera_target()',
    description: 'Returns the ID of the sprite the camera is currently bound to, or nil.',
    returns: 'string | nil',
    category: 'Camera',
  },
  'pixos.camera_focus': {
    signature: 'camera_focus(target: string | table, opts?: table)',
    description: 'Smoothly focuses the camera on a sprite ID or {x, y, z} coordinate.',
    params: ['target: Sprite ID or {x, y, z}', 'opts: { distance, yaw, pitch, durationMs, bind }'],
    category: 'Camera',
  },
  'pixos.camera_reset': {
    signature: 'camera_reset(durationMs?: number)',
    description:
      'Clears active cutaways/orbit mode and restores the camera to its default angle and bound target.',
    params: ['durationMs: Optional transition time in ms'],
    category: 'Camera',
  },
  'pixos.camera_set_angle': {
    signature:
      'camera_set_angle(yawDeg: number, pitchDeg: number, distance?: number, durationMs?: number)',
    description: 'Sets explicit camera yaw, pitch (5°-82°), and optional distance.',
    category: 'Camera',
  },
  'pixos.camera_set_mode': {
    signature: 'camera_set_mode(mode: string)',
    description: 'Sets camera control mode ("fixed", "follow", "free", "scripted").',
    category: 'Camera',
  },
  'pixos.camera_snapshot': {
    signature: 'camera_snapshot()',
    description:
      'Captures a snapshot of the current camera state and binding for later restoration.',
    returns: 'table',
    category: 'Camera',
  },
  'pixos.camera_restore': {
    signature: 'camera_restore(snapshot: table, opts?: table)',
    description: 'Restores a previously captured camera snapshot.',
    category: 'Camera',
  },
  'pixos.get_movement_config': {
    signature: 'get_movement_config()',
    returns: 'table',
    doc: 'Returns the active movement configuration `{ mode, basis, diagonals, speed }` resolved from zone.movement overriding manifest.settings.movement.',
    category: 'Camera & Movement',
  },
  'pixos.camera_move_relative': {
    signature: 'camera_move_relative(dx: number, dy: number)',
    description:
      'Converts screen-relative (dx, dy) movement into camera-yaw-aligned world offsets.',
    category: 'Camera',
  },

  // Extended Audio
  'pixos.play_bgm': {
    signature: 'play_bgm(track: string, opts?: table)',
    description: 'Starts or crossfades background music.',
    category: 'Audio',
  },
  'pixos.play_sfx': {
    signature: 'play_sfx(name: string, opts?: table)',
    description: 'Plays a one-shot sound effect.',
    category: 'Audio',
  },
  'pixos.play_stems': {
    signature: 'play_stems(stems: table, opts?: table)',
    description: 'Starts synchronized multi-stem adaptive music playback.',
    category: 'Audio',
  },
  'pixos.set_stem_weight': {
    signature: 'set_stem_weight(stemName: string, weight: number, fadeMs?: number)',
    description: 'Adjusts the mix weight (0.0-1.0) of an adaptive music stem.',
    category: 'Audio',
  },
  'pixos.stop_stems': {
    signature: 'stop_stems(fadeMs?: number)',
    description: 'Stops all active adaptive music stems.',
    category: 'Audio',
  },
  'pixos.play_spatial_sfx': {
    signature: 'play_spatial_sfx(src: string, pos: table, opts?: table)',
    description: 'Plays a 3D positioned spatial sound effect at the given world position.',
    category: 'Audio',
  },
  'pixos.set_reverb': {
    signature: 'set_reverb(presetOrAmount: string|number, wet?: number)',
    description:
      'Applies a named environmental reverb preset (none, outdoor, room, hall, cavern, cathedral) or numeric wet mix.',
    returns: 'boolean',
    category: 'Audio',
  },
  'pixos.add_reverb_zone': {
    signature: 'add_reverb_zone(id: string, cfg: table)',
    description: 'Registers a 3D spatial reverb zone ({ pos, radius, preset, wet, priority }).',
    returns: 'boolean',
    category: 'Audio',
  },
  'pixos.clear_reverb_zones': {
    signature: 'clear_reverb_zones()',
    description: 'Clears all registered spatial reverb zones.',
    returns: 'boolean',
    category: 'Audio',
  },
  'pixos.play_footstep': {
    signature: 'play_footstep(surface?: string, opts?: table)',
    description: 'Plays a randomized surface-aware footstep SFX with subtle pitch jitter.',
    category: 'Audio',
  },
  'pixos.get_audio_amplitude': {
    signature: 'get_audio_amplitude(channel?: string)',
    description:
      'Returns normalized RMS amplitude [0..1] for a mixer channel (master, dialogue, music, sfx, ambient) to drive reactive sprites, lighting, camera cues, or shaders.',
    returns: 'number',
    category: 'Audio',
  },

  // Extended Effects & VFX
  'pixos.play_transition': {
    signature: 'play_transition(effect: string, duration?: number, opts?: table)',
    description: 'Plays a pixel or shader screen transition effect.',
    category: 'Effects',
  },
  'pixos.play_vfx': {
    signature: 'play_vfx(vfxId: string, target?: table, opts?: table)',
    description: 'Plays a VFX asset or preset at a world or sprite position.',
    category: 'Effects',
  },
  'pixos.play_pixel_vfx': {
    signature: 'play_pixel_vfx(preset: string, opts?: table)',
    description:
      'Plays a procedural pixel-art VFX burst. Accepts either (preset, {x, y, z, ...opts}) or (preset, x, y, {opts}).',
    params: [
      'preset: Effect id (fire, slash, ice_nova, holy_beam, meteor_rain, ...)',
      'opts: { x, y, z, count, scale, intensity, duration, loop, palette = {#rrggbb,...}, seed, target, space }',
    ],
    example:
      'pixos.play_pixel_vfx("crimson_flame", { x = 5, y = 5, scale = 1.4, palette = { "#fff", "#f43f5e" } })',
    category: 'Effects',
  },
  'pixos.register_vfx_definition': {
    signature: 'register_vfx_definition(def: table)',
    description:
      'Registers a runtime VFX definition ({ id, base, label, overrides }) so it can be spawned by id.',
    category: 'Effects',
  },
  'pixos.list_pixel_vfx': {
    signature: 'list_pixel_vfx(category?: string)',
    description: 'Returns the registered pixel VFX metadata table (id, category, label, duration).',
    returns: 'table',
    category: 'Effects',
  },
  'pixos.clear_pixel_vfx': {
    signature: 'clear_pixel_vfx(kind?: string)',
    description: 'Clears all active pixel VFX or only the effects of a specific kind.',
    category: 'Effects',
  },
  'pixos.pause_pixel_vfx': {
    signature: 'pause_pixel_vfx(paused?: boolean)',
    description: 'Freezes/resumes the clock of all active pixel VFX and transitions.',
    category: 'Effects',
  },
  'pixos.set_pixel_vfx_time_scale': {
    signature: 'set_pixel_vfx_time_scale(scale: number)',
    description: 'Sets a global playback speed multiplier for active pixel VFX (1 = normal).',
    category: 'Effects',
  },
  'pixos.set_skybox_params': {
    signature: 'set_skybox_params(params: table)',
    description:
      'Updates runtime uniforms for the active skybox shader ({ timeScale, tint, sunDir, density, ... }).',
    category: 'Effects',
  },
  'pixos.set_atmosphere_preset': {
    signature: 'set_atmosphere_preset(preset: string, overrides?: table)',
    description:
      'Applies a named atmosphere preset (astral, eclipse, celestial, clear) with optional overrides.',
    category: 'Effects',
  },
  'pixos.emit_particles': {
    signature: 'emit_particles(pos: table, cfg?: table)',
    description: 'Emits a burst of particles at the given {x, y, z} position.',
    category: 'Effects',
  },
  'pixos.set_skybox': {
    signature: 'set_skybox(shaderName: string)',
    description:
      'Switches the active skybox shader at runtime (cosmic, sunset, morning, sky, neon, matrix).',
    category: 'Effects',
  },
  'pixos.set_atmosphere': {
    signature: 'set_atmosphere(cfg: table)',
    description:
      'Applies atmospheric fog, ambient tint, and post-processing mood to the current zone.',
    category: 'Effects',
  },
  'pixos.set_fog': {
    signature: 'set_fog(cfg: table)',
    description: 'Configures distance fog ({ enabled, color, near, far }).',
    category: 'Effects',
  },
  'pixos.set_bloom': {
    signature: 'set_bloom(cfg: table)',
    description:
      'Configures or tweens bloom post-processing ({ enabled, threshold, intensity, radius, duration }).',
    category: 'Effects',
  },
  'pixos.set_focal_shift': {
    signature: 'set_focal_shift(cfg: table)',
    description:
      'Configures or tweens 2.5HD tilt-shift focal blur ({ enabled, focusY, focusRange, blurAmount, bokehBoost, tiltAngle, duration }).',
    category: 'Effects',
  },
  'pixos.set_post_effect': {
    signature: 'set_post_effect(name: string, params?: table)',
    description: 'Enables a post-processing shader effect and sets its uniform parameters.',
    category: 'Effects',
  },
  'pixos.disable_post_effect': {
    signature: 'disable_post_effect(name: string)',
    description: 'Disables a single active post-processing shader effect.',
    category: 'Effects',
  },
  'pixos.tween_post_effect': {
    signature:
      'tween_post_effect(name: string, params: table, durationMs?: number, disableOnComplete?: boolean)',
    description: 'Smoothly tweens post-processing shader uniform parameters over time.',
    category: 'Effects',
  },
  'pixos.clear_post_effects': {
    signature: 'clear_post_effects()',
    description: 'Clears all active post-processing shader effects.',
    category: 'Effects',
  },
  'pixos.spawn_decal': {
    signature: 'spawn_decal(opts: table)',
    description:
      'Spawns a ground/surface decal ({ pos, x, y, z, shape, size, color, opacity, ttl, fadeOutMs, zBias, wetness }) and returns its decal ID.',
    returns: 'string',
    category: 'Effects',
  },
  'pixos.remove_decal': {
    signature: 'remove_decal(id: string)',
    description: 'Removes a specific ground/surface decal by ID.',
    returns: 'boolean',
    category: 'Effects',
  },
  'pixos.get_decal_count': {
    signature: 'get_decal_count()',
    description: 'Returns the number of currently active ground/surface decals.',
    returns: 'number',
    category: 'Effects',
  },
  'pixos.clear_decals': {
    signature: 'clear_decals()',
    description: 'Clears all active ground/surface decals from the scene.',
    category: 'Effects',
  },
  'pixos.trigger_haptics': {
    signature: 'trigger_haptics(intensityOrOpts?: number|table, durationMs?: number)',
    description:
      'Triggers tactile haptic rumble on connected gamepads or mobile devices (safe no-op when unsupported).',
    returns: 'boolean',
    category: 'Effects',
  },
  'pixos.squash_sprite': {
    signature:
      'squash_sprite(spriteId: string, scaleX?: number, scaleY?: number, durationMs?: number)',
    description: 'Triggers a foot-anchored squash & stretch elastic impulse on a sprite.',
    returns: 'boolean',
    category: 'Effects',
  },
  'pixos.flash_screen': {
    signature: 'flash_screen(color?: table, durationMs?: number, intensity?: number)',
    description: 'Triggers a dramatic screen impact flash that fades smoothly.',
    category: 'Effects',
  },
  'pixos.pulse_radial_blur': {
    signature: 'pulse_radial_blur(strength?: number, durationMs?: number, center?: table)',
    description: 'Pulses anime/Disgaea-style radial zoom speed-lines blur from a focus point.',
    category: 'Effects',
  },
  'pixos.pulse_chromatic': {
    signature: 'pulse_chromatic(amount?: number, durationMs?: number)',
    description: 'Pulses chromatic aberration color-channel separation on heavy impacts.',
    category: 'Effects',
  },
  'pixos.add_light': {
    signature: 'add_light(id: string, cfg: table)',
    description:
      'Adds a dynamic point/directional light ({ pos, color, intensity, attenuation, flicker }).',
    category: 'Effects',
  },
  'pixos.update_light': {
    signature: 'update_light(id: string, patch: table)',
    description: 'Updates position, color, or intensity of an existing dynamic light.',
    category: 'Effects',
  },
  'pixos.remove_light': {
    signature: 'remove_light(id: string)',
    description: 'Removes a dynamic light by ID.',
    category: 'Effects',
  },
  'pixos.add_emitter': {
    signature: 'add_emitter(id: string, cfg: table)',
    description: 'Adds a persistent 3D particle emitter to the active scene.',
    category: 'Effects',
  },
  'pixos.remove_emitter': {
    signature: 'remove_emitter(id: string)',
    description: 'Removes a 3D particle emitter by ID.',
    category: 'Effects',
  },

  // Extended Dialogue, HUD & Menus
  'pixos.show_dialogue': {
    signature: 'show_dialogue(speaker: string, text: string, opts?: table)',
    description: 'Displays a dialogue box with speaker name and text.',
    category: 'Dialogue',
  },
  'pixos.hide_dialogue': {
    signature: 'hide_dialogue()',
    description: 'Hides the active dialogue box.',
    category: 'Dialogue',
  },
  'pixos.show_choice': {
    signature: 'show_choice(prompt: string, options: table)',
    description:
      'Presents a branching dialogue choice menu to the player and resolves with the 0-based choice index.',
    category: 'Dialogue',
  },
  'pixos.toast': {
    signature: 'toast(text: string, durationMs?: number)',
    description: 'Displays a brief toast notification on screen.',
    category: 'HUD',
  },
  'pixos.show_hud': {
    signature: 'show_hud(hudId?: string)',
    description: 'Shows the HUD or a specific HUD panel.',
    category: 'HUD',
  },
  'pixos.hide_hud': {
    signature: 'hide_hud(hudId?: string)',
    description: 'Hides the HUD or a specific HUD panel.',
    category: 'HUD',
  },
  'pixos.reset_hud': {
    signature: 'reset_hud()',
    description: 'Resets HUD widgets to their default state.',
    category: 'HUD',
  },
  'pixos.set_hud_theme': {
    signature: 'set_hud_theme(theme: table)',
    description: 'Applies custom theme colors and styles to the HUD.',
    category: 'HUD',
  },
  'pixos.reset_hud_theme': {
    signature: 'reset_hud_theme()',
    description: 'Restores the default HUD theme.',
    category: 'HUD',
  },
  'pixos.hide_action_menu': {
    signature: 'hide_action_menu()',
    description: 'Hides the tactical unit action menu.',
    category: 'HUD',
  },
  'pixos.open_menu': {
    signature: 'open_menu(menuId: string, opts?: table)',
    description: 'Opens a named UI menu.',
    category: 'HUD',
  },
  'pixos.close_menu': {
    signature: 'close_menu(menuId?: string)',
    description: 'Closes the active or specified UI menu.',
    category: 'HUD',
  },
  'pixos.consume_menu_action': {
    signature: 'consume_menu_action()',
    description: 'Returns and clears the latest player menu action, or nil.',
    returns: 'string | table | nil',
    category: 'HUD',
  },
  'pixos.show_interaction_prompt': {
    signature: 'show_interaction_prompt(text: string, pos?: table)',
    description: 'Shows an interaction prompt near an entity or on the HUD.',
    category: 'HUD',
  },
  'pixos.hide_interaction_prompt': {
    signature: 'hide_interaction_prompt()',
    description: 'Hides the active interaction prompt.',
    category: 'HUD',
  },
  'pixos.show_battle_results': {
    signature: 'show_battle_results(results: table)',
    description: 'Displays the post-battle summary overlay (XP, gold, drops).',
    category: 'HUD',
  },
  'pixos.update_health_bar': {
    signature: 'update_health_bar(current: number, max: number, label?: string)',
    description: 'Updates the HUD health bar readout.',
    category: 'HUD',
  },
  'pixos.update_mp_bar': {
    signature: 'update_mp_bar(current: number, max: number, label?: string)',
    description: 'Updates the HUD MP/resource bar readout.',
    category: 'HUD',
  },
  'pixos.update_stamina_bar': {
    signature: 'update_stamina_bar(current: number, max: number, label?: string)',
    description: 'Updates the HUD stamina bar readout.',
    category: 'HUD',
  },
  'pixos.update_turn_order': {
    signature: 'update_turn_order(units: table)',
    description: 'Updates the tactical turn-order strip on the HUD.',
    category: 'HUD',
  },

  // State, Inventory & Save
  'pixos.get_state': {
    signature: 'get_state(key: string)',
    description: 'Reads a value from the shared game state store.',
    returns: 'any',
    category: 'State',
  },
  'pixos.set_state': {
    signature: 'set_state(key: string, value: any)',
    description: 'Writes a value to the shared game state store.',
    category: 'State',
  },
  'pixos.set': {
    signature: 'set(key: string, value: any)',
    description: 'Sets a runtime variable or state entry.',
    category: 'State',
  },
  'pixos.add_gold': {
    signature: 'add_gold(amount: number)',
    description: 'Adds (or subtracts) gold in the player inventory.',
    category: 'Inventory',
  },
  'pixos.add_item': {
    signature: 'add_item(itemId: string, action?: boolean)',
    description: 'Adds an item to the player inventory.',
    category: 'Inventory',
  },
  'pixos.has_item': {
    signature: 'has_item(charId: string, itemId: string, qty?: number)',
    description: 'Checks whether a character inventory contains at least qty of an item.',
    returns: 'boolean',
    category: 'Inventory',
  },
  'pixos.quick_save': {
    signature: 'quick_save(action?: boolean)',
    description: 'Saves the current game state to the quick-save slot.',
    category: 'Save',
  },
  'pixos.unlock_trophy': {
    signature: 'unlock_trophy(trophyId: string, title?: string)',
    description: 'Unlocks a manifest trophy, persists it to state, and emits trophy:unlocked.',
    returns: 'boolean',
    category: 'State',
  },

  // Modes & Scenes
  'pixos.register_mode': {
    signature: 'register_mode(modeId: string, handlers: table)',
    description:
      'Registers a gameplay mode with { setup, update, teardown, checkInput, onSelect, picker } handlers.',
    category: 'Mode',
  },
  'pixos.set_mode': {
    signature: 'set_mode(modeId: string, params?: table)',
    description: 'Switches to a registered gameplay mode.',
    category: 'Mode',
  },

  // Extended Input
  'pixos.is_action_held': {
    signature: 'is_action_held(action: string)',
    description: 'Returns true while the named input action is held down.',
    returns: 'boolean',
    category: 'Input',
  },
  'pixos.is_action_pressed': {
    signature: 'is_action_pressed(action: string)',
    description: 'Returns true on the frame the named input action was pressed.',
    returns: 'boolean',
    category: 'Input',
  },
  'pixos.is_action_buffered': {
    signature: 'is_action_buffered(action: string, windowMs?: number)',
    description:
      'Returns true if the named action was pressed within the input buffer window (without consuming it).',
    returns: 'boolean',
    category: 'Input',
  },
  'pixos.consume_buffered_action': {
    signature: 'consume_buffered_action(action: string, windowMs?: number)',
    description:
      'Consumes and returns true once if the named action was pressed within the input buffer window.',
    returns: 'boolean',
    category: 'Input',
  },
  'pixos.is_input_locked': {
    signature: 'is_input_locked()',
    description: 'Returns true when player input is currently locked (e.g., during cutscenes).',
    returns: 'boolean',
    category: 'Input',
  },

  // Localization
  'pixos.t': {
    signature: 't(key: string, params?: table)',
    description: 'Looks up a localized string by key with optional interpolation parameters.',
    returns: 'string',
    category: 'Localization',
  },
  'pixos.get_locale': {
    signature: 'get_locale()',
    description: 'Returns the active BCP-47 locale code (e.g., "en").',
    returns: 'string',
    category: 'Localization',
  },
  'pixos.set_locale': {
    signature: 'set_locale(locale: string)',
    description: 'Switches the active localization language.',
    category: 'Localization',
  },

  // Timing, Events & Helpers
  'pixos.wait': {
    signature: 'wait(ms: number)',
    description: 'Suspends an async sequence for the given number of milliseconds.',
    category: 'Utility',
  },
  'pixos.set_interval': {
    signature: 'set_interval(fn: function, ms: number)',
    description: 'Schedules a repeating callback every ms milliseconds.',
    returns: 'number',
    category: 'Utility',
  },
  'pixos.emit': {
    signature: 'emit(eventName: string, payload?: any)',
    description: 'Emits a custom engine event.',
    category: 'Utility',
  },
  'pixos.log': {
    signature: 'log(...args: any)',
    description: 'Writes a diagnostic message to the engine script console.',
    category: 'Utility',
  },
  'pixos.as_obj': {
    signature: 'as_obj(tableVal: table)',
    description: 'Converts a Lua table into a plain JS object for engine interop.',
    returns: 'object',
    category: 'Utility',
  },
  'pixos.as_table': {
    signature: 'as_table(jsVal: any)',
    description: 'Converts a JS array or object into a Lua table.',
    returns: 'table',
    category: 'Utility',
  },
  'pixos.length': {
    signature: 'length(collection: table)',
    description: 'Returns the number of elements in a table or JS array.',
    returns: 'number',
    category: 'Utility',
  },
  'pixos.from': {
    signature: 'from(iterable: any)',
    description: 'Creates a Lua sequence from an array or iterable.',
    returns: 'table',
    category: 'Utility',
  },
  'pixos.to': {
    signature: 'to(target: table, duration?: number)',
    description: 'Creates a tween/transition target specification.',
    returns: 'table',
    category: 'Utility',
  },
  'pixos.vector': {
    signature: 'vector(x: number, y: number, z?: number)',
    description: 'Constructs a 2D or 3D vector value.',
    returns: 'table',
    category: 'Math',
  },
  'pixos.vec_sub': {
    signature: 'vec_sub(a: table, b: table)',
    description: 'Subtracts vector b from vector a.',
    returns: 'table',
    category: 'Math',
  },

  // Characters, Party, Equipment, Statuses & BYOC
  'pixos.create_character': {
    signature: 'create_character(spec: table)',
    description: 'Creates and registers a character record from a character spec table.',
    returns: 'table',
    category: 'Character',
  },
  'pixos.get_character': {
    signature: 'get_character(charId: string)',
    description: 'Returns the character record for the given character ID, or nil.',
    returns: 'table | nil',
    category: 'Character',
  },
  'pixos.bind_character_sprite': {
    signature: 'bind_character_sprite(charId: string, spriteId: string)',
    description: 'Binds a character record to an active zone sprite.',
    returns: 'boolean',
    category: 'Character',
  },
  'pixos.set_appearance': {
    signature: 'set_appearance(charId: string, patch: table)',
    description: 'Updates modular appearance layers or tints for a character.',
    returns: 'boolean',
    category: 'Character',
  },
  'pixos.get_character_stats': {
    signature: 'get_character_stats(charId: string)',
    description: 'Returns computed effective stats (base + equipment + status) for a character.',
    returns: 'table | nil',
    category: 'Character',
  },
  'pixos.give_item': {
    signature: 'give_item(charId: string, itemOrId: string | table, qty?: number)',
    description: 'Adds an item to a specific character inventory.',
    returns: 'boolean',
    category: 'Inventory',
  },
  'pixos.remove_item': {
    signature: 'remove_item(charId: string, itemId: string, qty?: number)',
    description: 'Removes an item quantity from a character inventory.',
    returns: 'boolean',
    category: 'Inventory',
  },
  'pixos.equip_item': {
    signature: 'equip_item(charId: string, slotId: string, itemOrId: string | table)',
    description: 'Equips an item into the specified character equipment slot.',
    returns: 'boolean',
    category: 'Inventory',
  },
  'pixos.unequip_item': {
    signature: 'unequip_item(charId: string, slotId: string)',
    description: 'Unequips the item in the specified character equipment slot.',
    returns: 'boolean',
    category: 'Inventory',
  },
  'pixos.use_item': {
    signature: 'use_item(charId: string, itemId: string)',
    description: 'Uses a consumable item on the given character.',
    returns: 'boolean',
    category: 'Inventory',
  },
  'pixos.apply_status': {
    signature: 'apply_status(charId: string, statusOrId: string | table, opts?: table)',
    description: 'Applies a status effect to a character.',
    returns: 'boolean',
    category: 'Character',
  },
  'pixos.remove_status': {
    signature: 'remove_status(charId: string, statusId: string)',
    description: 'Removes an active status effect from a character.',
    returns: 'boolean',
    category: 'Character',
  },
  'pixos.has_status': {
    signature: 'has_status(charId: string, statusId: string)',
    description: 'Returns true if the character currently has the specified status effect.',
    returns: 'boolean',
    category: 'Character',
  },
  'pixos.tick_statuses': {
    signature: 'tick_statuses(charId: string)',
    description: 'Advances turn/duration ticks for all active status effects on a character.',
    returns: 'table',
    category: 'Character',
  },
  'pixos.get_object_def': {
    signature: 'get_object_def(id: string)',
    description: 'Returns a registered object definition from the project database.',
    returns: 'table | nil',
    category: 'State',
  },
  'pixos.get_object_state': {
    signature: 'get_object_state(id: string)',
    description: 'Returns the live mutable state table for a world object.',
    returns: 'table | nil',
    category: 'State',
  },
  'pixos.set_object_state': {
    signature: 'set_object_state(id: string, patch: table)',
    description: 'Merges a state patch into a world object state record.',
    returns: 'table | nil',
    category: 'State',
  },
  'pixos.get_flag_def': {
    signature: 'get_flag_def(id: string)',
    description: 'Returns the schema/metadata definition for a declared game flag.',
    returns: 'table | nil',
    category: 'Flags',
  },
  'pixos.get_item_def': {
    signature: 'get_item_def(id: string)',
    description: 'Returns an item definition from the project item database.',
    returns: 'table | nil',
    category: 'Inventory',
  },
  'pixos.set_player_character': {
    signature: 'set_player_character(charId: string, opts?: table)',
    description: 'Sets the active player character and optionally swaps the controlled sprite.',
    returns: 'boolean',
    category: 'Party',
  },
  'pixos.get_player_character': {
    signature: 'get_player_character()',
    description: 'Returns the currently active player character record, or nil.',
    returns: 'table | nil',
    category: 'Party',
  },
  'pixos.set_party': {
    signature: 'set_party(charIds: table)',
    description: 'Replaces the active party roster with an ordered list of character IDs.',
    returns: 'table',
    category: 'Party',
  },
  'pixos.get_party': {
    signature: 'get_party()',
    description: 'Returns the ordered list of active party member character IDs.',
    returns: 'table',
    category: 'Party',
  },
  'pixos.add_party_member': {
    signature: 'add_party_member(charId: string)',
    description: 'Adds a character to the active party roster.',
    returns: 'boolean',
    category: 'Party',
  },
  'pixos.remove_party_member': {
    signature: 'remove_party_member(charId: string)',
    description: 'Removes a character from the active party roster.',
    returns: 'boolean',
    category: 'Party',
  },
  'pixos.swap_party_leader': {
    signature: 'swap_party_leader(charIdOrIndex: string | number)',
    description: 'Promotes a party member by ID or 1-based index to party leader.',
    returns: 'boolean',
    category: 'Party',
  },
  'pixos.get_party_leader': {
    signature: 'get_party_leader()',
    description: 'Returns the current party leader character record, or nil.',
    returns: 'table | nil',
    category: 'Party',
  },
  'pixos.get_byoc_avatar': {
    signature: 'get_byoc_avatar()',
    description: 'Returns the active Bring-Your-Own-Character (.pxa) avatar projection, or nil.',
    returns: 'table | nil',
    category: 'BYOC',
  },
  'pixos.is_byoc_active': {
    signature: 'is_byoc_active()',
    description: 'Returns true when a local .pxa BYOC avatar is currently active in the world.',
    returns: 'boolean',
    category: 'BYOC',
  },
  'pixos.apply_byoc_avatar': {
    signature: 'apply_byoc_avatar()',
    description: 'Applies the loaded BYOC avatar appearance and stats to the configured target.',
    returns: 'boolean',
    category: 'BYOC',
  },
  'pixos.clear_byoc_avatar': {
    signature: 'clear_byoc_avatar()',
    description: 'Clears the active BYOC avatar override and restores the default protagonist.',
    returns: 'boolean',
    category: 'BYOC',
  },
  'pixos.commit_byoc_save': {
    signature: 'commit_byoc_save(saveStateTbl?: table, ctxTbl?: table)',
    description: 'Commits world progression back into the player local .pxa BYOC avatar.',
    returns: 'boolean',
    category: 'BYOC',
  },
  'pixos.export_byoc_avatar': {
    signature: 'export_byoc_avatar(filename?: string)',
    description:
      'Exports the active BYOC avatar and earned rewards as a downloadable .pxa archive.',
    returns: 'boolean',
    category: 'BYOC',
  },

  // Sprite Layers, Movement & Cutouts
  'pixos.set_sprite_layer': {
    signature:
      'set_sprite_layer(spriteId: string, slot: string, defOrSrc: string | table, tint?: string | table)',
    description:
      'Attaches or replaces a modular overlay layer (hair, armor, weapon, etc.) on a sprite.',
    returns: 'boolean',
    category: 'Sprites',
  },
  'pixos.remove_sprite_layer': {
    signature: 'remove_sprite_layer(spriteId: string, slot: string)',
    description: 'Removes an overlay layer slot from a sprite.',
    returns: 'boolean',
    category: 'Sprites',
  },
  'pixos.set_sprite_tint': {
    signature:
      'set_sprite_tint(spriteId: string, slotOrTint: string | table, maybeTint?: string | table)',
    description: 'Sets the color tint of a sprite or a specific overlay layer slot.',
    returns: 'boolean',
    category: 'Sprites',
  },
  'pixos.set_sprite_layer_visible': {
    signature: 'set_sprite_layer_visible(spriteId: string, slot: string, visible: boolean)',
    description: 'Toggles visibility of a modular overlay layer on a sprite.',
    returns: 'boolean',
    category: 'Sprites',
  },
  'pixos.move_to': {
    signature: 'move_to(spriteId: string, x: number, y: number, opts?: table)',
    description: 'Pathfinds and smoothly moves a sprite to tile coordinates (x, y).',
    returns: 'Promise',
    category: 'Sprites',
  },

  // Camera Orbit/Pan/Zoom & Cutscene Stage
  'pixos.camera_orbit': {
    signature: 'camera_orbit(dYaw?: number, dPitch?: number)',
    description: 'Orbits the camera by delta yaw and pitch angles in degrees.',
    category: 'Camera',
  },
  'pixos.camera_pan': {
    signature: 'camera_pan(dx?: number, dy?: number)',
    description: 'Pans the camera focus target by screen-relative (dx, dy) offsets.',
    category: 'Camera',
  },
  'pixos.camera_zoom': {
    signature: 'camera_zoom(delta?: number)',
    description: 'Adjusts camera zoom distance by a relative delta.',
    category: 'Camera',
  },
  'pixos.get_camera_yaw': {
    signature: 'get_camera_yaw()',
    description: 'Returns the current effective camera yaw angle in degrees.',
    returns: 'number',
    category: 'Camera',
  },
  'pixos.set_backdrop': {
    signature: 'set_backdrop(backdrop: string | table)',
    description: 'Sets the active cutscene stage backdrop image or gradient.',
    category: 'Cutscene',
  },
  'pixos.show_cutout': {
    signature: 'show_cutout(sprite: string, cutout: string, position?: string)',
    description:
      'Displays a character portrait cutout on the cutscene stage (left, right, center).',
    category: 'Cutscene',
  },

  // HUD Timer, Zone Input/Triggers, Audio Meta & Save/Trophies/Locale
  'pixos.set_hud_timer': {
    signature: 'set_hud_timer(label: string, seconds: number)',
    description: 'Displays and starts a labeled countdown timer on the HUD.',
    category: 'HUD',
  },
  'pixos.clear_hud_timer': {
    signature: 'clear_hud_timer()',
    description: 'Hides and clears the active HUD countdown timer.',
    category: 'HUD',
  },
  'pixos.get_clicked_tile': {
    signature: 'get_clicked_tile()',
    description:
      'Returns the most recently clicked tile coordinates without clearing them, or nil.',
    returns: 'table | nil',
    category: 'Input',
  },
  'pixos.highlight_units': {
    signature: 'highlight_units(units: table, style?: string | table)',
    description: 'Highlights a set of unit sprites on the tactical battlefield.',
    category: 'Tactics',
  },
  'pixos.remove_trigger_volume': {
    signature: 'remove_trigger_volume(id: string)',
    description: 'Removes a spatial trigger volume from the active zone by ID.',
    returns: 'boolean',
    category: 'Zone',
  },
  'pixos.set_layer_visible': {
    signature: 'set_layer_visible(layerName: string, visible?: boolean)',
    description:
      'Shows or hides all sprites and 3D props tagged with the given named biome/state layer.',
    returns: 'boolean',
    category: 'Zone',
  },
  'pixos.is_layer_visible': {
    signature: 'is_layer_visible(layerName: string)',
    description: 'Returns whether the given named biome/state layer is currently visible.',
    returns: 'boolean',
    category: 'Zone',
  },
  'pixos.stop_bgm': {
    signature: 'stop_bgm(fadeOut?: number)',
    description: 'Stops the currently playing background music track.',
    category: 'Audio',
  },
  'pixos.register_track_meta': {
    signature: 'register_track_meta(url: string, meta: table)',
    description: 'Registers BPM, loop points, or display metadata for an audio track URL.',
    category: 'Audio',
  },
  'pixos.delete_save': {
    signature: 'delete_save(slotId: string | number, action?: boolean)',
    description: 'Deletes a saved game slot.',
    returns: 'Promise<boolean>',
    category: 'Save',
  },
  'pixos.has_save': {
    signature: 'has_save(slotId: string | number, action?: boolean)',
    description: 'Checks whether a saved game exists in the given slot.',
    returns: 'Promise<boolean>',
    category: 'Save',
  },
  'pixos.fork_save': {
    signature: 'fork_save(slotId: string | number, branchName?: string, name?: string)',
    description: 'Creates a branching timeline fork from an existing save slot.',
    returns: 'Promise<table | nil>',
    category: 'Save',
  },
  'pixos.get_save_tree': {
    signature: 'get_save_tree()',
    description: 'Returns the hierarchical save branch tree for the active cartridge.',
    returns: 'table',
    category: 'Save',
  },
  'pixos.get_save_slots': {
    signature: 'get_save_slots()',
    description: 'Returns metadata summaries for all save slots.',
    returns: 'table',
    category: 'Save',
  },
  'pixos.has_trophy': {
    signature: 'has_trophy(trophyId: string)',
    description: 'Returns true if the specified trophy has been unlocked.',
    returns: 'boolean',
    category: 'State',
  },
  'pixos.list_trophies': {
    signature: 'list_trophies()',
    description: 'Returns all declared trophies and their unlock status.',
    returns: 'table',
    category: 'State',
  },
  'pixos.load_locale': {
    signature: 'load_locale(lang: string)',
    description: 'Loads a localization JSON table for the specified language code.',
    returns: 'Promise<boolean>',
    category: 'Localization',
  },
  'pixos.clear_interval': {
    signature: 'clear_interval(id: number)',
    description: 'Cancels a repeating timer previously created with pixos.set_interval.',
    category: 'Utility',
  },

  // Core Runtime Helpers, Events, Particles, Input & Save/Load
  'pixos.as_array': {
    signature: 'as_array(tbl: table)',
    description: 'Converts a Lua table into a dense JavaScript array.',
    returns: 'Array',
    category: 'Utility',
  },
  'pixos.get_mode': {
    signature: 'get_mode()',
    description: 'Returns the name of the currently active gameplay mode.',
    returns: 'string | nil',
    category: 'Mode',
  },
  'pixos.set_mode_mappings': {
    signature: 'set_mode_mappings(modeName: string, mappings: table)',
    description: 'Sets custom input action mappings for a gameplay mode.',
    category: 'Mode',
  },
  'pixos.unbind_action': {
    signature: 'unbind_action(action: string, inputType?: string)',
    description: 'Removes an input binding from a named action.',
    category: 'Input',
  },
  'pixos.register_action_hook': {
    signature: 'register_action_hook(action: string, hook: function)',
    description: 'Registers a callback invoked whenever the named input action triggers.',
    category: 'Input',
  },
  'pixos.get_action_input': {
    signature: 'get_action_input(action: string)',
    description: 'Returns the current input mapping bound to the named action.',
    returns: 'any',
    category: 'Input',
  },
  'pixos.input_pressed': {
    signature: 'input_pressed(key: string)',
    description: 'Returns true on the frame the specified key or gamepad button was pressed.',
    returns: 'boolean',
    category: 'Input',
  },
  'pixos.input_down': {
    signature: 'input_down(key: string)',
    description: 'Returns true while the specified key or gamepad button is held down.',
    returns: 'boolean',
    category: 'Input',
  },
  'pixos.clear_particles': {
    signature: 'clear_particles()',
    description: 'Clears all active 3D particles from the scene.',
    category: 'Effects',
  },
  'pixos.get_particle_count': {
    signature: 'get_particle_count()',
    description: 'Returns the number of currently active 3D particles.',
    returns: 'number',
    category: 'Effects',
  },
  'pixos.on': {
    signature: 'on(eventName: string, callback: function, opts?: table)',
    description: 'Subscribes to an engine or custom script event.',
    returns: 'string | nil',
    category: 'Events',
  },
  'pixos.once': {
    signature: 'once(eventName: string, callback: function)',
    description: 'Subscribes to an engine or custom script event for a single firing.',
    returns: 'string | nil',
    category: 'Events',
  },
  'pixos.off': {
    signature: 'off(eventNameOrId: string, callback?: function)',
    description: 'Unsubscribes a previously registered event listener.',
    returns: 'boolean',
    category: 'Events',
  },
  'pixos.save': {
    signature: 'save(slotId?: string | number, name?: string, action?: boolean)',
    description: 'Saves the current game state to the specified save slot.',
    returns: 'Promise<boolean>',
    category: 'Save',
  },
  'pixos.load': {
    signature: 'load(slotId?: string | number, action?: boolean)',
    description: 'Loads game state from the specified save slot.',
    returns: 'Promise<boolean>',
    category: 'Save',
  },

  // Declarative HUD (pixos.ui.*)
  'pixos.ui.meter': {
    signature: 'ui.meter(id: string, spec: table)',
    description: 'Creates or updates a declarative HUD progress meter (HP, MP, stamina, charge).',
    params: ['id: Widget identifier', 'spec: { label, value, max, color, anchor, visible }'],
    category: 'HUD',
  },
  'pixos.ui.counter': {
    signature: 'ui.counter(id: string, spec: table)',
    description: 'Creates or updates a declarative HUD numeric/text counter badge.',
    params: ['id: Widget identifier', 'spec: { label, value, icon, anchor, visible }'],
    category: 'HUD',
  },
  'pixos.ui.panel': {
    signature: 'ui.panel(id: string, spec: table)',
    description: 'Creates or updates a declarative HUD info panel with title and body/rows.',
    params: ['id: Widget identifier', 'spec: { title, body, rows, anchor, visible }'],
    category: 'HUD',
  },
  'pixos.ui.menu': {
    signature: 'ui.menu(id: string, spec: table)',
    description: 'Displays a declarative interactive HUD menu with selectable items.',
    params: ['id: Menu identifier', 'spec: { title, items, anchor, cancelable }'],
    category: 'HUD',
  },
  'pixos.ui.select_menu': {
    signature: 'ui.select_menu(id: string, indexOrValue: number | string)',
    description: 'Programmatically selects an item in an open declarative HUD menu.',
    params: ['id: Menu identifier', 'indexOrValue: 1-based index or item value/id'],
    category: 'HUD',
  },
  'pixos.ui.consume_menu': {
    signature: 'ui.consume_menu(id: string)',
    description:
      'Returns and clears the latest player selection for a declarative HUD menu, or nil.',
    params: ['id: Menu identifier'],
    returns: 'string | table | nil',
    category: 'HUD',
  },
  'pixos.ui.has_open_menu': {
    signature: 'ui.has_open_menu()',
    description: 'Returns true if any declarative HUD menu is currently open.',
    returns: 'boolean',
    category: 'HUD',
  },
  'pixos.ui.hide_menu': {
    signature: 'ui.hide_menu(id?: string)',
    description: 'Hides a specific declarative HUD menu or all open menus if id is omitted.',
    params: ['id: Optional menu identifier'],
    category: 'HUD',
  },
  'pixos.ui.toast': {
    signature: 'ui.toast(msg: string, opts?: table)',
    description: 'Displays a transient toast notification via the declarative HUD manager.',
    params: ['msg: Toast message text', 'opts: { duration, tone, id }'],
    returns: 'string',
    category: 'HUD',
  },
  'pixos.ui.dismiss_toast': {
    signature: 'ui.dismiss_toast(id: string)',
    description: 'Dismisses an active declarative HUD toast notification by ID.',
    params: ['id: Toast identifier'],
    category: 'HUD',
  },
  'pixos.ui.set_visible': {
    signature: 'ui.set_visible(id: string, visible: boolean)',
    description: 'Shows or hides a declarative HUD widget by ID.',
    params: ['id: Widget identifier', 'visible: Visibility flag'],
    category: 'HUD',
  },
  'pixos.ui.remove': {
    signature: 'ui.remove(id: string)',
    description: 'Removes a declarative HUD widget by ID.',
    params: ['id: Widget identifier'],
    category: 'HUD',
  },
  'pixos.ui.clear': {
    signature: 'ui.clear()',
    description: 'Removes all declarative HUD widgets, menus, and toasts.',
    category: 'HUD',
  },
  'pixos.ui.snapshot': {
    signature: 'ui.snapshot()',
    description:
      'Returns a snapshot table of all active declarative HUD widgets, menus, and toasts.',
    returns: 'table',
    category: 'HUD',
  },
};

/**
 * Register the PixoScript language with Monaco Editor
 * @param {typeof import('monaco-editor')} monaco - Monaco editor instance
 */
export function registerPixoScriptLanguage(monaco) {
  // Check if already registered
  const languages = monaco.languages.getLanguages();
  if (languages.some(lang => lang.id === 'pixoscript')) {
    return;
  }

  // Register the language
  monaco.languages.register({
    id: 'pixoscript',
    extensions: ['.pxs', '.lua'],
    aliases: ['PixoScript', 'pixoscript', 'PXS', 'Lua'],
  });

  // Define tokenizer rules (Lua-based with PixoScript extensions)
  monaco.languages.setMonarchTokensProvider('pixoscript', {
    defaultToken: '',
    tokenPostfix: '.pxs',

    keywords: [
      'and',
      'break',
      'do',
      'else',
      'elseif',
      'end',
      'false',
      'for',
      'function',
      'goto',
      'if',
      'in',
      'local',
      'nil',
      'not',
      'or',
      'repeat',
      'return',
      'then',
      'true',
      'until',
      'while',
    ],

    builtins: [
      'assert',
      'collectgarbage',
      'dofile',
      'error',
      'getfenv',
      'getmetatable',
      'ipairs',
      'load',
      'loadfile',
      'loadstring',
      'module',
      'next',
      'pairs',
      'pcall',
      'print',
      'rawequal',
      'rawget',
      'rawset',
      'require',
      'select',
      'setfenv',
      'setmetatable',
      'tonumber',
      'tostring',
      'type',
      'unpack',
      'xpcall',
      'coroutine',
      'debug',
      'io',
      'math',
      'os',
      'package',
      'string',
      'table',
      'self',
      '_G',
      '_this',
      'zone',
      'subject',
    ],

    // PixoScript API functions
    pixosApi: Object.keys(PIXOS_API),

    brackets: [
      { open: '{', close: '}', token: 'delimiter.curly' },
      { open: '[', close: ']', token: 'delimiter.bracket' },
      { open: '(', close: ')', token: 'delimiter.parenthesis' },
    ],

    operators: [
      '+',
      '-',
      '*',
      '/',
      '%',
      '^',
      '#',
      '==',
      '~=',
      '<=',
      '>=',
      '<',
      '>',
      '=',
      'and',
      'or',
      'not',
      '..',
      '.',
      ':',
    ],

    symbols: /[=><!~?:&|+\-*/^%#.]+/,

    tokenizer: {
      root: [
        // Comments
        [/--\[=*\[/, 'comment', '@multiLineComment'],
        [/--.*$/, 'comment'],

        // Strings
        [/\[=*\[/, 'string', '@multiLineString'],
        [/"/, 'string', '@doubleQuoteString'],
        [/'/, 'string', '@singleQuoteString'],

        // PixoScript API calls (including nested namespaces like pixos.ui.*)
        [
          /pixos\.\w+(?:\.\w+)?/,
          {
            cases: {
              '@pixosApi': 'keyword.pixos',
              '@default': 'variable.pixos',
            },
          },
        ],

        // Numbers
        [/0[xX][0-9a-fA-F]+/, 'number.hex'],
        [/\d+(\.\d+)?([eE][-+]?\d+)?/, 'number'],

        // Identifiers and keywords
        [
          /[a-zA-Z_]\w*/,
          {
            cases: {
              '@keywords': 'keyword',
              '@builtins': 'type.builtin',
              '@default': 'identifier',
            },
          },
        ],

        // Operators
        [
          /@symbols/,
          {
            cases: {
              '@operators': 'operator',
              '@default': '',
            },
          },
        ],

        // Delimiters
        [/[{}()[\]]/, '@brackets'],
        [/[,;]/, 'delimiter'],

        // Whitespace
        [/\s+/, 'white'],
      ],

      multiLineComment: [
        [/\]=*\]/, 'comment', '@pop'],
        [/[^\]]+/, 'comment'],
        [/\]/, 'comment'],
      ],

      multiLineString: [
        [/\]=*\]/, 'string', '@pop'],
        [/[^\]]+/, 'string'],
        [/\]/, 'string'],
      ],

      doubleQuoteString: [
        [/[^\\"]+/, 'string'],
        [/\\./, 'string.escape'],
        [/"/, 'string', '@pop'],
      ],

      singleQuoteString: [
        [/[^\\']+/, 'string'],
        [/\\./, 'string.escape'],
        [/'/, 'string', '@pop'],
      ],
    },
  });

  // Register completion provider
  monaco.languages.registerCompletionItemProvider('pixoscript', {
    triggerCharacters: ['.'],
    provideCompletionItems: (model, position) => {
      const word = model.getWordUntilPosition(position);
      const linePrefix = model.getValueInRange({
        startLineNumber: position.lineNumber,
        startColumn: 1,
        endLineNumber: position.lineNumber,
        endColumn: word.startColumn,
      });
      const hasPixosUiPrefix = /\bpixos\.ui\.$/.test(linePrefix);
      const hasPixosPrefix = !hasPixosUiPrefix && /\bpixos\.$/.test(linePrefix);
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };

      const suggestions = [];

      // Add PixoScript API suggestions
      for (const [name, doc] of Object.entries(PIXOS_API)) {
        if (hasPixosUiPrefix && !name.startsWith('pixos.ui.')) continue;
        const insertText = hasPixosUiPrefix
          ? name.replace(/^pixos\.ui\./, '')
          : hasPixosPrefix
            ? name.replace(/^pixos\./, '')
            : name;
        suggestions.push({
          label: name,
          kind: monaco.languages.CompletionItemKind.Function,
          insertText,
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          documentation: {
            value: `**${doc.signature}**\n\n${doc.description}\n\n${doc.example ? '```lua\n' + doc.example + '\n```' : ''}`,
          },
          range,
        });
      }

      // Add Lua keywords (skip when completing after "pixos." or "pixos.ui.")
      if (!hasPixosPrefix && !hasPixosUiPrefix) {
        const keywords = [
          'local',
          'function',
          'end',
          'if',
          'then',
          'else',
          'elseif',
          'for',
          'while',
          'do',
          'repeat',
          'until',
          'return',
          'break',
          'and',
          'or',
          'not',
          'true',
          'false',
          'nil',
          'in',
        ];
        keywords.forEach(kw => {
          suggestions.push({
            label: kw,
            kind: monaco.languages.CompletionItemKind.Keyword,
            insertText: kw,
            range,
          });
        });
      }

      return { suggestions };
    },
  });

  // Register hover provider
  monaco.languages.registerHoverProvider('pixoscript', {
    provideHover: (model, position) => {
      const word = model.getWordAtPosition(position);
      if (!word) return null;

      // Inspect the exact pixos.<method> token at the hovered column rather
      // than matching the first pixos.* occurrence on the line.
      const lineContent = model.getLineContent(position.lineNumber);
      const beforeWord = lineContent.slice(0, word.startColumn - 1);
      const apiName = /\bpixos\.ui\.$/.test(beforeWord)
        ? `pixos.ui.${word.word}`
        : /\bpixos\.$/.test(beforeWord)
          ? `pixos.${word.word}`
          : null;
      if (apiName && PIXOS_API[apiName]) {
        const doc = PIXOS_API[apiName];
        return {
          range: new monaco.Range(
            position.lineNumber,
            word.startColumn,
            position.lineNumber,
            word.endColumn
          ),
          contents: [
            { value: `**${doc.signature}**` },
            { value: doc.description },
            ...(doc.params
              ? [{ value: '**Parameters:**\n' + doc.params.map(p => `- ${p}`).join('\n') }]
              : []),
            ...(doc.returns ? [{ value: `**Returns:** ${doc.returns}` }] : []),
            ...(doc.example ? [{ value: '**Example:**\n```lua\n' + doc.example + '\n```' }] : []),
          ],
        };
      }

      return null;
    },
  });

  // Define theme for PixoScript
  monaco.editor.defineTheme('pixoscript-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '6A9955', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'C586C0' },
      { token: 'keyword.pixos', foreground: '4EC9B0', fontStyle: 'bold' },
      { token: 'variable.pixos', foreground: '9CDCFE' },
      { token: 'type.builtin', foreground: '4FC1FF' },
      { token: 'string', foreground: 'CE9178' },
      { token: 'string.escape', foreground: 'D7BA7D' },
      { token: 'number', foreground: 'B5CEA8' },
      { token: 'number.hex', foreground: 'B5CEA8' },
      { token: 'operator', foreground: 'D4D4D4' },
      { token: 'identifier', foreground: '9CDCFE' },
      { token: 'delimiter', foreground: 'D4D4D4' },
    ],
    colors: {
      'editor.background': '#0a0f1a',
      'editor.foreground': '#e6eef8',
    },
  });
}

export default registerPixoScriptLanguage;
