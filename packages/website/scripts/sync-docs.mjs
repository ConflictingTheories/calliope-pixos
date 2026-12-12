import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const websiteRoot = resolve(__dirname, '..');
const repoRoot = resolve(websiteRoot, '..', '..');
const outDir = resolve(websiteRoot, 'docs');

// Public-facing Creator Documentation ONLY (Editor IDE, Mental Models, PixoScript, Cutscenes, VFX, Portals, Tutorials, FAQ)
const DOCS_MAP = [
  ['docs/creator/MENTAL_MODELS.md', 'MENTAL_MODELS.md'],
  ['docs/creator/STUDIO_IDE.md', 'STUDIO_IDE.md'],
  ['docs/creator/ZONES_AND_PORTALS.md', 'ZONES_AND_PORTALS.md'],
  ['docs/creator/PIXOSCRIPT_GUIDE.md', 'PIXOSCRIPT_GUIDE.md'],
  ['docs/creator/CUTSCENES_AND_VFX.md', 'CUTSCENES_AND_VFX.md'],
  ['docs/creator/MULTIPLAYER_GUIDE.md', 'MULTIPLAYER_GUIDE.md'],
  ['docs/creator/DESKTOP_AND_OFFLINE.md', 'DESKTOP_AND_OFFLINE.md'],
  ['docs/creator/MODDING_AND_PACKS.md', 'MODDING_AND_PACKS.md'],
  ['docs/creator/TUTORIALS.md', 'TUTORIALS.md'],
  ['docs/creator/FAQ.md', 'FAQ.md'],
  ['docs/creator/tutorials/01-first-world.md', 'tutorials/01-first-world.md'],
  ['docs/creator/tutorials/02-npcs-and-dialogue.md', 'tutorials/02-npcs-and-dialogue.md'],
  ['docs/creator/tutorials/03-cutscenes-and-vfx.md', 'tutorials/03-cutscenes-and-vfx.md'],
  ['docs/creator/tutorials/04-custom-modes-and-hud.md', 'tutorials/04-custom-modes-and-hud.md'],
  ['docs/creator/tutorials/05-multiplayer-and-byoc.md', 'tutorials/05-multiplayer-and-byoc.md'],
  ['docs/GETTING_STARTED.md', 'GETTING_STARTED.md'],
  ['docs/GLOSSARY.md', 'GLOSSARY.md'],
  ['docs/scripting/PIXOSCRIPT_REFERENCE.md', 'PIXOSCRIPT_REFERENCE.md'],
  ['packages/specs/SPRITZ_FORMAT.md', 'SPRITZ_FORMAT.md'],
];

const LINK_REWRITES = [
  ['(../GETTING_STARTED.md)', '(GETTING_STARTED.md)'],
  ['(../GLOSSARY.md)', '(GLOSSARY.md)'],
  ['(../scripting/PIXOSCRIPT_REFERENCE.md)', '(PIXOSCRIPT_REFERENCE.md)'],
  ['(scripting/PIXOSCRIPT_REFERENCE.md)', '(PIXOSCRIPT_REFERENCE.md)'],
  ['(../packages/specs/SPRITZ_FORMAT.md)', '(SPRITZ_FORMAT.md)'],
  ['(creator/STUDIO_IDE.md)', '(STUDIO_IDE.md)'],
  ['(readme.md)', '(TUTORIALS.md)'],
];

mkdirSync(outDir, { recursive: true });

// Remove any stale internal/dev docs from packages/website/docs so only creator docs are published
const allowedTopLevel = new Set(DOCS_MAP.map(([, destRel]) => destRel.split('/')[0]));
for (const entry of readdirSync(outDir)) {
  if (!allowedTopLevel.has(entry)) {
    rmSync(resolve(outDir, entry), { recursive: true, force: true });
  }
}

for (const [srcRel, destRel] of DOCS_MAP) {
  const src = resolve(repoRoot, srcRel);
  const dest = resolve(outDir, destRel);
  mkdirSync(dirname(dest), { recursive: true });
  let content = readFileSync(src, 'utf8');
  for (const [from, to] of LINK_REWRITES) {
    content = content.replaceAll(from, to);
  }
  writeFileSync(dest, content, 'utf8');
}

console.log(`Synced ${DOCS_MAP.length} public creator documentation files to ${outDir}`);
