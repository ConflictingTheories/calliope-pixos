#!/usr/bin/env node
/**
 * PixoSpritz Hub Catalog Generator (Roadmap §3.3).
 *
 * Scans `packages/demos/<id>/manifest.json` and produces a standardized
 * `packages/website/catalog.json` feed consumable by the Web Console,
 * Desktop Player, and handheld Wi-Fi Cartridge Browser.
 *
 * Also validates `packages/website/data/ecosystem.json` so every `.pxpack`
 * listing points to an existing schema-valid `.pxpack` archive and every
 * `.pxz` listing points to an existing `.pxz` archive.
 *
 * Usage: node scripts/build-catalog.mjs
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { validatePackArchive } from '../packages/specs/src/pack.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const outPath = join(repoRoot, 'packages', 'website', 'catalog.json');

function sha256File(filePath) {
  const hash = createHash('sha256');
  hash.update(readFileSync(filePath));
  return hash.digest('hex');
}

function resolveCatalogArchivePath(root, rawUrl) {
  const val = String(rawUrl || '').trim();
  if (!val) return null;
  if (val.startsWith('/packs/')) {
    return join(root, 'packages', 'website', val.slice(1));
  }
  if (val.startsWith('/demos/')) {
    return join(root, 'packages', 'demos', val.slice('/demos/'.length));
  }
  if (val.startsWith('/packages/demos/')) {
    return join(root, 'packages', 'demos', val.slice('/packages/demos/'.length));
  }
  return join(root, 'packages', 'website', val.replace(/^\/+/, ''));
}

export async function validateEcosystemCatalog({ root = repoRoot } = {}) {
  const ecoPath = join(root, 'packages', 'website', 'data', 'ecosystem.json');
  if (!existsSync(ecoPath)) {
    return { valid: true, errors: [] };
  }
  const eco = JSON.parse(readFileSync(ecoPath, 'utf8'));
  const errors = [];

  for (const item of eco.catalog || []) {
    const rawPath = item.downloadPath || item.archiveUrl || '';
    if (item.format === '.pxpack') {
      if (!rawPath.endsWith('.pxpack')) {
        errors.push(`${item.id}: format is ".pxpack" but downloadPath is "${rawPath}"`);
        continue;
      }
      const diskPath = resolveCatalogArchivePath(root, rawPath);
      if (!diskPath || !existsSync(diskPath)) {
        errors.push(`${item.id}: missing .pxpack archive at ${diskPath}`);
        continue;
      }
      const zip = await JSZip.loadAsync(readFileSync(diskPath));
      const packEntry = zip.file('pack.json');
      if (!packEntry) {
        errors.push(`${item.id}: ${rawPath} is missing pack.json`);
        continue;
      }
      let packJson;
      try {
        packJson = JSON.parse(await packEntry.async('string'));
      } catch (err) {
        errors.push(`${item.id}: invalid JSON in pack.json (${err.message})`);
        continue;
      }
      const result = validatePackArchive(zip.files, packJson);
      if (!result.valid) {
        errors.push(
          `${item.id}: invalid pack.json (${result.issues
            .filter(i => i.severity === 'error')
            .map(i => i.message)
            .join('; ')})`
        );
      }
    } else if (item.format === '.pxz') {
      if (!rawPath.endsWith('.pxz')) {
        errors.push(`${item.id}: format is ".pxz" but downloadPath is "${rawPath}"`);
        continue;
      }
      const diskPath = resolveCatalogArchivePath(root, rawPath);
      if (!diskPath || !existsSync(diskPath)) {
        errors.push(`${item.id}: missing .pxz archive at ${diskPath}`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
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
    hub: 'PixoSpritz Catalog',
    count: cartridges.length,
    cartridges,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ecoCheck = await validateEcosystemCatalog();
  if (!ecoCheck.valid) {
    console.error('[catalog] Ecosystem catalog validation failed:\n  - ' + ecoCheck.errors.join('\n  - '));
    process.exit(1);
  }
  const catalog = buildCatalog();
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(catalog, null, 2) + '\n', 'utf8');
  console.log(`[catalog] Wrote ${catalog.count} cartridges to ${outPath}`);
}
