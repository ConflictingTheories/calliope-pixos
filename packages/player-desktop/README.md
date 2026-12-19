# PixoSpritz Desktop (`packages/player-desktop`)

Offline desktop shell for **PixoSpritz Studio** and **PixoSpritz Console** — migrated to **Tauri v2** (`src-tauri/` + `src/tauriBridge.js`) with full `window.pixosDesktop` IPC parity alongside the legacy Electron wrapper (`main.cjs` / `preload.cjs`).

## Tauri v2 Architecture

- **Rust Backend (`src-tauri/src/lib.rs`)**: Implements all 20 native desktop commands (`.pxz`/`.pxpack`/`.pxa` file dialogs with authorized-path tracking, local save slot CRUD, universal `.pxa` avatar locker, multi-window Studio/Console launching, CLI `--studio`/`--console`/file-open handling, and fullscreen toggle).
- **Frontend Bridge (`src/tauriBridge.js`)**: Automatically exposes `window.pixosDesktop` when running inside a Tauri v2 WebView, matching Electron's `preload.cjs` API surface 1-to-1.
- **Native File Associations (`src-tauri/tauri.conf.json`)**: Registers `.pxz`, `.pxpack`, and `.pxa` extensions on macOS, Windows, and Linux.

## Prerequisites (Tauri v2)

Install the Rust toolchain via [rustup](https://rustup.rs/):

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

## Run & Build

```bash
# Build the bundled Studio + Console frontend first
npm run build:site-bundle

# Launch Tauri v2 in development mode
npm run tauri:dev -w pixospritz-player-desktop

# Build native installers (.dmg / .msi / .AppImage)
npm run tauri:build -w pixospritz-player-desktop
```

## Legacy Electron Scripts

Existing Electron scripts (`npm run start`, `npm run dist`) remain available during transition.
