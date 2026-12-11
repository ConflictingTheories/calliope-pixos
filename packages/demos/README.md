# PixoSpritz Showcase Demos (`packages/demos`)

Sample worlds and `.pxz` (spritz) packages demonstrating PixoSpritz engine capabilities. A spritz can be a game, movie, puzzle, diorama, visual novel, or interactive experience.

## Showcase Packages

- **`emberfall-haven`** (_Emberfall Haven: The Lantern Spire_) — Flagship HD-2D vertical slice built with official Kenney CC0 3D kits (Fantasy Town, Castle, Mini Dungeon, Mini Characters), studio OGG layered music stems & foley, declarative `pixos.ui` HUD & radial wheel, 2.5D trigger volumes, SpritzCut `@mode live` cutscenes (`@camera`, `@bubble`, `@if`), EN/FR localization, unified `data/character-schema.json`, and a federated `pxz://` cross-package portal to Verdant Sanctum.
- **`lantern-plaza-mp`** (_Lantern Plaza Online_) — Real-time multiplayer networked experience demo configured with `manifest.network` (`ws://localhost:8080`, `authority: "server"`), spanning two linked zones (`plaza_hub` and `duel_courtyard`) with live remote avatar sync, cooperative lantern beacons, emotes, and graceful offline fallback.
- **`balamb-garden`** (_Balamb Garden — SeeD Exam_) — Final Fantasy VIII demake spanning Balamb Garden Main Hall (concentric directory floor, 3D holographic column ring, Quad deck, Triple Triad card duel), Balamb Peninsula Overworld (coastal harbor, forest, railway, Garden saucer & Fire Cavern 3D `.obj` landmarks), and Fire Cavern (animated lava, magma bridges, Draw Points, Save Points, Gunblade Trigger, Shiva & Ifrit GF combat).
- **`skyward-citadel`** (_Skyward Citadel_) — Action-Platformer showcase built with 3D `.obj`/`.mtl`/`.glb` props, multi-action HD-2D sprites, real-time combat, and multi-tier 3D maps.
- **`verdant-sanctum`** (_Verdant Sanctum_) — Flagship 3D Botanical Garden & Tactical RPG showcase featuring sunlit multi-elevation 3D maps (`sunlit_terrace`, secret `whispering_grotto`, tiered `rosewood_bastion`), cliff textures (`sideTextures`), animated emissive tiles & flickering point lights, ambient drifting petals/fireflies, 4-directional Sprite v2 animations & illustrated portraits, custom UI theme, and 3D grid tactical combat.
- **`aether-chronicles`** (_Aether Chronicles: Eco Bastion_) — HD-2D tactical & sci-fantasy showcase with explore + tactics modes, Geo Chains, custom GLTF obelisk, cutscenes, and `.pxz` archive (`build-archive.mjs`).
- **`example-spritz`** (_The Elemental Trials_) — Classic PixoSpritz adventure RPG showcase (`village-hub`, dungeons, portals, SpritzCut 2.0 cutscenes, custom shaders, PixoScript triggers, built `.pxz` archive).
