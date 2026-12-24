#!/usr/bin/env node
/**
 * Release-readiness verification gate: the single local/CI command.
 *
 * Composes, in order (fail fast, named steps):
 *   1. versions      (workspace package versions match the monorepo root)
 *   2. format:check   (prettier)
 *   3. lint budget    (ratcheted warnings, zero errors)
 *   4. demos          (ensure demo .pxz archives exist + size & RG353V Pocket Profile gates)
 *   5. unit tests     (vitest)
 *   6. ordered build  (scripts/build.mjs)
 *   7. contracts      (package manifest checks)
 *   8. conformance    (packages/specs conformance runner)
 *   9. markdown-links (relative Markdown link & code-spanned path check across README.md and docs/)
 *  10. secret scan    (hardcoded-secret patterns in tracked source)
 *
 * Usage: node scripts/verify.mjs
 * (Also wired as `npm run verify`.)
 */
import { spawnSync, execSync } from 'node:child_process';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { validatePocketProfile } from '../packages/specs/src/pocket-profile.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function sh(label, cmd, args) {
  console.log(`[verify] STEP ${label}: ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (r.status !== 0) {
    console.error(`[verify] FAILED at step "${label}" — aborting.`);
    process.exit(r.status ?? 1);
  }
  console.log(`[verify] OK ${label}`);
}

function walkMarkdownFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.git') continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      walkMarkdownFiles(full, out);
    } else if (entry.endsWith('.md')) {
      out.push(relative(root, full).replace(/\\/g, '/'));
    }
  }
  return out;
}

// Relative Markdown link and repo-path checker across README.md, docs/, and synced website docs.
function markdownLinkCheck() {
  console.log('[verify] STEP markdown-links');
  const mdFiles = execSync('git ls-files README.md "docs/**/*.md"', { cwd: root, encoding: 'utf8' })
    .split('\n')
    .filter(f => f && existsSync(join(root, f)));
  const extraMd = [
    ...walkMarkdownFiles(join(root, 'docs')),
    ...walkMarkdownFiles(join(root, 'packages', 'website', 'docs')),
  ];
  const allMd = [...new Set([...mdFiles, ...extraMd])];
  const broken = [];
  const linkRe = /!?\[[^\]]*\]\(([^)]+)\)/g;

  for (const relFile of allMd) {
    const absFile = join(root, relFile);
    const rawText = readFileSync(absFile, 'utf8');
    const text = rawText.replace(/```[\s\S]*?```/g, '').replace(/`[^`]+`/g, '');
    let m;
    while ((m = linkRe.exec(text)) !== null) {
      const rawTarget = m[1].trim().split(/\s+/)[0];
      if (
        !rawTarget ||
        rawTarget.startsWith('#') ||
        /^(https?:|mailto:|data:|pxz:|javascript:)/i.test(rawTarget)
      ) {
        continue;
      }
      const cleanTarget = rawTarget.split('#')[0].split('?')[0];
      if (!cleanTarget) continue;
      const targetPath = resolve(dirname(absFile), cleanTarget);
      if (!existsSync(targetPath)) {
        broken.push(`${relFile} -> ${rawTarget}`);
      }
    }
  }

  if (broken.length) {
    console.error('[verify] FAILED markdown-links — broken relative links:');
    for (const b of broken) console.error('  - ' + b);
    process.exit(1);
  }
  console.log(`[verify] OK markdown-links (${allMd.length} files)`);
}

// Static secret scan over tracked text files.
function secretScan() {
  console.log('[verify] STEP secret-scan');
  const patterns = [
    /SECRET_KEY\s*=\s*['"][^'"]+['"]/,
    /void_press_secret_key/,
    /-----BEGIN (RSA )?PRIVATE KEY-----/,
    /AKIA[0-9A-Z]{16}/,
    /sk_live_[0-9a-zA-Z]{16,}/,
    /ghp_[0-9a-zA-Z]{36}/,
    /xox[bap]-[0-9a-zA-Z-]+/,
  ];
  const files = execSync('git ls-files', { cwd: root, encoding: 'utf8' })
    .split('\n')
    .filter(f => f && f !== 'scripts/verify.mjs')
    .filter(
      f =>
        !/node_modules|\/dist\/|\/build\/|\.min\.(js|css)|\.png$|\.jpg$|\.mp3$|\.zip$|\.gz$/.test(f)
    );
  const hits = [];
  for (const f of files) {
    let text;
    try {
      text = readFileSync(join(root, f), 'utf8');
    } catch {
      continue;
    }
    for (const re of patterns) {
      if (re.test(text)) hits.push(`${f}: ${re}`);
    }
  }
  if (hits.length) {
    console.error('[verify] FAILED secret-scan — possible hardcoded secrets:');
    for (const h of hits) console.error('  - ' + h);
    process.exit(1);
  }
  console.log(`[verify] OK secret-scan (${files.length} files)`);
}

// Cartridge (.pxz) archive size gate: fail if any demo .pxz is < 10 KB (broken/empty)
// or > 6 MB without an explicit grandfathered override.
const PXZ_MIN_BYTES = 10 * 1024;
const PXZ_MAX_BYTES = 6 * 1024 * 1024;
const PXZ_SIZE_OVERRIDES = new Set([
  'demos/aether-chronicles/aether-chronicles.pxz',
  'demos/ashen-cathedral-souls/ashen-cathedral-souls.pxz',
  'demos/astral-sanctum/astral-sanctum.pxz',
  'demos/balamb-garden/balamb-garden.pxz',
  'demos/emberfall-haven/emberfall-haven.pxz',
  'demos/example-spritz/elemental-trials.pxz',
  'demos/moonlit-conservatory-vn/moonlit-conservatory-vn.pxz',
  'demos/skyward-citadel/skyward-citadel.pxz',
  'demos/traverse-town/traverse-town.pxz',
  'demos/verdant-sanctum/verdant-sanctum.pxz',
  'demos/warden/warden.pxz',
  'demos/yuletide-nocturne/yuletide-nocturne.pxz',
]);

function checkDemoPxzSizes() {
  console.log('[verify] STEP pxz-size-gate');
  const demosDir = join(root, 'demos');
  if (!existsSync(demosDir)) return;
  const failures = [];
  let checked = 0;
  for (const entry of readdirSync(demosDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const subDir = join(demosDir, entry.name);
    for (const file of readdirSync(subDir)) {
      if (!file.endsWith('.pxz')) continue;
      checked += 1;
      const rel = `demos/${entry.name}/${file}`;
      const size = statSync(join(subDir, file)).size;
      if (size < PXZ_MIN_BYTES) {
        failures.push(`${rel}: ${size} bytes (< 10 KB minimum — likely broken/empty archive)`);
      } else if (size > PXZ_MAX_BYTES && !PXZ_SIZE_OVERRIDES.has(rel)) {
        failures.push(
          `${rel}: ${(size / (1024 * 1024)).toFixed(2)} MB (> 6 MB limit without explicit override)`
        );
      }
    }
  }
  if (failures.length) {
    console.error('[verify] FAILED pxz-size-gate:');
    for (const f of failures) console.error('  - ' + f);
    process.exit(1);
  }
  console.log(`[verify] OK pxz-size-gate (${checked} archives checked)`);
}

const FLAGSHIP_POCKET_SLUGS = [
  'ashen-cathedral-souls',
  'balamb-garden',
  'aether-chronicles',
  'skyward-citadel',
  'clockwork-manor-pnc',
  'clockwork-elegy-cinema',
  'moonlit-conservatory-vn',
  'maple-hearth-life',
  'prism-sanctuary-puzzle',
];

async function checkFlagshipPocketProfile() {
  console.log('[verify] STEP pocket-profile');
  const failures = [];
  let checked = 0;
  for (const slug of FLAGSHIP_POCKET_SLUGS) {
    const pxzPath = join(root, 'demos', slug, `${slug}.pxz`);
    if (!existsSync(pxzPath)) {
      failures.push(`demos/${slug}/${slug}.pxz: missing flagship archive`);
      continue;
    }
    const buf = readFileSync(pxzPath);
    const zip = await JSZip.loadAsync(buf);
    const files = {};
    for (const [rel, entry] of Object.entries(zip.files)) {
      if (entry.dir) continue;
      const isText = /\.(json|pxs|lua|pxc|pxfx|glsl|frag|vert|txt|md)$/i.test(rel);
      files[rel] = isText ? await entry.async('string') : await entry.async('uint8array');
    }
    const res = validatePocketProfile(files, { totalArchiveBytes: buf.length });
    checked += 1;
    if (!res.ready) {
      const errs = res.issues.filter(i => i.severity === 'error');
      for (const err of errs) {
        failures.push(`${slug}: [${err.code}] ${err.message}`);
      }
    }
  }
  if (failures.length) {
    console.error('[verify] FAILED pocket-profile (RG353V / core-c compatibility):');
    for (const f of failures) console.error('  - ' + f);
    process.exit(1);
  }
  console.log(
    `[verify] OK pocket-profile (${checked}/${FLAGSHIP_POCKET_SLUGS.length} flagships Pocket Ready ✓)`
  );
}

sh('versions', 'node', ['scripts/sync-versions.mjs', '--check']);
sh('format', 'npm', ['run', 'format:check']);
sh('lint', 'npm', ['run', 'lint']);
sh('demos', 'npm', ['run', 'build:demos', '--', '--if-missing']);
checkDemoPxzSizes();
await checkFlagshipPocketProfile();
sh('unit', 'npm', ['test']);
sh('build', 'npm', ['run', 'build']);
sh('contracts', 'npm', ['run', 'contracts']);
sh('conformance', 'node', ['packages/specs/conformance/runner.js']);
sh('docs-sync', 'node', ['packages/website/scripts/sync-docs.mjs', '--check']);
markdownLinkCheck();
secretScan();
console.log('[verify] ALL GATES PASSED');
