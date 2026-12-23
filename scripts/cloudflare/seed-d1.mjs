#!/usr/bin/env node
/**
 * Generates idempotent D1 seed SQL (catalog_items + universes) from `packages/website/data/ecosystem.json`
 * with real SHA-256 hashes and byte sizes computed from local `.pxz` / `.pxpack` files,
 * and optionally uploads those archives to Cloudflare R2 via Wrangler.
 *
 * Usage:
 *   node scripts/cloudflare/seed-d1.mjs --sql-out /tmp/pixos-seed.sql
 *   node scripts/cloudflare/seed-d1.mjs --apply-local
 *   node scripts/cloudflare/seed-d1.mjs --apply-remote --upload-r2
 */
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const ECO_JSON = resolve(REPO_ROOT, 'packages', 'website', 'data', 'ecosystem.json');
const WEBSITE_ROOT = resolve(REPO_ROOT, 'packages', 'website');

function sqlStr(value) {
  if (value === null || value === undefined) return 'NULL';
  return `'${String(value).replaceAll("'", "''")}'`;
}

function resolveLocalArchive(relPath) {
  if (!relPath || /^https?:\/\//i.test(relPath)) return null;
  const cleaned = relPath.replace(/^\/+/, '');
  const candidates = [
    resolve(REPO_ROOT, cleaned),
    resolve(WEBSITE_ROOT, cleaned),
    resolve(WEBSITE_ROOT, 'dist', cleaned),
    resolve(REPO_ROOT, 'packages', cleaned),
  ];
  return candidates.find(p => existsSync(p)) || null;
}

/**
 * Builds deterministic, idempotent D1 upsert SQL and an R2 upload manifest.
 * @param {Record<string, any>} ecoData
 * @returns {{ sql: string, uploads: Array<{ r2Key: string, localPath: string, itemId: string }> }}
 */
export function buildD1SeedPlan(ecoData) {
  const now = new Date().toISOString();
  const lines = ['-- Auto-generated idempotent seed for PixoSpritz D1 (catalog_items & universes)'];
  const uploads = [];

  for (const uni of ecoData.universes || []) {
    if (!uni?.id) continue;
    const slug = String(uni.slug || uni.id)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-');
    lines.push(
      `INSERT INTO universes (id, slug, name, description, owner_id, status, metadata_json, created_at, updated_at) VALUES (${sqlStr(uni.id)}, ${sqlStr(slug)}, ${sqlStr(uni.name || uni.title || uni.id)}, ${sqlStr(uni.description || '')}, ${sqlStr(uni.ownerId || 'creator-studio')}, 'active', ${sqlStr(JSON.stringify(uni))}, ${sqlStr(now)}, ${sqlStr(now)}) ON CONFLICT(id) DO UPDATE SET name = excluded.name, description = excluded.description, metadata_json = excluded.metadata_json, updated_at = excluded.updated_at;`
    );
  }

  for (const item of ecoData.catalog || []) {
    if (!item?.id) continue;
    const itemType = item.type === 'asset' ? 'asset' : 'game';
    const format = item.format || (itemType === 'game' ? '.pxz' : '.pxpack');
    const slug = String(item.slug || item.id)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-');
    const relArchive = item.downloadPath || item.archiveUrl || '';
    const localPath = resolveLocalArchive(relArchive);

    let sha256 = null;
    let sizeBytes = 0;
    let r2Key = relArchive ? relArchive.replace(/^\/+/, '') : null;

    if (localPath) {
      const bytes = readFileSync(localPath);
      sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
      sizeBytes = statSync(localPath).size;
      r2Key = `${itemType}s/${item.id}/${sha256.slice(0, 16)}${format}`;
      uploads.push({ r2Key, localPath, itemId: item.id });
    }

    const origin = item.origin || 'official_demo';
    lines.push(
      `INSERT INTO catalog_items (id, slug, item_type, origin, title, category, description, creator_id, creator_name, universe_id, format, status, featured, price_cents, currency, r2_key, sha256, size_bytes, thumbnail_url, tags_json, metadata_json, created_at, updated_at) VALUES (${sqlStr(item.id)}, ${sqlStr(slug)}, ${sqlStr(itemType)}, ${sqlStr(origin)}, ${sqlStr(item.title || item.id)}, ${sqlStr(item.category || 'General')}, ${sqlStr(item.description || '')}, ${sqlStr(item.creatorId || 'creator-studio')}, ${sqlStr(item.creatorName || 'PixoSpritz Studio')}, ${sqlStr(item.universeId || null)}, ${sqlStr(format)}, 'published', ${item.featured ? 1 : 0}, ${Math.max(0, Number(item.priceCents) || 0)}, 'usd', ${sqlStr(r2Key)}, ${sqlStr(sha256)}, ${sizeBytes}, ${sqlStr(item.thumbnail || item.cover || null)}, ${sqlStr(JSON.stringify(item.tags || []))}, ${sqlStr(JSON.stringify({ sourceArchive: relArchive }))}, ${sqlStr(now)}, ${sqlStr(now)}) ON CONFLICT(id) DO UPDATE SET origin = excluded.origin, title = excluded.title, category = excluded.category, description = excluded.description, featured = excluded.featured, price_cents = excluded.price_cents, r2_key = COALESCE(excluded.r2_key, catalog_items.r2_key), sha256 = COALESCE(excluded.sha256, catalog_items.sha256), size_bytes = CASE WHEN excluded.size_bytes > 0 THEN excluded.size_bytes ELSE catalog_items.size_bytes END, tags_json = excluded.tags_json, updated_at = excluded.updated_at;`
    );
  }

  return { sql: `${lines.join('\n')}\n`, uploads };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const ecoData = JSON.parse(readFileSync(ECO_JSON, 'utf8'));
  const { sql, uploads } = buildD1SeedPlan(ecoData);

  const outIdx = args.indexOf('--sql-out');
  const sqlOut = outIdx >= 0 && args[outIdx + 1] ? resolve(args[outIdx + 1]) : null;
  if (sqlOut) {
    writeFileSync(sqlOut, sql);
    console.log(`[seed-d1] Wrote ${sql.split('\n').length - 1} SQL statements to ${sqlOut} (${uploads.length} R2 archives indexed)`);
  }

  if (args.includes('--apply-local') || args.includes('--apply-remote')) {
    const usingTemp = !sqlOut;
    const targetFile = sqlOut || resolve(REPO_ROOT, '.tmp-pixos-seed.sql');
    if (usingTemp) writeFileSync(targetFile, sql);
    const modeFlag = args.includes('--apply-remote') ? '--remote' : '--local';
    try {
      execFileSync(
        'npx',
        ['wrangler', 'd1', 'execute', 'pixospritz-ecosystem', modeFlag, '--file', targetFile],
        {
          cwd: REPO_ROOT,
          stdio: 'inherit',
        }
      );
    } finally {
      if (usingTemp) rmSync(targetFile, { force: true });
    }
  }

  if (args.includes('--upload-r2')) {
    for (const u of uploads) {
      console.log(`[seed-d1] Uploading ${u.itemId} -> R2 pixospritz-cartridges/${u.r2Key}`);
      execFileSync('npx', ['wrangler', 'r2', 'object', 'put', `pixospritz-cartridges/${u.r2Key}`, '--file', u.localPath, '--remote'], {
        cwd: REPO_ROOT,
        stdio: 'inherit',
      });
    }
  }

  if (!sqlOut && !args.includes('--apply-local') && !args.includes('--apply-remote')) {
    console.log(`[seed-d1] Dry run: ${(ecoData.catalog || []).length} catalog items, ${(ecoData.universes || []).length} universes, ${uploads.length} local archives ready for R2.`);
  }
}
