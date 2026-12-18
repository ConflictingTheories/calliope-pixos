import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EDITOR_SRC = path.resolve(__dirname, '../../..');
const DESIGN_SYSTEM_CSS = path.resolve(__dirname, '../design-system.css');

function listCssFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listCssFiles(full));
    else if (entry.name.endsWith('.css')) out.push(full);
  }
  return out;
}

describe('Editor CSS token hygiene and light theme completeness', () => {
  it('forbids hardcoded hex color literals and white rgba literals in editor component CSS outside design-system.css', () => {
    const violations = [];
    for (const file of listCssFiles(EDITOR_SRC)) {
      if (file === DESIGN_SYSTEM_CSS) continue;
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, idx) => {
        const trimmed = line.trim();
        if (
          trimmed.startsWith('/*') ||
          trimmed.startsWith('*') ||
          trimmed.includes('token-exempt')
        ) {
          return;
        }
        const stripped = trimmed.replace(/\/\*[\s\S]*?\*\//g, '');
        const hexMatches = stripped.match(/#[0-9a-fA-F]{3,8}\b/g);
        if (hexMatches) {
          violations.push(
            `${path.relative(EDITOR_SRC, file)}:${idx + 1} (${hexMatches.join(', ')})`
          );
        }
        if (/rgba\(\s*255\s*,\s*255\s*,\s*255\b/i.test(stripped)) {
          violations.push(
            `${path.relative(EDITOR_SRC, file)}:${idx + 1} (rgba(255, 255, 255, ...))`
          );
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it('defines light-theme overrides for primary surface, text, border, and semantic tokens', () => {
    const ds = fs.readFileSync(DESIGN_SYSTEM_CSS, 'utf8');
    const lightBlockMatch = ds.match(/\[data-theme='light'\]\s*\{([\s\S]*?)\}/);
    expect(lightBlockMatch).toBeTruthy();
    const block = lightBlockMatch[1];
    for (const token of [
      '--color-bg-base',
      '--color-bg-surface',
      '--color-bg-elevated',
      '--color-text-primary',
      '--color-text-secondary',
      '--color-border-subtle',
      '--color-border-default',
      '--color-success',
      '--color-warning',
      '--color-error',
      '--color-info',
    ]) {
      expect(block).toContain(token);
    }
  });
});
