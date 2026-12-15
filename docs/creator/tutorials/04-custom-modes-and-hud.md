# Tutorial 4: Custom Modes, Input & HUD Studio

**Time:** ~15 minutes  
**Perspectives:** Story · Code  
**Goal:** Create a custom gameplay mode (`modes/<id>/mode.json`), wire mode-specific input controls, and design a HUD overlay.

## 1. Add a Custom Mode

1. In the **Systems** workspace (**Story** perspective), click **New Asset (`+`) -> Game Mode** and name it `puzzle`.
2. Studio creates `modes/puzzle/mode.json`, `modes/puzzle/setup.pxs`, and `modes/puzzle/update.pxs`. Clicking `modes/puzzle/mode.json` opens directly in **Systems -> Game Modes**.

```json
{
  "name": "puzzle",
  "setup": "setup.pxs",
  "update": "update.pxs",
  "teardown": "teardown.pxs"
}
```

## 2. Handle Input & Mode Transitions

In `modes/puzzle/update.pxs`:

```lua
return function(time, params)
  if pixos.input_pressed("cancel") then
    pixos.set_mode("explore")
    return
  end
  if pixos.input_pressed("action") then
    pixos.play_sfx("audio/sfx/select.ogg")
    pixos.set_flag("switch_toggled", not pixos.get_flag("switch_toggled"))
  end
end
```

Document the controls in `manifest.json` under `"controls"` so the Console player's Controls modal displays them automatically.

## 3. Design a Custom HUD Layout

1. Create `hud/main.hud.json` in **UI -> HUD & Themes** (or open any file in `hud/` from the Assets panel — it routes straight into **HUD Studio**).
2. Add a status counter bound to a State Database flag (such as `crystals` or `lanterns_lit`).
3. Bind an inventory button or toggle key so players can inspect real item icons loaded through `ResourceManager`.

## 4. Test & Save

Press **`Ctrl+T`**, switch into your custom mode, verify the HUD counter updates, and test `pixos.save(1, "Puzzle Progress")`.

## Next Step

Continue to [Tutorial 5: Multiplayer & Portable `.pxa` Avatars](05-multiplayer-and-byoc.md).
