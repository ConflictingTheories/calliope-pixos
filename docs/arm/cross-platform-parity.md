# Cross-Platform Parity Plan: core-js ↔ core-c

> **Status: Experimental / Frozen for v1.0** — `packages/core-js` (WebGL2 for browser & desktop) is the canonical v1.0 runtime. Work on `packages/core-c` and native ARM handheld parity is frozen as experimental until web/desktop v1.0 ships.

## Overview

This document defines the state-management parity contract between the JavaScript
engine (`packages/core-js`) and the C engine (`packages/core-c`). The goal is
that any game running on the JS engine behaves identically on the C engine,
with the same state machine semantics, the same event ordering, and the same
recovery behavior.

State machines are the backbone of this contract: every lifecycle, playback,
and resource state is an explicit finite state machine with declared states,
events, guards, and actions. This makes it possible to port behavior
mechanically from JS to C.

---

## State Machine Parity Matrix

| Subsystem             | JS State Machine                                                                                            | C State Machine                                                                        | Parity Status | Notes                                                          |
| --------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------- | -------------------------------------------------------------- |
| Engine lifecycle      | `GLEngine.lifecycle` (`constructed`→`initializing`→`running`→`stopped`→`destroyed`)                         | None (`running` int only)                                                              | ❌ GAP        | Add to `engine.c`                                              |
| Audio context         | `AudioSystem.lifecycle` (`uninitialized`→`initializing`→`suspended`↔`running`→`disposed`)                   | `AudioState` enum (BGM fade states only)                                               | ⚠️ PARTIAL    | C has BGM fade but no AudioContext suspended/running           |
| WebGL context         | `RenderManager.contextLifecycle` (`uninitialized`→`initialized`→`contextLost`→`contextRestored`→`disposed`) | None (`initialized` bool only)                                                         | ❌ GAP        | C doesn't lose context (GLES), but needs init/destroy tracking |
| Cutscene (sequential) | `CutsceneManager` (implicit `active`/`_currentPromise`)                                                     | `CutsceneManager` (`active`/`waiting_for_step`/`transitioning`)                        | ⚠️ PARTIAL    | C has more explicit booleans                                   |
| Cutscene (PxcPlayer)  | `PxcPlayer.playbackMachine` (`stopped`→`playing`→`paused`)                                                  | None                                                                                   | ❌ GAP        | Add to C cutscene manager                                      |
| Input (per-action)    | `InputManager` (implicit per-action pressed/held/released)                                                  | `input_manager.c` (double-buffered `action_states`/`action_pressed`/`action_released`) | ✅ YES        | C is actually more explicit here                               |
| Physics collision     | `PhysicsManager` (implicit Map-based enter/stay/exit)                                                       | None                                                                                   | ❌ GAP        | No physics in C                                                |
| Scene lifecycle       | `SceneLifecycle` (explicit: unloaded→loading→ready→running↔paused→unloading→unloaded)                       | None                                                                                   | ❌ GAP        | Add to C `scene/world.c`                                       |
| Trophies              | `TrophyManager` (implicit locked/unlocked Map)                                                              | None                                                                                   | ❌ GAP        | No trophy system in C                                          |
| Game flags            | `Store` (key-value)                                                                                         | `void* game_flags` (unallocated!)                                                      | ❌ GAP        | Implement C hash table + wire Lua bindings                     |
| Save/load             | `SaveManager` (slots, metadata, migration)                                                                  | None                                                                                   | ❌ GAP        | Implement C save slot system                                   |
| Networking            | `NetworkManager` (WebSocket)                                                                                | None                                                                                   | ❌ GAP        | C cannot connect to multiplayer server                         |
| Sprite states         | `DynamicSprite.stateMachine` (state→next+actions)                                                           | `Sprite.current_state` string (no logic)                                               | ❌ GAP        | Implement C sprite state machine                               |

Legend: ✅ YES = parity achieved | ⚠️ PARTIAL = partial overlap | ❌ GAP = missing on one side

---

## High-Priority Parity Work

### 1. Game Flags (HIGH)

**JS:** `packages/core-js/src/engine/core/store/index.js` — full `Store` singleton with `get/set/add/delete/all/keys/values/size`.

**C:** `engine.h` line 61 declares `void* game_flags` but it is **never allocated or initialized**. `lua_manager.c` `l_get_flag`/`l_set_flag`/`l_has_flag` are stubs returning `nil`/`false`.

**Action:** Implement a string-keyed hash table in C, initialize `game_flags` in `engine_init()`, and wire up the Lua bindings.

### 2. Save/Load Persistence (HIGH)

**JS:** `SaveManager.js` + `SaveSlot.js` + `SaveMigration.js` — auto-save slot (slot 0), save migration, `serialize()`/`deserialize()`.

**C:** No save/load system exists.

**Action:** Port save slot concepts to C — save slot metadata, serialization, migration.

### 3. Networking / Multiplayer (HIGH)

**JS:** `NetworkManager.js` — WebSocket client, `clientId`, `players` Map, `authority`, `zoneId`.

**C:** No network manager, no WebSocket support.

**Action:** Add WebSocket client to C (or expose networking via a platform abstraction layer). The desktop player currently loads the web console instead of using the C engine — this is an architectural gap.

### 4. Physics / Collision (HIGH)

**JS:** `PhysicsManager.js` + `PhysicsBody.js` + `SpatialHash.js` — spatial hash broad-phase, collision bodies, layers/masks.

**C:** No physics directory. `world_update()` calls `zone_update()` and `sprite_update()` but no collision.

**Action:** Add collision detection to C `world.c` using `zone_is_walkable()` and sprite bounding boxes.

### 5. Sprite State Machine (HIGH)

**JS:** `DynamicSprite.state` + `stateMachine = { stateName: { next, actions } }` — imperative state transitions with action sequences.

**C:** `Sprite.current_state[64]` — string field with **no transition logic**. `Behavior` enum (WANDER, DIALOG, CHEST, etc.) is declarative, not imperative.

**Action:** Port the JS `stateMachine` model to C: `next_state` string + per-state action callbacks.

### 6. Engine Lifecycle (HIGH)

**JS:** `GLEngine.lifecycle` — `constructed`→`initializing`→`running`→`stopped`→`destroyed` (new explicit machine).

**C:** `engine.c` — `int running` only, no paused/destroyed states, `close_engine()` doesn't reset `running`.

**Action:** Add explicit state machine to C `engine.c` matching the JS lifecycle states.

### 7. Scene Lifecycle (MEDIUM)

**JS:** `SceneLifecycle.js` — explicit 7-state machine with `transition()` validation table.

**C:** No equivalent in `scene/world.c/h`.

**Action:** Port `SceneLifecycle` to C.

### 8. Cutscene PxcPlayer Pause (MEDIUM)

**JS:** `PxcPlayer.playbackMachine` — `stopped`→`playing`→`paused` (new explicit machine, fixes the pause-was-ignored bug).

**C:** No PxcPlayer equivalent.

**Action:** The pause fix is already in JS. If C gets a PxcPlayer, use the same 3-state machine.

---

## API Surface Parity

The JS `GLEngine` has managers that C lacks:

| JS Manager            | C Equivalent                       | Status |
| --------------------- | ---------------------------------- | ------ |
| `networkManager`      | None                               | ❌ GAP |
| `store` (key-value)   | `void* game_flags` (unimplemented) | ❌ GAP |
| `physicsManager`      | None                               | ❌ GAP |
| `saveManager`         | None                               | ❌ GAP |
| `trophyManager`       | None                               | ❌ GAP |
| `identityContext`     | None                               | ❌ GAP |
| `permissionEvaluator` | None                               | ❌ GAP |
| `worldMerger`         | None                               | ❌ GAP |

The C `GLEngine` has `game_flags` declared but unimplemented — this is the highest-leverage single fix because it unblocks Lua flag access.

---

## Scripting Language Divergence (HIGH — architectural)

**C:** Lua 5.4 via `lua_manager.h/c`. API functions mostly stubbed (`get_flag`, `set_flag`, `set_camera_position`, `look_at`, `move_sprite`, `sprite_dialogue` all `TODO`).

**JS:** PixoScript interpreter (custom, Web Worker sandbox) via `PixoScriptInterpreter.js`.

**Impact:** A game scripted in PixoScript will not run on C/Lua, and vice versa. The Lua API in C is mostly unimplemented.

**Action:** Either (a) implement the Lua API stubs in C, or (b) define a common scripting ABI that both PixoScript and Lua can target. The flag/store work (item 1 above) is the first step.

---

## How State Machines Enable Parity

Because every lifecycle is now an explicit state machine with:

- Declared states
- Declared events
- Guards (preconditions)
- Actions (side effects)
- Entry/exit callbacks
- `toJSON()` serializable snapshots

…porting from JS to C becomes mechanical:

1. **Define the same states** in C (enum or struct field)
2. **Define the same events** in C (function calls)
3. **Implement guards** as C functions returning bool
4. **Implement actions** as C functions
5. **Validate transitions** against the same transition table
6. **Snapshot with `toJSON()`** for debugging/crash recovery

This eliminates the "it works in JS but not C" class of bugs because the state graph is identical on both sides.

---

## Testing Strategy

- **JS:** `vitest` tests for each state machine (`stateMachine.test.js`, `mapEditorMachines.test.js`, `saveStatus.test.js`)
- **C:** Unit tests for each C state machine (add to C test suite)
- **Parity:** Golden tests — run the same cutscene/game scenario on both engines and compare state snapshots
