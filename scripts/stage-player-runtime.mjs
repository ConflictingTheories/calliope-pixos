#!/usr/bin/env node
/**
 * Stages the built slim Player-only Tauri runtime bundle into
 * `packages/player-desktop/src-tauri/player-runtime/` so that
 * `PixoSpritz Studio` embeds a slim Console-only runtime for
 * `export_executable()` (never cloning Studio/Monaco into exported games).
 *
 * Usage: node scripts/stage-player-runtime.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const TAURI_ROOT = path.join(REPO_ROOT, 'packages', 'player-desktop', 'src-tauri');
const TARGET_RELEASE = path.join(TAURI_ROOT, 'target', 'release');
const STAGE_DIR = path.join(TAURI_ROOT, 'player-runtime');

fs.rmSync(STAGE_DIR, { recursive: true, force: true });
fs.mkdirSync(STAGE_DIR, { recursive: true });

const macBundle = path.join(TARGET_RELEASE, 'bundle', 'macos', 'PixoSpritz.app');
if (fs.existsSync(macBundle)) {
  fs.cpSync(macBundle, path.join(STAGE_DIR, 'PixoSpritz.app'), { recursive: true });
  console.log(`[stage-player-runtime] Staged macOS slim player: ${path.join(STAGE_DIR, 'PixoSpritz.app')}`);
  process.exit(0);
}

const winBin = path.join(TARGET_RELEASE, 'pixospritz-desktop.exe');
if (fs.existsSync(winBin)) {
  fs.copyFileSync(winBin, path.join(STAGE_DIR, 'pixospritz-player.exe'));
  console.log(`[stage-player-runtime] Staged Windows slim player: ${path.join(STAGE_DIR, 'pixospritz-player.exe')}`);
  process.exit(0);
}

const linuxBin = path.join(TARGET_RELEASE, 'pixospritz-desktop');
if (fs.existsSync(linuxBin)) {
  fs.copyFileSync(linuxBin, path.join(STAGE_DIR, 'pixospritz-player'));
  fs.chmodSync(path.join(STAGE_DIR, 'pixospritz-player'), 0o755);
  console.log(`[stage-player-runtime] Staged Linux slim player: ${path.join(STAGE_DIR, 'pixospritz-player')}`);
  process.exit(0);
}

// Keep directory valid with a placeholder README if run before a native Tauri build
fs.writeFileSync(
  path.join(STAGE_DIR, 'README.txt'),
  'Run `npm run tauri:build` before `npm run tauri:build:studio` to stage the slim Player-only runtime here.\n',
  'utf8'
);
console.log('[stage-player-runtime] No native release binary found yet; wrote placeholder README.');
