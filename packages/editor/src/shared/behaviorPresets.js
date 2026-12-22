/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Dog-Fooded Built-in Behavior Presets authored in native PixoScript (.pxs).
 *
 * Every common RPG / diorama interaction (NPC dialogue, patrol, shopkeeper,
 * quest giver, treasure chest, flickering torch light, portal warp, stairs,
 * locked door/key, trap hazard, random encounter, enemy aggro) is expressed
 * directly in standard `.pxs` scripts so creators can attach them in 1 click
 * and customize them transparently with the engine's own formats.
 */

export const BEHAVIOR_PRESETS = Object.freeze([
  {
    id: 'npc_dialogue',
    label: 'NPC — Friendly Dialogue',
    category: 'NPC',
    hook: 'onInteract',
    summary: 'Turns toward the player and opens a dialogue line with a choice.',
    buildSource: ({
      id = 'villager',
      speaker = 'Villager',
    } = {}) => `-- Behavior Preset: Friendly NPC Dialogue (${id})
pixos.face_toward("${id}", "avatar")
local choice = pixos.choice("${speaker}", "Welcome traveler! Can I help you?", {
  "Tell me about this place",
  "Just passing through"
})
if choice == 1 then
  pixos.dialogue("${speaker}", "Watch the lanterns at dusk — the square comes alive!")
else
  pixos.dialogue("${speaker}", "Safe travels!")
end
`,
  },
  {
    id: 'npc_patrol',
    label: 'NPC — Waypoint Patrol',
    category: 'NPC',
    hook: 'onTick',
    summary: 'Walks between two map tiles with a short pause at each end.',
    buildSource: ({
      id = 'guard',
      x = 5,
      y = 5,
    } = {}) => `-- Behavior Preset: NPC Waypoint Patrol (${id})
local step = pixos.get_flag("${id}_patrol_step") or 0
if step == 0 then
  pixos.move_sprite("${id}", ${x + 3}, ${y}, 1.8)
  pixos.set_flag("${id}_patrol_step", 1)
else
  pixos.move_sprite("${id}", ${x}, ${y}, 1.8)
  pixos.set_flag("${id}_patrol_step", 0)
end
`,
  },
  {
    id: 'npc_shop',
    label: 'NPC — Shopkeeper',
    category: 'NPC',
    hook: 'onInteract',
    summary: 'Choice-driven shop deducting gold from state and granting items.',
    buildSource: ({
      id = 'merchant',
      speaker = 'Merchant',
    } = {}) => `-- Behavior Preset: Shopkeeper (${id})
local gold = pixos.get_flag("gold") or 100
local pick = pixos.choice("${speaker}", "Welcome! You have " .. tostring(gold) .. " G.", {
  "Buy Potion (25 G)",
  "Buy Torch (40 G)",
  "Leave"
})
if pick == 1 then
  if gold >= 25 then
    pixos.set_flag("gold", gold - 25)
    pixos.give_item("potion", 1)
    pixos.play_pixel_vfx("sparkle", { targetId = "avatar" })
    pixos.dialogue("${speaker}", "One fresh Potion, packed away!")
  else
    pixos.dialogue("${speaker}", "Not enough gold for that, friend.")
  end
elseif pick == 2 then
  if gold >= 40 then
    pixos.set_flag("gold", gold - 40)
    pixos.give_item("torch", 1)
    pixos.dialogue("${speaker}", "A sturdy Torch — keep the shadows back!")
  else
    pixos.dialogue("${speaker}", "You need 40 G for a Torch.")
  end
end
`,
  },
  {
    id: 'npc_quest',
    label: 'NPC — Quest Giver (3-Stage)',
    category: 'NPC',
    hook: 'onInteract',
    summary: 'Tracks not-started, active, and completed quest states with reward.',
    buildSource: ({
      id = 'elder',
      questFlag = 'quest_relic',
    } = {}) => `-- Behavior Preset: 3-Stage Quest Giver (${id})
local stage = pixos.get_flag("${questFlag}") or "idle"
if stage == "done" then
  pixos.dialogue("Elder", "Thank you again for returning the Sun Relic!")
elseif stage == "active" then
  if pixos.has_item("sun_relic") then
    pixos.remove_item("sun_relic", 1)
    pixos.set_flag("${questFlag}", "done")
    pixos.set_flag("gold", (pixos.get_flag("gold") or 0) + 150)
    pixos.play_pixel_vfx("sparkle", { targetId = "avatar" })
    pixos.dialogue("Elder", "You found it! Take 150 G with our gratitude.")
  else
    pixos.dialogue("Elder", "The Sun Relic is still hidden beyond the east bridge.")
  end
else
  local ans = pixos.choice("Elder", "Will you recover the Sun Relic for our village?", {
    "I'll find it!",
    "Maybe later"
  })
  if ans == 1 then
    pixos.set_flag("${questFlag}", "active")
    pixos.dialogue("Elder", "Bless you. Search the ruins to the east.")
  end
end
`,
  },
  {
    id: 'chest_loot',
    label: 'Chest — One-Shot Treasure Loot',
    category: 'Object',
    hook: 'onInteract',
    summary: 'Grants item + gold once, sets persistent opened flag, and plays sparkle VFX.',
    buildSource: ({
      id = 'chest_01',
      item = 'potion',
      qty = 1,
      gold = 50,
    } = {}) => `-- Behavior Preset: Treasure Chest (${id})
local flag = "chest_${id}_opened"
if pixos.get_flag(flag) then
  pixos.dialogue("Chest", "The chest is empty.")
  return
end
pixos.set_flag(flag, true)
pixos.give_item("${item}", ${qty})
pixos.set_flag("gold", (pixos.get_flag("gold") or 0) + ${gold})
pixos.play_pixel_vfx("sparkle", { targetId = "${id}" })
pixos.dialogue("Chest", "Found ${qty}x ${item} and ${gold} G!")
`,
  },
  {
    id: 'light_flicker',
    label: 'Light — Torch / Lantern Flicker',
    category: 'Light',
    hook: 'onTick',
    summary: 'Subtle organic intensity flicker for torches, campfires, and lanterns.',
    buildSource: ({
      id = 'torch_1',
      baseIntensity = 1.2,
    } = {}) => `-- Behavior Preset: Flickering Torch Light (${id})
local t = pixos.time() or 0
local flicker = ${baseIntensity} + math.sin(t * 9.0) * 0.14 + math.cos(t * 17.0) * 0.08
pixos.set_light("${id}", { density = flicker })
`,
  },
  {
    id: 'portal_warp',
    label: 'Portal — Zone Warp + Transition',
    category: 'Portal',
    hook: 'onStep',
    summary: 'Plays a Bayer fade transition and warps the player to another map.',
    buildSource: ({
      targetMap = 'town',
      x = 5,
      y = 5,
    } = {}) => `-- Behavior Preset: Zone Portal Warp
pixos.play_transition("bayer_fade", { duration = 380, direction = "out" })
pixos.load_map("${targetMap}", { x = ${x}, y = ${y} })
`,
  },
  {
    id: 'stairs_transition',
    label: 'Stairs — Floor / Elevation Transition',
    category: 'World',
    hook: 'onStep',
    summary: 'Smoothly transitions between floors or elevated walkways with facing.',
    buildSource: ({
      targetMap = 'upper_floor',
      x = 4,
      y = 6,
      facing = 'Down',
    } = {}) => `-- Behavior Preset: Stairs Transition
pixos.play_transition("iris_wipe", { duration = 320, direction = "out" })
pixos.load_map("${targetMap}", { x = ${x}, y = ${y}, facing = "${facing}" })
`,
  },
  {
    id: 'lock_and_key',
    label: 'Lock — Key / Flag Check Door',
    category: 'Object',
    hook: 'onInteract',
    summary: 'Checks for a key item or state flag before unlocking persistently.',
    buildSource: ({
      id = 'iron_door',
      keyItem = 'brass_key',
      targetMap = 'vault',
    } = {}) => `-- Behavior Preset: Locked Door (${id})
local unlocked = pixos.get_flag("unlocked_${id}")
if unlocked then
  pixos.load_map("${targetMap}", { x = 4, y = 4 })
  return
end
if pixos.has_item("${keyItem}") then
  pixos.remove_item("${keyItem}", 1)
  pixos.set_flag("unlocked_${id}", true)
  pixos.play_pixel_vfx("shockwave", { targetId = "${id}" })
  pixos.dialogue("Door", "Unlocked with the ${keyItem}!")
else
  pixos.dialogue("Door", "Locked tight. Requires: ${keyItem}.")
end
`,
  },
  {
    id: 'trap_hazard',
    label: 'Trap — Pressure Plate / Spike Hazard',
    category: 'World',
    hook: 'onStep',
    summary: 'Triggers damage, hit-flash VFX, and screen shake when stepped on.',
    buildSource: ({
      id = 'spike_trap',
      damage = 12,
    } = {}) => `-- Behavior Preset: Pressure Plate Trap (${id})
local hp = (pixos.get_flag("player_hp") or 100) - ${damage}
if hp < 1 then hp = 1 end
pixos.set_flag("player_hp", hp)
pixos.play_pixel_vfx("dimension_slash", { targetId = "avatar" })
pixos.camera_shake(0.28, 220)
pixos.toast("Ouch! Took ${damage} trap damage (HP: " .. tostring(hp) .. ")", "warn")
`,
  },
  {
    id: 'battle_encounter',
    label: 'Encounter — Random / Zone Battle Trigger',
    category: 'Combat',
    hook: 'onStep',
    summary: 'Rolls step encounter chance and launches battle mode with battle shatter.',
    buildSource: ({
      enemyGroup = 'slime_pack',
      chance = 0.2,
    } = {}) => `-- Behavior Preset: Zone Battle Encounter
if math.random() < ${chance} then
  pixos.play_transition("battle_shatter", { duration = 520 })
  pixos.set_mode("battle", { encounter = "${enemyGroup}" })
end
`,
  },
  {
    id: 'enemy_aggro',
    label: 'Enemy — Proximity Aggro & Battle',
    category: 'Combat',
    hook: 'onInteract',
    summary: 'Engages an enemy sprite in combat and marks it defeated afterward.',
    buildSource: ({
      id = 'goblin_scout',
      enemyId = 'goblin',
    } = {}) => `-- Behavior Preset: Enemy Encounter (${id})
if pixos.get_flag("defeated_${id}") then
  return
end
pixos.play_pixel_vfx("lightning", { targetId = "${id}" })
pixos.play_transition("battle_shatter", { duration = 480 })
pixos.set_mode("battle", { enemy = "${enemyId}", sourceId = "${id}" })
`,
  },
]);

export function listBehaviorPresets(category = null) {
  if (!category || category === 'all') return BEHAVIOR_PRESETS;
  return BEHAVIOR_PRESETS.filter(p => p.category.toLowerCase() === String(category).toLowerCase());
}

export function getBehaviorPreset(id) {
  return BEHAVIOR_PRESETS.find(p => p.id === id) || null;
}
