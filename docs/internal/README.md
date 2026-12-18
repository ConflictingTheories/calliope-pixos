# PixoSpritz Internal Engineering Documentation

Developer-facing architecture, subsystem internals, cross-platform parity, and contribution guides for maintainers of the `calliope-pixos` monorepo.

## Guides

- [Monorepo Architecture](ARCHITECTURE.md) — Package dependency graph, build order, and shared contracts (`specs`, `math`, `script`, `ui`).
- [`core-js` Runtime Internals](CORE_JS_INTERNALS.md) — `GLEngine`, `SpritzPlayer`, modular `PixoScriptLibrary` bindings, shared `PxcParser`, `CutsceneManager`, and world/mode lifecycles.
- [Studio IDE Architecture](EDITOR_ARCHITECTURE.md) — Workspaces, `toolRegistry.js` file routing, `CommandBus` (`openAssetReference`), decomposed hooks, and `@pixospritz/ui` primitives.
- [Rendering & VFX Internals](RENDERING_AND_VFX.md) — WebGL2 render pipeline, HDR post-processing, lighting, skyboxes, transitions, and `PixelVfxOverlayRenderer`.
- [Cutscene Internals](CUTSCENE_INTERNALS.md) — `PxcParser` AST, `PxcPlayer` state machine, `CutsceneManager`, and preview/runtime parity.
- [Cross-Platform Parity (`core-js` / `core-c`)](CROSS_PLATFORM_PARITY.md) — Spec-driven parity across WebGL2, Electron desktop, and native C/OpenGL ES/Lua 5.4.
- [Contributing & Verification](CONTRIBUTING.md) — Local setup, formatting, lint budget, unit/conformance testing, and `npm run verify`.
