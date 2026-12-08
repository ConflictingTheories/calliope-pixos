# PixoSpritz Strategic Roadmap & Improvement Recommendations

This document outlines prioritized technical, product, ecosystem, hardware, and operational improvements for **Calliope / PixoSpritz**, grounded in the current monorepo architecture (`core-js`, `core-c`, `script`, `math`, `specs`, `editor`, `console`, `player-desktop`, `server`, `website`) and scoped for sustainable execution by a solopreneur.

## Executive Principles

1. **Strict Engine / Game Separation**: Keep `core-js`, `core-c`, `server`, `console`, and `editor` 100% genre-agnostic and data-driven. Genre-specific systems (RPG combat formulas, farming calendars, dialogue shops) belong in reusable `.pxs` modules and `.pxz` game packages, never hard-coded into the runtime.
2. **One Cartridge, Every Screen**: The `.pxz` (Pixozine) archive is the core differentiator—an inspectable, self-contained game cartridge that runs identically in the browser, on desktop, and natively on ARM Linux handhelds.
3. **Leverage Over Headcount**: Prioritize high-leverage primitives, automated CI/packaging, zero-cost static hosting, and IP-safe original showcases over sprawling infrastructure or maintenance-heavy custom forks.

---

## 1. Engine, Game Design Mechanics, Scripting, Networking & Universes

### Foundational Engine & Gameplay Primitives

- **Unify Entity & Stat Systems**: Consolidate `UnitDatabase` and `CharacterSheet` into a single schema-driven entity/stat/modifier layer driven by `data/character-schema.json`. RPGs, platformers, tactics games, and life sims should share one serialization and modifier pipeline rather than maintaining parallel stat models.
- **2.5D Physics & Scriptable Trigger Volumes**: Extend `PhysicsManager` with elevation-aware AABB/cylinder colliders, one-way ledges, moving platforms, and trigger volumes (`onEnter`, `onStay`, `onExit`) so action-adventure and platformer games do not have to hand-roll tile collision in scripts.
- **Deterministic Fixed-Timestep Loop**: Wire `FixedStep.js` directly into `GLEngine`'s update tick so physics, camera smoothing, animations, and lockstep turn replays behave identically across 60Hz browsers, 120Hz desktops, and ARM handhelds.
- **Data-Driven UI / HUD Layer (`pixos.ui`)**: Add a lightweight declarative HUD primitive API (meters, counters, radial/grid menus, toast banners, custom panels) callable from `.pxs` scripts so game-specific HUDs live in `.pxz` packages rather than engine React components.
- **Audio & Localization**: Add loop-point metadata (`loopStart` / `loopEnd`) and layered interactive music stems in `AudioSystem`, plus a standard `locales/<lang>.json` string table hook for dialogue and `.pxc` cutscenes.

### Scripting Expressivity (`packages/script`, `PixoScriptLibrary`)

- **Coroutine-Based Async Scripting**: Replace callback/polling wrappers (`pixos.sync({ ... })`) with native Lua coroutine yielding for `wait`, `move_to`, `play_cutscene`, `show_choice`, and `transition_zone`. Linear async scripts are dramatically easier for creators to write and eliminate render-loop deadlocks.
- **Event Bus & Module Hot-Reload**: Expose typed `pixos.on(event, fn)` / `pixos.off(event, fn)` hooks for lifecycle events (`zone:enter`, `portal:use`, `entity:interact`, `save:loaded`) alongside `require()` cache invalidation during Studio playtests.
- **Cutscene ↔ Live World Continuity (`.pxc`)**: Extend SpritzCut with camera spline/rail keyframes, non-blocking floating speech bubbles over moving sprites, and conditional branching against inventory/character stats in addition to flags.

### Networking & Shared Game Universes (`packages/server`, `NetworkManager`, `worldMerger`)

- **Room Authority & Delta Sync**: Upgrade `server/v2` with room-scoped state snapshots, delta compression for `avatar-update`, and server-side bounds/rate validation so co-op and turn-based games scale cleanly beyond small LAN sessions.
- **Federated Cross-Package Portals**: Formalize a `universe.json` and portal URI contract (`pxz://universe-id/world-id#portal-id`) backed by `SaveManager` namespaces (`universe:<id>/world:<id>`) and `permissionEvaluator` so players can step from one creator's `.pxz` world into another's with explicit rules for what inventory/character state crosses the boundary.
- **Persistent Async Social Backend**: Pair the generalized `uploadSharedData`, `sendVote`, and `sendCustomEvent` primitives with a lightweight REST + SQLite layer on `packages/server` for ghost runs, community leaderboards, player-built dungeons, and asynchronous squads.
- **Strict Sandbox & Network Security**: Enforce SHA-256 package integrity checks, Lua instruction/memory budgets in both JS Web Workers and `core-c`'s `lua_sandbox.c`, and domain allowlists so untrusted `.pxz` packages cannot abuse local networks or exhaust handheld RAM.

### Asset Pipeline & External Integrations

- **First-Class Standard Importers**: Add lossless importers in Studio for **Tiled (`.tmj`/`.tsx`)**, **LDtk**, **Aseprite (`.aseprite` JSON + sprite sheet)**, and **glTF 2.0 PBR/skinned models** so creators can adopt PixoSpritz without abandoning their preferred art tools.

---

## 2. Creator Workflow, Editor UX, Testing & Product Design

### Visual Authoring & World Wiring (`packages/editor`)

- **World Portal Graph View**: Add a visual node-graph panel displaying every map in the package, outgoing/incoming portals, transition types, and broken/one-way links. Clicking an edge should jump straight to that portal's transition inspector.
- **Project-Wide Trigger & Reference Drawer**: Surface every wired script (`selectTrigger`, `onStep`, `onInteract`, `cutscene`, zone load scripts) in one searchable drawer with click-to-open navigation and instant broken-path highlights.
- **In-Context Live Cutscene Preview**: Mount the active 3D map viewport behind `CutscenePlayer.jsx` when authoring `@mode live` cutscenes so designers can scrub sprite walks, facing changes, and dialogue placement against the real scene.

### Fast Iteration, Testing & Debugging

- **Play-from-Here & Live Hot-Reload**: Add a one-click **"Play from Selected Cell"** action in `UnifiedMapEditor` that boots `SceneTest` with the avatar spawned at the selected tile, and hot-reload `.pxs`, `.pxc`, and `data/*.json` edits without tearing down the WebGL context.
- **In-Player DevTools Drawer**: Ship a toggleable debug drawer inside Studio playtest featuring a live flag inspector/editor, Lua REPL console, walkability/hitbox overlay toggle, draw-call/frame-time profiler, and save-slot state viewer.
- **Automated Pre-Flight Package Validation**: Run `packages/specs` schema + semantic + asset-graph checks automatically on save and before `.pxz` export, flagging missing assets, broken portal targets, and ARM texture/memory budget warnings with clickable jump-to-fix links.

### Onboarding, Documentation & Product Design

- **Progressive Disclosure**: Keep the default Studio layout focused on the four core perspectives (**World**, **Story**, **Craft**, **Code**), placing advanced tools (local AI generator, raw shader editor, raw JSON views) behind secondary tabs or the Command Palette (`Ctrl+K` / `Cmd+K`).
- **Interactive Starter Templates & Cookbook**: Pair each starter template (Top-Down Adventure, Tactical Grid RPG, Action Platformer, Visual Novel) with a 3-minute guided checklist and a single searchable **PixoScript + SpritzCut Cookbook** published to `packages/website`.

---

## 3. Commercialization, Ecosystem, Platform & Growth

### Positioning & Niche

- **Own a Clear Category**: Position PixoSpritz as **"PICO-8 / RPG Maker meets HD-2D portable cartridges"**—self-contained `.pxz` ("Pixozine") files that play instantaneously on the web, export to desktop, and run natively on affordable Linux retro handhelds.

### Hosting Platform & Downloadable Games

- **Pixozine Hub (Web Arcade & Cartridge Feed)**: Build a lean hosting platform (static CDN + object storage for `.pxz` files) where uploading a `.pxz` produces:
  - An instant playable web page and embeddable `<iframe>` widget.
  - A JSON catalog feed (`catalog.json`) consumable directly by the web Console, Desktop Player, and handheld Wi-Fi browser.
  - Version history, creator profiles, and opt-in remix/fork lineage.
- **Lightweight Standalone Exports**: Keep `packages/player-desktop` (Electron) for immediate macOS/Windows/Linux standalone packaging today, and plan a migration path to **Tauri** or a **native `core-c` wrapper** to cut standalone game downloads from ~150MB down to <10MB for itch.io and Steam creators.

### Shared Assets, Gameplay Packs & Shared Universes

- **Script-Driven Gameplay Packs (Plugin Marketplace)**: Distribute genre toolkits (Turn-Based Battle Pack, Farming/Clock Pack, Quest Journal Pack, Card Minigame Pack) as pure `.pxs` + `data/*.json` modules rather than core engine bloat.
- **Rig-Compatible Asset Marketplace**: Leverage `packages/specs/src/overlay-rig.js` (standardized `body`, `outfit`, `hair`, `weapon`, `aura` layer slots and rig profiles) so community-created character outfits, tilesets, and HUD themes work plug-and-play across any PixoSpritz game.
- **Shared Universe Events ("Game Jams as Worlds")**: Host recurring weekend jams where every creator builds one `.pxz` zone linked by portals to a shared festival hub—creating a natural viral loop that demonstrates federated worlds.

### Licensing & Revenue Model

- **Keep Adoption Friction Zero**: Keep the runtime, `.pxz` specification, and non-commercial Studio free to maximize community growth and cartridge volume.
- **Three Solopreneur-Friendly Revenue Streams**:
  1. **Commercial Studio License**: One-time or affordable annual seat fee (0% royalties) unlocking commercial rights, white-label splash screens, and standalone desktop/handheld exports.
  2. **Hub Pro Hosting**: Paid tier for custom domains, larger `.pxz` storage quotas, analytics, and managed multiplayer relay rooms.
  3. **Marketplace Revenue Share**: 10–15% platform fee on paid rig-compatible asset packs, HUD themes, and gameplay module packs.

---

## 4. Portable ARM Support, Native C Parity & Anbernic RG353V Prototype

`packages/core-c` already has a strong foundation for the **Anbernic RG353V** (Rockchip RK3566 quad-core Cortex-A55, Mali-G52 GPU, 2GB RAM, 640×480 4:3 IPS display, dual-band Wi-Fi, running ArkOS / Rocknix / JELOS): `CMakeLists.txt` and `toolchain-arm.cmake` already configure `PLATFORM_ARM_LINUX`, `USE_GLES`, `USE_EGL_GBM` (EGL + GBM + DRM), bundled Lua 5.4 (`lua_sandbox.c`), `miniz` (`archive_loader.c`), `miniaudio` (`audio_manager.c`), and glTF/OBJ loaders.

### Priority `core-js` ↔ `core-c` Parity Work

_(Aligned with `docs/arm/cross-platform-parity.md`)_

1. **Game Flags & Scripting ABI (Highest Leverage)**: Implement the `game_flags` hash table in `core-c/src/engine.c` and complete the stubbed `lua_manager.c` bindings (`get_flag`, `set_flag`, `has_flag`, `move_sprite`, `sprite_dialogue`, `load_zone`, `transition_zone`, `play_cutscene`) so `.pxs` scripts execute identically on Lua 5.4 in C and PixoScript in JS.
2. **Portable Save Slots & `.pxz` v1.1.0 Streaming**: Build `save_manager.c` storing JSON save slots under `~/.local/share/pixospritz/saves/<gameId>/` matching the `SaveManager` v1 schema (so saves sync seamlessly between web, desktop, and handheld) and verify streaming `.pxz` v1.1.0 assets via the existing `miniz` `archive_loader.c`.
3. **Runtime State-Machine Parity**: Port `GLEngine.lifecycle`, `SceneLifecycle`, `PxcPlayer` (including `@mode live` in-scene cutscenes and `@choice`/`@goto` branching), 2.5D tile/AABB collision, and sprite state machines using the explicit transition tables already defined in JS.
4. **Golden Conformance Suite in CI**: Run headless golden tests that execute the same `.pxz` scenarios on both `core-js` and `core-c` and diff state snapshots (flags, positions, active zone) on every PR.

### RG353V Hardware, Display & Input Adaptation

- **Harden EGL/GBM + Optional PortMaster SDL2 Backend**: Keep the lightweight `USE_EGL_GBM` (EGL + GBM + DRM) backend for standalone firmware builds, and add an optional `USE_SDL2` CMake target for **PortMaster** packaging—giving instant compatibility with PortMaster's `gamecontrollerdb.txt` controller mapping, audio routing, and ArkOS/Rocknix/JELOS/TrimUI/RG35XX+ devices.
- **640×480 (4:3) & Gamepad-First UX**: Ensure the C HUD renderer (`hud_manager.c`) uses crisp bitmap/SDF fonts readable at 640×480, requires zero mouse input, and includes a system overlay (Function/Select + Start) for quick save/load, volume, Wi-Fi status, and returning to the cartridge launcher.
- **Thermal, Memory & Battery Budgets**: Enforce 512×512 / 1024×1024 texture atlas ceilings, mipmapped/compressed textures where supported on Mali-G52, and a 60 FPS frame pacer with idle sleep to keep RK3566 thermals and battery draw low.

### Native Wi-Fi Networking & Handheld Console Experience

- **Lightweight C WebSocket + HTTPS Client**: Integrate `mongoose` or `libwebsockets` (plus `mbedTLS` for HTTPS/WSS) behind a clean `net_manager.c` implementing the `packages/server/src/v2` protocol (`join-zone`, `avatar-update`, `turn-commit`, `session-vote`, `shared-data-upload`, `custom-event`).
- **Offline-First Wi-Fi Cartridge Launcher**:
  - Ship first as a **PortMaster** port so RG353V owners can install PixoSpritz in one click without flashing a custom OS.
  - Provide an on-device **Cartridge Browser** that downloads `catalog.json` and `.pxz` files to `/roms/ports/pixospritz/games/`, verifies SHA-256 checksums, works 100% offline once downloaded, and opportunistically syncs cloud saves with conflict resolution (timestamp + keep-both) when Wi-Fi is available.
  - Add local Wi-Fi LAN discovery (UDP broadcast / mDNS) for zero-server handheld-to-handheld co-op.

---

## 5. Go-To-Market & Solopreneur Operations

### Sequenced Execution Plan (Avoid Boiling the Ocean)

- **Phase 1 — Original Flagship Proof (Months 1–2)**:
  - Polish **one unforgettable `.pxz` vertical slice** (e.g., _FF8 Pixel Remaster_ or a new 15-minute HD-2D showcase.)
  - Tighten the Studio → `.pxz` → Web Console loop around that showcase so anyone can open, edit, and play a game in under 60 seconds.
- **Phase 2 — Handheld Viral Wedge (Months 3–4)**:
  - Ship the `core-c` PortMaster build on the Anbernic RG353V running the exact same `.pxz` file with Wi-Fi cartridge download and multiplayer sync.
  - Launch with a tight 60-second demo video (_"Edit in browser → export one `.pxz` cartridge → play natively on a \$90 handheld with Wi-Fi co-op"_) targeted at r/SBCGaming, r/gamedev, Hacker News, and retro-handheld YouTube creators.
- **Phase 3 — Community Hub & First Jam (Months 5–6)**:
  - Launch a minimal Pixozine Hub (`.pxz` upload → instant web play + handheld `catalog.json` feed).
  - Run a **Weekend Pixozine Jam** centered on a shared portal hub world to seed the first 20–50 community cartridges.

### Operational Discipline for a Solopreneur

- **CI/CD Automation**: Maintain a single GitHub Actions pipeline running `format:check`, `lint`, `contracts`, `vitest`, `ctest`, Dockerized `aarch64` cross-compilation (`toolchain-arm.cmake`), and automated `.pxz` demo builds.
- **Near-Zero Fixed Infrastructure Costs**: Host the website, Studio, Console, and `.pxz` archives on static/object storage (Cloudflare Pages + R2) and run a single small VPS/Fly.io instance for the WebSocket relay and SQLite catalog until paid usage justifies scaling.
- **Avoid Maintenance Sinks**: Keep the local AI asset generator strictly BYO-model/client-side (zero GPU hosting costs), avoid forking heavy upstream libraries, and push every genre-specific feature request into scriptable `.pxs` packs rather than core engine code.
- **Build in Public with Playable Links**: Pair every weekly progress clip with a live `?manifest=...` URL so prospective creators and players can test each milestone in one click with zero installation.
