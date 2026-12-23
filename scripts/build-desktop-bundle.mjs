#!/usr/bin/env node
/**
 * Builds a slim desktop bundle for Tauri (`packages/player-desktop/dist-desktop/`)
 * containing ONLY `console/` and `editor/` without the marketing site, synced docs,
 * or ~125 MB of demo `.pxz` archives.
 *
 * Usage: node scripts/build-desktop-bundle.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(REPO_ROOT, 'packages', 'player-desktop', 'dist-desktop');

function run(cmd) {
  execSync(cmd, { cwd: REPO_ROOT, stdio: 'inherit' });
}

run('npm run build:script');
run('npm run build:core-js');
run('npm run build:console');
run('npm run build:editor');

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

const consoleBuildDir = path.join(REPO_ROOT, 'packages', 'console', 'build');
const editorBuildDir = path.join(REPO_ROOT, 'packages', 'editor', 'build');
const editorDemosDir = path.join(editorBuildDir, 'demos');

fs.cpSync(consoleBuildDir, path.join(OUT_DIR, 'console'), {
  recursive: true,
});
fs.cpSync(editorBuildDir, path.join(OUT_DIR, 'editor'), {
  recursive: true,
  filter: src => src !== editorDemosDir && !src.startsWith(`${editorDemosDir}${path.sep}`),
});

console.log(`[build-desktop-bundle] Slim desktop bundle ready at ${OUT_DIR}`);
