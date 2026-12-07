# Frequently Asked Questions (FAQ)

## What is PixoSpritz?

PixoSpritz is a retro-inspired PS1/PS2-era hybrid sprite and 3D game engine, visual studio (`packages/editor`), and runtime console (`packages/console`, `packages/player-desktop`) built for storytellers and world builders.

## What license does PixoSpritz use?

PixoSpritz uses the **PixoSpritz Dual License** (see the root `LICENSE` file):

- **Tier 1 — Community License (Free, CC-BY-NC-SA-4.0):** Free for educational use, non-commercial projects, and individual non-profit artists.
- **Tier 2 — Commercial License (Paid):** Commercial games, for-profit services, or client work require a commercial license from the copyright holder.

## What platforms are supported?

Games packaged as `.pxz` (Pixozine) bundles run in modern WebGL2 browsers via the PixoSpritz Console (`packages/console`) and on macOS, Windows, and Linux desktops via the Electron desktop wrapper (`packages/player-desktop`), alongside an experimental native C/OpenGL runtime (`packages/core-c`).

## Do I need to be a programmer?

No. You can organize zones, paint 2.5D/3D maps, place portals and interactive behaviors, author cutscenes in **SpritzCut 2.0**, and edit RPG databases visually inside **PixoSpritz Studio**. **PixoScript** (`.pxs`, sandboxed Lua) and **Mushu Flow** shaders (`.pxsl`) are available whenever you want custom mechanics.

## Can creators share assets and mods?

Yes. Every game is a self-contained `.pxz` ZIP archive with JSON schemas, scripts, sprites, audio, and models, making packages easy to remix, expand episodically, or inspect in the editor.
