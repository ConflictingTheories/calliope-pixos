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

  it('meets WCAG 2.1 AA contrast ratios across dark and light token palettes', () => {
    const TOKENS_CSS = path.resolve(__dirname, '../../../../../tokens/tokens.css');
    const raw = fs.readFileSync(TOKENS_CSS, 'utf8');
    const parseVars = block => {
      const vars = {};
      for (const m of block.matchAll(/(--px-[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g)) {
        vars[m[1]] = m[2];
      }
      return vars;
    };
    const hexToLum = hex => {
      const n = parseInt(hex.slice(1), 16);
      const toLin = c => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return (
        0.2126 * toLin((n >> 16) & 255) + 0.7152 * toLin((n >> 8) & 255) + 0.0722 * toLin(n & 255)
      );
    };
    const contrast = (fg, bg) => {
      const l1 = hexToLum(fg);
      const l2 = hexToLum(bg);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

    const darkMatch = raw.match(/:root\s*\{([\s\S]*?)\}/);
    const lightMatch = raw.match(/\[data-theme='light'\]\s*\{([\s\S]*?)\}/);
    expect(darkMatch).toBeTruthy();
    expect(lightMatch).toBeTruthy();

    for (const [label, palette] of [
      ['dark', parseVars(darkMatch[1])],
      ['light', parseVars(lightMatch[1])],
    ]) {
      for (const bgKey of ['--px-bg-base', '--px-bg-surface', '--px-bg-elevated']) {
        expect(
          contrast(palette['--px-text-primary'], palette[bgKey]),
          `${label} primary text on ${bgKey}`
        ).toBeGreaterThanOrEqual(7.0);
        expect(
          contrast(palette['--px-text-secondary'], palette[bgKey]),
          `${label} secondary text on ${bgKey}`
        ).toBeGreaterThanOrEqual(4.5);
      }
      expect(
        contrast(palette['--px-text-inverse'], palette['--px-brand-primary']),
        `${label} inverse text on brand primary`
      ).toBeGreaterThanOrEqual(7.0);
      expect(
        contrast(palette['--px-text-tertiary'], palette['--px-bg-surface']),
        `${label} tertiary text on surface`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(palette['--px-brand-secondary'], palette['--px-bg-surface']),
        `${label} brand secondary on surface`
      ).toBeGreaterThanOrEqual(3.0);
      expect(
        contrast(palette['--px-brand-accent'], palette['--px-bg-surface']),
        `${label} brand accent on surface`
      ).toBeGreaterThanOrEqual(3.0);
      for (const semKey of [
        '--px-success-text',
        '--px-warning-text',
        '--px-error-text',
        '--px-info-text',
      ]) {
        expect(
          contrast(palette[semKey], palette['--px-bg-surface']),
          `${label} ${semKey} on surface`
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('forbids hardcoded hex color literals in @pixospritz/ui component styles', () => {
    const UI_CSS = path.resolve(__dirname, '../../../../../ui/src/styles.css');
    const lines = fs.readFileSync(UI_CSS, 'utf8').split('\n');
    const violations = [];
    lines.forEach((line, idx) => {
      const stripped = line.trim().replace(/\/\*[\s\S]*?\*\//g, '');
      if (stripped.startsWith('*') || stripped.includes('token-exempt')) return;
      const hexMatches = stripped.match(/#[0-9a-fA-F]{3,8}\b/g);
      if (hexMatches) violations.push(`ui/src/styles.css:${idx + 1} (${hexMatches.join(', ')})`);
    });
    expect(violations).toEqual([]);
  });

  it('enforces a minimum 10px typography legibility floor across editor CSS', () => {
    const violations = [];
    for (const file of listCssFiles(EDITOR_SRC)) {
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, idx) => {
        const match = line.match(/font-size\s*:\s*([0-9.]+)px\b/);
        if (match && Number(match[1]) < 10) {
          violations.push(`${path.relative(EDITOR_SRC, file)}:${idx + 1} (${match[1]}px)`);
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it('targets #root instead of body > div in index.css so document.body portals like toasts are not stretched', () => {
    const indexCss = fs.readFileSync(path.join(EDITOR_SRC, 'index.css'), 'utf8');
    expect(indexCss).toMatch(/html,\s*\nbody,\s*\n#root\s*\{/);
    expect(indexCss).not.toMatch(/body\s*>\s*div/);
  });
});
