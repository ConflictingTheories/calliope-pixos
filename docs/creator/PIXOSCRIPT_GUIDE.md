# PixoScript (`.pxs`) Guide & Event Scripting

**PixoScript** (`.pxs`) is PixoSpritz's clean, Lua-inspired scripting language. You never need to write JavaScript or touch engine internals — everything you need to script quests, NPCs, puzzles, battles, HUDs, and custom game modes is available through `pixos.*` inside PixoSpritz Studio's **Code** perspective.

---

## 1. Where PixoScript Runs

There are two main places you attach `.pxs` scripts in **PixoSpritz Studio**:

1. **Object, NPC & Zone Triggers** (`triggers/*.pxs` or `scripts/*.pxs`):
   - `onInteract(ctx)` — Runs when the player presses Interact (`E` / `Space`) facing an NPC or object.
   - `onEnter(ctx)` — Runs when the player steps onto a trigger tile or enters a zone.
   - `onUse(ctx)` — Runs when an item or switch is activated.
2. **Game Modes** (`modes/<mode-name>/`):
   - `setup.pxs` — Runs once when the mode begins.
   - `update.pxs` — Runs every frame while the mode is active.
   - `teardown.pxs` _(optional)_ — Runs when switching away from the mode.

---

## 2. Scripting an Interactive NPC Event

Attach this script to an NPC in the **Map Editor -> Entities** inspector:

```lua
-- scripts/elder_orin.pxs
return function(ctx)
  if not pixos.get_flag("met_orin") then
    pixos.show_dialogue("Orin", "Welcome to Emberfall Haven! Take this Hearth Lantern.")
    pixos.add_item("hearth_lantern")
    pixos.set_flag("met_orin", true)
    pixos.play_pixel_vfx("sparkle", { target = "hero" })
  else
    local choice = pixos.show_choice("Orin: Ready to visit the Sanctum?", {
      "Take me there",
      "Not yet"
    })
    if choice == 0 then
      pixos.play_cutscene("cutscenes/sanctum_arrival.pxc")
    end
  end
end
```

---

## 3. Working with the State Database & Saves

All flags, counters, and inventory items live in the **State & World Database** (`data/flags.json`, `data/items.json`, `data/objects.json`) and persist automatically across zones and save slots:

```lua
-- Flags & Story State
pixos.set_flag("bridge_repaired", true)
local repaired = pixos.get_flag("bridge_repaired")

-- Inventory & Quest Item Flags
pixos.add_item("ember_key")
pixos.set_flag("has_ember_key", true)
if pixos.get_flag("has_ember_key") then
  pixos.show_dialogue("System", "You unlocked the lantern chest!")
end

-- Save & Load Slots
pixos.save(1, "Emberfall Courtyard")
pixos.load(1)
```

---

## 4. World, Sprites, Audio & Camera

```lua
-- Move & Animate Sprites
pixos.move_to("hero", 8, 5, { running = true })
pixos.play_sprite_anim("hero", "cast")

-- Zone & Mode Transitions
pixos.transition_zone("verdant_grotto")
pixos.set_mode("tactics")

-- Audio
pixos.play_bgm("audio/haven_theme.ogg", { loop = true })
pixos.crossfade_music("audio/sanctum_boss.ogg")
pixos.play_sfx("audio/chime.ogg")

-- Camera & Feel
pixos.camera_push_cutaway({ target = { 6, 4, 0 }, distance = 10, pitch = 24, durationMs = 350 })
pixos.screen_shake(0.35, 250)
pixos.hit_stop(100)
pixos.camera_pop_cutaway(300)
```

---

## 5. Launching Cutscenes & Pixel-Art VFX from PixoScript

```lua
-- Play a SpritzCut 2.0 cutscene
pixos.play_cutscene("cutscenes/intro.pxc")

-- Trigger a native PixoSpritz pixel-art VFX preset or .vfx.json timeline
pixos.play_pixel_vfx("fire_burst", { x = 6, y = 5, z = 1 })
pixos.play_vfx("vfx/crimson_flame.vfx.json")

-- Screen transition wipe
pixos.play_transition("dimension_crack", { duration = 550 })

-- Post-processing shaders, 2.5HD focal shift, skybox & screen bursts
pixos.set_skybox("cosmic")
pixos.set_bloom(0.42, 0.68, 1.8)
pixos.set_focal_shift(0.48, 0.18, 0.45)
pixos.pulse_radial_blur(0.5, 400)
pixos.pulse_chromatic(0.02, 320)
pixos.flash_screen(1, 0.96, 0.85, 350)
pixos.tween_post_effect("bloom", { uIntensity = 0.85 }, 500)
pixos.disable_post_effect("focalShift")
```

---

## 6. Input & Custom Mode Loops (`update.pxs`)

```lua
-- modes/explore/update.pxs
return function(time, params)
  if pixos.input_pressed("e") then
    pixos.log("Player pressed Interact")
  end
  if pixos.input_pressed("tab") then
    pixos.show_hud("quest_log")
  end
end
```

---

## 7. Safe Sandbox Guarantee

PixoScript runs in a secure sandbox inside the PixoSpritz Console. Scripts can only interact with your spritz through `pixos.*` commands — making every `.pxz` safe to share and play anywhere.
