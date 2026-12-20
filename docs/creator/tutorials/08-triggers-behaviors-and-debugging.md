# Tutorial 08 — Triggers, Behaviors, VFX Hooks & Live Debugging

**Level:** Advanced · **Duration:** 15 min · **Workspaces:** World → Code

Once your maps, cast, and cutscenes are in place, **triggers**, **behaviors**, **declarative VFX hooks**, and **PixoScript debugging** turn static dioramas into responsive 10–15 minute playable experiences.

---

## Step 1 — Wire Zone, Sprite & Portal Triggers

PixoSpritz runs PixoScript (`.pxs`) hooks automatically at three scopes:

- **Zone load (`triggers/zone/<zone>_load.pxs`)** — sets atmosphere (`bloom`, `vignette`, `focalShift`), starts zone BGM, initializes quest objectives, and plays one-time intro cutscenes guarded by a flag.
- **Sprite interaction (`triggers/sprite/<npc>_talk.pxs`)** — runs when the player presses **E / Space** near an NPC, chest, or shrine, or clicks them in pointer-enabled modes.
- **Portal transitions (`maps/<id>/map.json` `portals[]`)** — warps to another zone's `targetPos` (always offset by at least 1 tile from the return portal to prevent bounce-back loops).

```lua
-- triggers/sprite/shrine_activate.pxs
if pixos.get_flag("shrine_lit") then
  pixos.show_dialogue("Shrine", "The Aether Shrine hums with restored light.")
  return
end

pixos.set_flag("shrine_lit", true)
pixos.play_sfx("audio/sfx/chime.ogg")
pixos.play_vfx("vfx/eco_surge.vfx.json")
pixos.ui.toast("Shrine Activated — Spire Gate Unlocked!", { kind = "success" })
pixos.play_cutscene("cutscenes/shrine_awakening.pxc")
```

## Step 2 — Attach Declarative VFX & Menus

1. Author a custom timeline in **Story → VFX** (`vfx-skill-editor`, e.g. `vfx/eco_surge.vfx.json`).
2. Invoke it from any trigger with `pixos.play_vfx("vfx/eco_surge.vfx.json")` or inside a `.pxc` cutscene with `@vfx vfx/eco_surge.vfx.json`.
3. Build a Start Menu or Pause Menu with `pixos.ui.menu`:

```lua
pixos.ui.menu("start_menu", {
  title = "AETHER CHRONICLES",
  items = {
    { id = "new_game", label = "New Expedition" },
    { id = "guide", label = "Geo Chain Field Guide" },
    { id = "controls", label = "Controls" }
  }
})
```

Consume menu choices inside your mode's `update.pxs` via `local picked = pixos.ui.consume_menu("start_menu")`.

## Step 3 — Preflight Validation & Live Debugging

1. Open **Playtest (`Ctrl+T`)** and check the **Preflight Validator** badge before exporting: it catches missing textures, broken portal targets, syntax errors in `.pxs`, and missing mode contracts (`pixos.register_mode` + `return function`).
2. Use `pixos.log(...)` in PixoScript to stream structured diagnostics to the Studio Console panel while testing.
3. Click **Export → Export `.pxz`** (or **Publish to Pixoverse**) once the Preflight Validator reports zero errors — Studio automatically verifies your manifest, maps, scripts, and archive integrity before packaging.
