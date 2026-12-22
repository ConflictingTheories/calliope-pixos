# PixoSpritz Studio Guide

**PixoSpritz Studio** is the all-in-one, local-first visual editor for creating `.pxz` spritzes directly in your browser — zero install or sign-up required.

---

## 1. Opening or Creating a Spritz

When you open PixoSpritz Studio, you can:

- **Try a Flagship Demo** (such as _Emberfall Haven_ or _Verdant Sanctum_) — or click **Remix in Studio** on any cartridge in **PixoSpritz Console** — to inspect working maps, modular 48×64 character overlays, pixel-art VFX, cutscenes, and PixoScript triggers.
- **Start from a Template** (21 built-in templates spanning 2.5HD RPGs, Tileset Lab, Visual Novels, Cinema Shorts, Animated Podcasts, Tactical Grid RPG, Action Platformer, Point-and-Click, Spatial Puzzle, Life Sim, City Builder, Souls-Lite, Survival Horror, Stealth, Infinite World, Rail Shooter, FPS, and Multiplayer Plaza). The template picker is the authoritative list.
- **Open a Local `.pxz` Package** by clicking **Open package** or dragging a `.pxz` file onto the Assets drawer.

---

## 2. Navigating the Workspace

- **Left Rail Workspaces (`World | Tiles | Chars | Story | Systems | UI | Code`)**: Grouped into **Space**, **Play**, and **Tech** bands to organize tools by discipline.
- **Assets Drawer (Left)**: Lists all Zones, Sprites, Tilesets, Cutscenes, VFX, State DB tables, Scripts, and Audio in your spritz. Click any item to open it in its dedicated visual editor.
- **Document Tabs (Top)**: Keep multiple maps, scripts, and cutscenes open side by side. Unsaved tabs show a dot (`●`). Right-click any tab to save, copy its path, close others, or close all tabs.
- **Contextual Right-Click Menus**: Right-click across the Assets Drawer (assets, folders, categories, sidecars), Map Editor (cells, sprites, objects, portals, lights), Sprite Editor frames, Cutscene Timeline blocks & track, VFX tracks & keyframes, Game Database rows, Menu Editor nodes, HUD Stage widgets, Tile Composer tiles, Character Preview stage, and PixoScript Editor for quick actions, shortcuts, and metadata.
- **Command Palette (`Ctrl+K` / `Cmd+K`)**: Jump to any tool, command, or editor dialog without leaving the keyboard.
- **Quick Search (`Ctrl+P` / `Cmd+P`)**: Find any file or script reference inside your spritz.
- **Playtest (`Ctrl+T`) & Live HMR**: Saves pending changes and launches the active zone immediately in the Console preview (`16:9` default, or the manifest's configured viewport). Saving `.pxs` scripts, `.pxsl`/`.glsl` shaders, `.pxc` cutscenes, `maps/*.json`, or `data/*.json` hot-reloads the running playtest without losing your session. **Alt+Click** any NPC or portal during playtest to jump straight to its script or Portal Editor.
- **Playtest Profiler**: Displays a live 40-frame frame-time sparkline with a 16.6ms (60fps) budget indicator alongside entity and draw-call counters.
- **Folder Workspaces**: Open an unpacked project folder directly alongside `.pxz` archives for easy team collaboration and version control.
- **Schema-Validated Saves**: All direct and structured saves validate cartridge schemas automatically before writing.

---

## 3. Core Studio Tools

### Map Editor & Prefabs (`World`)

- **Tiles Mode**: Paint terrain (`P`), erase (`E`), flood-fill (`F`), draw rectangles (`R`) or lines (`M`), sample tiles (`I`), and sculpt 3D elevation (`H`).
- **Entities & Prefabs Mode**: Place NPCs, interactive objects, reusable **Entity Prefabs**, lights (`L`), portals, and script triggers directly on the grid.
- **2D / 3D Toggle**: Switch between top-down 2D editing and isometric 3D preview.

### Character Designer & Sprite Editor (`Chars`)

- **Sprite Editor**: Slice spritesheets into 4- or 8-direction walk cycles, set frame timing, configure floating speech bubbles (`enableSpeech`, `bubbleStyle`, `defaultGreeting`), and preview with onion-skinning.
- **Character Designer**: Assemble modular heroes on the formalized `48×64` modular pixel-art rig (`hair`, `eyes`, `outfit`, `hat`, `back`, `weapon`, `aura`) and export portable **`.pxa` Avatars** that players can carry between spritzes.

### State & World Database (`Systems`)

- Manage structured tables for **Flags**, **Objects**, **Inventory Items**, **Factions**, **Classes**, **Skills**, **Statuses**, and **Save Schema** (`data/*.json`).
- Every ID you define here can be referenced directly in PixoScript triggers, cutscenes, and portal conditions.

### Cutscene Director & Pixel-Art VFX Editor (`Story` / `Systems`)

- **Cutscene Editor (`.pxc`)**: Direct dialogue, floating `@bubble` callouts, character portraits, choices, camera pans, and sprite actions on a 6-lane multi-track timeline (`camera`, `actors`, `dialogue`, `audio`, `vfx`, `flow`) with deterministic scrubbing.
- **VFX & Skill Editor (`.vfx.json`)**: Layer native pixel-art bursts, arcane rings, slashes, screen shakes, and transitions on a visual timeline, then preview or export directly into a cutscene.

### PixoScript Editor (`Code`)

- Write `.pxs` scripts with syntax highlighting, full `pixos.*` autocomplete (`Ctrl+Space`) including floating speech bubbles (`pixos.say`, `pixos.show_bubble`), text prompts (`pixos.prompt_input`), and zone chat (`pixos.open_chat`, `pixos.send_chat`), live error checks, and a built-in Debug Console (`pixos.log(...)`).

---

## 4. Essential Keyboard Shortcuts

| Shortcut                  | Action                                    |
| :------------------------ | :---------------------------------------- |
| `Ctrl+S` / `Ctrl+Shift+S` | Save active document / Save all documents |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo / Redo                               |
| `Ctrl+T`                  | Playtest active zone                      |
| `Ctrl+K`                  | Open Command Palette                      |
| `Ctrl+P`                  | Search project files & scripts            |
| `Shift+?`                 | View full Keyboard Shortcuts reference    |

---

## 5. Exporting & Publishing

When your spritz is ready:

1. Check the **Validation** indicator in the status bar to ensure there are no broken asset or portal links.
2. Click **Export** to download a standalone `.pxz` cartridge (or itch.io HTML5 / Desktop release pack) playable in any **PixoSpritz Console** or ARM Linux handheld.
3. Share your `.pxz` directly, embed it on itch.io, or link it into a **Community Shared Universe** using `pxz://` portals in the **Portal Editor**.
