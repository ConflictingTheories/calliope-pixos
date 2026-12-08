#!/usr/bin/env node
/**
 * Pixozine Hub Catalog Generator (Roadmap §3.3).
 *
 * Scans `packages/demos/<id>/manifest.json` and produces a standardized
 * `packages/website/catalog.json` feed consumable by the Web Console,
 * Desktop Player, and handheld Wi-Fi Cartridge Browser.
 *
 * Usage: node scripts/build-catalog.mjs
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const outPath = join(repoRoot, 'packages', 'website', 'catalog.json');

function sha256File(filePath) {
  const hash = createHash('sha256');
  hash.update(readFileSync(filePath));
  return hash.digest('hex');
}

export function buildCatalog({ root = repoRoot } = {}) {
  const baseDemosDir = join(root, 'packages', 'demos');
  const entries = readdirSync(baseDemosDir, { withFileTypes: true })
    .filter(e => e.isDirectory() && e.name !== 'packs')
    .map(e => e.name)
    .sort();

  const cartridges = [];
  for (const id of entries) {
    const dir = join(baseDemosDir, id);
    const manifestPath = join(dir, 'manifest.json');
    if (!existsSync(manifestPath)) continue;

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const pxzPath = join(dir, `${id}.pxz`);
    const hasArchive = existsSync(pxzPath);

    cartridges.push({
      id,
      title: manifest.title || manifest.name || id,
      version: manifest.version || '1.0.0',
      specVersion: manifest.specVersion || '1.1.0',
      description: manifest.description || '',
      author: manifest.author || 'PixoSpritz',
      initialZones: Array.isArray(manifest.initialZones) ? manifest.initialZones : [],
      modes: Array.isArray(manifest.modes) ? manifest.modes : [],
      manifestUrl: `/packages/demos/${id}/manifest.json`,
      manifestSha256: sha256File(manifestPath),
      ...(hasArchive
        ? {
            archiveUrl: `/packages/demos/${id}/${id}.pxz`,
            archiveBytes: statSync(pxzPath).size,
            archiveSha256: sha256File(pxzPath),
          }
        : {}),
      sourcePath: `packages/demos/${id}`,
    });
  }

  return {
    schemaVersion: '1.0.0',
    hub: 'PixoSpritz Pixozine Catalog',
    count: cartridges.length,
    cartridges,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const catalog = buildCatalog();
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(catalog, null, 2) + '\n', 'utf8');
  console.log(`[catalog] Wrote ${catalog.count} cartridges to ${outPath}`);
}
