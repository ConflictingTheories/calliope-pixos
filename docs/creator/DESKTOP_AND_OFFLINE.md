# Desktop & Offline Play (Tauri v2 + PWA)

PixoSpritz is built **local-first**: both **PixoSpritz Studio** and **PixoSpritz Console** work offline in modern browsers and as a lightweight native desktop application powered by **Tauri v2** (`packages/player-desktop`).

## 1. Tauri v2 Native Desktop App (`packages/player-desktop`)

Compared to bundling Chromium in Electron (~150 MB+), Tauri v2 uses the OS native WebView (WKWebView on macOS, WebView2 on Windows, WebKitGTK on Linux) with a compiled Rust backend (`src-tauri/src/lib.rs`):

- **Drop-in `window.pixosDesktop` Bridge (`src/tauriBridge.js`)**: Exposes identical file-dialog, save-slot, `.pxa` avatar locker, multi-window, and fullscreen APIs across Tauri v2 and legacy Electron.
- **OS File Associations**: Double-click `.pxz` cartridges, `.pxpack` asset kits, or `.pxa` avatars to open them directly in PixoSpritz Console or Studio.
- **Authorized Local File Security**: Local file reads are strictly gated to paths selected via native dialogs or passed on launch; save slots and avatar IDs are sanitized against path traversal.

### Building Native Desktop Installers

1. Install Rust (`rustup`) and build the frontend bundle (`npm run build:site-bundle`).
2. Run `npm run tauri:dev -w pixospritz-player-desktop` for local development or `npm run tauri:build -w pixospritz-player-desktop` to generate `.dmg`, `.msi`/`.exe`, or `.AppImage`/`.deb` packages.

## 2. Offline Saves & Portable `.pxa` Memory Cards

- **Local Saves**: Stored as JSON slots in the OS app-data `saves/` directory (`readSave`, `writeSave`, `listSaves`, `deleteSave`).
- **Portable Avatars (`.pxa`)**: Stored in the OS app-data `avatars/` directory and optionally synced to Cloudflare R2 via the Edge Memory Card Locker (`/api/cards`) when online.

## 3. Standalone Cartridge Exports

From PixoSpritz Studio (**Export**), creators can package any `.pxz` cartridge as:

- A portable `.pxz` archive playable in any web or desktop Console.
- A self-contained HTML5 / itch.io web bundle.
- A standalone desktop release by bundling `game.pxz` into the Tauri v2 resource directory.
