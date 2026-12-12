# Tutorial 3: Directing Cutscenes & Pixel-Art VFX

**Time:** ~12 minutes  
**Perspectives:** Story · Craft  
**Goal:** Author a SpritzCut 2.0 (`.pxc`) cutscene with live 3D camera moves, screen transitions, dialogue, and pixel-art VFX.

## 1. Create a SpritzCut Script

1. Switch to the **Story** perspective and create `cutscenes/opening.pxc`.
2. Add the following script in the **Cutscene Director**:

```text
# Opening Cutscene
@live3d on
@transition iris_in [duration=500]
@camera zoom [target=avatar] [distance=11] [pitch=22] [duration=450]
@vfx mana_ring [target=avatar]
HERO: [expression=smile,position=left] The beacons are waking up!
@camera reset [duration=350]
@end
```

3. Click **Play** in the preview stage. **Cutscene Director** parses your script with the shared `PxcParser` to preview dialogue, timing, portraits, and transitions; full live 3D camera moves and in-world VFX execute when you playtest in the `core-js` runtime (`Ctrl+T`).

## 2. Register & Trigger the Cutscene

1. Add `"cutscenes/opening.pxc"` to the `"cutscenes"` array in `manifest.json`.
2. Trigger it from `modes/explore/setup.pxs` when the player first enters the world:

```lua
function onStart()
  if not pixos.get_flag("seen_opening") then
    pixos.set_flag("seen_opening", true)
    pixos.play_cutscene("cutscenes/opening.pxc")
  end
end
```

## 3. Author a Custom Pixel-Art VFX Preset

Switch to **Craft -> VFX Editor**, duplicate a spark burst preset into `vfx/ember_burst.vfx.json`, adjust palette stops and particle velocity, and trigger it from any PixoScript file:

```lua
pixos.play_pixel_vfx("sparkle", { count = 24 })
```

## Next Step

Continue to [Tutorial 4: Custom Modes & HUD Studio](04-custom-modes-and-hud.md).
