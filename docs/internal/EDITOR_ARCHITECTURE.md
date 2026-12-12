# Studio IDE Architecture (`packages/editor`)

`packages/editor` is a React 18 + Vite Studio IDE organized into four creator perspectives (`World`, `Story`, `Craft`, `Code`) defined in `src/shell/perspectives.js`.

## File-to-Tool Routing (`src/shell/toolRegistry.js`)

Every file opened from the asset catalog or cross-tool links resolves through `toolRegistry.js`:

- **World:** `world-overview` (registered tool), `map-editor` (`maps/<id>/map.json`)
- **Story:** `cutscene-tool` (`cutscenes/*.pxc`), `mode-editor` (`modes/<id>/mode.json` and `modes/*.json`), `hud-editor` (`hud/*.json`, `*.hud.json`), `rpg-database` (`data/*.json`)
- **Craft:** `sprite-editor` (`sprites/**/*.json`), `character-builder` (`characters/*.json`), `avatar-viewer` (`*.pxa`), `tileset-editor`, `tile-editor`, `geometry-editor`, `vfx-skill-editor`, `model-preview`
- **Code:** `script-editor` (`*.pxs`), `shader-editor` (`*.pxsl`), `ai-generator`

`normalizeToolId()` in `src/shell/perspectives.js` maps legacy aliases (such as `project-overview` -> `world-overview` and `geometry-editor-3d` -> `geometry-editor`) to canonical tool IDs, and `getPerspectiveForTool()` returns `null` for unknown tool IDs.

## Cross-Tool Navigation (`CommandBus`)

`src/core/commands/commandBus.js` provides `openAssetReference(assetPath, options)`, wired in `src/app.jsx` to `handleAssetLink` so any tool (Map Editor, World Overview, RPG Database, Script Editor) can jump directly to a referenced asset without prop drilling.

## Shell Composition & Controller Hooks (`src/app.jsx`, `src/shared/hooks/`)

`src/app.jsx` orchestrates the shell layout and delegates focused workflows to controller hooks under `src/shared/hooks/` and `src/shell/`:

- `src/shell/useProjectArchitecture.js` — `BridgedProjectRepository`, `DocumentRegistry`, `ProjectStore`, `CommandBus`, `SaveCoordinator`, and `RecoveryJournal`
- `useWorkspaceTabs.js` — Open document tabs, active tab, dirty-tab close confirmation, preview Blob URL lifecycle, and keyboard tab cycling
- `useUnifiedHistory.js` — Unified undo/redo across focused tool handlers, `CommandBus`, and cross-asset `intentTransaction` actions (`New NPC`, `New Room`, `New Portal`, `New Quest`)
- `useProjectValidation.js` — Reactive package preflight validation (`runPreflightValidation`)
- `useDemoLoader.js` — Unified 7-demo catalog (including `balamb-garden`), remote cartridge loader with URL scheme guards, and `?demo=` / `?pxz=` / `?pack=` boot routing
- `useShellSave.js` — Shared `px:shell-save` and `px:tool-dirty` hook for editor tools
- `useModalManager.js`, `usePlaytestSession.js`, `useProjectLifecycle.js`, `useExportPipeline.js` — Dialogs, live Zone/Game playtesting (`Ctrl+T`), project lifecycle, and `.pxz` export state

## Single Save, Autosave & Recovery Path (`SaveCoordinator` + `RecoveryJournal`)

`SaveCoordinator.enableAutosave()` (owned by `useProjectArchitecture`) is the single autosave timer across the editor, flushing both `ProjectStore` dirty documents (`saveAll()`) and direct-tool dirty tabs (`px:shell-save`). Both `CommandBus` executions and direct `writeFile` mutations (via `recordDirectWrite`) are journaled into `RecoveryJournal` so uncommitted edits remain crash-recoverable across reloads.

## Unified Undo / Redo Precedence (`useUnifiedHistory.js`)

`Ctrl+Z`, `Ctrl+Shift+Z`, `Ctrl+Y`, and the shell toolbar Undo/Redo buttons route through `resolveUnifiedHistoryState` with one deterministic precedence order:

1. **Focused tool handler** (`bus.undoHandler`, e.g. `useMapHistory` in `UnifiedMapEditor`) when it has an available undo/redo step.
2. **Most recent action** between the global `CommandBus` stack and the cross-asset `intentTransaction` stack (by timestamp).

## Map Editor & SpritzCut Authoring Models

- **Map Editor (`src/map-editor/`)**: `useMapHistory.js` (`MapHistoryStore` + `useSyncExternalStore`) provides a single history source driving both React UI and synchronous CommandBus/keymap queries without mirrored refs. Pure grid/brush/autotile/height operations live in `src/map-editor/model/mapBrushOps.js`.
- **SpritzCut (`src/cutscene-tool/`)**: `src/cutscene-tool/model/pxcAdapter.js` parses `.pxc` scripts through the canonical `pixospritz-core` `PxcParser`, preserving lossless round-trip serialization and feeding `FlowView.jsx` from canonical AST nodes.

## Validation (`src/core/validation/preflightValidator.js`)

Both the live Problems panel (`useProjectValidation`) and the Export dialog (`ExportDialog.jsx`) share `runPreflightValidation(zip)`, verifying manifest schema/semantics, map/sprite/tileset/portal/script references, PNG dimensions, and the 64 MB ARM memory budget.

## Shared UI Primitives (`@pixospritz/ui`)

`packages/ui/src/index.jsx` exports shared design-system primitives (`Button`, `Input`, `Select`, `Panel`, `Tabs`, `Tooltip`, `IconButton`, `Divider`, `Toast`, `Modal` with focus trap) re-exported via `packages/editor/src/ui/index.js`.
