# Tutorial 6: Tilesets, Multi-Cell Selection & 3D Block Geometry

**Time:** ~12 minutes  
**Perspectives:** Craft · World  
**Goal:** Slice a sprite atlas into named textures, configure collision/lighting/emitters with multi-cell selection, and assemble 3D block tiles (`tileset.json`, `tiles.json`, `geometry.json`).

## 1. Open the Tileset Atlas & Select Cells

1. Switch to **Craft** and open `tilesets/starter/tileset.json`.
2. Notice the **Atlas** canvas defaults to **Select** mode so clicking a cell selects its texture without accidentally overwriting coordinates.
3. Drag a rectangle across multiple cells (or `Shift+Click`) to open the **Bulk Inspector**, where you can batch-set collision flags (`solid`, `hazard`, `water`), emissive tint, or ambient particle emitters across an entire terrain row.

## 2. Safely Rename Textures Without Losing Metadata

1. Select a texture in the Atlas Inspector, edit its **Name** draft field, and press **Enter** (or click **Rename**).
2. Studio atomically migrates the key across `textures`, `animations`, `sideTextures`, `tileMetadata`, `emissive`, `tileLights`, and `tileEmitters` in one undoable step.

## 3. Attach Lighting, Side Faces & 3D Geometry

1. Use the **Lighting**, **Side Faces**, and **Emitters** tabs in the Inspector to give lava or lantern tiles point lights and looping particle presets.
2. Click the sibling breadcrumb **Tiles** (`tiles.json`) or **Geometry 3D** (`geometry.json`) in the header to map your named textures onto 3D slopes, walls, and stairs.
3. Switch to **World -> Map Editor**, paint your new 3D tile, and press `Ctrl+T` to inspect the live lighting and geometry.

## Next Step

Continue to [Tutorial 7: Characters, State Database & Save Slots](07-characters-database-and-saves.md).
