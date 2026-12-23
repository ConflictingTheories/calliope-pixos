#!/usr/bin/env node
/**
 * PixoSpritz Hub Catalog Generator.
 *
 * Scans `demos/<id>/manifest.json` and `demos/packs/<id>/pack.json`
 * and produces a standardized `packages/website/catalog.json` feed consumable by
 * the Web Console, Desktop Player, Website, and handheld Wi-Fi Cartridge Browser.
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
import { validateCatalogListing } from '../packages/specs/src/ecosystem.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const outPath = join(repoRoot, 'packages', 'website', 'catalog.json');
const consoleCatalogPath = join(repoRoot, 'packages', 'console', 'public', 'demos', 'catalog.json');

/**
 * Demos retained in the repository for the creator's private library that must
 * never be published to public catalogues (website, console, or Studio picker).
 */
export const PRIVATE_LIBRARY_DEMOS = new Set(['balamb-garden', 'traverse-town']);

const GENRE_BY_DEMO = {
  'astral-sanctum': 'JRPG Showcase',
  'emberfall-haven': 'Fantasy RPG',
  'lantern-plaza-mp': 'Multiplayer',
  'skyward-citadel': 'Platformer',
  'verdant-sanctum': 'Tactical RPG',
  'aether-chronicles': 'Sci-Fantasy',
  'example-spritz': 'Adventure',
  'yuletide-nocturne': 'Festive JRPG Mystery',
  'moonlit-conservatory-vn': 'Visual Novel',
  'clockwork-elegy-cinema': 'Animated Film',
  'midnight-frequency-podcast': 'Animated Podcast',
  'clockwork-manor-pnc': 'Point-n-Click Adventure',
  'prism-sanctuary-puzzle': 'Spatial Puzzle',
  'maple-hearth-life': 'Life Sim',
  'harborcrest-builder': 'City Builder',
  'ashen-cathedral-souls': 'Souls-Lite Action RPG',
  'blackwood-asylum-horror': 'Survival Horror',
  'velvet-heist-stealth': 'Tactical Stealth',
  'horizon-drift-infinite': 'Infinite World',
  'starwing-corridor-rail': 'Rail Shooter',
  'neon-breach-fps': 'First-Person Shooter',
  warden: 'Cinematic Action-Adventure',
};

const MEDIUM_BY_DEMO = {
  'moonlit-conservatory-vn': 'visual-novel',
  'clockwork-elegy-cinema': 'cinema',
  'midnight-frequency-podcast': 'podcast',
};

const FLAGSHIP_TIER_DEMOS = new Set([
  'emberfall-haven',
  'astral-sanctum',
  'verdant-sanctum',
  'aether-chronicles',
  'skyward-citadel',
  'lantern-plaza-mp',
  'yuletide-nocturne',
  'moonlit-conservatory-vn',
  'clockwork-elegy-cinema',
  'midnight-frequency-podcast',
  'warden',
]);

const FEATURED_DEMOS = new Set([
  'astral-sanctum',
  'emberfall-haven',
  'lantern-plaza-mp',
  'skyward-citadel',
  'verdant-sanctum',
  'aether-chronicles',
  'yuletide-nocturne',
  'moonlit-conservatory-vn',
  'clockwork-elegy-cinema',
  'midnight-frequency-podcast',
  'clockwork-manor-pnc',
  'prism-sanctuary-puzzle',
  'maple-hearth-life',
  'harborcrest-builder',
  'ashen-cathedral-souls',
  'blackwood-asylum-horror',
  'velvet-heist-stealth',
  'horizon-drift-infinite',
  'starwing-corridor-rail',
  'neon-breach-fps',
  'warden',
]);

function sha256File(filePath) {
  const hash = createHash('sha256');
  hash.update(readFileSync(filePath));
  return hash.digest('hex');
}

function getDirSizeBytes(dirPath) {
  let total = 0;
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === '__tests__' || entry.name.endsWith('.pxz')) {
      continue;
    }
    const full = join(dirPath, entry.name);
    if (entry.isDirectory()) total += getDirSizeBytes(full);
    else if (entry.isFile()) total += statSync(full).size;
  }
  return total;
}

function resolveCatalogArchivePath(root, rawUrl) {
  const val = String(rawUrl || '').trim();
  if (!val) return null;
  if (val.startsWith('/packs/')) {
    return join(root, 'packages', 'website', val.slice(1));
  }
  if (val.startsWith('/demos/')) {
    return join(root, 'demos', val.slice('/demos/'.length));
  }
  if (val.startsWith('/packages/demos/')) {
    return join(root, 'demos', val.slice('/packages/demos/'.length));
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

function findDemoArchive(dir, id) {
  const canonical = join(dir, `${id}.pxz`);
  if (existsSync(canonical)) return { filename: `${id}.pxz`, fullPath: canonical };
  const pxzFiles = readdirSync(dir)
    .filter(f => f.endsWith('.pxz'))
    .sort();
  if (pxzFiles.length > 0) {
    return { filename: pxzFiles[0], fullPath: join(dir, pxzFiles[0]) };
  }
  return null;
}

function scanDemoCapabilities(dir, manifest) {
  const caps = {
    hasCutscenes: false,
    hasVfx: false,
    hasCharacters: false,
    hasMultiplayer: Boolean(
      manifest?.network?.enabled || manifest?.network?.wsUrl || manifest?.multiplayer
    ),
    hasSaveConfig: Boolean(manifest?.saveConfig),
  };
  const walk = cur => {
    for (const entry of readdirSync(cur, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name === '__tests__') continue;
      const full = join(cur, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'cutscenes') caps.hasCutscenes = true;
        else if (entry.name === 'vfx') caps.hasVfx = true;
        else if (entry.name === 'characters') caps.hasCharacters = true;
        walk(full);
      } else if (entry.isFile()) {
        if (entry.name.endsWith('.pxc')) caps.hasCutscenes = true;
        else if (entry.name.endsWith('.vfx.json')) caps.hasVfx = true;
      }
    }
  };
  walk(dir);
  return caps;
}

export function buildCatalog({ root = repoRoot } = {}) {
  const baseDemosDir = join(root, 'demos');
  const entries = readdirSync(baseDemosDir, { withFileTypes: true })
    .filter(
      e =>
        e.isDirectory() &&
        e.name !== 'packs' &&
        e.name !== 'avatars' &&
        !PRIVATE_LIBRARY_DEMOS.has(e.name)
    )
    .map(e => e.name)
    .sort();

  const cartridges = [];
  for (const id of entries) {
    const dir = join(baseDemosDir, id);
    const manifestPath = join(dir, 'manifest.json');
    if (!existsSync(manifestPath)) continue;

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const archive = findDemoArchive(dir, id);
    const uncompressedBytes = getDirSizeBytes(dir);
    const uncompressedMB = Number((uncompressedBytes / (1024 * 1024)).toFixed(2));
    const armReady = uncompressedMB <= 64;
    const genre = manifest.genre || GENRE_BY_DEMO[id] || 'Game';
    const capabilities = scanDemoCapabilities(dir, manifest);
    const derivedTags = [
      ...(capabilities.hasMultiplayer ? ['Multiplayer'] : []),
      ...(capabilities.hasCutscenes ? ['Cutscenes'] : []),
      ...(capabilities.hasVfx ? ['Pixel VFX'] : []),
      ...(capabilities.hasCharacters ? ['Characters'] : []),
    ];
    const baseTags = Array.isArray(manifest.tags)
      ? manifest.tags
      : [genre, ...(Array.isArray(manifest.modes) ? manifest.modes.slice(0, 2) : [])];
    const tags = Array.from(new Set([...baseTags, ...derivedTags]));

    const archiveUrl = archive ? `/demos/${id}/${archive.filename}` : undefined;

    const medium = manifest.medium || MEDIUM_BY_DEMO[id] || 'game';
    const showcaseTier =
      id === 'example-spritz'
        ? 'reference'
        : FLAGSHIP_TIER_DEMOS.has(id)
          ? 'flagship'
          : 'showcase';
    const listing = {
      id,
      packageKind: 'spritz',
      origin: 'official_demo',
      medium,
      showcaseTier,
      title: manifest.title || manifest.name || id,
      version: manifest.version || '1.0.0',
      specVersion: manifest.specVersion || manifest.formatVersion || '1.2.0',
      description: manifest.description || '',
      author: manifest.author || 'PixoSpritz',
      genre,
      tags,
      capabilities,
      featured: FEATURED_DEMOS.has(id),
      initialZones: Array.isArray(manifest.initialZones) ? manifest.initialZones : [],
      zones: Array.isArray(manifest.maps) ? manifest.maps.length : 1,
      modes: Array.isArray(manifest.modes) ? manifest.modes : [],
      manifestUrl: `/demos/${id}/manifest.json`,
      manifestSha256: sha256File(manifestPath),
      uncompressedMB,
      armReady,
      pocketReady: armReady,
      ...(archive
        ? {
            archiveUrl,
            pxzUrl: archiveUrl,
            archiveBytes: statSync(archive.fullPath).size,
            archiveSha256: sha256File(archive.fullPath),
          }
        : {}),
      sourcePath: `demos/${id}`,
    };

    const listingCheck = validateCatalogListing(listing);
    if (!listingCheck.valid) {
      throw new Error(`Invalid catalog listing for "${id}": ${listingCheck.errors.join('; ')}`);
    }

    cartridges.push(listing);
  }

  const packs = [];
  const seenPackIds = new Set();
  const packsDir = join(baseDemosDir, 'packs');
  if (existsSync(packsDir)) {
    for (const entry of readdirSync(packsDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === '__tests__') continue;
      const packJsonPath = join(packsDir, entry.name, 'pack.json');
      if (!existsSync(packJsonPath)) continue;
      try {
        const packMeta = JSON.parse(readFileSync(packJsonPath, 'utf8'));
        const packId = packMeta.id || entry.name;
        seenPackIds.add(packId);
        const archivePath = join(root, 'packages', 'website', 'packs', `${packId}.pxpack`);
        packs.push({
          id: packId,
          title: packMeta.name || packMeta.title || entry.name,
          version: packMeta.version || '1.0.0',
          description: packMeta.description || '',
          format: '.pxpack',
          ...(existsSync(archivePath) ? { archiveUrl: `/packs/${packId}.pxpack` } : {}),
          sourcePath: `demos/packs/${entry.name}`,
        });
      } catch {
        // skip malformed pack
      }
    }
  }

  // Include curated .pxpack archives declared in packages/website/data/ecosystem.json
  // that do not have a separate source folder under demos/packs/.
  const ecoPath = join(root, 'packages', 'website', 'data', 'ecosystem.json');
  if (existsSync(ecoPath)) {
    try {
      const eco = JSON.parse(readFileSync(ecoPath, 'utf8'));
      for (const item of eco.catalog || []) {
        if (item.format !== '.pxpack') continue;
        const archiveUrl = item.archiveUrl || item.downloadPath || '';
        const slugMatch = archiveUrl.match(/\/([^/]+)\.pxpack$/);
        const packId = slugMatch ? slugMatch[1] : item.id;
        if (!packId || seenPackIds.has(packId)) continue;
        seenPackIds.add(packId);
        packs.push({
          id: packId,
          title: item.title || item.name || packId,
          version: item.version || '1.0.0',
          description: item.summary || item.description || '',
          format: '.pxpack',
          ...(archiveUrl ? { archiveUrl } : {}),
          sourcePath: `packages/website${archiveUrl.startsWith('/') ? archiveUrl : `/${archiveUrl}`}`,
        });
      }
    } catch {
      // ecosystem.json optional
    }
  }

  packs.sort((a, b) => a.id.localeCompare(b.id));

  return {
    schemaVersion: '1.0.0',
    hub: 'PixoSpritz Catalog',
    count: cartridges.length,
    cartridges,
    packs,
  };
}

export function buildConsoleCatalog(catalog) {
  return (catalog?.cartridges || []).map(entry => ({
    id: entry.id,
    packageKind: entry.packageKind || 'spritz',
    origin: entry.origin || 'official_demo',
    medium: entry.medium || 'game',
    showcaseTier: entry.showcaseTier || 'showcase',
    title: entry.title,
    label: `${entry.title} (${entry.genre})`,
    author: entry.author,
    version: entry.version,
    genre: entry.genre,
    featured: Boolean(entry.featured),
    description: entry.description,
    manifest: entry.manifestUrl.replace(/^\/(?:packages\/)?demos\//, '../demos/'),
    ...(entry.pxzUrl ? { pxzUrl: entry.pxzUrl.replace(/^\/(?:packages\/)?demos\//, '../demos/') } : {}),
    zones: entry.zones || 1,
    uncompressedMB: entry.uncompressedMB,
    armReady: entry.armReady,
    pocketReady: Boolean(entry.pocketReady ?? entry.armReady),
    tags: entry.tags,
  }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const checkMode = process.argv.includes('--check');
  const ecoCheck = await validateEcosystemCatalog();
  if (!ecoCheck.valid) {
    console.error(
      '[catalog] Ecosystem catalog validation failed:\n  - ' + ecoCheck.errors.join('\n  - ')
    );
    process.exit(1);
  }
  const catalog = buildCatalog();
  let expectedWebsiteJson = JSON.stringify(catalog, null, 2) + '\n';
  let expectedConsoleJson = JSON.stringify(buildConsoleCatalog(catalog), null, 2) + '\n';
  try {
    const prettier = await import('prettier');
    expectedWebsiteJson = await prettier.format(expectedWebsiteJson, { parser: 'json' });
    expectedConsoleJson = await prettier.format(expectedConsoleJson, { parser: 'json' });
  } catch {
    // Prettier optional in minimal environments
  }

  if (checkMode) {
    const stale = [];
    const matchesJson = (filePath, expectedStr) => {
      if (!existsSync(filePath)) return false;
      try {
        return (
          JSON.stringify(JSON.parse(readFileSync(filePath, 'utf8'))) ===
          JSON.stringify(JSON.parse(expectedStr))
        );
      } catch {
        return false;
      }
    };
    if (!matchesJson(outPath, expectedWebsiteJson)) {
      stale.push(outPath);
    }
    if (!matchesJson(consoleCatalogPath, expectedConsoleJson)) {
      stale.push(consoleCatalogPath);
    }
    if (stale.length > 0) {
      console.error(
        `[catalog] Stale catalog artifacts detected:\n  - ${stale.join('\n  - ')}\nRun \`npm run build:catalog\` to regenerate.`
      );
      process.exit(1);
    }
    console.log(
      `[catalog] OK — ${catalog.count} cartridges and ${catalog.packs.length} packs match disk.`
    );
    process.exit(0);
  }

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, expectedWebsiteJson, 'utf8');
  mkdirSync(dirname(consoleCatalogPath), { recursive: true });
  writeFileSync(consoleCatalogPath, expectedConsoleJson, 'utf8');
  console.log(
    `[catalog] Wrote ${catalog.count} cartridges and ${catalog.packs.length} packs to ${outPath} and ${consoleCatalogPath}`
  );
}
