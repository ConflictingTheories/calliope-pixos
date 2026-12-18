# pixospritz-editor

PixoSpritz Studio IDE — visual development environment for `.pxz` Spritz worlds.

## Development

```bash
npm run dev:editor
npm run build:editor
npm test -- packages/editor
```

## Package Structure

```text
src/
├── app.jsx                # Main studio shell & tab router
├── core/                  # Project repository, store, CommandBus, validation, recovery
├── shell/                 # Studio Workspaces (perspectives.js), toolRegistry.js, IconRail, CommandPalette
├── shared/                # Shared hooks (useShellSave, useUndoHistory, useWorkspaceTabs) & components
├── project/               # Project settings & world overview
├── onboarding/            # First-time wizard & starter quests
├── zip-manager/           # Project packaging, export & NewFileDialog
└── tools/                 # Studio tool modules (map-editor, sprite-editor, tileset-editor,
                           # tile-editor, geometry-editor, cutscene-tool, script-editor,
                           # character-builder, game-database, vfx-skill-editor, hud-editor,
                           # menu-editor, mode-editor, shader-editor, skybox-editor,
                           # ai-generator, world-inspectors, model-preview, image-preview, audio-preview)
```

## Documentation

- [Studio IDE Guide](../../docs/creator/STUDIO_IDE.md)
- [Studio IDE Architecture](../../docs/internal/EDITOR_ARCHITECTURE.md)
