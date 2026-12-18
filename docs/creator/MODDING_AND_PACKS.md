# Modding Worlds & Working with `.pxpack` Asset Packs

Every PixoSpritz game is a transparent, inspectable `.pxz` archive. PixoSpritz Studio is designed so creating from scratch, expanding an existing world, and modding a community game all follow the exact same intuitive mental model.

## 1. Remixing & Modding Any `.pxz` Cartridge

1. **Open a `.pxz` in Studio**: Click **Remix in Studio** on any Game Gallery title, or drag-and-drop a `.pxz` file into Desktop Studio.
2. **Inspect the World Graph (`World` Workspace)**: See every zone and portal connection at a glance. Click any zone to edit its 2.5D terrain, elevation, lights, or NPC placements.
3. **Inspect State & Story (`Story` & `Systems` Workspaces)**: Open the RPG Database to inspect quest flags, items, and dialogue variables, or open SpritzCut 2.0 to tweak cutscenes.
4. **Swap Art & Audio (`Tiles` / `Chars` Workspaces)**: Replace tilesets, drop in new 48×64 modular character overlays, or tweak native pixel-art VFX presets.
5. **Playtest & Export (`Ctrl+T`)**: Test your mod live in seconds and export a fresh `.pxz` cartridge.

## 2. Installing `.pxpack` Asset Packs

Asset packs (`.pxpack`) bundle themed tilesets, 48×64 hero overlays, pixel-art VFX presets, UI themes, or OGG audio loops:

- **From the Asset Store**: Free starter packs download immediately; official paid packs unlock via Stripe Checkout with an instant download link.
- **In Studio**: Open the **Tiles** or **Chars** workspace and import the `.pxpack` file (or drag it into the Asset Browser). All assets register cleanly in your project manifest without overwriting your existing custom files.

## 3. Publishing Free Games to the Game Gallery

At launch:

- **All Game Gallery games are free** for players to enjoy and remix.
- Sign in with a free Creator Account on the website (or in Web Studio) and upload your `.pxz` cartridge to publish it to the Game Gallery.
- Official starter and premium `.pxpack` bundles are curated by PixoSpritz; the open creator asset marketplace will launch in a post-release update.
