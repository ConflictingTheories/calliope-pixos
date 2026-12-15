# PixoSpritz Editor Guide

**Version:** 1.0.0  
**Last Updated:** January 2026

This guide walks you through using the PixoSpritz visual editor to create games.

---

## Table of Contents

1. [Getting Started](#getting-started)
2. [Project Structure](#project-structure)
3. [Map Editor](#map-editor)
4. [Sprite Editor](#sprite-editor)
5. [Tileset Editor](#tileset-editor)
6. [Cutscene Editor](#cutscene-editor)
7. [Script Editor](#script-editor)
8. [Asset Management](#asset-management)
9. [Keyboard Shortcuts](#keyboard-shortcuts)
10. [Tips & Best Practices](#tips--best-practices)

---

## Getting Started

### Opening the Editor

1. Start the editor in development (`npm run dev:editor`, typically `http://localhost:5173`)
2. Open an existing `.pxz` package or click **Create New Package** (or launch a bundled demo)
3. Use the top workspace switcher (`World | Tiles | Chars | Story | Systems | UI | Code`) or IconRail flyouts to focus on your current craft discipline:
   - **World & Tiles**: World Overview, 2.5D/3D Map Editor, Skybox, Tileset Atlas, Tile Composer & 3D Block Geometry
   - **Chars, Story & Systems**: Sprites, 48x64 Character Builder, `.pxa` Viewer, 3D Baker, Cutscene Director (`.pxc`), VFX/Skill Editor, State/RPG Database & Game Modes
   - **UI & Code**: HUD & Menu Studio, PixoScript Editor (`.pxs`), PXSL Shaders (`.pxsl`), Networking, Local-First AI Studio & History
   - Click **All** in the icon rail whenever you want every tool visible at once.

### Transport & Preview Controls

- **Play (`Ctrl+T`)**: Flushes unsaved documents and playtests the active zone immediately
- **Play Game**: Boots the full game starting from `manifest.json` (`initialZones`)
- **Search (`Ctrl+P`)** / **Commands (`Ctrl+K`)**: Jump to any file, script symbol, or editor command

### Project Structure

A PixoSpritz project is a `.pxz` archive containing:

```
project.pxz
├── manifest.json          # Game metadata
├── maps/                  # Map files
│   ├── village/
│   │   ├── map.json
│   │   ├── cells.json
│   │   └── heights.json
├── sprites/              # Sprite definitions
│   ├── hero.json
│   └── npc_villager.json
├── tilesets/             # Tileset definitions
│   └── overworld.json
├── cutscenes/            # Cutscene scripts
│   └── intro.pxc
├── triggers/             # Trigger scripts
│   └── door_trigger.pxs
├── textures/             # Image assets
│   ├── sprites/
│   └── tiles/
└── audio/                # Audio assets
    ├── bgm/
    └── sfx/
```

---

## Map Editor

The Map Editor allows you to create and edit game maps in both 2D and 3D views.

### Opening a Map

1. In the Assets drawer, navigate to `maps/`
2. Click a map file (e.g., `maps/village/map.json`)
3. The map editor will open

### Editor Modes

The map editor has two top-level modes in the toolbar:

- **Tiles** — Paint tiles, adjust cell heights, and edit per-cell attributes (geo panels, geo symbols, base panel)
- **Entities** — Place and inspect sprites, portals, objects, lights, and triggers

### Tile Tools

- **Select** (`V`): Inspect cell properties, tile, height, and attributes
- **Paint** (`P`): Click or drag to paint the selected tile (preserves existing cell attributes)
- **Erase** (`E`): Click or drag to clear tiles (preserves existing cell attributes)
- **Pick** (`I`): Sample the tile from an existing cell
- **Fill** (`F`): Flood-fill contiguous matching cells with the selected tile
- **Rect** (`R`): Click two opposite corners to fill a rectangular region
- **Line** (`M`): Click start and end points to paint a Bresenham line of tiles
- **Height** (`H`): Raise or lower cell elevation by click or line

### View Modes & Undo/Redo

- **2D / 3D View**: Toggle between top-down 2D and isometric 3D views
- **Grid / Lights** (`G` / `L`): Toggle cell grid overlay and light gizmos
- **Copy / Paste Cell** (`Ctrl+C` / `Ctrl+V`): Copy tile, height, and attributes from the selected cell to another
- **Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y**: Undo and redo stroke-level map edits
- **Clear attributes**: Reset geo panel, geo symbol, and base panel flags from the Cell Inspector

### Saving Maps

- **Ctrl+S**: Save the active map (writes `map.json` along with `cells.json`, `heights.json`, and `attributes.json` sidecars)
- **Ctrl+Shift+S**: Save all modified documents

---

## Sprite Editor

The Sprite Editor is a spritesheet frame and animation mapper for PixoSpritz character and NPC definitions.

### Opening or Creating a Sprite

1. Navigate to `sprites/` in the Assets drawer
2. Click a sprite JSON file or use **New Asset** to create one
3. Choose the source sheet image under the **Sprite** tab

### Frame & Direction Mapping

- **8-Way Directions**: Switch between `S`, `SW`, `W`, `NW`, `N`, `NE`, `E`, `SE`
- **Sheet Canvas**: Click any grid cell to assign the selected frame, drag to pan, scroll to zoom
- **Quick Slice Row**: Slice all columns on the current row into frames
- **Auto-Fill 8 Dirs**: Auto-populate all 8 directions from sheet rows 0–7
- **Undo / Redo**: `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` (or header Undo/Redo buttons)

### Animation & State Setup

- **Frames**: Add, duplicate, remove, or fine-tune frame coordinates
- **Animations**: Define named animations with custom frame order, FPS speed, and loop toggle
- **States**: Configure interaction states with dialogue and animation actions
- **Sprite**: Set sheet dimensions, cell size, per-direction draw offsets, and hotspot offsets
- **Preview Rail**: Step through frames, toggle looping, and enable **Onion skin**

---

## Tileset Atlas & 3D Block Geometry

The **Tileset Atlas** (`tileset.json`), **Tile Editor** (`tiles.json`), and **3D Block Geometry** (`geometry.json`) editors work together with a shared sibling switcher in the header.

### Tileset Atlas (`tileset.json`)

- **Sheet**: View the atlas image, click a cell to assign the selected texture, drag to map a rectangle, or use **Auto-slice row** and the zoom magnifier
- **Textures**: Search texture mappings, rename textures, edit column/row coordinates, and inspect the live 3D tile preview
- **Setup**: Configure tileset name, atlas image path, tile size, and sheet dimensions
- **Issues**: Flagged duplicate cells, out-of-range coordinates, or malformed entries with one-click **Place on free cell**

---

## Cutscene Editor

The Cutscene Editor creates scripted sequences using SpritzCut DSL (`.pxc`) with a live preview stage and dual **Code** / **Visual** modes.

### Event Types

- **Dialogue** (`SPEAKER: text`): Show speaker name, expression, and dialogue text
- **Cutin** (`*SPEAKER: text`): Display character cutin portrait
- **Wait** (`wait <ms>` or `waitInput`): Pause for a duration or wait for player input
- **Action** (`@backdrop`, `@char`, `@do`, `@transition`, `@action`): Execute stage, audio, and camera commands
- **Comment** (`# ...`): Scene headers and notes

### Preview & Export

- **Preview Stage**: Play, Stop, Skip, adjust text speed, and toggle Auto-advance
- **Export**: Record cutscene playback to WebM video

---

## Script Editor

The Script Editor provides a Monaco-based code editor for PixoScript (`.pxs`) and JSON files.

### Features

- **Syntax Highlighting & Autocomplete**: PixoScript syntax and engine API suggestions
- **Command Palette** (`Ctrl+K`) & **Shortcut Help** (`Shift+?`)
- **Debug Console**: Inspect runtime logs from scripts and scene tests

### Writing Scripts

PixoScript is Lua-inspired and easy to learn:

```lua
-- Set a flag
pixos.set_flag("met_npc", true)

-- Check flag
if pixos.has_flag("met_npc") then
  pixos.sprite_dialogue("npc", "Hello again!")
else
  pixos.sprite_dialogue("npc", "Nice to meet you!")
  pixos.set_flag("met_npc", true)
end

-- Move sprite
pixos.move_sprite("hero", 10, 5, 0)

-- Play sound
pixos.play_sfx("audio/door_open.wav")
```

### API Reference

Press `Ctrl+Space` for autocomplete. Available APIs:

- `pixos.set_flag(key, value)` - Set game flag
- `pixos.get_flag(key)` - Get game flag
- `pixos.move_sprite(id, x, y, z)` - Move sprite
- `pixos.sprite_dialogue(id, text)` - Show dialogue
- `pixos.play_sfx(path)` - Play sound
- `pixos.play_music(path, loop)` - Play music
- `pixos.load_zone_from_zip(zoneId, zip)` - Load zone
- `pixos.save(slotId, name)` - Save game
- `pixos.load(slotId)` - Load game

See [API Reference](./00-pixospritz-api.md) for complete API.

### Debug Console

The editor includes a debug console:

1. Open Console panel (bottom of editor)
2. Script output appears here
3. Use `pixos.log("message")` in scripts

---

## Asset Management

### Assets Drawer

The left Assets drawer shows the project files grouped by category:

- **Maps**, **Sprites**, **Tilesets**, **Scripts**, **Cutscenes**, **Audio**, **Textures**, **Models**
- Drag and drop `.pxz`/`.zip` packages to load, or drop asset files to add them to the open package
- Dirty tabs show an unsaved indicator (`●`) and prompt before closing with unsaved changes

### Export

- **Export package**: Save as `.pxz` (PixoSpritz package) or `.zip`

---

## Keyboard Shortcuts

### Global Shortcuts

- `Ctrl+S`: Save active document
- `Ctrl+Shift+S`: Save all unsaved documents
- `Ctrl+Z`: Undo
- `Ctrl+Shift+Z` / `Ctrl+Y`: Redo
- `Ctrl+K`: Open Command Palette
- `Ctrl+T`: Test Scene
- `Ctrl+Tab` / `Ctrl+Shift+Tab`: Next / previous open tab
- `Ctrl+W`: Close active tab
- `Shift+?`: Show Keyboard Shortcuts reference

### Map Editor (Tile Mode)

- `V`: Select / Inspect tool
- `P`: Paint tool
- `E`: Erase tool
- `I`: Pick (Eyedropper) tool
- `F`: Flood Fill tool
- `R`: Rectangle Fill tool
- `M`: Line tool
- `H`: Height tool
- `G`: Toggle Grid overlay
- `L`: Toggle Light gizmos
- `Ctrl+C` / `Ctrl+V`: Copy / Paste selected cell
- `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`: Undo / Redo map stroke

---

## Tips & Best Practices

### Map Design

1. **Use Layers**: Organize tiles, objects, and sprites on separate layers
2. **Grid Alignment**: Keep sprites aligned to grid for clean look
3. **Height Variation**: Use height to create depth and interest
4. **Lighting**: Place lights strategically for atmosphere
5. **Triggers**: Use triggers for interactive elements (doors, chests)

### Sprite Creation

1. **Consistent Style**: Maintain consistent art style across sprites
2. **Animation Timing**: Match animation speed to game feel
3. **Anchor Points**: Set anchor points correctly for proper positioning
4. **Collision Boxes**: Define accurate collision boxes
5. **Direction Support**: Create 8-directional animations for smooth movement

### Scripting

1. **Modular Scripts**: Break complex logic into reusable functions
2. **Flag Management**: Use flags for game state tracking
3. **Error Handling**: Check for nil values before accessing
4. **Comments**: Document complex logic
5. **Testing**: Test scripts frequently in debug console

### Performance

1. **Texture Size**: Keep textures power-of-2 sized (32, 64, 128, etc.)
2. **Sprite Count**: Limit active sprites for performance
3. **Audio Format**: Use compressed formats (OGG) for music
4. **Map Size**: Keep maps reasonable size (under 100x100 tiles)
5. **LOD**: Use level-of-detail for distant objects

### Organization

1. **Naming Conventions**: Use consistent naming (snake_case, camelCase)
2. **Folder Structure**: Organize assets by type
3. **Version Control**: Use Git for project versioning
4. **Backups**: Regularly backup project files
5. **Documentation**: Document custom systems and scripts

---

## Troubleshooting

### Common Issues

**Map not saving:**

- Check file permissions
- Ensure project archive is writable
- Try saving to different location

**Sprites not appearing:**

- Verify sprite is in correct folder
- Check sprite JSON definition
- Ensure texture path is correct

**Scripts not running:**

- Check syntax errors in console
- Verify script is attached to trigger/sprite
- Ensure script file extension is `.pxs`

**Editor slow:**

- Reduce map size
- Close unused panels
- Clear browser cache
- Check browser console for errors

### Getting Help

- **Documentation**: Check [API Reference](./00-pixospritz-api.md)
- **Tutorials**: See [Creator Tutorials](../creator/TUTORIALS.md)
- **GitHub Issues**: Report bugs on GitHub
- **Community**: Join Discord/Forum for support

---

_Happy game making!_
