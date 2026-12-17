# PixoSpritz Official Asset & Gameplay Packs (`.pxpack`)

Drop-in `.pxpack` archives containing curated tilesets, 3D geometry, pixel VFX, audio stems, sprites, UI frames, and genre-agnostic `.pxs` gameplay modules. Every pack ships a validated `pack.json` (`packages/specs/formats/pack.schema.json`) and builds deterministically into `packages/website/packs/`.

## Gameplay & Scripting Packs (3)

| Pack                      | Archive                | Contents                                        |
| ------------------------- | ---------------------- | ----------------------------------------------- |
| **Quest Journal**         | `quest-journal.pxpack` | `scripts/quest_journal.pxs`, `data/quests.json` |
| **Turn-Based Battle**     | `turn-battle.pxpack`   | `scripts/turn_battle.pxs`, `data/skills.json`   |
| **World Clock & Farming** | `world-clock.pxpack`   | `scripts/world_clock.pxs`, `data/crops.json`    |

## Themed 2.5HD Tileset & 3D Geometry Packs (8)

| Pack                          | Archive                            | Highlights                                                          |
| ----------------------------- | ---------------------------------- | ------------------------------------------------------------------- |
| **Verdant Terrace Tiles**     | `verdant-terrace-tiles.pxpack`     | Botanical 3D terrace tiles, cliff sides, animated streams           |
| **Space Opera Station**       | `space-opera-station.pxpack`       | Sci-fi bulkhead plates, energy conduits, starfield & catwalks       |
| **Medieval Twilight Citadel** | `medieval-twilight-citadel.pxpack` | Gothic ashlar, stained glass, brass clockwork, vaulted 3D arches    |
| **Jungle & Mana Overworld**   | `jungle-mana-overworld.pxpack`     | Lush meadows, wildflower glades, rivers, wooden & stone bridges     |
| **Ancient Colossus Ruins**    | `ancient-colossus-ruins.pxpack`    | Weathered mossy flagstones, rune pads, fluted & broken 3D pillars   |
| **Magitek Precursor Foundry** | `magitek-precursor-foundry.pxpack` | Industrial steel decking, grates, pipes, gears & glowing conduits   |
| **Celestial Sanctuary**       | `celestial-sanctuary.pxpack`       | Astral flagstones, mosaic medallions, starfields & crystal obelisks |
| **RPG Props & Interactables** | `rpg-props-interactables.pxpack`   | Treasure chests, torches, crates, barrels, doors & crystal props    |

## Audio, VFX, Sprite & UI Packs (4)

| Pack                    | Archive                      | Highlights                                                   |
| ----------------------- | ---------------------------- | ------------------------------------------------------------ |
| **Hearth Chiptune OST** | `hearth-chiptune-ost.pxpack` | Looping chiptune BGM stems and RPG foley cues                |
| **Hero Rig Pack**       | `hero-rig-pack.pxpack`       | 4-directional RPG hero sprite sheets and animation metadata  |
| **Pixel VFX Grimoire**  | `pixel-vfx-grimoire.pxpack`  | Ready-to-trigger spell bursts, impact rings, and particle FX |
| **VN Dialogue Frames**  | `vn-dialogue-frames.pxpack`  | Decorative dialogue box themes and visual-novel portrait UI  |

## How to Use a Pack in Your `.pxz` Project

**In the editor (recommended):** open _Import Standard Game Assets_ → _Asset Pack_, choose a `.pxpack`/`.zip` or pack folder, pick the entries to import, and apply. Files are copied and `manifest.json` is patched automatically.

**By hand (gameplay packs):**

1. Copy the pack's `scripts/*.pxs` and `data/*.json` files into your project folder.
2. Require the module from any zone or trigger script:

```lua
local Journal = require("scripts/quest_journal")
Journal.register("lantern_vigil", "The Lantern Vigil", 3)
Journal.start("lantern_vigil")
```

3. Rebuild all `.pxpack` archives and the website catalog with `npm run build:packs`.
