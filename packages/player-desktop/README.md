# PixoSpritz Desktop (`packages/player-desktop`)

Offline desktop shell for **PixoSpritz Studio** and **PixoSpritz Console** powered by **Tauri v2** (`src-tauri/` + `src/tauriBridge.js`).

## Tauri v2 Architecture

- **Rust Backend (`src-tauri/src/lib.rs`)**: Implements native desktop commands (`.pxz`/`.pxpack`/`.pxa` file dialogs with authorized-path tracking, local save slot CRUD, universal `.pxa` avatar locker, multi-window Studio/Console launching, standalone executable export, CLI `--studio`/`--console`/file-open handling, and fullscreen toggle).
- **Frontend Bridge (`src/tauriBridge.js`)**: Automatically exposes `window.pixosDesktop` when running inside a Tauri v2 WebView.
- **Native File Associations (`src-tauri/tauri.conf.json`)**: Registers `.pxz`, `.pxpack`, and `.pxa` extensions on macOS, Windows, and Linux.

## Prerequisites

Install the Rust toolchain via [rustup](https://rustup.rs/):

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

## Run & Build

```bash
# Build the bundled Studio + Console frontend first
npm run build:site-bundle

# Launch Tauri v2 Console in development mode
npm run start -w pixospritz-player-desktop

# Launch Tauri v2 Studio in development mode
npm run start:studio -w pixospritz-player-desktop

# Build native installers (.dmg / .msi / .AppImage) for Console + Studio
npm run dist -w pixospritz-player-desktop
```
