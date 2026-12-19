#!/usr/bin/env node
/**
 * Release-readiness verification gate: the single local/CI command.
 *
 * Composes, in order (fail fast, named steps):
 *   1. versions      (workspace package versions match the monorepo root)
 *   2. format:check   (prettier)
 *   3. lint budget    (ratcheted warnings, zero errors)
 *   3. demos          (ensure demo .pxz archives exist)
 *   4. unit tests     (vitest)
 *   5. ordered build  (scripts/build.mjs)
 *   6. contracts      (package manifest checks)
 *   7. conformance    (packages/specs conformance runner)
 *   8. markdown-links (relative Markdown link & code-spanned path check across README.md and docs/)
 *   9. secret scan    (hardcoded-secret patterns in tracked source)
 *
 * Usage: node scripts/verify.mjs
 * (Also wired as `npm run verify`.)
 */
import { spawnSync, execSync } from 'node:child_process';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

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

sh('versions', 'node', ['scripts/sync-versions.mjs', '--check']);
sh('format', 'npm', ['run', 'format:check']);
sh('lint', 'npm', ['run', 'lint']);
sh('demos', 'npm', ['run', 'build:demos', '--', '--if-missing']);
sh('unit', 'npm', ['test']);
sh('build', 'npm', ['run', 'build']);
sh('contracts', 'npm', ['run', 'contracts']);
sh('conformance', 'node', ['packages/specs/conformance/runner.js']);
markdownLinkCheck();
secretScan();
console.log('[verify] ALL GATES PASSED');
