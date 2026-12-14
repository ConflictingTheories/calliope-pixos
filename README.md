# PixoSpritz

A retro-inspired PS1/PS2-era WebGL2 & OpenGL game engine, visual studio (`packages/editor`), and cross-platform player ecosystem for crafting hybrid sprite + 3D RPGs, tactical adventures, cutscenes, and interactive stories.

## Packages

| Package                                                  | Description                                                                                       |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| [`pixospritz-core`](./packages/core-js)                  | Core WebGL2 game engine, 2.5HD camera, audio, cutscenes & `SpritzPlayer` (canonical v1.0 runtime) |
| [`packages/core-c`](./packages/core-c)                   | Experimental native C / OpenGL / Lua 5.4 runtime (frozen until after web/desktop v1.0 launches)   |
| [`pixoscript`](./packages/script)                        | Sandboxed Lua-compatible scripting parser & VM (`packages/script`)                                |
| [`pixospritz-math`](./packages/math)                     | Shared vector and matrix math library                                                             |
| [`pixospritz-specs`](./packages/specs)                   | Normative `.pxz` / Spritz schemas, validators, migrations & conformance                           |
| [`pixospritz-editor`](./packages/editor)                 | PixoSpritz Studio IDE (World, Story, Craft & Code perspectives)                                   |
| [`pixospritz-console`](./packages/console)               | Web `.pxz` / manifest player runtime                                                              |
| [`pixospritz-player-desktop`](./packages/player-desktop) | Electron desktop wrapper & standalone game bundler                                                |
| [`@pixospritz/ui`](./packages/ui)                        | Shared editor design-system primitives                                                            |
| [`pixospritz-server`](./packages/server)                 | WebSocket multiplayer & zone session server                                                       |
| [`pixospritz-website`](./packages/website)               | Static marketing site & synced documentation portal                                               |
| [`packages/demos`](./packages/demos)                     | Playable showcase packages (`example-spritz`, `aether-chronicles`, etc.)                          |

## Quick Start

### Prerequisites

- **Node.js** `>= 20.0.0`
- **npm** `>= 10.0.0`

### Install & Run

```bash
git clone https://github.com/ConflictingTheories/calliope-pixos.git
cd calliope-pixos
npm install

# Start PixoSpritz Studio (Editor)
npm run dev:editor

# Start the Console Web Player
npm run dev:console

# Start the Multiplayer Server
npm run start:server
```

### Build & Verify

```bash
# Run unit tests (Vitest)
npm test

# Validate specs & cross-engine math/schema contracts
npm run contracts

# Build all JS packages
npm run build

# Individual workspace builds
npm run build:script
npm run build:core-js
npm run build:editor
npm run build:console
npm run build:website

# Full CI gate (formatting, lint budget, tests, builds, contracts, secret scan)
npm run verify
```

## Key Features

### PixoSpritz Studio (`packages/editor`)

Organized around four focused **Studio Perspectives**:

- **World**: World & Zone linkage graph, 2.5D/3D Map Editor (`paint`, `erase`, `fill`, `rect`, `line`, `height`, sprites, portals, lights, skybox).
- **Story**: SpritzCut 2.0 Cutscene Director (`.pxc`), RPG Database Editor (characters, jobs, items, skills, enemies, statuses, flags, state schema, and shops), Game Modes (`setup.pxs` / `update.pxs`), and HUD/Menu Editor.
- **Craft**: Sprite & Animation Editor, Tileset Atlas, Tile Composer, 3D Block Geometry Editor, VFX/Skill Timeline Editor, and 3D Model Previewer (`.glb`/`.gltf`/`.obj`).
- **Code**: Monaco PixoScript Editor (`.pxs`), Mushu Flow Live Shader Editor (`.pxsl`), Network & Multiplayer config, Local-First AI Studio, and Project History.

### Documentation

Browse [docs/readme.md](./docs/readme.md) for guides, the [Spritz Package Format Spec v1.1.0](./packages/specs/SPRITZ_FORMAT.md), and the [PixoScript Reference](./docs/scripting/PIXOSCRIPT_REFERENCE.md).

## License

**PixoSpritz Dual License** — see [`LICENSE`](./LICENSE):

- **Tier 1 — Community License (Free, `CC-BY-NC-SA-4.0`)**: Free for education, non-commercial use, and individual non-profit artists.
- **Tier 2 — Commercial License (Paid)**: Commercial products, for-profit services, or client work require a commercial license.

## Links

- Website: https://pixospritz.com
- Repository: https://github.com/ConflictingTheories/calliope-pixos
