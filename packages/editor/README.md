# pixospritz-editor

Visual development tools for creating PixoSpritz games.

## Features

- Sprite Editor - Slice, animate and preview imported sprite sheets (draw pixels in your favorite editor)
- Tile Editor - Design tilesets with collision data
- Map Editor - Build game maps with layers
- Cutscene Editor - Create scripted cutscenes
- Model Viewer - Preview 3D OBJ models
- Script Editor - Write game scripts with Monaco editor

## Installation

```bash
npm install pixospritz-editor
```

## Development

```bash
# Start development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run serve
```

## Package Structure

```
src/
├── app.jsx                # Main studio shell & tab router
├── shell/                 # Studio Perspectives, IconRail, AssetCatalog, CommandPalette, GlobalSearch
├── map-editor/            # 2.5D/3D Map, Portals, Lights & Terrain Editor
├── sprite-editor/         # Sprite & Animation Editor
├── tileset-editor/        # Tileset Atlas Editor
├── tile-editor/           # Individual Tile Editor
├── geometry-editor/       # 3D Block Geometry Editor
├── cutscene-tool/         # SpritzCut 2.0 Director
├── script-editor/         # Monaco PixoScript Editor & Console
├── components/            # Mode, Shader, RPG Database, VFX/Skill, Menu & Network Editors
├── model-preview/         # 3D GLTF/GLB/OBJ Previewer
├── image-preview/         # Image Viewer
├── audio-preview/         # Audio Previewer
├── ai-generator/          # Local-First AI Studio
└── zip-manager/           # Project Packaging & NewFileDialog
```

## Dependencies

- `pixospritz-core` - Core engine
- `pixospritz-math` - Math utilities
- `pixospritz-specs` - Manifest & semantic package validation
- `@pixospritz/ui` - Design system UI components
- React 18
- Monaco Editor

## PixoSpritz Package Paradigm

A PixoSpritz package (`.pxz` spritz cartridge) is a **World** described by `manifest.json`:

- **World Overview (`world-overview`)**: Visualizes `initialZones`, map/zone linkages via doorway/portal sprites (`zones`), and semantic validation.
- **Maps / Zones (`map-editor`)**: `maps/<id>/map.json` + `cells.json` using a `tileset`, a `mode` (`explore`, `tactics`, `fight`), placed `sprites` (NPCs, portals, chests), 3D `objects`, `lights`, and `menu`.
- **Sprites (`sprite-editor`)**: `sprites/<id>.json` with spritesheet textures, directional frame animations, and trigger hooks.
- **Tilesets (`tile-editor`)**: `tilesets/<id>/tileset.json`, `tiles.json`, and `geometry.json`.
- **Scripts (`script-editor`)**: PixoScript (`.pxs`) triggers (`triggers/`), mode scripts (`modes/`), and callbacks (`callbacks/`).
- **Cutscenes (`cutscene-tool`)**: SpritzCut DSL (`.pxc`) with live preview stage and visual/code modes.

## DX & AX (Developer & Agent Experience)

- **Semantic selectors**: Rail buttons expose `data-tool="<id>"`, asset rows expose `data-asset-path="<path>"`, categories expose `data-category="<key>"`, and status pills expose `data-validation-state`.
- **Runtime inspection bridge**: `window.__PIXO_EDITOR__` exposes `getState()`, `selectTool(toolId)`, `openAsset(path)`, and `validate()` for automated testing and agent workflows.
