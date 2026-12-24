import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const websiteRoot = resolve(__dirname, '..');
const repoRoot = resolve(websiteRoot, '..', '..');
const outDir = resolve(websiteRoot, 'docs');

// Public-facing Creator Documentation ONLY (Editor IDE, Mental Models, PixoScript, Cutscenes, VFX, Portals, Tutorials, FAQ)
const tutorialFiles = readdirSync(resolve(repoRoot, 'docs/creator/tutorials'))
  .filter(f => f.endsWith('.md'))
  .sort()
  .map(f => [`docs/creator/tutorials/${f}`, `tutorials/${f}`]);

const DOCS_MAP = [
  ['docs/creator/MENTAL_MODELS.md', 'MENTAL_MODELS.md'],
  ['docs/creator/STUDIO_IDE.md', 'STUDIO_IDE.md'],
  ['docs/creator/ZONES_AND_PORTALS.md', 'ZONES_AND_PORTALS.md'],
  ['docs/creator/PIXOSCRIPT_GUIDE.md', 'PIXOSCRIPT_GUIDE.md'],
  ['docs/creator/CUTSCENES_AND_VFX.md', 'CUTSCENES_AND_VFX.md'],
  ['docs/creator/MULTIPLAYER_GUIDE.md', 'MULTIPLAYER_GUIDE.md'],
  ['docs/creator/DESKTOP_AND_OFFLINE.md', 'DESKTOP_AND_OFFLINE.md'],
  ['docs/creator/MODDING_AND_PACKS.md', 'MODDING_AND_PACKS.md'],
  ['docs/creator/CREATOR_ECONOMY.md', 'CREATOR_ECONOMY.md'],
  ['docs/creator/TUTORIALS.md', 'TUTORIALS.md'],
  ['docs/creator/FAQ.md', 'FAQ.md'],
  ...tutorialFiles,
  ['docs/GETTING_STARTED.md', 'GETTING_STARTED.md'],
  ['docs/GLOSSARY.md', 'GLOSSARY.md'],
  ['docs/scripting/PIXOSCRIPT_REFERENCE.md', 'PIXOSCRIPT_REFERENCE.md'],
  ['docs/scripting/stdlib.md', 'stdlib.md'],
  ['docs/specifications/UNIVERSAL_AVATAR_BYOC.md', 'UNIVERSAL_AVATAR_BYOC.md'],
  ['docs/specifications/cutscenes.md', 'cutscenes.md'],
  ['docs/specifications/pxfx.md', 'pxfx.md'],
  ['docs/specifications/ai-generator-local-first.md', 'ai-generator-local-first.md'],
  ['docs/specifications/ASSET_STYLE_AND_SPEC.md', 'ASSET_STYLE_AND_SPEC.md'],
  ['docs/specifications/ENGINE_RUNTIME_SPEC.md', 'ENGINE_RUNTIME_SPEC.md'],
  ['docs/specifications/TILESET_AND_MAP_SPEC.md', 'TILESET_AND_MAP_SPEC.md'],
  ['docs/specifications/PIXOSCRIPT_VM_SPEC.md', 'PIXOSCRIPT_VM_SPEC.md'],
  ['docs/specifications/CONFORMANCE_AND_SCHEMAS.md', 'CONFORMANCE_AND_SCHEMAS.md'],
  ['packages/core-js/src/engine/shaders/pxsl/README.md', 'PXSL_SPEC.md'],
  ['packages/specs/SPRITZ_FORMAT.md', 'SPRITZ_FORMAT.md'],
];

const RAW_SPEC_DIRS = [
  ['packages/specs/formats', 'specs/formats', f => f.endsWith('.schema.json')],
  ['packages/specs/math', 'specs/math', f => f.endsWith('.spec.json')],
  ['packages/specs/constants', 'specs/constants', f => f.endsWith('.json')],
  ['packages/specs/shaders/common', 'specs/shaders', f => f.endsWith('.glsl')],
  ['packages/specs/conformance', 'specs/conformance', f => f.endsWith('.json')],
  ['packages/specs/src', 'specs/src', f => f === 'asset-spec.js'],
];

const LINK_REWRITES = [
  ['(../GETTING_STARTED.md)', '(GETTING_STARTED.md)'],
  ['(../GLOSSARY.md)', '(GLOSSARY.md)'],
  ['(../scripting/PIXOSCRIPT_REFERENCE.md)', '(PIXOSCRIPT_REFERENCE.md)'],
  ['(scripting/PIXOSCRIPT_REFERENCE.md)', '(PIXOSCRIPT_REFERENCE.md)'],
  ['(../packages/specs/SPRITZ_FORMAT.md)', '(SPRITZ_FORMAT.md)'],
  ['(../../packages/specs/SPRITZ_FORMAT.md)', '(SPRITZ_FORMAT.md)'],
  ['(../../packages/specs/formats/', '(specs/formats/'],
  ['(../../packages/specs/math/', '(specs/math/'],
  ['(../../packages/specs/constants/', '(specs/constants/'],
  ['(../../packages/specs/shaders/common/', '(specs/shaders/'],
  ['(../../packages/specs/conformance/', '(specs/conformance/'],
  ['(../../packages/specs/src/', '(specs/src/'],
  ['(../../packages/tokens/tokens.css)', '(../css/tokens.css)'],
  ['(../../packages/core-js/src/engine/shaders/pxsl/README.md)', '(PXSL_SPEC.md)'],
  ['(../creator/', '('],
  ['(./ENGINE_RUNTIME_SPEC.md)', '(ENGINE_RUNTIME_SPEC.md)'],
  ['(./TILESET_AND_MAP_SPEC.md)', '(TILESET_AND_MAP_SPEC.md)'],
  ['(./PIXOSCRIPT_VM_SPEC.md)', '(PIXOSCRIPT_VM_SPEC.md)'],
  ['(./CONFORMANCE_AND_SCHEMAS.md)', '(CONFORMANCE_AND_SCHEMAS.md)'],
  ['(./ASSET_STYLE_AND_SPEC.md)', '(ASSET_STYLE_AND_SPEC.md)'],
  ['(./cutscenes.md)', '(cutscenes.md)'],
  ['(./pxfx.md)', '(pxfx.md)'],
  ['(../specifications/pxfx.md)', '(pxfx.md)'],
  ['(../../specifications/pxfx.md)', '(../pxfx.md)'],
  ['(./UNIVERSAL_AVATAR_BYOC.md)', '(UNIVERSAL_AVATAR_BYOC.md)'],
  ['(creator/STUDIO_IDE.md)', '(STUDIO_IDE.md)'],
  ['(../creator/STUDIO_IDE.md)', '(STUDIO_IDE.md)'],
  ['(creator/TUTORIALS.md)', '(TUTORIALS.md)'],
  ['(../creator/TUTORIALS.md)', '(TUTORIALS.md)'],
  ['(readme.md)', '(TUTORIALS.md)'],
];

const checkOnly = process.argv.includes('--check');
const drifted = [];

if (!checkOnly) {
  mkdirSync(outDir, { recursive: true });

  // Remove any stale internal/dev docs from packages/website/docs so only creator docs & specs are published
  const allowedTopLevel = new Set([
    ...DOCS_MAP.map(([, destRel]) => destRel.split('/')[0]),
    'specs',
  ]);
  for (const entry of readdirSync(outDir)) {
    if (!allowedTopLevel.has(entry)) {
      rmSync(resolve(outDir, entry), { recursive: true, force: true });
    }
  }
}

for (const [srcRel, destRel] of DOCS_MAP) {
  const src = resolve(repoRoot, srcRel);
  const dest = resolve(outDir, destRel);
  let content = readFileSync(src, 'utf8');
  for (const [from, to] of LINK_REWRITES) {
    content = content.replaceAll(from, to);
  }
  if (checkOnly) {
    if (!existsSync(dest) || readFileSync(dest, 'utf8') !== content) {
      drifted.push(`packages/website/docs/${destRel} (from ${srcRel})`);
    }
  } else {
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, content, 'utf8');
  }
}

// Sync machine-readable normative spec artifacts (.schema.json, .spec.json, constants, .glsl, conformance)
let rawCount = 0;
for (const [srcDirRel, destDirRel, matchFn] of RAW_SPEC_DIRS) {
  const srcDir = resolve(repoRoot, srcDirRel);
  const destDir = resolve(outDir, destDirRel);
  if (!existsSync(srcDir)) continue;
  if (!checkOnly) {
    rmSync(destDir, { recursive: true, force: true });
    mkdirSync(destDir, { recursive: true });
  }
  for (const file of readdirSync(srcDir).filter(matchFn).sort()) {
    const expected = readFileSync(resolve(srcDir, file), 'utf8');
    const destFile = resolve(destDir, file);
    if (checkOnly) {
      if (!existsSync(destFile) || readFileSync(destFile, 'utf8') !== expected) {
        drifted.push(`packages/website/docs/${destDirRel}/${file}`);
      }
    } else {
      writeFileSync(destFile, expected, 'utf8');
    }
    rawCount += 1;
  }
}

const tokensSrc = resolve(repoRoot, 'packages', 'tokens', 'tokens.css');
const tokensDest = resolve(repoRoot, 'packages', 'website', 'css', 'tokens.css');
if (existsSync(tokensSrc)) {
  const expectedTokens = readFileSync(tokensSrc, 'utf8');
  if (checkOnly) {
    if (!existsSync(tokensDest) || readFileSync(tokensDest, 'utf8') !== expectedTokens) {
      drifted.push('packages/website/css/tokens.css (from packages/tokens/tokens.css)');
    }
  } else {
    writeFileSync(tokensDest, expectedTokens, 'utf8');
  }
}

if (checkOnly) {
  if (drifted.length > 0) {
    console.error('[sync-docs] FAILED — website docs or tokens are out of sync:');
    for (const item of drifted) console.error(`  - ${item}`);
    console.error('Run `node packages/website/scripts/sync-docs.mjs` to re-sync.');
    process.exit(1);
  }
  console.log(
    `[sync-docs] OK — ${DOCS_MAP.length} public docs, ${rawCount} spec artifacts, and tokens.css are in sync`
  );
} else {
  console.log(`Synced ${DOCS_MAP.length} public docs and ${rawCount} spec artifacts to ${outDir}`);
}
