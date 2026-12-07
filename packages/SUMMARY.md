# Package Architecture Summary

Overview of all active packages in the `calliope-pixos` monorepo.

## Packages

### `packages/core-js` (`pixospritz-core`)

- WebGL2 engine, HD-2D tactical camera, Geo Chain system, lighting, particles, audio (`AudioSystem`), SpritzCut 2.0 player, procedural zone builder, `WebGLView`, and `SpritzPlayer` bundle mounter.
- Delegates math primitives to `pixospritz-math`, language execution to `pixoscript`, and package inspection/validation to `pixospritz-specs`.

### `packages/core-c`

- Native C / OpenGL / GLFW runtime targeting macOS, Linux, and ARM boards (`CMake`, `build.sh`, `toolchain-arm.cmake`).
- Includes sandboxed Lua 5.4 scripting (`src/scripting/lua_sandbox.c`), shared C headers generated from `packages/specs`, and conformance test binaries under `tests/`.

### `packages/script` (`pixoscript`)

- TypeScript Lua-compatible parser, AST compiler, scope/table runtime, and sandboxed interpreter used by `core-js` and `editor`.

### `packages/math` (`pixospritz-math`)

- Deterministic vector and matrix math library (`Vector`, `Matrix4`) verified by cross-engine conformance specs.

### `packages/specs` (`pixospritz-specs`)

- Normative `.pxz` / Pixozine v1.1.0 specification (`PIXOZINE_FORMAT.md`), JSON Schemas (`manifest`, `map`, `sprite`, `save`), semantic validators, format migrations, asset-graph builder, `pixozine` CLI, and C header generator.

### `packages/editor` (`pixospritz-editor`)

- React 18 + Vite Studio IDE organized into **World**, **Story**, **Craft**, and **Code** Studio Perspectives with multi-document tabs, Command Palette (`Ctrl+K`/`Cmd+K`), Global Search (`Ctrl+P`/`Cmd+P`), `CommandBus` undo/redo, live scene/game playtesting, and `.pxz`/SVRN export.

### `packages/console` (`pixospritz-console`)

- React 18 + Vite web runtime player supporting local `.pxz`/`.zip` drop or file selection, `?manifest=<url>` loading, fullscreen/mute/controls bar, virtual gamepad, and standalone desktop integration.

### `packages/player-desktop` (`pixospritz-player-desktop`)

- Electron desktop shell wrapping `packages/console/build`, providing filesystem-backed saves (`userData/saves`), `.pxz` file association handlers, and standalone single-game bundling (`assets/game.pxz` + `electron-builder.json`).

### `packages/ui` (`@pixospritz/ui`)

- Shared UI component library used across the studio tools.

### `packages/server` (`pixospritz-server`)

- WebSocket multiplayer and zone synchronization server (`src/main.js`, `src/auth/`, `src/v2/`).

### `packages/website` (`pixospritz-website`)

- Static site (`index.html`, `docs.html`) and `scripts/sync-docs.mjs` build pipeline bundling authoritative markdown documentation into `packages/website/docs/` (gitignored).

### `packages/demos`

- Playable sample packages and archives (`example-spritz`, `aether-chronicles`, `disgaea-2-hd2d`, plus experimental/starter packages).
