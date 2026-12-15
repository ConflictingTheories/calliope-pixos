# Tutorial 06 — Tilesets, Multi-Cell Selection & 3D Block Geometry

**Level:** Intermediate · **Duration:** 12 min · **Perspectives:** Craft → World

In PixoSpritz, every 2.5HD map cell renders from a three-stage pipeline:

1. **Tileset Atlas (`tilesets/<name>/tileset.json`)** — maps named texture regions (`GRASS`, `COBBLESTONE`, `WATER`) to grid coordinates on a spritesheet, plus collision flags, emissive glow, tile lights, and particle emitters.
2. **Tile Definitions (`tilesets/<name>/tiles.json`)** — binds named tiles to top/side textures and a 3D block shape.
3. **Block Geometry (`tilesets/<name>/geometry.json`)** — defines custom 3D block profiles (ramps, stairs, arches, columns, bridges) that turn flat tiles into tactile PS1/PS2-era architecture.

---

## Step 1 — Slice Your Atlas in Tiles → Atlas (`tileset-editor`)

1. Open **Craft → Tileset Atlas** and select your project's `tileset.json`.
2. Switch the atlas toolbar to **Select** mode (default) and click any mapped cell to inspect its properties without overwriting existing tiles.
3. To map a new tile, click an unmapped cell and click **Create Tile Here** (or toggle **Assign Cell**).
4. Enter a clean uppercase name (e.g. `MOSSY_BRICK`) and press **Enter** to commit the rename. All dependent metadata (`sideTextures`, `emissive`, `tileLights`, `tileEmitters`) migrates atomically.

## Step 2 — Batch-Edit Collision, Lighting & Emitters

1. Drag across a row of wall or cliff cells on the atlas to create a **multi-cell selection**.
2. In the right-hand inspector, enable **Solid / Blocking** and set an appropriate **Side Texture** (e.g., `CLIFF_WALL`) so elevated ledges automatically extrude textured cliff faces in 2.5D.
3. For braziers, crystals, or lava tiles:
   - Enable **Emissive** so bloom catches the surface.
   - Add a **Tile Light** (`color: [1.0, 0.65, 0.25]`, `radius: 4.5`) so nearby sprites pick up warm rim lighting.
   - Attach an ambient **Tile Emitter** (`embers`, `fireflies`, or `sparks`).

## Step 3 — Sculpt 3D Block Shapes in Geometry Editor

1. Click **Edit Block Geometry →** from the Tileset toolbar (or open **Tiles → 3D Blocks**).
2. Choose a base profile (`stair_n`, `ramp_e`, `pillar`, `arch`, or `overpass`) and preview it with live turntable rotation.
3. Save `geometry.json`, then open **Tile Composer (`tiles.json`)** to link your new block shape to a tile ID such as `STONE_STAIRS`.

```json
{
  "STONE_STAIRS": {
    "top": "STONE_STEP",
    "side": "STONE_WALL",
    "geometry": "stair_n",
    "walkable": true
  }
}
```

## Step 4 — Paint Multi-Tier Terrain & Verify in Playtest

1. Switch to **World → Map Editor**.
2. Select the **Height** brush (`H`) and raise a 2-unit terrace, then paint `STONE_STAIRS` along the front edge.
3. Press **Ctrl+T / Cmd+T** to launch Playtest:
   - Confirm your avatar walks smoothly up the stairs onto the upper terrace.
   - Confirm cliff side faces render without stretching and emissive tiles cast light onto nearby characters.

## Next Step

Continue to [Tutorial 7: Characters, State Database & Runtime Save Slots](07-characters-database-and-saves.md).
