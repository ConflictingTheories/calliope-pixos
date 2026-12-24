# Cross-Platform Parity (`core-js` / `core-c` / Desktop)

> **Status: Experimental / Frozen for v1.0** — `packages/core-js` (WebGL2 for browser and Tauri v2 desktop) is the canonical v1.0 runtime. Work on `packages/core-c` and native ARM handheld parity is frozen as experimental until web/desktop v1.0 ships.

PixoSpritz targets three runtime environments from a single `.pxz` Spritz v1.2.0 cartridge:

1. **WebGL2 Browser (`packages/core-js` + `packages/console`)** — canonical v1.0 runtime
2. **Desktop Wrapper (`packages/player-desktop`, Tauri v2 + filesystem saves)** — canonical desktop wrapper over WebGL2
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

## State Machine & Subsystem Parity Matrix (`core-js` ↔ `core-c`)

State machines are the backbone of the JS ↔ C parity contract: every lifecycle, playback, and resource state should be an explicit finite state machine with declared states, events, guards, and actions so behavior can be ported mechanically from JS to C.

| Subsystem                 | JS Implementation                                                                         | C Implementation                                                                                                        | Parity Status | Notes                                                                                                                                                                                                                                                    |
| ------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Engine lifecycle          | `GLEngine.lifecycle` (`constructed`→`initializing`→`running`→`stopped`→`destroyed`)       | `int running` only (`src/engine.h`)                                                                                     | ❌ GAP        | Add explicit lifecycle FSM to `engine.c`                                                                                                                                                                                                                 |
| Audio context             | `AudioSystem.lifecycle` (`uninitialized`→`initializing`→`suspended`↔`running`→`disposed`) | `AudioState` enum (`src/audio/audio_manager.h`, BGM fade states only)                                                   | ⚠️ PARTIAL    | C has BGM/SFX playback & fade, no context FSM                                                                                                                                                                                                            |
| WebGL / GL context        | `RenderManager.contextLifecycle`                                                          | `initialized` bool only                                                                                                 | ❌ GAP        | C targets GLES without context-loss, needs init/destroy FSM                                                                                                                                                                                              |
| Cutscene (sequential)     | `CutsceneManager`                                                                         | `CutsceneManager` (`src/cutscene/cutscene_manager.c`, 1,192 LOC)                                                        | ⚠️ PARTIAL    | Basic step execution exists; align with full SpritzCut 2.0 cues                                                                                                                                                                                          |
| Cutscene (`PxcPlayer`)    | `PxcPlayer.playbackMachine` (`stopped`→`playing`→`paused`)                                | `PxcPlayer` (`src/cutscene/pxc_player.c`, 443 LOC)                                                                      | ⚠️ PARTIAL    | C supports `@mode`, `@backdrop`, `@label`, `@goto`, `@if`, `?` choices, `@do setFlag`, `SPEAKER:`, `wait`, `waitInput`; missing camera/VFX/audio cues & pause FSM                                                                                        |
| Input (per-action)        | `InputManager` (pressed/held/released)                                                    | `input_manager.c` (double-buffered `action_states`/`action_pressed`/`action_released`)                                  | ✅ YES        | C is explicit and double-buffered                                                                                                                                                                                                                        |
| Physics collision         | `PhysicsManager` (persistent spatial hash + swept AABB CCD)                               | None                                                                                                                    | ❌ GAP        | No physics/CCD in C                                                                                                                                                                                                                                      |
| Scene lifecycle           | `SceneLifecycle` (`unloaded`→`loading`→`ready`→`running`↔`paused`→`unloading`→`unloaded`) | None (`src/scene/world.c`)                                                                                              | ❌ GAP        | Add explicit FSM to `world.c`                                                                                                                                                                                                                            |
| Trophies                  | `TrophyManager`                                                                           | None                                                                                                                    | ❌ GAP        | No trophy system in C                                                                                                                                                                                                                                    |
| Game flags                | `Store` (key-value)                                                                       | `GameFlags` hash table (`src/game_flags.c`, 361 LOC) + `cJSON` serialization                                            | ✅ YES        | Wired to `l_get_flag`/`l_set_flag`/`l_has_flag` in `lua_manager.c`                                                                                                                                                                                       |
| Save/load                 | `SaveManager` (slots, metadata, migration)                                                | `save_manager.c` (265 LOC, JSON `format: "pxa-save"`, version `2.0.0`, `$HOME/.local/share/pixospritz/saves/<game_id>`) | ⚠️ PARTIAL    | `l_save`/`l_load`/`l_has_save` now resolve active `manifest.name` → `world.id` (fallback `"default"`), persist `zone_id` + avatar pos/facing, and restore avatar pos/facing on load; slot metadata/migration and zone switching on load remain post-v1.0 |
| Networking                | `NetworkManager` (WebSocket, interpolation, auto-reconnect)                               | `NetManager` (`src/net/net_manager.c`, 307 LOC, `server/v2` JSON framing + delta suppression)                           | ⚠️ PARTIAL    | Protocol framing & event dispatch implemented behind transport-agnostic callbacks (`NetSendFn` / `NetEventFn`); still needs native WebSocket transport (mongoose/libwebsockets + mbedTLS) on ARM/desktop                                                 |
| Sprite states             | `DynamicSprite.stateMachine` (state→next+actions)                                         | `Sprite.current_state` string (no transition logic)                                                                     | ❌ GAP        | Implement C sprite state machine                                                                                                                                                                                                                         |
| Scripting API (`pixos.*`) | 289 documented APIs in `packages/specs/scripting/pixoscript-api.json`                     | 22 registered Lua bindings in `src/scripting/lua_manager.c`                                                             | ⚠️ PARTIAL    | ~7.6% surface parity; see implemented bindings below                                                                                                                                                                                                     |

Legend: ✅ YES = parity achieved | ⚠️ PARTIAL = core module exists with remaining gaps | ❌ GAP = missing on one side

### Currently Registered `core-c` Lua Bindings (`src/scripting/lua_manager.c`)

22 bindings are live and wired (no stubs):

- **State & Persistence:** `log`, `get_flag`, `set_flag`, `has_flag`, `save`, `load`, `has_save`
- **Context & Scene:** `get_caller`, `get_subject`, `get_zone`, `move_sprite`, `sprite_dialogue`, `wait`
- **Camera & Input:** `set_camera_position`, `look_at`, `is_action_active`
- **Audio:** `play_bgm`, `stop_bgm`, `play_sfx`, `set_master_volume`, `set_bgm_volume`, `set_sfx_volume`

---

## Remaining `core-c` Parity Gaps (Post-v1.0 Roadmap)

1. **Scripting API Breadth (HIGH):** `lua_manager.c` implements 22 of the 289 canonical `pixos.*` APIs in `docs/scripting/PIXOSCRIPT_REFERENCE.md`. Prioritize camera presets, HUD/dialogue bubbles, VFX cues, and trigger helpers required by flagship demos.
2. **Save Slot Metadata & Zone Switch on Load (MEDIUM):** `l_save`, `l_load`, and `l_has_save` now resolve the active cartridge `manifest.name` → `world.id` and persist/restore avatar position and facing; remaining gaps are switching zones on load and slot metadata/migration parity.
3. **Native WebSocket Transport (HIGH):** `net_manager.c` implements the `server/v2` protocol framing, but live ARM/desktop multiplayer requires binding a concrete TLS/WebSocket transport (e.g., `mongoose` or `libwebsockets` + `mbedTLS`).
4. **Physics / Collision (HIGH):** `PhysicsManager` / `PhysicsBody` / `SpatialHash` / swept AABB CCD have no C counterpart.
5. **Sprite State Machine (HIGH):** `Sprite.current_state[64]` in C has no transition logic matching JS `DynamicSprite.stateMachine`.
6. **Engine & Scene Lifecycles (MEDIUM):** `engine.c` and `world.c` need explicit state machines matching `GLEngine.lifecycle` and `SceneLifecycle.js`.
7. **`PxcPlayer` Media Cues & Pause FSM (MEDIUM):** Extend `src/cutscene/pxc_player.c` to match SpritzCut 2.0 camera, VFX, subtitle, and audio cues plus pause/resume state tracking.

### Parity Testing Strategy

- **JS:** `vitest` suites for state machines and runtime contracts (`npm test`)
- **C:** `ctest` conformance suite (`packages/core-c/build`) — currently 7 test files (~620 LOC)
- **Cross-Engine Conformance:** `node packages/specs/conformance/runner.js`
