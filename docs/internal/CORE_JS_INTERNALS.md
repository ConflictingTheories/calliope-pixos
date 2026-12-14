# `core-js` Runtime Internals

`packages/core-js` implements the WebGL2 game engine (`GLEngine`), Spritz v1.1.0 loader (`SpritzPlayer`), scripting bridge, cutscene runtime, and HUD/input subsystems.

## Package Loading & BYOC Avatars

- **`SpritzPlayer`** (`src/spritz/player.js`) validates and migrates incoming `.pxz` archives and manifests via `packages/specs` (`prepareManifest`), enforcing v1.2.0 `maps` and `initialZones`.
- **`Spritz`** (`src/engine/core/scene/spritz.js`) delegates `loadSpritzManifest` to the v1.2.0 validation/migration pipeline and delegates `exportAvatar` to `engine.avatarBundleManager.exportToBytes()` so exported avatars are always valid `.pxa` archives.

## Unified Cutscene Pipeline

- **`PxcParser`** (`src/engine/core/cutscene/PxcParser.js`) is a pure, zero-DOM SpritzCut 2.0 parser shared by both `core-js` (`PxcPlayer.js`) and `packages/editor` (`CutscenePlayer.jsx`). `CutscenePlayer.jsx` previews dialogue, portraits, timing, choices, and 2D backdrop transitions, while `PxcPlayer.js` executes the full live 3D directive set (`@live3d`, `@camera`, `@sprite`, `@vfx`, `@damage`, `@hitstop`, `@timescale`, `@zone`, `@mode`). Preview/runtime divergences are documented in [`CUTSCENE_INTERNALS.md`](./CUTSCENE_INTERNALS.md).
- **`PxcPlayer`** (`src/engine/core/cutscene/PxcPlayer.js`) unifies pixel-art transitions (`engine.playPixelTransition`) and WebGL shader transitions (`renderManager.startTransition`), tracks cancellable input/choice waiters for deterministic `skip()`/`cleanup()`, and restores `timeScale` and camera orbit state on teardown.
- **`CutsceneManager`** (`src/engine/core/cutscene/manager.js`) owns a single `PxcPlayer` instance (`this.player`) and uses a pause-aware frame clock (`update(dt)` / `pause()` / `resume()`) rather than raw `setTimeout`. It deterministically clears `_currentPromise`, `currentBackdrop`, and `currentCutouts` on `skip()`. All imperative cutscene bindings (`register_cutscene`, `start_cutscene`, `skip_cutscene`, `play_vfx`, `play_cutscene`, `play_pxc_cutscene`, `play_pxc_script`) route through `CutsceneManager` — no binding creates its own `PxcPlayer`.

## Modular `PixoScriptLibrary` Bindings

`src/engine/scripting/PixoScriptLibrary.js` composes 8 focused domain binding modules under `src/engine/scripting/bindings/`:

- `cameraVfxBindings.js` — 2.5HD camera, transitions, particles, pixel VFX
- `characterBindings.js` — Modular character layers, portraits, BYOC avatar state
- `hudBindings.js` — HUD widgets, menus, tactical overlays
- `zoneBindings.js` — Zone/map loading, portals, spatial queries
- `cutsceneBindings.js` — SpritzCut `.pxc` playback and step cutscenes
- `audioBindings.js` — Music, SFX, volume, ambient channels
- `stateSaveBindings.js` — Flags, inventory, save/load slots
- `dialogueBindings.js` — Dialogue boxes, choices, speaker portraits

## HUD Layer Ownership Matrix

Four HUD/menu layers exist. Each has documented ownership:

| Layer                 | File                                                              | Owns                                                                    | Precedence                                                |
| --------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------- |
| Canvas HUD            | `src/engine/core/hud/index.js`                                    | Backdrop, dialogue box, inventory, button rendering on the WebGL canvas | Lowest — can be overridden by declarative or React layers |
| MenuManager           | `src/engine/core/ui/MenuManager.js`                               | Named menu registry (`register/show/hide/moveSelection/select`)         | Mid                                                       |
| DeclarativeHudManager | `src/engine/core/ui/DeclarativeHudManager.js`                     | `pixos.ui` declarative HUD widgets                                      | Mid                                                       |
| TacticalHudOverlay    | `src/engine/core/components/TacticalHudOverlay.jsx` (1,174 lines) | React DOM HUD, dialogue bubbles, damage popups, in-world VFX overlays   | Highest — renders on top of canvas HUD                    |
| UiFocusManager        | `src/engine/core/ui/UiFocusManager.js`                            | Focus arbitration across modals, dialogs, and gameplay input            | Arbitrates input focus across all layers                  |

When multiple layers could render the same element (e.g. a dialogue box), the React overlay (`TacticalHudOverlay`) takes precedence. `UiFocusManager.isGameplayLocked()` suppresses gameplay input when any modal or dialogue holds focus.

## Runtime Subsystems

- **World & Mode Ownership:** `World` coordinates initial mode loading while `Zone` exposes lifecycle hooks (`scene/zone.js`).
- **Input & Menus:** `InputManager` dispatches actions through active mode keymaps and `MenuManager` rather than hardcoded stubs.
- **Inventory & Skybox:** `InventoryUI` resolves real item textures through `ResourceManager`; `Skybox` falls back to a clean sky gradient when no cubemap texture is supplied.
- **Trophies:** `TrophySyncProvider` provides an explicit local-only default adapter.

## Error & Teardown Invariants

- **`PxcPlayer.skip()`** sets `skipRequested` and cancels all pending waiters (`_cancelPendingWaiters`), settling `waitForInput()` and `showChoice()` promises with option 0.
- **`PxcPlayer.cleanup()`** restores `timeScale` to its pre-cutscene value, disables `live3d` orbit mode if active, restores the camera snapshot, pops the UI focus ID, unregisters the HUD element, clears the backdrop, and revokes blob URLs from `resourceCache`.
- **`CutsceneManager.skip()`** delegates to `this.player.stop()` (which calls `cleanup()`), flushes completion resolvers, and resets `currentBackdrop`/`currentCutouts`.
- Audio started by a cutscene (BGM/SFX/voice) is stopped by `stopAll()` during cleanup; orphaned `Audio` elements are not guaranteed to be garbage-collected if `skip()` is called mid-playback.

## GLEngine → SpritzPlayer → World → Zone Lifecycle

```
GLEngine (engine/core/index.js)
  ├─ this.cutsceneManager = new CutsceneManager(this)   [constructor]
  ├─ this.spritz = new SpritzPlayer(this)                [constructor]
  │     └─ prepareManifest(manifest) → validates + migrates via packages/specs
  ├─ update(dt) each frame:
  │     ├─ this.cutsceneManager.update(dt)               [pause-aware frame clock]
  │     ├─ this.renderManager.updateTransition()
  │     └─ this.renderManager.renderParticles()
  ├─ playVfx(vfxPathOrDef)                               [routes to cutsceneManager]
  └─ isGameplayLocked() / isPickerLocked()               [via UiFocusManager]

SpritzPlayer → World → Zone:
  SpritzPlayer.loadSpritzManifest(manifest)
    → World.loadZone(zoneId)
      → Zone.loadObjects(), Zone.loadSprites(), Zone.setupPortals()
      → Zone.registerMode(modeId) → ModeManager
```
