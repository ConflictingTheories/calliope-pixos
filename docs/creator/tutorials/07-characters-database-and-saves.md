# Tutorial 07 — Characters, RPG Database & Runtime Save Slots

**Level:** Intermediate · **Duration:** 12 min · **Workspaces:** Chars → Systems

PixoSpritz separates **visual rigs** (`sprites/*.json`), **character sheets** (`characters/*.json`), **shared RPG tables** (`data/*.json`), and **runtime persistence** (`manifest.saveConfig` + `StateRegistry`) so a single hero can explore zones, fight tactical battles, and carry progress across save slots or Shared Universes.

---

## Step 1 — Create Your Cast in Chars → Character Designer (`character-builder`)

1. Open **Chars → Character Designer**.
2. Click **New Character** and enter an ID (e.g. `kael`).
3. Assign the character's base sprite (`sprites/kael.json`), portrait (`textures/portraits/kael.png`), class (`vanguard`), and starting stats (`hp: 180`, `mp: 60`, `atk: 26`, `def: 18`, `spd: 14`).
4. Click **Save Character** to write `characters/kael.json`.

## Step 2 — Author Classes, Skills, Items & Statuses in Systems → RPG Database

1. Switch to **Systems → RPG Database**.
2. Populate the shared tables that your combat modes and menus query:
   - **`data/classes.json`** — job archetypes, stat growth curves, and equippable gear tags.
   - **`data/skills.json`** — active abilities with `mpCost`, `power`, `element`, and linked `vfx` timeline (`vfx/eco_surge.vfx.json`).
   - **`data/items.json`** — consumables, key items, and relics.
   - **`data/statuses.json`** — single source of truth for buffs and debuffs (`haste`, `poison`, `shield`, `burn`).

```json
{
  "id": "eco_surge",
  "name": "Eco Surge",
  "mpCost": 18,
  "power": 1.65,
  "element": "aether",
  "vfx": "vfx/eco_surge.vfx.json",
  "description": "Channels Precursor energy into a sweeping radial blast."
}
```

## Step 3 — Configure Runtime Save Slots & Flags

1. Open **Project Settings → Display, Audio & Saves** (or edit `manifest.json`) and verify `saveConfig`:

```json
"saveConfig": {
  "enabled": true,
  "slots": 3,
  "autosave": true,
  "autosaveInterval": 300,
  "includeFlags": true,
  "includeInventory": true
}
```

2. In **Systems → Database → Flags (`data/flags.json`)**, document your quest milestones (e.g. `spire_unlocked`, `boss_defeated`, `relics_found`) so triggers and cutscenes share consistent names.
3. In PixoScript, read and write persistent flags with `pixos.get_flag(key)` and `pixos.set_flag(key, value)`.

## Step 4 — Verify Save/Load Round-Trip in Playtest

1. Press **Ctrl+T / Cmd+T** to playtest.
2. Trigger a flag change (talk to an NPC or open a chest), then open the **Saves & Avatar** drawer and save to **Slot 1**.
3. Reload the zone or restart Playtest and click **Load** on **Slot 1**—confirm your position, HP/MP, inventory, and quest flags restore cleanly.

## Next Step

Continue to [Tutorial 8: Triggers, Behaviors, VFX Hooks & Live Debugging](08-triggers-behaviors-and-debugging.md).
