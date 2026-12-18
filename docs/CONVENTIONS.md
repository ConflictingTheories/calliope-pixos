# Calliope / PixoSpritz Naming, Composition & Architecture Conventions

This document defines the canonical file naming, module structure, dependency injection, and documentation conventions across all packages in the `calliope-pixos` monorepo. Automated enforcement lives in `eslint.config.js` (`pixos-conventions/*`) and `scripts/check-contracts.mjs`.

## 1. File & Directory Naming

| Category                                         | Convention                                                               | Examples                                                                             | Anti-Patterns                                   |
| ------------------------------------------------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ | ----------------------------------------------- |
| **Directories**                                  | `kebab-case`                                                             | `map-editor/`, `ai-generator/`, `core-js/`                                           | `MapEditor/`, `ai_generator/`                   |
| **Class & Subsystem Modules (`.js`)**            | `PascalCase` matching the exported class                                 | `RenderManager.js`, `PhysicsManager.js`, `CutsceneManager.js`, `Zone.js`, `World.js` | `manager.js`, `zone.js`, `camera.js`            |
| **Managers**                                     | `<Domain>Manager.js` (never bare `manager.js`)                           | `InputManager.js`, `ModeManager.js`, `NetworkManager.js`, `ResourceManager.js`       | `input/manager.js`, `net/manager.js`            |
| **Utility, Service & Helper Modules (`.js`)**    | `camelCase`                                                              | `debugLogger.js`, `extendsUtils.js`, `aiService.js`, `stateStore.js`                 | `debug-logger.js`, `ai-service.js`              |
| **React Components (`.jsx` default export)**     | `PascalCase` matching the component                                      | `UnifiedMapEditor.jsx`, `TilesetEditor.jsx`, `ExportDialog.jsx`                      | `shader-preview.jsx`, `tileEditor.jsx`          |
| **React Hooks & JSX Factories (`.js` / `.jsx`)** | `camelCase` (`use*` for hooks, named exports only for JSX factories)     | `useToolOpeners.jsx`, `useRepositoryDocument.js`, `mapOpener.jsx`                    | `UseHistory.js`, `undo-hook.js`                 |
| **Barrel Entry Points**                          | `index.js` or `index.jsx`                                                | `map-editor/index.jsx`, `engine/core/index.js`                                       | Importing internal paths across tool boundaries |
| **Tests**                                        | `*.test.{js,jsx,ts,tsx}` or `*.spec.{js,jsx,ts,tsx}` inside `__tests__/` | `packages/core-js/__tests__/fixed-step.test.js`                                      | Ad-hoc scripts in `src/`                        |
| **C / Header Files (`core-c`)**                  | `snake_case` prefixed with `px_`                                         | `px_engine.c`, `px_physics.h`                                                        | Mixed camelCase in C                            |

### Rationale

- **No generic `manager.js` files**: Searching for a file by name (`Cmd+P` / quick-open) or reading stack traces should unambiguously identify the subsystem (`RenderManager.js` instead of 7 identical `manager.js` tabs).
- **No kebab-case `.js`/`.jsx` source modules**: Directories use `kebab-case`, while JS/JSX modules use `PascalCase` (classes/components) or `camelCase` (utilities/services/hooks), matching the JavaScript identifiers they export.

## 2. Editor Tool Composition

Every tool directory under `packages/editor/src/tools/<tool-name>/` (and asset previewer under `packages/editor/src/previews/<preview-name>/`) exposes a uniform `index.jsx` barrel entry point:

- Re-exports the primary tool component as `default` (plus named exports for subcomponents or helpers where applicable).
- Keeps internal implementation files (`model/`, `panels/`, `render/`, `hooks/`, `__tests__/`) encapsulated behind the barrel.
- Shell registration (`packages/editor/src/shell/toolRegistry.js`) and `useRepositoryDocument` (`packages/editor/src/shared/hooks/useRepositoryDocument.js`) keep document lifecycle, undo/redo, and save coordination uniform across tools.
- Canonical editor CSS tokens live in `packages/editor/src/shared/styles/design-system.css`, while shared UI primitives live in `@pixospritz/ui`.

## 3. Core Engine Composition & Dependency Injection (`EngineContext`)

`GLEngine` (`packages/core-js/src/engine/core/index.js`) owns a single explicit `EngineContext` (`packages/core-js/src/engine/core/EngineContext.js`) created **before** subsystem instantiation:

1. **Register every subsystem at construction (or `init()` for WebGL-dependent subsystems)** via `this.context.registerService(key, instance)`:
   - Core services: `network`, `hud`, `input`, `database`, `unitDatabase`, `store`, `flags`, `cutscenes`, `modes`, `events`, `scenePicker`, `physics`, `saves`, `trophies`, `audio`, `uiFocus`, `ui`, `menus`, `localization`, `avatars`, `pixelVfx`, `identity`, `permissions`.
   - WebGL-initialized services (registered in `init()`): `resources`, `renderer`.
2. **Consume dependencies via `engine.getContext()` (or typed `EngineContext` getters)** rather than implicit `window.__pixos*` globals.
3. **Avoid circular cross-subsystem reach-through**: Prefer `context.events` for decoupled notifications and `context.getService(name)` / typed getters (`context.physics`, `context.renderer`, `context.flags`) for explicit dependencies.

## 4. Hover Documentation & Concrete Types

- Every function, method, and exported helper across `packages/*/src` must have complete Hover documentation (JSDoc for JS/JSX/TS/TSX; Doxygen for `core-c`).
- Use concrete domain types (`GLEngine`, `EngineContext`, `Zone`, `World`, `RenderManager`, `PxcPlayer`, `SpritzPlayer`, or explicit inline `{ prop: type }` shapes) rather than bare `{Object}`, `{*}`, or `{Array}`.

## 5. Automated Lint Enforcement

`eslint.config.js` enforces these conventions via the built-in `pixos-conventions` plugin:

- `pixos-conventions/no-generic-manager-filename` — fails lint if any `packages/*/src/` file is named `manager.js` or `manager.jsx`.
- `pixos-conventions/consistent-filename` — fails lint on kebab-case `.js`/`.jsx` source modules inside `packages/*/src/`, non-PascalCase React component `.jsx` files (excluding `index.jsx`, `app.jsx`, `main.jsx`, and `use*.jsx`), and lowercase default-exported class modules in `packages/core-js/src/engine/core/`.
