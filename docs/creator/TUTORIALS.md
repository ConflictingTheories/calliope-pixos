# PixoSpritz Creator Tutorials

Hands-on walkthroughs designed entirely around **PixoSpritz Studio** and **PixoScript (`.pxs`)** — no JavaScript or external tooling required.

---

## Tutorial 1: Build Your First Playable Spritz (10 min)

1. Open **PixoSpritz Studio** and click **Make a world**, then choose **Starter Courtyard** (or **New empty project**).
2. Open **Project Settings** (`Ctrl+K` -> *Project Settings*), give your spritz a title, and confirm `initialZones` includes `main`.
3. In the **World** perspective, open `maps/main/map.json`:
   - Press `F` (Fill) to lay down grass across the zone.
   - Press `P` (Paint) to draw a stone courtyard path.
   - Press `H` (Height) to raise a small terrace or stone steps, then toggle **3D View** to inspect your elevation.
4. Switch to **Entities Mode**, place an NPC sprite, and attach a quick greeting in the **Behavior Editor**.
5. Press **`Ctrl+T`** to playtest immediately — walk around with **WASD / Arrow Keys** and press **E** to talk to your NPC!

---

## Tutorial 2: Link Two Zones with Portals & a Locked Gate (12 min)

1. Create a second zone via **New Asset (`+`) -> Map / Zone** named `sanctum`.
2. In `maps/main/map.json`, open the **Portal Editor** and add a portal:
   - **ID**: `gate_out`
   - **Target Map**: `sanctum`
   - **Target Portal**: `gate_in`
3. In `maps/sanctum/map.json`, add the matching portal `gate_in` pointing back to `main` -> `gate_out`.
4. Open **World Overview** to see both zones linked on the interactive portal graph.
5. *(Optional)* To lock the gate behind a key, create `triggers/check_gate.pxs` in the **Code** perspective:

```lua
return function(ctx)
  if pixos.get_flag("has_sanctum_key") then
    pixos.transition("diamond_wipe", 400)
    pixos.load_map("sanctum", { spawn = "gate_in" })
  else
    pixos.show_message("The Sanctum Gate is sealed. Speak to the Lantern Keeper first.")
  end
end
```

---

## Tutorial 3: Direct an Opening Cutscene with Pixel-Art VFX (12 min)

1. Switch to the **Story** perspective and create `cutscenes/opening.pxc`.
2. Add a live-world camera zoom, dialogue, and a native pixel-art arcane ring:

```text
# Opening Cutscene
@live3d on
@transition iris_in [duration=500]
@camera zoom [target=hero] [distance=11] [pitch=22] [duration=400]
@vfx mana_ring [target=hero]
HERO: The beacons of Emberfall are waking up!
@camera reset [duration=350]
```

3. Click **Play** in the Cutscene Preview Stage to fine-tune the pacing.
4. Trigger it automatically when the player starts by adding `pixos.play_cutscene("cutscenes/opening.pxc")` to `modes/explore/setup.pxs`.

---

## Tutorial 4: Script a Quest Using the State Database (15 min)

1. In the **Story** perspective, open the **State Database** tool (`data/flags.json` and `data/items.json`).
2. Add a flag `lantern_lit` (default `false`) and an item `ember_shard`.
3. Attach a `.pxs` script to your shrine object (`scripts/shrine.pxs`):

```lua
return function(ctx)
  if pixos.get_flag("lantern_lit") then
    pixos.show_message("The shrine burns with warm ember light.")
  elseif pixos.has_inventory("ember_shard") then
    pixos.set_flag("lantern_lit", true)
    pixos.play_vfx("fire_burst", { x = 6, y = 4, z = 1 })
    pixos.play_sfx("audio/shrine_lit.ogg")
    pixos.show_message("You placed the Ember Shard. The shrine ignites!")
    pixos.save(1, "Shrine Restored")
  else
    pixos.show_message("An unlit lantern shrine. It needs an Ember Shard.")
  end
end
```

4. Press **`Ctrl+T`** to test collecting the item, lighting the shrine, and saving to Slot 1.

---

## Tutorial 5: Design a Modular 16-Bit Character & Portable `.pxa` Avatar (15 min)

1. Open *Emberfall Haven* (or your own spritz) in PixoSpritz Studio and switch to **Craft -> Character Designer**.
2. Start from `hero_base` (`48×64` logical modular rig) and mix-and-match **Hair**, **Eyes**, **Outfit**, **Hat**, **Cloak/Wings**, **Weapon**, and **Aura** layers — every layer snaps cleanly to the same pixel grid and walk cycle.
3. Click **Export `.pxa` Avatar** to bundle your character into a portable BYOC file.
4. Open **PixoSpritz Console**, launch any BYOC-enabled spritz, click **Saves & Avatar -> Load `.pxa` Avatar**, and see your custom hero walk straight into the world!
