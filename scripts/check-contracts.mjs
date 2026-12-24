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

// First-party demo manifests, packs, and templates must not contain deprecated fields or legacy idioms
const DEPRECATED_MANIFEST_FIELDS = [
  'consoleVersion',
  'supportedConsoleVersions',
  'callbacks',
  'pixozine',
  'multiplayer',
];

function checkTileLights(label, tilesetObj) {
  const lights = tilesetObj?.tileLights;
  if (!lights || typeof lights !== 'object') return;
  for (const [key, spec] of Object.entries(lights)) {
    if (spec && typeof spec === 'object' && 'radius' in spec) {
      errors.push(`${label}: tileLights.${key} uses legacy "radius" (use canonical "range")`);
    }
  }
}

function checkPortals(label, mapObj) {
  const portals = mapObj?.portals;
  if (!Array.isArray(portals)) return;
  for (const portal of portals) {
    if (!portal || typeof portal !== 'object') continue;
    if ('x' in portal || 'y' in portal) {
      errors.push(
        `${label}: portal "${portal.id || '?'}" uses legacy "x"/"y" (use canonical "pos")`
      );
    }
    if (!Array.isArray(portal.pos) || portal.pos.length < 2) {
      errors.push(`${label}: portal "${portal.id || '?'}" is missing canonical "pos" array`);
    }
  }
}

function checkModeSetupScript(label, text) {
  if (typeof text === 'string' && /\bcleanup\s*=\s*function\b/.test(text)) {
    errors.push(`${label}: uses legacy "cleanup =" hook (use canonical "teardown =")`);
  }
}

function checkDemoTree(baseDir, labelPrefix) {
  const mfPath = join(baseDir, 'manifest.json');
  if (existsSync(mfPath)) {
    try {
      const mf = JSON.parse(readFileSync(mfPath, 'utf8'));
      for (const field of DEPRECATED_MANIFEST_FIELDS) {
        if (field in mf) {
          errors.push(`${labelPrefix}/manifest.json: uses deprecated field "${field}"`);
        }
      }
    } catch (err) {
      errors.push(`${labelPrefix}/manifest.json: invalid JSON (${err.message})`);
    }
  }
  const tilesetsDir = join(baseDir, 'tilesets');
  if (existsSync(tilesetsDir)) {
    for (const ts of readdirSync(tilesetsDir, { withFileTypes: true })) {
      if (!ts.isDirectory()) continue;
      const tsPath = join(tilesetsDir, ts.name, 'tileset.json');
      if (!existsSync(tsPath)) continue;
      try {
        checkTileLights(
          `${labelPrefix}/tilesets/${ts.name}/tileset.json`,
          JSON.parse(readFileSync(tsPath, 'utf8'))
        );
      } catch (err) {
        errors.push(`${labelPrefix}/tilesets/${ts.name}/tileset.json: invalid JSON (${err.message})`);
      }
    }
  }
  const mapsDir = join(baseDir, 'maps');
  if (existsSync(mapsDir)) {
    for (const mp of readdirSync(mapsDir, { withFileTypes: true })) {
      if (!mp.isDirectory()) continue;
      const mpPath = join(mapsDir, mp.name, 'map.json');
      if (!existsSync(mpPath)) continue;
      try {
        checkPortals(
          `${labelPrefix}/maps/${mp.name}/map.json`,
          JSON.parse(readFileSync(mpPath, 'utf8'))
        );
      } catch (err) {
        errors.push(`${labelPrefix}/maps/${mp.name}/map.json: invalid JSON (${err.message})`);
      }
    }
  }
  const modesDir = join(baseDir, 'modes');
  if (existsSync(modesDir)) {
    for (const md of readdirSync(modesDir, { withFileTypes: true })) {
      if (!md.isDirectory()) continue;
      const setupPath = join(modesDir, md.name, 'setup.pxs');
      if (!existsSync(setupPath)) continue;
      checkModeSetupScript(
        `${labelPrefix}/modes/${md.name}/setup.pxs`,
        readFileSync(setupPath, 'utf8')
      );
    }
  }
}

const demosDir = join(root, 'demos');
if (existsSync(demosDir)) {
  for (const entry of readdirSync(demosDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'avatars') continue;
    if (entry.name === 'packs') {
      const packsDir = join(demosDir, 'packs');
      for (const pack of readdirSync(packsDir, { withFileTypes: true })) {
        if (!pack.isDirectory()) continue;
        checkDemoTree(join(packsDir, pack.name), `demos/packs/${pack.name}`);
      }
      continue;
    }
    checkDemoTree(join(demosDir, entry.name), `demos/${entry.name}`);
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
      const files = tpl?.files || {};
      const mf = files['manifest.json'] || tpl?.manifest;
      if (mf && typeof mf === 'object') {
        for (const field of DEPRECATED_MANIFEST_FIELDS) {
          if (field in mf) {
            errors.push(`templates/${meta.id}.json: uses deprecated manifest field "${field}"`);
          }
        }
      }
      for (const [relPath, content] of Object.entries(files)) {
        if (relPath.endsWith('/tileset.json') && content && typeof content === 'object') {
          checkTileLights(`templates/${meta.id}.json:${relPath}`, content);
        } else if (relPath.endsWith('/map.json') && content && typeof content === 'object') {
          checkPortals(`templates/${meta.id}.json:${relPath}`, content);
        } else if (relPath.startsWith('modes/') && relPath.endsWith('/setup.pxs')) {
          checkModeSetupScript(`templates/${meta.id}.json:${relPath}`, content);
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
  'packages/website/css/styles-base.css',
  'packages/website/css/styles-catalog.css',
  'packages/ui/src/runtime/TacticalHudOverlay.css',
  'packages/ui/src/runtime/RuntimeHudShell.css',
  'packages/ui/src/runtime/RuntimeHudBase.css',
  'packages/ui/src/runtime/modules/TacticalBattleHud.css',
  'packages/console/src/App.css',
  'packages/console/src/styles/console-shell.css',
  'packages/console/src/styles/library-deck.css',
  'packages/console/src/styles/library-deck-base.css',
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
