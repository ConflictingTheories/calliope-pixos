import { copyFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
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
];

mkdirSync(outDir, { recursive: true });

// Remove any stale internal/dev docs from packages/website/docs so only creator docs are published
const allowed = new Set(DOCS_MAP.map(([, destRel]) => destRel));
for (const entry of readdirSync(outDir)) {
  if (!allowed.has(entry)) {
    rmSync(resolve(outDir, entry), { recursive: true, force: true });
  }
}

for (const [srcRel, destRel] of DOCS_MAP) {
  const src = resolve(repoRoot, srcRel);
  const dest = resolve(outDir, destRel);
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
}

console.log(`Synced ${DOCS_MAP.length} public creator documentation files to ${outDir}`);
