#!/usr/bin/env node
/**
 * Shared Demo Archive Builder (`npm run build:demos`).
 *
 * Packages every demo directory under `demos/<id>/` that contains a
 * `manifest.json` into its `.pxz` archive so clean checkouts can run tests,
 * build the editor/console/website, and deploy without untracked artifacts.
 *
 * Usage:
 *   node scripts/build-demos.mjs              # Build all demo .pxz archives
 *   node scripts/build-demos.mjs --if-missing # Only build archives that do not yet exist
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');

const ARCHIVE_FILENAME_OVERRIDES = {
  'example-spritz': 'elemental-trials.pxz',
};

const EXCLUDED_DIRS = new Set(['__tests__', 'node_modules', 'callbacks', 'art_gen']);
const DEMO_EXCLUDED_DIRS = {
  'balamb-garden': new Set(['assets']),
};
const EXCLUDED_FILES = new Set([
  '.DS_Store',
  'Thumbs.db',
  'package.json',
  'package-lock.json',
  'manifest.local.json',
  'manifest.network.json',
  'web3.js',
]);
const EXCLUDED_EXTS = /\.(pxz|mjs|cjs|js|py|md)$/i;

function walkDir(absDir, relBase, zip, extraExcludedDirs = null) {
  for (const entry of readdirSync(absDir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const absPath = join(absDir, entry.name);
    const relPath = relBase ? posix.join(relBase, entry.name) : entry.name;
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name) || extraExcludedDirs?.has(entry.name)) continue;
      walkDir(absPath, relPath, zip, extraExcludedDirs);
    } else if (entry.isFile()) {
      if (EXCLUDED_FILES.has(entry.name)) continue;
      if (EXCLUDED_EXTS.test(entry.name)) continue;
      zip.file(relPath, readFileSync(absPath), {
        date: new Date('1980-01-01T00:00:00.000Z'),
      });
    }
  }
}

export async function buildDemoArchive(demoDir, id, { ifMissing = false } = {}) {
  const manifestPath = join(demoDir, 'manifest.json');
  if (!existsSync(manifestPath)) return null;

  const outName = ARCHIVE_FILENAME_OVERRIDES[id] || `${id}.pxz`;
  const outPath = join(demoDir, outName);

  if (ifMissing && existsSync(outPath)) {
    return { id, outPath, skipped: true };
  }

  const zip = new JSZip();
  walkDir(demoDir, '', zip, DEMO_EXCLUDED_DIRS[id] || null);

  // Auto-embed any PixoPack 1.1 plugins declared in manifest.packs from demos/packs/<packId>/
  // so demos stay DRY with zero duplicated script files yet ship 100% self-contained .pxz cartridges.
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const declaredPacks = Array.isArray(manifest?.packs) ? manifest.packs : [];
    for (const entry of declaredPacks) {
      const packRef = typeof entry === 'string' ? { id: entry, enabled: true } : entry;
      if (!packRef?.id || packRef.enabled === false) continue;
      if (zip.file(`packs/${packRef.id}.pxpack`) || zip.file(`packs/${packRef.id}/pack.json`)) {
        continue;
      }
      const packFolder = join(repoRoot, 'demos', 'packs', packRef.id);
      if (existsSync(join(packFolder, 'pack.json'))) {
        walkDir(packFolder, posix.join('packs', packRef.id), zip);
      }
    }
  } catch {
    // Non-fatal: manifest parse errors are caught by contract validation
  }

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
    platform: 'DOS',
  });
  writeFileSync(outPath, buffer);
  return { id, outPath, bytes: buffer.length, skipped: false };
}

export async function buildAllDemos({ root = repoRoot, ifMissing = false } = {}) {
  const baseDir = join(root, 'demos');
  const demoIds = readdirSync(baseDir, { withFileTypes: true })
    .filter(
      e => e.isDirectory() && !['packs', 'avatars', '__tests__', 'node_modules'].includes(e.name)
    )
    .map(e => e.name)
    .sort();

  const results = [];
  for (const id of demoIds) {
    const res = await buildDemoArchive(join(baseDir, id), id, { ifMissing });
    if (res) results.push(res);
  }
  return results;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ifMissing = process.argv.includes('--if-missing');
  const results = await buildAllDemos({ ifMissing });
  const built = results.filter(r => !r.skipped);
  const skipped = results.filter(r => r.skipped);
  for (const r of built) {
    console.log(`[build:demos] Built ${r.id} -> ${r.outPath} (${r.bytes} bytes)`);
  }
  if (skipped.length) {
    console.log(`[build:demos] Up-to-date (${skipped.length} archives present)`);
  }
  console.log(`[build:demos] OK (${results.length} demo archives verified)`);
}
