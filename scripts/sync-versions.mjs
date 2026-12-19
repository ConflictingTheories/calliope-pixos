#!/usr/bin/env node
/**
 * Keeps every workspace package version in lockstep with the monorepo root.
 *
 * Usage:
 *   node scripts/sync-versions.mjs           # rewrite drifted package versions
 *   node scripts/sync-versions.mjs --check   # exit 1 if anything drifted (CI)
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const checkOnly = process.argv.includes('--check');
const rootVersion = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const packagesDir = join(root, 'packages');
const drifted = [];
let updated = 0;

for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const manifestPath = join(packagesDir, entry.name, 'package.json');
  if (!existsSync(manifestPath)) continue;
  const raw = readFileSync(manifestPath, 'utf8');
  const manifest = JSON.parse(raw);
  if (manifest.version === rootVersion) continue;
  drifted.push(`${manifest.name}: ${manifest.version} -> ${rootVersion}`);
  if (checkOnly) continue;
  // Replace only the version literal so the manifest's formatting stays intact.
  const next = raw.replace(/("version"\s*:\s*")[^"]+(")/, `$1${rootVersion}$2`);
  writeFileSync(manifestPath, next);
  updated++;
}

if (drifted.length === 0) {
  console.info(`[sync-versions] all workspace packages match ${rootVersion}`);
} else if (checkOnly) {
  console.error(`[sync-versions] version drift against root ${rootVersion}:`);
  for (const line of drifted) console.error(`  - ${line}`);
  process.exit(1);
} else {
  console.info(`[sync-versions] aligned ${updated} package(s) to ${rootVersion}:`);
  for (const line of drifted) console.info(`  - ${line}`);
}
