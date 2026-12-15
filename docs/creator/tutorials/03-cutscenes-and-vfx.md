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

3. Click **Play** in the preview stage. **Cutscene Director** parses your script with the shared `PxcParser` and `evaluateCutsceneStateAt` evaluator to preview dialogue, portraits, camera framing, transitions, and concurrent canvas VFX; full live 3D camera moves execute when you playtest in the `core-js` runtime (`Ctrl+T`).

## 2. Register & Trigger the Cutscene

1. Add `"cutscenes/opening.pxc"` to the `"cutscenes"` array in `manifest.json`.
2. Trigger it from `modes/explore/setup.pxs` when the player first enters the world:

```lua
pixos.register_mode("explore", {
  setup = function()
    pixos.camera_hd2d_preset()
    pixos.bind_camera("avatar")
    if not pixos.get_flag("seen_opening") then
      pixos.set_flag("seen_opening", true)
      pixos.play_cutscene("cutscenes/opening.pxc")
    end
    return {}
  end,
  teardown = function() end
})
```

## 3. Author & Wire a Custom Pixel-Art VFX Asset

1. Open **Story -> VFX** (`vfx-skill-editor`), duplicate a spark burst preset into `vfx/ember_burst.vfx.json`, and customize its palette stops, particle count, and caster/target preview coordinates.
2. Trigger `vfx/ember_burst.vfx.json` directly from your cutscene (`@vfx`), from PixoScript, or declaratively via **VFX Hooks** in the Behavior Editor or Map Layer Inspector:

```text
# Inside cutscenes/opening.pxc
@vfx vfx/ember_burst.vfx.json [x=5] [y=5] [z=1]
```

```lua
-- Inside any .pxs script
pixos.play_pixel_vfx("vfx/ember_burst.vfx.json", { x = 5, y = 5, z = 1 })
```

## Next Step

Continue to [Tutorial 4: Custom Modes & HUD Studio](04-custom-modes-and-hud.md).
