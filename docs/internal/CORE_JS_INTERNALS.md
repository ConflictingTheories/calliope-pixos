# `core-js` Runtime Internals

`packages/core-js` implements the WebGL2 game engine (`GLEngine`), Spritz v1.1.0 loader (`SpritzPlayer`), scripting bridge, cutscene runtime, and HUD/input subsystems.

## Package Loading & BYOC Avatars

- **`SpritzPlayer`** (`src/spritz/player.js`) validates and migrates incoming `.pxz` archives and manifests via `packages/specs` (`prepareManifest`), enforcing v1.1.0 `maps` and `initialZones`.
- **`Spritz`** (`src/engine/core/scene/spritz.js`) delegates `loadSpritzManifest` to the v1.1.0 validation/migration pipeline and delegates `exportAvatar` to `engine.avatarBundleManager.exportToBytes()` so exported avatars are always valid `.pxa` archives.

## Unified Cutscene Pipeline

- **`PxcParser`** (`src/engine/core/cutscene/PxcParser.js`) is a pure, zero-DOM SpritzCut 2.0 parser shared by both `core-js` (`PxcPlayer.js`) and `packages/editor` (`CutscenePlayer.jsx`). `CutscenePlayer.jsx` previews dialogue, portraits, timing, choices, and 2D backdrop transitions, while `PxcPlayer.js` executes the full live 3D directive set (`@live3d`, `@camera`, `@sprite`, `@vfx`, `@damage`, `@hitstop`, `@timescale`, `@zone`, `@mode`).
- **`PxcPlayer`** (`src/engine/core/cutscene/PxcPlayer.js`) unifies pixel-art transitions (`engine.playPixelTransition`) and WebGL shader transitions (`renderManager.startTransition`), tracks cancellable input/choice waiters for deterministic `skip()`/`cleanup()`, and restores `timeScale` and camera orbit state on teardown.
- **`CutsceneManager`** (`src/engine/core/cutscene/manager.js`) uses a pause-aware frame clock (`update(dt)` / `pause()` / `resume()`) rather than raw `setTimeout`, and deterministically clears `_currentPromise`, `currentBackdrop`, and `currentCutouts` on `skip()`.

## Modular `PixoScriptLibrary` Bindings

`src/engine/scripting/PixoScriptLibrary.js` composes 8 focused domain binding modules under `src/engine/scripting/bindings/`:

- `cameraVfxBindings.js` — HD-2D camera, transitions, particles, pixel VFX
- `characterBindings.js` — Modular character layers, portraits, BYOC avatar state
- `hudBindings.js` — HUD widgets, menus, tactical overlays
- `zoneBindings.js` — Zone/map loading, portals, spatial queries
- `cutsceneBindings.js` — SpritzCut `.pxc` playback and step cutscenes
- `audioBindings.js` — Music, SFX, volume, ambient channels
- `stateSaveBindings.js` — Flags, inventory, save/load slots
- `dialogueBindings.js` — Dialogue boxes, choices, speaker portraits

## Runtime Subsystems

- **World & Mode Ownership:** `World` coordinates initial mode loading while `Zone` exposes lifecycle hooks (`scene/zone.js`).
- **Input & Menus:** `InputManager` dispatches actions through active mode keymaps and `MenuManager` rather than hardcoded stubs.
- **Inventory & Skybox:** `InventoryUI` resolves real item textures through `ResourceManager`; `Skybox` falls back to a clean sky gradient when no cubemap texture is supplied.
- **Trophies:** `TrophySyncProvider` provides an explicit local-only default adapter.
