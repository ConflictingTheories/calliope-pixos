#!/usr/bin/env node
/**
 * Builds slim desktop bundles for Tauri:
 *   --target=player  -> packages/player-desktop/dist-player/ (ONLY console/, zero Studio/Monaco bloat)
 *   --target=studio  -> packages/player-desktop/dist-studio/ (editor/ + console/ for playtesting)
 *   (no flag)        -> builds both dist-player/ and dist-studio/ (plus dist-desktop/ alias)
 *
 * Usage:
 *   node scripts/build-desktop-bundle.mjs --target=player
 *   node scripts/build-desktop-bundle.mjs --target=studio
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const DESKTOP_ROOT = path.join(REPO_ROOT, 'packages', 'player-desktop');

const targetArg = process.argv.find(a => a.startsWith('--target='))?.split('=')[1] || 'all';
const buildPlayer = targetArg === 'all' || targetArg === 'player';
const buildStudio = targetArg === 'all' || targetArg === 'studio';

function run(cmd) {
  execSync(cmd, { cwd: REPO_ROOT, stdio: 'inherit' });
}

run('npm run build:script');
run('npm run build:core-js');
run('npm run build:console');
if (buildStudio) {
  run('npm run build:editor');
}

const consoleBuildDir = path.join(REPO_ROOT, 'packages', 'console', 'build');
const editorBuildDir = path.join(REPO_ROOT, 'packages', 'editor', 'build');
const editorDemosDir = path.join(editorBuildDir, 'demos');

if (buildPlayer) {
  const playerOut = path.join(DESKTOP_ROOT, 'dist-player');
  fs.rmSync(playerOut, { recursive: true, force: true });
  fs.mkdirSync(playerOut, { recursive: true });
  fs.cpSync(consoleBuildDir, path.join(playerOut, 'console'), { recursive: true });
  console.log(`[build-desktop-bundle] Slim Player-only bundle ready at ${playerOut}`);
}

if (buildStudio) {
  const studioOut = path.join(DESKTOP_ROOT, 'dist-studio');
  fs.rmSync(studioOut, { recursive: true, force: true });
  fs.mkdirSync(studioOut, { recursive: true });
  fs.cpSync(consoleBuildDir, path.join(studioOut, 'console'), { recursive: true });
  fs.cpSync(editorBuildDir, path.join(studioOut, 'editor'), {
    recursive: true,
    filter: src => src !== editorDemosDir && !src.startsWith(`${editorDemosDir}${path.sep}`),
  });
  console.log(`[build-desktop-bundle] Studio desktop bundle ready at ${studioOut}`);
}
