import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const websiteRoot = resolve(__dirname, '..');
const repoRoot = resolve(websiteRoot, '..', '..');
const outDir = resolve(websiteRoot, 'docs');

const DOCS_MAP = [
  ['docs/GETTING_STARTED.md', 'GETTING_STARTED.md'],
  ['docs/website/00-pixospritz-api.md', '00-pixospritz-api.md'],
  ['docs/website/TUTORIALS.md', 'TUTORIALS.md'],
  ['docs/website/FAQ.md', 'FAQ.md'],
  ['docs/website/EDITOR_GUIDE.md', 'EDITOR_GUIDE.md'],
  ['docs/scripting/PIXOSCRIPT_REFERENCE.md', 'PIXOSCRIPT_REFERENCE.md'],
  ['packages/specs/PIXOZINE_FORMAT.md', 'PIXOZINE_FORMAT.md'],
  ['docs/ROADMAP_RECOMMENDATIONS.md', 'ROADMAP.md'],
];

mkdirSync(outDir, { recursive: true });

for (const [srcRel, destRel] of DOCS_MAP) {
  const src = resolve(repoRoot, srcRel);
  const dest = resolve(outDir, destRel);
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
}

console.log(`Synced ${DOCS_MAP.length} documentation files to ${outDir}`);
