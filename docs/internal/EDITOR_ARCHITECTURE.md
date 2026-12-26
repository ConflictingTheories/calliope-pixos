# Studio IDE Architecture (`packages/editor`)

`packages/editor` is a React 18 + Vite Studio IDE organized around a single canonical **7-Workspace** mental model grouped into **3 semantic bands** (`Space`, `Play`, `Tech`) defined in `src/shell/perspectives.js`. The shell (`src/app.jsx`) composes the layout, tab bar, tool rail, modal stack, and playtest controls, delegating focused workflows to controller hooks under `src/shared/hooks/` and `src/shell/`.

## Workspace & Tool ID Canonical Map

Workspace membership and tool IDs are declared in `STUDIO_WORKSPACES` (`src/shell/perspectives.js`):

| Band      | Workspace            | Default Tool           | Tools (canonical IDs)                                                                                            |
| --------- | -------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Space** | `world` (World)      | `world-overview`       | `world-overview`, `map-editor` (2.5HD Map + Skybox & Atmosphere)                                                 |
| **Space** | `tilesets` (Tiles)   | `tileset-editor`       | `tileset-editor` (Tileset Studio: Atlas, 3D Bricks, Composite Tiles & Sandbox)                                   |
| **Space** | `characters` (Chars) | `sprite-editor`        | `sprite-editor` (Sprite Studio: Slice + 3D Bake), `character-builder` (Character + .pxa Studio), `model-preview` |
| **Play**  | `story` (Story)      | `cutscene-tool`        | `cutscene-tool`, `vfx-skill-editor`                                                                              |
| **Play**  | `systems` (Systems)  | `game-database-editor` | `game-database-editor`, `mode-editor`, `pack-plugins`                                                            |
| **Play**  | `ui` (UI)            | `hud-editor`           | `hud-editor` (UI & HUD Studio: HUD, 9-Slice Themes, Mobile Pad & Menus)                                          |
| **Tech**  | `code` (Code)        | `script-editor`        | `script-editor`, `shader-editor`, `network-editor`, `ai-generator` (optional), `update-tracker`                  |

_(Internal `PERSPECTIVES` is retained for compatibility grouping in `getPerspectiveForTool`, `useWorkspaceTabs`, and rail helpers.)_

### Tool ID normalization (`normalizeToolId`)

`normalizeToolId(toolId)` in `src/shell/perspectives.js` normalizes consolidated and legacy tool IDs to their canonical Studio IDs (`'rpg-database-editor'` → `'game-database-editor'`, `'tile-editor' | 'geometry-editor' | 'tileset-studio'` → `'tileset-editor'`, `'skybox-editor'` → `'map-editor'`, `'sprite-baker'` → `'sprite-editor'`, `'avatar-viewer'` → `'character-builder'`, `'menu-editor'` → `'hud-editor'`, and falsy IDs → `'world-overview'`).

### Perspective lookup (`getPerspectiveForTool`)

`getPerspectiveForTool(toolId)` in `src/shell/perspectives.js` returns the owning internal perspective ID string, or `null` for unknown tool IDs. Callers must handle `null` explicitly; it does **not** fall back to `world`. The related `getDefaultToolForPerspective(perspectiveId)` returns `'world-overview'` only when the perspective ID itself is unknown.

## File-to-Tool Routing (`src/shell/toolRegistry.js`)

Every file opened from the asset catalog or cross-tool links resolves through `toolRegistry.js`. Registered tool IDs and their loaders:

- **World:** `world-overview`, `map-editor`, `portal-editor`, `light-editor`, `skybox-editor`, `image-preview`
- **Story:** `cutscene-tool`, `game-database-editor`, `mode-editor`, `pack-plugins`, `hud-editor`
- **Craft:** `sprite-editor` (consolidated with `sprite-baker`), `character-builder` (consolidated with `avatar-viewer`), `vfx-skill-editor`, `tileset-editor` (consolidated with `tile-editor` & `geometry-editor`), `model-preview`
- **Code:** `script-editor`, `shader-editor`, `ai-generator`

Auxiliary panels (`portal-editor`, `light-editor`, `behavior-editor`, `skybox-editor`, `image-preview`) each belong to the `world` perspective and are routed through the registry, not hardcoded in `app.jsx`.

## Cross-Tool Navigation (`CommandBus`)

`src/core/commands/commandBus.js` provides `openAssetReference(assetPath, options)`, wired in `src/app.jsx` to `handleAssetLink` so any tool (Map Editor, World Overview, RPG Database, Script Editor) can jump directly to a referenced asset without prop drilling. Commands are executed through the global `CommandBus` history so undo/redo is centralized.

## Shell Composition & Controller Hooks (`src/app.jsx`, `src/shared/hooks/`)

`src/app.jsx` orchestrates shell layout and delegates focused workflows to controller hooks. Each hook owns its slice of state and effects; `app.jsx` remains composition and routing only:

| Hook                     | File                                       | Owns                                                                                                                                                                             |
| ------------------------ | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useProjectArchitecture` | `src/shell/useProjectArchitecture.js`      | `BridgedProjectRepository`, `DocumentRegistry`, `ProjectStore`, `CommandBus`, `SaveCoordinator`, `RecoveryJournal`                                                               |
| `useWorkspaceTabs`       | `src/shared/hooks/useWorkspaceTabs.js`     | Open document tabs, active tab, dirty-tab close confirmation, preview Blob URL lifecycle, keyboard tab cycling                                                                   |
| `useUnifiedHistory`      | `src/shared/hooks/useUnifiedHistory.js`    | Unified undo/redo across focused tool handlers, `CommandBus`, and cross-asset `intentTransaction` actions (`New NPC`, `New Room`, `New Portal`, `New Quest`)                     |
| `useProjectValidation`   | `src/shared/hooks/useProjectValidation.js` | Reactive package preflight validation (`runPreflightValidation`)                                                                                                                 |
| `useDemoLoader`          | `src/shared/hooks/useDemoLoader.js`        | Unified 21-demo public original catalog (with dynamic fallback for additional demos), remote cartridge loader with URL scheme guards, `?demo=` / `?pxz=` / `?pack=` boot routing |
| `useShellSave`           | `src/shared/hooks/useShellSave.js`         | Shared `px:shell-save` and `px:tool-dirty` hook for editor tools                                                                                                                 |
| `useModalManager`        | `src/shared/hooks/useModalManager.js`      | Modal open/close state management                                                                                                                                                |
| `usePlaytestSession`     | `src/shared/hooks/usePlaytestSession.js`   | Live Zone/Game playtesting (`Ctrl+T`)                                                                                                                                            |
| `useProjectLifecycle`    | `src/shared/hooks/useProjectLifecycle.js`  | Project create/open/close/save-as, ZIP I/O                                                                                                                                       |
| `useExportPipeline`      | `src/shared/hooks/useExportPipeline.js`    | `.pxz` export state, download trigger                                                                                                                                            |

## Single Save, Autosave & Recovery Path (`SaveCoordinator` + `RecoveryJournal`)

`SaveCoordinator.enableAutosave()` (owned by `useProjectArchitecture`) is the single autosave timer across the editor, flushing both `ProjectStore` dirty documents (`saveAll()`) and direct-tool dirty tabs (`px:shell-save`). Both `CommandBus` executions and direct `writeFile` mutations (via `recordDirectWrite`) are journaled into `RecoveryJournal` so uncommitted edits remain crash-recoverable across reloads.

Tools should not call `writeFile` directly; they route through `useShellSave(tabId, handler)` which dispatches `px:shell-save`. SaveCoordinator listens for that event and performs the actual write.

## Unified Undo / Redo Precedence (`useUnifiedHistory.js`)

`Ctrl+Z`, `Ctrl+Shift+Z`, `Ctrl+Y`, and the shell toolbar Undo/Redo buttons route through `resolveUnifiedHistoryState` with one deterministic precedence order:

1. **Focused tool handler** (`bus.undoHandler`, e.g. `useMapHistory` in `UnifiedMapEditor`) when it has an available undo/redo step.
2. **Most recent action** between the global `CommandBus` stack and the cross-asset `intentTransaction` stack (by timestamp).

## Map Editor & SpritzCut Authoring Models

- **Map Editor (`src/tools/map-editor/`)**: `useMapHistory.js` (`MapHistoryStore` + `useSyncExternalStore`) provides a single history source driving both React UI and synchronous CommandBus/keymap queries without mirrored refs. Pure grid/brush/autotile/height operations live in `src/tools/map-editor/model/mapBrushOps.js`. The 3D viewport delegates directly to `pixospritz-core`'s `UnifiedViewportRenderer` (zero duplicate shader/lighting/post-processing code), and `AtmosphereAndLensPanel.jsx` exposes live controls for HDR tone mapping, Dual-Kawase bloom, SSAO, surface wetness, wind sway strength/direction, shadows, and fog with real-time `.pxz`-safe persistence.
- **SpritzCut (`src/tools/cutscene-tool/`)**: `src/tools/cutscene-tool/model/pxcAdapter.js` parses `.pxc` scripts through the canonical `pixospritz-core` `PxcParser`, preserving lossless round-trip serialization and feeding `FlowView.jsx` from canonical AST nodes. Preview renders through `CutscenePlayer.jsx`, which shares the same parser as the runtime `PxcPlayer` but implements a subset of directives (dialogue/blocking preview; camera/VFX/hitstop show as stage banners in preview, full execution in playtest).

## Validation (`src/core/validation/preflightValidator.js`)

Both the live Problems panel (`useProjectValidation`) and the Export dialog (`ExportDialog.jsx`) share `runPreflightValidation(zip)`, verifying manifest schema/semantics, map/sprite/tileset/portal/script references, PNG dimensions, and the 64 MB ARM memory budget.

## Shared UI Primitives (`@pixospritz/ui`)

`packages/ui/src/index.jsx` exports shared design-system primitives (`Button`, `Input`, `Select`, `Panel`, `Tabs`, `Tooltip`, `IconButton`, `Divider`, `Toast`, `Modal` with focus trap). `ToolInspectorLayout` in `packages/ui/src/index.jsx` is the canonical 2-column stage + inspector layout, though 18 of 24 registered tools currently render their own inspector chrome (listed in `TOOLS_WITH_OWN_INSPECTOR` in `src/shell/perspectives.js`).

## Known Divergences & Tech Debt

- `app.jsx` (~750 lines) and `UnifiedMapEditor.jsx` (~940 lines) delegate workflows to controller hooks, panels, and shared utilities (`colorUtils.js`, `stateMachine.js`, `debugLogger.js`), and `mapWebGLRenderer.js` (~115 lines) is a thin compatibility facade over `pixospritz-core`'s canonical `UnifiedViewportRenderer` (`vs.js`/`fs.js`, `resolveAtmosphereConfig`, `LightManager`, `ShadowManager`, `EffectManager`, `ViewportMeshBuilder`, and `DebugOverlayRenderer`).
- `SaveCoordinator.save()` has limited call sites outside tests; autosave is partially coordinated in the shell (see ED-04).
- `ToolInspectorLayout` is exported but unused by most tools (see ED-11).
