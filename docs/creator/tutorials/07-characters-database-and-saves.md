# Tutorial 7: Characters, State Database & Runtime Save Slots

**Time:** ~12 minutes  
**Perspectives:** Craft · Story  
**Goal:** Manage a playable cast in Character Builder, keep `data/statuses.json` as the single source of truth, and test live player save slots in Playtest.

## 1. Manage Your Cast in Character Builder

1. Open **Craft -> Character Builder**. The left **Cast Roster** lists every `characters/*.json` file in your project.
2. Click **+ New** or **Duplicate** to create a hero without accidentally overwriting an existing file. Character IDs are read-only in the form and only change via explicit **Rename**.
3. Status effects are read directly from `data/statuses.json` — click **Edit Statuses** to jump straight to the State Database table.

## 2. Author Structured Tables in the State Database

1. Switch to **Story -> State Database** (`data/flags.json`, `data/classes.json`, `data/skills.json`, `data/items.json`, `data/statuses.json`).
2. Use the **Characters** roster table to jump between character JSON files and class/skill references.
3. For nested objects (like stat modifiers or drop tables), use the inline **Key / Value** structured editor instead of raw JSON text.

## 3. Configure & Test Player Save Slots

1. Click **Game Save Settings** in the State Database header (or open **Project Settings -> Display, Audio & Game Saves**) to configure `saveConfig` (`maxSlots`, `autosave`, `includeFlags`, `includeInventory`).
2. Press `Ctrl+T` to launch **Playtest**, then click **Saves** in the top bar to open the **Playtest Save & Flag Inspector**.
3. Toggle live `StateRegistry` flags, save into Slot 1, walk to another zone, and click **Load** to verify full state restoration.

## Next Step

Continue to [Tutorial 8: Triggers, Behaviors, VFX Hooks & Live Debugging](08-triggers-behaviors-and-debugging.md).
