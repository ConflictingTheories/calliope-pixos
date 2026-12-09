# PixoSpritz Studio IDE Guide

**PixoSpritz Studio** is the all-in-one visual editor for creating `.pxz` spritzes. You can explore flagship demos right away in **Public Demo Mode**, or sign in with your **PixoSpritz Creator Account** to publish directly to the Storefront and sync your library.

---

## 1. Opening or Creating a Spritz

When you open PixoSpritz Studio, you can:

- **Try a Flagship Demo** (such as *Emberfall Haven* or *Verdant Sanctum*) to inspect working maps, Mana character overlays, pixel-art VFX, cutscenes, and PixoScript triggers.
- **Start from a Template** (Starter Courtyard, Hello World, Dialog Sequence, Tactical Grid RPG, Pixel Art Challenge, or Space Shooter). The template picker is the authoritative list.
- **Open a Local `.pxz` Package** by clicking **Open package** or dragging a `.pxz` file onto the Assets drawer.

---

## 2. Navigating the Workspace

- **Top Perspectives Bar (`World | Story | Craft | Code`)**: Switches the left tool rail to match what you're working on.
- **Assets Drawer (Left)**: Lists all Zones, Sprites, Tilesets, Cutscenes, VFX, State DB tables, Scripts, and Audio in your spritz. Click any item to open it in its dedicated visual editor.
- **Document Tabs (Top)**: Keep multiple maps, scripts, and cutscenes open side by side. Unsaved tabs show a dot (`●`).
- **Command Palette (`Ctrl+K` / `Cmd+K`)**: Jump to any tool, command, or editor dialog without leaving the keyboard.
- **Quick Search (`Ctrl+P` / `Cmd+P`)**: Find any file or script reference inside your spritz.
- **Playtest (`Ctrl+T`)**: Saves pending changes and launches the active zone immediately inside the built-in Console preview.

---

## 3. Core Studio Tools

### Map Editor (`World`)
- **Tiles Mode**: Paint terrain (`P`), erase (`E`), flood-fill (`F`), draw rectangles (`R`) or lines (`M`), sample tiles (`I`), and sculpt 3D elevation (`H`).
- **Entities Mode**: Place NPCs, interactive objects, lights (`L`), portals, and script triggers directly on the grid.
- **2D / 3D Toggle**: Switch seamlessly between top-down 2D editing and isometric 3D preview.

### Character Designer & Sprite Editor (`Craft`)
- **Sprite Editor**: Slice spritesheets into 4- or 8-direction walk cycles, set frame timing, and preview with onion-skinning.
- **Character Designer**: Assemble modular heroes on the formalized `48×64` Mana-inspired rig (`hair`, `eyes`, `outfit`, `hat`, `back`, `weapon`, `aura`) and export portable **`.pxa` Avatars** that players can carry between spritzes.

### State & World Database (`Story`)
- Manage structured tables for **Flags**, **Objects**, **Inventory Items**, **Factions**, **Classes**, **Skills**, **Statuses**, and **Save Schema** (`data/*.json`).
- Every ID you define here can be referenced directly in PixoScript triggers, cutscenes, and portal conditions.

### Cutscene Director & Pixel-Art VFX Editor (`Story` / `Craft`)
- **Cutscene Editor (`.pxc`)**: Direct dialogue, character portraits, choices, camera pans, and sprite actions with a live preview stage.
- **VFX & Skill Editor (`.vfx.json`)**: Layer native pixel-art bursts, arcane rings, slashes, screen shakes, and transitions on a visual timeline, then preview or export directly into a cutscene.

### PixoScript Editor (`Code`)
- Write `.pxs` scripts with syntax highlighting, autocomplete (`Ctrl+Space`), live error checks, and a built-in Debug Console (`pixos.log(...)`).

---

## 4. Essential Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+S` / `Ctrl+Shift+S` | Save active document / Save all documents |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo / Redo |
| `Ctrl+T` | Playtest active zone |
| `Ctrl+K` | Open Command Palette |
| `Ctrl+P` | Search project files & scripts |
| `Shift+?` | View full Keyboard Shortcuts reference |

---

## 5. Exporting & Publishing

When your spritz is ready:

1. Check the **Validation** indicator in the status bar to ensure there are no broken asset or portal links.
2. Click **Export** to download a standalone `.pxz` package playable in any PixoSpritz Console.
3. Sign in with your **PixoSpritz Creator Account** to publish your spritz or `.pxpack` asset bundle directly to the **Storefront** or attach it to a **Community Shared Universe**.
