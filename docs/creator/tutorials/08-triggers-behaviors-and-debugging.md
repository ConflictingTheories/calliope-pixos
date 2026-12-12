# Tutorial 8: Triggers, Behaviors, VFX Hooks & Live Debugging

**Time:** ~12 minutes  
**Perspectives:** World · Code  
**Goal:** Attach declarative VFX hooks to map objects and trigger volumes, hot-reload PixoScript edits, and inspect live runtime state in Playtest.

## 1. Attach Declarative VFX Hooks to Objects & Zones

1. Open a map in **World -> Map Editor** and select an interactive object or NPC.
2. In the **Behavior Editor**, open **VFX Hooks** and pick a preset or custom `.vfx.json` for `onInteract`, `onEnter`, `onExit`, or `ambient`.
3. In the **Map Layer Inspector**, add a map-level **Particle Emitter** using the unified **VFX Picker** and click **Cell** to snap its coordinates to the currently selected map tile.

## 2. Inspect Live Objects with Alt+Click & DevTools

1. Press `Ctrl+T` to enter **Playtest**.
2. Hold `Alt` and click any NPC, prop, or portal in the live canvas to jump directly to its source asset in Studio.
3. Open **DevTools** and **Logs** in the Playtest toolbar to inspect frame rate, active zone entities, and PixoScript console output.

## 3. Hot-Reload Scripts Without Restarting WebGL

1. Edit a `.pxs` trigger script in **Code** and save (`Ctrl+S`).
2. Click **Hot-Reload** in the Playtest bar to re-register scripts and `data/*.json` tables in place while preserving your current camera and player position.

## Next Step

Review all walkthroughs in the [Tutorials Index](../TUTORIALS.md) or export your `.pxz` cartridge from **File -> Export**.
