# Studio IDE Architecture (`packages/editor`)

`packages/editor` is a React 18 + Vite Studio IDE organized into four creator perspectives (`World`, `Story`, `Craft`, `Code`) defined in `src/shell/perspectives.js`.

## File-to-Tool Routing (`src/shell/toolRegistry.js`)

Every file opened from the asset catalog or cross-tool links resolves through `toolRegistry.js`:

- **World:** `world-overview` (registered tool), `map-editor` (`maps/<id>/map.json`)
- **Story:** `cutscene-editor` (`cutscenes/*.pxc`), `mode-editor` (`modes/<id>/mode.json` and `modes/*.json`), `hud-editor` (`hud/*.json`, `*.hud.json`), `rpg-database` (`data/*.json`)
- **Craft:** `sprite-editor` (`sprites/**/*.json`), `character-designer` (`characters/*.json`), `avatar-viewer` (`*.pxa`), `tileset-editor`, `block-editor`, `vfx-editor`, `model-viewer`
- **Code:** `script-editor` (`*.pxs`), `shader-editor` (`*.pxsl`), `ai-generator`

## Cross-Tool Navigation (`CommandBus`)

`src/core/commands/commandBus.js` provides `openAssetReference(assetPath, options)`, wired in `src/app.jsx` to `handleAssetLink` so any tool (Map Editor, World Overview, RPG Database, Script Editor) can jump directly to a referenced asset without prop drilling.

## Shell State Hooks (`src/shared/hooks/`)

Core editor shell orchestration is split into five focused hooks:

- `useWorkspaceTabs.js` — Open document tabs, active tab, dirty state
- `useModalManager.js` — Dialogs, project settings, command palette, export modals
- `usePlaytestSession.js` — Live Zone / Game playtesting (`Ctrl+T`) and auto-save
- `useProjectLifecycle.js` — Opening, creating, switching, and persisting projects
- `useExportPipeline.js` — `.pxz` cartridge export and manifest validation

## Shared UI Primitives (`@pixospritz/ui`)

`packages/ui/src/index.jsx` exports shared design-system primitives (`Button`, `Input`, `Select`, `Panel`, `Tabs`, `Tooltip`, `IconButton`, `Divider`, `Toast`, `ToolInspectorLayout`) re-exported via `packages/editor/src/ui/index.js`.
