# Cutscene Internals

PixoSpritz cutscenes use the SpritzCut 2.0 DSL (`.pxc` files) and a shared parser (`PxcParser`) used by both the runtime (`PxcPlayer`) and the editor preview (`CutscenePlayer`). This document describes the parser AST, the player state machine, preview/runtime parity, and known divergences.

## Parser (`PxcParser.js`)

**File:** `packages/core-js/src/engine/core/cutscene/PxcParser.js`

`parsePxcScript(text)` converts a `.pxc` script into an ordered array of AST event objects. `parsePxcCommand(line)` parses a single `@command` line. `parsePxcBracket(content)` parses bracket metadata `[key=value,key2=value2,flag]`, supporting quoted values, numeric tuples (`target=9.5,9.5,0.5`), and bare flags.

### Bracket parsing rules

- Commas split top-level key=value pairs.
- Numeric continuations after a `key=` are re-joined into a tuple: `target=9.5,9.5,0.5` → `{ target: "9.5,9.5,0.5", duration: 900 }`.
- Quoted values preserve internal commas: `label="Hello, world"` → `{ label: "Hello, world" }`.
- Bare tokens (no `=`) become boolean `true` flags.
- Numeric strings are coerced to `int`/`float`; `true`/`false` become booleans.

### Canonical command types (parser emits)

`@action`, `@backdrop`, `@char`, `@do`, `@end`, `@transition`, `@camera`, `@effect`, `@text`, `@speaker`, `@mode`, `@label`, `@goto`/`@jump`, `@choice`, `@zone`, `@sprite`, `@audio`, `@music`, `@sfx`, `@set`, `@hitstop`, `@timescale`, `@stagemode`, `@live3d`, `@wait`, `@vfx`, `@damage`, `@atmosphere`, `@fog`, `@bloom`, `@focal`, `@skybox`, `@light`, `@shader`, `@bubble`, `@if`/`@else`/`@endif`, `@sync`/`@parallel`/`@endparallel`.

Unknown commands return `null` with a `console.warn` (not an error), so malformed directives degrade silently rather than halting playback.

## Player State Machine (`PxcPlayer.js`)

**File:** `packages/core-js/src/engine/core/cutscene/PxcPlayer.js` (~1,712 lines)

`PxcPlayer` is a stateful playback engine with three states managed by `createMachine`:

| State     | Entry                         | Transitions                              |
| --------- | ----------------------------- | ---------------------------------------- |
| `stopped` | `pauseStartTime = null`       | `PLAY` → `playing`                       |
| `playing` | —                             | `PAUSE` → `paused`, `STOP` → `stopped`   |
| `paused`  | `pauseStartTime = Date.now()` | `RESUME` → `playing`, `STOP` → `stopped` |

### Playback flow (`playCutscene`)

1. Snapshot camera state (`cam.snapshot()`) and push a UI focus ID (`uiFocus.push`).
2. Register a HUD element (`engine.hud.registerElement`).
3. Parse the script into events via `PxcParser`.
4. Build a `labelMap` from `@label` events.
5. Iterate events, handling `@if`/`@else`/`@endif` branching, `@goto`, `@choice`, and delegating each event type to `handleEvent()`.
6. In `finally`: `playbackMachine.send({ type: 'STOP' })` and `cleanup()`.
7. Fire `onCutsceneEnd` callback.

### `handleEvent` dispatch

Each event type maps to a handler:

| Event        | Handler                                                                | Blocking? |
| ------------ | ---------------------------------------------------------------------- | --------- |
| `mode`       | `showBackdrop('none')` if live                                         | No        |
| `zone`       | `handleZoneCommand` (transition + `loadZone`)                          | Yes       |
| `backdrop`   | `showBackdrop`                                                         | Yes       |
| `char`       | `defineCharacter`                                                      | Yes       |
| `dialogue`   | `showDialogue` (typewriter)                                            | Yes       |
| `action`     | `doAction`                                                             | Yes       |
| `hook`       | `doHook` (playBgm/playSfx/playVoice/stopBgm/stopAll/setFlag/runScript) | Varies    |
| `transition` | `doTransition`                                                         | Yes       |
| `wait`       | `wait(duration)`                                                       | Yes       |
| `waitInput`  | `waitForInput()`                                                       | Yes       |
| `camera`     | `handleCameraCommand`                                                  | Yes       |
| `vfx`        | `renderManager.emitParticles` + `playPixelVfx`                         | No        |
| `hitstop`    | `engine.hitStop(duration)`                                             | No        |
| `damage`     | `hud.damagePopups.spawn`                                               | No        |
| `timescale`  | `engine.setTimeScale(scale, durationMs)`                               | No        |
| `stagemode`  | `handleStageMode`                                                      | Yes       |
| `live3d`     | `handleLive3d`                                                         | No        |
| `parallel`   | `handleParallel` (Promise.allSettled)                                  | Yes       |
| `set`        | Sets `this.variables[key]`                                             | No        |

### Teardown (`cleanup`)

- Cancels all pending waiters (`_cancelPendingWaiters`).
- Stops all audio (`stopAll`).
- Restores `timeScale` via `setTimeScale(_prevTimeScale, 0)`.
- Disables `live3d` orbit mode if activated.
- Restores camera snapshot (or clears cutaways).
- Pops UI focus ID, unregisters HUD element.
- Clears `characters`, backdrop, portrait, cutin state.
- Revokes blob URLs from `resourceCache`.

## Cutscene Manager (`CutsceneManager.js`)

**File:** `packages/core-js/src/engine/core/cutscene/manager.js`

`CutsceneManager` owns a single `PxcPlayer` instance (`this.player`) created in the constructor. It provides:

- `register(name, steps)` / `unregister(name)` / `isRegistered(name)` — legacy step-queue cutscenes.
- `start(name)` — runs a registered step queue via `runSteps`.
- `runSteps(steps)` — pause-aware frame clock execution of ad-hoc step arrays (`action`, `wait`, `transition`, `load_zone`, `set_backdrop`, `show_cutout`, `pxc`, `vfx`, `camera`, `audio`, `bubble`, `hitstop`, `effect`).
- `playPxc(scriptText, callbacks)` — SpritzCut DSL playback through the owned `PxcPlayer`.
- `playVfxTimeline(vfxDef)` — `.vfx.json` timeline playback through the owned `PxcPlayer`.
- `pause()` / `resume()` / `skip()` / `isRunning()` — playback control.
- `update(dtMs)` — frame-clock advancement called by `GLEngine.update()` each frame.

`skip()` calls `this.player.stop()` (→ `cleanup()`), flushes completion resolvers, and resets backdrop/cutout state.

## Preview vs Runtime Parity

The editor preview (`packages/editor/src/cutscene-tool/CutscenePlayer.jsx`) shares `PxcParser` with the runtime but implements a **subset** of directives:

| Directive                                   | Preview behavior               | Runtime behavior                       |
| ------------------------------------------- | ------------------------------ | -------------------------------------- |
| `@char`, `@backdrop`, `@dialogue`, `@cutin` | Full rendering                 | Full rendering                         |
| `@choice`, `@waitInput`                     | Prompt UI in stage             | World choice UI via `setPendingChoice` |
| `@camera` (zoom/pan/pop/reset/target)       | CSS transform banner on stage  | Actual WebGL camera cutaway            |
| `@vfx`                                      | Particle burst overlay (600ms) | `playPixelVfx` + `emitParticles`       |
| `@hitstop`                                  | `wait(duration)` pause         | `engine.hitStop(duration)`             |
| `@damage`                                   | Floating damage popup          | `hud.damagePopups.spawn`               |
| `@transition`                               | `fadeOutBackdrop`/`wipe` only  | Full pixel + shader transition set     |
| `@audio` (`@music`/`@sfx`)                  | `Audio` element playback       | `audioSystem.playMusic`/`play`         |
| `@timescale`                                | Playback speed multiplier      | `engine.setTimeScale`                  |
| `@live3d`/`@stagemode`                      | Stage mode banner              | Orbit mode + camera cutaway            |
| `@zone`                                     | Zone banner                    | `loadZoneFromZip` + transition         |

**Parallel blocks** are flattened sequentially in preview (`adaptEvent` pushes each sub-event individually) but run concurrently via `Promise.allSettled` in `PxcPlayer.handleParallel`.

## PixoScript Bindings

`packages/core-js/src/engine/scripting/bindings/cutsceneBindings.js` exposes these PixoScript functions:

- `register_cutscene(name, steps)` — `cutsceneManager.register`
- `start_cutscene(name)` — `cutsceneManager.start`
- `skip_cutscene()` — `cutsceneManager.skip`
- `set_backdrop(backdrop)` — `cutsceneManager.setBackdrop`
- `show_cutout(sprite, cutout, position)` — `cutsceneManager.showCutout`
- `play_pixel_vfx(kind, opts)` — `engine.playPixelVfx`
- `play_transition(kind, opts)` — `engine.playPixelTransition` or `renderManager.startTransition`
- `play_vfx(pathOrDef)` — `cutsceneManager.playVfxTimeline` / `playPxc`
- `play_cutscene(cutscene)` — `cutsceneManager.playPxc` / `cutsceneManager.start` / `zone.playCutscene`
- `run_cutscene(steps)` — `cutsceneManager.runSteps`
- `run_transition(effect, direction, duration)` — `renderManager.startTransition`
- `play_pxc_cutscene(filePath, options)` — `cutsceneManager.playPxc` with callbacks
- `play_pxc_script(scriptText, options)` — `cutsceneManager.playPxc` with callbacks

All bindings route through `cutsceneManager` — no binding creates its own `PxcPlayer`.

## Known Divergences

1. **Preview is not WYSIWYG**: Camera moves, VFX, and transitions render as banners/overlays in preview but execute fully in playtest. See `CutscenePlayer.jsx:980-991` and `PxcPlayer.js:738-901`.
2. **`@camera reset`/`target=`**: Parsed and dispatched by both preview and runtime, but preview shows a CSS transform while runtime applies a WebGL camera cutaway.
3. **Choice UI dependency**: `showChoice()` returns option 0 automatically if the React HUD (`TacticalHudOverlay`) hasn't reported itself mounted via `world._dialogUIActive`. Headless play always takes option 0.
4. **`@timescale` permanence**: `engine.setTimeScale(scale, 0)` is permanent unless `cleanup()` restores it — `cleanup()` does restore via `_prevTimeScale`.
5. **Two transition systems**: `engine.playPixelTransition` (pixel VFX library) vs `renderManager.startTransition` (shader transitions). `doTransition` prefers pixel transitions for known names, falls back to shader transitions, and warns + fades for unknown names.
