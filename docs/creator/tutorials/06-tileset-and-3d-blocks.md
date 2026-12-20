# Tutorial 06 — Consolidated Tileset Studio, 3D Bricks & Cliff Control

**Level:** Intermediate · **Duration:** 12 min · **Workspaces:** Tiles → World

In PixoSpritz, a **Tileset** is a single managed unit (`tilesets/<name>/`) combining three coordinated files under one unified **Tileset Studio** (`Tiles` workspace) with shared Undo/Redo and atomic cross-file renames:

1. **Geometry Bricks (`geometry.json`)** — reusable 3D Lego-like building blocks (flats, stairs, ramps, pillars, arches, bridges), including `heightProfile` for smooth sprite elevation, `cliffEdges` for cliff-skirt control, and recursive `extends` inheritance from parent packs.
2. **Composite Tiles (`tiles.json`)** — stacks one or more Geometry Bricks + Atlas Textures + Z-offsets into final named map tiles (e.g. `STONE_STAIRS`, `LANTERN_ARCH`).
3. **Atlas & Materials (`tileset.json`)** — maps named texture regions (`GRASS`, `COBBLESTONE`, `WATER`) to grid cells on your spritesheet, plus `sideTextures` (auto-cliff skirts), emissive glow, tile lights, and particle emitters.
4. **2.5HD Sandbox & Issues** — an interactive 5×5 live WebGL2 diorama powered by `UnifiedViewportRenderer` where you can paint tiles, sculpt heights, switch lighting presets, and jump directly to cross-file diagnostics.

---

## Step 1 — Sculpt 3D Geometry Bricks (`1. Geometry Bricks`)

1. Open **Tiles → Tileset Studio** and click your tileset folder in the Asset Catalog (its `tiles.json` and `geometry.json` are managed automatically as sidecars).
2. In **1. Geometry Bricks**, pick an existing brick (such as `STAIR_N_3D` or `FLAT`) or generate one with the **Parametric Shape Builder** (`steps`, `ramp`, `pillar`, `arch`).
3. Use the **Interactive UV Editor** to drag face UV corners directly over the live atlas texture (with `Free / 1/4 / 1/8 / 1/16` snap grid).
4. Configure **Sprite Height Profile & Cliff Edges**:
   - **Stairs & Ramps**: set `heightProfile` to `linear` or `ramp` with `minZ: 0`, `maxZ: 1`, and climb direction `N / S / E / W` so sprites climb smoothly without clipping through the middle of the staircase. Leave `cliffEdges` on `auto` so downhill skirts and abutting terrace walls suppress cleanly.
   - **Arches & Bridges**: set `heightProfile` to `constant` (`0` for arches so sprites walk underneath; `0.1` for bridge decks) and `cliffEdges` to `none` so open passages never extrude solid cliff walls.

```json
{
  "STAIR_N_3D": {
    "type": 15,
    "heightProfile": { "mode": "linear", "minZ": 0, "maxZ": 1, "dir": "N" },
    "cliffEdges": "auto",
    "vertices": [],
    "surfaces": []
  }
}
```

## Step 2 — Assemble Composite Tiles (`2. Composite Tiles`)

1. Switch to **2. Composite Tiles** (or click **Create Tile from Brick →**).
2. Add one or more layers per tile, choosing a **Geometry Brick** and **Atlas Texture** from the visual thumbnail pickers and adjusting the layer `Z-offset`.
3. Drag the hero 3D preview to orbit, resize it with the **Preview Size** slider, and click **Isolate Layer** to inspect individual stacked components.

## Step 3 — Slice Atlas & Tune 2.5HD Materials (`3. Atlas & Materials`)

1. Switch to **3. Atlas & Materials** and click **Smart Auto-Slice Atlas** (or click any cell on the pixel-snapped grid) to create or reassign named textures.
2. Check the **Live Texture & 3D Preview** card at the top of the right inspector—every coordinate, `sideTexture`, or `emissive` adjustment updates immediately.
3. Use the `All / Emissive / Cliffs / Unused` overlay filters to audit material coverage, and rename textures safely—renaming migrates every reference in `tiles.json` and `tileset.json` atomically.

## Step 4 — Test in the 2.5HD Sandbox & Playtest (`4. Sandbox & Issues`)

1. Open **4. Sandbox & Issues** to preview your tileset on a live 5×5 terraced 2.5HD diorama under **Sunlit Day**, **Twilight**, and **Lantern Night** lighting.
2. Use the **5×5 Diorama Painter** (`Paint Tile`, `Raise +Z`, `Lower −Z`) to verify stair transitions, cliff skirts, and emissive bloom before painting full maps.
3. Fix any cross-file warnings listed under **Bundle Diagnostics**, save once (**Ctrl+S / Cmd+S**), and press **Ctrl+T / Cmd+T** to playtest live.

## Extending Shared Packs (`extends`)

Any `tileset.json`, `tiles.json`, or `geometry.json` can declare `"extends": "base_pack"` (or an array of parent packs). Tileset Studio resolves the full recursive inheritance DAG, badges inherited items, and lets you **Override Locally** or **Revert to Parent** without duplicating monolithic files.

## Next Step

Continue to [Tutorial 7: Characters, State Database & Runtime Save Slots](07-characters-database-and-saves.md).
