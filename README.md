# PixoSpritz

A 2.5HD creative platform for games, visual novels, and interactive cinema — a WebGL2 & OpenGL engine, a visual studio (`packages/editor`), and a cross-platform player ecosystem for building lit pixel-art worlds, dialogue-driven stories, and directed cutscenes.

## Packages

| Package                                                  | Description                                                                                                          |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| [`pixospritz-core`](./packages/core-js)                  | Core WebGL2 game engine, 2.5HD camera, audio, cutscenes & `SpritzPlayer` (canonical v1.x runtime, pkg `1.1.0`)       |
| [`packages/core-c`](./packages/core-c)                   | Experimental native C / OpenGL / Lua 5.4 runtime (frozen until after web/desktop v1.x launches; v1.2 Pocket Profile) |
| [`pixoscript`](./packages/script)                        | Sandboxed Lua-compatible scripting parser & VM (`packages/script`)                                                   |
| [`pixospritz-math`](./packages/math)                     | Shared vector and matrix math library                                                                                |
| [`pixospritz-specs`](./packages/specs)                   | Normative `.pxz` / Spritz schemas, validators, migrations & conformance                                              |
| [`pixospritz-editor`](./packages/editor)                 | PixoSpritz Studio IDE (Space, Play & Tech studio workspaces)                                                         |
| [`pixospritz-console`](./packages/console)               | Web `.pxz` / manifest player runtime                                                                                 |
| [`pixospritz-player-desktop`](./packages/player-desktop) | Tauri desktop wrapper & standalone game bundler                                                                      |
| [`@pixospritz/tokens`](./packages/tokens)                | Unified CSS design tokens (`tokens.css`) shared across Studio, Console & Website                                     |
| [`@pixospritz/ui`](./packages/ui)                        | Shared editor design-system primitives                                                                               |
| [`pixospritz-server`](./packages/server)                 | WebSocket multiplayer & zone session server                                                                          |
| [`pixospritz-edge`](./packages/edge)                     | Cloudflare Workers (D1 + R2 + Durable Objects) ecosystem & multiplayer backend                                       |
| [`pixospritz-website`](./packages/website)               | Static marketing site & synced documentation portal                                                                  |
| [`demos/`](./demos)                                      | Top-level playable showcase packages (24 `.pxz` worlds, 15 `.pxpack` kits & `.pxa` avatars)                          |

## Quick Start

### Prerequisites

- **Node.js** `>= 22.0.0`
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

### Core 2.5HD WebGL2 Engine (`packages/core-js`)

- **Rendering & Performance**: Order-preserving WebGL2 instanced sprite batching, 2-cascade texel-snapped directional shadows, KTX2/BasisU compressed texture & mipmap support, automatic WebGL context-loss rehydration, and zero-stall CPU ray + async PBO picking.
- **Physics & Scripting**: Persistent static + dynamic spatial-hash broad-phase with swept AABB Continuous Collision Detection (CCD) and hardened PixoScript execution budgets (recursion depth, loop iterations, wall-clock timeout).
- **In-Scene Dialogue, Bubbles & Chat**: Styled floating in-world speech bubbles above sprites/objects (`pixos.say`, `pixos.show_bubble`, `@bubble`), modal text-input prompts for passwords/riddles/greetings (`pixos.prompt_input`), and live multiplayer Zone Chat (`pixos.open_chat`, `pixos.send_chat`).
- **Audio & Netcode**: Multi-stem music crossfading, dialogue auto-ducking, 3-band lip-sync viseme envelopes, 100ms remote avatar snapshot interpolation, prediction reconciliation, and exponential-backoff auto-reconnect.
- **Cloudflare Edge Ecosystem (`packages/edge`)**: Global D1 + R2 + Stripe marketplace with ZIP-validated uploads, 1–5 star reviews, remix lineage, Trust & Safety moderation, Pixoverse `pxz://` portals, and `ZoneRoomDO` Durable Object WebSocket rooms.

### PixoSpritz Studio (`packages/editor`)

Organized around seven rail **Studio Workspaces** grouped into three bands (`Space`, `Play`, `Tech`) with live Playtest HMR, Git-ready Folder Workspaces, reusable Entity Prefabs, contextual right-click menus across every major tool, a 6-lane Cutscene Timeline, and a 40-frame Playtest Profiler:

- **World & Tiles**: World & Zone linkage graph, 2.5D/3D Map Editor (`paint`, `erase`, `fill`, `rect`, `line`, `height`, sprites, portals, lights, skybox), Tileset Atlas, Tile Composer, 3D Block Geometry Editor, and 3D Model Previewer (`.glb`/`.gltf`/`.obj`).
- **Chars, Story & Systems**: Character Builder & `.pxa` Avatar Archive Viewer, Sprite & Animation Editor, SpritzCut 2.0 Cutscene Director (`.pxc`), RPG Database Editor (classes, skills, items, statuses, flags, state schema), Game Modes (`setup.pxs` / `update.pxs`), and VFX/Skill Timeline Editor.
- **UI & Code**: HUD & Menu Studio, Monaco PixoScript Editor (`.pxs`), Live Shader Editor (`.pxsl`), Network & Multiplayer config, Local-First AI Studio, and Project History.

### Documentation

Browse [docs/readme.md](./docs/readme.md) for guides, the [Spritz Package Format Spec v1.2.0](./packages/specs/SPRITZ_FORMAT.md), and the [PixoScript Reference](./docs/scripting/PIXOSCRIPT_REFERENCE.md).

## License

**PixoSpritz Dual License** — see [`LICENSE`](./LICENSE):

- **Tier 1 — Community License (Free, `CC-BY-NC-SA-4.0`)**: Free for education, non-commercial use, and individual non-profit artists.
- **Tier 2 — Commercial License (Paid)**: Commercial products, for-profit services, or client work require a commercial license.

## Links

- Website: https://pixospritz.com
- Repository: https://github.com/ConflictingTheories/calliope-pixos
