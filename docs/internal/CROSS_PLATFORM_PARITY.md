# Cross-Platform Parity (`core-js` / `core-c` / Desktop)

> **Status: Experimental / Frozen for v1.0** — `packages/core-js` (WebGL2 for browser and Electron desktop) is the canonical v1.0 runtime. Work on `packages/core-c` and native ARM handheld parity is frozen as experimental until web/desktop v1.0 ships.

PixoSpritz targets three runtime environments from a single `.pxz` Spritz v1.2.0 cartridge:

1. **WebGL2 Browser (`packages/core-js` + `packages/console`)** — canonical v1.0 runtime
2. **Desktop Wrapper (`packages/player-desktop`, Electron + filesystem saves)** — canonical desktop wrapper over WebGL2
3. **Native C / OpenGL ES / Lua 5.4 (`packages/core-c`, macOS / Linux / ARM handhelds)** — experimental / frozen for v1.0

---

## Spec-Driven Single Source of Truth

All runtimes validate against `packages/specs`:

- **JSON Schemas:** `manifest.schema.json`, `map.schema.json`, `sprite.schema.json`, `save.schema.json`, `avatar-bundle.schema.json`
- **Semantic Rules:** `packages/specs/src/semantic.js` (including duplicate `scripts/` vs `triggers/` tree detection)
- **Conformance Suite:** `node packages/specs/conformance/runner.js` verifies math, camera, manifest, and save contracts across both engines.

## Sandbox & Security Parity

- Both the JS Worker boundary (`core-js`) and the native Lua 5.4 sandbox (`core-c/src/scripting/lua_sandbox.c`) strip unsafe OS/filesystem/native-loader APIs by default.
- `.pxa` Universal Avatars enforce `isSafeAvatarAssetPath()` and game-declared `manifest.byoc` policies identically on web, desktop, and handheld.

---

## State Machine Parity Matrix (`core-js` ↔ `core-c`)

State machines are the backbone of the JS ↔ C parity contract: every lifecycle, playback, and resource state is an explicit finite state machine with declared states, events, guards, and actions so behavior can be ported mechanically from JS to C.

| Subsystem             | JS State Machine                                                                                            | C State Machine                                                                        | Parity Status | Notes                                                          |
| --------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------- | -------------------------------------------------------------- |
| Engine lifecycle      | `GLEngine.lifecycle` (`constructed`→`initializing`→`running`→`stopped`→`destroyed`)                         | None (`running` int only)                                                              | ❌ GAP        | Add to `engine.c`                                              |
| Audio context         | `AudioSystem.lifecycle` (`uninitialized`→`initializing`→`suspended`↔`running`→`disposed`)                   | `AudioState` enum (BGM fade states only)                                               | ⚠️ PARTIAL    | C has BGM fade but no AudioContext suspended/running           |
| WebGL context         | `RenderManager.contextLifecycle` (`uninitialized`→`initialized`→`contextLost`→`contextRestored`→`disposed`) | None (`initialized` bool only)                                                         | ❌ GAP        | C doesn't lose context (GLES), but needs init/destroy tracking |
| Cutscene (sequential) | `CutsceneManager` (`active` / `PxcPlayer`)                                                                  | `CutsceneManager` (`active`/`waiting_for_step`/`transitioning`)                        | ⚠️ PARTIAL    | C has step booleans; no SpritzCut 2.0 `PxcPlayer`              |
| Cutscene (PxcPlayer)  | `PxcPlayer.playbackMachine` (`stopped`→`playing`→`paused`)                                                  | None                                                                                   | ❌ GAP        | Add to C cutscene manager                                      |
| Input (per-action)    | `InputManager` (implicit per-action pressed/held/released)                                                  | `input_manager.c` (double-buffered `action_states`/`action_pressed`/`action_released`) | ✅ YES        | C is more explicit here                                        |
| Physics collision     | `PhysicsManager` (implicit Map-based enter/stay/exit)                                                       | None                                                                                   | ❌ GAP        | No physics in C                                                |
| Scene lifecycle       | `SceneLifecycle` (explicit: unloaded→loading→ready→running↔paused→unloading→unloaded)                       | None                                                                                   | ❌ GAP        | Add to C `scene/world.c`                                       |
| Trophies              | `TrophyManager` (implicit locked/unlocked Map)                                                              | None                                                                                   | ❌ GAP        | No trophy system in C                                          |
| Game flags            | `Store` (key-value)                                                                                         | `void* game_flags` (unallocated)                                                       | ❌ GAP        | Implement C hash table + wire Lua bindings                     |
| Save/load             | `SaveManager` (slots, metadata, migration)                                                                  | None                                                                                   | ❌ GAP        | Implement C save slot system                                   |
| Networking            | `NetworkManager` (WebSocket)                                                                                | None                                                                                   | ❌ GAP        | C cannot connect to multiplayer server                         |
| Sprite states         | `DynamicSprite.stateMachine` (state→next+actions)                                                           | `Sprite.current_state` string (no logic)                                               | ❌ GAP        | Implement C sprite state machine                               |

Legend: ✅ YES = parity achieved | ⚠️ PARTIAL = partial overlap | ❌ GAP = missing on one side

---

## Remaining `core-c` Parity Gaps (Post-v1.0 Roadmap)

1. **Game Flags (HIGH):** `packages/core-c` declares `void* game_flags` in `engine.h` without allocation, and `lua_manager.c` flag bindings (`l_get_flag`/`l_set_flag`/`l_has_flag`) are stubs.
2. **Save/Load Persistence (HIGH):** `SaveManager` / `SaveSlot` / `SaveMigration` in JS have no C counterpart yet.
3. **Networking / Multiplayer (HIGH):** `NetworkManager` (WebSocket client, rooms, authority) has no C counterpart; `player-desktop` uses the WebGL2 console build.
4. **Physics / Collision (HIGH):** `PhysicsManager` / `PhysicsBody` / `SpatialHash` have no C counterpart.
5. **Sprite State Machine (HIGH):** `Sprite.current_state[64]` in C has no transition logic matching JS `DynamicSprite.stateMachine`.
6. **Engine & Scene Lifecycles (MEDIUM):** `engine.c` and `world.c` need explicit state machines matching `GLEngine.lifecycle` and `SceneLifecycle.js`.
7. **Scripting API Parity (HIGH):** `lua_manager.c` has stubbed bindings (`get_flag`, `set_flag`, `set_camera_position`, `look_at`, `move_sprite`, `sprite_dialogue`) that must align with the canonical `pixos.*` API in `docs/scripting/PIXOSCRIPT_REFERENCE.md`.

### Parity Testing Strategy

- **JS:** `vitest` suites for state machines and runtime contracts (`npm test`)
- **C:** `ctest` conformance suite (`packages/core-c/build`)
- **Cross-Engine Conformance:** `node packages/specs/conformance/runner.js`
