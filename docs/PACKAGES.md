# Package Architecture Summary

Overview of all active packages in the PixoSpritz monorepo.

## Versioning & Package Scope Conventions

- **Monorepo & JS/TS packages (`v1.1.0`)**: All 12 active JS/TS workspaces share a synchronized release version via `npm run sync-versions`.
- **Canonical runtime (`packages/core-js`)**: WebGL2 browser & Tauri desktop runtime (`v1.x` line). `packages/core-c` (ARM / Anbernic RG353V Pocket Profile) is frozen until the v1.2 native handheld launch.
- **Cartridge specification (`packages/specs/SPRITZ_FORMAT.md`)**: Independently versioned data format spec (currently `v1.2.0`).
- **Package naming scope**: Shared design-system primitives consumed across apps use the `@pixospritz/*` scope (`@pixospritz/tokens`, `@pixospritz/ui`). App, runtime, backend, and tooling workspaces remain unscoped (`pixospritz-*` and `pixoscript`) until public npm SDK publishing is finalized.

## Packages

### `packages/core-js` (`pixospritz-core`)

- WebGL2 engine, 2.5HD tactical camera, shadows & HDR post-processing, particles, audio (`AudioSystem`), SpritzCut 2.0 player, procedural zone builder, BYOC `.pxa` memory cards, `WebGLView`, and `SpritzPlayer` bundle mounter.
- Delegates math primitives to `pixospritz-math`, language execution to `pixoscript`, and package inspection/validation to `pixospritz-specs`.

### `packages/core-c`

- Native C / OpenGL / GLFW runtime targeting macOS, Linux, and ARM boards (`CMake`, `build.sh`, `toolchain-arm.cmake`).
- Includes sandboxed Lua 5.4 scripting (`src/scripting/lua_manager.c`), shared C headers generated from `packages/specs`, and conformance test binaries under `tests/`.

### `packages/script` (`pixoscript`)

- TypeScript Lua-compatible parser, AST compiler, scope/table runtime, and sandboxed interpreter used by `core-js` and `editor`.

### `packages/math` (`pixospritz-math`)

- Deterministic vector and matrix math library (`Vector`, `Matrix4`) verified by cross-engine conformance specs.

### `packages/specs` (`pixospritz-specs`)

- Normative `.pxz` / Spritz v1.2.0 specification (`SPRITZ_FORMAT.md`), JSON Schemas (`manifest`, `map`, `sprite`, `save`), semantic validators, format migrations, asset-graph builder, `spritz` CLI, and C header generator.

### `packages/editor` (`pixospritz-editor`)

- React 18 + Vite Studio IDE organized around seven workspaces (**World**, **Tiles**, **Chars**, **Story**, **Systems**, **UI**, **Code**) with multi-document tabs, Command Palette (`Ctrl+K`/`Cmd+K`), Global Search (`Ctrl+P`/`Cmd+P`), `CommandBus` undo/redo, live scene/game playtesting, and `.pxz` export.

### `packages/console` (`pixospritz-console`)

- React 18 + Vite web runtime player supporting demo catalog discovery, local `.pxz`/`.zip`/`.pxa` drop or file selection, `?pxz=<url>` / `?manifest=<url>` / `?embed=1` loading, save-slot drawer, fullscreen/mute/controls bar, 3-state virtual gamepad (`auto`/`on`/`off`), and standalone desktop integration.

### `packages/player-desktop` (`pixospritz-player-desktop`)

- Tauri v2 native desktop shell (`src-tauri/` + `src/tauriBridge.js`) wrapping `packages/console/build` and `packages/editor/build`, providing filesystem-backed saves, `.pxz`/`.pxpack`/`.pxa` file association handlers, and standalone single-game bundling.

### `packages/ui` (`@pixospritz/ui`) & `packages/tokens` (`@pixospritz/tokens`)

- Shared Studio UI component library and unified CSS design token variables (`tokens.css`).

### `packages/server` (`pixospritz-server`)

- Creator self-hosted LAN and dedicated WebSocket multiplayer game server for hosting custom zones and multiplayer sessions.

### `packages/edge` (`pixospritz-edge`)

- Cloudflare Workers edge backend (D1 database, R2 archive & memory-card storage, auth/OAuth, Stripe Connect commerce & payouts, lobby directory, and `ZoneRoomDO` Durable Objects for multiplayer rooms).

### `packages/website` (`pixospritz-website`)

- Static marketing portal (`index.html`, `games.html`, `store.html`, `creator.html`, `docs.html`) and `packages/website/scripts/sync-docs.mjs` + `packages/website/scripts/assemble-site.mjs` pipeline bundling public creator Markdown docs into `packages/website/docs/`.

## Top-Level Directories

### `demos/`

- Twenty-four playable showcase packages and `.pxz` archives (22 public catalog worlds including `yuletide-nocturne`, `emberfall-haven`, `astral-sanctum`, `verdant-sanctum`, `aether-chronicles`, `lantern-plaza-mp`, `skyward-citadel`, `warden`, `example-spritz`, and 13 genre & media showcases, plus private library demos), along with `demos/packs/` (`.pxpack` source kits) and `demos/avatars/` (sample `.pxa` avatars).
