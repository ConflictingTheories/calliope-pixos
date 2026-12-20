# Tutorial 1: Build Your First Playable World

**Time:** ~10 minutes  
**Workspace:** World  
**Goal:** Create a new Spritz (`.pxz`) project, paint a multi-elevation courtyard zone, place an interactive NPC, and playtest it live.

## 1. Start a New Spritz Project

1. Open **PixoSpritz Studio** (online in your browser with your PixoSpritz account, or in the downloaded **PixoSpritz Studio** desktop app) and click **New Project** (or **New Blank Project**).
2. Pick **Starter Courtyard** (or **Action Platformer** if you want rising ledges right away).
3. Press **`Ctrl+K`** / **`Cmd+K`**, run **Project Settings**, and set:
   - **Title:** `Sunlit Courtyard`
   - **Version:** `1.0.0`
   - **Initial Zones:** `main`
   - **Modes:** `explore`

## 2. Sculpt the Courtyard Terrain

Open `maps/main/map.json` in the **World** perspective:

1. Press **`F`** (Fill) and click the canvas to cover the ground with grass.
2. Press **`P`** (Paint), choose a stone tile, and draw a path from the south entrance to the north plaza.
3. Press **`H`** (Height) and click-drag along the north terrace to raise it to elevation `1` and `2`.
4. Toggle **3D Preview** in the viewport toolbar to verify your steps and sightlines.

## 3. Set the Player Spawn & Add Lighting

1. Switch to **Entities** mode in the Map Editor toolbar.
2. Confirm the `avatar` sprite is positioned on the south path with `bindCamera: true`.
3. Switch to **Lights** mode and drop a warm lantern light (`color: [1.0, 0.88, 0.68]`) near the center fountain.

## 4. Playtest Immediately

Press **`Ctrl+T`** (or click **Test Zone** in the header transport bar). Studio auto-saves pending changes and boots your zone inside the embedded WebGL2 runtime:

- **WASD / Arrow Keys:** Move
- **Space / E:** Interact
- **Esc:** Return to Studio

## Next Step

Continue to [Tutorial 2: NPCs, Dialogue & Portals](02-npcs-and-dialogue.md).
