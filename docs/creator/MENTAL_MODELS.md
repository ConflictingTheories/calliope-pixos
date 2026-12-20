# PixoSpritz Mental Models

Before diving into individual tools in **PixoSpritz Studio**, it helps to understand the core building blocks that power every PixoSpritz creation. Everything in PixoSpritz is designed so visual tools, **PixoScript** (`.pxs`), **SpritzCut** (`.pxc`), and **Pixel-Art VFX** (`.vfx.json`) work together cleanly inside a single portable file.

---

## 1. What is a Spritz (`.pxz`)?

A **Spritz** (`.pxz`) is a self-contained interactive package. It isn't limited to RPGs — a spritz can be:

- A **2.5HD RPG** or tactical adventure
- A **visual novel** or branching story
- An **interactive movie** or animated short
- A **puzzle box**, **platformer**, or **explorable diorama**

Every map, sprite, tileset, cutscene, VFX timeline, State Database table, audio track, and PixoScript file lives inside that one `.pxz` package. Players can launch it instantly in **PixoSpritz Console** or the desktop/handheld player with zero setup — and click **Remix in Studio** to inspect how any cartridge was built.

---

## 2. The Six Core Building Blocks

| Concept                           | File / Tool in Studio                        | What It Does                                                                                                                                        |
| :-------------------------------- | :------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Zones (Maps)**                  | `maps/<id>/map.json` · **Map Editor**        | A 2.5D/3D grid space with tiles, elevation heights, lights, skyboxes, NPCs, interactive objects, and triggers.                                      |
| **Portals**                       | **Portal Editor** & **World Overview**       | Doorways and teleporters that connect one Zone to another (or even jump to another creator's spritz via `pxz://`).                                  |
| **Modes**                         | `modes/<id>/` · **Mode Editor**              | The active ruleset (`explore`, `battle`, `tactics`, `vn`, `puzzle`). Each mode runs `setup.pxs`, `update.pxs`, and optional `teardown.pxs`.         |
| **State & World Database**        | `data/*.json` · **State Database**           | The universal source of truth for game state: flags, objects, inventory items, factions, quests, save bindings, and story variables.                |
| **Cutscenes & VFX**               | `cutscenes/*.pxc`, `vfx/*.vfx.json`          | **SpritzCut 2.0** directs dialogue, camera moves, and character acting; the **VFX Editor** stages crisp pixel-art effects and transitions.          |
| **Characters & Avatars (`.pxa`)** | `characters/*.json` · **Character Designer** | Modular 48×64 (2× crisp) sprites with swappable hair, eyes, outfits, hats, cloaks, weapons, and auras — exportable as portable `.pxa` BYOC avatars. |

---

## 3. How the Pieces Connect

Think of your spritz as a **live stage**:

1. **Manifest (`manifest.json`)** tells the Console which Zone (`initialZones`) and Mode (`modes`) to boot first.
2. **Zones** provide the physical stage: terrain tiles, 3D props, lighting, and placed actors (sprites, objects, portals).
3. **Events & PixoScript (`.pxs`)** react to what the player does — walking onto a trigger tile, talking to an NPC (`onInteract`), or pressing a button inside a Mode's `update.pxs`.
4. **State Database** remembers everything that happened (`flags`, `inventory`, `objects`) and automatically syncs with **Save Slots** and portable **`.pxa` Avatars**.
5. **Cutscenes (`.pxc`) & Pixel-Art VFX (`.vfx.json`)** take over the stage whenever you want dramatic camera pans, dialogue choices, screen wipes, or elemental bursts — then hand control right back to gameplay.

---

## 4. The Seven Studio Workspaces

PixoSpritz Studio organizes its tools into seven always-visible workspaces in the left icon rail across three bands (**Space**, **Play**, **Tech**):

- **World**: World Overview portal graph, 2.5D Map Editor (tiles, heights, portals, lights, entities), and Skybox & Atmosphere.
- **Tiles**: Consolidated **Tileset Studio** managing `geometry.json` (3D Bricks with `heightProfile`, `cliffEdges`, and recursive `extends`), `tiles.json` (Composite Tiles), `tileset.json` (Atlas & Materials), and the live 2.5HD Diorama Sandbox as one unified asset.
- **Chars**: Sprite & Animation Editor, Character Designer (modular `48×64` / 2× crisp `96×128` rigs), `.pxa` Avatar Viewer, 3D-to-2.5HD Sprite Baker, and 3D Model Previewer.
- **Story**: SpritzCut 2.0 Cutscene Director and VFX & Skill Timeline Editor.
- **Systems**: State & World Database and Game Mode Editor.
- **UI**: HUD & UI Theme Studio and Menu Editor.
- **Code**: PixoScript Editor (`.pxs`) & Visual Events, PXSL Shaders, Multiplayer Settings, and Project Update History.

Whenever you want to test an idea, press **`Ctrl+T`** to playtest the current zone immediately — your pending edits save automatically before the live preview boots.
