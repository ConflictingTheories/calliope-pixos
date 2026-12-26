import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CSS_ROOT = path.resolve(__dirname, '../css');

function collectCssFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectCssFiles(full));
    else if (entry.name.endsWith('.css')) out.push(full);
  }
  return out;
}

describe('website CSS import & token integrity', () => {
  it('resolves every relative @import in packages/website/css to an existing file', () => {
    const cssFiles = collectCssFiles(CSS_ROOT);
    expect(cssFiles.length).toBeGreaterThan(0);

    const broken = [];
    for (const file of cssFiles) {
      const content = fs.readFileSync(file, 'utf8');
      const regex = /@import\s+(?:url\(\s*)?['"]([^'"]+)['"]\s*\)?\s*;/g;
      let match;
      while ((match = regex.exec(content)) !== null) {
        const spec = match[1];
        if (/^https?:\/\//i.test(spec)) continue;
        const resolved = path.resolve(path.dirname(file), spec);
        if (!fs.existsSync(resolved)) {
          broken.push(`${path.relative(CSS_ROOT, file)} -> ${spec}`);
        }
      }
    }

    expect(broken).toEqual([]);
  });
});
