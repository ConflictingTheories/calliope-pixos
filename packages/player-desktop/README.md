# pixospritz-player-desktop

Electron desktop player and standalone distribution wrapper for PixoSpritz `.pxz` games on macOS, Windows, and Linux.

## How It Works

`packages/player-desktop` embeds the built web runtime from `packages/console/build` inside a sandboxed Electron `BrowserWindow` (`contextIsolation: true`, `nodeIntegration: false`) with IPC save-slot persistence under Electron's `app.getPath('userData')/saves`.

### Standalone Bundled Game Mode

Place a `.pxz` package at `assets/game.pxz` (inside `packages/player-desktop/`, supplied at bundle time) before running `electron-builder`. At startup, `main.cjs` detects `assets/game.pxz`, automatically infers standalone mode to hide the package chooser chrome, and boots straight into the bundled game — suitable for itch.io, Steam, and direct desktop builds.

### Interactive Player Mode

When no `assets/game.pxz` is bundled, users can open `.pxz` / `.zip` packages from disk or launch `.pxz` files directly via OS file associations.

## Scripts

```bash
# Build the web console runtime first
npm run build:console

# Launch Electron locally
npm run start -w pixospritz-player-desktop

# Package platform distributables
npm run dist:mac -w pixospritz-player-desktop
npm run dist:win -w pixospritz-player-desktop
npm run dist:linux -w pixospritz-player-desktop
```
