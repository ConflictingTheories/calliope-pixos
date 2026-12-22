# Tutorial 3: Directing Cutscenes & Pixel-Art VFX

**Time:** ~12 minutes  
**Workspaces:** Story · Systems  
**Goal:** Author a SpritzCut 2.0 (`.pxc`) cutscene with live 3D camera moves, screen transitions, dialogue, and pixel-art VFX.

## 1. Create a SpritzCut Script

1. Switch to the **Story** workspace and create `cutscenes/opening.pxc`.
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

3. Click **Play** in the preview stage. **Cutscene Director** previews dialogue, portraits, camera framing, transitions, and concurrent canvas VFX directly in Studio; press **Playtest (`Ctrl+T`)** to experience the full live 3D camera choreography in-game.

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

## 3. Author & Customize Pixel-Art VFX (`.vfx.json` & `.pxfx`)

1. Open **Story -> VFX** (`vfx-skill-editor`), open **Effect Library**, and click **+ Insert** to place any built-in effect on your timeline—or click **`.pxfx`** on any effect card to fork and customize its native **PixoFX (`.pxfx`)** assembly source directly in the **PixoFX Workshop**.
2. Save your custom effect as `vfx/ember_burst.pxfx` (or as a multi-beat skill timeline `vfx/ember_burst.vfx.json`) and trigger it from your cutscene (`@vfx`), from PixoScript, or declaratively via **VFX Hooks**:

```text
# Inside cutscenes/opening.pxc
@vfx vfx/ember_burst.pxfx [x=5] [y=5] [z=1]
```

```lua
-- Inside any .pxs script
pixos.play_pixel_vfx("vfx/ember_burst.pxfx", { x = 5, y = 5, z = 1 })
```

For a deep dive into writing multi-phase pixel VFX, fractals, sigils, and screen-space weather in `.pxfx`, see [Tutorial 9: Authoring Custom Pixel VFX with PixoFX](09-pixofx-custom-pixel-vfx.md).

## Next Step

Continue to [Tutorial 4: Custom Modes & HUD Studio](04-custom-modes-and-hud.md).
