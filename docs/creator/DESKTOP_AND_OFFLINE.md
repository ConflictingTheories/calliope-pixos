# Desktop Suite & Offline Mode Guide

The **PixoSpritz Desktop Suite** bundles both **PixoSpritz Studio** (the full creator IDE) and the **PixoSpritz Console Player** in a single standalone desktop app for macOS, Windows, and Linux.

## 1. 100% Offline, No Account Required

You do **not** need a PixoSpritz account or an internet connection to build, edit, mod, playtest, or export `.pxz` games on Desktop.

| Feature                                            | Offline Desktop       | Online Account |
| -------------------------------------------------- | --------------------- | -------------- |
| Full PixoSpritz Studio (World, Story, Craft, Code) | Included              | Included       |
| Open & save local `.pxz` / project folders         | Included              | Included       |
| Playtest & standalone Console Player               | Included              | Included       |
| Import local `.pxpack` asset packs & custom art    | Included              | Included       |
| Publish to Game Gallery / Asset Store              | Disabled offline      | Enabled        |
| Cloud Avatar (`.pxa`) & Trophy Sync                | Disabled offline      | Enabled        |
| Remote Multiplayer Server Sessions                 | Requires LAN/Internet | Enabled        |

Account-only features display a clear offline badge in Desktop Studio so they never block your workflow or throw unexpected network errors.

## 2. Switching Between Studio and Console Player

- **Menu Bar**: Use **Mode → Open PixoSpritz Studio** or **Mode → Open Console Player** to switch or run both windows side by side.
- **Command Line Flags**:
  - Launch directly into Studio: `pixospritz --studio`
  - Launch directly into Console Player: `pixospritz --console`
  - Open a specific cartridge: `pixospritz /path/to/my-world.pxz`

## 3. Building the Desktop App from Source

```bash
npm run build --workspace=pixospritz-console
npm run build --workspace=pixospritz-editor
npm run dist --workspace=pixospritz-player-desktop
```

The Electron packager bundles `packages/console/build` and `packages/editor/build` into a single native installer (DMG/ZIP on macOS, NSIS/Portable on Windows, AppImage/DEB on Linux).
