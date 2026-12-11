# Cross-Platform Parity (`core-js` / `core-c` / Desktop)

PixoSpritz targets three runtime environments from a single `.pxz` Spritz v1.1.0 cartridge:

1. **WebGL2 Browser (`packages/core-js` + `packages/console`)**
2. **Desktop Wrapper (`packages/player-desktop`, Electron + filesystem saves)**
3. **Native C / OpenGL ES / Lua 5.4 (`packages/core-c`, macOS / Linux / ARM handhelds)**

## Spec-Driven Single Source of Truth

All runtimes validate against `packages/specs`:

- **JSON Schemas:** `manifest.schema.json`, `map.schema.json`, `sprite.schema.json`, `save.schema.json`, `avatar-bundle.schema.json`
- **Semantic Rules:** `packages/specs/src/semantic.js` (including duplicate `scripts/` vs `triggers/` tree detection)
- **Conformance Suite:** `node packages/specs/conformance/runner.js` verifies math, camera, manifest, and save contracts across both engines.

## Sandbox & Security Parity

- Both the JS Worker boundary (`core-js`) and the native Lua 5.4 sandbox (`core-c/src/scripting/lua_sandbox.c`) strip unsafe OS/filesystem/native-loader APIs by default.
- `.pxa` Universal Avatars enforce `isSafeAvatarAssetPath()` and game-declared `manifest.byoc` policies identically on web, desktop, and handheld.

For historical ARM handheld build notes, see [`docs/arm/cross-platform-parity.md`](../arm/cross-platform-parity.md).
