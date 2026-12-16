# Tutorial 2: NPCs, Dialogue & Zone Portals

**Time:** ~12 minutes  
**Perspectives:** World · Code  
**Goal:** Place an NPC with PixoScript dialogue, track a quest flag in the State Database, and link two zones with a portal.

## 1. Create a Second Zone

1. Click **New Asset (`+`) -> Map / Zone** and name it `sanctum`.
2. Paint a small stone chamber and place a `portal` named `gate_in` near the southern doorway.

## 2. Wire an NPC with a State Flag

Return to `maps/main/map.json`, place an NPC sprite (`keeper`), and attach `triggers/sprite/keeper_talk.pxs`:

```lua
-- triggers/sprite/keeper_talk.pxs
if pixos.get_flag("has_sanctum_key") then
  pixos.show_dialogue("Keeper", "The Sanctum Gate to the north is unlocked. Safe travels!")
else
  pixos.set_flag("has_sanctum_key", true)
  pixos.play_sfx("audio/sfx/chime.ogg")
  pixos.show_dialogue("Keeper", "Take this Lantern Key — it opens the northern Sanctum Gate.")
end
```

## 3. Link the Portal on the World Graph

1. In `maps/main/map.json`, open the **Portal Editor** and create portal `gate_out`:
   - **Target Map:** `sanctum`
   - **Target Portal:** `gate_in`
2. Open **World Overview** in the **World** perspective to verify the bidirectional edge between `main` and `sanctum`.
3. To gate passage behind the key flag, attach a trigger script `triggers/check_gate.pxs`:

```lua
if pixos.get_flag("has_sanctum_key") then
  pixos.play_transition("diamond_wipe", { duration = 400 })
  pixos.transition_zone("sanctum")
else
  pixos.show_dialogue("System", "The Sanctum Gate is sealed. Speak to the Keeper first.")
end
```

## 4. Test the Full Loop

Press **`Ctrl+T`**, try the gate before talking to the Keeper, collect the key, and step through the portal into `sanctum`.

## Next Step

Continue to [Tutorial 3: Cutscenes & Pixel-Art VFX](03-cutscenes-and-vfx.md).
