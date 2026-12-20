# Getting Started with PixoSpritz

Build your first game in 10 minutes.

## 1. Create a Project

Open **PixoSpritz Studio** online with your PixoSpritz account or launch the downloaded **PixoSpritz Studio** desktop app. Switch between creator workflows at any time using the top **Studio Workspaces** bar (**World | Tiles | Chars | Story | Systems | UI | Code**) or open any tool via the command palette (`Ctrl+K` / `Cmd+K`).

Type "Project Settings" and hit Enter (or click the **Settings** icon in the rail, or **Project settings** in the shell overflow menu `⋮`). Fill in:

- **Title:** My First Game
- **Version:** 1.0.0
- **Starting Maps:** village
- **Modes:** explore

Click Save.

## 2. Create a Map

In the command palette, type "New Map" (or use the Map Editor tool).

You'll see a grid. Click tiles to paint:

- **Paint (P):** Paint tiles
- **Erase (E):** Remove tiles
- **Fill (F):** Fill an area
- **Pick (I):** Sample a tile · **Rect (R)** / **Line (M)** / **Height (H)**

Paint a small village: grass around the edges, a path through the middle.

## 3. Add the Player

Maps need a spawn point. Select `maps/<id>/map.json` in the Assets catalog, open it with **Edit JSON** in the inspector, and add:

```json
{
  "defaultSpawn": { "x": 5, "y": 5, "facing": "Down" }
}
```

The runtime reads `defaultSpawn` (or `spawn`) when a zone loads.

## 4. Add an NPC

Open the map, switch to **Sprites** mode (press `2`), and place a sprite from the placement panel.

Select the placed NPC, then open the Behavior Editor (`Ctrl+K` → "Behavior Editor…"; it opens in the map's Objects mode when a map is open). Add:

- **Dialog** behavior: Set greeting to "Hello, traveler!"
- **Wander** behavior: Set radius to 3

The NPC will now wander and talk when you press E near them.

## 5. Test Your Game

Press **Ctrl+T** (or click **Test Zone** in the header transport bar) to playtest the active map scene, or click **Play Game** to boot from your project's manifest entry point. In the map editor you can also right-click a cell to test from that spot.

- **WASD/Arrows:** Move
- **E/Space:** Interact
- **Shift+Esc:** Stop testing (`Esc` closes open in-game dialogs/menus first)

## 6. Add a Second Map

Create another map called "dungeon". In the first map, open the Portal Editor (Ctrl+K → "Portal Editor").

Add a portal:

- **ID:** village-exit
- **Position:** Where the door is (e.g., X: 10, Y: 0)
- **Target Map:** dungeon
- **Target Portal:** dungeon-entrance (create this portal in the dungeon map first)

Now walking into the portal takes you to the dungeon, arriving at the linked portal.

## 7. Export

When ready, use **Export** (Ctrl+K → "Export") to write a single `.pxz` **Spritz** package that anyone can play in PixoSpritz Console, embed on the web, or remix in PixoSpritz Studio. Publish verified `.pxz` Spritzes and `.pxpack` asset kits through the **Creator Portal**.

## 8. Beginner → Intermediate → Advanced Template Pipeline

Start from a goal-shaped template in Studio (`Welcome → Start from a template`):

| Tier             | Template                    | Genre                          | Teaches                                                            |
| ---------------- | --------------------------- | ------------------------------ | ------------------------------------------------------------------ |
| **Beginner**     | `hello-world`               | Interactive Diorama            | Zones & Tilemaps, Sprites & Camera, First Trigger                  |
| **Beginner**     | `blank` (Starter Courtyard) | Top-Down Adventure             | Multi-Zone Portals, Flags & Quests, NPC Dialogue                   |
| **Beginner**     | `dialogue-sequence`         | Visual Novel / Narrative       | SpritzCut 2.0 (`.pxc`), Branching Choices, Portraits               |
| **Beginner**     | `cinema-short`              | Animated Film / Machinima      | Live Camera Rails, Atmospheric Fog & Bloom, 16:9 / 9:16 Export     |
| **Beginner**     | `animated-podcast`          | Animated Podcast / Audio Drama | Multi-Host Portrait Staging, `@subtitle` Captions, Clip Export     |
| **Intermediate** | `pixel-art-challenge`       | Arcade Puzzle                  | Custom Pixel VFX, Sprite Animations, Tile Interactions             |
| **Intermediate** | `space-shooter`             | Sci-Fi Arcade                  | Custom Game Modes, Projectiles & Waves, Dynamic Particles          |
| **Intermediate** | `action-platformer`         | 2.5HD Action-Platformer        | Multi-Elevation Heights, Jump & Gravity Physics, Relic Pickups     |
| **Advanced**     | `tactical-grid-rpg`         | Tactical Strategy RPG          | Turn Order & Grid Highlighting, Geo Panels, Battle & Explore Modes |
| **Advanced**     | `multiplayer-plaza`         | Multiplayer Social & Arena     | Cloud Zone Sync, BYOC `.pxa` Avatars, Shared Trophies & Emotes     |

## Next Steps

- Read the [PixoScript Reference](scripting/PIXOSCRIPT_REFERENCE.md) to add custom logic
- Check the [Spritz Package Format Spec](../packages/specs/SPRITZ_FORMAT.md) for declarative behaviors (§10), portals (§9), and schemas
- Explore the full [Studio IDE Guide](creator/STUDIO_IDE.md) and [Creator Tutorials](creator/TUTORIALS.md)
