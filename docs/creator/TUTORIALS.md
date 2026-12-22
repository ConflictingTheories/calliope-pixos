# PixoSpritz Creator Tutorials

Hands-on walkthroughs built around **PixoSpritz Studio**, **SpritzCut 2.0 (`.pxc`)**, **PixoFX (`.pxfx`)**, and **PixoScript (`.pxs`)**, with no JavaScript or external build tooling required.

## Step-by-Step Series

1. [Tutorial 1: Build Your First Playable World](tutorials/01-first-world.md) (~10 min): Create a Spritz project, sculpt a multi-elevation courtyard, place lighting, and playtest live with `Ctrl+T`.
2. [Tutorial 2: NPCs, Dialogue & Zone Portals](tutorials/02-npcs-and-dialogue.md) (~12 min): Script NPC dialogue with State Database flags and connect two zones on the World Overview portal graph.
3. [Tutorial 3: Directing Cutscenes & Pixel-Art VFX](tutorials/03-cutscenes-and-vfx.md) (~12 min): Author `.pxc` cutscenes with live 3D camera moves, transitions, and native pixel-art VFX.
4. [Tutorial 4: Custom Modes, Input & HUD Studio](tutorials/04-custom-modes-and-hud.md) (~15 min): Build custom gameplay modes (`setup.pxs` / `update.pxs`), declare controls, and design HUD overlays.
5. [Tutorial 5: Multiplayer & Portable `.pxa` Avatars (BYOC)](tutorials/05-multiplayer-and-byoc.md) (~15 min): Enable WebSocket multiplayer, design modular characters in **Chars**, and export `.pxa` BYOC avatars.
6. [Tutorial 6: Tilesets, Multi-Cell Selection & 3D Block Geometry](tutorials/06-tileset-and-3d-blocks.md) (~12 min): Slice atlases, bulk-edit collision/lighting/emitters, and assemble 3D block tiles.
7. [Tutorial 7: Characters, State Database & Runtime Save Slots](tutorials/07-characters-database-and-saves.md) (~12 min): Manage your cast roster, edit structured RPG tables, and test live save slots in Playtest.
8. [Tutorial 8: Triggers, Behaviors, VFX Hooks & Live Debugging](tutorials/08-triggers-behaviors-and-debugging.md) (~12 min): Wire declarative VFX hooks, inspect live entities with Alt+Click, and hot-reload PixoScript.
9. [Tutorial 9: Authoring Custom Pixel VFX with PixoFX (`.pxfx`)](tutorials/09-pixofx-custom-pixel-vfx.md) (~10 min): Fork any built-in pixel VFX effect in `.pxfx`, compose multi-phase spells in the PixoFX Workshop, and save `vfx/<id>.pxfx` into your cartridge.

## Related Guides

- [Getting Started Guide](../GETTING_STARTED.md): 10-minute quickstart overview.
- [Mental Models](MENTAL_MODELS.md): How Zones, Portals, Modes, State DB, Cutscenes, and `.pxa` Avatars fit together.
- [Studio IDE Guide](STUDIO_IDE.md): Reference for all seven Studio workspaces (`World | Tiles | Chars | Story | Systems | UI | Code`).
- [PixoScript Reference](../scripting/PIXOSCRIPT_REFERENCE.md): Full `pixos.*` runtime API.
