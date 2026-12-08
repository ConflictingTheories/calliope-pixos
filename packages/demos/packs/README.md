# PixoSpritz Script-Driven Gameplay Packs

Drop-in, genre-agnostic `.pxs` + `data/*.json` toolkits that keep genre mechanics strictly inside your `.pxz` cartridge — zero engine code changes required.

## Available Packs

| Pack                      | Files                                                         | Primitives Used                                      |
| ------------------------- | ------------------------------------------------------------- | ---------------------------------------------------- |
| **Quest Journal**         | `quest-journal/scripts/quest_journal.pxs`, `data/quests.json` | `pixos.set_flag`, `pixos.ui.panel`, `pixos.ui.toast` |
| **Turn-Based Battle**     | `turn-battle/scripts/turn_battle.pxs`, `data/skills.json`     | `pixos.ui.meter`, `pixos.ui.toast`                   |
| **World Clock & Farming** | `world-clock/scripts/world_clock.pxs`, `data/crops.json`      | `pixos.emit`, `pixos.ui.counter`                     |

## How to Use a Pack in Your `.pxz` Project

**In the editor (recommended):** open _Import Standard Game Assets_ → _Asset Pack_, choose a `.pxpack`/`.zip` or the pack folder, tick the entries you want, pick how to handle existing files, and import. Files are copied and `manifest.json` is patched for you. Each pack here ships a `pack.json` (schema: `packages/specs/formats/pack.schema.json`).

**By hand:**

1. Copy the pack's `scripts/*.pxs` and `data/*.json` files into your project folder.
2. Require the module from any zone or trigger script:

```lua
local Journal = require("scripts/quest_journal")
Journal.register("lantern_vigil", "The Lantern Vigil", 3)
Journal.start("lantern_vigil")
```

3. Customize the JSON data files (`quests.json`, `skills.json`, `crops.json`) to fit your world.
