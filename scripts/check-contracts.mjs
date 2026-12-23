#!/usr/bin/env node
/**
 * Package contract check (CI "package-contract" job).
 *
 * Verifies every workspace honours its declared package contract:
 *  - package.json has name + version
 *  - every `exports` target and `main`/`module` entry points at an existing file
 *    (or a build output with a corresponding build script)
 *  - every workspace: `*` dependency resolves to a workspace in packages/*
 *  - no dependency on packages removed by P6-01 (printj, babel-*, redis, …)
 *
 * Usage: node scripts/check-contracts.mjs
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const REMOVED = new Set([
  '@babel/cli',
  '@babel/core',
  '@babel/node',
  '@babel/register',
  '@babel/preset-env',
  '@babel/preset-react',
  'babel-loader',
  'babel-plugin-macros',
  'cross-env',
  'printj',
  'redis',
  'jest',
  'ts-jest',
]);

const pkgDirs = readdirSync(join(root, 'packages'), { withFileTypes: true })
  .filter(e => e.isDirectory() || e.isSymbolicLink())
  .map(e => e.name)
  // arm-linux is a gitlink (submodule), not an npm workspace package.
  .filter(n => n !== 'arm-linux')
  // npm's `packages/*` workspace glob only includes directories that actually
  // contain a package.json; directories such as `core-c` (native build via
  // build.sh) and `demos` (asset bundles) are intentionally not workspaces.
  .filter(n => existsSync(join(root, 'packages', n, 'package.json')));

const errors = [];
const pkgNames = new Map();

for (const dir of pkgDirs) {
  const mf = join(root, 'packages', dir, 'package.json');
  if (!existsSync(mf)) {
    errors.push(`${dir}: missing package.json`);
    continue;
  }
  const m = JSON.parse(readFileSync(mf, 'utf8'));
  if (!m.name) errors.push(`${dir}: package.json has no "name"`);
  if (!m.version) errors.push(`${dir}: package.json has no "version"`);
  if (m.name) pkgNames.set(m.name, dir);

  const checkTarget = (target, kind) => {
    if (typeof target !== 'string' || !target.startsWith('./')) return;
    // Node subpath patterns such as "./engine/*" -> "./src/engine/*" map a
    // wildcard to a path segment. A literal '*' file is never expected to
    // exist; validate the static prefix directory instead.
    const literal = target.split('*')[0];
    const abs = join(root, 'packages', dir, literal);
    if (existsSync(abs)) return;
    // Allow build outputs when the package has a build script producing them.
    const isBuildOutput = /(^|\/)dist\//.test(target) || /(^|\/)build\//.test(target);
    if (isBuildOutput && m.scripts && m.scripts.build) return;
    errors.push(`${dir}: ${kind} target missing: ${target}`);
  };

  if (m.exports) {
    for (const [k, v] of Object.entries(m.exports)) {
      if (typeof v === 'string') checkTarget(v, `exports["${k}"]`);
      else if (v && typeof v === 'object') {
        for (const [kk, vv] of Object.entries(v)) checkTarget(vv, `exports["${k}"]["${kk}"]`);
      }
    }
  }
  for (const f of ['main', 'module']) if (m[f]) checkTarget(m[f], `"${f}"`);

  for (const section of [
    'dependencies',
    'devDependencies',
    'peerDependencies',
    'optionalDependencies',
  ]) {
    for (const dep of Object.keys(m[section] || {})) {
      if (REMOVED.has(dep)) errors.push(`${dir}: depends on removed package "${dep}" (${section})`);
    }
  }
}

// workspace:* links must resolve to a real workspace
for (const dir of pkgDirs) {
  const mf = join(root, 'packages', dir, 'package.json');
  if (!existsSync(mf)) continue;
  const m = JSON.parse(readFileSync(mf, 'utf8'));
  const all = { ...m.dependencies, ...m.devDependencies, ...m.peerDependencies };
  for (const [dep, ver] of Object.entries(all)) {
    if (ver === '*' && !pkgNames.has(dep)) {
      errors.push(`${dir}: workspace link "${dep}" matches no workspace package`);
    }
  }
}

// First-party demo manifests and templates must not contain deprecated fields
const DEPRECATED_MANIFEST_FIELDS = ['consoleVersion', 'supportedConsoleVersions', 'callbacks'];
const demosDir = join(root, 'demos');
if (existsSync(demosDir)) {
  for (const entry of readdirSync(demosDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'packs' || entry.name === 'avatars') continue;
    const mfPath = join(demosDir, entry.name, 'manifest.json');
    if (!existsSync(mfPath)) continue;
    try {
      const mf = JSON.parse(readFileSync(mfPath, 'utf8'));
      for (const field of DEPRECATED_MANIFEST_FIELDS) {
        if (field in mf) {
          errors.push(`demos/${entry.name}/manifest.json: uses deprecated field "${field}"`);
        }
      }
    } catch (err) {
      errors.push(`demos/${entry.name}/manifest.json: invalid JSON (${err.message})`);
    }
  }
}

const templatesIndexPath = join(root, 'packages', 'editor', 'src', 'data', 'templates-index.json');
const templatesDir = join(root, 'packages', 'editor', 'src', 'data', 'templates');
const legacyMonolithPath = join(root, 'packages', 'editor', 'src', 'data', 'templates.json');
if (existsSync(legacyMonolithPath)) {
  errors.push(
    'packages/editor/src/data/templates.json must not exist (use lazy per-template chunks in templates/)'
  );
}
if (existsSync(templatesIndexPath) && existsSync(templatesDir)) {
  try {
    const idx = JSON.parse(readFileSync(templatesIndexPath, 'utf8'));
    const entries = Array.isArray(idx?.templates) ? idx.templates : [];
    for (const meta of entries) {
      const chunkPath = join(templatesDir, `${meta.id}.json`);
      if (!existsSync(chunkPath)) {
        errors.push(`templates-index.json: missing chunk templates/${meta.id}.json`);
        continue;
      }
      const tpl = JSON.parse(readFileSync(chunkPath, 'utf8'));
      const mf = tpl?.files?.['manifest.json'] || tpl?.manifest;
      if (!mf || typeof mf !== 'object') continue;
      for (const field of DEPRECATED_MANIFEST_FIELDS) {
        if (field in mf) {
          errors.push(`templates/${meta.id}.json: uses deprecated manifest field "${field}"`);
        }
      }
    }
  } catch (err) {
    errors.push(`templates-index.json: invalid JSON (${err.message})`);
  }
}

// Visual cohesion: website/css/tokens.css must stay synced with @pixospritz/tokens,
// and website/css/styles.css + ui TacticalHudOverlay.css must not use bare hex colors outside var() fallbacks.
const canonicalTokensPath = join(root, 'packages', 'tokens', 'tokens.css');
const websiteTokensPath = join(root, 'packages', 'website', 'css', 'tokens.css');
if (existsSync(canonicalTokensPath) && existsSync(websiteTokensPath)) {
  const canonicalTokens = readFileSync(canonicalTokensPath, 'utf8');
  const websiteTokens = readFileSync(websiteTokensPath, 'utf8');
  if (canonicalTokens !== websiteTokens) {
    errors.push('packages/website/css/tokens.css is out of sync with packages/tokens/tokens.css');
  }
}

for (const cssRel of [
  'packages/website/css/styles.css',
  'packages/ui/src/runtime/TacticalHudOverlay.css',
  'packages/ui/src/runtime/RuntimeHudShell.css',
  'packages/ui/src/runtime/modules/TacticalBattleHud.css',
  'packages/console/src/App.css',
  'packages/console/src/styles/console-shell.css',
  'packages/console/src/styles/library-deck.css',
  'packages/console/src/styles/player-overlays.css',
  'packages/console/src/styles/theme-light.css',
  'packages/console/src/styles/responsive-mobile.css',
]) {
  const cssAbs = join(root, cssRel);
  if (!existsSync(cssAbs)) continue;
  const stripped = readFileSync(cssAbs, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/var\([^)]*\)/g, '');
  const bareHex = stripped.match(/#[0-9a-fA-F]{3,8}\b/g);
  if (bareHex && bareHex.length > 0) {
    errors.push(`${cssRel}: contains ${bareHex.length} bare hex color(s) outside var() tokens`);
  }
}

// Website Docs & Normative Specs integrity: zero orphaned synced markdown docs
// and every raw schema/math/constant/shader/conformance artifact must be synced.
const webDocsDir = join(root, 'packages', 'website', 'docs');
const webDocsJsPath = join(root, 'packages', 'website', 'js', 'docs.js');
if (existsSync(webDocsDir) && existsSync(webDocsJsPath)) {
  const docsJs = readFileSync(webDocsJsPath, 'utf8');
  for (const entry of readdirSync(webDocsDir)) {
    if (entry.endsWith('.md') && !docsJs.includes(`'${entry}'`)) {
      errors.push(`packages/website/docs/${entry}: orphaned doc not referenced in docs.js`);
    }
  }
  const tutDir = join(webDocsDir, 'tutorials');
  if (existsSync(tutDir)) {
    for (const entry of readdirSync(tutDir)) {
      if (entry.endsWith('.md') && !docsJs.includes(`'tutorials/${entry}'`)) {
        errors.push(
          `packages/website/docs/tutorials/${entry}: orphaned tutorial not referenced in docs.js`
        );
      }
    }
  }
  const specArtifactChecks = [
    ['packages/specs/formats', 'specs/formats', f => f.endsWith('.schema.json')],
    ['packages/specs/math', 'specs/math', f => f.endsWith('.spec.json')],
    ['packages/specs/constants', 'specs/constants', f => f.endsWith('.json')],
    ['packages/specs/shaders/common', 'specs/shaders', f => f.endsWith('.glsl')],
    ['packages/specs/conformance', 'specs/conformance', f => f.endsWith('.json')],
  ];
  for (const [srcRel, destRel, matchFn] of specArtifactChecks) {
    const srcAbs = join(root, srcRel);
    if (!existsSync(srcAbs)) continue;
    for (const file of readdirSync(srcAbs).filter(matchFn)) {
      const destAbs = join(webDocsDir, destRel, file);
      if (!existsSync(destAbs)) {
        errors.push(`packages/website/docs/${destRel}/${file}: missing synced spec artifact`);
      }
    }
  }
}

if (errors.length) {
  console.error('[contracts] FAILED:');
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log(`[contracts] OK — ${pkgDirs.length} workspaces honour their contracts`);
