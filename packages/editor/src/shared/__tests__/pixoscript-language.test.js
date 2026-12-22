import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PIXOS_API } from '../pixoscriptLanguage.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEMOS_DIR = path.resolve(__dirname, '../../../../../demos');

function collectPxsFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectPxsFiles(full));
    } else if (entry.name.endsWith('.pxs')) {
      results.push(full);
    }
  }
  return results;
}

describe('PIXOS_API language definition (ED-07)', () => {
  it('documents every pixos.<fn>() API called across all shipped demos', () => {
    const files = collectPxsFiles(DEMOS_DIR);
    expect(files.length).toBeGreaterThan(0);

    const used = new Set();
    const callRe = /\bpixos\.([a-zA-Z_]\w*)\s*\(/g;
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      let match;
      while ((match = callRe.exec(content)) !== null) {
        used.add(`pixos.${match[1]}`);
      }
    }

    const missing = [...used].filter(name => !PIXOS_API[name]).sort();
    expect(missing).toEqual([]);
  });

  it('uses normalized category names without legacy duplicates', () => {
    const categories = new Set(Object.values(PIXOS_API).map(entry => entry.category));
    expect(categories.has('FX')).toBe(false);
    expect(categories.has('Sprite')).toBe(false);
    expect(categories.has('Effects')).toBe(true);
    expect(categories.has('Sprites')).toBe(true);
  });
});
